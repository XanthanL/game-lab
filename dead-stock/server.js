// 死库存 · 零依赖联机服务端：静态站点 + 手写 WebSocket（RFC 6455）+ 房间权威模拟
// 用法：node dead-stock/server.js        （默认 0.0.0.0:8787，可用 PORT 改）

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Game } from './js/sim/game.js';
import { PHASE } from './js/sim/data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const PARENT = path.resolve(ROOT, '..'); // 仓库根：共享的 assets/（字体、favicon、返回角标）在这下面
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const TICK_MS = 1000 / 30;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

// ---------------------------------------------------------------- 静态站点
const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end('method not allowed'); return; }
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); res.end('bad url'); return; }
  if (p === '/' || p === '') p = '/index.html';
  if (p === '/dead-stock' || p === '/dead-stock/') p = '/index.html';
  const rel = p.startsWith('/dead-stock/') ? p.slice('/dead-stock'.length) : p;
  const cands = [];
  if (rel.startsWith('/assets/')) cands.push({ root: PARENT, fp: path.normalize(path.join(PARENT, rel)) });
  cands.push({ root: ROOT, fp: path.normalize(path.join(ROOT, rel)) });
  let ci = 0;
  const tryNext = () => {
    if (ci >= cands.length) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404');
      return;
    }
    const { root, fp } = cands[ci++];
    if (!fp.startsWith(root + path.sep)) { tryNext(); return; }
    fs.stat(fp, (err, st) => {
      if (err || !st.isFile()) { tryNext(); return; }
      const ext = path.extname(fp).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': st.size,
        'Cache-Control': 'no-cache',
      });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(fp).pipe(res);
    });
  };
  tryNext();
});

// ---------------------------------------------------------------- WebSocket 帧
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function wsSend(sock, data) {
  if (sock.destroyed || !sock.writable) return;
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
  const len = buf.length;
  let head;
  if (len < 126) {
    head = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    head = Buffer.alloc(4);
    head[0] = 0x81; head[1] = 126; head.writeUInt16BE(len, 2);
  } else {
    head = Buffer.alloc(10);
    head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2);
  }
  try {
    sock.write(head);
    sock.write(buf);
  } catch { /* 连接已断 */ }
}

function wsPong(sock, payload) {
  if (sock.destroyed || !sock.writable) return;
  const head = Buffer.from([0x8A, payload.length & 125]);
  try { sock.write(head); sock.write(payload); } catch { /* ignore */ }
}

function wsClose(sock, code = 1000) {
  if (sock.destroyed) return;
  try {
    const b = Buffer.alloc(4);
    b[0] = 0x88; b[1] = 2; b.writeUInt16BE(code, 2);
    sock.write(b);
    sock.end();
  } catch { /* ignore */ }
}

server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  const up = String(req.headers.upgrade || '').toLowerCase();
  if (up !== 'websocket' || !key) { sock.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  sock.write(
    'HTTP/1.1 101 Switching Protocols\r\n'
    + 'Upgrade: websocket\r\n'
    + 'Connection: Upgrade\r\n'
    + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  sock.setNoDelay(true);

  const conn = {
    sock, buf: Buffer.alloc(0), frags: [], fragOp: 0,
    joined: false, room: null, pid: null, alive: true, born: Date.now(),
  };
  sock.on('data', (chunk) => { conn.buf = Buffer.concat([conn.buf, chunk]); pump(conn); });
  sock.on('close', () => dropConn(conn));
  sock.on('error', () => dropConn(conn));
  // 10 秒内必须 join
  setTimeout(() => { if (!conn.joined) wsClose(sock, 4000); }, 10000);
});

