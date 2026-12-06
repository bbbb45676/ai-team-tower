// 部門直接問主管的對話框（擁有者 2026-11-28；伺服器端在 lib/ask-owner.mjs）。
// 跟 Claude 一樣：每題有幾個選項可以點，最後一定有「其他」可以自己打字；送出後答案直接回給那個部門繼續做。
import { towerEvents } from '/events.js';

const Q = new Map(); // id -> 問題
let share = false, shownId = null, root = null;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const md = s => window.TOWER?.md ? window.TOWER.md(s) : esc(s);

const CSS = `
.askov { position: fixed; inset: 0; z-index: 9000; background: rgba(20,24,32,.42); display: flex; align-items: center; justify-content: center; padding: 16px; }
.askbox { background: var(--surface, #fff); color: var(--ink, #222); border-radius: 16px; box-shadow: 0 18px 60px rgba(0,0,0,.28); width: min(560px, 100%); max-height: calc(100vh - 32px); overflow: auto; padding: 18px 18px 14px; font-family: var(--f-ui, system-ui); }
.askbox .ah { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; } .askbox .ah b { font-size: 16px; } .askbox .ah span { font-size: 12.5px; color: var(--muted, #777); }
.askbox .aq { margin-top: 14px; } .askbox .aq .qt { font-size: 14.5px; font-weight: 600; margin: 0 0 8px; } .askbox .aq .qt p { margin: 0; }
.askbox .chip { display: inline-block; font-size: 11.5px; font-weight: 700; padding: 1px 8px; border-radius: 999px; background: var(--amber-bg, #fdf0d8); color: var(--amber-ink, #8a5a00); margin-right: 6px; vertical-align: 1px; }
.askbox .opt { display: flex; gap: 10px; width: 100%; text-align: left; border: 1.5px solid var(--line-2, #ddd); background: var(--surface, #fff); border-radius: 10px; padding: 9px 12px; margin: 6px 0; cursor: pointer; font: inherit; color: inherit; }
.askbox .opt:hover { border-color: var(--primary, #4a7bd0); }
.askbox .opt.on { border-color: var(--primary, #4a7bd0); background: color-mix(in srgb, var(--primary, #4a7bd0) 9%, transparent); }
.askbox .opt .k { flex: none; width: 20px; height: 20px; border-radius: 50%; border: 1.5px solid var(--line-2, #ccc); display: grid; place-items: center; font-size: 11px; font-weight: 700; margin-top: 1px; }
.askbox .opt.on .k { background: var(--primary, #4a7bd0); border-color: var(--primary, #4a7bd0); color: var(--on-primary, #fff); }
.askbox .opt .l { font-weight: 600; font-size: 14px; } .askbox .opt .d { font-size: 12.5px; color: var(--muted, #777); margin-top: 2px; }
.askbox textarea { width: 100%; box-sizing: border-box; min-height: 56px; border: 1.5px solid var(--line-2, #ddd); border-radius: 10px; padding: 8px 10px; font: inherit; font-size: 14px; resize: vertical; margin-top: 4px; background: var(--surface, #fff); color: inherit; }
.askbox textarea:focus { outline: none; border-color: var(--primary, #4a7bd0); }
.askbox .af { display: flex; align-items: center; gap: 8px; margin-top: 16px; flex-wrap: wrap; } .askbox .af .sp { flex: 1; font-size: 12px; color: var(--muted, #777); }
.askbox .err { color: #b3261e; font-size: 12.5px; margin-top: 8px; }
.askbadge { position: fixed; right: 16px; bottom: 16px; z-index: 8999; border: 0; border-radius: 999px; padding: 10px 16px; font-weight: 700; font-size: 14px; background: var(--amber, #f0a020); color: #fff; box-shadow: 0 6px 20px rgba(0,0,0,.2); cursor: pointer; }
`;
document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));

const who = q => `${q.deptName || '部門'}${q.topic ? `（${q.topic}）` : ''}`;
function pickNext() { const list = [...Q.values()].sort((a, b) => a.createdAt - b.createdAt); return list[0] || null; }

