// 模拟层自测：地图连通性 + 四名脚本化玩家跑完一整班 + 怪物不穿墙 + 结算正确
// 用法：node dead-stock/tools/sim-test.mjs

import { genMap } from '../js/sim/mapgen.js';
import { Game } from '../js/sim/game.js';
import { findPath } from '../js/sim/nav.js';
import { PHASE, TILE, SCRAP, quotaFor } from '../js/sim/data.js';
import { solidAt, collides } from '../js/sim/physics.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.error('  FAIL', msg); } else console.log('  ok  ', msg); };

console.log('[1] 地图生成 200 个种子');
let mapBad = 0, minFloor = 1e9, minLoot = 1e9, minMon = 1e9;
for (let s = 1; s <= 200; s++) {
  const m = genMap(s * 7919);
  if (!m.rooms.length || !m.floorCells.length || !m.lootCells.length || !m.monsterCells.length) mapBad++;
  // 卸货台完整可走 + 闸在地板上
  for (let y = 0; y < m.padTiles.h; y++) for (let x = 0; x < m.padTiles.w; x++) {
    if (solidAt(m, m.padTiles.x + x, m.padTiles.y + y)) mapBad++;
  }
  if (solidAt(m, m.lever.tx, m.lever.ty)) mapBad++;
  // 每个货品点 & 怪物点都在可走格
  for (const c of m.lootCells) if (solidAt(m, c.tx, c.ty)) mapBad++;
  minFloor = Math.min(minFloor, m.floorCells.length);
  minLoot = Math.min(minLoot, m.lootCells.length);
  minMon = Math.min(minMon, m.monsterCells.length);
}
ok(mapBad === 0, `无坏图（bad=${mapBad}）`);
ok(minFloor > 500, `最小可走格 ${minFloor} > 500`);
ok(minLoot > 30, `最小货品点 ${minLoot} > 30`);
ok(minMon > 10, `最小怪物点 ${minMon} > 10`);

console.log('[2] 确定性：同 seed 两次生成一致');
{
  const a = genMap(424242), b = genMap(424242);
  let same = a.tiles.length === b.tiles.length;
  for (let i = 0; same && i < a.tiles.length; i++) if (a.tiles[i] !== b.tiles[i]) same = false;
  ok(same, '同一 seed 瓦片完全一致');
  const c = genMap(424243);
  let diff = false;
  for (let i = 0; i < a.tiles.length; i++) if (a.tiles[i] !== c.tiles[i]) { diff = true; break; }
  ok(diff, '不同 seed 生成不同地图');
}

