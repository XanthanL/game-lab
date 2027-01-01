// 死库存 DEAD STOCK · 数据表与调参（服务端 / 客户端共用，零依赖）

export const TILE = 32;
export const MAP_W = 52;
export const MAP_H = 40;

export const PHASE = Object.freeze({
  LOBBY: 'lobby',
  SCAVENGE: 'scavenge',
  EVAC: 'evac',
  RESULT: 'result',
});

export const PLAYER = {
  R: 9.5,
  SPEED: 168,
  SPRINT: 1.42,
  HP: 3,
  LIGHT_R: 265,
  LIGHT_HALF: 0.56, // 半锥角（弧度）≈ 32°
  LIGHT_AMB: 88,    // 贴身照明圈半径
  GHOST_SPEED: 215,
  STEP_WALK: 74,    // 脚步声半径（px）
  STEP_SPRINT: 150,
  PICK_R: 46,
  WEIGHT_SLOW: 0.045, // 每单位重量减速
  BAG_BASE: 3,
};

export const PHASE_TIME = {
  SCAVENGE: 150,
  EVAC_LEVER: 28,
  EVAC_AUTO: 22,
  LEVER_HOLD: 1.0,
  RESULT_AUTO: 45,
};

export const PLAYER_COLORS = ['#e6c14a', '#5fb3a8', '#e0709a', '#9bd05e'];

// 废品（可回收物）：val 回收价，wt 占格，w 抽取权重
export const SCRAP = [
  { id: 'can',    zh: '铁皮罐头',   val: 9,   wt: 1, w: 24,   c: '#b9a15a', shape: 'can' },
  { id: 'fan',    zh: '台扇',       val: 15,  wt: 1, w: 22,   c: '#7fa6a0', shape: 'fan' },
  { id: 'kettle', zh: '电热水壶',   val: 22,  wt: 1, w: 16,   c: '#c8c8c0', shape: 'pot' },
  { id: 'tv',     zh: '显像管电视', val: 30,  wt: 1, w: 13,   c: '#8f9aa3', shape: 'tv' },
  { id: 'radio',  zh: '双卡收录机', val: 38,  wt: 1, w: 10,   c: '#a07a5e', shape: 'radio' },
  { id: 'bike',   zh: '折叠单车',   val: 50,  wt: 1, w: 7,    c: '#b0553d', shape: 'bike' },
  { id: 'sew',    zh: '脚踏缝纫机', val: 64,  wt: 1, w: 5,    c: '#6c5a4c', shape: 'sew' },
  { id: 'finder', zh: '黄铜测距仪', val: 82,  wt: 1, w: 2.6,  c: '#c9a227', shape: 'finder' },
  { id: 'watch',  zh: '老式机械表', val: 105, wt: 1, w: 1.2,  c: '#d9c27a', shape: 'watch' },
  { id: 'safe',   zh: '铸铁保险箱', val: 165, wt: 2, w: 1.2,  c: '#5c6468', shape: 'safe' },
];

// 装备：全队生效、永久升级，可五折回收换购
export const UPGRADES = [
  { id: 'lamp',  zh: '强光手电', desc: '全体手电射程 +35%',               costs: [55, 90] },
  { id: 'pack',  zh: '工装背带', desc: '全体背包 +1 格',                  costs: [45, 85] },
  { id: 'boots', zh: '橡胶鞋底', desc: '全体移动速度 +10%',               costs: [50, 85] },
  { id: 'hush',  zh: '消音鞋垫', desc: '全体脚步噪声 -30%',              costs: [40, 70] },
  { id: 'bar',   zh: '铁撬',     desc: '[1] 挥击，击晕面前的怪物',        costs: [65] },
  { id: 'decoy', zh: '诱饵哨',   desc: '[2] 扔出诱饵，持续引开怪物',      costs: [55] },
  { id: 'smoke', zh: '烟幕罐',   desc: '[3] 原地放烟，遮断怪物视线',      costs: [60] },
  { id: 'ward',  zh: '护身符',   desc: '每班一次，抵挡致命一击',          costs: [75] },
];
export const UPGRADE_INDEX = Object.freeze(Object.fromEntries(UPGRADES.map(u => [u.id, u])));

export const MONSTERS = {
  crawler:  { zh: '理货员',     r: 10, patrol: 66,  chase: 128, sight: 250, fov: 1.7,  hear: 0.85, dmg: 1, atkCd: 1.15, body: '#7a4030', eye: '#ffb347' },
  listener: { zh: '挂账者',     r: 11, patrol: 86,  chase: 186, sight: 0,   fov: 0,    hear: 1.45, dmg: 1, atkCd: 1.3,  body: '#a9a493', eye: '#1b1512' },
  stalker:  { zh: '尾货吞噬者', r: 14, patrol: 54,  chase: 92,  sight: 330, fov: 1.3,  hear: 0.6,  dmg: 2, atkCd: 1.9,  body: '#4b5344', eye: '#ff5a3c' },
};

export const GHOST_AB = [
  { id: 'shove',  zh: '推搡', hint: '把准星附近的活人推出去',       cd: 5 },
  { id: 'rattle', zh: '敲击', hint: '在准星处敲出声响，把怪引过去', cd: 8 },
  { id: 'beacon', zh: '报点', hint: '向活人标出全部怪物位置 5 秒',  cd: 12 },
];

// 每晚收货指标：随夜班和人数放大
export function quotaFor(night, players) {
  return Math.round((80 + 52 * (night - 1)) * (1 + 0.35 * (Math.max(1, players) - 1)));
}

// 夜越深回收单价越高（夜班补贴）：装备价固定，货值随夜班上浮
export function nightValueMul(night) {
  return 1 + 0.05 * (Math.max(1, night) - 1);
}
export function scrapValue(ty, night) {
  return Math.round(SCRAP[ty].val * nightValueMul(night));
}

// 每晚怪物编成
export function monsterRoster(night, players, failStreak = 0) {
  let c = 1 + Math.floor((night + 1) * 0.65);
  let l = 1 + Math.floor((night - 1) / 2);
  let s = Math.floor((night + 1) / 2);
  if (players <= 1) c = Math.max(1, c - 1);
  c += Math.min(2, failStreak);
  return { crawler: c, listener: l, stalker: s };
}

export function totalRoster(roster) {
  return (roster.crawler || 0) + (roster.listener || 0) + (roster.stalker || 0);
}

export function nextCost(def, lv) {
  return lv < def.costs.length ? def.costs[lv] : null;
}

export function sellValue(def, lv) {
  return lv > 0 ? Math.floor(def.costs[lv - 1] * 0.5) : 0;
}

export function bagWeight(bag) {
  let w = 0;
  for (let i = 0; i < bag.length; i++) w += SCRAP[bag[i]].wt;
  return w;
}

// 数值取整（快照瘦身）
export const r1 = (v) => Math.round(v * 10) / 10;
export const r2 = (v) => Math.round(v * 100) / 100;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
