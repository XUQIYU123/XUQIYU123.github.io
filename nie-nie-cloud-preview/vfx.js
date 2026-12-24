// 点击特效：按材质区分，全部从点击位置出发，四段时序与云朵手感对齐：
//   接触（0ms，同帧小光圈）→ 凹陷（云朵 PRESS 70ms 按到底）→ 回弹扩散（约 60~140ms 起主特效）→ 消散（变淡、缩小、飘走）。
// 棉花云：绒毛团 + 星屑；棉花糖云：星星糖 + 糖果 + 粉色光环；果冻云：水波涟漪 + 透明气泡。金云再叠金色星屑和光环。
// 连击 5/10/20 分级加强；特效只画在 UI 以下（clipTop），不挡计时和分数。
// 粒子池：预先分配 POOL 个对象反复使用，运行中不新建对象；满了就回收最老的那个，新点击的反馈永远优先。
// 所有形状预先画在小画布上（贴图），每帧只贴图，不画路径，也没有普通圆点。
import { game } from './shared.js';

export const POOL = 256;
export const K = { CONTACT: 1, FLUFF: 2, SPARK: 3, STAR: 4, CANDY: 5, HALO: 6, WAVE: 7, BUBBLE: 8, GLOW: 9, STREAK: 10 };
const KIND_NAME = {}; for (const k in K) KIND_NAME[K[k]] = k;
const pool = [];
for (let i = 0; i < POOL; i++) pool.push({ k: 0, x: 0, y: 0, vx: 0, vy: 0, g: 0, drag: 0, d: 0, t: 0, life: 1, s0: 1, s1: 1, rot: 0, vr: 0, asp: 1, a0: 1, wa: 0, wf: 0, ph: 0, tex: null, col: null, lw: 0, ox: 0, oy: 0 });
let n = 0; // 活跃粒子数：活跃的排在数组前面，死掉的和末尾交换
export const vfxStats = { created: POOL, spawned: 0, recycled: 0, peak: 0 };
let edge = 0, edgeLife = 0.6; // 20 连击：全屏边缘柔光脉冲

