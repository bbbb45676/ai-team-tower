// 發文視窗：左邊寫（文案、附件、跟 AI 對話改、哪個部門的），右邊是 Threads／IG／FB 擬真預覽；排程行事曆、草稿清單。後端在 lib/posts.mjs
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const qs = new URLSearchParams(location.search);
const WIN = qs.get('win') === '1', EMBED = qs.get('embed') === '1', BACK = qs.get('back') === '1', FROM = (qs.get('from') || '').slice(0, 8); // FROM：從哪一頁打開的（行事曆、管理），有才出「‹ 上一頁」
async function api(p, body, opt = {}) {
  const r = await fetch(p, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': opt.raw ? 'application/octet-stream' : 'application/json', 'x-tower': '1' }, body: opt.raw ? body : JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j;
}
let toastT; function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 3200); }
function confirmBox(text, yes = '確定') {
  return new Promise(ok => { $('#dtext').textContent = text; $('#dYes').textContent = yes; $('#dlg').hidden = false;
    const done = v => { $('#dlg').hidden = true; $('#dYes').onclick = $('#dNo').onclick = null; ok(v); };
    $('#dYes').onclick = () => done(true); $('#dNo').onclick = () => done(false); });
}

function askTime(text) {
  return new Promise(ok => { $('#dtext').innerHTML = `${esc(text)}<br><input id="dTime" type="time" value="20:30" style="margin-top:10px">`; $('#dYes').textContent = '排這個時間'; $('#dlg').hidden = false; $('#dTime').focus();
    const done = v => { $('#dlg').hidden = true; $('#dYes').onclick = $('#dNo').onclick = null; ok(v); };
    $('#dYes').onclick = () => done($('#dTime').value); $('#dNo').onclick = () => done(''); });
}
let B = qs.get('b') || '', P = null, INFO = null, LIST = [], view = 'edit', ptab = '', dirty = false, saveT = null, uploads = [];
const PN = { threads: 'Threads', instagram: 'Instagram', facebook: 'Facebook' };
const ST = { draft: '草稿', scheduled: '排程', publishing: '發布中', published: '已發', failed: '沒發成' };
const fmt = t => t ? new Date(t).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '';

/* ---------- 載入 ---------- */
async function loadList() {
  INFO = await api(`/api/posts?building=${encodeURIComponent(B)}`);
  if (!B && INFO.buildings[0]) { B = INFO.buildings[0].id; INFO = await api(`/api/posts?building=${encodeURIComponent(B)}`); }
  LIST = INFO.posts;
  const sel = $('#bsel'); sel.innerHTML = INFO.buildings.map(b => `<option value="${esc(b.id)}"${b.id === B ? ' selected' : ''}>${esc(b.name)}</option>`).join('');
}
async function openPost(id) {
  if (!id) { P = null; renderEdit(); return; }
  const r = await api('/api/posts/' + encodeURIComponent(id));
  P = r.post; dirty = false;
  if (P.building !== B) { B = P.building; await loadList(); }
  INFO.profile = r.profile; INFO.depts = r.depts; INFO.mock = r.mock;
  history.replaceState(null, '', `?id=${encodeURIComponent(P.id)}&b=${encodeURIComponent(B)}${WIN ? '&win=1' : ''}${EMBED ? '&embed=1' : ''}${BACK ? '&back=1' : ''}${FROM ? '&from=' + encodeURIComponent(FROM) : ''}`);
  ptab = P.platforms.includes(ptab) ? ptab : P.platforms[0];
  renderEdit();
}
async function newPost(request = '') {
  const r = await api('/api/posts', { building: B, dept: qs.get('d') || '', platforms: ['threads'], ...(request ? { request } : {}) });
  await loadList(); await openPost(r.post.id); setView('edit'); $('#say').focus();
}