function pump(conn) {
  const buf = conn.buf;
  let off = 0;
  while (true) {
    if (buf.length - off < 2) break;
    const b0 = buf[off], b1 = buf[off + 1];
    const fin = (b0 & 0x80) !== 0;
    const op = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f;
    let p = off + 2;
    if (len === 126) {
      if (buf.length - off < 4) break;
      len = buf.readUInt16BE(p); p += 2;
    } else if (len === 127) {
      if (buf.length - off < 10) break;
      const big = buf.readBigUInt64BE(p); p += 8;
      if (big > 1n << 20n) { wsClose(conn.sock, 1009); return; }
      len = Number(big);
    }
    if (len > 512 * 1024) { wsClose(conn.sock, 1009); return; }
    let maskKey = null;
    if (masked) {
      if (buf.length - off < p - off + 4) break;
      maskKey = buf.subarray(p, p + 4); p += 4;
    }
    if (buf.length < p + len) break;
    let payload = buf.subarray(p, p + len);
    if (masked) {
      const out = Buffer.allocUnsafe(len);
      for (let i = 0; i < len; i++) out[i] = payload[i] ^ maskKey[i & 3];
      payload = out;
    } else {
      payload = Buffer.from(payload);
    }
    off = p + len;

    if (op === 0x8) { // close
      conn.buf = buf.subarray(off);
      wsClose(conn.sock, 1000);
      dropConn(conn);
      return;
    } else if (op === 0x9) { // ping
      wsPong(conn.sock, payload);
      continue;
    } else if (op === 0xA) { // pong
      conn.alive = true;
      continue;
    } else if (op === 0x0 || op === 0x1 || op === 0x2) {
      if (op !== 0x0) { conn.fragOp = op; conn.frags = []; }
      conn.frags.push(payload);
      const total = conn.frags.reduce((a, b) => a + b.length, 0);
      if (total > 512 * 1024) { wsClose(conn.sock, 1009); return; }
      if (fin) {
        const full = Buffer.concat(conn.frags);
        conn.frags = [];
        if (conn.fragOp === 0x1) onMessage(conn, full.toString('utf8'));
      }
    }
  }
  conn.buf = buf.subarray(off);
}

// ---------------------------------------------------------------- 房间
const rooms = new Map();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function newCode() {
  for (let t = 0; t < 50; t++) {
    let c = '';
    for (let i = 0; i < 4; i++) c += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
    if (!rooms.has(c)) return c;
  }
  return null;
}

function makeRoom(code) {
  const room = {
    code,
    game: new Game(),
    clients: new Map(), // pid -> conn
    dirty: true,
    tickN: 0,
    created: Date.now(),
  };
  rooms.set(code, room);
  return room;
}

function send(conn, obj) {
  if (!conn || !conn.joined && obj.t !== 'err' && obj.t !== 'hello') {
    // 未加入也允许发 hello / err
  }
  wsSend(conn.sock, JSON.stringify(obj));
}

function broadcast(room, obj) {
  const s = JSON.stringify(obj);
  for (const c of room.clients.values()) wsSend(c.sock, s);
}

function broadcastSnapshot(room) {
  const snap = room.game.snapshot();
  const s = JSON.stringify(snap);
  for (const c of room.clients.values()) wsSend(c.sock, s);
}

function flushEvents(room) {
  const evs = room.game.drainEvents();
  for (const e of evs) {
    const msg = Object.assign({ t: 'ev' }, e);
    const s = JSON.stringify(msg);
    for (const c of room.clients.values()) wsSend(c.sock, s);
  }
}

function err(conn, msg, code) {
  send(conn, { t: 'err', msg, code: code || 'err' });
}

