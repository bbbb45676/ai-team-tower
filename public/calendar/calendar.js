// 行事曆畫面：後端 lib/calendar.mjs，資料一次拿一段。可以只看某一棟、某一個部門。
// 兩種用法：大樓上蓋一層（?embed=1）、單獨整頁（手機也可以）。
import { ic, esc, api, toast, ES, store, sheet, ask, openPost, openTask, closeSelf, ago, embedded } from '../shared/ui.js';
const $ = s => document.querySelector(s), qs = new URLSearchParams(location.search);
const DAY = 864e5, WD = '日一二三四五六';
const p2 = n => String(n).padStart(2, '0');
// 日期一律用台灣時間
const ymd = t => new Date(t + 288e5).toISOString().slice(0, 10), at0 = d => Date.parse(d + 'T00:00:00+08:00');
const add = (d, n) => ymd(at0(d) + n * DAY), wd = d => new Date(at0(d) + 288e5).getUTCDay(), today = () => ymd(Date.now());
const mdw = d => `${+d.slice(5, 7)} 月 ${+d.slice(8)} 日（${WD[wd(d)]}）`;

let view = qs.get('v') || store.get('cal.view', 'month'), cur = qs.get('dd') || today(), sel = cur, B = qs.get('b') ?? store.get('cal.b', ''), DP = qs.get('d') || '', D = null, openCat = '', loading = false, err = '';
// 篩選：off 是沒亮的分類；no 是第二層沒亮的（分類|面向|選項）
let F = store.get('cal.filter', { off: [], no: [] }); let off = new Set(F.off), no = new Set(F.no);
const saveF = () => store.set('cal.filter', { off: [...off], no: [...no] });
const lit = x => { if (off.has(x.cat)) return false; for (const [k, v] of Object.entries(x.f || {})) { const vs = [v].flat().filter(Boolean); if (vs.length && vs.every(o => no.has(`${x.cat}|${k}|${o}`))) return false; } return true; };
const items = () => (D?.items || []).filter(lit);
const narrow = () => innerWidth < 860;
const setNarrow = () => document.body.classList.toggle('narrow', narrow());

/* ---------- 範圍與讀取 ---------- */
function range() {
  if (view === 'week') { const a = add(cur, -wd(cur)); return [a, add(a, 6)]; }
  if (view === 'list') return [cur, add(cur, 44)];
  const first = cur.slice(0, 8) + '01', a = add(first, -wd(first)); return [a, add(a, 41)];
}
let seq = 0, cache = new Map();
async function load({ refresh = false, quiet = false } = {}) {
  const [from, to] = range(), key = `${from}|${to}|${B}|${DP}`, n = ++seq;
  if (cache.has(key) && !refresh) { D = cache.get(key); render(); } else if (!quiet) { loading = true; D ? renderSync() : render(); }
  try { const d = await api(`/api/calendar?from=${from}&to=${to}&b=${encodeURIComponent(B)}&d=${encodeURIComponent(DP)}`); cache.set(key, d); if (cache.size > 14) cache.delete(cache.keys().next().value); if (n !== seq) return; D = d; err = ''; }
  catch (e) { if (n !== seq) return; err = e.message; }
  loading = false; render();
}
// 大樓說「有變」才重新拿；畫面開著時每 5 分鐘看一次
let again = null; const soon = (ms = 400) => { clearTimeout(again); again = setTimeout(() => { if (!document.hidden) { const [a, b] = range(), k = `${a}|${b}|${B}|${DP}`; for (const x of cache.keys()) if (x !== k) cache.delete(x); load({ quiet: true }); } else stale = true; }, ms); };
let stale = false;
for (const t of ['calendar', 'posts', 'remind']) ES.addEventListener(t, () => soon());
ES.addEventListener('task', () => soon(3000)); ES.addEventListener('autopilot', () => soon(3000));
setInterval(() => { if (!document.hidden) load({ quiet: true }); }, 5 * 60e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden && stale) { stale = false; load({ quiet: true }); } });

