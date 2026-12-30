import { ANY, OUTSIDE, best, fold, goods, nearest, notices, offers, phase, pickup, sortWatches, valueOf } from "../src/logic.js";
import { $, esc, hm, left, moon, n, num, pct, placeOf, put, word } from "./common.js";
import { icon } from "./icons.js";
import { peak, points, when } from "../src/chart.js";
import { chart, spark } from "./graph.js";
import { atmos } from "./atmos.js";
import { makeMap } from "./map.js";
import { connect, DEFAULTS } from "./bridge.js";
import { setup } from "./setup.js";
const NAMES = await (await fetch("names.json")).json(), STS = NAMES.stations, IT = NAMES.items, item = (i) => IT[i] || "商品 " + i, sta = (s) => (s === ANY ? "どこかの駅" : STS[s] || "駅 " + s);
const TABS = [["watch", "見張り"], ["map", "地図"], ["log", "お知らせ"], ["set", "設定"]];
const SAY = { wait: ["むかしむかし、値札を待つ旅人がおりました。", "数はまだ、霧の中を歩いております。", "月はまだ細く、夜は続きます。"], near: ["足音が近い。その数は、もうすぐそこに。", "月が満ちてまいりました。"], hit: ["約束の数が、いま頁の上に。"], none: ["まだ白紙の頁です。何を待つお話にしましょう。"] };
let S = { link: "wait", watches: [], events: [], log: [], status: {}, prices: null, now: 0 }, set = { ...DEFAULTS }, tab = "watch", sd = "sell", find = "", cur = 0, U = { s: "off" }, st = null, F = null, map = null, cloud = {}, undo = null, fx = null, sayN = Math.floor(Math.random() * 3);
const now = () => Math.floor(Date.now() / 1000), picks = () => pickup(S.prices, IT, set.off, now()), good = () => set.good || picks()[0]?.name || item(S.watches[0]?.i ?? "84700003");
const keep = (x) => { set = { ...set, ...x }; B.saveSet(x); };      // 返事を待たずに映す
const nameKey = (w) => item(w.i);

function toast(t, act) { $("toast").innerHTML = `<span>${esc(t)}</span>${act ? `<button data-act="${act[0]}">${act[1]}</button>` : ""}`; $("toast").className = "on"; clearTimeout(toast.t); toast.t = setTimeout(() => { $("toast").className = ""; undo = null; }, act ? 8000 : 3500); }
const WHY = { get down() { return S.priceAt ? "見張り役につながらない。最後に受け取った値段を出している" : "見張り役につながらない"; }, key: "このPCは見張り役から外れている。設定でつなぎ直す" };

