// 管理：一棟大樓每個部門的狀況。總覽看每個部門現在有幾件在跑、等審、卡住、完成；
// 點進一個部門看它自己的：任務看板、例行工作、最近的回報、發文（發文行事曆＋看板）。
// 面板種類（畫面在 public/manage/panels.js）：kpi 數字、board 看板、table 表格、list 清單、week 發文行事曆

const TW = 8 * 3600e3, DAY = 864e5;
const d10 = t => { const x = typeof t === 'number' ? t : Date.parse(t || ''); return x ? new Date(x + TW).toISOString().slice(0, 10) : ''; };
const md = t => { const s = d10(t); return s ? `${+s.slice(5, 7)}/${+s.slice(8)}` : ''; };
const mdt = t => { const x = typeof t === 'number' ? t : Date.parse(t || ''); return x ? `${md(x)} ${new Date(x + TW).toISOString().slice(11, 16)}` : ''; };
const line1 = s => String(s || '').split(/\r?\n/).map(x => x.trim()).find(Boolean) || '';
const kpi = (...items) => ({ type: 'kpi', items: items.filter(Boolean) });
const k = (label, value, o = {}) => ({ label, value, ...o });
const board = (title, defs, list, map, o = {}) => ({ type: 'board', title, columns: defs.map(([id, name, tone]) => { const ids = [id].flat(), mine = list.filter(x => ids.includes(x.status)); return { id: ids[0], name, tone: tone || '', count: mine.length, items: mine.slice(0, 12).map(map) }; }), ...o });
const PLAT = { threads: 'Threads', instagram: 'Instagram', facebook: 'Facebook' };
const PST = { draft: '草稿', scheduled: '已排程', publishing: '發布中', published: '已發布', failed: '沒發成' };

