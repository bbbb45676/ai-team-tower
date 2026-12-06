// 大樓「電競」主題。
// - 三爪旋轉椅、大螢幕書桌；人物坐在桌子後面面向鏡頭，完成時轉一圈、閒著在電腦上玩遊戲或打瞌睡冒 Z
// - 休閒間：休息室、電玩室、運動室（桌球）、健身室、圓桌會議室
// - 戶外：泳池、公園，休假的人去坐著、散步；上班不准出去玩，自動輪班
// - 點房間 → 聚焦模式（等角視角、近的牆消失、下方換成部門介面）；布置也在聚焦模式，家具有格子、不能重疊
// - 編輯模式：空樓層有「＋」，按住往外拖拉長房間，選部門或休閒間；金幣解鎖家具、蓋休閒間
// - 績效：大樓、部門、成員的件數、一次通過率、退貨率、最多修改次數、評分；完成的需求可以評分寫評語
// 主畫面（index.html）只留掛接點 window.__towerHooks 與 window.__tower；房間、家具、樓層存在伺服器 .tower/theme.json（lib/theme.mjs）。
import * as THREE from 'three';
import * as F from './furniture.js';
import * as D from './desk.js';
import * as Outdoor from './outdoor.js';
import * as Room from './room.js';
import * as Games from './games.js';
import * as AudioMod from './audio.js';
import { towerEvents } from '../events.js';

// 深色外觀一開始就套上：樣式不用等大樓和成員模型載完（要好幾秒），審核視窗才不會先白再黑。主題不是電競時，載完會在 applyAll 拿掉
/* ================= 介面樣式 ================= */
const css = document.createElement('style');
css.textContent = `
/* ===== 白色介面（一套設計：白色面板、淺灰線、藍色重點、圓角 16） ===== */
:root.kk-theme {
  --kk-glass: rgba(255,255,255,.94); --kk-solid: #ffffff; --kk-card: rgba(15,23,42,0.03); --kk-card2: rgba(15,23,42,0.051); --kk-line: rgba(15,23,42,.1); --kk-line2: rgba(15,23,42,.16);
  --kk-ink: #1d2433; --kk-mut: #5f6878; --kk-dim: #8a93a3; --kk-acc: #2f6fed; --kk-acc2: #14a3c7; --kk-ok: #1fa971; --kk-warn: #e09a00; --kk-bad: #e0445f; --kk-rest: #3d9ad6; --kk-sleep: #8fa7e0;
  --kk-r: 16px; --kk-sh: 0 18px 50px rgba(20,30,50,.14); --kk-font: var(--f-ui, "Noto Sans TC", "Microsoft JhengHei", sans-serif);
  /* 大樓原本介面的顏色也照這套 */
  --bg-a: #f4f6f9; --bg-b: #e8ecf2; --surface: #ffffff; --surface-2: #f3f5f8; --ink: #1d2433; --muted: #5f6878; --line: #e3e7ee; --line-2: #d3d9e2;
  --primary: #2f6fed; --on-primary: #ffffff; --amber: #e09a00; --amber-bg: #fff4dc; --amber-ink: #8a5a00;
  --shadow: 0 1px 2px rgba(20,30,50,.08), 0 14px 40px rgba(20,30,50,.12); color-scheme: light;
}
.kk-theme .kk-ui, .kk-theme #kkCat, .kk-theme #kkDept, .kk-theme #kkPerf, .kk-theme #kkCrew, .kk-theme #kkDress, .kk-theme #kkWho, .kk-theme .kk-menu, .kk-theme #kkTool, .kk-theme #kkSet {
  background: var(--kk-glass); color: var(--kk-ink); border: 1px solid var(--kk-line); box-shadow: var(--kk-sh); backdrop-filter: blur(14px) saturate(1.3); -webkit-backdrop-filter: blur(14px) saturate(1.3); font: 13px/1.45 var(--kk-font);
}
/* 大樓原本的元件：工具列、右上待辦、抽屜、提示、標籤 */
.kk-theme .bpill, .kk-theme .inbox, .kk-theme .tipc, .kk-theme .hintc { background: var(--kk-glass) !important; border: 1px solid var(--kk-line) !important; color: var(--kk-ink) !important; backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); box-shadow: var(--kk-sh) !important; }
.kk-theme .dock .dk { color: var(--kk-mut); border-radius: 12px; } .kk-theme .dock .dk:hover { background: var(--kk-card2); color: var(--kk-ink); }
.kk-theme .dock .dk.pri { background: linear-gradient(135deg, var(--kk-acc), #1f56c8) !important; color: #fff !important; box-shadow: 0 6px 20px rgba(47,111,237,.45); }
.kk-theme .inbox .n { background: var(--kk-warn); color: #2a1d00; } .kk-theme .inbox { color: var(--kk-ink) !important; }
.kk-theme #panel { background: var(--kk-solid); border-left: 1px solid var(--kk-line); color: var(--kk-ink); }
.kk-theme .tag .tname { background: rgba(255,255,255,.92); color: var(--kk-ink); border: 1px solid var(--kk-line); }
.kk-theme #modal .mcard { background: var(--kk-solid); color: var(--kk-ink); border: 1px solid var(--kk-line); }
.kk-theme #modal { position: fixed; z-index: 45; } /* 看螢幕：蓋過成員的名牌、對話泡泡、樓層箭頭、下面的部門面板（浮在上面會擋住） */

/* 共用：按鈕、膠囊、金幣 */
.kk-btn { border: 1px solid transparent; background: var(--kk-card); border-radius: 10px; padding: 7px 12px; font: 600 12.5px var(--kk-font); color: var(--kk-ink); cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: background .15s, border-color .15s, transform .1s; white-space: nowrap; }
.kk-btn:hover { background: var(--kk-card2); border-color: var(--kk-line); } .kk-btn:active { transform: translateY(1px); }
.kk-btn svg { width: 15px; height: 15px; flex: none; }
.kk-done, .kk-btn.pri { background: linear-gradient(135deg, var(--kk-acc), #1f56c8) !important; color: #fff !important; box-shadow: 0 6px 18px rgba(47,111,237,.35); }
.kk-warn { color: var(--kk-bad) !important; }
.kk-coin { display: inline-flex; align-items: center; gap: 6px; padding: 0 12px 0 8px; height: 32px; border-radius: 10px; background: rgba(255,191,60,.1); font: 800 13px var(--kk-font); color: #a86f00; }
.kk-coin i, .kk-p i { width: 14px; height: 14px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #fff3b0, #f5b83d 60%, #c98a1c); box-shadow: inset 0 0 0 1.5px #d99a2b, 0 0 10px rgba(255,191,60,.45); display: inline-block; flex: none; }
.kk-p { display: inline-flex; align-items: center; gap: 3px; color: #a86f00; font-size: 11px; font-weight: 700; }
.kk-pill { font-size: 11px; font-weight: 700; border-radius: 999px; padding: 2px 9px; background: var(--kk-card2); color: var(--kk-mut); white-space: nowrap; display: inline-flex; align-items: center; gap: 5px; }
.kk-pill.work { background: rgba(61,220,151,.14); color: var(--kk-ok); } .kk-pill.wait { background: rgba(255,191,60,.14); color: var(--kk-warn); } .kk-pill.err { background: rgba(255,107,139,.14); color: var(--kk-bad); }
.kk-pill.rest { background: rgba(108,200,255,.14); color: var(--kk-rest); } .kk-pill.sleep { background: rgba(185,166,255,.14); color: var(--kk-sleep); } .kk-pill.home { background: rgba(15,23,42,0.036); color: var(--kk-dim); }
.kk-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--kk-dim); display: inline-block; flex: none; }
.kk-dot.work { background: var(--kk-ok); box-shadow: 0 0 8px var(--kk-ok); } .kk-dot.wait { background: var(--kk-warn); box-shadow: 0 0 8px var(--kk-warn); } .kk-dot.rest { background: var(--kk-rest); } .kk-dot.sleep { background: var(--kk-sleep); } .kk-dot.err { background: var(--kk-bad); }
.kk-x { width: 30px; height: 30px; border-radius: 10px; border: 0; background: var(--kk-card); color: var(--kk-mut); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; } .kk-x:hover { background: var(--kk-card2); color: var(--kk-ink); } .kk-x svg { width: 16px; height: 16px; }
.kk-ava { border-radius: 50%; background: radial-gradient(circle at 50% 35%, #dfe4ec, #f4f6f9); box-shadow: 0 0 0 2px var(--c, rgba(15,23,42,0.072)); flex: none; }
.kk-sheet-hd { display: flex; align-items: center; gap: 10px; padding: 16px 18px 12px; position: sticky; top: 0; background: linear-gradient(var(--kk-solid) 80%, transparent); z-index: 2; }
.kk-sheet-hd h3 { margin: 0; font-size: 17px; font-weight: 800; letter-spacing: .02em; } .kk-sheet-hd .sp { flex: 1; } .kk-sheet-hd small { color: var(--kk-mut); font-weight: 500; }
.kk-seg { display: inline-flex; background: var(--kk-card); border-radius: 10px; padding: 3px; gap: 2px; } .kk-seg button { border: 0; background: transparent; color: var(--kk-mut); font: 600 12px var(--kk-font); padding: 5px 10px; border-radius: 8px; cursor: pointer; } .kk-seg button.on { background: var(--kk-card2); color: var(--kk-ink); box-shadow: 0 0 0 1px var(--kk-line2) inset; }
.kk-theme ::-webkit-scrollbar { width: 8px; height: 8px; } .kk-theme ::-webkit-scrollbar-thumb { background: rgba(15,23,42,0.072); border-radius: 8px; } .kk-theme ::-webkit-scrollbar-track { background: transparent; }

/* 上方：接在大樓名稱旁邊的主選單 */
#kkBar { display: flex; gap: 4px; align-items: center; margin-left: 8px; padding: 4px; border-radius: 14px; background: var(--kk-glass); border: 1px solid var(--kk-line); box-shadow: var(--kk-sh); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); font: 600 13px var(--kk-font); color: var(--kk-ink); }
#kkBar.float { position: fixed; left: 16px; top: 64px; z-index: 30; margin: 0; }
#kkBar button { border: 0; background: transparent; color: var(--kk-mut); border-radius: 10px; height: 32px; padding: 0 12px; font: inherit; cursor: pointer; display: inline-flex; align-items: center; gap: 7px; transition: background .15s, color .15s; }
#kkBar button svg { width: 16px; height: 16px; } #kkBar button:hover { background: var(--kk-card2); color: var(--kk-ink); }
#kkBar button.on { background: rgba(47,111,237,.2); color: var(--kk-acc); box-shadow: 0 0 0 1px rgba(47,111,237,.55) inset; }
#kkBar .sep { width: 1px; height: 20px; background: var(--kk-line); margin: 0 2px; }
#kkBar .cnt { font-size: 11px; font-weight: 800; color: var(--kk-ok); background: rgba(61,220,151,.12); border-radius: 999px; padding: 1px 6px; }

/* 點一位成員：左上小卡 */
#kkDress { position: fixed; left: 16px; top: 140px; z-index: 33; width: 330px; max-height: calc(100vh - 160px); overflow: auto; border-radius: 20px; padding: 14px; }
#kkDress h4 { margin: 14px 0 8px; font-size: 11.5px; color: var(--kk-mut); font-weight: 700; letter-spacing: .06em; }
#kkDress .pre { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
#kkDress .pre button { border: 1px solid var(--kk-line2); background: var(--kk-card); color: var(--kk-ink); border-radius: 10px; padding: 8px 4px; font: 600 12.5px var(--kk-font); cursor: pointer; }
#kkDress .pre button.on { border-color: var(--kk-acc); background: rgba(47,111,237,.1); color: var(--kk-acc); }
#kkDress .pal { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
#kkDress .pal i { width: 26px; height: 26px; border-radius: 50%; cursor: pointer; box-shadow: 0 0 0 2px #fff, 0 0 0 3px var(--kk-line2); }
#kkDress .pal i.on { box-shadow: 0 0 0 2px #fff, 0 0 0 4px var(--kk-acc); }
#kkDress .pick { width: 26px; height: 26px; border-radius: 50%; overflow: hidden; box-shadow: 0 0 0 1px var(--kk-line2); background: conic-gradient(#f55, #fd5, #5d5, #5df, #55f, #f5f, #f55); cursor: pointer; position: relative; }
#kkDress .pick input { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; height: 100%; border: 0; padding: 0; }
#kkDress .ft { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-top: 16px; padding-top: 10px; border-top: 1px solid var(--kk-line); }
#kkDress .bill { font-size: 11.5px; color: var(--kk-mut); }
#kkWho .kk-btn { margin-left: 6px; flex: none; }
#kkWho { position: fixed; left: 16px; top: 66px; z-index: 30; border-radius: var(--kk-r); padding: 10px 12px; display: flex; gap: 10px; align-items: center; max-width: 460px; }
#kkWho img { width: 44px; height: 44px; } #kkWho b { font-size: 14px; } #kkWho small { color: var(--kk-mut); font-weight: 500; } #kkWho .st { display: block; font-size: 11.5px; color: var(--kk-mut); margin-top: 3px; }

/* 布置：下方家具目錄 */
#kkCat { position: fixed; left: 50%; bottom: 14px; transform: translateX(-50%); z-index: 31; width: min(1000px, calc(100vw - 28px)); border-radius: 20px; padding: 12px 14px; }
#kkCat .hd { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; flex-wrap: wrap; } #kkCat .hd b { font-size: 15px; } #kkCat .tip { color: var(--kk-mut); font-size: 12px; flex: 1; min-width: 160px; }
#kkCat .row { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 6px; }
#kkCat .tabs { display: flex; gap: 6px; margin-bottom: 9px; flex-wrap: wrap; } #kkCat .tabs button { border: 1px solid var(--kk-line); background: var(--kk-card); color: var(--kk-mut); border-radius: 999px; padding: 5px 13px; font: 700 12.5px var(--kk-font); cursor: pointer; } #kkCat .tabs button:hover { color: var(--kk-ink); } #kkCat .tabs button.on { background: var(--kk-acc); border-color: var(--kk-acc); color: #fff; }
#kkCat .sl { display: inline-flex; align-items: center; gap: 4px; background: var(--kk-card); border-radius: 10px; padding: 3px 4px 3px 9px; font-size: 12px; color: var(--kk-mut); } #kkCat .sl button { border: 0; background: var(--kk-card2); color: var(--kk-ink); border-radius: 8px; width: 26px; height: 26px; cursor: pointer; font: 800 13px var(--kk-font); } #kkCat .sl button.on { background: var(--kk-acc); color: #fff; }
.kk-plus.kk-plot { width: auto; height: auto; padding: 7px 14px; border-radius: 999px; font: 800 13px var(--kk-font); white-space: nowrap; }
#kkTool .nt { font-size: 12px; color: var(--kk-mut); padding: 0 6px; }
#kkCat .it { flex: 0 0 auto; width: 84px; border: 1px solid var(--kk-line); border-radius: 14px; background: var(--kk-card); padding: 6px 4px; cursor: pointer; text-align: center; font-size: 12px; color: var(--kk-ink); transition: border-color .15s, background .15s, transform .15s; }
#kkCat .it:hover { background: var(--kk-card2); transform: translateY(-2px); }
#kkCat .it img { width: 64px; height: 64px; display: block; margin: 0 auto 4px; border-radius: 10px; background: radial-gradient(circle at 50% 40%, rgba(15,23,42,0.06), transparent 70%); }
#kkCat .it.on { border-color: var(--kk-acc); background: rgba(47,111,237,.16); box-shadow: 0 0 0 1px var(--kk-acc) inset; } #kkCat .it.poor img { opacity: .45; filter: grayscale(.6); }
#kkCat .sz { display: inline-flex; align-items: center; gap: 6px; background: var(--kk-card); border-radius: 10px; padding: 3px 4px; }
#kkCat .sz button { border: 0; background: var(--kk-card2); color: var(--kk-ink); border-radius: 8px; width: 26px; height: 26px; cursor: pointer; font: 700 14px sans-serif; }
#kkTool { position: fixed; left: 50%; bottom: 200px; z-index: 32; display: flex; gap: 6px; align-items: center; border-radius: 14px; padding: 7px 9px; transform: translateX(-50%); white-space: nowrap; max-width: calc(100vw - 20px); }
#kkTool[hidden] { display: none; } #kkTool b { padding: 0 4px 0 6px; font-size: 14px; } #kkTool .st { font-size: 12px; font-weight: 700; color: #54e0a0; padding-right: 6px; } #kkTool.bad { box-shadow: 0 0 0 2px #ff4d4d, 0 10px 30px rgba(255,60,60,.25); } #kkTool.bad .st { color: #ff6b6b; }
#kkTool kbd { display: inline-grid; place-items: center; min-width: 18px; height: 18px; border-radius: 5px; background: rgba(15,23,42,0.084); font: 800 11px var(--kk-font); padding: 0 4px; } #kkTool .kk-cancel { background: #ff4d4d; color: #fff; }
#kkTool i { width: 18px; height: 18px; border-radius: 50%; display: inline-block; cursor: pointer; border: 2px solid rgba(15,23,42,0.15); }

/* 換裝（左邊） */

.kk-toast { position: fixed; left: 50%; top: 18px; transform: translateX(-50%); z-index: 60; background: var(--kk-solid, #ffffff); color: #1d2433; border: 1px solid rgba(15,23,42,0.072); border-radius: 12px; padding: 10px 16px; font: 600 13px var(--kk-font, sans-serif); box-shadow: 0 12px 34px rgba(20,30,50,.12); transition: opacity .4s, transform .4s; }
.kk-confirm { position: fixed; inset: 0; z-index: 70; display: grid; place-items: center; background: rgba(30,40,60,.22); }
.kk-confirm .box { min-width: 260px; max-width: calc(100vw - 32px); background: var(--kk-solid, #ffffff); color: #1d2433; border: 1px solid rgba(15,23,42,0.084); border-radius: 16px; padding: 18px 20px 14px; box-shadow: 0 18px 48px rgba(20,30,50,.14); font: 13px var(--kk-font, sans-serif); }
.kk-confirm b { display: block; font-size: 15px; margin-bottom: 6px; } .kk-confirm p { margin: 0 0 14px; opacity: .75; } .kk-confirm p:empty { display: none; }
.kk-confirm .btns { display: flex; gap: 8px; justify-content: flex-end; } .kk-confirm button { border: 0; border-radius: 10px; padding: 8px 16px; font: 700 13px var(--kk-font, sans-serif); cursor: pointer; background: rgba(15,23,42,0.06); color: #1d2433; }
.kk-confirm [data-ok] { background: linear-gradient(135deg, #8b5cf6, #ec4899); } .kk-confirm [data-ok].bad { background: #e5486b; }
.kk-toast.bad { border-color: rgba(255,107,139,.5); color: #ffc2cf; } .kk-toast.out { opacity: 0; transform: translate(-50%, -12px); }

/* 聚焦模式：下方部門面板 */
#dock { transition: transform .4s cubic-bezier(.2,.8,.2,1), opacity .3s; }
#dock.kk-out { transform: translate(-50%, 160%); opacity: 0; pointer-events: none; }
#ov.kk-focus .tag, #ov.kk-focus .rl, #ov.kk-focus .relt { display: none !important; }
#kkDept { position: fixed; left: 50%; bottom: 14px; transform: translate(-50%, 0); z-index: 31; width: min(1000px, calc(100vw - 28px)); max-height: 44vh; overflow: auto; border-radius: 20px; padding: 14px 16px; transition: transform .4s cubic-bezier(.2,.8,.2,1), opacity .3s; }
#kkDept.hide { transform: translate(-50%, 130%); opacity: 0; pointer-events: none; }
#kkDept .hd { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; } #kkDept .hd .dot { width: 12px; height: 12px; border-radius: 50%; box-shadow: 0 0 12px currentColor; }
#kkDept .hd b { font-size: 17px; font-weight: 800; } #kkDept .hd .sp { flex: 1; } #kkDept .kpi { color: var(--kk-mut); font-size: 12px; }
#kkDept h5 { margin: 14px 0 8px; font-size: 11.5px; color: var(--kk-mut); letter-spacing: .06em; }
#kkDept .jobs { display: grid; gap: 6px; } #kkDept .job { display: flex; gap: 10px; align-items: center; background: var(--kk-card); border: 1px solid var(--kk-line); border-radius: 12px; padding: 8px 12px; cursor: pointer; transition: background .15s; } #kkDept .job:hover { background: var(--kk-card2); }
#kkDept .job b { flex: 1; font-weight: 600; }
#kkDept .mem { display: flex; gap: 8px; flex-wrap: wrap; } #kkDept .mem div { display: flex; gap: 8px; align-items: center; background: var(--kk-card); border: 1px solid var(--kk-line); border-radius: 999px; padding: 3px 12px 3px 3px; font-size: 12.5px; } #kkDept .mem div:hover { background: var(--kk-card2); } #kkDept .mem img { width: 30px; height: 30px; border-radius: 50%; background: #eef1f6; }
#kkChips { position: fixed; left: 0; top: 0; z-index: 20; pointer-events: none; }
.kk-chip { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 7px; background: rgba(20,18,34,.9); border-radius: 999px; padding: 3px 12px 3px 3px; box-shadow: 0 8px 22px rgba(0,0,0,.4), 0 0 0 1.5px var(--c, rgba(15,23,42,0.12)); font: 700 12px var(--kk-font); color: #1d2433; white-space: nowrap; transform: translate(-50%, -100%); pointer-events: auto; cursor: pointer; backdrop-filter: blur(8px); }
.kk-chip img { width: 30px; height: 30px; border-radius: 50%; background: #eef1f6; } .kk-chip small { display: flex; align-items: center; font-weight: 500; color: #5f6878; max-width: 200px; overflow: hidden; text-overflow: ellipsis; }
.kk-chip .s { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #8a93a3; margin-right: 5px; flex: none; } .kk-chip .s.work { background: #1fa971; box-shadow: 0 0 6px #1fa971; } .kk-chip .s.wait { background: #e09a00; } .kk-chip .s.rest { background: #3d9ad6; } .kk-chip .s.sleep { background: #8fa7e0; }

/* 編輯模式：＋、拉長 */
.kk-plus { position: fixed; z-index: 25; width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 14px; border: 2px dashed var(--kk-acc); background: rgba(47,111,237,.18); color: #d9ceff; font: 700 26px/1 sans-serif; cursor: ew-resize; display: flex; align-items: center; justify-content: center; touch-action: none; box-shadow: 0 0 20px rgba(47,111,237,.35); }
.kk-plus:hover { background: rgba(47,111,237,.35); }
.kk-ghostroom { position: fixed; z-index: 24; border: 2px dashed var(--kk-acc2); background: rgba(62,224,255,.1); border-radius: 12px; pointer-events: none; display: flex; align-items: flex-end; justify-content: center; padding-bottom: 8px; box-sizing: border-box; font: 800 15px var(--kk-font); color: #bff6ff; text-shadow: 0 2px 8px rgba(0,0,0,.6); }
.kk-menu { position: fixed; z-index: 40; border-radius: 16px; padding: 8px; display: grid; gap: 4px; min-width: 240px; }
.kk-menu button { display: flex; justify-content: space-between; gap: 10px; align-items: center; border: 1px solid transparent; background: var(--kk-card); color: var(--kk-ink); border-radius: 10px; padding: 9px 12px; font: 600 13px var(--kk-font); cursor: pointer; text-align: left; } .kk-menu button:hover { background: rgba(47,111,237,.16); border-color: rgba(47,111,237,.4); }
.kk-menu input, .kk-menu textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--kk-line2); border-radius: 10px; font: 13px var(--kk-font); background: rgba(15,23,42,.04); color: var(--kk-ink); }
.kk-menu .t { font-weight: 800; padding: 4px 6px 6px; }

/* 右邊抽屜：績效、成員 */
#kkPerf, #kkCrew { position: fixed; right: 16px; top: 14px; bottom: 16px; z-index: 35; width: min(580px, calc(100vw - 32px)); overflow: auto; border-radius: 22px; padding: 0 0 16px; background: var(--kk-solid) !important; }
#kkPerf { padding: 0 18px 18px; }
#kkPerf h3 { margin: 0 -18px 10px; padding: 16px 18px 12px; font-size: 17px; font-weight: 800; display: flex; align-items: center; gap: 8px; position: sticky; top: 0; background: var(--kk-solid); z-index: 2; } #kkPerf h3 .sp { flex: 1; }
#kkPerf h4 { margin: 18px 0 8px; font-size: 11.5px; color: var(--kk-mut); letter-spacing: .06em; }
#kkPerf .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 8px; } #kkPerf .card { background: var(--kk-card); border: 1px solid var(--kk-line); border-radius: 14px; padding: 10px 12px; } #kkPerf .card b { display: block; font-size: 20px; font-weight: 800; } #kkPerf .card span { font-size: 11px; color: var(--kk-mut); }
#kkPerf table { width: 100%; border-collapse: collapse; font-size: 12.5px; } #kkPerf th { text-align: left; color: var(--kk-mut); font-weight: 600; padding: 6px; border-bottom: 1px solid var(--kk-line); } #kkPerf td { padding: 7px 6px; border-bottom: 1px solid rgba(15,23,42,0.03); } #kkPerf td img { width: 26px; height: 26px; border-radius: 50%; vertical-align: middle; margin-right: 6px; background: #eef1f6; }
#kkPerf p { color: var(--kk-mut); }
.kk-rate { border: 1px solid var(--kk-line); border-radius: 14px; padding: 10px 12px; margin-bottom: 8px; background: var(--kk-card); color: var(--kk-ink); }
.kk-rate .stars { font-size: 22px; letter-spacing: 2px; cursor: pointer; color: rgba(15,23,42,0.108); user-select: none; } .kk-rate .stars span.on { color: #ffcf4d; text-shadow: 0 0 10px rgba(255,207,77,.5); }
.kk-rate textarea { width: 100%; box-sizing: border-box; margin: 8px 0; border: 1px solid var(--kk-line2); border-radius: 10px; padding: 8px 10px; font: 13px var(--kk-font); min-height: 56px; background: rgba(15,23,42,.04); color: var(--kk-ink); }
#panel .kk-rate { margin: 0 16px 16px; }

/* 成員（管理） */
#kkCrew .sum { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; padding: 0 18px 12px; }
#kkCrew .sum div { background: var(--kk-card); border: 1px solid var(--kk-line); border-radius: 14px; padding: 9px 12px; } #kkCrew .sum b { display: block; font-size: 20px; font-weight: 800; } #kkCrew .sum span { font-size: 11px; color: var(--kk-mut); display: flex; align-items: center; gap: 5px; }
#kkCrew .bar2 { display: flex; gap: 8px; align-items: center; padding: 0 18px 8px; flex-wrap: wrap; }
#kkCrew .bar2 input { flex: 1; min-width: 140px; padding: 8px 12px; border: 1px solid var(--kk-line2); border-radius: 10px; background: rgba(15,23,42,.04); color: var(--kk-ink); font: 13px var(--kk-font); }
#kkCrew .grp { padding: 4px 18px 0; } #kkCrew .grp h4 { display: flex; align-items: center; gap: 8px; margin: 14px 0 8px; font-size: 12px; color: var(--kk-mut); letter-spacing: .04em; } #kkCrew .grp h4 i { width: 10px; height: 10px; border-radius: 3px; } #kkCrew .grp h4 small { color: var(--kk-dim); font-weight: 500; }
#kkCrew .row { display: grid; grid-template-columns: 44px 1fr auto; gap: 10px; align-items: center; padding: 9px 10px; border-radius: 14px; background: var(--kk-card); border: 1px solid var(--kk-line); margin-bottom: 6px; transition: background .15s, border-color .15s; }
#kkCrew .row:hover { background: var(--kk-card2); border-color: var(--kk-line2); }
#kkCrew .row.off { opacity: .72; } #kkCrew .row img { width: 44px; height: 44px; cursor: pointer; }
#kkCrew .nm { display: flex; align-items: center; gap: 6px; min-width: 0; } #kkCrew .nm b { font-size: 14px; } #kkCrew .nm small { color: var(--kk-dim); font-size: 11px; }
#kkCrew .st { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--kk-mut); margin-top: 3px; min-width: 0; } #kkCrew .st span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#kkCrew .job { font-size: 11.5px; color: var(--kk-dim); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#kkCrew .ac { display: flex; gap: 4px; align-items: center; } #kkCrew .ac .kk-btn { padding: 6px 9px; }
#kkCrew select { padding: 6px 8px; border-radius: 10px; border: 1px solid var(--kk-line2); background: #ffffff; color: var(--kk-ink); font: 600 12px var(--kk-font); cursor: pointer; }
#kkCrew .empty { padding: 30px 18px; color: var(--kk-mut); text-align: center; }

/* 滑到電腦上：螢幕畫面 */
@keyframes kkpop { from { opacity: 0; transform: translateY(6px) scale(.97); } }

.tag.kk-vac .tname::after { content: ' · 休假中'; color: #3d9ad6; }
.tag.kk-gone { display: none !important; }

/* ===== 介面骨架：左邊導覽列、上面狀態、下面一顆主按鈕、左下視角控制 ===== */
.kk-theme body { background: linear-gradient(180deg, #2b86ea 0%, #58aef8 38%, #a9dcff 72%, #dff4ff 100%); }
.kk-theme .bar { left: 96px; }
#kkRail { position: fixed; left: 12px; top: 12px; bottom: 12px; width: 72px; z-index: 30; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px 6px; border-radius: 22px; overflow: hidden auto; scrollbar-width: none;
  background: var(--kk-glass); border: 1px solid var(--kk-line); box-shadow: var(--kk-sh); backdrop-filter: blur(14px) saturate(1.3); -webkit-backdrop-filter: blur(14px) saturate(1.3); }
#kkRail button { flex: none; border: 0; background: transparent; color: var(--kk-mut); width: 58px; height: 56px; border-radius: 16px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 0; font: 600 11px/1 var(--kk-font); cursor: pointer; white-space: nowrap; overflow: hidden; transition: background .15s, color .15s, transform .1s; }
#kkRail button[hidden] { display: none; }
#kkRail button svg, #kkRail button::before { width: 22px; height: 22px; flex: none; }
#kkRail button.dk::before { content: ''; background: currentColor; -webkit-mask: var(--ic) center / 22px no-repeat; mask: var(--ic) center / 22px no-repeat; }
#kkRail button:hover { background: var(--kk-card2); color: var(--kk-ink); } #kkRail button:active { transform: scale(.96); }
#kkRail button.on { background: rgba(47,111,237,.22); color: var(--kk-acc); box-shadow: 0 0 0 1px rgba(47,111,237,.6) inset, 0 6px 18px rgba(47,111,237,.25); }
#kkRail .sep { flex: none; width: 34px; height: 1px; background: var(--kk-line); margin: 4px 0; } #kkRail .sp { flex: 1; min-height: 6px; }
#kkSet { position: fixed; left: 96px; bottom: 68px; z-index: 41; width: 270px; box-sizing: border-box; padding: 10px; border-radius: 18px; display: grid; gap: 6px; }
#kkSet[hidden] { display: none; } #kkSet .t { font-weight: 800; font-size: 13px; padding: 2px 4px 4px; } #kkSet .note { color: var(--kk-mut); font-size: 12px; padding: 0 4px 4px; }
#kkSet .rows { display: grid; gap: 6px; } #kkSet .pwrap { display: block; }
#kkSet .dk { width: 100%; height: 42px; justify-content: flex-start; background: var(--kk-card); color: var(--kk-ink); border: 1px solid var(--kk-line); border-radius: 12px; padding: 0 12px; font: 600 13px var(--kk-font); } #kkSet .dk:hover { background: var(--kk-card2); } #kkSet .dk[hidden] { display: none; }
#kkSet .pmenu { left: 0; transform: none; bottom: calc(100% + 8px); }
#kkSet .vibe { display: flex; align-items: center; gap: 8px; padding: 6px 8px 6px 12px; background: var(--kk-card); border: 1px solid var(--kk-line); border-radius: 12px; font: 600 13px var(--kk-font); } #kkSet .vibe > span { flex: none; } #kkSet .vibe .kk-seg { flex: 1; display: flex; } #kkSet .vibe .kk-seg button { flex: 1; padding: 4px 0; font-size: 12px; }
#kkView { position: fixed; left: 96px; bottom: 14px; z-index: 29; display: flex; gap: 2px; padding: 4px; border-radius: 14px; background: var(--kk-glass); border: 1px solid var(--kk-line); box-shadow: var(--kk-sh); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); transition: opacity .25s, transform .3s; }
#kkView .dk { color: var(--kk-mut); border-radius: 10px; } #kkView .dk:hover { background: var(--kk-card2); color: var(--kk-ink); } #kkView .dk[aria-pressed="true"] { background: rgba(47,111,237,.22); color: var(--kk-acc); box-shadow: 0 0 0 1px rgba(47,111,237,.6) inset; }
body.kk-focusing #kkView { opacity: 0; transform: translateY(20px); pointer-events: none; }
/* 下面只留一顆主按鈕 */
.kk-theme #dock { background: none !important; border: 0 !important; box-shadow: none !important; padding: 0; bottom: 18px; backdrop-filter: none; -webkit-backdrop-filter: none; }
.kk-theme #dock .dsep { display: none; }
.kk-theme #dReq { height: 54px; padding: 0 22px 0 18px; border-radius: 27px; font-size: 16px; font-weight: 800; gap: 10px; background: linear-gradient(135deg, #4f86f2, #1f56c8); color: #fff; box-shadow: 0 12px 34px rgba(31,86,200,.55), 0 0 0 1px rgba(15,23,42,0.132) inset; transition: transform .15s, box-shadow .15s; }
.kk-theme #dReq:hover { transform: translateY(-2px); box-shadow: 0 16px 40px rgba(31,86,200,.65), 0 0 0 1px rgba(15,23,42,0.18) inset; }
.kk-theme #dReq svg { width: 20px; height: 20px; }
.kk-theme #dReq::after { content: '跟總管說你想做什麼'; font-size: 12.5px; font-weight: 500; opacity: .85; margin-left: 4px; padding-left: 12px; border-left: 1px solid rgba(15,23,42,0.21); }
.kk-theme .hintc { bottom: 88px; }
/* 右上：需要你處理（最重要，有事就亮） */
.kk-theme .inbox { height: 44px; padding: 0 16px 0 10px; font-size: 14px; border-radius: 22px; }
.kk-theme .inbox.has { background: linear-gradient(135deg, #ffcf5a, #ff9f2e) !important; color: #2a1800 !important; border-color: transparent !important; box-shadow: 0 10px 30px rgba(255,160,40,.5) !important; font-weight: 800; }
.kk-theme .inbox.has .n { background: rgba(0,0,0,.2); color: #2a1800; }
/* 點部門先放大；右上角眼睛 → 3D 視角（等角、近的牆拿掉），再點一次回到放大 */
#kkEye { position: fixed; top: 70px; right: 18px; z-index: 31; width: 44px; height: 44px; border-radius: 22px; display: grid; place-items: center; cursor: pointer; color: var(--kk-ink); background: var(--kk-glass); border: 1px solid var(--kk-line); box-shadow: var(--kk-sh); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); transition: transform .15s, background .15s, opacity .2s; }
#kkEye:hover { transform: translateY(-1px); background: var(--kk-card2); }
#kkEye[aria-pressed="true"] { background: linear-gradient(135deg, #4f86f2, #1f56c8); color: #fff; border-color: transparent; box-shadow: 0 10px 28px rgba(31,86,200,.5); }
#kkEye b { font: 900 14px/1 var(--kk-font); letter-spacing: .02em; }
#kkEye[hidden] { display: none; }
/* 上面的狀態（大樓名稱旁）*/
#kkBar .chip { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 10px; font: 700 12.5px var(--kk-font); color: var(--kk-ink); }
#kkBar .chip small { color: var(--kk-mut); font-weight: 600; }
#kkBar .chip .kk-dot { width: 8px !important; height: 8px !important; min-width: 0; padding: 0; }
/* 編輯模式的提示 */
#kkMode { position: fixed; left: 50%; top: 14px; transform: translateX(-50%); z-index: 34; display: flex; align-items: center; gap: 14px; padding: 8px 8px 8px 16px; border-radius: 16px; background: rgba(62,224,255,.14); border: 1px solid rgba(62,224,255,.5); box-shadow: var(--kk-sh); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); color: #e6fbff; font: 600 13px var(--kk-font); white-space: nowrap; }
#kkMode[hidden] { display: none; } #kkMode b { color: #7df0ff; } #kkMode span { color: #bfe9f2; } #kkMode kbd { display: inline-grid; place-items: center; min-width: 20px; height: 20px; border-radius: 6px; background: rgba(15,23,42,0.084); font: 800 13px var(--kk-font); padding: 0 4px; }
#kkWho { left: 96px !important; } #kkDress { left: 96px !important; }
body.kk-scr #tip { display: none !important; }
#kkSay { position: fixed; left: 0; top: 0; z-index: 21; pointer-events: none; }
.kk-say { position: absolute; left: 0; top: 0; max-width: 190px; padding: 5px 10px; border-radius: 12px; background: #fffdf8; color: #2a2540; border: 2px solid var(--c, #2f6fed); font: 700 12px/1.35 var(--kk-font, sans-serif); white-space: nowrap; box-shadow: 0 6px 16px rgba(20,30,50,.08); animation: kkfade .2s ease-out; }
@keyframes kkfade { from { opacity: 0; } }
.kk-say::after { content: ''; position: absolute; left: 50%; bottom: -7px; width: 10px; height: 10px; margin-left: -5px; background: #fffdf8; border-right: 2px solid var(--c, #2f6fed); border-bottom: 2px solid var(--c, #2f6fed); transform: rotate(45deg); }
#kkSet .vol { display: flex; align-items: center; gap: 8px; padding: 6px 12px; background: var(--kk-card); border: 1px solid var(--kk-line); border-radius: 12px; font: 600 13px var(--kk-font); } #kkSet .vol svg { width: 16px; height: 16px; flex: none; } #kkSet .vol input { flex: 1; accent-color: var(--kk-acc); min-width: 0; }
#kkNav { position: fixed; left: 0; top: 0; z-index: 22; pointer-events: none; opacity: 0; transition: opacity .25s; } #kkNav.on { opacity: 1; }
#kkNav button { position: absolute; left: 0; top: 0; display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px; border-radius: 17px; border: 1px solid rgba(15,23,42,0.132); background: rgba(255,255,255,.92); color: #1d2433; font: 700 12.5px var(--kk-font); cursor: pointer; white-space: nowrap; box-shadow: 0 8px 22px rgba(0,0,0,.35); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); transition: background .15s, box-shadow .15s; }
#kkNav.on button { pointer-events: auto; } #kkNav button svg { width: 16px; height: 16px; flex: none; }
#kkNav button:hover { background: rgba(47,111,237,.55); box-shadow: 0 8px 26px rgba(47,111,237,.5); }
#kkNav button.side { height: 44px; padding: 0 16px; border-radius: 22px; font-size: 13.5px; background: linear-gradient(135deg, rgba(47,111,237,.95), rgba(107,77,255,.95)); border-color: rgba(15,23,42,0.18); } #kkNav button.side svg { width: 20px; height: 20px; }
@media (max-width: 760px) { .kk-theme #dReq::after { display: none; } #kkBar .chip small { display: none; } }
/* ===== 手機（避免畫面裁切、介面互相擋住）=====
   以前左邊那條導覽列照電腦做，手機上佔掉四分之一寬，還把上面那條推出螢幕外，整頁被撐寬（390 寬的手機變 477）→ 左右亂跑、被切掉。
   手機改成：導覽列放到最下面一排（像一般 App 的分頁列）；其他浮窗一律左右各留 8px、不超出螢幕、疊在分頁列上面，不互相蓋。 */
@media (max-width: 760px) {
  .kk-theme, .kk-theme body { overflow-x: hidden; }
  .kk-theme { --kk-tabh: 60px; --kk-foot: calc(var(--kk-tabh) + max(8px, env(safe-area-inset-bottom, 0px)) + 8px); }
  #kkRail { left: 8px; right: 8px; top: auto; bottom: max(8px, env(safe-area-inset-bottom, 0px)); width: auto; height: var(--kk-tabh); flex-direction: row; justify-content: space-between; gap: 0; padding: 4px; border-radius: 20px; overflow: auto hidden; }
  #kkRail button { flex: 1 1 0; min-width: 38px; width: auto; height: 52px; gap: 3px; font-size: 10.5px; border-radius: 14px; }
  #kkRail .sep, #kkRail .sp { display: none; }
  .kk-theme .bar { left: 8px; right: auto; max-width: calc(100vw - 16px - 64px); }
  .kk-theme .bar #kkBar { display: none; } /* 「幾人上班」那排：手機放不下，會被切一半；成員分頁看得到 */
  .kk-theme .inbox { right: 8px; padding: 0 10px; }
  .kk-theme .inbox span.txt, .kk-theme .inbox.has span.txt { display: none; } /* 只留數字：字太長會跟左上大樓名稱撞在一起 */
  .kk-theme #dock { bottom: var(--kk-foot); }
  .kk-theme #dReq { height: 48px; font-size: 15px; }
  .kk-theme .hintc { bottom: calc(var(--kk-foot) + 60px); }
  #kkView { left: auto; right: 8px; bottom: calc(var(--kk-foot) + 2px); flex-direction: column; }
  #kkSet { left: 8px; right: 8px; width: auto; bottom: var(--kk-foot); max-height: calc(100vh - var(--kk-foot) - 70px); overflow: auto; }
  #kkWho { left: 8px !important; right: 8px; top: 60px; max-width: none; }
  #kkDress { left: 8px !important; right: 8px; top: 60px; width: auto; max-height: calc(100vh - 60px - var(--kk-foot)); }
  #kkDept, #kkCat { left: 8px; right: 8px; width: auto; transform: none; bottom: var(--kk-foot); max-height: calc(100vh - 60px - var(--kk-foot)); }
  #kkDept.hide { transform: translateY(130%); }
  #kkTool { bottom: calc(var(--kk-foot) + 8px); left: 8px; right: 8px; transform: none; overflow-x: auto; }
  #kkPerf, #kkCrew { left: 8px; right: 8px; top: 8px; bottom: var(--kk-foot); width: auto; }
  #kkCrew .sum { grid-template-columns: repeat(2, 1fr); }
  #kkCrew .row { grid-template-columns: 40px minmax(0, 1fr); } #kkCrew .row .ac { grid-column: 1 / -1; justify-content: flex-end; flex-wrap: wrap; }
  .kk-menu { max-width: calc(100vw - 16px); min-width: 0; }
  #kkMode { left: 8px; right: 8px; transform: none; white-space: normal; flex-wrap: wrap; gap: 8px; }
  .kk-toast { max-width: calc(100vw - 24px); }
  .kk-theme #toasts { top: 60px; }
  /* 右邊抽屜（任務、需要你處理…）：從下面上來、蓋在大樓和角色的對話泡泡上面，底下讓給分頁列；打開時視角鈕、發布需求、成果標籤先收起來 */
  .kk-theme #panel { position: fixed; z-index: 36; top: auto; height: 78vh; bottom: 0; padding-bottom: calc(var(--kk-foot) - 8px); border-radius: 20px 20px 0 0; }
  #kkRail { z-index: 37; }
  .kk-theme:has(.drawer-open) #kkView, .kk-theme:has(.drawer-open) #dock, .kk-theme:has(.drawer-open) .hintc { opacity: 0; pointer-events: none; }
}
`;
document.head.appendChild(css);
try { if (localStorage.getItem('kk-theme-off') !== '1') document.documentElement.classList.add('kk-theme'); } catch { document.documentElement.classList.add('kk-theme'); }

