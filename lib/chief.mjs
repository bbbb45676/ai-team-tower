// 總管審核：一個個部門審太慢，改成一次審完。
// 一輪有兩個以上部門時：等所有部門的方案都交上來，總管（PM）把各部門方案摘要成一頁；主管寫一段總意見＋每個部門各自的意見，按一次送出。
// 沒有部門要重寫＝全部核准一起送出；有改到意見的部門退回重寫（總意見和它自己的意見都沒改的不用重寫）。規則在 public/chief-core.js（畫面、伺服器共用）。
// server.mjs 只有一個掛接點：POST /api/tasks/:id/chief 交給 submit()；摘要由 observe() 看到任務更新時自己排。
import { chiefOn, chiefDecide, planDigest } from '../public/chief-core.js';

export function createChief({ tasks, buildings, deptsOf, engine, log = console.log }) {
  const bld = id => buildings.find(b => b.id === id) || {};
  const dn = (t, k) => deptsOf(bld(t.building))[k]?.name || k;
  const norm = s => String(s ?? '').replace(/\r/g, '').trim();
  const ensure = r => (r.chief ||= { general: '', depts: {}, sent: {}, log: [] });
  const running = new Set(); // 正在摘要的任務

  /* ---------- 送出 ---------- */
  // body：{ general, depts: { 部門: 意見 }, edits: { 部門: 主管改過的方案全文 } }
  async function submit(t, body = {}) {
    const r = t.rounds.at(-1);
    if (!chiefOn(r)) throw new Error('這一輪沒有在等總管審核的方案');
    const G = norm(body.general).slice(0, 8000), D = {};
    for (const k of Object.keys(r.depts)) D[k] = norm(body.depts?.[k]).slice(0, 8000);
    const x = chiefDecide(r, G, D);
    if (!x.can) throw new Error(x.waiting.length ? `${x.waiting.map(k => dn(t, k)).join('、')}還在寫方案，寫好再一起送出（或改意見，讓要重寫的部門先重寫）` : '沒有等審核的方案');
    const busy = [...x.asking].filter(k => x.rewrite.includes(k) || x.approveAll);
    if (busy.length) throw new Error(`${busy.map(k => dn(t, k)).join('、')}正在回答你的提問，等他答完再送出`);
    const c = ensure(r);
    c.general = G; c.depts = { ...c.depts, ...D };
    const rec = { at: Date.now(), general: G, depts: D, rewrite: x.rewrite, kept: x.approveAll ? [] : x.keep, approved: x.approveAll ? x.keep : [] };
    c.log = [...(c.log || []), rec].slice(-30);
    if (x.approveAll) {
      for (const k of x.keep) { const ed = body.edits?.[k]; await engine.review(t, k, 'approve', typeof ed === 'string' && ed.trim() ? { text: ed } : {}); }
      log(`[總管審核] ${t.title}：全部核准（${x.keep.map(k => dn(t, k)).join('、')}）`);
    } else {
      const names = ks => ks.map(k => dn(t, k)).join('、');
      for (const k of x.rewrite) {
        c.sent[k] = { general: G, own: D[k] };
        await engine.review(t, k, 'revise', { feedback: feedbackFor(t, k, G, D[k], x) });
      }
      log(`[總管審核] ${t.title}：${names(x.rewrite)}重寫${x.keep.length ? '，' + names(x.keep) + '不用重寫' : ''}`);
    }
    engine.pushTask(t);
    return { ok: true, ...x };
  }
  // 總管把意見分給部門：總意見每個部門都拿到，部門意見只給那個部門
  function feedbackFor(t, k, G, C, x) {
    const others = x.rewrite.filter(o => o !== k).map(o => dn(t, o)), kept = x.keep.map(o => dn(t, o));
    return [
      `【總管審核】主管一次看完這一輪所有部門的方案，由總管把意見分給各部門。`,
      G ? `主管的總意見（給所有部門；跟你們部門有關的部分都要照做，無關的可以略過）：\n「${G}」` : '',
      C ? `主管單獨給${dn(t, k)}的意見：\n「${C}」` : `主管這次沒有單獨給${dn(t, k)}意見，照總意見調整。`,
      others.length || kept.length ? `這次${others.length ? '一起重寫的還有：' + others.join('、') : '只有你們重寫'}${kept.length ? '；維持原方案、不重寫的：' + kept.join('、') : ''}。要跟其他部門配合或銜接的地方，寫在「需要其他部門配合」。` : '',
    ].filter(Boolean).join('\n\n');
  }

  /* ---------- 總管摘要 ---------- */
  // 等審核的部門和版本：變了才重新摘要
  const keyOf = r => Object.entries(r.depts).filter(([, d]) => d.status === 'review').map(([k, d]) => k + ':' + (d.planVersion || 1)).join(',');
  function want(t) {
    const r = t.rounds?.at(-1); if (!r || t.auto || !chiefOn(r)) return '';
    if (Object.values(r.depts).some(d => d.status === 'planning')) return ''; // 等大家都交上來
    const key = keyOf(r); return key && r.chief?.summary?.key !== key ? key : '';
  }
  async function summarize(t, key) {
    if (running.has(t.id) || !engine.runClaude) return;
    running.add(t.id);
    const r = t.rounds.at(-1), c = ensure(r);
    c.summarizing = Date.now(); c.summaryError = ''; engine.pushTask(t);
    const rev = Object.entries(r.depts).filter(([, d]) => d.status === 'review'), done = Object.entries(r.depts).filter(([, d]) => ['approved', 'done'].includes(d.status));
    const q3 = '"'.repeat(3);
    const prompt = `【總管摘要】主管要一次審完這一輪所有部門的方案，請你（總管）先把各部門的方案摘要成一頁給他看。這次只要整理，不用再讀專案檔案，也不要修改任何檔案。

整體需求（第 ${r.n} 輪）：
${q3}
${String(r.text || '').slice(0, 4000)}
${q3}
你當初的整體做法：${r.plan?.summary || ''}
執行順序：${(r.plan?.stages || []).map(g => g.map(k => dn(t, k)).join(' + ')).join(' → ')}
${done.length ? `已經核准的部門（不用摘要）：${done.map(([k]) => dn(t, k)).join('、')}\n` : ''}
各部門等審核的方案：
${rev.map(([k, d]) => `### ${k}｜${dn(t, k)}（第 ${d.planVersion || 1} 版）\n分工：${d.assignment || '（未註明）'}\n${String(d.plan || '').slice(0, 7000)}`).join('\n\n')}

請回傳 JSON（放在 \`\`\`json 區塊中），格式：
{
  "overall": "2~4 句：這一輪各部門合起來會做出什麼、整體方向對不對得上需求",
  "depts": { "部門代號": "2~4 條重點，每條一行、用「- 」開頭：要做什麼、交付什麼、會動到哪些檔案" },
  "conflicts": ["部門之間互相矛盾、重複、銜接不上或漏掉需求的地方（沒有就空陣列）"],
  "decide": ["需要主管拍板或補資料的事（沒有就空陣列）"]
}
部門代號只能用上面 ### 後面的代號。一律繁體中文，講白話、具體。`;
    try {
      const out = await engine.runClaude({ t, dept: null, prompt, mode: 'plan', resume: null, phaseName: '總管摘要各部門方案', label: ['整理各部門方案', '摘要好了'], model: engine.MODELS?.standard });
      const j = engine.extractJson(out.text);
      const ds = {}; for (const [k] of rev) ds[k] = String(j.depts?.[k] || '').trim() || planDigest(r.depts[k].plan);
      c.summary = { key, at: Date.now(), overall: String(j.overall || '').trim(), depts: ds, conflicts: (Array.isArray(j.conflicts) ? j.conflicts : []).map(String).filter(Boolean).slice(0, 8), decide: (Array.isArray(j.decide) ? j.decide : []).map(String).filter(Boolean).slice(0, 8) };
    } catch (e) {
      c.summaryError = String(e.message || e).slice(0, 200);
      c.summary = { key, at: Date.now(), local: true, overall: '', depts: Object.fromEntries(rev.map(([k, d]) => [k, planDigest(d.plan)])), conflicts: [], decide: [] };
      log(`[總管審核] ${t.title}：摘要失敗，先用方案的目標段（${c.summaryError}）`);
    }
    c.summarizing = 0; running.delete(t.id); engine.pushTask(t);
  }
  // 任務有更新：看要不要（重新）摘要。等目前這次推完再排，免得在別人的 pushTask 裡面又 push
  function observe(type, data) {
    if (type !== 'task' || !data?.id || running.has(data.id)) return;
    const t = tasks.get(data.id); if (!t) return;
    const key = want(t); if (key) setImmediate(() => { if (want(t) === key) summarize(t, key).catch(e => { running.delete(t.id); log('[總管審核] 摘要出錯：' + e.message); }); });
  }
  // 大樓重開：上次摘要到一半的標記清掉（不然畫面一直顯示「整理中」）
  for (const t of tasks.values()) { const c = t.rounds?.at(-1)?.chief; if (c?.summarizing) c.summarizing = 0; }

  /* ---------- 給其他畫面用的整理 ---------- */
  function view(t) {
    const r = t.rounds?.at(-1); if (!r || !chiefOn(r)) return null;
    const c = r.chief || {}, s = c.summary || null, stale = !!s && s.key !== keyOf(r);
    return {
      task: t.id, round: r.n, general: c.general || '', summarizing: !!c.summarizing, summaryError: c.summaryError || '',
      summary: s ? { overall: s.overall, conflicts: s.conflicts, decide: s.decide, local: !!s.local, stale } : null,
      depts: Object.entries(r.depts).map(([k, d]) => ({ dept: k, deptName: dn(t, k), status: d.status, version: d.planVersion || 1, asking: !!d.asking,
        own: c.depts?.[k] || '', sent: c.sent?.[k] || { general: '', own: '' }, summary: s?.depts?.[k] || (d.plan ? planDigest(d.plan) : '') })),
      lastSubmit: c.log?.at(-1) || null,
    };
  }
  return { submit, observe, view, on: t => chiefOn(t.rounds?.at(-1)), decide: (t, g, d) => chiefDecide(t.rounds.at(-1), g, d) };
}
