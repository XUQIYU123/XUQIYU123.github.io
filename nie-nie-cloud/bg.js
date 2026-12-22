// 背景：三张 Premium 3D 梦幻云世界场景图（Feed 天空乐园 / Detail 云海 / Result 日落），分层视差漂浮。
// 远景整图、中景云带（同图下半部羽化裁出）、前景云（fg-clouds 品红幕抠色），三层周期和幅度不同。
// 三层合成缓存后隔帧重画；低特效时缓存静止。图没到之前用原渐变天空，到了 0.4 秒淡入，不白屏。
import { W, H, game, drawSky } from './shared.js';

const IMG_W = 720, IMG_H = 1280;
const OVERSCAN = 1.04; // 多放大 4%，漂浮位移时不露边
const FEATHER = 170;   // 中景云带顶部羽化高度（图像素）
export const BG_SCENES = {
  feed:   { key: 'bg-feed',   band: 700, fg: 0.95 },
  detail: { key: 'bg-detail', band: 640, fg: 0.6 },
  result: { key: 'bg-result', band: 720, fg: 0.9 }
};
// 远 / 中 / 前：x、y 周期（秒）和幅度（设计像素）。越近越快、越大，形成视差。
export const BG_LAYERS = [
  { px: 14, py: 11, ax: 4, ay: 3 },
  { px: 10, py: 8, ax: 11, ay: 5 },
  { px: 7, py: 6, ax: 18, ay: 8 }
];
const src = {}, bands = {};
let fg = null, status = 'idle', readyAt = 0;

function loadImg(url) {
  return new Promise(function (res, rej) {
    const im = new Image();
    im.onload = function () {
      const p = im.decode ? im.decode().catch(function () {}) : Promise.resolve();
      p.then(function () { res(im); });
    };
    im.onerror = rej;
    im.src = url;
  });
}
// 首帧之后再调：背景素材单独成文件（约 270KB），不挡首屏
export function loadBackgrounds() {
  if (status !== 'idle') return;
  status = 'loading';
  import('./assets/bg-assets.js').then(function () {
    const d = window.NNY_BG;
    if (!d) throw new Error('NNY_BG missing');
    const keys = ['bg-feed', 'bg-detail', 'bg-result', 'fg-clouds'];
    return Promise.all(keys.map(function (k) { return loadImg(d[k]).then(function (im) { src[k] = im; }); }));
  }).then(function () {
    fg = keyMagenta(src['fg-clouds']);
    status = 'ready'; readyAt = performance.now();
    try { delete window.NNY_BG; } catch (e) {}
  }).catch(function () { status = 'failed'; }); // 失败就一直用渐变天空，不影响玩
}

// 品红幕抠色：按“红蓝高、绿低”的程度算透明度，半透明边缘按 C = aF + (1-a)K 还原前景色，去掉品红溢色
const KEY = [229, 23, 203];
function keyMagenta(im) {
  const c = document.createElement('canvas');
  c.width = IMG_W; c.height = IMG_H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0, IMG_W, IMG_H);
  const d = g.getImageData(0, 0, IMG_W, IMG_H), p = d.data;
  let top = IMG_H;
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i], gg = p[i + 1], b = p[i + 2];
    const m = Math.min(r, b) - gg;
    const a = m >= 140 ? 0 : m <= 55 ? 1 : (140 - m) / 85;
    if (a <= 0) { p[i + 3] = 0; continue; }
    if (a < 1) {
      p[i] = clamp8((r - (1 - a) * KEY[0]) / a);
      p[i + 1] = clamp8((gg - (1 - a) * KEY[1]) / a);
      p[i + 2] = clamp8((b - (1 - a) * KEY[2]) / a);
    }
    p[i + 3] = Math.round(a * 255);
    const row = (i >> 2) / IMG_W | 0;
    if (row < top) top = row;
  }
  g.putImageData(d, 0, 0);
  top = Math.max(0, top - 2);
  const out = document.createElement('canvas'); // 只留有云的部分，少画一大片透明
  out.width = IMG_W; out.height = IMG_H - top;
  out.getContext('2d').drawImage(c, 0, top, IMG_W, IMG_H - top, 0, 0, IMG_W, IMG_H - top);
  return { canvas: out, top: top };
}
function clamp8(v) { return v < 0 ? 0 : v > 255 ? 255 : v; }