/* ---------- 編輯 ---------- */
function renderEdit() {
  const has = !!P; $('#left').style.opacity = has ? 1 : .5;
  if (!P) { $('#title').value = ''; $('#body').value = ''; $('#tray').innerHTML = ''; $('#msgs').innerHTML = ''; $('#pv').innerHTML = ''; $('#plats').innerHTML = ''; return; }
  document.title = `發文：${P.title || '新的一篇'}・AI 團隊大樓`;
  if (document.activeElement !== $('#title')) $('#title').value = P.title || '';
  if (!dirty && document.activeElement !== $('#body')) $('#body').value = P.body;
  $('#plats').innerHTML = Object.entries(PN).map(([k, n]) => `<button data-plat="${k}" class="${P.platforms.includes(k) ? 'on' : ''}">${n}</button>`).join('');
  $('#route').innerHTML = INFO.mock ? '模擬模式：按發佈只會記成已發，不會真的發出去。' : '用大樓瀏覽器發（先在大樓瀏覽器登入要發的平台）；排程時間到由大樓自己發（大樓要開著）。';
  const ds = $('#dsel'), dh = '<option value="">不指定部門</option>' + (INFO.depts || []).map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join(''); if (ds._h !== dh) { ds.innerHTML = dh; ds._h = dh; } ds.value = P.dept || '';
  renderStatus(); renderTray(); renderChat(); renderCount(); renderPreview(); renderActs();
}
function renderStatus() {
  const el = $('#status'), s = P.status; el.className = 'st-' + s;
  let h = '';
  if (s === 'scheduled') h = `排程：${fmt(P.scheduledAt)} 發（大樓會自己發，大樓要開著）　<button class="ghost small" data-act="unsched">取消排程</button>`;
  else if (s === 'publishing') h = '正在發…（用大樓瀏覽器的話要一兩分鐘，影片更久）';
  else if (s === 'published') { const u = P.result?.urls || {}; h = `已發 ${fmt(P.publishedAt)}　${Object.entries(u).filter(([, v]) => v).map(([k, v]) => `<a href="${esc(v)}" target="_blank" rel="noopener">${esc(PN[k] || k)} 看貼文</a>`).join('　')}`; }
  else if (s === 'failed') h = `沒發成：${esc(P.result?.err || '')}${P.result?.posted === 'unknown' ? '<br><b>可能其實已經發出去了，先去平台上看一下再重發。</b>' : ''}　<button class="ghost small" data-act="retry">改回草稿</button>`;
  el.hidden = !h; el.innerHTML = h;
}
function renderActs() {
  const lock = !P || P.status === 'publishing' || P.status === 'published';
  for (const id of ['#bPub', '#bSched', '#bDry']) $(id).disabled = lock || !!P?.busy;
  $('#bPub').textContent = P?.status === 'published' ? '已發' : '發佈';
  $('#body').readOnly = P?.status === 'publishing';
  const b = $('#busy'); b.hidden = !P?.busy; b.textContent = P?.busy ? P.busy + '中…' : '';
  $('#bSay').disabled = !!P?.busy;
}
function renderCount() {
  const n = [...($('#body').value || '')].length, lim = P?.platforms.includes('threads') ? 500 : P?.platforms.includes('instagram') ? 2200 : 0;
  $('#count').textContent = lim ? `${n}／${lim}${n > lim ? '（太長了）' : ''}` : `${n} 字`;
  $('#count').style.color = lim && n > lim ? 'var(--bad)' : '';
}
const shown = () => (P?.media || []).filter(m => !m.ref);
function renderTray() {
  const ms = shown();
  $('#tray').innerHTML = ms.map((m, i) => `<div class="tile" data-name="${esc(m.name)}">${m.kind === 'video' ? `<video src="${esc(m.url)}#t=1" muted playsinline preload="auto" onloadeddata="this.currentTime=1"></video>` : `<img src="${esc(m.url)}" alt="">`}
    <span class="no">${i + 1}</span><span class="kind">${m.kind === 'video' ? '影片' : '圖'}</span>
    <div class="bar"><span><button data-mv="-1" title="往前">‹</button> <button data-mv="1" title="往後">›</button></span><button data-rm title="拿掉">✕</button></div></div>`).join('')
    + uploads.map(u => `<div class="tile up">${esc(u.name)}<br>${u.err ? '失敗：' + esc(u.err) : u.pct + '%'}</div>`).join('')
    + '<div class="tile add" id="tAdd" title="加圖片或影片">＋</div>';
}
function renderChat() {
  const box = $('#msgs'), atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.innerHTML = (P.chat || []).map((m, i, a) => `<div class="m ${m.role}${m.err ? ' err' : ''}">${esc(m.text)}</div>`).join('');
  if (atEnd) box.scrollTop = box.scrollHeight;
  $('#chatTop').hidden = !(P.chat || []).length;
}

