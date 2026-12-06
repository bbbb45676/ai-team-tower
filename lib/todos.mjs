// 提醒：在大樓右上角「提醒」或行事曆記下要提醒的事。
// 存在這台電腦（.tower-data/todos.json），大樓重開都還在；到了提醒時間由大樓跳出醒目提醒，
// 大樓關著的期間錯過的，開起來後補跳一次。主管說做完了才記成完成。
// 也有週期提醒（每週星期幾、每月幾號，11-24 加）：一直留在清單上，每次跳完自動排下一次，刪掉才停。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const pad = n => String(n).padStart(2, '0');
const WD = '日一二三四五六';
// 「2026-11-17 16:00」「2026/11/17 16:00」「2026-11-17」→ { at, day }。day＝只給日期沒給時間（當成那天結束前）
export function parseWhen(s) {
  const m = String(s || '').trim().match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T]+(\d{1,2})[:：](\d{2}))?/);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 23, m[4] ? +m[5] : 59, 0);
  return isNaN(d) ? null : { at: d.getTime(), day: !m[4] };
}
export const fmtWhen = (at, day) => { const d = new Date(at); return `${d.getMonth() + 1}/${d.getDate()}（${WD[d.getDay()]}）` + (day ? '' : ` ${pad(d.getHours())}:${pad(d.getMinutes())}`); };
const nine = (at, back) => { const d = new Date(at); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, 9, 0, 0).getTime(); };

/* ---------- 週期提醒（每週星期幾、每月幾號） ----------
   規則 { every: 'week'|'month', days: [...], time: 'HH:MM' }：week 的 days 是星期幾（0＝日、1＝一…6＝六，可以好幾天）；
   month 的 days 是幾號（1–31）。那個月沒有這天（29～31 號遇到小月、2 月）就改在那個月最後一天；「月底」就是 31。
   一律用台灣時間（UTC+8，沒有日光節約）算，不看這台電腦設的時區 */
