// 死库存 · 权威模拟核心（Node 服务端与浏览器单机共用同一份）

import {
  TILE, PLAYER, PHASE, PHASE_TIME, SCRAP, UPGRADES, UPGRADE_INDEX, MONSTERS, GHOST_AB,
  quotaFor, monsterRoster, bagWeight, scrapValue, r1, r2, clamp,
} from './data.js';
import { mulberry32 } from './rng.js';
import { genMap } from './mapgen.js';
import { moveCircle, lineClear, segCircle, angDiff, turnToward, solidAt } from './physics.js';
import { findPath, nearestFloor } from './nav.js';

function sanitizeName(n) {
  let s = String(n == null ? '' : n).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 10);
  return s || '夜班工';
}

function freshMeta() {
  return { night: 1, bank: 40, upgrades: {}, failStreak: 0, history: [] };
}

export class Game {
  constructor(opts = {}) {
    this.opts = opts;
    this.meta = this.normalizeMeta(opts.meta);
    this.phase = PHASE.LOBBY;
    this.players = new Map();
    this.events = [];
    this.tickN = 0;
    this.seed = 0;
    this.map = null;
    this.items = [];
    this.monsters = [];
    this.smokes = [];
    this.decoys = [];
    this.noises = [];
    this.nextId = 1;
    this.timeLeft = 0;
    this.evacT = 0;
    this.haul = 0;
    this.enrage = false;
    this.pingT = 0;
    this.result = null;
    this.resultT = 0;
    this.quota = 0;
    this.forceSeed = null;
    // 货区（卸货区所在房间）是安全区：怪物不进、不感知 —— 类似"飞船"
    this._avoidSafe = (tx, ty) => this.map.roomOf[ty * this.map.w + tx] === this.map.dock;
  }

  inSafe(x, y) {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (tx < 0 || ty < 0 || tx >= this.map.w || ty >= this.map.h) return false;
    return this.map.roomOf[ty * this.map.w + tx] === this.map.dock;
  }

  normalizeMeta(m) {
    const base = freshMeta();
    for (const u of UPGRADES) base.upgrades[u.id] = 0;
    if (!m || typeof m !== 'object') return base;
    if (Number.isFinite(+m.night)) base.night = Math.max(1, Math.floor(+m.night));
    if (Number.isFinite(+m.bank)) base.bank = Math.max(0, Math.floor(+m.bank));
    base.failStreak = Math.min(3, Math.max(0, Math.floor(+m.failStreak || 0)));
    base.history = Array.isArray(m.history) ? m.history.slice(-30) : [];
    for (const u of UPGRADES) {
      const lv = m.upgrades && typeof m.upgrades[u.id] === 'number' ? m.upgrades[u.id] : 0;
      base.upgrades[u.id] = Math.max(0, Math.min(u.costs.length, Math.floor(lv)));
    }
    return base;
  }

  resetMeta() {
    if (this.phase !== PHASE.LOBBY) return;
    this.meta = freshMeta();
    for (const u of UPGRADES) this.meta.upgrades[u.id] = 0;
    this.persist();
  }

  persist() {
    if (typeof this.opts.onMeta === 'function') { try { this.opts.onMeta(this.meta); } catch (e) { /* ignore */ } }
  }

  // ---------------- 玩家 ----------------
  hostId() { const it = this.players.keys().next(); return it.done ? null : it.value; }

  addPlayer(id, name) {
    if (this.players.has(id)) return this.players.get(id);
    if (this.phase !== PHASE.LOBBY) return null;
    const used = new Set([...this.players.values()].map(p => p.ci));
    let ci = 0; while (used.has(ci) && ci < 4) ci++;
    const p = {
      id, name: sanitizeName(name), ci, ready: false,
      x: 0, y: 0, aim: -Math.PI / 2, hp: PLAYER.HP, ghost: false, out: false, survived: false,
      bag: [], bagW: 0, stun: 0, invuln: 0, depositTotal: 0, pullT: 0, leverHold: false,
      cds: [0, 0, 0], gcds: [0, 0, 0], wardUsed: false,
      knock: { x: 0, y: 0 }, stepT: 0,
      input: { mx: 0, my: 0, sprint: false, aim: -Math.PI / 2 },
    };
    this.players.set(id, p);
    return p;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    if (this.phase === PHASE.SCAVENGE || this.phase === PHASE.EVAC) {
      const living = [...this.players.values()].filter(q => !q.ghost && !q.out).length;
      if (this.players.size === 0) { this.toLobby(); return; }
      if (living === 0) this.finishShift();
    }
  }

  bagSlots() { return PLAYER.BAG_BASE + (this.meta.upgrades.pack || 0); }

  inPad(x, y) {
    const pd = this.map.pad;
    return x >= pd.x + 4 && x <= pd.x + pd.w - 4 && y >= pd.y + 4 && y <= pd.y + pd.h - 4;
  }