/* ---------- 畫 ---------- */
function render() { setNarrow(); document.body.classList.remove('v-month', 'v-week', 'v-list'); document.body.classList.add('v-' + view); renderTop(); renderCats(); ({ month: renderMonth, week: renderWeek, list: renderList })[view](); renderSide(); }
function renderTop() {
  const [a, b] = range(); $('#title').textContent = view === 'month' ? `${+cur.slice(0, 4)} 年 ${+cur.slice(5, 7)} 月` : view === 'week' ? `${+a.slice(5, 7)}/${+a.slice(8)} – ${+b.slice(5, 7)}/${+b.slice(8)}` : `${+cur.slice(5, 7)}/${+cur.slice(8)} 起`;
  for (const x of document.querySelectorAll('#views button')) x.classList.toggle('on', x.dataset.v === view);
  $('#bAdd').innerHTML = ic('plus', 17) + (narrow() ? '' : '<span>新增</span>'); $('#bAdd').setAttribute('aria-label', '新增'); $('#bAdd').hidden = D ? !D.can.write : false;
  if (D) { const s = $('#bsel'), h = (D.buildings.length > 1 ? '<option value="">全部大樓</option>' : '') + D.buildings.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join(''); if (s._h !== h) { s.innerHTML = h; s._h = h; } s.value = D.b; s.hidden = D.buildings.length < 2;
    const ds = $('#dsel'), dh = '<option value="">全部部門</option>' + D.depts.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join(''); if (ds._h !== dh) { ds.innerHTML = dh; ds._h = dh; } ds.value = D.dept; ds.hidden = !D.depts.length; }
  renderSync();
}
function renderSync() { const el = $('#sync'); el.className = err ? 'bad' : loading ? 'busy' : ''; el.innerHTML = err ? `<span title="${esc(err)}">讀不到</span>` : loading && !D ? '<span>讀取中</span>' : ''; }
function facetState(c) { const all = c.facets.flatMap(f => f.options.map(o => `${c.id}|${f.id}|${o.id}`)); return all.some(k => no.has(k)); }
function renderCats() {
  if (!D) return; const el = $('#cats'), keep = el.scrollLeft;
  el.innerHTML = `<div class="hd"><span>亮的才顯示</span><span><button data-all="1">全亮</button><button data-all="0">全關</button></span></div>` + D.cats.map(c => `<div class="cat${off.has(c.id) ? '' : ' on'}${openCat === c.id ? ' open' : ''}${facetState(c) ? ' part' : ''}" data-cat="${c.id}"><button class="tg" data-tg="${c.id}" aria-pressed="${!off.has(c.id)}" title="點一下開或關；連點兩下只看這一類"><span class="mk">${ic(c.icon, 15)}</span><span>${c.name}</span><span class="n">${c.count || ''}</span></button><button class="ar" data-ar="${c.id}" aria-label="${c.name}的細項" aria-expanded="${openCat === c.id}" title="細項">${ic('right', 15)}</button></div>${openCat === c.id && !narrow() ? `<div class="sub" data-cat="${c.id}">${facets(c)}</div>` : ''}`).join('');
  el.scrollLeft = keep;
}
const facets = c => c.facets.map(f => `<div class="fac"><h4>${esc(f.name)}<button data-fall="${c.id}|${f.id}">${f.options.some(o => no.has(`${c.id}|${f.id}|${o.id}`)) ? '全亮' : '全關'}</button></h4><div class="opts">${f.options.map(o => { const k = `${c.id}|${f.id}|${o.id}`; return `<button class="opt${no.has(k) ? '' : ' on'}" data-opt="${esc(k)}" aria-pressed="${!no.has(k)}">${esc(o.name)}${o.count ? `<small>${o.count}</small>` : ''}</button>`; }).join('')}</div></div>`).join('') || '<p class="muted small">這一類沒有細項</p>';
// 分類裡的通知一天好幾則：月曆上合成一條
function merged(list) {
  const out = [], by = new Map();
  for (const x of list) { if (x.cat !== 'notice' || x.todo) { out.push(x); continue; } const g = by.get(x.date); if (g) g.push(x); else by.set(x.date, [x]); }
  for (const [d, g] of by) out.push(g.length === 1 ? g[0] : { id: 'grp:' + d, cat: 'notice', title: `通知 ${g.length} 則`, date: d, endDate: d, allDay: false, time: '', start: d + 'T99', day: d, done: g.every(x => x.done) });
  return out;
}
const cls = x => `ev${x.allDay ? '' : ' t'}${x.done ? ' done' : ''}${x.late ? ' late' : ''}`;
function renderMonth() {
  const [from] = range(), m = cur.slice(0, 7), list = merged(items()), T = today(), small = narrow();
  let h = `<div class="wd">${[...WD].map(x => `<span>${x}</span>`).join('')}</div><div class="month">`;
  for (let w = 0; w < 6; w++) {
    const a = add(from, w * 7), z = add(a, 6); if (w === 5 && a.slice(0, 7) !== m) break; // 最後一週整排都是下個月就不畫
    const wk = list.filter(x => x.date <= z && (x.endDate || x.date) >= a).map(x => { const s = Math.max(0, Math.round((at0(x.date) - at0(a)) / DAY)), e = Math.min(6, Math.round((at0(x.endDate || x.date) - at0(a)) / DAY)); return { x, s, e, n: e - s + 1 }; }).sort((p, q) => (q.n > 1) - (p.n > 1) || q.n - p.n || p.s - q.s || String(p.x.start).localeCompare(String(q.x.start)));
    const lanes = []; for (const o of wk) { let l = lanes.findIndex(r => r.every(([s, e]) => o.e < s || o.s > e)); if (l < 0) { l = lanes.length; lanes.push([]); } lanes[l].push([o.s, o.e]); o.l = l; }
    h += `<div class="week" data-w="${w}">`;
    for (let i = 0; i < 7; i++) {
      const d = add(a, i), n = wk.filter(o => o.s <= i && o.e >= i), cats = [...new Set(n.map(o => o.x.cat))].slice(0, 4);
      h += `<button class="day${d.slice(0, 7) !== m ? ' off' : ''}${d === T ? ' today' : ''}${d === sel ? ' sel' : ''}" data-day="${d}" aria-label="${mdw(d)}，${n.length} 件"><span class="dn">${+d.slice(8)}</span>${small ? `<span class="dots">${cats.map(c => `<i data-cat="${c}"></i>`).join('')}</span>` : `<span class="more" data-n="${n.length}"></span>`}</button>`;
    }
    if (!small) h += `<div class="bars">${wk.map(o => `<button class="${cls(o.x)}${at0(o.x.date) < at0(a) ? ' cl' : ''}${at0(o.x.endDate || o.x.date) > at0(z) ? ' cr' : ''}" data-l="${o.l}" data-s="${o.s}" data-e="${o.e}" style="grid-column:${o.s + 1}/${o.e + 2};grid-row:${o.l + 1}" data-cat="${o.x.cat}" data-id="${esc(o.x.id)}" title="${esc(tip(o.x))}">${o.x.time ? `<time>${o.x.time}</time>` : ''}<span>${esc(o.x.title)}</span></button>`).join('')}</div>`;
    h += '</div>';
  }
  $('#main').innerHTML = h + '</div>'; if (!small) fit();
}
// 一格放不下的收起來，右上角寫還有幾件
function fit() {
  for (const w of document.querySelectorAll('.week')) {
    const max = Math.max(1, Math.floor((w.clientHeight - 28) / 22)), hid = Array(7).fill(0);
    for (const e of w.querySelectorAll('.bars .ev')) { const hide = +e.dataset.l >= max; e.hidden = hide; if (hide) for (let i = +e.dataset.s; i <= +e.dataset.e; i++) hid[i]++; }
    w.querySelectorAll('.more').forEach((m, i) => { m.textContent = hid[i] ? `還有 ${hid[i]}` : ''; });
  }
}
const tip = x => `${x.time ? x.time + (x.timeEnd ? '–' + x.timeEnd : '') + ' ' : ''}${x.title}${x.sub ? '\n' + x.sub : ''}${x.statusName ? '・' + x.statusName : ''}${x.late ? '・逾期' : ''}`;
function renderWeek() {
  const [a] = range(), T = today(), list = items(), px = 48;
  let h = '<span class="h" style="grid-row:1;grid-column:1"></span>', ad = '<span class="lb" style="grid-row:2;grid-column:1">整天</span>', cols = `<div class="hrs" style="grid-row:3;grid-column:1">${Array.from({ length: 23 }, (_, i) => `<span style="top:${(i + 1) * px}px">${p2(i + 1)}</span>`).join('')}</div>`;
  for (let i = 0; i < 7; i++) {
    const d = add(a, i), on = list.filter(x => x.date <= d && (x.endDate || x.date) >= d), tm = on.filter(x => !x.allDay && x.date === d && x.cat !== 'notice' || (x.todo && !x.allDay && x.date === d)), all = on.filter(x => x.allDay), nt = on.filter(x => x.cat === 'notice' && !x.todo && x.date === d);
    h += `<button class="h${d === T ? ' today' : ''}" style="grid-row:1;grid-column:${i + 2}" data-day="${d}">週${WD[wd(d)]}<b>${+d.slice(8)}</b></button>`;
    ad += `<div class="ad" style="grid-row:2;grid-column:${i + 2}">${nt.length ? `<button class="ev" data-cat="notice" data-id="grp:${d}"><span>通知 ${nt.length}</span></button>` : ''}${all.map(x => `<button class="${cls(x)}" data-cat="${x.cat}" data-id="${esc(x.id)}" title="${esc(tip(x))}"><span>${esc(x.title)}</span></button>`).join('')}</div>`;
    // 同時段的並排
    const bl = tm.map(x => { const s = (Date.parse(x.start) - at0(d)) / 60e3; return { x, s, e: Math.max(s + 25, (Date.parse(x.end) - at0(d)) / 60e3) }; }).sort((p, q) => p.s - q.s); let grp = [], end = -1; const flush = () => { const c = []; for (const o of grp) { let l = c.findIndex(e => e <= o.s); if (l < 0) l = c.push(0) - 1; c[l] = o.e; o.l = l; } for (const o of grp) o.n = c.length; grp = []; };
    for (const o of bl) { if (o.s >= end) flush(), end = -1; grp.push(o); end = Math.max(end, o.e); } flush();
    cols += `<div class="col" style="grid-row:3;grid-column:${i + 2}" data-col="${d}">${bl.map(o => `<button class="${cls(o.x)}${Math.max(20, Math.min(1440, o.e) - o.s) / 60 * px < 36 ? " sh" : ""}" data-cat="${o.x.cat}" data-id="${esc(o.x.id)}" title="${esc(tip(o.x))}" style="top:${o.s / 60 * px}px;height:${Math.max(20, Math.min(1440, o.e) - o.s) / 60 * px - 2}px;left:${o.l / o.n * 100}%;width:calc(${100 / o.n}% - 2px)"><time>${o.x.time}</time><span>${esc(o.x.title)}</span></button>`).join('')}${d === T ? `<i class="now" style="top:${(Date.now() - at0(d)) / 36e5 * px}px"></i>` : ''}</div>`;
  }
  const old = $('.wk')?.scrollTop; $('#main').innerHTML = `<div class="wk">${h}${ad}${cols}</div>`; const w = $('.wk'); w.scrollTop = old ?? Math.max(0, 8 * px - 10);
}
const row = x => `<button class="it${x.done ? ' done' : ''}" data-cat="${x.cat}" data-id="${esc(x.id)}">${x.thumb ? `<img class="mk" src="${esc(x.thumb)}" alt="" loading="lazy">` : `<span class="mk">${ic(D.cats.find(c => c.id === x.cat)?.icon, 15)}</span>`}<span class="bd"><b>${esc(x.title)}</b><span class="m"><span class="tm">${x.allDay ? (x.endDate !== x.date ? `${+x.date.slice(5, 7)}/${+x.date.slice(8)}–${+x.endDate.slice(5, 7)}/${+x.endDate.slice(8)}` : '整天') : x.time + (x.timeEnd ? '–' + x.timeEnd : '')}</span><span>${esc(x.sub)}</span>${x.statusName ? `<span>${esc(x.statusName)}</span>` : ''}${x.late ? '<span class="tag bad">逾期</span>' : ''}${x.buildingName && !B ? `<span>${esc(x.buildingName)}</span>` : ''}${x.meta?.部門 && !DP ? `<span>${esc(x.meta.部門)}</span>` : ''}</span></span></button>`;
function renderList() {
  const [from, to] = range(), T = today(), by = new Map();
  for (const x of items()) { const d = x.date < from ? from : x.date; if (d > to) continue; if (!by.has(d)) by.set(d, []); by.get(d).push(x); }
  const ds = [...by.keys()].sort(); $('#main').innerHTML = `<div class="lst">${ds.map(d => `<h3 class="${d === T ? 'today' : ''}">${mdw(d)}${d === T ? '・今天' : ''}</h3>${by.get(d).map(row).join('')}`).join('') || none()}</div>`;
}
const none = d => `<div class="none">${!D ? (err ? esc(err) : '讀取中…') : off.size === D.cats.length ? '分類都關著，點上面的分類打開' : '沒有東西'}${d && D?.can.write ? `<br><button class="pri" data-new="${d}">${ic('plus', 15)}新增</button>` : ''}</div>`;
function renderSide() {
  if (narrow() && view !== 'month') return; const l = items().filter(x => x.date <= sel && (x.endDate || x.date) >= sel);
  $('#side').innerHTML = `<h3>${mdw(sel)}<span class="muted small">${l.length ? l.length + ' 件' : ''}</span></h3>${l.sort((a, b) => (a.cat === 'notice' && !a.todo) - (b.cat === 'notice' && !b.todo) || a.done - b.done || (b.allDay === a.allDay ? String(a.time).localeCompare(b.time) : a.allDay - b.allDay)).map(row).join('') || none(sel)}`;
}

