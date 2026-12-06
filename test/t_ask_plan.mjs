// 擁有者 2026-11-28 的兩件事，真的跑一次 Claude Code（haiku，省用量）：
//   A：沒說要審 → 方案直接執行；部門缺資料用 ask_owner 問，大樓跳出問題，這邊回答後部門照答案做完
//   B：說「先給我看方案」→ 方案停在等審（不直接執行）
//   C：部門設定「必定審查」、交辦沒說 → 等審；交辦說「不用審」→ 直接執行（只測判斷式）
// 測試大樓：暫存資料夾、port 7826、不碰老闆的 7777。用法：node test/t_ask_plan.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { needsReview, saidMode } from '../lib/plan-review.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 7826, T = `http://127.0.0.1:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const ok = (name, cond, extra = '') => { if (!cond) fail++; console.log((cond ? '通過' : '!! 失敗') + '　' + name + (extra ? '　' + extra : '')); };

// C：判斷式
ok('C 沒說、設定直接執行 → 不審', !needsReview({ roundText: '幫我寫回信', setting: 'direct' }).review);
ok('C 沒說、設定必定審查 → 審', needsReview({ roundText: '幫我寫回信', setting: 'review' }).review);
ok('C 設定必定審查、說不用審 → 不審', !needsReview({ roundText: '幫我寫回信，不用給我看直接做', setting: 'review' }).review);
ok('C 設定直接執行、說做之前給我看 → 審', needsReview({ roundText: '寫回信，寄之前先給我看', setting: 'direct' }).review);
ok('C 「做好給我看」是看成果，不算審方案', saidMode('做好給我看') === '');
ok('C 要求修改的方案一律給他看', needsReview({ roundText: '', setting: 'direct', revising: true }).review);

const D = path.join(os.tmpdir(), 'ask-plan-test'); fs.rmSync(D, { recursive: true, force: true });
fs.mkdirSync(path.join(D, 'proj'), { recursive: true });
fs.writeFileSync(path.join(D, 'proj', 'README.md'), '# 測試專案\n這是測試用的空專案。\n');
const one = [{ id: 'dev', name: '開發部', role: '工程師', brief: '在專案資料夾寫檔案' }];
fs.writeFileSync(path.join(D, 'tower.test.json'), JSON.stringify({ port: PORT, models: { plan: 'haiku', light: 'haiku', standard: 'haiku', heavy: 'haiku' }, advisorModel: null, backup: false,
  buildings: [{ id: 'web', name: '測試大樓', projectDir: path.join(D, 'proj'), departments: one }] }, null, 1));
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, TOWER_CONFIG: path.join(D, 'tower.test.json'), TOWER_THEME_FILE: path.join(D, 'theme.json'), TOWER_PORT: String(PORT) } });
let slog = ''; srv.stdout.on('data', d => { slog += d; }); srv.stderr.on('data', d => { slog += d; });
const api = async (p, body) => { const r = await fetch(T + p, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Tower': '1' }, body: JSON.stringify(body) } : {}); return r.json(); };
const state = () => api('/api/state');
try {
  for (let i = 0; i < 60; i++) { try { if ((await state()).live) break; } catch {} await sleep(500); }
  const st0 = await state(); ok('測試大樓開起來了', st0.live && Array.isArray(st0.questions), st0.engineError || '');

  // A：缺網址要問
  const a = await api('/api/b/web/tasks', { text: '在專案資料夾新增 site.txt，內容只有一行：我們公司官網的網址。你不知道網址，一定要用 mcp__tower__ask_owner 問我（選項給兩個猜測），拿到答案再寫檔。' });
  ok('A 交辦成功', !!a.id, JSON.stringify(a).slice(0, 200));
  let asked = null, sawReview = false, t = null;
  for (let i = 0; i < 400; i++) {
    const st = await state(); t = st.tasks.find(x => x.id === a.id);
    const d = t?.rounds?.at(-1)?.depts?.dev; if (d?.status === 'review') sawReview = true;
    const q = st.questions.find(x => x.taskId === a.id);
    if (q && !asked) {
      asked = q;
      const r = await api('/api/questions/' + q.id, { answers: q.questions.map(() => 'https://example.com') });
      ok('A 回答送出', r.ok, JSON.stringify(r));
    }
    if (t && ['done', 'attention', 'cancelled'].includes(t.status)) break;
    await sleep(1500);
  }
  ok('A 部門有跳出問題', !!asked, asked ? `「${asked.questions[0]?.question}」選項：${asked.questions[0]?.options.map(o => o.label).join('／')}` : '');
  ok('A 問題帶了部門與大樓名稱', !!asked?.deptName && !!asked?.buildingName, asked ? asked.deptName + '・' + asked.buildingName : '');
  const dA = t?.rounds?.at(-1)?.depts?.dev;
  ok('A 方案沒有停下來等審', !sawReview && !!dA?.autoApproved, dA?.autoApproved || dA?.status);
  ok('A 任務做完', t?.status === 'done', t?.status + ' ' + (t?.rounds?.at(-1)?.error || ''));
  const site = fs.existsSync(path.join(D, 'proj', 'site.txt')) ? fs.readFileSync(path.join(D, 'proj', 'site.txt'), 'utf8') : '';
  ok('A 照回答寫進檔案', site.includes('example.com'), JSON.stringify(site.slice(0, 80)));

  // B：說要先看方案
  const b = await api('/api/b/web/tasks', { text: '在專案資料夾新增 hello.txt，內容寫 hello。做之前先給我看方案。' });
  let tb = null;
  for (let i = 0; i < 200; i++) { tb = (await state()).tasks.find(x => x.id === b.id); const d = tb?.rounds?.at(-1)?.depts?.dev; if (d && !['planning'].includes(d.status) || ['attention', 'done'].includes(tb?.status)) break; await sleep(1500); }
  const dB = tb?.rounds?.at(-1)?.depts?.dev;
  ok('B 說要先看 → 方案停在等審', dB?.status === 'review', (dB?.status || tb?.status) + '・' + (dB?.reviewWhy || ''));
  await sleep(3000);
  ok('B 沒有自己執行', !fs.existsSync(path.join(D, 'proj', 'hello.txt')));
  await api(`/api/tasks/${b.id}/cancel`, {});
} catch (e) { fail++; console.log('!! 例外', e); }
finally { srv.kill(); }
if (fail) console.log('\n大樓紀錄（最後 3000 字）：\n' + slog.slice(-3000));
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
