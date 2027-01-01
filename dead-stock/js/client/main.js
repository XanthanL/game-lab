// 死库存 · 客户端主控：界面切换、输入、预测、事件→音效、循环

import { Renderer } from './render.js';
import { AudioSys } from './audio.js';
import { LocalTransport, WsTransport, defaultServerUrl } from './net.js';
import {
  PHASE, PLAYER, UPGRADES, PLAYER_COLORS,
  quotaFor, monsterRoster, nextCost, sellValue, clamp, TILE,
} from '../sim/data.js';
import { moveCircle } from '../sim/physics.js';

const $ = (s) => document.querySelector(s);

const renderer = new Renderer($('#game'));
const audio = new AudioSys();

const app = {
  screen: 'title',
  transport: null,
  mode: null,
  id: null,
  room: null,
  local: false,
  snap: null,
  pred: { x: 0, y: 0, init: false },
  keys: new Set(),
  mouse: { x: window.innerWidth / 2, y: window.innerHeight / 2 },
  cursor: { x: 0, y: 0, cx: 0, cy: 0 },
  inAcc: 0,
  leverHeld: false,
  helpOpen: false,
  evacBeepSec: -1,
  evacAlarmOn: false,
  resetArmed: false,
  muted: false,
};

// ---------------------------------------------------------------- 小工具
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function pad2(n) { return String(n).padStart(2, '0'); }
function setTitleMsg(text, ok) {
  const el = $('#title-msg');
  el.textContent = text || '';
  el.className = 'msg' + (ok ? ' ok' : '');
}
function showConnect(text) {
  $('#conn-text').textContent = text || '正在连接…';
  $('#ov-connect').classList.add('open');
}
function hideConnect() { $('#ov-connect').classList.remove('open'); }
function showScreen(name) {
  app.screen = name;
  document.body.dataset.screen = name;
}
function getName() {
  const v = $('#in-name').value.trim().slice(0, 10);
  return v || '夜班工 ' + pad2(10 + Math.floor(Math.random() * 89));
}
function pname(pid) {
  const p = app.snap && app.snap.players.find((q) => q.id === pid);
  return p ? p.name : '队友';
}
function myOwn() {
  return app.snap ? app.snap.players.find((p) => p.id === app.id) : null;
}
function ownXY() {
  if (app.pred.init) return { x: app.pred.x, y: app.pred.y };
  const own = myOwn();
  return own ? { x: own.x, y: own.y } : { x: 0, y: 0 };
}
function evPos(x, y) {
  const o = ownXY();
  const d = Math.hypot(x - o.x, y - o.y);
  return {
    d,
    vol: clamp(1 - d / 850, 0, 1),
    pan: clamp((x - o.x) / 520, -0.75, 0.75),
  };
}

// ---------------------------------------------------------------- 传输与阶段
function cleanupTransport() {
  if (app.transport) { try { app.transport.close(); } catch { /* ignore */ } }
  app.transport = null;
  app.mode = null;
  app.id = null;
  app.room = null;
  app.local = false;
  app.snap = null;
  app.pred.init = false;
  app.leverHeld = false;
  app.evacAlarmOn = false;
  app.resetArmed = false;
  app.keys.clear();
  audio.evacAlarm(false);
  audio.ambience(0);
}

function appToTitle(msg) {
  cleanupTransport();
  showScreen('title');
  hideConnect();
  if (msg) setTitleMsg(msg); else setTitleMsg('');
}

function makeCbs() {
  return {
    onHello(m) {
      app.id = m.id;
      app.room = m.room;
      app.local = !!m.local;
      app.snap = null;
      app.pred.init = false;
      app.leverHeld = false;
      app.evacBeepSec = -1;
      try { localStorage.setItem('dead-stock-name', $('#in-name').value.trim()); } catch { /* ignore */ }
      hideConnect();
      setTitleMsg('');
      audio.init();
    },
    onSnapshot(s) { handleSnapshot(s); },
    onEvents(evs) { handleEvents(evs); },
    onError(msg, code) {
      hideConnect();
      if (!app.id) {
        cleanupTransport();
        showScreen('title');
        setTitleMsg(msg || '连接失败');
      } else {
        appToTitle(msg || '连接被拒绝');
      }
      void code;
    },
    onClose() {
      if (app.id) appToTitle('连接断开了：服务端停止或网络中断');
    },
  };
}

