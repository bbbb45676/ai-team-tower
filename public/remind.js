// 右上角「提醒」的「提醒」那一頁：時間到跳出來的、記下的提醒（一次、每天、每週、每月），還有今天接下來的會議、例行工作、排好的發文。
// 後端 lib/reminders.mjs、lib/calendar.mjs；「待辦」那一頁是大樓原本的「需要你處理」（index.html）
import { towerEvents } from '/events.js';
const T = window.TOWER || await new Promise(ok => { const t = setInterval(() => { if (window.TOWER) { clearInterval(t); ok(window.TOWER); } }, 100); });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function api(p, body) {
  const r = await fetch(p, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-tower': '1' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j;
}
document.head.insertAdjacentHTML('beforeend', '<style>.rmi{padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--surface);font:inherit;color:inherit;min-width:0}.irow.rmrow{grid-template-columns:10px minmax(0,1fr) auto auto;margin-top:8px}.rmrow .btn{padding:5px 10px;font-size:12.5px;white-space:nowrap}.irow+.irow{margin-top:8px}.rmal{margin-bottom:8px}</style>');
const p2 = n => String(n).padStart(2, '0'), tw = t => new Date(t + 288e5), today = () => tw(Date.now()).toISOString().slice(0, 10);
const nextHour = () => p2(Math.min(23, tw(Date.now()).getUTCHours() + 1)) + ':00';
const CAT = { routine: '例行工作', post: '發文', meeting: '會議', agenda: '行程', notice: '提醒' };
let D = { alerts: [], open: [], done: [], buildings: [] }, UP = [], adding = false, err = '';

async function load() {
  if (!T.live()) return;
  try { const [r, u] = await Promise.all([api('/api/remind'), api('/api/calendar/upcoming?hours=24')]); D = r; UP = u.items || []; } catch {}
  T.refreshInbox();
}
let lt = 0; const soon = (ms = 600) => { clearTimeout(lt); lt = setTimeout(load, ms); };

const bName = id => D.buildings.length > 1 ? D.buildings.find(b => b.id === id)?.name || '' : '';
const fmtAt = t => { const d = tw(t); return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; };
function html() {
  const cb = T.current()?.id || D.buildings[0]?.id || '', depts = D.buildings.find(b => b.id === cb)?.depts || [];
  let h = '';
  if (D.alerts.length) h += `<section><div class="eyebrow">時間到了</div>${D.alerts.map(a => `<div class="focus ap rmal"><div class="k">${esc(fmtAt(a.at))}${bName(a.bid) ? ' · ' + esc(bName(a.bid)) : ''}</div><div class="big">${esc(a.title)}</div>${a.text ? `<div class="sub" style="white-space:pre-line">${esc(a.text)}</div>` : ''}<div class="row">${a.todo ? `<button class="btn pri" data-rm="done" data-id="${esc(a.todo)}">做完了</button>` : ''}${a.link ? `<a class="btn" href="${esc(a.link)}" target="_blank" rel="noopener">打開連結</a>` : ''}<button class="btn" data-rm="dismiss" data-k="${esc(a.key)}">知道了</button></div></div>`).join('')}${D.alerts.length > 1 ? '<button class="btn" data-rm="dismiss-all" style="margin-top:6px">全部知道了</button>' : ''}</section>`;
  h += `<section><div class="eyebrow">提醒</div><h2 style="display:flex;align-items:center;gap:8px">${D.open.length ? D.open.length + ' 個提醒' : '還沒有提醒'}<span style="flex:1"></span><button class="btn${adding ? '' : ' pri'}" data-rm="add">${adding ? '收起來' : '＋ 新增提醒'}</button></h2>`;
  if (adding) h += `<form class="rmform" data-rmform style="display:grid;gap:8px;margin:10px 0 4px">
    <input id="rmText" name="text" maxlength="200" placeholder="要提醒什麼？例如：下午三點看設計部的方案" required autocomplete="off" style="padding:9px 11px;border:1px solid var(--line);border-radius:10px;background:var(--surface);font:inherit;color:inherit">
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><input id="rmDate" name="date" type="date" value="${today()}" required class="rmi"><input id="rmTime" name="time" type="time" value="${nextHour()}" required class="rmi"></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><select id="rmRepeat" name="repeat" class="rmi"><option value="none">只提醒一次</option><option value="day">每天</option><option value="weekday">週一到週五</option><option value="week">每週這一天</option><option value="month">每月這一天</option></select>
    <select id="rmDept" name="dept" class="rmi"><option value="">不分部門</option>${depts.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('')}</select></div>
    ${err ? `<div class="sub" style="color:var(--red,#c84a3a)">${esc(err)}</div>` : ''}<div class="row"><button class="btn pri">記下來</button></div></form>`;
  h += D.open.map(x => `<div class="irow rmrow" style="cursor:default"><i style="background:${x.late ? '#c84a3a' : x.repeat ? '#3d6a99' : 'var(--amber)'}"></i><span style="min-width:0"><span class="t1">${esc(x.text)}</span><span class="t2">${esc([x.repeat || x.nextText, x.repeat && x.nextText ? '下次 ' + x.nextText : '', x.deptName, bName(x.building)].filter(Boolean).join('・'))}${x.late ? '・過期了' : ''}</span></span><button class="btn" data-rm="done" data-id="${esc(x.id)}" title="${x.repeat ? '這一次做完了（下次照排）' : '做完了'}">做完</button><button class="btn" data-rm="remove" data-id="${esc(x.id)}" title="刪掉這個提醒">刪掉</button></div>`).join('') + '</section>';
  const up = UP.filter(x => x.cat !== 'notice');
  h += `<section><div class="eyebrow">接下來 24 小時</div>${up.length ? up.slice(0, 12).map(x => `<button class="irow" data-rm="cal" data-day="${esc(x.date)}"><i style="background:#3d6a99"></i><span style="min-width:0"><span class="t1">${esc(x.title)}</span><span class="t2">${esc([x.allDay ? (x.date === today() ? '今天' : x.date.slice(5)) : (x.date === today() ? '' : '明天 ') + x.time, CAT[x.cat] || '', x.meta?.部門 || ''].filter(Boolean).join('・'))}</span></span></button>`).join('') : '<div class="sub">沒有排會議、例行工作或發文。</div>'}<div class="row" style="margin-top:10px"><button class="btn" data-rm="cal">打開行事曆</button></div></section>`;
  if (D.done.length) h += `<section><details><summary class="sub">最近做完的 ${D.done.length} 個</summary>${D.done.map(x => `<div class="sub" style="margin-top:4px">✓ ${esc(x.text)}</div>`).join('')}</details></section>`;
  return h;
}
window.__remind = { count: () => D.alerts.length, sig: () => JSON.stringify([D.alerts.map(a => a.key + a.at), D.open.map(x => x.id + x.next + x.text), UP.map(x => x.id + x.status + x.time), D.done.length, adding, err]), html, reload: load };

document.addEventListener('click', async e => {
  const t = e.target.closest('[data-rm]'); if (!t) return;
  const k = t.dataset.rm;
  try {
    if (k === 'add') { adding = !adding; err = ''; T.refreshInbox(); if (adding) setTimeout(() => document.getElementById('rmText')?.focus(), 50); return; }
    if (k === 'cal') return window.towerPane?.('calendar', t.dataset.day ? `&dd=${t.dataset.day}` : '');
    if (k === 'dismiss') await api('/api/remind/dismiss', { key: t.dataset.k });
    if (k === 'dismiss-all') await api('/api/remind/dismiss', { all: true });
    if (k === 'done') await api('/api/remind/done', { id: t.dataset.id });
    if (k === 'remove') await api('/api/remind/remove', { id: t.dataset.id });
    if (k === 'dismiss' || k === 'dismiss-all' || k === 'done') D.alerts = D.alerts.filter(a => k === 'dismiss-all' ? false : k === 'dismiss' ? a.key !== t.dataset.k : a.todo !== t.dataset.id);
    load();
  } catch (x) { T.notify(x.message); }
});
document.addEventListener('submit', async e => {
  const f = e.target.closest('[data-rmform]'); if (!f) return; e.preventDefault();
  const a = Object.fromEntries(new FormData(f)); a.building = T.current()?.id || '';
  try { await api('/api/remind/add', a); adding = false; err = ''; load(); } catch (x) { err = x.message; T.refreshInbox(); }
});

const es = towerEvents();
es.addEventListener('remind', ev => {
  let d = {}; try { d = JSON.parse(ev.data); } catch {}
  if (d.kind === 'alert' && d.alert) { D.alerts = [d.alert, ...D.alerts.filter(a => a.key !== d.alert.key)]; T.notify('提醒：' + d.alert.title, 'ok'); T.refreshInbox(); }
  soon();
});
for (const t of ['calendar', 'posts', 'autopilot']) es.addEventListener(t, () => soon(1500));
load(); setInterval(load, 5 * 60e3);