// ---------- 贴图 ----------
let T = null;
function canvas(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size / 2, size);
  return c;
}
function radial(g, x, y, r, stops) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  for (const s of stops) gr.addColorStop(s[0], s[1]);
  return gr;
}
function sparkTex(core, glow) {
  return canvas(64, function (g, c) {
    g.fillStyle = radial(g, c, c, c, [[0, glow], [0.35, glow.replace(/[\d.]+\)$/, '0.25)')], [1, 'rgba(255,255,255,0)']]);
    g.fillRect(0, 0, 64, 64);
    const r = 30;
    g.fillStyle = core;
    g.beginPath();
    g.moveTo(c, c - r); g.quadraticCurveTo(c, c, c + r, c); g.quadraticCurveTo(c, c, c, c + r);
    g.quadraticCurveTo(c, c, c - r, c); g.quadraticCurveTo(c, c, c, c - r); g.fill();
  });
}
function starTex(fill, deep) {
  return canvas(80, function (g, c) {
    g.translate(c, c);
    const R = 34, r = 16;
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r : R;
      g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
    }
    g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 7; g.strokeStyle = deep; g.stroke(); // 圆角软糖边
    const gr = g.createLinearGradient(-R, -R, R, R); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.35, fill); gr.addColorStop(1, deep);
    g.fillStyle = gr; g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.beginPath(); g.ellipse(-9, -12, 7, 4, -0.6, 0, Math.PI * 2); g.fill();
  });
}
function candyTex(a, b, wrapped) {
  return canvas(96, function (g, c) {
    g.translate(c, c);
    if (wrapped) { // 两端糖纸
      g.fillStyle = b;
      g.beginPath(); g.moveTo(-20, 0); g.lineTo(-42, -16); g.quadraticCurveTo(-36, 0, -42, 16); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(20, 0); g.lineTo(42, -16); g.quadraticCurveTo(36, 0, 42, 16); g.closePath(); g.fill();
    }
    const tc = document.createElement('canvas'); tc.width = 96; tc.height = 96;
    const tg = tc.getContext('2d'); tg.translate(48, 48);
    tg.fillStyle = a; tg.fillRect(-30, -30, 60, 60);
    tg.strokeStyle = '#ffffff'; tg.lineWidth = 6;
    for (let i = -3; i <= 3; i++) { tg.beginPath(); tg.moveTo(i * 13 - 20, -30); tg.lineTo(i * 13 + 20, 30); tg.stroke(); } // 斜条纹
    tg.fillStyle = radial(tg, -8, -9, 26, [[0, 'rgba(255,255,255,0.75)'], [0.5, 'rgba(255,255,255,0)'], [1, 'rgba(120,40,90,0.18)']]);
    tg.fillRect(-30, -30, 60, 60);
    tg.globalCompositeOperation = 'destination-in';
    tg.beginPath(); tg.ellipse(0, 0, wrapped ? 24 : 22, wrapped ? 18 : 22, 0, 0, Math.PI * 2); tg.fill();
    g.drawImage(tc, -48, -48);
  });
}
function fluffTex(seed) {
  return canvas(96, function (g, c) {
    const lumps = [[0, 0, 26], [-17, 6, 18], [16, 7, 19], [-6, -14, 17], [11, -11, 15], [2, 14, 16]];
    for (let i = 0; i < lumps.length; i++) {
      const l = lumps[(i + seed) % lumps.length];
      const x = c + l[0] * (seed % 2 ? -1 : 1), y = c + l[1];
      const R = l[2] * 1.25, gr = g.createRadialGradient(x - R * 0.3, y - R * 0.35, 0, x, y, R); // 左上受光、右下偏冷蓝，白云上也看得清
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(250,251,255,0.95)'); gr.addColorStop(0.78, 'rgba(196,212,240,0.8)'); gr.addColorStop(1, 'rgba(180,198,232,0)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 10; i++) { // 毛边细丝
      const a = i / 10 * Math.PI * 2 + seed, r0 = 22 + (i * 7 % 9);
      g.strokeStyle = 'rgba(205,220,245,0.7)'; g.lineWidth = 2; g.lineCap = 'round';
      g.beginPath(); g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); g.lineTo(c + Math.cos(a + 0.12) * (r0 + 12), c + Math.sin(a + 0.12) * (r0 + 12)); g.stroke();
    }
  });
}
function bubbleTex() {
  return canvas(80, function (g, c) {
    const r = 36;
    g.fillStyle = radial(g, c, c, r, [[0, 'rgba(190,240,255,0.12)'], [0.65, 'rgba(160,225,255,0.28)'], [0.86, 'rgba(90,190,255,0.75)'], [0.95, 'rgba(255,255,255,0.95)'], [1, 'rgba(255,255,255,0)']]);
    g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath(); g.ellipse(c - 12, c - 14, 9, 5, -0.7, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,200,240,0.55)'; // 彩虹膜反光
    g.beginPath(); g.ellipse(c + 14, c + 13, 6, 3, -0.7, 0, Math.PI * 2); g.fill();
  });
}
function glowTex(color) {
  return canvas(128, function (g, c) {
    g.fillStyle = radial(g, c, c, c, [[0, color], [0.4, color.replace(/[\d.]+\)$/, '0.35)')], [1, 'rgba(255,255,255,0)']]);
    g.fillRect(0, 0, 128, 128);
  });
}
function edgeTex() { // 低分辨率边缘光，拉伸到全屏
  const c = document.createElement('canvas');
  c.width = 90; c.height = 195;
  const g = c.getContext('2d');
  const sides = [[0, 0, 30, 0], [90, 0, 60, 0], [0, 0, 0, 36], [0, 195, 0, 150]];
  const cols = ['rgba(255,110,190,1)', 'rgba(255,180,60,1)', 'rgba(170,130,255,1)', 'rgba(255,140,170,1)'];
  for (let i = 0; i < 4; i++) {
    const s = sides[i], gr = g.createLinearGradient(s[0], s[1], s[2], s[3]);
    gr.addColorStop(0, cols[i]); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 90, 195);
  }
  return c;
}
function textures() {
  if (T) return T;
  const HUES = [350, 30, 55, 140, 200, 270];
  T = {
    fluff: [fluffTex(0), fluffTex(1), fluffTex(2)],
    spark: { white: sparkTex('#fffdf2', 'rgba(255,210,120,0.95)'), pink: sparkTex('#fff0f7', 'rgba(255,160,210,0.9)'), aqua: sparkTex('#f0fbff', 'rgba(140,220,255,0.9)'), gold: sparkTex('#fff8d0', 'rgba(255,200,60,0.95)') },
    hue: HUES.map(function (h) { return sparkTex('#ffffff', 'hsla(' + h + ',95%,68%,0.95)'); }),
    star: [['#ffd1e3', '#ff86b4'], ['#fff1a8', '#ffc23d'], ['#c9f5e1', '#4fcf9c'], ['#e2d4ff', '#9b7cff'], ['#cfeeff', '#5ab6ff']].map(function (p) { return starTex(p[0], p[1]); }),
    candy: [candyTex('#ff8fbf', '#ffd1e6', true), candyTex('#8fd8ff', '#d6f1ff', true), candyTex('#ffc46b', '#ffe9c4', false)],
    bubble: bubbleTex(),
    glow: { warm: glowTex('rgba(255,200,170,0.95)'), gold: glowTex('rgba(255,215,110,0.9)') },
    edge: edgeTex()
  };
  return T;
}
export function warmVfx() { textures(); } // 进场时先画好贴图，第一次点击不卡

