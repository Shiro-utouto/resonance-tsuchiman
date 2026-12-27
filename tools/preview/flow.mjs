// 端末に入れた試し版の画面を動かして、ひと通りの操作を確かめる（作った値段だけを使う）。ADB=adbの場所
//   adb forward tcp:9333 localabstract:webview_devtools_remote_<試し版のpid> のあと node tools/preview/flow.mjs 画像の置き場
import { writeFileSync } from "node:fs"; import { execFileSync } from "node:child_process";
const ADB = process.env.ADB || "adb";
const out = process.argv[2], page = (await (await fetch("http://localhost:9333/json")).json())[0];
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const wait = {}, errors = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) wait[m.id]?.(m); if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
const cmd = (method, params = {}) => new Promise((r) => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const js = async (x) => { const r = await cmd("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description + "\n" + x); return r.result.result.value; };
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (n) => { if (!out) return; await nap(450); writeFileSync(`${out}/${n}.png`, execFileSync(ADB, ["exec-out", "screencap", "-p"], { maxBuffer: 3e7 })); };
const until = async (x, ms = 6000) => { for (const t = Date.now(); Date.now() - t < ms; await nap(120)) if (await js(x)) return true; return false; };
let bad = 0; const ok = (n, v) => { console.log((v ? "○ " : "× ") + n); if (!v) bad++; };
const click = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw Error('ない: '+${JSON.stringify(sel)});e.click()})()`);
const tab = (v) => click(`nav [data-v=${v}]`), text = (sel) => js(`(document.querySelector(${JSON.stringify(sel)})||{}).textContent||''`);
const load = async (kind) => { await fetch("http://localhost:8787/reset?case=" + kind); await js("localStorage.removeItem('kataribe-1')"); await cmd("Page.reload"); await nap(700); await until("document.fonts.status==='loaded'&&!!document.querySelector('#list').children.length"); await nap(700); };
// 横にはみ出したり、枠の中で切れたりしている文字を探す
const spill = () => js(`[...document.querySelectorAll('main *,nav *')].filter(e=>e.offsetParent&&e.children.length===0&&e.textContent.trim()&&(e.getBoundingClientRect().right>innerWidth+1||e.getBoundingClientRect().left<-1||e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).display!=='inline')).map(e=>e.textContent.slice(0,30)).join(' / ')`);
const flat = async (n) => { const s = await spill(); ok(`${n}：文字のはみ出しなし${s ? "（" + s + "）" : ""}`, !s); };
await cmd("Runtime.enable"); await cmd("Page.enable");

await load("full"); ok("一覧に4件出る", (await js("document.querySelectorAll('#list .leaf').length")) === 4); await flat("見張り");
await js("document.querySelector('#main').scrollTop=9999"); await shot("a1-list-bottom");
await tab("add"); await until("document.querySelectorAll('#hits button').length>5"); await flat("追加");
await click("[data-a=sd][data-v=sell]"); await js("(()=>{const q=document.querySelector('#f-q');q.value='まらかいと';q.dispatchEvent(new Event('input'))})()");
ok("ひらがなで商品を探せる", (await text("#hits button")).includes("マラカイト"));
await click("#hits button"); ok("駅が1つなら自動で決まる", await js("!document.querySelector('#s-got').hidden&&+document.querySelector('#f-t').value>0")); await flat("追加（入力後）");
await js("document.querySelector('#f-t').scrollIntoView({block:'center'})"); await shot("a2-form");
const t0 = +(await js("document.querySelector('#f-t').value")); await click("[data-a=nud][data-v='1']"); ok("＋で目標が上がる", +(await js("document.querySelector('#f-t').value")) > t0);
await js("(()=>{const e=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});document.querySelector('#f-t').dispatchEvent(e)})()"); ok("Enterでは追加されない", await js("!document.querySelector('#v-add').hidden"));
await click("#save"); await nap(500); ok("見張りに加わる", (await js("document.querySelectorAll('#list .leaf').length")) === 5 && (await text("#toast")).includes("見張りに加えた")); await js("document.querySelector('#main').scrollTop=0");
// 駅が2つ以上ある商品
await tab("add"); await click("[data-a=sd][data-v=buy]");
const idx = await js("[...document.querySelectorAll('#hits button')].findIndex(b=>b.querySelector('small').textContent.includes('、'))");
if (idx >= 0) { await js(`document.querySelectorAll('#hits button')[${idx}].click()`); ok("駅を画面の中で選べる", (await js("document.querySelectorAll('#s-list button').length")) >= 2); await flat("駅の一覧"); await js("document.querySelector('#s-list').scrollIntoView({block:'center'})"); await shot("a3-stations"); await click("#s-list button"); ok("選ぶと目標が入る", await js("!document.querySelector('#s-got').hidden&&+document.querySelector('#f-t').value>0&&!document.querySelector('#save').disabled")); await click("[data-a=resta]"); ok("駅を選び直せる", await js("!document.querySelector('#s-list').hidden&&document.querySelector('#save').disabled")); }
else ok("駅が2つ以上の商品が見つかる", false);
await tab("list"); await click("#list .leaf"); await until("!document.querySelector('#more').hidden"); ok("押すと直す画面になる", (await text("#ttl")) === "見張りを直す"); await flat("直す"); await js("document.querySelector('#main').scrollTop=9999"); await shot("a4-edit");
await click("[data-a=rest]"); await nap(400); ok("休ませられる", (await text("#list")).includes("休み中"));
const before = await js("document.querySelectorAll('#list .leaf').length"); await click("#list .leaf"); await click("[data-a=del]"); await nap(400); ok("消せる", (await js("document.querySelectorAll('#list .leaf').length")) === before - 1); await shot("a5-toast"); await click("[data-a=undo]"); await nap(400); ok("元に戻せる", (await js("document.querySelectorAll('#list .leaf').length")) === before);
await tab("log"); await flat("お知らせ"); await click("[data-a=test]"); ok("試しの通知を頼める", await until("document.querySelector('#toast').textContent.includes('まもなく届く')"));
await tab("set"); await flat("設定"); await click("#q"); ok("静かな時間を切れる", await js("document.querySelector('#qt').hidden&&!JSON.parse(Native.settings()).quiet")); await click("#q"); await click("[data-v=glass]"); ok("音を選べる", await js("JSON.parse(Native.settings()).snd==='glass'")); await click("#snd [data-v=bell]"); await js("document.querySelector('#main').scrollTop=9999"); await shot("a6-set-bottom");
ok("端末の「戻る」で一覧へ", (await js("goBack()")) === true && (await js("!document.querySelector('#v-list').hidden")) && (await js("goBack()")) === false);
await load("empty"); await flat("空"); await shot("a7-empty");
await load("many"); ok("50件でも出る", (await js("document.querySelectorAll('#list .leaf').length")) === 50); await flat("50件");
const fps = await js("new Promise(r=>{const m=document.querySelector('#main');let n=0,t=performance.now(),w=0,l=t;const f=x=>{n++;w=Math.max(w,x-l);l=x;m.scrollTop+=24;x-t<2500?requestAnimationFrame(f):r([Math.round(n/(x-t)*1000),Math.round(w)])};requestAnimationFrame(f)})"); console.log(`　50件を送る速さ：毎秒${fps[0]}コマ、いちばん長い間 ${fps[1]}ms`);
await fetch("http://localhost:8787/reset?case=down"); await click("[data-a=again]"); ok("つながらないと知らせる", await until("!document.querySelector('#err').hidden")); await js("document.querySelector('#main').scrollTop=0"); await shot("a8-down");
await load("full"); ok(`画面の誤りなし ${errors.join(" | ").slice(0, 300)}`, !errors.length);
console.log(bad ? `× ${bad}件` : "すべて○"); ws.close(); process.exit(bad ? 1 : 0);
