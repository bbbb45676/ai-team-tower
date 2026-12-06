// TOKEN 計量（擁有者 2026-11-30：「在大樓計量表增加 TOKEN 消耗」）：團隊（大樓裡的部門和 AGENT）用了多少 TOKEN。
//   每次 AI 工作結束，Claude Code 會回報真正的 TOKEN，記在花費紀錄（.tower/cost-ledger.jsonl）那一筆的 tok 欄位。
//   以前沒記的：從 Claude Code 自己留的對話紀錄（~/.claude/projects，大約留 30 天）補回來，存在 .tower/token-old.json，不改原本的花費紀錄。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

export const tokSum = t => t ? (t.in || 0) + (t.out || 0) + (t.cr || 0) + (t.cw || 0) : 0;
export const tokOf = u => ({ in: +u?.input_tokens || 0, out: +u?.output_tokens || 0, cr: +u?.cache_read_input_tokens || 0, cw: +u?.cache_creation_input_tokens || 0 });
export const tokAdd = (a, t) => { for (const k of ['in', 'out', 'cr', 'cw']) a[k] = (a[k] || 0) + (t?.[k] || 0); return a; };
const zero = () => ({ in: 0, out: 0, cr: 0, cw: 0 });

// 一次 AI 工作的 TOKEN：有結果就照結果回報的（含它順便叫的小模型、顧問），中途斷掉的用收到的每一則加起來
export function tokCounter() {
  const seen = new Map(); let fin = null;
  return {
    see(msg) { const m = msg?.message; if (m?.usage) seen.set(m.id || seen.size, tokOf(m.usage)); },
    done(res) {
      const mu = Object.values(res?.modelUsage || {});
      const t = mu.length ? mu.reduce((a, x) => tokAdd(a, { in: +x.inputTokens || 0, out: +x.outputTokens || 0, cr: +x.cacheReadInputTokens || 0, cw: +x.cacheCreationInputTokens || 0 }), zero()) : res?.usage ? tokOf(res.usage) : null;
      if (tokSum(t)) fin = t;
    },
    get() { const t = fin || [...seen.values()].reduce((a, x) => tokAdd(a, x), zero()); return tokSum(t) ? t : null; },
  };
}

// 這件事是部門裡哪一位做的：同一件需求、同一個例行工作固定同一位（畫面上走動的那位也是照這個算，public/index.html 的 agentFor）
export const memberKey = id => String(id || '').replace(/^(auto-.+?)-\d{8}-\d{4}$/, '$1');
export function memberOf(taskId, n) { let h = 0; for (const ch of memberKey(taskId)) h = (h * 31 + ch.charCodeAt(0)) | 0; return n > 1 ? Math.abs(h) % n : 0; }

const day = ts => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const DAY_CHOICES = [1, 7, 30, 90];
// 照日曆天：「今天」從凌晨算起。回 { days, list：每一天的日期, since }
export function dayRange(days) {
  days = DAY_CHOICES.includes(+days) ? +days : 7;
  const from = new Date(); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - (days - 1));
  const list = []; for (let i = 0; i < days; i++) { const d = new Date(from); d.setDate(d.getDate() + i); list.push(day(+d)); }
  return { days, list, since: +from };
}

