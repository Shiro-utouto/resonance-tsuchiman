// 端末に入れた試し版の画面を動かして、ひと通りの操作を確かめる（作った値段だけを使う）。ADB=adbの場所
//   adb forward tcp:9333 localabstract:webview_devtools_remote_<試し版のpid> のあと node tools/preview/flow.mjs 画像の置き場
import { writeFileSync } from "node:fs"; import { execFileSync } from "node:child_process";
const ADB = process.env.ADB || "adb";
const out = process.argv[2], page = (await (await fetch("http://localhost:9333/json")).json()).find((p) => p.type === "page" && /localhost:8787|android_asset/.test(p.url));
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
ok("同じ名前の商品は1行だけ", (await js("document.querySelectorAll('#hits button').length")) === 1); await shot("a2-search");
await click("#hits button"); ok("駅は次の欄で選ぶ", (await js("document.querySelectorAll('#s-list button').length")) >= 2 && await js("document.querySelector('#save').disabled")); await js("document.querySelector('#s-list').scrollIntoView({block:'center'})"); await shot("a2-station");
await click("#s-list button"); ok("駅を選ぶと目標が入る", await js("!document.querySelector('#s-got').hidden&&+document.querySelector('#f-t').value>0")); await flat("追加（入力後）");
await js("document.querySelector('#f-t').scrollIntoView({block:'center'})"); await shot("a2-form");
const t0 = +(await js("document.querySelector('#f-t').value")); await click("[data-a=nud][data-v='1']"); ok("＋で目標が上がる", +(await js("document.querySelector('#f-t').value")) > t0);
await js("(()=>{const e=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});document.querySelector('#f-t').dispatchEvent(e)})()"); ok("Enterでは追加されない", await js("!document.querySelector('#v-add').hidden"));
await click("#save"); await nap(500); ok("見張りに加わる", (await js("document.querySelectorAll('#list .leaf').length")) === 5 && (await text("#toast")).includes("見張りに加えた")); await js("document.querySelector('#main').scrollTop=0");
// 見張り役に届いた見張りの番号が、選んだ名前と駅に合っているか
const NM = await (await fetch("http://localhost:8787/names.json")).json(), state = async () => { await nap(400); return (await (await fetch("http://localhost:8787/state")).json()).watches; };
const good = (w, m) => !!w && NM.items[w.i] === m && !!w.p;
ok("選んだ名前と駅から、正しい番号が決まる", good((await state()).slice(-1)[0], "マラカイト"));
const seek = async (sd, m) => { await tab("add"); await js("(()=>{const b=document.querySelector('#chosen button');if(!document.querySelector('#chosen').hidden)b.click()})()"); await click(`[data-a=sd][data-v=${sd}]`); if (m) await js(`(()=>{const q=document.querySelector('#f-q');q.value=${JSON.stringify(m)};q.dispatchEvent(new Event('input'))})()`); };
const names = () => js("[...document.querySelectorAll('#hits button')].map(b=>b.dataset.v)"), pressed = () => js("document.querySelector('#sg-sd [aria-pressed=true]').dataset.v");
await seek("buy"); { const a = await names(); ok("一覧に同じ名前が並ばない", a.length > 5 && new Set(a).size === a.length); }
ok("候補の行は商品名だけ", await js("[...document.querySelectorAll('#hits button')].every(b=>b.textContent===b.dataset.v)"));
const buy = (await (await fetch("http://localhost:8787/prices")).json()).prices.buy, count = (m) => Object.values(buy).flatMap((o) => Object.keys(o)).filter((i) => NM.items[i] === m).length;
const one = (await names()).findIndex((m) => count(m) === 1), one1 = (await names())[one];
await js(`document.querySelectorAll('#hits button')[${one}].click()`); ok("駅が1つなら自動で決まる", await js("!document.querySelector('#s-got').hidden&&!document.querySelector('#save').disabled")); await click("#save"); ok("自動で決まった番号も正しい", good((await state()).slice(-1)[0], one1));
await seek("buy"); const two = (await names()).findIndex((m) => count(m) > 1);
await js(`document.querySelectorAll('#hits button')[${two}].click()`); await flat("駅の一覧"); await shot("a3-stations"); await click("#s-list button"); await click("[data-a=resta]"); ok("駅を選び直せる", await js("!document.querySelector('#s-list').hidden&&document.querySelector('#save').disabled"));
// 同じ駅に、同じ名前で番号の違う品
await seek("sell", "ゲーム機"); await click("#hits button"); { const t = await js("[...document.querySelectorAll('#s-list button')].filter(b=>b.textContent.includes('番号')).map(b=>[b.dataset.v,b.querySelector('span').firstChild.textContent])");
  ok("同じ駅の同名の品は番号で見分けられる", t.length === 2 && t[0][1] !== t[1][1]); await js("document.querySelector('#s-list').scrollIntoView({block:'center'})"); await shot("a3-twin");
  await click(`#s-list [data-v="${t[1][0]}"]`); ok("選んだあとも番号が見える", (await text("#s-got b")).includes(t[1][0].slice(-4))); await click("#save"); const w = (await state()).slice(-1)[0]; ok("選んだほうの番号が入る", w.s + "," + w.i === t[1][0] && good(w, "ゲーム機")); }
