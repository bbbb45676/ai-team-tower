// 大樓的背景音樂與音效（全部用 WebAudio 現場合成，沒有音檔）。
// start()：第一次使用者操作後呼叫（瀏覽器規定）。setZone(key, vol)：現在聽哪一區的音樂、多大聲（換區會交叉淡入）。
// sfx(name, vol, pan, pitch)：播一個音效。setVolume／setMuted／state：總音量、靜音。
// 沒有 AudioContext、或還沒呼叫 start() 時，所有函式都安靜地什麼都不做。

// ───────── 小工具 ─────────
const EPS = 1e-4;            // 包絡線的「接近零」
const LOOK = 0.25;           // 往前排多少秒的音符
const XF = 0.8, VF = 0.2;    // 換區交叉淡入秒數、音量平滑秒數
const POST = 0.675;          // 抵銷壓縮器自動補償增益
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const hash2 = (a, b) => (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663)) >>> 0;
// 固定種子的亂數：同一小節每次算出來都一樣
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ───────── 狀態 ─────────
let L = null;                // 正在播放的引擎（start 之後才有）
let E = null;                // 目前合成函式用的引擎（離線算圖時會暫時換掉）
let started = false, muted = false, volume = 0.5;
let curKey = null, timer = 0, susT = 0, nerr = 0;   // nerr：被吞掉的錯誤次數（除錯用）
const fxLast = {}, fxEnds = [];
try { const s = JSON.parse(localStorage.getItem('kk-audio') || 'null'); if (s) { if (typeof s.muted === 'boolean') muted = s.muted; if (typeof s.volume === 'number' && isFinite(s.volume)) volume = clamp(s.volume, 0, 1); } } catch {}
function save() { try { localStorage.setItem('kk-audio', JSON.stringify({ muted, volume })); } catch {} }
const isHidden = () => typeof document !== 'undefined' && !!document.hidden;
const running = e => e.sim || e.ac.state === 'running';   // sim：測試時用離線環境模擬即時播放

// ───────── 合成：包絡線、單音、雜訊 ─────────
// 起音→衰減→持續→放開；回傳整個音結束的時間
function adsr(p, t, g, a, d, s, dur, r) {
  const sus = Math.max(g * s, EPS), off = Math.max(dur, a + 0.005);
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(g, t + a);
  if (off >= a + d) { p.exponentialRampToValueAtTime(sus, t + a + d); if (off > a + d) p.setValueAtTime(sus, t + off); }
  else p.exponentialRampToValueAtTime(g * Math.pow(sus / g, (off - a) / d), t + off);
  p.exponentialRampToValueAtTime(EPS, t + off + r);
  return t + off + r;
}

// 樂器音色。w 波形、a/d/s/r 包絡、det 雙振盪器微分音、lp/lpk 低通（固定／跟著音高）、lpe 濾波包絡、
// fm [倍率, 深度, 衰減秒]、o2 [泛音倍率, 音量]、vib [速度, 音分, 延遲]、ring 不管音長一律自然衰減
const P = {
  pad:    { w: 'triangle', det: 7, a: .45, d: .8, s: .75, r: 1.1, lp: 1500 },
  warm:   { w: 'sawtooth', det: 9, a: .6, d: .6, s: .8, r: 1.2, lp: 850 },
  ep:     { w: 'sine', fm: [1, .9, .3], a: .005, d: 1.6, s: .04, r: .22 },
  lofi:   { w: 'triangle', fm: [1, .5, .25], a: .008, d: 1.3, s: .05, r: .25, lp: 1700 },
  piano:  { w: 'triangle', fm: [1, .7, .4], o2: [2, .12], a: .004, d: 2.2, s: .03, r: .3, lpk: 7 },
  mallet: { w: 'sine', fm: [4, .7, .045], a: .002, d: .42, s: 0, r: .08, ring: 1 },
  vibes:  { w: 'sine', fm: [4, .3, .1], a: .003, d: 1.7, s: 0, r: .3, ring: 1 },
  bell:   { w: 'sine', fm: [3.5, .9, .22], a: .002, d: 1.1, s: 0, r: .2, ring: 1 },
  box:    { w: 'sine', fm: [5, .5, .08], o2: [2, .1], a: .002, d: .8, s: 0, r: .2, ring: 1 },
  clink:  { w: 'sine', fm: [2.76, 1.4, .06], a: .001, d: .14, s: 0, r: .05, ring: 1 },
  pluck:  { w: 'sawtooth', lpk: 2.5, lpe: 5, lpd: .12, a: .003, d: .9, s: 0, r: .15, ring: 1 },
  pizz:   { w: 'triangle', lpk: 4, lpe: 2.5, lpd: .05, a: .003, d: .2, s: 0, r: .06, ring: 1 },
  chip:   { w: 'square', a: .005, d: .1, s: .55, r: .05, lp: 2400 },
  tri:    { w: 'triangle', a: .004, d: .12, s: .7, r: .04 },
  sub:    { w: 'sine', o2: [2, .18], a: .012, d: .35, s: .7, r: .14 },
  upr:    { w: 'triangle', lpk: 5, lpe: 2, lpd: .06, a: .006, d: .55, s: .12, r: .1 },
  syb:    { w: 'sawtooth', lp: 420, lpe: 3.5, lpd: .09, a: .005, d: .2, s: .35, r: .05 },
  flute:  { w: 'sine', o2: [2, .07], vib: [5, 9, .12], a: .05, d: .25, s: .85, r: .18 },
  synp:   { w: 'sawtooth', lpk: 3, lpe: 3, lpd: .1, a: .004, d: .3, s: .1, r: .1 },
};

// 一個有音高的音
function voice(dest, t, f, dur, g, p) {
  if (!(g > 0.0005) || !(f > 20 && f < 12000)) return;
  const ac = E.ac, vg = ac.createGain();
  const end = adsr(vg.gain, t, g, p.a, p.d, p.s, p.ring ? p.a + p.d : dur, p.r);
  let head = vg;
  if (p.lp || p.lpk) {
    const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 0;
    const c = Math.min(p.lp || f * p.lpk, 11000);
    if (p.lpe) { fl.frequency.setValueAtTime(Math.min(c * p.lpe, 14000), t); fl.frequency.exponentialRampToValueAtTime(c, t + (p.lpd || .1)); }
    else fl.frequency.value = c;
    fl.connect(vg); head = fl;
  }
  const srcs = [];
  const o = ac.createOscillator(); o.type = p.w; o.frequency.value = f; o.connect(head); srcs.push(o);
  if (p.det) { o.detune.value = -p.det; const o2 = ac.createOscillator(); o2.type = p.w; o2.frequency.value = f; o2.detune.value = p.det; o2.connect(head); srcs.push(o2); }
  if (p.o2) { const o3 = ac.createOscillator(), g3 = ac.createGain(); o3.frequency.value = f * p.o2[0]; g3.gain.value = p.o2[1]; o3.connect(g3); g3.connect(head); srcs.push(o3); }
  if (p.fm) {
    const m = ac.createOscillator(), mg = ac.createGain(), dev = p.fm[1] * f * p.fm[0];
    m.frequency.value = f * p.fm[0];
    mg.gain.setValueAtTime(dev, t); mg.gain.exponentialRampToValueAtTime(Math.max(dev * .08, .01), t + p.fm[2]);
    m.connect(mg); mg.connect(o.frequency); srcs.push(m);
  }
  if (p.vib) {
    const l = ac.createOscillator(), lg = ac.createGain();
    l.frequency.value = p.vib[0]; lg.gain.value = 0;
    lg.gain.setValueAtTime(0, t + p.vib[2]); lg.gain.linearRampToValueAtTime(p.vib[1], t + p.vib[2] + .2);
    l.connect(lg); lg.connect(o.detune); srcs.push(l);
  }
  vg.connect(dest);
  for (const s of srcs) { s.start(t); s.stop(end + .03); }
}

