// 随机地图生成：房间 + 2 格宽走廊 + 货架 + 卸货区（同 seed 在服务端 / 浏览器生成同一张图）

import { TILE, MAP_W, MAP_H } from './data.js';
import { makeRng } from './rng.js';

export function genMap(seed) {
  const w = MAP_W, h = MAP_H;
  const rng = makeRng(seed);
  const tiles = new Uint8Array(w * h).fill(1); // 1 墙 / 0 地板 / 2 货架
  const rooms = [];

  for (let tries = 0; tries < 500 && rooms.length < 15; tries++) {
    const rw = rng.int(7, 12), rh = rng.int(6, 10);
    const rx = rng.int(1, w - rw - 2), ry = rng.int(1, h - rh - 2);
    let ok = true;
    for (const r of rooms) {
      if (rx < r.x + r.w + 2 && rx + rw + 2 > r.x && ry < r.y + r.h + 2 && ry + rh + 2 > r.y) { ok = false; break; }
    }
    if (!ok) continue;
    const room = { x: rx, y: ry, w: rw, h: rh, cx: rx + (rw >> 1), cy: ry + (rh >> 1), dock: false };
    rooms.push(room);
    for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) tiles[y * w + x] = 0;
  }
  if (rooms.length < 4) return genMap((seed + 7919) >>> 0); // 极端种子兜底

  // ---- 2 格宽 L 形走廊 ----
  const carveH = (x0, x1, y) => {
    const a = Math.min(x0, x1), b = Math.max(x0, x1);
    for (let x = a; x <= b; x++) {
      if (y >= 1 && y + 1 < h - 1) { tiles[y * w + x] = 0; tiles[(y + 1) * w + x] = 0; }
    }
  };
  const carveV = (x, y0, y1) => {
    const a = Math.min(y0, y1), b = Math.max(y0, y1);
    for (let y = a; y <= b; y++) {
      if (x >= 1 && x + 1 < w - 1) { tiles[y * w + x] = 0; tiles[y * w + x + 1] = 0; }
    }
  };
  const link = (a, b) => {
    if (rng.chance(0.5)) { carveH(a.cx, b.cx, a.cy); carveV(b.cx, a.cy, b.cy); }
    else { carveV(a.cx, a.cy, b.cy); carveH(a.cx, b.cx, b.cy); }
  };

  // 每个房间连到之前最近的一个房间（保证连通）
  for (let i = 1; i < rooms.length; i++) {
    let best = 0, bd = Infinity;
    for (let j = 0; j < i; j++) {
      const d = Math.hypot(rooms[i].cx - rooms[j].cx, rooms[i].cy - rooms[j].cy);
      if (d < bd) { bd = d; best = j; }
    }
    link(rooms[i], rooms[best]);
  }
  // 加 3~4 条环路，方便甩掉追兵
  for (let k = 0; k < 4; k++) {
    const a = rooms[rng.int(0, rooms.length - 1)], b = rooms[rng.int(0, rooms.length - 1)];
    if (a === b) continue;
    if (Math.hypot(a.cx - b.cx, a.cy - b.cy) > 26) continue;
    link(a, b);
  }

  // ---- 卸货区（Dock） ----
  let dock = rooms[0], bestScore = -Infinity;
  for (const r of rooms) {
    const dist = Math.hypot(r.cx - w / 2, r.cy - h / 2);
    const score = r.w * r.h * 0.5 - dist * 1.7 + rng() * 5;
    if (score > bestScore) { bestScore = score; dock = r; }
  }
  dock.dock = true;
  const PW = 5, PH = 3;
  const px = Math.max(dock.x + 1, Math.min(dock.x + dock.w - PW - 1, dock.cx - 2));
  const py = Math.max(dock.y + 1, Math.min(dock.y + dock.h - PH - 1, dock.y + dock.h - PH - 1));
  const padTiles = { x: px, y: py, w: PW, h: PH };
  const pad = { x: px * TILE, y: py * TILE, w: PW * TILE, h: PH * TILE };
  const spawnPx = { x: (px + PW / 2) * TILE, y: (py + PH / 2) * TILE };
  // 撤离闸：贴着卸货台右侧（放不下就放左侧）的地板格
  let lx = px + PW, ly = py + 1;
  if (lx > dock.x + dock.w - 1 || tiles[ly * w + lx] !== 0) { lx = px - 1; ly = py + 1; }
  if (lx < dock.x || tiles[ly * w + lx] !== 0) { lx = px + 2; ly = py - 1; }
  const lever = { x: lx * TILE + TILE / 2, y: ly * TILE + TILE / 2, tx: lx, ty: ly };

  // ---- 货架（房间内圈 2 格留空，保证环路可走） ----
  const placeShelves = (density) => {
    for (const r of rooms) {
      if (r.dock) continue;
      if (r.w < 7 || r.h < 6) continue;
      for (let y = r.y + 2; y <= r.y + r.h - 3; y += 2) {
        for (let x = r.x + 2; x <= r.x + r.w - 3; x += 2) {
          if (!rng.chance(density)) continue;
          if (tiles[y * w + x] !== 0) continue;
          tiles[y * w + x] = 2;
          if (x + 1 <= r.x + r.w - 3 && tiles[y * w + x + 1] === 0 && rng.chance(0.32)) tiles[y * w + x + 1] = 2;
        }
      }
    }
  };
  placeShelves(0.5);

  // ---- 连通性校验：BFS + 补走廊 ----
  const bfs = (sx, sy) => {
    const seen = new Uint8Array(w * h);
    const q = [sy * w + sx];
    seen[q[0]] = 1;
    for (let qi = 0; qi < q.length; qi++) {
      const i = q[qi], x = i % w, y = (i / w) | 0;
      const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dx, dy] of nb) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if (!seen[ni] && tiles[ni] !== 1) { seen[ni] = 1; q.push(ni); }
      }
    }
    return seen;
  };
  const stx = Math.floor(spawnPx.x / TILE), sty = Math.floor(spawnPx.y / TILE);
  for (let pass = 0; pass < 5; pass++) {
    const seen = bfs(stx, sty);
    let bad = [];
    for (const r of rooms) {
      if (!seen[r.cy * w + r.cx]) bad.push(r);
    }
    if (!bad.length) break;
    for (const r of bad) {
      // 打通 dock → r，并清掉沿线货架
      const ax = dock.cx, ay = dock.cy, bx = r.cx, by = r.cy;
      const clearRect = (x0, y0, x1, y1) => {
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          if (x > 0 && y > 0 && x < w - 1 && y < h - 1 && tiles[y * w + x] !== 1) tiles[y * w + x] = 0;
          if (x > 0 && y > 0 && x < w - 1 && y < h - 1) { tiles[y * w + x] = 0; tiles[(y + 1) * w + x] = 0; }
        }
      };
      clearRect(Math.min(ax, bx), ay, Math.max(ax, bx), ay);
      for (let y = Math.min(ay, by); y <= Math.max(ay, by); y++) {
        tiles[y * w + bx] = 0; tiles[y * w + bx + 1] = 0;
      }
    }
  }
  // 最终清一次孤岛（被货架围死的 1 格区域不算问题，但别让货架占掉走廊）
  const reach = bfs(stx, sty);

  // 房间归属
  const roomOf = new Int8Array(w * h).fill(-1);
  rooms.forEach((r, i) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) roomOf[y * w + x] = i;
  });

  // ---- 可走格列表 ----
  const floorCells = [], lootCells = [], monsterCells = [];
  const dockBox = { x: dock.x - 1, y: dock.y - 1, w: dock.w + 2, h: dock.h + 2 };
  for (let ty = 0; ty < h; ty++) {
    for (let tx = 0; tx < w; tx++) {
      const i = ty * w + tx;
      if (!reach[i] || tiles[i] !== 0) continue;
      const cx = tx * TILE + TILE / 2, cy = ty * TILE + TILE / 2;
      const d = Math.hypot(cx - spawnPx.x, cy - spawnPx.y);
      const cell = { tx, ty, x: cx, y: cy };
      floorCells.push(cell);
      const inDockBox = tx >= dockBox.x && tx < dockBox.x + dockBox.w && ty >= dockBox.y && ty < dockBox.y + dockBox.h;
      if (!inDockBox && d > 5.5 * TILE) lootCells.push(cell);
      if (d > 14 * TILE) monsterCells.push(cell);
    }
  }
  if (lootCells.length < 12) lootCells.push(...floorCells.filter(c => Math.hypot(c.x - spawnPx.x, c.y - spawnPx.y) > 4 * TILE));
  if (monsterCells.length < 10) monsterCells.push(...floorCells.filter(c => Math.hypot(c.x - spawnPx.x, c.y - spawnPx.y) > 7 * TILE));

  // ---- 吊灯（只给客户端光照用） ----
  const lamps = [];
  for (const r of rooms) {
    const n = r.dock ? 2 : Math.max(1, Math.min(2, Math.floor((r.w * r.h) / 56)));
    for (let k = 0; k < n; k++) {
      let ok = false;
      for (let t = 0; t < 12 && !ok; t++) {
        const tx = rng.int(r.x + 1, r.x + r.w - 2), ty = rng.int(r.y + 1, r.y + r.h - 2);
        if (tiles[ty * w + tx] !== 0 || !reach[ty * w + tx]) continue;
        const cx = tx * TILE + TILE / 2, cy = ty * TILE + TILE / 2;
        if (lamps.some(l => Math.hypot(l.x - cx, l.y - cy) < 3 * TILE)) continue;
        lamps.push({ x: cx, y: cy, r: 138 });
        ok = true;
      }
    }
  }

  return {
    seed, w, h, tiles, roomOf, rooms, dock: dock.dock ? rooms.indexOf(dock) : 0,
    pad, padTiles, spawn: { x: spawnPx.x, y: spawnPx.y }, lever, floorCells, lootCells, monsterCells, lamps,
  };
}
