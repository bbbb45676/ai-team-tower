// 房間的細節（牆面、天花板、地板的裝飾；部門自己的擺設）。
// shell(B, r, o, c, ctx)：每間房間都會叫一次，只能加不佔地的東西（貼牆、天花板、貼地）。
// props(B, r, o, c, ctx)：部門、休息室的擺設；回傳 true 表示自己擺好了（大樓就不擺原本那套），佔地的要用 ctx.fix 登記。
// 房間裡的東西分兩種：固定的（腰板、柱子、燈槽、地板、桌墊…）畫死在房間裡；可以搬的（書櫃、海報、層板、窗戶…）是型錄 ITEMS 裡的一樣東西，
// layout(r, o, c, ctx) 回傳這間房間預設擺了哪些、擺在哪。ctx.items 是真的時 shell／props 只畫固定的，其他交給大樓；否則照預設擺法一起畫好。
// init(ctx) 交代工具、env(r, o, c, ctx) 給這間房間的顏色（傳給每樣東西的 parts）。
// 做法：每樣東西都是一組零件（跟 furniture.js 一樣），以「牆面座標」組好：x＝沿牆、y＝離地、z＝離牆多遠；再貼到後牆或外側牆。
let THREE, F, TW, K;
const HP = Math.PI / 2;
const P = (g, m, x, y, z, o = {}) => ({ g, m, p: [x, y, z], r: [o.rx || 0, o.ry || 0, o.rz || 0], s: [o.sx || 1, o.sy || 1, o.sz || 1] });
const GEO = new Map();
const geo = (k, f) => { if (!GEO.has(k)) { let g = f(); if (g.index) g = g.toNonIndexed(); GEO.set(k, g); } return GEO.get(k); };
const q = v => Math.round(v * 100) / 100;
// 省面數的形狀：方塊、少邊的圓柱、小球、六角片、平面、三角旗、圓環片
const bx = (w, h, d) => TW.G('b', +w.toFixed(3), +h.toFixed(3), +d.toFixed(3), 0);
const cy = (a, b, h, n = 10) => F.cy(a, b, h, n);
const ball = r => geo('ball' + r, () => new THREE.SphereGeometry(r, 10, 7));
const hexg = (r, d = 0.03) => F.cy(r, r, d, 6);
const pl = (w, h) => F.pl(+w.toFixed(3), +h.toFixed(3));
const tri = (w, h) => geo(`tri${w}_${h}`, () => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, -h); s.closePath(); return new THREE.ShapeGeometry(s); });
const tor = (R, r) => geo(`tor${R}_${r}`, () => new THREE.TorusGeometry(R, r, 6, 16));
const ring = (a, b, n = 40) => geo(`ring${a}_${b}_${n}`, () => new THREE.RingGeometry(a, b, n));
const M = (c, o) => F.M(c, o), N = (c, k) => F.N(c, k);
const mv = (ps, x = 0, y = 0, z = 0) => ps.map(p => ({ ...p, p: [p.p[0] + x, p.p[1] + y, p.p[2] + z] }));
const rnd = s => () => (s = (s * 16807 + 11) % 2147483647) / 2147483647; // 固定的亂數：每次重建都長一樣
// 配色：以中性色為主（炭灰、石板灰、暖灰、深木、米白、霧面金屬）；部門色只當小點綴
const DK = '#2b2a33', MID = '#5a5966', LT = '#e9e3d6', WOOD = '#8a6f58', WOOD2 = '#57443a', STEEL = '#8f93a0', WHITE = '#dedbd5', SLATE = '#6f7890', SAND = '#b9a58c', WARM = '#ffe2b8', GOLD = '#b89a5e';
const BK = ['#b9a58c', '#7d8496', '#9a8573', '#5f6779', '#d6cfc2', '#6f625a'];
const mute = (c, k = 0.5) => '#' + new THREE.Color(c).lerp(new THREE.Color('#8a8794'), k).getHexString(); // 部門色調淡、調灰
const chrome = () => M('#c3c8d0', { metalness: 0.45, roughness: 0.3 });

