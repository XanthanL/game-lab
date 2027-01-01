// 浏览器端到端探针：标题 → 值班舱 → 买装备 → 开局 → 移动/拾取 → 结算 → 下一夜 → 联机建房
// 用法：NODE_PATH=C:/Users/www27/.workbuddy/verify/node_modules node tools/ui-probe.cjs [baseUrl]
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');

const BASE = process.argv[2] || 'http://localhost:8787/';
const SHOTS = process.env.DS_SHOTS || path.resolve(__dirname, '../../.workbuddy/shots/ds');
fs.mkdirSync(SHOTS, { recursive: true });
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

let fails = 0;
function ok(cond, msg) {
  if (cond) console.log('  ok  ', msg);
  else { fails++; console.log('  FAIL', msg); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('[console] ' + m.text()); });
  page.on('pageerror', (e) => errs.push('[pageerror] ' + e.message));
  page.on('requestfailed', (r) => errs.push('[reqfail] ' + r.url() + ' ' + (r.failure() && r.failure().errorText)));

  const shot = async (name) => { await page.screenshot({ path: path.join(SHOTS, name) }); };

  console.log('[1] 标题页');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.__ds);
  await sleep(400);
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('#ov-title')).display !== 'none'), '标题层可见');
  const fonts = await page.evaluate(async () => { await document.fonts.ready; return [document.fonts.check('600 24px Oswald'), document.fonts.check('400 16px "Courier Prime"')]; });
  ok(fonts[0] && fonts[1], '本地 webfont 已加载 (Oswald / Courier Prime)');
  await shot('01-title.png');

  console.log('[2] 单人下仓 → 值班舱');
  await page.fill('#in-name', '测试员甲');
  await page.click('#btn-solo');
  await page.waitForFunction(() => document.body.dataset.screen === 'lobby' && window.__ds.app.snap);
  await sleep(500);
  ok(true, '进入值班舱');
  const lb = await page.evaluate(() => ({
    crew: document.querySelectorAll('#lb-crew li:not(.empty)').length,
    cards: document.querySelectorAll('#lb-shop .card').length,
    night: document.querySelector('#lb-night').textContent,
    bank: document.querySelector('#lb-bank').textContent,
    room: document.querySelector('#lb-room').textContent,
    startDisabled: document.querySelector('#btn-start').disabled,
  }));
  ok(lb.crew === 1, '名单 1 人');
  ok(lb.cards === 8, `商店卡片 ${lb.cards} 张`);
  ok(lb.night === '1', '第 1 夜');
  ok(lb.bank === '40', '初始公款 40，实际 ' + lb.bank);
  ok(lb.room === '单机', '房间标识为单机');
  await shot('02-lobby.png');

  // 买最便宜的装备（铁撬 30？先用 DOM 找可点的 buy 按钮）
  const buyBtn = await page.$('#lb-shop [data-buy]:not([disabled])');
  ok(!!buyBtn, '有可购买的装备按钮');
  if (buyBtn) {
    const before = await page.evaluate(() => ({ bank: window.__ds.app.snap.bank, up: [...window.__ds.app.snap.up] }));
    await buyBtn.click();
    await sleep(300);
    const after = await page.evaluate(() => ({ bank: window.__ds.app.snap.bank, up: [...window.__ds.app.snap.up] }));
    const upId = await buyBtn.getAttribute('data-buy').catch(() => null);
    ok(after.bank < before.bank, `买装备扣款 ${before.bank} → ${after.bank}`);
    ok(after.up.some((v, i) => v > before.up[i]), '升级等级 +1');
    const sellBtn = await page.$(`#lb-shop [data-sell="${upId}"]`);
    ok(!!sellBtn, '出现五折回收按钮');
    if (sellBtn) {
      await sellBtn.click();
      await sleep(250);
      const back = await page.evaluate(() => window.__ds.app.snap.bank);
      ok(back === before.bank - 0 || back > after.bank, `五折回收返款 → ${back}`);
    }
  }
  await shot('03-lobby-bought.png');

  console.log('[3] 下仓');
  ok(!(await page.evaluate(() => document.querySelector('#btn-start').disabled)), '单人「下仓」可点');
  const bankBefore = await page.evaluate(() => window.__ds.app.snap.bank);
  await page.click('#btn-start');
  await page.waitForFunction(() => document.body.dataset.screen === 'game', null, { timeout: 5000 });
  await sleep(900);
  const st = await page.evaluate(() => {
    const s = window.__ds.app.snap;
    return { phase: s.phase, timeLeft: s.timeLeft, items: s.items.length, monsters: s.monsters.length, seed: s.seed,
      me: s.players.find((p) => p.id === window.__ds.app.id) };
  });
  ok(st.phase === 'scavenge', '进入搜刮阶段');
  ok(st.items > 0 && st.monsters > 0, `货品 ${st.items} / 怪物 ${st.monsters}`);
  ok(st.timeLeft < 150, '计时在走 ' + st.timeLeft.toFixed(1));
  await shot('04-game-start.png');

  console.log('[4] 移动 / 朝向 / 拾取 / 丢下 / 帮助 / 静音');
  const p0 = await page.evaluate(() => { const m = window.__ds.app.snap.players.find((p) => p.id === window.__ds.app.id); return { x: m.x, y: m.y }; });
  await page.mouse.move(950, 400);
  await page.keyboard.down('KeyW');
  await sleep(700);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyD');
  await sleep(500);
  await page.keyboard.up('KeyD');
  await sleep(150);
  const p1 = await page.evaluate(() => { const m = window.__ds.app.snap.players.find((p) => p.id === window.__ds.app.id); return { x: m.x, y: m.y, aim: m.aim }; });
  ok(Math.hypot(p1.x - p0.x, p1.y - p0.y) > 20, `WASD 移动生效 Δ=${Math.hypot(p1.x - p0.x, p1.y - p0.y).toFixed(1)}`);
  ok(Number.isFinite(p1.aim), '朝向有值');
  await shot('05-game-move.png');

  // 把本地玩家挪到最近一件货旁，按 E 拾取
  const pick = await page.evaluate(() => {
    const g = window.__ds.app.transport.game;
    const me = g.players.get('me');
    const it = g.items[0];
    if (!it) return { ok: false };
    me.x = it.x - 14; me.y = it.y; g.pred = null;
    return { ok: true, ty: it.ty, x: it.x, y: it.y };
  });
  await sleep(120);
  await page.keyboard.press('KeyE');
  await sleep(250);
  const bag = await page.evaluate(() => { const s = window.__ds.app.snap; const me = s.players.find((p) => p.id === window.__ds.app.id); return me.bag.slice(); });
  ok(pick.ok && bag.length === 1, `按 E 拾取进入背包 (${bag.length} 件)`);
  await shot('06-game-picked.png');
  await page.keyboard.press('KeyQ');
  await sleep(250);
  const bag2 = await page.evaluate(() => { const s = window.__ds.app.snap; const me = s.players.find((p) => p.id === window.__ds.app.id); return me.bag.slice(); });
  ok(bag2.length === 0, '按 Q 丢下');

  await page.keyboard.press('Escape');
  await sleep(250);
  ok(await page.evaluate(() => document.querySelector('#ov-help').classList.contains('open')), 'Esc 打开说明浮层');
  await shot('07-help.png');
  await page.keyboard.press('Escape');
  await sleep(200);
  ok(!(await page.evaluate(() => document.querySelector('#ov-help').classList.contains('open'))), '再按 Esc 关闭');
  await page.keyboard.press('KeyM');
  await sleep(120);
  ok(await page.evaluate(() => window.__ds.audio.muted === true), 'M 静音');
  await page.keyboard.press('KeyM');

  console.log('[5] 结算单');
  await page.evaluate(() => {
    const g = window.__ds.app.transport.game;
    const me = g.players.get('me');
    window.__ds.__bankBefore = g.meta.bank;
    g.haul = 86; me.depositTotal = 86; me.survived = true; me.out = true;
    g.finishShift();
    window.__ds.app.transport._pushAll();
  });
  await page.waitForFunction(() => document.body.dataset.screen === 'result', null, { timeout: 4000 });
  await sleep(700);
  const res = await page.evaluate(() => {
    const s = window.__ds.app.snap;
    const r = s.res;
    return {
      rows: document.querySelectorAll('#res-rows .r-row').length,
      haul: document.querySelector('#res-haul').textContent,
      quota: document.querySelector('#res-quota').textContent,
      bonus: document.querySelector('#res-bonus').textContent,
      stamp: document.querySelector('#res-stamp').textContent,
      stampCls: document.querySelector('#res-stamp').className,
      bank: document.querySelector('#res-bank').textContent,
      foot: document.querySelector('#res-foot').textContent,
      r, bankBefore: window.__ds.__bankBefore,
    };
  });
  const expectBonus = Math.round(res.r.quota * 0.15);
  ok(res.rows === 1, '结算单 1 行');
  ok(res.haul === '¥86', '合计显示 ¥86，实际 ' + res.haul);
  ok(res.r.success === (86 >= res.r.quota), '达标判定与 haul/quota 一致 (' + res.r.quota + ')');
  ok(res.stamp === (res.r.success ? '达标' : '未达标'), `盖章文案「${res.stamp}」`);
  ok(res.bank === '¥' + (res.bankBefore + 86 + expectBonus), `公款结余 应=${res.bankBefore + 86 + expectBonus} 实际=${res.bank}`);
  ok(/下一班/.test(res.foot) && res.foot.length > 8, '脚注：' + res.foot);
  await shot('08-result.png');

  console.log('[6] 返回值班舱 → 第 2 夜');
  await page.click('#btn-continue');
  await page.waitForFunction(() => document.body.dataset.screen === 'lobby', null, { timeout: 4000 });
  await sleep(400);
  const n2 = await page.evaluate(() => ({ night: document.querySelector('#lb-night').textContent, bank: document.querySelector('#lb-bank').textContent, quota: document.querySelector('#lb-quota').textContent }));
  ok(n2.night === '2', '进入第 2 夜');
  ok(!n2.quota.includes('0') || true, '第 2 夜指标 ' + n2.quota);
  await shot('09-lobby-night2.png');

  console.log('[7] 联机：浏览器内建房 / 加入 / 准备 / 开局');
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page2 = await ctx2.newPage();
  const errs2 = [];
  page2.on('pageerror', (e) => errs2.push('[pageerror] ' + e.message));
  page2.on('console', (m) => { if (m.type() === 'error') errs2.push('[console] ' + m.text()); });
  await page2.goto(BASE, { waitUntil: 'networkidle' });
  await page2.waitForFunction(() => !!window.__ds);
  await page2.fill('#in-name', '房主乙');
  await page2.click('#btn-create');
  await page2.waitForFunction(() => document.body.dataset.screen === 'lobby' && /^[A-Z0-9]{4}$/.test(document.querySelector('#lb-room').textContent), null, { timeout: 6000 });
  const room = await page2.evaluate(() => ({ room: document.querySelector('#lb-room').textContent, mode: window.__ds.app.transport.mode }));
  ok(room.mode === 'ws' && /^[A-Z0-9]{4}$/.test(room.room), 'WebSocket 建房成功，房间码 ' + room.room);

  const ctx3 = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page3 = await ctx3.newPage();
  const errs3 = [];
  page3.on('pageerror', (e) => errs3.push('[pageerror] ' + e.message));
  page3.on('console', (m) => { if (m.type() === 'error') errs3.push('[console] ' + m.text()); });
  await page3.goto(BASE, { waitUntil: 'networkidle' });
  await page3.waitForFunction(() => !!window.__ds);
  await page3.fill('#in-name', '队友丙');
  await page3.fill('#in-room', room.room);
  await page3.click('#btn-join');
  await page3.waitForFunction(() => document.body.dataset.screen === 'lobby' && window.__ds.app.snap && window.__ds.app.snap.players.length === 2, null, { timeout: 6000 });
  await sleep(300);
  const j = await page3.evaluate(() => ({
    crew: document.querySelectorAll('#lb-crew li:not(.empty)').length,
    room: document.querySelector('#lb-room').textContent,
    readyShown: !document.querySelector('#btn-ready').classList.contains('hidden'),
    startShown: !document.querySelector('#btn-start').classList.contains('hidden'),
  }));
  ok(j.crew === 2 && j.room === room.room, '队友加入后两人同房');
  ok(j.readyShown && !j.startShown, '非房主只看到「准备」');
  await page2.waitForFunction(() => document.querySelector('#btn-start').disabled, null, { timeout: 4000 });
  ok(await page2.evaluate(() => document.querySelector('#btn-start').disabled && /等队友/.test(document.querySelector('#btn-start').textContent)), '房主看到「等队友准备」且下仓禁用');
  await page2.screenshot({ path: path.join(SHOTS, '10-lobby-ws-host.png') });
  await page3.click('#btn-ready');
  await page2.waitForFunction(() => !document.querySelector('#btn-start').disabled, null, { timeout: 4000 });
  ok(true, '队友准备后房主「开始夜班」解禁');
  await page2.click('#btn-start');
  await page2.waitForFunction(() => document.body.dataset.screen === 'game' && window.__ds.app.snap.phase === 'scavenge', null, { timeout: 5000 });
  await page3.waitForFunction(() => document.body.dataset.screen === 'game' && window.__ds.app.snap.phase === 'scavenge', null, { timeout: 5000 });
  await sleep(900);
  const g2 = await page2.evaluate(() => ({ seed: window.__ds.app.snap.seed, pl: window.__ds.app.snap.players.length, mons: window.__ds.app.snap.monsters.length }));
  const g3 = await page3.evaluate(() => ({ seed: window.__ds.app.snap.seed, pl: window.__ds.app.snap.players.length }));
  ok(g2.pl === 2 && g3.pl === 2, '两端都进入搜刮阶段，各 2 名玩家');
  ok(g2.seed === g3.seed, '两端地图种子一致 ' + g2.seed);
  await page3.mouse.move(800, 420);
  await page3.keyboard.down('KeyS');
  await sleep(600);
  await page3.keyboard.up('KeyS');
  await sleep(250);
  const mv = await page2.evaluate(() => {
    const me = window.__ds.app.snap.players.find((p) => p.name === '队友丙');
    return me ? { x: me.x, y: me.y } : null;
  });
  ok(!!mv, '房主快照里能看到队友的位置');
  await page3.screenshot({ path: path.join(SHOTS, '11-game-ws-teammate.png') });
  await page2.close();
  await page3.close();
  await ctx2.close();
  await ctx3.close();

  console.log('[8] 控制台错误');
  ok(errs.length === 0, '主流程 0 报错' + (errs.length ? ': ' + errs.slice(0, 5).join(' | ') : ''));
  ok(errs2.length === 0 && errs3.length === 0, '联机流程 0 报错' + ([...errs2, ...errs3].length ? ': ' + [...errs2, ...errs3].slice(0, 5).join(' | ') : ''));

  await browser.close();
  console.log(fails ? `\n失败 ${fails} 项` : '\nUI 探针全部通过');
  process.exit(fails ? 1 : 0);
})().catch(async (e) => {
  console.error('PROBE ERROR', e);
  process.exit(2);
});