// 會滑音的短音：f0→f1。o：a 起音、ft 滑音秒數、hold 先撐住多久、lp 低通
function zap(dest, t, w, f0, f1, dur, g, o) {
  if (!(g > 0.0005)) return;
  const ac = E.ac, a = (o && o.a) || .004, hold = (o && o.hold) || 0;
  dur = Math.max(dur, a + hold + .01);
  const os = ac.createOscillator(), vg = ac.createGain();
  os.type = w; os.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) os.frequency.exponentialRampToValueAtTime(f1, t + Math.min((o && o.ft) || dur, dur));
  const p = vg.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(g, t + a);
  if (hold) p.setValueAtTime(g, t + a + hold);
  p.exponentialRampToValueAtTime(EPS, t + dur);
  if (o && o.lp) { const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 0; fl.frequency.value = o.lp; os.connect(fl); fl.connect(vg); }
  else os.connect(vg);
  vg.connect(dest);
  os.start(t); os.stop(t + dur + .03);
}

// 過濾過的雜訊（鼓刷、沙鈴、水聲、風聲）
function hiss(dest, t, type, f0, f1, q, a, dur, g) {
  if (!(g > 0.0005)) return;
  const ac = E.ac, src = ac.createBufferSource(), fl = ac.createBiquadFilter(), vg = ac.createGain();
  dur = Math.max(dur, a + .01);
  src.buffer = E.noise; src.loop = true;
  fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const p = vg.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(g, t + a); p.exponentialRampToValueAtTime(EPS, t + dur);
  src.connect(fl); fl.connect(vg); vg.connect(dest);
  src.start(t, Math.random() * 1.5); src.stop(t + dur + .03);
}

// 拍手：三下很近的雜訊
function clap(dest, t, g) {
  if (!(g > 0.0005)) return;
  const ac = E.ac, src = ac.createBufferSource(), fl = ac.createBiquadFilter(), vg = ac.createGain();
  src.buffer = E.noise; src.loop = true; fl.type = 'bandpass'; fl.frequency.value = 1300; fl.Q.value = 1;
  const p = vg.gain; p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(g, t + .002); p.linearRampToValueAtTime(g * .25, t + .011);
  p.linearRampToValueAtTime(g, t + .013); p.linearRampToValueAtTime(g * .25, t + .022);
  p.linearRampToValueAtTime(g, t + .024); p.exponentialRampToValueAtTime(EPS, t + .17);
  src.connect(fl); fl.connect(vg); vg.connect(dest);
  src.start(t, Math.random() * 1.5); src.stop(t + .2);
}

// 鳥叫：兩到四聲短短的上揚
function chirp(dest, t, p, g, r) {
  const rnd = r || Math.random, n = 2 + Math.floor(rnd() * 3), base = (2500 + rnd() * 700) * p;
  for (let i = 0; i < n; i++) {
    const up = rnd() < .7;
    zap(dest, t + i * (.085 + rnd() * .03), 'sine', base * (up ? 1 : 1.3), base * (up ? 1.35 : .95), .06, g * (.7 + rnd() * .3), { a: .008, ft: .05 });
  }
}

// 鼓與打擊
const DR = {
  kick:   (d, t, g) => zap(d, t, 'sine', 120, 46, .24, g, { ft: .09 }),
  lkick:  (d, t, g) => zap(d, t, 'sine', 95, 40, .3, g, { ft: .12 }),
  ckick:  (d, t, g) => zap(d, t, 'triangle', 160, 50, .13, g, { ft: .08 }),
  lsnare: (d, t, g) => { hiss(d, t, 'bandpass', 1300, 1100, .8, .003, .16, g); zap(d, t, 'sine', 180, 140, .1, g * .5); },
  csnare: (d, t, g) => hiss(d, t, 'lowpass', 5000, 2500, 0, .002, .1, g),
  hat:    (d, t, g) => hiss(d, t, 'highpass', 7500, 7500, 0, .002, .04, g),
  ride:   (d, t, g) => hiss(d, t, 'highpass', 6000, 6000, 0, .003, .26, g),
  shaker: (d, t, g) => hiss(d, t, 'bandpass', 6200, 6200, 1.2, .012, .06, g),
  brush:  (d, t, g) => hiss(d, t, 'bandpass', 2800, 2200, .5, .03, .2, g),
  rim:    (d, t, g) => { zap(d, t, 'triangle', 1750, 1750, .03, g, { a: .001 }); zap(d, t, 'sine', 820, 820, .04, g * .6, { a: .001 }); },
  wood:   (d, t, g) => zap(d, t, 'sine', 780, 760, .07, g, { a: .002 }),
  tick:   (d, t, g) => zap(d, t, 'sine', 2300, 2300, .022, g, { a: .001 }),
  tock:   (d, t, g) => zap(d, t, 'sine', 1750, 1750, .026, g, { a: .001 }),
  clap,
  conga:  (d, t, g) => zap(d, t, 'sine', 250, 190, .16, g, { ft: .05 }),
  congaL: (d, t, g) => zap(d, t, 'sine', 185, 140, .2, g, { ft: .06 }),
  ping:   (d, t, g) => zap(d, t, 'sine', 1900, 1700, .035, g, { a: .001 }),
  pong:   (d, t, g) => zap(d, t, 'sine', 1350, 1200, .04, g, { a: .001 }),
};

