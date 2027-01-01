// 网格碰撞、射线（DDA）、视线

import { TILE } from './data.js';

export function tileAt(map, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return 1;
  return map.tiles[ty * map.w + tx];
}

export function isSolidTile(t) {
  return t === 1 || t === 2;
}

export function solidAt(map, tx, ty) {
  return isSolidTile(tileAt(map, tx, ty));
}

// 圆 vs 实心格（墙 1 / 货架 2）
export function collides(map, x, y, r) {
  const x0 = Math.floor((x - r) / TILE), x1 = Math.floor((x + r) / TILE);
  const y0 = Math.floor((y - r) / TILE), y1 = Math.floor((y + r) / TILE);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (!isSolidTile(tileAt(map, tx, ty))) continue;
      const cx = Math.max(tx * TILE, Math.min(x, tx * TILE + TILE));
      const cy = Math.max(ty * TILE, Math.min(y, ty * TILE + TILE));
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy < r * r - 0.01) return true;
    }
  }
  return false;
}

// 轴分离移动（可沿墙滑）
export function moveCircle(map, p, dx, dy, r) {
  let hit = false;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (r * 0.8)));
  const sx = dx / steps, sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    if (!collides(map, p.x + sx, p.y, r)) p.x += sx; else hit = true;
    if (!collides(map, p.x, p.y + sy, r)) p.y += sy; else hit = true;
  }
  const W = map.w * TILE, H = map.h * TILE;
  if (p.x < r) { p.x = r; hit = true; }
  if (p.x > W - r) { p.x = W - r; hit = true; }
  if (p.y < r) { p.y = r; hit = true; }
  if (p.y > H - r) { p.y = H - r; hit = true; }
  return hit;
}

// 沿角度发射射线，返回撞到实心格的直线距离（px）
export function castRay(map, ox, oy, ang, maxD) {
  const dx = Math.cos(ang), dy = Math.sin(ang);
  let cx = Math.floor(ox / TILE), cy = Math.floor(oy / TILE);
  if (isSolidTile(tileAt(map, cx, cy))) return 0;
  const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? TILE / Math.abs(dx) : Infinity;
  const tDeltaY = dy !== 0 ? TILE / Math.abs(dy) : Infinity;
  let tMaxX = dx !== 0 ? ((dx > 0 ? (cx + 1) * TILE : cx * TILE) - ox) / dx : Infinity;
  let tMaxY = dy !== 0 ? ((dy > 0 ? (cy + 1) * TILE : cy * TILE) - oy) / dy : Infinity;
  // 起点贴边时 tMax 可能为负，推进一次修正
  let t = 0;
  for (let guard = 0; guard < 400; guard++) {
    if (tMaxX < tMaxY) { t = tMaxX; cx += stepX; tMaxX += tDeltaX; }
    else { t = tMaxY; cy += stepY; tMaxY += tDeltaY; }
    if (t > maxD) return maxD;
    if (t < 0) continue;
    if (isSolidTile(tileAt(map, cx, cy))) return t;
  }
  return maxD;
}

export function lineClear(map, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0;
  const d = Math.hypot(dx, dy);
  if (d < 0.001) return true;
  return castRay(map, x0, y0, Math.atan2(dy, dx), d) >= d - 0.6;
}

// 线段到点的距离是否小于 r（烟幕遮挡判定）
export function segCircle(x0, y0, x1, y1, cx, cy, r) {
  const dx = x1 - x0, dy = y1 - y0;
  const L2 = dx * dx + dy * dy;
  let t = L2 > 0 ? ((cx - x0) * dx + (cy - y0) * dy) / L2 : 0;
  t = Math.max(0, Math.min(1, t));
  const px = x0 + dx * t, py = y0 + dy * t;
  return (px - cx) * (px - cx) + (py - cy) * (py - cy) < r * r;
}

export function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function turnToward(cur, target, maxStep) {
  const d = angDiff(target, cur);
  if (Math.abs(d) <= maxStep) return target;
  return cur + Math.sign(d) * maxStep;
}