/* ---------- 一筆 ---------- */
async function openItem(id) {
  if (id.startsWith('grp:')) { sel = id.slice(4); cur = sel; if (view === 'list' || (narrow() && view === 'week')) { view = 'month'; return load(); } return render(); }
  const x = D.items.find(i => i.id === id); if (!x) return;
  if (x.post) return openPost(x.post, x.building);
  detail(x);
}
function detail(x) {
  const c = D.cats.find(v => v.id === x.cat), when = x.allDay ? (x.endDate !== x.date ? `${mdw(x.date)}到 ${mdw(x.endDate)}` : mdw(x.date) + ' 整天') : `${mdw(x.date)} ${x.time}${x.timeEnd ? '–' + x.timeEnd : ''}`;
  const mt = Object.entries(x.meta || {}).filter(([k, v]) => v && k !== '說明');
  const s = sheet(`<div class="dt" data-cat="${x.cat}"><div class="k"><span class="mk">${ic(c.icon, 15)}</span><span>${esc(x.sub || c.name)}</span>${x.statusName ? `<span class="tag ${x.done ? 'ok' : ''}">${esc(x.statusName)}</span>` : ''}${x.late ? '<span class="tag bad">逾期</span>' : ''}<span class="grow"></span><button class="ib" data-close aria-label="關掉">${ic('x', 18)}</button></div><h2>${esc(x.title)}</h2><div class="muted">${when}</div>${mt.length ? `<dl>${mt.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}${x.text || x.meta?.說明 ? `<div class="tx">${esc(x.text || x.meta.說明)}</div>` : ''}<div class="btns">${x.edit && D.can.write ? `<button class="ghost" data-del>${x.todo ? '刪掉' : '刪除'}</button><button class="ghost" data-edit>改</button>` : ''}${x.todo && !x.done && D.can.write ? `<button class="pri" data-done>做完了</button>` : ''}${x.task ? '<button class="pri" data-task>看這件需求</button>' : ''}${x.link ? `<a class="pri" style="padding:7px 14px;border-radius:9px;text-decoration:none" href="${esc(x.link)}" target="_blank" rel="noopener">打開連結</a>` : ''}</div></div>`);
  const on = (q, f) => { const b = s.el.querySelector(q); if (b) b.onclick = f; };
  on('[data-del]', async () => { if (!await ask(`刪掉「${x.title}」？`, '刪掉', true)) return; try { await api('/api/calendar/delete', { id: x.id }); s.close(); toast('刪掉了'); load({ quiet: true }); } catch (e) { toast(e.message); } });
  on('[data-done]', async () => { try { await api('/api/calendar/update', { id: x.id, done: true }); s.close(); toast('記成做完了'); load({ quiet: true }); } catch (e) { toast(e.message); } });
  on('[data-edit]', () => { s.close(); form(x.todo ? 'notice' : x.cat === 'meeting' ? 'meeting' : 'agenda', x.date, x); });
  on('[data-task]', () => { s.close(); openTask(x.task, x.building); });
}
/* ---------- 新增、改 ---------- */
const KINDS = [['post', '發文', 'send', '部門要發的貼文，排好時間'], ['meeting', '會議', 'video', '線上或實體'], ['agenda', '行程', 'calendar', '活動、截止、里程碑'], ['notice', '提醒', 'bell', '時間到提醒我']];
function newItem(date = sel) {
  loadDepts();
  const s = sheet(`<div class="form"><h2>新增<span class="muted small">${mdw(date)}</span><span class="grow"></span><button class="ib" data-close aria-label="關掉">${ic('x', 18)}</button></h2><div class="kinds">${KINDS.map(([id, n, i, t]) => `<button data-k="${id}" data-cat="${id}"><span class="mk">${ic(i, 18)}</span><span>${n}<small>${t}</small></span></button>`).join('')}</div></div>`);
  s.el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { s.close(); form(b.dataset.k, date); });
}
let DEPTS = {}; const deptsFor = b => DEPTS[b] || (b === D?.b ? D.depts : []);
async function loadDepts() { for (const x of D?.buildings || []) if (!DEPTS[x.id] && x.id !== D.b) try { DEPTS[x.id] = (await api(`/api/calendar?b=${encodeURIComponent(x.id)}&from=${today()}&to=${today()}`)).depts; } catch {} }
const nextHour = d => { if (d !== today()) return '10:00'; const t = new Date(Date.now() + 288e5); return p2(Math.min(23, t.getUTCHours() + 1)) + ':00'; };
function form(kind, date, old) {
  const st = { target: 'tower', mode: 'online', plats: ['threads'], all: old?.allDay || false };
  const K = KINDS.find(k => k[0] === kind), blds = D.buildings, defB = D.b || (kind === 'post' ? store.get('cal.postB', blds[0]?.id) : blds[0]?.id), defD = old ? (old.dept || old.depts?.[0] || '') : DP;
  const seg = (name, opts, v) => `<div class="seg" data-seg="${name}">${opts.map(([id, t]) => `<button type="button" data-o="${id}" class="${v === id ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  const sel0 = (n, list, v) => `<select name="${n}">${list.map(([id, t]) => `<option value="${esc(id)}"${String(v) === String(id) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const f = `<form class="form" data-cat="${kind}"><h2>${ic(K[2], 18)}${old ? '改' : '新增'}${K[1]}<span class="grow"></span><button type="button" class="ib" data-close aria-label="關掉">${ic('x', 18)}</button></h2>
  ${kind !== 'post' ? `<label>${kind === 'notice' ? '要提醒什麼' : '標題'}<input name="title" maxlength="160" required value="${esc(old?.title || '')}" autocomplete="off"></label>` : `<label>這篇的名字（給你自己看，可以不填）<input name="title" maxlength="80" autocomplete="off"></label>`}
  <div class="two"><label>日期<input type="date" name="date" required value="${old?.date || date}"></label><label data-notall>時間<input type="time" name="time" required value="${old?.time || (kind === 'post' ? '20:30' : nextHour(date))}"></label></div>
  ${kind === 'agenda' ? `<div class="two"><label class="ck"><input type="checkbox" name="allDay"${st.all ? ' checked' : ''}>整天</label><label data-all>到哪一天<input type="date" name="endDate" value="${old?.endDate || date}"></label></div>` : ''}
  ${kind === 'meeting' || kind === 'agenda' ? `<label data-notall>多久${sel0('mins', [[30, '30 分鐘'], [60, '1 小時'], [90, '1.5 小時'], [120, '2 小時'], [180, '3 小時'], [240, '4 小時'], [480, '8 小時']], old && !old.allDay ? Math.round((Date.parse(old.end) - Date.parse(old.start)) / 60e3) : 60)}</label>` : ''}
  ${kind === 'meeting' ? `${old ? '' : `<label>方式${seg('mode', [['online', '線上'], ['onsite', '實體']], 'online')}</label>`}<label data-on="online">會議連結（Meet、Zoom、Teams）<input name="url" type="url" inputmode="url" placeholder="https://" value="${esc(old?.link || '')}"></label><label data-on="onsite" hidden>地點<input name="location" value="${esc(old?.meta?.地點 || '')}"></label>` : ''}
  ${kind === 'agenda' ? `<label>類型${sel0('type', [['event', '活動'], ['deadline', '截止'], ['milestone', '里程碑']], old?.f?.kind || 'event')}</label>` : ''}
  ${kind === 'notice' && !old ? `<label>重複${sel0('repeat', [['none', '不重複'], ['day', '每天'], ['week', '每週'], ['month', '每月']], 'none')}</label>` : ''}
  ${kind === 'post' ? `<label>平台${`<div class="opts">${[['threads', 'Threads'], ['instagram', 'Instagram'], ['facebook', 'Facebook']].map(([id, t]) => `<button type="button" class="opt${st.plats.includes(id) ? ' on' : ''}" data-plat="${id}">${t}</button>`).join('')}</div>`}</label>` : ''}
  ${!old && blds.length > 1 ? `<label>${kind === 'post' ? '用哪一棟發' : '算在哪一棟'}${sel0('building', blds.map(x => [x.id, x.name]), defB)}</label>` : `<input type="hidden" name="building" value="${esc(old?.building || defB || '')}">`}
  <label>哪個部門的${sel0('dept', [['', kind === 'post' ? '不指定' : '整棟（不分部門）'], ...deptsFor(old?.building || defB).map(d => [d.id, d.name])], defD)}</label>
  ${kind !== 'post' ? `<label>備註<textarea name="note" rows="2">${esc(old?.text || old?.meta?.說明 || '')}</textarea></label>` : ''}
  ${kind === 'meeting' || kind === 'agenda' ? `<label data-notall>提前提醒${sel0('remind', [[-1, '不提醒'], [0, '準時'], [5, '5 分鐘前'], [10, '10 分鐘前'], [30, '30 分鐘前'], [60, '1 小時前'], [1440, '1 天前']], 10)}</label>` : ''}
  <p class="err" hidden></p><div class="btns"><button type="button" class="ghost" data-close>取消</button><button class="pri">${kind === 'post' ? '開始寫' : old ? '存起來' : '新增'}</button></div></form>`;
  const s = sheet(f), el = s.el.querySelector('form'), q = x => el.querySelector(x);
  const sync = () => { for (const n of el.querySelectorAll('[data-on]')) n.hidden = n.dataset.on !== st.mode && !old; const all = !!q('[name=allDay]')?.checked; for (const n of el.querySelectorAll('[data-notall]')) if (all) n.hidden = true; else n.hidden = false; const z = q('[data-all]'); if (z) z.hidden = !all; const tm = q('[name=time]'); tm.required = !all; };
  sync(); el.addEventListener('change', e => { if (e.target.name === 'building') { const ds = q('[name=dept]'); ds.innerHTML = [['', kind === 'post' ? '不指定' : '整棟（不分部門）'], ...deptsFor(e.target.value).map(d => [d.id, d.name])].map(([id, t]) => `<option value="${esc(id)}">${esc(t)}</option>`).join(''); } sync(); });
  el.addEventListener('click', e => { const o = e.target.closest('[data-seg] [data-o]'); if (o) { const g = o.parentElement; g.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === o)); st[g.dataset.seg] = o.dataset.o; sync(); } const pl = e.target.closest('[data-plat]'); if (pl) { const id = pl.dataset.plat; st.plats = st.plats.includes(id) ? (st.plats.length > 1 ? st.plats.filter(x => x !== id) : st.plats) : [...st.plats, id]; el.querySelectorAll('[data-plat]').forEach(b => b.classList.toggle('on', st.plats.includes(b.dataset.plat))); } });
  el.addEventListener('submit', async e => {
    e.preventDefault(); const a = Object.fromEntries(new FormData(el)), btn = q('.btns .pri'); a.allDay = !!q('[name=allDay]')?.checked; a.mins = +a.mins || 60; a.remind = +a.remind < 0 ? [] : [+(a.remind ?? 10)];
    btn.disabled = true; q('.err').hidden = true;
    try {
      if (old) { if (old.todo) await api('/api/calendar/update', { id: old.id, title: a.title, note: a.note, date: a.date, time: a.time, dept: a.dept }); else await api('/api/calendar/update', { id: old.id, ...a }); toast('存好了'); }
      else {
        const r = await api('/api/calendar/create', { ...a, kind, mode: st.mode, platforms: st.plats });
        s.close(); sel = a.date; if (view === 'month') cur = a.date;
        if (kind === 'post') { store.set('cal.postB', a.building); await openPost(r.post, r.building, r.at || ''); load({ quiet: true }); return; }
        toast('新增好了');
      }
      s.close(); load({ quiet: true });
    } catch (x) { q('.err').textContent = x.message; q('.err').hidden = false; btn.disabled = false; }
  });
  if (!('ontouchstart' in window)) q('input[name=title]').focus();
}

/* ---------- 操作 ---------- */
function move(n) { if (view === 'month') { const [y, m] = cur.split('-').map(Number), k = y * 12 + m - 1 + n; cur = `${Math.floor(k / 12)}-${p2(k % 12 + 1)}-01`; sel = cur.slice(0, 7) === today().slice(0, 7) ? today() : cur; } else { cur = add(cur, n * (view === 'week' ? 7 : 30)); sel = cur; } load(); }
function pickMonth() {
  const y0 = +cur.slice(0, 4); const s = sheet(`<div class="form"><h2><button class="ib" data-y="-1" aria-label="前一年">${ic('left')}</button><span id="yy">${y0}</span> 年<button class="ib" data-y="1" aria-label="後一年">${ic('right')}</button><span class="grow"></span><button class="ib" data-close aria-label="關掉">${ic('x', 18)}</button></h2><div class="kinds" style="grid-template-columns:repeat(4,1fr)">${Array.from({ length: 12 }, (_, i) => `<button data-m="${i + 1}" style="justify-content:center">${i + 1} 月</button>`).join('')}</div></div>`, { cls: 'small' }); let y = y0;
  s.el.addEventListener('click', e => { const a = e.target.closest('[data-y]'); if (a) { y += +a.dataset.y; s.el.querySelector('#yy').textContent = y; } const m = e.target.closest('[data-m]'); if (m) { cur = `${y}-${p2(m.dataset.m)}-01`; sel = cur.slice(0, 7) === today().slice(0, 7) ? today() : cur; s.close(); load(); } });
}
function catSheet(id) {
  const body = () => { const c = D.cats.find(x => x.id === id); return `<div class="form"><h2><span data-cat="${id}" style="color:var(--c)">${ic(c.icon, 18)}</span>${c.name}<span class="grow"></span><button class="ghost" data-tg="${id}">${off.has(id) ? '沒亮（點一下打開）' : '亮著'}</button><button class="ib" data-close aria-label="關掉">${ic('x', 18)}</button></h2><div data-cat="${id}">${facets(c)}</div></div>`; };
  const s = sheet(body()); s.el.addEventListener('click', e => { if (handleFilter(e)) s.el.querySelector('.sbox').innerHTML = body(); });
}
let tapT = 0, tapId = '';
function handleFilter(e) {
  const t = e.target.closest('[data-tg]'); if (t) { const id = t.dataset.tg; if (tapId === id && Date.now() - tapT < 320) { off = new Set(D.cats.map(c => c.id).filter(c => c !== id)); tapT = 0; } else { if (off.has(id)) off.delete(id); else off.add(id); tapId = id; tapT = Date.now(); } saveF(); render(); return true; }
  const o = e.target.closest('[data-opt]'); if (o) { const k = o.dataset.opt; if (no.has(k)) { no.delete(k); off.delete(k.split('|')[0]); } else no.add(k); saveF(); render(); return true; }
  const fa = e.target.closest('[data-fall]'); if (fa) { const [c, f] = fa.dataset.fall.split('|'), opts = D.cats.find(x => x.id === c).facets.find(x => x.id === f).options.map(x => `${c}|${f}|${x.id}`), any = opts.some(k => no.has(k)); for (const k of opts) if (any) no.delete(k); else no.add(k); saveF(); render(); return true; }
  const al = e.target.closest('[data-all]'); if (al && al.tagName === 'BUTTON') { off = al.dataset.all === '1' ? new Set() : new Set(D.cats.map(c => c.id)); if (al.dataset.all === '1') no = new Set(); saveF(); render(); return true; }
  return false;
}
document.addEventListener('click', e => {
  if (e.target.closest('.sheet, .postpop')) return; const t = e.target;
  if (t.closest('#bPrev')) return move(-1); if (t.closest('#bNext')) return move(1); if (t.closest('#bToday')) { cur = sel = today(); return load(); } if (t.closest('#title')) return pickMonth();
  if (t.closest('#bAdd')) return newItem(); if (t.closest('#bRef')) return load({ refresh: true }); if (t.closest('#bClose')) return closeSelf('calendar');
  const v = t.closest('[data-v]'); if (v) { view = v.dataset.v; store.set('cal.view', view); if (view === 'list') cur = sel < today() ? sel : today(); return load(); }
  const ar = t.closest('[data-ar]'); if (ar) { if (narrow()) return catSheet(ar.dataset.ar); openCat = openCat === ar.dataset.ar ? '' : ar.dataset.ar; return renderCats(); }
  const n = t.closest('[data-new]'); if (n) return newItem(n.dataset.new);
  const i = t.closest('[data-id]'); if (i) return openItem(i.dataset.id);
  if (t.closest('#cats')) return void handleFilter(e);
  const col = t.closest('[data-col]'); if (col) { sel = col.dataset.col; return newItem(sel); }
  const d = t.closest('[data-day]'); if (d) { sel = d.dataset.day; if (view === 'week') { if (narrow()) { view = 'month'; cur = sel; return load(); } cur = sel; return renderSide(); } document.querySelectorAll('.day.sel').forEach(x => x.classList.remove('sel')); d.classList.add('sel'); if (sel.slice(0, 7) !== cur.slice(0, 7) && narrow()) { cur = sel; return load(); } return renderSide(); }
});
document.addEventListener('dblclick', e => { const d = e.target.closest('[data-day]'); if (d && !narrow() && view === 'month') newItem(d.dataset.day); });
addEventListener('keydown', e => { if (e.target.matches('input,textarea,select') || document.querySelector('.sheet, .postpop')) return; if (e.key === 'ArrowLeft') move(-1); else if (e.key === 'ArrowRight') move(1); else if (e.key === 't') { cur = sel = today(); load(); } else if (e.key === 'n') newItem(); else if (e.key === 'Escape') closeSelf('calendar'); });
// 手機、窄的時候：月曆左右滑換月
let tx = 0, ty = 0; $('#main').addEventListener('touchstart', e => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true }); $('#main').addEventListener('touchend', e => { const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty; if (narrow() && view !== 'list' && Math.abs(dx) > 60 && Math.abs(dy) < 40) move(dx > 0 ? -1 : 1); }, { passive: true });
$('#bsel').onchange = e => { B = e.target.value; DP = ''; store.set('cal.b', B); load(); };
$('#dsel').onchange = e => { DP = e.target.value; load(); };
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (D) render(); }, 120); });
$('#bPrev').innerHTML = ic('left'); $('#bNext').innerHTML = ic('right'); $('#bClose').innerHTML = ic('x'); if (!embedded) $('#bClose').hidden = true;
$('#views').insertAdjacentHTML('beforebegin', '<i class="br"></i>');
if (qs.get('new') || qs.get('id')) addEventListener('cal-ready', () => { const n = qs.get('new'); if (n === 'menu') newItem(); else if (n) form(n, sel); else openItem(qs.get('id')); }, { once: true });
setNarrow(); renderTop(); load().then(() => dispatchEvent(new Event('cal-ready')));
setInterval(renderSync, 60e3);