/* ================= 圖集：海報、螢幕畫面、窗外風景都畫在大畫布上；一頁只用兩個材質，畫滿了再開一頁（最多 4 頁） ================= */
const ATL = { S: 2048, MAX: 4, pages: [], slots: new Map(), of: new WeakMap() };
function newPage() {
  const cv = document.createElement('canvas'); cv.width = cv.height = ATL.S;
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const pg = { g: cv.getContext('2d'), tex: t, x: 0, y: 0, rh: 0,
    lit: new THREE.MeshStandardMaterial({ map: t, roughness: 0.75, metalness: 0, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.34 }), // 紙類：吃燈光，也稍微自己亮
    glow: new THREE.MeshBasicMaterial({ map: t, toneMapped: false }) }; // 螢幕、窗戶：自己發亮
  ATL.pages.push(pg); return pg;
}
function slot(key, w, h, draw) {
  let s = ATL.slots.get(key);
  if (s) return s;
  const pad = 4, S = ATL.S; let A = ATL.pages[ATL.pages.length - 1] || newPage();
  if (A.x + w + pad * 2 > S) { A.x = 0; A.y += A.rh; A.rh = 0; }
  if (A.y + h + pad * 2 > S) { // 這一頁畫滿了：開新的一頁；頁數用完就借同一種圖（別的顏色），再不行借第一格
    if (ATL.pages.length >= ATL.MAX) { const fam = key.split('#')[0]; for (const [k, v] of ATL.slots) if (k.split('#')[0] === fam) return v; return ATL.slots.values().next().value; }
    A = newPage();
  }
  s = { pg: A, x: A.x + pad, y: A.y + pad, w, h }; A.x += w + pad * 2; A.rh = Math.max(A.rh, h + pad * 2);
  const g = A.g; g.save(); g.translate(s.x, s.y); g.beginPath(); g.rect(-pad, -pad, w + pad * 2, h + pad * 2); g.clip();
  try { draw(g, w, h); } catch (e) { console.warn('房間圖畫失敗', key, e); }
  g.restore(); A.tex.needsUpdate = true; ATL.slots.set(key, s);
  return s;
}
// 一張貼著圖集某一格的平面
function pic(key, pw, ph, tw, th, draw) {
  const s = slot(key, tw, th, draw);
  const g = geo(`pic${key}_${pw}_${ph}`, () => { const g = new THREE.PlaneGeometry(pw, ph).toNonIndexed(), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (s.x + uv.getX(i) * s.w) / ATL.S, 1 - (s.y + (1 - uv.getY(i)) * s.h) / ATL.S); return g; });
  ATL.of.set(g, s.pg); return g;
}
// 貼著圖集的一片零件（g 是 pic() 給的平面）：LP＝紙類（吃光）、GP＝自己發亮的螢幕
const LP = (g, x, y, z, o) => P(g, ATL.of.get(g).lit, x, y, z, o), GP = (g, x, y, z, o) => P(g, ATL.of.get(g).glow, x, y, z, o);
const FONT = '"Microsoft JhengHei", "PingFang TC", "Noto Sans TC", sans-serif';
const fill = (g, w, h, c) => { g.fillStyle = c; g.fillRect(-4, -4, w + 8, h + 8); };
const grad = (g, w, h, stops, horiz) => { const s = horiz ? g.createLinearGradient(0, 0, w, 0) : g.createLinearGradient(0, 0, 0, h); stops.forEach(([p, c]) => s.addColorStop(p, c)); g.fillStyle = s; g.fillRect(-4, -4, w + 8, h + 8); };
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
const text = (g, s, x, y, px, c, o = {}) => { g.font = `${o.w || 900} ${px}px ${o.mono ? 'Consolas, monospace' : FONT}`; g.textAlign = o.a || 'center'; g.textBaseline = 'middle'; if (o.glow) { g.shadowColor = o.glow; g.shadowBlur = px * 0.35; } g.fillStyle = c; g.fillText(s, x, y); g.shadowBlur = 0; };
const circ = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
// 手把圖示（海報、標誌用）
function padIcon(g, x, y, s, c) {
  g.fillStyle = '#fff4e2'; rr(g, x - s * 0.95, y - s * 0.45, s * 1.9, s * 0.9, s * 0.42); g.fill();
  g.fillStyle = '#23212e'; g.fillRect(x - s * 0.62, y - s * 0.07, s * 0.36, s * 0.13); g.fillRect(x - s * 0.505, y - s * 0.19, s * 0.13, s * 0.37);
  g.shadowColor = c; g.shadowBlur = s * 0.3; circ(g, x + s * 0.42, y - s * 0.12, s * 0.1, c); circ(g, x + s * 0.6, y + s * 0.06, s * 0.1, c); g.shadowBlur = 0;
}
function skyline(g, w, h, y0, col, win, seed, lo = 0.25, hi = 0.6) {
  const R = rnd(seed); let x = -6;
  while (x < w + 6) { const bw = w * (0.06 + R() * 0.08), bh = h * (lo + R() * (hi - lo)); g.fillStyle = col; g.fillRect(x, y0 - bh, bw, bh + 8); if (R() < 0.3) g.fillRect(x + bw * 0.4, y0 - bh - h * 0.06, bw * 0.12, h * 0.07);
    if (win) { g.fillStyle = win; for (let yy = y0 - bh + 8; yy < y0 - 6; yy += 12) for (let xx = x + 5; xx < x + bw - 6; xx += 10) if (R() < 0.55) g.fillRect(xx, yy, 5, 6); }
    x += bw + 2; }
}
const PAPER = '#e6e0d4', INK = '#2e2d36', CHAR = '#26252e', GREY = '#8d8b98';
const ART = {
  // 窗外：淡淡的天空、雲、遠方的大樓（顏色壓低，不搶戲）
  sky(g, w, h) {
    grad(g, w, h, [[0, '#7f9fc4'], [0.65, '#b9cde0'], [1, '#dfe7ee']]);
    const R = rnd(7);
    for (let k = 0; k < 4; k++) { const x = w * (0.1 + k * 0.27 + R() * 0.08), y = h * (0.16 + R() * 0.3), s = h * (0.07 + R() * 0.05); for (const [dx, dy, rs] of [[0, 0, 1], [1.1, 0.15, 0.8], [-1.0, 0.2, 0.7], [0.4, -0.5, 0.75]]) circ(g, x + dx * s, y + dy * s, s * rs, '#eef2f6'); g.fillRect(x - s * 1.7, y + s * 0.3, s * 3.5, s * 0.65); }
    skyline(g, w, h, h, '#93a8c2', null, 11, 0.12, 0.32); skyline(g, w, h, h, '#74889f', '#c9d6e4', 23, 0.06, 0.2);
  },
  // 窗外：傍晚
  dusk(g, w, h) {
    grad(g, w, h, [[0, '#4a4a72'], [0.5, '#8d7592'], [0.8, '#d6a08c'], [1, '#ecc9a0']]);
    circ(g, w * 0.7, h * 0.72, h * 0.14, '#f6e3c0'); skyline(g, w, h, h, '#5f587c', null, 5, 0.2, 0.5); skyline(g, w, h, h, '#3a3654', '#e9cfa0', 17, 0.1, 0.36);
  },
  // 窗外：夜晚的城市
  night(g, w, h) {
    grad(g, w, h, [[0, '#15162a'], [0.6, '#2a2d4c'], [1, '#4a4a6e']]);
    const R = rnd(9); for (let k = 0; k < 30; k++) circ(g, R() * w, R() * h * 0.6, 0.8 + R() * 1.1, '#c9cfe0'); circ(g, w * 0.22, h * 0.24, h * 0.09, '#efe8d4');
    skyline(g, w, h, h, '#343856', '#aab4cc', 31, 0.25, 0.6); skyline(g, w, h, h, '#1c1d30', '#e9cfa0', 41, 0.1, 0.4);
  },
  // 海報：只用紙色／炭灰＋一個點綴色（ac）
  poster(g, w, h, kind, ac) {
    const cx = w / 2, dark = ['esports', 'gg', 'rocket', 'atom', 'wheel', 'code', 'pixel', 'map', 'fit'].includes(kind), bg = dark ? CHAR : PAPER, ink = dark ? PAPER : INK;
    fill(g, w, h, bg); g.strokeStyle = dark ? 'rgba(255,255,255,.14)' : 'rgba(0,0,0,.12)'; g.lineWidth = 3; g.strokeRect(9, 9, w - 18, h - 18);
    if (kind === 'esports') { padIcon(g, cx, h * 0.42, w * 0.28, ac); text(g, 'PLAY', cx, h * 0.84, w * 0.17, ink); }
    else if (kind === 'gg') { text(g, 'GG', cx, h * 0.42, w * 0.46, ink); g.fillStyle = ac; g.fillRect(w * 0.3, h * 0.64, w * 0.4, 5); text(g, 'WELL PLAYED', cx, h * 0.78, w * 0.075, GREY); }
    else if (kind === 'play') { g.fillStyle = ac; g.beginPath(); g.moveTo(cx - w * 0.14, h * 0.22); g.lineTo(cx + w * 0.2, h * 0.4); g.lineTo(cx - w * 0.14, h * 0.58); g.fill(); text(g, 'PRESS', cx, h * 0.74, w * 0.12, ink); text(g, 'START', cx, h * 0.86, w * 0.12, GREY); }
    else if (kind === 'rocket') { const R = rnd(4); for (let k = 0; k < 18; k++) circ(g, R() * w, R() * h * 0.75, 1 + R() * 1.2, GREY); g.save(); g.translate(cx, h * 0.42); g.rotate(0.5); g.fillStyle = PAPER; g.beginPath(); g.ellipse(0, 0, w * 0.1, w * 0.24, 0, 0, 7); g.fill(); circ(g, 0, -w * 0.06, w * 0.045, CHAR); g.fillStyle = GREY; g.beginPath(); g.moveTo(-w * 0.09, w * 0.12); g.lineTo(-w * 0.18, w * 0.26); g.lineTo(-w * 0.05, w * 0.21); g.fill(); g.beginPath(); g.moveTo(w * 0.09, w * 0.12); g.lineTo(w * 0.18, w * 0.26); g.lineTo(w * 0.05, w * 0.21); g.fill(); g.fillStyle = ac; g.beginPath(); g.moveTo(-w * 0.045, w * 0.24); g.lineTo(0, w * 0.4); g.lineTo(w * 0.045, w * 0.24); g.fill(); g.restore(); text(g, 'SHIP IT', cx, h * 0.87, w * 0.13, ink); }
    else if (kind === 'bug') { circ(g, cx, h * 0.4, w * 0.2, INK); circ(g, cx, h * 0.4 - w * 0.2, w * 0.09, INK); g.fillStyle = PAPER; g.fillRect(cx - 2, h * 0.4 - w * 0.12, 4, w * 0.32); g.strokeStyle = ac; g.lineWidth = 8; g.beginPath(); g.arc(cx, h * 0.38, w * 0.33, 0, 7); g.stroke(); g.beginPath(); g.moveTo(cx - w * 0.23, h * 0.38 - w * 0.23); g.lineTo(cx + w * 0.23, h * 0.38 + w * 0.23); g.stroke(); text(g, '零臭蟲', cx, h * 0.85, w * 0.15, INK); }
    else if (kind === 'atom') { g.strokeStyle = PAPER; g.lineWidth = 3; for (let k = 0; k < 3; k++) { g.save(); g.translate(cx, h * 0.42); g.rotate(k * Math.PI / 3); g.beginPath(); g.ellipse(0, 0, w * 0.34, w * 0.12, 0, 0, 7); g.stroke(); g.restore(); } circ(g, cx, h * 0.42, w * 0.065, ac); text(g, '好奇心', cx, h * 0.86, w * 0.14, ink); }
    else if (kind === 'aa') { text(g, 'Aa', cx, h * 0.36, w * 0.5, INK); [INK, GREY, '#b9b5ae', ac].forEach((s, k) => { g.fillStyle = s; g.fillRect(w * 0.14 + k * w * 0.18, h * 0.68, w * 0.18, h * 0.1); }); text(g, 'DESIGN SYSTEM', cx, h * 0.89, w * 0.068, GREY); }
    else if (kind === 'wheel') { const A = new THREE.Color(ac), Gc = new THREE.Color(PAPER); for (let k = 0; k < 12; k++) { g.fillStyle = '#' + Gc.clone().lerp(A, k / 11).getHexString(); g.beginPath(); g.moveTo(cx, h * 0.42); g.arc(cx, h * 0.42, w * 0.34, k / 12 * 6.283, (k + 1) / 12 * 6.283 + 0.02); g.fill(); } circ(g, cx, h * 0.42, w * 0.15, CHAR); text(g, '配色', cx, h * 0.87, w * 0.14, ink); }
    else if (kind === 'code') { text(g, '</>', cx, h * 0.33, w * 0.34, ac, { mono: 1 }); const R = rnd(8); for (let k = 0; k < 6; k++) { g.fillStyle = k % 3 ? '#55535f' : GREY; g.fillRect(w * (0.14 + (k % 3) * 0.06), h * (0.6 + k * 0.05), w * (0.25 + R() * 0.4), h * 0.02); } }
    else if (kind === 'peak') { circ(g, w * 0.68, h * 0.3, w * 0.11, ac); g.fillStyle = '#8d8b98'; g.beginPath(); g.moveTo(9, h - 9); g.lineTo(w * 0.36, h * 0.4); g.lineTo(w * 0.7, h - 9); g.fill(); g.fillStyle = '#4a4855'; g.beginPath(); g.moveTo(w * 0.3, h - 9); g.lineTo(w * 0.7, h * 0.54); g.lineTo(w - 9, h - 9); g.fill(); }
    else if (kind === 'wave') { ['#b9b5ae', '#8d8b98', '#55535f', INK].forEach((s, k) => { g.fillStyle = s; g.beginPath(); g.moveTo(9, h - 9); for (let x = 9; x <= w - 9; x += 6) g.lineTo(x, h * (0.36 + k * 0.15) + Math.sin(x / w * 6.3 + k * 1.3) * h * 0.05); g.lineTo(w - 9, h - 9); g.fill(); }); circ(g, w * 0.3, h * 0.2, w * 0.08, ac); }
    else if (kind === 'pixel') { const px = ['00100000100', '00010001000', '00111111100', '01101110110', '11111111111', '10111111101', '10100000101', '00011011000'], s = w * 0.065, x0 = cx - s * 5.5, y0 = h * 0.2; g.fillStyle = ac; px.forEach((row, j) => [...row].forEach((v, i) => { if (v === '1') g.fillRect(x0 + i * s, y0 + j * s, s + 0.5, s + 0.5); })); text(g, 'HI-SCORE', cx, h * 0.76, w * 0.1, GREY, { mono: 1 }); text(g, '999999', cx, h * 0.87, w * 0.12, ink, { mono: 1 }); }
    else if (kind === 'table') { const s = (w - 30) / 10; for (let j = 0; j < 7; j++) for (let i = 0; i < 10; i++) { if (j < 3 && i > 1 && i < 8 - j) continue; g.fillStyle = (i * 7 + j * 3) % 11 === 0 ? ac : (i + j) % 3 ? '#c9c4ba' : '#a9a6ae'; g.fillRect(15 + i * s, h * 0.22 + j * s, s - 3, s - 3); } text(g, '元素週期表', cx, h * 0.12, w * 0.09, INK); }
    else if (kind === 'map') { const R = rnd(12), blobs = [[0.22, 0.34, 0.14], [0.27, 0.62, 0.09], [0.5, 0.3, 0.1], [0.53, 0.55, 0.11], [0.72, 0.32, 0.16], [0.82, 0.68, 0.07]]; for (let j = 0; j < 22; j++) for (let i = 0; i < 40; i++) { const x = (i + 0.5) / 40, y = (j + 0.5) / 22; if (blobs.some(([bx0, by0, br]) => Math.hypot((x - bx0) * 1.6, y - by0) < br * (0.9 + R() * 0.3))) circ(g, x * w, y * h, w * 0.007, GREY); } for (const [x, y] of [[0.24, 0.36], [0.52, 0.3], [0.76, 0.36]]) { circ(g, x * w, y * h, w * 0.016, ac); g.strokeStyle = ac; g.lineWidth = 2; g.beginPath(); g.arc(x * w, y * h, w * 0.035, 0, 7); g.stroke(); } }
    else if (kind === 'jersey') { g.fillStyle = '#55535f'; g.beginPath(); g.moveTo(w * 0.3, h * 0.14); g.lineTo(w * 0.1, h * 0.25); g.lineTo(w * 0.17, h * 0.4); g.lineTo(w * 0.27, h * 0.35); g.lineTo(w * 0.27, h * 0.86); g.lineTo(w * 0.73, h * 0.86); g.lineTo(w * 0.73, h * 0.35); g.lineTo(w * 0.83, h * 0.4); g.lineTo(w * 0.9, h * 0.25); g.lineTo(w * 0.7, h * 0.14); g.quadraticCurveTo(cx, h * 0.25, w * 0.3, h * 0.14); g.fill(); text(g, '07', cx, h * 0.6, w * 0.28, PAPER); g.fillStyle = ac; g.fillRect(w * 0.27, h * 0.4, w * 0.46, 5); }
    else if (kind === 'fit') { text(g, '再一下', cx, h * 0.38, w * 0.24, ink); g.fillStyle = ac; g.fillRect(w * 0.25, h * 0.58, w * 0.5, 5); text(g, 'ONE MORE REP', cx, h * 0.72, w * 0.08, GREY); }
    else if (kind === 'cert') { g.strokeStyle = '#a8905e'; g.lineWidth = 4; g.strokeRect(14, 14, w - 28, h - 28); text(g, '最佳團隊', cx, h * 0.3, w * 0.14, INK); g.fillStyle = '#b9b5ae'; for (let k = 0; k < 3; k++) g.fillRect(w * 0.22, h * (0.46 + k * 0.08), w * 0.56, 3); circ(g, cx, h * 0.8, w * 0.08, '#a8905e'); circ(g, cx, h * 0.8, w * 0.05, '#cdb98a'); }
    else padIcon(g, cx, h * 0.45, w * 0.28, ac);
  },
  // 橫幅（大字）、小名牌
  banner(g, w, h, s, ac) { fill(g, w, h, CHAR); g.fillStyle = ac; g.fillRect(-4, h - 12, w + 8, 16); text(g, s, w / 2, h * 0.46, h * 0.5, PAPER); },
  plaque(g, w, h, s) { grad(g, w, h, [[0, '#3a332e'], [1, '#2a2522']]); g.strokeStyle = '#a8905e'; g.lineWidth = 3; g.strokeRect(6, 6, w - 12, h - 12); text(g, s, w / 2, h * 0.53, h * 0.52, '#d9c79a'); },
  // 螢幕：儀表板（長條、折線、圓環、數字）
  dash(g, w, h, c, seed = 1) {
    fill(g, w, h, '#1c1c26'); const R = rnd(seed), card = (x, y, cw, ch) => { g.fillStyle = '#2a2a37'; rr(g, x, y, cw, ch, 8); g.fill(); };
    card(w * 0.03, h * 0.06, w * 0.56, h * 0.52); card(w * 0.62, h * 0.06, w * 0.35, h * 0.52); card(w * 0.03, h * 0.64, w * 0.94, h * 0.3);
    for (let k = 0; k < 8; k++) { const bh = h * (0.1 + R() * 0.3); g.fillStyle = k % 3 ? '#6f7890' : c; g.fillRect(w * (0.07 + k * 0.064), h * 0.53 - bh, w * 0.04, bh); }
    g.lineWidth = 12; g.strokeStyle = '#3a3a4a'; g.beginPath(); g.arc(w * 0.795, h * 0.32, h * 0.15, 0, 7); g.stroke(); g.strokeStyle = c; g.beginPath(); g.arc(w * 0.795, h * 0.32, h * 0.15, -1.57, 1.9 + R()); g.stroke(); text(g, 72 + Math.floor(R() * 25) + '%', w * 0.795, h * 0.32, h * 0.09, '#d6d3dc');
    g.strokeStyle = '#b9b5c4'; g.lineWidth = 4; g.beginPath(); for (let k = 0; k <= 16; k++) { const x = w * (0.06 + k * 0.055), y = h * (0.86 - R() * 0.14 - k * 0.004); k ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
  },
  // 螢幕：終端機（一行一行的程式）
  term(g, w, h, c, seed = 1) {
    fill(g, w, h, '#15161c'); g.fillStyle = '#23242e'; g.fillRect(-4, -4, w + 8, h * 0.1 + 4); ['#8d8b98', '#6f6d7a', '#55535f'].forEach((s, k) => circ(g, 14 + k * 16, h * 0.05, 5, s));
    const R = rnd(seed), cs = ['#9a98a6', '#9a98a6', '#c9c6d2', '#6f7890', c], lh = h * 0.064;
    for (let j = 0; j < 12; j++) { let x = w * 0.05 + (R() < 0.4 ? w * 0.06 : 0) + (R() < 0.2 ? w * 0.06 : 0); const n = 1 + Math.floor(R() * 4); for (let k = 0; k < n && x < w * 0.9; k++) { const lw = w * (0.05 + R() * 0.2); g.fillStyle = cs[Math.floor(R() * cs.length)]; g.fillRect(x, h * 0.16 + j * lh, lw, lh * 0.42); x += lw + w * 0.02; } }
    g.fillStyle = c; g.fillRect(w * 0.05, h * 0.16 + 12 * lh, w * 0.03, lh * 0.5);
  },
  // 螢幕：簡報
  slides(g, w, h, c) {
    fill(g, w, h, '#dcd9d2'); g.fillStyle = '#2e2d36'; g.fillRect(-4, -4, w + 8, h * 0.17 + 4); text(g, '本週進度', w * 0.05, h * 0.09, h * 0.085, '#e6e0d4', { a: 'left' }); g.fillStyle = c; g.fillRect(-4, h * 0.17, w + 8, 5);
    const cs = [c, '#55535f', '#8d8b98', '#b9b5ae']; let a = -1.57; [0.36, 0.26, 0.22, 0.16].forEach((v, k) => { g.fillStyle = cs[k]; g.beginPath(); g.moveTo(w * 0.24, h * 0.6); g.arc(w * 0.24, h * 0.6, h * 0.26, a, a + v * 6.283); g.fill(); a += v * 6.283; }); circ(g, w * 0.24, h * 0.6, h * 0.11, '#dcd9d2');
    [0.5, 0.74, 0.62, 0.9].forEach((v, k) => { g.fillStyle = '#c4c0b8'; rr(g, w * 0.5, h * (0.32 + k * 0.15), w * 0.44, h * 0.07, 6); g.fill(); g.fillStyle = k === 3 ? c : '#55535f'; rr(g, w * 0.5, h * (0.32 + k * 0.15), w * 0.44 * v, h * 0.07, 6); g.fill(); });
  },
  // 手機、平板畫面
  phone(g, w, h, k, c) {
    fill(g, w, h, k % 2 ? '#d6d3cc' : '#2a2a37'); const fg = k % 2 ? '#2e2d36' : '#d6d3cc';
    g.fillStyle = k % 3 === 0 ? c : '#8d8b98'; rr(g, w * 0.1, h * 0.08, w * 0.8, h * 0.22, 6); g.fill(); g.globalAlpha = 0.55; for (let j = 0; j < 3; j++) { g.fillStyle = fg; rr(g, w * 0.1, h * (0.38 + j * 0.15), w * 0.8, h * 0.09, 5); g.fill(); } g.globalAlpha = 1;
    g.fillStyle = k % 3 === 1 ? c : '#6f7890'; rr(g, w * 0.25, h * 0.86, w * 0.5, h * 0.07, 6); g.fill();
  },
  // 咖啡廳的黑板菜單
  menu(g, w, h) {
    fill(g, w, h, '#2a2c2b'); g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 3; g.strokeRect(8, 8, w - 16, h - 16); text(g, '今日菜單', w / 2, h * 0.15, h * 0.12, '#e6dcc0');
    ['拿鐵', '珍珠奶茶', '抹茶歐蕾', '美式'].forEach((s, k) => { text(g, s, w * 0.1, h * (0.36 + k * 0.15), h * 0.08, '#d6d3cc', { a: 'left', w: 700 }); g.fillStyle = 'rgba(255,255,255,.3)'; for (let x = w * 0.56; x < w * 0.74; x += 8) g.fillRect(x, h * (0.37 + k * 0.15), 3, 3); text(g, String(45 + k * 10), w * 0.9, h * (0.36 + k * 0.15), h * 0.08, '#e6dcc0', { a: 'right', w: 700 }); });
  },
  // 白板上的流程圖
  flow(g, w, h, c) {
    fill(g, w, h, '#e9e7e2'); g.lineWidth = 4; const box = (x, y, col) => { g.strokeStyle = col; rr(g, x * w - w * 0.09, y * h - h * 0.07, w * 0.18, h * 0.14, 8); g.stroke(); g.fillStyle = col; g.fillRect(x * w - w * 0.05, y * h - 3, w * 0.1, 5); };
    [[0.15, 0.25, INK], [0.42, 0.25, c], [0.7, 0.25, INK], [0.7, 0.68, '#6f7890'], [0.42, 0.68, INK]].forEach(([x, y, col]) => box(x, y, col));
    g.strokeStyle = '#55535f'; g.lineWidth = 3; [[0.24, 0.25, 0.33, 0.25], [0.51, 0.25, 0.61, 0.25], [0.7, 0.32, 0.7, 0.61], [0.61, 0.68, 0.51, 0.68]].forEach(([a, b, c2, d]) => { g.beginPath(); g.moveTo(a * w, b * h); g.lineTo(c2 * w, d * h); g.stroke(); circ(g, c2 * w, d * h, 5, '#55535f'); });
    g.strokeStyle = c; g.beginPath(); g.arc(w * 0.17, h * 0.7, h * 0.13, 0, 7); g.stroke(); g.fillStyle = '#a9a6ae'; for (let k = 0; k < 3; k++) g.fillRect(w * 0.84, h * (0.5 + k * 0.08), w * 0.12, 4);
  },
  // 洞洞板
  peg(g, w, h) { fill(g, w, h, '#4a4855'); g.fillStyle = '#2e2d36'; for (let y = 10; y < h; y += 16) for (let x = 10; x < w; x += 16) { g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); } },
  // 鏡子（斜斜的反光）
  mirror(g, w, h) { grad(g, w, h, [[0, '#6f7a90'], [0.5, '#525b72'], [1, '#3c4259']]); g.fillStyle = 'rgba(255,255,255,.13)'; for (const x of [0.12, 0.2, 0.62]) { g.beginPath(); g.moveTo(w * x, h + 4); g.lineTo(w * (x + 0.22), -4); g.lineTo(w * (x + (x > 0.5 ? 0.34 : 0.27)), -4); g.lineTo(w * (x + (x > 0.5 ? 0.12 : 0.05)), h + 4); g.fill(); } },
  // 門口踏墊
  mat(g, w, h, c) { fill(g, w, h, '#33323c'); g.strokeStyle = '#6f6d7a'; g.lineWidth = 5; rr(g, 10, 10, w - 20, h - 20, 10); g.stroke(); text(g, 'WELCOME', w / 2, h * 0.52, h * 0.28, '#c9c4ba'); g.fillStyle = c; g.fillRect(w * 0.42, h * 0.78, w * 0.16, 4); },
};
const poster = (kind, ac, pw, ph) => pic(`po_${kind}${pw > ph ? 'w' : ''}_${kind === 'cert' ? '' : ac}`, pw, ph, 160, Math.round(160 * ph / pw), (g, w, h) => ART.poster(g, w, h, kind, ac));

