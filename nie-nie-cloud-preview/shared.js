// 捏捏云朵 V1.0：共享状态、存档、材质、云朵形变、画法、音效振动。原创代码与美术。
import { SPRITE_COTTON, SPRITE_MARSHMALLOW, SPRITE_JELLY, SPRITE_GOLD } from './sprites.js';
import { squashArt } from './squash.js';
export const W = 720, H = 1560, CX = 360; // 内容区真居中（2026-12-24 淇哥要求改居中）

export const MATERIALS = {
  cotton:     { name: '棉花云',   body: '#ffffff', shade: '#dcefff', cheek: 'rgba(255,150,170,0.75)', particle: '255,255,255', stiff: 270, damp: 18, deform: 1.0,   goldBody: '#ffd94d', goldShade: '#f2b705' },
  marshmallow:{ name: '棉花糖云', body: '#ffe3ee', shade: '#ffc2d9', cheek: 'rgba(255,110,160,0.8)',  particle: '255,160,200', stiff: 144, damp: 14.4, deform: 1.25, goldBody: '#ffd94d', goldShade: '#f2b705' },
  jelly:      { name: '果冻云',   body: '#d9f4ff', shade: '#a8e2ff', cheek: 'rgba(120,190,255,0.8)',  particle: '140,210,255', stiff: 400, damp: 14, deform: 0.9,   goldBody: '#ffd94d', goldShade: '#f2b705' }
};

// ---------- 存档（损坏可恢复，旧版 cloud-best 自动迁移） ----------
const KEY = 'nie-cloud-v1';
export function parseStore(raw, legacyBest) {
  const d = { best: 0, total: 0, rounds: 0, sound: true, vibrate: true, material: 'cotton', titles: [] };
  try {
    const o = JSON.parse(raw || '{}');
    if (o && typeof o === 'object') {
      for (const k of ['best', 'total', 'rounds']) if (Number.isFinite(o[k]) && o[k] >= 0) d[k] = Math.floor(o[k]);
      if (typeof o.sound === 'boolean') d.sound = o.sound;
      if (typeof o.vibrate === 'boolean') d.vibrate = o.vibrate;
      if (MATERIALS[o.material]) d.material = o.material;
      if (Array.isArray(o.titles)) d.titles = o.titles.filter(function (t) { return typeof t === 'string'; }).slice(0, 20);
    }
  } catch (e) { /* 损坏用默认值 */ }
  const lb = Number(legacyBest) || 0;
  if (lb > d.best) d.best = lb;
  return d;
}
// lowFx：帧率持续偏低时自动降低特效；dprCap：画布像素比上限（2 → 1.5 → 1 逐档降）；view：屏幕可见范围（设计坐标）
export const game = { squishes: 0, store: null, lowFx: false, dprCap: 2, tier: 0, tierLog: [], view: { x0: 0, y0: 0, x1: W, y1: H } };
try { game.store = parseStore(localStorage.getItem(KEY), localStorage.getItem('cloud-best')); }
catch (e) { game.store = parseStore(null, 0); }
let saveTimer = 0;
export function saveStore(now) {
  const write = function () { try { localStorage.setItem(KEY, JSON.stringify(game.store)); } catch (e) {} };
  if (now) { write(); return; }
  if (saveTimer) return;
  saveTimer = setTimeout(function () { saveTimer = 0; write(); }, 800);
}
export function saveBest(score) {
  if (score > game.store.best) { game.store.best = score; saveStore(true); return true; }
  return false;
}

// ---------- 音效（离线 MP3，池化防堆积，可关） ----------
const pools = {}, lastPlay = {};
import { SOUNDS } from './sounds.js';
function soundSrc(name) { return SOUNDS[name]; } // Pages 版内嵌音效
export function playSound(name) {
  if (!game.store.sound) return;
  const now = Date.now();
  if (lastPlay[name] && now - lastPlay[name] < 45) return;
  lastPlay[name] = now;
  try {
    if (!pools[name]) pools[name] = { list: [], i: 0 };
    const pool = pools[name];
    let a = pool.list[pool.i % 4];
    if (!a) { a = new Audio(soundSrc(name)); a.volume = 0.9; pool.list[pool.i % 4] = a; }
    pool.i++;
    a.currentTime = 0;
    const p = a.play();
    if (p && p.catch) p.catch(function () {});
  } catch (e) {}
}
export function vibrate(kind) {
  if (!game.store.vibrate) return;
  try {
    if (typeof dy !== 'undefined' && dy.vibrateShort) { dy.vibrateShort({}); return; }
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(kind === 'gold' ? [25, 40, 25] : kind === 'combo' ? 30 : 12);
    }
  } catch (e) {}
}