function startLocal() {
  audio.init();
  hideConnect();
  setTitleMsg('');
  cleanupTransport();
  app.mode = 'local';
  const t = new LocalTransport();
  app.transport = t;
  t.connect({ name: getName() }, makeCbs());
}

function startWs(create, code) {
  audio.init();
  audio.uiClick();
  const server = $('#in-srv').value.trim() || defaultServerUrl();
  cleanupTransport();
  app.mode = 'ws';
  showConnect(create ? '正在创建联机房间…' : `正在加入房间 ${code}…`);
  const t = new WsTransport();
  app.transport = t;
  t.connect({ name: getName(), create, room: code, server }, makeCbs());
}

function handleSnapshot(s) {
  app.snap = s;
  renderer.setMyId(app.id);
  renderer.setSnapshot(s);
  const own = s.players.find((p) => p.id === app.id);
  const inShift = s.phase === PHASE.SCAVENGE || s.phase === PHASE.EVAC;
  if (inShift && own && !own.out) {
    if (!app.pred.init) {
      app.pred.x = own.x; app.pred.y = own.y; app.pred.init = true;
      renderer.resetLocal(own);
    } else {
      const err = Math.hypot(own.x - app.pred.x, own.y - app.pred.y);
      if (err > 70) { app.pred.x = own.x; app.pred.y = own.y; }
      else if (err > 0.5) {
        app.pred.x += (own.x - app.pred.x) * 0.12;
        app.pred.y += (own.y - app.pred.y) * 0.12;
      }
    }
  }
  if (s.phase === PHASE.LOBBY) {
    if (app.screen !== 'lobby') enterLobby();
    updateLobby(s);
  } else if (inShift) {
    if (app.screen !== 'game') enterGame();
    if (s.phase === PHASE.EVAC && !app.evacAlarmOn) {
      app.evacAlarmOn = true;
      app.evacBeepSec = -1;
      audio.evacAlarm(true);
    } else if (s.phase === PHASE.SCAVENGE && app.evacAlarmOn) {
      app.evacAlarmOn = false;
      audio.evacAlarm(false);
    }
  } else if (s.phase === PHASE.RESULT) {
    if (app.screen !== 'result') enterResult(s);
    else updateResultActions(s);
  }
}

function enterLobby() {
  showScreen('lobby');
  hideConnect();
  audio.evacAlarm(false);
  app.evacAlarmOn = false;
  audio.ambience(0);
  app.keys.clear();
  app.leverHeld = false;
  app.resetArmed = false;
  $('#lb-hint').classList.remove('warn');
}

function enterGame() {
  showScreen('game');
  hideConnect();
  audio.ambience(1);
  app.leverHeld = false;
}

function enterResult(s) {
  showScreen('result');
  hideConnect();
  audio.ambience(0);
  audio.evacAlarm(false);
  app.evacAlarmOn = false;
  app.keys.clear();
  if (app.leverHeld && app.transport) { app.leverHeld = false; app.transport.send({ t: 'act', a: 'lever', on: false }); }
  if (app.transport) app.transport.send({ t: 'in', mx: 0, my: 0, sprint: false });
  const r = s.res;
  if (r) {
    renderResult(r, s);
    audio.stamp(r.success);
  } else {
    updateResultActions(s);
  }
}

