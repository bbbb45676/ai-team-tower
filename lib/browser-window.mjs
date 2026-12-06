// 在大樓瀏覽器開一個「自己的視窗」給這件工作用（擁有者 12-04：發文跟生圖同時搶同一個視窗的分頁，畫面一直跳，「你們可以輪流一下嗎？很煩」→ 照 A 改：各開各的視窗）。
// 以前用 /json/new：新分頁開在同一個視窗、還會跳到最前面，蓋掉別的工作正在用的分頁。
// 現在用 Target.createTarget newWindow：登入照樣共用（同一個瀏覽器），只是各自一個視窗；做完用 /json/close 關分頁，視窗跟著關。
// 開不了新視窗（舊版瀏覽器等）就退回 /json/new。回傳跟 /json/new 一樣的 { id, webSocketDebuggerUrl }。
export async function openWindowTab(base) {
  try {
    const ver = await (await fetch(`${base}/json/version`)).json();
    const ws = new WebSocket(ver.webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('ws')); setTimeout(() => no(new Error('timeout')), 5000); });
    const r = await new Promise((ok, no) => {
      ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id === 1) m.error ? no(new Error(m.error.message)) : ok(m.result); };
      ws.send(JSON.stringify({ id: 1, method: 'Target.createTarget', params: { url: 'about:blank', newWindow: true } }));
      setTimeout(() => no(new Error('timeout')), 5000);
    });
    ws.close();
    const id = r.targetId, port = new URL(base).port;
    return { id, webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/${id}` };
  } catch {
    return await (await fetch(`${base}/json/new?about:blank`, { method: 'PUT' })).json();
  }
}
