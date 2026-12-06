// 團隊調校（擁有者 2026-11-29：照「打造自己的 AI Agent 團隊」簡報大綱優化大樓）
//   1. 部門權限分級：每個部門可以設「只讀／可寫檔／可跑指令」，執行時照這個收緊工具（規劃本來就只讀）
//   2. 信任一級一級給：設成「必定審查」的部門，連續 3 次你沒改就核准，問你要不要改成「直接執行」
//   3. 退回意見記成規則：你退回方案寫的意見，改好核准後問要不要記進那個部門的手冊，以後每次都照做
//   4. 長對話自動換新：接續的對話太長（預設 10 萬 token）就開新對話，只帶交接重點，省額度
//   5. 花費紀錄：每跑一次 AI 記一筆（誰、什麼模型、花多少），花費看板用
//   6. 團隊健檢：照大綱的地雷檢查這棟大樓，列出建議，能一鍵改的附按鈕
// server.mjs 只留掛接點；資料放在專案的 .tower/（花費紀錄 cost-ledger.jsonl、建議 tune.json），規則寫進部門手冊。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createTokens, tokCounter } from './team-tokens.mjs'; // TOKEN 計量

export const DEPT_PERMS = ['read', 'write', 'full'];
export const DEPT_PERM_LABEL = { read: '只讀', write: '可寫檔', full: '可跑指令' };
export const DEPT_PERM_DESC = {
  read: '執行時也只能讀檔、查資料，不能改檔、不能跑指令；要改的東西寫在報告裡交給別的部門',
  write: '可以改專案裡的檔案，但不能跑終端機指令',
  full: '照整棟的權限模式（可以改檔；指令依權限模式批准）',
};
const RULES_HEAD = '## 主管交代過的規則';
const TRUST_AT = 3;          // 連續幾次沒改就核准，開始建議改成直接執行
const TRUST_AGAIN = 5;       // 你說「先不用」之後，再連續幾次才再問
const id8 = () => crypto.randomBytes(5).toString('hex');
const day = ts => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function createTune({ CFG, buildings, tasks, deptsOf, apState, apSave, towerDir, emit, planModeOf, permOf, budgetOf, levelOf, routinesOf, routineTier, MODELS, READ_TOOLS, WRITE_TOOLS, configDirs, log = console.log }) {
  const bld = id => buildings.find(b => b.id === id);

  /* ---------- 1. 部門權限 ---------- */
  function deptPermOf(b, dept) {
    if (!b || !dept) return 'full';
    const v = apState(b).deptPerm?.[dept] || deptsOf(b)[dept]?.perm;
    return DEPT_PERMS.includes(v) ? v : 'full';
  }
  // runClaudeInner 組好 options 之後呼叫；只在執行階段收緊
  function lockTools(b, dept, options, planning) {
    if (planning || !dept) return null;
    const lv = deptPermOf(b, dept); if (lv === 'full') return null;
    const shell = ['Bash', 'PowerShell'];
    if (lv === 'read') options.allowedTools = options.allowedTools.filter(x => !WRITE_TOOLS.includes(x));
    options.disallowedTools = [...new Set([...(options.disallowedTools || []), ...shell, ...(lv === 'read' ? WRITE_TOOLS : [])])];
    options.systemPrompt.append += `\n\n## 你的部門權限（大樓設定）：${DEPT_PERM_LABEL[lv]}\n${DEPT_PERM_DESC[lv]}。需要超出權限的動作時，不要繞路，寫在報告的「未完成或待確認」交給主管或有權限的部門。`;
    return lv;
  }

  /* ---------- 建議（信任、規則）：存在 .tower/tune.json，主管不在線也不會漏 ---------- */
  const tuneFile = b => path.join(towerDir(b), 'tune.json');
  const cache = new Map();
  function tuneState(b) {
    if (cache.has(b.id)) return cache.get(b.id);
    let s = {}; try { s = JSON.parse(fs.readFileSync(tuneFile(b), 'utf8')) || {}; } catch {}
    s.trust ||= {}; s.pending ||= []; s.lessons ||= [];
    cache.set(b.id, s); return s;
  }
  function tuneSave(b) { try { fs.mkdirSync(towerDir(b), { recursive: true }); fs.writeFileSync(tuneFile(b), JSON.stringify(tuneState(b), null, 1)); } catch (e) { log('團隊調校存檔失敗：' + e.message); } }
  const view = b => ({ pending: tuneState(b).pending, trust: tuneState(b).trust });
  function offer(b, item) {
    const s = tuneState(b);
    s.pending = s.pending.filter(x => !(x.kind === item.kind && x.dept === item.dept && x.kind === 'trust')); // 同一個部門的信任建議只留一個
    s.pending.push({ id: id8(), at: Date.now(), ...item });
    if (s.pending.length > 40) s.pending = s.pending.slice(-40);
    tuneSave(b); emit('tune', { building: b.id, ...view(b) });
  }

  /* ---------- 2＋3. 核准、退回時呼叫 ---------- */
  // kind：approve（manual＝主管自己核准，不是直接執行或免審）／revise
  function onReview(t, dept, kind, { manual = false, edited = false, d = {} } = {}) {
    const b = bld(t.building); if (!b || t.auto || !deptsOf(b)[dept]) return;
    const s = tuneState(b), x = s.trust[dept] ||= { streak: 0 };
    const name = deptsOf(b)[dept].name || dept;
    if (kind === 'revise') { x.streak = 0; x.snooze = 0; tuneSave(b); return; }
    if (kind !== 'approve' || !manual) return;
    const revisedThisRound = (d.feedback || []).length > 0;
    if (edited || revisedThisRound) x.streak = 0; else x.streak++;
    x.lastAt = Date.now();
    // 信任：設成必定審查、連續幾次都沒改
    if (planModeOf(b, dept) === 'review' && x.streak >= Math.max(TRUST_AT, x.snooze || 0)) {
      offer(b, { kind: 'trust', dept, deptName: name, streak: x.streak, text: `${name}的方案已經連續 ${x.streak} 次你沒改就核准，要不要改成「直接執行」？之後方案寫好就直接做；交辦時說「先給我看」照樣會審。` });
      x.snooze = x.streak + TRUST_AGAIN;
    }
    // 規則：這一輪有退回過、而且還沒問過
    if (revisedThisRound && !d.lessonOffered) {
      d.lessonOffered = true;
      const fb = d.feedback.map(f => String(f.text || '').trim()).filter(Boolean);
      if (fb.length) offer(b, { kind: 'lesson', dept, deptName: name, task: t.id, taskTitle: t.title, feedback: fb, text: draftRule(fb) });
    }
    tuneSave(b);
  }
  // 把退回意見整理成一條草稿（主管可以在對話框改）；不叫 AI，省額度
  function draftRule(fb) {
    const s = fb.map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
    return (s.length === 1 ? s[0] : s.map((x, i) => `${i + 1}. ${x}`).join('\n')).slice(0, 1200);
  }

  /* ---------- 規則寫進部門手冊（規則層：你可以直接打開手冊改） ---------- */
  function rulesFile(b, dept) {
    const d = deptsOf(b)[dept] || {};
    if (d.handbook) return path.resolve(b.dir, d.handbook);
    return path.join(towerDir(b), 'rules', `${dept}.md`);
  }
  function rulesOf(b, dept) {
    let raw = ''; try { raw = fs.readFileSync(rulesFile(b, dept), 'utf8'); } catch { return []; }
    const i = raw.indexOf(RULES_HEAD); if (i < 0) return [];
    const body = raw.slice(i + RULES_HEAD.length).split(/\n## /)[0];
    return body.split('\n').map(x => x.replace(/^\s*[-*]\s+/, '').trim()).filter(x => x && !x.startsWith('（') && !x.startsWith('>'));
  }
  function addRule(b, dept, text, from = '') {
    const f = rulesFile(b, dept), d = deptsOf(b)[dept] || {};
    const line = String(text || '').replace(/\r/g, '').split('\n').map(x => x.replace(/^\s*(?:[-*]|\d+[.、])\s*/, '').trim()).filter(Boolean);
    if (!line.length) throw new Error('規則不能是空的');
    let raw = ''; try { raw = fs.readFileSync(f, 'utf8'); } catch { raw = `# ${d.name || dept}手冊\n`; }
    const stamp = `（${day(Date.now())}${from ? '，' + from : ''}）`;
    const add = line.map(x => `- ${x} ${stamp}`).join('\n');
    if (raw.includes(RULES_HEAD)) {
      const i = raw.indexOf(RULES_HEAD) + RULES_HEAD.length, rest = raw.slice(i), j = rest.search(/\n## /);
      raw = j < 0 ? raw.trimEnd() + '\n' + add + '\n' : raw.slice(0, i) + rest.slice(0, j).trimEnd() + '\n' + add + '\n' + rest.slice(j);
    } else raw = raw.trimEnd() + `\n\n${RULES_HEAD}\n> 主管退回方案時講過的話，大樓會在每次工作時提醒這個部門。可以直接改這一段。\n${add}\n`;
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, raw);
    return path.relative(b.dir, f).replace(/\\/g, '/');
  }
  // 放進部門的系統提示（deptExtra 後面）
  function rulesNote(b, dept) {
    const r = rulesOf(b, dept); if (!r.length) return '';
    return `\n\n${RULES_HEAD}（一定要照做，這是主管以前退回方案時講過的）\n${r.slice(-30).map(x => '- ' + x).join('\n')}`;
  }

  // 主管回覆建議：POST /api/b/:id/tune { id, action: 'accept'|'dismiss', text? }
  function answer(b, body = {}) {
    const s = tuneState(b), it = s.pending.find(x => x.id === body.id);
    if (!it) throw new Error('這個建議已經處理過了');
    let msg = '';
    if (body.action === 'accept') {
      if (it.kind === 'trust') { const st = apState(b); st.planReview = { ...(st.planReview || {}), [it.dept]: 'direct' }; apSave(b); msg = `${it.deptName}：方案改成直接執行`; }
      else if (it.kind === 'lesson') { const f = addRule(b, it.dept, body.text ?? it.text, it.taskTitle ? `「${String(it.taskTitle).slice(0, 20)}」退回時` : ''); s.lessons.push({ at: Date.now(), dept: it.dept, file: f }); msg = `已記進${it.deptName}的手冊（${f}）`; }
    } else msg = '先不用';
    s.pending = s.pending.filter(x => x !== it); tuneSave(b);
    emit('tune', { building: b.id, ...view(b) });
    return { ok: true, msg, ...view(b) };
  }

  /* ---------- 4. 長對話自動換新 ---------- */
  const CTX_LIMIT = CFG.freshContextTokens === undefined ? 100000 : +CFG.freshContextTokens || 0;
  // 從 assistant 訊息的 usage 算目前對話多長（每次呼叫模型時送進去的 token 數）
  const ctxOfUsage = u => u ? (+u.input_tokens || 0) + (+u.cache_read_input_tokens || 0) + (+u.cache_creation_input_tokens || 0) : 0;
  function noteCtx(t, sid, tokens) { if (!sid || !tokens) return; t.ctx = t.ctx || {}; t.ctx[sid] = tokens; const ks = Object.keys(t.ctx); if (ks.length > 40) delete t.ctx[ks[0]]; }
  function tooLong(t, sid) { return !!(CTX_LIMIT && sid && t.ctx?.[sid] > CTX_LIMIT) ? t.ctx[sid] : 0; }

  /* ---------- 5. 花費紀錄 ---------- */
  const ledgerFile = b => path.join(towerDir(b), 'cost-ledger.jsonl');
  function record(b, e) {
    if (!b || !buildings.includes(b)) return; // 設計中的大樓不記
    if (!(+e.cost > 0) && !e.fresh && !e.tok) return; // 沒花錢的（模擬模式、被取消）不記
    try { fs.mkdirSync(towerDir(b), { recursive: true }); backfill(b); fs.appendFileSync(ledgerFile(b), JSON.stringify(e) + '\n'); } catch {}
  }
  // 第一次開花費紀錄時，把以前任務和例行工作留下的數字補進來（任務的規劃、PM 只有總數，算在「規劃與彙整」）
  function backfill(b) {
    const f = ledgerFile(b); if (fs.existsSync(f)) return;
    const rows = [];
    for (const t of tasks.values()) {
      if (t.building !== b.id) continue;
      let deptSum = 0;
      for (const r of t.rounds || []) for (const [k, d] of Object.entries(r.depts || {})) if (+d.cost > 0) { deptSum += +d.cost; rows.push({ at: d.doneAt || t.doneAt || t.createdAt || Date.now(), kind: 'task', task: t.id, title: t.title, who: k, model: d.model || '', phase: '執行方案', cost: +d.cost, old: 1 }); }
      const rest = (+t.cost || 0) - deptSum;
      if (rest > 0.0001) rows.push({ at: t.doneAt || t.createdAt || Date.now(), kind: 'task', task: t.id, title: t.title, who: 'plan', model: '', phase: '規劃與彙整', cost: rest, old: 1 });
    }
    for (const x of apState(b).runs || []) if (+x.cost > 0) rows.push({ at: x.endedAt || x.startedAt || Date.parse(x.date) || Date.now(), kind: 'auto', task: x.id, title: x.title || x.routine || '例行工作', who: x.dept || 'pm', model: x.model || '', phase: '例行工作', cost: +x.cost, old: 1 });
    rows.sort((a, z) => a.at - z.at);
    fs.writeFileSync(f, rows.map(x => JSON.stringify(x)).join('\n') + (rows.length ? '\n' : ''));
  }
  function readLedger(b, since) {
    backfill(b);
    let raw = ''; try { raw = fs.readFileSync(ledgerFile(b), 'utf8'); } catch { return []; }
    const out = []; for (const s of raw.split('\n')) { if (!s) continue; try { const e = JSON.parse(s); if (e.at >= since) out.push(e); } catch {} }
    return out;
  }
  const tierOf = m => { const s = String(m || ''); if (!s) return '未記錄'; for (const [k, v] of Object.entries(MODELS)) if (v && s === v) return { plan: '大腦級', heavy: '大腦級', standard: '主力級', light: '快速級' }[k] || k; if (/opus/i.test(s)) return '大腦級'; if (/sonnet/i.test(s)) return '主力級'; if (/haiku/i.test(s)) return '快速級'; return s; };
  const tokens = createTokens({ tasks, deptsOf, towerDir, readLedger, tierOf, ...(configDirs ? { configDirs } : {}), log });
  function costReport(b, days = 7) {
    days = [1, 7, 30, 90].includes(+days) ? +days : 7;
    const since = Date.now() - days * 864e5, rows = readLedger(b, since), D = deptsOf(b);
    const who = k => k === 'pm' ? (b.pm?.name || '總管') : k === 'plan' ? '規劃與彙整（舊紀錄）' : D[k]?.name || k;
    const add = (m, k, e) => { const x = m.get(k) || { name: k, cost: 0, runs: 0 }; x.cost += +e.cost || 0; x.runs++; m.set(k, x); return x; };
    const byDept = new Map(), byModel = new Map(), byKind = new Map(), byItem = new Map(), byDay = new Map();
    let total = 0, fresh = 0, saved = 0;
    for (const e of rows) {
      total += +e.cost || 0;
      add(byDept, who(e.who), e);
      add(byModel, e.model ? e.model + '｜' + tierOf(e.model) : e.old ? '舊紀錄沒記模型' : '預設模型', e);
      add(byKind, e.kind === 'auto' ? '例行工作' : e.kind === 'setup' ? '設計大樓' : '交辦的需求', e);
      const it = add(byItem, (e.kind === 'auto' ? '⟳ ' : '') + String(e.title || '').replace(/^自動：/, ''), e); it.kind = e.kind;
      add(byDay, day(e.at), e);
      if (e.fresh) { fresh++; saved += +e.fresh || 0; }
    }
    const list = m => [...m.values()].map(x => ({ ...x, cost: +x.cost.toFixed(4) })).sort((a, z) => z.cost - a.cost);
    const daysList = []; for (let i = days - 1; i >= 0; i--) { const k = day(Date.now() - i * 864e5); daysList.push({ day: k, cost: +(byDay.get(k)?.cost || 0).toFixed(4), runs: byDay.get(k)?.runs || 0 }); }
    const tips = [];
    const top = list(byItem)[0];
    if (top && total > 0 && top.cost / total > 0.4 && top.runs > 2) tips.push(`「${top.name.replace(/^⟳ /, '')}」占了 ${Math.round(top.cost / total * 100)}%，看看能不能改用便宜一級的模型，或沒變動就跳過。`);
    const brain = list(byModel).filter(x => x.name.endsWith('大腦級')).reduce((s, x) => s + x.cost, 0);
    if (total > 0 && brain / total > 0.6) tips.push(`大腦級模型占了 ${Math.round(brain / total * 100)}%。例行、照做的工作可以交給主力級或快速級。`);
    if (fresh) tips.push(`這段時間有 ${fresh} 次對話太長，自動開新對話接手。`);
    return { days, since, total: +total.toFixed(4), runs: rows.length, byDept: list(byDept), byModel: list(byModel), byKind: list(byKind), byItem: list(byItem).slice(0, 12), byDay: daysList, tips, budgetUsd: budgetOf(b), perRun: CFG.maxBudgetUsdPerRun || 0, hasOld: rows.some(x => x.old) };
  }

  /* ---------- 6. 團隊健檢 ---------- */
  // 只看部門名稱和一句話職責（角色設定全文常常提到平台名稱，會誤判）
  const OUTWARD = /發文|發布|發佈|客服|對外|公關|業務|回覆|回信|寄信|投放|廣告|社群經營/;
  const GATE = /核可|審核|審查|給我看|給擁有者看|擁有者確認|主管確認|批准|去AI化/;
  const READER = /研究|調查|分析|情報|市調|顧問|巡查|觀察|資料蒐集|蒐集/;
  function healthCheck(b) {
    const D = deptsOf(b), ids = Object.keys(D), items = [];
    const add = (level, area, title, detail, fix) => items.push({ level, area, title, detail, ...(fix ? { fix } : {}) });
    const exists = rel => { try { return !!rel && fs.existsSync(path.resolve(b.dir, rel)); } catch { return false; } };
    const read = rel => { try { return fs.readFileSync(path.resolve(b.dir, rel), 'utf8'); } catch { return ''; } };
    const txt = id => [D[id].name, D[id].description, D[id].brief].join(' ');
    // 分工
    if (ids.length > 8) add('tip', '分工', `部門有 ${ids.length} 個，偏多`, '分太細的話，交接的時間會比做事還多。可以把產出物相近的部門合併。');
    else if (ids.length < 2) add('tip', '分工', '只有一個部門', '流程短的話一個就夠；流程長、要互相審，再拆成 3～5 個。');
    else add('ok', '分工', `${ids.length} 個部門`, '數量合適（建議 3～8 個）。');
    const noAgent = ids.filter(id => !D[id].agentFile || !exists(D[id].agentFile));
    if (noAgent.length && b.deptMap) add('warn', '角色', `${noAgent.map(id => D[id].name).join('、')}沒有角色設定檔`, '角色設定寫清楚是誰、負責什麼、不做什麼、口吻，輸出才會穩定。');
    const noHb = ids.filter(id => !D[id].handbook || !exists(D[id].handbook));
    if (noHb.length && b.deptMap) add('warn', '資料', `${noHb.map(id => D[id].name).join('、')}沒有手冊`, '手冊是規則層：負責範圍、輸入、產出、交給誰、要擁有者核可的事。沒寫下來，每次都要重講。');
    const noGate = ids.filter(id => D[id].handbook && exists(D[id].handbook) && !/核可|審核|批准|給我看|擁有者確認/.test(read(D[id].handbook)));
    if (noGate.length) add('tip', '分權', `${noGate.map(id => D[id].name).join('、')}的手冊沒寫「要擁有者核可的事」`, '寫清楚哪些事一定要你看過，部門才知道什麼時候該停下來問。');
    const noIO = ids.filter(id => D[id].handbook && exists(D[id].handbook) && !/輸入|產出|交付|交給/.test(read(D[id].handbook)));
    if (noIO.length) add('tip', '分工', `${noIO.map(id => D[id].name).join('、')}的手冊沒寫輸入、產出、交給誰`, '每個部門寫清楚吃什麼進來、吐什麼出去、交給誰，交接才不會漏。');
    // 分權
    const pm = permOf(b);
    if (pm === 'bypassPermissions') add('warn', '分權', '整棟是「略過權限確認」', '所有指令都直接執行、不問你。跑順之前建議用「接受編輯」，會修改東西的指令才問你。', { kind: 'permMode', value: 'acceptEdits', label: '改成接受編輯' });
    const outward = ids.filter(id => OUTWARD.test(txt(id)));
    for (const id of outward) {
      if (planModeOf(b, id) !== 'direct' || levelOf(b, id) === 'release') continue;
      const gated = GATE.test(read(D[id].handbook || '') + read(D[id].agentFile || ''));
      if (gated) add('ok', '分權', `${D[id].name}會對外，手冊有寫送出前的關卡`, '方案直接執行，靠手冊裡的審核規則把關。');
      else add('warn', '分權', `${D[id].name}看起來會對外，方案是「直接執行」`, '對外的東西送出去就收不回。建議方案先給你審，或在手冊寫清楚送出前一定要給你看。', { kind: 'planReview', dept: id, value: 'review', label: '改成必定審查' });
    }
    const readers = ids.filter(id => READER.test(D[id].name || '') && !outward.includes(id) && deptPermOf(b, id) === 'full');
    for (const id of readers) add('tip', '分權', `${D[id].name}可以考慮設成「只讀」`, '研究、分析、巡查類的部門通常只需要讀資料，權限給到剛好就好。', { kind: 'deptPerm', dept: id, value: 'read', label: '設成只讀' });
    const allDirect = ids.length && ids.every(id => planModeOf(b, id) === 'direct');
    if (allDirect && ['auto', 'bypassPermissions'].includes(pm)) add('warn', '分權', '全部部門都直接執行，權限又很寬', '一開始全部免審，出事收不回。至少讓會對外、會花錢、會刪東西的部門必定審查。');
    const ts = tuneState(b);
    for (const id of ids) { const x = ts.trust[id]; if (x && x.streak >= TRUST_AT && planModeOf(b, id) === 'review') add('tip', '分權', `${D[id].name}連續 ${x.streak} 次方案你都沒改`, '信任可以一級一級給：跑順的部門改成直接執行，你只看結果。', { kind: 'planReview', dept: id, value: 'direct', label: '改成直接執行' }); }
    // 規則層：退回很多次的部門
    const since = Date.now() - 30 * 864e5, fbCount = {};
    for (const t of tasks.values()) if (t.building === b.id) for (const r of t.rounds || []) for (const [k, d] of Object.entries(r.depts || {})) for (const f of d.feedback || []) if (f.at >= since) fbCount[k] = (fbCount[k] || 0) + 1;
    for (const [k, n] of Object.entries(fbCount)) if (n >= 3 && D[k] && rulesOf(b, k).length < 1) add('tip', '資料', `${D[k].name}這個月被退回 ${n} 次`, '退回的意見記成手冊規則，同樣的錯就不會再犯。下次核准退回過的方案時，大樓會問你要不要記。');
    // 模型與額度
    if (MODELS.standard && MODELS.standard === MODELS.plan) add('warn', '模型', '執行和規劃用同一個模型', `目前都用 ${MODELS.plan}。日常執行可以用主力級，難的判斷再交給大腦級（顧問模式）。`);
    if (MODELS.light && MODELS.light === MODELS.standard) add('tip', '模型', '沒有快速級模型', '分類、摘要、格式整理這種照做的工作，交給便宜的小模型就夠了。');
    if (!CFG.maxBudgetUsdPerRun) add('warn', '額度', '沒有設每次執行的費用上限', '在 tower.config.json 設 maxBudgetUsdPerRun，避免一次跑太久燒掉額度。');
    if (!budgetOf(b)) add('warn', '額度', '沒有設每天的預算', '設了之後，超過七成會自動把簡單的例行工作換成便宜的模型。');
    if (!CTX_LIMIT) add('tip', '額度', '長對話自動換新是關的', '對話越長越貴。tower.config.json 的 freshContextTokens 設一個數字（例如 100000）就會自動換新。');
    const R = (() => { try { return routinesOf(b); } catch { return null; } })(), rs = R?.routines || [];
    const often = r => !Array.isArray(r.days) || r.days.length >= 5;
    const big = r => /opus/i.test(String(r.model || '')) || ['plan', 'heavy'].includes(routineTier ? routineTier(r) : r.tier);
    const noGateR = rs.filter(r => r.enabled !== false && !r.gate && !(b.gates || {})[r.id] && often(r) && big(r));
    if (noGateR.length) add('tip', '額度', `${noGateR.length} 個每天跑的例行工作用大腦級、也沒有「沒變動就跳過」`, `例如「${noGateR[0].title}」。巡查型工作先判斷有沒有新東西，有才叫大模型，最省額度。`);
    if (rs.length) add('ok', '功能', `${rs.length} 個例行工作`, '巡查、跟進類的工作交給排程，錯過了會自動補跑。');
    const lessons = ids.reduce((s, id) => s + rulesOf(b, id).length, 0);
    if (lessons) add('ok', '資料', `手冊裡有 ${lessons} 條主管交代過的規則`, '每次工作都會提醒對應的部門。');
    const order = { warn: 0, tip: 1, ok: 2 };
    items.sort((a, z) => order[a.level] - order[z.level]);
    return { at: Date.now(), score: Math.max(0, 100 - items.filter(x => x.level === 'warn').length * 12 - items.filter(x => x.level === 'tip').length * 4), items };
  }

  return { deptPermOf, lockTools, onReview, answer, view, rulesNote, rulesOf, addRule, ctxOfUsage, noteCtx, tooLong, CTX_LIMIT, record, costReport, tokCounter, tokenReport: tokens.report, healthCheck };
}