// ---------------------------------------------------------------- 大厅 DOM
function updateLobby(s) {
  const me = s.players.find((p) => p.id === app.id);
  const isHost = !!(me && me.host);
  const night = s.night || 1;

  $('#lb-night').textContent = night;
  $('#lb-bank').textContent = s.bank;
  const rw = $('#lb-roomwrap');
  if (app.local) {
    rw.classList.add('solo');
    $('#lb-room').textContent = '单机';
  } else {
    rw.classList.remove('solo');
    $('#lb-room').textContent = app.room || '—';
  }
  $('#lb-count').textContent = `${s.players.length} / 4`;

  // 名单
  let crew = '';
  for (const p of s.players) {
    const col = PLAYER_COLORS[p.ci % 4];
    const tags = [];
    if (p.host) tags.push('<span class="ctag host">发令</span>');
    if (p.id === app.id) tags.push('<span class="ctag you">你</span>');
    if (!p.host) tags.push(p.ready ? '<span class="ctag ready">已准备</span>' : '<span class="ctag">未准备</span>');
    crew += `<li><span class="dot" style="color:${col}"></span><span class="cname">${esc(p.name)}</span>${tags.join('')}</li>`;
  }
  for (let i = s.players.length; i < 4; i++) crew += '<li class="empty">空位 · 等队友</li>';
  $('#lb-crew').innerHTML = crew;

  // 简报
  const pc = Math.max(1, s.players.length);
  const quota = quotaFor(night, pc);
  const roster = monsterRoster(night, pc, s.failStreak);
  $('#lb-quota').textContent = '¥' + quota;
  $('#lb-threat').innerHTML =
    `${roster.crawler} 理货员 · ${roster.listener} 挂账者 · ${roster.stalker} 尾货吞噬者` +
    (s.failStreak > 0 ? ` <span class="warn">（追责 +${Math.min(2, s.failStreak)} 理货员）</span>` : '');

  // 商店
  let shop = '';
  UPGRADES.forEach((u, i) => {
    const lv = s.up[i] || 0;
    const cost = nextCost(u, lv);
    const sv = sellValue(u, lv);
    const maxed = cost == null;
    const poor = cost != null && s.bank < cost;
    let pips = '';
    for (let k = 0; k < u.costs.length; k++) pips += `<i class="${k < lv ? 'on' : ''}"></i>`;
    shop += `<div class="card${maxed ? ' maxed' : ''}">
      <div class="c-top"><span class="c-name">${esc(u.zh)}</span><span class="pips">${pips}</span></div>
      <div class="c-desc">${esc(u.desc)}</div>
      <div class="c-buy">
        ${maxed ? '<span class="c-price max">已满级</span>' : `<span class="c-price${poor ? ' poor' : ''}">¥${cost}</span><button type="button" data-buy="${u.id}"${poor ? ' disabled' : ''}>采购</button>`}
        ${lv > 0 ? `<button type="button" class="sell" data-sell="${u.id}" title="回收最后一层，返还一半">回收 +¥${sv}</button>` : ''}
      </div>
    </div>`;
  });
  $('#lb-shop').innerHTML = shop;

  // 底部按钮
  const readyBtn = $('#btn-ready');
  const startBtn = $('#btn-start');
  const resetBtn = $('#btn-reset');
  const hint = $('#lb-hint');
  resetBtn.classList.toggle('hidden', !app.local);
  resetBtn.textContent = app.resetArmed ? '再点一次确认重置' : '重置值班记录';
  hint.classList.remove('warn');

  if (app.local) {
    readyBtn.classList.add('hidden');
    startBtn.classList.remove('hidden');
    startBtn.textContent = '下仓';
    startBtn.disabled = false;
    hint.innerHTML = `单人值班 · 第 <b>${night}</b> 夜。买好装备就下仓；<kbd>Esc</kbd> 看说明。`;
  } else if (isHost) {
    readyBtn.classList.add('hidden');
    startBtn.classList.remove('hidden');
    const allReady = s.players.every((p) => p.id === app.id || p.ready);
    startBtn.disabled = !allReady;
    startBtn.textContent = allReady ? '开始夜班' : '等队友准备';
    hint.innerHTML = allReady
      ? '全员就绪。点「开始夜班」发船。'
      : `把房间码 <b>${esc(app.room || '')}</b> 发给队友（最多 4 人）；所有人点「准备」后可发船。`;
    hint.classList.toggle('warn', !allReady);
  } else {
    startBtn.classList.add('hidden');
    readyBtn.classList.remove('hidden');
    const myReady = !!(me && me.ready);
    readyBtn.textContent = myReady ? '取消准备' : '准备';
    hint.innerHTML = myReady
      ? '已准备，等房主发船。'
      : `房间码 <b>${esc(app.room || '')}</b> · 先采购装备，好了点「准备」。`;
  }
}