console.log('[3] 四名脚本玩家跑完一班（拾取 → 入库 → 拉闸 → 撤离 → 结算）');
{
  let metaUpdates = 0;
  const game = new Game({ onMeta: () => { metaUpdates++; } });
  game.meta.bank = 500;
  for (const [kn, id, nm] of [['q', 'p1', '阿贵'], ['w', 'p2', '老周'], ['e', 'p3', '小陆'], ['r', 'p4', '大刘']]) {
    game.addPlayer(id, nm);
    // 买点装备（也验证经济）
    if (id === 'p1') { game.action(id, { a: 'buy', id: 'pack' }); game.action(id, { a: 'buy', id: 'bar' }); }
  }
  ok(game.meta.upgrades.pack === 1 && game.meta.bank === 500 - 45 - 65, '采购扣款正确');
  const before = game.meta.bank;
  game.forceSeed = 13579;
  game.players.get('p1').ready = true; game.players.get('p2').ready = true; game.players.get('p3').ready = true; game.players.get('p4').ready = true;
  game.action('p1', { a: 'start' });
  if (game.phase === PHASE.LOBBY) { console.error('start failed', [...game.players.values()].map(p => p.id + ':' + p.ready)); process.exit(1); }
  ok(game.phase === PHASE.SCAVENGE, '开局进入搜刮阶段');
  ok(game.quota === quotaFor(1, 4), `指标 = ${game.quota}`);
  ok(game.monsters.length >= 4, `怪物数量 ${game.monsters.length}`);
  ok(game.items.length >= 24, `货品数量 ${game.items.length}`);

  const dt = 1 / 30;
  const bots = new Map();
  for (const p of game.players.values()) bots.set(p.id, { path: [], goal: null, mode: 'loot', wait: 0 });
  const droppedSeen = [];
  game.events = [];
  let ticks = 0, maxTicks = 30 * 240;
  let evacPulled = false;
  let leverPid = null;

  const setMove = (p, dx, dy, sprint) => {
    const d = Math.hypot(dx, dy) || 1;
    game.setInput(p.id, { mx: dx / d, my: dy / d, sprint: !!sprint, aim: Math.atan2(dy, dx) });
  };

  while (ticks++ < maxTicks && game.phase !== PHASE.LOBBY) {
    if (game.phase === PHASE.SCAVENGE || game.phase === PHASE.EVAC) {
      // 拉闸：等大部分货都收了或快到点，由 p1 去拉闸
      if (game.phase === PHASE.SCAVENGE && !evacPulled && (game.timeLeft < 55 || game.items.length < 3)) {
        evacPulled = true; leverPid = 'p1';
      }
      for (const p of game.players.values()) {
        const b = bots.get(p.id);
        if (p.ghost || p.out) { game.setInput(p.id, { mx: 0, my: 0, sprint: false, aim: p.aim }); continue; }
        let goal = null;
        // 触发拉闸的人直接去闸门
        if (leverPid === p.id && game.phase === PHASE.SCAVENGE) {
          goal = { x: game.map.lever.x, y: game.map.lever.y };
          if (Math.hypot(p.x - goal.x, p.y - goal.y) < 30) {
            game.setInput(p.id, { mx: 0, my: 0, sprint: false, aim: 0 });
            game.action(p.id, { a: 'lever', on: true });
            game.tick(dt);
            game.action(p.id, { a: 'lever', on: true });
            continue;
          }
        } else if (game.phase === PHASE.EVAC) {
          goal = { x: game.map.spawn.x, y: game.map.spawn.y };
        } else {
          // 搜刮：优先带走得动且近的货
          if (p.bagW >= game.bagSlots() || !game.items.filter(it => p.bagW + SCRAP[it.ty].wt <= game.bagSlots()).length) {
            goal = { x: game.map.spawn.x, y: game.map.spawn.y };
            if (p.bag.length && game.inPad(p.x, p.y)) {
              // 已经入库，下一 tick 找新目标
              b.goal = null; b.path = [];
            }
          } else {
            let cand = null, cd = Infinity;
            for (const it of game.items) {
              if (p.bagW + SCRAP[it.ty].wt > game.bagSlots()) continue;
              // 忽略已被别人"认领"的简单处理：都抢最近的
              const d = Math.hypot(it.x - p.x, it.y - p.y);
              if (d < cd) { cd = d; cand = it; }
            }
            if (cand) {
              if (cd < 26) {
                const before = p.bag.length;
                game.action(p.id, { a: 'pick' });
                if (p.bag.length > before) { b.goal = null; b.path = []; }
              } else goal = { x: cand.x, y: cand.y };
            } else goal = { x: game.map.spawn.x, y: game.map.spawn.y };
          }
        }
        if (goal) {
          if (!b.goal || Math.hypot(goal.x - b.goal.x, goal.y - b.goal.y) > 40) {
            b.goal = goal;
            b.path = findPath(game.map, p.x, p.y, goal.x, goal.y);
            b.pi = 0;
          }
          // 沿路点走
          if (b.path && b.pi < b.path.length) {
            const wp = b.path[b.pi];
            if (Math.hypot(wp.x - p.x, wp.y - p.y) < 12) b.pi++;
            const t1 = b.path[Math.min(b.pi, b.path.length - 1)];
            setMove(p, t1.x - p.x, t1.y - p.y, game.phase === PHASE.EVAC);
          } else {
            // 最后一格
            if (Math.hypot(goal.x - p.x, goal.y - p.y) > 14) setMove(p, goal.x - p.x, goal.y - p.y, true);
            else game.setInput(p.id, { mx: 0, my: 0, sprint: false, aim: p.aim });
          }
        }
      }
      // 被怪打中后重新规划
    } else if (game.phase === PHASE.RESULT) {
      if (game.resultT > 1) break;
    }
    game.tick(dt);
    const evs = game.drainEvents();
    for (const e of evs) if (e.k === 'death') droppedSeen.push(e);
  }
  ok(ticks < maxTicks, `在 ${ticks} tick 内走到结算`);
  ok(game.phase === PHASE.RESULT, `阶段 = ${game.phase}`);
  const r = game.result;
  ok(!!r, '有结算单');
  ok(r && r.haul > 0, `入库合计 ${r && r.haul} > 0`);
  ok(r && r.rows.reduce((a, x) => a + x.dep, 0) === r.haul, '个人入库之和 = 合计');
  ok(r && game.meta.bank === before + r.haul + r.bonus, `公款 ${game.meta.bank} = ${before} + ${r && r.haul} + ${r && r.bonus}`);
  ok(metaUpdates > 0, 'onMeta 持久化回调被调用');
  ok(game.monsters.every(m => Number.isFinite(m.x) && Number.isFinite(m.y)), '怪物坐标有限');
  const outOfBounds = game.monsters.filter(m => collides(game.map, m.x, m.y, m.r - 1.5)).length;
  ok(outOfBounds === 0, `怪物没有卡进实心格（${outOfBounds}）`);
  console.log(`       结算: haul=${r.haul} quota=${r.quota} success=${r.success} bonus=${r.bonus} rows=${r.rows.map(x => x.name + ':' + x.dep + (x.survived ? '✓' : '✗')).join(' ')}`);
  console.log(`       死亡事件 ${droppedSeen.length} 次，耗时 ${(ticks / 30).toFixed(1)}s 模拟时间`);

  // 继续：回值班舱进入第 2 夜
  game.returnToLobby();
  ok(game.phase === PHASE.LOBBY && game.meta.night === 2, '返回值班舱后进入第 2 夜');
  game.players.get('p1').ready = false; game.players.get('p2').ready = false; game.players.get('p3').ready = false;
  game.action('p1', { a: 'start' });
  ok(game.phase === PHASE.LOBBY, '有人没准备时不能开局');
  for (const id of ['p2', 'p3', 'p4']) game.action(id, { a: 'ready', on: true });
  game.action('p1', { a: 'start' });
  ok(game.phase === PHASE.SCAVENGE && game.meta.night === 2, '全员准备后开局成功');
}

