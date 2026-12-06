// 部門缺資料時直接問主管（擁有者 2026-11-28）：跳出對話框，給 2～4 個選項，最後一定有「其他」可以自己打字。
// 跟 Claude 的 AskUserQuestion 一樣的用法；答案直接回給那個部門，它就照著繼續做，不用寫進待核可清單等好幾天。
// server.mjs 只接：MCP 工具清單／呼叫、/api/state 的 questions、POST /api/questions/:id、任務取消時收掉。
import crypto from 'node:crypto';

export const ASK_TOOL = 'ask_owner';
export const ASK_TOOL_FULL = 'mcp__tower__' + ASK_TOOL;
export const ASK_RULE = `
- 缺資料、看不懂主管的意思、有兩種以上做法要主管選時，**直接用 ${ASK_TOOL_FULL} 問**，不要留空位、不要寫進待核可清單等、不要一直改新版本等答案。主管會在大樓跳出的對話框裡點選項或自己打字，答案馬上回給你，拿到就照著繼續做。
  - 一次只問真的卡住的事（最多 4 題）；每題給 2～4 個選項，你推薦或最可能的放第一個、標「（建議）」；「其他」大樓會自動加，不用自己寫。
  - 主管常用語音輸入：名稱查不到先想同音字（例：聽寫成「愛故事」可能是公司名），把你猜的放成第一個選項讓他點「對」。
  - 例行工作主管可能不在線：等不到會回「主管沒回」，那時照最可能的答案做，並在報告第一行寫「我當成 X，不對再說」。`;

const WAIT_AUTO = 20 * 60e3; // 例行工作：等 20 分鐘沒人回就照最可能的答案做

export const askToolDef = {
  name: ASK_TOOL,
  description: '缺資料或要主管選擇時，在大樓畫面跳出對話框直接問主管；主管點選項或自己打字（「其他」會自動加上），答案直接回傳。一次最多 4 題，每題 2～4 個選項，建議的放第一個。',
  inputSchema: {
    type: 'object',
    properties: {
      questions: {
        type: 'array', minItems: 1, maxItems: 4,
        items: {
          type: 'object',
          properties: {
            question: { type: 'string', description: '完整的問題，一句話講清楚，主管只看得到這個對話框' },
            header: { type: 'string', description: '很短的標籤（12 字內），例如「官網網址」' },
            options: {
              type: 'array', minItems: 2, maxItems: 4,
              items: { type: 'object', properties: { label: { type: 'string', description: '選項（1～8 個字）' }, description: { type: 'string', description: '這個選項是什麼意思、會怎麼做' } }, required: ['label'] },
            },
            multiSelect: { type: 'boolean', description: '可以複選時設 true' },
          },
          required: ['question', 'options'],
        },
      },
    },
    required: ['questions'],
  },
};

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
function normalize(a) {
  let qs = Array.isArray(a?.questions) ? a.questions : a?.question ? [a] : [];
  qs = qs.slice(0, 4).map(q => ({
    question: clip(q.question, 600), header: clip(q.header, 24),
    multiSelect: !!q.multiSelect,
    options: (Array.isArray(q.options) ? q.options : []).slice(0, 4).map(o => typeof o === 'string' ? { label: clip(o, 60), description: '' } : { label: clip(o?.label, 60), description: clip(o?.description, 300) }).filter(o => o.label),
  })).filter(q => q.question);
  return qs;
}

export function createAsk({ emit, context = x => x }) {
  const pending = new Map(); // id -> { ...view, resolve }
  const view = ({ resolve, ...q }) => q;
  function done(id, result) {
    const q = pending.get(id); if (!q) return false;
    pending.delete(id); q.resolve(result); emit('question_done', { id, building: q.building, answered: !!result.answers });
    return true;
  }
  // run：{ taskId, building, dept, auto }；signal：任務取消或執行結束
  async function call(run, args, signal) {
    const questions = normalize(args);
    if (!questions.length) return '沒有問題內容：questions 至少要一題，每題要有 question 和 2～4 個 options。';
    if (!run) return '這次執行已結束，沒辦法問主管。';
    const id = crypto.randomUUID();
    const q = context({ id, kind: 'question', taskId: run.taskId, building: run.building, dept: run.dept, auto: !!run.auto, questions, createdAt: Date.now() });
    const result = await new Promise(resolve => {
      pending.set(id, { ...q, resolve });
      emit('question', q);
      signal?.addEventListener('abort', () => done(id, { cancelled: '任務已取消' }));
      if (run.auto) setTimeout(() => done(id, { timeout: true }), WAIT_AUTO);
    });
    if (result.cancelled) return '主管沒有回答（' + result.cancelled + '）。';
    if (result.timeout) return '主管沒回（例行工作，等了 20 分鐘）。請照你最可能的答案繼續做，並在報告第一行寫「我當成 X，不對再說」。';
    if (result.skip) return '主管按了「先不回答」' + (result.note ? '：' + result.note : '') + '。不要再問同一件事；能做的先做，做不了的在報告寫清楚缺什麼。';
    return '主管的回答：\n' + questions.map((qq, i) => `- ${qq.header || qq.question}：${result.answers[i] || '（沒有回答）'}`).join('\n') + '\n照這個答案繼續做，不用再確認。';
  }
  // body：{ answers: ['…', …] } 或 { skip: true, note }
  function answer(id, body = {}) {
    const q = pending.get(id); if (!q) return { error: '這個問題已經回答過或過期了' };
    if (body.skip) return done(id, { skip: true, note: clip(body.note, 500) }) ? { ok: true } : { error: '已處理' };
    const ans = (Array.isArray(body.answers) ? body.answers : []).slice(0, q.questions.length).map(x => clip(Array.isArray(x) ? x.join('、') : x, 2000));
    if (!ans.some(Boolean)) return { error: '請至少回答一題' };
    done(id, { answers: ans });
    return { ok: true };
  }
  const cancelTask = taskId => { for (const [id, q] of pending) if (q.taskId === taskId) done(id, { cancelled: '任務已取消' }); };
  const list = () => [...pending.values()].map(view);
  return { call, answer, cancelTask, list };
}
