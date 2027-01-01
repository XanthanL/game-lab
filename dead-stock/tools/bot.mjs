// 半聪明机器人：避开怪物 170px，受伤后撤退；用于难度回归
import { Game } from '../js/sim/game.js';
import { PHASE, SCRAP } from '../js/sim/data.js';
import { findPath } from '../js/sim/nav.js';

export function runBotShift(seed, night = 1, up = {}) {
  const game = new Game();
  game.meta.night = night; game.meta.bank = 300; game.meta.upgrades = Object.assign({}, up);
  for (const id of ['p1', 'p2', 'p3', 'p4']) game.addPlayer(id, id);
  for (const id of ['p2', 'p3', 'p4']) game.action(id, { a: 'ready', on: true });
  game.forceSeed = seed;
  game.action('p1', { a: 'start' });
  const bots = new Map();
  for (const p of game.players.values()) bots.set(p.id, { path: [], goal: null, pi: 0, flee: 0 });
  let ticks = 0; const deaths = [], hits = []; let evacAt = 0;
  const dt = 1 / 30;
  while (ticks < 30 * 200 && game.phase !== PHASE.RESULT) {
    if (game.phase === PHASE.SCAVENGE && (game.timeLeft < 45 || game.haul >= game.quota) && evacAt === 0) { evacAt = Math.floor(game.timeLeft); game.startEvac(false); }
    for (const p of game.players.values()) {
      const b = bots.get(p.id);
      if (p.ghost || p.out) { game.setInput(p.id, { mx: 0, my: 0, sprint: false, aim: 0 }); continue; }
      // 危险检测
      let mdist = 1e9;
      for (const m of game.monsters) mdist = Math.min(mdist, Math.hypot(m.x - p.x, m.y - p.y));
      if (mdist < 190 || (mdist < 280 && p.hp <= 2)) b.flee = 2.4;
      if (b.flee > 0) b.flee -= dt;
      let goal = null, sprint = false;
      if (game.phase === PHASE.EVAC) { goal = { x: game.map.spawn.x, y: game.map.spawn.y }; sprint = true; }
      else if (b.flee > 0) { goal = { x: game.map.spawn.x, y: game.map.spawn.y }; sprint = true; }
      else if (p.bagW >= game.bagSlots() || !game.items.some(it => p.bagW + SCRAP[it.ty].wt <= game.bagSlots())) goal = { x: game.map.spawn.x, y: game.map.spawn.y };
      else {
        let c = null, cd = 1e9;
        for (const it of game.items) {
          if (p.bagW + SCRAP[it.ty].wt > game.bagSlots()) continue;
          // 别往怪物嘴边捡
          let md = 1e9; for (const m of game.monsters) md = Math.min(md, Math.hypot(m.x - it.x, m.y - it.y));
          if (md < 140) continue;
          const d = Math.hypot(it.x - p.x, it.y - p.y);
          if (d < cd) { cd = d; c = it; }
        }
        if (c) { if (cd < 26) game.action(p.id, { a: 'pick' }); else goal = { x: c.x, y: c.y }; }
        else goal = { x: game.map.spawn.x, y: game.map.spawn.y };
      }
      if (goal) {
        if (!b.goal || Math.hypot(goal.x - b.goal.x, goal.y - b.goal.y) > 40) { b.goal = goal; b.path = findPath(game.map, p.x, p.y, goal.x, goal.y); b.pi = 0; }
        if (b.path.length) {
          if (b.pi >= b.path.length) b.pi = b.path.length - 1;
          if (Math.hypot(b.path[b.pi].x - p.x, b.path[b.pi].y - p.y) < 12) b.pi = Math.min(b.pi + 1, b.path.length - 1);
          const t1 = b.path[b.pi]; const dx = t1.x - p.x, dy = t1.y - p.y, d = Math.hypot(dx, dy) || 1;
          game.setInput(p.id, { mx: dx / d, my: dy / d, sprint, aim: Math.atan2(dy, dx) });
        } else {
          const dx = goal.x - p.x, dy = goal.y - p.y, d = Math.hypot(dx, dy) || 1;
          if (d > 14) game.setInput(p.id, { mx: dx / d, my: dy / d, sprint, aim: Math.atan2(dy, dx) });
          else game.setInput(p.id, { mx: 0, my: 0, sprint: false, aim: p.aim });
        }
      }
    }
    game.tick(dt); ticks++;
    for (const e of game.drainEvents()) { if (e.k === 'death') deaths.push(e.pid); if (e.k === 'hit') hits.push(e.pid); }
  }
  return { sec: ticks / 30, phase: game.phase, haul: game.haul, quota: game.quota, deaths, hits, rows: game.result ? game.result.rows : null };
}

if (process.argv[1] && process.argv[1].endsWith('bot.mjs')) {
  for (const seed of [13579, 222, 333, 4444, 55555]) {
    const r = runBotShift(seed, 1);
    console.log(`seed ${seed}: ${r.sec.toFixed(0)}s haul=${r.haul}/${r.quota} deaths=${r.deaths.length} hits=${r.hits.length} rows=${r.rows.map(x => x.id + ':' + x.dep + (x.survived ? '✓' : '✗')).join(' ')}`);
  }
}
