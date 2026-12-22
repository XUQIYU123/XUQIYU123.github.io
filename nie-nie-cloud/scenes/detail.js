// 详情页：30秒挑战（连击/金云/彩蛋）+ 结算海报（可保存）。单手点按。
import { CX, game, saveBest, saveStore, createCloudState, pokeCloud, updateCloud, drawCloud, drawSky, drawRainbow, drawButton, inRect, roundRect, playSound, vibrate, makeParticles, tickParticles, drawParticles, drawToggles, hitToggle, drawMaterials, hitMaterial, titleFor } from '../shared.js';
const ROUND = 30, COMBO_WINDOW = 1.1;
export function createScene() {
  let state = 'ready', t = 0, left = ROUND, score = 0, clicks = 0, goldCount = 0;
  let combo = 0, maxCombo = 0, comboLeft = 0, rainbow = 0, overCount = 0;
  let clouds = [], particles = [], floats = [], pop = 0, newBest = false, spawnIn = 0, saved = false;
  const hero = createCloudState(game.store.material);
  const startBtn = { x: CX - 190, y: 1050, w: 380, h: 110 };
  const againBtn = { x: CX - 190, y: 1245, w: 380, h: 104 };
  const posterBtn = { x: CX - 190, y: 1375, w: 380, h: 92 };
  function spawn() {
    const gold = Math.random() < 0.07 && !clouds.some(function (o) { return o.gold && !o.dead; });
    for (let tries = 0; tries < 8; tries++) {
      const c = {
        x: 105 + Math.random() * 390, y: 1220 + Math.random() * 110,
        r: gold ? 76 : 86 + Math.random() * 32,
        vy: -(95 + Math.random() * 75), vx: (Math.random() - 0.5) * 46,
        gold: gold, dead: 0, st: createCloudState(game.store.material)
      };
      const overlap = clouds.some(function (o) { return !o.dead && Math.hypot(o.x - c.x, o.y - c.y) < (o.r + c.r) * 0.9; });
      if (!overlap || tries === 7) { clouds.push(c); return; }
    }
  }
  function start() {
    state = 'play'; left = ROUND; score = 0; clicks = 0; goldCount = 0;
    combo = 0; maxCombo = 0; comboLeft = 0; rainbow = 0;
    clouds = []; particles = []; floats = []; spawnIn = 0; newBest = false; saved = false;
    for (let i = 0; i < 4; i++) { spawn(); clouds[i].y = 460 + i * 195; }
  }
  function over() {
    if (state !== 'play') return; // 结算只触发一次
    state = 'over'; overCount++;
    newBest = saveBest(score);
    game.store.rounds++;
    const tt = titleFor(stats());
    if (!game.store.titles.includes(tt.title)) game.store.titles.push(tt.title);
    saveStore(true);
    playSound('end');
    vibrate('combo');
  }
  function stats() { return { score: score, clicks: clicks, gold: goldCount, maxCombo: maxCombo }; }
  function hitCloud(c, p) {
    const angle = Math.atan2(p.y - c.y, p.x - c.x);
    pokeCloud(c.st, angle, c.gold ? 1.2 : 1);
    c.dead = 0.30;
    const gain = c.gold ? 5 : 1;
    score += gain; clicks++; game.squishes++; game.store.total++; saveStore();
    if (c.gold) goldCount++;
    combo = comboLeft > 0 ? combo + 1 : 1;
    comboLeft = COMBO_WINDOW;
    if (combo > maxCombo) maxCombo = combo;
    pop = (pop % 3) + 1;
    playSound(c.gold ? 'gold' : 'pop' + pop);
    vibrate(c.gold ? 'gold' : combo % 5 === 0 ? 'combo' : undefined);
    makeParticles(particles, c.x, c.y, c.gold ? 'gold' : combo >= 10 ? 'rainbow' : 'normal', combo >= 10 ? 22 : 14);
    floats.push({ x: c.x, y: c.y - c.r, text: '+' + gain, life: 0.8, gold: c.gold });
    if (combo === 5 || combo === 10 || combo === 20) {
      floats.push({ x: CX, y: 430, text: combo + ' 连击！', life: 1.0, gold: true, big: true });
      if (combo >= 10) rainbow = 1.8;
      playSound('gold');
    }
  }
  return {
    mount: function () { hero.material = game.store.material; },
    onPause: function () { if (state === 'play') left = Math.max(left, 0); },
    unmount: function () { particles = []; },
    onLayout: function () {},
    update: function (dt) {
      t += dt;
      updateCloud(hero, dt);
      tickParticles(particles, dt);
      if (rainbow > 0) rainbow -= dt;
      for (let i = floats.length - 1; i >= 0; i--) { floats[i].y -= 90 * dt; floats[i].life -= dt; if (floats[i].life <= 0) floats.splice(i, 1); }
      if (state === 'play') {
        left -= dt;
        if (comboLeft > 0) { comboLeft -= dt; if (comboLeft <= 0) combo = 0; }
        if (left <= 0) { left = 0; over(); }
        spawnIn -= dt;
        if (spawnIn <= 0 && clouds.filter(function (c) { return !c.dead; }).length < 6) { spawn(); spawnIn = 0.55; }
      }
      for (let i = clouds.length - 1; i >= 0; i--) {
        const c = clouds[i];
        updateCloud(c.st, dt);
        if (state === 'play' && !c.dead) {
          c.y += c.vy * dt; c.x += c.vx * dt;
          if (c.x < 95 || c.x > 505) c.vx = -c.vx;
          c.x = Math.max(0.85 * c.r, Math.min(545 - 0.85 * c.r, c.x));
        }
        if (c.dead) { c.dead -= dt; if (c.dead <= 0) clouds.splice(i, 1); }
        else if (c.y < 300) clouds.splice(i, 1); // 不进顶部计时区
      }
      return true;
    },
    onPointer: function (type, p) {
      if (type !== 'pointerdown') return;
      if (state !== 'play' && hitToggle(p)) return;
      if (state === 'ready') {
        const mat = hitMaterial(p);
        if (mat) { hero.material = mat; pokeCloud(hero, -Math.PI / 2, 0.8); playSound('pop1'); return; }
        if (inRect(p, startBtn)) { playSound('pop1'); start(); }
        return;
      }
      if (state === 'over') {
        if (inRect(p, againBtn)) { playSound('pop1'); start(); }
        else if (inRect(p, posterBtn)) savePoster();
        return;
      }
      for (let i = clouds.length - 1; i >= 0; i--) {
        const c = clouds[i];
        if (c.dead) continue;
        if (Math.hypot(p.x - c.x, p.y - c.y) < c.r * 1.3) { hitCloud(c, p); break; }
      }
    },
    render: function (ctx) {
      drawSky(ctx, t);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (state === 'ready') {
        drawToggles(ctx);
        ctx.fillStyle = '#1d4e79'; ctx.font = 'bold 84px sans-serif';
        ctx.fillText('30秒捏云挑战', CX, 330);
        ctx.font = '40px sans-serif'; ctx.fillStyle = '#33688f';
        ctx.fillText('点云朵捏扁它，金云 +5 分', CX, 430);
        ctx.fillText('连着捏有连击奖励', CX, 492);
        drawCloud(ctx, hero, CX, 770 + Math.sin(t * 2) * 12, 180, false, (t % 3.4) > 3.25, false);
        drawButton(ctx, startBtn, '开始捏');
        if (game.store.best > 0) { ctx.fillStyle = '#33688f'; ctx.font = '38px sans-serif'; ctx.fillText('最高 ' + game.store.best + ' 分', CX, 1225); }
        drawMaterials(ctx);
      } else if (state === 'play') {
        if (rainbow > 0) drawRainbow(ctx, CX, 760, 330, Math.min(0.85, rainbow));
        for (const c of clouds) drawCloud(ctx, c.st, c.x, c.y, c.r, c.gold, false, combo >= 10);
        drawParticles(ctx, particles);
        for (const f of floats) {
          ctx.fillStyle = f.gold ? '#e89b00' : '#1d4e79';
          ctx.font = f.big ? 'bold 64px sans-serif' : 'bold 52px sans-serif';
          ctx.fillText(f.text, f.x, f.y);
        }
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        roundRect(ctx, 56, 215, 488, 34, 17); ctx.fill();
        ctx.fillStyle = left < 6 ? '#ff5d73' : '#ff9fb5';
        if (left > 0) { roundRect(ctx, 56, 215, Math.max(34, 488 * left / ROUND), 34, 17); ctx.fill(); }
        ctx.fillStyle = '#1d4e79'; ctx.font = 'bold 56px sans-serif'; ctx.textAlign = 'left';
        ctx.fillText(score + ' 分', 56, 315);
        ctx.textAlign = 'right';
        ctx.fillText(Math.ceil(left) + ' 秒', 544, 315);
        ctx.textAlign = 'center';
        if (combo >= 3) {
          ctx.fillStyle = '#e89b00'; ctx.font = 'bold 46px sans-serif';
          ctx.fillText(combo + ' 连击', CX, 315);
        }
      } else {
        drawPoster(ctx, 0, 0, 1, stats(), t, newBest);
        drawButton(ctx, againBtn, '再来一局');
        drawButton(ctx, posterBtn, saved ? '已导出海报' : '保存海报', '#4da3ff');
      }
    },
    _state: function () {
      return { state: state, score: score, clicks: clicks, gold: goldCount, combo: combo, maxCombo: maxCombo, left: left, clouds: clouds.length, overCount: overCount, particles: particles.length };
    },
    _start: start, _hitFirst: function () { const c = clouds.find(function (o) { return !o.dead; }); if (c) hitCloud(c, { x: c.x, y: c.y }); return !!c; }
  };
  function savePoster() {
    // 降级方案：离屏 Canvas 导出 PNG 下载。平台官方分享能力未核验，不伪造。
    try {
      const c = document.createElement('canvas');
      c.width = 900; c.height = 1350;
      const g = c.getContext('2d');
      g.scale(1.5, 1.5);
      drawPoster(g, 0, 0, 1, stats(), 0, newBest, true);
      const a = document.createElement('a');
      a.download = 'nie-nie-cloud-' + score + '.png';
      a.href = c.toDataURL('image/png');
      a.click();
      saved = true;
    } catch (e) { saved = false; }
  }
}
// 结算海报：600×900 设计区（导出时放大），含全部真实数据
export function drawPoster(ctx, ox, oy, s, st, t, newBest, standalone) {
  const tt = titleFor(st);
  ctx.save();
  ctx.translate(ox, oy); ctx.scale(s, s);
  if (standalone) { // 海报自带背景
    const g = ctx.createLinearGradient(0, 0, 0, 900);
    g.addColorStop(0, '#a8ddff'); g.addColorStop(1, '#eaf9ff');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 600, 900);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  roundRect(ctx, 45, standalone ? 45 : 235, 510, 810, 48); ctx.fill();
  const top = standalone ? 45 : 235;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1d4e79'; ctx.font = 'bold 64px sans-serif';
  ctx.fillText('捏捏云朵', CX, top + 95);
  const hero = createCloudState(game.store.material);
  drawCloud(ctx, hero, CX, top + 285 + Math.sin((t || 0) * 2) * 8, 118, st.score >= 40, false, true);
  ctx.font = 'bold 118px sans-serif'; ctx.fillStyle = '#ff5d73';
  ctx.fillText(st.score + ' 分', CX, top + 490);
  ctx.font = 'bold 54px sans-serif'; ctx.fillStyle = '#1d4e79';
  ctx.fillText(tt.title, CX, top + 580);
  ctx.font = '36px sans-serif'; ctx.fillStyle = '#33688f';
  ctx.fillText(tt.copy, CX, top + 640);
  ctx.font = '38px sans-serif';
  ctx.fillText('捏了 ' + st.clicks + ' 下 · 最高连击 ' + st.maxCombo + ' · 金云 ' + st.gold, CX, top + 710);
  ctx.fillText('个人最高 ' + game.store.best + ' 分' + (newBest ? ' · 新纪录！' : ''), CX, top + 765);
  ctx.restore();
}