// ───────── 樂曲定義 ─────────
// 和弦種類（半音）
const CH = {
  M: [0, 4, 7], m: [0, 3, 7], sus2: [0, 2, 7], sus4: [0, 5, 7],
  M7: [0, 4, 7, 11], m7: [0, 3, 7, 10], 6: [0, 4, 7, 9], 7: [0, 4, 7, 10], add9: [0, 4, 7, 14], '7sus': [0, 5, 7, 10],
  M9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14], 9: [0, 4, 7, 10, 14], 69: [0, 4, 7, 9, 14],
};
const PENT = [0, 2, 4, 7, 9];   // 大調五聲音階：旋律只用這幾個音，怎麼走都順耳
// 每一區：bpm 速度、div 一拍幾格（4＝十六分、3＝三連音搖擺）、key 主音、prog 每小節的和弦 [根音, 種類]
// dr 鼓 [名稱, 每小節的圖樣, 音量, 左右]；圖樣字元 x 打、o 輕、X 重、? 隨機、. 休息
// seq 單音聲部（數字＝和弦第幾個音、- 延長、a 經過音、? 隨機）；ch 和弦聲部；mel 旋律（rh 節奏樣板）
// lvl 整區音量微調（量過之後調到各區差不多大聲）、rev 殘響量、dly [拍數, 回授, 量]、lp 整區低通
const DEFS = {
  // 整棟大樓：明亮、乾淨的辦公室晨間鋼琴
  tower: { bpm: 72, div: 4, key: 62, seed: 301, lvl: 1, rev: .45,
    prog: [[0, 'add9'], [7, 'sus4'], [9, 'm7'], [5, 'M9'], [0, 'M7'], [4, 'm7'], [5, 'add9'], [7, '7sus']],
    dr: [],
    seq: [
      { i: 'sub', reg: 38, p: ['0-------------..', '0-------2-------'], g: .09, gate: .95 },
      { i: 'piano', reg: 62, v: 1, p: ['0...1...2...1...', '0...2...3...2...', '..0...1...2...3.', '0.......2...1...'], g: .06, gate: 3, wet: 1, pan: -.2 },
    ],
    ch: [{ i: 'pad', reg: 57, p: ['x---------------'], g: .028, wet: 1 }],
    mel: { i: 'bell', lo: 74, hi: 88, rh: ['x-------x-------', '....x-------x---', 'x---x-----------', '........x---x---'], g: .05, tacet: .4, wet: 1, pan: .25 } },

  // 一般部門：專心工作的輕節奏
  dept: { bpm: 84, div: 4, key: 60, seed: 313, lvl: 1.2, rev: .3,
    prog: [[0, 'M9'], [5, 'M7'], [9, 'm9'], [7, '6'], [2, 'm7'], [7, 'sus4'], [0, 'add9'], [5, 'M7']],
    dr: [['lkick', ['x.........x.....'], .13, 0], ['shaker', ['..o...o...o...o.'], .035, .25], ['rim', ['........x.......'], .05, -.2]],
    seq: [{ i: 'sub', reg: 36, p: ['0-------0---2---', '0-----------2-1-'], g: .1, gate: .9 }],
    ch: [{ i: 'piano', reg: 55, p: ['x-------x-------', 'x-----x-----x---'], g: .06, strum: .03, wet: 1, pan: -.15 }],
    mel: { i: 'ep', lo: 67, hi: 84, rh: ['x---x-------x---', '..x---x---x-----', 'x-------x-x-----', '....x---x-------'], g: .09, tacet: .35, wet: 1, pan: .2 } },

  // 研究部：安靜、像圖書館的長音和鋼琴
  'dept-research': { bpm: 68, div: 4, key: 64, seed: 331, lvl: 1.05, rev: .5,
    prog: [[0, 'M7'], [4, 'm7'], [9, 'm9'], [5, 'M9'], [0, 'add9'], [2, 'm7'], [7, 'sus4'], [7, '6']],
    dr: [],
    seq: [
      { i: 'sub', reg: 40, p: ['0---------------', '0-------2-------'], g: .1, gate: .95 },
      { i: 'piano', reg: 60, v: 1, p: ['0.......1.......', '2.......1...0...', '0...........2...'], g: .065, gate: 4, wet: 1, pan: -.2 },
    ],
    ch: [{ i: 'pad', reg: 55, p: ['x---------------'], g: .032, wet: 1 }],
    mel: { i: 'vibes', lo: 71, hi: 86, rh: ['x-----------x---', '........x-------', 'x-------x-------'], g: .07, tacet: .45, wet: 1, pan: .2 } },

  // 設計部：輕盈、有點靈感的木琴
  'dept-design': { bpm: 96, div: 4, key: 67, seed: 347, lvl: 1, rev: .35, dly: [.5, .25, .22],
    prog: [[0, 'add9'], [4, 'm7'], [5, 'M7'], [7, '6'], [9, 'm7'], [5, 'add9'], [2, 'm7'], [7, 'sus4']],
    dr: [['lkick', ['x.......x.......'], .12, 0], ['shaker', ['o.o.o.o.o.o.o.o.'], .025, -.3]],
    seq: [
      { i: 'sub', reg: 43, p: ['0-------2-------', '0-----0-----2---'], g: .1, gate: .85 },
      { i: 'mallet', reg: 64, v: 1, p: ['0.1.2...0.1.3...', '2.1.0...2.3.4...', '0...2.1.0...3.2.'], g: .06, wet: 1, pan: -.3 },
    ],
    ch: [{ i: 'pad', reg: 55, p: ['x---------------'], g: .026, wet: 1 }],
    mel: { i: 'bell', lo: 74, hi: 89, rh: ['x---x---........', '........x-x-x---', 'x-------....x---'], g: .05, tacet: .35, wet: 1, pan: .25 } },

  // 開發部：穩定、不吵的電鋼琴律動
  'dept-dev': { bpm: 90, div: 4, key: 57, seed: 359, lvl: 1.15, rev: .25, lp: 4200,
    prog: [[0, 'm9'], [5, 'm7'], [3, 'M7'], [10, '6'], [0, 'm7'], [8, 'M7'], [5, 'm9'], [7, '7sus']],
    dr: [['lkick', ['x.......x.......', 'x.......x..x....'], .14, 0], ['lsnare', ['....o.......o...'], .07, .05], ['hat', ['..o...o...o...o.'], .035, -.25]],
    seq: [{ i: 'sub', reg: 33, p: ['0-------0---....', '0-----..2-------'], g: .11, gate: .9 }],
    ch: [{ i: 'ep', reg: 55, p: ['x-----x-....x---', '..x-----x-------'], g: .065, strum: .015, wet: 1, pan: -.1 }],
    mel: { i: 'ep', lo: 69, hi: 84, rh: ['x---....x-x-----', '....x---x-------', 'x-x-----....x---'], g: .08, tacet: .4, wet: 1, pan: .2 } },

  // 測試部：俐落、規律的撥弦
  'dept-test': { bpm: 104, div: 4, key: 65, seed: 373, lvl: 2, rev: .25,
    prog: [[0, 'M7'], [2, 'm7'], [4, 'm7'], [5, 'M7'], [0, 'add9'], [9, 'm7'], [5, '6'], [7, 'sus4']],
    dr: [['tick', ['x...x...x...x...'], .025, -.35], ['shaker', ['..o...o...o...o.'], .022, .3]],
    seq: [{ i: 'upr', reg: 41, p: ['0.......2.......', '0...........1...'], g: .14, gate: .5 }],
    ch: [{ i: 'pizz', reg: 60, p: ['x...x...x...x...', 'x...x...x.x.x...'], g: .05, wet: 1, pan: -.15 }],
    mel: { i: 'vibes', lo: 72, hi: 87, rh: ['x---x-------....', '....x---x---x---', 'x-------x-------'], g: .07, tacet: .35, wet: 1, pan: .2 } },

  // 大廳：寬敞明亮的接待區鋼琴
  lobby: { bpm: 63, div: 4, key: 63, seed: 383, lvl: 1.55, rev: .55,
    prog: [[0, 'M9'], [5, 'M7'], [9, 'm7'], [4, 'm7'], [2, 'm9'], [7, '7sus'], [0, 'add9'], [7, 'sus2']],
    dr: [],
    seq: [{ i: 'sub', reg: 39, p: ['0---------------', '0-------2-------'], g: .1, gate: .95 }],
    ch: [
      { i: 'piano', reg: 55, p: ['x-------x-------', 'x---------------'], g: .055, strum: .06, wet: 1, pan: -.1 },
      { i: 'pad', reg: 58, p: ['x---------------'], g: .022, wet: 1 },
    ],
    mel: { i: 'piano', lo: 72, hi: 88, rh: ['x-------x-------', '....x-------x---', 'x---x-----------'], g: .085, tacet: .35, wet: 1, pan: .15 } },

  // 休息區咖啡吧：輕鬆的波沙諾瓦感
  lounge: { bpm: 96, div: 4, key: 62, seed: 397, lvl: 1.6, rev: .3,
    prog: [[0, 'M7'], [9, 'm7'], [2, 'm9'], [7, '9'], [4, 'm7'], [9, '7'], [2, 'm7'], [7, '7sus']],
    dr: [['rim', ['x..x..x...x..x..', 'x..x..x...x.x...'], .04, .2], ['shaker', ['o.o.o.o.o.o.o.o.'], .025, -.3], ['lkick', ['x.......x.......'], .1, 0]],
    seq: [{ i: 'upr', reg: 38, p: ['0.....2.0.....2.', '0.....2.1.....2.'], g: .15, gate: .8 }],
    ch: [{ i: 'pluck', reg: 55, p: ['x..x..x...x..x..', '..x..x..x..x....'], g: .04, strum: .02, wet: 1, pan: -.2 }],
    mel: { i: 'flute', lo: 69, hi: 86, rh: ['x-----x---x-----', '....x-x---------', 'x---------x-x---'], g: .045, tacet: .4, wet: 1, pan: .2 } },

  // 會議室：幾乎聽不到的柔和背景
  meeting: { bpm: 58, div: 4, key: 60, seed: 409, lvl: .8, rev: .55,
    prog: [[0, 'M7'], [5, 'add9'], [9, 'm7'], [7, 'sus4']],
    dr: [],
    seq: [
      { i: 'sub', reg: 36, p: ['0---------------'], g: .07, gate: .95 },
      { i: 'piano', reg: 62, v: 1, p: ['0...............', '........1.......', '2...........0...'], g: .06, gate: 6, wet: 1, pan: -.2 },
    ],
    ch: [{ i: 'pad', reg: 55, p: ['x---------------'], g: .035, wet: 1 }],
    mel: { i: 'vibes', lo: 72, hi: 84, rh: ['x---------------', '........x-------'], g: .04, tacet: .6, wet: 1, pan: .2 } },

  // 遊戲室：輕快但不吵的放克電鋼琴
  game: { bpm: 112, div: 4, key: 65, seed: 419, lvl: 1.3, rev: .2, swing: .12,
    prog: [[0, 'm7'], [5, '9'], [0, 'm7'], [5, '9'], [3, 'M7'], [2, 'm7'], [10, '9'], [7, '7sus']],
    dr: [['lkick', ['x.....x...x.....', 'x.....x.x.......'], .14, 0], ['lsnare', ['....x.......x...'], .09, .05], ['hat', ['x.o.x.o.x.o.x.o.'], .035, -.25]],
    seq: [{ i: 'upr', reg: 36, p: ['0.....0.2...0...', '0...0...2.1.0...'], g: .15, gate: .6 }],
    ch: [{ i: 'ep', reg: 57, p: ['..x...x...x...x.', '..x.x...x...x...'], g: .05, strum: .008, wet: 1, pan: -.2 }],
    mel: { i: 'mallet', lo: 72, hi: 88, rh: ['x-x---x-....x---', '....x-x-x-x-----', 'x---x---x-x-----'], g: .08, tacet: .3, wet: 1, pan: .2 } },

  // 桌球室：明快的撥弦和輕打擊
  sport: { bpm: 108, div: 4, key: 69, seed: 431, lvl: 1.8, rev: .25,
    prog: [[0, 'add9'], [7, 'sus4'], [5, 'M7'], [7, '6'], [9, 'm7'], [4, 'm7'], [5, 'add9'], [7, 'sus4']],
    dr: [['lkick', ['x.......x.......'], .14, 0], ['wood', ['....x.......x...'], .045, .2], ['ping', ['......x.......x.'], .04, -.5], ['pong', ['..........x.....'], .04, .5]],
    seq: [{ i: 'upr', reg: 45, p: ['0...2...0...2...'], g: .14, gate: .45 }],
    ch: [{ i: 'pluck', reg: 60, p: ['x.x...x.x...x...', 'x...x.x...x.x...'], g: .04, wet: 1, pan: -.15 }],
    mel: { i: 'bell', lo: 76, hi: 91, rh: ['x---x---x-------', '....x-x---x-----', 'x-------x---x---'], g: .05, tacet: .3, wet: 1, pan: .2 } },

  // 健身房：穩定有勁的節拍，但音色乾淨
  gym: { bpm: 118, div: 4, key: 62, seed: 443, lvl: 1.35, rev: .2,
    prog: [[0, 'm7'], [10, 'add9'], [8, 'M7'], [7, 'sus4'], [0, 'm9'], [5, 'm7'], [8, 'M7'], [7, '7sus']],
    dr: [['kick', ['x...x...x...x...'], .17, 0], ['clap', ['....x.......x...'], .05, .1], ['hat', ['..x...x...x...x.'], .035, -.25]],
    seq: [{ i: 'sub', reg: 38, p: ['0.0.0.0.0.0.0.2.', '0.0.0.0.2.2.0.0.'], g: .12, gate: .55 }],
    ch: [{ i: 'pad', reg: 57, p: ['x---------------'], g: .025, wet: 1 }, { i: 'piano', reg: 60, p: ['x...x...x...x...'], g: .035, wet: 1, pan: -.2 }],
    mel: { i: 'mallet', lo: 72, hi: 88, rh: ['x-x-....x-x-....', '....x-x-x---x---'], g: .06, tacet: .4, wet: 1, pan: .25 } },

  // 戶外泳池／公園：清爽的吉他撥弦，加上鳥叫與水聲
  outdoor: { bpm: 86, div: 4, key: 64, seed: 457, lvl: 1.5, rev: .35,
    prog: [[0, 'M7'], [5, 'add9'], [9, 'm7'], [7, 'sus4'], [0, 'add9'], [2, 'm7'], [5, 'M7'], [7, '6']],
    dr: [['shaker', ['o...o...o...o...'], .025, .3]],
    seq: [
      { i: 'upr', reg: 40, p: ['0-------2-------', '0-----------2---'], g: .13, gate: .9 },
      { i: 'pluck', reg: 57, v: 1, p: ['0.1.2.1.0.1.2.3.', '0.2.1.2.3.2.1.2.'], g: .045, wet: 1, pan: -.25 },
    ],
    ch: [],
    mel: { i: 'vibes', lo: 72, hi: 88, rh: ['x-------x-------', '....x---x---....', 'x---------------'], g: .055, tacet: .4, wet: 1, pan: .2 },
    // 每小節一次輕輕的水聲，偶爾幾聲鳥叫
    amb(z, t, r) {
      const bar = z.sd * z.n;
      hiss(z.bus(1, r() * .8 - .4), t + r() * bar * .4, 'bandpass', 520 + 300 * r(), 380, .7, .9, 2.4, .035);
      if (r() < .4) chirp(z.bus(1, r() * 1.6 - .8), t + r() * bar * .9, .85 + .4 * r(), .03, r);
    } },
};
// 沒有專屬音樂的部門：拿現有曲子移調、換速度、換種子，雜湊部門名稱挑一首
const VAR = [['dept', 3, 1.04, 201], ['dept-research', -2, .95, 211], ['dept-design', 2, .96, 223], ['dept-dev', 2, 1.06, 227], ['dept-test', -3, .94, 229], ['dept', -2, .92, 233]];
VAR.forEach(([base, tr, k, seed], i) => { DEFS['dept~' + i] = { ...DEFS[base], key: DEFS[base].key + tr, bpm: Math.round(DEFS[base].bpm * k), seed }; });