const TW = window.__tower || await new Promise(ok => { const t = setInterval(() => { if (window.__tower) { clearInterval(t); ok(window.__tower); } }, 100); });
const HOOK = window.__towerHooks;
const { DEPT, K } = TW;
F.useTower(TW);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tower': '1' }, body: JSON.stringify(body) })
  .then(async r => ({ ...(await r.json().catch(() => ({}))), status: r.status, ok: r.ok })).catch(e => ({ ok: false, status: 0, error: e.message }));
const api = body => post('/api/theme', body);
const any = a => a[Math.floor(Math.random() * a.length)];
const R = (a, b) => a + Math.random() * (b - a);

let ST = await fetch('/api/theme').then(r => r.ok ? r.json() : null).catch(() => null);
const SERVER = !!ST; // 展示模式（分享連結）讀不到：主題照用，但不能存
ST ||= { theme: 'esports', rooms: {}, layout: {} };
ST.rooms ||= {}; ST.layout ||= {}; ST.wallets ||= {};
const PRICE = ST.prices || { items: {}, rooms: { lounge: 300, game: 400, sport: 400, gym: 400, meeting: 300 }, unlock: { items: {} }, free: {} };
ST.unlocks ||= {};
const on = () => ST.theme === 'esports';
const bidOf = b => b.sid || b.name;
const isDept = r => !!DEPT[r.type]?.dept;
const paid = b => SERVER && !!b?.sid; // 示範大樓（沒接伺服器）不用錢
const coins = b => ST.wallets[bidOf(b)]?.have ?? 0;
// 解鎖：家具（解鎖後那一種隨便擺）；示範大樓全部開放
const unlocked = (b, type, id) => !paid(b) || (PRICE.free?.[type] || []).includes(id) || !!ST.unlocks[bidOf(b)]?.[type]?.includes(id);
const unlockPrice = (type, id) => PRICE.unlock?.[type]?.[id] ?? 0;
async function unlock(b, type, id, name) {
  if (unlocked(b, type, id)) return true;
  const cost = unlockPrice(type, id);
  if (cost > coins(b)) { toast(`金幣不夠：解鎖「${name}」要 ${cost}，你有 ${coins(b)}。完成需求就會有金幣。`, true); return false; }
  if (!(await kkConfirm(`花 ${cost} 金幣解鎖「${name}」？`, '解鎖', `你有 ${coins(b)} 金幣，解鎖後可以一直用。`))) return false;
  const res = await api({ unlock: { building: bidOf(b), type, id } });
  if (res.wallet) ST.wallets[bidOf(b)] = res.wallet;
  if (!res.ok) { toast(res.error || '解鎖失敗', true); renderBar(); return false; }
  ST.unlocks[bidOf(b)] = res.unlocks; renderBar(); toast(`解鎖了：${name}`); AU.sfx('unlock', 0.7); return true;
}
async function refreshWallets() { if (!SERVER) return; const s = await fetch('/api/theme').then(r => r.ok ? r.json() : null).catch(() => null); if (s?.wallets) { ST.wallets = s.wallets; renderBar(); renderCatHead(); } }
// 瀏覽器原生 confirm() 在桌面 App 的瀏覽器裡會直接被當成取消，改用大樓自己的確認框
function kkConfirm(title, ok = '確定', sub = '', danger = false) {
  return new Promise(res => {
    const w = document.createElement('div'); w.className = 'kk-confirm';
    w.innerHTML = `<div class="box"><b></b><p></p><div class="btns"><button data-no>取消</button><button data-ok class="${danger ? 'bad' : ''}"></button></div></div>`;
    w.querySelector('b').textContent = title; w.querySelector('p').textContent = sub; w.querySelector('[data-ok]').textContent = ok;
    const done = v => { document.removeEventListener('keydown', key, true); w.remove(); res(v); };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } else if (e.key === 'Enter') { e.stopPropagation(); done(true); } };
    w.addEventListener('click', e => { if (e.target.closest('[data-ok]')) done(true); else if (e.target.closest('[data-no]') || e.target === w) done(false); });
    document.addEventListener('keydown', key, true); document.body.appendChild(w); w.querySelector('[data-ok]').focus();
  });
}
function toast(text, bad) {
  const t = document.createElement('div'); t.className = 'kk-toast' + (bad ? ' bad' : ''); t.textContent = text; document.body.appendChild(t); if (bad) AU.sfx('error', 0.5);
  setTimeout(() => t.classList.add('out'), 2600); setTimeout(() => t.remove(), 3100);
}

/* ================= 角色：用大樓原本的人物，記下身分（總管、部門長）給輪班、成員面板用；換裝存在伺服器 ================= */
function tagOnly(a) {
  const b = a.b, r = a.room;
  if (a.pm) { a.kk = { key: `${bidOf(b)}|pm`, dept: '大樓總管', pm: true }; return; }
  const k = Math.max(0, r.agents.indexOf(a));
  a.kk = { key: `${bidOf(b)}|${r.type}|${k}`, dept: DEPT[r.type]?.name || '', head: k === 0 };
}
function tagPerson(a) { tagOnly(a); a.look = ST.looks?.[a.kk.key] || null; }
// 換人物：拿掉舊的、照 a.look 蓋新的（沒換裝的人不重蓋，顏色才不會變）
function redressChar(a) {
  const old = a.ch; old?.holder.parent?.remove(old.holder); old?.holder.traverse(o => { if (o.isMesh && o.material?.userData?.pal) o.material.dispose(); });
  a.ch = TW.makeCharacter(a); a.ch.cur = 'Idle'; a.b.agentG.add(a.ch.holder); a._lk = JSON.stringify(a.look || null);
}
function swapChars(b) { for (const a of b.agents) { tagPerson(a); if (JSON.stringify(a.look || null) !== (a._lk ?? 'null')) redressChar(a); } }
// 部門顏色（霓虹）：部門依序輪流
const NEON = ['#ff6b8b', '#3ee0ff', '#ffbf3c', '#3ddc97', '#b98cff', '#ff9f6b', '#5b8cff', '#ff4fd8', '#9be15d', '#ffd166', '#4dd0c8'];
const deptColor = i => NEON[((i % NEON.length) + NEON.length) % NEON.length];

/* ================= 房間種類、樓層配置 ================= */
const KIND = {
  lounge: { name: '休息室', sub: '休息', icon: 'cup', wall: '#f6cdb0', ink: '#c06a3e', c: '#ff9f6b' },
  game: { name: '電玩室', sub: '打電動', icon: 'play', wall: '#d9d3fb', ink: '#5b3fd6', c: '#7b5cff' },
  sport: { name: '運動室', sub: '桌球', icon: 'target', wall: '#cdeedd', ink: '#2f8a5f', c: '#2fbf7f' },
  gym: { name: '健身室', sub: '健身', icon: 'walk', wall: '#ffd9cc', ink: '#d0543a', c: '#ff6b4a' },
  meeting: { name: '圓桌會議室', sub: '開會', icon: 'hand', wall: '#e6defc', ink: '#7b5cff', c: '#8f7cf0' },
};
const LEISURE = new Set(['lounge', 'game', 'sport', 'gym']);
const DEFAULT_EXTRA = ['meeting', 'game', 'sport', 'gym'].map((kind, i) => ({ type: `kk-${kind}-${i + 1}`, kind, w: 1 }));
const kindOf = r => r.type === 'lounge' ? 'lounge' : DEPT[r.type]?.kk || null;
const layoutOf = b => ST.layout[bidOf(b)] || null;
const extrasOf = b => { const L = layoutOf(b); return L ? (L.extra || []) : DEFAULT_EXTRA; };
const PITCH = 2.45, PAD_OUT = 1.45, PAD_IN = 0.45;
const nSeats = r => Math.max(1, r.agents.length);
const deptW = n => Math.min(6, Math.max(1, n)); // 等比例：幾位成員就幾格寬
// 部門房間：照人數拉長（座位拉開），桌子在座位右邊
HOOK.roomW = r => on() ? deptW(nSeats(r)) : null;
HOOK.slots = r => on() && isDept(r) ? nSeats(r) : null;
HOOK.slotX = (r, i) => {
  if (on() && r.type === 'lobby') return bossX(r);
  if (!on() || !isDept(r)) return null;
  const { x0, x1 } = TW.rx(r), n = nSeats(r), a = r.side === 'L' ? x0 + PAD_OUT : x0 + PAD_IN, e = r.side === 'L' ? x1 - PAD_IN : x1 - PAD_OUT;
  const j = r.side === 'L' ? n - 1 - i : i; // 第 0 個（部門長）永遠最靠近電梯
  return a + (j + 0.5) * (e - a) / n + (r.side === 'L' ? 0.57 : 0.07);
};
// 桌子左右鏡射：螢幕放在離鏡頭遠的那一邊（聚焦時左邊的房間從右前方看、右邊的從左前方看）
const mirOf = r => r.type === 'lobby' ? r.side === 'R' : r.side === 'L';
// 坐在桌子後面、面向鏡頭（總管正面坐）
HOOK.seat = a => {
  if (!on() || !(isDept(a.room) || a.room.type === 'lobby')) return null;
  const S = a.room.type === 'lobby' ? D.BOSS_SEAT : D.SEAT;
  const f = mirOf(a.room) ? -S.face : S.face;
  return { x: () => TW.deskX(a), z: () => S.z, face: () => f };
};
const bossX = r => { const { x0, x1 } = TW.rx(r); return r.side === 'L' ? x0 + 1.8 : x1 - 1.16; };
HOOK.roofR = b => on() ? b.rooms.filter(r => r.side === 'R' && r.floor >= 1 && r.type !== 'release').sort((p, q) => q.floor - p.floor)[0] || null : null;
function defineKind(type, kind) {
  const k = KIND[kind]; DEPT[type] = { name: k.name, sub: k.sub, wall: k.wall, ink: k.ink, icon: k.icon, kk: kind };
}
const sig = b => b.rooms.map(r => `${r.type}:${r.floor}${r.side}${r.w}`).join(',');
// 依主題與存好的配置排樓層：部門、休閒間依序往上放，發布台永遠在最上面
function relayout(b) {
  const before = sig(b), L = layoutOf(b) || {};
  for (const r of b.rooms) if (!r.home && !r.kkExtra) r.home = { floor: r.floor, side: r.side, w: r.w };
  const want = on() ? extrasOf(b) : [], keep = new Set(want.map(x => x.type));
  const gone = b.rooms.filter(r => r.kkExtra && !keep.has(r.type));
  if (gone.length) { b.rooms = b.rooms.filter(r => !gone.includes(r)); b.rooms.forEach((r, i) => { r.id = i; }); }
  for (const x of want) {
    defineKind(x.type, x.kind);
    let r = b.rooms.find(q => q.type === x.type);
    if (!r) { r = { type: x.type, floor: 0, side: 'L', w: 1, agents: [], b, id: b.rooms.length, kkExtra: true }; b.rooms.push(r); }
    r.w = Math.min(3, Math.max(1, x.w || L.w?.[x.type] || 1));
  }
  const rel = b.rooms.find(r => r.type === 'release'), lng = b.rooms.find(r => r.type === 'lounge');
  if (!on()) {
    for (const r of b.rooms) if (r.home) { r.floor = r.home.floor; r.side = r.home.side; if (!isDept(r)) r.w = r.home.w; }
    b.topf = rel.floor;
  } else {
    if (lng) lng.w = Math.min(3, Math.max(1, L.w?.lounge || 1));
    const taken = new Set(['-1L', '0L', '0R']), place = (r, f, s) => { r.floor = f; r.side = s; taken.add(f + s); };
    const movable = [...b.rooms.filter(isDept), ...b.rooms.filter(r => r.kkExtra)], later = [];
    for (const r of movable) {
      const p = L.pos?.[r.type] || (r.kkExtra ? want.find(x => x.type === r.type) : null);
      if (p && p.floor >= 1 && !taken.has(p.floor + p.side)) place(r, p.floor, p.side); else later.push(r);
    }
    for (const r of later) for (let f = 1; f < 40; f++) { const s = !taken.has(f + 'L') ? 'L' : !taken.has(f + 'R') ? 'R' : null; if (s) { place(r, f, s); break; } }
    rel.floor = Math.max(1, ...movable.map(r => r.floor)) + 1; rel.side = 'L'; b.topf = rel.floor;
  }
  if (gone.length || sig(b) !== before) resetAgents(b, gone);
}
// 已經排好的「回座位」步驟改成新的座位（主題載入前就排好的）
const reseat = a => { const an = HOOK.seat(a); if (an) for (const s of a.steps) if (s.t === 'do' && s.spot === 'desk') Object.assign(s, an); };
// 樓層變了：大家回到自己的座位重新開始（等批准的不會不見）
function resetAgents(b, gone = []) {
  const Lf = b.lift; Lf.queue = []; Lf.riders = []; Lf.boarding = []; Lf.state = 'idle';
  for (const a of b.agents) {
    a.steps = a.steps.filter(s => s.t === 'do' && s.spot === 'desk' && !gone.includes(s.room)); a.steps.forEach(s => { s.started = false; s.arrived = false; }); reseat(a);
    a.inLift = false; a.liftDone = false; a.boarded = false; a.floor = a.room.floor; a.y = TW.floorY(a.floor); a.x = TW.deskX(a); a.z = HOOK.seat(a)?.z() ?? K.CHAIR_Z; a._off = null; a._home = false;
  }
}
async function saveLayout(b, patch) {
  const L = layoutOf(b) || { extra: DEFAULT_EXTRA.map(x => ({ ...x })), pos: {}, w: {} };
  const next = { extra: L.extra || [], pos: { ...(L.pos || {}) }, w: { ...(L.w || {}) }, ...patch };
  for (const r of b.rooms) if (isDept(r)) next.pos[r.type] ||= { floor: r.floor, side: r.side };
  next.extra = next.extra.map(x => { const r = b.rooms.find(q => q.type === x.type); return { ...x, floor: x.floor ?? r?.floor ?? 0, side: x.side ?? r?.side ?? 'L' }; });
  if (!paid(b)) { ST.layout[bidOf(b)] = next; return { ok: true }; }
  const res = await api({ layout: { building: bidOf(b), ...next } });
  if (res.ok) { ST.layout[bidOf(b)] = next; if (res.wallet) ST.wallets[bidOf(b)] = res.wallet; renderBar(); }
  else toast(res.error || '存不起來', true);
  return res;
}
function rebuild(b) { relayout(b); TW.buildStructure(b); if (FX.r && !b.rooms.includes(FX.r)) exitFocus(); TW.renderer.shadowMap.needsUpdate = true; }