/* ---------- 擬真預覽 ---------- */
const I = {
  heart: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20s-7-4.4-9.2-8.6C1.2 8.2 3 4.8 6.4 4.8c2 0 3.6 1.2 4.6 2.8 1-1.6 2.6-2.8 4.6-2.8 3.4 0 5.2 3.4 3.6 6.6C19 15.6 12 20 12 20z"/></svg>',
  cmt: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20.5 12a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.2-4.2A8.5 8.5 0 1 1 20.5 12z"/></svg>',
  rep: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 4 3.5 7.5 7 11M3.5 7.5H16a4 4 0 0 1 4 4v1M17 20l3.5-3.5L17 13m3.5 3.5H8a4 4 0 0 1-4-4v-1"/></svg>',
  send: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 3 10 14M21 3l-6.8 18-3.2-7-7-3.2L21 3z"/></svg>',
  save: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M19 21 12 16l-7 5V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1z"/></svg>',
  like: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 10v10H4V10h3zm0 0 4-7c1.7 0 2.6 1.2 2.3 2.8L12.8 9H19a2 2 0 0 1 2 2.3l-1.2 6.9A2 2 0 0 1 17.8 20H7"/></svg>',
  share: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 5l7 7-7 7v-4c-5 0-8 1.5-10 5 .5-5 3-10 10-11V5z"/></svg>',
  home: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  search: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
  plus: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/></svg>',
  user: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  th: '<svg width="30" height="30" viewBox="0 0 192 192" fill="currentColor"><path d="M141.5 88.9c-.8-.4-1.7-.8-2.5-1.1-1.5-27.1-16.3-42.6-41.1-42.8h-.3c-14.8 0-27.2 6.3-34.8 17.9l13.7 9.4c5.7-8.6 14.6-10.5 21.1-10.5h.2c8.2.1 14.3 2.4 18.3 7.1 2.9 3.4 4.8 8.1 5.8 14-7.3-1.2-15.2-1.6-23.6-1.1-23.7 1.4-39 15.2-38 34.4.5 9.7 5.4 18.1 13.7 23.6 7 4.6 16.1 6.9 25.5 6.4 12.4-.7 22.2-5.4 29-14.1 5.2-6.6 8.5-15.1 9.9-25.9 5.9 3.6 10.3 8.3 12.7 14 4.1 9.7 4.4 25.6-8.6 38.6-11.4 11.4-25.1 16.3-45.8 16.4-23-.2-40.4-7.5-51.7-21.9C30.4 140.4 25 120.6 24.8 96c.2-24.6 5.6-44.4 16.1-58.6C52.2 23 69.6 15.7 92.6 15.5c23.2.2 40.9 7.5 52.6 21.9 5.7 7 10.1 15.9 12.9 26.2l16.1-4.3c-3.4-12.7-8.8-23.6-16.2-32.7C142.8 8.2 121.1-.8 92.7-1h-.1C64.3-.8 42.9 8.2 28.6 26 15.8 41.9 9.3 64 9 95.9v.1c.2 31.9 6.8 54 19.6 69.9 14.3 17.8 35.7 26.8 63.9 27h.1c25-.2 42.7-6.7 57.2-21.2 19-19 18.4-42.8 12.2-57.3-4.5-10.4-13-18.8-24.5-24.3zm-43.1 40.5c-10.4.6-21.2-4.1-21.7-14.1-.4-7.4 5.3-15.7 22.4-16.7 2-.1 3.9-.2 5.8-.2 6.2 0 12 .6 17.3 1.7-2 24.6-13.5 28.7-23.8 29.3z"/></svg>',
};
const av = (name, cls = 'av') => `<div class="${cls}">${esc(String(name || '?').slice(0, 1).toUpperCase())}</div>`;
const mediaEl = (m, extra = '') => m.kind === 'video' ? `<video src="${esc(m.url)}" muted loop autoplay playsinline preload="metadata" ${extra}></video>` : `<img src="${esc(m.url)}" alt="" ${extra}>`;
function renderPreview() {
  const ps = P.platforms; if (!ps.includes(ptab)) ptab = ps[0];
  $('#ptabs').innerHTML = ps.map(k => `<button data-ptab="${k}" class="${k === ptab ? 'on' : ''}">${PN[k]}</button>`).join('');
  const prof = INFO.profile?.[ptab] || { name: B, handle: B }, body = $('#body').value, ms = shown();
  const sb = `<div class="sb"><span>${new Date().toTimeString().slice(0, 5)}</span><span>▮▮▮ 􀙇 ▭</span></div>`.replace('􀙇', '');
  let h = '';
  if (ptab === 'threads') {
    const ghost = `<div class="post ghost">${av('A')}<div><div class="hd"><b>someone</b><span class="t">3 小時</span></div><div class="tx">今天的咖啡特別好喝☕</div></div></div>`;
    h = `<div class="th">${sb}<div class="nav">${I.th}</div>
      <div class="post">${av(prof.name)}<div><div class="hd"><b>${esc(prof.handle)}</b><span class="t">剛剛</span><span class="more">···</span></div>
      ${body ? `<div class="tx">${esc(body)}</div>` : '<div class="tx" style="color:#555">（還沒有文字）</div>'}
      ${ms.length ? `<div class="car${ms.length === 1 ? ' one' : ''}">${ms.map(m => mediaEl(m)).join('')}</div>` : ''}
      <div class="ac"><span>${I.heart}</span><span>${I.cmt}</span><span>${I.rep}</span><span>${I.send}</span></div></div></div>
      ${ghost}${ghost}<div class="tabbar">${I.home}${I.search}${I.plus}${I.heart}${I.user}</div></div>`;
  } else if (ptab === 'instagram') {
    h = `<div class="ig">${sb}<div class="nav"><span>Instagram</span><span style="font:400 14px var(--f);display:flex;gap:16px">${I.heart}${I.send}</span></div>
      <div class="hd"><div class="ring">${av(prof.name)}</div><b>${esc(prof.handle)}</b><span class="more">···</span></div>
      ${ms.length ? `<div class="media"><div class="car" id="igcar">${ms.map(m => mediaEl(m)).join('')}</div>${ms.length > 1 ? `<span class="cnt" id="igcnt">1/${ms.length}</span>` : ''}</div>` : '<div class="noimg">IG 一定要有圖片或影片</div>'}
      <div class="ac">${I.heart}${I.cmt}${I.send}<div class="dots">${ms.length > 1 ? ms.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('') : ''}</div>${I.save}</div>
      <div class="likes">還沒有人按讚</div>
      <div class="cap clip" id="igcap"><b>${esc(prof.handle)}</b>${esc(body)}</div>${body.split('\n').length > 2 || body.length > 60 ? '<div class="mr" id="igmore">更多</div>' : ''}
      <div class="tm">剛剛</div><div class="tabbar">${I.home}${I.search}${I.plus}${I.user}</div></div>`;
  } else {
    const n = ms.length, g = n >= 4 ? 'g4' : 'g' + n, vis = ms.slice(0, 4);
    h = `<div class="fb">${sb}<div class="nav">facebook</div><div class="card">
      <div class="hd">${av(prof.name)}<div><b>${esc(prof.name)}</b><span class="t">剛剛 · 🌐</span></div><span class="more">···</span></div>
      ${body ? `<div class="tx">${esc(body)}</div>` : ''}
      ${n ? `<div class="grid ${g}">${vis.map((m, i) => i === 3 && n > 4 ? `<div class="plus" data-n="+${n - 4}">${mediaEl(m, 'style="width:100%;height:100%;object-fit:cover"')}</div>` : mediaEl(m)).join('')}</div>` : ''}
      <div class="rx"><span>👍 0</span><span>0 則留言</span></div>
      <div class="ac"><span>${I.like}讚</span><span>${I.cmt}留言</span><span>${I.share}分享</span></div></div></div>`;
  }
  const pv = $('#pv'), top = pv.scrollTop; pv.innerHTML = h; pv.scrollTop = top;
  const car = $('#igcar'); if (car) car.onscroll = () => { const i = Math.round(car.scrollLeft / car.clientWidth); const c = $('#igcnt'); if (c) c.textContent = `${i + 1}/${ms.length}`; $$('.ig .dots i').forEach((d, j) => d.classList.toggle('on', j === i)); };
  const more = $('#igmore'); if (more) more.onclick = () => { $('#igcap').classList.remove('clip'); more.remove(); };
}