export const ZONES = ['tower', 'dept', 'dept-research', 'dept-design', 'dept-dev', 'dept-test', 'lobby', 'lounge', 'meeting', 'game', 'sport', 'gym', 'outdoor'];

const keyCache = new Map();
// 不認得的區：dept-開頭→雜湊挑一首部門變奏；其他→大樓主題
function resolve(key) {
  let k = keyCache.get(key);
  if (k) return k;
  const s = String(key);
  k = (DEFS[s] && s.indexOf('~') < 0) ? s : s.startsWith('dept-') ? 'dept~' + (hash(s) % VAR.length) : 'tower';
  if (keyCache.size < 200) keyCache.set(key, k);
  return k;
}

// ───────── 樂理小工具 ─────────
function chordOf(def, bar) { const c = def.prog[bar % def.prog.length], iv = CH[c[1]], root = def.key + c[0]; return { root, iv, pcs: iv.map(i => (root + i) % 12) }; }
// 和弦實際要彈的音（由低到高）。voiced：全部收在 reg 上方一個八度內（轉位，換和弦時不會亂跳）
function tones(ch, reg, voiced) {
  if (voiced) {
    const iv = ch.iv.length > 4 ? ch.iv.slice(1) : ch.iv;
    const ns = iv.map(i => { let m = reg - (reg % 12) + (ch.root + i) % 12; if (m < reg) m += 12; return m; }).sort((a, b) => a - b);
    // 太擠會糊（相鄰半音，或低音區的相鄰全音）：把下面那個音移高八度
    for (let k = 0; k < 4; k++) {
      const i = ns.findIndex((m, j) => j < ns.length - 1 && (ns[j + 1] - m === 1 || (ns[j + 1] - m === 2 && m < 62)));
      if (i < 0) break;
      ns[i] += 12; ns.sort((a, b) => a - b);
    }
    return ns;
  }
  let base = reg - (reg % 12) + ch.root % 12; if (base < reg) base += 12;
  return ch.iv.map(i => base + i);
}
const pick = (list, i) => list[i % list.length] + 12 * Math.floor(i / list.length);
// 旋律音跟和弦打架（比和弦音高半音）或落在重拍時，移到最近的和弦音
function snap(m, pcs, force) {
  const pc = ((m % 12) + 12) % 12;
  if (pcs.includes(pc)) return m;
  if (!force && !pcs.some(c => (pc - c + 12) % 12 === 1)) return m;
  for (let d = 1; d < 7; d++) { if (pcs.includes((pc - d + 12) % 12)) return m - d; if (pcs.includes((pc + d) % 12)) return m + d; }
  return m;
}

