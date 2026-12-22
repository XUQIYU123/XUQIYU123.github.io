// 捏捏云朵 自动化测试（Playwright + 无头 Chromium，属于模拟测试，不等于真机）
// 用法：在 nie-nie-cloud/ 目录起静态服务（python3 -m http.server 8765），再运行 node tests/e2e.mjs
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = process.env.NNC_URL || 'http://127.0.0.1:8765/index.html?test';
const SHOTS = new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail: detail === undefined ? '' : String(detail) }); }

async function openPage(browser, w, h, dpr) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', r => errors.push('requestfailed: ' + r.url()));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__nnc && window.__nnc.active);
  await page.waitForTimeout(300);
  return { ctx, page, errors };
}
// 设计坐标（720×1560）换算成 CSS 坐标，走真实的指针事件路径
async function tapDesign(page, x, y) {
  const p = await page.evaluate(([x, y]) => {
    x += window.__nnc.shift || 0; // 网页版整体右移居中
    const c = document.getElementById('game');
    const r = c.getBoundingClientRect();
    const s = Math.min(c.width / 720, c.height / 1560);
    const ox = (c.width - 720 * s) / 2, oy = (c.height - 1560 * s) / 2;
    return { x: r.left + (ox + x * s) / c.width * r.width, y: r.top + (oy + y * s) / c.height * r.height };
  }, [x, y]);
  await page.mouse.click(p.x, p.y);
}
async function loadDetail(page) {
  await page.evaluate(() => window.__nnc.go('detail'));
  await page.waitForFunction(() => window.__nnc.detail && window.__nnc.active === window.__nnc.detail);
}
const step = (page, sec) => page.evaluate(sec => { const d = window.__nnc.active; for (let t = 0; t < sec; t += 0.05) d.update(0.05); }, sec);
const st = page => page.evaluate(() => window.__nnc.active._state());

const browser = await chromium.launch();