/* ================= 小零件（牆面座標，原點在物件中心或底部，z=0 是牆面） ================= */
// 有框的畫：lit＝紙（吃光）、否則是發光的螢幕
const framed = (g, w, h, col = DK, lit = true, d = 0.03) => [P(bx(w + 0.07, h + 0.07, d), M(col), 0, 0, d / 2), (lit ? LP : GP)(g, 0, 0, d + 0.003)];
const post = (kind, ac, w, h, col = DK) => framed(poster(kind, ac, w, h), w, h, col);
// 霓虹管：沿著點連起來
function tube(col, pts, t = 0.024, k = 0.9, z = 0.03) {
  const m = N(col, k), ps = [];
  for (let i = 0; i < pts.length - 1; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], L = Math.hypot(x1 - x0, y1 - y0); if (L < 1e-4) continue; ps.push(P(bx(q(L + t * 0.7), t, t), m, (x0 + x1) / 2, (y0 + y1) / 2, z, { rz: Math.atan2(y1 - y0, x1 - x0) })); }
  return ps;
}
const arc = (cx, cy0, r, a0, a1, n = 10, ry = r) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + Math.cos(a) * r, cy0 + Math.sin(a) * ry]; });
const GRN = ['#6f8f6a', '#86a37f', '#5c7a5a'], POT = ['#d6cfc2', '#a98f7c', '#6f7890'];
// 小東西（放在層板上；原點在底部中心）
const IT = {
  books(n, seed, lean = true) { const R = rnd(seed), ps = []; let x = 0; for (let k = 0; k < n; k++) { const w = 0.04 + R() * 0.025, h = 0.17 + R() * 0.08, last = lean && k === n - 1; ps.push(P(bx(w, h, 0.13), M(BK[Math.floor(R() * BK.length)]), x + w / 2 + (last ? 0.035 : 0), h / 2 - (last ? 0.005 : 0), 0, last ? { rz: -0.3 } : {})); x += w + 0.004; } return mv(ps, -x / 2); },
  stack(seed) { const R = rnd(seed); return [0, 1, 2].map(k => P(bx(0.2 - k * 0.02, 0.04, 0.13), M(BK[Math.floor(R() * BK.length)]), (R() - 0.5) * 0.02, 0.02 + k * 0.042, 0, { ry: (R() - 0.5) * 0.3 })); },
  plant(k = 0) { return [P(cy(0.06, 0.045, 0.09), M(POT[k % 3]), 0, 0.045, 0), P(ball(0.08), M(GRN[0]), 0, 0.15, 0), P(ball(0.06), M(GRN[1]), 0.05, 0.2, 0.02), P(ball(0.05), M(GRN[1]), -0.05, 0.19, -0.01)]; },
  vine(k = 0) { const ps = [P(cy(0.07, 0.05, 0.09), M(POT[k % 3]), 0, 0.045, 0), P(ball(0.085), M(GRN[0]), 0, 0.13, 0.01)]; [[-0.06, 0.02, 0.07], [-0.07, -0.08, 0.085], [-0.06, -0.19, 0.09], [0.07, 0.0, 0.07], [0.08, -0.11, 0.085], [0.07, -0.24, 0.09], [0.075, -0.35, 0.09]].forEach(([x, y, z], i) => ps.push(P(ball(0.045), M(GRN[1 + i % 2]), x, y + 0.05, z, { sy: 1.2 }))); return ps; },
  cactus() { return [P(cy(0.055, 0.045, 0.07), M(POT[1]), 0, 0.035, 0), P(ball(0.05), M(GRN[2]), 0, 0.12, 0, { sy: 1.6 }), P(ball(0.028), M(GRN[0]), 0.05, 0.13, 0, { sy: 1.5 })]; },
  figure(col) { return [P(ball(0.07), M(MID), 0, 0.065, 0, { sy: 0.9 }), P(ball(0.075), M(LT), 0, 0.17, 0), P(bx(0.11, 0.045, 0.03), M('#23212e'), 0, 0.175, 0.06), P(bx(0.02, 0.02, 0.01), N(col, 1), -0.025, 0.176, 0.077), P(bx(0.02, 0.02, 0.01), N(col, 1), 0.025, 0.176, 0.077), P(cy(0, 0.025, 0.05, 6), M(MID), -0.045, 0.255, 0), P(cy(0, 0.025, 0.05, 6), M(MID), 0.045, 0.255, 0)]; },
  trophy(col = GOLD) { const G = M(col, { metalness: 0.5, roughness: 0.35 }); return [P(bx(0.1, 0.04, 0.1), M(DK), 0, 0.02, 0), P(cy(0.015, 0.03, 0.06, 8), G, 0, 0.07, 0), P(cy(0.06, 0.03, 0.1, 10), G, 0, 0.15, 0), P(tor(0.045, 0.01), G, -0.06, 0.15, 0), P(tor(0.045, 0.01), G, 0.06, 0.15, 0)]; },
  cup(col = LT) { return [P(cy(0.035, 0.028, 0.07, 10), M(col), 0, 0.035, 0), P(tor(0.02, 0.006), M(col), 0.04, 0.035, 0)]; },
  jar(col = SAND) { return [P(cy(0.045, 0.045, 0.11, 10), M(col), 0, 0.055, 0), P(cy(0.047, 0.047, 0.02, 10), M(WOOD2), 0, 0.12, 0)]; },
  box(col = '#8f8577', w = 0.2, h = 0.14) { return [P(bx(w, h, 0.15), M(col), 0, h / 2, 0), P(bx(w * 0.4, 0.045, 0.006), M(LT), 0, h * 0.55, 0.077), P(bx(w + 0.004, 0.02, 0.154), M(F.shade(col, 0.82)), 0, h - 0.012, 0)]; },
  globe() { return [P(cy(0.045, 0.055, 0.02, 10), M(MID), 0, 0.01, 0), P(cy(0.008, 0.008, 0.05, 6), M(MID), 0, 0.04, 0), P(ball(0.065), M(SLATE), 0, 0.12, 0), P(ball(0.03), M(SAND), 0.03, 0.14, 0.04, { sz: 0.5 }), P(ball(0.025), M(SAND), -0.03, 0.1, 0.045, { sz: 0.5 })]; },
  flask(col) { return [P(cy(0.02, 0.06, 0.1, 10), M('#c9d3da', { transparent: true, opacity: 0.5 }), 0, 0.05, 0), P(cy(0.035, 0.058, 0.05, 10), M(col), 0, 0.027, 0), P(cy(0.02, 0.02, 0.06, 8), M('#c9d3da', { transparent: true, opacity: 0.5 }), 0, 0.13, 0)]; },
  cans(seed) { const R = rnd(seed); return [0, 1, 2].map(k => P(cy(0.035, 0.035, 0.09 + (k % 2) * 0.03, 10), M(BK[Math.floor(R() * 6)]), (k - 1) * 0.085, 0.045 + (k % 2) * 0.015, (k % 2) * 0.02)).concat([P(cy(0.008, 0.008, 0.12, 6), M(WOOD), 0.02, 0.15, 0.02, { rz: 0.3 })]); },
  cases(seed, n = 5, ac = SLATE) { const R = rnd(seed), cs = [DK, MID, SLATE, LT, ac], ps = []; for (let k = 0; k < n; k++) ps.push(P(bx(0.028, 0.2, 0.13), M(cs[Math.floor(R() * 5)]), (k - (n - 1) / 2) * 0.032, 0.1, 0)); return ps; },
  console(ac) { return [P(bx(0.26, 0.05, 0.15), M(WHITE), 0, 0.025, 0), P(bx(0.2, 0.008, 0.01), N(ac, 0.9), 0, 0.03, 0.076), P(bx(0.11, 0.035, 0.07), M(DK), 0.02, 0.07, 0.01, { ry: 0.3 })]; },
  frame(kind, ac) { return mv(post(kind, ac, 0.16, 0.22, WOOD2), 0, 0.13, -0.03).map(p => ({ ...p, r: [-0.12, 0, 0] })); },
  speaker() { return [P(bx(0.13, 0.2, 0.12), M(DK), 0, 0.1, 0), P(cy(0.04, 0.04, 0.01, 12), M(MID), 0, 0.07, 0.061, { rx: HP }), P(cy(0.022, 0.022, 0.01, 10), M(MID), 0, 0.15, 0.061, { rx: HP })]; },
  ball(col = '#b9805c') { return [P(ball(0.085), M(col), 0, 0.085, 0), P(tor(0.086, 0.005), M(DK), 0, 0.085, 0, { ry: HP })]; },
  towels() { return [0, 1, 2].map(k => P(F.rb(0.2, 0.05, 0.14, 0.02), M([LT, SLATE, LT][k]), 0, 0.027 + k * 0.052, 0)); },
  bottle(col = SLATE) { return [P(cy(0.03, 0.03, 0.14, 8), M(col), 0, 0.07, 0), P(cy(0.014, 0.028, 0.035, 8), M(col), 0, 0.157, 0), P(cy(0.016, 0.016, 0.02, 8), M(LT), 0, 0.18, 0)]; },
};
// 層板：板子、兩個托架、底下的燈條、上面一排小東西（items＝[[x, 零件], ...]）
function shelf(w, items = [], col = WOOD2, led = null, d = 0.2) {
  const ps = [P(bx(w, 0.035, d), M(col), 0, 0, d / 2), P(bx(w, 0.012, 0.012), M(F.tint(col, 0.15)), 0, 0.012, d - 0.004)];
  for (const s of [-1, 1]) ps.push(P(bx(0.03, 0.11, 0.03), M(DK), s * (w / 2 - 0.12), -0.07, 0.015), P(bx(0.03, 0.03, d * 0.7), M(DK), s * (w / 2 - 0.12), -0.03, d * 0.35));
  if (led) ps.push(P(bx(w - 0.1, 0.012, 0.012), N(led, 0.8), 0, -0.024, d - 0.03));
  for (const [x, it] of items) ps.push(...mv(it, x, 0.0175, d / 2));
  return ps;
}
// 窗戶：窗框、窗外風景、十字窗格、窗台、捲簾
function windowW(w, h, view = 'sky', blind = 0.25, sill = true, col = '#c9c5cf') {
  const fr = M(col), ps = [P(bx(w + 0.12, h + 0.12, 0.05), fr, 0, 0, 0.025), GP(pic('win_' + view, w, h, 384, Math.round(384 * h / w), ART[view]), 0, 0, 0.053),
    P(bx(0.035, h, 0.02), fr, 0, 0, 0.062), P(bx(w, 0.03, 0.02), fr, 0, h * 0.12, 0.062)];
  if (sill) ps.push(P(bx(w + 0.24, 0.04, 0.13), fr, 0, -h / 2 - 0.07, 0.065), P(bx(w + 0.16, 0.05, 0.05), M('#a9a5b2'), 0, -h / 2 - 0.115, 0.025));
  if (blind) { ps.push(P(bx(w + 0.08, 0.07, 0.07), M('#a9a5b2'), 0, h / 2 + 0.05, 0.06)); const n = Math.max(2, Math.round(h * blind / 0.07)); for (let k = 0; k < n; k++) ps.push(P(bx(w - 0.02, 0.05, 0.012), M(k % 2 ? '#d6d2dc' : '#c4c0cc'), 0, h / 2 - 0.03 - k * 0.07, 0.072, { rx: 0.25 })); ps.push(P(bx(0.008, h * 0.5, 0.008), M(LT), w / 2 - 0.08, h / 2 - h * 0.25, 0.085), P(ball(0.018), M(LT), w / 2 - 0.08, h / 2 - h * 0.5, 0.085)); }
  return ps;
}
// 冷氣
const acUnit = () => [P(F.rb(0.95, 0.3, 0.2, 0.06), M(WHITE), 0, 0, 0.1), P(bx(0.8, 0.03, 0.03), M('#3a3a46'), 0, -0.1, 0.2), P(bx(0.82, 0.012, 0.06), M('#c4c0cc'), 0, -0.13, 0.2, { rx: 0.5 }), P(bx(0.7, 0.006, 0.01), M('#b9b5c0'), 0, 0.04, 0.202), P(bx(0.7, 0.006, 0.01), M('#b9b5c0'), 0, 0.075, 0.202), P(bx(0.03, 0.012, 0.01), N('#9fe0b0', 1), 0.38, -0.04, 0.202)];
// 時鐘
function clock(col = DK, face = WHITE, hh = 10, mm = 10) {
  const ps = [P(cy(0.2, 0.2, 0.035, 24), M(col), 0, 0, 0.018, { rx: HP }), P(cy(0.17, 0.17, 0.01, 24), M(face), 0, 0, 0.037, { rx: HP }), P(cy(0.015, 0.015, 0.02, 8), M(DK), 0, 0, 0.045, { rx: HP })];
  for (let k = 0; k < 12; k += 3) ps.push(P(bx(0.012, 0.035, 0.004), M(DK), Math.sin(k / 12 * 6.283) * 0.14, Math.cos(k / 12 * 6.283) * 0.14, 0.043, { rz: -k / 12 * 6.283 }));
  const ah = -(hh + mm / 60) / 12 * 6.283, am = -mm / 60 * 6.283;
  ps.push(P(bx(0.018, 0.09, 0.006), M(DK), -Math.sin(ah) * 0.04, Math.cos(ah) * 0.04, 0.045, { rz: ah }), P(bx(0.012, 0.13, 0.006), M(DK), -Math.sin(am) * 0.06, Math.cos(am) * 0.06, 0.048, { rz: am }));
  return ps;
}
// 開關、插座、出風口、滅火器、壁燈
const switchP = () => [P(bx(0.09, 0.13, 0.012), M(WHITE), 0, 0, 0.006), P(bx(0.03, 0.05, 0.01), M('#b9b5c0'), -0.02, 0, 0.014), P(bx(0.03, 0.05, 0.01), M('#b9b5c0'), 0.02, 0.004, 0.016, { rx: 0.2 })];
const socket = () => [P(bx(0.1, 0.1, 0.012), M(WHITE), 0, 0, 0.006), P(bx(0.012, 0.03, 0.004), M(DK), -0.018, 0.005, 0.013), P(bx(0.012, 0.03, 0.004), M(DK), 0.018, 0.005, 0.013)];
const vent = (w = 0.5, h = 0.22) => { const ps = [P(bx(w, h, 0.02), M('#4a4955'), 0, 0, 0.01)]; for (let k = 0; k < 4; k++) ps.push(P(bx(w - 0.06, 0.018, 0.012), M('#2a2a33'), 0, -h / 2 + 0.04 + k * (h - 0.08) / 3, 0.022, { rx: 0.4 })); return ps; };
const extinguisher = () => [P(bx(0.18, 0.18, 0.01), M('#a8483f'), 0, 0.62, 0.005), P(bx(0.06, 0.1, 0.006), M(WHITE), 0, 0.62, 0.012), P(cy(0.06, 0.06, 0.32, 12), M('#a8483f'), 0, 0.2, 0.085), P(ball(0.06), M('#a8483f'), 0, 0.36, 0.085, { sy: 0.5 }), P(cy(0.02, 0.02, 0.07, 8), M(DK), 0, 0.41, 0.085), P(bx(0.1, 0.02, 0.03), M(DK), 0.02, 0.45, 0.085), P(bx(0.14, 0.03, 0.05), M(STEEL), 0, 0.22, 0.025), P(bx(0.09, 0.07, 0.004), M(LT), 0, 0.2, 0.146)];
const sconce = () => [P(bx(0.07, 0.16, 0.025), M(DK), 0, 0, 0.012), P(bx(0.025, 0.025, 0.09), M(DK), 0, 0.03, 0.06), P(cy(0.05, 0.065, 0.15, 12), N(WARM, 0.75), 0, 0.06, 0.1), P(cy(0.052, 0.052, 0.012, 12), M(GOLD, { metalness: 0.4, roughness: 0.4 }), 0, -0.02, 0.1)];
// 六角吸音板（蜂巢排列）：cells＝[[col, row, 亮的顏色或 null], ...]；不亮的是跟牆同色系的板子
function hexPanel(cells, wc, R = 0.15) {
  const ps = [], dx = Math.sqrt(3) * R, dy = 1.5 * R;
  cells.forEach(([i, j, col], k) => { const x = (i + (j & 1 ? 0.5 : 0)) * dx, y = j * dy; ps.push(P(hexg(R * 0.96, 0.03), M(col ? DK : F.tint(wc, k % 3 ? 0.1 : 0.2)), x, y, 0.015, { rx: HP })); if (col) ps.push(P(hexg(R * 0.8, 0.012), N(col, 0.85), x, y, 0.034, { rx: HP })); });
  return ps;
}
// 看板：欄位＋便利貼（米白、沙色、灰藍，偶爾一張部門色）
function kanban(w, h, seed, ac, cols = 3, board = '#cfccc6') {
  const R = rnd(seed), ps = [P(bx(w + 0.07, h + 0.07, 0.03), M('#7d7f8a', { metalness: 0.3, roughness: 0.5 }), 0, 0, 0.015), P(bx(w, h, 0.01), M(board), 0, 0, 0.034)], cw = w / cols, NC = [LT, SAND, '#9aa2b5', LT, SAND, ac];
  for (let k = 0; k < cols; k++) { const x = -w / 2 + (k + 0.5) * cw; ps.push(P(bx(cw - 0.06, 0.04, 0.006), M(k === cols - 1 ? ac : MID), x, h / 2 - 0.065, 0.041)); if (k) ps.push(P(bx(0.008, h - 0.08, 0.004), M('#a9a6ae'), -w / 2 + k * cw, 0, 0.04));
    const n = 1 + Math.floor(R() * 3.2); for (let j = 0; j < n; j++) { const s = Math.min(0.15, cw * 0.38); ps.push(P(bx(s, s, 0.008), M(NC[Math.floor(R() * 6)]), x + (R() - 0.5) * (cw - s - 0.08), h / 2 - 0.19 - j * (s + 0.035), 0.042 + j * 0.001, { rz: (R() - 0.5) * 0.2 })); } }
  ps.push(P(bx(w * 0.5, 0.025, 0.06), M('#7d7f8a', { metalness: 0.3, roughness: 0.5 }), 0, -h / 2 - 0.045, 0.04), P(cy(0.012, 0.012, 0.1, 6), M(DK), -0.08, -h / 2 - 0.022, 0.05, { rz: HP }), P(cy(0.012, 0.012, 0.1, 6), M(ac), 0.07, -h / 2 - 0.022, 0.055, { rz: HP }));
  return ps;
}
// 一串三角旗（從 x0 到 x1，中間垂下去）
function pennants(x0, x1, y, sag, seed, cols, n = 0) {
  const R = rnd(seed), L = x1 - x0; n ||= Math.max(4, Math.round(L / 0.26)); const ps = [], pt = t => [x0 + L * t, y - sag * 4 * t * (1 - t)];
  for (let k = 0; k < n; k++) { const [xa, ya] = pt(k / n), [xb, yb] = pt((k + 1) / n), a = Math.atan2(yb - ya, xb - xa); ps.push(P(bx(q(Math.hypot(xb - xa, yb - ya) + 0.01), 0.008, 0.008), M(LT), (xa + xb) / 2, (ya + yb) / 2, 0.02, { rz: a }), P(tri(0.15, 0.19), M(cols[k % cols.length], { side: 2 }), (xa + xb) / 2, (ya + yb) / 2 - 0.004, 0.022, { rz: a })); }
  return ps;
}
// 一串小燈泡（暖白）
function stringLights(x0, x1, y, sag, n = 0) {
  const L = x1 - x0; n ||= Math.max(4, Math.round(L / 0.42)); const ps = [], pt = t => [x0 + L * t, y - sag * 4 * t * (1 - t)];
  for (let k = 0; k < n; k++) { const [xa, ya] = pt(k / n), [xb, yb] = pt((k + 1) / n); ps.push(P(bx(q(Math.hypot(xb - xa, yb - ya) + 0.01), 0.008, 0.008), M(DK), (xa + xb) / 2, (ya + yb) / 2, 0.03, { rz: Math.atan2(yb - ya, xb - xa) })); if (k) ps.push(P(ball(0.03), N(WARM, 0.9), xa, ya - 0.04, 0.03, { sy: 1.25 }), P(bx(0.02, 0.025, 0.02), M(DK), xa, ya - 0.008, 0.03)); }
  return ps;
}
// 大螢幕：掛架、外框、畫面、電源燈
const screenW = (w, h, g, col = DK) => [P(bx(0.3, 0.2, 0.05), M(MID), 0, 0, 0.025), P(F.rb(w + 0.08, h + 0.08, 0.05, 0.02), M(col), 0, 0, 0.065), GP(g, 0, 0, 0.092), P(bx(0.03, 0.012, 0.01), N('#9fe0b0', 1), w / 2 - 0.04, -h / 2 - 0.02, 0.091)];
const dashPic = (c, w, h, seed = 1) => pic(`dash${c}${seed}`, w, h, 256, Math.round(256 * h / w), (g, tw, th) => ART.dash(g, tw, th, c, seed));
const termPic = (c, w, h, seed = 1) => pic(`term${c}${seed}`, w, h, 256, Math.round(256 * h / w), (g, tw, th) => ART.term(g, tw, th, c, seed));
// 線槽（橫的）：沿牆走一段，中間有接線盒
function trunk(len, col = '#4a4955') { const ps = [P(bx(len, 0.045, 0.035), M(col), 0, 0, 0.018)]; for (let x = -len / 2 + 0.4; x < len / 2 - 0.2; x += 1.2) ps.push(P(bx(0.1, 0.085, 0.045), M(F.tint(col, 0.12)), x, 0, 0.023)); return ps; }
// 直條飾板（一條一條的細木條／吸音條）：跟牆同色系，thin＝整片很薄（給招牌後面用）
function fluted(w, h, wc, step = 0.09, d = 0.012) {
  const ps = [P(bx(w, h, 0.008), M(F.tint(wc, 0.04)), 0, 0, 0.004)], n = Math.max(2, Math.floor(w / step)), sx = w / n;
  for (let i = 0; i < n; i++) ps.push(P(bx(q(sx * 0.5), h - 0.02, d), M(F.tint(wc, i % 2 ? 0.1 : 0.14)), -w / 2 + (i + 0.5) * sx, 0, 0.008 + d / 2));
  return ps;
}

