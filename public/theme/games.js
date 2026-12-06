// 成員閒著時在電腦上玩的小遊戲（只畫畫面，自己會動的示範模式）。
// drawGame(c, w, h, id, t, seed, big)：把遊戲 id 在時間 t（秒）的畫面畫滿 w×h；seed 是玩的那位成員（每位進度不同）；big＝放大看（多畫細節）。
// gameMood(id, t, seed)：同一條時間線上現在是 'play'（在玩）、'win'（贏了／升級）、'lose'（輸了）。
// 做法：全部畫在 128×76 的虛擬座標再等比放大。
//   ・「真的在玩」的遊戲（貪食蛇、方塊、打磚塊、乒乓、迷宮、踩地雷、2048、消消樂、五子棋）：每位成員一份小狀態，
//     由時間推進；時間被切成固定長度的「場次」，每場從頭算起，所以時間亂跳、倒退也沒關係（重算一次而已）。
//   ・其餘（小蜜蜂、跑酷、賽車、接水果、飛飛鳥、打地鼠、節奏）：畫面直接由（時間、seed）算出來，沒有狀態。
export const GAMES = [
  { id: 'snake', name: '貪食蛇' }, { id: 'blocks', name: '方塊' }, { id: 'breakout', name: '打磚塊' }, { id: 'pong', name: '乒乓' },
  { id: 'invaders', name: '小蜜蜂' }, { id: 'runner', name: '跑酷' }, { id: 'maze', name: '吃豆迷宮' }, { id: 'racer', name: '賽車' },
  { id: 'catch', name: '接水果' }, { id: 'mines', name: '踩地雷' }, { id: '2048', name: '2048' }, { id: 'match3', name: '消消樂' },
  { id: 'flappy', name: '飛飛鳥' }, { id: 'whack', name: '打地鼠' }, { id: 'rhythm', name: '節奏遊戲' }, { id: 'gomoku', name: '五子棋' },
];

// ───────── 共用小工具 ─────────
const VW = 128, VH = 76, EPS = 0.04, TAU = Math.PI * 2;
const OVER_S = 3.2;      // 輸贏畫面停幾秒
const EPOCH = 200;       // 有狀態的遊戲：一個場次幾秒
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, p) => a + (b - a) * p;
const sstep = p => { p = clamp(p, 0, 1); return p * p * (3 - 2 * p); };
const frac = v => v - Math.floor(v);
const tri = v => { v = frac(v); return v < 0.5 ? v * 4 - 1 : 3 - v * 4; };   // 三角波 -1..1
const fold = (x, a, b) => { const L = b - a; let v = (x - a) % (2 * L); if (v < 0) v += 2 * L; return a + (v > L ? 2 * L - v : v); };   // 在 a..b 之間來回反彈
function h32(a, b, c) {   // 整數雜湊
  let x = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177);
  x = Math.imul(x ^ (x >>> 15), 2246822519); x = Math.imul(x ^ (x >>> 13), 3266489917);
  return (x ^ (x >>> 16)) >>> 0;
}
const hf = (a, b, c) => h32(a, b, c) / 4294967296;
function rnd(o) { let z = (o.r = (o.r + 0x6D2B79F5) | 0); z = Math.imul(z ^ (z >>> 15), z | 1); z ^= z + Math.imul(z ^ (z >>> 7), z | 61); return ((z ^ (z >>> 14)) >>> 0) / 4294967296; }   // 帶狀態的亂數（狀態放在 o.r）
const ri = (o, n) => Math.floor(rnd(o) * n);
function nseed(s) { if (typeof s === 'number' && isFinite(s)) return Math.floor(s) | 0; let x = 7; for (const ch of String(s ?? '')) x = Math.imul(x, 31) + ch.charCodeAt(0) | 0; return x; }

function rr(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); c.fill(); }   // 圓角方塊
function ci(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
function poly(c, pts) { c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); c.fill(); }
function star(c, x, y, r) { if (r <= 0.05) return; const q = r * 0.28; c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + q, y - q); c.lineTo(x + r, y); c.lineTo(x + q, y + q); c.lineTo(x, y + r); c.lineTo(x - q, y + q); c.lineTo(x - r, y); c.lineTo(x - q, y - q); c.closePath(); c.fill(); }

// 3×5 點陣字（不靠字型，小螢幕也銳利）
const FONT = {
  0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001001001001', 8: '111101111101111', 9: '111101111001111',
  A: '111101111101101', B: '110101110101110', C: '111100100100111', D: '110101101101110', E: '111100111100111', F: '111100111100100', G: '111100101101111', H: '101101111101101', I: '111010010010111', K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '111101101101111', P: '111101111100100', R: '111101110101101', S: '111100111001111', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
  '!': '010010010000010', '+': '000010111010000', '-': '000000111000000', ':': '000010000010000', ' ': '000000000000000',
};
const GLY = {};
for (const k in FONT) { const s = FONT[k], runs = []; for (let r = 0; r < 5; r++) for (let x = 0; x < 3; x++) if (s[r * 3 + x] === '1') { let n = 1; while (x + n < 3 && s[r * 3 + x + n] === '1') n++; runs.push(x, r, n); x += n - 1; } GLY[k] = runs; }
function ptext(c, s, x, y, px, col) {
  c.fillStyle = col; s = String(s);
  for (let i = 0; i < s.length; i++) { const g = GLY[s[i]]; if (g) for (let j = 0; j < g.length; j += 3) c.fillRect(x + (i * 4 + g[j]) * px, y + g[j + 1] * px, g[j + 2] * px + EPS, px + EPS); }
}
const ptw = (s, px) => (String(s).length * 4 - 1) * px;
function ptextR(c, s, xr, y, px, col) { ptext(c, s, xr - ptw(s, px), y, px, col); }   // 靠右

// 玩家的頭像：彩色圓臉、兩個眼睛（贏了笑、輸了瞇眼）。（x, y）是中心，s 是寬
const KV = ['#e39e3a', '#3fa9f5', '#e8578b', '#5cc46a', '#b68cff', '#f0f0f0'];
function player(c, x, y, s, seed, mood) {
  const r = s * 0.46, ex = s * 0.17, ew = s * 0.09;
  c.fillStyle = '#14151a'; c.beginPath(); c.arc(x, y, r + s * 0.05, 0, 7); c.fill();
  c.fillStyle = KV[(seed >>> 0) % KV.length]; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  c.fillStyle = '#14151a';
  if (mood === 'lose') { c.fillRect(x - ex - ew, y - s * 0.06, ew * 2, s * 0.06); c.fillRect(x + ex - ew, y - s * 0.06, ew * 2, s * 0.06); }
  else { c.fillRect(x - ex - ew * 0.6, y - s * 0.16, ew * 1.2, s * 0.16); c.fillRect(x + ex - ew * 0.6, y - s * 0.16, ew * 1.2, s * 0.16); }
  if (mood === 'win') { c.fillRect(x - s * 0.18, y + s * 0.1, s * 0.36, s * 0.07); c.fillRect(x - s * 0.22, y + s * 0.05, s * 0.06, s * 0.07); c.fillRect(x + s * 0.16, y + s * 0.05, s * 0.06, s * 0.07); }
}

// 輸贏畫面、小慶祝
const SPK = ['#ffe14d', '#ffffff', '#ff8ad0', '#7be7ff'];
function sparks(c, p, n) {
  for (let i = 0; i < n; i++) { const q = p * 0.9 + i * 0.37, k = Math.floor(q), ph = q - k; c.fillStyle = SPK[i & 3]; star(c, 6 + hf(i, 3, k) * (VW - 12), 5 + hf(i, 5, k) * (VH - 10), Math.sin(ph * Math.PI) * (2.2 + (i % 3))); }
}
function endFx(c, kind, p, label) {   // p：結束後過了幾秒
  if (kind === 'lose') {
    c.globalAlpha = Math.min(0.45, p * 2); c.fillStyle = '#16060c'; c.fillRect(0, 0, VW, VH);
    if (p > 0.3) {
      c.globalAlpha = 0.8; c.fillStyle = '#000'; c.fillRect(0, 27, VW, 22); c.globalAlpha = 1;
      c.fillStyle = '#ff4d63'; c.fillRect(0, 27, VW, 1); c.fillRect(0, 48, VW, 1);
      if (p < 1.1 || frac(p * 1.4) < 0.72) { ptext(c, 'GAME OVER', 30, 34, 2, '#7a1626'); ptext(c, 'GAME OVER', 29, 33, 2, '#ff4d63'); }
    }
    c.globalAlpha = 1;
  } else {
    const a = Math.max(0, 0.45 - p * 1.5); if (a > 0) { c.globalAlpha = a; c.fillStyle = '#fff8d0'; c.fillRect(0, 0, VW, VH); }
    const lw = ptw(label, 3), by = 30 - Math.abs(Math.sin(p * 5)) * 3 * Math.max(0, 1 - p * 0.4);
    c.globalAlpha = 0.72; c.fillStyle = '#000'; rr(c, 64 - lw / 2 - 5, 24, lw + 10, 26, 4); c.globalAlpha = 1;
    ptext(c, label, 64 - lw / 2 + 1, by + 1, 3, '#a8560a'); ptext(c, label, 64 - lw / 2, by, 3, '#ffe14d');
    sparks(c, p, 12);
  }
}

// ───────── 有狀態的遊戲：共用的推進器 ─────────
const SIMS = new Map();   // 'id:seed' → { ep 場次, step 已推進幾步, r 亂數, g 這一局, over 結束後過了幾步, f, u }
function simOf(G, seed, t) {
  const T = t + hf(seed, G.n, 77) * EPOCH, ep = Math.floor(T / EPOCH), u = T - ep * EPOCH, fs = u * G.hz, step = Math.floor(fs), key = G.id + ':' + seed;
  let e = SIMS.get(key);
  if (!e || e.ep !== ep || step < e.step - G.back) {   // 新場次或時間倒退太多：從這場開頭重算
    if (!e && SIMS.size >= 400) { let n = 0; for (const k of SIMS.keys()) { SIMS.delete(k); if (++n >= 100) break; } }
    e = { ep, step: 0, r: h32(seed, ep, G.n + 100), g: null, over: 0, f: 0, u: 0 };
    e.g = G.init(e); SIMS.set(key, e);
  }
  while (e.step < step) {
    const g = e.g;
    if (g.over) { if (++e.over >= G.hz * OVER_S) { e.g = G.init(e); e.over = 0; } }   // 輸贏畫面播完，開新的一局
    else { if (g.cheer > 0) g.cheer--; G.step(g, e); }
    e.step++;
  }
  e.f = step < e.step ? 1 : fs - step; e.u = u;
  return e;
}
// 沒狀態的遊戲：一輪固定 len 秒，最後 OVER_S 秒是輸贏畫面
const RUN = { run: 0, u: 0, rs: 0, lose: false, P: 0, uc: 0, a: 0, b: 0 };
function runOf(G, seed, t) {
  const T = t + hf(seed, G.n, 77) * G.len * 9, R = RUN;
  R.run = Math.floor(T / G.len); R.u = T - R.run * G.len; R.rs = h32(seed, R.run, G.n + 100); R.lose = R.rs % 100 < G.loseP; R.P = G.len - OVER_S; R.uc = R.P;
  if (G.prep) G.prep(R);
  return R;
}

const DEF = {};
function def(id, o) { o.id = id; o.n = GAMES.findIndex(g => g.id === id); if (o.hz) o.back = Math.ceil(o.hz * 0.4); DEF[id] = o; }