// ---------- 云朵轮廓与局部形变 ----------
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
const N = 36, UNIT = [];
for (let i = 0; i < N; i++) {
  const a = (i / N) * Math.PI * 2;
  let r = 0.80
    + 0.26 * Math.exp(-Math.pow(angDiff(a, -Math.PI / 2), 2) / 0.50)
    + 0.16 * Math.exp(-Math.pow(angDiff(a, -Math.PI / 2 - 1.15), 2) / 0.36)
    + 0.16 * Math.exp(-Math.pow(angDiff(a, -Math.PI / 2 + 1.15), 2) / 0.36)
    + 0.08 * Math.exp(-Math.pow(angDiff(a, Math.PI / 2), 2) / 0.8);
  let x = Math.cos(a) * r * 1.05, y = Math.sin(a) * r * 0.86;
  if (y > 0.42) y = 0.42 + (y - 0.42) * 0.45;
  UNIT.push({ a: a, x: x, y: y });
}
export function createCloudState(material) {
  return { material: material || 'cotton', dents: [], squash: 0, squashVel: 0, hold: null, expr: 0,
    flat: 0, flatVel: 0, idle: 9, maxed: 0, popping: 0, popEvt: false, sqA: 0 };
}
// 越捏越扁：flat 0（原样）→ 1（最扁，高度约剩一半、横向摊开）。每点一下加 amt；
// 停手 FLAT_WAIT 秒后像果冻一样慢慢鼓回来（1～2 秒，最后轻晃）；压到最扁时淡入压扁图，停 FLAT_HOLD 秒后“噗”地弹回原形。
const FLAT_WAIT = 0.5, FLAT_HOLD = 0.7;
export function flattenCloud(st, amt) {
  if (st.maxed > 0 || st.popping > 0) return false; // 最扁停留和弹回途中不再加
  st.flat = Math.min(1, Math.max(0, st.flat) + amt); st.flatVel = 0; st.idle = 0;
  if (st.flat >= 1) { st.maxed = FLAT_HOLD; return true; }
  return false;
}
// 挑战页：被点中的云直接压到某个程度（连击越高越扁，≥1 时显示压扁图），它随后就消失，不走弹回
export function setFlat(st, v) { st.flat = Math.min(1, v); st.flatVel = 0; st.idle = 0; if (v >= 1) st.maxed = 9; }
function updateFlat(st, dt) {
  st.idle += dt;
  const showArt = st.maxed > 0;
  if (st.maxed > 0) {
    st.maxed -= dt;
    if (st.maxed <= 0) { st.maxed = 0; st.popping = 0.9; st.popEvt = true; st.flatVel = -2; } // 噗：弹回
  } else if (st.popping > 0 || st.idle > FLAT_WAIT) {
    const K = st.popping > 0 ? 70 : 10, D = st.popping > 0 ? 6.5 : 3.9; // 弹回快而弹；平时慢慢鼓回，阻尼比约 0.6
    st.flatVel += (-st.flat * K - st.flatVel * D) * dt;
    st.flat += st.flatVel * dt;
    st.flat = Math.max(-0.22, st.flat);
    if (st.popping > 0) st.popping = Math.max(0, st.popping - dt);
    if (Math.abs(st.flat) < 0.002 && Math.abs(st.flatVel) < 0.01) { st.flat = 0; st.flatVel = 0; }
  }
  st.sqA = showArt ? Math.min(1, st.sqA + dt / 0.15) : Math.max(0, st.sqA - dt / 0.12);
}
// 弹簧参数（阻尼比 ζ = damp / (2√stiff)）：棉花云 ζ≈0.55 过冲约 13%；棉花糖云更深更慢；果冻云 ζ≈0.35 更弹、有果冻晃动。
// 按压分两段：同一帧先凹下 40%（即时反馈），再用 PRESS 秒按到峰值，之后交给弹簧回弹。
const PRESS = 0.07;
export function pokeCloud(st, angle, strength) {
  const m = MATERIALS[st.material] || MATERIALS.cotton;
  const amp = Math.min(0.48, 0.37 * (strength || 1) * m.deform);
  let best = null;
  for (const d of st.dents) if (Math.abs(angDiff(d.a, angle)) < 0.5) { best = d; break; }
  if (best) { best.peak = Math.min(0.5, Math.max(best.amp, 0) + amp * 0.7); best.press = PRESS; best.a = angle; best.amp = Math.max(best.amp, best.peak * 0.4); best.vel = 0; }
  else if (st.dents.length < 6) st.dents.push({ a: angle, amp: amp * 0.4, vel: 0, peak: amp, press: PRESS });
  st.squashVel += 2.6 * (strength || 1);
  st.expr = 1;
}
export function holdCloud(st, angle) { st.hold = angle; }
export function releaseCloud(st) { st.hold = null; }
export function updateCloud(st, dt) {
  const m = MATERIALS[st.material] || MATERIALS.cotton;
  for (let i = st.dents.length - 1; i >= 0; i--) {
    const d = st.dents[i];
    if (d.press > 0) { // 按下阶段：快速逼近峰值
      d.press -= dt;
      d.amp += (d.peak - d.amp) * Math.min(1, dt * 30);
      d.vel = 0;
      continue;
    }
    const target = (st.hold !== null && Math.abs(angDiff(d.a, st.hold)) < 0.6) ? 0.16 * m.deform : 0;
    d.vel += ((target - d.amp) * m.stiff - d.vel * m.damp) * dt;
    d.amp += d.vel * dt;
    if (target === 0 && Math.abs(d.amp) < 0.004 && Math.abs(d.vel) < 0.02) st.dents.splice(i, 1);
  }
  if (st.hold !== null && !st.dents.some(function (d) { return Math.abs(angDiff(d.a, st.hold)) < 0.6; })) {
    st.dents.push({ a: st.hold, amp: 0.05, vel: 0 });
  }
  st.squashVel += (-st.squash * m.stiff - st.squashVel * (m.damp + 2)) * dt;
  st.squash += st.squashVel * dt;
  st.squash = Math.max(-0.35, Math.min(0.6, st.squash));
  if (st.expr > 0) st.expr = Math.max(0, st.expr - dt * 2.2);
  updateFlat(st, dt);
}
export function cloudOutline(st, x, y, r) {
  const sx = 1 + st.squash * 0.16, sy = 1 - st.squash * 0.20;
  const pts = [];
  for (const u of UNIT) {
    let inward = 0;
    for (const d of st.dents) {
      const dd = angDiff(u.a, d.a);
      inward += d.amp * Math.exp(-(dd * dd) / 0.45);
    }
    inward = Math.min(0.55, inward);
    const k = 1 - inward;
    pts.push({ x: x + u.x * r * sx * k, y: y + u.y * r * sy * k });
  }
  return pts;
}