/* ================= 每間房間的準備 ================= */
const BACKZ = () => -K.D / 2;
export const STAT = { parts: 0, tris: 0, rooms: 0 };
// 檢查用：每種房間最後一次蓋的指紋（零件數、位置總和；p＝立體零件、f＝貼地的片）、登記的佔地與動作點、預設擺法、圖集用了多少
export const DEBUG = { fp: {}, fix: {}, spot: {}, layout: {}, atlas: () => { const A = ATL.pages[ATL.pages.length - 1]; return { slots: ATL.slots.size, pages: ATL.pages.length, used: A ? +((A.y + A.rh) / ATL.S).toFixed(2) : 0 }; } };
let FP = null;
const fpAdd = (k, x, y, z, w) => { if (!FP) return; const f = FP[k] ||= { n: 0, w: 0, x: 0, y: 0, z: 0, m: 0 }; f.n++; f.w += w; f.x += x; f.y += y; f.z += z; f.m += x * y * 0.31 + z * y * 0.17 + x * z * 0.07; };
const place = (B, ps, x, y, z, ry = 0) => {
  const cs = Math.cos(ry), sn = Math.sin(ry); STAT.parts += ps.length;
  for (const p of ps) { const n = p.g.attributes.position.count / 3, wx = x + p.p[0] * cs + p.p[2] * sn, wz = z - p.p[0] * sn + p.p[2] * cs; STAT.tris += n; if (p._f) fpAdd('f', wx, y + p._f[0], wz, p._f[1]); else fpAdd('p', wx, y + p.p[1], wz, n); }
  F.toBuilder(B, ps, x, y, z, ry);
};
// 大樓的工具（THREE、家具模組、大樓、尺寸）；叫幾次都可以
export function init(ctx) { if (ctx?.THREE) ({ THREE, F, TW, K } = ctx); }
// 大樓材質現在的顏色（辦公室潔白風：牆、地板、飾條都是淺色）
const hexOf = (k, fb) => { const m = TW.mats?.[k]; return m ? '#' + m.color.getHexString() : fb; };
function wallColor(r, c) {
  const m = TW.mats?.['wall_' + r.type]; if (m?.userData.kkOrig != null) return '#' + m.color.getHexString(); // 大樓已經算好的白牆
  const hsl = {}, src = TW.DEPT?.[r.type]; new THREE.Color(src?.ink || src?.wall || c).getHSL(hsl); return '#' + new THREE.Color().setHSL(hsl.h, Math.min(hsl.s, 0.5) * 0.12, 0.94).getHexString(); // 第一次蓋：照大樓的算法
}
// 這間房間的顏色（每樣東西的 parts(c, env) 會用到）：ac＝調灰的房間色（小點綴）、wc＝牆色、c＝房間色、seed＝第幾個部門、floorC／trimC＝地板與飾條
export function env(r, o, c, ctx) {
  init(ctx);
  const wood = ctx.kind === 'lobby' || ctx.kind === 'lounge';
  return { ac: mute(c, 0.4), wc: wallColor(r, c), c, seed: ctx.deptIndex || 0, floorC: hexOf(wood ? 'wood' : 'floor', '#d9d6d0'), trimC: hexOf('arch', '#e4e5e8') };
}
// 沒給的就用預設（戶外、型錄預覽）
const EV = e => ({ ac: e?.ac || SLATE, wc: e?.wc || '#eef0f2', c: e?.c || '#7b5cff', seed: Math.abs(Math.round(+e?.seed || 0)), floorC: e?.floorC || '#d9d6d0', trimC: e?.trimC || '#e4e5e8' });
// B＝大樓的網格（只算預設擺法時是 null：固定的部分就不畫）
function ready(B, r, o, c, ctx) {
  const E = env(r, o, c, ctx), L = ctx.side === 'L', dir = o.dir, wc = E.wc;
  const xo = L ? o.x0 + 0.12 : o.x1 - 0.12, xi = L ? o.x1 - 0.12 : o.x0 + 0.12, n = Math.max(1, Math.round(o.w / K.U)), items = [];
  // 記下一樣可以搬的東西（世界座標）；op＝{ c 顏色, seed 第幾個（長相的變化）, fix 佔的地 [x0, x1, z0, z1] }
  const add = (kind, x, z, ry, y, op) => { const it = { kind, x, z, ry }, dc = (DEF[kind] || F.CAT[kind])?.c; if (y != null) it.y = y; if (op.c && op.c !== dc) it.c = op.c; if (op.seed != null) it.seed = op.seed; if (op.fix) it.fix = op.fix; items.push(it); };
  const R = { B, r, o, c, ctx, L, dir, wc, xo, xi, n, E, items, y: o.y, W: o.w - 0.24, cx: (xo + xi) / 2, kind: ctx.kind, style: ctx.style, di: ctx.deptIndex || 0, HT: K.H - K.SLAB - 0.18, ac: E.ac,
    signX: L ? o.x1 - 1.0 : o.x0 + 1.0, // 牆上房間名字招牌的位置（高 2.1、寬 1.3）
    floorC: E.floorC, trimC: E.trimC,
    ux: Array.from({ length: n }, (_, i) => o.x0 + (i + 0.5) * (o.x1 - o.x0) / n),
    ox: d => xo + dir * d, ix: d => xi - dir * d, // 離外側牆 d、離電梯那側 d 的 x
    // 固定的部分（畫死在房間裡）
    back: (ps, x, y = 0) => { if (B) place(B, ps, x, o.y + y, BACKZ(), 0); }, // 貼後牆
    side: (ps, t, y = 0) => { if (B) place(B, ps, xo, o.y + y, BACKZ() + t, dir * HP); }, // 貼外側牆（t＝離後牆多遠）
    put: (ps, x, z, y = 0, ry = 0) => { if (B) place(B, ps, x, o.y + y, z, ry); },
    // 貼地的一片（lvl 0~3 是疊的順序；都比地毯低）
    flat: (x, z, w, d, m, lvl = 0, rz = 0) => { if (!B) return; STAT.tris += 2; fpAdd('f', x, o.y + lvl, z, w * d); B.add(pl(w, d), m, x, o.y + 0.0204 + lvl * 0.0004, z, 0, 1, 1, 1, -HP, rz); },
    // 可以搬的東西：掛後牆（y＝離地）、掛外側牆（t＝離後牆多遠）、放地上
    iBack: (kind, x, y, op = {}) => add(kind, x, BACKZ(), 0, y, op),
    iSide: (kind, t, y, op = {}) => add(kind, xo, BACKZ() + t, dir * HP, y, op),
    iPut: (kind, x, z, op = {}) => add(kind, x, z, 0, null, op),
  };
  R.hasSide = R.kind !== 'lobby'; // 總管辦公室的外側牆是門口
  R.ctx = { ...ctx, fix: (...v) => { DEBUG.fix[r.type]?.push(v.map(q).join(',')); ctx.fix(...v); }, spot: (...v) => { DEBUG.spot[r.type]?.push(v.map(u => typeof u === 'number' ? q(u) : u).join(',')); ctx.spot(...v); } };
  return R;
}
// 舊的畫法（大樓還沒自己管這些東西時）：把預設擺法直接貼進房間，照舊登記佔地與動作點
const CAT_SPOTS = { sofa: [{ x: -0.27, z: 0.05, face: 0, act: 'sit', text: '喝咖啡', y: 0.32 }, { x: 0.27, z: 0.05, face: 0, act: 'sit', text: '喝咖啡', y: 0.32 }] };
function bake(R) {
  const { B, o, ctx } = R;
  for (const it of R.items) {
    const d = DEF[it.kind], cat = d || F.CAT[it.kind]; if (!cat) continue;
    const ps = d ? d.parts(it.c || d.c, it.seed != null ? { ...R.E, seed: it.seed } : R.E) : calm(cat.parts(it.c || cat.c), it.kind === 'bigplant' ? 0.6 : 0.4);
    place(B, ps, it.x, o.y + (it.y || 0), it.z, it.ry);
    if (it.fix) ctx.fix(...it.fix);
    const cs = Math.cos(it.ry), sn = Math.sin(it.ry);
    for (const s of d ? d.spots || [] : CAT_SPOTS[it.kind] || []) ctx.spot(it.x + s.x * cs + s.z * sn, it.z - s.x * sn + s.z * cs, s.face + it.ry, s.act, s.text, ...(s.y ? [s.y] : []));
  }
}
const propsOf = R => R.kind === 'lounge' ? PROPS.lounge : R.kind === 'dept' ? PROPS[R.style] : null;
// ctx.items 是真的：只畫固定的部分（可以搬的東西由大樓照 layout() 自己擺）；否則連預設擺法一起畫（跟以前一樣）
export function shell(B, r, o, c, ctx) {
  DEBUG.fix[r.type] = []; DEBUG.spot[r.type] = []; FP = DEBUG.fp[r.type] = {};
  try { const R = ready(B, r, o, c, ctx); STAT.rooms++; common(R); (KINDS[R.kind] || KINDS.other)(R); if (!ctx.items) { bake(R); DEBUG.layout[r.type] = [...R.items]; } } catch (e) { console.warn('房間細節沒做完', r.type, e); }
}
export function props(B, r, o, c, ctx) {
  FP = DEBUG.fp[r.type] || null;
  try { const R = ready(B, r, o, c, ctx), f = propsOf(R); if (!f) return false; f(R); if (!ctx.items) { bake(R); DEBUG.layout[r.type]?.push(...R.items); } return true; } catch (e) { console.warn('房間擺設沒做完', r.type, e); return false; }
}
// 這間房間預設擺了哪些可以搬的東西：[{ kind, x, z, ry, y?, c?, seed?, fix? }]（世界座標；y＝掛在牆上的離地高度）
export function layout(r, o, c, ctx) {
  try { const R = ready(null, r, o, c, ctx); (KINDS[R.kind] || KINDS.other)(R); propsOf(R)?.(R); return R.items; } catch (e) { console.warn('房間預設擺法沒算完', r.type, e); return []; }
}