function onJoin(conn, m) {
  if (conn.joined) return;
  const name = String(m.name || '').slice(0, 10);
  let code = String(m.room || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  let room;
  if (m.create || !code) {
    code = newCode();
    if (!code) { err(conn, '房间已满，稍后再试', 'noslot'); return; }
    room = makeRoom(code);
  } else {
    room = rooms.get(code);
    if (!room) { err(conn, '没有这个房间码', 'noroom'); return; }
  }
  if (room.game.phase !== PHASE.LOBBY) { err(conn, '该房间正在上夜班，等他们结算', 'inshift'); return; }
  if (room.clients.size >= 4) { err(conn, '房间已满（4 人）', 'full'); return; }
  const pid = 'p' + (room.tickN++) + '_' + crypto.randomInt(1e6).toString(36);
  const p = room.game.addPlayer(pid, name);
  if (!p) { err(conn, '加入失败', 'fail'); return; }
  conn.joined = true; conn.room = room; conn.pid = pid;
  room.clients.set(pid, conn);
  send(conn, { t: 'hello', id: pid, room: code, host: room.game.hostId() === pid });
  room.dirty = true;
  broadcastSnapshot(room);
  console.log(`[room ${code}] + ${p.name} (${pid})  ${room.clients.size}/4`);
}

function dropConn(conn) {
  if (conn.dead) return;
  conn.dead = true;
  const room = conn.room;
  if (!room || !conn.joined) return;
  const was = room.clients.get(conn.pid);
  if (was === conn) room.clients.delete(conn.pid);
  room.game.removePlayer(conn.pid);
  if (room.clients.size === 0) {
    rooms.delete(room.code);
    console.log(`[room ${room.code}] 关闭`);
    return;
  }
  room.dirty = true;
  flushEvents(room);
  broadcastSnapshot(room);
}

function onMessage(conn, text) {
  let m;
  try { m = JSON.parse(text); } catch { return; }
  if (!m || typeof m !== 'object') return;
  if (m.t === 'join') { onJoin(conn, m); return; }
  if (!conn.joined) return;
  const room = conn.room;
  if (!room || !room.clients.has(conn.pid)) return;
  const game = room.game;
  if (m.t === 'in') {
    game.setInput(conn.pid, { mx: m.mx, my: m.my, sprint: m.sprint, aim: m.aim });
  } else if (m.t === 'ping') {
    send(conn, { t: 'pong', c: m.c });
  } else if (m.t === 'act') {
    const a = String(m.a || '');
    const act = { a };
    if (typeof m.id === 'string') act.id = m.id.slice(0, 16);
    if (typeof m.on === 'boolean') act.on = m.on;
    if (typeof m.slot === 'number') act.slot = m.slot;
    if (typeof m.ab === 'number') act.ab = m.ab;
    if (typeof m.x === 'number' && isFinite(m.x)) act.x = m.x;
    if (typeof m.y === 'number' && isFinite(m.y)) act.y = m.y;
    game.action(conn.pid, act);
    flushEvents(room);
    if (game.phase === PHASE.LOBBY) room.dirty = true;
    else if (a === 'continue' || a === 'start') { room.dirty = true; broadcastSnapshot(room); }
  }
}

// ---------------------------------------------------------------- 主循环
setInterval(() => {
  for (const room of rooms.values()) {
    const game = room.game;
    if (game.phase === PHASE.LOBBY) {
      if (room.dirty) {
        room.dirty = false;
        flushEvents(room);
        broadcastSnapshot(room);
      }
      continue;
    }
    const phaseBefore = game.phase;
    try {
      game.tick(1 / 30);
    } catch (e) {
      console.error(`[room ${room.code}] tick error`, e);
    }
    room.tickN++;
    flushEvents(room);
    if (game.phase === PHASE.LOBBY) {
      // 结算自动回到值班舱
      room.dirty = false;
      broadcastSnapshot(room);
      continue;
    }
    if (room.tickN % 2 === 0 || game.phase !== phaseBefore) broadcastSnapshot(room);
    void phaseBefore;
  }
}, TICK_MS);

// 心跳：清理死连接
setInterval(() => {
  for (const room of rooms.values()) {
    for (const c of [...room.clients.values()]) {
      if (!c.alive) { try { c.sock.destroy(); } catch { /* ignore */ } dropConn(c); continue; }
      c.alive = false;
      // WebSocket ping 帧（opcode 9）
      try { c.sock.write(Buffer.from([0x89, 0])); } catch { /* ignore */ }
    }
  }
}, 25000);

server.listen(PORT, HOST, () => {
  console.log('死库存 DEAD STOCK 服务端已启动');
  console.log(`  本机打开： http://localhost:${PORT}/`);
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const ni of nets[name] || []) {
      if (ni.family === 'IPv4' && !ni.internal) console.log(`  局域网：   http://${ni.address}:${PORT}/`);
    }
  }
  console.log('  联机房间直接在这个地址里创建 / 加入；Ctrl+C 停止。');
});

process.on('SIGINT', () => { console.log('\n收到退出信号'); process.exit(0); });
