// 详情页：30秒捏云朵挑战 + 可截图结算页。单手点按。
import { W, H, game, saveBest, drawCloud, drawSky, drawButton, inRect, roundRect, playSound, vibrate, makeParticles, tickParticles, drawParticles } from '../shared.js';
const ROUND = 30;
export function createScene() {
  let state = 'ready', t = 0, left = ROUND, score = 0, clouds = [], particles = [], floats = [], pop = 0, newBest = false, spawnIn = 0;
  const startBtn = { x: 110, y: 1050, w: 380, h: 110 };
  const againBtn = { x: 110, y: 1180, w: 380, h: 110 };
  function spawn() {
    const gold = Math.random() < 0.14;
    clouds.push({
      x: 110 + Math.random() * 380, y: 1180 + Math.random() * 120,
      r: gold ? 78 : 88 + Math.random() * 34,
      vy: -(95 + Math.random() * 80), vx: (Math.random() - 0.5) * 50,
      squish: 0, vel: 0, gold: gold, dead: 0
    });
  }
  function start() {
    state = 'play'; left = ROUND; score = 0; clouds = []; floats = []; spawnIn = 0; newBest = false;
    for (let i = 0; i < 4; i++) { spawn(); clouds[i].y = 420 + i * 200; }
  }
  function over() {
    state = 'over';
    newBest = saveBest(score);
    playSound('end');
  }
  function level() {
    if (score >= 45) return '云朵按摩大师';
    if (score >= 32) return '解压高手';
    if (score >= 20) return '捏云小能手';
    if (score >= 10) return '云朵学徒';
    return '刚摸到云';
  }
  return {
    mount: function () {},
    unmount: function () { particles = []; },
    onLayout: function () {},
    update: function (dt) {
      t += dt;
      tickParticles(particles, dt);
      for (let i = floats.length - 1; i >= 0; i--) { floats[i].y -= 90 * dt; floats[i].life -= dt; if (floats[i].life <= 0) floats.splice(i, 1); }
      if (state === 'play') {
        left -= dt;
        if (left <= 0) { left = 0; over(); }
        spawnIn -= dt;
        if (spawnIn <= 0 && clouds.filter(function (c) { return !c.dead; }).length < 6) { spawn(); spawnIn = 0.55; }
      }
      for (let i = clouds.length - 1; i >= 0; i--) {
        const c = clouds[i];
        c.vel += (-c.squish * 160 - c.vel * 9) * dt;
        c.squish += c.vel * dt;
        if (state === 'play' && !c.dead) { c.y += c.vy * dt; c.x += c.vx * dt; if (c.x < 90 || c.x > 500) c.vx = -c.vx; }
        if (c.dead) { c.dead -= dt; if (c.dead <= 0) clouds.splice(i, 1); }
        else if (c.y < 180) clouds.splice(i, 1);
      }
      return true;
    },
    onPointer: function (type, p) {
      if (type !== 'pointerdown') return;
      if (state === 'ready' && inRect(p, startBtn)) { playSound('pop1'); start(); return; }
      if (state === 'over' && inRect(p, againBtn)) { playSound('pop1'); start(); return; }
      if (state !== 'play') return;
      for (let i = clouds.length - 1; i >= 0; i--) {
        const c = clouds[i];
        if (c.dead) continue;
        const dx = p.x - c.x, dy = p.y - c.y;
        if (dx * dx + dy * dy < (c.r * 1.3) * (c.r * 1.3)) {
          c.squish = 1; c.vel = 0; c.dead = 0.28;
          const gain = c.gold ? 5 : 1;
          score += gain; game.squishes++;
          pop = (pop % 3) + 1;
          playSound(c.gold ? 'gold' : 'pop' + pop);
          vibrate();
          makeParticles(particles, c.x, c.y, c.gold);
          floats.push({ x: c.x, y: c.y - c.r, text: '+' + gain, life: 0.8, gold: c.gold });
          break;
        }
      }
    },
    render: function (ctx) {
      drawSky(ctx, t);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (state === 'ready') {
        ctx.fillStyle = '#1d4e79'; ctx.font = 'bold 84px sans-serif';
        ctx.fillText('30秒捏云挑战', 300, 320);
        ctx.font = '40px sans-serif'; ctx.fillStyle = '#33688f';
        ctx.fillText('点云朵捏扁它，金云 +5 分', 300, 420);
        drawCloud(ctx, 300, 760 + Math.sin(t * 2) * 12, 180, 0, false, (t % 3.4) > 3.25);
        drawButton(ctx, startBtn, '开始捏');
        if (game.best > 0) { ctx.fillStyle = '#33688f'; ctx.font = '38px sans-serif'; ctx.fillText('最高 ' + game.best + ' 分', 300, 1240); }
      } else if (state === 'play') {
        for (const c of clouds) drawCloud(ctx, c.x, c.y, c.r, Math.max(0, Math.min(1, c.squish)), c.gold, false);
        drawParticles(ctx, particles);
        for (const f of floats) {
          ctx.fillStyle = f.gold ? '#e89b00' : '#1d4e79';
          ctx.font = 'bold 52px sans-serif';
          ctx.fillText(f.text, f.x, f.y);
        }
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        roundRect(ctx, 56, 210, 460, 34, 17); ctx.fill();
        ctx.fillStyle = left < 6 ? '#ff5d73' : '#ff9fb5';
        if (left > 0) { roundRect(ctx, 56, 210, Math.max(34, 460 * left / ROUND), 34, 17); ctx.fill(); }
        ctx.fillStyle = '#1d4e79'; ctx.font = 'bold 56px sans-serif'; ctx.textAlign = 'left';
        ctx.fillText(score + ' 分', 56, 300);
        ctx.textAlign = 'right';
        ctx.fillText(Math.ceil(left) + ' 秒', 516, 300);
        ctx.textAlign = 'center';
      } else {
        // 结算卡：截图分享友好，主体居中左安全区
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        roundRect(ctx, 70, 300, 460, 800, 48); ctx.fill();
        ctx.fillStyle = '#1d4e79'; ctx.font = 'bold 64px sans-serif';
        ctx.fillText('捏捏云朵', 300, 410);
        drawCloud(ctx, 300, 610 + Math.sin(t * 2) * 8, 120, 0, score >= 32, false);
        ctx.font = 'bold 110px sans-serif'; ctx.fillStyle = '#ff5d73';
        ctx.fillText(score + ' 分', 300, 830);
        ctx.font = 'bold 52px sans-serif'; ctx.fillStyle = '#1d4e79';
        ctx.fillText(level(), 300, 940);
        ctx.font = '38px sans-serif'; ctx.fillStyle = '#33688f';
        ctx.fillText('最高 ' + game.best + ' 分' + (newBest ? ' · 新纪录！' : ''), 300, 1020);
        drawButton(ctx, againBtn, '再来一局');
      }
    }
  };
}
