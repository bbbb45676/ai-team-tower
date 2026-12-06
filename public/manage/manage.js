// 管理：每個部門的狀況。左邊側欄（哪一棟、總覽、部門清單），右邊內容。後端 lib/manage.mjs，面板怎麼畫在 panels.js
// 網址後面的 #d=部門 是現在看哪個部門（手機按返回鍵會回上一頁）
import { ic, esc, api, toast, ES, store, openPost, openTask, closeSelf, embedded } from '../shared/ui.js';
import { P, C, ACTS, grid } from './panels.js';
const $ = s => document.querySelector(s), qs = new URLSearchParams(location.search);
let B = qs.get('b') || store.get('mng.b', ''), O = null, cur = '', seq = 0;
const flipped = new Set(), narrow = () => innerWidth <= 860;

async function run(a) {
  if (a.task) return openTask(a.task, B);
  if (a.post) return openPost(a.post, B);
  if (a.link) open(a.link, '_blank', 'noopener');
}

/* ---------- 畫面 ---------- */
const depOf = id => O.depts.find(d => d.id === id);
const dotOf = (icon, s = 13) => `<span class="dot">${ic(icon, s)}</span>`;
function chrome() {
  document.body.classList.toggle('sub', !!cur);
  $('#bsel').innerHTML = O.buildings.map(b => `<option value="${esc(b.id)}"${b.id === B ? ' selected' : ''}>${esc(b.name)}</option>`).join(''); $('#bsel').hidden = O.buildings.length < 2;
  $('#ttl').textContent = !narrow() ? '' : cur ? depOf(cur)?.name || '' : '管理';
  $('#nav').innerHTML = `<button data-go="" class="${cur ? '' : 'on'}">${dotOf('building')}<span>總覽</span></button><h4>${esc(O.building.name)}</h4>`
    + O.depts.map(d => `<button data-go="${esc(d.id)}" class="${cur === d.id ? 'on' : ''}">${dotOf(d.icon)}<span>${esc(d.name)}</span>${d.review ? `<span class="n warn">${d.review} 待審</span>` : d.running ? `<span class="n">${d.running}</span>` : ''}</button>`).join('');
}
function paint(html, keep) {
  const main = $('#main'), at = main.scrollTop, bd = [...main.querySelectorAll('.bd')].map(x => x.scrollLeft);
  main.innerHTML = html; if (keep) { main.scrollTop = at; main.querySelectorAll('.bd').forEach((x, i) => { x.scrollLeft = bd[i] || 0; }); } else main.scrollTop = 0;
}
const today = () => new Date(Date.now() + 288e5).toISOString().slice(0, 10);
// quiet：畫面先留著，拿到新的再換（事件來的）
async function load({ quiet = false } = {}) {
  const n = ++seq;
  try { const o = await api('/api/manage?b=' + encodeURIComponent(B)); if (n !== seq) return; O = o; B = o.building.id; store.set('mng.b', B); } catch (e) { return paint(`<div class="empty">${esc(e.message)}</div>`); }
  chrome();
  if (!cur) { ACTS.length = 0; return paint(deptHome(), quiet); }
  if (!quiet) paint('<div class="load">讀取中…</div>');
  try {
    const v = await api(`/api/manage/dept?b=${encodeURIComponent(B)}&dept=${encodeURIComponent(cur)}`); if (n !== seq) return;
    ACTS.length = 0;
    paint(`<div class="head">${dotOf(depOf(cur)?.icon || 'folder', 20)}<div><h1>${esc(v.dept.name)}</h1><p>${esc(v.dept.brief || O.building.name)}</p></div><span class="grow"></span><button class="ghost" data-cal>${ic('calendar', 15)}這個部門的行事曆</button><button class="pri" data-newpost="${today()}">${ic('send', 15)}排一篇發文</button></div>`
      + (v.panels.length ? grid(v.panels, cur, flipped) : '<div class="empty">這個部門最近沒有工作。</div>'), quiet);
  } catch (e) { if (n === seq) paint(`<div class="empty">${esc(e.message)}</div>`); }
}
function deptHome() {
  const s = k => O.depts.reduce((a, d) => a + (d[k] || 0), 0);
  return `<div class="head">${dotOf('building', 20)}<div><h1>總覽</h1><p>${esc(O.building.name)}・每個部門現在的狀況</p></div></div><div class="grid" style="margin-bottom:16px">${P.kpi({ items: [{ label: '進行中', value: s('running') }, { label: '等你審核', value: s('review'), tone: 'warn' }, { label: '卡住', value: s('error'), tone: 'bad' }, { label: '完成', value: s('done') }, { label: '排好的貼文', value: s('posts') }] })}</div>
  <div class="ov">${O.depts.map(d => `<button data-go="${esc(d.id)}"><div class="hd">${dotOf(d.icon, 18)}<div><b>${esc(d.name)}</b><small>${esc(d.line || (d.members > 1 ? d.members + ' 位' : ''))}</small></div></div><div class="sts">${[['進行中', d.running, ''], ['等審核', d.review, 'w'], ['卡住', d.error, 'e'], ['完成', d.done, ''], ['例行', d.routines, ''], ['排好的貼文', d.posts, '']].filter(x => x[1]).map(x => `<span class="${x[2]}">${x[0]} <b>${x[1]}</b></span>`).join('') || '<span>最近沒有工作</span>'}</div></button>`).join('')}</div>`;
}