// 這一小節的旋律：四小節一句（A B A' C），句子有幾種會輪流出現，偶爾整句休息留白
function melBar(z, bar) {
  const M = z.def.mel, out = {};
  if (!M) return out;
  const seed = z.def.seed, ph = Math.floor(bar / 4), pos = bar % 4;
  const pr = rng(hash2(seed + 101, ph));
  if (pr() < M.tacet * 1.6 && (ph & 1)) return out;   // 只有奇數句可能整句休息（進場第一句一定有旋律）
  const pid = Math.floor(pr() * 4), gapB = pr() < (M.gap ?? .3), sh = pr() < .6 ? (pr() < .5 ? 1 : -1) : 0;
  if (pos === 1 && gapB) return out;
  const kind = pos === 2 ? 0 : pos === 3 ? 2 : pos;   // A B A' C：三種動機各用不同的節奏樣板
  const r0 = Math.floor(rng(hash2(seed * 31 + pid, 9))() * M.rh.length), mr = rng(hash2(seed * 31 + pid, kind));
  const rh = M.rh[(r0 + kind) % M.rh.length], lad = z.lad, up = M.up ?? .5, pcs = z.ch.pcs;
  let i = Math.floor(lad.length * (.2 + .55 * mr())), first = true, last = -1;
  for (let s = 0; s < rh.length; s++) {
    if (rh[s] !== 'x') continue;
    let len = 1; while (rh[s + len] === '-') len++;
    const mv = mr(), dir = mr() < up ? 1 : -1;
    if (!first) i += mv < .12 ? 0 : dir * (mv > .82 ? 2 : 1);
    first = false;
    if (i < 0) i = 1; if (i >= lad.length) i = lad.length - 2;
    const strong = (s % z.def.div === 0 && len >= 2) || len >= 4;
    out[s] = { m: snap(lad[clamp(i + (pos === 2 ? sh : 0), 0, lad.length - 1)], pcs, strong), len };
    last = s;
  }
  if (pos === 3 && last >= 0) out[last].m = snap(out[last].m, pcs, true);   // 句尾落在和弦音上
  return out;
}

// ───────── 引擎（音訊節點） ─────────
function makeEngine(ac, raw) {
  const e = { ac, raw, zones: new Map() };
  e.master = ac.createGain(); e.music = ac.createGain(); e.sfx = ac.createGain();
  e.master.gain.value = raw ? 1 : 0;
  e.music.gain.value = 1; e.sfx.gain.value = 1;
  e.music.connect(e.master); e.sfx.connect(e.master);
  if (raw) e.master.connect(ac.destination);
  else {
    // 總輸出：總音量 → 壓縮器（當限幅器用）→ 喇叭
    const c = e.comp = ac.createDynamicsCompressor();
    c.threshold.value = -6; c.knee.value = 0; c.ratio.value = 20; c.attack.value = .003; c.release.value = .15;
    // 壓縮器會自動把音量墊高（這組設定約 +3.4dB），後面扣回來，平常的音量才不會變
    const post = ac.createGain(); post.gain.value = POST;
    e.master.connect(c); c.connect(post); post.connect(ac.destination);
    e.an = ac.createAnalyser(); e.an.fftSize = 2048; post.connect(e.an);
  }
  // 共用的白雜訊
  const sr = ac.sampleRate, nb = ac.createBuffer(1, Math.floor(sr * 2), sr), nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  e.noise = nb;
  // 殘響：自己算一段會衰減的雜訊當脈衝響應
  const n = Math.floor(sr * 1.7), ib = ac.createBuffer(2, n, sr), pre = Math.floor(sr * .012);
  for (let c = 0; c < 2; c++) {
    const d = ib.getChannelData(c); let y = 0;
    for (let i = pre; i < n; i++) { const k = 1 - i / n; y += ((Math.random() * 2 - 1) * k * k * k - y) * .4; d[i] = y; }
  }
  e.rev = ac.createConvolver(); e.rev.buffer = ib;
  const rr = ac.createGain(); rr.gain.value = .6; e.rev.connect(rr); rr.connect(e.master);
  const sr2 = ac.createGain(); sr2.gain.value = .06; e.sfx.connect(sr2); sr2.connect(e.rev);
  return e;
}

// 取得（第一次用到才建立）某一區的節點與播放狀態
function zoneOf(e, key) {
  let z = e.zones.get(key);
  if (z) return z;
  const def = DEFS[key], ac = e.ac, M = def.mel;
  z = { key, def, live: false, target: 0, bar: 0, step: 0, barT: 0, prep: -1, xfUntil: 0, silentAt: 0, pans: new Map(), sd: 60 / def.bpm / def.div, n: def.div * 4, lad: [], mel: {}, ch: null, nx: null, r: Math.random };
  if (M) for (let m = M.lo; m <= M.hi; m++) if (PENT.includes((((m - def.key) % 12) + 12) % 12)) z.lad.push(m);
  // dry：鼓與貝斯；wet：會送進殘響／回音的旋律樂器。out 與 snd 是這一區的音量推桿
  z.out = ac.createGain(); z.out.gain.value = 0;
  z.snd = ac.createGain(); z.snd.gain.value = 0;
  z.dry = ac.createGain(); z.wet = ac.createGain();
  z.dry.connect(z.out); z.wet.connect(z.out); z.wet.connect(z.snd);
  if (def.lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0; f.frequency.value = def.lp; z.out.connect(f); f.connect(e.music); }
  else z.out.connect(e.music);
  const rv = ac.createGain(); rv.gain.value = def.rev ?? .3; z.snd.connect(rv); rv.connect(e.rev);
  if (def.dly) {
    const dl = ac.createDelay(1.5), fb = ac.createGain(), lf = ac.createBiquadFilter(), di = ac.createGain();
    dl.delayTime.value = Math.min(1.4, def.dly[0] * 60 / def.bpm); fb.gain.value = def.dly[1]; di.gain.value = def.dly[2];
    lf.type = 'lowpass'; lf.Q.value = 0; lf.frequency.value = 2600;
    z.snd.connect(di); di.connect(dl); dl.connect(lf); lf.connect(fb); fb.connect(dl); lf.connect(e.music);
  }
  // 依左右位置取得輸出點（同一個位置共用一個節點）
  z.bus = (wet, pan) => {
    const base = wet ? z.wet : z.dry;
    if (!pan || !ac.createStereoPanner) return base;
    const k = (wet ? 'w' : 'd') + Math.round(pan * 8);
    let p = z.pans.get(k);
    if (!p) { p = ac.createStereoPanner(); p.pan.value = clamp(Math.round(pan * 8) / 8, -1, 1); p.connect(base); z.pans.set(k, p); }
    return p;
  };
  e.zones.set(key, z);
  return z;
}

// ───────── 排程：把接下來一小段時間的音符排進去 ─────────
function prepBar(z) {
  const def = z.def;
  z.prep = z.bar;
  z.ch = chordOf(def, z.bar); z.nx = chordOf(def, z.bar + 1);
  z.r = rng(hash2(def.seed, z.bar));
  z.mel = melBar(z, z.bar);
  if (def.amb) def.amb(z, z.barT, z.r);
}