/* ================= 每間都有的：腰板、角柱、頂上的燈槽、外側牆、地板 ================= */
function wainscot(len, h, wc, n = 0) {
  const ps = [P(bx(len, h - 0.1, 0.02), M(F.shade(wc, 0.74)), 0, 0.1 + (h - 0.1) / 2, 0.01), P(bx(len, 0.05, 0.05), M(F.tint(wc, 0.2)), 0, h, 0.025), P(bx(len, 0.02, 0.035), M(F.tint(wc, 0.08)), 0, h - 0.04, 0.018)];
  n ||= Math.max(1, Math.round(len / 0.8)); const pw = len / n;
  for (let i = 0; i < n; i++) ps.push(P(bx(pw - 0.14, h - 0.32, 0.012), M(F.tint(wc, 0.05)), -len / 2 + (i + 0.5) * pw, 0.1 + (h - 0.14) / 2, 0.026));
  return ps;
}
// 頂上的燈槽（一條深色的槽＋底下一條細細的部門色燈）
const cove = (len, c, trim) => [P(bx(len, 0.12, 0.14), M(F.shade(trim, 0.9)), 0, -0.06, 0.07), P(bx(len, 0.03, 0.16), M(F.tint(trim, 0.12)), 0, -0.135, 0.08), P(bx(len - 0.1, 0.016, 0.016), N(c, 0.8), 0, -0.158, 0.12)];
function common(R) {
  const { c, wc, W, cx, HT } = R;
  // 後牆：腰板、兩端的角柱、頂上的燈槽
  if (R.kind !== 'gym') R.back(wainscot(W, 0.8, wc), cx);
  const pil = [P(bx(0.14, HT, 0.05), M(F.shade(wc, 0.8)), 0, HT / 2, 0.025), P(bx(0.018, HT - 1.2, 0.01), M(F.tint(wc, 0.25)), 0, 0.95 + (HT - 1.2) / 2, 0.054), P(bx(0.18, 0.12, 0.06), M(F.shade(wc, 0.62)), 0, 0.06, 0.03)];
  R.back(pil, R.ox(0.07)); R.back(pil, R.ix(0.07));
  R.back(cove(W, c, R.trimC), cx, HT);
  // 外側牆：漆成牆的同色系、腰板、踢腳板、燈槽
  if (R.hasSide) {
    const D = K.D;
    R.side([P(bx(D, HT, 0.012), M(F.shade(wc, 0.92), { emissive: new THREE.Color(wc).multiplyScalar(0.22) }), 0, HT / 2, 0.006), ...mv(wainscot(D - 0.02, 0.8, wc, 4), 0, 0, 0.012),
      P(bx(D, 0.1, 0.03), M(F.tint(R.trimC, 0.12)), 0, 0.07, 0.027), P(bx(D - 0.1, 0.03, 0.03), N(c, 0.9), 0, 0.035, 0.06), ...mv(cove(D, c, R.trimC), 0, HT, 0.012)], D / 2);
  }
  floorBase(R);
}
function floorBase(R) {
  const { o } = R, wood = R.kind === 'lobby' || R.kind === 'lounge', D = K.D, x0 = o.x0 + 0.12, x1 = o.x1 - 0.12, w = x1 - x0, line = M(F.tint(R.floorC, 0.07)), z0 = -D / 2 + 0.06, z1 = D / 2 - 0.06;
  if (wood) { // 木地板：一條一條，接縫錯開
    let k = 0; for (let z = z0 + 0.3; z < z1 - 0.1; z += 0.3, k++) { R.flat(o.cx, z, w, 0.012, line); for (let x = x0 + 0.5 + (k % 3) * 0.55; x < x1 - 0.2; x += 1.65) R.flat(x, z + 0.15, 0.012, 0.3, line); }
  } else { // 大地磚的格線
    for (let z = z0 + 0.59; z < z1 - 0.2; z += 1.16) R.flat(o.cx, z, w, 0.014, line);
    const n = Math.round(w / 1.2), sx = w / n; for (let i = 1; i < n; i++) R.flat(x0 + i * sx, 0, 0.014, D - 0.12, line);
  }
  // 前後各一條細邊
  const edge = M(F.tint(R.floorC, 0.14)); R.flat(o.cx, z1 - 0.07, w - 0.1, 0.035, edge, 1); R.flat(o.cx, z0 + 0.16, w - 0.1, 0.035, edge, 1);
}
// 地墊的幾片（相對中心）：底色、一圈邊線、（可選）兩條點綴色細線；每片是 [x, z, 寬, 深, 材質, 疊的順序]
function rugBits(w, d, base, accent, inset) {
  const ln = M(F.tint(base, 0.16)), a = [[0, 0, w, d, M(base), 1], [0, -d / 2 + inset, w - inset * 2, 0.022, ln, 2], [0, d / 2 - inset, w - inset * 2, 0.022, ln, 2], [-w / 2 + inset, 0, 0.022, d - inset * 2, ln, 2], [w / 2 - inset, 0, 0.022, d - inset * 2, ln, 2]];
  if (accent) a.push([0, d / 2 - inset - 0.07, w - inset * 2 - 0.14, 0.014, M(accent), 3], [0, -d / 2 + inset + 0.07, w - inset * 2 - 0.14, 0.014, M(accent), 3]);
  return a;
}
// 畫死在地上的地墊（桌子底下那種）
function rugFlat(R, x0, x1, z0, z1, base, accent = null, inset = 0.09) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  for (const [x, z, w, d, m, lvl] of rugBits(x1 - x0, z1 - z0, base, accent, inset)) R.flat(cx + x, cz + z, w, d, m, lvl);
}
// 可以搬的地墊（零件）：比畫死的那些高一點點，搬到桌墊上也不會閃
const rugItem = (w, d, base, accent, inset) => rugBits(w, d, base, accent, inset).map(([x, z, fw, fd, m, lvl]) => ({ ...P(pl(fw, fd), m, x, 0.0204 + (lvl + 4) * 0.0004, z, { rx: -HP }), _f: [lvl, fw * fd] }));
// 固定大小的東西不要超出房間：把中心往裡推
const fitX = (R, x, w) => Math.min(Math.max(x, R.o.x0 + 0.2 + w / 2), R.o.x1 - 0.2 - w / 2);

/* ================= 部門辦公室 ================= */
// 後牆上沒被桌子擋到的區段
function gapsOf(R) {
  const { ctx, o } = R, ds = [...ctx.desks].sort((a, b) => a.x0 - b.x0), lo = o.x0 + 0.3, hi = o.x1 - 0.3, out = []; let x = lo;
  for (const d of ds) { if (d.x0 - 0.2 - x > 0.6) out.push([x, d.x0 - 0.2]); x = Math.max(x, d.x1 + 0.2); }
  if (hi - x > 0.6) out.push([x, hi]);
  return out;
}
// 兩個區段相減
const cut = (gs, a, b) => gs.flatMap(([x0, x1]) => b <= x0 || a >= x1 ? [[x0, x1]] : [[x0, Math.min(x1, a)], [Math.max(x0, b), x1]].filter(([p, s]) => s - p > 0.6));
// 部門長的角落：桌子後面一整片直條飾板（把房間名字招牌框在裡面）、比較講究的地墊是固定的；名牌、獎盃層板、壁燈、獎狀可以搬
function headCorner(R) {
  const h = R.ctx.head; if (!h) return null;
  const { wc, c, L, xi } = R, x0 = L ? Math.max(h.x0 - 0.35, xi - 4.2) : xi + 0.14, x1 = L ? xi - 0.14 : Math.min(h.x1 + 0.35, xi + 4.2), pw = x1 - x0, pc = (x0 + x1) / 2, y0 = 0.88, y1 = 2.68, ph = y1 - y0;
  const ps = mv(fluted(pw, ph, wc), 0, (y0 + y1) / 2);
  ps.push(P(bx(pw + 0.05, 0.04, 0.03), M(F.tint(wc, 0.24)), 0, y1 + 0.02, 0.015), P(bx(pw - 0.06, 0.014, 0.012), N(c, 0.8), 0, y1 - 0.03, 0.03), // 上緣線＋一條細燈
    P(bx(0.04, ph, 0.03), M(F.tint(wc, 0.24)), -pw / 2 - 0.005, (y0 + y1) / 2, 0.015), P(bx(0.04, ph, 0.03), M(F.tint(wc, 0.24)), pw / 2 + 0.005, (y0 + y1) / 2, 0.015));
  R.back(ps, pc);
  // 招牌後面一塊白色底板（很薄，不擋招牌）
  const sx = R.signX;
  R.back([P(bx(1.5, 0.48, 0.006), M('#ffffff'), 0, 2.1, 0.023), P(bx(1.5, 0.014, 0.006), M(GOLD, { metalness: 0.4, roughness: 0.45 }), 0, 2.35, 0.024), P(bx(1.5, 0.014, 0.006), M(GOLD, { metalness: 0.4, roughness: 0.45 }), 0, 1.85, 0.024)], sx);
  // 「部門長」名牌
  R.iBack('head-plaque', sx, 1.68);
  // 靠電梯那一小段牆：獎盃層板（寬 0.75）
  const ga = L ? h.x1 + 0.2 : xi + 0.2, gb = L ? xi - 0.2 : h.x0 - 0.2, sw = 0.75;
  if (gb - ga > sw) R.iBack('shelf-trophy', Math.min(Math.max(sx, ga + sw / 2), gb - sw / 2), 1.36);
  // 壁燈：在飾板靠外側那一邊；外側上方一張獎狀（旁邊沒有大樓原本的畫才掛）
  R.iBack('sconce', L ? x0 + 0.2 : x1 - 0.2, 1.95);
  const cxr = L ? x0 + 0.62 : x1 - 0.62; if (!R.ux.some(u => Math.abs(u - cxr) < 0.75) && Math.abs(cxr - sx) > 1.1) R.iBack('poster-cert', cxr, 2.2);
  // 地墊：深一點的底、雙邊線、一條部門色細線
  rugFlat(R, h.x0 - 0.32, h.x1 + 0.32, -K.D / 2 + 0.1, h.z1 + 0.42, F.shade(R.floorC, 0.72), R.ac, 0.1);
  R.flat((h.x0 + h.x1) / 2, h.z1 + 0.42 - 0.24, h.x1 - h.x0 + 0.26, 0.012, M(F.tint(R.floorC, 0.2)), 2);
  return [x0 - 0.1, x1 + 0.1];
}
// 貼在板子上的細線（不發光）
function tubeFlat(col, pts, z) { const ps = []; for (let i = 0; i < pts.length - 1; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], L = Math.hypot(x1 - x0, y1 - y0); ps.push(P(bx(q(L), 0.008, 0.004), M(col), (x0 + x1) / 2, (y0 + y1) / 2, z, { rz: Math.atan2(y1 - y0, x1 - x0) })); } return ps; }
// 牆上的大件（原點在地板、自己的中心線；e＝這間房間的顏色，k＝第幾個，讓每個長得不太一樣）
const WALL = {
  board(e, k, col = WOOD2) { // 研究板：深色軟木板上釘著紙、照片，用線連起來
    const rd = rnd(41 + k), ps = [P(bx(1.72, 1.12, 0.03), M(col), 0, 1.7, 0.015), P(bx(1.62, 1.02, 0.012), M('#4a4540'), 0, 1.7, 0.034)], pts = [];
    for (let i = 0; i < 9; i++) { const x = -0.62 + (i % 3) * 0.62 + (rd() - 0.5) * 0.2, y = 2.02 - Math.floor(i / 3) * 0.32 + (rd() - 0.5) * 0.08, w = 0.2 + rd() * 0.12, hh = 0.16 + rd() * 0.1; ps.push(P(bx(w, hh, 0.006), M([LT, SAND, '#c4c0b8', '#8d93a8'][Math.floor(rd() * 4)]), x, y, 0.043 + i * 0.0006, { rz: (rd() - 0.5) * 0.18 }), P(ball(0.014), M(i % 4 ? DK : e.ac), x, y + hh / 2 - 0.025, 0.05)); pts.push([x, y + hh / 2 - 0.025]); }
    ps.push(...tubeFlat(e.ac, [pts[0], pts[4], pts[2], pts[7]], 0.05));
    return ps;
  },
  mood(e, k, col = '#3a3942') { // 情緒板：一格一格的圖卡、色票
    const rd = rnd(53 + k), ps = [P(bx(1.72, 1.12, 0.03), M(col), 0, 1.7, 0.015), P(bx(1.64, 1.04, 0.01), M('#55535c'), 0, 1.7, 0.034)];
    ps.push(...mv([LP(poster('peak', e.ac, 0.42, 0.5), 0, 0, 0)], -0.52, 1.88, 0.042), ...mv([LP(poster('wave', e.ac, 0.36, 0.44), 0, 0, 0)], 0.5, 1.5, 0.042));
    [[-0.1, 2.0, 0.3, 0.22], [0.26, 2.02, 0.26, 0.18], [0.58, 1.98, 0.24, 0.3], [-0.6, 1.42, 0.26, 0.26], [-0.22, 1.66, 0.34, 0.24], [0.08, 1.38, 0.3, 0.3], [-0.24, 1.34, 0.22, 0.16]].forEach(([x, y, w, hh], i) => ps.push(P(bx(w, hh, 0.006), M([LT, SAND, '#8d93a8', '#c4c0b8', e.ac, LT, DK][i]), x, y, 0.042 + i * 0.0006, { rz: (rd() - 0.5) * 0.1 })));
    for (let i = 0; i < 5; i++) ps.push(P(bx(0.07, 0.11, 0.008), M(i === 4 ? e.ac : F.shade(LT, 1 - i * 0.16)), 0.14 + i * 0.075, 1.68, 0.05));
    return ps;
  },
  devices(e, k) { // 測試機牆：一排手機、兩台平板，線往下收
    const ps = [P(bx(1.7, 1.1, 0.02), M('#33323c'), 0, 1.7, 0.01), P(bx(1.6, 0.02, 0.03), M(STEEL), 0, 1.92, 0.03), P(bx(1.6, 0.02, 0.03), M(STEEL), 0, 1.36, 0.03), P(bx(1.6, 0.05, 0.05), M(DK), 0, 1.19, 0.035)];
    for (let i = 0; i < 5; i++) { const x = -0.62 + i * 0.31, key = `ph${i % 4}${e.ac}`; ps.push(P(F.rb(0.17, 0.32, 0.02, 0.008), M(DK), x, 2.02, 0.05), GP(pic(key, 0.145, 0.27, 64, 120, (g, w, hh) => ART.phone(g, w, hh, i, e.ac)), x, 2.02, 0.062), P(bx(0.008, 0.62, 0.008), M('#55535f'), x + 0.02, 1.52, 0.045), P(bx(0.06, 0.03, 0.004), M(LT), x, 1.81, 0.023)); }
    for (let i = 0; i < 2; i++) { const x = -0.38 + i * 0.76; ps.push(P(F.rb(0.5, 0.36, 0.02, 0.01), M(DK), x, 1.56, 0.06), GP(dashPic(e.ac, 0.45, 0.31, 3 + i + k), x, 1.56, 0.072)); }
    return ps;
  },
  peg(e) { // 洞洞板：掛工具、線材、小盒子
    const ps = [P(bx(1.56, 1.02, 0.025), M('#33323c'), 0, 1.7, 0.012), LP(pic('peg', 1.5, 0.96, 256, 164, ART.peg), 0, 1.7, 0.027)];
    ps.push(P(tor(0.1, 0.022), M(DK), -0.5, 1.95, 0.05), P(tor(0.085, 0.018), M(e.ac), -0.5, 1.95, 0.075), // 兩捆線
      P(bx(0.035, 0.3, 0.03), M(STEEL), -0.18, 1.93, 0.05), P(bx(0.11, 0.08, 0.035), M(STEEL), -0.18, 2.09, 0.05), // 扳手
      P(cy(0.022, 0.022, 0.16, 8), M(e.ac), 0.02, 2.0, 0.05), P(cy(0.008, 0.008, 0.18, 6), M(STEEL), 0.02, 1.83, 0.05), // 螺絲起子
      P(bx(0.2, 0.26, 0.02), M(LT), 0.36, 1.95, 0.04), P(bx(0.12, 0.03, 0.03), M(STEEL), 0.36, 2.09, 0.05), P(bx(0.14, 0.012, 0.004), M(MID), 0.36, 1.98, 0.052), P(bx(0.14, 0.012, 0.004), M(MID), 0.36, 1.93, 0.052), P(bx(0.1, 0.012, 0.004), M(MID), 0.34, 1.88, 0.052), // 檢查表夾板
      P(F.tora(0.1, 0.014, Math.PI), M(DK), 0.62, 1.98, 0.05), P(cy(0.045, 0.045, 0.04, 10), M(MID), 0.52, 1.96, 0.05, { rz: HP }), P(cy(0.045, 0.045, 0.04, 10), M(MID), 0.72, 1.96, 0.05, { rz: HP })); // 耳機
    for (let i = 0; i < 4; i++) ps.push(P(bx(0.24, 0.13, 0.12), M(i === 1 ? e.ac : '#55535f'), -0.54 + i * 0.3, 1.36, 0.085), P(bx(0.1, 0.04, 0.004), M(LT), -0.54 + i * 0.3, 1.37, 0.147)); // 一排零件盒
    return ps;
  },
};
// 六角吸音板的三種排法：R＝一片多大、cells＝哪幾格、lit(k)＝第幾片亮著
const HEX = {
  wall: { R: 0.19, cells: [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [1, 1], [2, 1], [-1, 2], [0, 2], [1, 2], [2, 2], [3, 2], [0, 3], [1, 3], [2, -1]], lit: k => [3, 8, 12].map(i => (i + k * 2) % 15) },
  small: { R: 0.15, cells: [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2], [3, 2], [1, 3], [2, 3], [0, 4], [1, 4]], lit: () => [5, 10] },
  strip: { R: 0.125, cells: Array.from({ length: 14 }, (_, n) => [n >> 1, n & 1]).filter(([i, j]) => (i + j) % 4 !== 3), lit: () => [1, 9] },
};
// 一組六角板的中心（相對第一格）：做成可以搬的東西時，原點要在正中間
function hexMid(S) { const dx = Math.sqrt(3) * S.R, dy = 1.5 * S.R, xs = S.cells.map(([i, j]) => (i + (j & 1 ? 0.5 : 0)) * dx), ys = S.cells.map(([, j]) => j * dy); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; }
function hexItem(S, col, wc, k) { const lit = new Set(S.lit(k)), [mx, my] = hexMid(S); return mv(hexPanel(S.cells.map(([i, j], n) => [i, j, lit.has(n) ? col : null]), wc, S.R), -mx, -my); }
// 大格的牆面主題（寬約 1.8）：在區段中心 x 掛上哪些東西
const BIG = {
  window: (R, k, x) => R.iBack('window-' + ['sky', 'dusk', 'sky', 'night'][(R.di + k) % 4], x, 1.72, { seed: k }),
  library(R, k, x) { R.iBack('shelf-books', x, 1.3, { seed: k }); R.iBack('shelf-box', x, 1.82, { seed: k }); R.iBack('shelf-photo', x, 2.34, { seed: k }); },
  board: (R, k, x) => R.iBack('corkboard', x, 1.7, { seed: k }),
  mood: (R, k, x) => R.iBack('moodboard', x, 1.7, { seed: k }),
  gallery(R, k, x) { R.iBack('poster-peak', x - 0.55, 1.72, { c: WOOD2 }); R.iBack('poster-wave', x + 0.05, 2.0); R.iBack('poster-aa-s', x + 0.05, 1.36, { c: LT }); R.iBack('poster-esports', x + 0.6, 1.7); },
  term(R, k, x) { R.iBack('screen-term', x, 1.72, { seed: k }); R.iBack('shelf-speaker', x, 1.02); },
  kanban: (R, k, x) => R.iBack('kanban', x, 1.72, { seed: k * 7 + R.di }),
  hex(R, k, x) { const [mx, my] = hexMid(HEX.wall); R.iBack('hex-wall', x - 0.5 + mx, 1.4 + my, { c: R.c, seed: k }); },
  devices: (R, k, x) => R.iBack('device-wall', x, 1.7, { seed: k }),
  dash(R, k, x) { R.iBack('screen-dash', x, 1.72, { seed: k }); R.iBack('shelf-mini', x, 1.02, { seed: k }); },
};
// 小格（寬約 1.0）
const MED = {
  posters(R, k, a, b, x) { R.iBack('poster-' + a, x - 0.27, 1.78, { c: k % 2 ? WOOD2 : DK }); R.iBack('poster-' + b, x + 0.27, 1.62); },
  clockShelf(R, k, x) { R.iBack('clock', x, 2.1, { seed: (9 + k) * 60 + 20 }); R.iBack('shelf-vine', x, 1.5, { seed: k }); },
};
const STYLE = {
  research: { big: ['library', 'window', 'board', 'dash'], med: ['table', 'atom'], side: 'shelves' },
  design: { big: ['mood', 'window', 'gallery', 'kanban'], med: ['aa', 'wheel'], side: 'window' },
  dev: { big: ['term', 'hex', 'kanban', 'window'], med: ['code', 'rocket'], side: 'board' },
  test: { big: ['devices', 'kanban', 'window', 'dash'], med: ['bug', 'map'], side: 'peg' },
};
function dept(R) {
  const S = STYLE[R.style] || STYLE.research, { o, di } = R;
  const hz = headCorner(R);
  let gs = gapsOf(R); if (hz) gs = cut(gs, hz[0], hz[1]);
  gs = cut(gs, o.px - 0.85, o.px + 0.85); // 外側角落留給部門的擺設
  let nb = 0, nm = 0;
  for (const [a, b] of gs) {
    const w = b - a, c = (a + b) / 2;
    if (w >= 1.9) BIG[S.big[(di + nb) % S.big.length]](R, nb++, c);
    else if (w >= 1.05) { if (nm++ % 2) MED.clockShelf(R, nm, c); else MED.posters(R, nm, S.med[0], S.med[1], c); }
    else R.back(switchP(), c, 1.3);
  }
  // 一般座位底下的地墊（部門長的在 headCorner 裡）
  for (const d of R.ctx.desks) if (d !== R.ctx.head) rugFlat(R, d.x0 - 0.22, d.x1 + 0.22, -K.D / 2 + 0.12, d.z1 + 0.3, F.shade(R.floorC, 0.84), null, 0.08);
  // 電梯口的踏墊
  R.put(matPic(R), R.ix(0.62), 0.42);
  if (R.hasSide) SIDE[S.side](R);
}
// 外側牆的主題
const SIDE = {
  shelves(R) {
    R.iSide('shelf-read', 2.3, 1.25); R.iSide('shelf-globe', 2.3, 1.77); R.iSide('shelf-ivy', 2.3, 2.29);
    R.iSide('poster-map-w', 1.1, 1.75); R.iSide('clock', 1.1, 2.35); R.side(switchP(), 3.38, 1.3);
  },
  window(R) { R.iSide('window-big', 2.3, 1.75); R.iSide('poster-aa', 1.0, 1.9, { c: LT }); R.iSide('ac-unit', 2.3, 2.66); R.side(switchP(), 3.38, 1.3); },
  board(R) { R.iSide('kanban-s', 2.3, 1.7); R.iSide('ac-unit', 2.3, 2.6); R.iSide('poster-code', 1.0, 1.85); R.side(switchP(), 3.38, 1.3); },
  peg(R) { R.iSide('pegboard', 2.3, 1.7); R.iSide('extinguisher', 3.35, 0.95); R.iSide('poster-bug', 1.0, 1.85); R.side(vent(0.6, 0.24), 2.3, 2.55); },
};