/* ================= 每幀：人物的動作 ================= */
const TYPE = new Set(['type', 'run', 'web']);
const zTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'); g.font = '900 52px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = '#ffffff'; g.strokeText('Z', 32, 34); g.fillStyle = '#6b5cff'; g.fillText('Z', 32, 34); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
function zzz(c, show, t) {
  if (!c.zzz) { if (!show) return; c.zzz = [0, 1, 2].map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: zTex, transparent: true, depthWrite: false, depthTest: false })); s.renderOrder = 20; c.holder.add(s); return s; }); }
  c.zzz.forEach((s, i) => {
    s.visible = show; if (!show) return;
    const p = (t * 0.45 + i / 3) % 1; s.position.set(0.3 + p * 0.4, 1.55 + p * 0.75, 0.1); s.scale.setScalar(0.26 + p * 0.3); s.material.opacity = Math.sin(p * Math.PI);
  });
}
const ease = t => 1 - Math.pow(1 - t, 3);
const turn = (from, to, k) => { let d = to - from; d = ((d + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return from + d * Math.min(1, k); };
/* 走路繞開桌子：座位在桌子後面，走直線會穿過桌子 → 先走到桌子之間的走道 */
const FRONT_Z = 0.15, BEHIND_Z = -0.95;
function deskZone(b, f) {
  const out = []; for (const r of b.rooms) if (r.floor === f && r.kkDesks?.length) out.push(r);
  return out;
}
const hitDesk = (r, x, z) => r.kkDesks.some(d => x > d.x0 - 0.3 && x < d.x1 + 0.3 && z > d.z0 - 0.22 && z < d.z1 + 0.3);
function blocked(rs, x0, z0, x1, z1) {
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.12);
  for (let k = 1; k < n; k++) { const t = k / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; if (rs.some(r => hitDesk(r, x, z))) return true; }
  return false;
}
function lanes(rs) {
  const out = [];
  for (const r of rs) { const { x0, x1 } = TW.rx(r); for (const d of r.kkDesks) for (const x of [d.x0 - 0.36, d.x1 + 0.36]) if (x > x0 + 0.3 && x < x1 - 0.3 && !hitDesk(r, x, 0)) out.push(x); }
  return out;
}
function detour(b, a) {
  const s = a.steps?.[0]; if (!s || a.inLift || s.kkWay) return;
  const moving = s.t === 'walk' || (s.t === 'do' && s.started && !s.arrived && s.room.floor === a.floor); if (!moving) return;
  const rs = deskZone(b, a.floor); if (!rs.length) return;
  const tx = s.x(), tz = s.z(); if (rs.some(r => hitDesk(r, tx, tz)) || !blocked(rs, a.x, a.z, tx, tz)) return; // 目標在桌子裡就不繞
  const L = lanes(rs); if (!L.length) return;
  const near = x => L.reduce((p, q) => Math.abs(q - x) < Math.abs(p - x) ? q : p);
  const way = (x, z) => ({ t: 'walk', x: () => x, z: () => z, txt: s.walk || a.text || '', kkWay: true });
  if (a.z < BEHIND_Z) { const x = near(a.x); a.steps.unshift(way(x, a.z), way(x, FRONT_Z)); } // 從座位出來
  else { const x = near(tx); a.steps.unshift(way(x, FRONT_Z), way(x, tz < BEHIND_Z ? tz : FRONT_Z)); } // 走進座位
}
// 交件：走到對方身邊。對方坐在桌子後面時，大樓原本的位置（他旁邊、往前 0.4）剛好在桌子裡
// → 改站到桌子靠走道那一側、跟座位差不多深、面向他；兩邊都沒空才站桌子前面（才不會卡進桌子裡）
const SIDE_Z = -1.05;
HOOK.nearAgent = (a, room, t) => {
  if (!on()) return null;
  const here = () => t.floor === room.floor && !t.inLift, cx = () => (TW.rx(room).x0 + TW.rx(room).x1) / 2;
  const at = () => {
    let x = t.x + (t.x > a.x ? -0.75 : 0.75), z = Math.min(0.8, t.z + 0.4), face = t.x > a.x ? Math.PI / 2 : -Math.PI / 2;
    if (room.kkDesks?.length && hitDesk(room, x, z)) {
      const d = room.kkDesks.find(d => t.x > d.x0 - 0.3 && t.x < d.x1 + 0.3) || room.kkDesks[0], { x0, x1 } = TW.rx(room);
      const ok = sx => sx > x0 + 0.3 && sx < x1 - 0.3 && !hitDesk(room, sx, SIDE_Z);
      const c = [d.x0 - 0.45, d.x1 + 0.45].filter(ok).sort((p, q) => Math.abs(p - a.x) - Math.abs(q - a.x));
      if (c.length) { x = c[0]; z = SIDE_Z; face = x < t.x ? Math.PI / 2 : -Math.PI / 2; }
      else { x = t.x; z = d.z1 + 0.45; face = Math.PI; }
    }
    return { x, z, face };
  };
  return { x: () => here() ? at().x : cx(), z: () => here() ? at().z : 0.2, face: () => here() ? at().face : 0 };
};
// 坐在哪裡：座位的凳子、會議室的凳子、休閒間和戶外的沙發、懶骨頭、長椅
const SIT_ON = new Set(['sit', 'game', 'bench', 'lie']);
const kkSpotOf = a => { const s = a.steps?.[0]; return s?.arrived && s.spot === 'kk' ? s.kkSpot : null; };
HOOK.sitAt = (a, s) => on() && s.arrived && (s.spot === 'meet' || (s.spot === 'kk' && SIT_ON.has(s.kkSpot?.act)));
function seatHeight(a) {
  const s = a.steps?.[0];
  if (s?.spot === 'meet') return 0.5;
  if (s?.spot === 'kk' && s.kkSpot) return Math.max(0.28, (s.kkSpot.y || 0) + 0.12);
  return F.SEAT_TOP + 0.02;
}
HOOK.seatY = a => { if (!on()) return null; if (a.sitT) a._sy = seatHeight(a); return a._sy ?? null; };
// 打電動（座位上、懶骨頭上）：手放鍵盤的姿勢
HOOK.sitAnim = a => on() && (a.kkGame || kkSpotOf(a)?.act === 'game') ? 'type' : null;
// 休閒間、戶外的動作用哪一段動畫
const KK_CLIP = { run: 'Walk', stroll: 'Walk', lift: 'Interact', punch: 'Interact', pingpong: 'Interact', arcade: 'Interact', yoga: 'Interact' };
HOOK.clip = a => { if (!on() || a.sit > 0.05) return null; const kk = kkSpotOf(a)?.act; return (kk && KK_CLIP[kk]) || null; };
HOOK.frame = (b, sdt, dt) => {
  if (!on()) return;
  const T = performance.now() / 1000;
  for (const a of b.agents) {
    const c = a.ch, H = c.holder, s0 = a.steps?.[0], sp = kkSpotOf(a), kk = sp?.act || null;
    c.sitV = a.sit || 0; // 聊天、電腦旁的小視窗看這個
    let rotX = 0, rotZ = 0;
    detour(b, a);
    const ox = b.kkOut?.x0; if (a.floor === 0 && ox != null && a.x > ox - 0.3 && !a.inLift) H.position.y -= K.SLAB * Math.min(1, (a.x - ox + 0.3) / 0.6); // 戶外踩在草地上
    const walking = a.anim === 'walk';
    // 完成：轉一圈、跳
    if (a.anim === 'cheer' && !walking) {
      c.cheerT = (c.cheerT || 0) + sdt; const t = c.cheerT;
      H.rotation.y += ease(Math.min(1, t / 0.9)) * Math.PI * 2; if (t < 1.8) H.position.y += Math.abs(Math.sin(t * 6)) * 0.16;
      if (t <= sdt * 1.5) snd(a, 'cheer', 0.8);
    } else c.cheerT = 0;
    // 閒著：在電腦上玩遊戲，偶爾打瞌睡（歪頭、冒 Z），旁邊有人也閒著就聊天
    const idleSeat = c.sitV > 0.9 && a.sitT && s0?.spot === 'desk' && a.anim === 'idle' && !a.waiting && !a.review && !a.busy;
    idlePlay(c, idleSeat, sdt, vibeOf(a.b).play);
    const sleep = c.play?.kind === 'nap' && !c.chat, gaming = c.play?.kind === 'game' && !c.chat;
    a.kkGame = gaming ? c.play.id : null;
    if (gaming) {
      const mood = gameMood(c.play.id, a.id);
      if (mood === 'win') H.position.y += Math.abs(Math.sin(T * 7)) * 0.05;
      if (c.mood !== mood) { if (c.mood && mood !== 'play') { sayBubble(a, any(mood === 'win' ? ['贏了！', '破紀錄！', '耶～過關'] : ['啊…', '再一次！', '差一點']), 1.5); snd(a, mood === 'win' ? 'game-win' : 'game-lose', 0.6); } c.mood = mood; }
    } else c.mood = null;
    if (c.chat?.sp === a) H.position.y += Math.abs(Math.sin(T * 9)) * 0.02; // 說話的那個跟著節奏動
    if (sleep) { rotZ += 0.1 + Math.sin(T * 0.8 + a.id) * 0.02; rotX -= 0.06; }
    zzz(c, sleep, T + a.id);
    // 休閒間、戶外的動作
    if (kk && !SIT_ON.has(kk)) {
      const t = T + a.id * 0.7;
      H.position.y += sp.y || 0;
      if (kk === 'swim') { H.position.y += Math.sin(t * 2) * 0.04 - 0.55; } // 泡在水裡
      else if (kk === 'pingpong') { H.position.z = a.z + Math.sin(t * 2.6) * 0.18; }
      else if (kk === 'run') { H.position.y += Math.abs(Math.sin(t * 15)) * 0.03; }
    }
    H.rotation.x = rotX; H.rotation.z = rotZ;
    agentSfx(a, c, sdt, kk, gaming, sleep, walking, c.sitV);
    // 休假中的名牌
    const vac = !!s0?.kkVac; if (a.tag && a.tag._vac !== vac) { a.tag._vac = vac; a.tag.classList.toggle('kk-vac', vac); }
    const gone = !!(a._home && s0?.kkHome && s0.arrived); // 下班回家：從畫面上消失
    if (c.gone !== gone) { c.gone = gone; H.visible = !gone; c.hit.scale.setScalar(gone ? 1e-4 : 1); if (a.tag) a.tag.classList.toggle('kk-gone', gone); }
  }
  holoFrame(b, dt, T); chatFrame(b); sayFrame(b);
  if (FX.r?.b === b) focusFrame(b);
};

/* ================= 閒著：玩遊戲（偶爾打瞌睡）、彼此聊天 ================= */
const GT = () => performance.now() / 1000;
const gameName = id => Games.GAMES.find(g => g.id === id)?.name || '遊戲';
const gameMood = (id, seed) => { try { return Games.gameMood?.(id, GT(), seed) || 'play'; } catch { return 'play'; } };
TW.ANIM_ST?.add('game'); if (TW.SCR_LABEL) TW.SCR_LABEL.game = '玩遊戲';
HOOK.scrState = a => on() && a.kkGame ? 'game' : null;
HOOK.screen = (c, w, h, a, st, t, big) => { if (st !== 'game' || !a?.kkGame) return false; try { Games.drawGame(c, w, h, a.kkGame, GT(), a.id, big); return true; } catch { return false; } };
// 聊天、玩樂頻率（設定裡的「聊天」「玩樂」，每棟大樓各自，存在伺服器，每台電腦都一樣）：off 不要／low 偶爾／normal 普通／high 常常
const VIBE_LV = ['off', 'low', 'normal', 'high'];
const vibeOf = b => { const v = (b && ST.vibe?.[b.sid || bidOf(b)]) || {}; return { chat: VIBE_LV.includes(v.chat) ? v.chat : 'normal', play: VIBE_LV.includes(v.play) ? v.play : 'normal' }; };
// 玩樂：閒著時多久開始在電腦上玩遊戲、玩多久；off＝閒著就坐著（不玩、不打瞌睡）
const PLAY = { off: null, low: { wait: 40, len: [12, 25], nap: 0.3 }, normal: { wait: 4, len: [25, 55], nap: 0.15 }, high: { wait: 1.5, len: [40, 80], nap: 0.08 } };
function idlePlay(c, idleSeat, sdt, lv = 'normal') {
  const P = PLAY[lv];
  if (!idleSeat || !P) { c.idleT = 0; c.play = null; return; }
  c.idleT += sdt;
  if (c.play) { c.play.left -= sdt; if (c.play.left <= 0) { c.play = null; c.idleT = lv === 'low' ? 0 : 1.5; } } // 玩完換下一個（偶爾：先發呆一陣子）
  else if (c.idleT > P.wait && !c.chat) c.play = Math.random() < P.nap ? { kind: 'nap', left: R(18, 35) } : { kind: 'game', id: any(Games.GAMES).id, left: R(...P.len) };
}
// 聊天的內容（兩句一組：一問一答）
const TALK = [['今天需求好多喔', '一起加油！'], ['你的方案過了嗎？', '一次通過！'], ['老闆今天心情好嗎', '看有沒有退件就知道'], ['午餐吃什麼？', '充電就飽了'], ['我剛剛破關了！', '教我教我'], ['這個問題好難', '我幫你看看'],
  ['下班要去泳池嗎', '走啊！'], ['這張椅子好舒服', '新解鎖的'], ['會議好長…', '至少有圓桌可以趴'], ['金幣存多少了？', '快可以換新家具了'], ['等批准等到睡著', '老闆在忙啦'], ['我又被退件了…', '改一下就好，加油'],
  ['你這關怎麼過的？', '多按幾下就過了'], ['聽說要蓋新房間', '希望是電玩室'], ['今天誰輪休？', '好像是隔壁那位'], ['健身室新的跑步機讚', '我只想躺懶骨頭'], ['幫我看一下這份', '好，等我打完這局'], ['總管又在看我們了', '快裝忙！'],
  ['週末去公園散步？', '我要曬太陽'], ['你覺得評分會幾顆星', '五顆啦'], ['桌球輸我三局了喔', '今天手感不好'], ['咖啡再一杯？', '我的電量還夠'], ['聽說隔壁部門很閒', '他們在打電動'], ['這次一定一次通過', '不要立旗子']];
// 休假出去玩時聊的：看兩位在做什麼（頭上「休假中：游泳」那段），聊跟那個場景有關的；對不到就聊休假通用的
const PLAY_TALK = [
  [/游泳|漂|泳圈|泡水|跳水|伸展/, [['水好涼喔！', '下來一起游啊'], ['誰要比賽跳水？', '我先！'], ['泳圈借我躺一下', '排隊啦'], ['你游得好慢', '我是在漂'], ['不要潑我水啦', '是你先潑的'], ['下水前要伸展喔', '救生員說的']]],
  [/救生員/, [['救生員好認真', '有我在別怕'], ['有人溺水嗎？', '只有被工作淹沒的']]],
  [/曬太陽/, [['再曬要過熱了', '我是太陽能的'], ['幫我擦防曬', '你又不會曬黑']]],
  [/果汁|冰淇淋|野餐/, [['冰淇淋好吃嗎？', '草莓口味讚'], ['果汁分我一口', '自己去買啦'], ['野餐墊再鋪大一點', '大家都要來'], ['這是我第三支了', '休假不算熱量']]],
  [/釣魚/, [['釣到了嗎？', '魚也在休假'], ['你在釣什麼？', '釣靈感']]],
  [/瑜珈/, [['瑜珈好難喔', '我只會躺平式'], ['這個姿勢對嗎？', '看起來像在當機']]],
  [/公園|噴水池/, [['噴水池好舒服', '坐一整天都行'], ['公園好安靜', '比辦公室好多了']]]];
const PLAY_ANY = [['不想回去上班…', '我也是'], ['工作群組好安靜', '因為大家都在這'], ['老闆在偷看我們耶', '快揮手！'], ['休假真好', '明天再努力'], ['今天天氣超好', '出來玩就對了']];
const playTalk = p => { const acts = p.map(a => String(a.text || '').replace(/^休假中：/, '')); const L = PLAY_TALK.filter(([re]) => acts.some(t => re.test(t))).flatMap(([, x]) => x); return any(L.length && Math.random() < 0.8 ? L : PLAY_ANY); };
const chatAng = (a, c) => { const o = c.chat.who[0] === a ? c.chat.who[1] : c.chat.who[0]; return Math.max(-1.1, Math.min(1.1, Math.atan2(o.x - a.x, 1.6))); };
// 聊天：多常聊（每 2.5 秒抽一次的機率）、同時最多幾組、聊完隔多久才再聊
const CHAT = { off: null, low: { p: 0.12, max: () => 1, cool: [120, 260] }, normal: { p: 0.55, max: n => Math.max(1, Math.round(n / 8)), cool: [25, 70] }, high: { p: 0.9, max: n => Math.max(2, Math.round(n / 4)), cool: [8, 25] } };
function chatTick(b) {
  if (!on()) return;
  const CV = CHAT[vibeOf(b).chat]; if (!CV) return;
  const now = GT(), free = a => !a.ch.chat && !a.ch.gone && (a.ch.chatCool || 0) < now;
  const seated = a => a.ch.sitV > 0.9 && a.anim === 'idle' && !a.waiting && !a.review && !a.busy;
  if (b.agents.filter(a => a.ch.chat).length / 2 >= CV.max(b.agents.length)) return;
  const pairs = [];
  for (const r of b.rooms) { const L = r.agents.filter(a => free(a) && seated(a) && inRoom(a, r)); for (let i = 0; i + 1 < L.length; i++) if (Math.abs(r.agents.indexOf(L[i]) - r.agents.indexOf(L[i + 1])) === 1) pairs.push([L[i], L[i + 1]]); }
  const out = b.agents.filter(a => free(a) && a._off === 'play' && a.steps[0]?.arrived && !a.inLift); // 休假在外面的也會聊
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) if (out[i].floor === out[j].floor && Math.hypot(out[i].x - out[j].x, out[i].z - out[j].z) < 2.6) pairs.push([out[i], out[j]]);
  const p = any(pairs); if (!p || Math.random() > CV.p) return;
  const pick = p[0]._off && p[1]._off ? () => playTalk(p) : () => any(TALK); // 兩位都在休假：聊玩的；有一位在上班：照辦公室的聊
  p[0].ch.chat = p[1].ch.chat = { who: p, lines: [...pick(), ...(Math.random() < 0.5 ? pick() : [])], i: -1, next: now + 0.4, first: Math.random() < 0.5 ? 0 : 1, sp: null };
}
setInterval(() => { const b = TW.cur(); if (b) chatTick(b); }, 2500);
function endChat(ch) { for (const x of ch.who) if (x.ch.chat === ch) { x.ch.chat = null; x.ch.chatCool = GT() + R(...(CHAT[vibeOf(x.b).chat] || CHAT.low).cool); } }
function chatFrame(b) {
  const now = GT(), seen = new Set();
  for (const a of b.agents) {
    const ch = a.ch.chat; if (!ch || seen.has(ch)) continue; seen.add(ch);
    const ok = x => x.ch.chat === ch && !x.ch.gone && !x.waiting && !x.busy && !x.review && !x.inLift && (x._off ? !!x.steps[0]?.arrived : x.ch.sitV > 0.5 && x.anim === 'idle');
    if (!ok(ch.who[0]) || !ok(ch.who[1]) || ch.who[0].floor !== ch.who[1].floor) { endChat(ch); continue; }
    if (now < ch.next) continue;
    if (++ch.i >= ch.lines.length) { endChat(ch); continue; }
    const sp = ch.sp = ch.who[(ch.i + ch.first) % 2], line = ch.lines[ch.i]; ch.next = now + 1.6 + line.length * 0.1;
    sayBubble(sp, line, ch.next - now + 0.15);
    for (let k = 0; k < 3; k++) setTimeout(() => snd(sp, 'blip', 0.45, 0.8 + (sp.id % 7) * 0.09 + Math.random() * 0.08), k * 95);
  }
}
// 頭上的對話泡泡
const sayEl = document.createElement('div'); sayEl.id = 'kkSay'; document.body.appendChild(sayEl);
const SAYS = new Map();
function sayBubble(a, text, dur) {
  let q = SAYS.get(a.id);
  if (!q) { q = { el: document.createElement('div') }; q.el.className = 'kk-say'; sayEl.appendChild(q.el); SAYS.set(a.id, q); }
  q.a = a; q.el.textContent = text; q.el.style.setProperty('--c', roomColor(a.room)); q.until = GT() + dur;
}
function sayFrame(b) {
  const now = GT();
  for (const [id, q] of SAYS) {
    const a = q.a;
    if (now > q.until || a.b !== b || a.ch.gone || a.inLift || (FX.r && !inRoom(a, FX.r))) { q.el.remove(); SAYS.delete(id); continue; }
    const [x, y] = proj(a.x, a.ch.holder.position.y + (FX.r ? 3.4 : 2.1), a.z);
    q.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  }
}

/* ================= 聲音：背景音樂與音效（聚焦只聽那一間；沒聚焦時放得越大、越靠近畫面中央越大聲） ================= */
const AU = new Proxy({}, { get: (_, k) => (...args) => { try { return AudioMod[k]?.(...args); } catch { return undefined; } } });
const zoneOf = r => r.plot ? 'outdoor' : r.type === 'lobby' ? 'lobby' : kindOf(r) || (isDept(r) ? 'dept-' + r.type : 'tower');
function zoomK() {
  const bd = TW.cur()?.bounds; if (!bd) return 0;
  const el = TW.renderer.domElement, asp = (el.clientWidth || innerWidth) / (el.clientHeight || innerHeight), fit = Math.max((bd.maxY - bd.minY) / 2, (bd.maxX - bd.minX) / 2 / asp) * 1.13;
  return Math.min(1, Math.max(0, (fit / TW.view.half - 1) / 2.2));
}
function roomAt(b, x, y) {
  if (b.kkOut && x > b.kkOut.x0 && y < K.H) return 'outdoor';
  const f = Math.floor(y / K.H); return b.rooms.find(r => r.floor === f && x > TW.rx(r).x0 && x < TW.rx(r).x1) || null;
}
const AUD = { z: 0 };
setInterval(() => {
  const b = TW.cur(); if (!b || !on()) return;
  if (FX.r) { AUD.z = 1; AU.setZone(zoneOf(FX.r), 1); return; }
  const z = AUD.z = zoomK(); if (z < 0.12) { AU.setZone('tower', 0.4); return; }
  const q = roomAt(b, TW.view.cx, TW.view.cy);
  AU.setZone(q === 'outdoor' ? 'outdoor' : q ? zoneOf(q) : 'tower', 0.4 + 0.6 * z);
}, 200);
function hear(a) {
  if (a.ch.gone || a.inLift || a.b !== TW.cur()) return 0;
  if (FX.r) return inRoom(a, FX.r) ? 1 : 0;
  const z = AUD.z; if (z < 0.05) return 0;
  const d = Math.hypot(a.x - TW.view.cx, a.y + 0.8 - TW.view.cy); return z * Math.min(1, Math.max(0, 1.3 - d / (TW.view.half * 1.15)));
}
const panOf = a => FX.r ? 0 : Math.max(-0.8, Math.min(0.8, (a.x - TW.view.cx) / (TW.view.half * 1.6)));
function snd(a, name, vol = 1, pitch = 1) { const g = hear(a) * vol; if (g > 0.02) AU.sfx(name, g, panOf(a), pitch); }
const GSFX = ['game-blip', 'game-blip', 'game-coin', 'game-jump', 'game-laser'];
const KSFX = { pingpong: ['pingpong', 2.2], run: ['treadmill', 3], lift: ['lift', 0.5], punch: ['punch', 1.8], swim: ['splash', 0.6], yoga: ['yoga', 0.12], sit: ['sip', 0.1], coffee: ['sip', 0.15], bench: ['bird', 0.12], lie: ['bird', 0.08], stroll: ['bird', 0.1], game: ['game-blip', 1.2], arcade: ['game-laser', 1.2] };
function agentSfx(a, c, sdt, kk, gaming, sleep, walking, sit) {
  const p = k => Math.random() < sdt * k, v = () => 0.88 + Math.random() * 0.3;
  if (sit > 0.5 && TYPE.has(a.anim)) { if (p(6)) snd(a, 'type', 0.5, v()); }
  else if (gaming) { if (p(1.1)) snd(a, any(GSFX), 0.45, v()); }
  else if (sleep) { if (p(0.22)) snd(a, 'snore', 0.5); }
  else if (kk && KSFX[kk]) { if (p(KSFX[kk][1])) snd(a, KSFX[kk][0], 0.6, v()); }
  else if (walking && p(3.2)) snd(a, 'step', 0.22, v());
}
if (!new URLSearchParams(location.search).has('review')) { addEventListener('pointerdown', () => AU.start(), true); addEventListener('keydown', () => AU.start(), true); } // 審核視窗不放音樂