function render() {
  if (share) { root?.remove(); root = null; return; }
  const q = shownId && Q.get(shownId) ? Q.get(shownId) : pickNext();
  if (!root) { root = document.createElement('div'); document.body.append(root); }
  if (!q) { root.innerHTML = ''; shownId = null; return; }
  if (root.dataset.hidden === q.id) { // 他按了「稍後」：只留右下角的提醒
    root.innerHTML = `<button class="askbadge" data-a="open">${Q.size} 個問題在等你回答</button>`; return;
  }
  if (shownId === q.id && root.querySelector('.askbox')) { const n = root.querySelector('[data-more]'); if (n) n.textContent = Q.size > 1 ? `還有 ${Q.size - 1} 個問題` : ''; return; }
  shownId = q.id;
  root.innerHTML = `<div class="askov"><div class="askbox" role="dialog" aria-modal="true">
    <div class="ah"><b>${esc(who(q))} 想問你</b><span>${esc(q.buildingName || '')}${q.auto ? '・例行工作，20 分鐘沒回就照最可能的做' : ''}</span></div>
    ${q.questions.map((x, i) => `<div class="aq" data-q="${i}" data-multi="${x.multiSelect ? 1 : ''}">
      <div class="qt">${x.header ? `<span class="chip">${esc(x.header)}</span>` : ''}${md(x.question)}</div>
      ${x.options.map((o, j) => `<button class="opt" data-o="${j}"><span class="k">${j + 1}</span><span><div class="l">${esc(o.label)}</div>${o.description ? `<div class="d">${esc(o.description)}</div>` : ''}</span></button>`).join('')}
      <button class="opt" data-o="other"><span class="k">…</span><span><div class="l">其他</div><div class="d">自己打字回答</div></span></button>
      <textarea data-t placeholder="打字補充或回答（選了選項也可以補一句）"></textarea>
    </div>`).join('')}
    <div class="err" data-err></div>
    <div class="af"><span class="sp" data-more>${Q.size > 1 ? `還有 ${Q.size - 1} 個問題` : ''}</span>
      <button class="btn" data-a="skip">先不回答</button><button class="btn" data-a="later">稍後</button><button class="btn pri" data-a="send">送出</button></div>
  </div></div>`;
  root.querySelector('textarea')?.blur();
}

function collect() {
  return [...root.querySelectorAll('.aq')].map(el => {
    const q = Q.get(shownId).questions[+el.dataset.q];
    const on = [...el.querySelectorAll('.opt.on')].map(b => b.dataset.o);
    const txt = el.querySelector('textarea').value.trim();
    const picked = on.filter(o => o !== 'other').map(o => q.options[+o].label);
    return [...picked, txt].filter(Boolean).join('；');
  });
}

async function post(id, body) {
  const r = await fetch('/api/questions/' + id, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Tower': '1' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || '送出失敗');
}

document.addEventListener('click', async e => {
  if (!root || !root.contains(e.target)) return;
  const b = e.target.closest('[data-a],[data-o]'); if (!b) return;
  if (b.dataset.a === 'open') { delete root.dataset.hidden; shownId = null; return render(); }
  if (b.dataset.o !== undefined) {
    const box = b.closest('.aq'), multi = !!box.dataset.multi;
    if (!multi) box.querySelectorAll('.opt').forEach(x => x !== b && x.classList.remove('on'));
    b.classList.toggle('on');
    if (b.dataset.o === 'other' && b.classList.contains('on')) box.querySelector('textarea').focus();
    return;
  }
  const id = shownId, err = root.querySelector('[data-err]');
  try {
    if (b.dataset.a === 'later') { root.dataset.hidden = id; return render(); }
    if (b.dataset.a === 'skip') await post(id, { skip: true, note: collect().filter(Boolean).join('；') });
    if (b.dataset.a === 'send') {
      const ans = collect();
      if (!ans.some(Boolean)) { err.textContent = '請點一個選項，或在「其他」打字。'; return; }
      await post(id, { answers: ans });
    }
    Q.delete(id); shownId = null; render();
  } catch (x) { err.textContent = x.message; }
});
document.addEventListener('keydown', e => { // Ctrl+Enter 送出
  if (root?.querySelector('.askbox') && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) root.querySelector('[data-a="send"]')?.click();
});

async function load() {
  try {
    const st = await (await fetch('/api/state', { cache: 'no-store' })).json();
    share = !!st.share; Q.clear(); for (const q of st.questions || []) Q.set(q.id, q); render();
  } catch {}
}
const es = towerEvents();
es.addEventListener('question', e => {
  const q = JSON.parse(e.data); Q.set(q.id, q);
  if (root?.dataset.hidden) delete root.dataset.hidden; // 新問題進來：再跳出來
  render();
  try { if (document.hidden && Notification?.permission === 'granted') new Notification(`${who(q)} 想問你`, { body: q.questions[0]?.question || '' }); } catch {}
});
es.addEventListener('question_done', e => { const { id } = JSON.parse(e.data); Q.delete(id); if (shownId === id) shownId = null; render(); });
es.addEventListener('state', load);
load();