// すでにある見張りの駅を変える。売る→買う→売ると切り替えても、名前と番号が食い違わない
{ const k = (await state()).find((w) => NM.items[w.i] === "マラカイト"); const open = async () => { await tab("list"); await click(`#list [data-v="${k.id}"]`); await nap(500); };
  await open(); ok("直す画面に商品と駅が入っている", (await text("#chosen b")) === "マラカイト" && (await text("#s-got b")).includes(NM.stations[k.s]));
  await click("[data-a=resta]"); await js("[...document.querySelectorAll('#s-list button')].pop().click()"); await click("#save"); let v = (await state()).find((w) => w.id === k.id); ok("駅を変えると番号も合わせて変わる", v.s !== k.s && v.i !== k.i && good(v, "マラカイト"));
  let done = 0, wrong = 0; for (const w0 of await state()) { await tab("list"); await click(`#list [data-v="${w0.id}"]`); await nap(250); const m = NM.items[w0.i], sd = w0.sd === "buy" ? "sell" : "buy"; await click(`[data-a=sd][data-v=${sd}]`);
    if ((await text("#chosen b")) !== m) continue; if (await js("document.querySelector('#s-got').hidden")) await click("#s-list button"); if (await js("document.querySelector('#save').disabled")) continue;
    await click("#save"); const v = (await state()).find((w) => w.id === w0.id); done++; if (v.sd !== sd || !good(v, m)) wrong++; }
  ok(`買う・売るを切り替えて保存しても番号が合う（${done}件）`, done > 0 && !wrong); }
// パーセントの目標
await load("full"); ok("一覧にパーセントが出る", (await js("document.querySelectorAll('#list .now .pc').length")) === 4);
await seek("sell", "マラカイト"); await click("#hits button"); ok("駅の一覧にもパーセントが出る", await js("[...document.querySelectorAll('#s-list button')].every(b=>/%$/.test(b.textContent))")); await flat("駅の一覧（パーセント）");
await click("#s-list button"); const yen = await js("document.querySelector('#f-t').value"); await click("[data-a=unit][data-v=pct]");
{ const q = +(await text("#s-got .pc")).replace("%", ""), t = +(await js("document.querySelector('#f-t').value")); ok("パーセントに切り替えると、いまの10%上が入る", q > 0 && t === q + 10 && (await text("#vow")).includes(t + "% 以上"));
  await click("[data-a=nud][data-v='1']"); ok("＋で1%上がる", +(await js("document.querySelector('#f-t').value")) === t + 1); await flat("追加（パーセント）");
  await click("[data-a=unit][data-v='']"); ok("値段に戻すと値段の目標に戻る", (await js("document.querySelector('#f-t').value")) === yen); await click("[data-a=unit][data-v=pct]"); await click("#save");
  const w = (await state()).slice(-1)[0]; ok("パーセントの見張りとして届く", w.u === "pct" && w.t === t && w.p[2] === q); ok("一覧にあと何%かが出る", (await text(`#list [data-v="${w.id}"] .aim`)).includes("あと 10%")); await flat("見張り（パーセント）");
  await click(`#list [data-v="${w.id}"]`); ok("直す画面でもパーセントのまま", (await js("document.querySelector('#sg-u [aria-pressed=true]').dataset.v")) === "pct" && (await js("document.querySelector('#f-t').value")) === String(t)); await click("[data-a=unit][data-v='']"); await click("#save"); { const v = (await state()).find((x) => x.id === w.id); ok("値段の見張りに変えられる", !v.u && v.t === +yen); }
  for (const x of (await state()).filter((x) => x.id !== w.id)) { await tab("list"); await click(`#list [data-v="${x.id}"]`); await click("[data-a=del]"); await nap(150); }
  await tab("list"); await click("#list .leaf"); await click("[data-a=unit][data-v=pct]"); await click("#save"); await nap(400); await tab("log"); await click("[data-a=test]"); await nap(500); const a = JSON.parse((await (await fetch("http://localhost:8787/state")).json()).asked); ok("パーセントの見本と同じ中身で頼む", a.u === "pct" && (await text("#sample strong")) === `マラカイトが ${a.q}%` && (await text("#sample")).includes(`売る値段 ${a.v.toLocaleString("ja-JP")}／目標 ${a.t}%`)); }