// ---------- 1. 逻辑测试（390×844，DPR 3） ----------
{
  const { ctx, page, errors } = await openPage(browser, 390, 844, 3);
  await page.evaluate(() => localStorage.clear());
  await page.reload(); await page.waitForFunction(() => window.__nnc && window.__nnc.active);

  const s0 = await st(page);
  await tapDesign(page, 300, 760);
  const s1 = await st(page);
  check('Feed 单击捏云 +1', s1.squishes === s0.squishes + 1, `${s0.squishes} -> ${s1.squishes}`);
  check('Feed 点击立即产生凹陷', s1.dents >= 1, `dents=${s1.dents}`);

  await page.waitForTimeout(80); // 与上一次点击拉开，避免被 40ms 防双发规则合并
  for (let i = 0; i < 10; i++) { await tapDesign(page, 300 + (i % 3) * 30, 760); await page.waitForTimeout(60); }
  const s2 = await st(page);
  check('快速连点 10 次计数恰好 +10', s2.squishes === s1.squishes + 10, `${s1.squishes} -> ${s2.squishes}`);

  await loadDetail(page);
  const r0 = await st(page);
  check('Detail 进入准备态', r0.state === 'ready', r0.state);

  // 音效开关
  await page.evaluate(() => window.__nnc.active.onPointer('pointerdown', { x: 80, y: 160 }));
  const soundOff = await page.evaluate(() => JSON.parse(localStorage.getItem('nie-cloud-v1')).sound);
  await page.evaluate(() => window.__nnc.active.onPointer('pointerdown', { x: 190, y: 160 }));
  const vibOff = await page.evaluate(() => JSON.parse(localStorage.getItem('nie-cloud-v1')).vibrate);
  check('音效开关可关并存档', soundOff === false, soundOff);
  check('振动开关可关并存档', vibOff === false, vibOff);
  await page.evaluate(() => { const a = window.__nnc.active; a.onPointer('pointerdown', { x: 80, y: 160 }); a.onPointer('pointerdown', { x: 190, y: 160 }); });

  await page.evaluate(() => window.__nnc.active._start());
  let s = await st(page);
  check('开始后 30 秒、0 分', s.state === 'play' && s.left === 30 && s.score === 0, JSON.stringify(s));

  // 计分与连击
  await page.evaluate(() => { const d = window.__nnc.active; d._hitFirst(); d._hitFirst(); d._hitFirst(); });
  s = await st(page);
  check('得分只来自点击：分数 = 点击数 + 4×金云数', s.score === s.clicks + 4 * s.gold && s.clicks === 3, JSON.stringify(s));
  check('连续 3 次命中连击 = 3', s.combo === 3, s.combo);
  await step(page, 1.2);
  s = await st(page);
  check('超过连击窗口后连击清零，不扣分', s.combo === 0 && s.score >= 3, JSON.stringify(s));

  // 后台暂停与恢复
  const leftBefore = s.left;
  await page.evaluate(() => window.__nnc.pause());
  s = await st(page);
  check('切后台进入暂停', s.state === 'pause', s.state);
  await step(page, 5);
  s = await st(page);
  check('暂停期间计时不走', Math.abs(s.left - leftBefore) < 1e-9, `${leftBefore} -> ${s.left}`);
  await page.evaluate(() => { window.__nnc.resume(); window.__nnc.active.onPointer('pointerdown', { x: 300, y: 700 }); });
  s = await st(page);
  check('点一下继续', s.state === 'play', s.state);

  // 结束与结算
  const rafBefore = await page.evaluate(() => { let n = 0; const o = window.requestAnimationFrame; window.__rafCount = () => n; window.requestAnimationFrame = f => { n++; return o(f); }; return 0; });
  await step(page, 31);
  s = await st(page);
  check('30 秒结束进入结算，计时不为负', s.state === 'over' && s.left === 0, JSON.stringify(s));
  await step(page, 3);
  const s3 = await st(page);
  check('结算只触发一次', s3.overCount === 1, s3.overCount);
  const store = await page.evaluate(() => JSON.parse(localStorage.getItem('nie-cloud-v1')));
  check('最高分已保存', store.best === s.score && store.rounds === 1, JSON.stringify(store));

  // 海报
  await page.evaluate(() => window.__nnc.active.onPointer('pointerdown', { x: 300, y: 1420 }));
  await page.waitForSelector('#poster-overlay img');
  const poster = await page.evaluate(async () => { const img = document.querySelector('#poster-overlay img'); await img.decode(); return { w: img.naturalWidth, h: img.naturalHeight, text: document.getElementById('poster-overlay').innerText }; });
  check('海报为 1080×1920（9:16）', poster.w === 1080 && poster.h === 1920, `${poster.w}×${poster.h}`);
  check('不显示“已保存”之类的假成功', !/已保存|成功/.test(poster.text), poster.text.replace(/\n/g, ' / '));
  await page.screenshot({ path: SHOTS + 'poster-overlay-390x844.png' });
  await page.click('#poster-overlay button');
  check('关闭海报', await page.$('#poster-overlay') === null);

  // 再来一局
  await page.evaluate(() => window.__nnc.active.onPointer('pointerdown', { x: 300, y: 1290 }));
  s = await st(page);
  check('再来一局全部复位', s.state === 'play' && s.score === 0 && s.clicks === 0 && s.combo === 0 && s.maxCombo === 0 && s.left > 29.5 && s.particles === 0, JSON.stringify(s));
  const raf1 = await page.evaluate(() => window.__rafCount()); await page.waitForTimeout(1000);
  const raf2 = await page.evaluate(() => window.__rafCount());
  check('只有一个渲染循环（约每秒 60 次）', raf2 - raf1 <= 75, `1 秒内 ${raf2 - raf1} 次`);

  // 存档损坏恢复
  await page.evaluate(() => localStorage.setItem('nie-cloud-v1', '{broken'));
  await page.reload(); await page.waitForFunction(() => window.__nnc && window.__nnc.active);
  await tapDesign(page, 300, 760);
  const s4 = await st(page);
  check('存档损坏后仍能启动并游玩', s4.squishes === 1, JSON.stringify(s4));

  const scrollOk = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  check('无横向滚动', scrollOk);
  check('控制台零错误零警告、资源零失败', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// ---------- 2. 手感曲线（三种材质） ----------
{
  const { ctx, page } = await openPage(browser, 390, 844, 1);
  const feel = await page.evaluate(async () => {
    const m = await import('./shared.js');
    const out = {};
    for (const mat of ['cotton', 'marshmallow', 'jelly']) {
      const c = m.createCloudState(mat);
      m.pokeCloud(c, 0, 1);
      const firstFrame = c.dents[0].amp;
      const dt = 1 / 60; let t = 0, peak = 0, peakT = 0, minAfter = 0, settle = null; const curve = [];
      while (t < 2) {
        m.updateCloud(c, dt); t += dt;
        const a = c.dents.length ? c.dents[0].amp : 0;
        curve.push(+a.toFixed(4));
        if (a > peak) { peak = a; peakT = t; }
        if (t > peakT && a < minAfter) minAfter = a;
        if (!c.dents.length && settle === null) settle = t;
      }
      out[mat] = { firstFrame: +firstFrame.toFixed(3), peak: +peak.toFixed(3), peakMs: Math.round(peakT * 1000), overshootPct: Math.round(-minAfter / peak * 100), settleMs: settle === null ? null : Math.round(settle * 1000), curve };
    }
    return out;
  });
  for (const [k, v] of Object.entries(feel)) {
    const { curve, ...rest } = v;
    check(`手感 ${k}`, v.firstFrame > 0 && v.settleMs !== null, JSON.stringify(rest));
  }
  const c = feel.cotton;
  check('棉花云：峰值 60~90ms、过冲 8~18%、稳定 350~600ms', c.peakMs >= 60 && c.peakMs <= 90 && c.overshootPct >= 8 && c.overshootPct <= 18 && c.settleMs >= 350 && c.settleMs <= 600, `${c.peakMs}ms / ${c.overshootPct}% / ${c.settleMs}ms`);
  writeFileSync(SHOTS + 'feel-curves.json', JSON.stringify(feel));
  await ctx.close();
}

// ---------- 3. 截图：4 种分辨率 × 3 种 DPR ----------
{
  for (const [w, h] of [[360, 800], [375, 812], [390, 844], [412, 915]]) {
    for (const dpr of [1, 2, 3]) {
      const { ctx, page, errors } = await openPage(browser, w, h, dpr);
      const cw = await page.evaluate(() => document.getElementById('game').width);
      check(`${w}×${h}@${dpr} 画布像素受上限约束`, cw <= w * Math.min(dpr, 2) + 1, `canvas.width=${cw}`);
      if (dpr === 2) {
        await tapDesign(page, 230, 760); await page.waitForTimeout(40);
        await page.screenshot({ path: `${SHOTS}feed-${w}x${h}.png` });
        await loadDetail(page);
        await page.evaluate(() => window.__nnc.active._start());
        await page.waitForTimeout(600);
        await page.screenshot({ path: `${SHOTS}play-${w}x${h}.png` });
        await page.evaluate(() => { const d = window.__nnc.active; for (let i = 0; i < 8; i++) d._hitFirst(); for (let t = 0; t < 31; t += 0.05) d.update(0.05); });
        await page.waitForTimeout(100);
        await page.screenshot({ path: `${SHOTS}result-${w}x${h}.png` });
      }
      check(`${w}×${h}@${dpr} 无错误`, errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
  }
}

// ---------- 4. 性能：4 倍 CPU 降速，Feed 连点 + 挑战各 6 秒 ----------
{
  const { ctx, page } = await openPage(browser, 390, 844, 2);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const fps = async (fn, ms) => {
    await page.evaluate(() => { window.__frames = 0; const loop = () => { window.__frames++; requestAnimationFrame(loop); }; requestAnimationFrame(loop); });
    const t0 = Date.now(); await fn(ms); const el = (Date.now() - t0) / 1000;
    return Math.round(await page.evaluate(() => window.__frames) / el);
  };
  const heap0 = await page.evaluate(() => performance.memory ? performance.memory.usedJSHeapSize : 0);
  await page.evaluate(() => { window.__lowFx = () => import('./shared.js').then(m => m.game.lowFx); });
  const feedFps = await fps(async ms => { const end = Date.now() + ms; while (Date.now() < end) { await tapDesign(page, 260 + Math.random() * 80, 740 + Math.random() * 40); await page.waitForTimeout(70); } }, 6000);
  await loadDetail(page);
  await page.evaluate(() => window.__nnc.active._start());
  let maxParticles = 0;
  const playFps = await fps(async ms => { const end = Date.now() + ms; while (Date.now() < end) { const s = await page.evaluate(() => { window.__nnc.active._hitFirst(); return window.__nnc.active._state(); }); maxParticles = Math.max(maxParticles, s.particles); await page.waitForTimeout(90); } }, 6000);
  await page.evaluate(() => window.gc && window.gc());
  const heap1 = await page.evaluate(() => performance.memory ? performance.memory.usedJSHeapSize : 0);
  check('4 倍降速 Feed 连点帧率', feedFps >= 55, `${feedFps} fps（无头模拟）`);
  check('4 倍降速 挑战连点帧率', playFps >= 55, `${playFps} fps（无头模拟）`);
  check('记录：是否触发自动降级', true, await page.evaluate(() => window.__lowFx()));
  check('粒子数 ≤ 150', maxParticles <= 150, maxParticles);
  check('内存增长 < 5 MB', heap1 - heap0 < 5 * 1024 * 1024, `${((heap1 - heap0) / 1048576).toFixed(2)} MB`);
  await ctx.close();
}

await browser.close();
const pass = results.filter(r => r.ok).length;
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  [' + r.detail + ']' : ''}`);
console.log(`\n${pass}/${results.length} 通过`);
writeFileSync(SHOTS + 'results.json', JSON.stringify(results, null, 1));
process.exit(pass === results.length ? 0 : 1);
