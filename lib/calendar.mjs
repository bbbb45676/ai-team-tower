// 行事曆：每個部門的工作、例行工作、社群貼文、會議、行程、提醒，放在同一張月曆上，可以只看某一棟、某一個部門。
// 資料從大樓自己來：需求（tasks）、例行工作表（routines.json＋autopilot 紀錄）、發文（posts）、提醒（todos）；
// 會議和行程存在這台電腦（.tower-data/calendar.json），開始前會跳提醒。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const TW = 8 * 3600e3, DAY = 864e5;
export const twDate = at => new Date(at + TW).toISOString().slice(0, 10);
export const twTime = at => new Date(at + TW).toISOString().slice(11, 16);
export const twAt = (date, time = '00:00') => Date.parse(`${date}T${time}:00+08:00`);
const addDays = (d, n) => twDate(twAt(d) + n * DAY);
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const isTime = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ''));

// 分類：順序就是畫面上的順序（介面的顏色 --cat-1…6 照這個順序）
export const CATS = [
  { id: 'task', name: '部門工作', icon: 'kanban' },
  { id: 'routine', name: '例行工作', icon: 'clock' },
  { id: 'post', name: '社群貼文', icon: 'send' },
  { id: 'meeting', name: '會議', icon: 'video' },
  { id: 'agenda', name: '行程', icon: 'calendar' },
  { id: 'notice', name: '提醒', icon: 'bell' },
];
const STATUS = {
  planning: '規劃中', 'dept-planning': '規劃中', queued: '排隊中', review: '等你審核', approved: '已核准', running: '執行中', reporting: '回報中', summarizing: '整理中',
  done: '完成', error: '出錯', attention: '卡住', cancelled: '取消', handoff: '要你處理', skipped: '跳過', planned: '還沒到',
  draft: '草稿', scheduled: '已排程', publishing: '發布中', published: '已發布', failed: '沒發成', open: '還沒做', read: '看過了',
};
const PLAT = { threads: 'Threads', instagram: 'Instagram', facebook: 'Facebook' };
const AG = { event: '活動', deadline: '截止', milestone: '里程碑' };
const stName = s => STATUS[s] || String(s || '');
// 第二層篩選：固定的選項先列好（資料裡出現別的會自己加上去）
const FACETS = {
  task: [['status', '狀態', ['planning', 'review', 'running', 'done', 'attention'], STATUS]],
  routine: [['status', '狀態', ['planned', 'running', 'done', 'error', 'handoff'], STATUS]],
  post: [['platform', '平台', ['threads', 'instagram', 'facebook'], PLAT], ['status', '狀態', ['draft', 'scheduled', 'published', 'failed'], STATUS]],
  meeting: [['mode', '方式', ['online', 'onsite'], { online: '線上', onsite: '實體' }]],
  agenda: [['kind', '類型', ['event', 'deadline', 'milestone'], AG]],
  notice: [['kind', '類型', ['once', 'repeat'], { once: '一次', repeat: '固定提醒' }], ['read', '做完了沒', ['open', 'done'], { open: '還沒做', done: '做完了' }]],
};