// ---------- 粒子 ----------
function take() {
  let p;
  if (n < POOL) p = pool[n++];
  else { // 满了：回收最老的（寿命比例最大的）
    let best = 0, bv = -1;
    for (let i = 0; i < POOL; i++) { const q = pool[i]; const v = q.d > 0 ? -1 : q.t / q.life; if (v > bv) { bv = v; best = i; } }
    p = pool[best]; vfxStats.recycled++;
  }
  vfxStats.spawned++;
  p.vx = p.vy = p.g = p.drag = p.d = p.t = p.rot = p.vr = p.wa = p.wf = p.ph = 0;
  p.asp = 1; p.a0 = 1; p.col = null; p.lw = 0;
  return p;
}
function emit(k, tex, x, y, life, s0, s1) {
  const p = take();
  p.k = k; p.tex = tex; p.x = p.ox = x; p.y = p.oy = y; p.life = life; p.s0 = s0; p.s1 = s1;
  return p;
}
// 光环、水波、接触圈改成描边圆环（只画一圈线），不再贴整张大图：半径 200 的光环填充量从约 16 万像素降到约 1 万
const RING_COL = {
  cotton: 'rgba(170,195,240,0.95)', marshmallow: 'rgba(255,140,195,0.95)', jelly: 'rgba(110,200,255,0.95)',
  pink: 'rgba(255,120,185,0.95)', gold: 'rgba(255,196,60,0.95)', white: 'rgba(255,255,255,0.95)', wave: 'rgba(90,190,255,0.9)'
};
function ring(k, col, x, y, life, s0, s1, lw) {
  const p = emit(k, null, x, y, life, s0, s1);
  p.col = RING_COL[col]; p.lw = lw;
  return p;
}
function rnd(a, b) { return a + Math.random() * (b - a); }
function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
function radialVel(p, a, sp) { p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp; }
export function comboTier(combo) { return combo >= 20 ? 3 : combo >= 10 ? 2 : combo >= 5 ? 1 : 0; }

