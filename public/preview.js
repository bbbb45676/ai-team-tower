// AI 團隊大樓：全螢幕預覽。點圖片、影片、聲音、PDF、網頁、程式碼或文字檔，就全螢幕打開來看。
// 大樓主畫面、桌面虛擬人、預覽視窗（preview.html）共用。
//  標記方式：任何元素加 data-fv：
//    data-fv="url"  data-src="https://… 或 /api/…"
//    data-fv="file" data-f="專案裡的路徑（相對或絕對）" data-b="大樓 id（省略就用目前大樓）"
//    data-fv="code" （按鈕放在 <details class="code"> 裡，預覽旁邊 <pre> 的內容）
//  同一個 [data-fv-group]（沒有就用最近的 .md）裡的項目可以用 ←／→ 切換。
//  在桌面應用（Electron）裡會改開一個真的全螢幕視窗（window.deskHost.preview）。

const IMG = /\.(png|jpe?g|gif|webp|avif|bmp|svg|ico)$/i, VID = /\.(mp4|webm|mov|m4v|ogv)$/i, AUD = /\.(mp3|wav|ogg|m4a|flac|aac)$/i;
const PDF = /\.pdf$/i, WEB = /\.html?$/i, MD = /\.(md|markdown)$/i;
const TEXT = /\.(md|markdown|txt|json|jsonl|csv|tsv|ya?ml|toml|ini|xml|js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|kt|swift|c|cc|cpp|h|hpp|cs|php|sh|bat|cmd|ps1|sql|log|vue|svelte|css|scss|sass|less|gd|cfg|conf)$/i;
export const PREVIEWABLE = /\.(png|jpe?g|gif|webp|avif|bmp|svg|ico|mp4|webm|mov|m4v|ogv|mp3|wav|ogg|m4a|flac|aac|pdf|html?|md|markdown|txt|json|jsonl|csv|tsv|ya?ml|toml|ini|xml|js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|kt|swift|c|cc|cpp|h|hpp|cs|php|sh|bat|cmd|ps1|sql|log|vue|svelte|css|scss|sass|less|gd|cfg|conf)$/i;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nameOf = p => decodeURIComponent(String(p || '').split('?')[0].split('#')[0].split(/[\\/]/).filter(Boolean).pop() || p || '');

