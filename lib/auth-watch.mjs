// Claude 登入守望：登入失效要馬上知道、講出來，排程先停著等，登入好了自動恢復。
// 起因（擁有者 11-29）：早上 8 點登入失效，之後的例行全部失敗、桌寵換成小模型亂講「打開了」，畫面上卻沒有任何提示。
//
// 怎麼知道失效：(1) 任何一次呼叫 Claude 回了登入錯誤（report）；(2) 定時問 claude auth status。
// 怎麼算恢復：失效之後「才開始」的呼叫成功了（ok）、重新登入完成（clear）、或真的問一句 Claude 有回（probe）。
//   不能只看 auth status：登入資料還在但已經不能用的時候，它照樣說有登入。
// 狀態跟著帳號走：換成別的帳號，原本那個的失效就不算數，換回來才算。

const AUTH_FAIL = /failed to authenticate|login reached its time limit|please run \/login|run `?claude auth login|invalid (?:api key|x-api-key|bearer token|authentication credentials)|oauth (?:access )?token (?:has )?(?:expired|been revoked|revoked)|authentication_error|not logged in/i;
// 只拿來看「錯誤訊息」，不要拿去看 AI 寫的內容（它可能只是在講登入這件事）
export const isAuthError = text => AUTH_FAIL.test(String(text?.message ?? text ?? ''));

// acctOf()：現在用哪個帳號（代號）；status()：問 claude auth status，回 true／false／null（不知道）；probe()：真的問一句，回 true／false
// onChange(down|null, prev)：狀態變了。down：{ acct, at, text, via }
export function createAuthWatch({ acctOf, status, probe, onChange = () => {}, log = () => {}, now = Date.now, probeEveryMs = 5 * 60e3 }) {
  const downs = new Map(); // 帳號 → { acct, at, text, via }
  let probing = null, lastProbe = 0;
  const down = () => downs.get(acctOf()) || null;
  function change(acct, next) {
    const prev = downs.get(acct) || null; if (!prev && !next) return;
    if (next) downs.set(acct, next); else downs.delete(acct);
    if (!!prev === !!next) return;
    log(next ? `Claude 登入失效（${acct}，${next.via}）：排程先停著，等重新登入` : `Claude 登入恢復（${acct}）`);
    if (acct === acctOf()) { try { onChange(next, prev); } catch (e) { log('登入狀態通知失敗：' + e.message); } }
  }
  // 一次呼叫失敗了：是登入的問題就記下來。acct＝那次用的帳號（中途換帳號時不會記錯）
  function report(err, { acct = acctOf(), via = '呼叫 Claude' } = {}) {
    if (!isAuthError(err)) return false;
    if (!downs.has(acct)) change(acct, { acct, at: now(), text: String(err?.message ?? err).replace(/\s+/g, ' ').slice(0, 200), via });
    return true;
  }
  // 一次呼叫成功了：失效之後才開始的才算（失效前開始、還在跑的那次成功不代表現在能用）
  function ok({ acct = acctOf(), startedAt = 0 } = {}) { const d = downs.get(acct); if (d && startedAt > d.at) change(acct, null); }
  const clear = (acct = acctOf()) => change(acct, null);
  // 真的問一句才算恢復。同時只問一個；沒特別要求的話五分鐘最多一次
  function verify({ force = false } = {}) {
    const d = down(); if (!d) return Promise.resolve(true);
    if (probing) return probing;
    if (!force && now() - lastProbe < probeEveryMs) return Promise.resolve(false);
    lastProbe = now();
    return probing = Promise.resolve().then(probe).catch(() => false).then(r => { if (r === true) change(d.acct, null); return r === true; }).finally(() => { probing = null; });
  }
  // 定時看一次：沒失效時，auth status 說沒登入 → 失效；失效時，auth status 說有登入了（例如在別的視窗登入）→ 真的問一句確認
  async function tick() {
    const acct = acctOf(), s = await Promise.resolve().then(status).catch(() => null);
    if (acct !== acctOf()) return; // 問的途中換了帳號
    if (!downs.has(acct)) { if (s === false) change(acct, { acct, at: now(), text: '這個 Claude 帳號沒有登入', via: '定時檢查' }); }
    else if (s !== false) await verify();
  }
  return { down, report, ok, clear, verify, tick, isAuthError };
}