export function createManage({ buildings, deptsOf, tasks, posts, routinesOf, apState }) {
  const bld = id => buildings.find(b => b.id === id);
  const deptList = b => [...(b.pm ? [['pm', { name: b.pm.name || 'PM', icon: 'star' }]] : []), ...Object.entries(deptsOf(b))];
  const roundsOf = (b, did) => [...tasks.values()].filter(t => t.building === b.id).flatMap(t => (t.rounds || []).map((r, i) => ({ t, r, last: i === t.rounds.length - 1, d: did === 'pm' ? null : r.depts?.[did] }))).filter(x => did === 'pm' ? x.last : x.d);
  const runsOf = (b, did) => (apState(b).runs || []).filter(r => r.dept === did || (did === 'pm' && ['pm', 'chief'].includes(r.dept)));
  const routines = (b, did) => (routinesOf(b)?.routines || []).filter(r => r.dept === did);
  const postsOf = (b, did) => posts.list(b.id).filter(p => (p.dept || '') === did && (p.body || p.media?.length));

  function overview(b) {
    const depts = deptList(b).map(([id, d]) => {
      const list = roundsOf(b, id), since = Date.now() - 45 * DAY;
      const st = s => list.filter(x => (x.t.updatedAt || x.t.createdAt) > since || !['done', 'cancelled'].includes(x.d ? x.d.status : x.t.status)).filter(x => s.includes(x.d ? x.d.status : x.t.status)).length;
      return { id, name: d.name, icon: d.icon || 'folder', line: d.line || '', members: d.members || d.count || 0, running: st(['running', 'planning', 'dept-planning', 'reporting', 'approved', 'summarizing']), review: st(['review']), error: st(['error', 'attention']), done: st(['done']), routines: routines(b, id).length, posts: postsOf(b, id).filter(p => p.status === 'scheduled').length };
    });
    return { building: { id: b.id, name: b.name }, buildings: buildings.map(x => ({ id: x.id, name: x.name })), depts };
  }

  /** 部門自己的：任務、例行、回報、發文 */
  function deptView(b, did) {
    const d = deptsOf(b)[did] || (did === 'pm' ? { name: b.pm?.name || 'PM' } : null); if (!d) throw new Error('找不到部門');
    const list = roundsOf(b, did).sort((x, y) => (y.t.updatedAt || y.t.createdAt) - (x.t.updatedAt || x.t.createdAt)), since = Date.now() - 45 * DAY;
    const card = x => ({ title: x.t.title || x.r.text?.slice(0, 30) || '需求', sub: [md(x.t.createdAt), line1(x.d?.assignment || x.r.text).slice(0, 60)].filter(Boolean).join('　'), task: x.t.id, tone: /error|attention/.test(x.d ? x.d.status : x.t.status) ? 'bad' : '' });
    const items = list.filter(x => (x.t.updatedAt || x.t.createdAt) > since || !['done', 'cancelled'].includes(x.d ? x.d.status : x.t.status)).map(x => ({ status: x.d ? x.d.status : x.t.status, x }));
    const panels = [], runs = runsOf(b, did), rt = routines(b, did), today = d10(Date.now()), P = postsOf(b, did);
    panels.push(kpi(k('進行中', items.filter(i => /running|planning|reporting|approved|summarizing/.test(i.status)).length), k('等你審核', items.filter(i => i.status === 'review').length, { tone: 'warn' }), k('45 天內完成', items.filter(i => i.status === 'done').length, { tone: 'ok' }), rt.length ? k('例行工作', rt.length) : null, P.length ? k('排好的貼文', P.filter(p => p.status === 'scheduled').length) : null));
    panels.push(board('這個部門的工作', [[['planning', 'dept-planning', 'queued'], '規劃中'], ['review', '等審核', 'warn'], [['approved', 'running', 'reporting', 'summarizing'], '執行中', 'info'], [['error', 'attention'], '卡住', 'bad'], ['done', '完成', 'ok']], items, i => card(i.x)));
    panels.push(...postPanels(b, did, P));
    if (rt.length) panels.push({ type: 'table', title: '例行工作', cols: ['時間', '工作', '今天'], rows: rt.map(r => { const last = runs.filter(x => x.routine === r.id).at(-1); const ran = last && last.date === today; return { cells: [[r.time].flat().join('、'), r.title || r.id, { tag: !ran ? '—' : last.status === 'done' ? '做完' : last.status === 'error' ? '失敗' : last.status === 'handoff' ? '要你處理' : '進行中', tone: !ran ? '' : last.status === 'done' ? 'ok' : last.status === 'error' ? 'bad' : 'info' }] }; }) });
    const reps = [...items.filter(i => i.x.d?.report).map(i => ({ at: i.x.d.doneAt || i.x.t.updatedAt || 0, title: i.x.t.title, text: i.x.d.report, task: i.x.t.id })), ...runs.filter(r => r.summary).map(r => ({ at: r.endedAt || r.startedAt || 0, title: r.title || '例行工作', text: r.summary }))].sort((x, y) => y.at - x.at).slice(0, 10);
    if (reps.length) panels.push({ type: 'list', title: '最近的回報', items: reps.map(r => ({ title: r.title, sub: [r.at ? mdt(r.at) : '', line1(String(r.text).replace(/^#+\s*/gm, '')).slice(0, 80)].filter(Boolean).join('　'), task: r.task })) });
    return { building: { id: b.id, name: b.name }, dept: { id: did, name: d.name, brief: String(d.brief || d.description || d.line || '').slice(0, 300) }, panels: panels.filter(p => !empty(p)) };
  }
  // 發文：這個部門的發文行事曆（前 6 天到後 7 天）＋看板；沒有貼文也畫行事曆，才看得到「＋」可以排
  function postPanels(b, did, P) {
    const item = p => { const v = posts.get(p.id), im = v.media.find(m => m.kind === 'image'); return { title: p.title || line1(p.body).slice(0, 48), sub: [p.platforms.map(x => PLAT[x] || x).join('、'), mdt(p.scheduledAt || p.publishedAt || p.updatedAt)].join('　'), tag: PST[p.status] || p.status, img: im?.url || '', post: p.id, plats: p.platforms }; };
    const days = Array.from({ length: 14 }, (_, i) => d10(Date.now() + (i - 6) * DAY)), t = d10(Date.now());
    const out = [{ type: 'week', title: '發文行事曆', days: days.map(d => ({ date: d, today: d === t, items: P.filter(p => d10(p.status === 'published' ? p.publishedAt : p.scheduledAt) === d).map(item) })), add: 'post' }];
    if (P.length) out.push(board('發文', [['draft', '草稿'], ['scheduled', '已排程', 'info'], [['publishing', 'published'], '已發布', 'ok'], ['failed', '沒發成', 'bad']], [...P].sort((x, y) => y.updatedAt - x.updatedAt), item));
    return out;
  }
  const empty = p => (p.type === 'list') ? !p.items?.length : p.type === 'table' ? !p.rows?.length : false;

  const json = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  async function handle(req, res, url, ext) {
    const p = url.pathname; if (p !== '/api/manage' && !p.startsWith('/api/manage/')) return false;
    if (ext) { json(res, 403, { error: '展示模式不開放管理' }); return true; }
    const qs = url.searchParams, b = bld(qs.get('b')) || buildings[0];
    try {
      if (!b) throw new Error('還沒有大樓');
      if (p === '/api/manage') { json(res, 200, overview(b)); return true; }
      if (p === '/api/manage/dept') { json(res, 200, deptView(b, String(qs.get('dept') || ''))); return true; }
      json(res, 404, { error: '沒有這個功能' }); return true;
    } catch (e) { json(res, 400, { error: e.message || String(e) }); return true; }
  }
  return { handle, overview, deptView };
}
