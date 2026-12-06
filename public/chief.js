// 大樓任務面板裡的「總管審核」。
// public/index.html 的 taskHTML 只有一個掛接點：window.__towerChief.html(t, r, 工具) 有回東西就放在各部門卡片上面（取代「全部照原方案核准」）。
// 規則在 chief-core.js（畫面、伺服器共用）：總意見或部門意見有改的部門才重寫；都沒改＝全部核准一起送出。
import { chiefOn, chiefDecide, chiefGeneral, chiefOwn, chiefLabel, chiefMark, planDigest } from './chief-core.js';

let H = null; // index.html 傳進來的：DEPT、esc、md、svg、drafts、dv
const gid = (t, r) => `fb-chief-${t.id}-r${r.n}-g`, did = (t, r, k) => `fb-chief-${t.id}-r${r.n}-${k}`; // fb- 開頭：index.html 會自動記住框裡打的字
const val = (id, dflt) => { const el = document.getElementById(id); return el ? el.value : H?.drafts?.[id] ?? dflt; };
const name = k => H?.DEPT?.[k]?.name || k;
const STL = `
.chief { border: 1.5px solid var(--accent, #4a7bd0); border-radius: 14px; padding: 14px 14px 12px; }
.chief .chead { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; } .chief .chead h3 { margin: 0; }
.chief .csum { margin: 8px 0 4px; } .chief .csum .md p:first-child { margin-top: 0; }
.chief .clist { margin: 6px 0 0; padding-left: 18px; font-size: 13px; } .chief .clist li { margin: 2px 0; }
.chief .ck { font-size: 12px; font-weight: 700; margin-top: 8px; opacity: .8; }
.chief .cdept { border-top: 1px dashed var(--line, #ddd); padding: 10px 0 2px; margin-top: 10px; }
.chief .cdept .ch { display: flex; align-items: center; gap: 8px; } .chief .cdept .ch b { font-size: 14px; }
.chief .cdept .ch .csw { display: inline-block; width: 10px; height: 10px; border-radius: 3px; background: var(--i, #888); flex: none; }
.chief .cdept .md { font-size: 13px; margin: 4px 0 6px; }
.chief .cm { margin-left: auto; font-size: 12px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: var(--surface-2, #f1f1f1); color: var(--muted, #777); }
.chief .cm.rw { background: #fde7c8; color: #9a5b00; } .chief .cm.ok { background: #d6f1df; color: #23744a; } .chief .cm.keep { background: #e3ecfa; color: #34609e; }
.chief textarea { width: 100%; box-sizing: border-box; }
.chief .cfoot { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 12px; } .chief .cfoot .btn { margin-left: auto; }
.chief .crule { font-size: 12px; margin: 8px 0 0; }
.share .chief textarea, .share .chief [data-chief] { display: none !important; }
.share `;
document.head.append(Object.assign(document.createElement('style'), { textContent: STL }));