// ───────── 貪食蛇 ─────────
const SW = 24, SH = 13, SC = 5, SX = 4, SY = 10;
const snStamp = new Uint16Array(SW * SH), snQ = new Int16Array(SW * SH); let snTick = 0;
function snSpace(g, start, lim) {   // 從 start 出發能走到幾格（數到 lim 就停）
  if (++snTick > 65000) { snStamp.fill(0); snTick = 1; }
  let qh = 0, qt = 0, n = 0; snQ[qt++] = start; snStamp[start] = snTick;
  while (qh < qt && n < lim) {
    const p = snQ[qh++], x = p % SW, y = (p - x) / SW; n++;
    for (let k = 0; k < 4; k++) { const nx = x + DX[k], ny = y + DY[k]; if (nx < 0 || ny < 0 || nx >= SW || ny >= SH) continue; const q = ny * SW + nx; if (g.occ[q] || snStamp[q] === snTick) continue; snStamp[q] = snTick; snQ[qt++] = q; }
  }
  return n;
}
function snFood(g, e) { for (let i = 0; i < 60; i++) { const p = ri(e, SW * SH); if (!g.occ[p]) return p; } for (let p = 0; p < SW * SH; p++) if (!g.occ[p]) return p; return 0; }
def('snake', {
  bg: '#0a1a18', hz: 10, winLabel: 'CLEAR',
  init(e) {
    const g = { body: [], dir: 0, occ: new Uint8Array(SW * SH), food: 0, score: 0, over: null, cheer: 0, slop: 0.12 + rnd(e) * 0.5 };
    const y = 3 + ri(e, SH - 6), x = 6 + ri(e, 8);
    for (let i = 0; i < 4; i++) { g.body.push(y * SW + x - i); g.occ[y * SW + x - i] = 1; }
    g.food = snFood(g, e); return g;
  },
  step(g, e) {
    const b = g.body, hd = b[0], hx = hd % SW, hy = (hd - hx) / SW, fx = g.food % SW, fy = (g.food - fx) / SW, tail = b[b.length - 1];
    const careful = rnd(e) >= g.slop;   // 偶爾不看路，才會真的撞到
    let best = -1, bs = 1e9;
    for (let j = 0; j < 3; j++) {
      const k = (g.dir + (j === 0 ? 0 : j === 1 ? 1 : 3)) & 3, nx = hx + DX[k], ny = hy + DY[k];
      if (nx < 0 || ny < 0 || nx >= SW || ny >= SH) continue;
      const q = ny * SW + nx; if (g.occ[q] && q !== tail) continue;
      let s = Math.abs(nx - fx) + Math.abs(ny - fy) - (j === 0 ? 0.3 : 0) + rnd(e) * 0.2;
      if (careful && b.length > 6) { const lim = Math.min(b.length + 6, 70); if (snSpace(g, q, lim) < lim) s += 100; }
      if (s < bs) { bs = s; best = k; }
    }
    if (best < 0) { g.over = 'lose'; return; }
    const nq = (hy + DY[best]) * SW + hx + DX[best]; g.dir = best;
    if (nq === g.food) {
      b.unshift(nq); g.occ[nq] = 1; g.score++;
      if (g.score >= 36) { g.over = 'win'; return; }
      if (g.score % 10 === 0) g.cheer = 14;
      g.food = snFood(g, e);
    } else { g.occ[tail] = 0; b.pop(); b.unshift(nq); g.occ[nq] = 1; }
  },
  draw(c, e, seed, big) {
    const g = e.g, b = g.body, red = g.over === 'lose' && (e.over & 2);
    c.fillStyle = '#2f7d62'; c.fillRect(SX - 2, SY - 2, SW * SC + 3, SH * SC + 3);
    c.fillStyle = '#0f2a24'; c.fillRect(SX - 1, SY - 1, SW * SC + 1, SH * SC + 1);
    if (big) { c.fillStyle = '#133229'; for (let y = 0; y < SH; y++) for (let x = y & 1; x < SW; x += 2) c.fillRect(SX + x * SC - 0.5, SY + y * SC - 0.5, SC, SC); }
    const fx = SX + (g.food % SW) * SC, fy = SY + Math.floor(g.food / SW) * SC;
    c.fillStyle = '#ff5a6e'; rr(c, fx, fy, 4, 4, 1.5); c.fillStyle = '#9dff8a'; c.fillRect(fx + 2, fy - 1, 1, 1.4);
    for (let i = b.length - 1; i >= 0; i--) {   // 每一節連到前一節，轉彎才不會斷
      const p = b[i], x = p % SW, y = (p - x) / SW, q = i ? b[i - 1] : p, x2 = q % SW, y2 = (q - x2) / SW;
      c.fillStyle = red ? '#ff5a6e' : (i & 1) ? '#2fb862' : '#4be07f';
      c.fillRect(SX + Math.min(x, x2) * SC, SY + Math.min(y, y2) * SC, Math.abs(x - x2) * SC + 4, Math.abs(y - y2) * SC + 4);
    }
    const hx = SX + (b[0] % SW) * SC, hy = SY + Math.floor(b[0] / SW) * SC;
    c.fillStyle = red ? '#ffd0d6' : '#d6ff8a'; rr(c, hx - 0.5, hy - 0.5, 5, 5, 1.2);
    if (big) { c.fillStyle = '#10221c'; const px = DY[g.dir] * 1.2, py = DX[g.dir] * 1.2, ox = DX[g.dir], oy = DY[g.dir]; ci(c, hx + 2 + ox + px, hy + 2 + oy + py, 0.6); ci(c, hx + 2 + ox - px, hy + 2 + oy - py, 0.6); }
    // 分數列
    c.fillStyle = '#ff5a6e'; rr(c, SX, 2, 4, 4, 1.5); ptext(c, g.score, SX + 6, 2, 1, '#d6ff8a');
    if (big) { ptextR(c, 'LV ' + (1 + Math.floor(g.score / 10)), 110, 2, 1, '#4be07f'); }
    player(c, 119, 4.5, 7, seed, g.over === 'lose' ? 'lose' : g.cheer > 0 || g.over ? 'win' : 'play');
  },
});

// ───────── 方塊 ─────────
const BW = 10, BH = 18, BX = 44, BY = 2, BC = 4;
const TCOL = ['#3fd8ff', '#4f7bff', '#ff9a3d', '#ffd93d', '#4ddc7c', '#c77dff', '#ff5a6e'];
const TET = [[0, 1, 1, 1, 2, 1, 3, 1], [0, 0, 0, 1, 1, 1, 2, 1], [2, 0, 0, 1, 1, 1, 2, 1], [1, 0, 2, 0, 1, 1, 2, 1], [1, 0, 2, 0, 0, 1, 1, 1], [1, 0, 0, 1, 1, 1, 2, 1], [0, 0, 1, 0, 1, 1, 2, 1]].map((s, ti) => {
  const rots = [s];   // 四個方向各一份
  for (let r = 1; r < 4; r++) { const p = rots[r - 1], n = []; for (let i = 0; i < 8; i += 2) { if (ti === 3) n.push(p[i], p[i + 1]); else n.push((ti === 0 ? 3 : 2) - p[i + 1], p[i]); } rots.push(n); }
  return rots;
});
const tTmp = new Uint8Array(BW * BH);
function tFits(grid, ty, ro, px, py) { const s = TET[ty][ro]; for (let i = 0; i < 8; i += 2) { const x = px + s[i], y = py + s[i + 1]; if (x < 0 || x >= BW || y >= BH) return false; if (y >= 0 && grid[y * BW + x]) return false; } return true; }
function tPlan(g, e) {   // 幫這一塊找落點（偶爾亂放，才會有輸的時候）
  const sloppy = rnd(e) < g.slop; let bs = -1e9; g.tro = 0; g.tpx = g.px;
  for (let ro = 0; ro < 4; ro++) for (let px = -2; px < BW; px++) {
    if (!tFits(g.grid, g.ty, ro, px, 0)) continue;
    let py = 0; while (tFits(g.grid, g.ty, ro, px, py + 1)) py++;
    let sc;
    if (sloppy) sc = rnd(e) + py * 0.05;
    else {
      tTmp.set(g.grid); const s = TET[g.ty][ro];
      for (let i = 0; i < 8; i += 2) { const y = py + s[i + 1]; if (y >= 0) tTmp[y * BW + px + s[i]] = 1; }
      let lines = 0, holes = 0, agg = 0, bump = 0, prev = -1;
      for (let y = 0; y < BH; y++) { let full = true; for (let x = 0; x < BW; x++) if (!tTmp[y * BW + x]) { full = false; break; } if (full) lines++; }
      for (let x = 0; x < BW; x++) { let hgt = 0; for (let y = 0; y < BH; y++) { if (tTmp[y * BW + x]) { if (!hgt) hgt = BH - y; } else if (hgt) holes++; } agg += hgt; if (prev >= 0) bump += Math.abs(hgt - prev); prev = hgt; }
      sc = -0.51 * (agg - lines * BW) + 7.6 * lines - 3.6 * holes - 1.8 * bump + rnd(e) * 0.5;
    }
    if (sc > bs) { bs = sc; g.tro = ro; g.tpx = px; }
  }
}
function tSpawn(g, e) { g.ty = g.next; g.next = ri(e, 7); g.px = 3; g.py = 0; g.ro = 0; g.tick = 0; if (!tFits(g.grid, g.ty, 0, 3, 0)) { g.over = 'lose'; return; } tPlan(g, e); }
def('blocks', {
  bg: '#120e26', hz: 16, winLabel: 'CLEAR',
  init(e) {
    const g = { grid: new Uint8Array(BW * BH), ty: 0, next: ri(e, 7), px: 3, py: 0, ro: 0, tro: 0, tpx: 3, tick: 0, rows: [], ft: 0, lines: 0, score: 0, over: null, cheer: 0, slop: 0.03 + rnd(e) * 0.2, goal: 12 + ri(e, 6) };
    const rows = 1 + ri(e, 4);   // 一開始就有幾排，像玩到一半
    for (let y = BH - rows; y < BH; y++) { const hole = ri(e, BW), hole2 = ri(e, BW); for (let x = 0; x < BW; x++) if (x !== hole && x !== hole2 && rnd(e) < 0.9) g.grid[y * BW + x] = 1 + ri(e, 7); }
    tSpawn(g, e); return g;
  },
  step(g, e) {
    if (g.ft > 0) {   // 消掉的那幾排先閃一下
      if (--g.ft === 0) { for (const r of g.rows) { g.grid.copyWithin(BW, 0, r * BW); g.grid.fill(0, 0, BW); } g.rows = []; if (g.lines >= g.goal) { g.over = 'win'; return; } tSpawn(g, e); }
      return;
    }
    if (g.ro !== g.tro) { const nr = (g.ro + 1) & 3; if (tFits(g.grid, g.ty, nr, g.px, g.py)) g.ro = nr; else if (tFits(g.grid, g.ty, g.tro, g.px, g.py)) g.ro = g.tro; else g.tro = g.ro; }
    if (g.px !== g.tpx) { const nx = g.px + Math.sign(g.tpx - g.px); if (tFits(g.grid, g.ty, g.ro, nx, g.py)) g.px = nx; else g.tpx = g.px; }
    g.tick++;
    if (g.ro === g.tro && g.px === g.tpx ? true : g.tick % 3 === 0) {
      if (tFits(g.grid, g.ty, g.ro, g.px, g.py + 1)) { g.py++; return; }
      const s = TET[g.ty][g.ro]; let top = false;   // 落地
      for (let i = 0; i < 8; i += 2) { const y = g.py + s[i + 1]; if (y < 1) top = true; if (y >= 0) g.grid[y * BW + g.px + s[i]] = g.ty + 1; }
      for (let y = 0; y < BH; y++) { let full = true; for (let x = 0; x < BW; x++) if (!g.grid[y * BW + x]) { full = false; break; } if (full) g.rows.push(y); }
      if (g.rows.length) { const n = g.rows.length; g.lines += n; g.score += [0, 100, 300, 500, 800][n] || 800; g.ft = 5; if (n >= 2) g.cheer = 20; g.py = -9; return; }
      if (top) { g.over = 'lose'; return; }
      tSpawn(g, e);
    }
  },
  draw(c, e, seed, big) {
    const g = e.g, cs = big ? 3.6 : 3;
    c.fillStyle = '#4a3c8c'; c.fillRect(BX - 2, BY - 1, BW * BC + 3, BH * BC + 2);
    c.fillStyle = '#0a0818'; c.fillRect(BX - 1, BY - 1, BW * BC + 1, BH * BC + 1);
    if (big) { c.fillStyle = '#15112b'; for (let x = 1; x < BW; x++) c.fillRect(BX + x * BC - 0.6, BY, 0.25, BH * BC); }
    for (let y = 0; y < BH; y++) {
      const fl = g.ft > 0 && g.rows.includes(y);
      for (let x = 0; x < BW; x++) { const v = g.grid[y * BW + x]; if (!v) continue; c.fillStyle = fl ? ((g.ft & 1) ? '#ffffff' : '#ffe9a8') : TCOL[v - 1]; c.fillRect(BX + x * BC, BY + y * BC, cs, cs); if (big && !fl) { c.fillStyle = 'rgba(255,255,255,.28)'; c.fillRect(BX + x * BC, BY + y * BC, cs, 0.8); } }
    }
    if (!g.over && g.ft <= 0 && g.py > -5) {
      const s = TET[g.ty][g.ro];
      if (big) { let gy = g.py; while (tFits(g.grid, g.ty, g.ro, g.px, gy + 1)) gy++; c.fillStyle = 'rgba(255,255,255,.13)'; for (let i = 0; i < 8; i += 2) c.fillRect(BX + (g.px + s[i]) * BC, BY + (gy + s[i + 1]) * BC, cs, cs); }
      c.fillStyle = TCOL[g.ty]; for (let i = 0; i < 8; i += 2) c.fillRect(BX + (g.px + s[i]) * BC, BY + (g.py + s[i + 1]) * BC, cs, cs);
    }
    // 左：下一塊＋成員
    c.fillStyle = '#1d1740'; rr(c, 8, 4, 28, 22, 3);
    if (big) ptext(c, 'NEXT', 10, 6, 1, '#8d7fe0');
    const n = TET[g.next][0]; c.fillStyle = TCOL[g.next]; for (let i = 0; i < 8; i += 2) c.fillRect(14 + n[i] * 4 + (g.next === 0 ? 0 : 2), 12 + n[i + 1] * 4 + (g.next === 0 ? 0 : 1), cs, cs);
    player(c, 22, 50, 20, seed, g.over === 'lose' ? 'lose' : g.cheer > 0 || g.over ? 'win' : 'play');
    // 右：分數、排數
    c.fillStyle = '#1d1740'; rr(c, 92, 4, 30, 16, 3); if (big) ptext(c, 'SCORE', 95, 6, 1, '#8d7fe0'); ptextR(c, g.score, 119, big ? 13 : 9, 1, '#ffd93d');
    c.fillStyle = '#1d1740'; rr(c, 92, 24, 30, 16, 3); if (big) ptext(c, 'LINES', 95, 26, 1, '#8d7fe0'); ptextR(c, g.lines, 119, big ? 33 : 29, 1, '#4ddc7c');
    for (let i = 0; i < 6; i++) { c.fillStyle = i < Math.min(6, Math.ceil(g.lines * 6 / g.goal)) ? TCOL[i] : '#241c4d'; c.fillRect(94 + i * 4.6, 46, 3.6, 22); }
  },
});