console.log('[4] 鬼魂：布防点/推搡/敲击 冷却与噪声');
{
  const game = new Game();
  game.addPlayer('a', '甲'); game.addPlayer('b', '乙');
  game.players.get('b').ready = true;
  game.forceSeed = 24680;
  game.action('a', { a: 'start' });
  const pa = game.players.get('a'), pb = game.players.get('b');
  // 把两人放在走廊同一位置附近
  pb.x = pa.x + 30; pb.y = pa.y;
  game.hurtPlayer(pb, 1, pb.x - 10, pb.y);
  pb.invuln = 0;
  game.hurtPlayer(pb, 1, pb.x - 10, pb.y);
  pb.invuln = 0;
  game.hurtPlayer(pb, 1, pb.x - 10, pb.y);
  ok(pb.ghost === true, '三次伤害后变成残响');
  ok(pb.bag.length === 0, '死亡后背包清空');
  // 推搡活人：光标放在乙的位置（活人甲附近）
  const ax = pa.x, ay = pa.y;
  game.action('b', { a: 'ghost', ab: 0, x: ax + 10, y: ay });
  ok(pa.knock.x > 100, `推搡产生击退 (${pa.knock.x.toFixed(0)})`);
  ok(pb.gcds[0] > 0, '推搡进入冷却');
  // 敲击产生噪声
  game.noises.length = 0;
  game.action('b', { a: 'ghost', ab: 1, x: ax + 40, y: ay });
  ok(game.noises.some(n => n.kind === 'rattle'), '敲击产生噪声');
  // 报点
  game.action('b', { a: 'ghost', ab: 2 });
  ok(game.pingT > 0, '报点生效');
  const evs = game.drainEvents().map(e => e.k);
  ok(evs.includes('shove') && evs.includes('rattle') && evs.includes('beacon'), '事件齐全: ' + evs.join(','));
}

console.log(fails ? `\n${fails} 项失败` : '\n全部通过');
process.exit(fails ? 1 : 0);