// ---------------------------------------------------------------- 结算 DOM
function renderResult(r, s) {
  const no = String(1000 + ((r.night * 137 + r.haul * 7 + r.players * 13) % 9000));
  $('#res-meta').textContent = `三号仓 · 第 ${r.night} 夜 · 单号 NO.${no}`;
  let rows = '';
  for (const row of r.rows) {
    const col = PLAYER_COLORS[row.ci % 4];
    const me = row.id === app.id;
    rows += `<div class="r-row${me ? ' me' : ''}">
      <span class="rn"><i style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${col};margin-right:6px"></i>${esc(row.name)}${me ? '（你）' : ''}</span>
      <span class="rd">¥${row.dep}</span>
      <span class="rs ${row.survived ? 'ok' : 'gone'}">${row.survived ? '撤离' : '失联 → 残响'}</span>
    </div>`;
  }
  $('#res-rows').innerHTML = rows;
  $('#res-haul').textContent = '¥' + r.haul;
  $('#res-quota').textContent = '¥' + r.quota;
  $('#res-bonus').textContent = r.bonus > 0 ? '+¥' + r.bonus : '—';
  $('#res-bank').textContent = '¥' + r.bank;
  const st = $('#res-stamp');
  st.textContent = r.success ? '达标' : '未达标';
  st.className = 'stamp ' + (r.success ? 'ok' : 'fail');
  // 触发重放动画
  void st.offsetWidth;
  st.classList.add('show');
  const nextQ = quotaFor(r.nextNight, r.players);
  let foot = `下一班：第 ${r.nextNight} 夜 · 指标 ¥${nextQ}`;
  if (!r.success) foot += ` · 未达标追责：下一班多 ${Math.min(2, r.failStreak)} 只理货员`;
  else foot += ` · 本班已入账 ¥${r.haul + r.bonus}`;
  $('#res-foot').textContent = foot;
  void s;
  updateResultActions(s);
}

function updateResultActions(s) {
  const me = s.players.find((p) => p.id === app.id);
  const isHost = !!(me && me.host);
  const btn = $('#btn-continue');
  btn.classList.toggle('hidden', !isHost);
  $('#res-wait').textContent = isHost
    ? '点「返回值班舱」进入下一夜（45 秒后自动返回）'
    : '等房主返回值班舱…（45 秒后自动返回）';
}