/* ================= 家具、房間 ================= */
const BACK = -K.D / 2, HP = Math.PI / 2;
const deptI = (b, type) => Math.max(0, (b.deptIds || []).indexOf(type));
const roomColor = r => r.type === 'lobby' ? '#f0a33c' : kindOf(r) ? KIND[kindOf(r)].c : isDept(r) ? deptColor(deptI(r.b, r.type)) : DEPT[r.type]?.ink || '#8f7cf0';
// 房間、戶外地塊（plot）共用的幾何
const rxOf = r => r.plot ? { x0: r.x0, x1: r.x1 } : TW.rx(r);
const fyOf = r => r.plot ? r.y : TW.floorY(r.floor);
const zOf = r => r.plot ? { z0: r.z0, z1: r.z1 } : { z0: -K.D / 2, z1: K.D / 2 };
const nameOf = r => r.plot ? r.name : r.type === 'lobby' ? '總管辦公室' : DEPT[r.type]?.name || '';
const spacesOf = b => [...b.rooms, ...(b.kkPlots || [])];
// 每次重建房間時，把固定家具佔的地（格子用）與固定的動作點清空
function fresh(r) { const n = r.b._kkN || 0; if (r._kkN !== n) { r._kkN = n; r.kkFixed = []; r.kkSpotsFix = []; r.kkSpots = []; r.kkDesks = []; r.kkScreens = []; r.kkEnv = null; } }
const fix = (r, x0, x1, z0, z1) => r.kkFixed.push({ x0, x1, z0, z1 });
const spot = (r, x, z, face, act, text, y = 0) => r.kkSpotsFix.push({ r, x, z, face, act, text, y });
HOOK.desk = (B, r, i, sx, y) => {
  if (!on()) return null;
  fresh(r);
  const c = roomColor(r), boss = r.type === 'lobby', S = boss ? D.BOSS_SEAT : D.SEAT;
  const head = !boss && i === 0 && !!D.headDesk; // 部門長：不一樣的桌子、椅子
  let Rc = boss ? D.BOSS_RECT : head ? D.HEAD_RECT || D.DESK_RECT : D.DESK_RECT, d = boss ? D.bossDesk(c) : head ? D.headDesk(c) : D.workDesk(c, i);
  if (mirOf(r)) { d = D.mirrored(d, Rc, S); Rc = d.rect; }
  F.toBuilder(B, d.parts, sx, y, 0, 0);
  if (!boss) F.toBuilder(B, head && D.headChair ? D.headChair(c) : D.stoolChair(c), sx + S.x, y, S.z, 0);
  B.add(TW.G('pl', Rc.x1 - Rc.x0 + 0.7, 1.7, 0, 0), TW.blobMat, sx + (Rc.x0 + Rc.x1) / 2, y + 0.026, -1.0, 0, 1, 1, 1, -Math.PI / 2);
  fix(r, sx + Rc.x0, sx + Rc.x1, BACK, Rc.z1); // 桌子＋後面的座位都不能擺東西
  r.kkDesks.push({ x0: sx + Rc.x0, x1: sx + Rc.x1, z0: Rc.z0, z1: Rc.z1 });
  const s = d.screen, h = d.holo; r.kkScreens[i] = { x: sx + s.x, y: y + s.y, z: s.z, i, hx: sx + h.x, hy: y + h.y, hz: h.z, hry: h.ry };
  return { x: sx + s.x, y: y + s.y, z: s.z, w: s.w, h: s.h, ry: s.ry };
};
const units = (r, o) => { const n = Math.max(1, Math.round(r.w)); return Array.from({ length: n }, (_, i) => o.x0 + (i + 0.5) * (o.x1 - o.x0) / n); };

/* ---------- 目錄：所有可以擺的東西（原本的家具＋休閒設備＋房間擺設＋戶外）；桌子、椅子、電腦是固定的，不在裡面 ---------- */
try { Room.init?.({ THREE, F, TW, K }); Outdoor.init?.({ THREE, F }); } catch (e) { console.warn('成員主題：目錄沒準備好', e); }
// 動作點（spots）用家具自己的座標寫：家具在原點、沒轉；face 是成員面向哪裡。text 可以照房間種類給不同的字
const SOFA_SIT = [-0.3, 0.3].map(x => ({ x, z: 0.05, face: 0, act: 'sit', text: { lounge: '喝咖啡', sport: '看球賽', lobby: '在等總管', _: '坐著休息' }, y: 0.32 }));
const FMETA = {
  beanbag: { tags: ['game', 'rest'], spots: [{ x: 0, z: -0.03, face: 0, act: 'game', text: '打電動', y: 0.22 }] },
  plant: { tags: ['plant'] }, bigplant: { tags: ['plant'] },
  sofa: { tags: ['rest', 'meet', 'office'], spots: SOFA_SIT },
  arcade: { tags: ['game'], wall: 'stand', spots: [{ x: 0, z: 0.75, face: Math.PI, act: 'arcade', text: '打街機' }] },
  neon: { tags: ['game', 'rest'] }, rug: { tags: ['rest', 'meet', 'office', 'game'], flat: true },
  shelf: { tags: ['office'], wall: 'stand' }, fridge: { tags: ['rest'], wall: 'stand' }, trophy: { tags: ['office'] },
  lamp: { tags: ['rest', 'office'] }, bed: { tags: ['rest'] }, pc: { tags: ['game', 'office'] }, boba: { tags: ['rest'] },
  table: { tags: ['rest', 'meet'] }, balloon: { tags: ['rest'] }, board: { tags: ['meet', 'office'], wall: 'stand' },
};
const EQUIP = [
  { id: 'tv', name: '電視櫃', c: '#7b5cff', price: 520, tags: ['game', 'rest'], wall: 'stand', parts: c => F.wallTV(c) },
  { id: 'pingpong', name: '桌球桌', c: '#2fbf7f', tint: false, price: 640, tags: ['sport'], parts: () => F.pingpong(), spots: [{ x: -1.45, z: 0, face: HP, act: 'pingpong', text: '打桌球' }, { x: 1.45, z: 0, face: -HP, act: 'pingpong', text: '打桌球' }] },
  { id: 'scoreboard', name: '計分板', c: '#ffffff', tint: false, price: 240, tags: ['sport'], wall: 'stand', parts: () => F.scoreboard() },
  { id: 'treadmill', name: '跑步機', c: '#ff6b4a', price: 560, tags: ['gym'], parts: c => F.treadmill(c), spots: [{ x: 0, z: 0.15, face: 0, act: 'run', text: '跑步', y: 0.16 }] },
  { id: 'dumbbells', name: '啞鈴架', c: '#ff6b4a', price: 320, tags: ['gym'], wall: 'stand', parts: c => F.dumbbells(c), spots: [{ x: 0, z: K.D / 2 - 1.05, face: 0, act: 'lift', text: '舉啞鈴' }] },
  { id: 'yogamat', name: '瑜珈墊', c: '#b8a4ff', price: 120, tags: ['gym', 'rest'], flat: true, parts: c => F.yogaMat(c), spots: [{ x: 0, z: 0.05, face: 0, act: 'yoga', text: '做瑜珈' }] },
  { id: 'punchbag', name: '沙包', c: '#ff6b6b', price: 360, tags: ['gym'], parts: c => F.punchBag(c), spots: [{ x: 0, z: 0.7, face: Math.PI, act: 'punch', text: '打沙包' }] },
];
const DEF = {}, DEFS = [];
const addDef = d => { if (!d?.id || DEF[d.id] || typeof d.parts !== 'function') return; d.tags ||= []; d.c ||= '#ffffff'; DEF[d.id] = d; DEFS.push(d); };
for (const d of F.CATALOG) addDef({ ...d, ...(FMETA[d.id] || {}) });
EQUIP.forEach(addDef); (Room.ITEMS || []).forEach(addDef); (Outdoor.ITEMS || []).forEach(addDef);
const ITEMS_ROOM = typeof Room.layout === 'function', ITEMS_OUT = typeof Outdoor.plots === 'function'; // 房間擺設、戶外是不是已經拆成一件一件的
// 一件家具的零件。env：房間的顏色等（房間擺設會用到）；muted：預設擺設在部門、休息室裡調成低彩度
const envOf = r => r.kkEnv ||= (() => { try { return (!r.plot && r.kkO && Room.env?.(r, r.kkO, r.kkC, r.kkCtx)) || {}; } catch { return {}; } })();
function partsOf(def, c, r, muted, sd) { const env = r ? envOf(r) : {}; let ps = def.parts(c || def.c, sd != null ? { ...env, seed: sd } : env); if (muted && Room.calm && F.CAT[def.id]) ps = Room.calm(ps, def.id === 'bigplant' ? 0.6 : 0.4); return ps; }
const BOX = {}; // 每種家具自己的大小（沒轉、在原點）
function boxOf(def) { if (!BOX[def.id]) { let bx; try { bx = new THREE.Box3().setFromObject(F.toGroup(def.parts(def.c, {}))); } catch { bx = null; } BOX[def.id] = bx && isFinite(bx.min.x) ? bx : new THREE.Box3(new THREE.Vector3(-0.25, 0, -0.25), new THREE.Vector3(0.25, 0.5, 0.25)); } return BOX[def.id]; }

/* ---------- 每種房間一開始的擺設（預設的不用解鎖；收起來之後要解鎖才能再擺） ---------- */
const LAY = {
  meeting(r, o) { return [{ kind: 'rug', x: o.cx - 0.2, z: -0.45, c: '#efe6ff' }, { kind: 'board', x: o.px, z: BACK + 0.35 }, { kind: 'bigplant', x: o.x0 + 0.45, z: BACK + 0.45 }]; },
  game(r, o, c) { // 電玩室：電視＋懶骨頭、街機
    return units(r, o).flatMap(ux => [{ kind: 'tv', x: ux - 1.0, z: BACK + 0.22, c }, { kind: 'rug', x: ux - 1.0, z: -0.3, c: '#e7defd' },
      { kind: 'beanbag', x: ux - 1.45, z: -0.35, ry: Math.PI, c: '#ff8fb1' }, { kind: 'beanbag', x: ux - 0.55, z: -0.35, ry: Math.PI, c: '#59c3ff' },
      { kind: 'arcade', x: ux + 0.8, z: BACK + 0.45, c }, { kind: 'arcade', x: ux + 1.65, z: BACK + 0.45, c: '#ff4fd8' }]);
  },
  sport(r, o, c) { return units(r, o).flatMap(ux => [{ kind: 'pingpong', x: ux - 0.35, z: -0.45 }, { kind: 'scoreboard', x: ux - 1.2, z: BACK + 0.08 }, { kind: 'sofa', x: ux + 1.55, z: BACK + 0.5, c }]); },
  gym(r, o, c) { return units(r, o).flatMap(ux => [{ kind: 'treadmill', x: ux - 1.75, z: -1.0, c }, { kind: 'treadmill', x: ux - 1.0, z: -1.0, c }, { kind: 'dumbbells', x: ux + 0.15, z: BACK + 0.3, c }, { kind: 'yogamat', x: ux + 1.0, z: -0.45, c: '#b8a4ff' }, { kind: 'punchbag', x: ux + 1.85, z: -1.15, c: '#ff6b6b' }]); },
  lobby(r, o) { // 總管辦公室：大桌在外側，靠電梯那側是會客沙發
    const L = r.side === 'L', inX = L ? o.x1 - 1.55 : o.x0 + 1.55;
    return [{ kind: 'sofa', x: inX, z: BACK + 0.55, c: '#7b5cff' }, { kind: 'rug', x: inX, z: -0.35, c: '#3a3550' }, { kind: 'table', x: inX, z: -0.3, c: '#e9d6bb' },
      { kind: 'bigplant', x: L ? o.x1 - 0.35 : o.x0 + 0.35, z: BACK + 0.4 }, { kind: 'trophy', x: L ? o.x0 + 0.4 : o.x1 - 0.4, z: 0.95, c: '#f0c25a' }];
  },
};
const r3 = v => Math.round(v * 1000) / 1000;
function defaultsOf(r) {
  let list = [];
  if (r.plot) list = r.def || [];
  else if (r.kkO) {
    const k = r.type === 'lobby' ? 'lobby' : kindOf(r);
    list = LAY[k]?.(r, r.kkO, r.kkC) || [];
    if (ITEMS_ROOM) try { list = [...list, ...(Room.layout(r, r.kkO, r.kkC, r.kkCtx) || [])]; } catch (e) { console.warn('成員主題：房間的預設擺設算不出來', r.type, e); }
  }
  const { x0 } = rxOf(r);
  return list.filter(it => DEF[it.kind]).map(it => ({ kind: it.kind, dx: r3(it.x - x0), z: r3(it.z), ry: r3(it.ry || 0), ...(it.c && it.c !== DEF[it.kind].c ? { c: it.c } : {}), ...(it.y ? { y: r3(it.y) } : {}), ...(it.seed != null ? { sd: Math.round(it.seed) } : {}), d: 1 }));
}
// 圓桌會議室：桌子、凳子是固定的（跟座位的桌子一樣）
function meetingTable(B, r, o, c) {
  const tx = o.cx - 0.2, tz = -0.45;
  F.toBuilder(B, F.roundTable(c), tx, o.y, tz, 0);
  B.add(TW.G('pl', 2.6, 2.0, 0, 0), TW.blobMat, tx, o.y + 0.026, tz, 0, 1, 1, 1, -Math.PI / 2);
  const seats = [];
  for (let k = 0; k < 6; k++) {
    const ang = -Math.PI / 2 + (k + 0.5) / 6 * Math.PI * 2, sx = tx + Math.cos(ang) * 1.2, sz = tz + Math.sin(ang) * 0.95;
    F.toBuilder(B, F.stool(['#ff8fb1', '#ffd166', '#7cc46f', '#9ad0f5', '#b8a4ff', '#ff6b6b'][k]), sx, o.y, sz, 0);
    seats.push({ x: sx, z: sz, face: Math.atan2(tx - sx, tz - sz) });
  }
  r.meetSeats = seats.sort((p, q) => q.z - p.z); // 前面的座位先坐（看得到臉）
  fix(r, tx - 1.5, tx + 1.5, tz - 1.25, tz + 1.25);
}
HOOK.room = (B, r, o) => {
  if (!on()) return false;
  fresh(r);
  const c = roomColor(r), k = kindOf(r);
  B.add(TW.G('b', o.w - 0.3, 0.03, 0.03, 0), F.N(c, 1.2), o.cx, o.y + 0.03, BACK + 0.1); // 牆腳一條霓虹燈帶
  const ctx = { THREE, F, TW, K, kind: r.type === 'lobby' ? 'lobby' : k || (isDept(r) ? 'dept' : r.type), style: DEPT[r.type]?.style || r.type, side: r.side, desks: r.kkDesks || [], fix: (x0, x1, z0, z1) => fix(r, x0, x1, z0, z1), spot: (x, z, face, act, text, y = 0) => spot(r, x, z, face, act, text, y), deptIndex: deptI(r.b, r.type), seats: r.agents.length, head: isDept(r) ? r.kkDesks?.[0] || null : null, items: ITEMS_ROOM };
  r.kkO = { ...o }; r.kkC = c; r.kkCtx = ctx; // 算預設擺設時要用
  Room.shell(B, r, o, c, ctx); // 牆面、天花板、地板的細節（不佔地）
  if (k === 'meeting') { meetingTable(B, r, o, c); return true; }
  if (LAY[k] || r.type === 'lobby') return true; // 設備都是一件一件的家具（drawDeco 畫）
  if ((isDept(r) || k === 'lounge') && Room.props(B, r, o, c, ctx)) return true; // 部門、休息室
  // 原本的家具留著，記下佔的地
  if (k === 'lounge') {
    fix(r, o.cx - 1.6, o.cx + 0.6, BACK, -0.75); fix(r, o.cx - 1.0, o.cx, -0.75, 0.05); fix(r, o.px - 0.6, o.px + 0.6, BACK, BACK + 0.6); fix(r, o.x0 + 0.15, o.x0 + 0.75, BACK, BACK + 0.7); fix(r, o.px - 0.4, o.px + 0.4, 0.7, 1.5);
    spot(r, o.cx - 1.0, -1.05, 0, 'sit', '喝咖啡', 0.28); spot(r, o.cx, -1.05, 0, 'sit', '喝咖啡', 0.28); spot(r, o.px, BACK + 0.95, Math.PI, 'coffee', '泡咖啡');
  } else if (isDept(r)) {
    fix(r, o.px - 0.7, o.px + 0.7, BACK, BACK + 0.9);
    if ((DEPT[r.type].style || r.type) === 'test') fix(r, o.px - o.dir * 0.75 - 0.4, o.px - o.dir * 0.75 + 0.4, -1.0, -0.2);
    if ((DEPT[r.type].style || r.type) === 'design') fix(r, o.px - o.dir * 0.35 - 0.3, o.px - o.dir * 0.35 + 0.3, -0.7, 0);
  }
  return false;
};
// 牆上的房間名字（白牆上用房間色壓深的字）＋自己擺的家具＋戶外
const signTex = new Map();
function sign(text, c) {
  const k = text + c; if (signTex.has(k)) return signTex.get(k);
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const g = cv.getContext('2d');
  g.font = '900 64px "Microsoft JhengHei", "PingFang TC", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = c; g.fillText(text, 256, 66); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, 0, 512, 128); g.globalCompositeOperation = 'source-over'; // 房間色壓深一半
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; signTex.set(k, t); return t;
}
// 大樓旁邊、屋頂、房間裡原本的樹、盆栽、草叢花石：換成跟戶外區一樣精細的（戶外模組還沒準備好就照舊）
let VEG = [];
const veg = (kind, x, y, z, s) => { if (!on() || !Outdoor.vegetation) return false; VEG.push({ kind, x, y, z, s, seed: Math.round(x * 31 + z * 17 + y * 7) }); return true; };
HOOK.tree = (x, z, y, s) => veg('tree', x, y, z, s);
HOOK.plant = (x, y, z, s) => veg('potted', x, y, z, s);
HOOK.scatter = (kind, x, z) => veg(kind.includes('bushLarge') ? 'bushLarge' : kind.includes('bush') ? 'bush' : kind.startsWith('flower') ? 'flower' : kind.startsWith('grass') ? 'grass' : 'rock', x, 0, z, 1);
HOOK.built = (b, g) => {
  const items = VEG; VEG = [];
  if (on() && items.length && !b.structDry) { try { Outdoor.vegetation({ THREE, F, group: g }, items); } catch (e) { console.warn('成員主題：植物畫不出來', e); } }
  b.kkDeco?.traverse(m => { if (m.userData?.merged) m.geometry?.dispose(); });
  b.kkDeco = null; b._kkN = (b._kkN || 0) + 1;
  b.kkOut = null; b.kkPlots = [];
  for (const k of [...UNSAVED]) if (k.startsWith(bidOf(b) + '|')) { UNSAVED.delete(k); delete ST.full[k]; if (LEGACY[k]?.length) ST.rooms[k] = LEGACY[k]; else delete ST.rooms[k]; } // 還沒存過的：照新的房間重算
  if (!on()) return;
  whiteWalls();
  for (const r of b.rooms) {
    if (r.type === 'server' || r.type === 'release') continue;
    const { x0, x1 } = TW.rx(r), y = TW.floorY(r.floor), name = r.type === 'lobby' ? '總管辦公室' : DEPT[r.type]?.name || '';
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.325), new THREE.MeshBasicMaterial({ map: sign(name, roomColor(r)), transparent: true, depthWrite: false, toneMapped: false }));
    m.position.set(r.side === 'L' ? x1 - 1.0 : x0 + 1.0, y + 2.1, BACK + 0.03); m.userData.own = true; g.add(m); // 靠電梯那側、吊燈下面
  }
  holos(b, g);
  outdoors(b, g);
  const deco = new THREE.Group(); deco.name = 'themeDeco'; g.add(deco); b.kkDeco = deco; drawDeco(b);
};
/* 電腦旁邊的小視窗：顯示那台電腦現在的畫面（用大樓的螢幕圖集）；成員不在位子上就收起來 */
const HW = 0.92, HH = HW * 76 / 128;
function holos(b, g) {
  b.kkHolo = [];
  const map = b.screenMesh?.material.map; if (!map?.image || !TW.atlasTile) return;
  const [tw, th, cols] = TW.atlasTile, W = map.image.width, Hh = map.image.height;
  for (const r of b.rooms) for (const sc of r.kkScreens || []) {
    const idx = sc && r.screenIdx?.[sc.i]; if (idx == null) continue;
    const geo = new THREE.PlaneGeometry(HW, HH), uv = geo.attributes.uv, ci = idx % cols, ri = Math.floor(idx / cols);
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (ci * tw + uv.getX(k) * tw) / W, 1 - (ri * th + (1 - uv.getY(k)) * th) / Hh);
    const c = roomColor(r), grp = new THREE.Group(), own = m => { m.userData.own = true; grp.add(m); return m; }, glow = () => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
    own(new THREE.Mesh(new THREE.PlaneGeometry(HW + 0.07, HH + 0.07), glow())).position.z = -0.006; // 發光邊框
    own(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, toneMapped: false })));
    own(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.012), glow())).position.set(0, -HH / 2 - 0.13, -0.006); // 小支架
    grp.position.set(sc.hx, sc.hy, sc.hz); grp.rotation.y = sc.hry; grp.scale.setScalar(0.001); grp.visible = false;
    g.add(grp); b.kkHolo.push({ grp, r, sc, k: 0 });
  }
}
function holoFrame(b, dt, T) {
  for (const h of b.kkHolo || []) {
    const a = h.r.agents[h.sc.i], at = !!a && !a._off && !a.inLift && a.floor === h.r.floor && a.ch.sitV > 0.5;
    h.k = dt > 0 ? THREE.MathUtils.damp(h.k, at ? 1 : 0, 10, dt) : h.k; h.sc.on = h.k > 0.5;
    const vis = h.k > 0.02; if (h.grp.visible !== vis) h.grp.visible = vis;
    if (vis) { h.grp.scale.setScalar(h.k); h.grp.position.y = h.sc.hy + Math.sin(T * 1.6 + h.sc.i) * 0.02 - (1 - h.k) * 0.25; }
  }
}
/* ---------- 每間房間（地塊）有 3 組擺設可以切換；第 1 組一開始是預設擺設，第 2、3 組一開始是空的 ---------- */
const SRV_NEW = !SERVER || 'full' in ST; // 伺服器還是舊版（沒重啟）：不認得新家具，先不要存，免得存壞
ST.full ||= {}; ST.slot ||= {};
const LEGACY = {}, UNSAVED = new Set(); // LEGACY：舊版只存「自己加的」那幾件；UNSAVED：還沒存過的（房間重蓋就重算）
const roomKey0 = (b, r) => `${bidOf(b)}|${r.type}`;
const slotOf = r => ST.slot[roomKey0(r.b, r)] | 0;
const roomKey = (b, r) => { const n = slotOf(r); return roomKey0(b, r) + (n ? '#' + (n + 1) : ''); };
function itemsOf(r) {
  const k = roomKey(r.b, r);
  if (ST.full[k] && ST.rooms[k]) return ST.rooms[k];
  if (!(k in LEGACY)) LEGACY[k] = ST.rooms[k] || [];
  UNSAVED.add(k); ST.full[k] = 1;
  return ST.rooms[k] = [...(slotOf(r) ? [] : defaultsOf(r)), ...LEGACY[k].map(x => ({ ...x }))];
}
const _c = new THREE.Vector3();
function worldBox(def, p, ry, lb = boxOf(def)) {
  const out = new THREE.Box3(), cs = Math.cos(ry), sn = Math.sin(ry);
  for (const x of [lb.min.x, lb.max.x]) for (const z of [lb.min.z, lb.max.z]) for (const y of [lb.min.y, lb.max.y]) out.expandByPoint(_c.set(p.x + x * cs + z * sn, p.y + y, p.z - x * sn + z * cs));
  return out;
}
const kindKey = r => r.plot ? 'out' : r.type === 'lobby' ? 'lobby' : kindOf(r) || 'dept';
function drawDeco(b, only) {
  const d = b.kkDeco; if (!d) return;
  for (const r of spacesOf(b)) if (!only || only === r) drawSpace(d, r);
  if (b.kkOut) b.kkOut.spots = [...(b.kkOut.spots0 || []), ...(b.kkPlots || []).flatMap(q => q.kkSpots || [])];
  TW.renderer.shadowMap.needsUpdate = true;
  if (FX.build) { drawGrid(); refreshGhost(); }
}
// 一間的家具：全部併成幾個大網格（畫面負擔小）；每件記下外框（點選用）和動作點
function drawSpace(d, r) {
  let g = r.kkDecoG; if (g?.parent !== d) { g = r.kkDecoG = new THREE.Group(); d.add(g); }
  for (const m of [...g.children]) { g.remove(m); if (m.userData?.merged) m.geometry?.dispose(); }
  const muted = !r.plot && (isDept(r) || kindOf(r) === 'lounge'), spots = [], drawn = [];
  r.kkItems = [];
  itemsOf(r).forEach((it, i) => {
    const def = DEF[it.kind]; if (!def) return;
    const p = itemPos(r, it), ry = it.ry || 0; let ps;
    try { ps = partsOf(def, it.c, r, muted && it.d, it.sd); } catch (e) { console.warn('成員主題：這件畫不出來', it.kind, e); return; }
    drawn.push([ps, p, ry]);
    r.kkItems.push({ r, i, it, def, box: worldBox(def, p, ry) });
    const cs = Math.cos(ry), sn = Math.sin(ry);
    for (const q of def.spots || []) spots.push({ r, x: p.x + q.x * cs + q.z * sn, z: p.z - q.x * sn + q.z * cs, face: (q.face || 0) + ry, act: q.act, text: typeof q.text === 'object' ? q.text[kindKey(r)] || q.text._ : q.text, y: q.y || 0, kind: q.kind });
  });
  let merged = false;
  if (TW.Builder) try { const B = new TW.Builder(!!r.b?.structDry); /* 沒在看的大樓不併網格（切過去時整棟重建） */ for (const [ps, p, ry] of drawn) F.toBuilder(B, ps, p.x, p.y, p.z, ry); B.build(g); merged = true; for (const m of g.children) { const k = m.material?.userData?.kkOut; if (k === 'w' || k === 'e') m.castShadow = false; if (k === 'e') m.receiveShadow = false; if (k === 'w') m.renderOrder = 2; } } catch (e) { console.warn('成員主題：家具併不起來，改成一件一件畫', r.type, e); for (const m of [...g.children]) g.remove(m); }
  if (!merged) for (const [ps, p, ry] of drawn) { const o = F.toGroup(ps); o.position.set(p.x, p.y, p.z); o.rotation.y = ry; g.add(o); }
  r.kkSpots = [...(r.kkSpotsFix || []), ...spots];
}

