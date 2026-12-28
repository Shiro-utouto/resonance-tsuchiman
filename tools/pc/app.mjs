// アプリを本当に起動し、試し版の見張り役につないで確かめる： node tools/pc/app.mjs 置き場
// 鍵は毎回その場で作る試験用。設定の置き場も別にするので、ふだん使う設定には触らない
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const OUT = process.argv[2], DATA = OUT + "/app-data", KEY = randomBytes(32).toString("hex"), PORT = 8795, BASE = `http://127.0.0.1:${PORT}`, UI = 9395, IN = 9396, nap = (ms) => new Promise((r) => setTimeout(r, ms));
const exe = createRequire(new URL("../../pc/package.json", import.meta.url))("electron"); rmSync(DATA, { recursive: true, force: true }); mkdirSync(DATA, { recursive: true });
const srv = spawn(process.execPath, ["tools/pc/server.mjs"], { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, PORT, KEY, NOBUILD: "1" } }), H = { authorization: "Bearer " + KEY };
let bad = 0, log = "", app; const ok = (t, v, more = "") => { if (!v) bad++; console.log(v ? "OK  " : "だめ", t, more); };
const launch = (...a) => { const p = spawn(exe, ["pc", `--remote-debugging-port=${UI}`, `--inspect=${IN}`, ...a], { env: { ...process.env, RESO_DATA: DATA }, stdio: ["ignore", "pipe", "pipe"] }); p.stdout.on("data", (d) => (log += d)); p.stderr.on("data", (d) => (log += d)); p.on("exit", () => { p.gone = true; }); return p; };
const until = async (f, ms = 12000) => { const t = Date.now(); for (;;) { let v; try { v = await f(); } catch { /* まだ */ } if (v) return v; if (Date.now() - t > ms) return null; await nap(150); } };
async function wire(url) { const ws = new WebSocket(url); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }); let id = 0; const wt = {}; ws.onmessage = (e) => { const m = JSON.parse(e.data); wt[m.id]?.(m.result ?? m.error); }; const c = (m, p = {}) => new Promise((r) => { wt[++id] = r; ws.send(JSON.stringify({ id, method: m, params: p })); }); return { c, close: () => ws.close(), js: async (x) => { const r = await c("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description); return r.result?.value; } }; }
const pages = async () => (await (await fetch(`http://127.0.0.1:${UI}/json`)).json()).filter((p) => p.type === "page"), page = async (k) => { const p = await until(async () => (await pages()).find((x) => x.url.includes(k))); return p && wire(p.webSocketDebuggerUrl); };
const core = async () => wire((await until(async () => (await (await fetch(`http://127.0.0.1:${IN}/json`)).json())[0])).webSocketDebuggerUrl);
const shot = async (w, n) => writeFileSync(`${OUT}/${n}.png`, Buffer.from((await w.c("Page.captureScreenshot", { format: "png" })).data, "base64"));
const fill = (u, k) => `(()=>{su.value=${JSON.stringify(u)};sk.value=${JSON.stringify(k)};document.querySelector("#setup .main").click()})()`;
try {
  await until(async () => (await fetch(BASE + "/", {})).ok);
  app = launch(); let m = await core(), w = await page("index.html");
  ok("最初はつなぎ先を聞く", await until(() => w.js("!document.getElementById('setup').hidden"))); await nap(600); await shot(w, "app-setup"); ok("つなぐ前は小窓を出さない", !(await m.js("!!__pc.small")));
  await w.js(fill(BASE, "0".repeat(64))); ok("違う鍵は断る", /鍵が合わない/.test(await until(() => w.js("document.querySelector('#setup .err').textContent")))); ok("断った鍵は残さない", !readdirSync(DATA).includes("link.bin"));
  await w.js(fill("http://watch.example.test", KEY)); ok("https でない住所は断る", /https/.test(await until(() => w.js("document.querySelector('#setup .err').textContent"))));
  await w.js(fill(BASE, KEY)); ok("つながって一覧が出る", await until(() => w.js("document.getElementById('setup').hidden&&document.querySelectorAll('.row').length===6"))); await nap(900); await shot(w, "app-main");
  const all = readdirSync(DATA, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => { try { return readFileSync(`${f.parentPath}/${f.name}`, "latin1"); } catch { return ""; } }).join("\n");
  ok("鍵がそのままの形で残っていない", readdirSync(DATA).includes("link.bin") && !all.includes(KEY)); ok("画面から鍵を読めない", !(await w.js("JSON.stringify([Object.keys(pc),__t.state()])")).includes(KEY)); ok("画面からNodeを使えない", await w.js("typeof require==='undefined'&&typeof process==='undefined'"));
  let s = await page("widget.html"); ok("小窓が出る", s && (await until(() => m.js("__pc.small.isVisible()")))); await nap(500); await shot(s, "app-widget");
  ok("小窓は340×136、いつも手前、操作を奪わない", await m.js("(()=>{const w=__pc.small,b=w.getContentBounds();return b.width===340&&b.height===136&&w.isAlwaysOnTop()&&!w.isFocusable()&&!w.isFocused()})()"), JSON.stringify(await m.js("__pc.small.getBounds()")));
  ok("過去の分は知らせない", (await m.js("__pc.shown.length+__pc.alive.size")) === 0);
  // 届いていない見張りを、もう届いている目標に変える → 次の確認で1回だけ知らせる
  const d = await (await fetch(BASE + "/pc?after=0", { headers: H })).json(), x = d.watches.find((v) => v.on && !v.u && v.p && v.p[0] < v.t), { p, hit, ev, ...y } = x;
  await fetch(BASE + "/watch", { method: "PUT", headers: H, body: JSON.stringify({ ...y, t: Math.floor(p[0] * 0.5) }) }); await fetch(BASE + "/next", { headers: H }); await m.js("__pc.feed.poll()"); await m.js("__pc.feed.poll()");
  ok("届くとWindowsの通知を1回出す", (await m.js("__pc.alive.size")) === 1 && (await until(() => m.js("__pc.shown.length===1"), 5000)), JSON.stringify(await m.js("__pc.shown")));
  await m.js("__pc.main.close()"); await nap(800); ok("画面を閉じても小窓と見張りは続く", !app.gone && (await m.js("!__pc.main&&__pc.small.isVisible()")));
  await m.js("[...__pc.alive][0].emit('click')"); w = await page("index.html"); ok("通知を押すと地図でその商品が開く", await until(async () => w.js("!document.getElementById('p-map').hidden&&document.querySelector('.gd h2')?.textContent===" + JSON.stringify((await m.js("__pc.shown[0]")).replace("が届いた", "")))), await w.js("document.querySelector('.gd h2')?.textContent"));
  await s.js("document.getElementById('top').click()"); ok("小窓を押しても画面が開いたまま", await m.js("!!__pc.main"));
  await m.js("__pc.small.setPosition(200,150)"); await nap(500); await m.js("__pc.hide(3600)"); ok("小窓を隠せる", !(await m.js("!!__pc.small"))); await m.js("__pc.hide(0)"); await nap(500); ok("戻すと同じ場所に出る", (await m.js("__pc.small.getPosition().join()")) === "200,150", await m.js("__pc.small.getPosition().join()"));
  await w.js("pc.saveSet({widget:false})"); await nap(300); ok("設定で小窓を消せる", !(await m.js("!!__pc.small"))); await w.js("pc.saveSet({widget:true,off:['83000006']})"); await nap(300);
  await m.js("__pc.main.close()"); await nap(500); const two = spawn(exe, ["pc"], { env: { ...process.env, RESO_DATA: DATA }, stdio: "ignore" }); two.on("exit", () => { two.gone = true; }); ok("二重に起動せず、前のものが開く", (await until(() => two.gone)) && (await until(() => m.js("!!__pc.main")))); console.log("    メモリ（小窓と画面）", await m.js("Math.round(process.getBuiltinModule('module').createRequire(process.cwd()+'/x.js')('electron').app.getAppMetrics().reduce((a,b)=>a+b.memory.privateBytes,0)/1024)+'MB '+process.getBuiltinModule('module').createRequire(process.cwd()+'/x.js')('electron').app.getAppMetrics().map(p=>(p.name||p.type)+' '+Math.round(p.memory.privateBytes/1024)).join('、')"));
  await m.js("__pc.main.close()"); await nap(3000); console.log("    メモリ（小窓だけ）", await m.js("Math.round(process.getBuiltinModule('module').createRequire(process.cwd()+'/x.js')('electron').app.getAppMetrics().reduce((a,b)=>a+b.memory.privateBytes,0)/1024)+'MB '+process.getBuiltinModule('module').createRequire(process.cwd()+'/x.js')('electron').app.getAppMetrics().map(p=>(p.name||p.type)+' '+Math.round(p.memory.privateBytes/1024)).join('、')"));
  await m.js("setTimeout(()=>__pc.quit(),400);1"); m.close(); ok("終了できる", await until(() => app.gone));
  // 留守の間に2件届く → 起動時に1つにまとめて知らせる
  for (const v of (await (await fetch(BASE + "/pc?after=0", { headers: H })).json()).watches.filter((v) => v.p && v.sd === "sell").slice(-2)) { const { p, hit, ev, ...o } = v; await fetch(BASE + "/watch", { method: "PUT", headers: H, body: JSON.stringify({ ...o, id: o.id + 500, u: undefined, on: 1, t: 1 }) }); } await fetch(BASE + "/next", { headers: H });
  app = launch("--boot"); m = await core(); s = await page("widget.html"); await nap(1500); ok("パソコンと一緒に始めた時は、小窓だけ出る", s && !(await m.js("!!__pc.main"))); ok("つなぎ先、場所、設定を覚えている", (await m.js("__pc.small.getPosition().join()")) === "200,150" && (await m.js("__pc.feed.s.link")) === "ok");
  ok("留守の間の分は1つにまとめる", (await until(() => m.js("__pc.shown.some(t=>/^留守の間に2件/.test(t))"), 5000)), JSON.stringify(await m.js("__pc.shown")));
  console.log("    メモリ（小窓だけで始めた時）", await m.js("Math.round(process.getBuiltinModule('module').createRequire(process.cwd()+'/x.js')('electron').app.getAppMetrics().reduce((a,b)=>a+b.memory.privateBytes,0)/1024)+'MB '+process.getBuiltinModule('module').createRequire(process.cwd()+'/x.js')('electron').app.getAppMetrics().map(p=>(p.name||p.type)+' '+Math.round(p.memory.privateBytes/1024)).join('、')"));
  await fetch(BASE + "/mode?case=down", { headers: H }); await m.js("__pc.feed.poll()"); await nap(400); ok("つながらない時、小窓に出る", /つながらない/.test(await s.js("document.body.innerText")));
  await m.js("setTimeout(()=>__pc.quit(),400);1"); m.close(); await until(() => app.gone);
} catch (e) { bad++; console.log("止まった", e?.stack ?? e); } finally { if (app && !app.gone) app.kill(); srv.kill(); }
const odd = log.split(/\r?\n/).filter((l) => l && !/DevTools listening|Debugger (listening|attached|ending)|inspector|Waiting for|For help/.test(l)); ok("裏側の間違いなし", !odd.length, odd.slice(0, 6).join("\n")); console.log(bad ? `だめ ${bad}件` : "すべて合格"); process.exit(bad ? 1 : 0);
