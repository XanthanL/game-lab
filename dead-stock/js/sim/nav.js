// 网格 A*（8 向，禁止穿角）与最近可走格

import { TILE } from './data.js';
import { tileAt, isSolidTile } from './physics.js';

export function nearestFloor(map, tx, ty) {
  tx = Math.max(0, Math.min(map.w - 1, tx));
  ty = Math.max(0, Math.min(map.h - 1, ty));
  if (!isSolidTile(tileAt(map, tx, ty))) return { tx, ty };
  for (let r = 1; r < 12; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = tx + dx, ny = ty + dy;
        if (nx >= 0 && ny >= 0 && nx < map.w && ny < map.h && !isSolidTile(tileAt(map, nx, ny))) return { tx: nx, ty: ny };
      }
    }
  }
  return { tx, ty };
}

const DIRS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142],
];

export function findPath(map, sx, sy, gx, gy, maxNodes = 5000, avoid = null) {
  const w = map.w, h = map.h, n = w * h;
  const blk = (x, y) => isSolidTile(tileAt(map, x, y)) || (avoid ? avoid(x, y) : false);
  let stx = Math.floor(sx / TILE), sty = Math.floor(sy / TILE);
  let ctx = Math.floor(gx / TILE), cty = Math.floor(gy / TILE);
  if (isSolidTile(tileAt(map, stx, sty))) { const f = nearestFloor(map, stx, sty); stx = f.tx; sty = f.ty; }
  if (isSolidTile(tileAt(map, ctx, cty))) { const f = nearestFloor(map, ctx, cty); ctx = f.tx; cty = f.ty; }
  if (ctx < 0 || cty < 0 || ctx >= w || cty >= h) return [];
  if (stx === ctx && sty === cty) return [{ x: ctx * TILE + 16, y: cty * TILE + 16 }];

  const start = sty * w + stx, goal = cty * w + ctx;
  const g = new Float32Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const heap = [];
  const fOf = new Float32Array(n).fill(Infinity);

  const hx = (i) => { const x = i % w, y = (i / w) | 0; const dx = Math.abs(x - ctx), dy = Math.abs(y - cty); return (dx + dy) + (1.4142 - 2) * Math.min(dx, dy); };
  const push = (i) => {
    heap.push(i);
    let c = heap.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (fOf[heap[p]] <= fOf[heap[c]]) break;
      [heap[p], heap[c]] = [heap[c], heap[p]];
      c = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let c = 0;
      for (;;) {
        const l = c * 2 + 1, r = l + 1;
        let m = c;
        if (l < heap.length && fOf[heap[l]] < fOf[heap[m]]) m = l;
        if (r < heap.length && fOf[heap[r]] < fOf[heap[m]]) m = r;
        if (m === c) break;
        [heap[m], heap[c]] = [heap[c], heap[m]];
        c = m;
      }
    }
    return top;
  };

  g[start] = 0;
  fOf[start] = hx(start);
  push(start);
  let expanded = 0, found = false;
  while (heap.length && expanded++ < maxNodes) {
    const cur = pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === goal) { found = true; break; }
    const cx = cur % w, cy = (cur / w) | 0;
    for (let k = 0; k < 8; k++) {
      const dx = DIRS[k][0], dy = DIRS[k][1], cost = DIRS[k][2];
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (closed[ni] || blk(nx, ny)) continue;
      if (dx !== 0 && dy !== 0) {
        // 禁止斜穿墙角
        if (blk(cx + dx, cy) || blk(cx, cy + dy)) continue;
      }
      const ng = g[cur] + cost;
      if (ng < g[ni]) {
        g[ni] = ng;
        came[ni] = cur;
        fOf[ni] = ng + hx(ni);
        push(ni);
      }
    }
  }
  if (!found) return [];
  const out = [];
  for (let i = goal; i !== -1 && i !== start; i = came[i]) {
    out.push({ x: (i % w) * TILE + 16, y: ((i / w) | 0) * TILE + 16 });
  }
  out.reverse();
  return out;
}