/* 上の帯 */
function bar() {
  const r = S.status.read, bad = WHY[S.link] || (S.status.refused ? "相場チェッカーに断られ、読むのを止めている。再開はスマホから" : S.status.fails >= 3 ? "相場チェッカーを読めていない" : "");
  put($("bar"), `<div class="brand">レゾナンス<b>通知マン</b></div><nav>${TABS.map(([k, t]) => `<button data-tab="${k}" data-k="t-${k}"${tab === k ? ' aria-current="page"' : ""}>${icon(k)}${t}</button>`).join("")}</nav><p class="${bad ? "bad" : ""}">${U.s === "ready" ? `<button data-tab="set">新しい版 ${U.v} がある</button>` : ""}${bad ? `<b>${bad}</b>` : ""}<span>${r ? `${hm(r)} の値段` : S.link === "ok" ? "値段はまだない" : S.link === "wait" ? "値段を待っている" : ""}</span></p>`);
}
/* 値段の記録。見張り役がためた分を、見ている物だけ、1つずつ聞く。小さい線は1時間、大きいグラフは10分、同じものを使い回す */
const HC = new Map(), HQ = []; let hbusy = 0, hdraw = 0, G = null, R = "d", GU = null;      // G は見張りから開いたグラフ、GU は人が選んだ単位
function past(x, days, keepFor) {
  const k = [x.name, x.s, x.sd, days].join("|"), e = HC.get(k) ?? { at: 0 }; HC.delete(k); HC.set(k, e); if (HC.size > 200) HC.delete(HC.keys().next().value);
  if (S.link === "ok" && !e.wait && now() - e.at > (e.bad ? 60 : keepFor)) { e.wait = 1; (days > 2 ? HQ.unshift.bind(HQ) : HQ.push.bind(HQ))([e, { name: x.name, s: x.s, sd: x.sd, days }]); pull(); }
  return e;
}
async function pull() {
  if (hbusy || !HQ.length) return; hbusy = 1; const [e, q] = HQ.shift(); let r; try { r = await B.history(q); } catch { r = null; }
  Object.assign(e, { at: now(), wait: 0, bad: !r?.days }); if (r?.days) e.data = r; hbusy = 0; clearTimeout(hdraw); hdraw = setTimeout(draw, HQ.length ? 200 : 20); pull();
}
const till = () => S.status.read || S.now || now();
// x: {name, i, s, sd}。その駅の見張りがあれば、目標の線を引く。op があれば「どこかの駅」で、全部の駅の一番を線にする
const seen = (w) => ({ name: item(w.i), i: w.i, s: w.s, sd: w.sd, ...(w.s === ANY ? { op: w.op } : {}) }), all = (x) => (x.op ? { ...x, s: undefined } : x);
function graph(x, cur, unit) {
  const ws = S.watches.filter((w) => (x.op ? item(w.i) === x.name && w.op === x.op : w.i === x.i) && w.s === x.s && w.sd === x.sd), u = GU ?? unit ?? (ws.length && ws.every((w) => w.u === "pct") ? "pct" : ""), e = past(all(x), 31, 600);
  return chart({ key: [x.i, x.s, x.sd, x.op].join("|"), pts: points(e.data, { ...x, u }, cur, till()), end: till(), range: R, u, goals: ws.filter((w) => (w.u || "") === u), wait: !e.data && !e.bad, bad: e.bad });
}
const curOf = (w) => (w.p ? { v: w.p[0], ti: w.p[1], q: w.p[2] } : null);
const mini = (w) => { const x = { ...seen(w), u: w.u }; return spark(points(past(all(x), 2, 3600).data, x, curOf(w), till()), till(), w.t, w.u); };
function graphBox() {
  const w = G && S.watches.find((x) => x.id === G); if (!w) { G = null; $("graph").className = ""; return put($("graph"), ""); }
  $("graph").className = "on"; const nm = item(w.i);
  put($("graph"), `<div class="dim" data-act="ungraph"></div><div class="graph" role="dialog" aria-modal="true" aria-label="${esc(nm)}の値動き"><button class="x" data-act="ungraph" data-k="gx" aria-label="閉じる">×</button><div class="gh"><h2>${esc(nm)}</h2><p><i class="tagb">${w.sd === "buy" ? "買う" : "売る"}</i>${w.s === ANY ? `全部の駅でいちばん${w.op === "ge" ? "高い" : "安い"}値段` : esc(sta(w.s))}<span>${num(w, w.t)} ${word(w.op)}で知らせる${w.on ? "" : "（休み中）"}</span></p></div>${graph(seen(w), curOf(w), w.u || "")}<div class="gf"><button class="line" data-act="gmap" data-k="gmap">地図で見る</button><button class="line" data-act="ungraph" data-k="gend">閉じる</button></div></div>`);
}
/* 見張り */
function watch() {
  const ws = sortWatches(S.watches), on = ws.filter((w) => w.on), phs = on.map((w) => phase(w, valueOf(w, w.p))), got = Boolean(S.now), mood = !ws.length ? (got ? "none" : "wait") : phs.includes("hit") ? "hit" : phs.includes("soon") ? "near" : "wait";
  $("hero").className = mood === "hit" ? "hit" : "";
  put($("say"), `<h1>相場の見張り</h1><p>${on.length ? `${on.length}件を見張り中` : ws.length ? "みな休み中" : got ? "見張りはまだない" : S.link === "wait" ? "見張り役に聞いている" : "見張り役の返事がない"}${phs.filter((p) => p === "hit").length ? `、${phs.filter((p) => p === "hit").length}件が届いた` : ""}</p><div class="tell"><small>語り手</small>${SAY[mood][sayN % SAY[mood].length]}</div>`);
  const ps = picks();
  put($("pick"), `<h2>いま高い<small>PICKUP</small></h2>${ps.length ? ps.map((p) => `<button class="card" data-act="see" data-name="${esc(p.name)}" data-k="p-${esc(p.name)}"><span><b>${esc(p.name)}</b><em>${esc(sta(p.s))}</em></span><span class="v">${n(p.v)}${pct(p.q, p.rise)}</span></button>`).join("") : `<p class="quiet">${S.prices ? "今日は静か。120%を超える品はない" : "値段を待っている"}</p>`}`);
  put($("list"), `<div class="head"><h2>見張りの一覧</h2><span>${got ? ws.length + " / 50" : ""}</span><button class="main" data-act="add" data-k="add">${icon("add")}見張りを足す</button></div><div class="rows" data-roll="ws">${ws.map((w) => { const l = left(w), id = w.id; return `<div class="row${w.on ? "" : " rest"}${w.on && l.ph === "hit" ? " lit" : ""}">${moon(l.ph, w.on, cloud[id] || "")}<div class="nm"><button data-act="see" data-name="${esc(nameKey(w))}" data-k="n-${id}">${esc(item(w.i))}</button><span><i class="tagb">${w.sd === "buy" ? "買う" : "売る"}</i>${placeOf(w, sta)}</span></div><div class="aim">${num(w, w.t)} ${word(w.op)}で知らせる${w.on ? "" : "<small>全部の機器で止めている</small>"}${set.mute.includes(id) ? `<small class="hu">${icon("hush")}このPCでは知らせない</small>` : ""}</div><div class="lf">${l.ph === "soon" && w.on ? "<em>もうすぐ</em>" : ""}<b>${l.text}</b></div><div class="v">${w.p ? n(w.p[0]) + pct(w.p[2], w.p[3]) : "不明"}<small>${w.p ? hm(w.p[1]) + " の値" : ""}</small></div><button class="sp" data-act="graph" data-id="${id}" data-k="g-${id}" title="値動きを見る" aria-label="${esc(item(w.i))}の値動きを見る">${mini(w)}</button><div class="do"><button data-act="mute" data-id="${id}" data-k="m-${id}" title="${set.mute.includes(id) ? "このPCでも知らせる" : "このPCでは知らせない（スマホとほかのPCには届く）"}" aria-label="${esc(item(w.i))}を、${set.mute.includes(id) ? "このPCでも知らせる" : "このPCでは知らせない"}">${icon(set.mute.includes(id) ? "loud" : "hush")}</button><button data-act="rest" data-id="${id}" data-k="r-${id}" title="${w.on ? "全部の機器で休ませる" : "全部の機器で再開する"}" aria-label="${esc(item(w.i))}を、全部の機器で${w.on ? "休ませる" : "再開する"}">${icon(w.on ? "rest" : "watch")}</button><button data-act="edit" data-id="${id}" data-k="e-${id}" title="直す" aria-label="${esc(item(w.i))}の見張りを直す">${icon("edit")}</button><button data-act="drop" data-id="${id}" data-k="d-${id}" title="消す" aria-label="${esc(item(w.i))}の見張りを消す">${icon("drop")}</button></div></div>`; }).join("") || `<div class="empty">${got ? "まだ見張りがない。「見張りを足す」で、待つ値段を決める。" : S.link === "wait" ? "見張り役に聞いている" : "つながると、ここに見張りの一覧が出る。"}</div>`}</div>`);
}
/* 地図 */
// 参考：全部の駅を合わせた、直近7日のいちばん高い（買うなら安い）値段。記録は日ごとに来るので、8日分を聞いて7日で切る
function refer(g, list, top) {
  const e = past({ name: g, sd }, 8, 600), word = sd === "sell" ? "高い" : "安い", box = (x) => `<div class="ref"><p><i class="tagb">参考</i>直近7日でいちばん${word}値段</p>${x}</div>`;
  if (!e.data) return e.bad ? box("<p>過去の値段を受け取れなかった。1分ほどあとに、もう一度試す</p>") : S.link === "ok" ? box("<p>過去の値段を取りに行っている</p>") : "";
  const p = peak(e.data, sd, list, till()); if (!p) return box("<p>まだ記録がない</p>");
  const day = (t) => ((w) => `${w.mo}月${w.d}日`)(when(t)), d = top && Math.abs(p.v - top.v);
  return box(`<p class="rv"><b>${n(p.v)}</b><span>${esc(sta(p.s))}${set.off.includes(p.s) ? "<small>行けない</small>" : ""}<em>${p.live ? `いま（${hm(p.t)}の値）` : `${day(p.t)} ${when(p.t).h}時台`}</em></span></p>${top ? `<p>${p.live && p.s === top.s ? `いまの1位が、いちばん${word}` : d ? `いまの1位より <b>${n(d)}</b> ${p.v > top.v ? "高い" : "安い"}` : "いまの1位と同じ値段"}</p>` : ""}${!p.kept ? '<p class="nt">この品の記録は、まだない</p>' : p.since !== null ? `<p class="nt">記録は${day(p.since)}から（ある分だけ）</p>` : ""}`);
}
const sideData = () => { const list = offers(S.prices, IT, good(), sd, now()); return { list, ...best(list, set.off) }; };
function found() {
  const q = fold(find), all = goods(S.prices, IT, sd, now()), hot = q || sd === "buy" ? [] : picks();
  return [...hot.map((p) => ({ ...p, hot: 1 })), ...all.filter((g) => !q || fold(g.name).includes(q))];
}
function mapPage() {
  const g = good(), { list, top, gap } = sideData(), open = F === "find", hi = open ? found() : [];
  cur = Math.max(0, Math.min(cur, hi.length - 1));
  const span = Math.max(30, ...list.map((o) => Math.abs((o.q ?? 100) - 100)));
  put($("side"), `<label class="find">${icon("find")}<input id="find" data-k="find" placeholder="商品を探す（Ctrl+F）" value="${esc(find)}" autocomplete="off" role="combobox" aria-expanded="${open}" aria-controls="fl"></label>
<div class="sw" role="group" aria-label="売るか買うか"><button data-act="sd" data-v="sell" data-k="sell" aria-pressed="${sd === "sell"}">売る</button><button data-act="sd" data-v="buy" data-k="buy" aria-pressed="${sd === "buy"}">買う</button></div>
${open ? `<div class="fl" id="fl" role="listbox" data-roll="fl">${hi.map((o, k) => `${k === 0 && o.hot ? "<h3>いま高い</h3>" : !o.hot && (k === 0 || hi[k - 1].hot) ? `<h3>${find ? "見つかった品" : "すべての品"}</h3>` : ""}<button role="option" aria-selected="${k === cur}" class="${k === cur ? "cur" : ""}" data-act="good" data-name="${esc(o.name)}"><span>${esc(o.name)}</span><b>${n(o.v)}</b>${pct(o.q, null)}</button>`).join("") || '<p class="quiet">見つからない</p>'}</div>`
    : `<div class="gd"><h2>${esc(g)}</h2><p>${top ? `${sd === "sell" ? "売る" : "買う"}なら <b>${esc(sta(top.s))}</b>${gap !== null ? `、2位と ${n(gap)} 差` : ""}` : list.length ? "行ける駅に値段がない" : S.prices ? "この品の値段は、どの駅にもない" : "値段を待っている"}</p></div>${refer(g, list, top)}
<div class="rk" data-roll="rk"><div class="ax"><span>安い</span><span>基準 100%</span><span>高い</span></div>${list.map((o, k) => { const off = set.off.includes(o.s), d = (o.q ?? 100) - 100, w = Math.abs(d) / span * 50; return `<button data-act="st" data-s="${o.s}" data-k="s-${o.s}" class="${o.s === top?.s ? "one" : ""}${off ? " off" : ""}${st === o.s ? " cur" : ""}"><i>${off ? "－" : list.slice(0, k + 1).filter((x) => !set.off.includes(x.s)).length}</i><span>${esc(sta(o.s))}${o.s === OUTSIDE ? "<small>地図の外</small>" : off ? "<small>行けない</small>" : ""}</span><b>${n(o.v)}</b><em><u class="${d < 0 ? "dn" : "up"}" style="width:${w.toFixed(1)}%"></u></em>${pct(o.q, o.rise)}</button>`; }).join("")}</div>`}`);
  if (open) $("fl")?.querySelector(".cur")?.scrollIntoView({ block: "nearest" });
  map ??= makeMap($("map"), STS, (s) => { st = st === s ? null : s; GU = null; draw(); if (st) map.look(st); });
  map.set({ list, off: set.off, sel: st });
  const o = list.find((x) => x.s === st), off = set.off.includes(st), gi = o?.i ?? S.watches.find((w) => w.s === st && w.sd === sd && item(w.i) === g)?.i;
  put($("mapui"), `<div class="z"><button data-act="zin" aria-label="寄る">＋</button><button data-act="zout" aria-label="引く">−</button><button data-act="zfit">全体</button></div>${st ? `<div class="spot"><div class="sh"><div><h3>${esc(sta(st))}</h3><p>${o ? `${esc(g)} <b>${n(o.v)}</b> ${pct(o.q, o.rise)}${top && o.s !== top.s && !off ? `<small>1位と ${n(Math.abs(top.v - o.v))} 差</small>` : ""}` : `${esc(g)}の値段はない`}</p></div>${o ? `<button class="main" data-act="addhere" data-i="${o.i}" data-s="${st}">ここを見張る</button>` : ""}<button class="line" data-act="off" data-s="${st}">${off ? "行ける駅に戻す" : "行けない駅にする"}</button></div>${gi ? graph({ name: g, i: gi, s: st, sd }, o) : ""}<button class="x" data-act="unst" aria-label="閉じる">×</button></div>` : ""}`);
  map.lift(st ? $("mapui").querySelector(".spot").offsetHeight + 18 : 0);
}
/* お知らせ */
function logPage() {
  const l = notices(S.events, S.log); let day = "";
  put($("p-log"), `<div class="sheet"><h1>お知らせ</h1><p class="lead">目標に届いた記録。新しい順に100件まで残る。</p><div class="lg" data-roll="lg">${l.map((e) => { const d = new Date(e.at * 1000).toLocaleDateString("ja-JP", { month: "long", day: "numeric", weekday: "short" }), h = d === day ? "" : `<h2>${d}</h2>`; day = d; return `${h}<button data-act="see" data-name="${esc(item(e.i))}" data-sd="${e.sd}"><time>${hm(e.at)}</time><b>${esc(item(e.i))}</b><span><i class="tagb">${e.sd === "buy" ? "買う" : "売る"}</i>${esc(sta(e.s))}${e.any ? `<small>${e.more?.length ? `ほか ${e.more.map(([s, v], k) => `<u>${esc(sta(s))} ${n(v)}${k < e.more.length - 1 ? "、" : ""}</u>`).join("")}` : "どこかの駅の見張り"}</small>` : ""}</span><em>${num(e, e.t)} ${word(e.op)}</em><strong>${n(e.v)}${e.q ? pct(e.q) : ""}</strong></button>`; }).join("") || '<div class="empty">まだ何も届いていない。目標に届くと、ここに残る。</div>'}</div></div>`);
}
/* つながっているPC。番号は出した画面にだけ見せ、残り時間は字だけを書き換える（描き直すと、押している途中のボタンが消える） */
let P = { list: null, err: "", code: "", end: 0, sure: "", busy: 0 };
const FAIL = (e) => (e === 409 ? "つなげるPCの数がいっぱい。使っていないPCを外してから足す。" : e === 403 || e === 404 ? "見張り役が、まだ番号に対応していない。" : e === 401 ? WHY.key : "見張り役につながらない。もう一度押す。");
const dayOf = (t) => new Date(t * 1000).toLocaleDateString("ja-JP", { month: "long", day: "numeric" }), nameOf = (p) => p.name || "鍵でつないだPC";
function takePcs(r) {
  if (r.error !== undefined) { P.err = FAIL(r.error); return; }
  const come = P.list && P.code && r.pcs.find((p) => !P.list.some((o) => o.id === p.id)); P.err = ""; P.list = r.pcs;
  if (come) { P.code = ""; toast(`「${nameOf(come)}」を足した`); } else if (P.code && r.until !== P.until) { P.code = ""; P.err = "番号が使えなくなった。もう一度「PCを足す」を押す。"; }
}
async function loadPcs() { if (P.busy || !B || S.link !== "ok") return; P.busy = 1; const c = P.code, r = await B.pcs(); P.busy = 0; if (P.code === c) { takePcs(r); draw(); } }
const rest = () => { const s = Math.max(0, Math.ceil(P.end - Date.now() / 1000)); return `あと ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
setInterval(() => { if (!P.code) return; if (P.end <= Date.now() / 1000) { P.code = ""; P.err = "番号が切れた。もう一度「PCを足す」を押す。"; return draw(); } if ($("pl")) $("pl").textContent = rest(); }, 1000);
setInterval(() => { if (P.code && tab === "set") loadPcs(); }, 4000);
const pcBox = () => `<h2>つながっているPC</h2><p class="lead">見張りの一覧は、スマホと全部のPCで同じもの。</p>${(P.list ?? []).map((p) => `<div class="pcr"><span><b>${esc(nameOf(p))}</b>${p.me ? '<i class="tagb">このPC</i>' : ""}<small>${p.at ? `${dayOf(p.at)}に足した。最後に来たのは${dayOf(p.seen)}` : "PC用の鍵を使っている。ここからは外せない"}</small></span>${p.me || !p.at ? "" : P.sure === p.id ? `<button class="line" data-act="keepPc" data-k="kp-${p.id}">やめる</button><button class="main" data-act="dropPc" data-id="${p.id}" data-k="dp-${p.id}">外す</button>` : `<button class="line" data-act="askPc" data-id="${p.id}" data-k="ap-${p.id}">外す…</button>`}</div>`).join("")}${P.code ? `<div class="code"><b>${P.code.slice(0, 3)} ${P.code.slice(3)}</b><span id="pl">${""}</span><p>新しいPCの「はじめに」で、この番号を打つ。使えるのは1回だけ。</p></div>` : ""}${P.err ? `<p class="err" role="alert">${esc(P.err)}</p>` : ""}<div class="two-b"><button class="line" data-act="newPc" data-k="newpc"${S.link === "ok" ? "" : " disabled"}>${P.code ? "番号を出し直す" : "PCを足す"}</button></div>`;
/* 設定 */
const tog = (k, t, d) => `<label class="tog"><span><b>${t}</b><small>${d}</small></span><input type="checkbox" role="switch" data-set="${k}" data-k="set-${k}"${set[k] ? " checked" : ""}></label>`;
function setPage() {
  put($("p-set"), `<div class="sheet two" data-roll="set"><h1>設定</h1><div><h2>知らせ方</h2><p class="lead">このPCだけの設定。スマホとほかのPCは変わらない。</p>${tog("notif", "Windowsの通知", "目標に届いたら、画面の右下に出す")}${tog("widget", "小窓", "右下に、値段と語り手をいつも出しておく")}${tog("pick", "PICKUPも通知する", "120%を超えた品。同じ品は6時間に1回まで")}${tog("boot", "パソコンと一緒に始める", "起動すると、小窓だけを出す")}
<h2>行けない駅</h2><p class="lead">選んだ駅は、このPCの順位とPICKUPに入れない。</p><div class="chips">${Object.keys(STS).map((s) => `<button data-act="off" data-s="${s}" data-k="o-${s}" aria-pressed="${set.off.includes(s)}">${esc(STS[s])}</button>`).join("")}</div></div>
<div><h2>見張り役</h2><dl><dt>つながり</dt><dd>${S.link === "ok" ? "つながっている" : esc(WHY[S.link] || "待っている")}</dd><dt>最後に相場を読んだ時刻</dt><dd>${S.status.read ? hm(S.status.read) : "まだ"}</dd><dt>スマホの登録</dt><dd>${S.device ? "済み" : "まだ"}</dd><dt>値段の記録</dt><dd>${S.since ? `${new Date(S.since * 864e5).toLocaleDateString("ja-JP", { timeZone: "UTC", month: "long", day: "numeric" })}から` : "まだ"}</dd></dl><div class="two-b"><button class="line" data-act="poll">いま確かめる</button>${B?.app ? '<button class="line" data-act="relink">つなぎ直す</button>' : ""}</div>
${pcBox()}
<h2>使ったもの</h2><ul class="cr"><li>値段と商品名：相場チェッカー（drakontia/ResonanceRateChecker、GPL-3.0）</li><li>絵印：game-icons.net の Lorc、Delapouite（CC BY 3.0、色を変えた）</li><li>書体：Zen Antique、しっぽり明朝（SIL OFL 1.1）</li><li>PixiJS、pixi-filters、RBush（MIT）、d3-zoom、d3-selection（ISC）</li><li>語り手、風景、月、地図、駅の影絵は自作。ゲームの絵は使っていない</li></ul>${B?.app ? '<button class="line" data-act="lic">条件の全文を開く</button>' : ""}<h2>版</h2><p class="upd">いまの版 ${VERSION}${{ off: "", none: "。新しい版はない", look: "。新しい版を探している", load: `。新しい版 ${U.v} を落としている`, ready: `。新しい版 ${U.v} を落とし終えた`, fail: "。新しい版を探せなかった" }[U.s]}</p>${U.s === "ready" ? '<button class="main" data-act="install">入れ直す</button>' : U.s === "none" || U.s === "fail" ? '<button class="line" data-act="find">新しい版を探す</button>' : ""}</div></div>`);
  if ($("pl")) $("pl").textContent = rest();
}
/* 足す、直す */
let W = null;

function form() {
  if (!W) { $("form").className = ""; put($("form"), ""); return; }
  $("form").className = "on";
  const q = fold(W.q), list = W.name ? offers(S.prices, IT, W.name, W.sd, now()) : [], gl = W.name ? [] : goods(S.prices, IT, W.sd, now()).filter((g) => !q || fold(g.name).includes(q)).slice(0, 60), o = offerOf(list), any = nearest(list, W), t = Number(W.t), good = t > 0 && t < (W.u ? 1000 : 1e8) && (!W.u || Number.isInteger(t)), v = o ? (W.u ? o.q : o.v) : null, now_ = good && v && (W.op === "ge" ? v >= t : v <= t);
  put($("form"), `<div class="dim" data-act="close"></div><div class="panel" role="dialog" aria-modal="true" aria-label="見張りを${W.id ? "直す" : "足す"}"><h2>見張りを${W.id ? "直す" : "足す"}</h2><button class="x" data-act="close" aria-label="閉じる">×</button><div class="body" data-roll="f">
<div class="sw" role="group" aria-label="売るか買うか"><button data-act="fsd" data-v="sell" data-k="fs" aria-pressed="${W.sd === "sell"}">売る</button><button data-act="fsd" data-v="buy" data-k="fb" aria-pressed="${W.sd === "buy"}">買う</button></div>
<h3>何を</h3>${W.name ? `<button class="got" data-act="fname" data-k="fname"><b>${esc(W.name)}</b><small>変える</small></button>` : `<label class="find">${icon("find")}<input id="fq" data-k="fq" placeholder="商品名を打つ" value="${esc(W.q)}" autocomplete="off"></label><div class="fl" data-roll="fg">${gl.map((g) => `<button data-act="fgood" data-name="${esc(g.name)}"><span>${esc(g.name)}</span><b>${n(g.v)}</b>${pct(g.q, null)}</button>`).join("") || '<p class="quiet">見つからない</p>'}</div>`}
${W.name ? `<h3>どこで</h3><div class="fl st" data-roll="fs">${(S.any && list.length) || W.s === ANY ? `<button class="any" data-act="fst" data-s="${ANY}" data-i="${W.s === ANY ? W.i : list[0].i}" data-k="fst-any" aria-pressed="${W.s === ANY}"><span>どこかの駅<small>どこか1つでも届いたら</small></span>${any ? `<b>${n(any.v)}</b>${pct(any.q, any.rise)}` : "<b>不明</b>"}</button>` : ""}${list.map((x) => `<button data-act="fst" data-s="${x.s}" data-i="${x.i}" data-k="fst-${x.s}" aria-pressed="${x.s === W.s}"><span>${esc(sta(x.s))}</span><b>${n(x.v)}</b>${pct(x.q, x.rise)}</button>`).join("")}${W.s && W.s !== ANY && !o ? `<button aria-pressed="true"><span>${esc(sta(W.s))}</span><b>不明</b></button>` : ""}</div>` : ""}
${W.s ? `<h3>いくらになったら</h3><div class="sw sm" role="group" aria-label="値段かパーセントか"><button data-act="fu" data-v="" data-k="fu0" aria-pressed="${!W.u}">値段</button><button data-act="fu" data-v="pct" data-k="fu1" aria-pressed="${W.u === "pct"}">パーセント</button></div><div class="goal"><input id="ft" data-k="ft" inputmode="decimal" value="${esc(W.t)}" aria-label="目標">${W.u ? "<span>%</span>" : ""}<div class="sw sm" role="group" aria-label="以上か以下か"><button data-act="fop" data-v="ge" data-k="fo0" aria-pressed="${W.op === "ge"}">以上</button><button data-act="fop" data-v="le" data-k="fo1" aria-pressed="${W.op === "le"}">以下</button></div></div>
<div class="tell">${good ? `${esc(W.name)}が、${W.s === ANY ? "どこか1つの駅" : esc(sta(W.s))}で<br>${num({ u: W.u }, t)} ${word(W.op)}になったら、お知らせいたします。${now_ ? "<br>もう届いております。" : ""}` : "待つ数を、お聞かせください。"}</div>` : ""}</div>
<div class="foot">${W.err ? `<p class="err">${esc(W.err)}</p>` : ""}<button class="line" data-act="close">やめる</button><button class="main" data-act="save" data-k="save"${W.s && good && !W.busy ? "" : " disabled"}>${W.id ? "直す" : "見張りを始める"}</button></div></div>`);
}
const offerOf = (list) => (W.s === ANY ? nearest(list, W) : list.find((x) => x.s === W.s));
const suggest = () => { W.op = W.sd === "sell" ? "ge" : "le"; const o = offerOf(offers(S.prices, IT, W.name, W.sd, now())); if (o) { W.i = o.i; const k = W.sd === "sell" ? 1.05 : 0.95; W.t = String(W.u ? Math.round((o.q ?? 100) * k) : o.v * k >= 100 ? Math.round(o.v * k / 10) * 10 : Math.round(o.v * k)); } };
const openForm = (x = {}) => { W = { id: 0, sd: "sell", name: "", q: "", i: "", s: "", u: "", op: "ge", t: "", on: 1, ...x }; if (W.name && W.s && !W.t) suggest(); draw(); (W.name ? $("form").querySelector(W.s ? "#ft" : "[data-act=fst]") : $("fq"))?.focus(); };
const closeForm = () => { W = null; draw(); };
const bare = ({ p, ps, hit, ev, ...w }) => w;

function draw() {
  if (S.link === "setup" && B) setup(B, null, draw);
  if (tab !== "watch") G = null;
  bar(); for (const [k] of TABS) $("p-" + k).hidden = tab !== k;
  ({ watch, map: mapPage, log: logPage, set: setPage })[tab](); graphBox(); form(); fx?.show(tab === "watch"); map?.show(tab === "map");
}
function go(k, more) { tab = k; G = null; if (k !== "map") F = null; P.sure = ""; draw(); if (k === "set") loadPcs(); if (more) more(); }
const ACT = {
  lic: () => B.licenses(), find: () => B.findUpdate(), install: () => B.install(),
  relink: () => setup(B, set, draw), poll: async () => toast((await B.poll()) ? "見張り役を見てきた" : "見張り役につながらない"),
  see: (d) => { GU = null; keep({ good: d.name }); sd = d.sd || "sell"; st = null; find = ""; go("map"); }, good: (d) => { find = ""; F = null; st = null; keep({ good: d.name }); draw(); },
  graph: (d) => { G = +d.id; GU = null; draw(); $("graph").querySelector('[aria-pressed="true"]')?.focus(); }, ungraph: () => { const id = G; G = null; GU = null; draw(); document.querySelector(`[data-k="g-${id}"]`)?.focus(); },
  gr: (d) => { R = d.v; draw(); }, gu: (d) => { GU = d.v; draw(); }, gmap: () => { const w = S.watches.find((x) => x.id === G); if (!w) return; ACT.see({ name: item(w.i), sd: w.sd }); st = w.s === ANY ? w.ps || null : w.s; draw(); if (st) map.look(st); },
  sd: (d) => { sd = d.v; st = null; draw(); }, st: (d) => { st = st === d.s ? null : d.s; GU = null; draw(); if (st) map.look(st); }, unst: () => { st = null; draw(); }, zin: () => map.by(1.5), zout: () => map.by(1 / 1.5), zfit: () => map.home(),
  off: (d) => { keep({ off: set.off.includes(d.s) ? set.off.filter((x) => x !== d.s) : [...set.off, d.s] }); draw(); },
  newPc: async () => { if (!P.list) await loadPcs(); const r = await B.newCode(); if (r.error !== undefined) { P.code = ""; P.err = FAIL(r.error); } else Object.assign(P, { code: r.code, until: r.until, end: Date.now() / 1000 + r.until - r.now, err: "" }); draw(); },
  askPc: (d) => { P.sure = d.id; draw(); }, keepPc: () => { P.sure = ""; draw(); }, dropPc: async (d) => { const p = P.list.find((x) => x.id === d.id), r = await B.dropPc(d.id); P.sure = ""; takePcs(r); if (r.error === undefined && p) toast(`「${nameOf(p)}」を外した`); draw(); },
  mute: (d) => { const id = +d.id, w = S.watches.find((x) => x.id === id), was = set.mute.includes(id); if (!w) return; keep({ mute: [...set.mute.filter((m) => m !== id && S.watches.some((x) => x.id === m)), ...(was ? [] : [id])] }); toast(was ? `${item(w.i)}を、このPCでも知らせる` : `${item(w.i)}は、このPCでは知らせない。スマホとほかのPCには届く`); draw(); },
  add: () => openForm(), addhere: (d) => openForm({ sd, name: good(), i: d.i, s: d.s }), edit: (d) => { const w = S.watches.find((x) => x.id === +d.id); if (w) openForm({ ...bare(w), u: w.u || "", t: String(w.t), name: item(w.i) }); },
  rest: async (d) => { const w = S.watches.find((x) => x.id === +d.id); if (!w) return; cloud[w.id] = w.on ? "cin" : "cout"; if (!(await B.saveWatch({ ...bare(w), on: w.on ? 0 : 1 }))) { delete cloud[w.id]; toast("つながらず、変えられなかった"); } else toast(`${item(w.i)}を、全部の機器で${w.on ? "休ませた" : "再開した"}`); draw(); setTimeout(() => { delete cloud[w.id]; draw(); }, 1000); },
  drop: async (d) => { const w = S.watches.find((x) => x.id === +d.id); if (!w) return; if (await B.dropWatch(w.id)) { undo = w; toast(`${item(w.i)}の見張りを消した`, ["undo", "元に戻す"]); } else toast("つながらず、消せなかった"); draw(); },
  undo: async () => { const w = undo; undo = null; if (w) toast((await B.saveWatch(bare(w))) ? "元に戻した" : "つながらず、戻せなかった"); },
  close: closeForm, fsd: (d) => { W.sd = d.v; W.s = ""; W.t = ""; W.op = d.v === "sell" ? "ge" : "le"; if (W.name && !offers(S.prices, IT, W.name, W.sd, now()).length) W.name = ""; draw(); }, fname: () => { W.name = ""; W.s = ""; W.t = ""; draw(); $("fq").focus(); }, fgood: (d) => { W.name = d.name; W.s = ""; W.t = ""; draw(); $("form").querySelector("[data-act=fst]")?.focus(); }, fst: (d) => { W.s = d.s; W.i = d.i; suggest(); draw(); $("ft").focus(); $("ft").select(); }, fu: (d) => { W.u = d.v; const op = W.op; suggest(); W.op = op; draw(); }, fop: (d) => { W.op = d.v; draw(); },
  save: async () => { if (W.busy) return; W.busy = 1; W.err = ""; draw(); const old = S.watches.find((w) => w.id === W.id), w = { id: W.id || Date.now(), i: W.i, s: W.s, sd: W.sd, op: W.op, t: Number(W.t), on: old ? old.on : 1, ...(W.u ? { u: W.u } : {}) }; if (!old && S.watches.length >= 50) { W.busy = 0; W.err = "見張りは50件まで。どれかを消してから足す。"; return draw(); } if (await B.saveWatch(w)) { const edit = W.id; W = null; tab = "watch"; draw(); toast(edit ? "直した" : "見張りを始めた"); } else { W.busy = 0; W.err = "つながらず、残せなかった。もう一度押す。"; draw(); } },
};
document.addEventListener("click", (e) => { const t = e.target.closest("[data-tab]"), a = e.target.closest("[data-act]"); if (t) return go(t.dataset.tab); if (a && !a.disabled) return ACT[a.dataset.act]?.(a.dataset); if (F === "find" && !e.target.closest("#side")) { F = null; draw(); } });
document.addEventListener("focusin", (e) => { if (e.target.id === "find" && F !== "find") { F = "find"; cur = 0; draw(); } });
document.addEventListener("input", (e) => { const t = e.target; if (t.isComposing || e.isComposing) return typed(t, false); typed(t, true); });
document.addEventListener("compositionend", (e) => typed(e.target, true));
function typed(t, show) { if (t.id === "find") { find = t.value; cur = 0; } else if (t.id === "fq") W.q = t.value; else if (t.id === "ft") W.t = t.value.normalize("NFKC").replace(/[,\s%]/g, ""); else return; if (show) draw(); }
document.addEventListener("change", (e) => { const k = e.target.dataset?.set; if (k) keep({ [k]: e.target.checked }); });
document.addEventListener("keydown", (e) => {
  if (e.isComposing || !$("setup").hidden) return;
  if (e.key === "f" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (W) return $("fq")?.focus(); go("map"); $("find").focus(); $("find").select(); return; }
  if (e.key === "Escape") { if (W) return closeForm(); if (G) return ACT.ungraph(); if (F === "find") { F = null; find = ""; document.activeElement.blur(); return draw(); } if (st) { st = null; return draw(); } }
  if ((W || G) && e.key === "Tab") { const f = [...(W ? $("form").querySelectorAll(".panel button:not([disabled]),.panel input") : $("graph").querySelectorAll(".graph button,.graph .plot[tabindex]"))], i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f.at(e.shiftKey ? -1 : 0).focus(); } return; }
  if (W && e.key === "Enter" && e.target.id === "ft") { e.preventDefault(); return $("form").querySelector("[data-act=save]:not([disabled])")?.click(); }
  if (W && e.key === "Enter" && e.target.id === "fq") { e.preventDefault(); return $("form").querySelector("[data-act=fgood]")?.click(); }
  if (tab === "map" && !W) {
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (F === "find") { if (d) { e.preventDefault(); cur += d; draw(); } else if (e.key === "Enter") { e.preventDefault(); const o = found()[cur]; if (o) { document.activeElement.blur(); ACT.good(o); } } return; }
    if (d && !e.target.closest("input")) { e.preventDefault(); const l = sideData().list; if (l.length) { const i = l.findIndex((o) => o.s === st); st = l[(i < 0 ? (d > 0 ? 0 : l.length - 1) : (i + d + l.length) % l.length)].s; draw(); map.look(st); $("side").querySelector(".cur")?.scrollIntoView({ block: "nearest" }); } }
  }
});
let B = null, ready; const known = new Promise((r) => { ready = r; });      // 覚えてある設定が届いてから、頼まれた所を開く
 B = connect((s) => { S = s; draw(); }, (x) => { set = { ...DEFAULTS, ...x }; ready(); draw(); });
const jump = () => { const h = decodeURIComponent(location.hash.slice(1)); if (!h) return; history.replaceState(null, "", location.pathname + location.search); const [k, name] = h.split("/"); if (k === "map" && name) ACT.see({ name }); else if (TABS.some((t) => t[0] === k)) go(k); };
await known; addEventListener("hashchange", jump); jump(); B.onUpdate?.((u) => { U = u; draw(); }); B.onGo?.((h) => { location.hash = encodeURIComponent(h); });
setInterval(() => { sayN++; if (tab === "watch") draw(); }, 60000);
// 絵：マウスに合わせて、奥と手前をわずかにずらす
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) $("hero").addEventListener("mousemove", (e) => { const r = $("hero").getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5; $("hero").style.setProperty("--x", x.toFixed(3)); });
atmos($("hero").querySelector(".air"), { fog: 0.2, sparks: 30, from: (w, h) => { const hit = $("hero").className === "hit", ww = h * 0.8, l = w - w * 0.03 - ww; return [{ x: l + ww * (hit ? 0.862 : 0.64), y: h * (hit ? 0.48 : 0.53), w: hit ? 26 : 90, r: h * (hit ? 0.6 : 0.42), a: hit ? 1 : 0.6 }]; } }).then((f) => { fx = f; let c = ""; new MutationObserver(() => { if (c !== $("hero").className) { c = $("hero").className; fx.again(); } }).observe($("hero"), { attributes: true, attributeFilter: ["class"] }); fx.show(tab === "watch"); });
window.__t = { map: () => map, state: () => S };