/* ================= 各種房間 ================= */
// 整組放大縮小；把現成家具的鮮豔顏色調灰、發光調弱（配合中性色的房間）
const sc = (ps, k) => ps.map(p => ({ ...p, p: p.p.map(v => v * k), s: p.s.map(v => v * k) }));
const CALM = new Map();
function calm(parts, k = 0.4) {
  return parts.map(p => {
    let m = CALM.get(p.m);
    if (m === undefined) {
      const hsl = {}, pm = p.m; pm.color.getHSL(hsl); const em = pm.emissive && pm.emissiveIntensity > 0 && pm.emissive.getHex() !== 0, col = '#' + new THREE.Color().setHSL(hsl.h, hsl.s > 0.3 ? hsl.s * k : hsl.s, hsl.l).getHexString();
      m = pm.map || (hsl.s <= 0.3 && !(em && pm.emissiveIntensity > 0.85)) ? null : em ? N(col, Math.min(pm.emissiveIntensity, 0.8)) : M(col, pm.transparent ? { transparent: true, opacity: pm.opacity } : pm.metalness ? { metalness: pm.metalness, roughness: pm.roughness } : undefined);
      CALM.set(p.m, m);
    }
    return m ? { ...p, m } : p;
  });
}
export { calm };
const matPic = R => [LP(pic('mat' + R.ac, 0.9, 0.56, 224, 140, (g, w, h) => ART.mat(g, w, h, R.ac)), 0, 0.0216, 0, { rx: -HP })];
// 天花板吊下來的盆栽（原點在天花板）
const hangPlant = (len = 0.5, k = 0) => [P(bx(0.01, len, 0.01), M(DK), 0, -len / 2, 0), ...mv(IT.vine(k), 0, -len - 0.09, 0)];
const inRoom = (R, a, b) => [Math.max(Math.min(a, b), R.o.x0 + 0.2), Math.min(Math.max(a, b), R.o.x1 - 0.2)];
// 每種房間：固定的部分用 R.back／R.side／R.put／R.flat 畫死；可以搬的東西用 R.iBack／R.iSide／R.iPut 記下來
const KINDS = {
  other(R) {},
  dept,
  // 總管辦公室：形象牆的直條飾板、桌下地墊、門口踏墊是固定的；標誌、名牌、獎盃層板、獎狀、壁燈可以搬
  lobby(R) {
    const { o, wc, c, L, ctx } = R, d = ctx.desks[0], inX = L ? o.x1 - 1.55 : o.x0 + 1.55;
    const a = d ? (L ? d.x1 + 0.4 : inX + 1.05) : R.cx - 1.7, b = d ? (L ? inX - 1.05 : d.x0 - 0.4) : R.cx + 1.7;
    if (b - a > 1.5) {
      const w = Math.min(3.4, b - a), pc = (a + b) / 2, wide = w >= 2.9, ex = wide ? -w / 2 + 0.72 : 0, ps = mv(fluted(w, 1.1, wc, 0.09, 0.016), 0, 1.43);
      ps.push(P(bx(w + 0.06, 0.04, 0.04), M(F.tint(wc, 0.24)), 0, 2.0, 0.02), P(bx(w - 0.1, 0.014, 0.012), N(c, 0.8), 0, 1.955, 0.035));
      R.back(ps, pc);
      R.iBack('logo-plaque', pc + ex, 1.43);
      if (wide) { R.iBack('name-plaque', pc + 0.5, 1.66); R.iBack('shelf-awards', pc + 0.5, 1.12); }
    }
    R.iBack('poster-cert', R.ox(0.42), 1.5); R.iBack('poster-peak-s', R.ox(0.42), 2.02); R.iBack('sconce', R.ox(0.9), 1.95);
    if (d) { const [x0, x1] = inRoom(R, d.x0 - 0.3, d.x1 + 0.4); rugFlat(R, x0, x1, -K.D / 2 + 0.1, d.z1 + 0.5, F.shade(R.floorC, 0.72), R.ac, 0.1); }
    R.put(matPic(R), R.ox(1.25), 0.72);
  },
  // 休息室：一串暖白小燈、吊盆栽是固定的；外側牆的大窗可以搬
  lounge(R) {
    const { W, cx, HT } = R;
    R.back(stringLights(-W / 2 + 0.25, W / 2 - 0.25, 2.75, 0.12), cx);
    if (R.hasSide) {
      R.iSide('window-cafe', 2.25, 1.75);
      R.side(switchP(), 3.4, 1.3);
      R.put(hangPlant(0.5, 1), R.ox(0.4), 1.4, HT);
    }
  },
  // 圓桌會議室：簡報大螢幕、外側牆的吸音板＋三地時鐘、桌下大地墊（都可以搬）
  meeting(R) {
    const { o, cx, dir } = R;
    R.iBack('screen-slides', cx - dir * 0.14, 1.32);
    if (R.hasSide) {
      R.iSide('acoustic-panels', 2.3, 1.7);
      [570, 1290, 90].forEach((t, k) => R.iSide('clock-small', 1.74 + k * 0.56, 2.6, { seed: t }));
    }
    R.iPut('rug-l', fitX(R, o.cx - 0.2, 3.6), -0.42, { c: F.shade(R.floorC, 0.8) });
  },
  // 電玩室：電視上方一排六角吸音板（幾片亮著）、街機上方一個霓虹手把、海報、街機下的地墊、外側牆的遊戲架（都可以搬）
  game(R) {
    const [mx, my] = hexMid(HEX.strip);
    for (const ux of R.ux) {
      R.iBack('hex-strip', ux - 1.0 - 3.25 * Math.sqrt(3) * 0.125 + mx, 2.46 + my, { c: R.c });
      R.iBack('neon-pad', ux + 1.22, 2.52, { c: R.c });
      R.iBack('poster-pixel', ux + 0.11, 1.42);
      R.iPut('rug-s', fitX(R, ux + 1.23, 1.7), -K.D / 2 + 0.7, { c: F.shade(R.floorC, 0.78) });
    }
    if (R.hasSide) {
      R.iSide('shelf-games', 2.35, 1.32); R.iSide('shelf-figures', 2.35, 1.86);
      R.iSide('poster-gg', 2.0, 2.42); R.iSide('poster-play', 2.7, 2.42, { c: LT }); R.side(switchP(), 3.4, 1.3);
    }
  },
  // 運動室：三角旗、桌球桌周圍的場地線是固定的；沙發上方的獎牌架、外側牆的籃框＋球衣＋獎盃可以搬
  sport(R) {
    const { W, cx, B, o } = R, ln = M('#b9b5c4');
    R.back(pennants(-W / 2 + 0.2, W / 2 - 0.2, 2.77, 0.1, 5, [LT, SLATE, R.ac]), cx);
    for (const ux of R.ux) {
      R.iBack('medal-rack', ux + 1.55, 1.74);
      const tx = ux - 0.35, tz = -0.45, w = 3.3, d = 2.0;
      R.flat(tx, tz, w, d, M(F.shade(R.floorC, 0.82)), 1);
      R.flat(tx, tz - d / 2 + 0.02, w, 0.035, ln, 2); R.flat(tx, tz + d / 2 - 0.02, w, 0.035, ln, 2); R.flat(tx - w / 2 + 0.02, tz, 0.035, d, ln, 2); R.flat(tx + w / 2 - 0.02, tz, 0.035, d, ln, 2); R.flat(tx, tz, 0.03, d, ln, 2);
      if (B) B.add(ring(0.5, 0.535), ln, tx, o.y + 0.0216, tz, 0, 1, 1, 1, -HP);
    }
    if (R.hasSide) { R.iSide('hoop', 1.75, 2.28); R.iSide('poster-jersey', 2.95, 1.72); R.iSide('shelf-sport', 2.95, 2.3); }
  },
  // 健身室：防撞腰帶、橡膠地墊是固定的；鏡牆、標語橫幅、外側牆的肋木架、毛巾層板、海報可以搬
  gym(R) {
    const { W, cx } = R;
    R.back([P(bx(W, 0.42, 0.02), M('#26252e'), 0, 0.31, 0.01), P(bx(W, 0.02, 0.024), M(R.ac), 0, 0.54, 0.012)], cx);
    for (const ux of R.ux) { R.iBack('mirror', ux + 0.52, 1.24); R.iBack('banner-fit', ux - 1.38, 2.56); }
    const fw = W - 0.5, base = F.shade(R.floorC, 0.8); R.flat(cx, -0.72, fw, 1.95, M(base), 1);
    for (let x = -fw / 2 + 0.6; x < fw / 2 - 0.1; x += 0.6) R.flat(cx + x, -0.72, 0.012, 1.95, M(F.tint(base, 0.1)), 2);
    for (const z of [-1.07, -0.37]) R.flat(cx, z, fw, 0.012, M(F.tint(base, 0.1)), 2);
    if (R.hasSide) { R.iSide('wall-bars', 2.6, 1.15); R.iSide('shelf-towels', 1.45, 1.6); R.iSide('poster-fit', 1.45, 2.25); }
  },
};