/* ================= 戶外：泳池、公園 ================= */
const OW = Outdoor.OW;
const part = (g, m, p, s = [1, 1, 1], r = [0, 0, 0]) => ({ g, m, p, r, s });
function outdoors(b, g) {
  const x0 = b.bounds.maxX - 0.3, gy0 = b.bounds.minY + 0.3, z0 = -K.D / 2 - 0.6, z1 = K.D / 2 + 0.45, zc = (z0 + z1) / 2, zd = z1 - z0, X = x => x0 + x;
  const o = new THREE.Group(); o.name = 'kkOutdoor';
  const add = (parts, x, z, ry = 0) => { const q = F.toGroup(parts); q.position.set(x, 0, z); q.rotation.y = ry; o.add(q); return q; };
  add([part(F.rb(OW, 0.22, zd, 0.1), TW.MAT.grass(), [OW / 2, -0.11, 0]), part(F.rb(OW, -gy0 - 0.22, zd, 0.12), TW.MAT.soil(), [OW / 2, (gy0 - 0.22) / 2, 0])], x0, zc);
  // 地面往左右一直延伸
  const FAR = 900, xl = b.bounds.minX + 0.5, xr = X(OW) - 0.2, box = (w, h, d) => TW.G('b', w, h, d, 0);
  for (const [xa, xb] of [[xl - FAR, xl], [xr, xr + FAR]]) add([part(box(xb - xa, 0.22, zd), TW.MAT.grass(), [0, -0.11, 0]), part(box(xb - xa, -gy0 - 0.22, zd), TW.MAT.soil(), [0, (gy0 - 0.22) / 2, 0])], (xa + xb) / 2, zc);
  add([part(box(xr - xl + FAR * 2, 300, zd), TW.MAT.soil(), [0, gy0 - 150 + 0.05, 0])], (xl + xr) / 2, zc);
  const built = Outdoor.build({ THREE, F, add, X, group: o, z0, z1, items: ITEMS_OUT });
  g.add(o);
  b.kkOut = { x0, ...built, spots0: built.spots || [] };
  // 戶外劃成幾塊地，每塊跟房間一樣可以布置（東西都是一件一件的家具）
  b.kkPlots = !ITEMS_OUT ? [] : Outdoor.plots(z0, z1).map(q => ({ plot: true, b, type: 'out-' + q.id, name: q.name, x0: X(q.x0), x1: X(q.x1), z0: z0 + 0.75, z1, y: 0, surf: q.id === 'pool' ? 0.06 : 0, floor: 0, side: 'R', w: 1, agents: [], kkFixed: [], kkSpotsFix: [], def: (q.items || []).map(it => ({ ...it, x: X(it.x) })) }));
  b.bounds.maxX += OW; // 鏡頭「看整棟」也包含戶外
}
/* ================= 輪班：上班不准出去玩；輪休的去戶外、休閒間玩，或下班回家（不在畫面上） ================= */
const SHIFT_MS = 5 * 60e3;
// 手動排班（管理面板設定）：on＝一直上班、off＝放假去玩、home＝下班回家；沒設就自動輪班
const DUTY = (() => { try { return JSON.parse(localStorage.getItem('kk-duty') || '{}'); } catch { return {}; } })();
const saveDuty = () => { try { localStorage.setItem('kk-duty', JSON.stringify(DUTY)); } catch {} };
const hashS = t => { let h = 7; for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };
const working = a => !!(a.busy || a.waiting || a.review || a.carry || a.wantWait || a.steps.some(s => s.live || s.spot === 'meet'));
const canOff = a => !a.pm && !a.kk?.head && a.room.agents.length > 1; // 總管、部門長不休
// 'on' 上班 | 'play' 休假去玩 | 'home' 下班回家
function dutyOf(a) {
  const o = DUTY[a.kk?.key];
  if (o === 'on' || !a.kk || (!canOff(a) && !o)) return 'on';
  if (o === 'off') return 'play'; if (o === 'home') return 'home';
  const every = { off: 0, low: 5, normal: 3, high: 2 }[vibeOf(a.b).play] ?? 3; if (!every) return 'on'; // 玩樂「不要」：沒人輪休出去玩（手動排的照舊）
  const slot = Math.floor(Date.now() / SHIFT_MS), i = a.room.agents.filter(canOff).indexOf(a);
  if ((slot + i) % every !== 0) return 'on'; // 普通：大約三分之一輪休；偶爾：五分之一；常常：一半
  return hashS(a.kk.key + slot) % 5 < 3 ? 'play' : 'home';
}
const groundL = b => b.rooms.find(r => r.floor === 0 && r.side === 'L') || b.rooms.find(r => r.type === 'lobby');
function playSteps(b) {
  const used = new Set(b.agents.flatMap(x => x.steps.map(t => t.kkSpot)).filter(Boolean));
  const out = b.kkOut, base = b.rooms.find(r => r.floor === 0 && r.type === 'lounge') || b.rooms.find(r => r.type === 'lobby');
  const pool = [...(out?.spots || []).map(q => ({ q, room: base })), ...b.rooms.filter(r => LEISURE.has(kindOf(r)) && r.kkSpots?.length).flatMap(r => r.kkSpots.map(q => ({ q, room: r })))].filter(p => !used.has(p.q));
  const p = any(pool); if (!p) return [];
  const st = (q, room, dur) => ({ t: 'do', room, act: 'coffee', dur, text: '休假中：' + q.text, spot: 'kk', walk: '休假去玩', x: () => q.x, z: () => q.z, face: () => q.face, log: false, kkSpot: q, kkVac: true, kkOff: true });
  const steps = [st(p.q, p.room, R(25, 45))];
  if (out && p.room === base && Math.random() < 0.6) for (const w of out.walk.slice(Math.floor(R(0, 2))).slice(0, 3)) steps.push(st(w, base, R(1.5, 3)));
  return steps;
}
function homeSteps(b, a) {
  const g = groundL(b), X = TW.rx(g).x0 - 1.4;
  return [{ t: 'do', room: g, act: 'idle', dur: Infinity, text: '下班回家了', spot: 'kk', walk: '下班回家', x: () => X, z: () => 0.8, face: () => -Math.PI / 2, log: false, kkOff: true, kkHome: true, kkVac: true, onArrive: () => { a._home = true; } }];
}
function clockIn(a, busy) {
  a._off = null; a._home = false;
  if (!busy) a.steps = [TW.doStep(a, a.room, 'cheer', 1.4, '上班囉！', 'desk', '回來上班', { log: false })];
}
function shifts(b) {
  if (!on()) return;
  for (const a of b.agents) {
    if (a.inLift || a.steps[0]?.t === 'lift') continue;
    const want = dutyOf(a), busy = working(a);
    if (a._off) {
      if (want === 'on' || busy) clockIn(a, busy);
      else if (a._off === 'play' && !a.steps.some(t => t.kkOff)) a.steps = playSteps(b); // 玩完一個再換下一個
    } else if (want !== 'on' && !busy) {
      const s0 = a.steps[0];
      if (s0 && !(s0.spot === 'desk' && s0.act === 'idle')) continue; // 手上的事做完再走
      a._off = want; a.steps = want === 'home' ? homeSteps(b, a) : playSteps(b);
      if (!a.steps.length) { a._off = null; continue; }
    }
  }
}
setInterval(() => { for (const b of TW.buildings) shifts(b); }, 1000);

/* ================= 上班時想休息：只能在座位上發呆，不准出去玩 ================= */
HOOK.goBreak = (a, text, dur) => {
  if (!on()) return false;
  a.steps.push(TW.doStep(a, a.room, 'idle', dur, '', 'desk', '', { log: false }));
  return true;
};

/* ================= 電競主題的光與材質 ================= */
const ORIG = {};
const tintMat = (k, c) => { const m = TW.mats[k]; if (!m) return; ORIG[k] ||= m.color.getHex(); m.color.set(on() ? c : ORIG[k]); };
// 辦公室潔白風：牆是白色帶一點點部門色、淺灰地板、淺色外框；燈光柔和
function whiteWalls() {
  for (const [k, m] of Object.entries(TW.mats)) {
    if (!k.startsWith('wall_')) continue;
    const t = k.slice(5), src = DEPT[t]; if (!src) continue;
    if (!m.userData.kkOrig) m.userData.kkOrig = m.color.getHex();
    if (on()) { const hsl = {}; new THREE.Color(src.ink || src.wall).getHSL(hsl); m.color.setHSL(hsl.h, Math.min(hsl.s, 0.5) * 0.12, 0.94); m.emissive.set('#000000'); } // 白牆帶一點點部門色
    else { m.color.setHex(m.userData.kkOrig); }
  }
}
HOOK.theme = night => {
  tintMat('floor', '#d9d6d0'); tintMat('wood', '#d6bf9c'); tintMat('arch', '#e4e5e8'); tintMat('archEdge', '#c3c7ce'); tintMat('white', '#f7f7f5'); tintMat('rug', '#cfcac2'); tintMat('shaftBack', '#cfd2d8');
  whiteWalls();
  if (on()) { TW.hemi.intensity = 0.72; TW.hemi.color.set('#e6ecff'); TW.sun.intensity = 1.7; TW.sun.color.set('#fff3e0'); TW.clouds?.traverse(o => { o.material?.color?.set('#ffffff'); }); }
  TW.fill.color.set(on() ? '#eef2ff' : '#dfe8ff'); TW.fill.intensity = on() ? 0.55 : (night ? 0.12 : 0.45);
};

/* ================= 圓桌會議：總管派工時，各部門長＋總管到會議室開會 ================= */
function meeting(b, depts, title = '') {
  if (!on()) return;
  const room = b.rooms.find(r => kindOf(r) === 'meeting' && r.meetSeats); if (!room) return;
  const pm = b.agents.find(a => a.pm), heads = (depts || b.deptIds || []).map(id => b.rooms.find(r => r.type === id)?.agents[0]).filter(Boolean);
  const who = [pm, ...heads].filter(a => a && !a.waiting).slice(0, room.meetSeats.length);
  who.forEach((a, k) => {
    const s = room.meetSeats[k]; if (a._off) clockIn(a, true);
    a.steps.unshift({ t: 'do', room, act: k ? 'think' : 'cheer', dur: 9 + k * 0.6, text: k ? '開會中' : `開會：${String(title).slice(0, 14) || '分派工作'}`, spot: 'meet', walk: '去會議室開會', x: () => s.x, z: () => s.z, face: () => s.face, live: true, log: false });
  });
}
const seenRound = new Map();
function onTask(t) {
  const b = TW.buildings.find(x => x.sid === t.building); if (!b || t.auto) return;
  const r = t.rounds?.at(-1), n = Object.keys(r?.depts || {}).length, k = t.id + ':' + (r?.n || 1), was = seenRound.get(k);
  seenRound.set(k, n);
  if (was === 0 && n > 0) meeting(b, Object.keys(r.depts), t.title);
  if (t.status === 'done') { STATS.delete(t.building); refreshWallets(); }
}
try {
  const es = towerEvents(); // 跟主畫面共用同一條事件連線
  es.addEventListener('task', e => { try { onTask(JSON.parse(e.data)); } catch {} });
  es.addEventListener('state', e => { try { for (const t of JSON.parse(e.data).tasks || []) { const r = t.rounds?.at(-1); seenRound.set(t.id + ':' + (r?.n || 1), Object.keys(r?.depts || {}).length); } } catch {} });
  es.addEventListener('theme', e => { try { const d = JSON.parse(e.data); if (d.building) STATS.delete(d.building); if (d.vibe && d.building) { ST.vibe ||= {}; ST.vibe[d.building] = d.vibe; syncVibe(); stopChats(); } } catch {} refreshWallets(); });
} catch {}
// 沒接真實工作（模擬）時：偶爾開個會
setInterval(() => { if (on() && !window.TOWER?.live?.() && Math.random() < 0.5) { const b = TW.cur(); if (b) meeting(b, null, '每日站會'); } }, 75e3);

/* ================= 績效 ================= */
const STATS = new Map();
async function statsOf(b, force) {
  const id = bidOf(b); if (!SERVER || !b.sid) return null;
  const c = STATS.get(id); if (c && !force && Date.now() - c.at < 20e3) return c.v;
  const v = await fetch('/api/theme/stats?b=' + encodeURIComponent(id)).then(r => r.ok ? r.json() : null).catch(() => null);
  if (v) { STATS.set(id, { at: Date.now(), v }); if (v.wallet) ST.wallets[id] = v.wallet; }
  return v;
}
const pct = v => Math.round((v || 0) * 100) + '%';
const stars = v => v ? '★'.repeat(Math.round(v)) + '☆'.repeat(5 - Math.round(v)) + ` ${(+v).toFixed(1)}` : '—';

/* ================= 頭像（部門介面、績效用）：名字第一個字＋部門顏色 ================= */
const AVA = new Map();
function avatar(a) {
  const name = String(a?.name || '?'), c = a?.room ? roomColor(a.room) : '#8b6cff', k = name + c;
  if (AVA.has(k)) return AVA.get(k);
  const ch = esc([...name][0] || '?');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="${c}"/><circle cx="32" cy="32" r="29" fill="#1d1a30"/><text x="32" y="42" font-size="28" font-weight="800" text-anchor="middle" fill="${c}" font-family="Noto Sans TC, Microsoft JhengHei, sans-serif">${ch}</text></svg>`;
  const url = 'data:image/svg+xml,' + encodeURIComponent(svg); AVA.set(k, url); return url;
}

/* ================= 上方工具列：主題、編輯、績效、金幣 ================= */
const ICON = {
  crew: '<path d="M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1"/><circle cx="9.5" cy="7.5" r="3.5"/><path d="M21 19v-1a4 4 0 0 0-3-3.87M16 4.13a4 4 0 0 1 0 7.75"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>',
  perf: '<path d="M4 20V11M10 20V5M16 20v-6M21 20H3"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  pin: '<path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>',
  shirt: '<path d="M8 4l-4 3 2 4 2-1v10h8V10l2 1 2-4-4-3c-.5 1.5-2 2.5-4 2.5S8.5 5.5 8 4z"/>',
};
const ico = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;
Object.assign(ICON, {
  tasks: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9.5l1.5 1.5L12 8.5M8 15h.01M13 10h3M12 15h4"/>',
  goals: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  auto: '<path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="8.5"/>',
  archive: '<path d="M4 7h16v4H4zM6 11v8h12v-8M10 15h4"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M16 3v4M8 3v4M3.5 10.5h17M8 14.5h.01M12 14.5h.01M16 14.5h.01M8 17.5h.01M12 17.5h.01"/>',
  mng: '<path d="m12 14 4-4"/><path d="M3.3 19a10 10 0 1 1 17.4 0"/>',
  sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
});
const mask = d => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`)}")`;
const XBTN = `<button class="kk-x" data-x="1" aria-label="關閉">${ico('x')}</button>`;
const bar = document.createElement('div'); bar.id = 'kkBar';
(document.querySelector('#wrap .bar') || (bar.classList.add('float'), document.body)).appendChild(bar);
let editMode = false, plusEls = [];
// 左邊導覽列（大樓原本的按鈕搬過來）、設定收進齒輪、視角控制放左下、下面只留「發布需求」
const rail = document.createElement('nav'); rail.id = 'kkRail'; rail.setAttribute('aria-label', '主選單');
const setPop = document.createElement('div'); setPop.id = 'kkSet'; setPop.hidden = true;
setPop.innerHTML = '<div class="t">設定</div><div class="rows"></div><div class="note" hidden>接上真的大樓後，這裡可以改執行權限和登入方式。</div>';
const viewPill = document.createElement('div'); viewPill.id = 'kkView';
const modeEl = document.createElement('div'); modeEl.id = 'kkMode'; modeEl.hidden = true;
modeEl.innerHTML = '<b>編輯模式</b><span>點房間、戶外的地 → 布置</span><span>空樓層的 <kbd>＋</kbd> 往外拖 → 蓋新房間</span><button class="kk-btn pri" data-done="1">完成</button>';
modeEl.addEventListener('click', e => { if (e.target.closest('[data-done]')) setEdit(false); });
function buildShell() {
  const nav = (k, icon, label, title) => `<button data-nav="${k}" title="${title}">${ico(icon)}<span>${label}</span></button>`;
  rail.innerHTML = `<i data-slot="dTasks"></i>${nav('crew', 'crew', '成員', '所有成員：現在的狀態、在做什麼、排班')}${nav('perf', 'perf', '績效', '大樓、部門、每位成員的績效')}<i class="sep"></i><i data-slot="dGoals"></i><i data-slot="dAuto"></i><i data-slot="dArchive"></i><i class="sep"></i><i data-slot="dCal"></i><i data-slot="dMng"></i><span class="sp"></span>${nav('edit', 'edit', '布置', '加房間、拉長房間、布置家具')}${nav('set', 'gear', '設定', '執行權限、登入方式、連線')}`;
  for (const [id, ic] of [['dTasks', 'tasks'], ['dGoals', 'goals'], ['dAuto', 'auto'], ['dArchive', 'archive'], ['dCal', 'cal'], ['dMng', 'mng']]) {
    const b = document.getElementById(id), slot = rail.querySelector(`[data-slot="${id}"]`);
    if (b) { b.style.setProperty('--ic', mask(ICON[ic])); slot.replaceWith(b); } else slot.remove();
  }
  for (const id of ['zplay', 'zspeed', 'zlabels', 'zfit']) { const b = document.getElementById(id); if (b) viewPill.appendChild(b); }
  viewPill.insertAdjacentHTML('afterbegin', '<button class="dk ic" id="kkSnd" aria-label="聲音開關" title="背景音樂與音效"></button>');
  setPop.querySelector('.t').insertAdjacentHTML('afterend', '<label class="vol">' + ico('sound') + '<span>音量</span><input type="range" min="0" max="100" step="1"></label>');
  const sndBtn = viewPill.querySelector('#kkSnd'), volIn = setPop.querySelector('.vol input');
  const syncSnd = () => { const st = AU.state() || { muted: false, volume: 0.5 }; sndBtn.innerHTML = ico(st.muted || !st.volume ? 'mute' : 'sound'); sndBtn.setAttribute('aria-pressed', String(!st.muted)); volIn.value = Math.round((st.volume ?? 0.5) * 100); };
  sndBtn.addEventListener('click', () => { AU.start(); AU.setMuted(!(AU.state() || {}).muted); syncSnd(); });
  volIn.addEventListener('input', () => { AU.start(); AU.setVolume(volIn.value / 100); if ((AU.state() || {}).muted && +volIn.value) AU.setMuted(false); syncSnd(); });
  syncSnd();
  // 聊天、玩樂頻率（這棟大樓）
  setPop.querySelector('.vol').insertAdjacentHTML('afterend', [['chat', '聊天', '成員彼此聊天（頭上泡泡）多常發生'], ['play', '玩樂', '閒著時在電腦上玩遊戲、輪休出去玩的人數']].map(([k, t, tip]) => `<div class="vibe" title="${tip}"><span>${t}</span><div class="kk-seg" data-vibe="${k}">${[['off', '不要'], ['low', '偶爾'], ['normal', '普通'], ['high', '常常']].map(([v, n]) => `<button data-v="${v}">${n}</button>`).join('')}</div></div>`).join(''));
  setPop.addEventListener('click', async e => {
    const btn = e.target.closest('.vibe [data-v]'); if (!btn) return;
    const k = btn.closest('[data-vibe]').dataset.vibe, v = btn.dataset.v, b = TW.cur(); if (!b) return;
    const key = b.sid || bidOf(b), old = { ...(ST.vibe?.[key] || {}) };
    ST.vibe ||= {}; ST.vibe[key] = { ...old, [k]: v }; syncVibe(); stopChats();
    if (SERVER && b.sid) { const r = await api({ vibe: { building: b.sid, [k]: v } }); if (!r.ok) { ST.vibe[key] = old; syncVibe(); toast(r.error || '沒存到', true); } }
  });
  const dockEl = document.getElementById('dock'), rows = setPop.querySelector('.rows');
  const sweep = () => { for (const c of [...dockEl.children]) if (c.id !== 'dReq' && !c.classList.contains('dsep')) rows.appendChild(c); };
  if (dockEl) { sweep(); new MutationObserver(sweep).observe(dockEl, { childList: true }); }
  document.body.append(rail, setPop, viewPill, modeEl);
}
function syncVibe() {
  const v = vibeOf(TW.cur());
  for (const seg of setPop.querySelectorAll('[data-vibe]')) for (const b of seg.children) b.classList.toggle('on', b.dataset.v === v[seg.dataset.vibe]);
}
// 改成「不要」聊天：正在聊的馬上停
function stopChats() { for (const b of TW.buildings) if (!CHAT[vibeOf(b).chat]) for (const a of b.agents) if (a.ch?.chat) endChat(a.ch.chat); }
const toggle = (el, open) => { if (el.hidden) { open(); AU.sfx('pop', 0.4); } else { el.hidden = true; renderBar(); } };
rail.addEventListener('click', e => {
  const k = e.target.closest('[data-nav]')?.dataset.nav; if (!k) return;
  if (k === 'edit') setEdit(!editMode);
  if (k === 'perf') toggle(perf, openPerf);
  if (k === 'crew') toggle(crew, openCrew);
  if (k === 'set') { syncVibe(); setPop.hidden = !setPop.hidden; setPop.querySelector('.note').hidden = [...setPop.querySelectorAll('.rows .dk')].some(b => !b.hidden); renderBar(); }
});
addEventListener('pointerdown', e => { if (!setPop.hidden && !setPop.contains(e.target) && !e.target.closest?.('[data-nav="set"]')) { setPop.hidden = true; renderBar(); } });
addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (!setPop.hidden) setPop.hidden = true; else if (!crew.hidden) crew.hidden = true; else if (!perf.hidden) perf.hidden = true; else if (FX.r && !FX.build) { exitFocus(); return; } else return; renderBar(); });
const NAVSEL = { overview: 'dTasks', goals: 'dGoals', auto: 'dAuto', archive: 'dArchive' };
function renderBar() {
  const b = TW.cur(), all = b ? b.agents.filter(a => a.kk) : [], n = all.filter(a => !a._off).length, off = all.length - n;
  if (b && paid(b)) { const k = bidOf(b), c0 = renderBar.coins?.[k], c1 = coins(b); if (c0 != null && c1 > c0) AU.sfx('coin', 0.7); (renderBar.coins ||= {})[k] = c1; } // 金幣變多：叮
  bar.innerHTML = `<button class="chip" data-crew="1" title="看所有成員現在在做什麼"><i class="kk-dot work"></i>${n} 人上班<small>${off ? `· ${off} 人輪休` : ''}</small></button>${paid(b) ? `<span class="sep"></span><span class="kk-coin" title="完成需求賺金幣，用來解鎖家具、開休閒間"><i></i>${coins(b)}</span>` : ''}`;
  const st = { crew: !crew.hidden, perf: !perf.hidden, edit: editMode, set: !setPop.hidden };
  rail.querySelectorAll('[data-nav]').forEach(x => x.classList.toggle('on', !!st[x.dataset.nav]));
  const kind = TW.sel().kind; for (const [k, id] of Object.entries(NAVSEL)) document.getElementById(id)?.classList.toggle('on', kind === k);
  modeEl.hidden = !editMode || FX.build;
}
bar.addEventListener('click', e => { if (e.target.closest('[data-crew]')) toggle(crew, openCrew); });
// 右邊一次只開一個：大樓的抽屜打開時，收起成員／績效
let selKind = 'none';
const FLAT = new Set(['overview', 'goals', 'auto', 'archive', 'inbox']); // 這些抽屜打開、關上時，重新把整棟放進看得到的範圍
setInterval(() => {
  const k = TW.sel().kind, prev = selKind; if (k === prev) return; selKind = k;
  if (k !== 'none') { crew.hidden = true; perf.hidden = true; }
  if (!FX.r && (FLAT.has(k) || (k === 'none' && FLAT.has(prev)))) setTimeout(() => { if (!FX.r) TW.fit(); }, 120);
  renderBar();
}, 200);
function applyAll() {
  DEPT.lounge.name = on() ? '休息室' : '交誼廳'; DEPT.lounge.sub = '休息';
  DEPT.lobby.name = on() ? '1F 總管辦公室' : '1F 大廳';
  for (const b of TW.buildings) { relayout(b); swapChars(b); TW.buildStructure(b); for (const a of b.agents) { reseat(a); if (!a.steps.length || a.steps[0].spot === 'desk') { a.x = TW.deskX(a); a.z = HOOK.seat(a)?.z() ?? a.z; } } }
  TW.applyTheme(); TW.renderer.shadowMap.needsUpdate = true; TW.fit(true);
  document.documentElement.classList.toggle('kk-theme', on());
  try { if (on()) localStorage.removeItem('kk-theme-off'); else localStorage.setItem('kk-theme-off', '1'); } catch {} // 下次一開始要不要先套深色
}