// ───────── 打磚塊 ─────────
const KC = 10, KR = 5, KBW = 12, KBH = 5, KX = 4, KY = 10, KPY = 68;
const KCOL = ['#ff5a6e', '#ff9a3d', '#ffd93d', '#4ddc7c', '#3fa9f5'];
function brAim(g, e, x) {   // 板子把球打向還在的磚塊
  let tgt = -1, cnt = 0; for (let i = 0; i < KC * KR; i++) if (g.br[i]) { cnt++; if (rnd(e) * cnt < 1) tgt = i; }
  let dx = tgt < 0 ? 0 : KX + (tgt % KC) * KBW + 5.5 - x, dy = tgt < 0 ? -1 : KY + Math.floor(tgt / KC) * KBH + 2 - KPY;
  dx = clamp(dx, dy * 1.15, -dy * 1.15); const L = Math.hypot(dx, dy) || 1;
  g.sp = Math.min(84, g.sp + 0.5); g.vx = dx / L * g.sp; g.vy = dy / L * g.sp;
  g.off = rnd(e) < g.miss ? (rnd(e) < 0.5 ? -14 : 14) : (rnd(e) - 0.5) * 12;   // 下一球接不接得到
}
def('breakout', {
  bg: '#080d22', hz: 30, winLabel: 'CLEAR',
  init(e) {
    const g = { br: new Uint8Array(KC * KR), left: 0, bx: 64, by: 66, vx: 0, vy: 0, sp: 60, px: 64, off: 0, lives: 3, score: 0, wait: 20, hit: -1, hitT: 0, over: null, cheer: 0, miss: 0.05 + rnd(e) * 0.14 };
    const pat = ri(e, 4);
    for (let i = 0; i < KC * KR; i++) { const x = i % KC, y = (i - x) / KC; if (pat === 1 ? (x + y) % 3 !== 2 : pat === 2 ? x !== 4 && x !== 5 : pat === 3 ? !(y === 2 && x % 2) : true) { g.br[i] = 1; g.left++; } }
    return g;
  },
  step(g, e) {
    const dt = 1 / 30;
    if (g.hitT > 0) g.hitT--;
    if (g.wait > 0) { g.bx = g.px; g.by = KPY - 2; if (--g.wait === 0) brAim(g, e, g.bx); return; }
    const tx = g.vy > 0 ? fold(g.bx + g.vx * (KPY - g.by) / g.vy, 2, 126) + g.off : g.bx * 0.5 + 32, mv = 120 * dt;
    g.px = clamp(g.px + clamp(tx - g.px, -mv, mv), 10, 118);
    let nx = g.bx + g.vx * dt, ny = g.by + g.vy * dt;
    if (nx < 2) { nx = 4 - nx; g.vx = -g.vx; } else if (nx > 126) { nx = 252 - nx; g.vx = -g.vx; }
    if (ny < 9) { ny = 18 - ny; g.vy = -g.vy; }
    const cx = Math.floor((nx - KX) / KBW), cy = Math.floor((ny - KY) / KBH);
    if (cx >= 0 && cx < KC && cy >= 0 && cy < KR && g.br[cy * KC + cx]) {
      g.br[cy * KC + cx] = 0; g.left--; g.score += 10 * (KR - cy); g.hit = cy * KC + cx; g.hitT = 6;
      if (Math.floor((g.by - KY) / KBH) !== cy) g.vy = -g.vy; else g.vx = -g.vx;
      nx = g.bx; ny = g.by;
      if (!g.left) { g.over = 'win'; return; }
    }
    if (g.vy > 0 && g.by <= KPY && ny > KPY && Math.abs(nx - g.px) <= 10.5) { ny = KPY; brAim(g, e, nx); }
    if (ny > 82) { if (--g.lives <= 0) { g.over = 'lose'; return; } g.wait = 24; g.sp = 60; g.vx = g.vy = 0; return; }
    g.bx = nx; g.by = ny;
  },
  draw(c, e, seed, big) {
    const g = e.g;
    c.fillStyle = '#1b2550'; c.fillRect(0, 8, VW, 1);
    for (let i = 0; i < KC * KR; i++) {
      const x = KX + (i % KC) * KBW, y = KY + Math.floor(i / KC) * KBH, row = Math.floor(i / KC);
      if (g.br[i]) { c.fillStyle = KCOL[row]; c.fillRect(x, y, KBW - 1, KBH - 1); if (big) { c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(x, y, KBW - 1, 0.9); } }
      else if (i === g.hit && g.hitT > 0) { c.globalAlpha = g.hitT / 6; c.fillStyle = '#ffffff'; c.fillRect(x - 1, y - 1, KBW + 1, KBH + 1); c.globalAlpha = 1; }
    }
    c.fillStyle = KV[(seed >>> 0) % KV.length]; rr(c, g.px - 9, KPY + 1.5, 18, 3.4, 1.6); c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(g.px - 6, KPY + 2, 12, 0.9);
    if (!g.over || g.over === 'win') {
      if (big && !g.wait) { c.fillStyle = '#ffffff'; for (let i = 3; i > 0; i--) { c.globalAlpha = 0.16 * (4 - i); ci(c, g.bx - g.vx * i * 0.018, g.by - g.vy * i * 0.018, 1.5); } c.globalAlpha = 1; }
      c.fillStyle = '#ffffff'; rr(c, g.bx - 1.5, g.by - 1.5, 3, 3, 1.4);
    }
    ptext(c, g.score, 3, 2, 1, '#ffd93d');
    for (let i = 0; i < g.lives; i++) { c.fillStyle = '#ff5a6e'; rr(c, 121 - i * 6, 2, 4, 4, 1.6); }
    if (big) player(c, 64, 4, 6.5, seed, g.over === 'lose' ? 'lose' : g.over ? 'win' : 'play');
  },
});

// ───────── 乒乓 ─────────
function pgServe(g, e, dir) { g.bx = 64; g.by = 20 + rnd(e) * 36; g.sp = 58; g.vx = dir * g.sp; g.vy = (rnd(e) - 0.5) * 60; g.wait = 22; g.lerr = pgErr(e, g.lm); g.rerr = pgErr(e, g.rm); }
function pgErr(e, m) { return rnd(e) < m ? (rnd(e) < 0.5 ? -1 : 1) * (11 + rnd(e) * 5) : (rnd(e) - 0.5) * 12; }   // 偶爾故意差一點，接不到
def('pong', {
  bg: '#0a0a10', hz: 30, winLabel: 'YOU WIN',
  init(e) { const g = { bx: 64, by: 38, vx: 0, vy: 0, sp: 58, ly: 38, ry: 38, ls: 0, rs: 0, wait: 0, lerr: 0, rerr: 0, over: null, cheer: 0, lm: 0.14 + rnd(e) * 0.14, rm: 0.16 + rnd(e) * 0.14 }; pgServe(g, e, rnd(e) < 0.5 ? -1 : 1); return g; },
  step(g, e) {
    const dt = 1 / 30, mv = 80 * dt;
    const lt = g.vx < 0 && !g.wait ? fold(g.by + g.vy * (g.bx - 9) / -g.vx, 3, 73) + g.lerr : 38 + (g.by - 38) * 0.35;
    const rt = g.vx > 0 && !g.wait ? fold(g.by + g.vy * (119 - g.bx) / g.vx, 3, 73) + g.rerr : 38 + (g.by - 38) * 0.35;
    g.ly = clamp(g.ly + clamp(lt - g.ly, -mv, mv), 8, 68); g.ry = clamp(g.ry + clamp(rt - g.ry, -mv, mv), 8, 68);
    if (g.wait > 0) { g.wait--; return; }
    let nx = g.bx + g.vx * dt, ny = g.by + g.vy * dt;
    if (ny < 3) { ny = 6 - ny; g.vy = -g.vy; } else if (ny > 73) { ny = 146 - ny; g.vy = -g.vy; }
    if (g.vx < 0 && nx <= 9 && g.bx > 9 && Math.abs(ny - g.ly) <= 8.5) { g.sp = Math.min(105, g.sp * 1.05); g.vx = g.sp; g.vy = (ny - g.ly) / 8.5 * 50; nx = 9; g.rerr = pgErr(e, g.rm); }
    else if (g.vx > 0 && nx >= 119 && g.bx < 119 && Math.abs(ny - g.ry) <= 8.5) { g.sp = Math.min(105, g.sp * 1.05); g.vx = -g.sp; g.vy = (ny - g.ry) / 8.5 * 50; nx = 119; g.lerr = pgErr(e, g.lm); }
    if (nx < -5) { if (++g.rs >= 5) { g.over = 'lose'; return; } pgServe(g, e, -1); return; }
    if (nx > 133) { if (++g.ls >= 5) { g.over = 'win'; return; } g.cheer = 24; pgServe(g, e, 1); return; }
    g.bx = nx; g.by = ny;
  },
  draw(c, e, seed, big) {
    const g = e.g, pc = KV[(seed >>> 0) % KV.length];
    c.fillStyle = '#2a2a36'; c.fillRect(0, 1, VW, 1); c.fillRect(0, 74, VW, 1);
    for (let y = 3; y < 73; y += 6) c.fillRect(63.5, y, 1, 3);
    ptextR(c, g.ls, 56, 6, 3, pc === '#f0f0f0' ? '#ffd93d' : pc); ptext(c, g.rs, 73, 6, 3, '#8a8a9a');
    if (big) { player(c, 30, 12, 9, seed, g.over === 'lose' ? 'lose' : g.cheer > 0 || g.over ? 'win' : 'play'); ptext(c, 'CPU', 92, 10, 1, '#5a5a6a'); }
    c.fillStyle = pc; rr(c, 5, g.ly - 7, 3, 14, 1.2); c.fillStyle = '#e8e8f0'; rr(c, 120, g.ry - 7, 3, 14, 1.2);
    if (!g.wait || (g.wait & 4)) {
      if (big && !g.wait) { c.fillStyle = '#ffffff'; for (let i = 3; i > 0; i--) { c.globalAlpha = 0.13 * (4 - i); c.fillRect(g.bx - 1.5 - g.vx * i * 0.016, g.by - 1.5 - g.vy * i * 0.016, 3, 3); } c.globalAlpha = 1; }
      c.fillStyle = '#ffffff'; c.fillRect(g.bx - 1.5, g.by - 1.5, 3, 3);
    }
  },
});

// ───────── 小蜜蜂 ─────────
const IV_ORD = new Int8Array(32), IV_CNT = new Uint8Array(8), IV_ALIVE = new Uint8Array(32);
const IV_COL = ['#ff6ad5', '#ffd93d', '#3fd8ff', '#7be07f'];
def('invaders', {
  bg: '#05060f', len: 34, loseP: 40, winLabel: 'WIN!',
  draw(c, R, seed, big) {
    const u = Math.min(R.u, R.P), P = R.P, nk = R.lose ? 17 : 32, t0 = 1.2, dt = (P - 2.4) / nk, o = { r: R.rs };
    IV_CNT.fill(0); for (let k = 0; k < 32; k++) { let col = ri(o, 8); while (IV_CNT[col] >= 4) col = (col + 1) & 7; IV_ORD[k] = (3 - IV_CNT[col]++) * 8 + col; }   // 擊落順序：每欄由下往上
    const kd = clamp(Math.floor((u - t0) / dt) + 1, 0, nk);
    IV_ALIVE.fill(1); for (let k = 0; k < kd; k++) IV_ALIVE[IV_ORD[k]] = 0;
    const fpx = x => 20 + 12 * tri(Math.floor(x * 2.5) / 2.5 * 0.11), fpy = x => 9 + (R.lose ? 25 : 8) * Math.min(1, x / P);
    const fx = fpx(u), fy = fpy(u), fr = Math.floor(u * 2.5) & 1;
    if (big) { c.fillStyle = '#2c3160'; for (let i = 0; i < 26; i++) c.fillRect(hf(i, 1, 9) * VW, hf(i, 2, 9) * 60, 0.6, 0.6); }
    for (let i = 0; i < 32; i++) {
      if (!IV_ALIVE[i]) continue;
      const cx = fx + (i & 7) * 11 + 4, cy = fy + (i >> 3) * 8 + 3;
      c.fillStyle = IV_COL[i >> 3]; c.fillRect(cx - 3, cy - 2, 6, 4);
      c.fillRect(cx - 4, fr ? cy - 3 : cy - 1, 1, 3); c.fillRect(cx + 3, fr ? cy - 3 : cy - 1, 1, 3);
      c.fillRect(fr ? cx - 3 : cx - 2, cy + 2, 1, 1); c.fillRect(fr ? cx + 2 : cx + 1, cy + 2, 1, 1);
      c.fillStyle = '#05060f'; c.fillRect(cx - 2, cy - 1, 1, 1.5); c.fillRect(cx + 1, cy - 1, 1, 1.5);
    }
    c.fillStyle = '#3ddc97'; for (let i = 0; i < 4; i++) { const bx = 14 + i * 30; c.fillRect(bx, 57, 10, 3); c.fillRect(bx + 1, 56, 8, 1); c.fillRect(bx, 60, 3, 1.5); c.fillRect(bx + 7, 60, 3, 1.5); }   // 掩體
    // 砲台：追著下一位要打的
    const tx = k => fpx(t0 + k * dt) + (IV_ORD[k] & 7) * 11 + 4;
    let sx;
    if (kd >= nk) sx = tx(nk - 1);
    else { const tp = kd > 0 ? t0 + (kd - 1) * dt : 0, xp = kd > 0 ? tx(kd - 1) : 64; sx = lerp(xp, tx(kd), sstep((u - tp) / ((kd > 0 ? dt : t0) * 0.6))); }
    const dead = R.lose && R.u >= P;
    if (!dead || (Math.floor(R.u * 8) & 1)) { c.fillStyle = dead ? '#ff5a6e' : KV[(seed >>> 0) % KV.length]; rr(c, sx - 5, 68, 10, 4, 1); c.fillRect(sx - 1, 65, 2, 3.5); }
    if (kd < nk && R.u < P) {
      const tk = t0 + kd * dt, p = (u - (tk - 0.3)) / 0.3;
      if (p > 0) { const ty = fpy(tk) + (IV_ORD[kd] >> 3) * 8 + 3; c.fillStyle = '#ffffff'; c.fillRect(tx(kd) - 0.5, lerp(64, ty, p) - 1.5, 1, 3.5); }
    }
    if (kd > 0) { const tk = t0 + (kd - 1) * dt, p = (u - tk) / 0.28; if (p < 1) { const ex = tx(kd - 1), ey = fpy(tk) + (IV_ORD[kd - 1] >> 3) * 8 + 3; c.fillStyle = '#ffe9a8'; star(c, ex, ey, 2 + p * 4); } }
    const bs = Math.floor(u / 1.1), bp = u / 1.1 - bs, bcol = h32(R.rs, bs, 4) & 7;   // 敵人丟的炸彈（裝飾）
    c.fillStyle = '#ff8a5c'; c.fillRect(fpx(bs * 1.1) + bcol * 11 + 3.5, fy + 30 + bp * (78 - fy - 30), 1, 3);
    ptext(c, kd * 10, 3, 2, 1, '#ffffff');
    if (big) { for (let i = 0; i < 3; i++) { c.fillStyle = '#3ddc97'; rr(c, 118 - i * 8, 2, 6, 3, 1); } c.fillStyle = '#1f6b4f'; c.fillRect(0, 73.5, VW, 0.6); }
  },
});

