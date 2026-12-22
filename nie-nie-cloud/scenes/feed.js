// Feed 场景：仅独立单击，捏云朵即时反馈。进详情用平台主按钮。
import { W, game, drawCloud, drawSky, playSound, vibrate, makeParticles, tickParticles, drawParticles } from '../shared.js';
export function createScene() {
  let squish = 0, vel = 0, t = 0, particles = [], pop = 1;
  const cx = 300, cy = 760, r = 190;
  return {
    mount: function () {},
    unmount: function () { particles = []; },
    onLayout: function () {},
    update: function (dt) {
      t += dt;
      vel += (-squish * 160 - vel * 9) * dt;
      squish += vel * dt;
      tickParticles(particles, dt);
      return true;
    },
    onPointer: function (type, p) {
      if (type !== 'pointerdown') return;
      const dx = p.x - cx, dy = p.y - cy;
      if (dx * dx + dy * dy < (r * 1.25) * (r * 1.25)) {
        squish = 1; vel = 0; pop = (pop % 3) + 1;
        game.squishes++;
        playSound('pop' + pop);
        vibrate();
        makeParticles(particles, p.x, p.y, false);
      }
    },
    render: function (ctx) {
      drawSky(ctx, t);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1d4e79';
      ctx.font = 'bold 92px sans-serif';
      ctx.fillText('捏捏云朵', 300, 330);
      ctx.font = '42px sans-serif';
      ctx.fillStyle = '#33688f';
      ctx.fillText('点一下，捏扁它', 300, 430);
      const bob = Math.sin(t * 2) * 12;
      drawCloud(ctx, cx, cy + bob, r, Math.max(0, Math.min(1, squish)), false, (t % 3.4) > 3.25);
      drawParticles(ctx, particles);
      ctx.fillStyle = '#1d4e79';
      ctx.font = 'bold 48px sans-serif';
      ctx.fillText('已捏 ' + game.squishes + ' 下', 300, 1080);
      ctx.font = '38px sans-serif';
      ctx.fillStyle = '#33688f';
      ctx.fillText('进详情，30秒捏个够', 300, 1160);
    }
  };
}
