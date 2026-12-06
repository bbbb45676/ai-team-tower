// 管理的面板：後端給種類和資料（lib/manage.mjs），這裡畫。顏色照固定色序（ui.css 的 --c1…8）
import { ic, esc } from '../shared/ui.js';
export const C = [1, 2, 3, 4, 5, 6, 7, 8].map(i => `var(--c${i})`);
const num = v => Number(v || 0).toLocaleString('en-US'), cut = v => { const s = (Math.round(v * 10) / 10).toFixed(1); return s.endsWith('.0') ? s.slice(0, -2) : s; };
export const short = v => typeof v !== 'number' ? String(v ?? '') : Math.abs(v) >= 1e8 ? cut(v / 1e8) + ' 億' : Math.abs(v) >= 1e4 ? cut(v / 1e4) + ' 萬' : Number.isInteger(v) ? num(v) : cut(v);
const money = v => 'NT$ ' + short(v);
export const tag = (t, tone = '') => t ? `<span class="tag ${/^(ok|warn|bad|info)$/.test(tone) ? tone : ''}">${esc(t)}</span>` : '';
const md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;

/* 點下去做什麼：任務、貼文、連結（編號放在 data-a，要做什麼記在 ACTS） */
export const ACTS = [];
export const act = x => { const a = x.task ? { task: x.task } : x.post ? { post: x.post } : x.paPost ? { paPost: x.paPost, link: x.link } : x.plan ? { plan: x.plan } : x.link ? { link: x.link } : null; return a ? ` data-a="${ACTS.push(a) - 1}"` : ''; };
export const el = (x, cls, inner) => { const a = act(x); return `<${a ? 'button' : 'div'} class="${cls}"${a}${a && x.title ? ` title="${esc(x.title)}"` : ''}>${inner}</${a ? 'button' : 'div'}>`; };
export const cdIn = x => `${x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy">` : ''}<div><b>${esc(x.title || '（沒有標題）')}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</div>`;

const nice = m => { if (m <= 4) return 4; const p = 10 ** Math.floor(Math.log10(m)), f = m / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 4 ? 4 : f <= 6 ? 6 : 10) * p; };
// 折線、直條：一個座標軸、淡的格線、滑過去看數字。畫的寬度照放的位置（wide），字才不會跟著放大
function chart(p, wide) {
  const W = wide === 12 ? 1100 : wide === 8 ? 740 : wide === 4 ? 360 : 560, H = 200, L = 44, R = 14, T = 8, Bt = 22, line = p.type === 'line';
  const xs = line ? [...new Set(p.series.flatMap(s => s.points.map(q => q[0])))].sort() : p.items.map(x => x.label);
  const top = nice(Math.max(1, ...(line ? p.series.flatMap(s => s.points.map(q => q[1])) : p.items.map(x => x.value)))), y = v => T + (H - T - Bt) * (1 - v / top), step = (W - L - R) / Math.max(1, line ? xs.length - 1 : xs.length);
  const X = i => line ? L + i * step : L + (i + .5) * step, lab = s => /^\d{4}-/.test(s) ? md(s) : s, every = Math.max(1, Math.ceil(xs.length / (W / 80)));
  let g = [0, .5, 1].map(f => `<line class="gl" x1="${L}" x2="${W - R}" y1="${y(top * f)}" y2="${y(top * f)}"/><text x="${L - 6}" y="${y(top * f) + 4}" text-anchor="end">${esc(short(top * f))}</text>`).join('');
  g += xs.map((s, i) => i % every === 0 ? `<text x="${X(i)}" y="${H - 5}" text-anchor="${line && i === 0 ? 'start' : line && i === xs.length - 1 ? 'end' : 'middle'}">${esc(lab(s))}</text>` : '').join('');
  if (line) g += p.series.map((s, k) => { const pts = s.points.map(q => [X(xs.indexOf(q[0])), y(q[1])]); return `<polyline points="${pts.map(q => q.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="none" style="stroke:${C[k]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${pts.at(-1)[0]}" cy="${pts.at(-1)[1]}" r="4" style="fill:${C[k]};stroke:var(--panel)" stroke-width="2"/>`; }).join('') + `<line class="cur" y1="${T}" y2="${H - Bt}"/>`;
  else { const bw = Math.min(24, Math.max(2, step - 2)), r = Math.min(4, bw / 2); g += p.items.map((x, i) => { const h = H - Bt - y(x.value), q = Math.min(r, h); return x.value ? `<path class="b" data-i="${i}" style="fill:var(--c1)" d="M${X(i) - bw / 2},${H - Bt} v${-(h - q)} q0,${-q} ${q},${-q} h${bw - 2 * q} q${q},0 ${q},${q} v${h - q} z"/>` : ''; }).join(''); }
  g += xs.map((s, i) => `<rect class="hit" x="${X(i) - step / 2}" y="${T}" width="${step}" height="${H - T - Bt}" data-i="${i}" data-x="${X(i)}" data-ct="${esc(JSON.stringify(line ? [lab(s), ...p.series.map((q, k) => { const v = q.points.find(a => a[0] === s); return v ? [k, q.name, num(v[1])] : null; }).filter(Boolean)] : [lab(s), [0, p.title, num(p.items[i].value) + (p.unit || '')]]))}"/>`).join('');
  return `${line && p.series.length > 1 ? `<div class="lg">${p.series.map((s, k) => `<span style="--k:${C[k]}"><i></i>${esc(s.name)}</span>`).join('')}</div>` : ''}<div class="ch"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(p.title || '')}">${g}</svg></div>`;
}
function gantt(p) {
  const ds = p.rows.flatMap(r => [r.start, r.end]).filter(Boolean).map(d => Date.parse(String(d).slice(0, 10))).filter(Boolean); if (!ds.length) return '';
  const now = Date.now(), DAY = 864e5, a = Math.max(Math.min(...ds), now - 200 * DAY); let z = Math.min(Math.max(...ds), now + 300 * DAY); if (z - a < 30 * DAY) z = a + 30 * DAY;
  const x = t => Math.min(100, Math.max(0, (t - a) / (z - a) * 100)), ticks = [], d = new Date(a), step = Math.max(1, Math.ceil((z - a) / (30 * DAY) / 8)); d.setUTCDate(1);
  for (d.setUTCMonth(d.getUTCMonth() + 1); +d < z; d.setUTCMonth(d.getUTCMonth() + step)) ticks.push([x(+d), `${d.getUTCMonth() ? '' : d.getUTCFullYear() + '/'}${d.getUTCMonth() + 1} 月`]);
  const nw = now > a && now < z ? `<b class="nw" style="left:${x(now)}%"></b>` : '';
  return `<div class="gt"><span></span><div class="ax">${ticks.filter(t => t[0] < 95).map(t => `<span style="left:${t[0]}%">${t[1]}</span>`).join('')}</div>${p.rows.map(r => { const s = Date.parse(String(r.start || r.end).slice(0, 10)), e = Date.parse(String(r.end || r.start).slice(0, 10)) + DAY; return `${el({ ...r, title: r.name }, 'l', esc(r.name))}<div class="tk" data-tip="${esc(r.name)}\n${esc(String(r.start || '').slice(0, 10))} ～ ${esc(String(r.end || '').slice(0, 10))}${r.status ? '\n' + esc(r.status) : ''}${r.progress != null ? '・' + Math.round(r.progress) + '%' : ''}">${s && e ? `<i style="left:${x(s)}%;width:${Math.max(.6, x(e) - x(s))}%"><u style="width:${Math.min(100, r.progress || 0)}%"></u></i>` : ''}${nw}</div>`; }).join('')}</div>`;
}
const WTONE = { 已發布: 'ok', 已排程: 'info', 已核准: 'info', 等審核: 'warn', 失敗: 'bad', 沒發成: 'bad' };
export const P = {
  kpi: p => `<div class="kpis">${p.items.map(x => `<div class="kp"><small>${esc(x.label)}</small><b>${x.money ? money(x.value) : esc(short(x.value))}</b>${x.of !== undefined && x.of !== x.value ? `<i>／${short(x.of)}</i>` : ''}${x.unit ? `<i>${esc(x.unit)}</i>` : ''}${x.value && /^(warn|bad)$/.test(x.tone) ? `<span class="st">${x.tone === 'warn' ? tag('要處理', 'warn') : tag('注意', 'bad')}</span>` : ''}${x.of > 0 && x.value <= x.of ? `<div class="mt"><i style="width:${x.value / x.of * 100}%"></i></div>` : ''}</div>`).join('')}</div>`,
  board: p => `<div class="bd">${p.columns.map(c => `<section class="t-${esc(c.tone)}"><h5><i></i>${esc(c.name)}<span>${c.count}</span></h5><div class="ls">${c.items.map(x => el(x, 'cd' + (x.tone === 'bad' ? ' bad' : ''), cdIn(x))).join('')}${c.count > c.items.length ? `<div class="more">還有 ${c.count - c.items.length} 筆</div>` : ''}${c.count ? '' : '<div class="none">沒有</div>'}</div></section>`).join('')}</div>`,
  bars: p => { const mx = p.max100 ? 100 : Math.max(...p.items.map(x => x.value), 1), pc = p.unit === '%' || p.max100; return `<div class="bars">${p.items.map(x => `<div class="rw" data-tip="${esc(x.label)}：${esc(p.money ? money(x.value) : num(x.value))}${esc(p.unit || '')}${x.sub ? '\n' + esc(x.sub) : ''}"><span class="l">${esc(x.label)}</span><span class="tr"><i style="width:${Math.min(100, Math.max(0, x.value / mx * 100))}%"></i></span><span class="v">${p.money ? money(x.value) : short(x.value)}${pc ? '%' : ''}</span></div>`).join('')}</div>`; },
  cols: chart, line: chart, gantt,
  table: p => { const isN = p.cols.map((_, i) => p.rows.every(r => typeof r.cells[i] === 'number' || r.cells[i] === '' || r.cells[i] == null) && p.rows.some(r => typeof r.cells[i] === 'number')); return `<div class="tw"><table><thead><tr>${p.cols.map((c, i) => `<th class="${isN[i] ? 'n' : ''}">${esc(c)}</th>`).join('')}</tr></thead><tbody>${p.rows.map(r => `<tr${act(r)}>${r.cells.map((c, i) => `<td class="${isN[i] ? 'n' : ''}">${c && typeof c === 'object' ? (c.meter !== undefined ? `<div class="mt" title="${Math.round(c.meter)}%"><i style="width:${Math.min(100, Math.max(0, c.meter))}%"></i></div>` : tag(c.tag, c.tone)) : typeof c === 'number' ? num(c) : esc(c ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; },
  list: p => `<div class="li">${p.items.map(x => el(x, 'cd' + (x.round ? ' rnd' : ''), cdIn(x) + tag(x.tag, x.tone))).join('')}</div>`,
  cards: p => `<div class="cards">${p.items.map(x => el(x, 'cd', (x.img ? '' : `<span class="ph">${esc(String(x.title || '?').slice(0, 1))}</span>`) + cdIn(x) + tag(x.tag, x.tone))).join('')}</div>`,
  gallery: p => `<div class="gal">${p.items.map(x => el(x.link || x.task || x.paPost ? x : { ...x, link: x.img }, '', `<div class="im">${x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy">` : `<p>${esc(x.title)}</p>`}${tag(x.tag, x.tone)}</div><div class="tx">${x.img ? `<b>${esc(x.title)}</b>` : ''}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</div>`)).join('')}</div>`,
  feed: p => P.gallery(p),
  plans: p => `<div class="plans">${p.items.map(x => { const a = Date.parse(x.start), b = Date.parse(x.end) + 864e5, pc = a && b > a ? Math.min(100, Math.max(0, (Date.now() - a) / (b - a) * 100)) : 0; return `<button${act({ plan: x.id })}><b>${esc(x.title)}</b>${x.text ? `<p>${esc(x.text)}</p>` : ''}<div class="ft">${x.now ? tag('進行中', 'ok') : tag(x.tag)}<span>${esc([x.start, x.end].filter(Boolean).map(md).join(' – '))}</span>${x.sub ? `<span>${esc(x.sub)}</span>` : ''}</div>${x.now ? `<div class="mt"><i style="width:${pc}%"></i></div>` : ''}</button>`; }).join('')}</div>`,
  week: p => `<div class="wkd">${p.days.map(d => `<div class="${d.today ? 'today' : ''}${!d.items.length && !d.today ? ' off' : ''}"><div class="dh">${md(d.date)}（${'日一二三四五六'[new Date(d.date + 'T12:00:00Z').getUTCDay()]}）<button data-newpost="${d.date}" title="這天排一篇" aria-label="${d.date} 排一篇">${ic('plus', 14)}</button></div>${d.items.slice(0, 4).map(x => el(x, `i t-${WTONE[x.tag] || ''}`, `${x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy">` : ''}<span>${esc(x.title)}</span>`)).join('')}${d.items.length > 4 ? `<span class="more">還有 ${d.items.length - 4} 篇</span>` : ''}</div>`).join('')}</div>`,
  note: p => `<div>${esc(p.text)}${p.link ? `　<a href="${esc(p.link)}" target="_blank" rel="noopener">打開連結</a>` : ''}</div>`,
};
// 圖表都可以換成表格看
const asTable = p => p.type === 'line' ? { cols: ['日期', ...p.series.map(s => s.name)], rows: [...new Set(p.series.flatMap(s => s.points.map(q => q[0])))].sort().reverse().map(d => ({ cells: [d, ...p.series.map(s => s.points.find(q => q[0] === d)?.[1] ?? '')] })) } : { cols: [p.type === 'cols' ? '日期' : '項目', p.title || '數值'], rows: p.items.map(x => ({ cells: [x.label, x.value] })) };
const SPAN = { bars: 4, cols: 6, line: 6, list: 6 };
// 排版：一排三個長條、兩個折線；落單的就放寬，不留空洞
export function grid(panels, page, flipped) {
  const out = []; let row = [], used = 0;
  const flush = () => {
    if (row.length && used < 12) {
      if (row.length === 1) row[0].n = 12;
      else if (row.length === 2) { const [a, b] = row, big = t => /line|cols|list/.test(t); if (a.p.type === 'bars' && big(b.p.type)) { a.n = 4; b.n = 8; } else if (b.p.type === 'bars' && big(a.p.type)) { a.n = 8; b.n = 4; } else a.n = b.n = 6; }
      else row.at(-1).n += 12 - used;
    }
    out.push(...row); row = []; used = 0;
  };
  for (const p of panels) { const n = SPAN[p.type] || 12; if (n === 12) { flush(); out.push({ p, n }); continue; } if (used + n > 12) flush(); row.push({ p, n }); used += n; if (used === 12) flush(); }
  flush();
  return `<div class="grid">${out.map(({ p, n }) => {
    if (p.type === 'kpi') return P.kpi(p);
    if (!P[p.type]) return '';
    const key = page + '|' + p.type + '|' + p.title, alt = /^(bars|cols|line)$/.test(p.type), fl = alt && flipped.has(key);
    return `<section class="pn ${({ 4: 't', 6: 'h', 8: 'w' })[n] || ''}"><h3>${esc(p.title || '')}${p.type === 'week' ? '<span class="muted">前 6 天到後 7 天</span>' : ''}${alt ? `<button data-flip="${esc(key)}">${fl ? '看圖' : '看表格'}</button>` : ''}</h3>${fl ? P.table(asTable(p)) : P[p.type](p, n)}</section>`;
  }).join('')}</div>`;
}