// ───────── 跑酷 ─────────
const rnS = u => 40 * u + 0.6 * u * u;                       // 跑了多遠
const rnX = (rs, i) => 84 + i * 50 + hf(rs, i, 1) * 16;      // 第 i 個障礙在哪
def('runner', {
  bg: '#151226', len: 30, loseP: 55, winLabel: 'GOAL',
  prep(R) {   // 輸的那一輪：撞上最後一個障礙就停
    if (!R.lose) return;
    const sP = rnS(R.P); let i = Math.floor((sP - 84) / 50) + 1; while (i > 0 && rnX(R.rs, i) - 6 > sP) i--;
    R.a = i; R.b = rnX(R.rs, i) - 6; R.uc = (-40 + Math.sqrt(1600 + 2.4 * R.b)) / 1.2;
  },
  draw(c, R, seed, big) {
    const u = R.u, hitT = R.lose && u >= R.uc, s = R.lose ? Math.min(rnS(u), R.b) : rnS(u), GY = 62, PX = 24;
    c.fillStyle = '#e9e2c2'; ci(c, 104, 14, 6); c.fillStyle = '#151226'; ci(c, 101.5, 12.5, 5);   // 月亮
    c.fillStyle = '#5b5690'; for (let i = 0; i < (big ? 30 : 12); i++) { const x = ((hf(i, 7, 1) * 160 - s * 0.03) % 140 + 140) % 140 - 6; c.fillRect(x, hf(i, 8, 1) * 40, big ? 0.7 : 1, big ? 0.7 : 1); }
    c.fillStyle = '#231d42'; for (let i = 0; i < 18; i++) { const wx = Math.floor(s * 0.2 / 8) + i, hgt = 6 + hf(wx, 3, 5) * 14 + Math.sin(wx * 0.6) * 4; c.fillRect(i * 8 - (s * 0.2) % 8, GY - hgt, 8 + EPS, hgt); }   // 遠山
    c.fillStyle = '#2b2440'; c.fillRect(0, GY, VW, VH - GY); c.fillStyle = '#d9c27a'; c.fillRect(0, GY, VW, 1);
    c.fillStyle = '#6d6190'; for (let i = 0; i < 9; i++) { const x = ((hf(i, 4, 2) * 150 - s) % 150 + 150) % 150 - 10; c.fillRect(x, GY + 3 + (i % 4) * 2.6, 3 + (i % 3), 0.8); }
    let jump = 0; const i0 = Math.floor((s - 84) / 50) - 1;
    for (let i = Math.max(0, i0); i < i0 + 5; i++) {
      const ox = rnX(R.rs, i), d = ox - s, kind = h32(R.rs, i, 2) % 3, rad = 13 + (40 + 1.2 * u) * 0.09;
      if (!(R.lose && i === R.a)) jump = Math.max(jump, 1 - (d / rad) * (d / rad));
      const x = PX + d; if (x < -10 || x > 136) continue;
      c.fillStyle = '#4ddc7c';
      if (kind === 0) { c.fillRect(x - 1.5, GY - 9, 3, 9); c.fillRect(x - 4.5, GY - 6, 3, 1.3); c.fillRect(x - 4.5, GY - 8, 1.3, 2.5); }
      else if (kind === 1) { c.fillRect(x - 2, GY - 13, 4, 13); c.fillRect(x - 5.5, GY - 8, 3.5, 1.5); c.fillRect(x - 5.5, GY - 11, 1.5, 3.5); c.fillRect(x + 2, GY - 6, 3.5, 1.5); c.fillRect(x + 4, GY - 9.5, 1.5, 4); }
      else { c.fillRect(x - 4.5, GY - 6, 2.4, 6); c.fillRect(x + 1, GY - 9, 3, 9); c.fillRect(x + 4, GY - 6, 2.4, 1.2); c.fillRect(x + 5.2, GY - 8, 1.2, 2.4); }
    }
    const jh = hitT ? 0 : Math.max(0, jump) * 17, py = GY - 7.2 - jh, fr = Math.floor(s / 5) & 1;
    c.fillStyle = '#8f93a8';   // 腳
    if (jh > 1) { c.fillRect(PX - 3, py + 5, 2, 2); c.fillRect(PX + 1, py + 5, 2, 2); }
    else { c.fillRect(PX - 3, py + 5, 2, fr || hitT ? 2.2 : 1.2); c.fillRect(PX + 1, py + 5, 2, fr && !hitT ? 1.2 : 2.2); }
    player(c, PX, py, 12, seed, hitT ? 'lose' : R.u >= R.P ? 'win' : 'play');
    if (hitT && u - R.uc < 0.5) { c.fillStyle = '#ffe9a8'; star(c, PX + 6, GY - 6, 3 + (u - R.uc) * 8); }
    if (big && !hitT) { c.fillStyle = 'rgba(255,255,255,.25)'; for (let i = 0; i < 3; i++) c.fillRect(PX - 12 - i * 5 - (s % 5), py - 2 + i * 2.5, 4, 0.6); }
    ptextR(c, Math.floor(s / 4), 124, 3, 1, '#e9e2c2');
    if (big) ptext(c, 'HI ' + (600 + h32(seed, 3, 3) % 900), 4, 3, 1, '#6d6190');
  },
});

// ───────── 吃豆迷宮 ─────────
const MW = 25, MH = 15, MC = 5, MX = 1, MY = 0, MNW = 12, MNH = 7;
const mzSeen = new Uint16Array(MW * MH), mzDng = new Uint16Array(MW * MH), mzFirst = new Int8Array(MW * MH), mzQ = new Int16Array(MW * MH); let mzTick = 0;
const GHC = ['#ff5a6e', '#ff9ad5', '#3fd8ff', '#ff9a3d'];
function mzNext(g) {   // 成員下一步：走向最近、不會撞鬼的豆子
  if (++mzTick > 65000) { mzSeen.fill(0); mzDng.fill(0); mzTick = 1; }
  const T = mzTick, w = g.w, s = g.py * MW + g.px;
  for (const gh of g.gh) { const q = gh.y * MW + gh.x; mzDng[q] = T; for (let k = 0; k < 4; k++) { const n = q + DX[k] + DY[k] * MW; if (!w[n]) mzDng[n] = T; } }
  let qh = 0, qt = 0; mzSeen[s] = T;
  for (let k = 0; k < 4; k++) { const n = s + DX[k] + DY[k] * MW; if (w[n] || mzDng[n] === T) continue; mzSeen[n] = T; mzFirst[n] = k; mzQ[qt++] = n; }
  const first = qt;
  while (qh < qt) {
    const p = mzQ[qh++]; if (g.pel[p]) return mzFirst[p];
    for (let k = 0; k < 4; k++) { const n = p + DX[k] + DY[k] * MW; if (w[n] || mzSeen[n] === T || mzDng[n] === T) continue; mzSeen[n] = T; mzFirst[n] = mzFirst[p]; mzQ[qt++] = n; }
  }
  if (!first && mzDng[s] !== T) return -1;   // 沒路又還安全：原地等
  let best = -1, bs = -1;                     // 吃不到豆子：往離鬼最遠的地方躲
  for (let k = 0; k < 4; k++) {
    const n = s + DX[k] + DY[k] * MW; if (w[n] || (first && mzDng[n] === T)) continue;
    let md = 99; for (const gh of g.gh) md = Math.min(md, Math.abs(gh.x - g.px - DX[k]) + Math.abs(gh.y - g.py - DY[k]));
    if (md > bs) { bs = md; best = k; }
  }
  return best;
}
def('maze', {
  bg: '#04040c', hz: 7, winLabel: 'CLEAR',
  init(e) {
    const w = new Uint8Array(MW * MH).fill(1), vis = new Uint8Array(MNW * MNH), st = [];
    const open = (x, y, k) => { w[(2 * y + 1 + DY[k]) * MW + 2 * x + 1 + DX[k]] = 0; };
    let cur = ri(e, MNW * MNH); vis[cur] = 1; w[(2 * Math.floor(cur / MNW) + 1) * MW + 2 * (cur % MNW) + 1] = 0; st.push(cur);
    while (st.length) {   // 先挖出一座迷宮
      cur = st[st.length - 1]; const x = cur % MNW, y = (cur - x) / MNW; let opts = 0, pick = -1;
      for (let k = 0; k < 4; k++) { const nx = x + DX[k], ny = y + DY[k]; if (nx < 0 || ny < 0 || nx >= MNW || ny >= MNH || vis[ny * MNW + nx]) continue; opts++; if (rnd(e) * opts < 1) pick = k; }
      if (pick < 0) { st.pop(); continue; }
      const nx = x + DX[pick], ny = y + DY[pick]; open(x, y, pick); w[(2 * ny + 1) * MW + 2 * nx + 1] = 0; vis[ny * MNW + nx] = 1; st.push(ny * MNW + nx);
    }
    for (let n = 0; n < MNW * MNH + 10; n++) {   // 死路打通，再多開幾個洞，才躲得掉鬼
      const node = n < MNW * MNH ? n : ri(e, MNW * MNH), x = node % MNW, y = (node - x) / MNW; let cnt = 0, opts = 0, pick = -1;
      for (let k = 0; k < 4; k++) { const nx = x + DX[k], ny = y + DY[k]; if (nx < 0 || ny < 0 || nx >= MNW || ny >= MNH) continue; if (!w[(2 * y + 1 + DY[k]) * MW + 2 * x + 1 + DX[k]]) cnt++; else { opts++; if (rnd(e) * opts < 1) pick = k; } }
      if ((cnt <= 1 || n >= MNW * MNH) && pick >= 0) open(x, y, pick);
    }
    const g = { w, pel: new Uint8Array(MW * MH), left: 0, px: 2 * (5 + ri(e, 2)) + 1, py: 13, ppx: 0, ppy: 0, pd: 0, gh: [], tick: 0, score: 0, runs: [], over: null, cheer: 0, chase: 0.22 + rnd(e) * 0.38 };
    g.ppx = g.px; g.ppy = g.py;
    for (let i = 0; i < MW * MH; i++) if (!w[i]) { g.pel[i] = 1; g.left++; }
    g.pel[g.py * MW + g.px] = 0; g.left--;
    for (const [x, y] of [[1, 1], [23, 1], [23, 13], [1, 7]]) g.gh.push({ x, y, ox: x, oy: y, d: 0, i: g.gh.length });
    if (rnd(e) < 0.5) g.gh.pop();
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (w[y * MW + x]) { let n = 1; while (x + n < MW && w[y * MW + x + n]) n++; g.runs.push(x, y, n); x += n - 1; }   // 牆：先併成橫條，畫起來快
    return g;
  },
  step(g, e) {
    const w = g.w; g.tick++; g.ppx = g.px; g.ppy = g.py;
    const d = mzNext(g); if (d >= 0) { g.px += DX[d]; g.py += DY[d]; g.pd = d; }
    const q = g.py * MW + g.px; if (g.pel[q]) { g.pel[q] = 0; g.left--; g.score += 10; }
    for (const gh of g.gh) {
      gh.ox = gh.x; gh.oy = gh.y;
      if (gh.x === g.px && gh.y === g.py) { g.over = 'lose'; return; }
      if ((g.tick + gh.i) % 4 === 0) continue;   // 鬼比較慢
      const p = gh.y * MW + gh.x, chase = rnd(e) < g.chase; let best = -1, bs = 1e9;
      for (let k = 0; k < 4; k++) { if (k === (gh.d ^ 2) || w[p + DX[k] + DY[k] * MW]) continue; const s = chase ? Math.abs(gh.x + DX[k] - g.px) + Math.abs(gh.y + DY[k] - g.py) + rnd(e) * 0.5 : rnd(e) * 10; if (s < bs) { bs = s; best = k; } }
      if (best < 0) best = gh.d ^ 2;
      if (!w[p + DX[best] + DY[best] * MW]) { gh.x += DX[best]; gh.y += DY[best]; gh.d = best; }
      if ((gh.x === g.px && gh.y === g.py) || (gh.x === g.ppx && gh.y === g.ppy && gh.ox === g.px && gh.oy === g.py)) { g.over = 'lose'; return; }
    }
    if (g.left <= 0) g.over = 'win';
  },
  draw(c, e, seed, big) {
    const g = e.g, f = g.over ? 1 : e.f, r = g.runs;
    c.fillStyle = '#2440c8'; for (let i = 0; i < r.length; i += 3) c.fillRect(MX + r[i] * MC, MY + r[i + 1] * MC, r[i + 2] * MC + EPS, MC + EPS);
    if (big) { c.fillStyle = '#0c1450'; for (let i = 0; i < r.length; i += 3) c.fillRect(MX + r[i] * MC + 1, MY + r[i + 1] * MC + 1, r[i + 2] * MC - 2, MC - 2); }
    c.fillStyle = '#ffd9a8'; for (let i = 0; i < MW * MH; i++) if (g.pel[i]) c.fillRect(MX + (i % MW) * MC + 2, MY + Math.floor(i / MW) * MC + 2, 1, 1);
    const px = MX + lerp(g.ppx, g.px, f) * MC + 2.5, py = MY + lerp(g.ppy, g.py, f) * MC + 2.5;
    const lose = g.over === 'lose', pr = lose ? Math.max(0, 3 - e.over * 0.28) : 3;
    if (pr > 0.2) {
      const m = lose ? 0.1 : 0.12 + 0.6 * Math.abs(Math.sin(e.u * 9)), a = g.pd * Math.PI / 2;
      c.fillStyle = '#ffe14d'; c.beginPath(); c.moveTo(px, py); c.arc(px, py, pr, a + m, a + TAU - m); c.closePath(); c.fill();
    }
    for (const gh of g.gh) {
      const x = MX + lerp(gh.ox, gh.x, f) * MC + 2.5, y = MY + lerp(gh.oy, gh.y, f) * MC + 2.5;
      c.fillStyle = GHC[gh.i]; c.beginPath(); c.arc(x, y - 0.3, 2.9, Math.PI, 0); c.lineTo(x + 2.9, y + 2.9); c.lineTo(x + 1.4, y + 1.9); c.lineTo(x, y + 2.9); c.lineTo(x - 1.4, y + 1.9); c.lineTo(x - 2.9, y + 2.9); c.closePath(); c.fill();
      c.fillStyle = '#ffffff'; c.fillRect(x - 1.7, y - 1.3, 1.3, 1.5); c.fillRect(x + 0.4, y - 1.3, 1.3, 1.5);
      if (big) { c.fillStyle = '#1a2bb0'; c.fillRect(x - 1.3 + DX[gh.d] * 0.3, y - 0.9 + DY[gh.d] * 0.3, 0.7, 0.8); c.fillRect(x + 0.8 + DX[gh.d] * 0.3, y - 0.9 + DY[gh.d] * 0.3, 0.7, 0.8); }
    }
    if (big) { c.globalAlpha = 0.8; c.fillStyle = '#04040c'; rr(c, 50, 0, 28, 6.4, 2); c.globalAlpha = 1; ptext(c, g.score, 64 - ptw(g.score, 1) / 2, 0.8, 1, '#ffffff'); }
  },
});

