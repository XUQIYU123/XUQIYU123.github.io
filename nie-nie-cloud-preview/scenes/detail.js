// 详情页：30秒挑战（连击/金云/彩蛋）+ 结算海报（可保存）。单手点按。
import { CX, game, saveBest, saveStore, createCloudState, pokeCloud, setFlat, updateCloud, drawCloud, drawRainbow, drawButton, haloText, inRect, roundRect, playSound, vibrate, drawToggles, hitToggle, drawMaterials, hitMaterial, titleFor } from '../shared.js';
import { drawBackdrop, bgImage, drawBunnyArt, bunnyArt } from '../bg.js';
import { burst, milestone, tickVfx, drawVfx, drawEdgePulse, clearVfx, warmVfx, vfxCount, comboTier } from '../vfx.js';
const ROUND = 30, COMBO_WINDOW = 1.1, GOLD_CHANCE = 0.07;
// 云朵活动范围：内容区 0..600（右侧留给平台按钮），云朵边缘不越过 20..580
const EDGE_L = 20, EDGE_R = 580;
// 计时条和分数栏占 y < 360：特效和飘字都不进这块
const UI_TOP = 360, FLOAT_MIN = 392;
export function createScene() {
  let state = 'ready', t = 0, left = ROUND, score = 0, clicks = 0, goldCount = 0;
  let combo = 0, maxCombo = 0, comboLeft = 0, rainbow = 0, egg = 0, overCount = 0;
  const EGG = 2.0; // 10/20/30… 连击的兔子彩虹（图没加载好时退回手绘彩虹）
  let clouds = [], floats = [], pop = 0, newBest = false, spawnIn = 0, posterErr = false;
  const hero = createCloudState(game.store.material);
  const startBtn = { x: CX - 190, y: 1050, w: 380, h: 110 };
  const againBtn = { x: CX - 190, y: 1245, w: 380, h: 104 };
  const posterBtn = { x: CX - 190, y: 1375, w: 380, h: 92 };
  // 网页版（没有平台 SDK）才有 game.goBack：左上角返回键，音效/振动按钮右移一格；抖音版由平台负责返回
  const backBtn = { x: 36, y: 120, w: 92, h: 92 }, TOG_DX = 108;
  function drawBack(ctx) {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    roundRect(ctx, backBtn.x, backBtn.y, backBtn.w, backBtn.h, 28); ctx.fill();
    ctx.strokeStyle = '#1d4e79'; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const cx = backBtn.x + backBtn.w / 2 - 4, cy = backBtn.y + backBtn.h / 2;
    ctx.beginPath(); ctx.moveTo(cx + 12, cy - 22); ctx.lineTo(cx - 10, cy); ctx.lineTo(cx + 12, cy + 22); ctx.stroke();
  }
  function spawn() {
    // 金云：低概率，同屏最多 1 朵
    const gold = !clouds.some(function (o) { return o.gold && !o.dead; }) && Math.random() < GOLD_CHANCE;
    for (let tries = 0; tries < 8; tries++) {
      const r = gold ? 76 : 86 + Math.random() * 32;
      const c = {
        x: EDGE_L + r + Math.random() * (EDGE_R - EDGE_L - 2 * r), y: 1220 + Math.random() * 110,
        r: r,
        vy: -(95 + Math.random() * 75), vx: (Math.random() - 0.5) * 46,
        gold: gold, dead: 0, st: createCloudState(game.store.material)
      };
      const overlap = clouds.some(function (o) { return !o.dead && Math.hypot(o.x - c.x, o.y - c.y) < (o.r + c.r) * 0.9; });
      if (!overlap) { clouds.push(c); return true; }
    }
    return false; // 没有空位就不生成，下次再试，不叠放
  }
  function start() {
    state = 'play'; left = ROUND; score = 0; clicks = 0; goldCount = 0;
    combo = 0; maxCombo = 0; comboLeft = 0; rainbow = 0; egg = 0;
    clouds = []; floats = []; clearVfx(); spawnIn = 0; newBest = false; posterErr = false; closePoster();
    for (let i = 0; i < 4; i++) { if (spawn()) clouds[clouds.length - 1].y = 460 + i * 195; }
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
    setFlat(c.st, Math.min(1, 0.3 + combo * 0.07)); // 连击越高捏得越扁，10 连击起压到最扁、显示压扁图
    pop = (pop % 3) + 1;
    playSound(c.gold ? 'gold' : 'pop' + pop);
    vibrate(c.gold ? 'gold' : combo % 5 === 0 ? 'combo' : undefined);
    burst(p.x, p.y, c.st.material, { gold: c.gold, combo: combo }); // 特效从点击位置出发，连击越高越华丽
    floats.push({ x: c.x, y: Math.max(FLOAT_MIN + 70, c.y - c.r), text: '+' + gain, life: 0.8, gold: c.gold });
    if (combo === 5 || combo === 10 || (combo >= 20 && combo % 10 === 0)) {
      milestone(combo, p.x, p.y);
      floats.push({ x: CX, y: 440, text: combo + ' 连击！', life: 1.0, gold: true, big: true, size: combo === 5 ? 56 : combo === 10 ? 64 : 72 });
      if (combo >= 10 && bunnyArt()) { egg = EGG; rainbow = 0; } else if (combo >= 10) rainbow = 1.8; // 新图没到时照旧用手绘彩虹
      playSound('gold');
    }
  }
  return {
    mount: function () { hero.material = game.store.material; warmVfx(); },
    // 离开挑战页：进行中的这局作废（不记分），下次进来是开局前的样子
    unmount: function () {
      clearVfx(); closePoster();
      state = 'ready'; clouds = []; floats = []; combo = 0; comboLeft = 0; rainbow = 0; egg = 0; left = ROUND;
    },
    // 切后台：挑战中转为暂停，回来后由玩家点一下继续，不自动续跑
    onPause: function () { if (state === 'play') state = 'pause'; },
    onLayout: function () {},
    update: function (dt) {
      t += dt;
      updateCloud(hero, dt);
      tickVfx(dt);
      if (rainbow > 0) rainbow -= dt;
      if (egg > 0) egg -= dt;
      for (let i = floats.length - 1; i >= 0; i--) { if (!floats[i].big) floats[i].y = Math.max(FLOAT_MIN, floats[i].y - 90 * dt); floats[i].life -= dt; if (floats[i].life <= 0) floats.splice(i, 1); }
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
          const lo = EDGE_L + c.r, hi = EDGE_R - c.r;
          if (c.x < lo || c.x > hi) c.vx = -c.vx;
          c.x = Math.max(lo, Math.min(hi, c.x));
        }
        if (c.dead) { c.dead -= dt; if (c.dead <= 0) clouds.splice(i, 1); }
        else if (c.y < 300) clouds.splice(i, 1); // 不进顶部计时区
      }
      return true;
    },
    onPointer: function (type, p) {
      if (type !== 'pointerdown') return;
      if (state === 'pause') { state = 'play'; return; }
      if (game.goBack && (state === 'ready' || state === 'over') && inRect(p, backBtn)) { playSound('pop1'); game.goBack(); return; }
      if (state === 'ready' && hitToggle(p, game.goBack ? TOG_DX : 0)) return;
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
      drawBackdrop(ctx, state === 'over' ? 'result' : 'detail', t);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (state === 'ready') {
        drawToggles(ctx, game.goBack ? TOG_DX : 0);
        if (game.goBack) drawBack(ctx);
        ctx.fillStyle = '#1d4e79'; ctx.font = 'bold 84px sans-serif';
        haloText(ctx, '30秒捏云挑战', CX, 330);
        ctx.font = '40px sans-serif'; ctx.fillStyle = '#33688f';
        haloText(ctx, '点云朵捏扁它，金云 +5 分', CX, 430);
        haloText(ctx, '连着捏有连击奖励', CX, 492);
        drawCloud(ctx, hero, CX, 770 + Math.sin(t * 2) * 12, 180, false, (t % 3.4) > 3.25, false);
        drawButton(ctx, startBtn, '开始捏');
        if (game.store.best > 0) { ctx.fillStyle = '#33688f'; ctx.font = '38px sans-serif'; haloText(ctx, '最高 ' + game.store.best + ' 分', CX, 1225); }
        drawMaterials(ctx);
      } else if (state === 'play' || state === 'pause') {
        if (rainbow > 0) drawRainbow(ctx, CX, 760, 330, Math.min(0.85, rainbow));
        if (egg > 0) drawBunnyArt(ctx, CX, 730, 500, egg, EGG, 0.92); // 画在云朵后面，不挡点击目标
        for (const c of clouds) drawCloud(ctx, c.st, c.x, c.y, c.r, c.gold, false, combo >= 10);
        drawVfx(ctx, UI_TOP);
        for (const f of floats) {
          ctx.fillStyle = f.gold ? '#e89b00' : '#1d4e79';
          ctx.font = f.big ? 'bold ' + f.size + 'px sans-serif' : 'bold 52px sans-serif';
          haloText(ctx, f.text, f.x, f.y);
        }
        drawEdgePulse(ctx, game.view);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        roundRect(ctx, 56, 215, 488, 34, 17); ctx.fill();
        ctx.fillStyle = left < 6 ? '#ff5d73' : '#ff9fb5';
        if (left > 0) { roundRect(ctx, 56, 215, Math.max(34, 488 * left / ROUND), 34, 17); ctx.fill(); }
        ctx.fillStyle = '#1d4e79'; ctx.font = 'bold 56px sans-serif'; ctx.textAlign = 'left';
        haloText(ctx, score + ' 分', 56, 315);
        ctx.textAlign = 'right';
        haloText(ctx, Math.ceil(left) + ' 秒', 544, 315);
        ctx.textAlign = 'center';
        if (combo >= 3) {
          ctx.fillStyle = '#e89b00'; ctx.font = 'bold 38px sans-serif'; // 两位数分数和秒数时也不挤
          haloText(ctx, combo + ' 连击', CX, 315);
        }
        if (state === 'pause') {
          ctx.fillStyle = 'rgba(20,50,80,0.45)'; ctx.fillRect(0, 0, 720, 1560);
          ctx.fillStyle = '#ffffff'; ctx.font = 'bold 72px sans-serif';
          ctx.fillText('已暂停', CX, 700);
          ctx.font = '42px sans-serif'; ctx.fillText('点一下继续', CX, 790);
        }
      } else {
        drawPoster(ctx, 0, 0, 1, stats(), t, newBest);
        drawButton(ctx, againBtn, '再来一局');
        drawButton(ctx, posterBtn, posterErr ? '海报生成失败' : '生成海报', '#4da3ff');
        if (game.goBack) drawBack(ctx);
      }
    },
    _state: function () {
      return { state: state, score: score, clicks: clicks, gold: goldCount, combo: combo, maxCombo: maxCombo, left: left, clouds: clouds.length, overCount: overCount, particles: vfxCount(), tier: comboTier(combo), egg: egg > 0, floatMinY: floats.reduce(function (m, f) { return Math.min(m, f.y); }, 9999) };
    },
    _start: start, _hitFirst: function () { const c = clouds.find(function (o) { return !o.dead; }); if (c) hitCloud(c, { x: c.x, y: c.y }); return !!c; }
  };
  function savePoster() {
    // 生成 9:16 海报（1080×1920），用全屏图片展示，提示长按保存。
    // 不显示“已保存”：是否存下由系统决定，这里无法确认。平台官方分享能力核验后再接入。
    let url;
    try {
      const c = document.createElement('canvas');
      c.width = 1080; c.height = 1920;
      const g = c.getContext('2d');
      g.scale(1.8, 1.8);
      drawPoster(g, 0, 0, 1, stats(), 0, newBest, true);
      url = c.toDataURL('image/png');
    } catch (e) { posterErr = true; return; }
    posterErr = false;
    showPoster(url, score);
  }
}
function closePoster() {
  const old = document.getElementById('poster-overlay');
  if (old) old.remove();
}
function showPoster(url, score) {
  closePoster();
  const box = document.createElement('div');
  box.id = 'poster-overlay';
  box.style.cssText = 'position:fixed;inset:0;z-index:10;background:rgba(20,50,80,0.9);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:max(16px,env(safe-area-inset-top)) 16px max(16px,env(safe-area-inset-bottom));box-sizing:border-box;font-family:sans-serif;';
  const img = new Image();
  img.src = url; img.alt = '捏捏云朵成绩海报';
  img.style.cssText = 'max-width:86vw;max-height:70vh;border-radius:16px;box-shadow:0 8px 24px rgba(0,0,0,0.25);-webkit-touch-callout:default;user-select:auto;';
  const tip = document.createElement('div');
  tip.textContent = '长按图片保存到相册';
  tip.style.cssText = 'color:#fff;font-size:17px;';
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:12px;';
  const btn = 'min-width:120px;min-height:48px;border-radius:24px;border:0;font-size:17px;font-weight:bold;display:flex;align-items:center;justify-content:center;text-decoration:none;';
  const dl = document.createElement('a');
  dl.href = url; dl.download = 'nie-nie-cloud-' + score + '.png'; dl.textContent = '下载图片';
  dl.style.cssText = btn + 'background:#4da3ff;color:#fff;';
  const close = document.createElement('button');
  close.type = 'button'; close.textContent = '关闭';
  close.style.cssText = btn + 'background:#fff;color:#1d4e79;';
  close.addEventListener('click', closePoster);
  row.append(dl, close);
  box.append(img, tip, row);
  document.body.appendChild(box);
}
// 结算海报：600×900 设计区（导出时放大），含全部真实数据
export function drawPoster(ctx, ox, oy, s, st, t, newBest, standalone) {
  const tt = titleFor(st);
  ctx.save();
  ctx.translate(ox, oy); ctx.scale(s, s);
  const bgi = standalone ? bgImage('result') : null;
  if (bgi) ctx.drawImage(bgi, 0, 0, 600, 1067); // 海报用日落背景（同为 9:16）
  else if (standalone) { // 海报自带背景
    const g = ctx.createLinearGradient(0, 0, 0, 1067);
    g.addColorStop(0, '#a8ddff'); g.addColorStop(1, '#eaf9ff');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 600, 1067);
  }
  const pcx = standalone ? 300 : CX; // 结算卡中心：页面跟 CX 居中，海报画布宽 600 中心 300
  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  if (standalone) roundRect(ctx, pcx - 255, 45, 510, 977, 48); else roundRect(ctx, pcx - 255, 235, 510, 810, 48);
  ctx.fill();
  const top = standalone ? 125 : 235; // 海报为 600×1067（9:16），内容整体下移
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1d4e79'; ctx.font = 'bold 64px sans-serif';
  ctx.fillText('捏捏云朵', pcx, top + 95);
  const hero = createCloudState(game.store.material);
  drawCloud(ctx, hero, pcx, top + 285 + Math.sin((t || 0) * 2) * 8, 118, st.score >= 40, false, true);
  ctx.font = 'bold 118px sans-serif'; ctx.fillStyle = '#ff5d73';
  ctx.fillText(st.score + ' 分', pcx, top + 490);
  ctx.font = 'bold 54px sans-serif'; ctx.fillStyle = '#1d4e79';
  ctx.fillText(tt.title, pcx, top + 580);
  ctx.fillStyle = '#33688f';
  // 卡片宽 510，左右各留 24：文字放不下就缩字号（最多缩到 80%）
  fitText(ctx, tt.copy, pcx, top + 640, 36, POSTER_TEXT_W);
  fitText(ctx, '捏了 ' + st.clicks + ' 下 · 连击 ' + st.maxCombo + ' · 金云 ' + st.gold, pcx, top + 710, 38, POSTER_TEXT_W);
  fitText(ctx, '个人最高 ' + game.store.best + ' 分' + (newBest ? ' · 新纪录！' : ''), pcx, top + 765, 38, POSTER_TEXT_W);
  if (standalone) { ctx.font = '30px sans-serif'; ctx.fillStyle = '#7fa6c4'; ctx.fillText('捏一下，烦恼少一点', pcx, 965); }
  ctx.restore();
}
const POSTER_TEXT_W = 510 - 48;
function fitText(ctx, text, x, y, px, maxW) {
  ctx.font = px + 'px sans-serif';
  const w = ctx.measureText(text).width;
  if (w > maxW) ctx.font = Math.max(Math.floor(px * 0.8), Math.floor(px * maxW / w)) + 'px sans-serif';
  ctx.fillText(text, x, y);
}