// ---------------------------------------------------------------- 事件 → 音效 / 提示
function handleEvents(evs) {
  if (!Array.isArray(evs)) evs = [evs];
  renderer.onEvents(evs);
  for (const e of evs) {
    switch (e.k) {
      case 'deposit':
        audio.deposit();
        if (e.pid !== app.id) renderer.notify(`${pname(e.pid)} 入库 +¥${e.total}`, '#e7c14a');
        break;
      case 'pick': audio.pickup(); break;
      case 'drop': audio.deny(); break;
      case 'deny':
        if (e.pid === app.id) {
          audio.deny();
          if (e.reason === 'full') renderer.notify('背包已满 · 按 Q 丢下最后一件', '#e7c14a');
          else if (e.reason === 'poor') renderer.notify('公款不够', '#e0503a');
          else if (e.reason === 'notready') renderer.notify('还有队友没准备', '#e0503a');
        }
        break;
      case 'hit': {
        const pi = evPos(e.x, e.y);
        audio.hurt(pi.pan);
        if (e.pid !== app.id) renderer.notify(`${pname(e.pid)} 挨了一下`, '#e0503a');
        break;
      }
      case 'death':
        audio.death();
        if (e.pid === app.id) renderer.notify('你倒下了 · 现在是残响（1 推搡 / 2 敲击 / 3 报点）', '#9fb7ff');
        else renderer.notify(`${pname(e.pid)} 失联，变成残响`, '#9fb7ff');
        break;
      case 'ward':
        audio.ward();
        renderer.notify(`${pname(e.pid)} 的护身符碎了`, '#63b7aa');
        break;
      case 'swing':
        audio.swing();
        if (e.hit) audio.clang();
        break;
      case 'claw': {
        const pi = evPos(e.x, e.y);
        audio.claw(pi.pan);
        break;
      }
      case 'growl': {
        const pi = evPos(e.x, e.y);
        audio.growl(e.kind, 0.28 + 0.72 * pi.vol, pi.pan, e.soft);
        break;
      }
      case 'throw': audio.throwWhistle(); break;
      case 'decoyPulse': {
        const pi = evPos(e.x, e.y);
        audio.decoyPulse(0.3 + 0.7 * pi.vol, pi.pan);
        break;
      }
      case 'smoke': {
        const pi = evPos(e.x, e.y);
        audio.smoke(pi.pan);
        break;
      }
      case 'shove':
        audio.shove(0);
        if (e.pid !== app.id) renderer.notify(`${pname(e.pid)} 推了人一把`, '#9fb7ff');
        break;
      case 'rattle': {
        const pi = evPos(e.x, e.y);
        audio.rattle(pi.pan);
        if (e.pid !== app.id) renderer.notify('有残响在敲东西…', '#9fb7ff');
        break;
      }
      case 'beacon':
        audio.beacon();
        renderer.notify('残响报点：怪物位置标出 5 秒', '#9fb7ff');
        break;
      case 'evac':
        audio.lever();
        break;
      case 'extract':
        audio.pickup();
        if (e.pid !== app.id) renderer.notify(`${pname(e.pid)} 已撤离`, '#63b7aa');
        break;
      case 'buy': audio.buy(); break;
      case 'sell': audio.sell(); break;
      case 'start': audio.lever(); break;
      default: break;
    }
  }
}

// ---------------------------------------------------------------- 游戏帧
function triggerSlot(n, own) {
  if (!app.snap) return;
  const phase = app.snap.phase;
  if (phase !== PHASE.SCAVENGE && phase !== PHASE.EVAC) return;
  const cw = renderer.toWorld(app.mouse.x, app.mouse.y);
  if (own.ghost) {
    if (!own.out) app.transport.send({ t: 'act', a: 'ghost', ab: n - 1, x: cw.x, y: cw.y });
  } else if (!own.out) {
    app.transport.send({ t: 'act', a: 'use', slot: n - 1, x: cw.x, y: cw.y });
  }
}