  // ---------------- 输入 / 动作 ----------------
  setInput(id, inp) {
    const p = this.players.get(id);
    if (!p || !inp) return;
    const mx = +inp.mx, my = +inp.my;
    p.input.mx = isFinite(mx) ? clamp(mx, -1, 1) : 0;
    p.input.my = isFinite(my) ? clamp(my, -1, 1) : 0;
    p.input.sprint = !!inp.sprint;
    const aim = +inp.aim;
    if (isFinite(aim)) p.input.aim = aim;
  }

  emit(k, data) {
    this.events.push(Object.assign({ k }, data || {}));
  }

  drainEvents() {
    if (!this.events.length) return [];
    const e = this.events;
    this.events = [];
    return e;
  }

  action(id, m) {
    const p = this.players.get(id);
    if (!p || !m) return;
    switch (m.a) {
      case 'ready':
        if (this.phase === PHASE.LOBBY) p.ready = !!m.on;
        break;
      case 'start': {
        if (this.phase !== PHASE.LOBBY || this.hostId() !== id) return;
        let ok = this.players.size >= 1;
        for (const q of this.players.values()) if (q.id !== id && !q.ready) ok = false;
        if (ok) this.startShift(); else this.emit('deny', { pid: id, reason: 'notready' });
        break;
      }
      case 'buy': this.buyUpgrade(id, m.id); break;
      case 'sell': this.sellUpgrade(id, m.id); break;
      case 'continue':
        if (this.phase === PHASE.RESULT && this.hostId() === id) this.returnToLobby();
        break;
      case 'pick': this.doPick(p); break;
      case 'drop': this.doDrop(p); break;
      case 'use': this.doUse(p, m.slot | 0, +m.x, +m.y); break;
      case 'lever': {
        const near = this.map && Math.hypot(p.x - this.map.lever.x, p.y - this.map.lever.y) < 58;
        p.leverHold = !!m.on && this.phase === PHASE.SCAVENGE && !p.ghost && !p.out && near;
        if (!p.leverHold) p.pullT = Math.min(p.pullT, 0.2);
        break;
      }
      case 'ghost': this.doGhost(p, m.ab | 0, +m.x, +m.y); break;
      default: break;
    }
  }

  // ---------------- 商店 ----------------
  buyUpgrade(id, upId) {
    if (this.phase !== PHASE.LOBBY) return;
    const def = UPGRADE_INDEX[upId];
    if (!def) return;
    const lv = this.meta.upgrades[upId] || 0;
    if (lv >= def.costs.length) return;
    const cost = def.costs[lv];
    if (this.meta.bank < cost) { this.emit('deny', { pid: id, reason: 'poor' }); return; }
    this.meta.bank -= cost;
    this.meta.upgrades[upId] = lv + 1;
    this.emit('buy', { pid: id, id: upId, lv: lv + 1, cost });
    this.persist();
  }

  sellUpgrade(id, upId) {
    if (this.phase !== PHASE.LOBBY) return;
    const def = UPGRADE_INDEX[upId];
    if (!def) return;
    const lv = this.meta.upgrades[upId] || 0;
    if (lv <= 0) return;
    const refund = Math.floor(def.costs[lv - 1] * 0.5);
    this.meta.bank += refund;
    this.meta.upgrades[upId] = lv - 1;
    this.emit('sell', { pid: id, id: upId, lv: lv - 1, refund });
    this.persist();
  }

  // ---------------- 阶段流转 ----------------
  startShift() {
    if (this.phase !== PHASE.LOBBY) return;
    const pc = Math.max(1, this.players.size);
    this.seed = this.forceSeed != null ? (this.forceSeed | 0) : ((Math.random() * 0x7fffffff) | 0);
    this.map = genMap(this.seed);
    this.quota = quotaFor(this.meta.night, pc);
    this.phase = PHASE.SCAVENGE;
    this.timeLeft = PHASE_TIME.SCAVENGE;
    this.evacT = 0; this.haul = 0; this.enrage = false; this.pingT = 0;
    this.result = null; this.resultT = 0;
    this.items = []; this.monsters = []; this.smokes = []; this.decoys = []; this.noises = [];
    this.nextId = 1;

    const offs = [[-20, 6], [20, 6], [-20, -18], [20, -18]];
    let idx = 0;
    for (const p of this.players.values()) {
      const o = offs[idx % 4]; idx++;
      p.x = this.map.spawn.x + o[0]; p.y = this.map.spawn.y + o[1];
      p.aim = -Math.PI / 2; p.hp = PLAYER.HP; p.ghost = false; p.out = false; p.survived = false;
      p.bag = []; p.bagW = 0; p.stun = 0; p.invuln = 0; p.depositTotal = 0; p.pullT = 0; p.leverHold = false;
      p.cds = [0, 0, 0]; p.gcds = [0, 0, 0]; p.wardUsed = false; p.knock.x = 0; p.knock.y = 0; p.stepT = 0;
      p.ready = false;
      p.input.mx = 0; p.input.my = 0; p.input.sprint = false; p.input.aim = -Math.PI / 2;
    }

    const rng = mulberry32((this.seed ^ 0x9e3779b9) >>> 0);
    const count = Math.min(44, 24 + this.meta.night * 2);
    const cells = this.map.lootCells;
    const used = new Set();
    const totalW = SCRAP.reduce((a, s) => a + s.w, 0);
    let guard = 0;
    while (this.items.length < count && guard++ < 3000) {
      const c = cells[Math.floor(rng() * cells.length)];
      if (!c || used.has(c.tx + ',' + c.ty)) continue;
      used.add(c.tx + ',' + c.ty);
      let r = rng() * totalW, ty = 0;
      for (; ty < SCRAP.length - 1; ty++) { r -= SCRAP[ty].w; if (r <= 0) break; }
      this.items.push({ id: this.nextId++, ty, x: c.x + (rng() - 0.5) * 10, y: c.y + (rng() - 0.5) * 10 });
    }

    const roster = monsterRoster(this.meta.night, pc, this.meta.failStreak);
    const mcells = this.map.monsterCells;
    for (const kind of Object.keys(roster)) {
      for (let k = 0; k < roster[kind]; k++) this.spawnMonster(kind, mcells, rng);
    }
    this.emit('start', { night: this.meta.night, quota: this.quota, roster, pc });
  }

