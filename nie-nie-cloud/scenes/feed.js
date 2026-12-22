// Feed 场景：单击/长按/滑动捏云，局部形变即时反馈。进详情用平台主按钮。
import { CX, game, saveStore, createCloudState, pokeCloud, holdCloud, releaseCloud, updateCloud, drawCloud, drawRainbow, haloText, playSound, vibrate, drawToggles, hitToggle, drawMaterials, hitMaterial } from '../shared.js';
import { drawBackdrop, drawBunnyArt, bunnyArt } from '../bg.js';
import { burst, bloom, tickVfx, drawVfx, clearVfx, warmVfx, vfxCount } from '../vfx.js';
export function createScene() {
  let t = 0, pop = 0, bunny = 0, rainbow = 0, downId = null;
  const EGG = 2.0; // 彩蛋时长：新图在时用兔子彩虹图，否则用手绘小兔 + 彩虹
  const cx = CX, cy = 780, r = 215;
  const cloud = createCloudState(game.store.material);
  function syncMaterial() { cloud.material = game.store.material; }
  return {
    mount: function () { syncMaterial(); warmVfx(); },
    unmount: function () { clearVfx(); releaseCloud(cloud); downId = null; },
    onLayout: function () {},
    update: function (dt) {
      t += dt;
      updateCloud(cloud, dt);
      tickVfx(dt);
      if (bunny > 0) bunny -= dt;
      if (rainbow > 0) rainbow -= dt;
      return true;
    },
    onPointer: function (type, p, e) {
      const dx = p.x - cx, dy = p.y - (cy + Math.sin(t * 2) * 12);
      const dist = Math.hypot(dx, dy), angle = Math.atan2(dy, dx);
      if (type === 'pointerdown') {
        if (hitToggle(p)) return;
        const mat = hitMaterial(p);
        if (mat) { syncMaterial(); pokeCloud(cloud, -Math.PI / 2, 0.8); playSound('pop1'); return; }
        if (dist < r * 1.3) {
          downId = e && e.pointerId !== undefined ? e.pointerId : 1;
          pokeCloud(cloud, angle, 1);
          holdCloud(cloud, angle);
          game.squishes++; game.store.total++; saveStore();
          pop = (pop % 3) + 1;
          playSound('pop' + pop);
          vibrate();
          burst(p.x, p.y, cloud.material, { scale: 1.2 }); // 特效从点击位置出发
          if (game.squishes % 25 === 0) { bunny = EGG; rainbow = EGG; bloom(cx, cy - r * 0.55); playSound('gold'); }
        }
      } else if (type === 'pointermove') {
        if (downId !== null && dist < r * 1.5) holdCloud(cloud, angle); // 滑动拖拽形变
      } else if (type === 'pointerup' || type === 'pointercancel') {
        downId = null; releaseCloud(cloud);
      }
    },
    render: function (ctx) {
      drawBackdrop(ctx, 'feed', t);
      drawToggles(ctx);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1d4e79'; ctx.font = 'bold 92px sans-serif';
      haloText(ctx, '捏捏云朵', CX, 350, 12);
      ctx.font = '42px sans-serif'; ctx.fillStyle = '#33688f';
      haloText(ctx, '点一下，捏扁它', CX, 445);
      const bob = Math.sin(t * 2) * 12;
      const art = bunny > 0 && !!bunnyArt();
      if (!art && rainbow > 0) drawRainbow(ctx, cx, cy + bob, r * 1.55, Math.min(1, rainbow));
      if (!art && bunny > 0) drawBunny(ctx, cx, cy + bob - r * 0.78, Math.min(1, (EGG - bunny) * 4));
      drawCloud(ctx, cloud, cx, cy + bob, r, false, (t % 3.4) > 3.25, bunny > 0);
      drawVfx(ctx, 470); // 标题和副标题以下才画特效
      // 彩蛋：兔子彩虹整张图盖在云上弹出 2 秒（图里自带云朵），画在特效之上，星星不挡兔子脸；
      // 上沿在副标题以下、下沿在“已捏 N 下”以上
      if (art) drawBunnyArt(ctx, cx, cy - 10, 440, bunny, EGG);
      ctx.fillStyle = '#1d4e79'; ctx.font = 'bold 48px sans-serif';
      haloText(ctx, '已捏 ' + game.squishes + ' 下', CX, 1090);
      ctx.font = '38px sans-serif'; ctx.fillStyle = '#33688f';
      haloText(ctx, '进详情，30秒捏个够', CX, 1170);
      drawMaterials(ctx);
    },
    _state: function () { return { squishes: game.squishes, dents: cloud.dents.length, squash: cloud.squash, bunny: bunny > 0, bunnyArt: bunny > 0 && !!bunnyArt(), particles: vfxCount() }; }
  };
}
function drawBunny(ctx, x, y, k) { // 彩蛋：小兔探头
  ctx.save();
  ctx.translate(x, y + (1 - k) * 60);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.ellipse(-34, -78, 20, 52, -0.18, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(34, -78, 20, 52, 0.18, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffc2d9';
  ctx.beginPath(); ctx.ellipse(-34, -78, 10, 36, -0.18, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(34, -78, 10, 36, 0.18, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(0, 0, 56, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#33506b';
  ctx.beginPath(); ctx.arc(-20, -6, 6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(20, -6, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff8fab';
  ctx.beginPath(); ctx.ellipse(0, 8, 8, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