// ───────── 賽車 ─────────
const RC_CAR = ['#3fd8ff', '#ffd93d', '#7be07f', '#ff9ad5', '#f0f0f0'];
function rcCar(c, x, y, sc, col, top) {
  const w = 17 * sc, hh = 8 * sc;
  c.fillStyle = '#0b0b12'; c.fillRect(x - w / 2 - sc, y - hh * 0.45, w + 2 * sc, hh * 0.5);                 // 輪子
  c.fillStyle = col; rr(c, x - w / 2, y - hh, w, hh * 0.85, 1.6 * sc);
  c.fillStyle = top; rr(c, x - w * 0.32, y - hh * 1.45, w * 0.64, hh * 0.62, 1.4 * sc);
  c.fillStyle = '#ff3b4f'; c.fillRect(x - w / 2 + sc * 0.8, y - hh * 0.7, sc * 3, sc * 1.6); c.fillRect(x + w / 2 - sc * 3.8, y - hh * 0.7, sc * 3, sc * 1.6);
}
def('racer', {
  bg: '#1a1040', len: 32, loseP: 40, winLabel: 'GOAL',
  draw(c, R, seed, big) {
    const P = R.P, u = R.lose ? Math.min(R.u, P) : R.u, ph0 = (R.rs & 255) / 40, H0 = 31, SL = 2.4;
    const curve = Math.sin(u * 0.45 + ph0) * 0.9 + Math.sin(u * 0.21 + ph0 * 2) * 0.5, dist = u * 6;
    const sl = (u - P) / SL + 0.9, j = Math.floor(sl), ph = sl - j;                        // 每 2.4 秒來一台車；最後一台剛好在結束時到眼前
    const lane = k => (h32(R.rs, k, 6) & 1) ? 0.5 : -0.5;
    const tgt = k => (R.lose && k === 0 ? 0.75 : -0.9) * lane(k);                           // 平常閃到另一邊；輸的那輪最後一台沒閃過
    const plx = lerp(tgt(j - 1), tgt(j), sstep(ph * 2.2));
    // 天空、太陽、遠山
    c.fillStyle = '#3a1a66'; c.fillRect(0, 12, VW, 8); c.fillStyle = '#7a2a7a'; c.fillRect(0, 20, VW, 6); c.fillStyle = '#d0507a'; c.fillRect(0, 26, VW, 3); c.fillStyle = '#ff8a5c'; c.fillRect(0, 29, VW, 3);
    const sunx = 64 - curve * 9; c.fillStyle = '#ffd36e'; ci(c, sunx, 29, 12);
    c.fillStyle = '#d0507a'; c.fillRect(sunx - 13, 23, 26, 1); c.fillStyle = '#ff8a5c'; c.fillRect(sunx - 13, 26.5, 26, 1.2);
    c.fillStyle = '#241046'; for (let i = 0; i < 7; i++) { const mx = ((i * 26 - curve * 14) % 182 + 182) % 182 - 26, mh = 5 + (h32(i, 2, 8) % 7); poly(c, [mx, H0 + 1, mx + 13, H0 + 1 - mh, mx + 26, H0 + 1]); }
    // 路：一條一條橫線
    const cxl = p => 64 + curve * (1 - p) * (1 - p) * 30 - plx * p * 10, hw = p => 3 + p * 56;
    for (let y = H0; y < VH; y++) {
      const p = (y - H0 + 1) / 45, band = p < 0.12 ? 0 : Math.floor(0.9 / p + dist) & 1, cx = cxl(p), w2 = hw(p);
      c.fillStyle = band ? '#2a1648' : '#351d5c'; c.fillRect(0, y, VW, 1 + EPS);
      c.fillStyle = band ? '#ff5fa2' : '#f4f4ff'; c.fillRect(cx - w2 * 1.13, y, w2 * 2.26, 1 + EPS);
      c.fillStyle = band ? '#3a3a4c' : '#444460'; c.fillRect(cx - w2, y, w2 * 2, 1 + EPS);
      if (band) { c.fillStyle = '#f4f4ff'; const lw = Math.max(0.5, w2 * 0.045); c.fillRect(cx - lw / 2, y, lw, 1 + EPS); }
    }
    if (!R.lose && R.u > P - 2.2) {   // 終點線
      const p = Math.pow(clamp((R.u - (P - 2.2)) / 2.2, 0, 1.2), 2.2);
      if (p < 1.05 && p > 0.02) { const y = H0 + p * 45, cx = cxl(p), w2 = hw(p), th = 1 + p * 3, n = 10; for (let i = 0; i < n; i++) { c.fillStyle = i & 1 ? '#111118' : '#ffffff'; c.fillRect(cx - w2 + i * w2 * 2 / n, y - th, w2 * 2 / n + EPS, th / 2 + EPS); c.fillStyle = i & 1 ? '#ffffff' : '#111118'; c.fillRect(cx - w2 + i * w2 * 2 / n, y - th / 2, w2 * 2 / n + EPS, th / 2 + EPS); } }
    }
    for (let k = j - (ph < 0.25 ? 1 : 0); k <= j; k++) {   // 對手的車
      if (!R.lose && R.u > P - 0.4 && k >= 0) continue;
      const q = sl - k, p = Math.pow(q, 2.4) * 1.3; if (p > 1.25 || p < 0.03) continue;
      rcCar(c, cxl(Math.min(p, 1)) + lane(k) * hw(p) * 1.05, H0 + p * 45, 0.18 + p * 0.82, RC_CAR[h32(R.rs, k, 7) % 5], '#22222e');
    }
    const crash = R.lose && R.u >= P, px = 64 + plx * 22 + (crash ? Math.sin(R.u * 40) * 1.2 : 0);
    rcCar(c, px, 73, 1, '#ff5a6e', KV[(seed >>> 0) % KV.length]);
    if (big && !crash) { c.fillStyle = 'rgba(255,220,150,.6)'; c.fillRect(px - 6, 73.4, 2, 1 + (Math.floor(u * 20) & 1)); c.fillRect(px + 4, 73.4, 2, 1 + (Math.floor(u * 20 + 1) & 1)); }
    if (crash && R.u - P < 0.7) { c.fillStyle = '#ffe9a8'; star(c, px + lane(0) * 8, 66, 4 + (R.u - P) * 10); }
    if (big) { ptext(c, 150 + Math.floor(u * 4 + Math.sin(u * 3) * 3), 4, 3, 1, '#ffd36e'); ptext(c, 'KM', 18, 3, 1, '#b07fd0'); c.fillStyle = '#3a1a66'; c.fillRect(84, 4, 40, 2); c.fillStyle = '#ff5fa2'; c.fillRect(84, 4, 40 * clamp(u / P, 0, 1), 2); }
  },
});

// ───────── 接水果 ─────────
const FR_COL = ['#ff5a6e', '#ff9a3d', '#ffe14d', '#c77dff', '#ff8ad0'];
def('catch', {
  bg: '#0f2430', len: 30, loseP: 40, winLabel: 'WIN!',
  draw(c, R, seed, big) {
    const u = R.u, P = R.P, rs = R.rs, GAP = 0.95, T0 = 1.6, FALL = 1.9, K = Math.floor((P - T0) / GAP);
    const ma = 2 + h32(rs, 1, 5) % Math.max(1, (K >> 1) - 2), mb = (K >> 1) + h32(rs, 2, 5) % Math.max(1, K - (K >> 1) - 2);
    const miss = k => R.lose ? (k === ma || k === mb || k === K - 1) : (k === ma && (rs & 8) !== 0);   // 輸的那輪剛好漏三顆
    const fx = k => 12 + hf(rs, k, 9) * 104;
    const bt = k => k < 0 ? 64 : miss(k) ? clamp(fx(k) + ((h32(rs, k, 3) & 1) ? 22 : -22), 9, 119) : fx(k);
    const k0 = Math.min(K - 1, Math.floor((u - T0) / GAP));                                              // 最近落地的那一顆
    const bx = k0 + 1 >= K ? bt(K - 1) : lerp(bt(k0), bt(k0 + 1), sstep((u - (T0 + k0 * GAP)) / GAP * 1.35));
    let score = 0, lost = 0; for (let k = 0; k <= k0; k++) { if (miss(k)) lost++; else score++; }
    // 樹、草地
    c.fillStyle = '#17503a'; for (let i = 0; i < 9; i++) ci(c, i * 16, -2 + (i & 1) * 2, 10); c.fillStyle = '#1f6a48'; for (let i = 0; i < 8; i++) ci(c, 8 + i * 16, -5, 8);
    if (big) { c.fillStyle = '#ff5a6e'; for (let i = 0; i < 8; i++) ci(c, 10 + i * 15.5, 3 + (i % 3), 1.1); }
    c.fillStyle = '#1c5a34'; c.fillRect(0, 70, VW, 6); c.fillStyle = '#2f8a4c'; c.fillRect(0, 70, VW, 1.4);
    for (let k = Math.max(0, k0); k <= k0 + 3 && k < K; k++) {
      const tk = T0 + k * GAP, p = (u - (tk - FALL)) / FALL, x = fx(k), ty = h32(rs, k, 4) % 5;
      if (k === k0) {   // 剛落地：接到冒星星，沒接到在地上摔爛
        const q = u - tk;
        if (miss(k)) { if (q < 0.9) { c.fillStyle = FR_COL[ty]; c.globalAlpha = 1 - q; c.fillRect(x - 3 - q * 3, 69, 6 + q * 6, 1.6); c.globalAlpha = 1; } }
        else if (q < 0.4) { c.fillStyle = '#fff6b0'; star(c, x, 54 - q * 14, 3 - q * 4); }
        continue;
      }
      if (p <= 0) continue;
      const y = lerp(2, miss(k) ? 68 : 56, Math.pow(p, 1.35));
      c.fillStyle = FR_COL[ty]; ci(c, x, y, 3); c.fillStyle = '#7be07f'; c.fillRect(x - 0.4, y - 4.4, 2, 1.4);
      if (big) { c.fillStyle = 'rgba(255,255,255,.5)'; ci(c, x - 1, y - 1, 0.8); }
    }
    // 成員頂著籃子
    const sad = R.lose && u >= P;
    player(c, bx, 64.5, 11, seed, sad ? 'lose' : u >= P || (k0 >= 0 && !miss(k0) && u - (T0 + k0 * GAP) < 0.4) ? 'win' : 'play');
    c.fillStyle = '#c98a4a'; poly(c, [bx - 8, 55, bx + 8, 55, bx + 6, 60, bx - 6, 60]); c.fillStyle = '#8a5a2a'; c.fillRect(bx - 8, 55, 16, 1.2);
    ptext(c, score, 4, 16, 1, '#ffffff');
    for (let i = 0; i < 3; i++) { c.fillStyle = i < 3 - lost ? '#ff5a6e' : '#3a4a55'; rr(c, 108 + i * 6, 15, 4.4, 4.4, 1.8); }
  },
});

