// 压扁图（assets/squash-assets.js，三朵同角色、浅灰底 720x720）：后台加载、抠成透明、裁到内容框。
// 抠图：用四周 24px 的灰底拟合一个平滑的二次曲面当“底色”，比底色更亮或更有颜色的算云朵，
// 比底色暗且发灰的（地上的影子）算背景；半透明边缘按 C = aF + (1-a)B 还原前景色。没加载好时为 null，游戏照常只用拉伸。
const SQ_KEYS = { cotton: 'squash-cotton', marshmallow: 'squash-marshmallow', jelly: 'squash-jelly' };
const SQ = {};
let sqStatus = 'idle';
export function loadSquash() {
  if (sqStatus !== 'idle') return;
  sqStatus = 'loading';
  import('./assets/squash-assets.js').then(function () {
    const d = window.NNY_BG || {};
    return Promise.all(Object.keys(SQ_KEYS).map(function (m) {
      const url = d[SQ_KEYS[m]];
      if (!url) return null;
      return new Promise(function (res) {
        const im = new Image();
        im.onload = function () { try { SQ[m] = keyGray(im); } catch (e) {} res(); };
        im.onerror = function () { res(); };
        im.src = url;
      });
    }));
  }).then(function () {
    sqStatus = 'ready';
    try { for (const m in SQ_KEYS) if (window.NNY_BG) delete window.NNY_BG[SQ_KEYS[m]]; } catch (e) {}
  }).catch(function () { sqStatus = 'failed'; });
}
// { canvas, w, h }：抠好、裁好的压扁图；没有时 null
export function squashArt(material) { return SQ[material] || null; }