  spawnMonster(kind, cells, rng) {
    const def = MONSTERS[kind];
    if (!def || !cells.length) return null;
    let best = null;
    for (let t = 0; t < 5; t++) {
      const c = cells[Math.floor(rng() * cells.length)];
      if (!best || Math.hypot(c.x - this.map.spawn.x, c.y - this.map.spawn.y) > Math.hypot(best.x - this.map.spawn.x, best.y - this.map.spawn.y)) best = c;
    }
    const m = {
      id: this.nextId++, kind, x: best.x, y: best.y, aim: rng() * Math.PI * 2, r: def.r,
      state: 'patrol', stun: 0, target: null, path: [], pi: 0, repathT: rng() * 0.5,
      idleT: rng() * 1.4, lookT: 0, lostT: 0, attackCd: 0, see: null, growlCd: rng() * 1.5,
    };
    this.monsters.push(m);
    return m;
  }

  startEvac(auto) {
    if (this.phase !== PHASE.SCAVENGE) return;
    this.phase = PHASE.EVAC;
    this.enrage = true;
    this.evacT = auto ? PHASE_TIME.EVAC_AUTO : PHASE_TIME.EVAC_LEVER;
    this.noises.push({ x: this.map.lever.x, y: this.map.lever.y, r: 640, kind: 'lever' });
    for (const p of this.players.values()) { p.leverHold = false; p.pullT = 0; }
    this.emit('evac', { auto, t: this.evacT, player: null });
  }

  finishShift() {
    if (this.phase === PHASE.RESULT) return;
    for (const p of this.players.values()) {
      if (p.out) continue;
      if (p.ghost) { p.survived = false; continue; }
      if (this.inPad(p.x, p.y)) {
        p.survived = true; p.out = true;
        this.emit('extract', { pid: p.id, ok: true, x: p.x, y: p.y });
      } else {
        this.killPlayer(p, 'left');
      }
    }
    const rows = [...this.players.values()].map(p => ({
      id: p.id, name: p.name, ci: p.ci, dep: p.depositTotal, survived: p.survived, ghost: !p.survived,
    }));
    const success = this.haul >= this.quota;
    const bonus = success ? Math.round(this.quota * 0.15) : 0;
    this.meta.bank += this.haul + bonus;
    this.meta.failStreak = success ? 0 : Math.min(3, this.meta.failStreak + 1);
    this.meta.history.push({ night: this.meta.night, haul: this.haul, quota: this.quota, success });
    this.result = {
      night: this.meta.night, haul: this.haul, quota: this.quota, success, bonus, rows,
      bank: this.meta.bank, failStreak: this.meta.failStreak, nextNight: this.meta.night + 1,
      players: this.players.size,
    };
    this.phase = PHASE.RESULT;
    this.resultT = 0;
    this.emit('result', { success, haul: this.haul, quota: this.quota });
    this.persist();
  }

  returnToLobby() {
    if (this.phase !== PHASE.RESULT) return;
    this.meta.night = (this.meta.night || 1) + 1;
    this.toLobby();
    this.persist();
  }

  toLobby() {
    this.phase = PHASE.LOBBY;
    this.result = null; this.resultT = 0;
    this.items = []; this.monsters = []; this.smokes = []; this.decoys = []; this.noises = [];
    this.pingT = 0; this.enrage = false; this.haul = 0; this.timeLeft = 0; this.evacT = 0;
    for (const p of this.players.values()) {
      p.ghost = false; p.out = false; p.survived = false; p.hp = PLAYER.HP; p.bag = []; p.bagW = 0;
      p.ready = false; p.stun = 0; p.pullT = 0; p.leverHold = false; p.invuln = 0;
      p.cds = [0, 0, 0]; p.gcds = [0, 0, 0]; p.depositTotal = 0; p.knock.x = 0; p.knock.y = 0;
      p.input.mx = 0; p.input.my = 0; p.input.sprint = false;
    }
  }