export function createTokens({ tasks, deptsOf, towerDir, readLedger, tierOf, configDirs = () => [path.join(os.homedir(), '.claude')], log = console.log }) {
  /* ---------- 以前沒記的：從對話紀錄補 ---------- */
  const oldFile = b => path.join(towerDir(b), 'token-old.json');
  const oldCache = new Map(); // 大樓 → { upTo, map }
  const loadOld = b => {
    let o = oldCache.get(b.id);
    if (!o) { try { o = JSON.parse(fs.readFileSync(oldFile(b), 'utf8')); } catch {} o = { upTo: 0, map: {}, ...(o || {}) }; oldCache.set(b.id, o); }
    return o;
  };
  const keyOf = e => `${e.at}|${e.task}|${e.who}`;
  const busy = new Map();
  const same = (a, z) => { const n = s => path.resolve(String(s || '')).toLowerCase(); return n(a) === n(z); };
  async function readSession(f, dir) {
    const byId = new Map(); let mine = null;
    const rl = readline.createInterface({ input: fs.createReadStream(f) });
    for await (const line of rl) {
      if (mine === null && line.includes('"cwd"')) { let c = ''; try { c = JSON.parse(line).cwd; } catch {} if (c) { mine = same(c, dir); if (!mine) { rl.close(); return null; } } } // 中文資料夾的代號會撞名，要看裡面記的路徑
      if (!line.includes('"usage"') || !line.includes('"assistant"')) continue;
      let j; try { j = JSON.parse(line); } catch { continue; }
      const u = j.message?.usage; if (j.type !== 'assistant' || !u) continue; // 不能看 entrypoint：大樓從桌面版開起來的那陣子，記的是桌面版
      byId.set(j.message.id || j.uuid, { at: Date.parse(j.timestamp), model: String(j.message.model || ''), tok: tokOf(u) });
    }
    return [...byId.values()].filter(m => m.at).sort((a, z) => a.at - z.at);
  }
  async function fillOld(b) {
    const o = loadOld(b), since = Date.now() - 45 * 864e5;
    const rows = readLedger(b, since).filter(e => !e.tok && !o.map[keyOf(e)]).sort((a, z) => a.at - z.at);
    const newest = rows.at(-1)?.at || 0; if (!rows.length || newest <= o.upTo) return;
    const sess = new Map(); // 對話代號 → 每一則
    for (const cd of new Set(configDirs())) {
      const dir = path.join(cd, 'projects', path.resolve(b.dir).replace(/[^a-zA-Z0-9]/g, '-'));
      let names = []; try { names = fs.readdirSync(dir).filter(x => x.endsWith('.jsonl')); } catch { continue; }
      for (const fn of names) { const f = path.join(dir, fn); try { if (fs.statSync(f).mtimeMs < since) continue; const m = await readSession(f, b.dir); if (m?.length) sess.set(fn.slice(0, -6), m); } catch {} }
    }
    const take = (id, to) => { const t = zero(); let n = 0; for (const m of sess.get(id) || []) if (!m.used && m.at <= to) { m.used = 1; n++; tokAdd(t, m.tok); } return n ? t : null; };
    let hit = 0;
    const got = [], put = (e, t) => { if (tokSum(t)) got.push({ e, t, m: e.model || '', p: +e.cost / (t.in + t.cr * 0.1 + t.cw * 1.25 + t.out * 5) }); };
    const ctx = m => m.tok.in + m.tok.cr + m.tok.cw;
    for (const e of rows) {
      if (e.old && e.kind === 'task') continue; // 下面用需求記的對話代號補
      let best = null;
      for (const [id, ms] of sess) for (const m of ms) {
        const gap = e.at - m.at; if (m.used || gap < -5e3 || gap > (e.ctx ? 120e3 : 25e3)) continue;
        if (e.ctx ? ctx(m) !== e.ctx : e.model && !m.model.includes(String(e.model))) continue;
        if (!best || Math.abs(gap) < best.gap) best = { id, gap: Math.abs(gap), at: m.at };
      }
      if (best) put(e, take(best.id, best.at + 1500));
    }
    for (const e of rows) { if (!e.old || e.kind !== 'task') continue; const t = tasks.get(e.task), id = e.who === 'plan' ? t?.pmSession : t?.sessions?.[e.who]; if (id) put(e, take(id, Infinity)); }
    // 對錯人的丟掉：同一個模型的單價應該差不多，差太多的（配到別的對話、只配到一段）寧可當沒有紀錄
    for (const g of got) {
      const same = got.filter(x => x.m === g.m).map(x => x.p).sort((a, z) => a - z), mid = same[same.length >> 1];
      if (same.length >= 5 && !g.e.ctx && (g.p < mid * 0.2 || g.p > mid * 3)) continue;
      o.map[keyOf(g.e)] = g.t; hit++;
    }
    o.upTo = newest; try { fs.writeFileSync(oldFile(b), JSON.stringify(o)); } catch {}
    log(`TOKEN 計量（${b.name}）：從對話紀錄補回 ${hit}／${rows.length} 筆`);
  }
  const fill = b => { let p = busy.get(b.id); if (!p) { p = fillOld(b).catch(e => log('TOKEN 計量補舊紀錄失敗：' + e.message)).finally(() => busy.delete(b.id)); busy.set(b.id, p); } return p; };

  /* ---------- 報表 ---------- */
  async function report(list, want = 7) {
    const R = dayRange(want), total = zero(), byDept = new Map(), byAgent = new Map(), byModel = new Map(), byItem = new Map(), byDay = {};
    const add = (m, k, e, t, extra) => { const x = m.get(k) || { name: k, runs: 0, cost: 0, ...zero(), ...extra }; x.runs++; x.cost += +e.cost || 0; tokAdd(x, t); m.set(k, x); };
    let runs = 0, miss = 0;
    // 第一次補要讀很多檔：先給現在有的，畫面過幾秒再來拿
    await Promise.race([Promise.all(list.map(fill)), new Promise(r => setTimeout(r, 2500))]);
    for (const b of list) {
      const o = loadOld(b), D = deptsOf(b), pre = list.length > 1 ? b.name + '・' : '';
      const who = k => k === 'pm' ? (b.pm?.name || '總管') : k === 'plan' ? '規劃與彙整（舊紀錄）' : D[k]?.name || k;
      for (const e of readLedger(b, R.since)) {
        const t = e.tok || o.map[keyOf(e)]; if (!t) { if (+e.cost > 0) miss++; continue; }
        runs++; tokAdd(total, t); const d = day(e.at); byDay[d] = (byDay[d] || 0) + tokSum(t);
        add(byDept, `${b.id}|${e.who}`, e, t, { name: pre + who(e.who) });
        const lone = e.who === 'pm' || e.who === 'plan', m = lone ? 0 : memberOf(e.task, D[e.who]?.members || b.counts?.[e.who] || (e.who === 'dev' ? 3 : 2));
        add(byAgent, `${b.id}|${e.who}|${m}`, e, t, { building: b.id, pre, dept: e.who, deptName: who(e.who), member: m, lone });
        add(byModel, e.model ? e.model + '｜' + tierOf(e.model) : '沒記模型', e, t);
        add(byItem, (e.kind === 'auto' ? '⟳ ' : '') + pre + String(e.title || '').replace(/^自動：/, ''), e, t);
      }
    }
    const out = m => [...m.values()].map(x => ({ ...x, cost: +x.cost.toFixed(4), total: tokSum(x) })).sort((a, z) => z.total - a.total);
    return { days: R.days, dayList: R.list, total: tokSum(total), parts: total, runs, miss, pending: list.some(b => busy.has(b.id)), byDay, byDept: out(byDept), byAgent: out(byAgent), byModel: out(byModel), byItem: out(byItem).slice(0, 12) };
  }
  return { report };
}