// ───────── 踩地雷 ─────────
const NW = 16, NH = 9, NC = 7, NX = 8, NY = 12, NM = 22;
const NCOL = ['', '#5aa9ff', '#4ddc7c', '#ff6a7a', '#c77dff', '#ff9a3d', '#3fd8ff', '#f0f0f0', '#f0f0f0'];
const mnStack = new Int16Array(NW * NH * 9);
function mnOpen(g, i) {   // 翻開；翻到 0 就一路翻開旁邊
  let sp = 0; mnStack[sp++] = i;
  while (sp) {
    const p = mnStack[--sp]; if (g.st[p]) continue; g.st[p] = 1; g.safe--;
    if (g.num[p]) continue;
    const x = p % NW, y = (p - x) / NW;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= NW || ny >= NH) continue; if (!g.st[ny * NW + nx]) mnStack[sp++] = ny * NW + nx; }
  }
}
def('mines', {
  bg: '#161b28', hz: 3.2, winLabel: 'CLEAR',
  init(e) {
    const g = { mine: new Uint8Array(NW * NH), num: new Uint8Array(NW * NH), st: new Uint8Array(NW * NH), cur: 0, prev: 0, flags: 0, safe: NW * NH - NM, boom: -1, steps: 0, over: null, cheer: 0, luck: 0.8 + rnd(e) * 0.17 };
    const s = ri(e, NW * NH), sx = s % NW, sy = (s - sx) / NW;
    for (let n = 0; n < NM;) { const p = ri(e, NW * NH), x = p % NW, y = (p - x) / NW; if (g.mine[p] || (Math.abs(x - sx) <= 1 && Math.abs(y - sy) <= 1)) continue; g.mine[p] = 1; n++; }
    for (let p = 0; p < NW * NH; p++) { const x = p % NW, y = (p - x) / NW; let n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < NW && ny < NH && g.mine[ny * NW + nx]) n++; } g.num[p] = n; }
    g.cur = g.prev = s; mnOpen(g, s); return g;
  },
  step(g, e) {
    g.prev = g.cur; g.steps++;
    const cx = g.cur % NW, cy = Math.floor(g.cur / NW); let act = -1, flag = false, bd = 1e9;
    for (let p = 0; p < NW * NH; p++) {   // 找「確定」的一步，挑離游標最近的
      if (g.st[p] !== 1 || !g.num[p]) continue;
      const x = p % NW, y = (p - x) / NW; let hid = 0, fl = 0, one = -1, od = 1e9;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= NW || ny >= NH) continue; const q = ny * NW + nx; if (g.st[q] === 2) fl++; else if (!g.st[q]) { hid++; const d = Math.abs(nx - cx) + Math.abs(ny - cy); if (d < od) { od = d; one = q; } } }
      if (!hid) continue;
      if (fl === g.num[p] || hid + fl === g.num[p]) { if (od < bd) { bd = od; act = one; flag = fl !== g.num[p]; } }
    }
    if (act < 0) {   // 只能用猜的：多半猜對，偶爾踩到
      const lucky = rnd(e) < g.luck; let cnt = 0;
      for (let p = 0; p < NW * NH; p++) if (!g.st[p] && (g.mine[p] ? !lucky : lucky)) { cnt++; if (rnd(e) * cnt < 1) act = p; }
      if (act < 0) for (let p = 0; p < NW * NH; p++) if (!g.st[p]) { act = p; break; }
      if (act < 0) { g.over = 'win'; return; }
    }
    g.cur = act;
    if (flag) { g.st[act] = 2; g.flags++; }
    else if (g.mine[act]) { g.boom = act; g.over = 'lose'; return; }
    else mnOpen(g, act);
    if (g.safe <= 0) g.over = 'win';
  },
  draw(c, e, seed, big) {
    const g = e.g, lose = g.over === 'lose', win = g.over === 'win';
    c.fillStyle = '#232b40'; rr(c, 4, 1, 120, 9, 2);
    c.fillStyle = '#0c0f18'; c.fillRect(8, 2.5, 13, 6); c.fillRect(107, 2.5, 13, 6);
    ptext(c, String(Math.max(0, NM - g.flags)).padStart(3, '0'), 9, 3, 1, '#ff4d63'); ptext(c, String(Math.min(999, Math.floor(g.steps / 3.2))).padStart(3, '0'), 108, 3, 1, '#ff4d63');
    player(c, 64, 5.5, 8, seed, lose ? 'lose' : win ? 'win' : 'play');
    for (let p = 0; p < NW * NH; p++) {
      const x = NX + (p % NW) * NC, y = NY + Math.floor(p / NW) * NC, s = g.st[p], showMine = g.mine[p] && (lose || (win && s !== 2));
      if (s === 1 || (showMine && lose && s !== 2)) {
        c.fillStyle = p === g.boom ? '#ff4d63' : '#252d42'; c.fillRect(x, y, 6, 6);
        if (g.mine[p]) { c.fillStyle = '#0a0c12'; ci(c, x + 3, y + 3, 1.9); c.fillRect(x + 0.5, y + 2.6, 5, 0.8); c.fillRect(x + 2.6, y + 0.5, 0.8, 5); if (big) { c.fillStyle = '#ffffff'; c.fillRect(x + 2, y + 2, 0.8, 0.8); } }
        else if (g.num[p]) ptext(c, g.num[p], x + (big ? 1.5 : 2), y + (big ? 0.5 : 1), 1, NCOL[g.num[p]]);
      } else {
        c.fillStyle = '#6f80ad'; c.fillRect(x, y, 6, 6);
        if (big) { c.fillStyle = '#93a3cc'; c.fillRect(x, y, 6, 0.8); c.fillRect(x, y, 0.8, 6); c.fillStyle = '#4c5a82'; c.fillRect(x, y + 5.2, 6, 0.8); c.fillRect(x + 5.2, y, 0.8, 6); }
        if (s === 2 || (win && g.mine[p])) { c.fillStyle = '#ff4d63'; poly(c, [x + 2, y + 1, x + 5, y + 2.4, x + 2, y + 3.8]); c.fillStyle = '#1a1f30'; c.fillRect(x + 1.5, y + 1, 0.9, 4.2); }
      }
    }
    if (!g.over) {   // 游標
      const f = sstep(e.f * 1.6), mx = NX + lerp(g.prev % NW, g.cur % NW, f) * NC + 3, my = NY + lerp(Math.floor(g.prev / NW), Math.floor(g.cur / NW), f) * NC + 3;
      c.fillStyle = '#10131c'; poly(c, [mx - 0.8, my - 1, mx - 0.8, my + 6, mx + 1, my + 4.6, mx + 2.3, my + 7, mx + 3.6, my + 6.3, mx + 2.4, my + 4, mx + 4.8, my + 4]);
      c.fillStyle = '#ffffff'; poly(c, [mx, my + 0.6, mx, my + 4.6, mx + 1.1, my + 3.7, mx + 2.3, my + 5.9, mx + 2.8, my + 5.6, mx + 1.7, my + 3.4, mx + 3.2, my + 3.4]);
    }
  },
});

// ───────── 2048 ─────────
const G48_LINE = [0, 1, 2, 3].map(d => { const a = []; for (let l = 0; l < 4; l++) for (let i = 0; i < 4; i++) a.push(d === 0 ? l * 4 + i : d === 1 ? l * 4 + 3 - i : d === 2 ? i * 4 + l : (3 - i) * 4 + l); return a; });
const G48_COL = ['#eee4da', '#ede0c8', '#f2b179', '#f59563', '#f67c5f', '#f65e3b', '#edcf72', '#edcc61', '#edc850', '#edc53f', '#ffd21f'];
const g48A = new Uint16Array(16), g48B = new Uint16Array(16);
function g48Slide(b, d, nb, anim) {   // 往 d 方向推；回傳得分，推不動回 -1。anim 收集 [從哪格, 到哪格, 數字]
  const L = G48_LINE[d]; let gain = 0, moved = false; nb.fill(0);
  for (let l = 0; l < 4; l++) {
    let pos = 0, last = -1;
    for (let i = 0; i < 4; i++) {
      const idx = L[l * 4 + i], v = b[idx]; if (!v) continue;
      if (last >= 0 && nb[L[l * 4 + last]] === v) { const ti = L[l * 4 + last]; nb[ti] = v * 2; gain += v * 2; if (anim) anim.push(idx, ti, v); last = -1; moved = true; }
      else { const ti = L[l * 4 + pos]; nb[ti] = v; if (anim) anim.push(idx, ti, v); if (ti !== idx) moved = true; last = pos; pos++; }
    }
  }
  return moved ? gain : -1;
}
function g48Eval(b) {   // 盤面好不好：空格多、大的在左下角、相鄰差不多大
  let empty = 0, mx = 0, mi = 0, rough = 0;
  for (let i = 0; i < 16; i++) { const v = b[i]; if (!v) { empty++; continue; } if (v > mx) { mx = v; mi = i; } const lv = Math.log2(v); if ((i & 3) < 3 && b[i + 1]) rough += Math.abs(lv - Math.log2(b[i + 1])); if (i < 12 && b[i + 4]) rough += Math.abs(lv - Math.log2(b[i + 4])); }
  return empty * 10 + (mi === 12 ? 40 : 0) - rough * 2;
}
function g48Tile(c, cx, cy, v, sc) {
  const lv = Math.round(Math.log2(v)), s = 16 * sc, str = String(v), px = str.length <= 2 ? 2 : str.length === 3 ? 1.25 : 1;
  c.fillStyle = G48_COL[Math.min(10, lv - 1)]; rr(c, cx - s / 2, cy - s / 2, s, s, 2.2 * sc);
  ptext(c, str, cx - ptw(str, px * sc) / 2, cy - 2.5 * px * sc, px * sc, lv <= 2 ? '#5a4d40' : '#ffffff');
}
def('2048', {
  bg: '#1b1612', hz: 2.6, winLabel: 'WIN!',
  init(e) {
    const g = { b: new Uint16Array(16), anim: [], mer: 0, newIdx: -1, score: 0, max: 0, over: null, cheer: 0, slop: 0.02 + rnd(e) * 0.1 };
    let v = [256, 512, 1024, 1024][ri(e, 4)]; const n = 5 + ri(e, 3), ord = [12, 13, 14, 15, 11, 10, 9, 8];   // 開場像玩到一半：大的排在角落
    for (let i = 0; i < n && v >= 2; i++, v >>= 1) g.b[ord[i]] = v;
    g.b[ri(e, 8)] = 2; g.max = g.b[12]; g.score = g.max * (8 + ri(e, 4));
    return g;
  },
  step(g, e) {
    let best = -1, bs = -1e9, any = 0; const rand = rnd(e) < g.slop;
    for (let d = 0; d < 4; d++) { const gain = g48Slide(g.b, d, g48A, null); if (gain < 0) continue; any++; const sc = rand ? rnd(e) : gain * 0.6 + g48Eval(g48A) + rnd(e) * 3 - (d === 2 ? 25 : 0); if (sc > bs) { bs = sc; best = d; } }
    if (!any) { g.over = 'lose'; return; }
    g.anim.length = 0; const gain = g48Slide(g.b, best, g48B, g.anim); g.mer = 0;
    for (let i = 0; i < 16; i++) { if (g48B[i] && gain > 0) { let cnt = 0; for (let k = 1; k < g.anim.length; k += 3) if (g.anim[k] === i) cnt++; if (cnt > 1) g.mer |= 1 << i; } g.b[i] = g48B[i]; }
    g.score += gain;
    let cnt = 0, pick = -1, mx = 0; for (let i = 0; i < 16; i++) { if (!g.b[i]) { cnt++; if (rnd(e) * cnt < 1) pick = i; } else if (g.b[i] > mx) mx = g.b[i]; }
    g.newIdx = pick; if (pick >= 0) g.b[pick] = rnd(e) < 0.9 ? 2 : 4;
    if (mx > g.max) { g.max = mx; if (mx >= 2048) { g.over = 'win'; return; } if (mx >= 128) g.cheer = 4; }
  },
  draw(c, e, seed, big) {
    const g = e.g, f = g.over ? 1 : e.f, cx = i => 12 + (i & 3) * 18, cy = i => 11 + (i >> 2) * 18;
    c.fillStyle = '#3b3229'; rr(c, 2, 1, 74, 74, 3);
    c.fillStyle = '#4c4238'; for (let i = 0; i < 16; i++) rr(c, cx(i) - 8, cy(i) - 8, 16, 16, 2.2);
    if (f < 0.4 && g.anim.length) { const p = sstep(f / 0.4); for (let k = 0; k < g.anim.length; k += 3) { const a = g.anim[k], b = g.anim[k + 1]; g48Tile(c, lerp(cx(a), cx(b), p), lerp(cy(a), cy(b), p), g.anim[k + 2], 1); } }
    else for (let i = 0; i < 16; i++) { const v = g.b[i]; if (!v) continue; const q = (f - 0.4) / 0.25; g48Tile(c, cx(i), cy(i), v, i === g.newIdx && q < 1 ? 0.35 + 0.65 * q : (g.mer >> i & 1) && q < 1 ? 1 + 0.16 * Math.sin(q * Math.PI) : 1); }
    ptext(c, '2048', 87, 5, 2, '#edc850');
    c.fillStyle = '#3b3229'; rr(c, 82, 20, 42, big ? 17 : 11, 2.5);
    if (big) ptext(c, 'SCORE', 85, 22, 1, '#a89a8a');
    ptextR(c, g.score, 121, big ? 29 : 23, 1, '#ffffff');
    player(c, 103, 56, 22, seed, g.over === 'lose' ? 'lose' : g.cheer > 0 || g.over ? 'win' : 'play');
  },
});