/* ---------- 操作 ---------- */
const go = id => { const h = id ? `#d=${encodeURIComponent(id)}` : ''; if (location.hash.slice(1) !== h.slice(1)) location.hash = h || '#'; };
function route() { const h = location.hash.slice(1); cur = h.startsWith('d=') ? decodeURIComponent(h.slice(2)) : ''; load(); }
addEventListener('hashchange', route);
document.addEventListener('click', async e => {
  const t = e.target.closest('button, a, [data-a]'); if (!t || t.closest('.sheet')) return;
  if (t.dataset.go !== undefined) return go(t.dataset.go);
  if (t.dataset.flip) { flipped.has(t.dataset.flip) ? flipped.delete(t.dataset.flip) : flipped.add(t.dataset.flip); return load({ quiet: true }); }
  if (t.dataset.newpost) { try { const r = await api('/api/calendar/create', { kind: 'post', date: t.dataset.newpost, building: B, dept: cur }); await openPost(r.post, r.building, r.at); load({ quiet: true }); } catch (x) { toast(x.message); } return; }
  if (t.dataset.cal !== undefined) { location.href = `/calendar/?b=${encodeURIComponent(B)}&d=${encodeURIComponent(cur)}${embedded ? '&embed=1' : ''}&back=1`; return; }
  if (t.dataset.a !== undefined) return ACTS[+t.dataset.a] && run(ACTS[+t.dataset.a]);
  if (t.id === 'bBack') return go('');
  if (t.id === 'bClose') return closeSelf('manage');
});
$('#bsel').onchange = () => { B = $('#bsel').value; O = null; if (cur) return go(''); load(); };
// 滑過去看數字
const tip = $('#tip');
addEventListener('pointermove', e => {
  const h = e.target.closest?.('.hit, [data-tip]'); document.querySelectorAll('.ch .on').forEach(x => x.classList.remove('on')); document.querySelectorAll('.ch .cur').forEach(x => { x.style.opacity = 0; });
  if (!h) { tip.hidden = true; return; }
  if (h.dataset.tip) { const [a, ...r] = h.dataset.tip.split('\n'); tip.innerHTML = `<b>${esc(a)}</b>${r.map(x => `<span>${esc(x)}</span><br>`).join('')}`; }
  else { const [a, ...r] = JSON.parse(h.dataset.ct); tip.innerHTML = `<b>${esc(a)}</b>${r.map(x => `<div style="--k:${C[x[0]]}">${r.length > 1 ? '<i></i>' : ''}${esc(x[1])}<span>${esc(x[2])}</span></div>`).join('')}`; }
  tip.hidden = false; const w = tip.offsetWidth, ht = tip.offsetHeight; tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, e.clientX + 14)) + 'px'; tip.style.top = (e.clientY + 18 + ht > innerHeight ? e.clientY - ht - 10 : e.clientY + 14) + 'px';
});
$('#main').addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
$('#bBack').innerHTML = ic('left'); $('#bClose').innerHTML = ic('x'); $('#bIc').innerHTML = ic('gauge', 17);
if (!embedded && qs.get('back') !== '1') $('#bClose').hidden = true;
// 資料變了才重畫（貼文改了、任務動了、例行工作跑了）
let evT = 0; const soon = (ms = 2500) => { clearTimeout(evT); evT = setTimeout(() => { if (!document.querySelector('.sheet, .postpop')) load({ quiet: true }); }, ms); };
for (const t of ['posts', 'task', 'autopilot']) ES.addEventListener(t, () => soon(t === 'task' ? 5000 : 2500));
if (!location.hash && qs.get('d')) history.replaceState(null, '', location.pathname + location.search + '#d=' + encodeURIComponent(qs.get('d')));
route();