function gameFrame(dt, s) {
  if (!app.transport) return;
  const own = myOwn();
  if (!own) return;
  const k = app.keys;
  const blocked = app.helpOpen;
  let mx = 0, my = 0;
  if (!blocked) {
    if (k.has('KeyW') || k.has('ArrowUp')) my -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) my += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
  }
  const ml = Math.hypot(mx, my);
  if (ml > 1) { mx /= ml; my /= ml; }
  const sprint = (k.has('ShiftLeft') || k.has('ShiftRight')) && !blocked;

  // 准星 → 世界坐标（相机为上一帧位置，足够跟手）
  const cw = renderer.toWorld(app.mouse.x, app.mouse.y);
  app.cursor.x = cw.x; app.cursor.y = cw.y;
  app.cursor.cx = app.mouse.x; app.cursor.cy = app.mouse.y;

  // 本地预测（只预测自己的位置，服务端快照回来做软校正）
  if (app.pred.init && !own.out && renderer.map) {
    let px = app.pred.x, py = app.pred.y;
    if (own.ghost) {
      if (own.stun <= 0.01) { px += mx * PLAYER.GHOST_SPEED * dt; py += my * PLAYER.GHOST_SPEED * dt; }
      px = clamp(px, 6, renderer.map.w * TILE - 6);
      py = clamp(py, 6, renderer.map.h * TILE - 6);
    } else if (own.stun <= 0.01) {
      const up = s.up || [];
      let spd = PLAYER.SPEED * (1 + 0.10 * (up[2] || 0));
      spd *= Math.max(0.72, 1 - PLAYER.WEIGHT_SLOW * own.bagW);
      if (sprint && (mx || my)) spd *= PLAYER.SPRINT;
      const tmp = { x: px, y: py };
      moveCircle(renderer.map, tmp, mx * spd * dt, my * spd * dt, PLAYER.R);
      px = tmp.x; py = tmp.y;
    }
    app.pred.x = px; app.pred.y = py;
  }

  // 朝向
  let aim = own.aim;
  if (!own.out) aim = Math.atan2(app.cursor.y - app.pred.y, app.cursor.x - app.pred.x);

  // 30Hz 输入上行
  app.inAcc += dt;
  if (app.inAcc >= 1 / 30) {
    app.inAcc = 0;
    app.transport.send({ t: 'in', mx, my, sprint, aim });
  }

  // 按住 E 拉闸
  const info = renderer.hudInfo || {};
  const wantLever = !blocked && k.has('KeyE') && !own.ghost && !own.out && s.phase === PHASE.SCAVENGE && !!info.nearLever;
  if (wantLever !== app.leverHeld) {
    app.leverHeld = wantLever;
    app.transport.send({ t: 'act', a: 'lever', on: wantLever });
  }

  // 撤离倒计时滴答
  if (s.phase === PHASE.EVAC) {
    const sec = Math.ceil(s.evacT);
    if (sec !== app.evacBeepSec) {
      app.evacBeepSec = sec;
      if (sec > 0 && sec <= 10) audio.tickBeep(sec <= 5);
    }
  }

  // 绘制
  renderer.frame(dt, { pred: app.pred, cursor: app.cursor, aim });

  // 音效：脚步 / 心跳
  let mdist = 1e9;
  if (!own.ghost && !own.out) {
    for (const m of s.monsters) mdist = Math.min(mdist, Math.hypot(m.x - app.pred.x, m.y - app.pred.y));
  }
  const moving = !!(mx || my) && own.stun <= 0.01 && !own.ghost && !own.out && !blocked;
  audio.frame(dt, own, mdist, moving, sprint);
}

let lastT = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
  lastT = now;
  if (app.transport && app.mode === 'local') {
    try { app.transport.pump(dt); } catch (err) { console.error('local pump error', err); }
  }
  const s = app.snap;
  if (s && app.screen === 'game' && (s.phase === PHASE.SCAVENGE || s.phase === PHASE.EVAC)) {
    try { gameFrame(dt, s); } catch (err) { console.error('frame error', err); }
  }
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- 输入
function releaseKeys() {
  app.keys.clear();
  if (app.leverHeld && app.transport) {
    app.leverHeld = false;
    app.transport.send({ t: 'act', a: 'lever', on: false });
  }
}

function toggleHelp(force) {
  app.helpOpen = force == null ? !app.helpOpen : !!force;
  $('#ov-help').classList.toggle('open', app.helpOpen);
  if (app.helpOpen) releaseKeys();
}

function toggleMute() {
  app.muted = !app.muted;
  audio.setMuted(app.muted);
  try { localStorage.setItem('dead-stock-mute', app.muted ? '1' : '0'); } catch { /* ignore */ }
  renderer.notify(app.muted ? '已静音（M 恢复）' : '声音已开', '#e9e3d3');
}

window.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName) || '';
  const typing = tag === 'INPUT' || tag === 'TEXTAREA';
  if (e.code === 'Escape') {
    if (app.screen !== 'title') { e.preventDefault(); toggleHelp(); }
    return;
  }
  if (typing) return;
  if (app.screen !== 'game' || app.helpOpen) return;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyM') { if (!e.repeat) toggleMute(); return; }
  app.keys.add(e.code);
  if (e.repeat) return;
  const own = myOwn();
  if (!own || !app.transport) return;
  if (e.code === 'KeyE') {
    const info = renderer.hudInfo || {};
    if (!info.nearLever && info.nearItem && !own.ghost && !own.out) {
      app.transport.send({ t: 'act', a: 'pick' });
    }
  } else if (e.code === 'KeyQ') {
    if (!own.ghost && !own.out) app.transport.send({ t: 'act', a: 'drop' });
  } else if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
    triggerSlot(Number(e.code.slice(5)), own);
  }
});

