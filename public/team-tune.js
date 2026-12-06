// 團隊調校的畫面（伺服器端在 lib/team-tune.mjs）
//   左下角建議卡：信任一級一級給（改成直接執行？）、退回意見記成規則（記進手冊？）
//   花費看板、團隊健檢：權限選單底下的兩顆按鈕叫出來（window.TUNE.open('cost' | 'health')）
import { towerEvents } from '/events.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T = () => window.TOWER;
const curId = () => T()?.current()?.id || null;
const isShare = () => document.body.classList.contains('share');
const usd = n => '$' + (+n || 0).toFixed(2);
async function get(p) { const r = await fetch(p, { headers: { 'X-Tower': '1' } }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; }
async function post(p, body) { return T().api(p, body); }
const say = (m, k = 'ok') => T()?.notify?.(m, k);

const CSS = `
.tune-cards { position: fixed; right: 16px; bottom: 76px; z-index: 8990; display: grid; gap: 8px; width: min(380px, calc(100vw - 32px)); }
.tune-card { background: var(--surface, #fff); color: var(--ink, #222); border: 1px solid var(--line, #ddd); border-radius: 14px; box-shadow: 0 10px 32px rgba(0,0,0,.18); padding: 12px 14px; font-family: var(--f-ui, system-ui); font-size: 13.5px; }
.tune-card .k { font-size: 11.5px; font-weight: 700; color: var(--muted, #777); margin-bottom: 4px; letter-spacing: .02em; }
.tune-card .x { line-height: 1.5; }
.tune-card textarea { width: 100%; box-sizing: border-box; min-height: 64px; margin-top: 8px; border: 1.5px solid var(--line-2, #ddd); border-radius: 10px; padding: 7px 9px; font: inherit; font-size: 13px; resize: vertical; background: var(--surface, #fff); color: inherit; }
.tune-card .row { display: flex; gap: 6px; justify-content: flex-end; margin-top: 10px; flex-wrap: wrap; }
.tune-card .more { font-size: 12px; color: var(--muted, #777); align-self: center; margin-right: auto; }
.tune-ov { position: fixed; inset: 0; z-index: 9001; background: rgba(20,24,32,.42); display: flex; align-items: center; justify-content: center; padding: 16px; }
.tune-box { background: var(--surface, #fff); color: var(--ink, #222); border-radius: 16px; box-shadow: 0 18px 60px rgba(0,0,0,.28); width: min(760px, 100%); max-height: calc(100vh - 32px); overflow: auto; padding: 18px 20px 16px; font-family: var(--f-ui, system-ui); }
.tune-box h2 { margin: 0; font-size: 18px; } .tune-box .sub { color: var(--muted, #777); font-size: 12.5px; margin: 4px 0 0; }
.tune-box .hd { display: flex; align-items: flex-start; gap: 10px; } .tune-box .hd > div { flex: 1; }
.tune-box .seg { display: inline-flex; gap: 2px; background: var(--surface-2, #f2f2f2); border-radius: 10px; padding: 3px; margin-top: 12px; }
.tune-box .seg button { border: 0; background: none; padding: 5px 12px; border-radius: 8px; font: inherit; font-size: 13px; cursor: pointer; color: inherit; }
.tune-box .seg button.on { background: var(--surface, #fff); box-shadow: 0 1px 3px rgba(0,0,0,.12); font-weight: 700; }
.tune-box .big { font-size: 30px; font-weight: 800; margin-top: 12px; letter-spacing: -.02em; } .tune-box .big small { font-size: 13px; font-weight: 500; color: var(--muted, #777); margin-left: 8px; letter-spacing: 0; }
.tune-box .bars { display: flex; align-items: flex-end; gap: 3px; height: 90px; margin: 10px 0 2px; border-bottom: 1px solid var(--line, #ddd); }
.tune-box .bars i { flex: 1; background: var(--primary, #333); opacity: .82; border-radius: 3px 3px 0 0; min-height: 1px; position: relative; }
.tune-box .bars i:hover { opacity: 1; }
.tune-box .bl { display: flex; justify-content: space-between; font-size: 11px; color: var(--muted, #777); }
.tune-box .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; margin-top: 16px; }
.tune-box h3 { font-size: 13px; margin: 0 0 6px; color: var(--muted, #777); font-weight: 700; }
.tune-box .li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px; font-size: 13px; padding: 4px 0; }
.tune-box .li .n { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .tune-box .li .v { font-variant-numeric: tabular-nums; font-weight: 600; }
.tune-box .li .m { grid-column: 1 / -1; height: 4px; border-radius: 2px; background: var(--surface-2, #eee); overflow: hidden; } .tune-box .li .m b { display: block; height: 100%; background: var(--primary, #333); opacity: .7; }
.tune-box .tips { margin-top: 14px; padding: 10px 12px; border-radius: 10px; background: var(--amber-bg, #fdf0d8); color: var(--amber-ink, #6b4500); font-size: 13px; }
.tune-box .tips div + div { margin-top: 4px; }
.tune-box .hc { display: grid; gap: 8px; margin-top: 14px; }
.tune-box .hi { display: grid; grid-template-columns: 26px minmax(0, 1fr) auto; gap: 4px 10px; align-items: start; border: 1px solid var(--line, #ddd); border-radius: 12px; padding: 10px 12px; }
.tune-box .hi .ic { width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 800; color: #fff; }
.tune-box .hi.warn .ic { background: #c84a3a; } .tune-box .hi.tip .ic { background: #d08a1e; } .tune-box .hi.ok .ic { background: #2f8a5f; }
.tune-box .hi .t { font-weight: 700; font-size: 13.5px; } .tune-box .hi .t em { font-style: normal; font-weight: 600; font-size: 11px; color: var(--muted, #777); border: 1px solid var(--line, #ddd); border-radius: 999px; padding: 0 7px; margin-right: 6px; }
.tune-box .hi .d { grid-column: 2; font-size: 12.5px; color: var(--muted, #666); line-height: 1.5; }
.tune-box .hi .btn { grid-row: 1 / 3; grid-column: 3; align-self: center; white-space: nowrap; }
.tune-box .score { font-size: 30px; font-weight: 800; margin-top: 10px; } .tune-box .score small { font-size: 13px; font-weight: 500; color: var(--muted, #777); margin-left: 8px; }
.tune-box .tabs { display: flex; gap: 18px; border-bottom: 1px solid var(--line, #ddd); margin-top: 12px; }
.tune-box .tabs button { border: 0; background: none; padding: 7px 0; margin-bottom: -1px; font: inherit; font-size: 14px; cursor: pointer; color: var(--muted, #777); border-bottom: 2px solid transparent; }
.tune-box .tabs button.on { color: inherit; font-weight: 700; border-color: var(--primary, #333); }
.tune-box .segs { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.tk { --tk-team: #2a78d6; --tk-brain: #eb6834; --tk-voice: #1baf7a; }
:root[data-theme="dark"] .tk, .kk-theme .tk, .tk.dark { --tk-team: #3987e5; --tk-brain: #d95926; --tk-voice: #199e70; }
.tk .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; margin-top: 14px; }
.tk .tile { border: 1px solid var(--line, #ddd); border-radius: 12px; padding: 11px 13px; text-align: left; background: none; color: inherit; font: inherit; cursor: pointer; min-width: 0; }
.tk .tile:hover, .tk .tile.on { border-color: var(--line-2, #bbb); background: var(--surface-2, #f4f4f4); }
.tk .tile .k { display: flex; align-items: center; gap: 7px; font-size: 13px; color: var(--muted, #777); font-weight: 700; } .tk .tile .k em { margin-left: auto; font-style: normal; font-weight: 500; font-size: 12px; }
.tk .dot { width: 10px; height: 10px; border-radius: 3px; flex: none; background: var(--c); }
.tk .tile .v { font-size: 24px; font-weight: 800; letter-spacing: -.01em; margin-top: 4px; } .tk .tile .v small { font-size: 12.5px; font-weight: 500; letter-spacing: 0; color: var(--muted, #777); margin-left: 6px; }
.tk .tile .s { font-size: 12px; color: var(--muted, #777); line-height: 1.5; margin-top: 2px; }
.tk .stack { display: flex; align-items: flex-end; gap: 4px; height: 120px; margin: 16px 0 2px; border-bottom: 1px solid var(--line, #ddd); }
.tk .stack .d { flex: 1; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; gap: 2px; align-items: center; min-width: 0; border-radius: 4px 4px 0 0; } .tk .stack .d:hover, .tk .stack .d:focus-visible { background: var(--surface-2, #f4f4f4); outline: none; }
.tk .stack i { display: block; width: 100%; max-width: 24px; background: var(--c); min-height: 2px; } .tk .stack i:first-child { border-radius: 4px 4px 0 0; }
.tk .leg { display: flex; gap: 14px; flex-wrap: wrap; font-size: 12px; color: var(--muted, #777); margin-top: 8px; } .tk .leg span { display: inline-flex; align-items: center; gap: 6px; } .tk .leg .read { margin-left: auto; color: inherit; font-variant-numeric: tabular-nums; }
.tk section { margin-top: 20px; } .tk section > .h { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; } .tk section > .h h3 { font-size: 15px; color: inherit; margin: 0; display: flex; gap: 8px; align-items: center; } .tk section > .h .seg { margin: 0 0 0 auto; }
.tk .row { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(60px, 2fr) auto; gap: 4px 12px; align-items: center; font-size: 13px; padding: 6px 0; border-bottom: 1px solid var(--line, #eee); }
.tk .row .n { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .tk .row .n small { color: var(--muted, #777); margin-left: 6px; }
.tk .row .m { height: 8px; border-radius: 4px; background: var(--surface-2, #eee); overflow: hidden; } .tk .row .m b { display: block; height: 100%; background: var(--c); border-radius: 0 4px 4px 0; }
.tk .row .v { font-variant-numeric: tabular-nums; font-weight: 700; text-align: right; min-width: 118px; } .tk .row .v small { display: block; font-weight: 400; font-size: 11.5px; color: var(--muted, #777); }
.tk .cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(270px, 1fr)); gap: 12px; margin-top: 10px; } .tk .card { border: 1px solid var(--line, #ddd); border-radius: 12px; padding: 12px 14px; min-width: 0; } .tk .card h4 { margin: 0; font-size: 13.5px; display: flex; gap: 8px; align-items: baseline; } .tk .card h4 b { margin-left: auto; font-size: 17px; font-variant-numeric: tabular-nums; } .tk .card .row { grid-template-columns: minmax(0, 1fr) auto; } .tk .card .row .v { min-width: 0; }
.tk .more { margin-top: 8px; border: 0; background: none; color: var(--muted, #777); font: inherit; font-size: 12.5px; cursor: pointer; padding: 2px 0; text-decoration: underline; }
@media (max-width: 560px) { .tk .row { grid-template-columns: minmax(0, 1fr) auto; } .tk .row .m { grid-column: 1 / -1; grid-row: 2; } .tk .row .v { min-width: 0; } .tk .stack { gap: 2px; } }
.tune-box .empty { color: var(--muted, #777); font-size: 13px; padding: 10px 0; }
`;
document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));