// ---------- 精灵云（Premium 3D Plush 生图 + 网格变形） ----------
const SPRITES = {};
try {
  const srcs = { cotton: SPRITE_COTTON, marshmallow: SPRITE_MARSHMALLOW, jelly: SPRITE_JELLY, gold: SPRITE_GOLD };
  for (const k in srcs) { const im = new Image(); im.src = srcs[k]; SPRITES[k] = im; }
} catch (e) {}
export function spriteReady(key) { const im = SPRITES[key]; return !!(im && im.complete && im.naturalWidth > 0); }
// 顶点位移场：凹陷按角度高斯衰减、半径 rho^2.2 衰减、总位移 cap，防纹理翻折
export function warpPoint(st, u, v) {
  const sx = 1 + st.squash * 0.14, sy = 1 - st.squash * 0.18;
  let x = u * sx, y = v * sy;
  const rho = Math.min(1, Math.hypot(u, v / 0.72));
  const ang = Math.atan2(v / 0.72, u);
  let inward = 0;
  for (const d of st.dents) { const dd = angDiff(ang, d.a); inward += d.amp * Math.exp(-(dd * dd) / 0.45); }
  inward = Math.min(0.22, inward * 0.55) * Math.pow(rho, 2.2);
  x -= Math.cos(ang) * inward; y -= Math.sin(ang) * inward * 0.72;
  if (st.material === 'jelly') y += Math.sin(u * 5 + st.squash * 9) * 0.012 * Math.abs(st.squash) * 4; // 果冻波纹
  return { x: x, y: y };
}
// 源三角 s0,s1,s2（贴图像素）→ 目标三角 d0,d1,d2 的仿射：M = V·U⁻¹，U、V 为以 s2/d2 为原点的两条边
function tri(ctx, img, s0, s1, s2, d0, d1, d2) {
  const ux0 = s0.x - s2.x, uy0 = s0.y - s2.y, ux1 = s1.x - s2.x, uy1 = s1.y - s2.y;
  const vx0 = d0.x - d2.x, vy0 = d0.y - d2.y, vx1 = d1.x - d2.x, vy1 = d1.y - d2.y;
  const det = ux0 * uy1 - ux1 * uy0;
  if (!det) return;
  const a = (vx0 * uy1 - vx1 * uy0) / det, c = (vx1 * ux0 - vx0 * ux1) / det;
  const b = (vy0 * uy1 - vy1 * uy0) / det, d = (vy1 * ux0 - vy0 * ux1) / det;
  const e = d2.x - a * s2.x - c * s2.y, f = d2.y - b * s2.x - d * s2.y;
  const gx = (d0.x + d1.x + d2.x) / 3, gy = (d0.y + d1.y + d2.y) / 3;
  const pts = [d0, d1, d2].map(function (q) { return { x: gx + (q.x - gx) * 1.03, y: gy + (q.y - gy) * 1.03 }; }); // 略外扩，盖住三角接缝
  const bx = Math.floor(Math.min(pts[0].x, pts[1].x, pts[2].x)) - 1, by = Math.floor(Math.min(pts[0].y, pts[1].y, pts[2].y)) - 1;
  const bw = Math.ceil(Math.max(pts[0].x, pts[1].x, pts[2].x)) - bx + 2, bh = Math.ceil(Math.max(pts[0].y, pts[1].y, pts[2].y)) - by + 2;
  if (bw <= 0 || bh <= 0) return;
  if (!tri._c) { tri._c = document.createElement('canvas'); tri._g = tri._c.getContext('2d'); }
  const oc = tri._c, og = tri._g;
  if (oc.width < bw) oc.width = bw;
  if (oc.height < bh) oc.height = bh;
  og.setTransform(1, 0, 0, 1, 0, 0); og.globalCompositeOperation = 'source-over'; og.clearRect(0, 0, bw, bh);
  og.transform(a, b, c, d, e - bx, f - by);
  const x0 = Math.max(0, Math.floor(Math.min(s0.x, s1.x, s2.x)) - 2), y0 = Math.max(0, Math.floor(Math.min(s0.y, s1.y, s2.y)) - 2);
  const x1 = Math.min(img.naturalWidth, Math.ceil(Math.max(s0.x, s1.x, s2.x)) + 2), y1 = Math.min(img.naturalHeight, Math.ceil(Math.max(s0.y, s1.y, s2.y)) + 2);
  if (x1 > x0 && y1 > y0) og.drawImage(img, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
  og.setTransform(1, 0, 0, 1, 0, 0); og.globalCompositeOperation = 'destination-in';
  og.beginPath(); og.moveTo(pts[0].x - bx, pts[0].y - by); og.lineTo(pts[1].x - bx, pts[1].y - by); og.lineTo(pts[2].x - bx, pts[2].y - by); og.closePath(); og.fill();
  ctx.drawImage(oc, 0, 0, bw, bh, bx, by, bw, bh);
}
// 精灵图里云朵本体占的框（0～1 的比例，去掉透明留白），压扁时以本体底边为支点、和压扁图对齐用
const BOXES = {};
function spriteBox(key, img) {
  if (BOXES[key]) return BOXES[key];
  let box = { cx: 0.5, by: 0.97, cw: 0.9, ch: 0.8 };
  try {
    const n = 128, c = document.createElement('canvas'); c.width = n; c.height = n;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data;
    let l = n, t = n, rr = -1, b = -1;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (d[(y * n + x) * 4 + 3] > 60) { if (x < l) l = x; if (x > rr) rr = x; if (y < t) t = y; if (y > b) b = y; }
    if (rr > l && b > t) box = { cx: (l + rr + 1) / 2 / n, by: (b + 1) / n, cw: (rr - l + 1) / n, ch: (b - t + 1) / n };
  } catch (e) {}
  BOXES[key] = box;
  return box;
}
const FLAT_X = 1.3, ART_Y = 0.8; // 最扁时横向 1.3 倍；压扁图再纵向压 0.8，和压扁到底的原图接得上
export function drawCloud(ctx, st, x, y, r, gold, blink, happy) {
  const key = gold ? 'gold' : st.material;
  const f = st.flat || 0;
  if (!spriteReady(key)) {
    const fsx0 = 1 + f * 0.30, fsy0 = 1 - f * 0.44, by0 = y + r * 0.6;
    ctx.save(); ctx.translate(x, by0); ctx.scale(fsx0, fsy0); ctx.translate(-x, -by0);
    drawCloudVector(ctx, st, x, y, r, gold, blink, happy); ctx.restore(); return;
  }
  const img = SPRITES[key];
  const w = r * 2.05, h = w * img.naturalHeight / img.naturalWidth;
  // 越捏越扁：以云朵本体底边为支点，横向摊开、纵向压低；最扁时的高度按压扁图算，切图时不跳；鼓回过冲时略高略窄
  const box = spriteBox(key, img), sq = gold ? null : squashArt(st.material);
  const ax = x + (box.cx - 0.5) * w, ay = y + (box.by - 0.5) * h;
  const fyMax = sq ? Math.max(0.55, Math.min(0.85, FLAT_X * (sq.h / sq.w) * ART_Y * (box.cw * w) / (box.ch * h))) : 0.56;
  const fsx = 1 + f * (FLAT_X - 1), fsy = 1 - f * (1 - fyMax);
  ctx.save();
  ctx.fillStyle = 'rgba(60,110,160,0.18)';
  ctx.beginPath(); ctx.ellipse(x, y + h * 0.46, w * 0.34 * (1 + st.squash * 0.2) * fsx, r * 0.13, 0, 0, Math.PI * 2); ctx.fill();
  if (sq && st.sqA > 0) { // 压扁图：和压扁后的云同宽、底边对齐，按 sqA 淡入，原图同时淡出
    const aw = box.cw * w * fsx * (1 + st.squash * 0.14), ah = aw * sq.h / sq.w * ART_Y * (1 - st.squash * 0.18);
    ctx.save();
    ctx.globalAlpha *= st.sqA;
    ctx.drawImage(sq.canvas, ax - aw / 2, ay - ah, aw, ah);
    ctx.restore();
    if (st.sqA >= 1) { ctx.restore(); return; }
    ctx.globalAlpha *= 1 - st.sqA;
  }
  if (f !== 0) { ctx.translate(ax, ay); ctx.scale(fsx, fsy); ctx.translate(-ax, -ay); }
  const active = st.dents.length > 0 || Math.abs(st.squash) > 0.02;
  if (!active || game.lowFx) {
    const sx = 1 + st.squash * 0.14, sy = 1 - st.squash * 0.18;
    ctx.drawImage(img, x - w * sx / 2, y - h * sy / 2, w * sx, h * sy);
  } else {
    const GX = r > 140 ? 8 : 6, GY = r > 140 ? 6 : 5, pts = [];
    const sx = 1 + st.squash * 0.14, sy = 1 - st.squash * 0.18, hy = h / 1.44;
    const iw = img.naturalWidth, ih = img.naturalHeight;
    for (let j = 0; j <= GY; j++) { pts.push([]); for (let i = 0; i <= GX; i++) {
      const u = i / GX * 2 - 1, v = (j / GY * 2 - 1) * 0.72;
      const wp = warpPoint(st, u, v);
      const px = x + wp.x * w / 2, py = y + wp.y * hy;
      // off：这个顶点偏离“整体压扁”位置的距离；格子四角都几乎不偏，就不用逐三角裁剪
      pts[j].push({ x: px, y: py, off: Math.abs(px - (x + u * sx * w / 2)) + Math.abs(py - (y + v * sy * hy)) });
    } }
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      const p00 = pts[j][i], p10 = pts[j][i + 1], p01 = pts[j + 1][i], p11 = pts[j + 1][i + 1];
      const s00 = { x: i / GX * iw, y: j / GY * ih };
      const s10 = { x: (i + 1) / GX * iw, y: s00.y };
      const s01 = { x: s00.x, y: (j + 1) / GY * ih };
      const s11 = { x: s10.x, y: s01.y };
      if (p00.off < 0.8 && p10.off < 0.8 && p01.off < 0.8 && p11.off < 0.8) { // 快速路径：整格一次画完，外扩 0.5 盖接缝
        ctx.drawImage(img, s00.x, s00.y, s10.x - s00.x, s01.y - s00.y, p00.x - 0.5, p00.y - 0.5, p11.x - p00.x + 1, p11.y - p00.y + 1);
        continue;
      }
      tri(ctx, img, s00, s10, s01, p00, p10, p01);
      tri(ctx, img, s10, s11, s01, p10, p11, p01);
    }
  }
  ctx.restore();
}
function drawCloudVector(ctx, st, x, y, r, gold, blink, happy) {
  const m = MATERIALS[st.material] || MATERIALS.cotton;
  const pts = cloudOutline(st, x, y, r);
  ctx.save();
  const grad = ctx.createLinearGradient(x, y - r, x, y + r * 0.6);
  grad.addColorStop(0, gold ? m.goldBody : m.body);
  grad.addColorStop(1, gold ? m.goldShade : m.shade);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo((pts[N - 1].x + pts[0].x) / 2, (pts[N - 1].y + pts[0].y) / 2);
  for (let i = 0; i < N; i++) {
    const p = pts[i], q = pts[(i + 1) % N];
    ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
  }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(x - r * 0.34, y - r * 0.42, r * 0.30, r * 0.16, -0.5, 0, Math.PI * 2); ctx.fill();
  const fy = y - r * 0.02 + st.squash * r * 0.06, ex = r * 0.30, ey = fy - r * 0.08;
  ctx.fillStyle = '#33506b'; ctx.strokeStyle = '#33506b';
  ctx.lineWidth = Math.max(3, r * 0.045); ctx.lineCap = 'round';
  if (blink) {
    ctx.beginPath();
    ctx.moveTo(x - ex - r * 0.09, ey); ctx.lineTo(x - ex + r * 0.09, ey);
    ctx.moveTo(x + ex - r * 0.09, ey); ctx.lineTo(x + ex + r * 0.09, ey); ctx.stroke();
  } else if (happy) {
    ctx.beginPath();
    ctx.arc(x - ex, ey + r * 0.05, r * 0.10, Math.PI * 1.1, Math.PI * 1.9);
    ctx.arc(x + ex, ey + r * 0.05, r * 0.10, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(x - ex, ey, r * 0.075, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + ex, ey, r * 0.075, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x - ex + r * 0.025, ey - r * 0.025, r * 0.025, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + ex + r * 0.025, ey - r * 0.025, r * 0.025, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#33506b';
  ctx.beginPath();
  if (st.expr > 0.45) ctx.arc(x, fy + r * 0.20, r * 0.11, 0, Math.PI * 2);
  else if (happy) ctx.arc(x, fy + r * 0.10, r * 0.20, Math.PI * 0.1, Math.PI * 0.9);
  else ctx.arc(x, fy + r * 0.12, r * 0.17, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  ctx.fillStyle = gold ? 'rgba(255,140,60,0.7)' : m.cheek;
  ctx.beginPath(); ctx.ellipse(x - r * 0.54, fy + r * 0.14, r * 0.14, r * 0.08, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x + r * 0.54, fy + r * 0.14, r * 0.14, r * 0.08, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// ---------- 背景 ----------
// 静态部分（渐变、太阳、山坡）按当前缩放画一次缓存，每帧只贴图，省掉整屏渐变填充。
// 缓存比设计区左右各宽 SKY_PAD，屏幕比设计区宽时两侧也是天空，不会露出色带。
const SKY_PAD = 240;
let skyCache = null, skyScale = 0;
function skyBase(s) {
  if (skyCache && skyScale === s) return skyCache;
  const c = document.createElement('canvas');
  c.width = Math.ceil((W + SKY_PAD * 2) * s); c.height = Math.ceil(H * s);
  const g2 = c.getContext('2d');
  g2.scale(s, s);
  g2.translate(SKY_PAD, 0);
  const g = g2.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#a8ddff'); g.addColorStop(0.55, '#cdefff'); g.addColorStop(1, '#eaf9ff');
  g2.fillStyle = g; g2.fillRect(-SKY_PAD, 0, W + SKY_PAD * 2, H);
  g2.fillStyle = 'rgba(255,243,176,0.5)';
  g2.beginPath(); g2.arc(120, 170, 105, 0, Math.PI * 2); g2.fill();
  g2.fillStyle = '#fff3b0';
  g2.beginPath(); g2.arc(120, 170, 66, 0, Math.PI * 2); g2.fill();
  g2.fillStyle = '#8fd0a8';
  g2.beginPath(); g2.ellipse(90, H + 70, 430, 200, 0, 0, Math.PI * 2); g2.fill();
  g2.fillStyle = '#74c292';
  g2.beginPath(); g2.ellipse(640, H + 90, 430, 220, 0, 0, Math.PI * 2); g2.fill();
  skyCache = c; skyScale = s;
  return c;
}
export function drawSky(ctx, t) {
  const s = ctx.getTransform ? Math.round(ctx.getTransform().a * 100) / 100 : 1;
  const v = game.view;
  if (v && (v.x0 < -SKY_PAD || v.x1 > W + SKY_PAD)) { // 超宽屏：缓存外面补同色竖向渐变（纯色填充），不拉伸太阳和山坡
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#a8ddff'); g.addColorStop(0.55, '#cdefff'); g.addColorStop(1, '#eaf9ff');
    ctx.fillStyle = g; ctx.fillRect(v.x0, 0, v.x1 - v.x0, H);
  }
  ctx.drawImage(skyBase(s || 1), -SKY_PAD, 0, W + SKY_PAD * 2, H);
  if (game.lowFx) return; // 低性能模式：只保留静态天空
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 14; i++) {
    const sx = (i * 173) % 640 + 30, sy = (i * 211) % 700 + 90;
    ctx.globalAlpha = 0.25 + 0.2 * Math.sin(t * 1.6 + i * 1.7);
    ctx.beginPath(); ctx.arc(sx, sy, 3.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 210 + t * (10 + i * 4)) % 920) - 110, cy = 280 + i * 240;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 92, 30, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 56, cy + 9, 60, 24, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const bt = (t % 17) / 17;
  if (bt < 0.35) {
    const bx = -60 + bt / 0.35 * 780, by = 330 + Math.sin(t * 3) * 14, flap = Math.sin(t * 14) * 10;
    ctx.strokeStyle = 'rgba(70,110,150,0.75)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx - 24, by + flap); ctx.quadraticCurveTo(bx - 8, by - 8, bx, by);
    ctx.quadraticCurveTo(bx + 8, by - 8, bx + 24, by + flap); ctx.stroke();
  }
}

// ---------- UI / 粒子 ----------
export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
export function drawButton(ctx, b, label, color) {
  ctx.fillStyle = 'rgba(29,78,121,0.16)';
  roundRect(ctx, b.x, b.y + 7, b.w, b.h, b.h / 2); ctx.fill();
  ctx.fillStyle = color || '#ff7d9c';
  roundRect(ctx, b.x, b.y, b.w, b.h, b.h / 2); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2 + 2);
}
// 文字描一圈柔白边：背景换成场景图后，深蓝字在粉色、绿色区域也看得清
export function haloText(ctx, text, x, y, lw) {
  ctx.lineJoin = 'round'; ctx.lineWidth = lw || 10; ctx.strokeStyle = 'rgba(255,255,255,0.82)';
  ctx.strokeText(text, x, y); ctx.fillText(text, x, y);
}
export function inRect(p, b) { return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h; }
// 点击粒子特效见 vfx.js（粒子池 + 材质特效），这里不再画普通圆点
export function drawRainbow(ctx, x, y, r, alpha) {
  const cols = ['#ff8fa3', '#ffb35c', '#ffe066', '#8fd694', '#6fc3ff', '#b39dff'];
  ctx.save(); ctx.globalAlpha = alpha; ctx.lineWidth = 13;
  for (let i = 0; i < cols.length; i++) {
    ctx.strokeStyle = cols[i];
    ctx.beginPath(); ctx.arc(x, y, r - i * 14, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
  }
  ctx.restore();
}
export const toggleBtns = {
  sound: { x: 36, y: 120, w: 92, h: 92 },
  vibrate: { x: 144, y: 120, w: 92, h: 92 }
};
// dx：整体右移（网页版挑战页左上角留给返回键）
export function drawToggles(ctx, dx) {
  const items = [['sound', '♪', game.store.sound], ['vibrate', '≋', game.store.vibrate]];
  for (const it of items) {
    const b0 = toggleBtns[it[0]], b = dx ? { x: b0.x + dx, y: b0.y, w: b0.w, h: b0.h } : b0;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    roundRect(ctx, b.x, b.y, b.w, b.h, 28); ctx.fill();
    ctx.fillStyle = it[2] ? '#1d4e79' : '#b9c9d6';
    ctx.font = 'bold 46px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(it[1], b.x + b.w / 2, b.y + b.h / 2 + 2);
    if (!it[2]) {
      ctx.strokeStyle = '#ff5d73'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(b.x + 18, b.y + b.h - 18); ctx.lineTo(b.x + b.w - 18, b.y + 18); ctx.stroke();
    }
  }
}
export function hitToggle(p, dx) {
  if (dx) p = { x: p.x - dx, y: p.y };
  if (inRect(p, toggleBtns.sound)) { game.store.sound = !game.store.sound; saveStore(true); return 'sound'; }
  if (inRect(p, toggleBtns.vibrate)) { game.store.vibrate = !game.store.vibrate; saveStore(true); if (game.store.vibrate) vibrate('combo'); return 'vibrate'; }
  return null;
}
export const materialBtns = ['cotton', 'marshmallow', 'jelly'].map(function (k, i) {
  return { key: k, x: CX - 176 + i * 124, y: 1300, w: 108, h: 92 };
});
export function drawMaterials(ctx) {
  for (const b of materialBtns) {
    const m = MATERIALS[b.key], on = game.store.material === b.key;
    ctx.fillStyle = on ? '#1d4e79' : 'rgba(255,255,255,0.85)';
    roundRect(ctx, b.x, b.y, b.w, b.h, 28); ctx.fill();
    if (spriteReady(b.key)) ctx.drawImage(SPRITES[b.key], b.x + 14, b.y + 2, b.w - 28, 52);
    else { ctx.fillStyle = m.body; ctx.beginPath(); ctx.ellipse(b.x + b.w / 2, b.y + 34, 30, 19, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = on ? '#ffffff' : '#33688f';
    ctx.font = 'bold 27px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(m.name, b.x + b.w / 2, b.y + 70);
  }
}
export function hitMaterial(p) {
  for (const b of materialBtns) if (inRect(p, b)) {
    game.store.material = b.key; saveStore(true); return b.key;
  }
  return null;
}
export function titleFor(s) {
  if (s.score >= 55) return { title: '传说级捏云大师', copy: '云朵已经开始害怕你了！' };
  if (s.maxCombo >= 20) return { title: '连击小天才', copy: '手指快得像在弹钢琴。' };
  if (s.score >= 40) return { title: '云朵终结者', copy: '你的手指今天表现得相当出色。' };
  if (s.gold >= 5) return { title: '淘金捏云师', copy: '金云朵一朵都没逃掉。' };
  if (s.score >= 28) return { title: '超级软乎乎', copy: '今天的烦恼已经被你捏走了一部分。' };
  if (s.score >= 18) return { title: '云朵爱好者', copy: '捏一捏，心情好一点。' };
  if (s.score >= 8) return { title: '初级捏云师', copy: '云朵说：再用力一点点。' };
  return { title: '云朵新朋友', copy: '没关系，云朵还在等你。' };
}