// 看起來像不像檔案路徑（給 Markdown 的 `code` 用）
export const looksLikePath = s => !/\s/.test(s) && s.length < 300 && PREVIEWABLE.test(s.replace(/[:#?].*$/, '').replace(/[)\].,，。]+$/, '')) && !/^[a-z]+:\/\//i.test(s) || /^[A-Za-z]:[\\/].+\.\w{1,6}$/.test(s);

export function kindOf(src) {
  const p = String(src || '').split('?')[0].split('#')[0];
  if (IMG.test(p)) return 'image'; if (VID.test(p)) return 'video'; if (AUD.test(p)) return 'audio';
  if (PDF.test(p)) return 'pdf'; if (WEB.test(p)) return 'web'; if (TEXT.test(p)) return 'text';
  if (/^https?:\/\//i.test(src)) return 'web';
  return 'other';
}
// 專案檔案的網址
// 相對路徑直接放進網址（網頁裡的相對連結、圖片才找得到）；絕對路徑交給大樓判斷在不在專案裡
export const fileUrl = (bid, f) => {
  const p = String(f).replace(/^[`'"]|[`'"]$/g, '').replace(/[:：]\d+(-\d+)?$/, '').replace(/\\/g, '/'), base = `/api/b/${encodeURIComponent(bid)}/raw`;
  return /^([a-z]:)?\//i.test(p) || p.split('/').includes('..') ? `${base}?f=${encodeURIComponent(p)}` : `${base}/${p.replace(/^\.\//, '').split('/').map(encodeURIComponent).join('/')}`;
};

// 沒有大樓的 Markdown 排版時用的簡單版本（預覽視窗用）
export function miniMarkdown(src) {
  const out = [], lines = String(src || '').replace(/\r/g, '').split('\n'); let code = null, list = null, para = [];
  const inl = t => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/!\[([^\]]*)\]\((https?:[^\s)]+)\)/g, '<img src="$2" alt="$1">').replace(/\[([^\]]+)\]\((https?:[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const fp = () => { if (para.length) out.push('<p>' + para.map(inl).join('<br>') + '</p>'); para = []; }, fl = () => { if (list) out.push(`</${list}>`); list = null; };
  for (const l of lines) {
    if (code) { if (/^\s*```/.test(l)) { out.push(`<pre>${code.map(esc).join('\n')}</pre>`); code = null; } else code.push(l); continue; }
    if (/^\s*```/.test(l)) { fp(); fl(); code = []; continue; }
    const h = l.match(/^(#{1,6})\s+(.*)/), li = l.match(/^\s*([-*+]|\d+[.)])\s+(.*)/);
    if (h) { fp(); fl(); out.push(`<h${h[1].length}>${inl(h[2])}</h${h[1].length}>`); }
    else if (li) { fp(); const tag = /\d/.test(li[1]) ? 'ol' : 'ul'; if (list !== tag) { fl(); out.push(`<${tag}>`); list = tag; } out.push(`<li>${inl(li[2])}</li>`); }
    else if (!l.trim()) { fp(); fl(); }
    else if (/^\s*>/.test(l)) { fp(); fl(); out.push(`<blockquote>${inl(l.replace(/^\s*>\s?/, ''))}</blockquote>`); }
    else { fl(); para.push(l); }
  }
  if (code) out.push(`<pre>${code.map(esc).join('\n')}</pre>`); fp(); fl();
  return out.join('');
}

/* ---------- 樣式 ---------- */
let styled = false;
function style() {
  if (styled) return; styled = true;
  document.head.insertAdjacentHTML('beforeend', `<style id="pv-style">
[data-fv] { cursor: zoom-in; }
code[data-fv] { text-decoration: underline dotted; text-underline-offset: 3px; }
img.pv-img { max-width: 100%; max-height: 260px; border-radius: 8px; border: 1px solid rgba(127,127,127,.25); display: block; margin: 6px 0; object-fit: contain; background: rgba(127,127,127,.08); }
.pv-codebtn { float: right; margin: -2px 0 0 8px; border: 1px solid rgba(127,127,127,.35); background: transparent; color: inherit; border-radius: 6px; font-size: 11px; padding: 1px 8px; cursor: zoom-in; }
#pv { position: fixed; inset: 0; z-index: 2147483000; background: #111214; color: #eee; display: flex; flex-direction: column; font: 13px/1.5 "Noto Sans TC", "Microsoft JhengHei UI", "PingFang TC", system-ui, sans-serif; }
#pv[hidden] { display: none; }
#pv .pv-bar { display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: #1b1c20; border-bottom: 1px solid #2c2d33; flex-shrink: 0; }
#pv .pv-t { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px; }
#pv .pv-t b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#pv .pv-t span { color: #9a9ba3; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#pv .pv-k { font-size: 11px; padding: 1px 8px; border-radius: 999px; background: #2c2d33; color: #c9cad1; flex-shrink: 0; }
#pv button, #pv a.pv-btn { border: 1px solid #3a3b42; background: #26272c; color: #eee; border-radius: 8px; padding: 4px 10px; cursor: pointer; font: inherit; font-size: 12px; text-decoration: none; white-space: nowrap; }
#pv button:hover, #pv a.pv-btn:hover { background: #33343a; }
#pv button[aria-pressed="true"] { background: #e07a3f; border-color: #e07a3f; color: #fff; }
#pv .pv-x { font-size: 16px; padding: 2px 10px; }
#pv .pv-body { flex: 1; min-height: 0; position: relative; display: flex; align-items: center; justify-content: center; overflow: auto; }
#pv .pv-body > img { max-width: 100%; max-height: 100%; object-fit: contain; cursor: zoom-in; background: repeating-conic-gradient(#1d1e22 0 25%, #18191c 0 50%) 0 0 / 20px 20px; }
#pv .pv-body > img.zoom { max-width: none; max-height: none; cursor: zoom-out; }
#pv .pv-body.zoomed { align-items: flex-start; justify-content: flex-start; }
#pv video, #pv audio { max-width: 100%; max-height: 100%; outline: none; }
#pv iframe { border: 0; width: 100%; height: 100%; background: #fff; }
#pv .pv-frame { width: 100%; height: 100%; display: flex; justify-content: center; background: #2a2b30; }
#pv .pv-frame.mobile iframe { width: 390px; height: calc(100% - 24px); margin-top: 12px; border-radius: 18px; box-shadow: 0 0 0 10px #000, 0 10px 40px rgba(0,0,0,.6); }
#pv .pv-code { align-self: stretch; width: 100%; margin: 0; padding: 14px 0; overflow: auto; font: 13px/1.6 Consolas, "Cascadia Mono", Menlo, "Noto Sans Mono CJK TC", monospace; color: #e6e6e6; background: #15161a; counter-reset: ln; tab-size: 2; }
#pv .pv-code .l { display: block; padding: 0 16px 0 0; white-space: pre; }
#pv .pv-code.wrap .l { white-space: pre-wrap; word-break: break-word; }
#pv .pv-code .l::before { counter-increment: ln; content: counter(ln); display: inline-block; width: 4.2em; padding-right: 1em; margin-right: 1em; text-align: right; color: #5b5d66; border-right: 1px solid #2c2d33; user-select: none; }
#pv .pv-code .l:hover { background: #1d1e23; }
#pv .pv-md { align-self: stretch; width: min(880px, 100%); margin: 0 auto; padding: 24px 28px 60px; background: #fffdf9; color: #2b2724; overflow: auto; line-height: 1.7; }
#pv .pv-md img { max-width: 100%; }
#pv .pv-md pre { background: #f3efe7; padding: 10px; border-radius: 8px; overflow: auto; }
#pv .pv-msg { color: #b9bac2; text-align: center; padding: 30px; max-width: 520px; }
#pv .pv-nav { position: absolute; top: 50%; transform: translateY(-50%); width: 44px; height: 64px; border-radius: 10px; font-size: 22px; opacity: .55; z-index: 2; }
#pv .pv-nav:hover { opacity: 1; }
#pv .pv-prev { left: 10px; } #pv .pv-next { right: 10px; }
#pv .pv-hint { position: absolute; bottom: 10px; left: 50%; transform: translateX(-50%); background: rgba(0,0,0,.6); padding: 3px 12px; border-radius: 999px; font-size: 12px; color: #c9cad1; pointer-events: none; }
</style>`);
}

/* ---------- 從畫面上的元素算出要預覽什麼 ---------- */
function itemOf(el, opts) {
  const t = el.dataset.fv;
  if (t === 'code') {
    const pre = el.closest('details, .pv-codewrap')?.querySelector('pre') || el.nextElementSibling;
    return { kind: 'text', text: pre?.textContent || '', title: el.dataset.title || '程式碼', sub: el.dataset.lang || '' };
  }
  if (t === 'file') {
    const b = el.dataset.b || opts.currentBuilding?.() || '', f = el.dataset.f || el.textContent.trim();
    if (!b) return null;
    const clean = f.replace(/[:：]\d+(-\d+)?$/, '');
    return { kind: kindOf(clean), src: fileUrl(b, clean), title: nameOf(clean), sub: f, file: clean, bid: b };
  }
  const src = el.dataset.src || el.getAttribute('href') || el.currentSrc || el.src;
  if (!src) return null;
  return { kind: el.dataset.kind || kindOf(src), src, title: el.dataset.title || el.getAttribute('alt') || (el.tagName === 'A' && el.textContent.trim() !== src && el.textContent.trim()) || (/^https?:/.test(src) ? src.replace(/^https?:\/\//, '').replace(/\/$/, '') : nameOf(src)) || src, sub: /^https?:/.test(src) ? src : '' };
}
function groupOf(el) {
  const g = el.closest('[data-fv-group]') || el.closest('.md') || el.closest('.msg') || el.parentElement;
  return [...(g?.querySelectorAll('[data-fv]') || [el])].filter(x => x.dataset.fv !== 'code' || x === el);
}

/* ---------- 打開 ---------- */
let box = null, list = [], at = 0, opt = {}, wentFull = false;

export function openPreview(items, index = 0, options = {}) {
  items = (Array.isArray(items) ? items : [items]).filter(Boolean); if (!items.length) return;
  // 桌面虛擬人的小視窗：交給桌面應用開一個真的全螢幕視窗
  const host = options.host ?? opt.host;
  if (host?.preview && !options.inPlace) { host.preview({ items: items.map(x => ({ ...x, src: x.src && new URL(x.src, location.href).href })), index }); return; }
  style(); list = items; at = Math.max(0, Math.min(index, items.length - 1)); opt = { ...opt, ...options };
  if (!box) build();
  box.hidden = false; document.documentElement.style.overflow = 'hidden';
  show();
  if (!options.noFullscreen && !document.fullscreenElement && box.requestFullscreen) box.requestFullscreen().then(() => { wentFull = true; }).catch(() => {});
}
export function closePreview() {
  if (!box || box.hidden) return;
  box.hidden = true; box.querySelector('.pv-body').innerHTML = ''; document.documentElement.style.overflow = '';
  if (wentFull && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  wentFull = false; opt.onClose?.();
}
function build() {
  box = document.createElement('div'); box.id = 'pv'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
  box.innerHTML = `<div class="pv-bar"><span class="pv-k"></span><div class="pv-t"><b></b><span></span></div><span class="pv-tools"></span><button class="pv-x" title="關閉（Esc）" aria-label="關閉">✕</button></div><div class="pv-body"></div>`;
  document.body.appendChild(box);
  box.querySelector('.pv-x').onclick = closePreview;
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-pvt]'); if (!b) return;
    const it = list[at], k = b.dataset.pvt;
    if (k === 'prev') go(-1); else if (k === 'next') go(1);
    else if (k === 'tab') window.open(it.src, '_blank', 'noopener');
    else if (k === 'mobile') { const f = box.querySelector('.pv-frame'); const on = !f.classList.contains('mobile'); f.classList.toggle('mobile', on); b.setAttribute('aria-pressed', on); }
    else if (k === 'wrap') { const c = box.querySelector('.pv-code'); const on = !c.classList.contains('wrap'); c.classList.toggle('wrap', on); b.setAttribute('aria-pressed', on); }
    else if (k === 'raw') { it.raw = !it.raw; show(); }
    else if (k === 'reload') { const f = box.querySelector('iframe'); if (f) f.src = f.src; }
    else if (k === 'open') fetch(`/api/b/${encodeURIComponent(it.bid)}/owner/open`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Tower': '1' }, body: JSON.stringify({ path: it.file }) }).catch(() => {});
    else if (k === 'copy') navigator.clipboard?.writeText(it.text || '').then(() => { b.textContent = '已複製'; setTimeout(() => { b.textContent = '複製'; }, 1500); });
  });
  addEventListener('keydown', e => {
    if (!box || box.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); closePreview(); }
    else if (e.key === 'ArrowLeft' && list.length > 1 && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) go(-1);
    else if (e.key === 'ArrowRight' && list.length > 1 && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) go(1);
  }, true);
  document.addEventListener('fullscreenchange', () => { if (wentFull && !document.fullscreenElement) { wentFull = false; closePreview(); } });
}
function go(d) { at = (at + d + list.length) % list.length; show(); }
const KIND = { image: '圖片', video: '影片', audio: '聲音', pdf: 'PDF', web: '網頁', text: '文字', other: '檔案' };

async function show() {
  const it = list[at], body = box.querySelector('.pv-body');
  body.className = 'pv-body'; body.innerHTML = '';
  box.querySelector('.pv-k').textContent = it.kind === 'text' && it.src && MD.test(it.src.split('?')[0]) && !it.raw ? 'Markdown' : KIND[it.kind] || '檔案';
  box.querySelector('.pv-t b').textContent = it.title || '';
  box.querySelector('.pv-t span').textContent = it.sub && it.sub !== it.title ? it.sub : '';
  const tools = [];
  if (it.kind === 'web') tools.push('<button data-pvt="mobile" aria-pressed="false" title="用手機寬度看">📱 手機</button>', '<button data-pvt="reload">重新整理</button>');
  if (it.kind === 'text') tools.push('<button data-pvt="wrap" aria-pressed="false">自動換行</button>', '<button data-pvt="copy">複製</button>');
  if (it.kind === 'text' && it.src && MD.test(it.src.split('?')[0]) ) tools.push(`<button data-pvt="raw" aria-pressed="${!!it.raw}">原始文字</button>`);
  if (it.src) tools.push('<a class="pv-btn" data-pvt="tab" href="#" onclick="return false">新分頁打開</a>');
  if (it.file && it.bid) tools.push('<button data-pvt="open" title="用電腦上的程式打開">用電腦打開</button>');
  box.querySelector('.pv-tools').innerHTML = tools.join(' ');
  if (list.length > 1) body.insertAdjacentHTML('beforeend', `<button class="pv-nav pv-prev" data-pvt="prev" aria-label="上一個">‹</button><button class="pv-nav pv-next" data-pvt="next" aria-label="下一個">›</button><div class="pv-hint">${at + 1} / ${list.length}　← → 切換・Esc 關閉</div>`);
  const add = h => body.insertAdjacentHTML('afterbegin', h);
  if (it.kind === 'image') {
    add(`<img src="${esc(it.src)}" alt="${esc(it.title)}">`);
    const img = body.querySelector('img'); img.onclick = () => { const z = img.classList.toggle('zoom'); body.classList.toggle('zoomed', z); };
    img.onerror = () => fail(body, it);
  } else if (it.kind === 'video') add(`<video src="${esc(it.src)}" controls autoplay playsinline></video>`);
  else if (it.kind === 'audio') add(`<audio src="${esc(it.src)}" controls autoplay></audio>`);
  else if (it.kind === 'pdf') add(`<iframe src="${esc(it.src)}" title="${esc(it.title)}"></iframe>`);
  else if (it.kind === 'web') {
    // 專案網頁：大樓送出時已加上沙盒標頭（CSP sandbox）；外部網站另外用 sandbox 屬性擋住跳轉整個頁面。
    // 外部網站有些不准被嵌入，看不到時用「新分頁打開」
    const external = /^https?:\/\//i.test(it.src) && !it.src.startsWith(location.origin);
    add(`<div class="pv-frame"><iframe src="${esc(it.src)}" title="${esc(it.title)}"${external ? ' sandbox="allow-scripts allow-forms allow-popups allow-modals allow-same-origin"' : ''} referrerpolicy="no-referrer"></iframe></div>`);
  } else if (it.kind === 'text') {
    let text = it.text;
    if (text == null) {
      body.insertAdjacentHTML('afterbegin', '<div class="pv-msg">讀取中…</div>');
      try { const r = await fetch(it.src, { cache: 'no-store' }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'HTTP ' + r.status); text = await r.text(); if (text.length > 2e6) text = text.slice(0, 2e6) + '\n…（檔案太長，只顯示前 2MB）'; it.text = text; }
      catch (e) { if (list[at] === it) fail(body, it, e.message); return; }
      if (list[at] !== it) return;
      body.querySelector('.pv-msg')?.remove();
    }
    if (it.src && MD.test(it.src.split('?')[0]) && !it.raw) add(`<div class="pv-md md">${(opt.renderMarkdown || miniMarkdown)(text)}</div>`);
    else add(`<pre class="pv-code">${text.split('\n').map(l => `<span class="l">${esc(l) || ' '}</span>`).join('')}</pre>`);
  } else fail(body, it, '這種檔案沒辦法在這裡預覽');
}
function fail(body, it, why = '讀不到這個檔案') {
  body.querySelector('img,video,audio,iframe,.pv-msg')?.remove();
  body.insertAdjacentHTML('afterbegin', `<div class="pv-msg">${esc(why)}${it.file && it.bid ? '<br><br><button data-pvt="open">用電腦上的程式打開</button>' : it.src ? '<br><br><button data-pvt="tab">新分頁打開</button>' : ''}</div>`);
}

/* ---------- 掛到頁面上：點有 data-pv 的東西就預覽 ---------- */
export function installPreview(options = {}) {
  style(); opt = { ...opt, ...options };
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-fv]'); if (!el || (box && box.contains(el))) return;
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; // 按住 Ctrl 點連結：照舊開新分頁
    const items = [], els = groupOf(el); let idx = 0;
    for (const x of els) { const it = itemOf(x, options); if (!it) continue; if (x === el) idx = items.length; items.push(it); }
    if (!items.length) return;
    e.preventDefault(); e.stopPropagation();
    openPreview(items, idx, options);
  }, true);
}