/* ---------- 建議卡 ---------- */
let pending = [], shownFor = null, cards = null;
async function load() {
  const id = curId(); if (!id || isShare()) { pending = []; render(); return; }
  try { const v = await get(`/api/b/${id}/tune`); if (curId() === id) { pending = v.pending || []; shownFor = id; render(); } } catch {}
}
function render() {
  if (!cards) { cards = document.createElement('div'); cards.className = 'tune-cards'; document.body.append(cards); }
  if (isShare() || !pending.length) { cards.innerHTML = ''; return; }
  const it = pending[0], more = pending.length - 1;
  const k = it.kind === 'trust' ? '信任一級一級給' : '退回意見記成規則';
  const body = it.kind === 'lesson'
    ? `<div class="x">「${esc(String(it.taskTitle || '').slice(0, 24))}」裡你退回過<b>${esc(it.deptName)}</b>的方案。要把你的意見記進${esc(it.deptName)}的手冊嗎？記了以後，這個部門每次工作都會照做。可以先改成一句規則：</div><textarea data-t>${esc(it.text)}</textarea>`
    : `<div class="x">${esc(it.text)}</div>`;
  const ok = it.kind === 'trust' ? '改成直接執行' : '記進手冊';
  cards.innerHTML = `<div class="tune-card" data-id="${esc(it.id)}"><div class="k">${k}</div>${body}<div class="row"><span class="more">${more > 0 ? `還有 ${more} 個建議` : ''}</span><button class="btn" data-a="dismiss">先不用</button><button class="btn pri" data-a="accept">${ok}</button></div></div>`;
}
document.addEventListener('click', async e => {
  const btn = e.target.closest('.tune-card [data-a]'); if (!btn) return;
  const card = btn.closest('.tune-card'), id = card.dataset.id, sid = curId();
  btn.disabled = true;
  try {
    const r = await post(`/api/b/${sid}/tune`, { id, action: btn.dataset.a, text: card.querySelector('[data-t]')?.value });
    pending = r.pending || []; render(); if (btn.dataset.a === 'accept') { say(r.msg); refreshAP(sid); }
  } catch (er) { btn.disabled = false; say(er.message, 'err'); }
});
async function refreshAP(sid) { try { const v = await get(`/api/b/${sid}/autopilot`); T()?.apSet?.(sid, v); } catch {} }
towerEvents().addEventListener('tune', e => { try { const d = JSON.parse(e.data); if (d.building === curId()) { pending = d.pending || []; render(); } } catch {} });
setInterval(() => { if (curId() !== shownFor) load(); }, 1500);
setTimeout(load, 800);

