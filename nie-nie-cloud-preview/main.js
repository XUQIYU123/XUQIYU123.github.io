// 入口：场景切换、安全区保守留边、首屏 Ready。Feed/详情拆文件。
import { W, H, CX, game } from './shared.js';
import { createScene as createFeed } from './scenes/feed.js';
import { loadBackgrounds } from './bg.js';
import { warmVfx } from './vfx.js';
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let scale = 1, ox = 0, oy = 0, paused = false, wanted = 'feed', detailScene = null, detailLoading = false;
const feedScene = createFeed();
let active = feedScene;
let readyFn = null;
// 抖音里右侧有平台按钮，内容中心放在 x=CX；网页版（没有平台 SDK）右侧没有按钮，整体右移到正中间
const SHIFT = typeof dy === 'undefined' ? W / 2 - CX : 0;
try { if (typeof dy !== 'undefined' && dy.deferFeedReady) readyFn = dy.deferFeedReady(); } catch (e) {}
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, game.dprCap);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  scale = Math.min(canvas.width / W, canvas.height / H);
  ox = (canvas.width - W * scale) / 2;
  oy = (canvas.height - H * scale) / 2;
  // 屏幕可见范围（设计坐标），背景按它铺满
  game.view = { x0: -ox / scale - SHIFT, y0: -oy / scale, x1: (canvas.width - ox) / scale - SHIFT, y1: (canvas.height - oy) / scale };
  if (active.onLayout) active.onLayout();
}
window.addEventListener('resize', resize);
resize();
function toDesign(e) {
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const px = (e.clientX - r.left) / r.width * canvas.width;
  const py = (e.clientY - r.top) / r.height * canvas.height;
  return { x: (px - ox) / scale - SHIFT, y: (py - oy) / scale };
}
let lastDown = { t: 0, x: -999, y: -999 };
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
  canvas.addEventListener(type, function (e) {
    const p = toDesign(e);
    if (!p || !active.onPointer) return;
    if (type === 'pointerdown') { // 防触摸/鼠标双发重复计数
      const now = performance.now();
      if (now - lastDown.t < 40 && Math.hypot(p.x - lastDown.x, p.y - lastDown.y) < 6) return;
      lastDown = { t: now, x: p.x, y: p.y };
    }
    // 无平台 SDK（GitHub Pages 演示）：点 Feed 提示区进详情
    if (type === 'pointerdown' && wanted === 'feed' && typeof dy === 'undefined' && p.y > 1110 && p.y < 1260 && p.x > 150 && p.x < 570) {
      openDetail(); return;
    }
    active.onPointer(type, p, e);
  });
}
// 网页版返回：进挑战页时记一条浏览器历史（#play），浏览器返回、侧滑、安卓返回键都回首页；
// 画面左上角的返回键走同一条路。抖音版由平台管场景，这里不碰。
const WEB_NAV = typeof dy === 'undefined' && typeof history !== 'undefined' && !!history.pushState;
function baseUrl() { return location.pathname + location.search; }
function openDetail() {
  if (WEB_NAV && location.hash !== '#play') { try { history.pushState({ nnc: 'detail' }, '', baseUrl() + '#play'); } catch (e) {} }
  wanted = 'detail'; syncScene();
}
function goBack() {
  if (WEB_NAV && history.state && history.state.nnc === 'detail') { history.back(); return; } // popstate 再切回首页
  if (WEB_NAV) { try { history.replaceState(null, '', baseUrl()); } catch (e) {} }
  wanted = 'feed'; syncScene();
}
if (WEB_NAV) {
  game.goBack = goBack;
  window.addEventListener('popstate', function () {
    wanted = location.hash === '#play' ? 'detail' : 'feed';
    syncScene();
  });
}
function mount(scene) {
  if (active !== scene) { if (active.unmount) active.unmount(); active = scene; if (active.mount) active.mount(); }
}
function syncScene() {
  if (wanted === 'feed') { mount(feedScene); return; }
  if (detailScene) { mount(detailScene); return; }
  if (detailLoading) return;
  detailLoading = true;
  import('./scenes/detail.js?v=202612241356').then(function (m) {
    detailScene = m.createScene();
    detailLoading = false;
    if (wanted === 'detail') mount(detailScene);
  }).catch(function (err) { detailLoading = false; console.error(err); });
}
try {
  if (typeof dy !== 'undefined' && dy.onLifecycleChange) {
    dy.onLifecycleChange(function (state) {
      paused = !state.visible;
      if (paused && active.onPause) active.onPause();
      wanted = state.scene || 'feed';
      if (!paused) syncScene();
    });
  }
} catch (e) {}
// 直接打开或刷新 …#play：底下补一条首页历史，返回时回首页而不是离开网站
if (WEB_NAV && location.hash === '#play') {
  try { history.replaceState(null, '', baseUrl()); history.pushState({ nnc: 'detail' }, '', baseUrl() + '#play'); } catch (e) {}
  wanted = 'detail'; syncScene();
}
document.addEventListener('visibilitychange', function () {
  paused = document.hidden;
  if (paused && active.onPause) active.onPause();
});
// 自动化测试入口：仅在地址带 ?test 时挂出，正式玩家看不到
if (/[?&]test\b/.test(location.search)) {
  window.__nnc = {
    shift: SHIFT, get active() { return active; }, feed: feedScene, get detail() { return detailScene; },
    go: function (s) { wanted = s; syncScene(); }, pause: function () { paused = true; if (active.onPause) active.onPause(); }, resume: function () { paused = false; },
    freeze: function (on) { frozen = on; }, renderOnce: function (dt) { if (dt) active.update(dt); draw(); }, degrade: degrade, resize: resize
  };
}
let last = performance.now(), readySent = false, avgDt = 1 / 60, slowTime = 0, frozen = false, settle = 1.5;
// 分档降级（不自动恢复，免得来回切）：画布像素比 2 → 1.5 → 1，然后低特效（背景合成静态、粒子减半、水波 1 圈、无连击光晕）
function degrade() {
  const dev = window.devicePixelRatio || 1;
  let step;
  if (game.dprCap > 1.5 && dev > 1.5) { game.dprCap = 1.5; step = 'dpr1.5'; }
  else if (game.dprCap > 1 && dev > 1) { game.dprCap = 1; step = 'dpr1'; }
  else if (!game.lowFx) { game.lowFx = true; step = 'lowFx'; }
  else return;
  game.tier++; game.tierLog.push(step);
  if (step.indexOf('dpr') === 0) resize();
  avgDt = 1 / 60; slowTime = 0; settle = 0.4; // 换档后先等 0.4 秒再判断
}
function frame(now) {
  requestAnimationFrame(frame);
  if (paused || frozen) { last = now; return; }
  const raw = (now - last) / 1000;
  const dt = Math.min(0.05, raw);
  last = now;
  // 自动降级：平均帧间隔持续超过 20ms（低于约 50fps）累计 0.8 秒就降一档；很卡（低于约 28fps）时一次降两档。
  // 按时间而不是帧数计：越卡帧越少，按帧数会拖到好几秒才降。
  if (settle > 0) settle -= raw;
  else if (!game.lowFx && raw < 0.25) {
    avgDt = avgDt * 0.9 + raw * 0.1;
    if (avgDt > 0.020) { slowTime += raw; if (slowTime > 0.8) { const hard = avgDt > 0.035; degrade(); if (hard) degrade(); } } else slowTime = 0;
  }
  active.update(dt);
  draw();
  if (!readySent) { readySent = true; if (readyFn) readyFn(); try { if (typeof dy !== 'undefined' && dy.reportFirstSceneReady) dy.reportFirstSceneReady(0); } catch (e) {} setTimeout(function () { loadBackgrounds(); warmVfx(); }, 0); }
}
function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (oy > 0) { // 屏幕比设计区更长：上下补天空色和草地色
    ctx.fillStyle = '#a8ddff'; ctx.fillRect(0, 0, canvas.width, Math.ceil(oy));
    ctx.fillStyle = '#74c292'; ctx.fillRect(0, Math.floor(oy + H * scale), canvas.width, Math.ceil(oy) + 1);
  }
  ctx.setTransform(scale, 0, 0, scale, ox + SHIFT * scale, oy);
  active.render(ctx);
}
requestAnimationFrame(frame);