/* ================= 聚焦模式：等角視角、近的牆消失、下方部門介面 ================= */
const FX = { r: null, k: 0, kT: 0, side: 1, build: false, view3d: false }; // view3d：按了右上角眼睛（3D 視角）；沒按＝只是放大那一間（一般正面視角）
const flatNow = () => !!FX.r && !FX.build && !FX.view3d;
const EL = Math.atan(1 / Math.SQRT2); // 等角投影的仰角（約 35.3°）
const dirAt = (k, side = FX.sv ?? FX.side) => { const az = side * Math.PI / 4 * k, el = 0.09 + (EL - 0.09) * k; return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)); };
// 地面一直延伸，但鏡頭只能拉到有東西的地方
function clampView(view) {
  const bd = TW.cur()?.bounds; if (!bd) return;
  const el = TW.renderer.domElement, asp = (el.clientWidth || innerWidth) / (el.clientHeight || innerHeight);
  const cl = (v, half, a0, a1) => { const m = Math.min(half * 0.5, 5), lo = a0 - m + half, hi = a1 + m - half; return lo > hi ? (a0 + a1) / 2 : Math.min(hi, Math.max(lo, v)); };
  for (const v of [view, TW.tgt]) { v.cx = cl(v.cx, v.half * asp, bd.minX, bd.maxX); v.cy = Math.min(bd.maxY + 1, Math.max(bd.minY + 1, v.cy)); }
}
HOOK.cam = (cam, view) => {
  if (on() && !FX.r && FX.k < 0.001) clampView(view);
  if (FX.k < 0.001) return false;
  const d = dirAt(FX.k), t = new THREE.Vector3(view.cx, view.cy, 0);
  cam.up.set(0, 1, 0); cam.position.copy(t).addScaledVector(d, 60); cam.lookAt(t); return true;
};
const deptEl = document.createElement('div'); deptEl.id = 'kkDept'; deptEl.className = 'hide'; document.body.appendChild(deptEl);
const chipsEl = document.createElement('div'); chipsEl.id = 'kkChips'; document.body.appendChild(chipsEl);
function isoFit(r) {
  const d = dirAt(1, FX.side), right = new THREE.Vector3(0, 1, 0).cross(d).normalize(), up = d.clone().cross(right).normalize();
  const { x0, x1 } = rxOf(r), { z0, z1 } = zOf(r), yb = r.plot ? r.y - 0.2 : r.floor * K.H, yt = r.plot ? r.y + 3.4 : yb + K.H - 0.2;
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (const x of [x0, x1]) for (const y of [yb, yt]) for (const z of [z0, z1]) { const p = new THREE.Vector3(x, y, z), u = p.dot(right), v = p.dot(up); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const el = TW.renderer.domElement, W = el.clientWidth || innerWidth, Hh = el.clientHeight || innerHeight, panel = FX.build ? (cat.offsetHeight || 220) + 30 : Math.min(innerHeight * 0.44, deptEl.classList.contains('hide') ? 230 : deptEl.offsetHeight || 230) + 22, top = 58; // 下面讓給面板實際的高度
  const avail = Math.max(200, Hh - panel - top), asp = W / Hh;
  const half = Math.max((v1 - v0) / 2 * Hh / avail, (u1 - u0) / 2 / asp) * (FX.build ? 1.06 : 1.0); // 房間盡量放大
  const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2 - (panel - top) / 2 * (2 * half / Hh);
  const k = -(right.z * uc + up.z * vc) / d.z, T = right.clone().multiplyScalar(uc).addScaledVector(up, vc).addScaledVector(d, k);
  TW.tgt.cx = T.x; TW.tgt.cy = T.y; TW.tgt.half = half;
}
// 只是放大：一般正面視角對準這一間，下面讓給部門面板
function flatFit(r) {
  const { x0, x1 } = rxOf(r), yb = r.floor * K.H, el = TW.renderer.domElement, W = el.clientWidth || innerWidth, Hh = el.clientHeight || innerHeight;
  const panel = Math.min(innerHeight * 0.44, deptEl.classList.contains('hide') ? 230 : deptEl.offsetHeight || 230) + 22, top = 58;
  const avail = Math.max(200, Hh - panel - top), asp = W / Hh;
  const half = Math.max((K.H + 0.9) / 2 * Hh / avail, (x1 - x0 + 1.2) / 2 / asp);
  TW.tgt.cx = (x0 + x1) / 2; TW.tgt.cy = yb + K.H / 2 - (panel - top) / 2 * (2 * half / Hh); TW.tgt.half = half;
}
const fitFocus = r => flatNow() ? flatFit(r) : isoFit(r);
const eyeEl = document.createElement('button'); eyeEl.id = 'kkEye'; eyeEl.hidden = true; document.body.appendChild(eyeEl);
eyeEl.innerHTML = '<b>3D</b>';
function syncEye() {
  eyeEl.hidden = !FX.r || FX.build || !!FX.r.plot;
  eyeEl.setAttribute('aria-pressed', String(!!FX.view3d));
  eyeEl.title = FX.view3d ? '回到部門資訊（正面）' : '3D 視角'; eyeEl.setAttribute('aria-label', eyeEl.title);
}
eyeEl.addEventListener('click', () => { if (!FX.r || FX.build) return; FX.view3d = !FX.view3d; enterFocus(FX.r, false); });
const canFocus = q => !!q && (q.plot || (q.type !== 'server' && q.type !== 'release'));
function enterFocus(r, build = FX.build) {
  if (!on() || !canFocus(r)) return;
  if (r.plot) build = true; // 戶外地塊只有布置
  if (FX.r !== r || !build) dropHold(); // 換房間、離開布置：手上的放回去
  if (FX.r !== r) catTab = tabFor(r);
  if (!FX.r) FX.view3d = false; // 從整棟點進來：先放大；按眼睛才 3D。在 3D 裡用箭頭換房間就留在 3D
  FX.r = r; FX.build = build; FX.kT = flatNow() ? 0 : 1; FX.side = r.plot || r.side === 'L' ? 1 : -1; if (FX.k < 0.05) FX.sv = FX.side;
  const b = r.b; FX.nb = r.plot ? [] : [r.floor + 1, r.floor - 1].map(f => b.rooms.find(q => q.side === r.side && q.floor === f)).filter(Boolean); // 上、下那兩間
  FX.other = r.plot ? null : b.rooms.find(q => q.floor === r.floor && q.side !== r.side && canFocus(q)) || null; renderNav();
  document.body.classList.add('kk-focusing'); holoOut(); AU.sfx('whoosh', 0.45);
  clearPlus();
  fitFocus(r);
  document.getElementById('dock')?.classList.add('kk-out'); TW.ov.classList.toggle('kk-focus', !flatNow()); // 放大時照樣看得到頭上的字；3D 改成跟著人的小卡
  cat.hidden = !build; deptEl.classList.toggle('hide', build);
  if (build) { renderCat(); isoFit(r); } else renderDept(true).then(() => { if (FX.r === r && !FX.build) fitFocus(r); }); // 面板畫好後照實際高度再對一次
  drawGrid(); renderBar(); syncEye();
}
function exitFocus() {
  if (!FX.r && FX.k < 0.001) return;
  dropHold();
  document.body.classList.remove('kk-focusing'); holoOut();
  FX.r = null; FX.nb = []; FX.other = null; renderNav(); FX.kT = 0; FX.build = false; FX.view3d = false; syncEye(); cat.hidden = true; deptEl.classList.add('hide'); chipsEl.innerHTML = ''; CHIPS.clear();
  document.getElementById('dock')?.classList.remove('kk-out'); TW.ov.classList.remove('kk-focus');
  drawGrid(); TW.fit(); if (editMode) setTimeout(drawPlus, 450);
}
// 只畫聚焦的那間：切掉天花板以上、地板以下、靠鏡頭那面牆
const planes = [0, 1, 2, 3, 4, 5].map(() => new THREE.Plane());
function setPlanes(P, r, side) {
  const { x0, x1 } = rxOf(r);
  if (r.plot) { // 戶外地塊：只留這塊地（左右切掉，上下前後放寬）
    P[0].set(new THREE.Vector3(0, -1, 0), r.y + 14); P[1].set(new THREE.Vector3(0, 1, 0), -(r.y - 3));
    P[2].set(new THREE.Vector3(-1, 0, 0), x1 + 0.12); P[3].set(new THREE.Vector3(1, 0, 0), -(x0 - 0.12));
    P[4].set(new THREE.Vector3(0, 0, 1), 1.2 - r.z0); P[5].set(new THREE.Vector3(0, 0, -1), r.z1 + 1);
    return;
  }
  const yb = r.floor * K.H;
  P[0].set(new THREE.Vector3(0, -1, 0), yb + K.H - 0.2); P[1].set(new THREE.Vector3(0, 1, 0), -(yb - 0.05));
  if (side > 0) { P[2].set(new THREE.Vector3(-1, 0, 0), x1 - 0.14); P[3].set(new THREE.Vector3(1, 0, 0), -(x0 - 0.3)); }
  else { P[2].set(new THREE.Vector3(1, 0, 0), -(x0 + 0.14)); P[3].set(new THREE.Vector3(-1, 0, 0), x1 + 0.3); }
  P[4].set(new THREE.Vector3(0, 0, 1), K.D / 2 + 0.25); P[5].set(new THREE.Vector3(0, 0, -1), K.D / 2 + 0.6);
}
/* 聚焦時的切換：上、下樓層的小牌子，另一邊的箭頭（也可以按方向鍵）；上下樓層本身不畫出來 */
const navEl = document.createElement('div'); navEl.id = 'kkNav'; document.body.appendChild(navEl);
const ARROW = { up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>', left: '<path d="M19 12H5M11 6l-6 6 6 6"/>', right: '<path d="M5 12h14M13 6l6 6-6 6"/>' };
const svgA = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${ARROW[k]}</svg>`;
function navTargets() {
  const r = FX.r; if (!r || FX.build) return [];
  const out = [], up = FX.nb.find(q => q.floor > r.floor), dn = FX.nb.find(q => q.floor < r.floor), { x0, x1 } = TW.rx(r), cx = (x0 + x1) / 2, yb = r.floor * K.H;
  if (canFocus(up)) out.push({ k: 'up', q: up, at: [cx, yb + K.H + 0.55, -1.8] }); // 牆的上緣外面
  if (canFocus(dn)) out.push({ k: 'down', q: dn, at: [cx, yb - 0.45, 1.8] }); // 地板前緣下面
  if (FX.other) out.push({ k: r.side === 'L' ? 'right' : 'left', q: FX.other, side: true, at: [r.side === 'L' ? x1 + 1.0 : x0 - 1.0, yb + 1.6, 0.6] });
  return out;
}
let navT = [];
function renderNav() {
  navT = navTargets();
  navEl.innerHTML = navT.map((t, i) => `<button data-i="${i}" class="${t.side ? 'side' : ''}" title="切到${esc(nameOf(t.q))}（也可以按方向鍵）">${t.k === 'right' ? '' : svgA(t.k)}<span>${esc(nameOf(t.q))}</span>${t.k === 'right' ? svgA(t.k) : ''}</button>`).join('');
}
navEl.addEventListener('click', e => { const t = navT[+e.target.closest('button')?.dataset.i]; if (t) enterFocus(t.q, false); });
addEventListener('keydown', e => {
  if (!FX.r || FX.build || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const k = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key], t = k && navT.find(x => x.k === k);
  if (t) { e.preventDefault(); enterFocus(t.q, false); }
});
let lastT = performance.now();
function loop() {
  const now = performance.now(), dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
  FX.k += (FX.kT - FX.k) * (1 - Math.exp(-dt * 4.5)); if (Math.abs(FX.kT - FX.k) < 0.001) FX.k = FX.kT;
  const r = FX.r;
  if (r && FX.k > 0.35) {
    setPlanes(planes, r, FX.side);
    TW.renderer.clippingPlanes = planes;
  } else if (TW.renderer.clippingPlanes.length) TW.renderer.clippingPlanes = [];
  for (const el of plusEls) { const [sx, sy] = proj(el._at[0], el._at[1], 0); el.style.left = sx + 'px'; el.style.top = sy + 'px'; }
  FX.sv = (FX.sv ?? FX.side) + (FX.side - (FX.sv ?? FX.side)) * (1 - Math.exp(-dt * 6)); if (Math.abs(FX.side - FX.sv) < 0.002) FX.sv = FX.side;
  const showNav = !!r && !FX.build && FX.k > 0.7 && Math.abs(FX.side - FX.sv) < 0.3; navEl.classList.toggle('on', showNav);
  if (showNav) navT.forEach((t, i) => { const el = navEl.children[i]; if (!el) return; const [sx, sy] = proj(...t.at); el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%)`; });
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
addEventListener('resize', () => { if (FX.r) fitFocus(FX.r); });
document.getElementById('zfit')?.addEventListener('click', () => exitFocus());
addEventListener('keydown', e => { if ((e.key === 'f' || e.key === 'F') && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) exitFocus(); });
// 房間裡的人（自己的成員＋剛好在這間的人）
function inRoom(a, r) { const { x0, x1 } = rxOf(r); return a.floor === r.floor && !a.inLift && a.x > x0 - 0.1 && a.x < x1 + 0.1; }
function stateOf(a) {
  if (a.ch?.chat) return ['rest', '聊天中'];
  if (a.kkGame) return ['rest', '在玩：' + gameName(a.kkGame)];
  if (a.ch?.play?.kind === 'nap') return ['sleep', '睡著了'];
  const st = TW.sbState(a);
  if (st === 'wait') return ['wait', a.review ? '方案待審' : '等你批准：' + (a.req || '')];
  if (st === 'review') return ['wait', '方案待審'];
  if (st === 'done') return ['work', '完成！' + (a.text ? ' ' + a.text : '')];
  if (st === 'work') return ['work', TW.sbPhrase(a.act, a.text)[1] || '工作中'];
  if (a.steps?.[0]?.kkVac) return ['rest', '休假中'];
  if (st === 'rest') return ['rest', a.text || '休息中'];
  if (st === 'move') return ['', a.act === 'lift' ? '搭電梯' : a.text || '移動中'];
  return ['', '待命'];
}
const CHIPS = new Map(), v3 = new THREE.Vector3();
function focusFrame(b) {
  const r = FX.r; if (!r || FX.k < 0.6) { if (CHIPS.size) { chipsEl.innerHTML = ''; CHIPS.clear(); } return; }
  const el = TW.renderer.domElement, rc = el.getBoundingClientRect();
  const who = b.agents.filter(a => a.room === r ? inRoom(a, r) || !FX.build : inRoom(a, r));
  const keep = new Set();
  for (const a of FX.build ? [] : who) {
    keep.add(a.id);
    let c = CHIPS.get(a.id);
    if (!c) { c = document.createElement('div'); c.className = 'kk-chip'; c.dataset.id = a.id; chipsEl.appendChild(c); CHIPS.set(a.id, c); c._k = ''; }
    const [cls, text] = stateOf(a), k = cls + text + a.name;
    if (c._k !== k) { c._k = k; c.style.setProperty('--c', roomColor(a.room)); c.innerHTML = `<img src="${avatar(a)}" alt=""><span>${esc(a.name)}<small><i class="s ${cls}"></i>${esc(String(text).slice(0, 26))}</small></span>`; }
    const here = inRoom(a, r);
    v3.set(a.x, a.y + (here ? 2.05 + (a.sit || 0) * 0.4 + (a.ch.play?.kind === 'nap' ? 0.85 : 0) : 1.9), a.z).project(TW.cam); // 睡著時讓出頭上給 Z
    c.style.display = here ? '' : 'none';
    c.style.transform = `translate(${(rc.left + (v3.x + 1) / 2 * rc.width).toFixed(1)}px, ${(rc.top + (1 - v3.y) / 2 * rc.height).toFixed(1)}px) translate(-50%, -100%)`;
  }
  for (const [id, c] of CHIPS) if (!keep.has(id)) { c.remove(); CHIPS.delete(id); }
}
chipsEl.addEventListener('click', e => { const id = +e.target.closest('.kk-chip')?.dataset.id; if (id) TW.select({ kind: 'agent', id }, true); });
let deptT = 0;
async function renderDept(force) {
  const r = FX.r; if (!r || FX.build) return;
  const b = r.b, k = kindOf(r), c = roomColor(r), live = window.TOWER?.live?.();
  const st = isDept(r) ? await statsOf(b) : null, ds = st?.depts.find(d => d.id === r.type);
  if (FX.r !== r) return;
  const jobs = live && isDept(r) ? TW.roomJobs(r) : [];
  const SN = { planning: ['work', '寫方案'], review: ['wait', '方案待審'], approved: ['', '已核准'], running: ['work', '執行中'], error: ['err', '卡住'], queued: ['', '排隊中'], waiting: ['', '等前面部門'], done: ['', '完成'] };
  const people = b.agents.filter(a => a.room === r || inRoom(a, r));
  const kpi = ds ? `完成 ${ds.done}/${ds.jobs} 件 · 一次通過 ${pct(ds.firstPass)} · 退貨率 ${pct(ds.returnRate)} · 最多改 ${ds.maxRevisions} 次 · 評分 ${stars(ds.rating)}` : isDept(r) ? `${r.agents.length} 位成員` : (KIND[k]?.sub || DEPT[r.type]?.sub || '');
  deptEl.innerHTML = `<div class="hd"><i class="dot" style="background:${c}"></i><b>${esc(DEPT[r.type]?.name || '')}</b><span class="kpi">${esc(kpi)}</span><span class="sp"></span>
    ${r.type !== 'release' ? '<button class="kk-btn" data-build="1">布置這間</button>' : ''}${isDept(r) && paid(b) ? '<button class="kk-btn" data-perf="1">部門績效</button>' : ''}<button class="kk-btn kk-done" data-exit="1">← 回到大樓</button></div>
    ${isDept(r) ? `<h5>目前處理${live ? '' : '（示範模式：顯示每位成員在做的事）'}</h5><div class="jobs">${live ? (jobs.length ? jobs.map(({ t, x }) => { const s = SN[x.status] || ['', x.status]; return `<div class="job" data-task="${esc(t.id)}"><span class="kk-pill ${s[0]}">${esc(s[1])}</span><b>${esc(t.title)}</b><span class="kpi">第 ${t.rounds.length} 輪${x.planVersion > 1 ? ` · 改第 ${x.planVersion - 1} 次` : ''}</span></div>`; }).join('') : '<div class="kpi">目前沒有分派到這個部門的工作。</div>')
      : r.agents.map(a => { const [cl, tx] = stateOf(a); return `<div class="job" data-agent="${a.id}"><span class="kk-pill ${cl === 'work' ? 'work' : cl === 'wait' ? 'wait' : ''}">${esc(a.name)}</span><b>${esc(tx)}</b></div>`; }).join('')}</div>` : ''}
    <h5>${isDept(r) ? '成員' : '在這裡的成員'}</h5><div class="mem">${people.length ? people.map(a => `<div data-agent="${a.id}" style="cursor:pointer"><img src="${avatar(a)}" alt="">${esc(a.name)}${a.kk?.head ? ' <small style="color:#8a8075">部門長</small>' : ''}</div>`).join('') : '<span class="kpi">現在沒有人</span>'}</div>`;
}
deptEl.addEventListener('click', e => {
  const t = e.target;
  if (t.closest('[data-exit]')) return exitFocus();
  if (t.closest('[data-build]')) return enterFocus(FX.r, true);
  if (t.closest('[data-perf]')) return openPerf(FX.r?.type);
  const tid = t.closest('[data-task]')?.dataset.task; if (tid) return TW.select({ kind: 'task', id: tid }, true);
  const aid = +t.closest('[data-agent]')?.dataset.agent; if (aid) TW.select({ kind: 'agent', id: aid }, true);
});
setInterval(() => { if (FX.r && !FX.build && (FX.k > 0.5 || flatNow()) && ++deptT % 3 === 0) renderDept(); }, 600);

/* ================= 電腦旁邊的小視窗：點一下放大看那台螢幕（滑過不預覽、點電腦本身不放大） ================= */
const holoV = new THREE.Vector3();
let holoHov = false, holoT = 0;
function holoOut() { if (!holoHov) return; holoHov = false; document.body.classList.remove('kk-scr'); TW.renderer.domElement.style.cursor = ''; }
function holoAt(px, py) {
  const b = TW.cur(); if (!b || FX.build) return null;
  for (const h of b.kkHolo || []) {
    if (!h.sc.on || (FX.r && FX.r !== h.r)) continue;
    const a = h.r.agents[h.sc.i]; if (!a) continue;
    const q = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([u, v]) => { h.grp.localToWorld(holoV.set(u * (HW / 2 + 0.05), v * (HH / 2 + 0.05), 0)); return proj(holoV.x, holoV.y, holoV.z); });
    if (Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) < 26) continue; // 拉太遠、小到點不準就不算
    let sg = 0, inside = true;
    for (let k = 0; k < 4 && inside; k++) { const [x0, y0] = q[k], [x1, y1] = q[(k + 1) % 4], cr = Math.sign((x1 - x0) * (py - y0) - (y1 - y0) * (px - x0)); if (cr) { if (sg && cr !== sg) inside = false; sg = cr; } }
    if (inside) return a;
  }
  return null;
}
TW.renderer.domElement.addEventListener('pointermove', e => {
  if (!on() || e.buttons) return;
  const t = performance.now(); if (t - holoT < 60) return; holoT = t;
  if (!holoAt(e.clientX, e.clientY)) return holoOut();
  holoHov = true; document.body.classList.add('kk-scr'); TW.renderer.domElement.style.cursor = 'zoom-in';
}, { passive: true });
TW.renderer.domElement.addEventListener('pointerleave', holoOut);