/* ---------- 視窗 ---------- */
let ov = null;
function openBox(html) {
  close();
  ov = document.createElement('div'); ov.className = 'tune-ov';
  ov.innerHTML = `<div class="tune-box" role="dialog" aria-modal="true">${html}</div>`;
  ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('[data-close]')) close(); });
  document.body.append(ov); return ov.firstChild;
}
function close() { ov?.remove(); ov = null; }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && ov) { e.stopPropagation(); close(); } }, true);
const head = (title, sub) => `<div class="hd"><div><h2>${title}</h2><p class="sub">${sub}</p></div><button class="btn" data-close>關閉</button></div>`;

/* ---------- 花費看板 ---------- */
let costDays = 7, boardTab = 'cost';
const tabs = () => `<div class="tabs"><button class="${boardTab === 'cost' ? 'on' : ''}" data-tab="cost">花費</button><button class="${boardTab === 'token' ? 'on' : ''}" data-tab="token">TOKEN</button></div>`;
const daySeg = d0 => `<div class="seg">${[[1, '今天'], [7, '7 天'], [30, '30 天'], [90, '90 天']].map(([d, n]) => `<button class="${d === d0 ? 'on' : ''}" data-days="${d}">${n}</button>`).join('')}</div>`;
function wireBoard(box) {
  box.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { boardTab = b.dataset.tab; openBoard(); });
  box.querySelectorAll('[data-days]').forEach(b => b.onclick = () => { costDays = +b.dataset.days; openBoard(); });
}
const openBoard = () => boardTab === 'token' ? openToken() : openCost();

