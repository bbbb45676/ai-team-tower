// 進大樓的第一個畫面。
// 主畫面會先畫原版大樓，成員主題（kk-theme.js）要等成員模型載完才換上去，中間會閃一下舊大樓。
// 這裡在頁面一開始就蓋一層成員風的讀取畫面（轉圈），主題換好（或確定不用換）才拿掉。
// 用 <html> 的偽元素畫，不用等 <body>，所以第一個畫面就是它。
(() => {
  const qs = new URLSearchParams(location.search);
  if (qs.has('review')) return; // 審核視窗自己有「正在打開審核內容…」
  try { if (localStorage.getItem('kk-theme-off') === '1') return; } catch {} // 上次是原版就不蓋
  const root = document.documentElement;
  const st = document.createElement('style');
  st.textContent = `
html.kk-boot::before { content: '成員正在進辦公室…'; position: fixed; inset: 0; z-index: 2147483646; display: grid; place-items: center; padding-top: 86px;
  background: radial-gradient(120% 90% at 42% 38%, #ffffff, #e8ecf2); color: #5f6878; font: 600 14px "Plus Jakarta Sans", "Noto Sans TC", "Microsoft JhengHei", system-ui, sans-serif; letter-spacing: .04em;
  transition: opacity .45s; pointer-events: auto; }
html.kk-boot::after { content: ''; position: fixed; left: 50%; top: 50%; width: 38px; height: 38px; margin: -34px 0 0 -19px; z-index: 2147483647; box-sizing: border-box;
  border-radius: 50%; border: 3px solid rgba(15,23,42,.08); border-top-color: #2f6fed; border-right-color: #14a3c7; animation: kk-boot-spin .8s linear infinite; transition: opacity .45s; pointer-events: none; }
html.kk-boot-out::before, html.kk-boot-out::after { opacity: 0; pointer-events: none; }
@keyframes kk-boot-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { html.kk-boot::after { animation-duration: 2.4s; } }`;
  (document.head || root).appendChild(st);
  root.classList.add('kk-boot');
  let gone = false;
  const done = () => {
    if (gone) return; gone = true;
    // 等兩幀讓新畫面真的畫出來再淡出；分頁在背景時不會有畫面幀，用計時器保底
    let out = false;
    const fade = () => {
      if (out) return; out = true;
      root.classList.add('kk-boot-out');
      setTimeout(() => { root.classList.remove('kk-boot', 'kk-boot-out'); st.remove(); }, 500);
    };
    requestAnimationFrame(() => requestAnimationFrame(fade));
    setTimeout(fade, 300);
  };
  window.__kkBootDone = done;
  setTimeout(done, 30000); // 保險：卡住（模型載不到、主畫面出錯）也不要一直蓋著
})();
