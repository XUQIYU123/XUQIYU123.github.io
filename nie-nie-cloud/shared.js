// 捏捏云朵：共享状态、画法、音效。原创代码与美术。
export const W = 720, H = 1560;
export const game = { squishes: 0, best: 0 };
try { game.best = Number(localStorage.getItem('cloud-best') || 0) || 0; } catch (e) {}
export function saveBest(score) {
  if (score > game.best) {
    game.best = score;
    try { localStorage.setItem('cloud-best', String(score)); } catch (e) {}
    return true;
  }
  return false;
}
import { SOUNDS } from './sounds.js';
const sounds = {};
export function playSound(name) {
  try {
    if (!sounds[name]) { sounds[name] = new Audio(SOUNDS[name]); }
    const a = sounds[name];
    a.currentTime = 0;
    const p = a.play();
    if (p && p.catch) p.catch(function () {});
  } catch (e) {}
}
export function vibrate() {
  try {
    if (typeof dy !== 'undefined' && dy.vibrateShort) dy.vibrateShort({});
    else if (navigator.vibrate) navigator.vibrate(15);
  } catch (e) {}
}
// 云朵：squish 0..1 压扁程度，gold 金色
export function drawCloud(ctx, x, y, r, squish, gold, blink) {
  const sx = 1 + squish * 0.35, sy = 1 - squish * 0.38;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, sy);
  ctx.fillStyle = gold ? '#ffd94d' : '#ffffff';
  ctx.beginPath();
  ctx.arc(-r * 0.62, r * 0.18, r * 0.52, 0, Math.PI * 2);
  ctx.arc(0, -r * 0.22, r * 0.72, 0, Math.PI * 2);
  ctx.arc(r * 0.62, r * 0.18, r * 0.52, 0, Math.PI * 2);
  ctx.arc(0, r * 0.28, r * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = gold ? '#f2b705' : '#dcefff';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.52, r * 0.95, r * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  // 脸
  ctx.fillStyle = '#33506b';
  const ey = -r * 0.05, ex = r * 0.3;
  if (blink) {
    ctx.fillRect(-ex - r * 0.09, ey, r * 0.18, r * 0.045);
    ctx.fillRect(ex - r * 0.09, ey, r * 0.18, r * 0.045);
  } else {
    ctx.beginPath(); ctx.arc(-ex, ey, r * 0.075, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(ex, ey, r * 0.075, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#33506b';
  ctx.lineWidth = Math.max(3, r * 0.045);
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (squish > 0.4) ctx.arc(0, r * 0.22, r * 0.13, 0, Math.PI * 2);
  else ctx.arc(0, r * 0.1, r * 0.18, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,150,170,0.75)';
  ctx.beginPath(); ctx.ellipse(-r * 0.52, r * 0.16, r * 0.14, r * 0.08, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(r * 0.52, r * 0.16, r * 0.14, r * 0.08, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
export function drawSky(ctx, t) {
  ctx.fillStyle = '#bfe8ff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#a5dcff';
  ctx.beginPath(); ctx.arc(640, 150, 150, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath(); ctx.arc(640, 150, 78, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 190 + t * (12 + i * 4)) % 900) - 90;
    const cy = 240 + i * 250;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 90, 30, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 55, cy + 8, 60, 24, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#8fd0a8';
  ctx.beginPath(); ctx.ellipse(120, H + 60, 420, 190, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#74c292';
  ctx.beginPath(); ctx.ellipse(620, H + 80, 420, 210, 0, 0, Math.PI * 2); ctx.fill();
}
export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
export function drawButton(ctx, b, label, color) {
  ctx.fillStyle = color || '#ff7d9c';
  roundRect(ctx, b.x, b.y, b.w, b.h, b.h / 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2 + 2);
}
export function inRect(p, b) { return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h; }
export function makeParticles(list, x, y, gold) {
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 260;
    list.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, life: 0.7, r: 6 + Math.random() * 10, gold: gold });
  }
}
export function tickParticles(list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt;
    if (p.life <= 0) list.splice(i, 1);
  }
}
export function drawParticles(ctx, list) {
  for (const p of list) {
    ctx.fillStyle = p.gold ? 'rgba(255,190,40,' + Math.min(1, p.life * 2) + ')' : 'rgba(255,255,255,' + Math.min(1, p.life * 2) + ')';
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
}