/* ---------- TOKEN 計量：團隊（部門、AGENT）；別的模組可以用 window.TUNE.parts 加進來 ---------- */
let tkAll = false, tkView = 'dept', tkMore = false, tkSeq = 0;
// 12,345 → 1.2 萬；看得懂大小就好，完整數字放在滑鼠提示
const nf = n => Math.round(+n || 0).toLocaleString('en-US');
const fmtTok = n => { n = Math.round(+n || 0); return n >= 1e8 ? (n / 1e8).toFixed(n >= 1e9 ? 1 : 2) + ' 億' : n >= 1e4 ? (n / 1e4).toFixed(n >= 1e6 ? 0 : 1) + ' 萬' : nf(n); };
const partsText = t => `新讀 ${fmtTok((t.in || 0) + (t.cw || 0))}・快取 ${fmtTok(t.cr)}・產生 ${fmtTok(t.out)}`;
const tkRow = (x, max, o = {}) => `<div class="row" title="${esc(`${o.name || x.name}：${nf(x.total)} TOKEN（新讀 ${nf(x.in)}、寫快取 ${nf(x.cw)}、讀快取 ${nf(x.cr)}、產生 ${nf(x.out)}）`)}"><span class="n">${esc(o.name || x.name)}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span><span class="m"><b style="width:${max ? Math.max(1, x.total / max * 100) : 0}%"></b></span><span class="v">${fmtTok(x.total)}<small>${o.note ?? `${o.pct ? o.pct + '・' : ''}${x.runs} 次`}</small></span></div>`;
const agentLabel = x => x.lone ? { name: x.pre + x.deptName, sub: x.dept === 'pm' ? '總管' : '' } : { name: T()?.agentName?.(x.building, x.dept, x.member) || `${x.member + 1} 號`, sub: x.pre + x.deptName + (x.member === 0 ? '・部長' : '') };
async function openToken() {
  const sid = curId(), name = T()?.current()?.name || ''; if (!sid) return;
  const seq = ++tkSeq, title = `花費看板 · ${esc(name)}`, sub = '團隊（大樓）、大腦、語音各用了多少 TOKEN。';
  const keep = ov?.querySelector('.tune-box .tk') ? ov.firstChild : null, box = keep || openBox(head(title, sub) + tabs() + '<div class="empty">讀取中…（第一次會從對話紀錄補以前的，要等幾秒）</div>'); if (!keep) wireBoard(box);
  const q = `days=${costDays}${tkAll ? '&all=1' : ''}`;
  let team, extra = [];
  try { [team, ...extra] = await Promise.all([get(`/api/b/${sid}/tokens?${q}`), ...(window.TUNE.parts || []).map(f => f({ sid, all: tkAll, days: costDays, get, esc, nf, fmtTok, partsText }).catch(() => null))]); }
  catch (er) { if (seq === tkSeq) box.querySelector('.empty, .tk')?.replaceChildren(er.message); return; }
  if (seq !== tkSeq || !box.isConnected) return;
  const groups = [{ key: 'team', name: '團隊（大樓）', color: 'var(--tk-team)', total: team.total, byDay: team.byDay, note: `${team.runs} 次工作`, sub: partsText(team.parts) }, ...extra.filter(Boolean).flat()];
  const sum = groups.reduce((s, g) => s + g.total, 0);
  const dayMax = Math.max(1, ...team.dayList.map(d => groups.reduce((s, g) => s + (g.byDay[d] || 0), 0)));
  const rows = tkView === 'agent' ? team.byAgent : tkView === 'model' ? team.byModel : tkView === 'item' ? team.byItem : team.byDept, top = Math.max(1, ...rows.map(x => x.total));
  const lim = tkMore ? rows.length : 10, pct = x => team.total ? (x.total / team.total * 100 >= 1 ? Math.round(x.total / team.total * 100) : '<1') + '%' : '';
  const read = d => `${d.slice(5)}　` + groups.map(g => `${g.name.replace('（大樓）', '')} ${fmtTok(g.byDay[d] || 0)}`).join('　');
  box.innerHTML = head(title, sub) + tabs() + `<div class="tk"><div class="segs">${daySeg(costDays)}<div class="seg"><button class="${tkAll ? '' : 'on'}" data-all="">這棟</button><button class="${tkAll ? 'on' : ''}" data-all="1">全部大樓</button></div></div>`
    + `<div class="big" title="${nf(sum)} TOKEN">${fmtTok(sum)}<small>TOKEN${groups.some(g => g.est) ? ' · 語音是換算的' : ''}</small></div>`
    + `<div class="tiles">${groups.map(g => `<button class="tile" data-go="${g.key}" title="${nf(g.total)} TOKEN"><span class="k"><i class="dot" style="--c:${g.color}"></i>${esc(g.name)}<em>${!g.total ? 0 : g.total / sum < .01 ? '&lt;1' : Math.round(g.total / sum * 100)}%</em></span><div class="v">${fmtTok(g.total)}<small>${esc(g.note || '')}</small></div><div class="s">${esc(g.sub || '')}</div></button>`).join('')}</div>`
    + (team.days > 1 ? `<div class="stack">${team.dayList.map(d => `<div class="d" tabindex="0" data-d="${d}" title="${esc(read(d))}">${[...groups].reverse().map(g => g.byDay[d] ? `<i style="--c:${g.color};height:${g.byDay[d] / dayMax * 100}%"></i>` : '').join('')}</div>`).join('')}</div><div class="bl"><span>${team.dayList[0].slice(5)}</span><span>${team.dayList.at(-1).slice(5)}</span></div>`
      + `<div class="leg">${groups.map(g => `<span><i class="dot" style="--c:${g.color}"></i>${esc(g.name)}</span>`).join('')}<span class="read"></span></div>` : '')
    + `<section data-sec="team" style="--c:var(--tk-team)"><div class="h"><h3><i class="dot"></i>團隊（大樓）</h3><div class="seg">${[['dept', '部門'], ['agent', 'AGENT'], ['model', '模型'], ['item', '工作']].map(([k, n]) => `<button class="${k === tkView ? 'on' : ''}" data-view="${k}">${n}</button>`).join('')}</div></div>`
    + (rows.length ? rows.slice(0, lim).map(x => tkRow(x, top, { pct: pct(x), ...(tkView === 'agent' ? agentLabel(x) : tkView === 'model' ? { name: x.name.replace('｜', ' · ') } : {}) })).join('') : '<div class="empty">這段時間沒有紀錄</div>')
    + (rows.length > 10 ? `<button class="more" data-more>${tkMore ? '只看前 10 名' : `看全部 ${rows.length} 筆`}</button>` : '')
    + (tkView === 'agent' ? '<p class="sub">同一件需求、同一個例行工作固定由部門裡同一位負責，跟大樓裡走動的那位是同一個人。</p>' : '')
    + (team.pending ? '<p class="sub">正在從對話紀錄補以前的 TOKEN，補好會自己更新…</p>' : team.miss ? `<p class="sub">這段時間另外有 ${team.miss} 次工作找不到 TOKEN 紀錄（對話紀錄已經被清掉），沒算進來。</p>` : '') + '</section>'
    + groups.slice(1).map(g => `<section data-sec="${g.key}" style="--c:${g.color}"><div class="h"><h3><i class="dot"></i>${esc(g.name)}</h3></div>${g.html}</section>`).join('')
    + '<p class="sub" style="margin-top:16px">TOKEN 是讀進去加產生出來的總數。讀快取的那部分只算一成左右的價錢，所以 TOKEN 多不一定花得多，要看花掉多少額度請看「花費」。</p></div>';
  { const m = getComputedStyle(box).backgroundColor.match(/\d+(\.\d+)?/g); if (m && (+m[0] * .3 + +m[1] * .59 + +m[2] * .11) < 110) box.querySelector('.tk').classList.add('dark'); } // 深色底（主題好幾種）：換深色底用的色階
  wireBoard(box);
  const rd = box.querySelector('.leg .read');
  box.querySelectorAll('.stack .d').forEach(el => { el.onmouseenter = el.onfocus = () => { rd.textContent = read(el.dataset.d); }; el.onmouseleave = el.onblur = () => { rd.textContent = ''; }; });
  box.querySelectorAll('[data-all]').forEach(b => b.onclick = () => { tkAll = !!b.dataset.all; openToken(); });
  box.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { tkView = b.dataset.view; tkMore = false; openToken(); });
  box.querySelectorAll('[data-go]').forEach(b => b.onclick = () => box.querySelector(`[data-sec="${b.dataset.go}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  box.querySelector('[data-more]')?.addEventListener('click', () => { tkMore = !tkMore; openToken(); });
  if (team.pending) setTimeout(() => { if (seq === tkSeq && box.isConnected && boardTab === 'token') openToken(); }, 4000);
}
async function openCost() {
  const sid = curId(), name = T()?.current()?.name || ''; if (!sid) return;
  const box = openBox(head(`花費看板 · ${esc(name)}`, '每次 AI 工作花了多少、花在哪個部門和哪一級模型。訂閱登入時是 Claude Code 回報的約當 API 費用，不會另外收費，只會用掉額度。') + tabs() + '<div class="empty">讀取中…</div>'); wireBoard(box);
  let r; try { r = await get(`/api/b/${sid}/cost?days=${costDays}`); } catch (er) { box.querySelector('.empty').textContent = er.message; return; }
  const max = Math.max(...r.byDay.map(x => x.cost), 0.0001);
  const list = (title, rows, fmt = x => x.name) => `<div><h3>${title}</h3>${rows.length ? rows.map(x => `<div class="li"><span class="n" title="${esc(fmt(x))}">${esc(fmt(x))}</span><span class="v">${usd(x.cost)}<span class="sub" style="font-weight:400"> · ${x.runs} 次</span></span><span class="m"><b style="width:${r.total ? Math.max(2, x.cost / r.total * 100) : 0}%"></b></span></div>`).join('') : '<div class="empty">沒有紀錄</div>'}</div>`;
  const tips = [...r.tips];
  if (r.budgetUsd) tips.push(`每天的預算 ${usd(r.budgetUsd)}：超過七成，簡單的例行工作會自動換便宜的模型。`);
  box.innerHTML = head(`花費看板 · ${esc(name)}`, '每次 AI 工作花了多少、花在哪個部門和哪一級模型。訂閱登入時是 Claude Code 回報的約當 API 費用，不會另外收費，只會用掉額度。')
    + tabs() + daySeg(r.days)
    + `<div class="big">${usd(r.total)}<small>${r.runs} 次 AI 工作${r.perRun ? ` · 每次上限 ${usd(r.perRun)}` : ''}</small></div>`
    + (r.days > 1 ? `<div class="bars">${r.byDay.map(x => `<i style="height:${x.cost / max * 100}%" title="${x.day}：${usd(x.cost)}（${x.runs} 次）"></i>`).join('')}</div><div class="bl"><span>${r.byDay[0]?.day.slice(5) || ''}</span><span>${r.byDay.at(-1)?.day.slice(5) || ''}</span></div>` : '')
    + `<div class="grid">${list('部門', r.byDept)}${list('模型（分級）', r.byModel, x => x.name.replace('｜', ' · '))}${list('種類', r.byKind)}${list('最花錢的工作', r.byItem)}</div>`
    + (tips.length ? `<div class="tips">${tips.map(x => `<div>• ${esc(x)}</div>`).join('')}</div>` : '')
    + (r.hasOld ? '<p class="sub" style="margin-top:10px">比較早的任務只記了總數：部門執行以外的規劃、PM 彙整算在「規劃與彙整（舊紀錄）」。從現在起每一次都會分開記。</p>' : '');
  wireBoard(box);
}

/* ---------- 團隊健檢 ---------- */
async function openHealth() {
  const sid = curId(), name = T()?.current()?.name || ''; if (!sid) return;
  const sub = '照「打造自己的 AI Agent 團隊」的方法檢查：分工、角色、分權、資料、模型、額度。紅色建議先處理，黃色有空再看。';
  const box = openBox(head(`團隊健檢 · ${esc(name)}`, sub) + '<div class="empty">檢查中…</div>');
  let r; try { r = await get(`/api/b/${sid}/health`); } catch (er) { box.querySelector('.empty').textContent = er.message; return; }
  const n = l => r.items.filter(x => x.level === l).length;
  box.innerHTML = head(`團隊健檢 · ${esc(name)}`, sub)
    + `<div class="score">${r.score}<small>分 · ${n('warn')} 個要處理、${n('tip')} 個建議、${n('ok')} 個沒問題</small></div>`
    + `<div class="hc">${r.items.map((x, i) => `<div class="hi ${x.level}"><span class="ic">${x.level === 'warn' ? '!' : x.level === 'tip' ? '?' : '✓'}</span><span class="t"><em>${esc(x.area)}</em>${esc(x.title)}</span>${x.fix ? `<button class="btn pri" data-fix="${i}">${esc(x.fix.label)}</button>` : ''}<span class="d">${esc(x.detail)}</span></div>`).join('')}</div>`;
  box.querySelectorAll('[data-fix]').forEach(b => b.onclick = async () => {
    const f = r.items[+b.dataset.fix].fix; b.disabled = true;
    const body = f.kind === 'planReview' ? { planReview: { dept: f.dept, mode: f.value } } : f.kind === 'deptPerm' ? { deptPerm: { dept: f.dept, level: f.value } } : { permMode: f.value };
    try { const v = await post(`/api/b/${sid}/autopilot`, body); T()?.apSet?.(sid, v); say('已改好：' + f.label); openHealth(); } catch (er) { b.disabled = false; say(er.message, 'err'); }
  });
}

window.TUNE = { parts: window.TUNE?.parts || [], open: k => k === 'cost' ? openBoard() : k === 'token' ? (boardTab = 'token', openToken()) : k === 'health' ? openHealth() : null, reload: load };

// 工具列（電競主題收在「設定」裡）：團隊健檢、花費看板；只有主機看得到，跟權限按鈕一起出現
const dock = document.getElementById('dock');
if (dock && !new URLSearchParams(location.search).get('review')) {
  const mk = (id, text, title, k) => { const b = document.createElement('button'); b.className = 'dk'; b.id = id; b.textContent = text; b.title = title; b.hidden = true; b.onclick = e => { e.stopPropagation(); window.TUNE.open(k); }; dock.insertBefore(b, dock.querySelector('.dsep')); return b; };
  const bs = [mk('dHealth', '團隊健檢', '照建置 AI 團隊的方法檢查這棟：分工、分權、資料、模型、額度', 'health'), mk('dCost', '花費看板', '各部門、各模型、各工作花了多少；團隊、大腦、語音用了多少 TOKEN', 'cost')];
  const perm = document.getElementById('dPerm');
  const sync = () => { const on = !!perm && !perm.hidden && !isShare(); for (const b of bs) if (b.hidden === on) b.hidden = !on; };
  sync(); setInterval(sync, 1500);
}
