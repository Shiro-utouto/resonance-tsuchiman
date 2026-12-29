// アプリを2台、別々の置き場で同時に動かす。番号でつなぎ、設定が混ざらず、「このPCでは知らせない」がそのPCだけに効くことを、本物のマウスと同じ道で押して確かめる
//   node pc/build.mjs のあとに node tools/pc/pair.mjs 置き場 join（番号でつなぐ、開き直す、外す）と set（設定、このPCでは知らせない、巻く）。窓が多いと絵を描く所で詰まるので、1つずつ流す。鍵は毎回その場で作る試験用。通知が本当に数回出る
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { hostname } from "node:os";
const WHAT = process.argv[3] || "join", OUT = `${process.argv[2]}/${WHAT}`, SET = WHAT === "set", T0 = Date.now(), KEY = randomBytes(32).toString("hex"), PORT = SET ? 8797 : 8796, BASE = `http://127.0.0.1:${PORT}`, nap = (ms) => new Promise((r) => setTimeout(r, ms));
const exe = createRequire(new URL("../../pc/package.json", import.meta.url))("electron"), srv = spawn(process.execPath, ["tools/pc/server.mjs"], { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, PORT, KEY, NOBUILD: "1" } });
let bad = 0, log = ""; const ok = (t, v, more = "") => { if (!v) bad++; console.log(v ? "OK  " : "だめ", `${((Date.now() - T0) / 1000).toFixed(1)}s`, t, v ? "" : more); };
const until = async (f, ms = 10000) => { const t = Date.now(); for (;;) { let v; try { v = await f(); } catch { /* まだ */ } if (v) return v; if (Date.now() - t > ms) return null; await nap(100); } };
async function wire(url) { const ws = new WebSocket(url); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }); let id = 0; const wt = {}; ws.onmessage = (e) => { const m = JSON.parse(e.data); wt[m.id]?.(m.result ?? m.error); }; const c = (m, p = {}) => new Promise((r) => { wt[++id] = r; ws.send(JSON.stringify({ id, method: m, params: p })); }); return { c, close: () => ws.close(), js: async (x) => { const r = await c("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description + " ← " + x.slice(0, 90)); return r.result?.value; } }; }
const json = async (u) => (await fetch(u)).json(), peek = () => json(BASE + "/peek");
class Pc {
  constructor(name, ui, env = {}) { Object.assign(this, { name, ui, env, data: `${OUT}/${name}` }); rmSync(this.data, { recursive: true, force: true }); mkdirSync(this.data, { recursive: true }); }
  async start() {
    this.ui += 2;          // 終わった直後は前の口がまだ閉じていないことがあるので、毎回ちがう口を使う
    const p = this.app = spawn(exe, ["pc", `--remote-debugging-port=${this.ui}`, `--inspect=${this.ui + 1}`, "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-features=CalculateNativeWinOcclusion"]      /* 2台の窓が重なっても、隠れた方を休ませない */, { env: { ...process.env, RESO_DATA: this.data, ...this.env }, stdio: ["ignore", "pipe", "pipe"] });
    for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (log += d)); p.on("exit", () => { p.gone = true; });
    this.m = await wire((await until(async () => (await json(`http://127.0.0.1:${this.ui + 1}/json`))[0])).webSocketDebuggerUrl); this.w = await this.page("index.html");
    await until(() => this.w.js("!!window.__t&&document.fonts.ready.then(()=>1)"));
  }
  async page(k) { return wire((await until(async () => (await json(`http://127.0.0.1:${this.ui}/json`)).find((x) => x.type === "page" && x.url.includes(k)))).webSocketDebuggerUrl); }
  async at(q) { return until(() => this.w.js(`(()=>{const e=document.querySelector(${JSON.stringify(q)});if(!e||e.disabled)return null;e.scrollIntoView({block:"nearest"});const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,h=document.elementFromPoint(x,y);return h&&(e.contains(h)||h.contains(e))?[x,y]:null})()`), 4000); }
  async mouse(type, x, y, more = {}) { return this.w.c("Input.dispatchMouseEvent", { type, x, y, ...more }); }
  async tap(q) { const p = await this.at(q); if (!p) throw Error(`${this.name}: 押せない ${q}`); await this.mouse("mouseMoved", ...p); for (const t of ["mousePressed", "mouseReleased"]) await this.mouse(t, ...p, { button: "left", clickCount: 1 }); await nap(120); }
  async type(q, t) { await this.tap(q); await this.w.js(`document.querySelector(${JSON.stringify(q)}).select()`); await this.w.c("Input.insertText", { text: t }); }
  text(q) { return this.w.js(`document.querySelector(${JSON.stringify(q)})?.innerText??""`); }
  has(q, re, ms = 10000) { return until(async () => re.test(await this.text(q)), ms); }
  poll() { return this.m.js("__pc.feed.poll()"); } shown() { return this.m.js("__pc.shown.slice()"); }
  set() { return JSON.parse(readFileSync(this.data + "/state.json", "utf8")).set ?? {}; }
  async lit() { this.s ??= await this.page("widget.html"); return this.s.js("document.getElementById('w').className.includes('lit')"); }
  async shot(n, w = this.w) { writeFileSync(`${OUT}/${n}.png`, Buffer.from((await w.c("Page.captureScreenshot", { format: "png" })).data, "base64")); }
  async stop() { const ids = await this.m.js("process.getBuiltinModule('module').createRequire(process.cwd()+'/x.js')('electron').app.getAppMetrics().map(p=>p.pid)"); await this.m.js("setTimeout(()=>__pc.quit(),200);1"); this.m.close(); await until(() => this.app.gone); this.s = null; await until(() => ids.every((id) => { try { process.kill(id, 0); return false; } catch { return true; } })); await nap(300); }      // 裏側の線を切らないと終われない。 手伝いのプロセスが置き場を放すまで待つ
}
const A = new Pc("a", SET ? 9430 : 9410), B = new Pc("b", SET ? 9440 : 9420, { RESO_HOME: BASE });
const codeOf = async () => { await A.tap('[data-tab="set"]'); await A.tap('[data-act="newPc"]'); await until(async () => /^\d{3} \d{3}$/.test(await A.text(".code b"))); return A.text(".code b"); };
const put = async (id, f) => { const x = (await (await fetch(BASE + "/pc?after=0", { headers: { authorization: "Bearer " + KEY } })).json()).watches.find((v) => v.id === id), { p, hit, ev, ...y } = x; await fetch(BASE + "/watch", { method: "PUT", headers: { authorization: "Bearer " + KEY }, body: JSON.stringify({ ...y, t: Math.floor(p[0] * f), u: undefined }) }); };
try {
  await until(async () => (await fetch(BASE + "/")).ok); await fetch(BASE + "/reset?case=wait"); await Promise.all([A.start(), B.start()]);
  // 1台めは、いまのPCと同じく PC_KEY でつなぐ
  await A.tap("#setup .way"); await A.type("#su", BASE); await A.type("#sk", KEY); await A.tap("#setup .main"); ok("いまのPCの鍵で、これまで通りつながる", await until(() => A.w.js("document.querySelectorAll('.row').length>3")));
  await until(() => B.w.js("!!document.querySelector('#sn')")); ok("2台めは番号だけを聞く", await B.w.js("!document.querySelector('#su,#sk')")); await B.shot("setup-code");
  // 番号
  const code = await codeOf(); ok("番号と残り時間が出る", /^あと \d+:\d\d$/.test(await A.text("#pl")), await A.text("#pl")); await A.w.js("document.querySelector('.code').scrollIntoView({block:'center'})"); await A.shot("set-code");
  await B.type("#sn", "12"); await B.tap("#setup .main"); ok("けたが足りないと断る", await B.has("#setup .err", /6けた/));
  await B.type("#sn", code === "111 111" ? "222222" : "111111"); await B.tap("#setup .main"); ok("違う番号は断る", await B.has("#setup .err", /番号が違う/)); ok("断られたら鍵を残さない", !readdirSync(B.data).some((f) => f.startsWith("link")));
  await B.type("#sn", code.replace(/\d/g, (d) => String.fromCharCode(d.charCodeAt(0) + 0xfee0))); await B.tap("#setup .main"); ok("番号だけでつながり、同じ一覧が出る（全角でもよい）", await until(async () => (await B.w.js("document.querySelectorAll('.row').length")) === (await A.w.js("document.querySelectorAll('.row').length"))));
  ok("足した側に出る", await A.has("#p-set", new RegExp(hostname().replace(/[^\w-]/g, "."), "i")) && await until(async () => !(await A.text(".code"))));
  const seen = await peek(), own = seen.came.find((k) => k !== KEY), mark = createHash("sha256").update(own ?? "").digest("hex"), files = (d) => readdirSync(d, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => { try { return readFileSync(`${f.parentPath}/${f.name}`, "latin1"); } catch { return ""; } }).join("\n");
  ok("2台めは自分の鍵を使う", /^[0-9a-f]{64}$/.test(own ?? "") && seen.came.length === 2); ok("見張り役に残るのは指紋だけ", JSON.stringify(seen.kept).includes(mark) && !JSON.stringify(seen.kept).includes(own)); ok("PCの中でも、鍵は読める形で残らない", !files(B.data).includes(own) && readdirSync(B.data).includes("link.bin") && !readdirSync(B.data).includes("link.wait"));
  ok("使った番号は、もう通らない", (await fetch(BASE + "/pair", { method: "POST", body: JSON.stringify({ code: code.replace(" ", ""), mark: "b".repeat(64) }) })).status === 403);
  if (SET) {
  await B.tap('[data-tab="set"]'); for (const k of ["notif", "pick", "boot"]) await A.tap(`[data-set="${k}"]`); await A.tap('.chips [data-s="83000006"]'); await nap(200);
  const b0 = B.set(); ok("1台めの設定は、2台めに移らない", !A.set().notif && A.set().pick && A.set().boot && A.set().off.join() === "83000006" && b0.notif && !b0.pick && !b0.boot && !b0.off.length, JSON.stringify([A.set(), b0]));
  await B.tap('[data-set="widget"]'); await B.tap('.chips [data-s="83000001"]'); await nap(200); ok("2台めの設定は、1台めに移らない", !B.set().widget && B.set().off.join() === "83000001" && A.set().widget && A.set().off.join() === "83000006"); ok("画面も別々", (await B.w.js("document.querySelector('[data-set=notif]').checked&&!document.querySelector('[data-set=widget]').checked")) && (await A.w.js("!document.querySelector('[data-set=notif]').checked&&document.querySelector('[data-set=widget]').checked")));
  ok("設定は見張り役へ送らない", !/"(off|mute|pick|notif)"/.test(JSON.stringify((await peek()).kept))); await B.tap('[data-set="widget"]'); await A.tap('[data-set="notif"]'); await A.tap('[data-set="pick"]'); await A.tap('.chips [data-s="83000006"]'); await B.tap('.chips [data-s="83000001"]');
  // このPCでは知らせない
  for (const p of [A, B]) await p.tap('[data-tab="watch"]'); const [one, two] = await A.w.js("__t.state().watches.filter(w=>w.on&&w.p&&w.p[0]<w.t&&w.op==='ge').map(w=>w.id)");
  await A.tap(`[data-act="mute"][data-id="${one}"]`); ok("この1件だけ、このPCだけに残る", A.set().mute.join() === String(one) && !(B.set().mute ?? []).length); ok("一覧に「このPCでは知らせない」と出る", /このPCでは知らせない/.test(await A.text("#list .rows")) && !/このPCでは知らせない/.test(await B.text("#list .rows"))); await A.shot("list-mute");
  const n0 = [(await A.shown()).length, (await B.shown()).length], sent = (await peek()).pushed; await put(one, 0.9); await Promise.all([A.poll(), B.poll()]); await until(async () => (await B.shown()).length > n0[1]); await nap(500);
  ok("届いた時、このPCのWindowsの通知は出ない", (await A.shown()).length === n0[0], JSON.stringify(await A.shown())); ok("ほかのPCには出る", (await B.shown()).length === n0[1] + 1, JSON.stringify(await B.shown())); ok("スマホにも届く", (await peek()).pushed === sent + 1);
  ok("このPCの小窓は赤くならず、ほかのPCでは赤くなる", !(await A.lit()) && (await B.lit())); ok("見張りは続いている", (await B.w.js(`__t.state().watches.find(w=>w.id===${one}).on`)) === 1); await A.shot("widget-mute", A.s); await A.shot("list-mute-hit");
  await A.tap(`[data-act="mute"][data-id="${one}"]`); await A.poll(); ok("戻すと小窓は赤くなり、止めていた間の分は出し直さない", (await until(() => A.lit(), 3000)) && (await A.shown()).length === n0[0]);
  await put(two, 0.9); await Promise.all([A.poll(), B.poll()]); ok("ほかの見張りは両方に出る", await until(async () => (await A.shown()).length === n0[0] + 1 && (await B.shown()).length === n0[1] + 2));
  await A.tap(`[data-act="rest"][data-id="${two}"]`); await until(() => A.w.js(`!__t.state().watches.find(w=>w.id===${two}).on`)); await B.poll(); ok("休ませると全部の機器で止まり、そう書いてある", (await B.has("#list .rows", /全部の機器で止めている/)) && (await A.has("#list .rows", /全部の機器で止めている/))); await A.shot("list-rest");
  // 本物のマウスで巻く
  await A.m.js("__pc.main.setContentSize(1100,660)"); await nap(400); for (const [t, q, n] of [["watch", "#list .rows", "一覧"], ["map", "#side .rk", "順位"], ["set", "#p-set .sheet", "設定"]]) { await A.tap(`[data-tab="${t}"]`); await nap(300); const [x, y, room] = await A.w.js(`(()=>{const e=document.querySelector('${q}'),r=e.getBoundingClientRect();e.scrollTop=0;return [r.left+r.width/3,r.top+Math.min(r.height,innerHeight-r.top)/2,e.scrollHeight-e.clientHeight]})()`); await A.mouse("mouseMoved", x, y); await A.mouse("mouseWheel", x, y, { deltaX: 0, deltaY: 200 }); ok(`アプリで${n}をホイールで巻ける`, room < 5 || await until(() => A.w.js(`document.querySelector('${q}').scrollTop>0`), 2000), `余り ${room}`); }
  } else {
  await B.stop(); await B.start(); ok("次に開いた時は番号を聞かない", (await until(() => B.w.js("document.querySelectorAll('.row').length>3"))) && (await B.w.js("document.getElementById('setup').hidden")));
  await A.tap('[data-tab="set"]'); await until(() => A.w.js("!!document.querySelector('[data-act=askPc]')")); ok("最初のPCと自分には「外す」がない", (await A.w.js("document.querySelectorAll('[data-act=askPc]').length")) === 1); await A.tap('[data-act="askPc"]'); await A.tap('[data-act="keepPc"]'); ok("やめると外れない", (await A.w.js("document.querySelectorAll('.pcr').length")) === 2); await A.tap('[data-act="askPc"]'); await A.shot("set-drop"); await A.tap('[data-act="dropPc"]'); ok("外せる", await until(async () => (await A.w.js("document.querySelectorAll('.pcr').length")) === 1));
  await B.poll(); ok("外したPCは値段を受け取れず、そう出る", await B.has("#bar p", /外れている/)); ok("外しても、いまのPCは動く", await A.poll());
  const again = await codeOf(); await B.tap('[data-tab="set"]'); await B.tap('[data-act="relink"]'); await B.type("#sn", again); await B.tap("#setup .main"); ok("つなぎ直せて、登録は1つだけ", (await until(async () => (await B.w.js("__t.state().link")) === "ok")) && (await peek()).kept.find(([k]) => k === "pcs")[1].length === 1);
  const more = await codeOf(); await B.tap('[data-act="relink"]'); await B.type("#sn", more); await B.tap("#setup .main"); ok("つながったままつなぎ直しても、古い登録は残らない", await until(async () => { const l = (await peek()).kept.find(([k]) => k === "pcs")[1]; return l.length === 1 && (await peek()).kept.find(([k]) => k === "pair")[1] === null && (await B.w.js("__t.state().link")) === "ok"; }));
  }
  await Promise.all([A.stop(), B.stop()]);
} catch (e) { bad++; console.log("止まった", e?.stack ?? e); } finally { for (const p of [A, B]) if (p.app && !p.app.gone) p.app.kill(); srv.kill(); }
const odd = log.split(/\r?\n/).filter((l) => l && !/DevTools listening|Debugger (listening|attached|ending)|inspector|Waiting for|For help/.test(l)); ok("裏側の間違いなし", !odd.length, odd.slice(0, 6).join("\n")); console.log(bad ? `だめ ${bad}件` : "すべて合格"); process.exit(bad ? 1 : 0);