function html(t, r, h) {
  H = h; if (!chiefOn(r)) return '';
  const { esc, md, dv } = h, c = r.chief || {}, s = c.summary, ks = Object.keys(r.depts);
  const curKey = Object.entries(r.depts).filter(([, d]) => d.status === 'review').map(([k, d]) => k + ':' + (d.planVersion || 1)).join(',');
  const waiting = ks.filter(k => r.depts[k].status === 'planning');
  const G = val(gid(t, r), chiefGeneral(r)), D = Object.fromEntries(ks.map(k => [k, val(did(t, r, k), chiefOwn(r, k))])), x = chiefDecide(r, G, D);
  let sum;
  if (c.summarizing) sum = `<p class="sub">總管正在整理各部門的方案…（先看下面每個部門的目標）</p>`;
  else if (waiting.length && !s) sum = `<p class="sub">等${waiting.map(name).join('、')}寫好方案，總管就會整理摘要。</p>`;
  else if (s) sum = `${s.key !== curKey ? `<p class="sub">方案有更新${waiting.length ? `，等${waiting.map(name).join('、')}寫好` : ''}，總管會重新整理；下面先是上一次的摘要。</p>` : ''}${s.overall ? `<div class="md">${md(s.overall)}</div>` : ''}${s.local ? `<p class="sub">總管摘要沒有成功${c.summaryError ? '（' + esc(c.summaryError) + '）' : ''}，下面先列各部門方案的目標。</p>` : ''}
    ${s.conflicts?.length ? `<div class="ck">部門之間要注意</div><ul class="clist">${s.conflicts.map(v => `<li>${esc(v)}</li>`).join('')}</ul>` : ''}
    ${s.decide?.length ? `<div class="ck">要你決定或補的</div><ul class="clist">${s.decide.map(v => `<li>${esc(v)}</li>`).join('')}</ul>` : ''}`;
  else sum = '';
  const rows = ks.map(k => {
    const d = r.depts[k], st = { review: '待審核', planning: '寫方案中', approved: '已核准', error: '失敗' }[d.status] || d.status, m = chiefMark(x, k);
    const body = s?.depts?.[k] && s.key === curKey ? s.depts[k] : d.plan ? planDigest(d.plan) : '';
    const box = ['review', 'planning'].includes(d.status) ? `<textarea id="${did(t, r, k)}" data-chief-in="${esc(t.id)}" rows="2" placeholder="只給${esc(name(k))}的意見（不寫＝只看總意見）">${esc(D[k])}</textarea>` : '';
    return `<div class="cdept" style="${dv(k)}"><div class="ch"><span class="csw"></span><b>${esc(name(k))}</b><span class="sub" style="margin:0">${st}${d.planVersion ? ' · v' + d.planVersion : ''}${d.asking ? ' · 回答提問中' : ''}</span>
      <span class="cm ${m[0]}" data-cm="${esc(t.id)}:${esc(k)}"${m[1] ? '' : ' hidden'}>${m[1]}</span>${d.plan ? `<button class="btn link" data-chief="goto" data-dept="${esc(k)}">看全文</button>` : ''}</div>
      ${body ? `<div class="md">${md(body)}</div>` : ''}${box}</div>`;
  }).join('');
  const last = c.log?.at(-1);
  return `<section class="chief" data-chief-task="${esc(t.id)}"><div class="chead"><h3>總管審核</h3><span class="sub" style="margin:0">${ks.length} 個部門一次看完，寫完意見按一次送出</span></div>
    <div class="csum">${sum}</div>
    <label class="lbl" for="${gid(t, r)}">總意見（總管會分給所有部門）</label><textarea id="${gid(t, r)}" data-chief-in="${esc(t.id)}" rows="3" placeholder="例如：整體改成深色系；這次先不做會員功能">${esc(G)}</textarea>
    ${rows}
    <div class="cfoot"><span class="sub" style="margin:0" data-cnote="${esc(t.id)}">${note(x)}</span><button class="btn pri" data-chief="send" data-tid="${esc(t.id)}"${x.can ? '' : ' disabled'}>${esc(chiefLabel(x, name))}</button></div>
    <p class="sub crule">總意見或某個部門的意見有改，那個部門才退回重寫；都沒改就是全部核准。單獨看某一份、提問或改方案內容，用下面各部門的卡片。${last ? `<br>上次送出：${new Date(last.at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}・${last.approved.length ? '全部核准' : `${last.rewrite.map(name).join('、')}重寫`}` : ''}</p></section>`;
}
const note = x => x.asking.length ? `${x.asking.map(name).join('、')}正在回答提問` : x.waiting.length ? `${x.waiting.map(name).join('、')}還在寫，寫好再一起看` : '';

// 打字時：按鈕上的字、每個部門旁邊「會重寫／不用重寫／會核准」跟著換（不重畫整個面板，免得打字被打斷）
function refresh(tid) {
  const t = window.TOWER?.task(tid), r = t?.rounds?.at(-1); if (!r || !H) return;
  const ks = Object.keys(r.depts), x = chiefDecide(r, val(gid(t, r), chiefGeneral(r)), Object.fromEntries(ks.map(k => [k, val(did(t, r, k), chiefOwn(r, k))])));
  for (const k of ks) { const el = document.querySelector(`[data-cm="${CSS.escape(tid + ':' + k)}"]`); if (!el) continue; const m = chiefMark(x, k); el.className = 'cm ' + m[0]; el.textContent = m[1]; el.hidden = !m[1]; }
  const b = document.querySelector(`[data-chief="send"][data-tid="${CSS.escape(tid)}"]`); if (b) { b.textContent = chiefLabel(x, name); b.disabled = !x.can; }
  const n = document.querySelector(`[data-cnote="${CSS.escape(tid)}"]`); if (n) n.textContent = note(x);
}
document.addEventListener('input', e => { const tid = e.target.dataset?.chiefIn; if (tid) refresh(tid); });

async function send(el) {
  const tid = el.dataset.tid, t = window.TOWER?.task(tid), r = t?.rounds?.at(-1); if (!r) return;
  const ks = Object.keys(r.depts), general = val(gid(t, r), chiefGeneral(r)), depts = Object.fromEntries(ks.map(k => [k, val(did(t, r, k), chiefOwn(r, k))]));
  const x = chiefDecide(r, general, depts);
  // 全部核准時，部門卡片裡主管改過的方案（原始 Markdown）一起帶上
  const edits = {}; if (x.approveAll) for (const k of x.keep) { const v = H?.drafts?.[`plan-${tid}-${k}`]; if (v !== undefined && v !== r.depts[k].plan) edits[k] = v; }
  el.disabled = true;
  try {
    const j = await window.TOWER.api(`/api/tasks/${tid}/chief`, { general, depts, edits });
    const res = j.chiefResult || x;
    if (res.approveAll) for (const k of res.keep) delete H.drafts[`plan-${tid}-${k}`];
    window.TOWER.notify(res.approveAll ? `已全部核准（${res.keep.map(name).join('、')}）` : `已退回重寫：${res.rewrite.map(name).join('、')}${res.keep.length ? `；${res.keep.map(name).join('、')}不用重寫` : ''}`, 'ok');
  } catch (e) { window.TOWER.notify(e.message); el.disabled = false; }
}
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-chief]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  if (b.dataset.chief === 'send') return send(b);
  if (b.dataset.chief === 'goto') { // 捲到那個部門的卡片
    const nm = name(b.dataset.dept), card = [...document.querySelectorAll('.dcard')].find(c => c.querySelector('.dhead b')?.textContent === nm);
    card?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}, true);

window.__towerChief = { html };
