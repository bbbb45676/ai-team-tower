// 電競主題的伺服器端：主題開關、房間配置、自己布置的家具、金幣、評分、績效、編輯模式加部門。存在 .tower-theme.json。
//
// 裝扮：每個人的體型、上衣、褲子、髮色、膚色（不用錢），鍵是「大樓|部門|第幾位」。
// 金幣：每棟一開始送 500；每完成一件需求就有（基本 300，部門方案一次通過每份加 60，主管評分每顆星加 60），隨時從需求紀錄算出來；
//       解鎖家具（解鎖後那一種可以無限擺）、開休閒間花掉的記在 spent。換顏色、名字不用錢。
// 績效：每個部門的每份工作（一輪一個部門）算一筆。部門裡由哪位成員主責：依需求編號輪流指定（部門是一起做的，主責只是記帳用）。
//       退貨＝方案被主管退回修改過；一次通過＝沒被退回就核准；修改次數＝方案改了幾版。
// 改進：主管的評分評語、退回方案時的意見，會整理成「過去主管的意見」加進那個部門之後的工作說明。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ITEM_UNLOCK } from '../public/theme/prices.js';

const THEMES = new Set(['classic', 'esports']);
const VIBE = new Set(['off', 'low', 'normal', 'high']);
export const PRICES = { beanbag: 80, plant: 40, bigplant: 70, sofa: 150, arcade: 300, neon: 120, rug: 60, shelf: 140, fridge: 180, trophy: 200, lamp: 70, bed: 90, pc: 250, boba: 160, table: 60, balloon: 30, board: 90 };
export const ROOM_PRICE = { lounge: 300, game: 400, sport: 400, gym: 400, meeting: 300 };
// 解鎖價：家具＝原價兩倍（解鎖後那一種隨便擺），後來加的家具照 prices.js
export const UNLOCK = { items: { ...Object.fromEntries(Object.entries(PRICES).map(([k, v]) => [k, v * 2])), ...ITEM_UNLOCK } };
const START_COINS = 500;
const FREE = { items: new Set(['plant', 'balloon']) };
const clip = (v, n = 40) => String(v ?? '').slice(0, n);
const num = (v, lo, hi) => Math.min(hi, Math.max(lo, +v || 0));
// y：掛在牆上的高度；sd：同一種東西的樣式編號；d：房間一開始就有的預設擺設（不用解鎖；收起來之後要解鎖才能再擺）
const cleanItem = x => ({ kind: clip(x.kind, 32), dx: num(x.dx, -2, 40), z: num(x.z, -5, 5), ry: num(x.ry, -7, 7), ...(x.c ? { c: clip(x.c, 9) } : {}), ...(+x.y ? { y: num(x.y, 0, 4) } : {}), ...(x.sd != null ? { sd: Math.round(num(x.sd, 0, 9999)) } : {}), ...(x.d ? { d: 1 } : {}) });
const KINDS = new Set(Object.keys(ROOM_PRICE));
const MODELS = new Set(['business_man', 'casual', 'woman_casual']), COLOR = /^#[0-9a-f]{6}$/i;
const cleanLook = l => { if (!l || typeof l !== 'object') return null; const o = {}; if (MODELS.has(l.model)) o.model = l.model; for (const k of ['top', 'pants', 'hair', 'skin']) if (COLOR.test(l[k] || '')) o[k] = l[k]; return Object.keys(o).length ? o : null; };
// 一開始就有的休閒間（不用錢）：會議室、電玩室、運動室、健身室
export const DEFAULT_EXTRA = ['meeting', 'game', 'sport', 'gym'].map(kind => ({ kind }));
const cleanRoom = x => ({ type: clip(x.type, 32).replace(/[^\w-]/g, ''), kind: KINDS.has(x.kind) ? x.kind : 'lounge', floor: Math.round(num(x.floor, 0, 12)), side: x.side === 'R' ? 'R' : 'L', w: Math.round(num(x.w, 1, 3)) });
const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const bidOfKey = k => String(k).split('|')[0];
// 沒寫人數時的預設編制（跟畫面 index.html 的一樣）
const DEFAULT_COUNT = { research: 2, design: 2, dev: 3, test: 2 };
const countOf = (b, id, d) => Math.min(6, Math.max(1, +d?.members || +b.counts?.[id] || DEFAULT_COUNT[id] || 2));
const countBy = list => list.reduce((m, x) => (m[x] = (m[x] || 0) + 1, m), {});

