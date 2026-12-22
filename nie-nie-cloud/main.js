// 入口：场景切换、安全区保守留边、首屏 Ready。Feed/详情拆文件。
import { W, H } from './shared.js';
import { createScene as createFeed } from './scenes/feed.js';
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let scale = 1, ox = 0, oy = 0, paused = false, wanted = 'feed', detailScene = null, detailLoading = false;
const feedScene = createFeed();
let active = feedScene;
let readyFn = null;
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
  return { x: (px - ox) / scale, y: (py - oy) / scale };
}
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
  canvas.addEventListener(type, function (e) {
    const p = toDesign(e);
    if (p && active.onPointer) active.onPointer(type, p, e);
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
      wanted = state.scene || 'feed';
      if (!paused) syncScene();
    });
  }
} catch (e) {}
document.addEventListener('visibilitychange', function () { paused = document.hidden; });
let last = performance.now(), readySent = false;
function frame(now) {
  requestAnimationFrame(frame);
  if (paused) { last = now; return; }
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  active.update(dt);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#bfe8ff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, ox, oy);
  active.render(ctx);
  if (!readySent) { readySent = true; if (readyFn) readyFn(); }
}
requestAnimationFrame(frame);
