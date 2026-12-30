// 試し版の見張り役。作った値段だけを返し、相場チェッカーにも本番の見張り役にもつながない。
//   node tools/preview/server.mjs            端末の試し版は http://10.0.2.2:8787、PCのブラウザは http://localhost:8787
//   /?tab=add のように開く画面を選べる。/reset?case=empty で中身を入れ替える（full, empty, many, down, any）。any は「どこかの駅」の見張り
import http from "node:http";
import { readFileSync } from "node:fs";
import { extname, normalize, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("../../android/app/src/main/assets/", import.meta.url));
const NAMES = JSON.parse(readFileSync(join(ROOT, "names.json"), "utf8"));
const now = () => Math.floor(Date.now() / 1000);
const rnd = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
const byName = {}; for (const [i, m] of Object.entries(NAMES.items)) (byName[m] ??= []).push(i);
const ST = Object.keys(NAMES.stations).slice(0, 14);
const T0 = now() - 420, prices = { buy: {}, sell: {} };
for (const [m, ids] of Object.entries(byName)) {
  const base = Math.round(200 + rnd(m) ** 2 * 6000);
  ST.forEach((s, k) => {
    if (rnd(m + s) > 0.55) (prices.sell[s] ??= {})[ids[k % ids.length]] = [Math.round(base * (0.8 + rnd(s + m) * 0.5)), T0 - k * 60, Math.round(80 + rnd(s + m) * 50)];
    if (rnd(s + m + "b") > 0.9) (prices.buy[s] ??= {})[ids[0]] = [Math.round(base * (0.6 + rnd(m + s + "c") * 0.3)), T0 - k * 60, Math.round(75 + rnd(m + s + "c") * 40)];
  });
}
// 同じ駅に、同じ名前で番号の違う品も1組混ぜる。この2つはパーセントが分からない品も兼ねる
for (const i of byName["ゲーム機"].slice(0, 2)) (prices.sell[ST[0]] ??= {})[i] = [i.endsWith("1") ? 900 : 950, T0];
// 「どこかの駅」（駅の番号が 0）は、同じ商品名の番号を全部の駅で見て、目標にいちばん近いものを返す
const near = (w) => { let b = null; const v = (p) => (w.u ? p[2] : p[0]) || 0; for (const [s, o] of Object.entries(prices[w.sd] ?? {})) for (const [i, p] of Object.entries(o)) if (NAMES.items[i] === NAMES.items[w.i] && v(p) && (!b || (w.op === "ge" ? v(p) > v(b.p) : v(p) < v(b.p)))) b = { p, ps: s }; return b ?? { p: null, ps: "" }; };
let S, down = false;
function reset(kind = "full") {
  down = kind === "down";
  const flat = (sd) => Object.entries(prices[sd]).flatMap(([s, o]) => Object.entries(o).map(([i, p]) => ({ s, i, sd, p })));
  const pick = (sd, k) => { const a = flat(sd); return a[Math.floor(rnd("pick" + sd + k) * a.length)]; };
  const W = (x, op, r, on = 1) => ({ id: 1000 + Math.floor(rnd(x.i + x.s + r) * 1e6), i: x.i, s: x.s, sd: x.sd, op, t: Math.round(x.p[0] * r / 10) * 10, on, p: x.p });
  const w = kind === "empty" ? [] : [W(pick("sell", 1), "ge", 0.98), W(pick("buy", 2), "le", 0.95), W(pick("sell", 5), "ge", 1.22), W(pick("buy", 7), "le", 0.8, 0)];
  if (kind === "many") for (let k = 10; k < 56; k++) w.push(W(pick(k % 2 ? "sell" : "buy", k), k % 2 ? "ge" : "le", k % 2 ? 1.1 + k / 200 : 0.85));
  if (kind === "any") for (const x of w.slice(0, 2)) { x.s = "0"; const b = near(x); Object.assign(x, b, { t: Math.round(b.p[0] * (x.op === "ge" ? 0.97 : 1.03) / 10) * 10 }); }
  S = { any: 1, watches: w.slice(0, 50), device: true, status: { read: now() - 130, tried: now() - 130, fails: 0 },
    log: kind === "empty" ? [] : [11, 12, 13, 14].map((k, n) => { const x = pick(n % 2 ? "buy" : "sell", k); return { at: now() - 3600 * (1 + n * 13), i: x.i, s: x.s, sd: x.sd, op: n % 2 ? "le" : "ge", v: x.p[0], t: Math.round(x.p[0] / 10) * 10, ...(kind === "any" && !n ? { any: 1, more: ST.slice(0, 2).map((s) => [s, x.p[0]]) } : {}) }; }) };
}
reset();
const SHIM = `<script>(()=>{let s=localStorage.getItem('set')||'{"quiet":true,"a":"00:00","b":"07:00","snd":"bell","vib":true,"tale":true}';const q=new URLSearchParams(location.search);
window.Native={names:()=>{const r=new XMLHttpRequest();r.open('GET','names.json',false);r.send();return r.responseText},settings:()=>s,saveSettings:x=>{s=x;localStorage.setItem('set',x)},notifOn:()=>true,play(){},openNotif(){},openApp(){},look(){},install(){},
update:()=>JSON.stringify(q.get('upd')?{now:'0.3',state:'ready',why:'',name:'0.4',pct:100,may:true}:{now:'0.3',state:'latest',why:'',name:'',pct:0,may:true}),
call:(id,m,p,b)=>{fetch(p,{method:m,body:m==='GET'?undefined:b}).then(async r=>NativeCb(id,r.status,await r.text())).catch(()=>NativeCb(id,0,''))}};
if(q.get('tab'))addEventListener('load',()=>openTab(q.get('tab')))})()</script>`;
const TYPE = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2", ".webp": "image/webp", ".svg": "image/svg+xml", ".png": "image/png" };
http.createServer(async (q, r) => {
  const u = new URL(q.url, "http://x"), send = (code, body) => { r.writeHead(code, { "content-type": "application/json" }); r.end(JSON.stringify(body)); };
  let text = ""; for await (const c of q) text += c;
  if (u.pathname === "/reset") { reset(u.searchParams.get("case") || "full"); return send(200, { ok: true }); }
  if (["/state", "/watches", "/prices", "/test", "/token", "/retry", "/update"].includes(u.pathname)) {
    if (down) return send(503, {});
    if (u.pathname === "/watches") S.watches = JSON.parse(text).watches.map((w) => ({ ...w, ...(w.s === "0" ? near(w) : { p: prices[w.sd]?.[w.s]?.[w.i] ?? null }) }));
    if (u.pathname === "/prices") return send(200, { prices, status: S.status });
    if (u.pathname === "/test") { S.asked = text; return send(200, { result: "sent" }); }
    if (u.pathname === "/update") return send(200, { code: 0 });
    return send(200, S);
  }
  try {
    const f = normalize(u.pathname === "/" ? "index.html" : decodeURIComponent(u.pathname)).replace(/^[\\/]+/, "");
    if (f.includes("..")) throw 0;
    let b = readFileSync(join(ROOT, f));
    if (f === "index.html") b = String(b).replace("<script>\n{", SHIM + "\n<script>\n{");
    r.writeHead(200, { "content-type": TYPE[extname(f)] || "application/octet-stream", "cache-control": "no-store" }); r.end(b);
  } catch { send(404, {}); }
}).listen(8787, "127.0.0.1", () => console.log("http://localhost:8787"));
