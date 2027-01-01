// 传输层：单机（浏览器内跑权威模拟）与联机（WebSocket）

import { Game } from '../sim/game.js';
import { PHASE } from '../sim/data.js';

const META_KEY = 'dead-stock-meta-v1';

export function defaultServerUrl() {
  const loc = window.location;
  if (loc.protocol === 'http:' && loc.port === '8787') return `ws://${loc.host}`;
  return 'ws://localhost:8787';
}

export class LocalTransport {
  constructor() {
    this.mode = 'local';
    this.game = null;
    this.cb = {};
    this.id = 'me';
    this.acc = 0;
    this.lastSnapPhase = null;
  }

  connect(opts, cb) {
    this.cb = cb;
    let meta = null;
    try { const raw = localStorage.getItem(META_KEY); if (raw) meta = JSON.parse(raw); } catch { meta = null; }
    this.game = new Game({
      meta,
      onMeta: (m) => {
        try {
          localStorage.setItem(META_KEY, JSON.stringify({
            night: m.night, bank: m.bank, upgrades: m.upgrades,
            failStreak: m.failStreak, history: (m.history || []).slice(-10),
          }));
        } catch { /* 隐私模式忽略 */ }
      },
    });
    const p = this.game.addPlayer('me', opts.name || '夜班工');
    if (!p) { cb.onError && cb.onError('加入失败'); return; }
    this.id = 'me';
    cb.onHello && cb.onHello({ id: 'me', room: null, host: true, local: true });
    this._pushAll();
  }

  _pushAll() {
    if (!this.cb.onSnapshot) return;
    this.cb.onSnapshot(this.game.snapshot());
    const evs = this.game.drainEvents();
    if (evs.length && this.cb.onEvents) this.cb.onEvents(evs);
  }

  resetMeta() {
    if (!this.game) return;
    this.game.resetMeta();
    this._pushAll();
  }

  send(msg) {
    if (!this.game) return;
    if (msg.t === 'in') {
      this.game.setInput('me', msg);
      return;
    }
    if (msg.t === 'act') {
      this.game.action('me', msg);
      this._pushAll();
      return;
    }
  }

  // 由主循环调用（rAF）
  pump(dt) {
    if (!this.game) return;
    const ph = this.game.phase;
    if (ph === PHASE.LOBBY) return;
    this.acc += Math.min(dt, 0.1);
    const step = 1 / 60;
    let guard = 0;
    while (this.acc >= step && guard++ < 8) {
      this.acc -= step;
      this.game.tick(step);
      const evs = this.game.drainEvents();
      if (evs.length && this.cb.onEvents) this.cb.onEvents(evs);
    }
    if (guard >= 8) this.acc = 0;
    if (this.game.phase !== ph) this._pushAll();
    else if (this.cb.onSnapshot) {
      // 每帧给一份快照：本地对象直接构造，开销很小
      this.cb.onSnapshot(this.game.snapshot());
    }
  }

  close() {
    this.game = null;
  }
}

export class WsTransport {
  constructor() {
    this.mode = 'ws';
    this.ws = null;
    this.cb = {};
    this.id = null;
    this.room = null;
    this.closedByUser = false;
    this.helloed = false;
  }

  connect(opts, cb) {
    this.cb = cb;
    let url = (opts.server || defaultServerUrl()).trim();
    if (!/^wss?:\/\//i.test(url)) url = 'ws://' + url;
    this.url = url;
    let ws;
    try { ws = new WebSocket(url); } catch (e) { cb.onError && cb.onError('地址无效：' + url); return; }
    this.ws = ws;
    const timeout = setTimeout(() => {
      if (ws.readyState !== 1) { try { ws.close(); } catch { /* ignore */ } cb.onError && cb.onError('连接超时，确认服务端已启动：node dead-stock/server.js'); }
    }, 6000);
    ws.onopen = () => {
      clearTimeout(timeout);
      ws.send(JSON.stringify({ t: 'join', name: opts.name || '夜班工', room: opts.room || '', create: !!opts.create }));
    };
    ws.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'hello') {
        this.helloed = true;
        this.id = m.id; this.room = m.room;
        this.cb.onHello && this.cb.onHello(m);
      } else if (m.t === 's') {
        this.cb.onSnapshot && this.cb.onSnapshot(m);
      } else if (m.t === 'ev') {
        this.cb.onEvents && this.cb.onEvents([m]);
      } else if (m.t === 'err') {
        clearTimeout(timeout);
        this.cb.onError && this.cb.onError(m.msg || '连接被拒绝', m.code);
        this.closedByUser = true;
        try { ws.close(); } catch { /* ignore */ }
      }
    };
    ws.onerror = () => {
      clearTimeout(timeout);
      if (!this.helloed) this.cb.onError && this.cb.onError(`连不上 ${url}（联机需要本机先运行 node dead-stock/server.js）`, 'neterr');
    };
    ws.onclose = () => {
      clearTimeout(timeout);
      if (this.helloed && !this.closedByUser && this.cb.onClose) this.cb.onClose();
    };
  }

  send(msg) {
    if (this.ws && this.ws.readyState === 1) {
      try { this.ws.send(JSON.stringify(msg)); } catch { /* ignore */ }
    }
  }

  close() {
    this.closedByUser = true;
    try { this.ws && this.ws.close(); } catch { /* ignore */ }
  }
}