const TW = 8 * 3600e3;
const twParts = at => { const d = new Date(at + TW); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: d.getUTCDay(), h: d.getUTCHours(), mi: d.getUTCMinutes() }; };
const twAt = (y, m, d, h, mi) => Date.UTC(y, m, d, h, mi) - TW; // 月、日超出範圍會自己進位（跟 Date 一樣）
const daysIn = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
export const fmtTW = at => { const p = twParts(at); return `${p.m + 1}/${p.d}（${WD[p.wd]}）${pad(p.h)}:${pad(p.mi)}`; };
const WD_IN = { 日: 0, 天: 0, 七: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
// 大腦、畫面送來的各種寫法 → 規則；看不懂回 { error }
export function parseRepeat(x) {
  if (!x || typeof x !== 'object') return { error: '週期要寫成 { every: "week" 或 "month", days: [...], time: "09:00" }' };
  const ev = String(x.every || x.kind || '').toLowerCase().trim();
  const every = /^(w|week|weekly|每週|每周|週|周|星期|禮拜)/.test(ev) ? 'week' : /^(m|month|monthly|每月|每個月|月)/.test(ev) ? 'month' : '';
  if (!every) return { error: `週期「${ev}」看不懂：every 填 week（每週）或 month（每月）` };
  const raw = [x.days ?? x.day].flat(Infinity).filter(v => v !== undefined && v !== null && v !== '');
  if (!raw.length) return { error: every === 'week' ? '要說每週星期幾（days，1＝週一…6＝週六，0 或 7＝週日）' : '要說每月幾號（days，1–31；月底填 31）' };
  const days = [];
  for (const v of raw) {
    let n;
    if (every === 'week') {
      const s = String(v).toLowerCase().trim().replace(/^(星期|禮拜|週|周)/, '');
      n = /^\d+$/.test(s) ? (+s <= 7 ? +s % 7 : NaN) : (WD_IN[s] ?? WD_IN[s.slice(0, 3)] ?? NaN);
      if (!(n >= 0 && n <= 6)) return { error: `星期「${v}」看不懂（1＝週一…6＝週六，0 或 7＝週日）` };
    } else {
      const s = String(v).trim();
      n = /^(月底|最後一天|last|-1)$/i.test(s) ? 31 : /^\d{1,2}\s*(號|日)?$/.test(s) ? parseInt(s, 10) : NaN;
      if (!(n >= 1 && n <= 31)) return { error: `「${v}」號看不懂（每月 1–31 號；月底填 31）` };
    }
    if (!days.includes(n)) days.push(n);
  }
  const tm = String(x.time ?? '09:00').trim().match(/^(\d{1,2})(?:\s*[:：點]\s*(\d{1,2})?)?\s*分?$/);
  if (!tm || +tm[1] > 23 || +(tm[2] || 0) > 59) return { error: `時間「${x.time}」看不懂，寫成 09:00（24 小時制）` };
  return { rule: { every, days: days.sort((a, b) => a - b), time: `${pad(+tm[1])}:${pad(+(tm[2] || 0))}` } };
}
// 規則在 after 之後（不含 after 那一刻）的下一次；算不出來回 0
export function nextRepeat(r, after) {
  if (!r || !Array.isArray(r.days) || !r.days.length) return 0;
  const [h, mi] = String(r.time || '09:00').split(':').map(Number), s = twParts(after);
  if (r.every === 'week') {
    for (let i = 0; i <= 7; i++) { const at = twAt(s.y, s.m, s.d + i, h, mi); if (at > after && r.days.includes((s.wd + i) % 7)) return at; }
    return 0;
  }
  for (let k = 0; k <= 12; k++) {
    const first = new Date(Date.UTC(s.y, s.m + k, 1)), y = first.getUTCFullYear(), m = first.getUTCMonth(), dim = daysIn(y, m);
    for (const d of [...new Set(r.days.map(d => Math.min(d, dim)))].sort((a, b) => a - b)) { const at = twAt(y, m, d, h, mi); if (at > after) return at; }
  }
  return 0;
}
// 規則講成一句話：「每週三 09:00」「每週一到五 09:00」「每月 5 號 09:00」
export function repeatText(r) {
  if (!r) return '';
  if (r.every === 'week') {
    const d = [...r.days].sort((a, b) => (a || 7) - (b || 7)), k = d.join();
    const w = d.length === 7 ? '每天' : k === '1,2,3,4,5' ? '每週一到五' : '每週' + d.map(x => WD[x]).join('、');
    return `${w} ${r.time}`;
  }
  return `每月 ${r.days.map(d => d + ' 號').join('、')} ${r.time}` + (r.days.some(d => d >= 29) ? '（那個月沒有這天就改在月底那天）' : '');
}

// 沒指定提醒時間時的預設：有時間的期限 → 當天早上 9 點＋前 3 小時；只有日期 → 前一天和當天早上 9 點。
// 都已經過了（期限很近）就抓現在到期限的中間提醒一次
function defaults(due, now) {
  if (!due) return [];
  const l = due.day ? [nine(due.at, 1), nine(due.at, 0)] : [nine(due.at, 0), due.at - 3 * 3600e3].filter((t, i) => i || t < due.at - 4 * 3600e3);
  const ok = l.filter(t => t > now + 60e3);
  if (!ok.length && due.at - now > 20 * 60e3) ok.push(now + Math.round((due.at - now) / 2));
  return ok;
}

// now：測試用，換成假的時鐘
export function createTodos({ dir, log = () => {}, fire = () => {}, gone = () => {}, changed = () => {}, now: clock = Date.now }) {
  const FILE = path.join(dir, 'todos.json');
  let L = []; try { L = JSON.parse(fs.readFileSync(FILE, 'utf8')).items || []; } catch {}
  // changed：清單有變動，讓開著的畫面重新抓
  const save = () => { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify({ items: L }, null, 1)); } catch (e) { log('待辦存檔失敗：' + e.message); } try { changed(); } catch {} };
  const newId = () => { for (;;) { const id = crypto.randomBytes(2).toString('hex'); if (!L.some(t => t.id === id)) return id; } };
  // 週期提醒多三欄：repeat（規則）、next（下一次）、lastAt（上一次跳出來的時間）；due 是 null、remind 是空的，舊版程式讀到也不會壞
  const view = t => ({ id: t.id, text: t.text, ...(t.note ? { note: t.note } : {}), status: t.status === 'done' ? '已完成' : '還沒完成',
    ...(t.repeat ? { repeat: repeatText(t.repeat), ...(t.status !== 'done' && t.next ? { next: fmtTW(t.next), reminders: [fmtTW(t.next)] } : {}), ...(t.lastAt ? { lastAt: fmtTW(t.lastAt) } : {}) } : {}),
    ...(t.due ? { due: fmtWhen(t.due.at, t.due.day) } : {}), ...(!t.repeat && t.status !== 'done' && t.remind.some(r => !r.fired) ? { reminders: t.remind.filter(r => !r.fired).map(r => fmtWhen(r.at)) } : {}),
    ...(t.doneAt ? { doneAt: fmtWhen(t.doneAt) } : {}), ...(t.status !== 'done' && t.due && t.due.at < clock() ? { late: true } : {}) });
  const open = () => L.filter(t => t.status === 'open').sort((a, b) => (a.due?.at || a.next || Infinity) - (b.due?.at || b.next || Infinity) || a.createdAt - b.createdAt);

  // 提醒時間：傳了就照傳的（字串或陣列）；沒傳就用預設。回傳 { list } 或 { error }
  function reminders(remind, due, now) {
    const raw = remind == null || remind === '' ? null : (Array.isArray(remind) ? remind : [remind]);
    if (!raw || !raw.length) return { list: defaults(due, now) };
    const list = [];
    for (const s of raw) {
      const w = parseWhen(s); if (!w || w.day) return { error: `提醒時間「${s}」看不懂，要寫成 2026-11-17 13:00 這種格式（年-月-日 時:分）` };
      if (w.at <= now) return { error: `提醒時間 ${fmtWhen(w.at)} 已經過了（現在是 ${fmtWhen(now)}）` };
      list.push(w.at);
    }
    return { list };
  }
  function add({ bid, dept = '', text, due, remind, note, repeat }) {
    const now = clock(); text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!text) return { error: '要記的事是空的' };
    if (repeat) { // 週期提醒：不看期限和提醒時間，照規則排下一次
      const p = parseRepeat(repeat); if (p.error) return p;
      const next = nextRepeat(p.rule, now); if (!next) return { error: '算不出下一次是什麼時候，週期再講清楚一點' };
      const t = { id: newId(), bid, ...(dept ? { dept } : {}), text, note: String(note || '').slice(0, 400), due: null, remind: [], dueFired: false, repeat: p.rule, next, lastAt: 0, status: 'open', createdAt: now, doneAt: 0 };
      L.push(t); save(); log(`待辦：記下週期提醒「${text}」${repeatText(p.rule)}，下次 ${fmtTW(next)}`);
      return { item: t };
    }
    let d = null; if (due) { d = parseWhen(due); if (!d) return { error: `期限「${due}」看不懂，要寫成 2026-11-17 16:00 或 2026-11-19 這種格式` }; }
    const r = reminders(remind, d, now); if (r.error) return r;
    const t = { id: newId(), bid, ...(dept ? { dept } : {}), text, note: String(note || '').slice(0, 400), due: d, remind: [...new Set(r.list)].sort((a, b) => a - b).map(at => ({ at, fired: false })), dueFired: false, status: 'open', createdAt: now, doneAt: 0 };
    L.push(t); save(); log(`待辦：記下「${text}」${d ? '（期限 ' + fmtWhen(d.at, d.day) + '）' : ''}${t.remind.length ? '，提醒 ' + t.remind.map(x => fmtWhen(x.at)).join('、') : ''}`);
    return { item: t };
  }
  // 用代號找；沒給代號就用文字找（只認還沒完成的）。找到剛好一件才算
  function find(id, text) {
    if (id) { const t = L.find(x => x.id === String(id).replace(/[[\]\s]/g, '')); return t ? { item: t } : { error: '沒有這個代號的事。還沒完成的：' + (open().map(x => `[${x.id}] ${x.text}`).join('；') || '沒有') }; }
    const q = String(text || '').replace(/\s+/g, ''); if (!q) return { error: '要說是哪一件（給代號或內容）' };
    // 像不像：兩邊連續相同的字有幾個（「青委送件送出去了」對「台南青委送件」＝4）；連續 3 個字以上相同，或他講的字大多在裡面，就算像
    const run = (s, t) => { let best = 0; for (let i = 0; i < s.length; i++) for (let j = 0; j < t.length; j++) { let k = 0; while (s[i + k] && s[i + k] === t[j + k]) k++; if (k > best) best = k; } return best; };
    const scored = open().map(x => { const s = x.text.replace(/\s+/g, ''), same = [...new Set(q)].filter(c => s.includes(c)).length / new Set(q).size; return { x, n: run(s, q), same }; }).filter(o => o.n >= 3 || o.same >= 0.7);
    const top = Math.max(0, ...scored.map(o => o.n)), best = scored.filter(o => o.n === top), hit = top >= 3 && best.length === 1 ? [best[0].x] : scored.map(o => o.x);
    if (hit.length === 1) return { item: hit[0] };
    return { error: (hit.length ? '有好幾件都像：' : '找不到像的。還沒完成的：') + ((hit.length ? hit : open()).map(x => `[${x.id}] ${x.text}`).join('；') || '沒有') };
  }
  function done(id, text) {
    const f = find(id, text); if (f.error) return f;
    const t = f.item; if (t.status === 'done') return { item: t, already: true };
    // 週期提醒說做完了：只算這一次（收掉跳出來的提醒），下一次照排；要整個停掉用 update 的 remove
    if (t.repeat) { t.lastDone = clock(); save(); gone(t); log(`待辦：週期提醒「${t.text}」這次做完了，下次 ${fmtTW(t.next)}`); return { item: t, occurrence: true }; }
    t.status = 'done'; t.doneAt = clock(); save(); gone(t); log(`待辦：「${t.text}」完成`);
    return { item: t };
  }
  function update(id, { text, due, remind, note, remove, reopen, repeat } = {}) {
    const f = find(id); if (f.error) return f;
    const t = f.item, now = clock();
    if (remove) { L = L.filter(x => x !== t); save(); gone(t); log(`待辦：刪掉「${t.text}」`); return { item: t, removed: true }; }
    if (repeat) { // 改週期（或把一般的改成週期提醒）
      const p = parseRepeat(repeat); if (p.error) return p;
      const next = nextRepeat(p.rule, now); if (!next) return { error: '算不出下一次是什麼時候，週期再講清楚一點' };
      Object.assign(t, { repeat: p.rule, next, due: null, remind: [], dueFired: false, status: 'open', doneAt: 0 });
    } else if (repeat !== undefined && t.repeat) { delete t.repeat; delete t.next; delete t.lastAt; delete t.lastDone; } // repeat 給空的：不再重複，變回一般待辦
    if (text) t.text = String(text).replace(/\s+/g, ' ').trim().slice(0, 200);
    if (note !== undefined) t.note = String(note || '').slice(0, 400);
    let nd = t.due; if (due !== undefined) { nd = due ? parseWhen(due) : null; if (due && !nd) return { error: `期限「${due}」看不懂，要寫成 2026-11-17 16:00 或 2026-11-19 這種格式` }; }
    if (!t.repeat && (due !== undefined || remind !== undefined)) {
      const r = reminders(remind, nd, now); if (r.error) return r;
      t.due = nd; t.dueFired = false; t.remind = [...new Set(r.list)].sort((a, b) => a - b).map(at => ({ at, fired: false }));
    }
    if (reopen && t.status === 'done') { t.status = 'open'; t.doneAt = 0; if (t.due && t.due.at > now) t.dueFired = false; }
    save(); return { item: t };
  }
  // 到時間了沒：提醒時間到 → remind；有時間的期限到了還沒完成 → due；只有日期的，隔天早上 9 點還沒完成 → overdue。
  // 大樓關著時錯過好幾個，只補跳最重要的一次。
  // 週期提醒：時間到（或大樓關著、電腦睡著時錯過了）就跳一次，再從「現在」往後排下一次——錯過好幾次也只補跳一次，不會一次跳出一堆
  function tick(now = clock()) {
    let changed = false;
    for (const t of L) {
      if (t.status !== 'open') continue;
      if (t.repeat) {
        if (!t.next) { t.next = nextRepeat(t.repeat, now); changed = true; continue; } // 舊資料或算壞了：重排，不跳
        if (t.next > now) continue;
        const was = t.next; t.lastAt = now; t.next = nextRepeat(t.repeat, now); changed = true;
        try { fire(t, 'repeat', { was, late: now - was > 10 * 60e3 }); } catch (e) { log('週期提醒送不出去：' + e.message); }
        continue;
      }
      const past = t.remind.filter(r => !r.fired && r.at <= now);
      const dueAt = t.due ? (t.due.day ? nine(t.due.at, -1) : t.due.at) : 0, dueNow = !!dueAt && !t.dueFired && dueAt <= now;
      if (!past.length && !dueNow) continue;
      for (const r of past) r.fired = true;
      if (dueNow) { t.dueFired = true; for (const r of t.remind) r.fired = true; }
      changed = true;
      try { fire(t, dueNow ? (t.due.day ? 'overdue' : 'due') : 'remind'); } catch (e) { log('待辦提醒送不出去：' + e.message); }
    }
    if (changed) save();
  }
  const timer = setInterval(() => tick(), 20e3); timer.unref?.();
  setTimeout(() => tick(), 8000).unref?.(); // 開機後補跳錯過的（等畫面連上來）
  return { add, done, update, find, open, tick, view, all: () => L, recent: (days = 7) => L.filter(t => t.status === 'done' && clock() - t.doneAt < days * 864e5).sort((a, b) => b.doneAt - a.doneAt) };
}