await seek("sell", "ゲーム機"); await click("#hits button"); await js("[...document.querySelectorAll('#s-list button')].find(b=>b.textContent.includes('番号')).click()"); await click("[data-a=unit][data-v=pct]"); await js("(()=>{const q=document.querySelector('#f-t');q.value='120';q.dispatchEvent(new Event('input'))})()"); ok("パーセントの分からない品は、パーセントでは加えられない", (await js("document.querySelector('#save').disabled")) && (await text("#warn")).includes("パーセントが分からない"));
await load("full");
await tab("list"); await click("#list .leaf"); await until("!document.querySelector('#more').hidden"); ok("押すと直す画面になる", (await text("#ttl")) === "見張りを直す"); await flat("直す"); await js("document.querySelector('#main').scrollTop=9999"); await shot("a4-edit");
await click("[data-a=rest]"); await nap(400); ok("休ませられる", (await text("#list")).includes("休み中"));
const before = await js("document.querySelectorAll('#list .leaf').length"); await click("#list .leaf"); await click("[data-a=del]"); await nap(400); ok("消せる", (await js("document.querySelectorAll('#list .leaf').length")) === before - 1); await shot("a5-toast"); await click("[data-a=undo]"); await nap(400); ok("元に戻せる", (await js("document.querySelectorAll('#list .leaf').length")) === before);
await tab("log"); await flat("お知らせ"); await click("[data-a=test]"); ok("試しの通知を頼める", await until("document.querySelector('#toast').textContent.includes('まもなく届く')"));
{ const a = JSON.parse((await (await fetch("http://localhost:8787/state")).json()).asked), s = await text("#sample strong"); ok("見本と同じ中身で頼む", s === `${NM.items[a.i]}が ${a.v.toLocaleString("ja-JP")}` && (await text("#sample")).includes(`目標 ${a.t.toLocaleString("ja-JP")}`)); }
await tab("set"); await flat("設定"); await click("#q"); ok("静かな時間を切れる", await js("document.querySelector('#qt').hidden&&!JSON.parse(Native.settings()).quiet")); await click("#q"); await click("[data-v=glass]"); ok("音を選べる", await js("JSON.parse(Native.settings()).snd==='glass'")); await click("#snd [data-v=bell]"); await js("document.querySelector('#main').scrollTop=9999"); await shot("a6-set-bottom");
ok("端末の「戻る」で一覧へ", (await js("goBack()")) === true && (await js("!document.querySelector('#v-list').hidden")) && (await js("goBack()")) === false);
await load("empty"); await flat("空"); await shot("a7-empty");
await load("many"); ok("50件でも出る", (await js("document.querySelectorAll('#list .leaf').length")) === 50); await flat("50件");
const fps = await js("new Promise(r=>{const m=document.querySelector('#main');let n=0,t=performance.now(),w=0,l=t;const f=x=>{n++;w=Math.max(w,x-l);l=x;m.scrollTop+=24;x-t<2500?requestAnimationFrame(f):r([Math.round(n/(x-t)*1000),Math.round(w)])};requestAnimationFrame(f)})"); console.log(`　50件を送る速さ：毎秒${fps[0]}コマ、いちばん長い間 ${fps[1]}ms`);
await fetch("http://localhost:8787/reset?case=down"); await click("[data-a=again]"); ok("つながらないと知らせる", await until("!document.querySelector('#err').hidden")); await js("document.querySelector('#main').scrollTop=0"); await shot("a8-down");
await load("full"); ok(`画面の誤りなし ${errors.join(" | ").slice(0, 300)}`, !errors.length);
console.log(bad ? `× ${bad}件` : "すべて○"); ws.close(); process.exit(bad ? 1 : 0);
