// 大樓的事件（/events）整頁共用主畫面那一條連線，不要各開各的。
// 瀏覽器對同一個網址最多只給 6 條連線；長連線開太多（主畫面＋主題＋其他模組各一條，再乘上幾個視窗），
// 其他請求（例如上傳檔案、送出訊息）就會一直排隊，看起來像卡住。
// 用法跟 EventSource 一樣：towerEvents().addEventListener('task', fn)。主畫面的連線還沒開好就先記著，開好再掛上去。
let shared = null;
export function towerEvents() {
  if (shared) return shared;
  const queue = []; let es = window.__towerES || null;
  const use = e => { es = e; for (const a of queue.splice(0)) e.addEventListener(...a); };
  if (!es) {
    let n = 0;
    const t = setInterval(() => {
      if (window.__towerES) { clearInterval(t); use(window.__towerES); }
      else if (++n > 100) { clearInterval(t); use(new EventSource('/events')); } // 等 20 秒都沒有（不是在主畫面裡）：自己開一條
    }, 200);
  }
  return shared = { addEventListener: (...a) => { if (es) es.addEventListener(...a); else queue.push(a); } };
}
