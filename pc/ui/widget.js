// 小窓（340×136）。1件を大きく、次の2件を小さく出す。届いたものがある間は、それだけを回す
import { ANY, pickup, reel } from "../src/logic.js";
import { $, esc, left, moon, n, pct, put } from "./common.js";
import { mini } from "./mini.js";
import { connect, DEFAULTS } from "./bridge.js";
const NAMES = await (await fetch("names.json")).json(), item = (i) => NAMES.items[i] || "商品 " + i, sta = (s) => (s === ANY ? "どこかの駅" : NAMES.stations[s] || "駅 " + s), HOLD = 7000;
let S = { link: "wait", watches: [], prices: null }, set = { ...DEFAULTS }, k = 0, over = false;
const small = (x) => (x.kind === "pick" ? `<button data-go="map/${esc(x.p.name)}"><i class="pk">P</i><span>${esc(x.p.name)}</span><b>${n(x.p.v)}</b></button>` : `<button data-go="map/${esc(item(x.w.i))}">${moon(x.ph, 1, "", x.hush)}<span>${esc(item(x.w.i))}</span><b>${x.w.p ? n(x.w.p[0]) : "不明"}</b></button>`);
function draw() {
  const { list, hit } = reel(S.watches, pickup(S.prices, NAMES.items, set.off, Math.floor(Date.now() / 1000)), set.mute), lit = hit.length > 0, run = lit ? hit : list, x = run[k % (run.length || 1)], bad = S.link === "down" ? "つながらない" : S.link === "key" ? "見張り役から外れた" : S.status?.refused ? "読むのを止めている" : "";
  $("w").className = (lit ? "lit" : "") + (bad ? " bad" : ""); put($("who"), mini(lit));
  if (!x) { put($("top"), `<strong class="msg">${S.link === "wait" ? "値段を待っている" : bad || "まだ見張りがない"}</strong><em>押すと、見張りを足せる</em>`); $("top").dataset.go = "watch"; put($("low"), ""); return; }
  const l = x.kind === "watch" ? left(x.w) : null, name = l ? item(x.w.i) : x.p.name;
  $("top").dataset.go = "map/" + name;
  put($("top"), l ? `<h1>${esc(name)}</h1><strong>${l.v === null ? "不明" : x.w.u === "pct" ? n(x.w.p[0]) : n(l.v)}${x.w.p ? pct(x.w.p[2], x.w.p[3]) : ""}</strong><em>${moon(l.ph, 1, "", x.hush)}<span>${esc(sta(x.w.s === ANY && x.w.ps ? x.w.ps : x.w.s))}</span><b>${bad || (l.ph === "hit" ? "届いた" : l.ph === "soon" ? "もうすぐ " + l.text : l.text)}</b></em>` : `<h1>${esc(name)}<i>PICKUP</i></h1><strong>${n(x.p.v)}${pct(x.p.q, x.p.rise)}</strong><em><span>${esc(sta(x.p.s))}</span><b>${bad || "いま高い"}</b></em>`);
  const at = list.indexOf(x), rest = list.length > 1 ? [1, 2].map((d) => list[(at + d) % list.length]).filter((y, i, a) => y !== x && a.indexOf(y) === i) : [];
  put($("low"), rest.map(small).join(""));
}
document.addEventListener("click", (e) => { const g = e.target.closest("[data-go]"); if (g) B.open(g.dataset.go); else if (e.target.closest("#who")) B.open("watch"); });
document.addEventListener("contextmenu", (e) => { e.preventDefault(); B.menu(); });
document.addEventListener("mouseenter", () => { over = true; }); document.addEventListener("mouseleave", () => { over = false; });
const B = connect((s) => { S = s; draw(); }, (x) => { set = { ...DEFAULTS, ...x }; draw(); });
setInterval(() => { if (!over && !document.hidden) { k++; draw(); } }, HOLD);