  // ---------------- 道具动作 ----------------
  doPick(p) {
    if (p.ghost || p.out) return;
    if (this.phase !== PHASE.SCAVENGE && this.phase !== PHASE.EVAC) return;
    let best = null, bd = PLAYER.PICK_R * PLAYER.PICK_R;
    for (const it of this.items) {
      const d = (it.x - p.x) ** 2 + (it.y - p.y) ** 2;
      if (d < bd) { bd = d; best = it; }
    }
    if (!best) return;
    const def = SCRAP[best.ty];
    if (p.bagW + def.wt > this.bagSlots()) { this.emit('deny', { pid: p.id, reason: 'full' }); return; }
    this.items.splice(this.items.indexOf(best), 1);
    p.bag.push(best.ty); p.bagW += def.wt;
    this.emit('pick', { pid: p.id, ty: best.ty, x: p.x, y: p.y });
  }

  doDrop(p) {
    if (p.ghost || p.out || !p.bag.length) return;
    if (this.phase !== PHASE.SCAVENGE && this.phase !== PHASE.EVAC) return;
    const ty = p.bag.pop();
    p.bagW = Math.max(0, p.bagW - SCRAP[ty].wt);
    const nf = nearestFloor(this.map, Math.floor((p.x - Math.cos(p.aim) * 20) / TILE), Math.floor((p.y - Math.sin(p.aim) * 20) / TILE));
    const x = nf.tx * TILE + 16 + (Math.random() - 0.5) * 10;
    const y = nf.ty * TILE + 16 + (Math.random() - 0.5) * 10;
    this.items.push({ id: this.nextId++, ty, x, y });
    this.emit('drop', { pid: p.id, ty, x, y });
  }

  doUse(p, slot, tx, ty) {
    if (p.ghost || p.out) return;
    if (this.phase !== PHASE.SCAVENGE && this.phase !== PHASE.EVAC) return;
    const up = this.meta.upgrades;
    if (slot === 0) {
      if (!up.bar || p.cds[0] > 0) return;
      p.cds[0] = 1.2;
      let hit = null, hd = 72;
      for (const m of this.monsters) {
        const d = Math.hypot(m.x - p.x, m.y - p.y);
        if (d > hd) continue;
        const ang = Math.atan2(m.y - p.y, m.x - p.x);
        if (Math.abs(angDiff(ang, p.aim)) > 1.35) continue;
        hit = m; hd = d;
      }
      if (hit) {
        hit.stun = 2.9; hit.state = 'stunned'; hit.see = null; hit.path = []; hit.target = null;
        const ang = Math.atan2(hit.y - p.y, hit.x - p.x);
        moveCircle(this.map, hit, Math.cos(ang) * 26, Math.sin(ang) * 26, hit.r);
        this.noises.push({ x: hit.x, y: hit.y, r: 170, kind: 'clang' });
      }
      this.emit('swing', { pid: p.id, hit: hit ? hit.id : 0, kind: hit ? hit.kind : null, x: p.x, y: p.y, aim: p.aim });
    } else if (slot === 1) {
      if (!up.decoy || p.cds[1] > 0) return;
      p.cds[1] = 9;
      let dx = tx - p.x, dy = ty - p.y;
      let d = Math.hypot(dx, dy);
      if (!isFinite(d) || d < 1) { dx = Math.cos(p.aim); dy = Math.sin(p.aim); d = 1; }
      const reach = Math.min(d, 300);
      const nf = nearestFloor(this.map, Math.floor((p.x + dx / d * reach) / TILE), Math.floor((p.y + dy / d * reach) / TILE));
      const lx = nf.tx * TILE + 16, ly = nf.ty * TILE + 16;
      this.decoys.push({ id: this.nextId++, x: lx, y: ly, life: 6.2, pulseT: 0.05, owner: p.id });
      this.emit('throw', { pid: p.id, x: lx, y: ly });
    } else if (slot === 2) {
      if (!up.smoke || p.cds[2] > 0) return;
      p.cds[2] = 14;
      this.smokes.push({ x: p.x, y: p.y, r: 108, life: 6.5, max: 6.5 });
      this.emit('smoke', { pid: p.id, x: p.x, y: p.y });
    }
  }

  doGhost(p, ab, tx, ty) {
    if (!p.ghost || p.out) return;
    if (this.phase !== PHASE.SCAVENGE && this.phase !== PHASE.EVAC) return;
    if (ab < 0 || ab > 2 || p.gcds[ab] > 0) return;
    if (ab !== 2) {
      if (!isFinite(tx) || !isFinite(ty)) return;
      if (Math.hypot(tx - p.x, ty - p.y) > 560) return;
    }
    if (ab === 0) {
      const hits = [];
      for (const q of this.players.values()) {
        if (q.ghost || q.out || q.id === p.id) continue;
        if (Math.hypot(q.x - tx, q.y - ty) > 66) continue;
        let dx = tx - q.x, dy = ty - q.y;
        let d = Math.hypot(dx, dy);
        if (d < 6) { dx = q.x - p.x; dy = q.y - p.y; d = Math.hypot(dx, dy) || 1; }
        q.knock.x += dx / d * 340; q.knock.y += dy / d * 340;
        q.stun = Math.max(q.stun, 0.22);
        hits.push(q.id);
      }
      if (!hits.length) return;
      p.gcds[0] = GHOST_AB[0].cd;
      this.emit('shove', { pid: p.id, x: tx, y: ty, hits });
    } else if (ab === 1) {
      let dx = tx - p.x, dy = ty - p.y;
      const d = Math.hypot(dx, dy);
      if (d > 520) { tx = p.x + dx / d * 520; ty = p.y + dy / d * 520; }
      tx = clamp(tx, 8, this.map.w * TILE - 8);
      ty = clamp(ty, 8, this.map.h * TILE - 8);
      p.gcds[1] = GHOST_AB[1].cd;
      this.noises.push({ x: tx, y: ty, r: 260, kind: 'rattle' });
      this.emit('rattle', { pid: p.id, x: tx, y: ty });
    } else {
      p.gcds[2] = GHOST_AB[2].cd;
      this.pingT = 5.5;
      this.emit('beacon', { pid: p.id });
    }
  }