// ───────── 消消樂 ─────────
const JW = 9, JH = 7, JC = 10, JX = 3, JY = 3, JN = 6;
const JCOL = ['#ff5a6e', '#ff9a3d', '#ffe14d', '#4ddc7c', '#4db8ff', '#c77dff'], JDARK = ['#b02a40', '#b3601a', '#b39a1a', '#1f8f48', '#1f6fb0', '#7a3fb8'];
const jTmp = new Uint8Array(JW * JH);
function jMatches(b, m) {   // 標出三顆以上連一線的；回傳幾顆
  m.fill(0); let n = 0;
  for (let y = 0; y < JH; y++) for (let x = 0; x < JW; x++) {
    const i = y * JW + x, v = b[i];
    if (x < JW - 2 && b[i + 1] === v && b[i + 2] === v) m[i] = m[i + 1] = m[i + 2] = 1;
    if (y < JH - 2 && b[i + JW] === v && b[i + 2 * JW] === v) m[i] = m[i + JW] = m[i + 2 * JW] = 1;
  }
  for (let i = 0; i < JW * JH; i++) n += m[i];
  return n;
}
function jTry(b, i, j) { const t = b[i]; b[i] = b[j]; b[j] = t; const n = jMatches(b, jTmp); b[j] = b[i]; b[i] = t; return n; }
function jGem(c, ty, x, y, r, big) {
  c.fillStyle = JCOL[ty];
  if (ty === 0) ci(c, x, y, r);
  else if (ty === 1) poly(c, [x, y - r * 1.1, x + r * 1.1, y, x, y + r * 1.1, x - r * 1.1, y]);
  else if (ty === 2) rr(c, x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8, r * 0.35);
  else if (ty === 3) poly(c, [x, y - r, x + r * 1.05, y + r * 0.85, x - r * 1.05, y + r * 0.85]);
  else if (ty === 4) poly(c, [x - r * 0.55, y - r, x + r * 0.55, y - r, x + r * 1.1, y, x + r * 0.55, y + r, x - r * 0.55, y + r, x - r * 1.1, y]);
  else star(c, x, y, r * 1.25);
  if (big && r > 2) { c.fillStyle = JDARK[ty]; ci(c, x + r * 0.2, y + r * 0.25, r * 0.28); c.fillStyle = 'rgba(255,255,255,.65)'; ci(c, x - r * 0.3, y - r * 0.35, r * 0.2); }
}
def('match3', {
  bg: '#241032', hz: 1.25, winLabel: 'CLEAR',
  init(e) {
    const N = JW * JH, g = { b: new Uint8Array(N), pre: new Uint8Array(N), mask: new Uint8Array(N), drop: new Uint8Array(N), sa: -1, sb: -1, moves: 22 + ri(e, 6), score: 0, goal: 1400 + ri(e, 9) * 150, combo: 0, over: null, cheer: 0 };
    for (let i = 0; i < N; i++) { const x = i % JW; let v, tries = 0; do { v = ri(e, JN); } while (tries++ < 8 && ((x >= 2 && g.b[i - 1] === v && g.b[i - 2] === v) || (i >= 2 * JW && g.b[i - JW] === v && g.b[i - 2 * JW] === v))); g.b[i] = v; }
    g.pre.set(g.b); return g;
  },
  step(g, e) {
    const N = JW * JH, b = g.b; g.sa = g.sb = -1;
    let n = jMatches(b, g.mask);
    if (!n) {   // 盤面穩定了：看輸贏，不然找下一步
      if (g.score >= g.goal) { g.over = 'win'; return; }
      if (g.moves <= 0) { g.over = 'lose'; return; }
      let pa = -1, pb = -1;
      for (let t = 0; t < 40 && pa < 0; t++) { const i = ri(e, N), j = rnd(e) < 0.5 ? i + 1 : i + JW; if (j >= N || (j === i + 1 && i % JW === JW - 1) || b[i] === b[j]) continue; if (jTry(b, i, j)) { pa = i; pb = j; } }
      if (pa < 0) for (let i = 0; i < N && pa < 0; i++) for (let k = 0; k < 2; k++) { const j = k ? i + JW : i + 1; if (j >= N || (!k && i % JW === JW - 1) || b[i] === b[j]) continue; if (jTry(b, i, j)) { pa = i; pb = j; break; } }
      if (pa < 0) { for (let i = 0; i < N; i++) b[i] = ri(e, JN); g.pre.set(b); g.mask.fill(0); g.drop.fill(JH); return; }   // 沒得消：整盤換新
      const t = b[pa]; b[pa] = b[pb]; b[pb] = t; g.sa = pa; g.sb = pb; g.moves--; g.combo = 0;
      n = jMatches(b, g.mask);
    }
    g.pre.set(b); g.combo++; g.score += n * 10 * g.combo; if (g.combo >= 4) g.cheer = 2;
    const m = g.mask, d = g.drop; d.fill(0);   // 消掉、上面的掉下來、頂端補新的
    for (let x = 0; x < JW; x++) { let w = JH - 1; for (let y = JH - 1; y >= 0; y--) { const i = y * JW + x; if (!m[i]) { const ti = w * JW + x; b[ti] = b[i]; d[ti] = w - y; w--; } } const k = w + 1; for (; w >= 0; w--) { b[w * JW + x] = ri(e, JN); d[w * JW + x] = k; } }
  },
  draw(c, e, seed, big) {
    const g = e.g, N = JW * JH, f = g.over ? 1 : e.f, sw = g.sa >= 0;
    c.fillStyle = '#160a20'; rr(c, JX - 1, JY - 1, JW * JC + 2, JH * JC + 2, 3);
    if (big) { c.fillStyle = '#1e0f2b'; for (let i = 0; i < N; i += 2) rr(c, JX + (i % JW) * JC + 0.6, JY + Math.floor(i / JW) * JC + 0.6, JC - 1.2, JC - 1.2, 2); }
    const tA = sw ? 0.28 : 0, tB = sw ? 0.55 : 0.36;   // 交換 → 閃一下消掉 → 掉下來
    if (f < tB) {
      const p = sw ? sstep(f / tA) : 1, q = f < tA ? 0 : (f - tA) / (tB - tA);
      for (let i = 0; i < N; i++) {
        let x = JX + (i % JW) * JC + JC / 2, y = JY + Math.floor(i / JW) * JC + JC / 2;
        if (sw && f < tA && (i === g.sa || i === g.sb)) { const o = i === g.sa ? g.sb : g.sa; x = lerp(JX + (o % JW) * JC + JC / 2, x, p); y = lerp(JY + Math.floor(o / JW) * JC + JC / 2, y, p); }
        if (g.mask[i] && q > 0) { if (q < 0.5) { c.fillStyle = '#ffffff'; ci(c, x, y, 4.4); } jGem(c, g.pre[i], x, y, 3.6 * (1 - q * 0.8), big); }
        else jGem(c, g.pre[i], x, y, 3.6, big);
      }
    } else {
      const q = (f - tB) / (1 - tB), fall = 1 - q * q;
      for (let i = 0; i < N; i++) { const y = JY + Math.floor(i / JW) * JC + JC / 2 - g.drop[i] * JC * fall; if (y > JY - 4) jGem(c, g.b[i], JX + (i % JW) * JC + JC / 2, y, 3.6, big); }
      c.fillStyle = '#241032'; c.fillRect(JX - 1, 0, JW * JC + 2, JY - 1);
    }
    // 右邊：目標量條、剩幾步
    const pr = clamp(g.score / g.goal, 0, 1);
    c.fillStyle = '#160a20'; rr(c, 100, 22, 9, 50, 3); c.fillStyle = pr >= 1 ? '#ffe14d' : '#ff6ad5'; if (pr > 0.04) rr(c, 101.5, 23.5 + 47 * (1 - pr), 6, 47 * pr, 2);
    c.fillStyle = '#160a20'; rr(c, 112, 22, 13, 13, 3); ptext(c, g.moves, 118.5 - ptw(g.moves, 1) / 2, 26, 1, g.moves <= 3 ? '#ff5a6e' : '#ffffff');
    player(c, 111.5, 10, 13, seed, g.over === 'lose' ? 'lose' : g.cheer > 0 || g.over ? 'win' : 'play');
    if (big) { ptext(c, g.score, 112, 40, 1, '#ffe14d'); if (g.combo >= 2 && f < 0.8) ptext(c, 'X' + g.combo, 112, 50, 1.5, '#7be7ff'); }
  },
});

// ───────── 飛飛鳥 ─────────
const FL_SPD = 30, FL_GAP = 42;
const flGy = (rs, i) => i < 0 ? 34 : 19 + hf(rs, i, 3) * 28;
def('flappy', {
  bg: '#172a52', len: 28, loseP: 55, winLabel: 'WIN!',
  prep(R) { if (!R.lose) return; R.a = Math.floor((FL_SPD * R.P + 39 - 100) / FL_GAP); R.b = 100 + R.a * FL_GAP - 39; R.uc = R.b / FL_SPD; },   // 輸的那輪：撞上第 a 根水管
  draw(c, R, seed, big) {
    const u = R.u, hit = R.lose && u >= R.uc, s = hit ? R.b : FL_SPD * u, BXp = 34, GY = 68;
    c.fillStyle = '#21407a'; c.fillRect(0, 44, VW, 24);
    c.fillStyle = '#e9e2c2'; for (let i = 0; i < (big ? 18 : 8); i++) c.fillRect(hf(i, 1, 4) * VW, hf(i, 2, 4) * 36, big ? 0.7 : 1, big ? 0.7 : 1);
    c.fillStyle = '#13224a'; for (let i = 0; i < 20; i++) { const wx = Math.floor(s * 0.25 / 7) + i, bh = 6 + hf(wx, 5, 5) * 16; c.fillRect(i * 7 - (s * 0.25) % 7, GY - bh, 6, bh); if (big) { c.fillStyle = '#ffd36e'; if (hf(wx, 6, 5) < 0.6) c.fillRect(i * 7 - (s * 0.25) % 7 + 2, GY - bh + 2, 1, 1); c.fillStyle = '#13224a'; } }   // 遠方大樓
    const gyOf = i => flGy(R.rs, i) + (R.lose && i === R.a ? 15 : 0);
    const i0 = Math.floor((s + BXp - 100) / FL_GAP);
    for (let i = Math.max(0, i0 - 1); i <= i0 + 3; i++) {
      const x = 100 + i * FL_GAP - s, gy = flGy(R.rs, i); if (x < -8 || x > 136) continue;
      c.fillStyle = '#4fc84f'; c.fillRect(x - 5, 0, 10, gy - 11); c.fillRect(x - 5, gy + 11, 10, GY - gy - 11);
      c.fillStyle = '#7be87b'; c.fillRect(x - 6, gy - 14, 12, 3); c.fillRect(x - 6, gy + 11, 12, 3); c.fillRect(x - 4, 0, 1.6, gy - 14); c.fillRect(x - 4, gy + 14, 1.6, GY - gy - 14);
      c.fillStyle = '#2f8a3a'; c.fillRect(x + 3, 0, 2, gy - 14); c.fillRect(x + 3, gy + 14, 2, GY - gy - 14);
    }
    c.fillStyle = '#c9b27a'; c.fillRect(0, GY, VW, 8); c.fillStyle = '#8aa84a'; c.fillRect(0, GY, VW, 1.6);
    c.fillStyle = '#a8935e'; for (let i = 0; i < 12; i++) c.fillRect(((i * 12 - s) % 144 + 144) % 144 - 8, GY + 3, 6, 1.2);
    const p = (s + BXp - (100 + i0 * FL_GAP)) / FL_GAP, ph = frac(u * 2.3);
    let by = lerp(gyOf(i0), gyOf(i0 + 1), sstep(p)) + 3.2 * (1 - 4 * ph * (1 - ph)) - 1.6, tilt = (ph - 0.4) * 0.5;
    if (hit) { const q = u - R.uc; by = Math.min(GY - 3, by + 70 * q * q); tilt = Math.min(1.4, q * 4); }
    c.save(); c.translate(BXp, by); c.rotate(tilt);
    c.fillStyle = '#ffd93d'; rr(c, -4.5, -3.2, 9, 6.4, 3);
    c.fillStyle = KV[(seed >>> 0) % KV.length]; rr(c, -0.4, -2.4, 4.6, 3, 1.2); c.fillStyle = '#14151a'; rr(c, 0.2, -1.9, 3.5, 2, 0.8); c.fillStyle = '#fff6e6'; c.fillRect(1.9, hit ? -1.1 : -1.6, 1.1, hit ? 0.5 : 1.4);
    c.fillStyle = '#ff9a3d'; c.fillRect(4, 0.2, 2.2, 1.4);
    c.fillStyle = '#fff3b0'; rr(c, -4, hit || ph < 0.5 ? -0.6 : -2.6, 3.8, 2.6, 1.1);
    c.restore();
    if (hit && u - R.uc < 0.4) { c.fillStyle = '#ffffff'; star(c, BXp + 5, by, 3 + (u - R.uc) * 9); }
    const sc = String(Math.max(0, i0 + 1)); ptext(c, sc, 64 - ptw(sc, 2) / 2 + 0.6, 4.6, 2, '#0e1a36'); ptext(c, sc, 64 - ptw(sc, 2) / 2, 4, 2, '#ffffff');
  },
});

// ───────── 打地鼠 ─────────
const WH_X = [24, 64, 104], WH_Y = [36, 61];
def('whack', {
  bg: '#173d22', len: 30, loseP: 40, winLabel: 'WIN!',
  draw(c, R, seed, big) {
    const u = Math.min(R.u, R.P), P = R.P, rs = R.rs, SL = 0.9, k = Math.floor(u / SL), ph = u / SL - k;
    const raw = i => h32(rs, i, 11) % 6, hole = i => i < 0 ? 4 : raw(i) === raw(i - 1) ? (raw(i) + 3) % 6 : raw(i);
    const hitOf = i => hf(rs, i, 12) < (R.lose ? 0.45 : 0.86);
    let score = 0; for (let i = 0; i < k; i++) if (hitOf(i)) score += 10;
    const hit = hitOf(k), h = hole(k), bonk = hit && ph >= 0.55, end = R.u >= P;
    if (bonk) score += 10;
    c.fillStyle = '#1f5a2e'; for (let i = 0; i < 14; i++) rr(c, hf(i, 1, 6) * 120, 12 + hf(i, 2, 6) * 60, 9, 2.2, 1);
    if (big) { c.fillStyle = '#3fae5a'; for (let i = 0; i < 40; i++) c.fillRect(hf(i, 3, 6) * VW, 12 + hf(i, 4, 6) * 62, 0.6, 1.6); }
    c.fillStyle = '#0f2a17'; rr(c, 30, 2.5, 68, 4, 2); c.fillStyle = u / P > 0.8 ? '#ff5a6e' : '#ffe14d'; const tw = 66 * (1 - u / P); if (tw > 1) rr(c, 31, 3.3, tw, 2.4, 1.2);   // 剩下的時間
    ptext(c, score, 4, 2, 1, '#ffffff');
    for (let i = 0; i < 6; i++) {
      const x = WH_X[i % 3], y = WH_Y[i / 3 | 0];
      c.fillStyle = '#6a4a26'; c.beginPath(); c.ellipse(x, y, 13, 5, 0, 0, TAU); c.fill();
      c.fillStyle = '#1c1008'; c.beginPath(); c.ellipse(x, y, 10.5, 3.6, 0, 0, TAU); c.fill();
      if (i !== h || end) continue;
      const up = bonk ? Math.max(0, 1 - (ph - 0.55) / 0.2) * 0.7 : ph < 0.22 ? ph / 0.22 : ph > 0.8 ? (1 - ph) / 0.2 : 1;   // 地鼠探出多少
      if (up <= 0.02) continue;
      const hh = 13 * up, sq = bonk ? 1.25 : 1;
      c.save(); c.beginPath(); c.rect(x - 14, y - 22, 28, 23.5); c.clip();
      c.fillStyle = '#b07a44'; rr(c, x - 6.5 * sq, y - hh, 13 * sq, hh + 5, 5);
      c.fillStyle = '#e8c9a0'; rr(c, x - 3.5, y - hh + 5.5, 7, 4.5, 2);
      c.fillStyle = '#ff7a9a'; ci(c, x, y - hh + 6.2, 1.2);
      c.fillStyle = '#1c1008';
      if (bonk) { c.fillRect(x - 4, y - hh + 3.2, 2.4, 0.8); c.fillRect(x + 1.6, y - hh + 3.2, 2.4, 0.8); } else { ci(c, x - 2.8, y - hh + 3.4, 0.95); ci(c, x + 2.8, y - hh + 3.4, 0.95); }
      c.restore();
      c.fillStyle = '#6a4a26'; c.fillRect(x - 10, y + 1.4, 20, 2.2);
      if (bonk && ph < 0.9) { c.fillStyle = '#ffe14d'; const q = (ph - 0.55) / 0.35; for (let s = 0; s < 3; s++) star(c, x + Math.cos(s * 2.1 + q * 3) * (7 + q * 5), y - 13 + Math.sin(s * 2.1 + q * 3) * 3 - q * 4, 2.2 * (1 - q)); }
    }
    // 槌子：先移到洞口上方，再敲下去
    const hp = hole(k - 1), tx = hit ? WH_X[h % 3] : lerp(WH_X[hp % 3], WH_X[h % 3], 0.5), ty = hit ? WH_Y[h / 3 | 0] : lerp(WH_Y[hp / 3 | 0], WH_Y[h / 3 | 0], 0.5);
    const mp = sstep(ph / 0.45), mx = lerp(WH_X[hp % 3], tx, mp) + 7, my = lerp(WH_Y[hp / 3 | 0], ty, mp) - 15;
    const sw = hit && !end ? (ph > 0.45 && ph < 0.55 ? (ph - 0.45) / 0.1 : ph >= 0.55 && ph < 0.75 ? 1 - (ph - 0.55) / 0.2 : 0) : 0;
    c.save(); c.translate(mx + 4, my + 6); c.rotate(-0.5 - sw * 1.0);
    c.fillStyle = '#c98a4a'; c.fillRect(-1, -9, 2, 11); c.fillStyle = '#ff5a6e'; rr(c, -6, -13, 12, 6, 1.6); c.fillStyle = '#ffd0d6'; c.fillRect(-6, -13, 2, 6); c.fillRect(4, -13, 2, 6);
    c.restore();
    if (big) player(c, 116, 6, 9, seed, end ? (R.lose ? 'lose' : 'win') : bonk ? 'win' : 'play');
  },
});

