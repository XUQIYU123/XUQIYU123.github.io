// 背景：三张 Premium 3D 梦幻云世界场景图（Feed 天空乐园 / Detail 云海 / Result 日落），分层视差漂浮。
// 远景整图、中景云带（同图下半部羽化裁出）、前景云（fg-clouds 品红幕抠色），三层周期和幅度不同。
// 三层合成缓存后隔帧重画；低特效时缓存静止。图没到之前用原渐变天空，到了 0.4 秒淡入，不白屏。
// 电脑宽屏：图两侧用同一张图的模糊放大版铺满（缩小再放大 + 柔光罩），接缝处羽化，不再拉伸边缘竖条。
// 兔子彩虹彩蛋图（assets/bunny-rainbow.js，品红幕）跟背景一起后台加载、抠成透明，Feed 彩蛋和 10/20… 连击用它。
// 压扁图（assets/squash-assets.js，浅灰底）排在彩蛋图之后加载，抠图在 squash.js。
import { W, H, game, drawSky } from './shared.js';
import { loadSquash } from './squash.js';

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
let fg = null, status = 'idle', readyAt = 0, bunny = null;
const blurs = {};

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
    fg = keyMagenta(src['fg-clouds'], IMG_W, IMG_H, FG_KEY);
    status = 'ready'; readyAt = performance.now();
    try { delete window.NNY_BG; } catch (e) {}
    loadBunny();
  }).catch(function () { status = 'failed'; loadBunny(); }); // 失败就一直用渐变天空，不影响玩
}
// 彩蛋图约 35KB，背景之后再拉；没到或失败时场景里用原来的手绘小兔和彩虹
function loadBunny() {
  import('./assets/bunny-rainbow.js').then(function () {
    const url = window.NNY_BUNNY_RAINBOW || (window.NNY_BG && window.NNY_BG['bunny-rainbow']);
    if (!url) throw new Error('bunny missing');
    return loadImg(url);
  }).then(function (im) {
    bunny = keyMagenta(im, BUNNY_W, BUNNY_H, BUNNY_KEY);
    try { delete window.NNY_BUNNY_RAINBOW; if (window.NNY_BG) delete window.NNY_BG['bunny-rainbow']; } catch (e) {}
  }).catch(function () {}).then(function () { setTimeout(loadSquash, 0); }); // 压扁图（约 32KB）排在彩蛋图之后
}
// 兔子彩虹图：抠好透明的画布（720x900，裁掉上方空白后 top 为裁掉的行数），没准备好时为 null
export function bunnyArt() { return bunny; }
// 画兔子彩虹：(x, y) 是整张图（720x900）的中心，w 是显示宽度；life 从 dur 倒数到 0。
// 前 0.28 秒弹出（略过冲），最后 0.35 秒淡出，中间轻轻上下浮动。
export function drawBunnyArt(ctx, x, y, w, life, dur, maxAlpha) {
  if (!bunny || life <= 0) return false;
  const age = dur - life, u = Math.min(1, age / 0.28);
  const pop = u < 1 ? 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2) : 1; // easeOutBack
  const a = Math.min(1, life / 0.35, age / 0.12) * (maxAlpha || 1);
  const k = w / BUNNY_W * pop, bob = Math.sin(age * 5) * 6;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(x, y + bob + (1 - Math.min(1, u)) * 40);
  ctx.scale(k, k);
  ctx.drawImage(bunny.canvas, -BUNNY_W / 2, -BUNNY_H / 2 + bunny.top);
  ctx.restore();
  return true;
}

// 品红幕抠色：按“红蓝高、绿低”的程度算透明度，半透明边缘按 C = aF + (1-a)K 还原前景色，去掉品红溢色
// 两张图的品红幕颜色不同，各用实测的幕色
const FG_KEY = [229, 23, 203], BUNNY_KEY = [240, 0, 150], BUNNY_W = 720, BUNNY_H = 900;
function keyMagenta(im, IW, IH, KEY) {
  const c = document.createElement('canvas');
  c.width = IW; c.height = IH;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0, IW, IH);
  const d = g.getImageData(0, 0, IW, IH), p = d.data;
  let top = IH;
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
    const row = (i >> 2) / IW | 0;
    if (row < top) top = row;
  }
  g.putImageData(d, 0, 0);
  top = Math.max(0, top - 2);
  const out = document.createElement('canvas'); // 只留有内容的部分，少画一大片透明
  out.width = IW; out.height = IH - top;
  out.getContext('2d').drawImage(c, 0, top, IW, IH - top, 0, 0, IW, IH - top);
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
  const wide = iw < vw + 8; // 屏幕比图宽（电脑浏览器）；手机上图比屏宽，不走这里
  if (wide) drawSides(g, scene, v, left, iw, 0); // 先铺满整屏，图两侧不露色带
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
  g.globalAlpha = 1;
  if (wide) drawSides(g, scene, v, left, iw, SEAM); // 再盖一遍两侧，接缝羽化，漂浮的云层边缘也被柔化
  bgStats.repaints++;
}

