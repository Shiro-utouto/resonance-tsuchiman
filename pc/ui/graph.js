// 値動きのグラフの見た目。計算は src/chart.js。線は0〜100の枠で描いて引き伸ばし、字と点はHTMLで重ねる（窓の大きさで字がゆがまない）
import { RANGES, cut, near, path, place, scale, stats, ticks, times, when } from "../src/chart.js";
import { esc, hm, n } from "./common.js";
const live = new Map(), W1 = (k, p) => (p.live ? `いま（${hm(p.t)}の値）` : ((w) => `${k === "d" ? `${w.d}日` : `${w.mo}/${w.d}`} ${w.h}時台`)(when(p.t))), r2 = (x) => Math.round(x * 100) / 100;
const svg = (d, goal, cls) => `<svg class="${cls}" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${goal.map((y) => `<path class="gl" d="M0 ${r2(y)}H100"/>`).join("")}<path class="ln" d="${d}"/></svg>`;

// 一覧の小さい線。最近1日
export function spark(pts, end, goal, u) {
  const c = cut(pts, 1, end); if (c.pts.length < 2) return '<span class="no">値動き</span>';
  const { a, b, out } = scale(c.pts, [goal]), x = (t) => (t - c.from) / (c.end - c.from) * 96 + 1, y = (v) => 100 - (v - a) / (b - a) * 100, z = c.pts.at(-1), d = r2(z.v - c.pts[0].v), long = z.t - c.pts[0].t > 20 * 3600;
  return `<span class="box">${svg(path(c.pts, x, y), goal in out ? [] : [y(goal)], "sv")}<i class="dot" style="left:${r2(x(z.t))}%;top:${r2(y(z.v))}%"></i></span><small>${long ? "1日で" : "記録から"} ${d > 0 ? "+" : d < 0 ? "−" : "±"}${n(Math.abs(d))}${u === "pct" ? "%" : ""}</small>`;
}
// 大きいグラフ。o: {key, pts, end, range, u, goals:[{t, op}], units（値段とパーセントを切り替えられるか）, wait, bad}
export function chart(o) {
  const c = cut(o.pts, RANGES[o.range][0], o.end), s = stats(c.pts), f = (v) => n(v) + (o.u === "pct" ? "%" : ""), sw = (act, v, on, t) => `<button data-act="${act}" data-v="${v}" data-k="${act}-${v}" aria-pressed="${on}">${t}</button>`;
  const head = `<div class="ctl"><div class="sw sm" role="group" aria-label="期間">${Object.entries(RANGES).map(([k, [, t]]) => sw("gr", k, o.range === k, t)).join("")}</div><div class="sw sm" role="group" aria-label="値段かパーセントか">${sw("gu", "", !o.u, "値段")}${sw("gu", "pct", o.u === "pct", "パーセント")}</div></div>`;
  if (!s || o.wait || (o.bad && c.pts.length < 2)) { live.delete(o.key); return `<div class="ch">${head}<div class="plot"><p class="quiet">${o.wait ? "過去の値段を取りに行っている" : o.bad ? "過去の値段を受け取れなかった。1分ほどあとに、もう一度試す" : "まだ記録がない"}</p></div><div class="sm3"></div></div>`; }
  const gs = [...new Map(o.goals.map((g) => [g.t, g])).values()], { a, b, out } = scale(c.pts, gs.map((g) => g.t)), x = (t) => (t - c.from) / (c.end - c.from) * 100, y = (v) => 100 - (v - a) / (b - a) * 100;
  live.set(o.key, { pts: c.pts, x, y, f, range: o.range, from: c.from, end: c.end });
  const side = (g) => { const d = (l) => Math.min(...l.map((p) => Math.abs(p.v - g)), Infinity), m = c.from + (c.end - c.from) * 0.3, q = c.end - (c.end - c.from) * 0.3; return d(c.pts.filter((p) => p.t < m)) >= d(c.pts.filter((p) => p.t > q)) ? "l" : "r"; };
  const dot = (p, k, t) => `<i class="dot ${k}" style="left:${r2(x(p.t))}%;top:${r2(y(p.v))}%">${t ? `<b class="${x(p.t) < 4 ? "l" : x(p.t) > 96 ? "r" : ""}">${t}</b>` : ""}</i>`, cell = (t, p, k) => `<div class="${k}"><dt>${t}</dt><dd>${p ? `<b>${f(p.v)}</b><small>${p.live && t === "いま" ? hm(p.t) + "の値" : W1(o.range, p)}</small>` : "<b>不明</b>"}</dd></div>`;
  const sum = `${RANGES[o.range][1]}の値動き。${s.now ? `いま ${f(s.now.v)}、` : ""}最高 ${f(s.hi.v)}（${W1(o.range, s.hi)}）、最安 ${f(s.lo.v)}（${W1(o.range, s.lo)}）${gs.map((g) => `、目標 ${f(g.t)}`).join("")}`;
  const at = times(c.from, c.end), oneDay = c.end - c.from < 2.5 * 86400;
  return `<div class="ch">${head}<div class="plot" tabindex="0" role="img" aria-label="${esc(sum)}。左右の矢印で1つずつ読む" data-plot="${esc(o.key)}" data-k="plot">
<div class="area">${ticks(a, b).map((v) => `<div class="ty" style="top:${r2(y(v))}%"><span>${f(v)}</span></div>`).join("")}${at.map((t) => { const l = x(t.t); return `<div class="tx${t.day ? " day" : ""}" style="left:${r2(l)}%">${l > 1.5 && l < 98.5 ? `<span>${oneDay && !t.day ? t.h + "時" : `${t.mo}/${t.d}`}</span>` : ""}</div>`; }).join("")}
${svg(path(c.pts, x, y), gs.filter((g) => !(g.t in out)).map((g) => y(g.t)), "")}${gs.map((g) => (g.t in out ? `<span class="gt ${out[g.t]} l">目標 ${f(g.t)} は、この${out[g.t] === "up" ? "上 ↑" : "下 ↓"}</span>` : `<span class="gt ${side(g.t)}${y(g.t) < 14 ? " un" : ""}" style="top:${r2(y(g.t))}%">目標 ${f(g.t)}</span>`)).join("")}
${s.hi.v > s.lo.v ? dot(s.hi, "hi", "高") + dot(s.lo, "lo", "安") : ""}${s.now ? dot(s.now, "nw") : ""}<div class="hair" hidden></div><div class="tip" role="status" hidden></div></div></div>
<dl class="sm3">${cell("いま", s.now, "now")}${cell("最高", s.hi, "")}${cell("最安", s.lo, "")}<div class="mt"><dt>${RANGES[o.range][1]}の中での位置</dt><dd>${s.now ? `<b>${place(s.pos)}</b>${s.pos === null ? "" : `<small>下から ${Math.round(s.pos * 100)}%</small>`}<em>${s.pos === null ? "" : `<u style="left:${r2(s.pos * 100)}%"></u>`}</em>` : "<b>不明</b>"}</dd></div></dl>
${c.short || o.bad ? `<p class="nt">${o.bad ? "新しい記録を受け取れず、前に受け取った分を出している" : `記録は${((w) => `${w.mo}月${w.d}日`)(when(o.pts[0].t))}から。たまった分だけを出している`}</p>` : ""}</div>`;
}
// 指した所の値を出す
function point(el, k) {
  const g = live.get(el.dataset.plot), p = g?.pts[k], h = el.querySelector(".hair"), t = el.querySelector(".tip"); if (!h) return; h.hidden = t.hidden = !p; el.dataset.at = p ? k : ""; if (!p) return;
  const l = g.x(p.t); h.style.left = l + "%"; h.style.setProperty("--y", g.y(p.v) + "%"); t.className = "tip" + (l > 60 ? " r" : ""); t.style.left = l + "%"; t.replaceChildren(Object.assign(document.createElement("b"), { textContent: g.f(p.v) }), Object.assign(document.createElement("small"), { textContent: W1(g.range, p) }));
}
let on = null;
document.addEventListener("mousemove", (e) => {
  const el = e.target.closest?.(".plot[data-plot]"); if (on && on !== el) { if (on.isConnected) point(on, -1); on = null; } if (!el) return; on = el;
  const g = live.get(el.dataset.plot), r = el.querySelector(".area").getBoundingClientRect(); if (g) point(el, near(g.pts, g.from + (e.clientX - r.left) / r.width * (g.end - g.from)));
});
document.addEventListener("focusout", (e) => { if (e.target.matches?.(".plot[data-plot]")) point(e.target, -1); });
document.addEventListener("keydown", (e) => {
  const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key], el = e.target.closest?.(".plot[data-plot]"); if (!d || !el) return; e.preventDefault();
  const g = live.get(el.dataset.plot), k = el.dataset.at ? Number(el.dataset.at) : null; if (g) point(el, k === null ? g.pts.length - 1 : Math.max(0, Math.min(g.pts.length - 1, k + d)));
});