/* ---------- 存檔（打字停 0.8 秒就存） ---------- */
function queueSave() {
  dirty = true; $('#saved').textContent = '還沒存…'; clearTimeout(saveT);
  saveT = setTimeout(saveNow, 800);
}
async function saveNow() {
  clearTimeout(saveT); if (!P || !dirty) return;
  const body = $('#body').value, title = $('#title').value;
  try { const r = await api('/api/posts/' + encodeURIComponent(P.id), { body, title }); if ($('#body').value === body) dirty = false; P = { ...r.post, busy: P.busy }; $('#saved').textContent = '草稿已存 ' + new Date().toTimeString().slice(0, 5); }
  catch (e) { $('#saved').textContent = '沒存到：' + e.message; }
}
async function patch(a) { await saveNow(); const r = await api('/api/posts/' + encodeURIComponent(P.id), a); P = { ...r.post, busy: P.busy }; renderEdit(); }

/* ---------- 上傳 ---------- */
async function addFiles(files, { ref = false } = {}) {
  if (!P) await newPost();
  const list = [...files].filter(f => /^(image|video)\//.test(f.type) || /\.(png|jpe?g|webp|gif|mp4|mov|m4v|webm)$/i.test(f.name));
  if (!list.length) return toast('只收圖片和影片');
  for (const f of list) {
    const u = { name: f.name, pct: 0, err: '' }; uploads.push(u); renderTray();
    try {
      const r = await new Promise((ok, bad) => {
        const x = new XMLHttpRequest(); x.open('POST', `/api/posts/${encodeURIComponent(P.id)}/upload?name=${encodeURIComponent(f.name)}${ref ? '&ref=1' : ''}`);
        x.setRequestHeader('x-tower', '1'); x.setRequestHeader('Content-Type', 'application/octet-stream');
        x.upload.onprogress = e => { if (e.lengthComputable) { u.pct = Math.round(e.loaded / e.total * 100); renderTray(); } };
        x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch {} x.status < 300 ? ok(j) : bad(new Error(j.error || 'HTTP ' + x.status)); };
        x.onerror = () => bad(new Error('連線中斷')); x.send(f);
      });
      P = { ...r.post, busy: P.busy };
      uploads = uploads.filter(y => y !== u);
    } catch (e) { u.err = e.message; setTimeout(() => { uploads = uploads.filter(y => y !== u); renderTray(); }, 5000); }
    renderEdit();
  }
}
let dragN = 0;
addEventListener('dragenter', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { dragN++; $('#drop').hidden = view !== 'edit'; } });
addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; $('#drop').hidden = true; } });
addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
addEventListener('drop', e => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); dragN = 0; $('#drop').hidden = true; if (view !== 'edit') return; addFiles(e.dataTransfer.files); });
$('#pick').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
addEventListener('paste', e => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length && view === 'edit') { e.preventDefault(); addFiles(fs); } });