function playStep(z, t) {
  if (z.prep !== z.bar) prepBar(z);
  const s = z.step, def = z.def, bar = z.bar, r = z.r, beat = s % def.div === 0;
  for (const d of def.dr) {
    const c = d[1][bar % d[1].length][s];
    if (c === '.') continue;
    const g = c === 'x' ? 1 : c === 'o' ? .5 : c === 'X' ? 1.3 : (r() < .5 ? .7 : 0);
    if (g) DR[d[0]](z.bus(0, d[3]), t, g * d[2] * (.88 + .24 * r()));
  }
  for (const q of def.seq) {
    const pat = q.p[bar % q.p.length], c = pat[s];
    if (c === '.' || c === '-') continue;
    let m;
    if (c === 'a') {                       // 經過音：下一個和弦根音的下方半音
      const cur = tones(z.ch, q.reg, 0), nx = tones(z.nx, q.reg, 0);
      m = nx[0] === cur[0] ? cur[2] : nx[0] - 1;
    } else {
      let i;
      if (c === '?') { if (r() < .45) continue; i = Math.floor(r() * 4); } else i = +c;
      m = pick(tones(z.ch, q.reg, q.v), i);
    }
    let len = 1; while (pat[s + len] === '-') len++;
    voice(z.bus(q.wet, q.pan), t, mtof(m), len * z.sd * (q.gate || .9), q.g * (beat ? 1 : .85) * (.9 + .2 * r()), P[q.i]);
  }
  for (const q of def.ch) {
    const pat = q.p[bar % q.p.length];
    if (pat[s] !== 'x') continue;
    let len = 1; while (pat[s + len] === '-') len++;
    const ns = tones(z.ch, q.reg, 1), dest = z.bus(q.wet, q.pan), dur = len * z.sd * (q.gate || 1);
    for (let i = 0; i < ns.length; i++) voice(dest, t + i * (q.strum || 0), mtof(ns[i]), dur, q.g * (.9 + .2 * r()), P[q.i]);
  }
  const nt = z.mel[s];
  if (nt) { const M = def.mel; voice(z.bus(M.wet, M.pan), t, mtof(nt.m), nt.len * z.sd * .95, M.g * (.85 + .3 * r()), P[M.i]); }
}

function advance(z, now, until) {
  const barDur = z.sd * z.n, sw = (z.def.swing || 0) * z.sd;
  // 落後太多（靜音、分頁被節流）就直接跳到現在，不補播
  if (z.barT + barDur < now) { const k = Math.floor((now - z.barT) / barDur); z.bar += k; z.barT += k * barDur; z.step = 0; }
  for (let guard = Math.ceil((until - now) / z.sd) + 8; guard > 0; guard--) {
    const t = z.barT + z.step * z.sd + ((z.step & 1) ? sw : 0);
    if (t >= until) break;
    if (t >= now + .004) playStep(z, t);
    if (++z.step >= z.n) { z.step = 0; z.bar++; z.barT += barDur; }
  }
}

function tick() {
  const e = L;
  if (!e || !running(e)) return;
  const now = e.ac.currentTime;
  for (const z of e.zones.values()) {
    if (!z.live) continue;
    if (z.target === 0 && now > z.silentAt) { z.live = false; continue; }   // 淡出完就不再排音符
    if (muted) continue;
    try { E = e; advance(z, now, now + LOOK); } catch { nerr++; }
  }
}

// 平滑改變某一區的音量；slow＝換區的交叉淡入
function fade(z, target, slow, now) {
  const tc = slow ? XF / (target > z.target ? 5 : 3) : VF / 3, v = target * z.def.lvl;   // 淡入比淡出快一點，交叉時中間不會凹下去
  z.target = target;
  z.out.gain.setTargetAtTime(v, now, tc); z.snd.gain.setTargetAtTime(v, now, tc);
  if (slow) z.xfUntil = now + XF;
  z.silentAt = target === 0 ? now + (slow ? XF : VF) * 1.5 + .1 : Infinity;
}
// 這一區重新開始播：從下一輪和弦進行的開頭進來
function wake(z, now) {
  if (z.live) return;
  z.live = true;
  z.bar = Math.ceil((z.bar + (z.step ? 1 : 0)) / 8) * 8; z.step = 0; z.barT = now + .06; z.prep = -1;
}
function applyMaster() {
  if (!L) return;
  try { L.master.gain.setTargetAtTime((muted || isHidden()) ? 0 : volume, L.ac.currentTime, .04); } catch {}
}
// 分頁看不到時淡出並暫停，回來再繼續
function onVis() {
  if (!L) return;
  const ac = L.ac;
  clearTimeout(susT);
  if (isHidden()) { applyMaster(); susT = setTimeout(() => { if (isHidden() && ac.state === 'running') ac.suspend().catch(() => {}); }, 400); }
  else { if (ac.state !== 'running' && ac.state !== 'closed') ac.resume().catch(() => {}); applyMaster(); }
}

// ───────── 對外 ─────────
export function start() {
  try {
    if (!L) {
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!AC) return;
      L = E = makeEngine(new AC({ latencyHint: 'interactive' }), false);
      started = true;
      timer = setInterval(tick, 40);
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis);
      applyMaster();
    }
    if (L.ac.state !== 'running' && L.ac.state !== 'closed' && !isHidden()) { const p = L.ac.resume(); if (p && p.catch) p.catch(() => {}); }
  } catch { nerr++; }
}

export function setZone(key, vol = 1) {
  const e = L;
  if (!e) return;
  try {
    vol = clamp(+vol || 0, 0, 1);
    const k = (key == null || vol < 0.005) ? null : resolve(key), now = e.ac.currentTime;
    if (k !== curKey) {
      // 換區：舊的慢慢淡出、新的慢慢淡入
      if (curKey) fade(zoneOf(e, curKey), 0, true, now);
      curKey = k;
      if (k) { const z = zoneOf(e, k); wake(z, now); fade(z, vol, true, now); }
    } else if (k) {
      const z = zoneOf(e, k);
      if (Math.abs(vol - z.target) > 0.004) fade(z, vol, now < z.xfUntil, now);
    }
  } catch { nerr++; }
}