/* ================= 部門、休息室自己的擺設（取代大樓原本那套） ================= */
// 書櫃：深木色、書都是低彩度的
function bookcase(seed, col = WOOD2) {
  const w = 1.1, h = 2.1, d = 0.36, rd = rnd(seed), side = M(col), ps = [P(bx(0.05, h, d), side, -w / 2 + 0.025, h / 2, 0), P(bx(0.05, h, d), side, w / 2 - 0.025, h / 2, 0), P(bx(w, 0.05, d), side, 0, h - 0.025, 0), P(bx(w - 0.08, h - 0.05, 0.02), M(F.shade(col, 0.7)), 0, h / 2, -d / 2 + 0.01), P(bx(w - 0.08, 0.1, d - 0.02), M(F.shade(col, 0.8)), 0, 0.05, 0)];
  for (let row = 0; row < 4; row++) {
    const y = 0.1 + row * 0.49; ps.push(P(bx(w - 0.1, 0.035, d - 0.04), M(WOOD), 0, y + 0.0175, 0));
    let x = -w / 2 + 0.08, end = w / 2 - 0.08; const y0 = y + 0.035;
    if (row === 0) { ps.push(...mv(IT.box('#8f8577', 0.3, 0.22), end - 0.17, y0, 0.03)); end -= 0.36; }
    if (row === 2) { ps.push(...mv(IT.globe(), x + 0.1, y0, 0.03)); x += 0.24; }
    if (row === 3) { ps.push(...mv(IT.stack(seed + 3), end - 0.13, y0, 0.03)); end -= 0.3; }
    while (x < end - 0.06) { const bw = 0.05 + rd() * 0.04, bh = 0.26 + rd() * 0.13; if (rd() < 0.12) { x += 0.07; continue; } ps.push(P(bx(bw, bh, 0.24), M(BK[Math.floor(rd() * BK.length)]), x + bw / 2, y0 + bh / 2, 0.02)); x += bw + 0.005; }
  }
  ps.push(...mv(IT.plant(0), 0.28, h, 0), ...mv(IT.box('#7d7f8a', 0.26, 0.16), -0.22, h, 0));
  return ps;
}
const pouf = col => [P(cy(0.25, 0.27, 0.3, 16), M(col), 0, 0.15, 0), P(cy(0.23, 0.25, 0.04, 16), M(F.tint(col, 0.18)), 0, 0.32, 0), P(tor(0.262, 0.01), M(F.shade(col, 0.75)), 0, 0.16, 0, { rx: HP })];
const floorLamp = (col = WARM) => [P(cy(0.15, 0.17, 0.03, 16), M(DK), 0, 0.015, 0), P(cy(0.014, 0.014, 1.45, 8), M(GOLD, { metalness: 0.4, roughness: 0.4 }), 0, 0.75, 0), P(cy(0.12, 0.17, 0.26, 16), N(col, 0.7), 0, 1.58, 0), P(cy(0.122, 0.122, 0.014, 16), M(DK), 0, 1.715, 0)];
// 製圖桌：斜的桌面、圖紙、夾燈
function draftTable(ac, wood = WOOD) {
  const ps = [];
  for (const s of [-1, 1]) ps.push(P(bx(0.05, 0.84, 0.05), M(wood), s * 0.5, 0.42, 0.24), P(bx(0.05, 1.06, 0.05), M(wood), s * 0.5, 0.53, -0.24), P(bx(0.05, 0.05, 0.62), M(wood), s * 0.5, 0.05, 0));
  ps.push(P(bx(0.96, 0.04, 0.04), M(wood), 0, 0.3, -0.24), P(bx(1.16, 0.04, 0.8), M('#cfccc6'), 0, 0.98, 0, { rx: 0.3 }), P(bx(1.16, 0.035, 0.035), M(wood), 0, 0.875, 0.39),
    P(bx(0.64, 0.006, 0.46), M('#eeebe4'), -0.14, 1.004, 0, { rx: 0.3 }), P(bx(0.36, 0.004, 0.014), M(DK), -0.18, 1.03, -0.07, { rx: 0.3, ry: 0.3 }), P(bx(0.3, 0.004, 0.014), M(ac), -0.1, 0.985, 0.08, { rx: 0.3, ry: -0.2 }), P(bx(0.4, 0.008, 0.04), M(SAND), 0.36, 1.0, 0.02, { rx: 0.3, ry: 0.5 }),
    P(bx(0.02, 0.5, 0.02), M(DK), -0.52, 1.36, -0.3), P(bx(0.34, 0.02, 0.02), M(DK), -0.37, 1.6, -0.3, { rz: -0.2 }), P(cy(0.035, 0.085, 0.1, 10), M(DK), -0.2, 1.53, -0.3), P(cy(0.07, 0.07, 0.01, 10), N(WARM, 0.8), -0.2, 1.478, -0.3));
  return ps;
}
const barStool = col => { const ps = [P(cy(0.17, 0.17, 0.05, 14), M(col), 0, 0.62, 0), P(tor(0.13, 0.01), M(STEEL), 0, 0.24, 0, { rx: HP })]; for (let k = 0; k < 3; k++) { const a = k / 3 * 6.283; ps.push(P(cy(0.014, 0.014, 0.62, 6), M(STEEL), Math.sin(a) * 0.13, 0.3, Math.cos(a) * 0.13, { rx: Math.cos(a) * 0.09, rz: -Math.sin(a) * 0.09 })); } return ps; };
const rollBin = ac => [P(cy(0.13, 0.11, 0.36, 12), M(DK), 0, 0.18, 0), ...[[LT, -0.04, 0.02, 0.1], [SAND, 0.05, -0.03, -0.08], [LT, 0.02, 0.05, 0.06], [ac, -0.03, -0.05, -0.12]].map(([c, x, z, t]) => P(cy(0.028, 0.028, 0.52, 8), M(c), x, 0.4, z, { rz: t }))];
// 矮櫃：三片門、木頂板，上面擺遊戲機、喇叭、公仔
function credenza(ac, c) {
  const w = 1.25, ps = [P(F.rb(w, 0.52, 0.42, 0.02), M('#3a3942'), 0, 0.4, 0), P(bx(w + 0.04, 0.035, 0.46), M(WOOD), 0, 0.68, 0)];
  for (const s of [-1, 1]) for (const z of [-0.15, 0.15]) ps.push(P(cy(0.02, 0.014, 0.14, 8), M(WOOD2), s * (w / 2 - 0.1), 0.07, z));
  for (let k = 0; k < 3; k++) ps.push(P(bx(w / 3 - 0.03, 0.44, 0.012), M(k === 1 ? '#484751' : '#42414b'), (k - 1) * w / 3, 0.4, 0.212), P(bx(0.012, 0.12, 0.014), M(STEEL), (k - 1) * w / 3 + 0.14, 0.45, 0.224));
  ps.push(...mv(IT.console(ac), -0.35, 0.6975, 0.02), ...mv(IT.speaker(), 0.08, 0.6975, 0), ...mv(IT.figure(c), 0.33, 0.6975, 0.05), ...mv(IT.plant(0), 0.5, 0.6975, -0.08));
  return ps;
}
// 機櫃：一格一格的設備、幾顆小燈
function rack(c) {
  const ps = [P(F.rb(0.72, 1.85, 0.62, 0.03), M('#26252e'), 0, 0.925, 0), P(bx(0.6, 1.66, 0.02), M('#1c1b22'), 0, 0.95, 0.305), P(bx(0.74, 0.06, 0.64), M('#33323c'), 0, 0.03, 0)];
  for (let k = 0; k < 7; k++) { const y = 0.3 + k * 0.215; ps.push(P(bx(0.54, 0.15, 0.015), M(k % 3 === 2 ? '#3a3944' : '#2e2d37'), 0, y, 0.318), P(bx(0.3, 0.012, 0.006), M('#55535f'), -0.08, y + 0.03, 0.327), P(bx(0.3, 0.012, 0.006), M('#55535f'), -0.08, y - 0.02, 0.327), P(bx(0.025, 0.025, 0.006), N(k % 3 ? '#9fe0b0' : c, 0.9), 0.2, y + 0.02, 0.327), P(bx(0.025, 0.025, 0.006), N('#9fe0b0', 0.9), 0.16, y + 0.02, 0.327)); }
  ps.push(P(bx(0.02, 0.4, 0.03), M(STEEL), 0.31, 1.0, 0.33));
  return ps;
}
const crates = () => [...IT.box('#8f8577', 0.52, 0.42).map(p => ({ ...p, s: [1, 1, 3] })), ...mv(IT.box('#7d7f8a', 0.4, 0.32), 0.03, 0.42, 0).map(p => ({ ...p, s: [1, 1, 2.4], r: [0, 0.35, 0] }))];
// 咖啡吧：直條木紋的櫃身、石紋檯面、咖啡機、罐子杯子
function coffeeBar(ac) {
  const w = 1.35, ps = [P(F.rb(w, 0.86, 0.5, 0.02), M('#3a3942'), 0, 0.45, 0), P(bx(w + 0.06, 0.05, 0.56), M('#d6d2ca'), 0, 0.905, 0.01), P(bx(w, 0.06, 0.48), M(DK), 0, 0.03, 0)];
  for (let i = 0; i < 14; i++) ps.push(P(bx(0.045, 0.74, 0.014), M(WOOD), -w / 2 + 0.07 + i * (w - 0.14) / 13, 0.47, 0.256));
  ps.push(P(F.rb(0.4, 0.36, 0.32, 0.03), M('#c4c0c8', { metalness: 0.35, roughness: 0.4 }), -0.32, 1.11, -0.04), P(bx(0.42, 0.05, 0.34), M(DK), -0.32, 1.31, -0.04), P(bx(0.3, 0.03, 0.14), M(DK), -0.32, 0.945, 0.14),
    P(cy(0.03, 0.03, 0.08, 8), M(DK), -0.4, 1.08, 0.14), P(cy(0.03, 0.03, 0.08, 8), M(DK), -0.24, 1.08, 0.14), P(cy(0.03, 0.025, 0.06, 8), M(LT), -0.4, 0.99, 0.14), P(bx(0.03, 0.03, 0.006), N('#9fe0b0', 0.9), -0.18, 1.22, 0.122),
    ...mv(IT.cup(), -0.36, 1.335, -0.02), ...mv(IT.cup(SAND), -0.26, 1.335, -0.07),
    ...mv(IT.jar(SAND), 0.1, 0.93, -0.1), ...mv(IT.jar('#8f8577'), 0.22, 0.93, -0.12), ...mv(IT.cup(), 0.18, 0.93, 0.1), ...mv(IT.cup(ac), 0.3, 0.93, 0.13), ...mv(IT.plant(1), 0.52, 0.93, -0.06));
  return ps;
}
// 外側角落：離外側牆 d0~d1 的 x 範圍
const span = (R, d0, d1) => { const a = R.ox(d0), b = R.ox(d1); return [Math.min(a, b), Math.max(a, b)]; };
const clear = (R, x, m = 0.5) => !R.ctx.desks.some(d => x > d.x0 - m && x < d.x1 + m);
const PROPS = {
  // 研究部：書櫃、閱讀角（地墊、圓凳、立燈）
  research(R) {
    const bz = BACKZ(), px = R.ox(0.62);
    R.iPut('bookcase', px, bz + 0.2, { fix: [px - 0.6, px + 0.6, bz, bz + 0.5] });
    R.iPut('rug-s', R.ox(0.935), bz + 1.15, { c: F.shade(R.floorC, 0.8) });
    const sx = R.ox(0.8); R.iPut('pouf', sx, -0.72, { c: mute(R.c, 0.7), fix: [sx - 0.3, sx + 0.3, -1.02, -0.42] });
    const lx = R.ox(1.45); if (clear(R, lx)) R.iPut('floor-lamp', lx, bz + 0.3, { fix: [lx - 0.22, lx + 0.22, bz, bz + 0.55] });
  },
  // 設計部：製圖桌、高腳凳、圖紙桶，牆上一塊情緒板
  design(R) {
    const bz = BACKZ(), px = R.ox(0.75);
    R.iPut('draft-table', px, bz + 0.46, { fix: [px - 0.65, px + 0.65, bz, bz + 0.9] });
    R.iBack('moodboard-s', R.ox(0.8), 1.86, { seed: 3 });
    const sx = R.ox(0.85); R.iPut('bar-stool', sx, -0.6, { c: mute(R.c, 0.7), fix: [sx - 0.25, sx + 0.25, -0.85, -0.35] });
    const bxx = R.ox(1.62); if (clear(R, bxx)) R.iPut('roll-bin', bxx, bz + 0.3, { fix: [bxx - 0.2, bxx + 0.2, bz, bz + 0.5] });
  },
  // 開發部：矮櫃（遊戲機、喇叭、公仔）、牆上六角吸音板、前面角落一盆大盆栽
  dev(R) {
    const bz = BACKZ(), px = R.ox(0.78), [mx, my] = hexMid(HEX.small);
    R.iPut('credenza', px, bz + 0.26, { fix: [px - 0.68, px + 0.68, bz, bz + 0.55] });
    R.iBack('hex-wall-s', R.ox(0.78) - 1.6 * Math.sqrt(3) * 0.15 + mx, 1.3 + my, { c: R.c });
    const gx = R.ox(0.45); R.iPut('bigplant', gx, 1.25, { c: '#d6cfc2', fix: [gx - 0.35, gx + 0.35, 0.9, 1.6] });
  },
  // 測試部：機櫃、兩個收納箱、牆上的狀態燈；地上的警示線是固定的
  test(R) {
    const bz = BACKZ(), px = R.ox(0.5);
    R.iPut('rack', px, bz + 0.36, { c: R.c, fix: [px - 0.4, px + 0.4, bz, bz + 0.7] });
    const cxx = R.ox(1.32); if (clear(R, cxx)) { R.iPut('crates', cxx, bz + 0.32, { fix: [cxx - 0.32, cxx + 0.32, bz, bz + 0.62] }); R.iBack('status-light', cxx, 1.7); R.iBack('poster-bug-s', cxx + R.dir * 0.4, 1.7); }
    const [x0, x1] = span(R, 0.14, 1.7), n = Math.floor((x1 - x0) / 0.16); for (let k = 0; k < n; k++) R.flat(x0 + (k + 0.5) * 0.16, bz + 0.92, 0.1, 0.08, M(k % 2 ? '#a8905e' : DK), 2, 0.5);
  },
  // 休息室：沙發、小圓桌、地墊、立燈、咖啡吧（牆上菜單＋杯架）、大盆栽
  lounge(R) {
    const { cx, dir } = R, bz = BACKZ(), sx = cx + dir * 0.75, bx0 = R.ox(0.82);
    R.iPut('sofa', sx, bz + 0.55, { c: '#7d7a8c', fix: [sx - 0.78, sx + 0.78, bz, bz + 0.95] });
    R.iPut('table', sx, -0.35, { c: '#8a6f58', fix: [sx - 0.48, sx + 0.48, -0.8, 0.08] });
    R.iPut('rug-m', sx, -0.575, { c: F.shade(R.floorC, 0.76) });
    const lx = sx + dir * 1.05; R.iPut('floor-lamp', lx, bz + 0.32, { fix: [lx - 0.22, lx + 0.22, bz, bz + 0.58] });
    R.iPut('coffee-bar', bx0, bz + 0.3, { fix: [bx0 - 0.72, bx0 + 0.72, bz, bz + 0.62] });
    R.iBack('menu-board', bx0, 2.14); R.iBack('shelf-cups', bx0, 1.6);
    const gx = R.ox(0.45); R.iPut('bigplant', gx, 1.25, { c: '#d6cfc2', fix: [gx - 0.35, gx + 0.35, 0.9, 1.6] });
  },
};