/* ================= 布置（在聚焦模式裡）：格子、不能重疊；靠牆的家具自動貼牆、掛牆的掛在牆上 ================= */
const G = 0.5; // 一格 0.5
let hold = null, ghost = null; // hold（手上拿著的那件）：{ kind, c, ry, at:{x,z}（指到地板哪裡）, w:{side,a,y}（指到牆上哪裡）, pos（算好要放的位置）, ok, from?:{r,it} }；from＝從已經擺好的拿起來的
const cat = document.createElement('div'); cat.id = 'kkCat'; cat.hidden = true; document.body.appendChild(cat);
const tool = document.createElement('div'); tool.id = 'kkTool'; tool.hidden = true; document.body.appendChild(tool);
const HT = K.H - K.SLAB - 0.18; // 牆上可以掛東西的高度
const outerOf = r => { const { x0, x1 } = rxOf(r); return r.side === 'L' ? { x: x0 + 0.12, dir: 1 } : { x: x1 - 0.12, dir: -1 }; }; // 外側那面牆
const hasSide = r => !r.plot && r.type !== 'lobby'; // 總管辦公室的外側是門口
// 怎麼擺：hang 掛牆上、stand 靠牆站（自動貼牆、自動轉向）、edge 貼著前緣（戶外泳池）、free 隨便擺
const modeOf = (def, r) => r.plot ? (def.edge ? 'edge' : 'free') : def.wall === 'hang' ? 'hang' : def.wall === 'stand' ? 'stand' : 'free';
const usable = (def, r) => r.plot ? def.wall !== 'hang' : !def.out; // 戶外沒有牆；戶外的東西不進房間
// 戶外：薄薄的墊子照地面（草地、地磚）的高度放；佔地只算「落地的部分」（樹只算樹幹、陽傘只算底座）；小花小草小東西不佔格（可以疊著擺）
const layUp = (r, def) => r.plot && def?.lay != null ? (r.surf || 0) - def.lay : 0;
const BASE = {}, PROXY = {};
const proxyOf = def => PROXY[def.id] ||= (() => { const g = F.toGroup(def.parts(def.c, {})); g.updateMatrixWorld(true); return g; })(); // 一件家具的實際形狀（算落地範圍、精確點選用）
function baseBox(def) {
  if (BASE[def.id]) return BASE[def.id];
  let out = boxOf(def);
  if (def.out && !def.wall) try {
    const bx = new THREE.Box3(), v = new THREE.Vector3(), g = proxyOf(def); g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.updateMatrixWorld(true);
    g.traverse(m => { const pa = m.geometry?.attributes?.position; if (!pa) return; for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld); if (v.y < 0.45 && v.y > -0.06) bx.expandByPoint(v); } });
    if (!bx.isEmpty()) out = bx;
  } catch {}
  return BASE[def.id] = out;
}
const noColl = (def, r) => { if (!r.plot || def.edge || !def.out) return false; const lb = baseBox(def); return boxOf(def).max.y < 1.3 && Math.max(lb.max.x - lb.min.x, lb.max.z - lb.min.z) <= 0.9; };
function footOf(def, ry = 0) {
  const lb = baseBox(def), w = Math.max(1, Math.ceil((lb.max.x - lb.min.x) / G - 0.15)), d = Math.max(1, Math.ceil((lb.max.z - lb.min.z) / G - 0.15));
  return Math.round(ry / HP) % 2 !== 0 ? [d, w] : [w, d];
}
function gridOf(r) {
  const { x0, x1 } = rxOf(r), { z0, z1 } = zOf(r), nx = Math.floor((x1 - x0 - 0.3) / G), nz = Math.floor((z1 - z0 - 0.3) / G);
  return { nx, nz, gx: x0 + (x1 - x0 - nx * G) / 2, gz: (z0 + z1) / 2 - nz * G / 2, x0, x1, z0, z1, y: fyOf(r) };
}
function itemPos(r, it) { const { x0, x1 } = rxOf(r); return { x: Math.min(x1, Math.max(x0, x0 + it.dx)), y: fyOf(r) + (it.y || 0) + layUp(r, DEF[it.kind]), z: it.z }; }
// 這件佔哪幾格（照實際大小算；超出格線的收進來）
function cellsAt(gr, def, x, z, ry) {
  const cl = (v, n) => Math.min(n - 1, Math.max(0, v)), bx = worldBox(def, { x, y: 0, z }, ry, baseBox(def)), t = 0.3;
  let i0 = Math.floor((bx.min.x - gr.gx) / G + t), i1 = Math.ceil((bx.max.x - gr.gx) / G - t) - 1, j0 = Math.floor((bx.min.z - gr.gz) / G + t), j1 = Math.ceil((bx.max.z - gr.gz) / G - t) - 1;
  if (i1 < i0) i0 = i1 = Math.floor((x - gr.gx) / G); if (j1 < j0) j0 = j1 = Math.floor((z - gr.gz) / G);
  i0 = cl(i0, gr.nx); i1 = cl(i1, gr.nx); j0 = cl(j0, gr.nz); j1 = cl(j1, gr.nz);
  const out = []; for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) out.push([i, j]); return out;
}
// 每一格被誰佔：occ（'f'＝固定的桌椅，數字＝第幾件家具）、flat（地毯、地墊自己一層）、walls（牆上掛的）
function occupancy(r) {
  const gr = gridOf(r), occ = new Map(), flat = new Map(), walls = [];
  for (const f of r.kkFixed || []) for (let i = 0; i < gr.nx; i++) for (let j = 0; j < gr.nz; j++) { const cx = gr.gx + (i + 0.5) * G, cz = gr.gz + (j + 0.5) * G; if (cx > f.x0 && cx < f.x1 && cz > f.z0 && cz < f.z1) occ.set(i + ',' + j, 'f'); }
  itemsOf(r).forEach((it, n) => {
    const def = DEF[it.kind]; if (!def) return; const p = itemPos(r, it), ry = it.ry || 0;
    if (modeOf(def, r) === 'hang') { const bx = worldBox(def, { x: p.x, y: it.y || 0, z: p.z }, ry), side = Math.abs(Math.sin(ry)) > 0.5; walls.push(side ? { side, a0: bx.min.z, a1: bx.max.z, y0: bx.min.y, y1: bx.max.y } : { side, a0: bx.min.x, a1: bx.max.x, y0: bx.min.y, y1: bx.max.y }); return; }
    if (noColl(def, r)) return;
    const m = def.flat ? flat : occ; for (const [i, j] of cellsAt(gr, def, p.x, p.z, ry)) if (!m.has(i + ',' + j)) m.set(i + ',' + j, n);
  });
  return { gr, occ, flat, walls };
}
// 吸到格子上：家具中心
function snap(gr, def, ry, x, z) {
  const [w, d] = footOf(def, ry);
  const i0 = Math.min(gr.nx - w, Math.max(0, Math.round((x - w * G / 2 - gr.gx) / G))), j0 = Math.min(gr.nz - d, Math.max(0, Math.round((z - d * G / 2 - gr.gz) / G)));
  return { x: gr.gx + (i0 + w / 2) * G, z: gr.gz + (j0 + d / 2) * G, ok: w <= gr.nx && d <= gr.nz };
}
// 手上那件（h）要放在哪、放不放得下
function solve(r, def, h) {
  const gr = gridOf(r), O = occupancy(r), mode = modeOf(def, r), lb = boxOf(def);
  if (mode === 'hang') {
    const w = h.w || { side: false, a: (gr.x0 + gr.x1) / 2, y: 1.6 }, side = !!w.side && hasSide(r), hw = (lb.max.x - lb.min.x) / 2, out = outerOf(r);
    const lo = side ? BACK + 0.08 + hw : gr.x0 + 0.16 + hw, hi = side ? K.D / 2 - 0.12 - hw : gr.x1 - 0.16 - hw;
    const a = Math.min(hi, Math.max(lo, Math.round(w.a * 10) / 10)), y = Math.max(0.15 - lb.min.y, Math.min(HT - lb.max.y, Math.round(w.y * 10) / 10));
    const rect = { side, a0: a - hw, a1: a + hw, y0: y + lb.min.y, y1: y + lb.max.y };
    const ok = hi >= lo && !O.walls.some(q => q.side === side && q.a0 < rect.a1 - 0.02 && q.a1 > rect.a0 + 0.02 && q.y0 < rect.y1 - 0.02 && q.y1 > rect.y0 + 0.02);
    return side ? { x: out.x, y, z: a, ry: out.dir * HP, ok, rect } : { x: a, y, z: BACK, ry: 0, ok, rect };
  }
  const at = h.at || { x: (gr.x0 + gr.x1) / 2, z: (gr.z0 + gr.z1) / 2 };
  let x, z, ry = h.ry || 0, fit = true;
  if (mode === 'stand') { // 貼最近的那面牆（後牆或外側牆），背靠牆、面向房間
    const out = outerOf(r), side = hasSide(r) && Math.abs(at.x - out.x) < at.z - BACK;
    if (side) { ry = out.dir * HP; const s = snap(gr, def, ry, at.x, at.z); z = s.z; fit = s.ok; x = out.x + out.dir * (0.02 - lb.min.z); }
    else { ry = 0; const s = snap(gr, def, 0, at.x, at.z); x = s.x; fit = s.ok; z = BACK + 0.02 - lb.min.z; }
  } else if (mode === 'edge') { ry = 0; const s = snap(gr, def, 0, at.x, at.z); x = s.x; fit = s.ok; z = gr.z1; }
  else if (noColl(def, r)) { const cl = (v, a, b2) => Math.min(b2, Math.max(a, Math.round(v * 10) / 10)); return { x: cl(at.x, gr.x0 + 0.2, gr.x1 - 0.2), y: 0, z: cl(at.z, gr.z0 + 0.1, gr.z1 - 0.15), ry, cells: [], ok: true }; }
  else { const s = snap(gr, def, ry, at.x, at.z); x = s.x; z = s.z; fit = s.ok; }
  const cells = cellsAt(gr, def, x, z, ry), m = def.flat ? O.flat : O.occ;
  return { x, y: 0, z, ry, cells, ok: fit && cells.every(([i, j]) => !m.has(i + ',' + j)) };
}
const fits = (r, kind, ry, x, z) => { const def = DEF[kind]; return !!def && solve(r, def, { ry, at: { x, z } }).ok; }; // 測試用
let gridG = null; const CELL = new THREE.PlaneGeometry(G * 0.9, G * 0.9).rotateX(-Math.PI / 2), UNITP = new THREE.PlaneGeometry(1, 1);
const cellMat = c => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
const CM = { f: cellMat('#8a8075'), it: cellMat('#7b5cff'), ok: cellMat('#2fbf7f'), bad: cellMat('#ff4d4d') };
CM.ok.opacity = 0.5; CM.bad.opacity = 0.7;
function drawGrid() {
  if (gridG) { gridG.parent?.remove(gridG); gridG.traverse(o => { if (o.isLineSegments) o.geometry.dispose(); }); gridG = null; }
  const r = FX.r; if (!r || !FX.build) return;
  const { gr, occ } = occupancy(r), y = gr.y + (r.plot ? 0.085 : 0.035); gridG = new THREE.Group(); gridG.renderOrder = 5; gridG.userData.y = y;
  const pts = [];
  for (let i = 0; i <= gr.nx; i++) pts.push(gr.gx + i * G, y, gr.gz, gr.gx + i * G, y, gr.gz + gr.nz * G);
  for (let j = 0; j <= gr.nz; j++) pts.push(gr.gx, y, gr.gz + j * G, gr.gx + gr.nx * G, y, gr.gz + j * G);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  gridG.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#7b5cff', transparent: true, opacity: 0.35, depthWrite: false })));
  for (const [k, v] of occ) { const [i, j] = k.split(',').map(Number), m = new THREE.Mesh(CELL, v === 'f' ? CM.f : CM.it); m.position.set(gr.gx + (i + 0.5) * G, y + 0.002, gr.gz + (j + 0.5) * G); gridG.add(m); }
  const gc = new THREE.Group(); gc.name = 'ghostCells'; gridG.add(gc);
  TW.scene.add(gridG);
}
// 手上那件底下的格子（綠＝可以放、紅＝放不下）；掛牆的畫在牆上
function ghostCells(r, sol) {
  const gc = gridG?.getObjectByName('ghostCells'); if (!gc) return; gc.clear(); if (!sol) return;
  const mat = sol.ok ? CM.ok : CM.bad;
  if (sol.rect) {
    const q = sol.rect, m = new THREE.Mesh(UNITP, mat), y = fyOf(r) + (q.y0 + q.y1) / 2; m.scale.set(q.a1 - q.a0 + 0.12, q.y1 - q.y0 + 0.12, 1);
    if (q.side) { const o = outerOf(r); m.position.set(o.x + o.dir * 0.02, y, (q.a0 + q.a1) / 2); m.rotation.y = o.dir * HP; } else m.position.set((q.a0 + q.a1) / 2, y, BACK + 0.02);
    gc.add(m); return;
  }
  const gr = gridOf(r), y = (gridG.userData.y ?? gr.y) + 0.005;
  for (const [i, j] of sol.cells || []) { const m = new THREE.Mesh(CELL, mat); m.position.set(gr.gx + (i + 0.5) * G, y, gr.gz + (j + 0.5) * G); gc.add(m); }
}
// 目錄的小圖：要用到才畫
let thumbR = null; const THUMB = {};
function thumbOf(def) {
  if (THUMB[def.id] != null) return THUMB[def.id];
  try {
    if (!thumbR) {
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setSize(128, 128); r.outputColorSpace = THREE.SRGBColorSpace;
      const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xffffff, 0xb0a090, 1.6)); const l = new THREE.DirectionalLight(0xffffff, 1.6); l.position.set(2, 3, 4); sc.add(l);
      thumbR = { r, sc, c: new THREE.PerspectiveCamera(30, 1, 0.05, 200) };
    }
    const { r, sc, c } = thumbR, g = F.toGroup(def.parts(def.c, {})); sc.add(g);
    const box = new THREE.Box3().setFromObject(g), s = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3()), d = Math.max(s.x, s.y, s.z, 0.25) * 2.1;
    c.position.set(ctr.x + d * 0.55, ctr.y + d * 0.45, ctr.z + d * 0.85); c.lookAt(ctr); r.render(sc, c); THUMB[def.id] = r.domElement.toDataURL(); sc.remove(g);
  } catch (e) { console.warn('成員主題：小圖畫不出來', def.id, e); THUMB[def.id] = ''; }
  return THUMB[def.id];
}
// 目錄的分類（照房間功能）；進房間時先選那間的功能
const TABS = [['all', '全部'], ['office', '辦公'], ['meet', '會議'], ['rest', '休息'], ['game', '電玩'], ['sport', '運動'], ['gym', '健身'], ['wall', '牆面'], ['plant', '植物'], ['out', '戶外']];
let catTab = 'all';
const tabFor = r => r.plot ? 'out' : ({ meeting: 'meet', lounge: 'rest', game: 'game', sport: 'sport', gym: 'gym' })[kindOf(r)] || 'office';
const inTab = (d, t) => t === 'all' || (t === 'wall' ? !!d.wall : t === 'out' ? !!d.out : d.tags.includes(t));
function renderCatHead() {
  const hd = cat.querySelector('.hd'); if (!hd || !FX.r) return;
  const r = FX.r, b = r.b, k = kindOf(r), n = slotOf(r);
  const size = r.plot ? '' : isDept(r) && paid(b) ? `<span class="sz" title="成員越多房間越長">成員 <button data-sz="-1">−</button><b>${r.agents.length}</b><button data-sz="1">＋</button></span>`
    : r.kkExtra || k === 'lounge' ? `<span class="sz" title="休閒間的大小">大小 <button data-sz="-1">−</button><b>${r.w}</b><button data-sz="1">＋</button></span>` : '';
  hd.innerHTML = `<b>布置：${esc(nameOf(r))}</b>${paid(b) ? `<span class="kk-coin"><i></i>${coins(b)}</span>` : ''}<span class="sl" title="每間可以存 3 組擺設，隨時切換">主題${[0, 1, 2].map(i => `<button data-slot="${i}" class="${i === n ? 'on' : ''}">${i + 1}</button>`).join('')}</span><span class="tip">點目錄拿一件、點地板放下；點擺好的家具可以移動、旋轉、收起來。紅色＝放不下${r.plot ? '' : '；桌子和電腦是固定的'}</span>${size}${r.kkExtra ? '<button class="kk-btn kk-warn" data-del="1">拆掉這間</button>' : ''}${r.plot ? '' : `<button class="kk-btn" data-dept="1">看${isDept(r) ? '部門' : '房間'}</button>`}<button class="kk-btn kk-done" data-done="1">完成</button>`;
}
function renderCat() {
  const r = FX.r; if (!r) return; const b = r.b;
  const list = DEFS.filter(d => usable(d, r)), has = t => t === 'all' || list.some(d => inTab(d, t));
  if (!has(catTab)) catTab = 'all';
  cat.innerHTML = `<div class="hd"></div><div class="tabs">${TABS.filter(([t]) => has(t)).map(([t, n]) => `<button data-tab="${t}" class="${t === catTab ? 'on' : ''}">${n}</button>`).join('')}</div><div class="row">${list.filter(d => inTab(d, catTab)).map(it => { const open = unlocked(b, 'items', it.id); return `<div class="it${hold && !hold.from && hold.kind === it.id ? ' on' : ''}${open ? '' : ' poor'}" data-kind="${it.id}" title="${open ? '已解鎖，隨便擺' : '解鎖後這一種可以無限擺'}"><img src="${thumbOf(it)}" alt="">${esc(it.name)}<br>${open ? (paid(b) ? '<span class="kk-p" style="color:#54e0a0">已解鎖</span>' : '') : `<span class="kk-p">🔒 <i></i>${unlockPrice('items', it.id) || it.price || 0}</span>`}</div>`; }).join('')}</div>`;
  renderCatHead();
}
cat.addEventListener('click', async e => {
  const t = e.target, r = FX.r; if (!r) return;
  if (t.closest('[data-done]')) { if (editMode || r.plot) return exitFocus(); FX.build = false; return enterFocus(r, false); }
  if (t.closest('[data-dept]')) return enterFocus(r, false);
  if (t.closest('[data-del]')) { if (!(await kkConfirm(`拆掉「${nameOf(r)}」？`, '拆掉', '蓋的錢不會退。', true))) return; const L = layoutOf(r.b), extra = (L?.extra || DEFAULT_EXTRA).filter(x => x.type !== r.type); const b = r.b; exitFocus(); const res = await saveLayout(b, { extra }); if (res.ok) rebuild(b); return; }
  const tab = t.closest('[data-tab]')?.dataset.tab; if (tab) { catTab = tab; const sx = 0; renderCat(); cat.querySelector('.row').scrollLeft = sx; return; }
  const sl = t.closest('[data-slot]'); if (sl) { // 換成另一組擺設
    const n = +sl.dataset.slot, k0 = roomKey0(r.b, r); if (n === slotOf(r)) return;
    dropHold(); if (n) ST.slot[k0] = n; else delete ST.slot[k0];
    if (SERVER && SRV_NEW && r.b.sid) api({ slot: { room: k0, n } }).then(res => { if (!res.ok) toast(res.error || '主題沒存到', true); });
    drawDeco(r.b, r); renderCat(); toast(`${nameOf(r)}：主題 ${n + 1}${itemsOf(r).length ? '' : '（空的，從目錄拿東西來擺）'}`); AU.sfx('pop', 0.4); return;
  }
  const sz = +t.closest('[data-sz]')?.dataset.sz;
  if (sz) {
    const b = r.b;
    if (isDept(r)) { const n = Math.min(6, Math.max(1, r.agents.length + sz)); if (n === r.agents.length) return; const res = await post('/api/theme/departments/size', { building: b.sid, dept: r.type, members: n }); if (res.ok) { toast('成員改成 ' + n + ' 隻，重新整理大樓…'); setTimeout(() => location.reload(), 700); } else toast(res.error || '改不了', true); return; }
    const w = Math.min(3, Math.max(1, r.w + sz)); if (w === r.w) return;
    const L = layoutOf(b) || { extra: DEFAULT_EXTRA.map(x => ({ ...x })) };
    const res = r.kkExtra ? await saveLayout(b, { extra: (L.extra || []).map(x => x.type === r.type ? { ...x, w } : x) }) : await saveLayout(b, { w: { ...(L.w || {}), lounge: w } });
    if (res.ok) { rebuild(b); const nr = b.rooms.find(q => q.type === r.type); enterFocus(nr, true); }
    return;
  }
  const k = t.closest('[data-kind]')?.dataset.kind; if (!k || !DEF[k]) return;
  if (!unlocked(r.b, 'items', k)) { if (await unlock(r.b, 'items', k, DEF[k].name)) renderCat(); return; }
  const same = hold && !hold.from && hold.kind === k; dropHold();
  if (!same) setHold({ kind: k, c: DEF[k].c, ry: 0 }); // 先出現在房間中間（掛牆的在後牆中間），看得到
  const sx = cat.querySelector('.row')?.scrollLeft || 0; renderCat(); const row = cat.querySelector('.row'); if (row) row.scrollLeft = sx;
});
cat.addEventListener('wheel', e => { const row = e.target.closest('.row'); if (row && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { row.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false }); // 滾輪左右捲目錄
const BAD = new THREE.Color('#ff3b3b');
function makeGhost() {
  ghost?.parent?.remove(ghost); ghost = null; ghostCells(FX.r, null); if (!hold || !FX.r) return;
  const r = FX.r, def = DEF[hold.kind];
  ghost = F.toGroup(partsOf(def, hold.c, r, !!hold.from?.it.d && !r.plot && (isDept(r) || kindOf(r) === 'lounge'), hold.from?.it.sd));
  ghost.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = 0.75; m.castShadow = false; m.userData.c0 = m.material.color?.clone(); } });
  ghost.visible = false; ghost._ok = true; TW.scene.add(ghost);
}
function setHold(h) { hold = h; makeGhost(); refreshGhost(); renderTool(); }
function dropHold() { // 放下手上的：移動中的那件放回原位
  const from = hold?.from; hold = null;
  if (ghost) { ghost.parent?.remove(ghost); ghost = null; }
  if (from) { itemsOf(from.r).push(from.it); drawDeco(from.r.b, from.r); }
  if (FX.r) ghostCells(FX.r, null);
  renderTool(); decoCursor(false);
}
// 手上那件算好位置；放不下：底下（牆上）紅色、家具本身也變紅
function refreshGhost() {
  if (!hold || !ghost || !FX.r) return;
  const r = FX.r, s = hold.pos = hold.orig && !hold.moved ? hold.orig : solve(r, DEF[hold.kind], hold); hold.ok = s.ok;
  ghost.visible = true; ghost.position.set(s.x, fyOf(r) + (s.y || 0) + layUp(r, DEF[hold.kind]), s.z); ghost.rotation.y = s.ry;
  ghostCells(r, s);
  if (ghost._ok !== s.ok) { ghost._ok = s.ok; ghost.traverse(m => { if (m.userData.c0) { m.material.color.copy(m.userData.c0); if (!s.ok) m.material.color.lerp(BAD, 0.6); } }); }
  toolState();
}
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hitP = new THREE.Vector3(), floorPlane = new THREE.Plane();
function cast(px, py) { const rc = TW.renderer.domElement.getBoundingClientRect(); ndc.set((px - rc.left) / rc.width * 2 - 1, -(py - rc.top) / rc.height * 2 + 1); ray.setFromCamera(ndc, TW.cam); }
function floorAt(px, py) { // 滑鼠指到這間地板的哪裡（指到外面＝null）
  const r = FX.r; if (!r) return null; cast(px, py);
  floorPlane.set(new THREE.Vector3(0, 1, 0), -fyOf(r));
  if (!ray.ray.intersectPlane(floorPlane, hitP)) return null;
  const gr = gridOf(r); if (hitP.x < gr.x0 - 0.5 || hitP.x > gr.x1 + 0.5 || hitP.z < gr.z0 - 1.2 || hitP.z > gr.z1 + 1.2) return null;
  return { x: hitP.x, z: hitP.z };
}
function wallAt(px, py) { // 滑鼠指到哪面牆的哪裡：後牆，或外側牆（side）；a＝沿著牆的位置、y＝離地多高
  const r = FX.r; if (!r || r.plot) return null; cast(px, py);
  const { x0, x1 } = rxOf(r), fy = fyOf(r), out = outerOf(r); let best = null;
  floorPlane.set(new THREE.Vector3(0, 0, 1), -BACK);
  if (ray.ray.intersectPlane(floorPlane, hitP) && hitP.x > x0 && hitP.x < x1 && hitP.y > fy - 0.3 && hitP.y < fy + K.H) best = { side: false, a: hitP.x, y: hitP.y - fy, d: hitP.distanceTo(ray.ray.origin) };
  if (hasSide(r)) { floorPlane.set(new THREE.Vector3(1, 0, 0), -out.x); if (ray.ray.intersectPlane(floorPlane, hitP) && hitP.z > BACK && hitP.z < K.D / 2 && hitP.y > fy - 0.3 && hitP.y < fy + K.H) { const d = hitP.distanceTo(ray.ray.origin); if (!best || d < best.d) best = { side: true, a: hitP.z, y: hitP.y - fy, d }; } }
  return best;
}
// 滑鼠移到哪：更新手上那件要放的位置（指到外面就留在最後的位置）
function aim(px, py) {
  if (!hold || !FX.r) return false;
  if (modeOf(DEF[hold.kind], FX.r) === 'hang') { const w = wallAt(px, py); if (!w) return false; hold.w = w; } else { const p = floorAt(px, py); if (!p) return false; hold.at = p; }
  hold.moved = true; refreshGhost(); return true;
}
function decoAt(px, py) { // 指到哪一件已經擺好的家具
  const r = FX.r; if (!r?.kkItems) return null; cast(px, py); let best = null;
  const cand = r.kkItems.filter(e => ray.ray.intersectBox(e.box, _c)); if (!cand.length) return null;
  for (const e of cand) { // 實際形狀
    let hit = null; try { const g = proxyOf(e.def), p = itemPos(r, e.it); g.position.set(p.x, p.y, p.z); g.rotation.set(0, e.it.ry || 0, 0); g.updateMatrixWorld(true); hit = ray.intersectObject(g, true)[0]; } catch {}
    if (hit && (!best || hit.distance < best.d)) best = { d: hit.distance, e };
  }
  if (best) return best.e;
  const vol = e => { const z = e.box.getSize(_c); return z.x * z.y * z.z; };
  return cand.sort((a, b2) => vol(a) - vol(b2))[0];
}
let decoHov = false, decoT = 0;
function decoCursor(v) { if (decoHov === v) return; decoHov = v; TW.renderer.domElement.style.cursor = v ? 'grab' : ''; }
TW.stage.addEventListener('pointermove', e => {
  if (!FX.build || !FX.r) return;
  if (hold) { aim(e.clientX, e.clientY); return; }
  const t = performance.now(); if (t - decoT < 70 || e.buttons) return; decoT = t;
  decoCursor(!!decoAt(e.clientX, e.clientY));
});
function placeHold() { // 把手上那件放在現在的位置
  const r = FX.r, b = r.b, s = hold.pos, { x0 } = rxOf(r), def = DEF[hold.kind];
  const it = { kind: hold.kind, dx: r3(s.x - x0), z: r3(s.z), ry: r3(s.ry), ...(hold.c && hold.c !== def.c ? { c: hold.c } : {}), ...(s.y ? { y: r3(s.y) } : {}), ...(hold.from?.it.sd != null ? { sd: hold.from.it.sd } : {}), ...(hold.from?.it.d ? { d: 1 } : {}) };
  hold.from = null; dropHold(); itemsOf(r).push(it);
  save(r); drawDeco(b, r); renderCat(); AU.sfx('pop', 0.5);
}
function grab(e) { // 點已經擺好的家具：拿起來（可以移動、旋轉、換色、收起來；取消就放回原位）
  const { r, it, def } = e, L = itemsOf(r), i = L.indexOf(it); if (i < 0) return;
  const pos = itemPos(r, it), side = Math.abs(Math.sin(it.ry || 0)) > 0.5; L.splice(i, 1); drawDeco(r.b, r);
  const mode = modeOf(def, r), orig = { x: pos.x, y: it.y || 0, z: pos.z, ry: it.ry || 0, ok: true };
  if (mode === 'hang') { const bx = worldBox(def, { x: pos.x, y: it.y || 0, z: pos.z }, it.ry || 0); orig.rect = { side, a0: side ? bx.min.z : bx.min.x, a1: side ? bx.max.z : bx.max.x, y0: bx.min.y, y1: bx.max.y }; } else orig.cells = cellsAt(gridOf(r), def, pos.x, pos.z, it.ry || 0);
  setHold({ kind: it.kind, c: it.c || def.c, ry: it.ry || 0, at: { x: pos.x, z: pos.z }, w: { side, a: side ? pos.z : pos.x, y: it.y || 0 }, from: { r, it }, orig }); renderCat(); AU.sfx('click', 0.5);
}
function plotAt(px, py) { // 指到戶外哪一塊地
  const b = TW.cur(); if (!b?.kkPlots?.length) return null; cast(px, py);
  floorPlane.set(new THREE.Vector3(0, 1, 0), 0); if (!ray.ray.intersectPlane(floorPlane, hitP)) return null;
  return b.kkPlots.find(q => hitP.x > q.x0 && hitP.x < q.x1 && hitP.z > q.z0 - 1.5 && hitP.z < q.z1 + 1.5) || null;
}
function castRoom(px, py) {
  const b = TW.cur(); if (!b) return {}; cast(px, py);
  if (ray.intersectObjects(b.agents.map(a => a.ch.hit), false).length) return { agent: true };
  const h = ray.intersectObjects(b.pick, false)[0]; return { room: h?.object.userData.room || null };
}
HOOK.pick = (px, py) => {
  if (!on()) return false;
  if (FX.build && FX.r) {
    if (hold) { // 手上有東西：點一下放下（放不下就留在手上）
      if (!aim(px, py)) return true;
      if (!hold.ok) { toast('這裡放不下（會疊到別的東西），換個位置或按「取消」', true); return true; }
      placeHold(); return true;
    }
    const d = decoAt(px, py); if (d) grab(d);
    return true;
  }
  { const a = holoAt(px, py); if (a) { holoOut(); TW.openModal(a.id); return true; } } // 點電腦旁邊的小視窗：放大看
  if (FX.r) { // 聚焦中：只點得到這間；點別的地方回到大樓
    const b = TW.cur(); cast(px, py);
    const hitRoom = q => { const m = b.pick.find(x => x.userData.room === q); return !!m && ray.intersectObject(m, false).length > 0; };
    const ah = ray.intersectObjects(b.agents.filter(a => inRoom(a, FX.r) && !a.ch.gone).map(a => a.ch.hit), false)[0];
    if (ah) { TW.select({ kind: 'agent', id: ah.object.userData.agent.id }, false); return true; }
    if (hitRoom(FX.r)) return true;
    exitFocus(); return true;
  }
  const h = castRoom(px, py);
  if (h.agent) return false; // 點成員：照原本的看他在做什麼
  if (canFocus(h.room)) { enterFocus(h.room, editMode); return true; }
  if (editMode && !h.room) { const q = plotAt(px, py); if (q) { enterFocus(q, true); return true; } } // 編輯模式點戶外：布置那塊地
  const tb = TW.cur(), sh = tb?.screenMesh && ray.intersectObject(tb.screenMesh, false)[0]; // 點電腦本身不放大，只選那位成員
  if (sh) { const sl = tb.screenSlots?.[Math.floor(sh.faceIndex / 2)], sa = sl && sl.r.agents[sl.slot]; if (sa) { TW.select({ kind: 'agent', id: sa.id }, true); return true; } }
  return false;
};
// 手上拿著東西時的工具列：旋轉、換色、收起來、取消
function renderTool() {
  tool.hidden = !hold; if (!hold || !FX.r) return;
  const def = DEF[hold.kind], mode = modeOf(def, FX.r);
  tool.innerHTML = `<b>${esc(def?.name || '')}</b><span class="st"></span>${mode === 'free' ? '<button class="kk-btn" data-t="rot">旋轉 <kbd>R</kbd></button>' : `<span class="nt">${mode === 'hang' ? '掛在牆上' : mode === 'stand' ? '自動貼牆' : '貼著前緣'}</span>`}${def.tint === false ? '' : F.SWATCH.map(c => `<i data-c="${c}" style="background:${c}"></i>`).join('')}${hold.from ? '<button class="kk-btn kk-warn" data-t="del">收起來</button>' : ''}<button class="kk-btn kk-cancel" data-t="cancel">取消 <kbd>Esc</kbd></button>`;
  tool.style.bottom = ((cat.hidden ? 0 : cat.offsetHeight) + 26) + 'px'; toolState();
}
function toolState() { const st = tool.querySelector('.st'); if (!st || !hold) return; tool.classList.toggle('bad', !hold.ok); st.textContent = hold.ok ? '點一下放下' : '這裡放不下'; }
function rotHold() { if (!hold || !FX.r || modeOf(DEF[hold.kind], FX.r) !== 'free') return; hold.moved = true; hold.ry = (hold.ry + Math.PI / 2) % (Math.PI * 2); refreshGhost(); AU.sfx('click', 0.4); }
function cancelHold() { if (!hold) return; dropHold(); renderCat(); }
function removeHold() { // 把拿起來的那件收起來（不放回去）
  if (!hold?.from) return cancelHold();
  const r = hold.from.r; hold.from = null; dropHold(); save(r); drawDeco(r.b, r); renderCat(); AU.sfx('whoosh', 0.3);
}
tool.addEventListener('click', e => {
  if (!hold) return;
  const t = e.target.closest('[data-t]')?.dataset.t, c = e.target.closest('[data-c]')?.dataset.c;
  if (t === 'rot') rotHold();
  else if (t === 'del') removeHold();
  else if (t === 'cancel') cancelHold();
  else if (c) { hold.c = c; makeGhost(); refreshGhost(); }
});
addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.key === 'Escape') {
    if (FX.build && hold) cancelHold();
    else if (FX.r) { if (FX.build && !editMode) enterFocus(FX.r, false); else exitFocus(); }
    else if (editMode) setEdit(false);
  }
  if (!FX.build || !hold) return;
  if (e.key === 'r' || e.key === 'R') rotHold();
  if (e.key === 'Delete' || e.key === 'Backspace') removeHold();
});
// 存：伺服器照增減算錢；錢不夠就退回上次存好的
const saveT = new Map(), savedRooms = new Map();
function save(r) {
  const b = r.b, k = roomKey(b, r); itemsOf(r); UNSAVED.delete(k); delete LEGACY[k]; // 動過了：之後就照存的，不再重算預設
  if (!savedRooms.has(k)) savedRooms.set(k, JSON.parse(JSON.stringify(ST.rooms[k] || [])));
  if (!SERVER || !b.sid) return;
  if (!SRV_NEW) { if (!save.warned) { save.warned = true; toast('大樓還沒重新啟動，這次的布置存不起來（重啟後就可以）', true); } return; }
  clearTimeout(saveT.get(k));
  saveT.set(k, setTimeout(async () => {
    const res = await api({ room: k, items: ST.rooms[k] || [], full: true });
    if (res.ok) { savedRooms.set(k, JSON.parse(JSON.stringify(ST.rooms[k] || []))); if (res.wallet) ST.wallets[bidOf(b)] = res.wallet; }
    else { ST.rooms[k] = savedRooms.get(k) || []; drawDeco(b); toast(res.error || '存不起來', true); if (res.wallet) ST.wallets[bidOf(b)] = res.wallet; }
    renderBar(); if (FX.build) renderCatHead();
  }, 350));
}