// 音效。每個回傳自己大約多長（秒），用來算同時發聲數
const FX = {
  type(o, t, p) { hiss(o, t, 'bandpass', 2500 * p, 2000 * p, 1.6, .001, .03, .6); zap(o, t, 'sine', 330 * p, 190 * p, .04, .5, { a: .002 }); return .05; },
  click(o, t, p) { zap(o, t, 'sine', 1500 * p, 800 * p, .025, .6, { a: .001 }); hiss(o, t, 'highpass', 4500, 4500, 0, .001, .012, .25); return .04; },
  blip(o, t, p) { const f = 560 * p * (.94 + Math.random() * .12); zap(o, t, 'triangle', f, f * (Math.random() < .5 ? 1.12 : .9), .075, .6, { a: .006, lp: 2600 }); return .09; },
  cheer(o, t, p) { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => voice(o, t + i * .075, f * p, .3, .4, P.box)); voice(o, t + .3, 1318.5 * p, .3, .3, P.bell); return .9; },
  coin(o, t, p) { zap(o, t, 'triangle', 988 * p, 988 * p, .07, .5, { lp: 5000 }); zap(o, t + .065, 'triangle', 1319 * p, 1319 * p, .4, .5, { lp: 5000 }); return .47; },
  unlock(o, t, p) { [784, 1046.5, 1318.5, 1568].forEach((f, i) => voice(o, t + i * .06, f * p, .3, .35, P.bell)); hiss(o, t + .18, 'highpass', 6000, 8000, 0, .06, .5, .05); return 1; },
  pop(o, t, p) { zap(o, t, 'sine', 380 * p, 900 * p, .07, .7, { ft: .045, a: .003 }); return .08; },
  whoosh(o, t, p) { hiss(o, t, 'bandpass', 350 * p, 2400 * p, .9, .17, .5, .7); return .5; },
  ding(o, t, p) { voice(o, t, 1318.5 * p, 1, .5, P.bell); zap(o, t, 'sine', 659.25 * p, 659.25 * p, 1.1, .2, { a: .005 }); return 1.2; },
  step(o, t, p) { zap(o, t, 'sine', 190 * p, 95 * p, .06, .6); hiss(o, t, 'lowpass', 900, 500, 0, .002, .04, .25); return .07; },
  jump(o, t, p) { zap(o, t, 'triangle', 240 * p, 640 * p, .2, .5, { ft: .15, a: .008, lp: 2400 }); return .22; },
  snore(o, t, p) { hiss(o, t, 'bandpass', 420 * p, 240 * p, 2.2, .3, .9, .5); zap(o, t, 'sine', 105 * p, 85 * p, .8, .2, { a: .3 }); return .95; },
  'game-blip'(o, t, p) { zap(o, t, 'square', 880 * p, 880 * p, .06, .3, { lp: 3200 }); return .07; },
  'game-coin'(o, t, p) { zap(o, t, 'square', 988 * p, 988 * p, .07, .3, { lp: 3600 }); zap(o, t + .065, 'square', 1319 * p, 1319 * p, .32, .3, { lp: 3600 }); return .4; },
  'game-jump'(o, t, p) { zap(o, t, 'square', 280 * p, 760 * p, .16, .3, { ft: .14, lp: 3000 }); return .18; },
  'game-laser'(o, t, p) { zap(o, t, 'sawtooth', 1500 * p, 240 * p, .2, .3, { ft: .18, lp: 3500 }); return .22; },
  'game-win'(o, t, p) { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => zap(o, t + i * .07, 'square', f * p, f * p, i === 4 ? .4 : .08, .3, { lp: 3200 })); return .75; },
  'game-lose'(o, t, p) { [392, 311.13, 261.63].forEach((f, i) => zap(o, t + i * .15, 'square', f * p, f * p * (i === 2 ? .7 : 1), i === 2 ? .4 : .14, .3, { lp: 2400, hold: i === 2 ? .1 : .06 })); return .75; },
  pingpong(o, t, p) { zap(o, t, 'sine', 2050 * p, 1800 * p, .035, .7, { a: .001 }); zap(o, t, 'triangle', 1020 * p, 900 * p, .025, .3, { a: .001 }); return .04; },
  treadmill(o, t, p) { zap(o, t, 'sine', 115 * p, 62 * p, .1, .7); hiss(o, t, 'lowpass', 600, 300, 0, .003, .06, .3); return .11; },
  lift(o, t, p) { voice(o, t, 2350 * p, .1, .3, P.clink); voice(o, t + .035, 3120 * p, .1, .22, P.clink); zap(o, t, 'sine', 140, 80, .08, .3); return .25; },
  punch(o, t, p) { zap(o, t, 'sine', 160 * p, 52 * p, .14, .9, { ft: .07 }); hiss(o, t, 'lowpass', 1100, 400, 0, .002, .07, .45); return .15; },
  splash(o, t, p) {
    hiss(o, t, 'bandpass', 2200 * p, 600 * p, .7, .012, .5, .8); hiss(o, t + .02, 'highpass', 5000, 3000, 0, .02, .3, .2);
    for (let i = 0; i < 3; i++) zap(o, t + .08 + Math.random() * .25, 'sine', (450 + Math.random() * 300) * p, (900 + Math.random() * 500) * p, .05, .2, { ft: .04 });
    return .55;
  },
  yoga(o, t, p) { zap(o, t, 'sine', 528 * p, 528 * p, 2, .5, { a: .04 }); zap(o, t, 'sine', 531 * p, 531 * p, 2, .3, { a: .04 }); zap(o, t, 'sine', 792 * p, 792 * p, 1.4, .2, { a: .04 }); return 2; },
  sip(o, t, p) { for (let i = 0; i < 2; i++) zap(o, t + i * .13, 'sine', 300 * p, 520 * p, .08, .6, { ft: .06, a: .01 }); hiss(o, t, 'bandpass', 1800, 2600, 3, .03, .22, .15); return .3; },
  bird(o, t, p) { chirp(o, t, p, .6); return .45; },
  paper(o, t, p) { hiss(o, t, 'bandpass', 3200 * p, 5200 * p, .8, .015, .12, .6); hiss(o, t + .09, 'bandpass', 4200 * p, 2800 * p, .8, .02, .16, .45); return .28; },
  error(o, t, p) { zap(o, t, 'triangle', 330 * p, 330 * p, .17, .6, { a: .01, lp: 1600, hold: .08 }); zap(o, t + .19, 'triangle', 262 * p, 247 * p, .3, .6, { a: .01, lp: 1600, hold: .1 }); return .5; },
  notify(o, t, p) { voice(o, t, 880 * p, .5, .5, P.bell); voice(o, t + .15, 1174.7 * p, .8, .5, P.bell); return 1.3; },
};
export const SFX = Object.keys(FX);
// 各音效的音量微調（量過峰值後調的）與最短間隔（秒；太密的呼叫直接丟掉）
const TRIM = { type: .18, click: .39, blip: .28, cheer: .49, coin: .58, unlock: .43, pop: .4, whoosh: .63, ding: .44, step: .26, jump: .41, snore: .45, 'game-blip': .3, 'game-coin': .36, 'game-jump': .34, 'game-laser': .35, 'game-win': .39, 'game-lose': .35,
  pingpong: .25, treadmill: .33, lift: .29, punch: .33, splash: .48, yoga: .21, sip: .27, bird: .22, paper: .33, error: .42, notify: .5 };
const GAP = { type: .028, click: .04, blip: .04, step: .05, pingpong: .05, 'game-blip': .05, treadmill: .08, coin: .08, bird: .12, splash: .15, whoosh: .2, cheer: .25, ding: .3, unlock: .3, error: .3, notify: .4, yoga: .4, 'game-win': .4, 'game-lose': .4, snore: .5 };

// 把一個音效接到指定引擎上播出；回傳長度
function fireFx(e, name, vol, pan, pitch, t) {
  const ac = e.ac, out = ac.createGain();
  out.gain.value = vol * (TRIM[name] ?? 1);
  if (pan && ac.createStereoPanner) { const pn = ac.createStereoPanner(); pn.pan.value = clamp(pan, -1, 1); out.connect(pn); pn.connect(e.sfx); }
  else out.connect(e.sfx);
  E = e;
  return FX[name](out, t, pitch);
}

export function sfx(name, vol = 1, pan = 0, pitch = 1) {
  const e = L;
  if (!e || muted || !running(e) || !FX[name]) return;
  vol = +vol;
  if (!(vol >= 0.01)) return;
  const now = e.ac.currentTime;
  if (now - (fxLast[name] ?? -9) < (GAP[name] ?? .07)) return;
  let n = 0;
  for (let i = 0; i < fxEnds.length; i++) if (fxEnds[i] > now) fxEnds[n++] = fxEnds[i];
  fxEnds.length = n;
  if (n >= 16) return;                    // 同時最多 16 個
  fxLast[name] = now;
  try { fxEnds.push(now + fireFx(e, name, Math.min(vol, 1), +pan || 0, clamp(+pitch || 1, .25, 4), now + .008)); } catch { nerr++; }
}

export function setVolume(v) { v = +v; if (!isFinite(v)) return; volume = clamp(v, 0, 1); save(); applyMaster(); }
export function setMuted(m) { muted = !!m; save(); applyMaster(); }
export function state() { return { started, muted, volume }; }