// 一次点击：x、y 为点击位置（设计坐标）
export function burst(x, y, material, opts) {
  const t = textures(), o = opts || {};
  const tier = comboTier(o.combo || 0), low = game.lowFx;
  const mult = [1, 1.25, 1.4, 1.5][tier] * (low ? 0.5 : 1), sc = o.scale || 1, sz = [1, 1.08, 1.15, 1.2][tier] * sc;
  // 连点很快时粒子会堆积：活跃数超过 64 后按比例少发，最少 35%，接触圈和光环照常（反馈不缺）
  const load = n < 64 ? 1 : Math.max(0.35, 1 - (n - 64) / 160);
  const cnt = function (base) { return Math.max(1, Math.round(base * mult * load)); };
  const mat = RING_COL[material] && material !== 'pink' ? material : 'cotton';
  // 1 接触：同一帧出现，跟手
  let p = ring(K.CONTACT, mat, x, y, 0.24, 18 * sz, 76 * sz, 6);
  if (mat === 'cotton') {
    for (let i = 0, m = cnt(8); i < m; i++) { // 绒毛团：先被弹开，很快被空气拖慢，轻轻上飘、左右摆
      p = emit(K.FLUFF, pick(t.fluff), x, y, rnd(0.8, 1.1), rnd(24, 40) * sz, 0);
      radialVel(p, rnd(0, Math.PI * 2), rnd(240, 460) * sc); p.vy -= 70;
      p.drag = 2.7; p.g = -26; p.d = rnd(0.055, 0.09); p.wa = rnd(6, 14); p.wf = rnd(2, 3.5); p.ph = rnd(0, 6); // 绒毛团是圆的，不转（旋转贴图的绘制成本约翻倍）
    }
    for (let i = 0, m = cnt(5); i < m; i++) { // 星屑
      p = emit(K.SPARK, t.spark.white, x, y, rnd(0.5, 0.75), rnd(18, 30) * sz, 0);
      radialVel(p, rnd(0, Math.PI * 2), rnd(150, 320) * sc); p.drag = 2.2; p.d = rnd(0.07, 0.14); p.ph = rnd(0, 6);
    }
  } else if (mat === 'marshmallow') {
    p = ring(K.HALO, 'pink', x, y, 0.5, 28 * sz, 150 * sz, 9); p.d = 0.07; // 光环
    for (let i = 0, m = cnt(5); i < m; i++) { // 星星糖：向上弹出再落下，边飞边转
      p = emit(K.STAR, pick(t.star), x, y, rnd(0.8, 1.0), rnd(30, 42) * sz, 0);
      radialVel(p, rnd(-Math.PI * 0.95, -Math.PI * 0.05), rnd(260, 430) * sc); p.g = 720; p.drag = 1.1; p.d = rnd(0.065, 0.1); p.rot = rnd(0, 6); p.vr = rnd(-7, 7);
    }
    for (let i = 0, m = cnt(4); i < m; i++) { // 糖果
      p = emit(K.CANDY, pick(t.candy), x, y, rnd(0.8, 1.0), rnd(34, 46) * sz, 0);
      radialVel(p, rnd(-Math.PI * 0.9, -Math.PI * 0.1), rnd(230, 380) * sc); p.g = 760; p.drag = 1.1; p.d = rnd(0.07, 0.11); p.rot = rnd(0, 6); p.vr = rnd(-5, 5);
    }
    for (let i = 0, m = cnt(3); i < m; i++) {
      p = emit(K.SPARK, t.spark.pink, x, y, rnd(0.4, 0.6), rnd(12, 20) * sz, 0);
      radialVel(p, rnd(0, Math.PI * 2), rnd(80, 200)); p.drag = 2.4; p.d = rnd(0.08, 0.15); p.ph = rnd(0, 6);
    }
  } else { // jelly
    const waves = low ? 1 : 3;
    for (let i = 0; i < waves; i++) { // 水波：一圈圈荡开，压扁成椭圆像水面
      p = ring(K.WAVE, 'wave', x, y, 0.66, 16 * sz, (115 + i * 25) * sz, 7); p.d = 0.05 + i * 0.11; p.asp = 0.56;
    }
    for (let i = 0, m = cnt(9); i < m; i++) { // 气泡：上浮、加速、左右晃，最后“啵”一下
      p = emit(K.BUBBLE, t.bubble, x + rnd(-26, 26) * sc, y + rnd(-10, 14), rnd(0.9, 1.4), rnd(13, 30) * sz, 0);
      p.vx = rnd(-90, 90) * sc; p.vy = -rnd(80, 190) * sc; p.g = -90; p.drag = 0.9; p.d = rnd(0.07, 0.2); p.wa = rnd(4, 10); p.wf = rnd(3, 5); p.ph = rnd(0, 6);
    }
    for (let i = 0, m = cnt(2); i < m; i++) {
      p = emit(K.SPARK, t.spark.aqua, x, y, rnd(0.4, 0.55), rnd(12, 18) * sz, 0);
      radialVel(p, rnd(0, Math.PI * 2), rnd(70, 160)); p.drag = 2.4; p.d = rnd(0.08, 0.14); p.ph = rnd(0, 6);
    }
  }
  if (o.gold) { // 金云：金色光环 + 金星屑
    p = ring(K.HALO, 'gold', x, y, 0.55, 28, 160, 10); p.d = 0.06;
    for (let i = 0, m = cnt(8); i < m; i++) {
      p = emit(K.SPARK, t.spark.gold, x, y, rnd(0.55, 0.8), rnd(18, 30), 0);
      radialVel(p, rnd(0, Math.PI * 2), rnd(180, 380)); p.drag = 2.6; p.d = rnd(0.06, 0.12); p.ph = rnd(0, 6);
    }
  }
  if (tier >= 2 && !low) { // 10 连起：彩虹拖尾 + 局部光晕
    p = emit(K.GLOW, t.glow.warm, x, y, 0.45, 40, 130); p.d = 0.04; p.a0 = tier >= 3 ? 0.42 : 0.32; // 浅色背景上不用叠加混合，免得发白
    for (let i = 0, m = tier >= 3 ? 8 : 6; i < m; i++) {
      p = emit(K.STREAK, t.hue[i % 6], x, y, rnd(0.45, 0.6), rnd(18, 26), 0);
      radialVel(p, i / m * Math.PI * 2 + rnd(-0.2, 0.2), rnd(380, 540)); p.drag = 2.8; p.d = rnd(0.05, 0.09);
    }
  }
  if (n > vfxStats.peak) vfxStats.peak = n;
}
// 连击里程碑（5 / 10 / 20 及之后每 10 连）：x、y 为这次点击位置
export function milestone(combo, x, y) {
  const t = textures(), low = game.lowFx;
  let p;
  if (combo === 5) {
    p = ring(K.HALO, 'white', x, y, 0.5, 34, 150, 9); p.d = 0.06;
    for (let i = 0; i < (low ? 4 : 8); i++) { p = emit(K.SPARK, t.spark.gold, x, y, 0.6, 22, 0); radialVel(p, i / 8 * Math.PI * 2, 300); p.drag = 3; p.d = 0.06; p.ph = i; }
  } else if (combo === 10) {
    for (let i = 0; i < (low ? 6 : 12); i++) { p = emit(K.STREAK, t.hue[i % 6], x, y, 0.65, 26, 0); radialVel(p, i / 12 * Math.PI * 2, 560); p.drag = 2.6; p.d = 0.05; }
  } else if (combo >= 20 && combo % 10 === 0) {
    if (!low) { edge = edgeLife; }
    p = ring(K.HALO, 'gold', x, y, 0.7, 34, 240, 12); p.d = 0.05;
    for (let i = 0; i < (low ? 8 : 16); i++) { // 大朵绽放：一圈星星糖
      p = emit(K.STAR, t.star[i % 5], x, y, 0.95, 34, 0);
      radialVel(p, i / 16 * Math.PI * 2, rnd(420, 520)); p.drag = 2.4; p.g = 160; p.d = 0.05 + (i % 2) * 0.03; p.rot = i; p.vr = rnd(-6, 6);
    }
  }
  if (n > vfxStats.peak) vfxStats.peak = n;
}
// 首页彩蛋（每 25 下）：一大朵星星糖绽放
export function bloom(x, y) { milestone(20, x, y); edge = 0; }
export function clearVfx() { n = 0; edge = 0; }
export function vfxCount() { return n; }
export function edgeActive() { return edge > 0; }

