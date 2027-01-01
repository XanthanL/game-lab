// 联机回归：起一个真实服务端，两个 WebSocket 客户端走完建房 → 加入 → 准备 → 开局 → 移动 → 心跳
// 用法：node tools/net-test.mjs

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = 8799 + Math.floor(Math.random() * 100);
const URL = `ws://127.0.0.1:${PORT}`;

let fails = 0;
function ok(cond, msg) {
  if (cond) console.log('  ok  ', msg);
  else { fails++; console.log('  FAIL', msg); }
}

const srv = spawn(process.execPath, ['server.js'], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let srvOut = '';
srv.stdout.on('data', (d) => { srvOut += d.toString(); });
srv.stderr.on('data', (d) => { srvOut += d.toString(); });

function waitServer() {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      if (srvOut.includes('服务端已启动')) { clearInterval(iv); resolve(); }
      else if (Date.now() - t0 > 5000) { clearInterval(iv); reject(new Error('server start timeout: ' + srvOut)); }
    }, 50);
  });
}

class Client {
  constructor(tag) {
    this.tag = tag;
    this.ws = null;
    this.hello = null;
    this.last = null;
    this.snaps = 0;
    this.evs = [];
    this.errs = [];
    this.pongs = [];
    this.waiters = [];
  }
  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(URL);
      this.ws = ws;
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error(this.tag + ' ws error'));
      ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === 'hello') this.hello = m;
        else if (m.t === 's') { this.last = m; this.snaps++; }
        else if (m.t === 'ev') this.evs.push(m);
        else if (m.t === 'err') this.errs.push(m);
        else if (m.t === 'pong') this.pongs.push(m.c);
        this._check();
      };
    });
  }
  send(o) { this.ws.send(JSON.stringify(o)); }
  _check() {
    for (const w of [...this.waiters]) {
      if (w.pred(this)) { this.waiters.splice(this.waiters.indexOf(w), 1); clearTimeout(w.timer); w.resolve(); }
    }
  }
  wait(pred, ms = 4000, label = '') {
    return new Promise((resolve, reject) => {
      if (pred(this)) { resolve(); return; }
      const w = { pred, resolve, timer: null };
      w.timer = setTimeout(() => {
        this.waiters.splice(this.waiters.indexOf(w), 1);
        reject(new Error(`${this.tag} wait timeout: ${label}`));
      }, ms);
      this.waiters.push(w);
    });
  }
  close() { try { this.ws.close(); } catch { /* ignore */ } }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  await waitServer();
  console.log('[1] 建房与加入');
  const a = new Client('A');
  await a.connect();
  a.send({ t: 'join', name: '甲', room: '', create: true });
  await a.wait((c) => c.hello, 3000, 'hello');
  ok(a.hello.host === true, '房主 hello.host = true');
  ok(/^[A-Z0-9]{4}$/.test(a.hello.room), '拿到 4 位房间码 ' + a.hello.room);

  const b = new Client('B');
  await b.connect();
  b.send({ t: 'join', name: '乙', room: a.hello.room, create: false });
  await b.wait((c) => c.hello, 3000, 'hello');
  ok(b.hello.host === false, '加入者 hello.host = false');
  await a.wait((c) => c.last && c.last.players && c.last.players.length === 2, 3000, '2 players');
  ok(a.last.players.length === 2, '两个客户端都看到 2 名玩家');
  const names = a.last.players.map((p) => p.name).sort().join(',');
  ok(names === '乙,甲', '快照名单为 甲/乙');

  console.log('[2] 准备与开局');
  ok(a.last.phase === 'lobby', '初始在值班舱');
  a.send({ t: 'act', a: 'start' });
  await a.wait((c) => c.evs.some((e) => e.k === 'deny' || e.type === 'deny' || e.k === 'err') || c.last.phase !== 'lobby', 1500, 'deny start').catch(() => {});
  // 未全员准备时不应离开大厅
  await sleep(250);
  ok(a.last.phase === 'lobby', '未全员准备时 start 被拒绝');
  a.send({ t: 'act', a: 'ready', on: true });
  b.send({ t: 'act', a: 'ready', on: true });
  await a.wait((c) => c.last.players.every((p) => p.ready), 3000, 'all ready');
  ok(a.last.players.every((p) => p.ready), '两人都已准备');
  b.send({ t: 'act', a: 'start' });
  await sleep(150);
  ok(a.last.phase === 'lobby', '非房主 start 无效（只有房主能开夜班）');
  a.send({ t: 'act', a: 'start' });
  await a.wait((c) => c.last.phase === 'scavenge', 4000, 'scavenge');
  ok(a.last.phase === 'scavenge', '房主 start 后进入搜刮阶段');
  await b.wait((c) => c.last.phase === 'scavenge', 4000, 'B scavenge');
  ok(b.last.phase === 'scavenge', '另一端同步进入搜刮阶段');
  ok(b.last.seed === a.last.seed, '两端种子一致 ' + b.last.seed);
  ok(Array.isArray(b.last.monsters) && b.last.monsters.length > 0, '怪物已生成 (' + b.last.monsters.length + ')');
  ok(Array.isArray(b.last.items) && b.last.items.length > 0, '货品已生成 (' + b.last.items.length + ')');
  ok(b.evs.some((e) => e.k === 'start' || e.type === 'start'), '收到开局事件');
  ok(Number.isFinite(b.last.timeLeft) && b.last.timeLeft > 0, '计时生效 ' + b.last.timeLeft.toFixed(1));

  console.log('[3] 输入同步与快照节流');
  const before = b.last.players.find((p) => p.id === a.hello.id);
  const s0 = b.snaps;
  const t0 = Date.now();
  const iv = setInterval(() => a.send({ t: 'in', mx: 1, my: 0, sprint: false, aim: 0 }), 33);
  await sleep(700);
  clearInterval(iv);
  const dt = (Date.now() - t0) / 1000;
  const after = b.last.players.find((p) => p.id === a.hello.id);
  ok(after && Number.isFinite(after.x) && after.x !== before.x, `移动同步 (${before.x.toFixed(1)} → ${after.x.toFixed(1)})`);
  const rate = (b.snaps - s0) / dt;
  ok(rate > 8 && rate < 25, `快照频率约 ${rate.toFixed(1)} 次/秒（30Hz 模拟、15Hz 广播）`);
  ok(b.last.players.length === 2, '快照仍含 2 人');

  console.log('[4] 心跳与错误处理');
  a.send({ t: 'ping', c: 42 });
  await a.wait((c) => c.pongs.includes(42), 1500, 'pong');
  ok(a.pongs.includes(42), 'ping → pong');

  const c = new Client('C');
  await c.connect();
  c.send({ t: 'join', name: '丙', room: 'ZZZZ', create: false });
  await c.wait((x) => x.errs.length > 0, 1500, 'err');
  ok(c.errs[0].code === 'noroom', '不存在的房间码返回 err.noroom');
  c.send({ t: 'join', name: '丙', room: a.hello.room, create: false });
  await sleep(200);
  ok(!c.hello, '中途加入正在上夜班的房间被拒绝');
  c.close();

  console.log('[5] 掉线清理');
  b.close();
  await sleep(500);
  await a.wait((x) => x.last && x.last.players.length === 1, 3000, '1 player left');
  ok(a.last.players.length === 1, 'B 掉线后房间剩 1 人');
  // 只剩一人且正在搜刮：等待阶段推进到结算（把时间改不了，直接验阶段机仍在跑）
  const tl0 = a.last.timeLeft;
  await sleep(600);
  ok(a.last.timeLeft < tl0, '计时继续推进');
  a.close();
  await sleep(200);
  ok(srvOut.includes('关闭'), '最后一人离开后房间被回收');

  console.log(fails ? `\n失败 ${fails} 项` : '\n联机回归全部通过');
}

main()
  .catch((e) => { fails++; console.error('ERROR', e.message); console.error(srvOut); })
  .finally(() => {
    srv.kill();
    setTimeout(() => process.exit(fails ? 1 : 0), 100);
  });
