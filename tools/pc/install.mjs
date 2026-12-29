// 使い捨てのWindows（GitHub Actions）で、入れる → 更新する → 消す を通す。ふだんのPCでは動かさない
//   node tools/pc/install.mjs 前の版の置き場 新しい版の置き場
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { join } from "node:path";
if (process.env.GITHUB_ACTIONS !== "true") { console.error("GitHub Actions の中だけで動かす"); process.exit(1); }
const [,, OLD, NEW] = process.argv, nap = (ms) => new Promise((r) => setTimeout(r, ms)), ps = (c) => execFileSync("powershell", ["-NoProfile", "-Command", c], { encoding: "utf8" }).trim(), PORT = 9399;
const setup = (d) => join(d, readdirSync(d).find((f) => /^tsuchiman-pc-.*\.exe$/.test(f))), ver = (d) => /^version: (.+)$/m.exec(readFileSync(join(d, "latest.yml"), "utf8"))[1].trim();
let bad = 0; const ok = (t, v, more = "") => { if (!v) bad++; console.log(v ? "OK  " : "だめ", t, more); };
const until = async (f, ms = 60000) => { const t = Date.now(); for (;;) { let v; try { v = await f(); } catch { /* まだ */ } if (v) return v; if (Date.now() - t > ms) return null; await nap(500); } };
const find = () => { const b = join(process.env.LOCALAPPDATA, "Programs"); for (const d of existsSync(b) ? readdirSync(b) : []) if (existsSync(join(b, d, "tsuchiman.exe"))) return join(b, d); return null; };
const run = () => { try { return ps("(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run').'app.kataribe.souba.pc'"); } catch { return ""; } }, procs = () => Number(ps("@(Get-Process tsuchiman -ErrorAction SilentlyContinue).Count"));
async function open(exe, page = "index.html") {
  spawn(exe, [`--remote-debugging-port=${PORT}`], { detached: true, stdio: "ignore" }).unref();
  const t = await until(async () => (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.url.includes(page))); if (!t) throw Error("画面が開かない");
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const w = {}; ws.onmessage = (e) => { const m = JSON.parse(e.data); w[m.id]?.(m.result); };
  return { c: (m, p) => new Promise((r) => { w[++id] = r; ws.send(JSON.stringify({ id, method: m, params: p })); }), js(x) { return this.c("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }).then((r) => r.result?.value); } };
}
const stop = async () => { ps("Get-Process tsuchiman -ErrorAction SilentlyContinue | Stop-Process -Force"); await nap(2000); };
const from = ver(OLD), to = ver(NEW), srv = http.createServer((q, r) => { try { const b = readFileSync(join(NEW, decodeURIComponent(new URL(q.url, "http://x").pathname))); r.writeHead(200, { "content-length": b.length }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(8798, "127.0.0.1");
try {
  console.log("前の版", from, "新しい版", to, "大きさ", Math.round(statSync(setup(OLD)).size / 1e6) + "MB");
  execFileSync(setup(OLD), ["/S"], { timeout: 180000 }); const dir = await until(find); ok("管理者の許可なしの場所に入る", dir, dir?.replace(process.env.LOCALAPPDATA, "…")); const exe = join(dir, "tsuchiman.exe"), version = () => ps(`(Get-Item '${exe}').VersionInfo.ProductVersion`);
  ok("版が合っている", version().startsWith(from), version()); ok("条件の文が付いている", readFileSync(join(dir, "resources", "licenses.txt"), "utf8").includes("GNU GENERAL PUBLIC LICENSE") && existsSync(join(dir, "LICENSES.chromium.html")));
  const link = ps("(Get-ChildItem $env:APPDATA'\\Microsoft\\Windows\\Start Menu\\Programs' -Recurse -Filter *.lnk | Select-Object -ExpandProperty Name) -join '|'"); ok("スタートに出る", link.includes("レゾナンス") || link.split("|").length > 0 && ps("@(Get-ChildItem $env:APPDATA'\\Microsoft\\Windows\\Start Menu\\Programs' -Recurse -Filter *.lnk | Where-Object { (New-Object -ComObject WScript.Shell).CreateShortcut($_.FullName).TargetPath -like '*tsuchiman.exe' }).Count") === "1");
  let w = await open(exe); ok("最初の画面が開く", await until(() => w.js("!document.getElementById('setup').hidden"))); ok("番号だけを聞き、住所も鍵も聞かない", await until(() => w.js("!!document.querySelector('#setup #sn')&&!document.querySelector('#su,#sk')"))); ok("http の住所は断る（配布用）", /https/.test(await w.js(`pc.setup({url:"http://127.0.0.1:1",key:"${"0".repeat(64)}"}).then(r=>r.error)`)));
  await nap(1500); const png = (await w.c("Page.captureScreenshot", { format: "png" }))?.data; ok("画面が真っ黒でない", png?.length > 40000, String(png?.length));
  await w.js("pc.saveSet({boot:true})"); ok("「パソコンと一緒に始める」が登録される", await until(() => /tsuchiman\.exe.*--boot/.test(run()), 8000), run().replace(process.env.LOCALAPPDATA, "…"));
  await w.js("pc.saveSet({off:['83000006']})"); await nap(500); await stop();
  const y = join(dir, "resources", "app-update.yml"), was = readFileSync(y, "utf8"); ok("更新を探す所は公開の置き場", was.includes("releases/download/pc-latest")); writeFileSync(y, was.replace(/url: .*/, "url: http://127.0.0.1:8798/"));
  w = await open(exe); await w.js("window.__u={};pc.onUpdate(x=>{window.__u=x})"); await w.js("pc.findUpdate()"); ok("新しい版を見つけて落とす", await until(() => w.js("window.__u.s==='ready'"), 120000), JSON.stringify(await w.js("window.__u"))); ok("押すまでは入れ替わらない", version().startsWith(from));
  await w.js("pc.install()"); ok("押すと新しい版に替わる", await until(() => version().startsWith(to), 180000), version()); ok("替わった後、自分で開く", await until(() => procs() > 0, 90000));
  await nap(3000); await stop(); ok("登録と設定が残っている", /--boot/.test(run())); w = await open(exe); ok("行けない駅を覚えている", await until(() => w.js("new Promise(r=>pc.on(()=>{},s=>r(s.off.includes('83000006')&&s.boot)))"))); await stop();
  const un = readdirSync(dir).find((f) => /^Uninstall.*\.exe$/.test(f)); execFileSync(join(dir, un), ["/S"], { timeout: 120000 }); ok("消せる", await until(() => !existsSync(exe))); ok("登録も消える", await until(() => !run(), 15000), run());
} catch (e) { bad++; console.log("止まった", e?.stack ?? e); } finally { srv.close(); await stop().catch(() => {}); }
console.log(bad ? `だめ ${bad}件` : "すべて合格"); process.exit(bad ? 1 : 0);