window.addEventListener('keyup', (e) => {
  app.keys.delete(e.code);
  if (e.code === 'KeyE' && app.leverHeld) {
    app.leverHeld = false;
    if (app.transport) app.transport.send({ t: 'act', a: 'lever', on: false });
  }
});

window.addEventListener('mousemove', (e) => {
  app.mouse.x = e.clientX;
  app.mouse.y = e.clientY;
});

window.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  if (app.screen !== 'game' || app.helpOpen) return;
  const own = myOwn();
  if (!own || !app.transport) return;
  triggerSlot(1, own);
});

window.addEventListener('contextmenu', (e) => { if (app.screen === 'game') e.preventDefault(); });
window.addEventListener('blur', () => { if (app.screen === 'game') releaseKeys(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseKeys(); });
window.addEventListener('resize', () => renderer.resize());

// ---------------------------------------------------------------- 界面事件
$('#btn-solo').addEventListener('click', () => { audio.init(); audio.uiClick(); startLocal(); });
$('#btn-create').addEventListener('click', () => startWs(true, ''));
$('#btn-join').addEventListener('click', () => {
  const code = $('#in-room').value.trim().toUpperCase();
  if (code.length !== 4) { setTitleMsg('请输入 4 位房间码'); return; }
  startWs(false, code);
});
$('#in-room').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btn-join').click(); });
$('#in-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btn-solo').click(); });
$('#in-srv').addEventListener('change', () => {
  try { localStorage.setItem('dead-stock-server', $('#in-srv').value.trim()); } catch { /* ignore */ }
});

$('#btn-ready').addEventListener('click', () => {
  audio.uiClick();
  const me = myOwn();
  if (me && app.transport) app.transport.send({ t: 'act', a: 'ready', on: !me.ready });
});
$('#btn-start').addEventListener('click', () => {
  audio.uiClick();
  if (app.transport) app.transport.send({ t: 'act', a: 'start' });
});
$('#btn-continue').addEventListener('click', () => {
  audio.uiClick();
  if (app.transport) app.transport.send({ t: 'act', a: 'continue' });
});
$('#lb-shop').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled || !app.transport) return;
  if (b.dataset.buy) app.transport.send({ t: 'act', a: 'buy', id: b.dataset.buy });
  else if (b.dataset.sell) app.transport.send({ t: 'act', a: 'sell', id: b.dataset.sell });
});
let resetTimer = null;
$('#btn-reset').addEventListener('click', () => {
  audio.uiClick();
  if (!app.local || !app.transport || !app.transport.resetMeta) return;
  if (!app.resetArmed) {
    app.resetArmed = true;
    $('#btn-reset').textContent = '再点一次确认重置';
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => { app.resetArmed = false; const b = $('#btn-reset'); if (b) b.textContent = '重置值班记录'; }, 2600);
    return;
  }
  app.resetArmed = false;
  clearTimeout(resetTimer);
  app.transport.resetMeta();
});
$('#btn-help-close').addEventListener('click', () => toggleHelp(false));
$('#ov-help').addEventListener('click', (e) => { if (e.target === $('#ov-help')) toggleHelp(false); });

// ---------------------------------------------------------------- 启动
function boot() {
  renderer.resize();
  try {
    app.muted = localStorage.getItem('dead-stock-mute') === '1';
    audio.muted = app.muted;
    const nm = localStorage.getItem('dead-stock-name');
    if (nm) $('#in-name').value = nm;
    const sv = localStorage.getItem('dead-stock-server');
    $('#in-srv').value = sv || defaultServerUrl();
  } catch {
    $('#in-srv').value = defaultServerUrl();
  }
  if (!$('#in-srv').value) $('#in-srv').value = defaultServerUrl();
  // 调试/探针句柄（控制台可查状态，不影响正常流程）
  window.__ds = { app, renderer, audio };
  requestAnimationFrame(loop);
}

boot();