/* ---------- 對話、發佈 ---------- */
async function say(text) {
  text = String(text || '').trim(); if (!text) return; if (!P) { await newPost(text); return; }
  await saveNow(); $('#say').value = '';
  P.chat = [...(P.chat || []), { role: 'me', text }]; P.busy = '寫文案'; renderChat(); renderActs();
  try { const r = await api(`/api/posts/${encodeURIComponent(P.id)}/chat`, { text }); P = { ...r.post, busy: '' }; dirty = false; $('#body').value = P.body; renderEdit(); }
  catch (e) { toast(e.message); P.busy = ''; renderActs(); }
}
async function publish({ at = null, dryRun = false } = {}) {
  await saveNow();
  const ms = shown(), prof = INFO.profile || {};
  const where = P.platforms.map(k => `${PN[k]} @${prof[k]?.handle || ''}`).join('、');
  const what = `${ms.filter(m => m.kind === 'video').length ? ms.filter(m => m.kind === 'video').length + ' 支影片' : ''}${ms.filter(m => m.kind === 'image').length ? ' ' + ms.filter(m => m.kind === 'image').length + ' 張圖' : ''}`.trim() || '純文字';
  if (P.platforms.includes('instagram') && !ms.length) return toast('IG 一定要有圖片或影片');
  if (!dryRun && !await confirmBox(at ? `排在 ${fmt(at)} 發到 ${where}（${what}）？` : `現在發到 ${where}（${what}）？\n發出去之後是公開的。`, at ? '排程' : '發佈')) return;
  try {
    if (!dryRun) { P.status = at ? P.status : 'publishing'; renderEdit(); }
    else toast('試發中：用大樓瀏覽器放好文字和附件，不按發佈（一兩分鐘）');
    const r = await api(`/api/posts/${encodeURIComponent(P.id)}/publish`, { at, dryRun });
    P = { ...r.post, busy: '' }; renderEdit();
    toast(dryRun ? (r.ok ? '試發好了，看對話框裡的結果' : '試發有問題，看對話框') : r.status === 'scheduled' ? '排好了' : r.ok ? '發出去了！' : '沒發成');
  } catch (e) { toast(e.message); await openPost(P.id); }
}
/* ---------- 行事曆 ---------- */
let calMonth = new Date(); calMonth.setDate(1);
async function renderCal() {
  const y = calMonth.getFullYear(), mo = calMonth.getMonth();
  $('#cTitle').textContent = `${y} 年 ${mo + 1} 月`;
  const items = LIST.map(x => ({ id: x.id, title: x.title || x.body.split(/\n/).find(s => s.trim()) || '（還沒寫）', body: x.body.slice(0, 300), status: x.status, at: x.status === 'published' ? x.publishedAt : x.scheduledAt, source: 'tower' }));
  const start = new Date(y, mo, 1 - new Date(y, mo, 1).getDay()), today = new Date().toDateString();
  let h = '日一二三四五六'.split('').map(d => `<div class="dow">${d}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const day = items.filter(x => x.at && new Date(x.at).toDateString() === d.toDateString()).sort((a, b) => a.at - b.at);
    h += `<div class="day${d.getMonth() !== mo ? ' out' : ''}${d.toDateString() === today ? ' today' : ''}" data-day="${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}"><span class="dn">${d.getDate()}</span>${day.map(x => `<div class="chip st-${esc(x.status)} src-${x.source}" data-open="${esc(x.source === 'tower' ? x.id : '')}" title="${esc(x.body)}">${new Date(x.at).toTimeString().slice(0, 5)} ${esc(x.title)}</div>`).join('')}</div>`;
  }
  $('#cgrid').innerHTML = h;
  const drafts = items.filter(x => x.source === 'tower' && (x.status === 'draft' || x.status === 'failed'));
  $('#cdl').innerHTML = drafts.map(x => `<div class="dcard" draggable="true" data-drag="${esc(x.id)}" data-open="${esc(x.id)}">${esc(x.title)}<small>${esc(x.body.slice(0, 40))}</small></div>`).join('') || '<span class="muted small">沒有</span>';
}
$('#cgrid').addEventListener('dragover', e => { const d = e.target.closest('.day'); if (!d) return; e.preventDefault(); $$('.day.over').forEach(x => x.classList.remove('over')); d.classList.add('over'); });
$('#cgrid').addEventListener('drop', async e => {
  const d = e.target.closest('.day'), id = e.dataTransfer.getData('text/x-post'); $$('.day.over').forEach(x => x.classList.remove('over'));
  if (!d || !id) return; e.preventDefault();
  const [yy, mm, dd] = d.dataset.day.split('-').map(Number), t = await askTime(`${mm} 月 ${dd} 日幾點發？`); if (!t) return;
  const m = /^(\d{1,2})[:：](\d{2})$/.exec(t.trim()); if (!m) return toast('時間看不懂');
  const at = new Date(yy, mm - 1, dd, +m[1], +m[2]).getTime(); if (at < Date.now() + 60e3) return toast('要排在以後的時間');
  await openPost(id); await publish({ at }); setView('cal');
});
document.addEventListener('dragstart', e => { const c = e.target.closest?.('[data-drag]'); if (c) e.dataTransfer.setData('text/x-post', c.dataset.drag); });

/* ---------- 草稿清單 ---------- */
function renderList() {
  $('#plist').innerHTML = `<div class="row"><b>${esc(INFO.buildings.find(b => b.id === B)?.name || '')}的貼文</b><span class="grow"></span><button id="lNew">＋ 新的一篇</button></div>`
    + (LIST.map(p => { const m = p.media.find(x => !x.ref); return `<div class="pc" data-open="${esc(p.id)}">${m ? (m.kind === 'video' ? `<video class="th0" src="${esc(m.url)}#t=0.5" muted preload="metadata"></video>` : `<img class="th0" src="${esc(m.url)}" alt="">`) : '<div class="th0"></div>'}
      <div class="meta"><b>${esc(p.title || '（沒有名字）')} <span class="tag st-${p.status}">${ST[p.status] || p.status}${p.status === 'scheduled' ? ' ' + fmt(p.scheduledAt) : ''}</span></b><span>${esc(p.body.replace(/\s+/g, ' ').slice(0, 80) || '（還沒寫）')}</span><span>${p.platforms.map(k => PN[k]).join('、')}・${p.media.filter(x => !x.ref).length} 個附件・${fmt(p.updatedAt)} 改過</span></div>
      <button class="ghost small" data-del="${esc(p.id)}">刪掉</button></div>`; }).join('') || '<p class="muted">還沒有貼文</p>');
}

/* ---------- 切換 ---------- */
function setView(v) {
  view = v; $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === v)); $$('.view').forEach(m => m.classList.toggle('on', m.id === v));
  if (v === 'cal') renderCal(); if (v === 'list') renderList();
}
document.addEventListener('click', async e => {
  const t = e.target.closest('button, [data-open], [data-ref], .tile.add'); if (!t) return;
  if (t.dataset.tab) return setView(t.dataset.tab);
  if (t.id === 'tAdd') return $('#pick').click();
  if (t.dataset.del) { e.stopPropagation(); if (await confirmBox('刪掉這篇？圖片影片也會一起刪掉（已經發出去的不會被刪）。', '刪掉')) { await api(`/api/posts/${encodeURIComponent(t.dataset.del)}/delete`, {}); if (P?.id === t.dataset.del) P = null; await loadList(); renderList(); } return; }
  if (t.dataset.open !== undefined && !t.matches('button')) { if (!t.dataset.open) return; await openPost(t.dataset.open); return setView('edit'); }
  if (t.dataset.plat) { const on = new Set(P.platforms); on.has(t.dataset.plat) ? on.delete(t.dataset.plat) : on.add(t.dataset.plat); if (!on.size) return toast('至少要選一個'); ptab = t.dataset.plat; return patch({ platforms: [...on] }); }
  if (t.dataset.ptab) { ptab = t.dataset.ptab; return renderPreview(); }
  if (t.dataset.mv || t.dataset.rm !== undefined) {
    const name = t.closest('.tile').dataset.name, names = shown().map(m => m.name), i = names.indexOf(name);
    if (t.dataset.rm !== undefined) { if (await confirmBox('從這篇拿掉這個附件？', '拿掉')) await patch({ removeMedia: name }); return; }
    const j = i + +t.dataset.mv; if (j < 0 || j >= names.length) return; [names[i], names[j]] = [names[j], names[i]]; return patch({ order: names });
  }
  if (t.dataset.act === 'unsched') { const r = await api(`/api/posts/${encodeURIComponent(P.id)}/unschedule`, {}); P = r.post; return renderEdit(); }
  if (t.dataset.act === 'retry') { const r = await api(`/api/posts/${encodeURIComponent(P.id)}/retry`, {}); P = r.post; return renderEdit(); }
  switch (t.id) {
    case 'bNew': case 'lNew': return newPost();
    case 'bSay': return say($('#say').value);
    case 'bClear': if (P?.busy) return; if (await confirmBox('清空這篇跟 AI 的對話？文案和附件不會動。', '清空')) { await patch({ clearChat: true }); renderChat(); } return;
    case 'bPub': return publish();
    case 'bDry': return publish({ dryRun: true });
    case 'bSched': { const v = $('#when').value; if (!v) { $('#when').focus(); return toast('先選日期時間'); } const at = new Date(v).getTime(); if (at < Date.now() + 60e3) return toast('要排在以後的時間'); return publish({ at }); }
    case 'bBack': await saveNow(); if (BACK) return history.back(); if (EMBED) return parent.postMessage({ towerPost: 'close' }, location.origin); return;
    case 'bClose': await saveNow(); if (EMBED) return parent.postMessage({ towerPost: 'close' }, location.origin); return window.close();
    case 'cPrev': calMonth.setMonth(calMonth.getMonth() - 1); return renderCal();
    case 'cNext': calMonth.setMonth(calMonth.getMonth() + 1); return renderCal();
    case 'cToday': calMonth = new Date(); calMonth.setDate(1); return renderCal();
  }
});
$('#body').addEventListener('input', () => { queueSave(); renderCount(); renderPreview(); });
$('#title').addEventListener('input', queueSave);
$('#say').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); say($('#say').value); } });
$('#bsel').onchange = async () => { await saveNow(); B = $('#bsel').value; P = null; await loadList(); const first = LIST.find(p => p.status !== 'published'); await openPost(first?.id || ''); setView(view); };
$('#dsel').onchange = () => patch({ dept: $('#dsel').value });
addEventListener('beforeunload', () => { if (dirty) saveNow(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#dlg').hidden) $('#dNo').click(); });

/* ---------- 即時更新（AI 改好、圖生好、發好了） ---------- */
const ES = (() => { try { if (parent !== window && parent.__towerES) return parent.__towerES; } catch {} return new EventSource('/events'); })();
ES.addEventListener('posts', ev => {
  let d; try { d = JSON.parse(ev.data); } catch { return; }
  if (d.building !== B) return;
  if (d.kind === 'busy') { if (P?.id === d.id) { P.busy = d.busy; renderActs(); } }
  else if (d.kind === 'delete') LIST = LIST.filter(p => p.id !== d.id);
  else if (d.post) {
    const i = LIST.findIndex(p => p.id === d.id); if (i >= 0) LIST[i] = d.post; else LIST.unshift(d.post);
    if (P?.id === d.id) { const busy = P.busy; P = { ...d.post, busy }; renderEdit(); }
  }
  if (view === 'list') renderList(); if (view === 'cal' && d.kind !== 'busy') renderCal();
});

/* ---------- 開始 ---------- */
(async () => {
  try {
    if (!B) { const r = await api('/api/posts/' + encodeURIComponent(qs.get('id'))); B = r.post.building; }
    await loadList();
    const id = qs.get('id') || LIST.find(p => p.status !== 'published')?.id || '';
    await openPost(id);
    if (!P) await newPost();
    const at = +qs.get('at') || (P?.status === 'scheduled' && P.scheduledAt > Date.now() ? P.scheduledAt : 0); // 行事曆點那一天新增的：時間先帶好
    if (at) { const d = new Date(at - new Date(at).getTimezoneOffset() * 60e3); $('#when').value = d.toISOString().slice(0, 16); }
  } catch (e) { toast('打不開：' + e.message); }
  if (FROM && (BACK || EMBED)) { $('#bBack').hidden = false; $('#bBack').textContent = '‹ ' + FROM; $('#bBack').title = '回' + FROM; }
})();