  // ---------------- 伤害 / 死亡 ----------------
  hurtPlayer(p, dmg, fromX, fromY) {
    if (p.ghost || p.out || p.invuln > 0) return;
    if ((this.meta.upgrades.ward || 0) > 0 && !p.wardUsed && p.hp <= dmg) {
      p.wardUsed = true; p.hp = 1; p.invuln = 1.8;
      const dx = p.x - fromX, dy = p.y - fromY, d = Math.hypot(dx, dy) || 1;
      p.knock.x = dx / d * 300; p.knock.y = dy / d * 300;
      p.stun = 0.2;
      this.emit('ward', { pid: p.id, x: p.x, y: p.y });
      return;
    }
    p.hp -= dmg;
    p.invuln = 1.5;
    const dx = p.x - fromX, dy = p.y - fromY, d = Math.hypot(dx, dy) || 1;
    p.knock.x = dx / d * 300; p.knock.y = dy / d * 300;
    p.stun = Math.max(p.stun, 0.25);
    p.leverHold = false;
    this.emit('hit', { pid: p.id, x: p.x, y: p.y, dmg, dead: p.hp <= 0 });
    if (p.hp <= 0) this.killPlayer(p, 'monster');
  }

  killPlayer(p, cause) {
    if (p.ghost) return;
    p.ghost = true; p.hp = 0; p.stun = 0; p.pullT = 0; p.leverHold = false;
    const drops = [];
    for (const ty of p.bag) {
      const nf = nearestFloor(this.map, Math.floor(p.x / TILE), Math.floor(p.y / TILE));
      const x = nf.tx * TILE + 16 + (Math.random() - 0.5) * 18;
      const y = nf.ty * TILE + 16 + (Math.random() - 0.5) * 18;
      this.items.push({ id: this.nextId++, ty, x, y });
      drops.push(ty);
    }
    p.bag = []; p.bagW = 0;
    this.emit('death', { pid: p.id, x: p.x, y: p.y, cause: cause || 'monster', drops });
  }

  // ---------------- 主循环 ----------------
  tick(dt) {
    if (this.phase === PHASE.LOBBY) return;
    dt = Math.min(0.05, dt);
    if (this.phase === PHASE.RESULT) {
      this.resultT += dt;
      if (this.resultT >= PHASE_TIME.RESULT_AUTO) this.returnToLobby();
      return;
    }
    this.tickN++;
    const map = this.map;

    for (const p of this.players.values()) {
      for (let i = 0; i < 3; i++) {
        if (p.cds[i] > 0) p.cds[i] = Math.max(0, p.cds[i] - dt);
        if (p.gcds[i] > 0) p.gcds[i] = Math.max(0, p.gcds[i] - dt);
      }
      if (p.stun > 0) p.stun = Math.max(0, p.stun - dt);
      if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    }

    for (const p of this.players.values()) this.tickPlayer(p, dt);

    // 诱饵 / 烟幕 / 报点
    for (const d of this.decoys) {
      d.life -= dt; d.pulseT -= dt;
      if (d.pulseT <= 0) {
        d.pulseT = 1.25;
        this.noises.push({ x: d.x, y: d.y, r: 315, kind: 'decoy' });
        this.emit('decoyPulse', { x: d.x, y: d.y });
      }
    }
    if (this.decoys.length) this.decoys = this.decoys.filter(d => d.life > 0);
    for (const s of this.smokes) s.life -= dt;
    if (this.smokes.length) this.smokes = this.smokes.filter(s => s.life > 0);
    if (this.pingT > 0) this.pingT = Math.max(0, this.pingT - dt);

    // 全员失联 → 直接结算
    let living = 0;
    for (const p of this.players.values()) if (!p.ghost && !p.out) living++;
    if (living === 0) { this.finishShift(); this.noises.length = 0; return; }

    // 怪物
    for (const m of this.monsters) this.tickMonster(m, dt);
    for (let i = 0; i < this.monsters.length; i++) {
      for (let j = i + 1; j < this.monsters.length; j++) {
        const a = this.monsters[i], b = this.monsters[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const min = a.r + b.r + 2;
        const d = Math.hypot(dx, dy);
        if (d > 0.01 && d < min) {
          const push = (min - d) * 0.5, ux = dx / d, uy = dy / d;
          moveCircle(this.map, a, -ux * push, -uy * push, a.r);
          moveCircle(this.map, b, ux * push, uy * push, b.r);
        }
      }
    }
    this.noises.length = 0;

    // 阶段计时
    if (this.phase === PHASE.SCAVENGE) {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) { this.timeLeft = 0; this.startEvac(true); }
    } else if (this.phase === PHASE.EVAC) {
      this.evacT -= dt;
      if (this.evacT <= 0) { this.evacT = 0; this.finishShift(); }
    }
    // 地图引用占位（lint 友好）
    void map;
  }