/* ================= 編輯模式：空樓層的「＋」，按住往外拖拉長房間 ================= */
function clearPlus() { plusEls.forEach(x => x.remove()); plusEls = []; }
function setEdit(v) {
  editMode = v && on(); renderBar(); clearPlus();
  if (!editMode) { if (FX.build) exitFocus(); return; }
  if (FX.r) exitFocus(); else drawPlus();
}
const proj = (x, y, z) => { const rc = TW.renderer.domElement.getBoundingClientRect(); v3.set(x, y, z).project(TW.cam); return [rc.left + (v3.x + 1) / 2 * rc.width, rc.top + (1 - v3.y) / 2 * rc.height]; };
function freeSlots(b) {
  const rel = b.rooms.find(r => r.type === 'release'), used = new Set(b.rooms.filter(r => r.floor >= 1 && r.type !== 'release').map(r => r.floor + r.side)), out = [];
  for (let f = 1; f <= rel.floor; f++) for (const s of ['L', 'R']) if (!used.has(f + s) && !(f === rel.floor && s === 'L')) out.push({ floor: f, side: s });
  return out;
}
function drawPlus() {
  clearPlus(); const b = TW.cur(); if (!editMode || FX.r || !b) return;
  for (const sl of freeSlots(b)) {
    const el = document.createElement('button'); el.className = 'kk-plus'; el.textContent = '+'; el.title = '按住往外拖：拉長房間，放開後選要蓋什麼';
    const cx = sl.side === 'L' ? -K.E / 2 - K.U / 2 : K.E / 2 + K.U / 2, y = sl.floor * K.H + K.H / 2;
    const [sx, sy] = proj(cx, y, 0); el.style.left = sx + 'px'; el.style.top = sy + 'px';
    el.addEventListener('pointerdown', e => startDrag(e, b, sl, el));
    el._at = [cx, y]; document.body.appendChild(el); plusEls.push(el);
  }
  for (const q of b.kkPlots || []) { // 戶外的每塊地：點了進去布置
    const el = document.createElement('button'); el.className = 'kk-plus kk-plot'; el.textContent = '布置 ' + q.name; el.title = '布置這塊戶外的地';
    const cx = (q.x0 + q.x1) / 2, y = q.y + 2.9, [sx, sy] = proj(cx, y, 0); el.style.left = sx + 'px'; el.style.top = sy + 'px';
    el.addEventListener('click', () => enterFocus(q, true)); el._at = [cx, y]; document.body.appendChild(el); plusEls.push(el);
  }
}
let plusT = 0; setInterval(() => { if (editMode && !FX.r && !document.querySelector('.kk-menu') && !document.querySelector('.kk-ghostroom') && ++plusT % 2 === 0) drawPlus(); }, 700);
function startDrag(e, b, sl, el) {
  e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch {}
  const box = document.createElement('div'); box.className = 'kk-ghostroom'; document.body.appendChild(box);
  const rc = TW.renderer.domElement.getBoundingClientRect(), wpp = 2 * TW.view.half / rc.height, x0 = e.clientX;
  let n = 2, w = 1;
  const show = px => {
    const extra = Math.max(0, Math.abs(px - x0) * wpp), width = K.U + extra;
    n = Math.min(6, Math.max(1, Math.round(width / K.U))); w = Math.min(3, n);
    const yb = sl.floor * K.H, inner = sl.side === 'L' ? -K.E / 2 : K.E / 2, outer = inner + (sl.side === 'L' ? -width : width);
    const [ax, ay] = proj(Math.min(inner, outer), yb + K.H, K.D / 2), [bx, by] = proj(Math.max(inner, outer), yb, K.D / 2);
    Object.assign(box.style, { left: ax + 'px', top: ay + 'px', width: (bx - ax) + 'px', height: (by - ay) + 'px' });
    box.innerHTML = `部門：${n} 位成員　｜　休閒間：${w} 格`;
  };
  show(e.clientX);
  const mv = ev => show(ev.clientX);
  const up = ev => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); box.remove(); roomMenu(ev.clientX, ev.clientY, b, sl, n, w); };
  el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
function closeMenus() { document.querySelectorAll('.kk-menu').forEach(m => m.remove()); }
function roomMenu(px, py, b, sl, n, w) {
  closeMenus(); const m = document.createElement('div'); m.className = 'kk-menu';
  m.style.left = Math.min(innerWidth - 260, px + 8) + 'px'; m.style.top = Math.min(innerHeight - 330, py + 8) + 'px';
  const price = k => paid(b) ? `<span class="kk-p"><i></i>${PRICE.rooms[k] ?? 300}</span>` : '';
  m.innerHTML = `<div class="t">${sl.floor + 1}F ${sl.side === 'L' ? '左' : '右'}邊要蓋什麼？</div>
    ${b.sid ? `<button data-k="dept"><span>部門（${n} 位成員，AI 自動生成）</span></button>` : ''}
    ${['lounge', 'game', 'sport', 'gym', 'meeting'].map(k => `<button data-k="${k}"><span>${KIND[k].name}（${w} 格）</span>${price(k)}</button>`).join('')}
    <button data-k="x" style="background:none;justify-content:center;color:#8a8075">取消</button>`;
  m.addEventListener('click', async e => {
    const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return;
    if (k === 'x') return m.remove();
    if (k === 'dept') return deptForm(m, b, sl, n);
    if (paid(b) && (PRICE.rooms[k] ?? 300) > coins(b)) return toast(`金幣不夠：${KIND[k].name}要 ${PRICE.rooms[k]}，你有 ${coins(b)}`, true);
    const L = layoutOf(b) || { extra: DEFAULT_EXTRA.map(x => ({ ...x })) };
    const type = `kk-${k}-${Date.now().toString(36).slice(-5)}`;
    m.remove();
    const res = await saveLayout(b, { extra: [...(L.extra || []), { type, kind: k, floor: sl.floor, side: sl.side, w }] });
    if (res.ok) { rebuild(b); toast(`蓋好了：${KIND[k].name}`); drawPlus(); }
  });
  document.body.appendChild(m);
}
function deptForm(m, b, sl, n) {
  m.innerHTML = `<div class="t">新部門（${n} 位成員）</div><input data-f="name" maxlength="12" placeholder="部門名稱，例如：行銷部"><textarea data-f="brief" rows="3" placeholder="這個部門負責什麼（可以空白，AI 會用通用說明）"></textarea>
    <button data-go="1" class="kk-done" style="justify-content:center">建立部門</button><button data-k="x" style="background:none;justify-content:center;color:#8a8075">取消</button>`;
  m.querySelector('input').focus();
  m.onclick = async e => {
    if (e.target.closest('[data-k=x]')) return m.remove();
    if (!e.target.closest('[data-go]')) return;
    const name = m.querySelector('[data-f=name]').value.trim(), brief = m.querySelector('[data-f=brief]').value.trim();
    if (!name) return toast('請輸入部門名稱', true);
    const res = await post('/api/theme/departments/plain', { building: b.sid, name, brief, members: n });
    if (!res.ok) return toast(res.error || '建立失敗', true);
    const L = layoutOf(b) || { extra: DEFAULT_EXTRA.map(x => ({ ...x })) };
    await saveLayout(b, { pos: { ...(L.pos || {}), [res.id]: { floor: sl.floor, side: sl.side } } });
    toast(`「${name}」成立了，${n} 位成員報到中…`); setTimeout(() => location.reload(), 900);
  };
}

/* ================= 績效面板＋評分 ================= */
const perf = document.createElement('div'); perf.id = 'kkPerf'; perf.hidden = true; document.body.appendChild(perf);
let perfDept = null;
async function openPerf(dept) {
  if (TW.sel().kind !== 'none') { selKind = 'none'; TW.select({ kind: 'none' }); }
  const b = TW.cur(); perfDept = dept || null; perf.hidden = false; crew.hidden = true; renderBar();
  if (!paid(b)) { perf.innerHTML = '<h3>績效<span class="sp"></span>' + XBTN + '</h3><p>示範大樓沒有真實的需求紀錄。接上真的大樓、完成需求後，這裡會出現部門與每位成員的績效。</p>'; return; }
  perf.innerHTML = '<h3>績效<span class="sp"></span>' + XBTN + '</h3><p>讀取中…</p>';
  const s = await statsOf(b, true); if (!s) { perf.innerHTML = '<h3>績效<span class="sp"></span>' + XBTN + '</h3><p>讀不到績效。</p>'; return; }
  const B = s.building, who = m => b.rooms.find(r => r.type === m.dept)?.agents[m.i] || null;
  const mem = s.members.filter(m => !perfDept || m.dept === perfDept), dep = s.depts.filter(d => !perfDept || d.id === perfDept);
  const row = x => `<td>${x.jobs}</td><td>${x.done}</td><td>${pct(x.firstPass)}</td><td>${pct(x.returnRate)}</td><td>${x.maxRevisions}</td><td>${stars(x.rating)}</td>`;
  perf.innerHTML = `<h3>${perfDept ? esc(DEPT[perfDept]?.name || '') + ' 績效' : '大樓績效'}<span class="sp"></span>${perfDept ? '<button class="kk-btn" data-all="1">看整棟</button>' : ''}${XBTN}</h3>
  ${perfDept ? '' : `<div class="cards"><div class="card"><b>${B.tasksDone}/${B.tasks}</b><span>需求完成</span></div><div class="card"><b>${pct(B.firstPass)}</b><span>一次通過率</span></div><div class="card"><b>${pct(B.returnRate)}</b><span>退貨率</span></div><div class="card"><b>${B.maxRevisions}</b><span>最多修改次數</span></div><div class="card"><b>${B.reworkRounds}</b><span>重修輪數</span></div><div class="card"><b>${B.rating ? B.rating.toFixed(1) : '—'}</b><span>平均評分</span></div><div class="card"><b>${s.wallet.have}</b><span>金幣（累計賺 ${s.wallet.earned}）</span></div></div>`}
  <h4>部門</h4><table><tr><th>部門</th><th>件數</th><th>完成</th><th>一次通過</th><th>退貨率</th><th>最多改</th><th>評分</th></tr>${dep.map(d => `<tr><td><b>${esc(d.name)}</b></td>${row(d)}</tr>`).join('')}</table>
  <h4>成員</h4><table><tr><th>成員</th><th>件數</th><th>完成</th><th>一次通過</th><th>退貨率</th><th>最多改</th><th>評分</th></tr>${mem.map(m => { const ag = who(m); return `<tr><td><img src="${avatar(ag || { name: m.name })}" alt="">${esc(ag?.name || m.name)}${m.head ? ' <small style="color:#8a8075">部門長</small>' : ''}<br><small style="color:#8a8075">${esc(m.deptName)}</small></td>${row(m)}</tr>`; }).join('')}</table>
  ${perfDept ? '' : `<h4>等你評分的需求（${s.toRate.length}）</h4>${s.toRate.map(t => rateCard(t.id, t.title)).join('') || '<p style="color:#8a8075">完成的需求都評過了。</p>'}
  <h4>評過的</h4>${s.rated.map(t => `<div class="kk-rate"><b>${esc(t.title)}</b> <span style="color:#f5b83d">${'★'.repeat(t.stars)}</span><div style="color:#6f665c;white-space:pre-wrap">${esc(t.text || '')}</div></div>`).join('') || '<p style="color:#8a8075">還沒有。</p>'}`}
  <p style="color:#8a8075;font-size:12px">算法：每份方案算一件，主責是部門裡輪到的那位成員。一次通過＝第一輪就核可、沒被退；退貨＝被要求修改或整個需求重做。評分與評語、退回時寫的意見，部門下次做事時都會讀到，馬上照著改進。每棟一開始送 500 金幣；完成一件需求 +300，每個一次通過的部門 +60，評分每顆星 +60；金幣用來解鎖家具與蓋休閒間（解鎖一次就能一直用）。</p>`;
}
function rateCard(id, title, cur) {
  return `<div class="kk-rate" data-rate="${esc(id)}"><b>${esc(title)}</b><div class="stars">${[1, 2, 3, 4, 5].map(i => `<span data-s="${i}" class="${cur && i <= cur.stars ? 'on' : ''}">★</span>`).join('')}</div><textarea placeholder="評語：哪裡好、哪裡要改（部門下次會照著改進）">${esc(cur?.text || '')}</textarea><button class="kk-btn kk-done" data-send="1">送出評分</button></div>`;
}
async function rateClick(e) {
  const card = e.target.closest('[data-rate]'); if (!card) return false;
  const s = +e.target.closest('[data-s]')?.dataset.s;
  if (s) { card.dataset.v = s; card.querySelectorAll('[data-s]').forEach(x => x.classList.toggle('on', +x.dataset.s <= s)); return true; }
  if (e.target.closest('[data-send]')) {
    const v = +card.dataset.v; if (!v) { toast('先點星星', true); return true; }
    const res = await post('/api/theme/rate', { task: card.dataset.rate, stars: v, text: card.querySelector('textarea').value });
    if (res.ok) { toast('謝謝！部門下次做事會參考這個評分'); card.innerHTML = `<b>已評分</b> <span style="color:#f5b83d">${'★'.repeat(v)}</span>`; STATS.delete(TW.cur()?.sid); refreshWallets(); }
    else toast(res.error || '送不出去', true);
    return true;
  }
  return true;
}
perf.addEventListener('click', async e => {
  if (e.target.closest('[data-x]')) { perf.hidden = true; renderBar(); return; }
  if (e.target.closest('[data-all]')) return openPerf();
  await rateClick(e);
});
// 看完成的需求（右邊抽屜）時，下面出現評分卡
const panelEl = document.getElementById('panel');
let rateEl = null, rateFor = '';
panelEl?.addEventListener('click', e => { if (e.target.closest('.kk-rate')) rateClick(e); });
setInterval(async () => {
  if (!panelEl || !on() || !SERVER) return;
  const s = TW.sel(), t = s.kind === 'task' && panelEl.classList.contains('open') ? window.TOWER?.task?.(s.id) : null;
  const want = t && t.status === 'done' && !t.auto ? t.id : '';
  if (want === rateFor && (!want || rateEl?.isConnected)) return;
  rateFor = want; rateEl?.remove(); rateEl = null; if (!want) return;
  const st = await statsOf(TW.cur()), cur = st?.rated.find(x => x.id === want);
  rateEl = document.createElement('div'); rateEl.innerHTML = `<div style="margin:0 16px 6px;color:#8a8075;font:600 12px 'Microsoft JhengHei',sans-serif">看完報告，給這次的成果打個分數</div>` + rateCard(want, t.title, cur);
  panelEl.appendChild(rateEl);
}, 700);

/* ================= 成員：每一位現在的狀態、在做什麼、排班 ================= */
const crew = document.createElement('div'); crew.id = 'kkCrew'; crew.hidden = true; document.body.appendChild(crew);
let crewF = 'all', crewQ = '', crewK = '';
const dutyPill = a => a._off === 'home' ? ['home', a._home ? '下班回家' : '下班中'] : a._off ? ['rest', '休假'] : ['work', '上班'];
const roleOf = a => a.pm ? '大樓總管' : a.kk?.head ? '部門長' : '成員';
function jobOf(a) {
  if (a.pm) return '收件、派工給各部門';
  const id = a.jobKey?.split(':')[0], t = id && TW.liveTasks?.(a.b)?.find(x => x.id === id);
  if (t) return '負責：' + t.title;
  if (!a._off && ['off', 'home'].includes(DUTY[a.kk?.key])) return '排了休息，手上的事做完就走';
  return a._off ? (a._off === 'home' ? '今天輪休，明天見' : '輪休中，' + (a.steps?.[0]?.text || '').replace(/^休假中：/, '')) : '';
}
function crewList(b) {
  const groups = [], all = b.agents.filter(a => a.kk);
  const pm = all.filter(a => a.pm); if (pm.length) groups.push({ name: '總管辦公室', c: roomColor(b.rooms.find(r => r.type === 'lobby')), list: pm });
  for (const r of b.rooms.filter(isDept).sort((p, q) => deptI(b, p.type) - deptI(b, q.type))) groups.push({ name: DEPT[r.type].name, c: roomColor(r), list: r.agents.filter(a => a.kk) });
  const want = a => (crewF === 'all' || (crewF === 'on' && !a._off) || (crewF === 'rest' && a._off === 'play') || (crewF === 'home' && a._off === 'home')) && (!crewQ || a.name.includes(crewQ));
  return groups.map(g => ({ ...g, list: g.list.filter(want) })).filter(g => g.list.length);
}
function openCrew() { if (TW.sel().kind !== 'none') { selKind = 'none'; TW.select({ kind: 'none' }); } perf.hidden = true; crew.hidden = false; crewK = ''; renderCrew(); renderBar(); }
function renderCrew() {
  if (crew.hidden) return;
  const b = TW.cur(); if (!b) return;
  const all = b.agents.filter(a => a.kk), groups = crewList(b);
  const k = crewF + crewQ + groups.map(g => g.list.map(a => a.id + a.name).join(',')).join('|');
  if (k !== crewK) {
    crewK = k;
    const opt = (v, t, cur) => `<option value="${v}"${cur === v ? ' selected' : ''}>${t}</option>`;
    crew.innerHTML = `<div class="kk-sheet-hd"><h3>成員</h3><small>${all.length} 人 · 自動輪班，每 5 分鐘換一班</small><span class="sp"></span>${XBTN}</div>
      <div class="sum"><div><b data-n="on">0</b><span><i class="kk-dot work"></i>上班</span></div><div><b data-n="busy">0</b><span><i class="kk-dot wait"></i>手上有事</span></div><div><b data-n="rest">0</b><span><i class="kk-dot rest"></i>休假去玩</span></div><div><b data-n="home">0</b><span><i class="kk-dot"></i>下班回家</span></div></div>
      <div class="bar2"><div class="kk-seg">${[['all', '全部'], ['on', '上班'], ['rest', '休假'], ['home', '下班']].map(([v, t]) => `<button data-f="${v}" class="${crewF === v ? 'on' : ''}">${t}</button>`).join('')}</div><input type="search" placeholder="找名字…" value="${esc(crewQ)}" data-q="1"></div>
      ${groups.length ? groups.map(g => `<div class="grp"><h4><i style="background:${g.c}"></i>${esc(g.name)}<small>${g.list.length} 人</small></h4>${g.list.map(a => {
        const d = DUTY[a.kk.key] || '';
        return `<div class="row" data-a="${a.id}"><img class="kk-ava" style="--c:${roomColor(a.room)}" src="${avatar(a)}" alt="" data-go="1" title="在大樓裡找到${esc(a.name)}">
          <div style="min-width:0"><div class="nm"><b>${esc(a.name)}</b><small>${roleOf(a)}</small><span class="kk-pill" data-duty-pill></span></div>
          <div class="st"><i class="kk-dot"></i><span data-tx></span></div><div class="job" data-job></div></div>
          <div class="ac"><button class="kk-btn" data-go="1" title="在大樓裡找到他">${ico('pin')}</button>
          ${a.pm ? '' : `<select data-duty="1" title="排班">${opt('', '自動輪班', d)}${opt('on', '一直上班', d)}${opt('off', '放假去玩', d)}${opt('home', '下班回家', d)}</select>`}</div></div>`;
      }).join('')}</div>`).join('') : '<div class="empty">沒有符合的成員。</div>'}`;
  }
  const n = { on: 0, busy: 0, rest: 0, home: 0 };
  for (const a of all) { if (!a._off) n.on++; if (working(a)) n.busy++; if (a._off === 'play') n.rest++; if (a._off === 'home') n.home++; }
  crew.querySelectorAll('[data-n]').forEach(el => { el.textContent = n[el.dataset.n]; });
  crew.querySelectorAll('.row').forEach(row => {
    const a = all.find(x => x.id === +row.dataset.a); if (!a) return;
    const [dc, dt] = dutyPill(a), [cls, tx] = a._home ? ['', '不在大樓'] : stateOf(a);
    const pill = row.querySelector('[data-duty-pill]'); pill.className = 'kk-pill ' + dc; pill.textContent = dt;
    row.querySelector('.kk-dot').className = 'kk-dot ' + cls; row.querySelector('[data-tx]').textContent = tx;
    row.querySelector('[data-job]').textContent = jobOf(a); row.classList.toggle('off', !!a._off);
  });
}
setInterval(renderCrew, 1000);
crew.addEventListener('click', e => {
  const t = e.target;
  if (t.closest('[data-x]')) { crew.hidden = true; renderBar(); return; }
  const f = t.closest('[data-f]')?.dataset.f; if (f) { crewF = f; crewK = ''; renderCrew(); return; }
  const row = t.closest('.row'), a = row && TW.cur()?.agents.find(x => x.id === +row.dataset.a); if (!a) return;
  if (t.closest('[data-go]')) {
    if (a._home) return toast(`${a.name}下班回家了，下一班就回來`);
    crew.hidden = true; renderBar(); exitFocus(); TW.select({ kind: 'agent', id: a.id }, true); return;
  }
});
crew.addEventListener('input', e => { if (e.target.dataset.q) { crewQ = e.target.value.trim(); crewK = ''; const pos = e.target.selectionStart; renderCrew(); const q = crew.querySelector('[data-q]'); q.focus(); q.setSelectionRange(pos, pos); } });
crew.addEventListener('change', e => {
  if (!e.target.dataset.duty) return;
  const a = TW.cur()?.agents.find(x => x.id === +e.target.closest('.row').dataset.a); if (!a) return;
  if (e.target.value) DUTY[a.kk.key] = e.target.value; else delete DUTY[a.kk.key];
  saveDuty(); shifts(a.b); renderCrew(); toast(`${a.name}：${e.target.selectedOptions[0].textContent}`);
});

/* ================= 點一個人：左上小卡（部門、績效） ================= */
const who = document.createElement('div'); who.id = 'kkWho'; who.hidden = true; document.body.appendChild(who);
who.addEventListener('click', e => { if (!e.target.closest('[data-dress]')) return; const s = TW.sel(), a = TW.cur()?.agents.find(x => x.id === s.id); if (a) openDress(a); });
let whoK = '';
setInterval(async () => {
  const s = TW.sel(), a = on() && s.kind === 'agent' && !FX.build ? TW.cur()?.agents.find(x => x.id === s.id) : null;
  if (!a?.kk) { who.hidden = true; return; }
  const st = !a.pm && paid(a.b) ? STATS.get(a.b.sid)?.v : null, m = st?.members.find(x => x.dept === a.room.type && x.i === a.room.agents.indexOf(a));
  const k = a.id + a.name + (m ? m.jobs + ':' + m.done : '');
  if (whoK !== k) {
    whoK = k;
    who.innerHTML = `<img src="${avatar(a)}" alt=""><span><b>${esc(a.name)}</b> <small>${esc(a.kk.dept)}${a.kk.head ? ' · 部門長' : ''}</small>${m ? `<span class="st">${m.jobs} 件 · 完成 ${m.done} · 一次通過 ${pct(m.firstPass)} · 退貨 ${pct(m.returnRate)} · 最多改 ${m.maxRevisions} 次 · ${stars(m.rating)}</span>` : ''}</span><button class="kk-btn" data-dress="1">換裝</button>`;
    if (!st && paid(a.b) && !a.pm) statsOf(a.b).then(() => { whoK = ''; });
  }
  who.hidden = false;
}, 300);

/* ---------- 開始 ---------- */
/* ================= 換裝：體型、上衣、褲子、髮色、膚色（不用錢） ================= */
const dress = document.createElement('div'); dress.id = 'kkDress'; dress.className = 'kk-ui'; dress.hidden = true; document.body.appendChild(dress);
const BODY = { business_man: '西裝', casual: '休閒', woman_casual: '休閒（女）' };
const SW = {
  top: ['#2f6fed', '#3d6a99', '#1f2330', '#6c6a75', '#f4f1ec', '#b4545f', '#2f8a5f', '#a07818', '#8a5aa8', '#e07a3f', '#4dbfb0', '#f2c3c8'],
  pants: () => [...TW.LOOKS.PANTS, '#1f2330', '#c9c2b4', '#3d6a99'], hair: () => [...TW.LOOKS.HAIR, '#9aa0a8', '#b4545f'], skin: () => TW.LOOKS.SKIN,
};
let dressA = null, dressT = 0;
function openDress(a) { dressA = a; renderDress(); dress.hidden = false; }
function renderDress() {
  const a = dressA; if (!a) return;
  const cur = { ...a.base, ...(a.look || {}) }, row = (k, label, list, free = true) => `<h4>${label}</h4><div class="pal">${(typeof list === 'function' ? list() : list).map(c => `<i data-k="${k}" data-v="${c}" class="${cur[k]?.toLowerCase() === c.toLowerCase() ? 'on' : ''}" style="background:${c}"></i>`).join('')}${free ? `<label class="pick" title="自己選顏色"><input type="color" data-k="${k}" value="${cur[k]}"></label>` : ''}</div>`;
  dress.innerHTML = `<div class="kk-sheet-hd"><h3>${esc(a.name)} 的裝扮</h3><span class="sp"></span>${XBTN}</div>
    <h4>體型、穿著</h4><div class="pre">${TW.LOOKS.models().map(m => `<button data-k="model" data-v="${m}" class="${cur.model === m ? 'on' : ''}">${BODY[m] || m}</button>`).join('')}</div>
    ${row('top', '上衣', SW.top)}${row('pants', '褲子', SW.pants)}${row('hair', '髮色', SW.hair)}${row('skin', '膚色', SW.skin, false)}
    <div class="ft"><button class="kk-btn" data-reset="1">恢復預設</button><span class="bill">${SERVER && paid(a.b) ? '換了就存，不用金幣' : '示範大樓：重新整理會恢復'}</span></div>`;
}
function setLook(k, v) {
  const a = dressA; if (!a) return;
  const lk = { ...(a.look || {}) }; if (v == null || v === a.base[k]) delete lk[k]; else lk[k] = v;
  a.look = Object.keys(lk).length ? lk : null;
  if (a.kk) { ST.looks ||= {}; if (a.look) ST.looks[a.kk.key] = a.look; else delete ST.looks[a.kk.key]; }
  redressChar(a); renderDress(); AU.sfx('pop', 0.3);
  if (SERVER && paid(a.b)) { clearTimeout(dressT); dressT = setTimeout(async () => { const res = await api({ lookKey: a.kk.key, look: a.look }); if (!res.ok) toast(res.error || '裝扮存不起來', true); }, 500); }
}
dress.addEventListener('click', e => {
  if (e.target.closest('[data-x]')) { dress.hidden = true; dressA = null; return; }
  if (e.target.closest('[data-reset]')) { for (const k of ['model', 'top', 'pants', 'hair', 'skin']) { const lk = { ...(dressA.look || {}) }; delete lk[k]; dressA.look = Object.keys(lk).length ? lk : null; } setLook('model', null); return; }
  const t = e.target.closest('[data-k][data-v]'); if (t) setLook(t.dataset.k, t.dataset.v);
});
dress.addEventListener('input', e => { const t = e.target; if (t.type === 'color' && t.dataset.k) setLook(t.dataset.k, t.value); });

HOOK.char = a => { tagPerson(a); a._lk = JSON.stringify(a.look || null); return TW.makeCharacter(a); };
if (ST.theme !== 'esports') { ST.theme = 'esports'; if (SERVER) api({ theme: 'esports' }); } // 原版先隱藏
document.documentElement.dataset.theme = 'light';
if (on()) buildShell();
renderBar();
if (on()) applyAll();
window.__kkBootDone?.(); // 主題換好了（或不用換），拿掉一開始的讀取畫面（theme/boot.js）
setInterval(() => { if (on()) renderBar(); }, 15e3);
window.__theme = {
  place: (kind, type, dx, z, ry = 0, c) => { const b = TW.cur(), r = spacesOf(b).find(x => x.type === type); itemsOf(r).push({ kind, dx, z, ry, c }); drawDeco(b, r); },
  itemsOf: type => itemsOf(spacesOf(TW.cur()).find(x => x.type === type || kindOf(x) === type)), DEFS, DEF, spacesOf, solve, boxOf, slotOf, hold: () => hold, redraw: () => drawDeco(TW.cur()),
  meeting: () => { const b = TW.cur(); if (b) meeting(b, null, '測試會議'); }, state: () => ST, applyAll, setEdit, openPerf,
  focus: (type, build) => enterFocus(TW.cur().rooms.find(r => r.type === type || kindOf(r) === type), !!build), exitFocus, FX, relayout, duty: (key, v) => { if (v) DUTY[key] = v; else delete DUTY[key]; saveDuty(); shifts(TW.cur()); }, shifts: () => shifts(TW.cur()),
  cheer: n => TW.cur().agents.filter(a => !a.pm).slice(0, n || 3).forEach(a => a.steps.unshift(TW.doStep(a, a.room, 'cheer', 2.2, '完成！', 'desk'))),
  breakAll: () => TW.cur().agents.filter(a => !a.pm).forEach(a => { a.steps = []; HOOK.goBreak(a, '休息', 20); }),
  fits, occupancy, gridOf, freeSlots: () => freeSlots(TW.cur()), chat: () => { for (let i = 0; i < 12; i++) chatTick(TW.cur()); }, audio: AudioMod,
};