export function tickVfx(dt) {
  if (edge > 0) edge = Math.max(0, edge - dt);
  for (let i = n - 1; i >= 0; i--) {
    const p = pool[i];
    if (p.d > 0) { p.d -= dt; if (p.d > 0) continue; }
    p.t += dt;
    if (p.t >= p.life) { pool[i] = pool[n - 1]; pool[n - 1] = p; n--; continue; }
    const f = Math.max(0, 1 - p.drag * dt);
    p.vx *= f; p.vy = p.vy * f + p.g * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.rot += p.vr * dt;
  }
}
function easeOut(k) { return 1 - (1 - k) * (1 - k) * (1 - k); }
// 各类粒子随时间的大小、透明度（k = 已过时间 / 寿命）
function shape(p, out) {
  const k = p.t / p.life;
  let s = p.s0, a = 1;
  switch (p.k) {
    case K.CONTACT: s = p.s0 + (p.s1 - p.s0) * easeOut(k); a = 1 - k; break;
    case K.HALO: case K.WAVE: s = p.s0 + (p.s1 - p.s0) * easeOut(k); a = Math.pow(1 - k, 1.4); break;
    case K.GLOW: s = p.s0 + (p.s1 - p.s0) * easeOut(k); a = (1 - k) * (1 - k); break;
    case K.FLUFF: s = p.s0 * (0.55 + 0.55 * easeOut(Math.min(1, k * 3))) * (1 - 0.25 * k); a = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5; break;
    case K.SPARK: s = p.s0 * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, k * 1.15))) * (1 + 0.22 * Math.sin(p.t * 32 + p.ph)); a = 1 - k * k; break;
    case K.STAR: case K.CANDY: s = p.s0 * (k < 0.12 ? 1.18 * k / 0.12 : k < 0.2 ? 1.18 - (k - 0.12) / 0.08 * 0.18 : 1) * (k > 0.7 ? 1 - (k - 0.7) / 0.3 * 0.4 : 1); a = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4; break;
    case K.BUBBLE: s = p.s0 * (0.4 + 0.6 * easeOut(Math.min(1, k * 4))) * (k > 0.86 ? 1 + (k - 0.86) / 0.14 * 0.45 : 1); a = k > 0.86 ? 1 - (k - 0.86) / 0.14 : 1; break;
    case K.STREAK: s = p.s0 * (1 - 0.5 * k); a = 1 - k; break;
  }
  out.s = s; out.a = a * p.a0;
}
const SH = { s: 0, a: 0 };
function drawPass(ctx, A, E, F, clipTop) {
  for (let i = 0; i < n; i++) {
    const p = pool[i];
    if (p.d > 0) continue;
    shape(p, SH);
    if (SH.a <= 0.01 || SH.s <= 0.5) continue;
    if (clipTop !== undefined && clipTop !== null && p.y - SH.s < clipTop) continue;
    ctx.globalAlpha = SH.a > 1 ? 1 : SH.a;
    let x = p.x, y = p.y;
    if (p.wa) x += Math.sin(p.t * p.wf * 6.283 + p.ph) * p.wa;
    const w = SH.s * 2;
    if (p.col) { // 描边圆环：外圈柔光 + 主色 + 内侧白色高光，三笔都是细线
      ctx.setTransform(A, 0, 0, A, E + A * x, F + A * y);
      const rx = SH.s, ry = SH.s * p.asp, lw = p.lw * (1 - 0.5 * p.t / p.life);
      ctx.strokeStyle = p.col;
      ctx.globalAlpha = SH.a * 0.25; ctx.lineWidth = lw * 2.4; ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, 6.2832); ctx.stroke();
      ctx.globalAlpha = SH.a; ctx.lineWidth = lw; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = lw * 0.38;
      ctx.beginPath(); ctx.ellipse(0, 0, rx - lw * 0.3, ry - lw * 0.3 * p.asp, 0, 0, 6.2832); ctx.stroke();
      continue;
    }
    if (p.k === K.STREAK) { // 拖尾：贴图顺着速度方向拉长
      const sp = Math.hypot(p.vx, p.vy), ang = Math.atan2(p.vy, p.vx), c = Math.cos(ang), s = Math.sin(ang);
      const len = w * (1 + sp / 160);
      ctx.setTransform(A * c, A * s, -A * s, A * c, E + A * x, F + A * y);
      ctx.drawImage(p.tex, -len * 0.75, -w / 2, len, w);
    } else if (p.rot) {
      const c = Math.cos(p.rot), s = Math.sin(p.rot);
      ctx.setTransform(A * c, A * s, -A * s, A * c, E + A * x, F + A * y);
      ctx.drawImage(p.tex, -w / 2, -w * p.asp / 2, w, w * p.asp);
    } else {
      ctx.setTransform(A, 0, 0, A, E + A * x, F + A * y);
      ctx.drawImage(p.tex, -w / 2, -w * p.asp / 2, w, w * p.asp);
    }
  }
}
// clipTop：这条线以上（计时条、分数栏）不画特效
export function drawVfx(ctx, clipTop) {
  if (!n) return;
  const m = ctx.getTransform(), A = m.a, E = m.e, F = m.f; // 场景变换只有等比缩放 + 平移
  ctx.save();
  drawPass(ctx, A, E, F, clipTop); // 背景很亮，全部用普通混合（叠加混合会发白）
  ctx.restore();
}
// 20 连击的全屏边缘柔光脉冲：在 UI 之前画，UI 盖在上面
export function drawEdgePulse(ctx, view) {
  if (edge <= 0) return;
  const k = 1 - edge / edgeLife;
  ctx.save();
  ctx.globalAlpha = Math.sin(Math.PI * k);
  ctx.drawImage(textures().edge, view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  ctx.restore();
}
// 测试用：当前粒子快照
export function _vfxDebug() {
  const list = [];
  for (let i = 0; i < n; i++) { const p = pool[i]; list.push({ kind: KIND_NAME[p.k], waiting: p.d > 0, ox: p.ox, oy: p.oy, x: p.x, y: p.y, t: p.t }); }
  return { n: n, cap: POOL, stats: Object.assign({}, vfxStats), edge: edge, list: list };
}