function bandOf(scene) {
  if (bands[scene]) return bands[scene];
  const S = BG_SCENES[scene], im = src[S.key];
  const top = Math.max(0, S.band - FEATHER), h = IMG_H - top;
  const c = document.createElement('canvas');
  c.width = IMG_W; c.height = h;
  const g = c.getContext('2d');
  g.drawImage(im, 0, top, IMG_W, h, 0, 0, IMG_W, h);
  g.globalCompositeOperation = 'destination-in';
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(FEATHER / h, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = gr; g.fillRect(0, 0, IMG_W, h);
  bands[scene] = { canvas: c, top: top };
  return bands[scene];
}
export function layerOffset(i, t) {
  const L = BG_LAYERS[i], k = Math.PI * 2;
  return { x: Math.sin(t * k / L.px + i * 1.7) * L.ax, y: Math.sin(t * k / L.py + 1.3 + i) * L.ay };
}
export function bgReady(scene) { return status === 'ready' && !!(BG_SCENES[scene] && src[BG_SCENES[scene].key]); }
export function bgImage(scene) { return bgReady(scene) ? src[BG_SCENES[scene].key] : null; }

// 三层先合成到一张缓存图（分辨率为屏幕的 70%，背景本身是 720 宽的柔和画面，看不出差别），每 4 帧重画一次
// （漂浮很慢，4 帧最多挪不到 1 像素），其余帧只贴一张图：每帧填充量从约 2.4 屏降到约 1.3 屏。
// 低特效：缓存只在场景或尺寸变化时画一次，之后静止不动。
const REPAINT = 4, CACHE_RES = 0.7;
let cache = null, cacheKey = '', tick = 0;
export const bgStats = { repaints: 0, blits: 0 };
export function drawBackdrop(ctx, scene, t) {
  if (!bgReady(scene)) { drawSky(ctx, t); return; }
  const v = game.view || { x0: 0, y0: 0, x1: W, y1: H };
  const vw = v.x1 - v.x0, vh = v.y1 - v.y0;
  const ds = ctx.getTransform ? ctx.getTransform().a : 1, cs = Math.max(0.4, ds * CACHE_RES);
  const key = scene + '|' + Math.round(vw) + 'x' + Math.round(vh) + '|' + cs.toFixed(3) + '|' + (game.lowFx ? 1 : 0);
  if (key !== cacheKey) {
    if (!cache) cache = document.createElement('canvas');
    cache.width = Math.ceil(vw * cs); cache.height = Math.ceil(vh * cs);
    cacheKey = key; tick = 0;
    paintLayers(cache, scene, game.lowFx ? 0 : t, v, cs);
  } else if (!game.lowFx && ++tick % REPAINT === 0) paintLayers(cache, scene, t, v, cs);
  const fade = Math.min(1, (performance.now() - readyAt) / 400);
  if (fade < 1) drawSky(ctx, t);
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.drawImage(cache, v.x0, v.y0, vw, vh);
  ctx.restore();
  bgStats.blits++;
}
function paintLayers(c, scene, t, v, cs) {
  const S = BG_SCENES[scene], g = c.getContext('2d'), img = src[S.key];
  const vw = v.x1 - v.x0, vh = v.y1 - v.y0;
  // 盖满可见区的高度（屏幕再宽也不按宽度放大，免得裁掉太多）；水平对准屏幕中心
  const k = Math.max(vh / IMG_H, H / IMG_H) * OVERSCAN;
  const iw = IMG_W * k, ih = IMG_H * k;
  const left = (v.x0 + v.x1) / 2 - iw / 2, top = (v.y0 + v.y1) / 2 - ih / 2;
  g.setTransform(cs, 0, 0, cs, -v.x0 * cs, -v.y0 * cs);
  g.globalAlpha = 1;
  if (iw < vw + 40) { // 屏幕比图宽（桌面浏览器）：两侧用图的边缘竖条拉满，不露色带
    g.drawImage(img, 0, 0, 3, IMG_H, v.x0 - 30, top, left - v.x0 + 32, ih);
    g.drawImage(img, IMG_W - 3, 0, 3, IMG_H, left + iw - 2, top, v.x1 - left - iw + 32, ih);
  }
  let o = layerOffset(0, t);
  g.drawImage(img, left + o.x, top + o.y, iw, ih);
  const b = bandOf(scene);
  o = layerOffset(1, t);
  g.drawImage(b.canvas, left + o.x, top + b.top * k + o.y, iw, b.canvas.height * k);
  if (fg) {
    o = layerOffset(2, t);
    g.globalAlpha = S.fg;
    g.drawImage(fg.canvas, left + o.x, top + fg.top * k + o.y, iw, fg.canvas.height * k);
  }
  bgStats.repaints++;
}
// 测试用：素材状态与前景抠色抽样
export function _bgDebug() {
  let fgAlpha = null;
  if (fg) {
    const g = fg.canvas.getContext('2d', { willReadFrequently: true });
    fgAlpha = { sky: g.getImageData(360, 2, 1, 1).data[3], cloud: g.getImageData(560, fg.canvas.height - 60, 1, 1).data[3], top: fg.top };
  }
  return { status: status, scenes: Object.keys(BG_SCENES).filter(bgReady), fg: fgAlpha };
}
