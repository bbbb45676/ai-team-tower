// 總管審核的規則。大樓網頁和伺服器（lib/chief.mjs）共用這一份，兩邊算出來的結果才會一樣。
// 一輪有兩個以上部門時，主管可以在「總管審核」一次看完：總管摘要所有部門，主管寫一段總意見＋每個部門各自的意見，按一次送出。
// 規則：
//   - 一個部門要重寫＝總意見或它自己的意見，跟它上次收到的不一樣（而且不是空的）。都沒改的部門不用重寫。
//   - 沒有任何部門要重寫＝等審核的方案全部核准，一起送出（照 PM 排的順序執行）。
//   - 有部門要重寫時，其他沒改到的部門方案留著不動，等重寫的回來，下一次送出再一起核准（還有部門在寫時不能全部核准）。
// r.chief（存在這一輪）：general／depts＝上次送出時框裡的意見（框裡預設顯示這個）；sent[部門]＝那個部門上次收到的 { general, own }（比對用）

export const CHIEF_TAB = '__chief';
const norm = s => String(s ?? '').replace(/\r/g, '').trim();

// 這一輪要不要有總管審核：兩個以上部門，而且還有部門在等審核
export function chiefOn(r) {
  const ds = Object.values(r?.depts || {});
  // 用過總管審核、部門都在重寫的時候也留著（不然畫面一下子不見）
  return !!r?.plan && ds.length >= 2 && (ds.some(d => d.status === 'review') || (!!r.chief?.log?.length && ds.some(d => d.status === 'planning'))) && !['running', 'done', 'cancelled'].includes(r.status);
}

// 照框裡的意見，算送出時每個部門會怎樣
// 回 { rewrite: [部門], keep: [部門], waiting: [還在寫的部門], approveAll, can（按得下去）, asking: [正在回答提問的部門] }
export function chiefDecide(r, general, depts = {}) {
  const c = r?.chief || {}, G = norm(general), out = { rewrite: [], keep: [], waiting: [], asking: [], approveAll: false };
  for (const [k, d] of Object.entries(r?.depts || {})) {
    if (d.status === 'planning') { out.waiting.push(k); continue; }
    if (d.status !== 'review') continue;
    if (d.asking) out.asking.push(k);
    const s = c.sent?.[k] || {}, C = norm(depts[k]);
    if ((G && G !== norm(s.general)) || (C && C !== norm(s.own))) out.rewrite.push(k); else out.keep.push(k);
  }
  out.approveAll = !out.rewrite.length && out.keep.length > 0 && !out.waiting.length; // 還有部門在寫：等它寫好再一起核准
  out.can = out.rewrite.length > 0 || out.approveAll;
  return out;
}

// 框裡預設的字：上次送出的意見
export const chiefGeneral = r => String(r?.chief?.general || '');
export const chiefOwn = (r, k) => String(r?.chief?.depts?.[k] || '');

// 沒有總管摘要時（還在整理、整理失敗、模擬模式）先用的：方案「目標」段的前三行＋會動到幾個檔案
export function planDigest(plan) {
  const s = String(plan || ''), sec = name => { const m = s.match(new RegExp('^#{2,3}\\s*' + name + '[^\\n]*\\n([\\s\\S]*?)(?=^#{1,3}\\s|$(?![\\s\\S]))', 'm')); return m ? m[1] : ''; };
  const lines = t => t.split('\n').map(x => x.replace(/^\s*(?:[-*+]|\d+[.)、])\s*/, '').trim()).filter(Boolean);
  let goal = lines(sec('目標')).slice(0, 3);
  if (!goal.length) goal = lines(s.replace(/^#.*$/gm, '')).slice(0, 2);
  const files = lines(sec('會新增或修改的檔案')).length;
  return goal.map(x => '- ' + x.slice(0, 120)).join('\n') + (files ? `\n- 會動到 ${files} 個檔案` : '');
}

// 送出按鈕上的字、每個部門旁邊的標記
export function chiefLabel(x, name = k => k) {
  if (x.approveAll) return `全部核准送出（${x.keep.length} 份）`;
  if (!x.rewrite.length) return x.waiting.length ? `等${x.waiting.map(name).join('、')}寫好再一起送出` : '沒有等審核的方案';
  return `送出：${x.rewrite.map(name).join('、')}重寫` + (x.keep.length ? `，${x.keep.map(name).join('、')}不用重寫` : '');
}
export const chiefMark = (x, k) => x.rewrite.includes(k) ? ['rw', '會重寫'] : x.keep.includes(k) ? (x.approveAll ? ['ok', '會核准'] : ['keep', '不用重寫']) : x.waiting.includes(k) ? ['busy', '寫方案中'] : ['etc', ''];
