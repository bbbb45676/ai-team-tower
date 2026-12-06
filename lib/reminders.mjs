// 右上角「提醒」：你記的提醒（一次或固定每週、每月）＋時間到跳出來的通知（提醒、會議開始前）。
// 提醒本身存在 todos.mjs；跳出來還沒按「知道了」的存在 .tower-data/alerts.json（最多留 50 則）。
import fs from 'node:fs';
import path from 'node:path';
import { createTodos, fmtTW, fmtWhen, repeatText } from './todos.mjs';

const TW = 8 * 3600e3;
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const isTime = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ''));
const twAt = (date, time = '00:00') => Date.parse(`${date}T${time}:00+08:00`);

export function createReminders({ dataDir, buildings, deptsOf, emit = () => {}, log = console.log, clock = Date.now }) {
  const FILE = path.join(dataDir, 'alerts.json');
  let alerts = []; try { alerts = JSON.parse(fs.readFileSync(FILE, 'utf8')).alerts || []; } catch {}
  const save = () => { try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify({ alerts }, null, 1)); } catch (e) { log('提醒存檔失敗：' + e.message); } };
  const bld = id => buildings.find(b => b.id === id);
  const deptName = (b, d) => d ? (d === 'pm' ? b?.pm?.name || 'PM' : deptsOf(b || {})[d]?.name || d) : '';
  const changed = () => emit('remind', { kind: 'change', at: clock() });

  /** 跳一則（todos 時間到、行事曆會前提醒都走這裡） */
  function alert({ key, bid, title, text = '', link = '', todo = '' }) {
    alerts = alerts.filter(a => a.key !== key);
    const a = { key, bid, title: String(title).slice(0, 160), text: String(text).slice(0, 600), link, todo, at: clock() };
    alerts.unshift(a); alerts = alerts.slice(0, 50); save();
    emit('remind', { kind: 'alert', alert: a }); log(`[提醒] ${a.title}`);
  }
  const WHY = { remind: '提醒', due: '期限到了', overdue: '期限過了，還沒做', repeat: '固定提醒' };
  const todos = createTodos({ dir: dataDir, log,
    fire: (t, why) => { const b = bld(t.bid); alert({ key: 'todo:' + t.id, bid: t.bid, todo: t.id, title: t.text, text: [WHY[why] || '提醒', t.dept ? deptName(b, t.dept) : '', t.note || ''].filter(Boolean).join('　') }); },
    gone: t => { const n = alerts.length; alerts = alerts.filter(a => a.todo !== t.id); if (alerts.length !== n) save(); },
    changed });

  const view = t => {
    const b = bld(t.bid), next = t.repeat ? t.next : (t.remind.find(r => !r.fired)?.at || t.due?.at || 0);
    return { id: t.id, text: t.text, note: t.note || '', building: t.bid, buildingName: b?.name || '', dept: t.dept || '', deptName: deptName(b, t.dept), done: t.status === 'done',
      repeat: t.repeat ? repeatText(t.repeat) : '', next, nextText: next ? (t.repeat ? fmtTW(next) : fmtWhen(next, !!(t.due?.day && next === t.due.at))) : '', late: t.status !== 'done' && !t.repeat && !!t.due && t.due.at < clock(), doneAt: t.doneAt || 0 };
  };
  function list(bid) {
    const mine = t => !bid || t.bid === bid;
    const open = todos.open().filter(mine).map(view).sort((a, b) => (a.next || Infinity) - (b.next || Infinity));
    const done = todos.recent(3).filter(mine).map(view).slice(0, 10);
    return { alerts: alerts.filter(a => !bid || a.bid === bid), open, done, buildings: buildings.map(b => ({ id: b.id, name: b.name, depts: [...(b.pm ? [{ id: 'pm', name: b.pm.name || 'PM' }] : []), ...Object.entries(deptsOf(b)).map(([id, d]) => ({ id, name: d.name }))] })) };
  }
  function add(a) {
    const b = bld(a.building) || buildings[0]; if (!b) throw new Error('還沒有大樓');
    const text = String(a.text || '').trim(); if (!text) throw new Error('要寫提醒什麼');
    if (!isDate(a.date) || !isTime(a.time)) throw new Error('要選日期和時間');
    const dept = a.dept && (a.dept === 'pm' || deptsOf(b)[a.dept]) ? a.dept : '';
    const rp = a.repeat && a.repeat !== 'none' ? { every: a.repeat === 'month' ? 'month' : 'week', days: a.repeat === 'month' ? [+a.date.slice(8)] : a.repeat === 'day' ? [1, 2, 3, 4, 5, 6, 0] : a.repeat === 'weekday' ? [1, 2, 3, 4, 5] : [new Date(twAt(a.date) + TW).getUTCDay()], time: a.time } : null;
    if (!rp && twAt(a.date, a.time) <= clock()) throw new Error('這個時間已經過了');
    const r = todos.add({ bid: b.id, dept, text, note: String(a.note || ''), remind: rp ? undefined : [`${a.date} ${a.time}`], repeat: rp || undefined });
    if (r.error) throw new Error(r.error); emit('calendar', { at: clock() }); return view(r.item);
  }

  const json = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  async function readBody(req) { let s = ''; for await (const c of req) { s += c; if (s.length > 2e4) throw new Error('內容太大'); } return s ? JSON.parse(s) : {}; }
  async function handle(req, res, url, ext) {
    const p = url.pathname; if (p !== '/api/remind' && !p.startsWith('/api/remind/')) return false;
    if (ext) { json(res, 403, { error: '展示模式不開放提醒' }); return true; }
    if (req.method !== 'GET' && req.headers['x-tower'] !== '1') { json(res, 403, { error: '拒絕跨站請求' }); return true; }
    try {
      if (p === '/api/remind' && req.method === 'GET') { json(res, 200, list(url.searchParams.get('b') || '')); return true; }
      if (req.method === 'POST') {
        const a = await readBody(req);
        if (p === '/api/remind/add') { json(res, 200, { item: add(a) }); return true; }
        if (p === '/api/remind/done') { const r = todos.done(String(a.id || '')); if (r.error) throw new Error(r.error); emit('calendar', { at: clock() }); json(res, 200, { ok: true }); return true; }
        if (p === '/api/remind/remove') { const r = todos.update(String(a.id || ''), { remove: true }); if (r.error) throw new Error(r.error); emit('calendar', { at: clock() }); json(res, 200, { ok: true }); return true; }
        if (p === '/api/remind/dismiss') { const n = alerts.length; alerts = a.all ? alerts.filter(x => a.b && x.bid !== a.b) : alerts.filter(x => x.key !== a.key); if (n !== alerts.length) { save(); changed(); } json(res, 200, { ok: true }); return true; }
      }
      json(res, 404, { error: '沒有這個功能' }); return true;
    } catch (e) { json(res, 400, { error: e.message || String(e) }); return true; }
  }
  return { handle, todos, alert, list };
}