export function createCalendar({ dataDir, buildings, deptsOf, tasks, posts, todos, routinesOf, apState, dueToday, emit = () => {}, alert = () => {}, log = console.log, clock = Date.now }) {
  const FILE = path.join(dataDir, 'calendar.json');
  let db = { events: [], fired: {} };
  try { db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch {}
  const save = () => { fs.mkdirSync(dataDir, { recursive: true }); const t = FILE + '.tmp'; fs.writeFileSync(t, JSON.stringify(db, null, 1)); fs.renameSync(t, FILE); };
  const bld = id => buildings.find(b => b.id === id);
  const changed = () => emit('calendar', { at: clock() });
  const deptList = b => b ? [...(b.pm ? [['pm', { name: b.pm.name || 'PM' }]] : []), ...Object.entries(deptsOf(b))].map(([id, d]) => ({ id, name: d.name })) : [];
  const deptName = (b, d) => d ? (d === 'pm' ? b?.pm?.name || 'PM' : deptsOf(b || {})[d]?.name || d) : '';

  /* ---------- 從大樓拿 ---------- */
  function fromTasks(from, to, list) {
    const out = [];
    for (const t of tasks.values()) {
      const b = bld(t.building); if (!b || !list.includes(b)) continue;
      const r = t.rounds?.at(-1); if (!r) continue;
      const depts = Object.keys(r.depts || {}), s0 = t.createdAt || r.createdAt || t.updatedAt; if (!s0) continue;
      const done = t.status === 'done' || t.status === 'cancelled', end = done ? (t.updatedAt || s0) : Math.max(clock(), t.updatedAt || s0);
      const d1 = twDate(s0), d2 = twDate(end);
      out.push({ id: 'task:' + t.id, cat: 'task', sub: t.rounds.length > 1 ? `需求・第 ${t.rounds.length} 輪` : '需求', title: t.title || String(r.text || '').slice(0, 40) || '需求', status: t.status, done, late: t.status === 'attention' || t.status === 'error',
        start: d1, end: d2, allDay: true, date: d1, endDate: d2, time: '', timeEnd: '', task: t.id, building: b.id, buildingName: b.name, depts: depts.length ? depts : ['pm'], f: { status: t.status },
        meta: { 部門: depts.length ? depts.map(d => deptName(b, d)).join('、') : (b.pm?.name || '總管') }, text: String(r.text || '').slice(0, 400) });
    }
    return out;
  }
  function fromRoutines(from, to, list) {
    const out = [], today = twDate(clock());
    for (const b of list) {
      const R = routinesOf(b); if (!R?.routines?.length) continue;
      const st = apState(b), runs = st.runs || [];
      for (const r of R.routines) {
        const on = (st.overrides && r.id in st.overrides) ? !!st.overrides[r.id] : r.enabled !== false;
        for (const tm of [r.time].flat().filter(isTime)) for (let d = from; d <= to; d = addDays(d, 1)) {
          const run = [...runs].reverse().find(x => x.routine === r.id && x.date === d);
          if (!run && (!on || d < today)) continue; // 過去沒跑的、關掉的不畫
          const wd = new Date(twAt(d) + TW).getUTCDay();
          if (!run && !dueToday(r, { date: d, wd, day: +d.slice(8) })) continue;
          const at = run?.startedAt && run.date === d ? run.startedAt : twAt(d, tm), status = run ? run.status : 'planned';
          out.push(timed({ id: `rt:${b.id}:${r.id}:${d}:${tm}`, cat: 'routine', sub: deptName(b, r.dept) || '例行工作', title: r.title || r.id, status, done: status === 'done', late: status === 'error' || status === 'handoff',
            building: b.id, buildingName: b.name, depts: [r.dept || 'pm'], f: { status }, meta: { 部門: deptName(b, r.dept), 時間: tm, ...(run?.error ? { 問題: String(run.error).slice(0, 200) } : {}) }, text: String(run?.summary || '').slice(0, 600), routine: r.id }, at, run?.endedAt && run.startedAt ? Math.max(5, Math.round((run.endedAt - run.startedAt) / 60e3)) : 30));
        }
      }
    }
    return out;
  }
  function fromPosts(list) {
    const out = [];
    for (const p of posts.list('')) {
      const b = bld(p.building); if (!b || !list.includes(b)) continue;
      const at = p.status === 'published' ? p.publishedAt : p.scheduledAt;
      const first = String(p.body || '').split(/\r?\n/).map(s => s.trim()).find(Boolean) || '';
      if (!at && !first && !(p.media || []).length) continue;
      const v = posts.get(p.id), thumb = v?.media?.find(m => m.kind === 'image');
      out.push(timed({ id: 'tp:' + p.id, cat: 'post', sub: at ? (p.dept ? deptName(b, p.dept) + '的貼文' : '貼文') : '草稿', title: p.title || first.slice(0, 40) || '（還沒寫）', status: p.status, done: p.status === 'published', late: p.status === 'failed', post: p.id, building: b.id, buildingName: b.name, depts: p.dept ? [p.dept] : [],
        thumb: thumb?.url || '', f: { platform: p.platforms, status: p.status }, meta: { 平台: p.platforms.map(k => PLAT[k] || k).join('、'), 部門: deptName(b, p.dept) }, text: first.slice(0, 160) }, at || p.updatedAt, 0));
    }
    return out;
  }
  function fromEvents(list) {
    const out = [];
    for (const e of db.events) {
      const b = bld(e.bid); if (!b || !list.includes(b)) continue;
      const base = { id: 'ev:' + e.id, cat: e.kind === 'meeting' ? 'meeting' : 'agenda', sub: e.kind === 'meeting' ? '會議' : AG[e.type] || '行程', title: e.title, status: '', ref: e.id, building: b.id, buildingName: b.name, depts: e.dept ? [e.dept] : [], dept: e.dept || '', edit: true, text: e.note || '', link: e.url || '',
        f: e.kind === 'meeting' ? { mode: e.location ? 'onsite' : 'online' } : { kind: e.type || 'event' }, meta: { 部門: deptName(b, e.dept), 地點: e.location || '', 會前提醒: e.remind?.length ? e.remind.map(m => m ? m + ' 分鐘前' : '準時').join('、') : '' } };
      out.push(e.allDay ? allDay(base, e.date, e.endDate) : timed(base, e.at, e.mins));
    }
    return out;
  }
  function fromTodos(list) {
    const out = [];
    for (const t of todos.all()) {
      const b = bld(t.bid); if (!b || !list.includes(b)) continue;
      const done = t.status === 'done', add = (at, day, k) => out.push((day ? allDay : timed)({ id: `td:${t.id}:${k}`, cat: 'notice', sub: t.repeat ? '固定提醒' : '提醒', title: t.text, text: t.note || '', status: done ? 'done' : 'open', done, late: !done && !t.repeat && at < clock(), todo: t.id, building: b.id, buildingName: b.name, depts: t.dept ? [t.dept] : [], edit: !t.repeat,
        f: { kind: t.repeat ? 'repeat' : 'once', read: done ? 'done' : 'open' }, meta: { 部門: deptName(b, t.dept) } }, day ? twDate(at) : at, 0));
      if (t.repeat) { if (t.next) add(t.next, false, 'n'); if (t.lastAt) add(t.lastAt, false, 'l'); }
      else if (t.due) add(t.due.at, t.due.day, 'd');
      else if (t.remind?.length) add(t.remind.at(-1).at, false, 'r');
    }
    return out;
  }
  function timed(it, at, mins) { const e = at + (mins || 0) * 60e3; return { ...it, start: new Date(at).toISOString(), end: new Date(e).toISOString(), allDay: false, date: twDate(at), endDate: twDate(e), time: twTime(at), timeEnd: mins ? twTime(e) : '' }; }
  const allDay = (it, d, d2) => ({ ...it, start: d, end: d2 || d, allDay: true, date: d, endDate: d2 || d, time: '', timeEnd: '' });

  const inRange = (x, from, to) => x.date <= to && (x.endDate || x.date) >= from;
  function facetsOf(list) {
    return CATS.map(c => {
      const mine = list.filter(x => x.cat === c.id);
      return { ...c, count: mine.length, facets: (FACETS[c.id] || []).map(([id, name, fixed, dict]) => {
        const n = new Map(fixed.map(k => [k, 0]));
        for (const x of mine) for (const v of [x.f?.[id]].flat()) if (v) n.set(v, (n.get(v) || 0) + 1);
        return { id, name, options: [...n].map(([k, count]) => ({ id: k, name: dict?.[k] || (id === 'status' ? stName(k) : k), count })) };
      }).filter(f => f.options.length) };
    });
  }
  function collect(from, to, b, dept) {
    const list = b ? [b] : buildings;
    let out = [...fromTasks(from, to, list), ...fromRoutines(from, to, list), ...fromPosts(list), ...fromEvents(list), ...fromTodos(list)];
    // 只看某個部門：屬於那個部門的；全棟的行程、提醒（沒指定部門）也留著
    if (dept) out = out.filter(x => !x.depts?.length || x.depts.includes(dept));
    return out.filter(x => inRange(x, from, to));
  }
  function query({ from, to, b = '', dept = '' }) {
    const B = bld(b) || (buildings.length === 1 ? buildings[0] : null), list = collect(from, to, B, B ? dept : '')
      .sort((a, c) => a.date.localeCompare(c.date) || (c.allDay - a.allDay) || String(a.start).localeCompare(String(c.start)));
    for (const x of list) x.statusName = x.cat === 'notice' ? (x.done ? '做完了' : '') : stName(x.status);
    return { from, to, b: B?.id || '', dept: B ? dept : '', today: twDate(clock()), items: list, cats: facetsOf(list), can: { write: true }, buildings: buildings.map(x => ({ id: x.id, name: x.name })), depts: deptList(B) };
  }

  /* ---------- 新增、改、刪 ---------- */
  const clean = (s, n = 200) => String(s ?? '').replace(/\r/g, '').trim().slice(0, n);
  const okDept = (b, d) => d && (d === 'pm' ? !!b.pm || true : !!deptsOf(b)[d]) ? d : '';
  function when(a) {
    if (!isDate(a.date)) throw new Error('要選日期');
    if (a.allDay) { const d2 = isDate(a.endDate) && a.endDate >= a.date ? a.endDate : a.date; return { allDay: true, date: a.date, endDate: d2 }; }
    if (!isTime(a.time)) throw new Error('要選時間');
    const at = twAt(a.date, a.time), mins = Math.min(Math.max(Math.round(+a.mins || 60), 5), 24 * 60);
    return { allDay: false, date: a.date, at, mins };
  }
  const remindOf = a => [...new Set((Array.isArray(a.remind) ? a.remind : [a.remind ?? 10]).map(Number).filter(n => n >= 0 && n <= 7 * 1440))].slice(0, 3);
  function create(a) {
    const kind = String(a.kind || ''), title = clean(a.title, 160), b = bld(a.building) || buildings[0];
    if (!b) throw new Error('還沒有大樓');
    const dept = okDept(b, String(a.dept || ''));
    if (kind === 'post') {
      const at = isDate(a.date) ? twAt(a.date, isTime(a.time) ? a.time : '20:30') : 0;
      const p = posts.create({ building: b.id, dept, title, body: clean(a.body, 20000), platforms: Array.isArray(a.platforms) && a.platforms.length ? a.platforms : ['threads'] });
      changed(); return { post: p.id, building: p.building, at: at > clock() ? at : 0 };
    }
    if (!title) throw new Error('要寫標題');
    if (kind === 'notice') {
      if (!isDate(a.date) || !isTime(a.time)) throw new Error('要選日期和時間');
      const rp = a.repeat && a.repeat !== 'none' ? { every: a.repeat === 'month' ? 'month' : 'week', days: a.repeat === 'month' ? [+a.date.slice(8)] : a.repeat === 'day' ? [1, 2, 3, 4, 5, 6, 0] : [new Date(twAt(a.date) + TW).getUTCDay()], time: a.time } : null;
      if (!rp && twAt(a.date, a.time) <= clock()) throw new Error('這個時間已經過了');
      const r = todos.add({ bid: b.id, dept, text: title, remind: rp ? undefined : [`${a.date} ${a.time}`], repeat: rp || undefined, note: clean(a.note, 400) }); if (r.error) throw new Error(r.error);
      changed(); return { ok: true, todo: r.item.id };
    }
    if (kind !== 'meeting' && kind !== 'agenda') throw new Error('不認得要新增什麼');
    const w = when(a);
    const e = { id: crypto.randomBytes(5).toString('hex'), bid: b.id, dept, kind, type: kind === 'agenda' && AG[a.type] ? a.type : '', title, note: clean(a.note, 2000), location: clean(a.location), url: /^https?:\/\//.test(a.url || '') ? clean(a.url, 500) : '', ...w, remind: remindOf(a), createdAt: clock() };
    db.events.push(e); save(); changed(); return { ok: true, id: e.id };
  }
  function update(a) {
    const [k, ref] = String(a.id || '').split(/:(.+)/);
    if (k === 'ev') {
      const e = db.events.find(x => x.id === ref); if (!e) throw new Error('找不到這一筆');
      if ('title' in a && clean(a.title, 160)) e.title = clean(a.title, 160);
      if ('note' in a) e.note = clean(a.note, 2000); if ('location' in a) e.location = clean(a.location); if ('url' in a) e.url = /^https?:\/\//.test(a.url || '') ? clean(a.url, 500) : '';
      if ('dept' in a) e.dept = okDept(bld(e.bid) || {}, String(a.dept || ''));
      if ('type' in a && e.kind === 'agenda') e.type = AG[a.type] ? a.type : '';
      if ('remind' in a) e.remind = remindOf(a);
      if ('date' in a || 'time' in a) { const w = when({ date: e.date, allDay: e.allDay, time: e.at ? twTime(e.at) : '', mins: e.mins, endDate: e.endDate, ...a }); delete e.at; delete e.mins; delete e.endDate; Object.assign(e, w); }
      save(); changed(); return { ok: true };
    }
    if (k === 'td') {
      const id = ref.split(':')[0], r = a.done ? todos.done(id) : todos.update(id, { text: a.title, note: a.note, ...(isDate(a.date) && isTime(a.time) ? { remind: [`${a.date} ${a.time}`] } : {}) });
      if (r.error) throw new Error(r.error); if (!a.done && 'dept' in a) { const t = todos.all().find(x => x.id === id); if (t) { t.dept = okDept(bld(t.bid) || {}, String(a.dept || '')) || undefined; todos.update(id, {}); } }
      changed(); return { ok: true };
    }
    throw new Error('這一筆不能在行事曆改');
  }
  function remove(a) {
    const [k, ref] = String(a.id || '').split(/:(.+)/);
    if (k === 'ev') { const n = db.events.length; db.events = db.events.filter(x => x.id !== ref); if (db.events.length === n) throw new Error('找不到這一筆'); save(); changed(); return { ok: true }; }
    if (k === 'td') { const r = todos.update(ref.split(':')[0], { remove: true }); if (r.error) throw new Error(r.error); changed(); return { ok: true }; }
    throw new Error('這一筆不能在行事曆刪');
  }

  /* ---------- 接下來的（右上角「提醒」用） ---------- */
  function upcoming({ hours = 24, b = '' } = {}) {
    const t = clock(), from = twDate(t), to = twDate(t + hours * 3600e3);
    return collect(from, to, bld(b) || null, '')
      .filter(x => !x.done && x.cat !== 'task' && !(x.cat === 'post' && x.status !== 'scheduled') && (x.allDay ? x.date >= from : Date.parse(x.end) >= t - 60e3 && Date.parse(x.start) <= t + hours * 3600e3))
      .sort((a, c) => a.date.localeCompare(c.date) || (a.allDay - c.allDay) || String(a.start).localeCompare(String(c.start)));
  }

  /* ---------- 會前提醒：會議、有時間的行程 ---------- */
  function tick(now = clock()) {
    let n = 0;
    for (const e of db.events) {
      if (e.allDay || !e.at) continue;
      for (const m of e.remind || []) {
        const fire = e.at - m * 60e3, key = `${e.id}@${e.at}-${m}`;
        if (fire <= now && now < e.at + 5 * 60e3 && now - fire < 20 * 60e3 && !db.fired[key]) {
          db.fired[key] = now; n++;
          const left = Math.round((e.at - now) / 60e3), b = bld(e.bid);
          try { alert({ key: 'cal:' + e.id, bid: e.bid, title: left > 0 ? `${left} 分鐘後：${e.title}` : `現在開始：${e.title}`, text: [`${e.kind === 'meeting' ? '會議' : '行程'}　${twTime(e.at)}–${twTime(e.at + e.mins * 60e3)}${e.dept ? '　' + deptName(b, e.dept) : ''}`, e.location ? '地點：' + e.location : '', e.note || ''].filter(Boolean).join('\n'), link: e.url || '', at: e.at }); } catch (x) { log('[行事曆] 提醒送不出去：' + x.message); }
        }
      }
    }
    for (const k of Object.keys(db.fired)) if (now - db.fired[k] > 3 * DAY) { delete db.fired[k]; n++; }
    if (n) save();
  }
  const timer = setInterval(() => { try { tick(); } catch (e) { log('[行事曆] ' + e.message); } }, 20e3); timer.unref?.();

  /* ---------- 路由 ---------- */
  const json = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  async function readBody(req) { let s = ''; for await (const c of req) { s += c; if (s.length > 1e5) throw new Error('內容太大'); } return s ? JSON.parse(s) : {}; }
  async function handle(req, res, url, ext) {
    const p = url.pathname;
    if (p !== '/api/calendar' && !p.startsWith('/api/calendar/')) return false;
    if (ext) { json(res, 403, { error: '展示模式不開放行事曆' }); return true; }
    if (req.method !== 'GET' && req.headers['x-tower'] !== '1') { json(res, 403, { error: '拒絕跨站請求' }); return true; }
    const qs = url.searchParams;
    try {
      if (p === '/api/calendar' && req.method === 'GET') {
        const d0 = twDate(clock()), from = isDate(qs.get('from')) ? qs.get('from') : d0, to = isDate(qs.get('to')) && qs.get('to') >= from ? qs.get('to') : addDays(from, 41);
        if (twAt(to) - twAt(from) > 190 * DAY) throw new Error('一次最多看半年');
        json(res, 200, query({ from, to, b: qs.get('b') || '', dept: qs.get('d') || '' })); return true;
      }
      if (p === '/api/calendar/upcoming') { json(res, 200, { items: upcoming({ hours: Math.min(+qs.get('hours') || 24, 24 * 14), b: qs.get('b') || '' }).slice(0, 60) }); return true; }
      if (req.method === 'POST') {
        const a = await readBody(req);
        if (p === '/api/calendar/create') { json(res, 200, create(a)); return true; }
        if (p === '/api/calendar/update') { json(res, 200, update(a)); return true; }
        if (p === '/api/calendar/delete') { json(res, 200, remove(a)); return true; }
      }
      json(res, 404, { error: '沒有這個功能' }); return true;
    } catch (e) { json(res, 400, { error: e.message || String(e) }); return true; }
  }
  return { handle, query, create, update, remove, upcoming, tick };
}