  tickPlayer(p, dt) {
    if (p.out) return;
    const map = this.map;
    p.aim = p.input.aim;

    // 击退
    if (p.knock.x !== 0 || p.knock.y !== 0) {
      if (p.ghost) {
        p.x += p.knock.x * dt; p.y += p.knock.y * dt;
      } else {
        moveCircle(map, p, p.knock.x * dt, p.knock.y * dt, PLAYER.R);
      }
      const f = Math.exp(-6.5 * dt);
      p.knock.x *= f; p.knock.y *= f;
      if (Math.abs(p.knock.x) + Math.abs(p.knock.y) < 4) { p.knock.x = 0; p.knock.y = 0; }
    }

    let mx = p.input.mx, my = p.input.my;
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    const moving = ml > 0.05 && p.stun <= 0;

    if (p.ghost) {
      if (moving) {
        p.x += mx * PLAYER.GHOST_SPEED * dt;
        p.y += my * PLAYER.GHOST_SPEED * dt;
      }
      p.x = clamp(p.x, 6, map.w * TILE - 6);
      p.y = clamp(p.y, 6, map.h * TILE - 6);
      if (p.pullT > 0) p.pullT = Math.max(0, p.pullT - dt * 3);
      return;
    }

    // 撤离闸：贴近闸门 + 按住
    const nearLever = Math.hypot(p.x - map.lever.x, p.y - map.lever.y) < 58;
    if (this.phase === PHASE.SCAVENGE && p.leverHold && nearLever) {
      p.pullT += dt;
      if (p.pullT >= PHASE_TIME.LEVER_HOLD) { this.startEvac(false); return; }
    } else if (p.pullT > 0) {
      p.pullT = Math.max(0, p.pullT - dt * 3);
    }
    if (!nearLever && p.leverHold) p.leverHold = false;

    // 移动
    if (moving) {
      const up = this.meta.upgrades;
      let spd = PLAYER.SPEED * (1 + 0.10 * (up.boots || 0));
      spd *= Math.max(0.72, 1 - PLAYER.WEIGHT_SLOW * p.bagW);
      if (p.input.sprint) spd *= PLAYER.SPRINT;
      moveCircle(map, p, mx * spd * dt, my * spd * dt, PLAYER.R);

      p.stepT -= dt;
      if (p.stepT <= 0) {
        p.stepT = p.input.sprint ? 0.27 : 0.36;
        const r = (p.input.sprint ? PLAYER.STEP_SPRINT : PLAYER.STEP_WALK) * Math.pow(0.7, up.hush || 0);
        this.noises.push({ x: p.x, y: p.y, r, kind: 'step', pid: p.id });
      }
    } else {
      p.stepT = 0.12;
    }

    // 进门自动入库
    if (p.bag.length && (this.phase === PHASE.SCAVENGE || this.phase === PHASE.EVAC) && this.inPad(p.x, p.y)) {
      let total = 0;
      const items = [];
      for (const ty of p.bag) { total += scrapValue(ty, this.meta.night); items.push(ty); }
      this.haul += total;
      p.depositTotal += total;
      p.bag = []; p.bagW = 0;
      this.emit('deposit', { pid: p.id, total, x: p.x, y: p.y, items });
    }
  }

  losBlockedBySmoke(x0, y0, x1, y1) {
    for (const s of this.smokes) {
      if (s.life > 0 && segCircle(x0, y0, x1, y1, s.x, s.y, s.r * 0.86)) return true;
    }
    return false;
  }

  pickPatrolCell(m) {
    const cells = this.map.monsterCells;
    if (!cells.length) return null;
    let best = null, bestD = -1;
    for (let t = 0; t < 5; t++) {
      const c = cells[Math.floor(Math.random() * cells.length)];
      const d = Math.hypot(c.x - m.x, c.y - m.y);
      if (d > 140 && d > bestD) { best = c; bestD = d; }
    }
    return best || cells[Math.floor(Math.random() * cells.length)];
  }

