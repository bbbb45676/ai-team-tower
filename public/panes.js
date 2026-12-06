// 行事曆、管理蓋在大樓上一層（iframe）。✕、Esc、點外面關掉；裡面點一件需求：收起來、打開右邊的任務
const T = window.TOWER || await new Promise(ok => { const t = setInterval(() => { if (window.TOWER) { clearInterval(t); ok(window.TOWER); } }, 100); });
document.head.insertAdjacentHTML('beforeend', `<style>
#towerPane { position: fixed; inset: 0; z-index: 60; background: rgba(15, 23, 42, .38); display: grid; place-items: center; }
#towerPane[hidden] { display: none; }
#towerPane iframe { width: min(1320px, calc(100vw - 120px)); height: calc(100vh - 40px); margin-left: 84px; border: 0; border-radius: 18px; box-shadow: 0 24px 80px rgba(15, 23, 42, .35); background: #f8fafc; }
@media (max-width: 760px) { #towerPane iframe { width: 100vw; height: 100dvh; margin: 0; border-radius: 0; } }
</style>`);
const layer = document.createElement('div'); layer.id = 'towerPane'; layer.hidden = true; document.body.appendChild(layer);
const BTN = { calendar: 'dCal', manage: 'dMng' };
let open = '';
function mark() { for (const [k, id] of Object.entries(BTN)) document.getElementById(id)?.classList.toggle('on', open === k); }
function close() { layer.hidden = true; layer.innerHTML = ''; open = ''; mark(); }
window.towerPane = (kind, extra = '') => {
  if (open === kind && !extra) return close();
  const b = T.current()?.id || '';
  layer.innerHTML = `<iframe title="${kind === 'calendar' ? '行事曆' : '管理'}" src="/${kind}/?embed=1&b=${encodeURIComponent(b)}${extra}" allow="clipboard-read; clipboard-write"></iframe>`;
  layer.hidden = false; open = kind; mark();
};
layer.addEventListener('click', e => { if (e.target === layer) close(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !layer.hidden) close(); });
addEventListener('message', e => {
  if (e.origin !== location.origin) return;
  const d = e.data || {};
  if (d.towerPane === 'close') close();
  if (d.towerTask) { close(); T.openTask(d.towerTask); }
});