// ───────── 節奏遊戲 ─────────
const RH_COL = ['#ff4fd8', '#3fd8ff', '#ffe14d', '#7bff8a'];
def('rhythm', {
  bg: '#08060f', len: 32, loseP: 35, winLabel: 'CLEAR',
  draw(c, R, seed, big) {
    const u = R.u, P = R.P, rs = R.rs, BT = 0.3, SPD = 62, LX = 36, LW = 14, HY = 63, fail = R.lose ? P - 6 : 1e9;   // 輸的那輪最後幾秒開始漏拍
    const has = (b, l) => b > 3 && b * BT < P - 0.4 && hf(rs, b, 20 + l) < 0.27;
    const missed = (b, l) => b * BT > fail && hf(rs, b, 40 + l) < 0.75;
    const b0 = Math.floor(u / BT), beat = frac(u / (BT * 2));
    for (let i = 0; i < 16; i++) {   // 背景的音量條
      const x = i < 8 ? 2 + i * 4 : 96 + (i - 8) * 4, hgt = 6 + (0.5 + 0.5 * Math.sin(u * (3 + (i % 5)) + i * 1.7)) * 22 * (1 - beat * 0.5);
      c.fillStyle = i & 1 ? '#2a1648' : '#1d2a5c'; c.fillRect(x, 74 - hgt, 3, hgt);
    }
    c.fillStyle = '#120e22'; c.fillRect(LX, 0, LW * 4, VH);
    for (let l = 0; l < 4; l++) {
      const x = LX + l * LW;
      if (l) { c.fillStyle = '#2a2440'; c.fillRect(x - 0.3, 0, 0.6, VH); }
      let glow = 0;   // 剛打到：這一道亮一下
      for (let b = b0 - 1; b <= b0; b++) if (has(b, l) && !missed(b, l)) { const q = (u - b * BT) / 0.22; if (q >= 0 && q < 1) glow = Math.max(glow, 1 - q); }
      if (glow > 0) { c.globalAlpha = glow * 0.45; c.fillStyle = RH_COL[l]; c.fillRect(x, 0, LW, VH); c.globalAlpha = glow; star(c, x + LW / 2, HY, 5 + (1 - glow) * 5); c.globalAlpha = 1; }
      c.fillStyle = glow > 0.3 ? '#ffffff' : RH_COL[l]; c.globalAlpha = glow > 0.3 ? 1 : 0.4; rr(c, x + 1.5, HY + 5, LW - 3, 5, 1.5); c.globalAlpha = 1;
      for (let b = b0 - 2; b <= b0 + 4; b++) {
        if (!has(b, l)) continue;
        const y = HY - (b * BT - u) * SPD, ms = missed(b, l);
        if (y > HY && !ms) continue; if (y < -4 || y > VH + 4) continue;
        c.fillStyle = ms && y > HY ? '#4a4460' : RH_COL[l]; rr(c, x + 1.5, y - 2, LW - 3, 4, 1.6);
        if (big && !(ms && y > HY)) { c.fillStyle = 'rgba(255,255,255,.6)'; c.fillRect(x + 3.5, y - 1.2, LW - 7, 0.8); }
      }
    }
    c.fillStyle = '#ffffff'; c.fillRect(LX, HY - 0.5, LW * 4, 1);
    c.fillStyle = '#3a3460'; c.fillRect(LX - 1, 0, 1, VH); c.fillRect(LX + LW * 4, 0, 1, VH);
    // 連擊數、血條
    let combo = 0; for (let b = b0; b > b0 - 60 && b > 3; b--) { let brk = false; for (let l = 0; l < 4; l++) if (has(b, l)) { if (missed(b, l)) brk = true; else combo++; } if (brk) break; }
    const hp = u > fail ? clamp(1 - (u - fail) / (P - fail), 0, 1) : clamp(0.55 + u / P * 0.6, 0, 1);
    if (combo > 1) { const cs = String(combo); ptext(c, cs, 18 - ptw(cs, 2) / 2, 12 - (frac(u / BT) < 0.3 ? 1 : 0), 2, '#ffe14d'); if (big) ptext(c, 'COMBO', 8.5, 25, 1, '#b08ad0'); }
    c.fillStyle = '#1d1730'; rr(c, 100, 6, 20, 5, 2); c.fillStyle = hp < 0.3 ? '#ff5a6e' : '#7bff8a'; if (hp > 0.06) rr(c, 101, 7, 18 * hp, 3, 1.5);
    player(c, 110, 24, 13, seed, u >= P ? (R.lose ? 'lose' : 'win') : u > fail ? 'lose' : 'play');
  },
});

// ───────── 五子棋 ─────────
const OW = 13, OH = 9, OX = 16, OY = 6, OC = 8;
const ODX = [1, 0, 1, 1], ODY = [0, 1, 1, -1];
function goRun(b, x, y, dx, dy, col) {   // 這個方向連了幾顆（×4）＋兩端空幾個
  let n = 0, open = 0;
  for (let s = -1; s <= 1; s += 2) for (let i = 1; i < 5; i++) { const xx = x + dx * i * s, yy = y + dy * i * s; if (xx < 0 || yy < 0 || xx >= OW || yy >= OH) break; const v = b[yy * OW + xx]; if (v === col) n++; else { if (!v) open++; break; } }
  return n * 4 + open;
}
function goScore(b, x, y, col) { let s = 0; for (let d = 0; d < 4; d++) { const r = goRun(b, x, y, ODX[d], ODY[d], col), n = r >> 2, o = r & 3; s += n >= 4 ? 100000 : n === 3 ? (o === 2 ? 8000 : o ? 700 : 0) : n === 2 ? (o === 2 ? 300 : o ? 40 : 0) : n === 1 ? o * 6 : 0; } return s; }
def('gomoku', {
  bg: '#1c130a', hz: 1.7, winLabel: 'YOU WIN',
  init(e) { return { b: new Uint8Array(OW * OH), turn: 1, n: 0, last: -1, wl: null, over: null, cheer: 0, slopW: 0.05 + rnd(e) * 0.25, slopB: 0.03 + rnd(e) * 0.2 }; },
  step(g, e) {
    const b = g.b, col = g.turn, opp = 3 - col, sloppy = rnd(e) < (col === 1 ? g.slopB : g.slopW); let best = -1, bs = -1;
    for (let p = 0; p < OW * OH; p++) {
      if (b[p]) continue; const x = p % OW, y = (p - x) / OW;
      const own = goScore(b, x, y, col), their = goScore(b, x, y, opp);
      let s = sloppy ? (own + their > 0 ? 50 : 0) + rnd(e) * 40 + (own >= 100000 ? 1e6 : 0) : own * 1.15 + their + rnd(e) * 14;
      s += 8 - Math.abs(x - 6) * 0.7 - Math.abs(y - 4) * 0.9;
      if (s > bs) { bs = s; best = p; }
    }
    if (best < 0) { g.over = 'lose'; return; }
    const x = best % OW, y = (best - x) / OW; b[best] = col; g.last = best; g.n++; g.turn = opp;
    for (let d = 0; d < 4; d++) if (goRun(b, x, y, ODX[d], ODY[d], col) >> 2 >= 4) {   // 連成五顆
      let a = 0, z = 0; while (a > -5) { const xx = x + ODX[d] * (a - 1), yy = y + ODY[d] * (a - 1); if (xx < 0 || yy < 0 || xx >= OW || yy >= OH || b[yy * OW + xx] !== col) break; a--; }
      while (z < 5) { const xx = x + ODX[d] * (z + 1), yy = y + ODY[d] * (z + 1); if (xx < 0 || yy < 0 || xx >= OW || yy >= OH || b[yy * OW + xx] !== col) break; z++; }
      g.wl = [x + ODX[d] * a, y + ODY[d] * a, x + ODX[d] * z, y + ODY[d] * z]; g.over = col === 1 ? 'win' : 'lose'; return;
    }
  },
  draw(c, e, seed, big) {
    const g = e.g, f = g.over ? 1 : e.f, lw = big ? 0.45 : 1, lo = big ? 0.22 : 0;
    c.fillStyle = '#b98a45'; rr(c, 9, 0.5, 110, 75, 2.5); c.fillStyle = '#c99a55'; rr(c, 10, 1.5, 108, 73, 2);
    c.fillStyle = '#6b4a1c';
    for (let i = 0; i < OW; i++) c.fillRect(OX + i * OC - lo, OY, lw, (OH - 1) * OC + lw);
    for (let j = 0; j < OH; j++) c.fillRect(OX, OY + j * OC - lo, (OW - 1) * OC + lw, lw);
    if (big) { for (const [sx, sy] of [[3, 2], [9, 2], [6, 4], [3, 6], [9, 6]]) ci(c, OX + sx * OC, OY + sy * OC, 0.9); }
    for (let p = 0; p < OW * OH; p++) {
      const v = g.b[p]; if (!v) continue;
      const x = OX + (p % OW) * OC + (big ? 0 : 0.5), y = OY + Math.floor(p / OW) * OC + (big ? 0 : 0.5), r = 3.4 * (p === g.last && f < 0.3 ? 1.5 - f / 0.3 * 0.5 : 1);
      if (big) { c.fillStyle = 'rgba(40,20,0,.35)'; ci(c, x + 0.5, y + 0.7, r); }
      c.fillStyle = v === 1 ? '#17171c' : '#f6f2e8'; ci(c, x, y, r);
      if (big) { c.fillStyle = v === 1 ? 'rgba(255,255,255,.3)' : 'rgba(0,0,0,.12)'; ci(c, x - 1, y - 1, 1); }
      if (p === g.last) { c.fillStyle = '#ff4d63'; c.fillRect(x - 0.9, y - 0.9, 1.8, 1.8); }
    }
    if (g.wl && (e.over < 3 || (e.over & 1))) { c.strokeStyle = '#ff4d63'; c.lineWidth = 1.6; c.lineCap = 'round'; c.beginPath(); c.moveTo(OX + g.wl[0] * OC, OY + g.wl[1] * OC); c.lineTo(OX + g.wl[2] * OC, OY + g.wl[3] * OC); c.stroke(); }
    // 兩邊：成員執黑、電腦執白，輪到誰誰亮
    player(c, 4.5, 8, 7, seed, g.over === 'lose' ? 'lose' : g.over ? 'win' : 'play'); c.fillStyle = '#17171c'; ci(c, 4.5, 16, 2.4);
    c.fillStyle = '#f6f2e8'; ci(c, 123.5, 16, 2.4); if (big) ptext(c, 'CPU', 120.2, 6, 0.6, '#b98a45');
    if (!g.over) { c.fillStyle = '#ffe14d'; c.fillRect(g.turn === 1 ? 2 : 121, 20.5, 5, 1); }
  },
});

// ───────── 對外 ─────────
export function drawGame(c, w, h, id, t, seed, big) {
  const G = DEF[id] || DEF[GAMES[0].id];
  seed = nseed(seed); t = Number.isFinite(+t) ? +t : 0; big = !!big;
  c.save();
  try {
    c.globalAlpha = 1; c.shadowBlur = 0; c.shadowColor = 'transparent'; c.globalCompositeOperation = 'source-over';
    c.fillStyle = G.bg; c.fillRect(0, 0, w, h);
    const k = Math.min(w / VW, h / VH), ox = (w - VW * k) / 2, oy = (h - VH * k) / 2;
    if (ox > 0.5 || oy > 0.5) { c.beginPath(); c.rect(ox, oy, VW * k, VH * k); c.clip(); }   // 比例不是 128:76 時置中、不畫出界
    c.translate(ox, oy); c.scale(k, k);
    if (G.hz) {
      const e = simOf(G, seed, t), g = e.g;
      G.draw(c, e, seed, big);
      if (g.over) endFx(c, g.over, (e.over + e.f) / G.hz, G.winLabel);
      else if (g.cheer > 0) sparks(c, e.u, 7);
      const ed = Math.min(e.u, EPOCH - e.u); if (ed < 0.35) { c.globalAlpha = 1 - ed / 0.35; c.fillStyle = '#000'; c.fillRect(0, 0, VW, VH); }   // 換場次：黑一下
    } else {
      const R = runOf(G, seed, t), u = R.u, uc = R.lose ? R.uc : R.P, lose = R.lose;
      G.draw(c, R, seed, big);
      if (u >= uc) endFx(c, lose ? 'lose' : 'win', u - uc, G.winLabel);
      const ed = Math.min(u, G.len - u); if (ed < 0.25) { c.globalAlpha = 1 - ed / 0.25; c.fillStyle = '#000'; c.fillRect(0, 0, VW, VH); }
    }
    drawGame.lastError = null;
  } catch (err) { drawGame.lastError = err; }   // 畫壞一格不能拖垮整頁
  c.restore();
}
drawGame.lastError = null;

export function gameMood(id, t, seed) {
  const G = DEF[id] || DEF[GAMES[0].id];
  seed = nseed(seed); t = Number.isFinite(+t) ? +t : 0;
  try {
    if (G.hz) { const g = simOf(G, seed, t).g; return g.over || (g.cheer > 0 ? 'win' : 'play'); }
    const R = runOf(G, seed, t);
    return R.u >= (R.lose ? R.uc : R.P) ? (R.lose ? 'lose' : 'win') : 'play';
  } catch { return 'play'; }
}