// 沒有自訂部門的大樓，第一次新增部門時要先把預設四部門寫進設定（顏色與介面一致）
const DEFAULT_LOOK = {
  research: { style: 'research', icon: 'book', wall: '#bcd5ee', ink: '#3d6a99' },
  design: { style: 'design', icon: 'pen', wall: '#f2c3c8', ink: '#b4545f' },
  dev: { style: 'dev', icon: 'code', wall: '#bfe3cf', ink: '#2f8a5f' },
  test: { style: 'test', icon: 'check', wall: '#f3dc9a', ink: '#a07818' },
};
// 新部門輪流用的外觀
const NEW_LOOKS = [
  { style: 'board', wall: '#cbe7ea', ink: '#2f7f86' }, { style: 'research', wall: '#e6d4f1', ink: '#8a5aa8' },
  { style: 'design', wall: '#f6d2bd', ink: '#b8643a' }, { style: 'dev', wall: '#d9d2f3', ink: '#5f55b0' }, { style: 'test', wall: '#dfe8c4', ink: '#6c8a2a' },
];

export function createTheme({ ROOT, CONFIG_FILE, CFG, DEPTS, buildings = [], tasks = new Map(), deptsOf = () => ({}), emit = () => {} }) {
  const file = process.env.TOWER_THEME_FILE ? path.resolve(process.env.TOWER_THEME_FILE) : path.join(ROOT, '.tower-theme.json');
  // rooms：每間（每塊戶外的地）的擺設，鍵是「大樓|房間」，第 2、3 組主題的鍵後面多「#2」「#3」；full：這個鍵存的是整間（含預設擺設）；slot：每間現在用第幾組
  let S = { theme: 'esports', rooms: {}, looks: {}, layout: {}, spent: {}, ratings: {}, unlocks: {}, full: {}, slot: {}, vibe: {} };
  try { S = { ...S, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch {}
  const unl = bid => (S.unlocks[bid] ||= { items: [] });
  const has = (bid, id) => FREE.items.has(id) || unl(bid).items.includes(id);
  const save = () => fs.writeFileSync(file, JSON.stringify(S, null, 1));
  const json = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
  async function readBody(req, max = 3e5) { let s = ''; for await (const c of req) { s += c; if (s.length > max) throw new Error('內容太大'); } return s ? JSON.parse(s) : {}; }
  const bld = id => buildings.find(b => b.id === id);

  /* ---------- 每份工作 ---------- */
  function deptList(b) { return Object.entries(deptsOf(b) || {}).map(([id, d]) => ({ id, name: d.name, members: countOf(b, id, d) })); }
  function jobs(bid) {
    const b = bld(bid); if (!b) return { depts: [], list: [], tasks: [] };
    const depts = deptList(b), list = [], ts = [];
    for (const t of tasks.values()) {
      if (t.building !== bid || t.auto) continue;
      ts.push(t);
      for (const r of t.rounds || []) for (const [k, d] of Object.entries(r.depts || {})) {
        if (!d.planVersion && !d.approvedAt && d.status !== 'done') continue; // 還沒交出方案
        const dp = depts.find(x => x.id === k), size = dp?.members || 2, i = hash(`${t.id}|${r.n}|${k}`) % size;
        const fb = (d.feedback || []).length, rev = Math.max(0, (d.planVersion || 1) - 1);
        list.push({ task: t.id, title: t.title, round: r.n || 1, dept: k, deptName: dp?.name || k, i, revisions: rev, returned: fb > 0 || (r.n || 1) > 1, firstPass: !!d.approvedAt && fb === 0 && (r.n || 1) === 1, done: d.status === 'done', at: d.doneAt || d.approvedAt || t.createdAt || 0, rating: S.ratings[t.id]?.stars || 0 });
      }
    }
    return { depts, list, tasks: ts };
  }
  const summarize = js => {
    const n = js.length, rated = js.filter(j => j.rating);
    return { jobs: n, done: js.filter(j => j.done).length, firstPass: n ? js.filter(j => j.firstPass).length / n : 0, returnRate: n ? js.filter(j => j.returned).length / n : 0, maxRevisions: js.reduce((m, j) => Math.max(m, j.revisions), 0), avgRevisions: n ? js.reduce((s, j) => s + j.revisions, 0) / n : 0, rating: rated.length ? rated.reduce((s, j) => s + j.rating, 0) / rated.length : 0 };
  };
  function stats(bid) {
    const { depts, list, tasks: ts } = jobs(bid), done = ts.filter(t => t.status === 'done');
    const rated = done.filter(t => S.ratings[t.id]);
    return {
      building: { ...summarize(list), tasks: ts.length, tasksDone: done.length, reworkRounds: ts.reduce((s, t) => s + Math.max(0, (t.rounds?.length || 1) - 1), 0), rating: rated.length ? rated.reduce((s, t) => s + S.ratings[t.id].stars, 0) / rated.length : 0 },
      depts: depts.map(d => ({ id: d.id, name: d.name, ...summarize(list.filter(j => j.dept === d.id)) })),
      // 成員用「部門＋第幾位」對到畫面上的人（名字由畫面那邊給）
      members: depts.flatMap(d => Array.from({ length: d.members }, (_, i) => ({ name: `${d.name} ${i + 1} 號`, dept: d.id, deptName: d.name, i, head: i === 0, ...summarize(list.filter(j => j.dept === d.id && j.i === i)) }))),
      toRate: done.filter(t => !S.ratings[t.id]).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 12).map(t => ({ id: t.id, title: t.title, doneAt: t.doneAt || 0 })),
      rated: rated.sort((a, b) => S.ratings[b.id].at - S.ratings[a.id].at).slice(0, 12).map(t => ({ id: t.id, title: t.title, ...S.ratings[t.id] })),
      wallet: wallet(bid),
    };
  }
  /* ---------- 金幣 ---------- */
  function earned(bid) {
    const { list, tasks: ts } = jobs(bid); let n = START_COINS;
    for (const t of ts) if (t.status === 'done') n += 300 + list.filter(j => j.task === t.id && j.firstPass).length * 60 + (S.ratings[t.id]?.stars || 0) * 60;
    return n;
  }
  function wallet(bid) { const e = earned(bid), s = S.spent[bid] || 0; return { earned: e, spent: s, have: e - s }; }
  function pay(bid, cost) {
    if (cost <= 0) { S.spent[bid] = (S.spent[bid] || 0) + cost; return null; }
    const w = wallet(bid); if (w.have < cost) return { error: `金幣不夠：要 ${cost}，只有 ${w.have}。完成需求就會有金幣。`, need: cost, have: w.have };
    S.spent[bid] = (S.spent[bid] || 0) + cost; return null;
  }
  const roomsCost = (a = [], b = []) => { const A = countBy(a.map(x => x.kind)), B = countBy(b.map(x => x.kind)); let c = 0; for (const k of Object.keys(B)) c += Math.max(0, (B[k] || 0) - (A[k] || 0)) * (ROOM_PRICE[k] || 300); return c; };

  /* ---------- 給部門的「過去主管的意見」 ---------- */
  function lessons(bid, dept) {
    const out = [];
    for (const t of [...tasks.values()].filter(t => t.building === bid && !t.auto).sort((a, b) => (b.doneAt || b.createdAt || 0) - (a.doneAt || a.createdAt || 0))) {
      const inT = (t.rounds || []).some(r => r.depts?.[dept]) || dept === 'pm', rt = S.ratings[t.id];
      if (inT && rt) out.push(`- 「${clip(t.title, 30)}」主管評分 ${rt.stars}/5${rt.text ? `：${clip(rt.text, 200)}` : ''}`);
      for (const r of t.rounds || []) for (const f of r.depts?.[dept]?.feedback || []) out.push(`- 「${clip(t.title, 30)}」方案被退回修改：${clip(f.text, 200)}`);
      if (out.length >= 8) break;
    }
    return out.length ? `\n\n過去主管給這個部門的評分與意見（新到舊，請記取，避免再犯；評分高的做法可以延續）：\n${out.slice(0, 8).join('\n')}` : '';
  }

  /* ---------- 編輯模式：新增部門、改部門人數（寫進大樓設定檔） ---------- */
  function editDepts(b, fn) {
    const raw = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')), rb = (raw.buildings || []).find(x => x.id === b.id);
    if (!rb) throw new Error('設定檔裡找不到這棟大樓');
    if (!Array.isArray(rb.departments)) rb.departments = Object.entries(DEPTS).map(([id, d]) => ({ id, name: d.name, role: d.role, brief: d.brief, members: countOf(rb, id), ...(DEFAULT_LOOK[id] || {}) }));
    const out = fn(rb.departments);
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(raw, null, 2) + '\n'); CFG.buildings = raw.buildings;
    b.departments = rb.departments; b.deptMap = Object.fromEntries(rb.departments.map(x => [x.id, x]));
    emit('buildings', { id: b.id, name: b.name });
    return out;
  }

  async function handle(req, res, url, ext) {
    const p = url.pathname; if (p !== '/api/theme' && !p.startsWith('/api/theme/')) return false;
    const bid = String(url.searchParams.get('b') || '');
    if (req.method === 'GET') {
      if (p === '/api/theme/stats') { json(res, 200, stats(bid)); return true; }
      json(res, 200, { ...S, spent: undefined, ratings: undefined, wallets: Object.fromEntries(buildings.map(b => [b.id, wallet(b.id)])), prices: { items: PRICES, rooms: ROOM_PRICE, unlock: UNLOCK, free: { items: [...FREE.items] } } }); return true;
    }
    if (ext) { json(res, 403, { error: '展示模式不開放' }); return true; }
    if (req.headers['x-tower'] !== '1') { json(res, 403, { error: '拒絕跨站請求' }); return true; }
    try {
      const bd = await readBody(req);
      if (p === '/api/theme/rate') {
        const t = tasks.get(String(bd.task || '')); if (!t) { json(res, 404, { error: '找不到這個需求' }); return true; }
        const stars = Math.round(num(bd.stars, 0, 5));
        if (stars) S.ratings[t.id] = { stars, text: clip(bd.text, 600).trim(), at: Date.now() }; else delete S.ratings[t.id];
        save(); emit('theme', { rated: t.id, building: t.building });
        json(res, 200, { ok: true, stats: stats(t.building) }); return true;
      }
      if (p === '/api/theme/departments/plain') { // 在編輯模式新增部門：名稱、職責、幾位成員
        const b = bld(bd.building); if (!b) { json(res, 404, { error: '找不到大樓' }); return true; }
        const name = String(bd.name || '').trim().slice(0, 12);
        if (!name) { json(res, 400, { error: '請輸入部門名稱' }); return true; }
        const id = 'd-' + crypto.randomBytes(3).toString('hex'), look = NEW_LOOKS[(b.departments?.length || 4) % NEW_LOOKS.length];
        const brief = String(bd.brief || '').trim().slice(0, 600) || `負責和「${name}」有關的工作：依 PM 的分工提出方案、核准後執行，完成後回報成果。`;
        editDepts(b, list => list.push({ id, name, role: String(bd.role || '').trim().slice(0, 12) || name.replace(/部$/, '') + '專員', icon: 'folder', members: Math.min(Math.max(Math.round(+bd.members || 2), 1), 6), ...look, brief }));
        json(res, 200, { ok: true, id }); return true;
      }
      if (p === '/api/theme/departments/size') { // 拉長／縮短部門房間：改部門人數（1～6）
        const b = bld(bd.building); if (!b) { json(res, 404, { error: '找不到大樓' }); return true; }
        const members = Math.min(Math.max(Math.round(+bd.members || 2), 1), 6);
        const ok = editDepts(b, list => { const d = list.find(x => x.id === bd.dept); if (d) d.members = members; return !!d; });
        if (!ok) { json(res, 404, { error: '找不到部門' }); return true; }
        json(res, 200, { ok: true, members }); return true;
      }
      if (p !== '/api/theme') { json(res, 404, { error: '沒有這個功能' }); return true; }
      let err = null, b = '';
      if (THEMES.has(bd.theme)) S.theme = bd.theme;
      // 解鎖家具，一次付清
      if (bd.unlock && typeof bd.unlock.building === 'string') {
        const id = clip(bd.unlock.id, 32); b = clip(bd.unlock.building, 60);
        if (bd.unlock.type !== 'items' || UNLOCK.items[id] == null) err = { error: '沒有這個東西' };
        else if (!has(b, id)) { err = pay(b, UNLOCK.items[id]); if (!err) unl(b).items.push(id); }
      }
      if (!err && typeof bd.room === 'string' && Array.isArray(bd.items)) {
        const k = clip(bd.room, 120); b = bidOfKey(k);
        const items = bd.items.slice(0, 400).map(cleanItem).filter(x => x.kind && UNLOCK.items[x.kind] != null), locked = [...new Set(items.filter(x => !x.d && !has(b, x.kind)).map(x => x.kind))];
        if (locked.length) err = { error: '還沒解鎖：' + locked.join('、') };
        else if (bd.full) { S.rooms[k] = items; S.full[k] = 1; } // 整間存（空的也存：預設擺設都收起來了）
        else if (items.length) S.rooms[k] = items; else delete S.rooms[k];
      }
      if (!err && bd.slot && typeof bd.slot.room === 'string') { // 這間現在用第幾組主題（0～2）
        const k = clip(bd.slot.room, 120), n = Math.round(num(bd.slot.n, 0, 2)); b = bidOfKey(k);
        if (n) S.slot[k] = n; else delete S.slot[k];
      }
      if (!err && typeof bd.lookKey === 'string') { // 換裝
        const k = clip(bd.lookKey, 160), l = cleanLook(bd.look); b = bidOfKey(k);
        if (l) S.looks[k] = l; else delete S.looks[k];
      }
      if (!err && bd.layout && typeof bd.layout.building === 'string') {
        const lb = clip(bd.layout.building, 60), old = S.layout[lb] || { extra: DEFAULT_EXTRA }, extra = (bd.layout.extra || []).slice(0, 20).map(cleanRoom).filter(x => x.type);
        const pos = Object.fromEntries(Object.entries(bd.layout.pos || {}).slice(0, 40).map(([k, v]) => [clip(k, 32), { floor: Math.round(num(v.floor, 0, 12)), side: v.side === 'R' ? 'R' : 'L' }]));
        b = lb; err = pay(lb, roomsCost(old.extra, extra));
        if (!err) S.layout[lb] = { extra, pos, w: Object.fromEntries(Object.entries(bd.layout.w || {}).slice(0, 40).map(([k, v]) => [clip(k, 32), Math.round(num(v, 1, 3))])) };
      }
      if (!err && bd.vibe && typeof bd.vibe.building === 'string') { // 聊天、玩樂頻率（不用錢）
        const vb = clip(bd.vibe.building, 60), cur = { ...(S.vibe[vb] || {}) }; b = vb;
        for (const k of ['chat', 'play']) if (k in bd.vibe) { if (VIBE.has(bd.vibe[k]) && bd.vibe[k] !== 'normal') cur[k] = bd.vibe[k]; else delete cur[k]; }
        if (Object.keys(cur).length) S.vibe[vb] = cur; else delete S.vibe[vb];
      }
      if (err) { json(res, err.need != null ? 402 : 400, { ...err, wallet: wallet(b) }); return true; }
      save(); emit('theme', { theme: S.theme, room: bd.room, lookKey: bd.lookKey, building: b, ...(bd.vibe ? { vibe: S.vibe[b] || {} } : {}) });
      json(res, 200, { ok: true, theme: S.theme, wallet: b ? wallet(b) : null, unlocks: b ? unl(b) : null });
    } catch (e) { json(res, 400, { error: e.message }); }
    return true;
  }
  return { handle, lessons, stats, wallet };
}
