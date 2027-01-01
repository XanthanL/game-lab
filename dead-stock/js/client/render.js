// 渲染层：预渲染地图、可见性光锥、实体、HUD（全 Canvas 2D，无图片资源）

import {
  TILE, PLAYER, PHASE, SCRAP, UPGRADES, MONSTERS, GHOST_AB, PLAYER_COLORS,
  scrapValue, clamp,
} from '../sim/data.js';
import { genMap } from '../sim/mapgen.js';
import { castRay, tileAt, lineClear } from '../sim/physics.js';
import { hash2, makeRng } from '../sim/rng.js';

const INK = '#e9e3d3';
const DIM = '#8d948d';
const ACC = '#e7c14a';
const RED = '#e0503a';
const TEAL = '#63b7aa';
const MONO = '"Courier Prime","Cascadia Mono",Consolas,monospace';
const SANS = '"Bahnschrift","HarmonyOS Sans SC","Microsoft YaHei","PingFang SC",sans-serif';

const fontSans = (px, w = 600) => `${w} ${px}px ${SANS}`;
const fontMono = (px, w = 700) => `${w} ${px}px ${MONO}`;

// ============================================================ 颜色小工具
function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}
function tint(hex, k) {
  const [r, g, b] = hexToRgb(hex);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
function roundRect(g, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.lineTo(x + w - rr, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rr);
  g.lineTo(x + w, y + h - rr);
  g.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  g.lineTo(x + rr, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rr);
  g.lineTo(x, y + rr);
  g.quadraticCurveTo(x, y, x + rr, y);
  g.closePath();
}
function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function angLerp(a, b, t) {
  return a + angDiff(b, a) * t;
}

// ============================================================ 地图预渲染
const ROOM_NAMES = ['A区 日化', 'B区 家电', 'C区 五金', 'D区 滞销品', 'E区 退货', 'F区 杂货', 'G区 尾货', 'H区 样机'];
const BOX_COLORS = ['#8a6b3f', '#6c7c84', '#7a433a', '#a89455', '#3f5b62', '#8c8f86', '#6a5a7a', '#59704a'];

function buildMapLayer(map) {
  const S = 2;
  const cv = document.createElement('canvas');
  cv.width = map.w * TILE * S;
  cv.height = map.h * TILE * S;
  const g = cv.getContext('2d');
  g.setTransform(S, 0, 0, S, 0, 0);
  const W = map.w, H = map.h;
  const rng = makeRng((map.seed ^ 0x51ed270b) >>> 0);
  const T = (tx, ty) => tileAt(map, tx, ty);
  const d = map.dock;

  // ---------- 1. 地板 ----------
  g.fillStyle = '#070a0c';
  g.fillRect(0, 0, map.w * TILE, map.h * TILE);
  for (let ty = 0; ty < H; ty++) {
    for (let tx = 0; tx < W; tx++) {
      if (T(tx, ty) !== 0) continue;
      const x = tx * TILE, y = ty * TILE;
      const room = map.roomOf[ty * W + tx];
      const h = hash2(tx, ty, map.seed & 255);
      let base;
      if (room === d) base = tint(h > 0.5 ? '#1a2823' : '#18251f', 0.94 + h * 0.1);
      else if (room < 0) base = tint('#161c20', 0.93 + h * 0.12);
      else {
        const pal = ['#1e2529', '#1c2327', '#1b2125', '#1d2524', '#1f2529', '#1d2226'];
        base = tint(pal[room % pal.length], 0.93 + h * 0.12);
      }
      g.fillStyle = base;
      g.fillRect(x, y, TILE, TILE);
      // 2x2 棋盘微差
      g.fillStyle = 'rgba(255,255,255,0.018)';
      g.fillRect(x, y, 16, 16); g.fillRect(x + 16, y + 16, 16, 16);
      // 砖缝
      g.strokeStyle = 'rgba(0,0,0,0.42)';
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
      g.strokeStyle = 'rgba(255,255,255,0.025)';
      g.beginPath(); g.moveTo(x + 1, y + 1); g.lineTo(x + TILE - 1, y + 1); g.stroke();
      // 裂纹 / 污渍 / 小票
      const r = hash2(tx, ty, 77);
      if (r < 0.1) {
        g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 1;
        g.beginPath();
        let px = x + 6 + h * 14, py = y + 5 + r * 80;
        g.moveTo(px, py);
        for (let k = 0; k < 3; k++) { px += (hash2(tx + k, ty, 5) - 0.5) * 16; py += 4 + hash2(tx, ty + k, 9) * 7; g.lineTo(px, py); }
        g.stroke();
      } else if (r > 0.93) {
        g.fillStyle = 'rgba(0,0,0,0.18)';
        g.beginPath(); g.ellipse(x + TILE * (0.3 + h * 0.4), y + TILE * 0.6, 11 + h * 10, 7 + r * 4, h * 3, 0, Math.PI * 2); g.fill();
      }
      if (r > 0.965 && (room == null || room >= 0)) {
        // 散落的小票 / 价签纸
        g.save();
        g.translate(x + 10 + h * 14, y + 8 + r * 40);
        g.rotate((h - 0.5) * 1.6);
        g.fillStyle = 'rgba(214,205,180,0.62)';
        g.fillRect(-5, -7, 10, 14);
        g.fillStyle = 'rgba(160,50,38,0.6)';
        g.fillRect(-3, -4, 6, 1.5); g.fillRect(-3, -1, 4, 1.5); g.fillRect(-3, 2, 5, 1.5);
        g.restore();
      }
    }
  }

  // 走廊导向虚线
  for (let ty = 0; ty < H; ty++) {
    for (let tx = 0; tx < W; tx++) {
      if (T(tx, ty) !== 0 || map.roomOf[ty * W + tx] >= 0) continue;
      const x = tx * TILE + 16, y = ty * TILE + 16;
      const lr = T(tx - 1, ty) === 0 && T(tx + 1, ty) === 0 && T(tx, ty - 1) === 1;
      g.fillStyle = 'rgba(216,179,58,0.10)';
      if (lr) { g.fillRect(x - 9, y - 1.5, 18, 3); }
      else if (T(tx, ty - 1) === 0 && T(tx, ty + 1) === 0 && T(tx - 1, ty) === 1) { g.fillRect(x - 1.5, y - 9, 3, 18); }
    }
  }

  // ---------- 2. 卸货区地面标识 ----------
  {
    const pd = map.pad;
    // 斜纹警戒带
    const stripe = (x, y, w, h) => {
      g.save();
      g.beginPath(); g.rect(x, y, w, h); g.clip();
      g.fillStyle = '#15191b'; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(216,179,58,0.7)';
      for (let k = -h; k < w + h; k += 16) {
        g.beginPath();
        g.moveTo(x + k, y + h); g.lineTo(x + k + h, y); g.lineTo(x + k + h + 8, y); g.lineTo(x + k + 8, y + h);
        g.closePath(); g.fill();
      }
      g.restore();
    };
    g.fillStyle = '#232b2f';
    g.fillRect(pd.x + 8, pd.y + 8, pd.w - 16, pd.h - 16);
    stripe(pd.x, pd.y, pd.w, 8); stripe(pd.x, pd.y + pd.h - 8, pd.w, 8);
    stripe(pd.x, pd.y + 8, 8, pd.h - 16); stripe(pd.x + pd.w - 8, pd.y + 8, 8, pd.h - 16);
    // 金属拉丝
    g.strokeStyle = 'rgba(255,255,255,0.035)'; g.lineWidth = 1;
    for (let yy = pd.y + 14; yy < pd.y + pd.h - 12; yy += 5) {
      g.beginPath(); g.moveTo(pd.x + 10, yy); g.lineTo(pd.x + pd.w - 10, yy); g.stroke();
    }
    // 铆钉
    g.fillStyle = 'rgba(0,0,0,0.5)';
    for (const [rx, ry] of [[16, 16], [pd.w - 16, 16], [16, pd.h - 16], [pd.w - 16, pd.h - 16]]) {
      g.beginPath(); g.arc(pd.x + rx, pd.y + ry, 2.4, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = 'rgba(233,227,211,0.5)';
    g.font = fontSans(30, 800);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('货 梯 03', pd.x + pd.w / 2, pd.y + pd.h / 2 - 7);
    g.font = fontSans(10, 600);
    g.fillStyle = 'rgba(233,227,211,0.34)';
    g.fillText('卸 货 即 入 库', pd.x + pd.w / 2, pd.y + pd.h / 2 + 20);
  }
  // 指向货梯的地面箭头
  {
    const r = map.rooms[d];
    const cx = r.cx * TILE + TILE / 2, cy = r.cy * TILE + TILE / 2;
    g.save();
    g.fillStyle = 'rgba(216,179,58,0.14)';
    for (let k = 0; k < 3; k++) {
      const ax = cx + (k - 1) * 46, ay = r.y * TILE + 26;
      g.beginPath();
      g.moveTo(ax - 9, ay - 4); g.lineTo(ax, ay + 8); g.lineTo(ax + 9, ay - 4); g.lineTo(ax + 9, ay + 2); g.lineTo(ax, ay + 14); g.lineTo(ax - 9, ay + 2);
      g.closePath(); g.fill();
    }
    g.restore();
  }

  // ---------- 3. 地面大号区名 / 仓名 ----------
  {
    const r = map.rooms[d];
    g.save();
    g.fillStyle = 'rgba(233,227,211,0.075)';
    g.font = fontSans(Math.min(r.w * TILE * 0.34, 92), 900);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('三号仓', (r.x + r.w / 2) * TILE, (r.y + 0.42 * r.h) * TILE);
    g.restore();
  }
  map.rooms.forEach((r, i) => {
    if (r.dock) return;
    g.save();
    g.translate((r.x + r.w / 2) * TILE, (r.y + r.h / 2) * TILE);
    g.rotate(((i % 3) - 1) * 0.035);
    g.fillStyle = 'rgba(233,227,211,0.065)';
    g.font = fontSans(Math.min(r.w * TILE * 0.2, 46), 900);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(ROOM_NAMES[i % ROOM_NAMES.length], 0, 0);
    g.restore();
  });

  // ---------- 4. 墙脚投影 ----------
  for (let ty = 0; ty < H; ty++) {
    for (let tx = 0; tx < W; tx++) {
      if (T(tx, ty) !== 1) continue;
      if (T(tx, ty + 1) === 0) {
        const grd = g.createLinearGradient(0, (ty + 1) * TILE, 0, (ty + 1) * TILE + 20);
        grd.addColorStop(0, 'rgba(0,0,0,0.6)');
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd;
        g.fillRect(tx * TILE, (ty + 1) * TILE, TILE, 20);
      }
    }
  }

  // ---------- 5. 墙 ----------
  for (let ty = 0; ty < H; ty++) {
    for (let tx = 0; tx < W; tx++) {
      if (T(tx, ty) !== 1) continue;
      const x = tx * TILE, y = ty * TILE;
      const h = hash2(tx, ty, 13);
      g.fillStyle = tint('#283238', 0.92 + h * 0.14);
      g.fillRect(x, y, TILE, TILE);
      // 面板内凹
      g.fillStyle = tint('#222b30', 0.94 + h * 0.1);
      g.fillRect(x + 3, y + 3, TILE - 6, TILE - 6);
      g.strokeStyle = 'rgba(255,255,255,0.06)'; g.lineWidth = 1;
      g.strokeRect(x + 3.5, y + 3.5, TILE - 7, TILE - 7);
      // 接缝
      if ((tx + ty) % 2 === 0) {
        g.strokeStyle = 'rgba(0,0,0,0.35)';
        g.beginPath(); g.moveTo(x + 0.5, y + 3); g.lineTo(x + 0.5, y + TILE - 3); g.stroke();
      }
      // 铆钉
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(x + 6, y + 6, 2, 2); g.fillRect(x + TILE - 8, y + 6, 2, 2);
      g.fillRect(x + 6, y + TILE - 8, 2, 2); g.fillRect(x + TILE - 8, y + TILE - 8, 2, 2);
      // 朝下的立面（伪高度）
      if (T(tx, ty + 1) === 0) {
        const grd = g.createLinearGradient(0, y + TILE - 8, 0, y + TILE + 6);
        grd.addColorStop(0, '#1b2226');
        grd.addColorStop(0.25, '#0e1316');
        grd.addColorStop(1, '#0a0e10');
        g.fillStyle = grd;
        g.fillRect(x, y + TILE - 8, TILE, 14);
        g.fillStyle = 'rgba(255,255,255,0.09)';
        g.fillRect(x, y + TILE - 8, TILE, 1.4);
      }
      // 墙上的海报 / 警示牌
      if (T(tx, ty + 1) === 0 && hash2(tx, ty, 91) > 0.88) {
        const kind = hash2(tx, ty, 33) > 0.5;
        g.save();
        g.translate(x + 16, y + 12);
        g.rotate((h - 0.5) * 0.14);
        if (kind) {
          g.fillStyle = 'rgba(206,198,176,0.85)';
          g.fillRect(-7, -9, 14, 18);
          g.fillStyle = 'rgba(160,42,32,0.85)';
          g.fillRect(-7, -9, 14, 4);
          g.fillStyle = 'rgba(40,40,38,0.55)';
          g.fillRect(-5, -2, 10, 1.2); g.fillRect(-5, 1, 7, 1.2); g.fillRect(-5, 4, 9, 1.2);
        } else {
          g.fillStyle = 'rgba(216,179,58,0.85)';
          g.beginPath(); g.moveTo(0, -9); g.lineTo(8, 6); g.lineTo(-8, 6); g.closePath(); g.fill();
          g.fillStyle = '#15181a';
          g.fillRect(-1.2, -4, 2.4, 6); g.fillRect(-1.2, 3, 2.4, 2);
        }
        g.restore();
      }
    }
  }

  // ---------- 6. 货架 ----------
  for (let ty = 0; ty < H; ty++) {
    for (let tx = 0; tx < W; tx++) {
      if (T(tx, ty) !== 2) continue;
      const x = tx * TILE, y = ty * TILE;
      // 投影
      g.fillStyle = 'rgba(0,0,0,0.42)';
      g.fillRect(x + 4, y + 7, TILE, TILE);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(x + 8, y + 11, TILE, TILE);
      // 架体
      g.fillStyle = '#232a2e';
      g.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
      g.strokeStyle = '#3b464c'; g.lineWidth = 1.5;
      g.strokeRect(x + 2.5, y + 2.5, TILE - 5, TILE - 5);
      g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x + 16.5, y + 4); g.lineTo(x + 16.5, y + TILE - 8); g.stroke();
      // 架上的货
      for (let c = 0; c < 2; c++) {
        for (let r = 0; r < 2; r++) {
          const hh = hash2(tx * 2 + c, ty * 2 + r, 41);
          if (hh < 0.16) continue;
          const bx = x + 4.5 + c * 13, by = y + 4.5 + r * 11;
          const bw = 8 + hh * 3, bh = 6 + hash2(tx + c, ty + r, 3) * 4;
          g.fillStyle = BOX_COLORS[Math.floor(hh * BOX_COLORS.length)];
          g.fillRect(bx, by, bw, bh);
          g.fillStyle = 'rgba(255,255,255,0.14)';
          g.fillRect(bx, by, bw, 1.4);
          g.fillStyle = 'rgba(0,0,0,0.28)';
          g.fillRect(bx, by + bh - 1.4, bw, 1.4);
        }
      }
      // 立面
      g.fillStyle = '#0e1316';
      g.fillRect(x + 2, y + TILE - 7, TILE - 4, 7);
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.fillRect(x + 2, y + TILE - 7, TILE - 4, 1);
    }
  }

  // ---------- 7. 全局脏迹 ----------
  g.save();
  for (let i = 0; i < 26; i++) {
    const x = rng() * W * TILE, y = rng() * H * TILE;
    const grd = g.createRadialGradient(x, y, 0, x, y, 50 + rng() * 90);
    grd.addColorStop(0, 'rgba(0,0,0,0.14)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(x - 150, y - 150, 300, 300);
  }
  g.restore();

  return cv;
}

// ============================================================ 光照多边形
function circlePoly(map, ox, oy, R, rays) {
  const pts = [];
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2;
    const d = castRay(map, ox, oy, a, R);
    pts.push(ox + Math.cos(a) * d, oy + Math.sin(a) * d);
  }
  return pts;
}
function conePoly(map, ox, oy, aim, half, R, rays) {
  const pts = [];
  for (let i = 0; i <= rays; i++) {
    const a = aim - half + (2 * half * i) / rays;
    const d = castRay(map, ox, oy, a, R);
    pts.push(ox + Math.cos(a) * d, oy + Math.sin(a) * d);
  }
  return pts;
}

function itemVal(ty, night) { return scrapValue(ty, night); }

// 物品图标（世界坐标、以 (x,y) 为中心，s 为缩放）
function drawItemIcon(g, ty, x, y, s, glow) {
  const def = SCRAP[ty];
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.lineWidth = 1.4;
  g.strokeStyle = 'rgba(0,0,0,0.55)';
  g.fillStyle = def.c;
  switch (def.shape) {
    case 'can':
      g.fillRect(-5, -7, 10, 14);
      g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(-5, -7, 3, 14);
      g.fillStyle = '#8c8f88'; g.beginPath(); g.ellipse(0, -7, 5, 2, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(160,50,38,0.7)'; g.fillRect(-5, -1, 10, 4);
      break;
    case 'fan':
      g.beginPath(); g.arc(0, 0, 8, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#22302f';
      g.beginPath(); g.arc(0, 0, 6, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#9fc5be'; g.lineWidth = 2;
      for (let i = 0; i < 3; i++) { const a = i * 2.094; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 5, Math.sin(a) * 5); g.stroke(); }
      break;
    case 'pot':
      roundRect(g, -6, -5, 12, 12, 3); g.fill(); g.stroke();
      g.strokeStyle = '#9a9a92'; g.lineWidth = 2; g.beginPath(); g.arc(6, 0, 4, -1.2, 1.2); g.stroke();
      g.fillStyle = '#2b2f31'; g.fillRect(-5, -7, 10, 2);
      break;
    case 'tv':
      roundRect(g, -10, -8, 20, 16, 2); g.fill(); g.stroke();
      g.fillStyle = '#1b2c2e'; g.fillRect(-8, -6, 12, 11);
      g.fillStyle = 'rgba(110,190,180,0.35)'; g.fillRect(-7, -5, 4, 9);
      g.fillStyle = '#3a3f40'; g.fillRect(5, -5, 3, 3); g.fillRect(5, 0, 3, 3);
      g.strokeStyle = '#7a8288'; g.lineWidth = 1; g.beginPath(); g.moveTo(-3, -8); g.lineTo(-6, -12); g.moveTo(2, -8); g.lineTo(4, -12); g.stroke();
      break;
    case 'radio':
      roundRect(g, -10, -6, 20, 13, 2); g.fill(); g.stroke();
      g.fillStyle = '#2a2520';
      g.beginPath(); g.arc(-4, 1, 3.2, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(4, 1, 3.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#c9b790'; g.fillRect(-3, -4.5, 12, 2);
      g.strokeStyle = '#9a9a92'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(8, -6); g.lineTo(12, -11); g.stroke();
      break;
    case 'bike':
      g.strokeStyle = def.c; g.lineWidth = 2.2;
      g.beginPath(); g.arc(-7, 3, 5, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(7, 3, 5, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = '#cfd3cc'; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(-7, 3); g.lineTo(-2, -5); g.lineTo(5, -5); g.lineTo(7, 3); g.moveTo(-2, -5); g.lineTo(1, 3); g.lineTo(5, -5); g.moveTo(1, 3); g.lineTo(-7, 3); g.stroke();
      g.beginPath(); g.moveTo(5, -5); g.lineTo(8, -9); g.lineTo(11, -9); g.stroke();
      break;
    case 'sew':
      g.fillRect(-10, -7, 20, 4);
      g.fillStyle = '#3c2f28'; g.fillRect(-10, 2, 12, 9);
      g.strokeStyle = '#c9b790'; g.lineWidth = 1.6;
      g.beginPath(); g.arc(6, 2, 6, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(6, 2); g.lineTo(6, -2); g.stroke();
      break;
    case 'finder':
      g.fillStyle = def.c;
      g.fillRect(-10, -4, 16, 8);
      g.fillStyle = '#6b5a20'; g.fillRect(-10, -4, 16, 2.4);
      g.fillStyle = '#9fb7bb'; g.beginPath(); g.ellipse(7, 0, 2.6, 4.2, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(-7, -2, 9, 1.4);
      break;
    case 'watch':
      g.strokeStyle = '#5d4a34'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(0, -11); g.lineTo(0, 11); g.stroke();
      g.fillStyle = def.c; g.beginPath(); g.arc(0, 0, 7, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = '#efe8d2'; g.beginPath(); g.arc(0, 0, 5, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#2b241c'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -3.4); g.moveTo(0, 0); g.lineTo(2.6, 1); g.stroke();
      break;
    case 'safe':
      roundRect(g, -12, -11, 24, 22, 2); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 1.5; g.strokeRect(-9, -8, 18, 16);
      g.fillStyle = '#2b3033'; g.beginPath(); g.arc(0, 0, 4.4, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#c9a227'; g.lineWidth = 1.6; g.beginPath(); g.arc(0, 0, 3, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(0, 0); g.lineTo(1.8, -1.8); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(-12, -11, 24, 2);
      break;
    default:
      g.fillRect(-6, -6, 12, 12);
  }
  g.restore();
  if (glow > 0.02) {
    g.save();
    g.globalAlpha = glow;
    const grd = g.createRadialGradient(x, y, 0, x, y, 24);
    grd.addColorStop(0, 'rgba(255,236,170,0.5)');
    grd.addColorStop(1, 'rgba(255,236,170,0)');
    g.fillStyle = grd;
    g.fillRect(x - 24, y - 24, 48, 48);
    g.restore();
  }
}

// ============================================================ 渲染器
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.fog = document.createElement('canvas');
    this.fogCtx = this.fog.getContext('2d');
    this.W = 0; this.H = 0; this.dpr = 1;
    this.zoom = 1;
    this.anim = 0;
    this.snap = null;
    this.myId = null;
    this.map = null;
    this.mapSeed = -1;
    this.mapLayer = null;
    this.lampPolys = [];
    this.cam = { x: 0, y: 0, init: false };
    this.rpos = new Map(); // id -> {x,y,aim}
    this.fx = [];
    this.floaters = [];
    this.notices = [];
    this.shake = 0;
    this.hurtFlash = 0;
    this.grain = null;
    this.lights = [];
    this.localPos = { x: 0, y: 0, aim: 0, ghost: false, out: false, alive: false };
    this.hudInfo = { nearItem: null, nearLever: false, onPad: false, own: null, canPull: false };
    this.introT = 0;
    this.lastPhase = null;
    this.evacBeepSec = -1;
    this._makeGrain();
  }

  _makeGrain() {
    const c = document.createElement('canvas');
    c.width = 160; c.height = 160;
    const g = c.getContext('2d');
    const img = g.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    this.grain = c;
  }

  resize() {
    const w = Math.max(320, window.innerWidth), h = Math.max(240, window.innerHeight);
    this.W = w; this.H = h;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.fog.width = this.canvas.width;
    this.fog.height = this.canvas.height;
    this.zoom = clamp(h / 580, 0.64, 2.0);
  }

  setMyId(id) { this.myId = id; }

  ensureMap(seed) {
    if (this.mapSeed === seed && this.map) return;
    this.mapSeed = seed;
    this.map = genMap(seed);
    this.mapLayer = buildMapLayer(this.map);
    this.lampPolys = this.map.lamps.map(l => ({ x: l.x, y: l.y, r: l.r, poly: circlePoly(this.map, l.x, l.y, l.r, 30) }));
    this.rpos.clear();
    this.fx.length = 0; this.floaters.length = 0;
    this.cam.init = false;
  }

  setSnapshot(snap) {
    this.snap = snap;
    if (snap.seed && snap.phase !== PHASE.LOBBY) this.ensureMap(snap.seed);
    if (snap.phase !== this.lastPhase) {
      if (snap.phase === PHASE.SCAVENGE && this.lastPhase !== PHASE.EVAC) {
        this.introT = 2.8;
        this.notices.length = 0;
        this.notify('舱门开启 · 开始清收', ACC);
      } else if (snap.phase === PHASE.EVAC) {
        this.notify(snap.timeLeft <= 0 ? '到点 · 货梯准备发车' : '已拉闸 · 货梯准备发车', RED);
      }
      if (snap.phase === PHASE.LOBBY) { this.rpos.clear(); this.fx.length = 0; this.floaters.length = 0; this.notices.length = 0; }
      this.lastPhase = snap.phase;
    }
  }

  notify(text, color) {
    this.notices.push({ text, color: color || INK, t: 0, life: 3.4 });
    if (this.notices.length > 4) this.notices.shift();
  }

  resetLocal(p) {
    if (!p) return;
    this.localPos.x = p.x; this.localPos.y = p.y; this.localPos.aim = p.aim || 0;
    this.cam.init = false;
  }

  // ---- 世界坐标 ----
  toWorld(cx, cy) {
    return {
      x: this.cam.x + (cx - this.W / 2) / this.zoom,
      y: this.cam.y + (cy - this.H / 2) / this.zoom,
    };
  }
  toScreen(wx, wy) {
    return {
      x: (wx - this.cam.x) * this.zoom + this.W / 2,
      y: (wy - this.cam.y) * this.zoom + this.H / 2,
    };
  }

  // ---- 事件 → 视觉反馈 ----
  onEvents(evs) {
    for (const e of evs) {
      switch (e.k) {
        case 'deposit':
          this.floaters.push({ x: e.x, y: e.y - 16, text: `+¥${e.total}`, color: ACC, t: 0, life: 1.5, size: 15 });
          this.fx.push({ type: 'ring', x: e.x, y: e.y, r0: 8, r1: 46, t: 0, life: 0.5, color: ACC });
          break;
        case 'pick':
          this.fx.push({ type: 'spark', x: e.x, y: e.y, t: 0, life: 0.35, color: '#f2dfa0' });
          break;
        case 'drop':
          break;
        case 'hit':
          this.hurtFlash = 0.45;
          this.shake = 0.5;
          this.floaters.push({ x: e.x, y: e.y - 18, text: e.dmg >= 2 ? '-2' : '-1', color: RED, t: 0, life: 1.0, size: 18 });
          this.fx.push({ type: 'burst', x: e.x, y: e.y, t: 0, life: 0.4, color: '#d84a35', n: 10 });
          break;
        case 'death':
          this.floaters.push({ x: e.x, y: e.y - 22, text: '失联', color: RED, t: 0, life: 2.2, size: 15 });
          this.fx.push({ type: 'burst', x: e.x, y: e.y, t: 0, life: 0.7, color: '#9fb7ff', n: 18 });
          this.shake = Math.max(this.shake, 0.6);
          break;
        case 'stunned':
          break;
        case 'swing':
          this.fx.push({ type: 'arc', x: e.x, y: e.y, aim: e.aim, t: 0, life: 0.22, color: e.hit ? '#ffe9a8' : '#cfd3cc', rad: 44, span: 2.3 });
          break;
        case 'claw':
          this.fx.push({ type: 'arc', x: e.x, y: e.y, aim: e.aim, t: 0, life: 0.25, color: '#e0503a', rad: 30, span: 1.6 });
          break;
        case 'ward':
          this.floaters.push({ x: e.x, y: e.y - 20, text: '护身符碎了', color: TEAL, t: 0, life: 1.6, size: 13 });
          this.fx.push({ type: 'ring', x: e.x, y: e.y, r0: 10, r1: 62, t: 0, life: 0.6, color: TEAL });
          break;
        case 'shove':
          this.fx.push({ type: 'ring', x: e.x, y: e.y, r0: 60, r1: 6, t: 0, life: 0.35, color: '#9fb7ff' });
          this.fx.push({ type: 'ring', x: e.x, y: e.y, r0: 10, r1: 50, t: 0, life: 0.45, color: '#c9d6ff' });
          break;
        case 'rattle':
          this.fx.push({ type: 'ring', x: e.x, y: e.y, r0: 6, r1: 120, t: 0, life: 0.75, color: '#9fb7ff' });
          this.fx.push({ type: 'ring', x: e.x, y: e.y, r0: 4, r1: 70, t: 0, life: 0.55, color: '#c9d6ff' });
          break;
        case 'beacon':
          this.fx.push({ type: 'beacon', x: 0, y: 0, t: 0, life: 0.9, color: '#9fb7ff' });
          break;
        case 'throw':
          break;
        case 'smoke':
          this.fx.push({ type: 'ring', x: e.x, y: e.y, r0: 10, r1: 108, t: 0, life: 0.6, color: '#aeb8b6' });
          break;
        case 'decoyPulse':
          this.fx.push({ type: 'ring', x: e.x, y: e.y, r0: 6, r1: 90, t: 0, life: 0.6, color: '#e7c14a' });
          break;
        case 'extract':
          this.floaters.push({ x: e.x, y: e.y - 20, text: '撤离', color: TEAL, t: 0, life: 2.0, size: 15 });
          break;
        case 'growl':
          this.fx.push({ type: 'ripple', x: e.x, y: e.y, r0: 6, r1: 42, t: 0, life: 0.6, color: '#e0503a' });
          break;
        default: break;
      }
    }
  }

  // ---- 主帧 ----
  frame(dt, params) {
    const snap = this.snap;
    if (!snap || !this.map) return;
    this.anim += dt;
    const { pred, cursor, localInput } = params;
    const myId = this.myId;
    const phase = snap.phase;
    const map = this.map;
    const own = snap.players.find(p => p.id === myId) || null;

    // 平滑远端实体
    const smoothSet = [];
    for (const p of snap.players) {
      if (p.id === myId) continue;
      const r = this._smooth(p.id, p.x, p.y, p.aim, dt, 13, p.ghost);
      smoothSet.push({ p, x: r.x, y: r.y, aim: r.aim });
    }
    const mons = [];
    for (const m of snap.monsters) {
      const r = this._smooth('m' + m.id, m.x, m.y, m.aim, dt, 10, false);
      mons.push({ m, x: r.x, y: r.y, aim: r.aim });
    }

    // 本地玩家位置
    let lx = 0, ly = 0, la = 0;
    if (own) {
      if (own.out) {
        const pd = map.pad;
        lx = pd.x + pd.w / 2; ly = pd.y + pd.h / 2;
      } else if (pred) {
        lx = pred.x; ly = pred.y;
      } else {
        lx = own.x; ly = own.y;
      }
      la = own.out ? -Math.PI / 2 : (own.ghost ? (cursor ? Math.atan2(cursor.y - ly, cursor.x - lx) : own.aim) : (params.aim != null ? params.aim : own.aim));
    }
    this.localPos = { x: lx, y: ly, aim: la, ghost: !!(own && own.ghost), out: !!(own && own.out) };

    // 相机
    const camT = { x: lx, y: ly };
    if (!this.cam.init) { this.cam.x = camT.x; this.cam.y = camT.y; this.cam.init = true; }
    else {
      const k = 1 - Math.exp(-10 * dt);
      this.cam.x += (camT.x - this.cam.x) * k;
      this.cam.y += (camT.y - this.cam.y) * k;
    }
    const halfW = this.W / (2 * this.zoom), halfH = this.H / (2 * this.zoom);
    const mw = map.w * TILE, mh = map.h * TILE;
    this.cam.x = mw > halfW * 2 ? clamp(this.cam.x, halfW, mw - halfW) : mw / 2;
    this.cam.y = mh > halfH * 2 ? clamp(this.cam.y, halfH, mh - halfH) : mh / 2;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.2);
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.6);
    if (this.introT > 0) this.introT = Math.max(0, this.introT - dt);

    // 视觉特效计时
    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter(f => f.t < f.life);
    for (const f of this.floaters) { f.t += dt; f.y -= dt * 22; }
    this.floaters = this.floaters.filter(f => f.t < f.life);
    for (const n of this.notices) n.t += dt;
    this.notices = this.notices.filter(n => n.t < n.life);

    // ---------------- 绘制 ----------------
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#05070a';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    const shx = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 14 : 0;
    const shy = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 14 : 0;
    const camX = this.cam.x + shx, camY = this.cam.y + shy;
    const tr = [this.dpr * this.zoom, 0, 0, this.dpr * this.zoom, this.dpr * (this.W / 2 - camX * this.zoom), this.dpr * (this.H / 2 - camY * this.zoom)];
    const worldTransform = () => ctx.setTransform(tr[0], 0, 0, tr[3], tr[4], tr[5]);

    // A. 地图
    worldTransform();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.mapLayer, 0, 0, this.mapLayer.width, this.mapLayer.height, 0, 0, mw, mh);

    // 地面层动态（撤离闸底座、诱饵哨、入库区提示、烟雾下部分）
    this._drawGroundLayer(ctx, snap, mons);

    // B. 光照与雾
    const lights = this._computeLights(snap, own, lx, ly, la, mons);
    this.lights = lights;
    this._drawFog(snap, lights, own);

    // C. 加色光晕
    worldTransform();
    this._drawGlow(ctx, lights, snap);

    // D. 实体
    worldTransform();
    this._drawEntities(ctx, snap, own, mons, cursor, phase);

    // E. 世界坐标里的特效 / 浮字
    this._drawFx(ctx);
    this._drawDust(ctx);

    // F. 屏幕空间：标签、准星、HUD、后期
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.hudInfo = this._computeHudInfo(snap, own, cursor, lx, ly);
    this._drawLabels(ctx, snap, own, mons, lx, ly);
    this._drawPost(ctx, snap, own);
    this._drawHud(ctx, snap, own, cursor, lx, ly);
  }

  _smooth(id, x, y, aim, dt, speed, snapHard) {
    let r = this.rpos.get(id);
    if (!r || snapHard || Math.hypot(r.x - x, r.y - y) > 160) {
      r = { x, y, aim };
      this.rpos.set(id, r);
      return r;
    }
    const k = 1 - Math.exp(-speed * dt);
    r.x += (x - r.x) * k;
    r.y += (y - r.y) * k;
    r.aim = angLerp(r.aim, aim, 1 - Math.exp(-14 * dt));
    return r;
  }

  // ---------------- 地面动态层 ----------------
  _drawGroundLayer(ctx, snap, mons) {
    const map = this.map;
    const t = this.anim;
    // 卸货区边界
    const pd = map.pad;
    const evac = snap.phase === PHASE.EVAC;
    ctx.save();
    ctx.lineWidth = 2.5;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = evac ? -t * 26 : -t * 5;
    ctx.strokeStyle = evac ? rgba(RED, 0.5 + 0.3 * Math.sin(t * 6)) : 'rgba(231,193,74,0.28)';
    ctx.strokeRect(pd.x + 2, pd.y + 2, pd.w - 4, pd.h - 4);
    ctx.restore();

    // 诱饵哨
    for (const d of snap.decoys) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.fillStyle = '#1b2022';
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = ACC; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.stroke();
      const blink = 0.5 + 0.5 * Math.sin(t * 14);
      ctx.fillStyle = rgba(ACC, 0.35 + 0.65 * blink);
      ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // 撤离闸底座
    const lv = map.lever;
    ctx.save();
    ctx.translate(lv.x, lv.y);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.ellipse(0, 6, 16, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#20272b';
    ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3d4a51'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#d8b33a';
    ctx.beginPath(); ctx.moveTo(-7, 5); ctx.lineTo(0, -7); ctx.lineTo(7, 5); ctx.closePath(); ctx.fill();
    ctx.restore();

    void mons;
  }

  // ---------------- 光照计算 ----------------
  _computeLights(snap, own, lx, ly, la, mons) {
    const map = this.map;
    const lights = [];
    const up = snap.up || [];
    const lampLv = up[0] || 0;
    const camHalfW = this.W / (2 * this.zoom) + 80, camHalfH = this.H / (2 * this.zoom) + 80;

    // 吊灯（视野裁剪）
    for (const lp of this.lampPolys) {
      if (Math.abs(lp.x - this.cam.x) > camHalfW + 150 || Math.abs(lp.y - this.cam.y) > camHalfH + 150) continue;
      // 闪烁
      const h = hash2(Math.round(lp.x), Math.round(lp.y), 7);
      const flick = 0.86 + 0.14 * Math.sin(this.anim * (1.4 + h * 2) + h * 20);
      const drop = (Math.sin(this.anim * 27 + h * 50) > 0.985) ? 0.35 : 1;
      lights.push({ type: 'lamp', x: lp.x, y: lp.y, r: lp.r, poly: lp.poly, k: flick * drop });
    }

    // 活着的玩家手电
    for (const p of snap.players) {
      if (p.ghost || p.out) continue;
      const isOwn = p.id === this.myId;
      const px = isOwn ? lx : (this.rpos.get(p.id) || p).x;
      const py = isOwn ? ly : (this.rpos.get(p.id) || p).y;
      let aim = isOwn ? la : (this.rpos.get(p.id) || p).aim;
      if (isOwn && own && own.ghost) continue;
      const R = PLAYER.LIGHT_R * (1 + 0.35 * lampLv);
      const amb = PLAYER.LIGHT_AMB * (1 + 0.12 * lampLv);
      lights.push({ type: 'cone', x: px, y: py, aim, half: PLAYER.LIGHT_HALF, R, poly: conePoly(map, px, py, aim, PLAYER.LIGHT_HALF, R, 34), own: isOwn });
      lights.push({ type: 'circle', x: px, y: py, r: amb, own: isOwn });
    }

    // 鬼魂本地视角
    if (own && own.ghost && !own.out) {
      lights.push({ type: 'circle', x: lx, y: ly, r: 205, own: true, ghost: true });
    }
    // 已撤离：留在货梯边
    if (own && own.out) {
      const pd = map.pad;
      lights.push({ type: 'pad', x: pd.x + pd.w / 2, y: pd.y + pd.h / 2, r: 300, own: true });
    }

    // 撤离警灯
    if (snap.phase === PHASE.EVAC) {
      const pd = map.pad;
      const cxp = pd.x + pd.w / 2, cyp = pd.y + pd.h / 2;
      lights.push({ type: 'beacon', x: cxp, y: cyp, r: 170, k: 0.6 + 0.4 * Math.sin(this.anim * 7) });
    }
    return lights;
  }

  _cutCircle(f, x, y, r, strength) {
    const g = f.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(0,0,0,${strength})`);
    g.addColorStop(0.58, `rgba(0,0,0,${strength * 0.92})`);
    g.addColorStop(0.85, `rgba(0,0,0,${strength * 0.45})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    f.fillStyle = g;
    f.beginPath(); f.arc(x, y, r, 0, Math.PI * 2); f.fill();
  }

  _cutPoly(f, poly, ox, oy, R, strength) {
    const g = f.createRadialGradient(ox, oy, 0, ox, oy, R);
    g.addColorStop(0, `rgba(0,0,0,${strength})`);
    g.addColorStop(0.5, `rgba(0,0,0,${strength * 0.95})`);
    g.addColorStop(0.82, `rgba(0,0,0,${strength * 0.6})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    f.fillStyle = g;
    f.beginPath();
    f.moveTo(ox, oy);
    for (let i = 0; i < poly.length; i += 2) f.lineTo(poly[i], poly[i + 1]);
    f.closePath();
    f.fill();
  }

  _drawFog(snap, lights, own) {
    const f = this.fogCtx;
    const dpr = this.dpr, zoom = this.zoom;
    f.setTransform(1, 0, 0, 1, 0, 0);
    f.globalCompositeOperation = 'source-over';
    f.clearRect(0, 0, this.fog.width, this.fog.height);
    // 暗部带一点冷色
    f.fillStyle = 'rgba(4,7,11,0.945)';
    f.fillRect(0, 0, this.fog.width, this.fog.height);
    f.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * (this.W / 2 - this.cam.x * zoom), dpr * (this.H / 2 - this.cam.y * zoom));
    f.globalCompositeOperation = 'destination-out';
    for (const L of lights) {
      if (L.type === 'lamp') {
        const g = f.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r);
        g.addColorStop(0, `rgba(0,0,0,${0.62 * L.k})`);
        g.addColorStop(0.6, `rgba(0,0,0,${0.5 * L.k})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        f.fillStyle = g;
        f.beginPath();
        f.moveTo(L.poly[0], L.poly[1]);
        for (let i = 2; i < L.poly.length; i += 2) f.lineTo(L.poly[i], L.poly[i + 1]);
        f.closePath(); f.fill();
      } else if (L.type === 'cone') {
        this._cutPoly(f, L.poly, L.x, L.y, L.R, 1);
      } else if (L.type === 'circle') {
        this._cutCircle(f, L.x, L.y, L.r, L.ghost ? 0.97 : 1);
      } else if (L.type === 'pad') {
        this._cutCircle(f, L.x, L.y, L.r, 0.92);
      } else if (L.type === 'beacon') {
        this._cutCircle(f, L.x, L.y, L.r, 0.34 * L.k);
      }
    }
    // 贴回主画布
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.fog, 0, 0);
    void snap; void own;
  }

  _drawGlow(ctx, lights, snap) {
    const pd = this.map.pad;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const L of lights) {
      if (L.type === 'cone') {
        const g = ctx.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.R);
        g.addColorStop(0, 'rgba(255,214,150,0.11)');
        g.addColorStop(0.5, 'rgba(255,206,138,0.06)');
        g.addColorStop(1, 'rgba(255,200,130,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(L.x, L.y);
        for (let i = 0; i < L.poly.length; i += 2) ctx.lineTo(L.poly[i], L.poly[i + 1]);
        ctx.closePath(); ctx.fill();
      } else if (L.type === 'circle') {
        const g = ctx.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r);
        g.addColorStop(0, L.ghost ? 'rgba(150,175,255,0.14)' : 'rgba(255,216,160,0.07)');
        g.addColorStop(1, 'rgba(255,216,160,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(L.x, L.y, L.r, 0, Math.PI * 2); ctx.fill();
      } else if (L.type === 'lamp') {
        const g = ctx.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r);
        g.addColorStop(0, `rgba(190,220,205,${0.12 * L.k})`);
        g.addColorStop(1, 'rgba(190,220,205,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(L.poly[0], L.poly[1]);
        for (let i = 2; i < L.poly.length; i += 2) ctx.lineTo(L.poly[i], L.poly[i + 1]);
        ctx.closePath(); ctx.fill();
      } else if (L.type === 'beacon') {
        const g = ctx.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r);
        g.addColorStop(0, `rgba(224,80,58,${0.2 * L.k})`);
        g.addColorStop(1, 'rgba(224,80,58,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(L.x, L.y, L.r, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
    void pd; void snap;
  }

  // 是否被任何光/照明覆盖（决定实体是否可见）
  inAnyLight(x, y, lights) {
    const map = this.map;
    for (const L of lights) {
      if (L.type === 'cone') {
        const dx = x - L.x, dy = y - L.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > L.R * L.R) continue;
        if (d2 > 30 * 30) {
          const ang = Math.atan2(dy, dx);
          if (Math.abs(angDiff(ang, L.aim)) > L.half + 0.06) continue;
        }
        if (lineClear(map, L.x, L.y, x, y)) return true;
      } else if (L.type === 'circle' || L.type === 'pad') {
        const dx = x - L.x, dy = y - L.y;
        if (dx * dx + dy * dy > L.r * L.r) continue;
        if (L.r > 120 || lineClear(map, L.x, L.y, x, y)) return true;
      } else if (L.type === 'lamp') {
        const dx = x - L.x, dy = y - L.y;
        if (dx * dx + dy * dy > L.r * L.r) continue;
        if (lineClear(map, L.x, L.y, x, y)) return true;
      } else if (L.type === 'beacon') {
        const dx = x - L.x, dy = y - L.y;
        if (dx * dx + dy * dy < L.r * L.r * 0.6) return true;
      }
    }
    return false;
  }

  // ---------------- 实体 ----------------
  _drawEntities(ctx, snap, own, mons, cursor, phase) {
    const map = this.map;
    const lights = this.lights;
    const t = this.anim;
    const ownGhost = !!(own && own.ghost && !own.out);
    const ownOut = !!(own && own.out);
    const night = snap.night || 1;

    // 吊灯灯具（自发光）
    for (const lp of this.lampPolys) {
      const sx = (lp.x - this.cam.x) * this.zoom + this.W / 2;
      if (sx < -60 || sx > this.W + 60) continue;
      const h = hash2(Math.round(lp.x), Math.round(lp.y), 7);
      const fl = 0.75 + 0.25 * Math.sin(t * (1.4 + h * 2) + h * 20);
      ctx.save();
      ctx.translate(lp.x, lp.y);
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(-11, -3, 22, 7);
      ctx.fillStyle = '#0f1416';
      ctx.fillRect(-10, -4, 20, 7);
      ctx.fillStyle = `rgba(226,240,225,${0.72 * fl})`;
      ctx.fillRect(-8, -2, 16, 3);
      ctx.restore();
    }

    // 烟雾（下层）
    for (const s of snap.smokes) {
      const a = Math.min(1, s.life / 1.2) * 0.55;
      for (let k = 0; k < 5; k++) {
        const a2 = t * 0.35 + k * 1.7 + s.x * 0.01;
        const px = s.x + Math.cos(a2) * s.r * 0.32, py = s.y + Math.sin(a2 * 1.3) * s.r * 0.28;
        const g = ctx.createRadialGradient(px, py, 0, px, py, s.r * 0.75);
        g.addColorStop(0, `rgba(160,168,166,${a})`);
        g.addColorStop(1, 'rgba(140,150,148,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(px, py, s.r * 0.75, 0, Math.PI * 2); ctx.fill();
      }
    }

    // 地面物品
    for (const it of snap.items) {
      const nearMe = own && !own.out && Math.hypot(it.x - this.localPos.x, it.y - this.localPos.y) < 56;
      const visible = ownGhost ? Math.hypot(it.x - this.localPos.x, it.y - this.localPos.y) < 170 : (ownOut ? false : (nearMe || this.inAnyLight(it.x, it.y, lights)));
      if (!visible) continue;
      const tw = 0.5 + 0.5 * Math.sin(t * 2.4 + it.id * 1.3);
      // 阴影
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath(); ctx.ellipse(it.x, it.y + 8, 11, 4.5, 0, 0, Math.PI * 2); ctx.fill();
      drawItemIcon(ctx, it.ty, it.x, it.y, 1, 0.18 + tw * 0.3);
    }

    // 玩家（先画残响，再画活人）
    const players = snap.players;
    for (const p of players) {
      if (p.out) continue;
      const isOwn = p.id === this.myId;
      const r = isOwn ? { x: this.localPos.x, y: this.localPos.y, aim: this.localPos.aim } : (this.rpos.get(p.id) || p);
      if (p.ghost) {
        if (isOwn) { this._drawGhost(ctx, p, r.x, r.y, r.aim, 1, true, ownGhost); continue; }
        // 残响：对活人只有在视野内且较近才可见
        const d = Math.hypot(r.x - this.localPos.x, r.y - this.localPos.y);
        if (ownOut) continue;
        const vis = ownGhost ? true : (d < 300 && lineClear(map, this.localPos.x, this.localPos.y, r.x, r.y));
        if (vis) this._drawGhost(ctx, p, r.x, r.y, r.aim, ownGhost ? 0.35 : clamp(1.15 - d / 320, 0.25, 0.9), isOwn, ownGhost);
        continue;
      }
      // 活人：自己永远画；队友需要视野/光照或较近
      const d = Math.hypot(r.x - this.localPos.x, r.y - this.localPos.y);
      let vis = isOwn;
      if (!vis) {
        if (ownGhost) vis = true;
        else if (ownOut) vis = this.inAnyLight(r.x, r.y, lights);
        else vis = this.inAnyLight(r.x, r.y, lights) || (d < 230 && lineClear(map, this.localPos.x, this.localPos.y, r.x, r.y));
      }
      if (!vis) continue;
      this._drawPlayer(ctx, p, r.x, r.y, r.aim, isOwn, snap, t);
    }

    // 怪物
    for (const { m, x, y, aim } of mons) {
      let vis;
      if (ownGhost) vis = true;
      else if (ownOut) vis = false;
      else vis = this.inAnyLight(x, y, lights) || (m.st === 'chase' && Math.hypot(x - this.localPos.x, y - this.localPos.y) < 150);
      if (!vis) continue;
      this._drawMonster(ctx, m, x, y, aim, t, ownGhost ? 0.6 : 1);
    }

    // 撤离闸手柄
    this._drawLever(ctx, snap, t);

    // 拾取高亮圈：靠近的可拾取物
    if (own && !own.ghost && !own.out && phase !== PHASE.RESULT) {
      let best = null, bd = PLAYER.PICK_R;
      for (const it of snap.items) {
        const d = Math.hypot(it.x - this.localPos.x, it.y - this.localPos.y);
        if (d < bd) { bd = d; best = it; }
      }
      if (best) {
        const pul = 0.6 + 0.4 * Math.sin(t * 5);
        ctx.strokeStyle = rgba(ACC, 0.5 + 0.4 * pul);
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.arc(best.x, best.y, 17 + pul * 2, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
      void night;
    }
  }

  _drawPlayer(ctx, p, x, y, aim, isOwn, snap, t) {
    const col = PLAYER_COLORS[p.ci % 4];
    ctx.save();
    ctx.translate(x, y);
    // 影子
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.beginPath(); ctx.ellipse(0, 6, 12, 6, 0, 0, Math.PI * 2); ctx.fill();
    if (isOwn) {
      ctx.strokeStyle = rgba(col, 0.4);
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 5]);
      ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.rotate(aim);
    const bob = Math.sin(t * 9 + (p.x * 0.05)) * (p.stun > 0 ? 0 : 0.8);
    // 背包
    const bagN = p.bag ? p.bag.length : 0;
    ctx.fillStyle = '#2f3a33';
    roundRect(ctx, -15, -8, 10, 16, 2.5); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1; ctx.stroke();
    // 背包里露出的小货箱
    for (let i = 0; i < Math.min(bagN, 5); i++) {
      const bx = -14 + (i % 2) * 4.5, by = -6 + Math.floor(i / 2) * 4.6;
      ctx.fillStyle = ['#b99a55', '#8296a0', '#a8624e', '#c2b26a', '#6f8e92'][i % 5];
      ctx.fillRect(bx, by, 4, 3.6);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(bx, by, 4, 1);
    }
    // 身体
    ctx.fillStyle = '#27323a';
    ctx.beginPath(); ctx.ellipse(0, bob * 0.3, 10.5, 8.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 1.4; ctx.stroke();
    // 肩带 / 配色
    ctx.strokeStyle = col; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(0, 0, 9.4, -0.9, 0.9); ctx.stroke();
    // 手电（手臂朝前）
    ctx.strokeStyle = '#c7a886'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(4, -7); ctx.lineTo(11, -3.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(4, 7); ctx.lineTo(11, 3.5); ctx.stroke();
    ctx.fillStyle = '#3a3f40';
    roundRect(ctx, 10, -4.2, 6, 4, 1.4); ctx.fill();
    ctx.fillStyle = '#fff2cf';
    ctx.beginPath(); ctx.arc(16, -2.2, 1.6, 0, Math.PI * 2); ctx.fill();
    // 头
    ctx.fillStyle = '#d8b388';
    ctx.beginPath(); ctx.arc(3, bob * 0.2, 5.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.2; ctx.stroke();
    // 安全帽
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(2.2, bob * 0.2, 5.3, Math.PI * 0.95, Math.PI * 1.95); ctx.fill();
    ctx.fillRect(-2.6, -0.8 + bob * 0.2, 8.4, 1.6);
    ctx.restore();

    // 受击闪白
    if (p.inv > 0 && p.inv > 0.6) {
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2); ctx.stroke();
    }
    // 拉闸进度环
    if (p.pullT > 0.02) {
      const k = Math.min(1, p.pullT / 1.0);
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, y, 20, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = ACC; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.stroke();
    }
    // 眩晕
    if (p.stun > 0.05) {
      ctx.save();
      ctx.translate(x, y - 18);
      for (let i = 0; i < 3; i++) {
        const a = t * 6 + i * 2.1;
        ctx.fillStyle = '#ffe08a';
        ctx.beginPath(); ctx.arc(Math.cos(a) * 9, Math.sin(a) * 3, 1.8, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    void snap;
  }

  _drawGhost(ctx, p, x, y, aim, alpha, isOwn, ownGhost) {
    const col = PLAYER_COLORS[p.ci % 4];
    const t = this.anim;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.85 + 0.15 * Math.sin(t * 3 + p.x * 0.02);
    const g = ctx.createRadialGradient(x, y, 0, x, y, 34);
    g.addColorStop(0, rgba('#9fb7ff', 0.42 * alpha * pulse));
    g.addColorStop(0.45, rgba(col, 0.16 * alpha));
    g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // 核心
    ctx.save();
    ctx.globalAlpha = alpha * 0.9;
    const yy = y + Math.sin(t * 2.2 + p.ci) * 2;
    ctx.fillStyle = '#dbe4ff';
    ctx.beginPath();
    ctx.ellipse(x, yy, 6.5, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgba(col, 0.9);
    ctx.beginPath(); ctx.arc(x, yy - 2, 3.2, 0, Math.PI * 2); ctx.fill();
    // 尾迹
    ctx.strokeStyle = rgba('#9fb7ff', 0.5);
    ctx.lineWidth = 1.6;
    for (let k = 0; k < 3; k++) {
      const off = Math.sin(t * 4 + k * 2 + p.x) * 4;
      ctx.beginPath();
      ctx.moveTo(x - 4 + off, yy + 8 + k * 3);
      ctx.quadraticCurveTo(x + off, yy + 16 + k * 4, x - 3 + off, yy + 12 + k * 4);
      ctx.stroke();
    }
    ctx.restore();
    if (isOwn) {
      ctx.strokeStyle = rgba('#9fb7ff', 0.4);
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 6]);
      ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    void aim; void ownGhost;
  }

  _drawMonster(ctx, m, x, y, aim, t, alpha) {
    const def = MONSTERS[m.k];
    if (!def) return;
    const chasing = m.st === 'chase';
    const stunned = m.st === 'stunned';
    const speedBob = chasing ? 11 : 4.5;
    const bob = Math.sin(t * speedBob + m.id * 1.7) * (chasing ? 1.6 : 0.9);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    // 影子
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath(); ctx.ellipse(0, 7, def.r + 4, (def.r + 4) * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(aim + Math.sin(t * (chasing ? 10 : 4) + m.id) * 0.05);
    if (m.k === 'crawler') {
      // 六条腿
      ctx.strokeStyle = tint(def.body, 0.62); ctx.lineWidth = 2.4; ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const side = i < 3 ? -1 : 1;
        const k = i % 3;
        const ph = t * (chasing ? 16 : 8) + i * 1.9 + m.id;
        const ox = -6 + k * 6;
        const sw = Math.sin(ph) * 3.2;
        ctx.beginPath();
        ctx.moveTo(ox, side * 4);
        ctx.lineTo(ox + sw - 2, side * (10 + Math.cos(ph) * 1.5));
        ctx.lineTo(ox + sw * 1.4, side * 15);
        ctx.stroke();
      }
      // 躯干
      ctx.fillStyle = def.body;
      ctx.beginPath(); ctx.ellipse(0, bob * 0.25, 11, 8.4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.beginPath(); ctx.ellipse(-2, -2, 7, 4, 0, 0, Math.PI * 2); ctx.fill();
      // 背上叠的货
      ctx.fillStyle = '#8a6b3f'; ctx.fillRect(-9, -3, 7, 6);
      ctx.fillStyle = '#a89455'; ctx.fillRect(-7, -5, 5, 4);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(-9, 2, 7, 1.2);
      // 眼睛
      const eg = 0.6 + 0.4 * Math.sin(t * 5 + m.id);
      ctx.fillStyle = def.eye;
      ctx.globalAlpha = alpha * (chasing ? 1 : 0.75 * eg);
      ctx.beginPath(); ctx.arc(7, -3.2, 1.9, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(7, 3.2, 1.9, 0, Math.PI * 2); ctx.fill();
    } else if (m.k === 'listener') {
      // 瘦长身躯
      ctx.fillStyle = def.body;
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 11.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.42)'; ctx.lineWidth = 1.4; ctx.stroke();
      // 长臂前伸
      ctx.strokeStyle = tint(def.body, 0.82); ctx.lineWidth = 3; ctx.lineCap = 'round';
      const reach = chasing ? 19 : 13;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(3, side * 8);
        ctx.quadraticCurveTo(11, side * (10 + Math.sin(t * 7 + side) * 1.5), reach, side * (5 + side * 1.5));
        ctx.stroke();
      }
      // 头 + 大耳
      ctx.fillStyle = tint(def.body, 1.04);
      ctx.beginPath(); ctx.arc(6, 0, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = tint(def.body, 0.88);
      ctx.beginPath(); ctx.ellipse(3, -8, 5.5, 2.6, -0.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(3, 8, 5.5, 2.6, 0.6, 0, Math.PI * 2); ctx.fill();
      // 无眼，只有裂开的嘴
      const open = chasing ? 4.6 : 1.6 + 0.6 * Math.sin(t * 3);
      ctx.fillStyle = '#2a0e0c';
      ctx.beginPath(); ctx.ellipse(10, 0, 2.4 + open * 0.35, open, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.ellipse(10, 0, 2.4 + open * 0.35, open, 0, 0, Math.PI * 2); ctx.stroke();
    } else {
      // stalker 尾货吞噬者
      // 粗臂
      ctx.strokeStyle = tint(def.body, 0.72); ctx.lineWidth = 6; ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        const sw = Math.sin(t * (chasing ? 7 : 3) + side) * 3;
        ctx.beginPath();
        ctx.moveTo(-2, side * 10);
        ctx.quadraticCurveTo(8, side * (16 + sw * 0.4), 16 + sw, side * (12 + sw * 0.3));
        ctx.stroke();
      }
      // 躯干
      ctx.fillStyle = def.body;
      ctx.beginPath(); ctx.ellipse(0, bob * 0.3, 16, 13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.beginPath(); ctx.ellipse(-3, -4, 10, 6, 0, 0, Math.PI * 2); ctx.fill();
      // 熔炉裂纹
      const glow = chasing ? 1 : 0.55 + 0.2 * Math.sin(t * 3 + m.id);
      ctx.strokeStyle = rgba('#ff6a3c', 0.55 + 0.4 * glow); ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-6, -4); ctx.lineTo(-1, 0); ctx.lineTo(-4, 5);
      ctx.moveTo(2, -6); ctx.lineTo(5, -1); ctx.lineTo(2, 4);
      ctx.moveTo(6, -3); ctx.lineTo(10, 1);
      ctx.stroke();
      // 小头 + 眼
      ctx.fillStyle = tint(def.body, 0.86);
      ctx.beginPath(); ctx.arc(11, 0, 6.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = def.eye;
      ctx.globalAlpha = alpha * (0.55 + 0.45 * glow);
      ctx.beginPath(); ctx.arc(14, -2.6, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(14, 2.6, 1.8, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    // 眩晕星星 / 警觉标记
    ctx.save();
    ctx.globalAlpha = 1;
    if (stunned) {
      for (let i = 0; i < 3; i++) {
        const a = t * 7 + i * 2.09;
        ctx.fillStyle = '#ffe08a';
        ctx.beginPath(); ctx.arc(x + Math.cos(a) * 14, y - def.r - 8 + Math.sin(a) * 4, 2, 0, Math.PI * 2); ctx.fill();
      }
    } else if (chasing && !m.see) {
      // 听声辨位的追击者：红色问号
      ctx.fillStyle = RED;
      ctx.font = fontSans(16, 900);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('?', x, y - def.r - 14);
    } else if (chasing) {
      ctx.fillStyle = RED;
      ctx.font = fontSans(18, 900);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('!', x, y - def.r - 14);
    }
    ctx.restore();
  }

  _drawLever(ctx, snap, t) {
    const lv = this.map.lever;
    const up = snap.phase !== PHASE.EVAC;
    ctx.save();
    ctx.translate(lv.x, lv.y);
    ctx.rotate(up ? -0.85 : 0.9);
    ctx.strokeStyle = '#8a959a'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -17); ctx.stroke();
    ctx.fillStyle = up ? '#d8b33a' : RED;
    ctx.beginPath(); ctx.arc(0, -20, 5.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.restore();
    // 闸门旁的小灯
    const blink = snap.phase === PHASE.EVAC ? (0.5 + 0.5 * Math.sin(t * 10)) : 0.25;
    ctx.fillStyle = snap.phase === PHASE.EVAC ? rgba(RED, 0.5 + 0.5 * blink) : 'rgba(216,179,58,0.6)';
    ctx.beginPath(); ctx.arc(lv.x + 10, lv.y + 8, 2.4, 0, Math.PI * 2); ctx.fill();
  }

  _drawFx(ctx) {
    for (const f of this.fx) {
      const k = f.t / f.life;
      ctx.save();
      if (f.type === 'ring' || f.type === 'ripple') {
        const r = f.r0 + (f.r1 - f.r0) * (f.type === 'ripple' ? k : 1 - Math.pow(1 - k, 2));
        ctx.strokeStyle = rgba(f.color || ACC, (1 - k) * 0.8);
        ctx.lineWidth = f.type === 'ripple' ? 1.6 : 2.4;
        ctx.beginPath(); ctx.arc(f.x, f.y, Math.max(1, r), 0, Math.PI * 2); ctx.stroke();
        if (f.type === 'ripple') {
          ctx.strokeStyle = rgba(f.color || ACC, (1 - k) * 0.35);
          ctx.beginPath(); ctx.arc(f.x, f.y, Math.max(1, r * 0.6), 0, Math.PI * 2); ctx.stroke();
        }
      } else if (f.type === 'burst') {
        for (let i = 0; i < (f.n || 10); i++) {
          const a = (i / (f.n || 10)) * Math.PI * 2 + f.t * 2;
          const d = 6 + k * 34;
          ctx.fillStyle = rgba(f.color, (1 - k) * 0.9);
          ctx.beginPath(); ctx.arc(f.x + Math.cos(a) * d, f.y + Math.sin(a) * d, 2.2 * (1 - k) + 0.4, 0, Math.PI * 2); ctx.fill();
        }
      } else if (f.type === 'spark') {
        const s = 1 - k;
        ctx.strokeStyle = rgba(f.color, s * 0.9); ctx.lineWidth = 2;
        for (let i = 0; i < 4; i++) {
          const a = i * Math.PI / 2 + 0.4;
          ctx.beginPath();
          ctx.moveTo(f.x + Math.cos(a) * 4, f.y + Math.sin(a) * 4);
          ctx.lineTo(f.x + Math.cos(a) * (10 + 8 * k), f.y + Math.sin(a) * (10 + 8 * k));
          ctx.stroke();
        }
      } else if (f.type === 'arc') {
        ctx.translate(f.x, f.y);
        ctx.rotate(f.aim);
        const sweep = f.span * Math.min(1, k * 2.2);
        ctx.strokeStyle = rgba(f.color, (1 - k) * 0.85);
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(0, 0, f.rad, -sweep / 2, sweep / 2); ctx.stroke();
        ctx.strokeStyle = rgba('#ffffff', (1 - k) * 0.35);
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(0, 0, f.rad - 5, -sweep / 2, sweep / 2); ctx.stroke();
      } else if (f.type === 'beacon') {
        // 全屏蓝白闪烁
        ctx.fillStyle = rgba('#9fb7ff', (1 - k) * 0.12 * (0.5 + 0.5 * Math.sin(f.t * 30)));
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.fillRect(0, 0, this.W, this.H);
      }
      ctx.restore();
    }
  }

  _drawDust(ctx) {
    const t = this.anim;
    const viewW = this.W / this.zoom, viewH = this.H / this.zoom;
    const x0 = this.cam.x - viewW / 2, y0 = this.cam.y - viewH / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(230,225,205,0.16)';
    for (let i = 0; i < 36; i++) {
      const h1 = hash2(i, 3, 1), h2 = hash2(i, 7, 2);
      const px = x0 + ((h1 * viewW + t * (4 + h2 * 9)) % viewW);
      const py = y0 + ((h2 * viewH + Math.sin(t * 0.5 + i) * 14 + t * 2) % viewH);
      ctx.fillRect(px, py, 1.3, 1.3);
    }
    ctx.restore();
  }

  // ---------------- 标签（屏幕空间） ----------------
  _drawLabels(ctx, snap, own, mons, lx, ly) {
    const map = this.map;
    const night = snap.night || 1;
    const lights = this.lights;
    const ownGhost = !!(own && own.ghost && !own.out);
    const ownOut = !!(own && own.out);
    const t = this.anim;
    ctx.textBaseline = 'middle';

    // 物品价签
    if (!ownOut) {
      for (const it of snap.items) {
        const d = Math.hypot(it.x - this.localPos.x, it.y - this.localPos.y);
        const vis = ownGhost ? d < 170 : (d < 56 || this.inAnyLight(it.x, it.y, lights));
        if (!vis) continue;
        const s = this.toScreen(it.x, it.y);
        if (s.x < -40 || s.x > this.W + 40 || s.y < -40 || s.y > this.H + 40) continue;
        const val = itemVal(it.ty, night);
        const txt = `¥${val}`;
        ctx.font = fontMono(10, 700);
        const w = ctx.measureText(txt).width + 10;
        const y = s.y + 17 * this.zoom;
        ctx.fillStyle = 'rgba(6,9,10,0.78)';
        roundRect(ctx, s.x - w / 2, y - 8, w, 15, 3); ctx.fill();
        const tier = val >= 80 ? '#f08a5d' : val >= 45 ? ACC : val >= 20 ? '#9fc3bb' : '#a9ada6';
        ctx.strokeStyle = rgba(tier, 0.55); ctx.lineWidth = 1;
        roundRect(ctx, s.x - w / 2, y - 8, w, 15, 3); ctx.stroke();
        ctx.fillStyle = tier;
        ctx.textAlign = 'center';
        ctx.fillText(txt, s.x, y + 0.5);
      }
    }

    // 玩家名牌
    for (const p of snap.players) {
      if (p.out) continue;
      const isOwn = p.id === this.myId;
      const isGhost = p.ghost;
      const r = isOwn ? this.localPos : (this.rpos.get(p.id) || p);
      let vis = isOwn || ownGhost;
      if (!vis) {
        const d = Math.hypot(r.x - this.localPos.x, r.y - this.localPos.y);
        if (isGhost) vis = d < 300 && lineClear(map, this.localPos.x, this.localPos.y, r.x, r.y);
        else vis = this.inAnyLight(r.x, r.y, lights) || (d < 230 && lineClear(map, this.localPos.x, this.localPos.y, r.x, r.y));
      }
      if (!vis || ownOut) continue;
      const s = this.toScreen(r.x, r.y);
      if (s.x < -80 || s.x > this.W + 80) continue;
      const col = PLAYER_COLORS[p.ci % 4];
      const y = s.y - (isGhost ? 30 : 21) * this.zoom - 4;
      ctx.font = fontSans(11.5, 700);
      ctx.textAlign = 'center';
      const label = p.name + (isOwn ? ' · 你' : '');
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(4,6,8,0.85)';
      ctx.strokeText(label, s.x, y);
      ctx.fillStyle = isGhost ? '#b9c8ff' : col;
      ctx.fillText(label, s.x, y);
      if (isGhost) {
        ctx.font = fontSans(9.5, 600);
        ctx.fillStyle = 'rgba(185,200,255,0.75)';
        ctx.fillText('残响', s.x, y - 12);
      }
    }

    // 报点 / 鬼魂视角：怪物标记（可穿墙）
    const ping = snap.pingT > 0;
    if (ping || ownGhost) {
      for (const { m, x, y } of mons) {
        const s = this.toScreen(x, y);
        const sx = clamp(s.x, 26, this.W - 26), sy = clamp(s.y, 70, this.H - 26);
        const off = Math.hypot(sx - s.x, sy - s.y) > 2;
        const pul = 0.55 + 0.45 * Math.sin(t * 6 + m.id);
        const a = ping ? (ownGhost ? 0.45 : 0.9) : 0.5;
        ctx.save();
        ctx.translate(sx, sy - (off ? 0 : 26 * this.zoom));
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = rgba(RED, a * (0.55 + 0.35 * pul));
        ctx.fillRect(-6, -6, 12, 12);
        ctx.strokeStyle = `rgba(255,220,200,${0.7 * a})`; ctx.lineWidth = 1.4;
        ctx.strokeRect(-6, -6, 12, 12);
        ctx.restore();
        ctx.fillStyle = '#1a0d0a';
        ctx.font = fontMono(10, 700);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('!', sx, sy - (off ? 0 : 26 * this.zoom) + 0.5);
        if (off) {
          const ang = Math.atan2(sy - s.y, sx - s.x);
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(ang);
          ctx.fillStyle = rgba(RED, 0.75);
          ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(4, -5); ctx.lineTo(4, 5); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      }
    }

    // 浮字
    for (const f of this.floaters) {
      const s = this.toScreen(f.x, f.y);
      const a = 1 - Math.pow(f.t / f.life, 2);
      ctx.font = fontSans(f.size || 14, 800);
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = `rgba(4,6,8,${0.8 * a})`;
      ctx.strokeText(f.text, s.x, s.y);
      ctx.fillStyle = rgba0(f.color, a);
      ctx.fillText(f.text, s.x, s.y);
    }
    void lx; void ly;
  }

  // ---------------- 后期 ----------------
  _drawPost(ctx, snap, own) {
    const W = this.W, H = this.H;
    // 暗角
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.32, W / 2, H / 2, Math.max(W, H) * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(0.75, 'rgba(0,0,0,0.32)');
    vg.addColorStop(1, 'rgba(0,0,0,0.78)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    // 胶片颗粒
    ctx.save();
    ctx.globalAlpha = 0.055;
    ctx.globalCompositeOperation = 'overlay';
    const ox = Math.floor(Math.random() * 160), oy = Math.floor(Math.random() * 160);
    for (let x = -ox; x < W; x += 160) for (let y = -oy; y < H; y += 160) ctx.drawImage(this.grain, x, y);
    ctx.restore();

    // 受击红闪
    if (this.hurtFlash > 0) {
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.7);
      g.addColorStop(0, 'rgba(200,40,26,0)');
      g.addColorStop(1, `rgba(200,40,26,${0.5 * this.hurtFlash})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // 怪物靠近的心跳红边
    if (own && !own.ghost && !own.out) {
      let md = 1e9;
      for (const m of snap.monsters) md = Math.min(md, Math.hypot(m.x - this.localPos.x, m.y - this.localPos.y));
      if (md < 420) {
        const k = (1 - md / 420);
        const pul = 0.5 + 0.5 * Math.sin(this.anim * (4 + k * 6));
        const a = k * k * (0.28 + 0.22 * pul);
        const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.72);
        g.addColorStop(0, 'rgba(190,30,20,0)');
        g.addColorStop(1, `rgba(190,30,20,${a})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
    }

    // 鬼魂视角冷色罩
    if (own && own.ghost && !own.out) {
      ctx.fillStyle = 'rgba(40,56,110,0.10)';
      ctx.fillRect(0, 0, W, H);
    }
    // 撤离阶段红色呼吸
    if (snap.phase === PHASE.EVAC) {
      const a = 0.05 + 0.05 * Math.sin(this.anim * 5);
      ctx.fillStyle = `rgba(200,40,26,${a})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  // ---------------- HUD ----------------
  _drawHud(ctx, snap, own, cursor, lx, ly) {
    const W = this.W, H = this.H;
    const t = this.anim;
    const phase = snap.phase;
    const night = snap.night || 1;
    const pad = (n) => String(n).padStart(2, '0');

    // ---- 顶部左：夜班信息 ----
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = ACC;
    ctx.font = fontSans(13, 800);
    const phaseLabel = phase === PHASE.EVAC ? '撤离中' : '搜刮中';
    ctx.fillText(`第 ${pad(night)} 夜 · ${phaseLabel}`, 22, 26);
    ctx.fillStyle = rgba(INK, 0.5);
    ctx.font = fontSans(10.5, 500);
    ctx.fillText('恒昌资产处置 / 三号仓', 22, 44);

    // ---- 顶部中：计时 + 指标 ----
    const evac = phase === PHASE.EVAC;
    const time = evac ? snap.evacT : snap.timeLeft;
    const mm = Math.floor(time / 60), ss = Math.floor(time % 60);
    const timeStr = `${pad(mm)}:${pad(ss)}`;
    ctx.textAlign = 'center';
    ctx.font = fontMono(36, 700);
    const urgent = evac || time < 20;
    ctx.fillStyle = urgent ? RED : INK;
    ctx.fillText(timeStr, W / 2, 42);
    ctx.font = fontSans(10.5, 600);
    ctx.fillStyle = urgent ? rgba(RED, 0.9) : rgba(INK, 0.55);
    ctx.fillText(evac ? '货梯发车倒计时 · 站上货梯才算撤离' : '剩余搜刮时间', W / 2, 68);

    // 指标条
    const bw = Math.min(320, W * 0.34), bh = 7;
    const bx = W / 2 - bw / 2, by = 86;
    const pct = clamp(snap.haul / Math.max(1, snap.quota), 0, 1.25);
    ctx.fillStyle = 'rgba(8,12,14,0.78)';
    roundRect(ctx, bx - 2, by - 2, bw + 4, bh + 4, 4); ctx.fill();
    ctx.fillStyle = 'rgba(233,227,211,0.12)';
    roundRect(ctx, bx, by, bw, bh, 2.5); ctx.fill();
    const met = snap.haul >= snap.quota;
    const grd = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    if (met) { grd.addColorStop(0, '#4f9e93'); grd.addColorStop(1, TEAL); }
    else { grd.addColorStop(0, '#b8942f'); grd.addColorStop(1, ACC); }
    ctx.fillStyle = grd;
    roundRect(ctx, bx, by, Math.max(3, bw * Math.min(1, pct)), bh, 2.5); ctx.fill();
    ctx.font = fontMono(11.5, 700);
    ctx.textAlign = 'center';
    ctx.fillStyle = met ? TEAL : ACC;
    ctx.fillText(`入库 ¥${snap.haul} / 指标 ¥${snap.quota}`, W / 2, by + 21);
    // 达标小戳
    if (met && !evac) {
      ctx.fillStyle = TEAL;
      ctx.font = fontSans(10.5, 800);
      ctx.fillText('已达标 · 可撤离', W / 2, by + 39);
    }

    // 撤离时：指向货梯的指示
    if (evac && own && !own.out) {
      const tgt = { x: this.map.pad.x + this.map.pad.w / 2, y: this.map.pad.y + this.map.pad.h / 2 };
      const ang = Math.atan2(tgt.y - ly, tgt.x - lx);
      const dist = Math.hypot(tgt.x - lx, tgt.y - ly);
      const ax = W / 2, ay = 120;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.fillStyle = RED;
      ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-6, -6.5); ctx.lineTo(-2.5, 0); ctx.lineTo(-6, 6.5); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.font = fontMono(11, 700);
      ctx.fillStyle = rgba(INK, 0.85);
      ctx.textAlign = 'center';
      ctx.fillText(`货梯 ${Math.round(dist / TILE)} 格`, ax, ay + 18);
    }

    // ---- 顶部右：小队 ----
    const rosterW = 176;
    const rx = W - 22 - rosterW;
    let ry = 20;
    const rowH = 26;
    const n = snap.players.length;
    ctx.fillStyle = 'rgba(8,12,14,0.55)';
    roundRect(ctx, rx - 10, ry - 6, rosterW + 14, n * rowH + 12, 6); ctx.fill();
    for (const p of snap.players) {
      const col = PLAYER_COLORS[p.ci % 4];
      const isOwn = p.id === this.myId;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(rx + 2, ry + 9, 3.6, 0, Math.PI * 2); ctx.fill();
      ctx.textAlign = 'left';
      ctx.font = fontSans(11.5, isOwn ? 800 : 600);
      ctx.fillStyle = p.out ? rgba(INK, 0.35) : (isOwn ? INK : rgba(INK, 0.85));
      let nm = p.name.length > 5 ? p.name.slice(0, 5) : p.name;
      ctx.fillText(nm + (isOwn ? ' (你)' : ''), rx + 11, ry + 9);
      // 心
      for (let i = 0; i < 3; i++) {
        const hx = rx + 92 + i * 12, hy = ry + 9;
        ctx.fillStyle = i < p.hp ? (p.hp === 1 ? RED : '#d9695a') : 'rgba(233,227,211,0.14)';
        ctx.beginPath(); ctx.arc(hx, hy, 3.4, 0, Math.PI * 2); ctx.fill();
      }
      // 状态 / 背包
      ctx.textAlign = 'right';
      ctx.font = fontMono(10.5, 700);
      if (p.out) { ctx.fillStyle = TEAL; ctx.fillText('已撤离', rx + rosterW - 2, ry + 9); }
      else if (p.ghost) { ctx.fillStyle = '#9fb7ff'; ctx.fillText('残响', rx + rosterW - 2, ry + 9); }
      else { ctx.fillStyle = rgba(INK, 0.6); ctx.fillText(`${p.bag.length}/${bagSlotsOf(snap)} · ¥${p.dep}`, rx + rosterW - 2, ry + 9); }
      ry += rowH;
    }

    // ---- 底部左：背包 ----
    if (own && !own.ghost && !own.out) {
      const slots = bagSlotsOf(snap);
      const cardW = 66, cardH = 74, gap = 7;
      const bx0 = 22, by0 = H - 48 - cardH;
      ctx.textAlign = 'left';
      ctx.font = fontSans(10.5, 600);
      ctx.fillStyle = rgba(INK, 0.5);
      ctx.fillText(`工装背带 ${own.bag.length}/${slots} · 重量 ${own.bagW}`, bx0, by0 - 10);
      for (let i = 0; i < slots; i++) {
        const x = bx0 + i * (cardW + gap), y = by0;
        const ty = own.bag[i];
        ctx.fillStyle = 'rgba(8,12,14,0.72)';
        roundRect(ctx, x, y, cardW, cardH, 6); ctx.fill();
        if (ty != null) {
          ctx.strokeStyle = 'rgba(233,227,211,0.22)'; ctx.lineWidth = 1;
          roundRect(ctx, x, y, cardW, cardH, 6); ctx.stroke();
          drawItemIcon(ctx, ty, x + cardW / 2, y + 28, 1.15, 0);
          ctx.textAlign = 'center';
          ctx.font = fontSans(10, 600);
          ctx.fillStyle = rgba(INK, 0.85);
          let nm = SCRAP[ty].zh;
          if (nm.length > 4) nm = nm.slice(0, 4);
          ctx.fillText(nm, x + cardW / 2, y + 54);
          ctx.font = fontMono(11, 700);
          ctx.fillStyle = ACC;
          ctx.fillText(`¥${itemVal(ty, night)}`, x + cardW / 2, y + 67);
        } else {
          ctx.strokeStyle = 'rgba(233,227,211,0.12)'; ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          roundRect(ctx, x + 0.5, y + 0.5, cardW - 1, cardH - 1, 6); ctx.stroke();
          ctx.setLineDash([]);
          ctx.textAlign = 'center';
          ctx.font = fontSans(10, 500);
          ctx.fillStyle = 'rgba(233,227,211,0.18)';
          ctx.fillText('空', x + cardW / 2, y + cardH / 2);
        }
      }
    }

    // ---- 底部右：技能 / 残响能力 ----
    {
      const isGhost = !!(own && own.ghost && !own.out);
      const items = [];
      const up = snap.up || [];
      if (isGhost) {
        for (let i = 0; i < 3; i++) items.push({ key: String(i + 1), zh: GHOST_AB[i].zh, cd: own.gcds[i], cdMax: GHOST_AB[i].cd, has: true, ghost: true });
      } else if (own && !own.out) {
        const defs = [['bar', '铁撬'], ['decoy', '诱饵哨'], ['smoke', '烟幕罐']];
        for (let i = 0; i < 3; i++) {
          const lv = up[i + 4] || 0;
          items.push({ key: String(i + 1), zh: defs[i][1], cd: own.cds[i], cdMax: [1.2, 9, 14][i], has: lv > 0, ghost: false });
        }
      }
      const bw2 = 62, gap2 = 8, bh2 = 58;
      const n2 = items.length;
      const x0 = W - 22 - (n2 * bw2 + (n2 - 1) * gap2);
      const y0 = H - 48 - bh2;
      items.forEach((it, i) => {
        const x = x0 + i * (bw2 + gap2), y = y0;
        ctx.fillStyle = 'rgba(8,12,14,0.72)';
        roundRect(ctx, x, y, bw2, bh2, 6); ctx.fill();
        ctx.strokeStyle = it.has ? (it.ghost ? 'rgba(159,183,255,0.5)' : 'rgba(233,227,211,0.25)') : 'rgba(233,227,211,0.08)';
        ctx.lineWidth = 1;
        roundRect(ctx, x, y, bw2, bh2, 6); ctx.stroke();
        // 快捷键帽
        ctx.fillStyle = it.has ? (it.ghost ? '#9fb7ff' : ACC) : 'rgba(233,227,211,0.2)';
        roundRect(ctx, x + 5, y + 5, 15, 15, 3); ctx.fill();
        ctx.fillStyle = '#0a0d0f';
        ctx.font = fontMono(10.5, 700);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(it.key, x + 12.5, y + 13);
        // 名字
        ctx.fillStyle = it.has ? rgba(INK, 0.85) : 'rgba(233,227,211,0.25)';
        ctx.font = fontSans(10.5, 700);
        ctx.fillText(it.zh, x + bw2 / 2, y + 36);
        ctx.font = fontSans(8.5, 500);
        ctx.fillStyle = it.has ? rgba(INK, 0.35) : 'rgba(233,227,211,0.18)';
        ctx.fillText(it.has ? (it.ghost ? '残响' : '装备') : '未装备', x + bw2 / 2, y + 49);
        // 冷却遮罩
        if (it.has && it.cd > 0.02) {
          const k = clamp(it.cd / it.cdMax, 0, 1);
          ctx.fillStyle = 'rgba(4,6,8,0.72)';
          ctx.beginPath(); ctx.moveTo(x + bw2 / 2, y + bh2 / 2);
          ctx.arc(x + bw2 / 2, y + bh2 / 2, bw2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
          ctx.closePath();
          ctx.save();
          roundRect(ctx, x, y, bw2, bh2, 6); ctx.clip();
          ctx.fill();
          ctx.restore();
          ctx.fillStyle = INK;
          ctx.font = fontMono(13, 700);
          ctx.fillText(it.cd.toFixed(1), x + bw2 / 2, y + bh2 / 2);
        }
      });
      ctx.textBaseline = 'middle';
    }

    // ---- 底部中：交互提示 ----
    {
      let prompt = null, key = null;
      const info = this.hudInfo;
      if (own && !own.out && !own.ghost) {
        if (phase === PHASE.SCAVENGE && info.nearLever) {
          prompt = own.pullT > 0.02 ? '正在拉闸…别松手' : '按住拉下撤离闸（28 秒后发车）';
          key = 'E';
        } else if (info.nearItem) {
          const def = SCRAP[info.nearItem.ty];
          const val = itemVal(info.nearItem.ty, night);
          if (own.bagW + def.wt > bagSlotsOf(snap)) { prompt = `背包满了，装不下 ${def.zh} ¥${val}`; key = null; }
          else { prompt = `拾取 ${def.zh} ¥${val}`; key = 'E'; }
        } else if (phase === PHASE.EVAC && info.onPad) {
          prompt = '留在货梯上，等发车';
          key = null;
        } else if (phase === PHASE.EVAC) {
          prompt = '回卸货区货梯撤离';
          key = null;
        }
      }
      if (prompt) {
        ctx.font = fontSans(12.5, 700);
        const tw = ctx.measureText(prompt).width + (key ? 38 : 22);
        const px = W / 2, py = H - 46;
        ctx.fillStyle = 'rgba(6,9,11,0.82)';
        roundRect(ctx, px - tw / 2, py - 16, tw, 32, 6); ctx.fill();
        ctx.strokeStyle = 'rgba(233,227,211,0.18)'; ctx.lineWidth = 1;
        roundRect(ctx, px - tw / 2, py - 16, tw, 32, 6); ctx.stroke();
        let tx = px - tw / 2 + 12;
        if (key) {
          ctx.fillStyle = ACC;
          roundRect(ctx, tx, py - 10, 20, 20, 4); ctx.fill();
          ctx.fillStyle = '#0a0d0f';
          ctx.font = fontMono(12, 700);
          ctx.textAlign = 'center';
          ctx.fillText(key, tx + 10, py + 0.5);
          tx += 28;
        }
        ctx.fillStyle = INK;
        ctx.font = fontSans(12.5, 700);
        ctx.textAlign = 'left';
        ctx.fillText(prompt, tx, py + 0.5);
      }
    }

    // ---- 通知条 ----
    if (this.notices.length) {
      let ny = 152;
      ctx.textAlign = 'center';
      for (const nn of this.notices) {
        const a = nn.t < 0.2 ? nn.t / 0.2 : Math.min(1, (nn.life - nn.t) / 0.5);
        ctx.font = fontSans(12.5, 700);
        ctx.fillStyle = rgba0(nn.color, a * 0.95);
        ctx.fillText(nn.text, W / 2, ny);
        ny += 22;
      }
    }

    // ---- 开局落地字幕 ----
    if (this.introT > 0) {
      const a = Math.min(1, this.introT / 0.6, (2.8 - this.introT) / 0.5 + 0.001);
      ctx.save();
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.textAlign = 'center';
      ctx.fillStyle = INK;
      ctx.font = fontSans(22, 900);
      ctx.fillText('三号仓 · 夜班清收开始', W / 2, H * 0.36);
      ctx.font = fontSans(12, 600);
      ctx.fillStyle = rgba(INK, 0.6);
      ctx.fillText('带回卸货区才算入库 · 拿够指标拉闸走人', W / 2, H * 0.36 + 28);
      ctx.restore();
    }

    // ---- 准星 ----
    if (cursor && !(own && own.out) && phase !== PHASE.RESULT) {
      const cxp = cursor.cx, cyp = cursor.cy;
      ctx.save();
      ctx.translate(cxp, cyp);
      const isGhost = !!(own && own.ghost);
      ctx.strokeStyle = isGhost ? 'rgba(159,183,255,0.85)' : 'rgba(233,227,211,0.85)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-13, 0); ctx.lineTo(-9, 0); ctx.moveTo(9, 0); ctx.lineTo(13, 0);
      ctx.moveTo(0, -13); ctx.lineTo(0, -9); ctx.moveTo(0, 9); ctx.lineTo(0, 13);
      ctx.stroke();
      ctx.fillStyle = isGhost ? '#9fb7ff' : ACC;
      ctx.beginPath(); ctx.arc(0, 0, 1.6, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      void t;
      void lx; void ly;
    }
  }

  _computeHudInfo(snap, own, cursor, lx, ly) {
    const info = { nearItem: null, nearLever: false, onPad: false, own };
    if (!own || own.ghost || own.out) return info;
    // nearest item
    let best = null, bd = PLAYER.PICK_R * PLAYER.PICK_R;
    for (const it of snap.items) {
      const d = (it.x - lx) ** 2 + (it.y - ly) ** 2;
      if (d < bd) { bd = d; best = it; }
    }
    info.nearItem = best;
    info.nearLever = Math.hypot(lx - this.map.lever.x, ly - this.map.lever.y) < 58;
    info.onPad = own ? (lx >= this.map.pad.x + 4 && lx <= this.map.pad.x + this.map.pad.w - 4 && ly >= this.map.pad.y + 4 && ly <= this.map.pad.y + this.map.pad.h - 4) : false;
    void cursor;
    return info;
  }
}

function bagSlotsOf(snap) {
  return PLAYER.BAG_BASE + ((snap.up && snap.up[1]) || 0);
}
// rgba 颜色带 alpha 的简写（hex + alpha）
function rgba0(hex, a) {
  if (hex.startsWith('#')) return rgba(hex, a);
  return hex;
}