  tickMonster(m, dt) {
    const def = MONSTERS[m.kind];
    if (!def) return;
    if (m.stun > 0) {
      m.stun -= dt;
      if (m.stun <= 0) { m.stun = 0; m.state = 'investigate'; m.target = { x: m.x, y: m.y }; m.lookT = 1.1; m.path = []; }
      return;
    }
    const heat = this.phase === PHASE.EVAC ? 1 : clamp(1 - this.timeLeft / PHASE_TIME.SCAVENGE, 0, 1);
    const grow = 1 + 0.12 * heat + 0.04 * (this.meta.night - 1) + (this.phase === PHASE.EVAC ? 0.15 : 0);
    const hearMul = def.hear * (1 + 0.1 * heat) * (this.phase === PHASE.EVAC ? 1.2 : 1);
    if (m.attackCd > 0) m.attackCd -= dt;
    if (m.growlCd > 0) m.growlCd -= dt;

    // ---- 视觉 ----
    let seen = null, seenD = Infinity;
    if (def.sight > 0) {
      for (const p of this.players.values()) {
        if (p.ghost || p.out || this.inSafe(p.x, p.y)) continue;
        const d = Math.hypot(p.x - m.x, p.y - m.y);
        if (d > def.sight * (0.9 + 0.1 * grow)) continue;
        if (d > 66) {
          const ang = Math.atan2(p.y - m.y, p.x - m.x);
          if (Math.abs(angDiff(ang, m.aim)) > def.fov / 2) continue;
        }
        if (!lineClear(this.map, m.x, m.y, p.x, p.y)) continue;
        if (this.losBlockedBySmoke(m.x, m.y, p.x, p.y)) continue;
        if (d < seenD) { seen = p; seenD = d; }
      }
    }

    // ---- 听觉 ----
    let heard = null, heardD = Infinity;
    for (const nz of this.noises) {
      if (this.inSafe(nz.x, nz.y)) continue;
      const d = Math.hypot(nz.x - m.x, nz.y - m.y);
      if (d > nz.r * hearMul) continue;
      if (d < heardD) { heard = nz; heardD = d; }
    }

    if (seen) {
      if (m.state !== 'chase' && m.growlCd <= 0) {
        this.emit('growl', { id: m.id, x: m.x, y: m.y, kind: m.kind });
        m.growlCd = 3;
      }
      m.state = 'chase';
      m.see = seen.id;
      m.target = { x: seen.x, y: seen.y };
      m.lostT = 0;
    } else {
      m.see = null;
      if (m.kind === 'listener') {
        if (heard) {
          if (m.state !== 'chase') {
            if (m.growlCd <= 0) { this.emit('growl', { id: m.id, x: m.x, y: m.y, kind: m.kind }); m.growlCd = 2.5; }
            m.state = 'chase';
            m.repathT = Math.min(m.repathT, 0.05);
          }
          m.target = { x: heard.x, y: heard.y };
          m.lostT = 0;
        } else if (m.state === 'chase') {
          m.lostT += dt;
          if (m.lostT > 2.2) { m.state = 'investigate'; m.lookT = 2.0; m.lostT = 0; m.path = []; }
        }
      } else {
        if (m.state === 'chase') {
          m.lostT += dt;
          if (m.lostT > 2.4) { m.state = 'investigate'; m.lookT = 2.2; m.lostT = 0; m.path = []; }
        } else if (heard) {
          if (m.state !== 'investigate' || !m.target || Math.hypot(heard.x - m.target.x, heard.y - m.target.y) > 52) {
            m.state = 'investigate';
            m.target = { x: heard.x, y: heard.y };
            m.lookT = 2.6;
          }
          if (m.growlCd <= 0 && (heard.kind !== 'step' || heardD < 170)) {
            this.emit('growl', { id: m.id, x: m.x, y: m.y, kind: m.kind, soft: true });
            m.growlCd = 4;
          }
        }
      }
    }

    // ---- 行动 ----
    if (m.state === 'chase') {
      const tgt = m.target;
      m.aim = turnToward(m.aim, Math.atan2(tgt.y - m.y, tgt.x - m.x), dt * 7);
      m.repathT -= dt;
      if (m.repathT <= 0) {
        m.repathT = 0.3 + (m.id % 5) * 0.04;
        m.path = findPath(this.map, m.x, m.y, tgt.x, tgt.y, 5000, this._avoidSafe);
        m.pi = 0;
      }
      this.followPath(m, def.chase * grow, dt);

      if (m.kind === 'listener' && Math.hypot(tgt.x - m.x, tgt.y - m.y) < 26) {
        m.state = 'investigate'; m.lookT = 1.7; m.lostT = 0; m.path = [];
      }
      if (m.attackCd <= 0) {
        let victim = null, vd = Infinity;
        for (const p of this.players.values()) {
          if (p.ghost || p.out || this.inSafe(p.x, p.y)) continue;
          const d = Math.hypot(p.x - m.x, p.y - m.y);
          if (d < m.r + PLAYER.R + 8 && d < vd) { vd = d; victim = p; }
        }
        if (victim) {
          m.attackCd = def.atkCd;
          m.aim = Math.atan2(victim.y - m.y, victim.x - m.x);
          this.emit('claw', { id: m.id, kind: m.kind, x: m.x, y: m.y, aim: m.aim, pid: victim.id });
          this.hurtPlayer(victim, def.dmg, m.x, m.y);
        }
      }
    } else if (m.state === 'investigate') {
      if (!m.target) m.target = { x: m.x, y: m.y };
      const d = Math.hypot(m.target.x - m.x, m.target.y - m.y);
      if (d > 18) {
        m.repathT -= dt;
        if (m.repathT <= 0 || !m.path.length) {
          m.repathT = 0.55;
          m.path = findPath(this.map, m.x, m.y, m.target.x, m.target.y, 5000, this._avoidSafe);
          m.pi = 0;
        }
        m.aim = turnToward(m.aim, Math.atan2(m.target.y - m.y, m.target.x - m.x), dt * 6);
        this.followPath(m, def.patrol * (0.9 + 0.15 * grow), dt);
      } else {
        m.lookT -= dt;
        m.aim += dt * 1.35;
        if (m.lookT <= 0) { m.state = 'patrol'; m.target = null; m.path = []; m.idleT = 0.3 + Math.random() * 0.6; }
      }
    } else { // patrol
      if (!m.target) {
        m.idleT -= dt;
        if (m.idleT <= 0) {
          const c = this.pickPatrolCell(m);
          if (c) {
            m.target = { x: c.x, y: c.y };
            m.path = findPath(this.map, m.x, m.y, c.x, c.y, 5000, this._avoidSafe);
            m.pi = 0; m.repathT = 0.6;
          } else m.idleT = 1;
        }
      } else {
        const d = Math.hypot(m.target.x - m.x, m.target.y - m.y);
        if (d < 20) {
          m.target = null; m.path = []; m.idleT = 0.8 + Math.random() * 1.9;
        } else {
          m.repathT -= dt;
          if (m.repathT <= 0 || !m.path.length) {
            m.repathT = 0.65;
            m.path = findPath(this.map, m.x, m.y, m.target.x, m.target.y, 5000, this._avoidSafe);
            m.pi = 0;
            if (!m.path.length && d > 26) { m.target = null; m.idleT = 0.4; return; }
          }
          m.aim = turnToward(m.aim, Math.atan2(m.target.y - m.y, m.target.x - m.x), dt * 4);
          this.followPath(m, def.patrol * (0.9 + 0.1 * grow), dt);
        }
      }
    }
  }

