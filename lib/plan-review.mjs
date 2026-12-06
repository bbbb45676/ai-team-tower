// 方案要不要給主管審（擁有者 2026-11-28：「交辦時有說做之前給我看、要審查之類的話再審查，否則直接開始執行」）。
// 每個部門在設定裡選「直接執行」（預設）或「必定審查」；交辦或追加時講的話優先：
//   說「先給我看」「要審」→ 這一輪要審；說「不用審」「直接做」→ 這一輪直接執行。
// server.mjs 只在部門方案寫好時問 needsReview()，不用審就照原本核准的流程（review approve）往下走。
// 「不用審」那一類說法
export const NO_REVIEW = /(?:不用|不必|不需要|別|不要)(?:再)?(?:(?:給|讓|找|叫|等)我?(?:先)?(?:審|看|確認|核准|批准|過目|點頭)|我?(?:審|核准|批准|過目|點頭)|問我)|免審|直接(?:過|通過|核准|批准|執行|做|開始|跑)|自動(?:過|通過|核准)|(?:你|你們|部門|總管)(?:自己)?(?:決定|看著辦|審|核准)就好/;

export const PLAN_MODES = ['direct', 'review'];
export const PLAN_LABEL = { direct: '直接執行', review: '必定審查' };

// 要審：先給我看、做之前讓我確認、要審查、審過再做、我要先看方案……
// 「做好給我看」「改完給我看」是做完看成果，不算要審方案
const WANT_REVIEW = /(?:先|要先|請先|麻煩先)(?:給|讓|拿給|交給)我(?:看|審|確認|過目|核准|批准)|(?:給|讓|拿給|交給)我先(?:看|審|確認|過目)|(?:給|讓)我(?:審|核准|批准|過目)|(?:做|執行|動手|開始|進行|開工|改|寫|發|寄)(?:之)?前(?:先)?.{0,6}?(?:看|審|確認|過目)|(?:要|需要|得|先)(?:經過|經)?(?:我)?(?:審|審查|審核|核准|過目)|審(?:查|核)?(?:過|完|後)(?:再|才)|我(?:要|想|得)(?:先)?(?:看|審|確認)|方案(?:先)?(?:給我|讓我|要我)|等我(?:確認|點頭|同意|審|看過)/;

// 只看主管自己講的話：交辦的需求、追加；把「不用給我看」那類先拿掉，避免「給我看」被當成要審
export function saidMode(text) {
  const s = String(text || '');
  if (!s.trim()) return '';
  const g = new RegExp(NO_REVIEW.source, 'g');
  const rest = s.replace(g, ' ');
  if (WANT_REVIEW.test(rest)) return 'review';
  if (rest !== s) return 'direct';
  return '';
}

// 回 { review: true/false, why }：why 是給畫面和紀錄看的一句話
export function needsReview({ roundText = '', setting = 'direct', revising = false, auto = false }) {
  if (revising) return { review: true, why: '你要求修改，改好的方案給你看' };
  if (auto) return { review: false, why: '例行工作' };
  const said = saidMode(roundText);
  if (said === 'review') return { review: true, why: '交辦時你說要先看' };
  if (said === 'direct') return { review: false, why: '交辦時你說不用審' };
  return setting === 'review' ? { review: true, why: '這個部門設定成必定審查' } : { review: false, why: '這個部門設定成直接執行' };
}