// ---------- 宽屏两侧：模糊填充 ----------
// 逐级减半缩到 45x80（每级都是 2x2 平均，不出锯齿），再放大回 180x320，相当于一次大半径模糊；
// 支持 ctx.filter 的浏览器再加一道 blur。最后罩一层柔白，让中间的清晰画面更突出。每个场景只做一次。
const SEAM = 36; // 接缝羽化宽度（设计像素）
function blurOf(scene) {
  if (blurs[scene]) return blurs[scene];
  let cur = src[BG_SCENES[scene].key], w = IMG_W, h = IMG_H;
  while (w > 45) {
    const n = document.createElement('canvas');
    n.width = Math.max(1, w >> 1); n.height = Math.max(1, h >> 1);
    const ng = n.getContext('2d'); ng.imageSmoothingEnabled = true;
    ng.drawImage(cur, 0, 0, w, h, 0, 0, n.width, n.height);
    cur = n; w = n.width; h = n.height;
  }
  const out = document.createElement('canvas');
  out.width = 180; out.height = 320;
  const og = out.getContext('2d');
  og.imageSmoothingEnabled = true;
  if ('filter' in og) og.filter = 'blur(3px)';
  og.drawImage(cur, -6, -10, 192, 340); // 略微放大，模糊后边缘不发暗
  if ('filter' in og) og.filter = 'none';
  og.fillStyle = 'rgba(255,255,255,0.22)';
  og.fillRect(0, 0, 180, 320);
  blurs[scene] = out;
  return out;
}
// feather=0：整屏铺模糊底；feather>0：只画两侧条带，在清晰图边缘内侧 feather 宽度内渐隐
function drawSides(g, scene, v, left, iw, feather) {
  const b = blurOf(scene), vw = v.x1 - v.x0, vh = v.y1 - v.y0;
  const kc = Math.max(vw / 180, vh / 320); // 模糊图按 cover 铺满可见区
  const bw = 180 * kc, bh = 320 * kc, bx = (v.x0 + v.x1) / 2 - bw / 2, by = (v.y0 + v.y1) / 2 - bh / 2;
  if (!feather) { g.drawImage(b, bx, by, bw, bh); return; }
  if (left - v.x0 < 4) return; // 两侧几乎没空出来：不羽化，免得把清晰图边缘糊掉
  const right = left + iw, N = 8, step = feather / N;
  slice(g, b, bx, by, kc, v.x0, left, v.y0, vh, 1); // 两侧实底
  slice(g, b, bx, by, kc, right, v.x1, v.y0, vh, 1);
  for (let i = 0; i < N; i++) { // 接缝：往图内侧分 8 段渐隐
    const a = 1 - (i + 0.5) / N;
    slice(g, b, bx, by, kc, left + i * step, left + (i + 1) * step, v.y0, vh, a);
    slice(g, b, bx, by, kc, right - (i + 1) * step, right - i * step, v.y0, vh, a);
  }
}
// 模糊图在 [x0,x1] 的竖条，按 alpha 叠上去
function slice(g, b, bx, by, kc, x0, x1, y0, h, alpha) {
  if (x1 - x0 <= 0) return;
  g.globalAlpha = alpha;
  g.drawImage(b, (x0 - bx) / kc, (y0 - by) / kc, (x1 - x0) / kc, h / kc, x0, y0, x1 - x0 + (alpha < 1 ? 0.5 : 0), h);
  g.globalAlpha = 1;
}
// 测试用：素材状态与抠色抽样（拷到临时小画布上读，不在正式画布上回读像素）
function alphaAt(c, x, y) {
  const t = document.createElement('canvas'); t.width = 1; t.height = 1;
  const g = t.getContext('2d', { willReadFrequently: true });
  g.drawImage(c, x, y, 1, 1, 0, 0, 1, 1);
  return g.getImageData(0, 0, 1, 1).data[3];
}
export function _bgDebug() {
  const fgAlpha = fg ? { sky: alphaAt(fg.canvas, 360, 2), cloud: alphaAt(fg.canvas, 560, fg.canvas.height - 60), top: fg.top } : null;
  const bunnyA = bunny ? { corner: alphaAt(bunny.canvas, 2, bunny.canvas.height - 3), face: alphaAt(bunny.canvas, 360, 470 - bunny.top), top: bunny.top } : null;
  return { status: status, scenes: Object.keys(BG_SCENES).filter(bgReady), fg: fgAlpha, bunny: bunnyA, blurs: Object.keys(blurs) };
}