  followPath(m, speed, dt) {
    if (m.path && m.pi < m.path.length) {
      // 一次 tick 最多推进两个路点，避免到点后停顿
      for (let k = 0; k < 2; k++) {
        if (m.pi >= m.path.length) return;
        const wp = m.path[m.pi];
        const dx = wp.x - m.x, dy = wp.y - m.y;
        const d = Math.hypot(dx, dy);
        if (d < 7) { m.pi++; continue; }
        const step = Math.min(d, speed * dt);
        moveCircle(this.map, m, dx / d * step, dy / d * step, m.r);
        return;
      }
      return;
    }
    if (m.target) {
      const dx = m.target.x - m.x, dy = m.target.y - m.y;
      const d = Math.hypot(dx, dy);
      if (d > 2) {
        const step = Math.min(d, speed * dt);
        moveCircle(this.map, m, dx / d * step, dy / d * step, m.r);
      }
    }
  }

  // ---------------- 快照 ----------------
  snapshot() {
    const host = this.hostId();
    const players = [];
    for (const p of this.players.values()) {
      players.push({
        id: p.id, name: p.name, ci: p.ci, x: r1(p.x), y: r1(p.y), aim: r2(p.aim),
        hp: p.hp, ghost: p.ghost, out: p.out, ready: p.ready, host: p.id === host,
        bag: p.bag.slice(), bagW: p.bagW, stun: r2(p.stun), pullT: r2(p.pullT),
        cds: [r2(p.cds[0]), r2(p.cds[1]), r2(p.cds[2])],
        gcds: [r2(p.gcds[0]), r2(p.gcds[1]), r2(p.gcds[2])],
        dep: p.depositTotal, ward: p.wardUsed, inv: r2(p.invuln),
      });
    }
    const monsters = this.monsters.map(m => ({
      id: m.id, k: m.kind, x: r1(m.x), y: r1(m.y), aim: r2(m.aim),
      st: m.stun > 0 ? 'stunned' : m.state, see: !!m.see,
    }));
    const items = this.items.map(it => ({ id: it.id, ty: it.ty, x: r1(it.x), y: r1(it.y) }));
    return {
      t: 's', tick: this.tickN, phase: this.phase, seed: this.seed,
      night: this.meta.night, bank: this.meta.bank, quota: this.quota,
      up: UPGRADES.map(u => this.meta.upgrades[u.id] || 0),
      failStreak: this.meta.failStreak,
      timeLeft: r1(Math.max(0, this.timeLeft)), evacT: r1(Math.max(0, this.evacT)),
      haul: this.haul, enrage: this.enrage, pingT: r2(this.pingT),
      players, monsters, items,
      smokes: this.smokes.map(s => ({ x: r1(s.x), y: r1(s.y), r: s.r, life: r1(s.life) })),
      decoys: this.decoys.map(d => ({ x: r1(d.x), y: r1(d.y) })),
      res: this.result,
    };
  }
}