/* ================= 可以搬的東西（型錄）：id、名字、預設顏色、分類、解鎖價錢、零件 ================= */
// parts(c, env)：c＝使用者挑的顏色、env＝env() 給的房間顏色（可以不給）。地上的東西原點在腳下正中間、背面朝 -z；掛牆的原點在牆面上、左右置中
// wall：'hang' 掛在牆上、'stand' 靠牆站的家具；flat：貼地的（別的家具可以壓上去）；tint: false＝換顏色沒有意義；spots＝成員會來用的位置（相對座標）
const HANG = { wall: 'hang' }, FIXC = { wall: 'hang', tint: false }, STAND = { wall: 'stand' };
const I = (id, name, c, tags, price, parts, o = {}) => ({ id, name, c, tags: (tags + (o.wall === 'hang' ? ' wall' : '')).split(' '), price, ...o, parts: (col, e) => parts(col || c, EV(e)) });
const up = (ps, y) => mv(ps, 0, y);
// 層板：items(e) 回傳上面擺的東西
const SH = (id, name, tags, price, w, items, d = 0.2, c = WOOD2) => I(id, name, c, tags, price, (col, e) => shelf(w, items(e), col, null, d), HANG);
// 海報：c＝畫框的顏色
const PO = (kind, name, tags, price, w, h, id = 'poster-' + kind, c = DK) => I(id, name, c, tags, price, (col, e) => post(kind, e.ac, w, h, col), HANG);
// 時鐘幾點：seed 夠大就是「幾點幾分」（時×60＋分），不然用預設
const hm = (s, d) => { const t = s >= 60 ? s : d; return [Math.floor(t / 60) % 24, t % 60]; };
const win = (w, h, view, blind, sy, sill) => (c, e) => [...windowW(w, h, view, blind, true, c), ...sill(e).flatMap(([x, it, z = 0.07]) => mv(it, x, sy, z))]; // sy＝窗台的高度（相對窗戶中心）
const steel = () => M('#7d7f8a', { metalness: 0.3, roughness: 0.5 });
const gold = () => M(GOLD, { metalness: 0.4, roughness: 0.45 });
export const ITEMS = [
  // 窗戶、冷氣、時鐘、壁燈
  I('window-sky', '窗戶（白天）', '#c9c5cf', 'office meet rest', 160, win(1.5, 1.15, 'sky', 0.28, -0.623, e => [[-0.5, IT.plant(e.seed)], [0.52, IT.cactus()]]), HANG),
  I('window-dusk', '窗戶（黃昏）', '#c9c5cf', 'office meet rest', 180, win(1.5, 1.15, 'dusk', 0.28, -0.623, e => [[-0.5, IT.plant(e.seed)], [0.52, IT.cactus()]]), HANG),
  I('window-night', '窗戶（夜景）', '#c9c5cf', 'office meet rest game', 200, win(1.5, 1.15, 'night', 0.28, -0.623, e => [[-0.5, IT.plant(e.seed)], [0.52, IT.cactus()]]), HANG),
  I('window-big', '大窗（白天）', '#c9c5cf', 'office meet rest', 220, win(1.6, 1.2, 'sky', 0.3, -0.65, () => [[-0.55, IT.vine(0)], [0.55, IT.plant(2)]]), HANG),
  I('window-cafe', '大窗（黃昏）', '#c9c5cf', 'rest office', 240, win(1.6, 1.2, 'dusk', 0.22, -0.65, () => [[-0.55, IT.vine(0)], [0.42, IT.cup()], [0.56, IT.cup(SAND), 0.09]]), HANG),
  I('ac-unit', '冷氣', WHITE, 'office meet rest game gym', 150, () => acUnit(), FIXC),
  I('clock', '掛鐘', DK, 'office meet rest', 60, (c, e) => clock(c, WHITE, ...hm(e.seed, 610)), HANG),
  I('clock-small', '小時鐘', DK, 'meet office', 40, (c, e) => [...sc(clock(c, WHITE, ...hm(e.seed, 570)), 0.6), P(bx(0.16, 0.05, 0.008), M(LT), 0, -0.19, 0.004)], HANG),
  I('sconce', '壁燈', WARM, 'office rest meet', 80, () => sconce(), FIXC),
  I('extinguisher', '滅火器', '#a8483f', 'office gym sport', 40, () => extinguisher(), FIXC),
  // 看板、板子、螢幕、吸音板
  I('kanban', '看板（大）', '#cfccc6', 'office meet', 140, (c, e) => kanban(1.6, 1.0, 71 + e.seed, e.ac, 4, c), HANG),
  I('kanban-s', '看板', '#cfccc6', 'office meet', 110, (c, e) => kanban(1.5, 0.95, 17 + e.seed, e.ac, 3, c), HANG),
  I('corkboard', '研究板', WOOD2, 'office', 150, (c, e) => up(WALL.board(e, e.seed, c), -1.7), HANG),
  I('moodboard', '情緒板', '#3a3942', 'office', 150, (c, e) => up(WALL.mood(e, e.seed, c), -1.7), HANG),
  I('moodboard-s', '小情緒板', '#3a3942', 'office', 100, (c, e) => sc(up(WALL.mood(e, e.seed, c), -1.7), 0.76), HANG),
  I('pegboard', '洞洞板', '#33323c', 'office', 160, (c, e) => up(WALL.peg(e), -1.7), FIXC),
  I('device-wall', '測試機牆', '#33323c', 'office', 260, (c, e) => up(WALL.devices(e, e.seed), -1.7), FIXC),
  I('screen-term', '終端機螢幕', DK, 'office game', 280, (c, e) => [...screenW(1.5, 0.84, termPic(e.ac, 1.5, 0.84, 1 + e.seed), c), ...up(trunk(1.7), 0.64), P(bx(0.03, 0.2, 0.02), M('#4a4955'), 0.4, 0.53, 0.01)], HANG),
  I('screen-dash', '數據螢幕', DK, 'office meet', 260, (c, e) => screenW(1.5, 0.84, dashPic(e.ac, 1.5, 0.84, 5 + e.seed), c), HANG),
  I('screen-slides', '簡報螢幕', DK, 'meet office', 300, (c, e) => screenW(1.6, 0.86, pic('slides' + e.ac, 1.6, 0.86, 320, 172, (g, w, h) => ART.slides(g, w, h, e.ac)), c), HANG),
  I('hex-wall', '六角吸音板（大）', '#7b5cff', 'office game meet', 200, (c, e) => hexItem(HEX.wall, c, e.wc, e.seed), HANG),
  I('hex-wall-s', '六角吸音板', '#7b5cff', 'office game meet', 150, (c, e) => hexItem(HEX.small, c, e.wc, e.seed), HANG),
  I('hex-strip', '六角吸音板（橫排）', '#7b5cff', 'game office', 160, (c, e) => hexItem(HEX.strip, c, e.wc, e.seed), HANG),
  I('acoustic-panels', '方形吸音板', '#5a5966', 'meet office', 120, (c, e) => { const cols = [F.tint(e.wc, 0.1), F.tint(e.wc, 0.2), F.shade(e.ac, 0.62)], ps = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) ps.push(P(bx(0.5, 0.5, 0.035), M(cols[(i + j * 2) % 3]), (i - 1) * 0.56, -0.28 + j * 0.56, 0.018)); return ps; }, FIXC),
  I('status-light', '狀態燈', DK, 'office', 70, () => up([P(bx(0.12, 0.46, 0.02), M(DK), 0, 1.7, 0.01), P(cy(0.045, 0.045, 0.11, 10), M('#7a443f'), 0, 1.84, 0.07), P(cy(0.045, 0.045, 0.11, 10), M('#8a7440'), 0, 1.71, 0.07), P(cy(0.045, 0.045, 0.11, 10), N('#9fe0b0', 0.8), 0, 1.58, 0.07), P(bx(0.03, 0.03, 0.05), M(DK), 0, 1.7, 0.035)], -1.7), FIXC),
  // 層板（上面的東西跟著走）
  SH('shelf-books', '書本層板', 'office', 110, 1.6, e => [[-0.5, IT.books(6, 11 + e.seed)], [0.12, IT.globe()], [0.52, IT.stack(5 + e.seed)]]),
  SH('shelf-box', '收納層板', 'office', 110, 1.6, e => [[-0.55, IT.plant(1)], [-0.1, IT.books(5, 23 + e.seed)], [0.5, IT.box()]]),
  SH('shelf-photo', '相框層板', 'office', 110, 1.6, e => [[-0.45, IT.stack(9 + e.seed)], [0.1, IT.frame('atom', e.ac)], [0.52, IT.books(4, 31 + e.seed, false)]]),
  SH('shelf-read', '閱讀層板', 'office rest', 100, 1.5, () => [[-0.5, IT.books(6, 5)], [0.05, IT.box()], [0.5, IT.plant(1)]]),
  SH('shelf-globe', '地球儀層板', 'office', 100, 1.5, () => [[-0.48, IT.globe()], [-0.05, IT.books(5, 8)], [0.5, IT.stack(3)]]),
  SH('shelf-ivy', '藤蔓層板', 'office rest', 100, 1.5, e => [[-0.5, IT.stack(6)], [0, IT.frame('table', e.ac)], [0.48, IT.vine(1)]]),
  SH('shelf-speaker', '喇叭層板', 'office game', 90, 0.7, e => [[-0.18, IT.speaker()], [0.14, IT.figure(e.c)]], 0.16, DK),
  SH('shelf-mini', '小層板（盆栽）', 'office meet', 70, 0.8, e => [[-0.2, IT.books(4, 61 + e.seed)], [0.2, IT.plant(2)]], 0.16),
  SH('shelf-vine', '小層板（藤蔓）', 'office rest', 70, 0.8, e => [[-0.2, IT.books(4, 3 + e.seed)], [0.2, IT.vine(e.seed)]]),
  SH('shelf-trophy', '獎盃層板', 'office', 120, 0.75, e => [[-0.175, IT.trophy()], [0, IT.frame('cert', e.ac)], [0.195, IT.plant(0)]], 0.17),
  SH('shelf-awards', '榮譽層板', 'office', 180, 1.4, e => [[-0.48, IT.trophy()], [-0.12, IT.frame('cert', e.ac)], [0.22, IT.trophy('#9a9ca8')], [0.52, IT.plant(0)]], 0.17),
  SH('shelf-games', '遊戲層板', 'game', 140, 1.5, e => [[-0.5, IT.cases(3, 6, e.ac)], [-0.05, IT.console(e.ac)], [0.45, IT.figure(e.c)]]),
  SH('shelf-figures', '公仔層板', 'game', 150, 1.5, e => [[-0.5, IT.figure(e.c)], [-0.12, IT.cases(8, 7, e.ac)], [0.3, IT.speaker()], [0.58, IT.cactus()]]),
  SH('shelf-sport', '球類層板', 'sport', 130, 0.9, () => [[-0.26, IT.trophy()], [0.02, IT.ball()], [0.28, IT.trophy('#9a9ca8')]], 0.17),
  SH('shelf-towels', '毛巾層板', 'gym', 90, 0.8, e => [[-0.2, IT.towels()], [0.12, IT.bottle()], [0.28, IT.bottle(e.ac)]], 0.17),
  SH('shelf-cups', '杯架', 'rest', 90, 1.0, () => [[-0.34, IT.cup()], [-0.22, IT.cup(SAND)], [-0.1, IT.cup()], [0.12, IT.jar('#8f8577')], [0.36, IT.vine(1)]], 0.17),
  // 海報、畫（顏色＝畫框）
  PO('esports', '電競海報', 'office game rest', 60, 0.46, 0.62),
  PO('gg', 'GG 海報', 'game', 50, 0.44, 0.6),
  PO('play', '開始遊戲海報', 'game', 50, 0.44, 0.6),
  PO('pixel', '像素海報', 'game', 40, 0.36, 0.5),
  PO('rocket', '火箭海報', 'office', 40, 0.36, 0.5),
  PO('bug', '零臭蟲海報', 'office', 50, 0.44, 0.6),
  PO('bug', '零臭蟲海報（小）', 'office', 30, 0.3, 0.4, 'poster-bug-s'),
  PO('atom', '原子海報', 'office', 40, 0.36, 0.5),
  PO('table', '週期表', 'office', 50, 0.44, 0.6),
  PO('map', '世界地圖（直）', 'office meet', 40, 0.36, 0.5),
  PO('map', '世界地圖', 'office meet', 60, 0.62, 0.44, 'poster-map-w', WOOD2),
  PO('aa', '字體海報', 'office', 50, 0.44, 0.6),
  PO('aa', '字體海報（小）', 'office', 40, 0.4, 0.52, 'poster-aa-s'),
  PO('wheel', '配色海報', 'office', 40, 0.36, 0.5),
  PO('code', '程式海報', 'office', 50, 0.44, 0.6),
  PO('peak', '山景畫', 'office rest meet', 70, 0.5, 0.68),
  PO('peak', '山景畫（小）', 'office rest meet', 30, 0.3, 0.4, 'poster-peak-s'),
  PO('wave', '海浪畫', 'office rest meet', 50, 0.4, 0.52),
  PO('jersey', '裱框球衣', 'sport', 80, 0.5, 0.64),
  PO('fit', '健身標語', 'gym', 50, 0.44, 0.6),
  PO('cert', '獎狀', 'office meet', 30, 0.3, 0.4, 'poster-cert', WOOD2),
  // 招牌、名牌
  I('logo-plaque', '團隊標誌', DK, 'office', 200, (c, e) => [P(bx(0.84, 0.84, 0.03), M(DK), 0, 0, 0.04), P(bx(0.9, 0.9, 0.012), gold(), 0, 0, 0.03), LP(pic('logo' + e.ac, 0.76, 0.76, 192, 192, (g, tw, th) => { fill(g, tw, th, CHAR); padIcon(g, tw / 2, th * 0.54, tw * 0.3, e.ac); }), 0, 0, 0.057)], FIXC),
  I('name-plaque', '大樓名牌', WOOD2, 'office', 120, () => [P(bx(1.5, 0.34, 0.02), M(WOOD2), 0, 0, 0.035), LP(pic('plq_tower', 1.44, 0.28, 384, 76, (g, tw, th) => ART.plaque(g, tw, th, 'AI 團隊大樓')), 0, 0, 0.047)], FIXC),
  I('head-plaque', '部門長名牌', WOOD2, 'office', 60, () => [P(bx(0.52, 0.17, 0.02), M(WOOD2), 0, 0, 0.01), LP(pic('plq_head', 0.48, 0.13, 192, 52, (g, w, hh) => ART.plaque(g, w, hh, '部門長')), 0, 0, 0.022)], FIXC),
  // 休閒間的牆面
  I('neon-pad', '霓虹手把', '#7b5cff', 'game', 180, (c, e) => [...tube(c, [...arc(-0.2, 0, 0.18, HP, 3 * HP, 8), ...arc(0.2, 0, 0.18, -HP, HP, 8), [-0.2, 0.18]], 0.022, 0.9), ...tube(c, [[-0.27, 0], [-0.13, 0]], 0.02, 0.9), ...tube(c, [[-0.2, -0.07], [-0.2, 0.07]], 0.02, 0.9), P(bx(0.035, 0.035, 0.02), N(WARM, 0.8), 0.16, 0.04, 0.03), P(bx(0.035, 0.035, 0.02), N(WARM, 0.8), 0.25, -0.04, 0.03), P(bx(0.9, 0.5, 0.012), M(F.shade(e.wc, 0.6)), 0, 0, 0.006)], HANG),
  I('medal-rack', '獎牌架', WOOD2, 'sport', 120, (c, e) => { const ps = [P(bx(1.1, 0.04, 0.035), M(c), 0, 1.74, 0.018)]; for (let k = 0; k < 5; k++) { const x = -0.44 + k * 0.22, len = 0.2 + (k % 2) * 0.05; ps.push(P(bx(0.045, len, 0.008), M([e.ac, LT, SLATE][k % 3]), x, 1.72 - len / 2, 0.04), P(cy(0.05, 0.05, 0.012, 14), M(k === 2 ? '#9a9ca8' : GOLD, { metalness: 0.5, roughness: 0.35 }), x, 1.72 - len - 0.04, 0.045, { rx: HP })); } return up(ps, -1.74); }, HANG),
  I('hoop', '籃框', LT, 'sport', 220, (c, e) => [P(bx(0.9, 0.6, 0.04), M(c), 0, 0, 0.06), P(bx(0.1, 0.1, 0.05), M(DK), 0, 0, 0.025), ...tubeFlat(e.ac, [[-0.16, -0.24], [0.16, -0.24], [0.16, 0.0], [-0.16, 0.0], [-0.16, -0.24]], 0.083).map(p => ({ ...p, s: [1, 2.5, 1] })),
    P(bx(0.06, 0.04, 0.1), M(DK), 0, -0.2, 0.12), P(tor(0.17, 0.014), M('#a8644a'), 0, -0.2, 0.31, { rx: HP }), P(F.cy(0.165, 0.11, 0.22, 10), M(LT, { transparent: true, opacity: 0.45 }), 0, -0.32, 0.31)], HANG),
  I('mirror', '鏡牆', '#7d7f8a', 'gym', 240, () => [P(bx(2.06, 1.3, 0.03), steel(), 0, 0, 0.015), LP(pic('mirror', 2.0, 1.24, 256, 159, ART.mirror), 0, 0, 0.032), P(bx(0.012, 1.24, 0.006), steel(), -0.34, 0, 0.034), P(bx(0.012, 1.24, 0.006), steel(), 0.34, 0, 0.034)], FIXC),
  I('banner-fit', '標語橫幅', DK, 'gym sport', 90, (c, e) => framed(pic('ban_fit' + e.ac, 1.5, 0.34, 384, 87, (g, w, h) => ART.banner(g, w, h, '再一下！', e.ac)), 1.5, 0.34, c), HANG),
  I('wall-bars', '肋木架', WOOD, 'gym sport', 200, c => { const bars = [P(bx(0.06, 2.2, 0.09), M(c), -0.4, 1.15, 0.045), P(bx(0.06, 2.2, 0.09), M(c), 0.4, 1.15, 0.045)]; for (let k = 0; k < 9; k++) bars.push(P(cy(0.02, 0.02, 0.8, 8), M(F.tint(c, 0.25)), 0, 0.3 + k * 0.23, 0.08, { rz: HP })); return up(bars, -1.15); }, HANG),
  I('menu-board', '黑板菜單', WOOD2, 'rest', 100, c => framed(pic('menu', 0.9, 0.62, 288, 198, ART.menu), 0.9, 0.62, c), HANG),
  // 地上的家具
  I('bookcase', '大書櫃', WOOD2, 'office rest', 260, (c, e) => bookcase(7 + e.seed, c), STAND),
  I('pouf', '軟墊凳', '#8f8aa0', 'office rest', 70, c => pouf(c)),
  I('floor-lamp', '立燈', WARM, 'office rest meet', 110, c => floorLamp(c)),
  I('draft-table', '製圖桌', WOOD, 'office', 280, (c, e) => draftTable(e.ac, c), STAND),
  I('bar-stool', '高腳凳', '#8f8aa0', 'office rest', 60, c => barStool(c)),
  I('roll-bin', '圖紙桶', DK, 'office', 50, (c, e) => rollBin(e.ac), { tint: false }),
  I('credenza', '矮櫃', '#3a3942', 'office game rest', 300, (c, e) => credenza(e.ac, e.c), { wall: 'stand', tint: false }),
  I('rack', '機櫃', '#7b5cff', 'office', 320, c => rack(c), STAND),
  I('crates', '收納箱', '#8f8577', 'office', 60, () => crates(), { tint: false }),
  I('coffee-bar', '咖啡吧', '#3a3942', 'rest', 400, (c, e) => coffeeBar(e.ac), { wall: 'stand', tint: false, spots: [{ x: 0.1, z: 0.68, face: Math.PI, act: 'coffee', text: '泡咖啡', y: 0 }] }),
  // 地墊（顏色＝底色；邊上的細線跟房間色）
  I('rug-s', '方地墊（小）', '#2b2840', 'office rest game meet', 60, (c, e) => rugItem(1.7, 1.2, c, e.ac, 0.08), { flat: true }),
  I('rug-m', '方地墊（中）', '#2b2840', 'office rest game meet', 100, (c, e) => rugItem(2.4, 1.95, c, e.ac, 0.1), { flat: true }),
  I('rug-l', '方地墊（大）', '#2b2840', 'meet rest office', 150, (c, e) => rugItem(3.6, 2.4, c, e.ac, 0.1), { flat: true }),
];
const DEF = Object.fromEntries(ITEMS.map(d => [d.id, d]));