// ───────── 除錯／測試用（平常不會呼叫，留著無害） ─────────
// 目前狀態與輸出端的瞬間音量
export function _debug() {
  if (!L) return { ctx: 'none', started, muted, volume };
  const o = { ctx: L.ac.state, time: +L.ac.currentTime.toFixed(2), hidden: isHidden(), zone: curKey, live: [...L.zones.values()].filter(z => z.live).map(z => z.key + ':' + z.target.toFixed(2)), voices: fxEnds.filter(x => x > L.ac.currentTime).length, errs: nerr, started, muted, volume };
  try { const b = new Float32Array(L.an.fftSize); L.an.getFloatTimeDomainData(b); let s = 0, pk = 0; for (const v of b) { s += v * v; if (Math.abs(v) > pk) pk = Math.abs(v); } o.rms = +Math.sqrt(s / b.length).toFixed(4); o.peak = +pk.toFixed(4); } catch {}
  return o;
}
// 量一段時間的輸出音量（壓縮器之後）
export async function _measure(ms = 2000) {
  if (!L) return null;
  const b = new Float32Array(L.an.fftSize), t0 = Date.now(); let s = 0, n = 0, pk = 0;
  while (Date.now() - t0 < ms) { L.an.getFloatTimeDomainData(b); for (const v of b) { s += v * v; if (Math.abs(v) > pk) pk = Math.abs(v); } n += b.length; await new Promise(r => setTimeout(r, 30)); }
  return { rms: +Math.sqrt(s / Math.max(1, n)).toFixed(4), peak: +pk.toFixed(4), ctx: L.ac.state };
}
// 音量統計。db＝整體 RMS；dba＝近似 A 加權（兩個 280Hz 一階高通，低音不算那麼重，比較接近耳朵聽到的大小）
function stats(buf, from = 0, win = 1) {
  const sr = buf.sampleRate, a = buf.getChannelData(0), b = buf.numberOfChannels > 1 ? buf.getChannelData(1) : a, i0 = Math.floor(from * sr);
  const k = 1 / (1 + 2 * Math.PI * 280 / sr), W = Math.floor(win * sr);
  let s = 0, sw = 0, pk = 0, zc = 0, bad = 0, x1 = 0, y1 = 0, y2 = 0; const sec = [];
  for (let i = i0, ss = 0, c = 0; i < a.length; i++) {
    const v = a[i], w = b[i];
    if (!isFinite(v) || !isFinite(w)) { bad++; continue; }
    const x = (v + w) / 2, n1 = k * (y1 + x - x1), n2 = k * (y2 + n1 - y1); x1 = x; y1 = n1; y2 = n2;
    s += (v * v + w * w) / 2; ss += (v * v + w * w) / 2; sw += n2 * n2; c++;
    const m = Math.max(Math.abs(v), Math.abs(w)); if (m > pk) pk = m;
    if (i > i0 && (v >= 0) !== (a[i - 1] >= 0)) zc++;
    if (c >= W || i === a.length - 1) { sec.push(+Math.sqrt(ss / c).toFixed(3)); ss = 0; c = 0; }
  }
  const n = Math.max(1, a.length - i0), rms = Math.sqrt(s / n);
  return { rms: +rms.toFixed(4), db: +(20 * Math.log10(rms + 1e-9)).toFixed(1), dba: +(20 * Math.log10(Math.sqrt(sw / n) + 1e-9)).toFixed(1), peak: +pk.toFixed(3), zc: Math.round(zc / (n / sr)), bad, sec };
}
// 離線算出某一區 secs 秒的音樂並回傳音量統計（不經壓縮器、總音量 1）
export async function _render(key, secs = 16) {
  const OAC = typeof window !== 'undefined' && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
  if (!OAC) return null;
  const ac = new OAC(2, Math.floor(secs * 44100), 44100), e = makeEngine(ac, true), prev = E;
  try {
    E = e;
    const z = zoneOf(e, resolve(key));
    z.out.gain.value = z.def.lvl; z.snd.gain.value = z.def.lvl; z.barT = .05;
    advance(z, 0, secs);
  } finally { E = prev; }
  return stats(await ac.startRendering(), 1);
}
// 離線算出一個音效並回傳音量統計
export async function _renderSfx(name, vol = 1, pan = 0, pitch = 1) {
  const OAC = typeof window !== 'undefined' && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
  if (!OAC || !FX[name]) return null;
  const ac = new OAC(2, Math.floor(2.5 * 44100), 44100), e = makeEngine(ac, true), prev = E;
  let len = 0;
  try { len = fireFx(e, name, vol, pan, pitch, .01); } finally { E = prev; }
  const st = stats(await ac.startRendering(), 0);
  return { rms: st.rms, peak: st.peak, zc: st.zc, bad: st.bad, len };
}
// 用離線環境模擬即時播放（走跟平常一樣的 setZone／sfx／排程／壓縮器），回傳每 0.25 秒的音量。
// steps：[[秒, 'zone'|'sfx'|'mute'|'vol', ...參數], ...]
export async function _sim(steps, secs = 10) {
  const OAC = typeof window !== 'undefined' && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
  if (!OAC) return null;
  const ac = new OAC(2, Math.floor(secs * 44100), 44100), keep = { L, curKey, muted, volume, ends: fxEnds.slice(), last: { ...fxLast } };
  const e = makeEngine(ac, false), q = steps.slice().sort((a, b) => a[0] - b[0]);
  const n0 = nerr; let errs = 0;
  e.sim = true; e.master.gain.value = muted ? 0 : volume;
  if (timer) clearInterval(timer);
  L = e; curKey = null; fxEnds.length = 0; for (const k in fxLast) delete fxLast[k];
  const run = () => {
    try {
      while (q.length && q[0][0] <= ac.currentTime + 1e-6) { const [, op, ...a] = q.shift(); if (op === 'zone') setZone(...a); else if (op === 'sfx') sfx(...a); else if (op === 'mute') setMuted(a[0]); else if (op === 'vol') setVolume(a[0]); }
      tick();
    } catch { errs++; }
  };
  try {
    run();
    for (let t = .05; t < secs - .01; t += .05) ac.suspend(t).then(() => { run(); ac.resume(); });
    const st = stats(await ac.startRendering(), 0, .25);
    return { db: st.db, dba: st.dba, peak: st.peak, bad: st.bad, errs: errs + nerr - n0, left: q.length, win: st.sec };
  } finally {
    L = keep.L; E = keep.L; curKey = keep.curKey; muted = keep.muted; volume = keep.volume; save();
    fxEnds.length = 0; fxEnds.push(...keep.ends); for (const k in fxLast) delete fxLast[k]; Object.assign(fxLast, keep.last);
    if (keep.L && timer) timer = setInterval(tick, 40);
  }
}
// 檢查樂曲定義有沒有寫錯（圖樣長度、樂器名稱）；回傳問題清單
export function _check() {
  const bad = [];
  for (const [k, d] of Object.entries(DEFS)) {
    const n = d.div * 4, chk = (p, what, ok) => { for (const s of p) { if (s.length !== n) bad.push(`${k} ${what} 長度 ${s.length}≠${n}: ${s}`); for (const c of s) if (!ok.includes(c)) bad.push(`${k} ${what} 字元 ${c}`); } };
    for (const c of d.prog) if (!CH[c[1]]) bad.push(`${k} 和弦 ${c[1]}`);
    for (const x of d.dr) { if (!DR[x[0]]) bad.push(`${k} 鼓 ${x[0]}`); chk(x[1], x[0], 'xoX?.'); }
    for (const q of d.seq) { if (!P[q.i]) bad.push(`${k} 樂器 ${q.i}`); chk(q.p, 'seq ' + q.i, '0123456789-.a?'); }
    for (const q of d.ch) { if (!P[q.i]) bad.push(`${k} 樂器 ${q.i}`); chk(q.p, 'ch ' + q.i, 'x-.'); }
    if (d.mel) { if (!P[d.mel.i]) bad.push(`${k} 樂器 ${d.mel.i}`); chk(d.mel.rh, 'mel', 'x-.'); }
  }
  for (const k of ZONES) if (!DEFS[k]) bad.push('缺 ' + k);
  return bad;
}