function keyGray(im) {
  const S = 720, B = 24;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0, S, S);
  const img = g.getImageData(0, 0, S, S), p = img.data;
  // 1) 四周一圈拟合底色：每个通道 v ≈ c0 + c1 x + c2 y + c3 x² + c4 xy + c5 y²（最小二乘，6×6 正规方程）
  const ATA = [], ATb = [[], [], []];
  for (let i = 0; i < 6; i++) { ATA.push([0, 0, 0, 0, 0, 0]); ATb[0].push(0); ATb[1].push(0); ATb[2].push(0); }
  const f = [0, 0, 0, 0, 0, 0];
  for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) {
    if (x >= B && x < S - B && y >= B && y < S - B) continue;
    const X = x / S, Y = y / S, k = (y * S + x) * 4;
    f[0] = 1; f[1] = X; f[2] = Y; f[3] = X * X; f[4] = X * Y; f[5] = Y * Y;
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 6; j++) ATA[i][j] += f[i] * f[j];
      ATb[0][i] += f[i] * p[k]; ATb[1][i] += f[i] * p[k + 1]; ATb[2][i] += f[i] * p[k + 2];
    }
  }
  const coef = [solve6(ATA, ATb[0]), solve6(ATA, ATb[1]), solve6(ATA, ATb[2])];
  // 2) 逐像素算“像不像底色”：亮于底色或有颜色的分高；暗而发灰（地上的影子）分低
  const N = S * S, score = new Float32Array(N), gray = new Uint8Array(N), bgc = new Float32Array(N * 3);
  for (let y = 0; y < S; y++) {
    const Y = y / S;
    for (let x = 0; x < S; x++) {
      const X = x / S, i = y * S + x, k = i * 4;
      for (let ch = 0; ch < 3; ch++) { const q = coef[ch]; bgc[i * 3 + ch] = q[0] + q[1] * X + q[2] * Y + q[3] * X * X + q[4] * X * Y + q[5] * Y * Y; }
      const dr = p[k] - bgc[i * 3], dg = p[k + 1] - bgc[i * 3 + 1], db = p[k + 2] - bgc[i * 3 + 2];
      const lum = (dr + dg + db) / 3;
      const chroma = Math.max(Math.abs(dr - lum), Math.abs(dg - lum), Math.abs(db - lum));
      score[i] = Math.max(0, lum) + chroma * 2.2;
      gray[i] = chroma < 5 && lum < 20 ? 1 : 0; // 地面那片发灰、只比底色亮一点的影子和反光
    }
  }
  // 3) 从四边往里灌：只有和外面连着的“像底色”的像素才算背景。云朵身上的灰色暗部被云围住，不会被抠穿
  const BGT = 11, mark = new Uint8Array(N), stack = [];
  for (let x = 0; x < S; x++) { stack.push(x, (S - 1) * S + x); }
  for (let y = 0; y < S; y++) { stack.push(y * S, y * S + S - 1); }
  while (stack.length) {
    const i = stack.pop();
    if (mark[i] || (score[i] > BGT && !gray[i])) continue;
    mark[i] = 1;
    const x = i % S, y = (i - x) / S;
    if (x > 0) stack.push(i - 1); if (x < S - 1) stack.push(i + 1);
    if (y > 0) stack.push(i - S); if (y < S - 1) stack.push(i + S);
  }
  // 离背景 1–3 像素的边缘按分数给半透明，更里面一律不透明
  const dist = new Uint8Array(N).fill(9);
  for (let i = 0; i < N; i++) if (mark[i]) dist[i] = 0;
  for (let pass = 1; pass <= 3; pass++) {
    for (let i = 0; i < N; i++) {
      if (dist[i] <= pass) continue;
      const x = i % S;
      if ((x > 0 && dist[i - 1] === pass - 1) || (x < S - 1 && dist[i + 1] === pass - 1) || (i >= S && dist[i - S] === pass - 1) || (i < N - S && dist[i + S] === pass - 1)) dist[i] = pass;
    }
  }
  let x0 = S, y0 = S, x1 = -1, y1 = -1;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x, k = i * 4, bx = [bgc[i * 3], bgc[i * 3 + 1], bgc[i * 3 + 2]];
      const sa = score[i] <= 7 ? 0 : score[i] >= 24 ? 1 : (score[i] - 7) / 17;
      const a = dist[i] === 0 ? 0 : dist[i] === 1 ? sa : dist[i] === 2 ? Math.max(sa, 0.5) : dist[i] === 3 ? Math.max(sa, 0.85) : 1;
      if (a <= 0) { p[k + 3] = 0; continue; }
      if (a < 1) {
        p[k] = clamp8((p[k] - (1 - a) * bx[0]) / a);
        p[k + 1] = clamp8((p[k + 1] - (1 - a) * bx[1]) / a);
        p[k + 2] = clamp8((p[k + 2] - (1 - a) * bx[2]) / a);
      }
      p[k + 3] = Math.round(a * 255);
      if (a > 0.5) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  // 4) 只留云朵本体和它上半部旁边的小水珠；云底下面分离的影子条、太小的碎点都去掉
  const lab = new Int32Array(N), comps = [];
  for (let s0 = 0; s0 < N; s0++) {
    if (lab[s0] || p[s0 * 4 + 3] < 90) continue;
    const id = comps.length + 1, st2 = [s0];
    let n = 0, sy = 0, cy0 = S, cy1 = 0, cx0 = S, cx1 = 0;
    lab[s0] = id;
    while (st2.length) {
      const i = st2.pop(), x = i % S, y = (i - x) / S;
      n++; sy += y; if (y < cy0) cy0 = y; if (y > cy1) cy1 = y; if (x < cx0) cx0 = x; if (x > cx1) cx1 = x;
      const nb = [x > 0 ? i - 1 : -1, x < S - 1 ? i + 1 : -1, y > 0 ? i - S : -1, y < S - 1 ? i + S : -1];
      for (const j of nb) if (j >= 0 && !lab[j] && p[j * 4 + 3] >= 90) { lab[j] = id; st2.push(j); }
    }
    comps.push({ n: n, cy: sy / n, y0: cy0, y1: cy1, x0: cx0, x1: cx1 });
  }
  let main = 0;
  for (let i = 1; i < comps.length; i++) if (comps[i].n > comps[main].n) main = i;
  const M = comps[main], keep = new Uint8Array(comps.length + 1);
  if (M) {
    keep[main + 1] = 1;
    for (let i = 0; i < comps.length; i++) {
      const c2 = comps[i];
      if (i !== main && c2.n >= 30 && c2.cy < M.y1 - (M.y1 - M.y0) * 0.15) keep[i + 1] = 1;
    }
    x0 = S; y0 = S; x1 = -1; y1 = -1;
    for (let i = 0; i < N; i++) {
      const k = i * 4;
      if (p[k + 3] === 0) continue;
      // 半透明边缘没有标号：看它上下左右有没有保留的邻居
      const x = i % S;
      let ok = lab[i] ? keep[lab[i]] : 0;
      if (!lab[i]) for (const j of [x > 0 ? i - 1 : -1, x < S - 1 ? i + 1 : -1, i - S, i + S, i - 2 * S, i + 2 * S, x > 1 ? i - 2 : -1, x < S - 2 ? i + 2 : -1]) if (j >= 0 && j < N && lab[j] && keep[lab[j]]) { ok = 1; break; }
      if (!ok) { p[k + 3] = 0; continue; }
      if (p[k + 3] > 127) { const y = (i - x) / S; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  g.putImageData(img, 0, 0);
  if (x1 < x0) throw new Error('empty');
  x0 = Math.max(0, x0 - 3); y0 = Math.max(0, y0 - 3); x1 = Math.min(S - 1, x1 + 3); y1 = Math.min(S - 1, y1 + 3);
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  out.getContext('2d').drawImage(c, x0, y0, w, h, 0, 0, w, h);
  return { canvas: out, w: w, h: h };
}
function solve6(A0, b0) { // 高斯消元（带主元）
  const n = 6, A = A0.map(function (r, i) { return r.slice().concat([b0[i]]); });
  for (let i = 0; i < n; i++) {
    let m = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r;
    const tmp = A[i]; A[i] = A[m]; A[m] = tmp;
    for (let r = 0; r < n; r++) {
      if (r === i || !A[i][i]) continue;
      const fct = A[r][i] / A[i][i];
      for (let cc = i; cc <= n; cc++) A[r][cc] -= fct * A[i][cc];
    }
  }
  return A.map(function (r, i) { return r[i] ? r[n] / r[i] : 0; });
}
function clamp8(v) { return v < 0 ? 0 : v > 255 ? 255 : v; }
