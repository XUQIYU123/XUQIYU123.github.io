// 入口：场景切换、安全区保守留边、首屏 Ready。Feed/详情拆文件。
import { W, H, CX, game } from './shared.js';
import { createScene as createFeed } from './scenes/feed.js';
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
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  scale = Math.min(canvas.width / W, canvas.height / H);
  ox = (canvas.width - W * scale) / 2;
  oy = (canvas.height - H * scale) / 2;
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
    if (type === 'pointerdown' && wanted === 'feed' && typeof dy === 'undefined' && p.y > 1110 && p.y < 1260 && p.x > 90 && p.x < 510) {
      wanted = 'detail'; syncScene(); return;
    }
    active.onPointer(type, p, e);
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
  import('./scenes/detail.js').then(function (m) {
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
document.addEventListener('visibilitychange', function () {
  paused = document.hidden;
  if (paused && active.onPause) active.onPause();
});
// 自动化测试入口：仅在地址带 ?test 时挂出，正式玩家看不到
if (/[?&]test\b/.test(location.search)) {
  window.__nnc = {
    shift: SHIFT, get active() { return active; }, feed: feedScene, get detail() { return detailScene; },
    go: function (s) { wanted = s; syncScene(); }, pause: function () { paused = true; if (active.onPause) active.onPause(); }, resume: function () { paused = false; }
  };
}
let last = performance.now(), readySent = false, avgDt = 1 / 60, slowFrames = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (paused) { last = now; return; }
  const raw = (now - last) / 1000;
  const dt = Math.min(0.05, raw);
  last = now;
  // 自动降级：平均帧间隔持续超过 22ms（低于约 45fps）就开启低特效，不自动恢复以免来回切换
  if (!game.lowFx && raw < 0.25) { avgDt = avgDt * 0.97 + raw * 0.03; if (avgDt > 0.022 && ++slowFrames > 120) game.lowFx = true; else if (avgDt <= 0.022) slowFrames = 0; }
  active.update(dt);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (oy > 0) { // 屏幕比设计区更长：上下补天空色和草地色
    ctx.fillStyle = '#a8ddff'; ctx.fillRect(0, 0, canvas.width, Math.ceil(oy));
    ctx.fillStyle = '#74c292'; ctx.fillRect(0, Math.floor(oy + H * scale), canvas.width, Math.ceil(oy) + 1);
  }
  ctx.setTransform(scale, 0, 0, scale, ox + SHIFT * scale, oy);
  active.render(ctx);
  if (!readySent) { readySent = true; if (readyFn) readyFn(); }
}
requestAnimationFrame(frame);
