// 地図。地面、山、霧の3枚と路線は拡大縮小し、名札はいつも読める大きさのまま、重ならない所に置き直す
import { select } from "d3-selection";
import { zoom, zoomIdentity } from "d3-zoom";
import RBush from "rbush";
import { GEO, RAIL, WORLD } from "./geo.js";
import { station } from "./stations.js";
import { esc, hm, n, pct } from "./common.js";
import { atmos } from "./atmos.js";
const [X0, Y0, W, H] = WORLD, IDS = Object.keys(GEO).sort((a, b) => GEO[a][1] - GEO[b][1]), mix = (a, b, k) => Math.round(a + (b - a) * k);
const ruler = document.createElement("canvas").getContext("2d");
const wide = (t, f) => { ruler.font = f; return ruler.measureText(t).width; };

export function makeMap(host, names, onPick) {
  host.innerHTML = `<div class="world" style="width:${W}px;height:${H}px"><img src="art/map-ground.webp" alt=""><img src="art/map-mid.webp" alt=""><svg viewBox="${X0} ${Y0} ${W} ${H}"><g fill="none">${RAIL.map((d) => `<path d="${d}" stroke="#080505" stroke-width="20"/>`).join("")}${RAIL.map((d) => `<path d="${d}" stroke="#6d4a30" stroke-width="15" stroke-dasharray="4 11"/><path d="${d}" stroke="#d3a566" stroke-width="8"/><path d="${d}" stroke="#1d1210" stroke-width="4.500"/>`).join("")}</g></svg><img class="mist" src="art/map-fog.webp" alt=""><svg class="sts" viewBox="${X0} ${Y0} ${W} ${H}"></svg></div><div class="air"></div><div class="tags"></div>`;
  const world = host.querySelector(".world"), sts = host.querySelector(".sts"), tags = host.querySelector(".tags"), mist = host.querySelector(".mist"), tree = new RBush();
  let t = zoomIdentity, data = { list: [], off: [], sel: null }, moved = false, fx = null, low = 0;      // low は、下に出ている札が隠す高さ
  const fit = () => Math.min(host.clientWidth / 3260, host.clientHeight / 1840);
  const scr = (s) => [t.applyX(GEO[s][0] - X0), t.applyY(GEO[s][1] - Y0)];
  const z = zoom().scaleExtent([0.2, 1.4]).on("zoom", (e) => { t = e.transform; moved ||= Boolean(e.sourceEvent); host.classList.toggle("grab", e.sourceEvent?.type === "mousemove"); place(); }).on("end", () => host.classList.remove("grab"));
  const sel = select(host).call(z).on("dblclick.zoom", null);
  function home(smooth) {
    const k = fit(); z.scaleExtent([k, 1.4]).translateExtent([[-300, -250], [W + 300, H + 250]]).extent([[0, 0], [host.clientWidth, host.clientHeight]]);
    const to = zoomIdentity.translate(host.clientWidth / 2 - (360 - X0) * k, host.clientHeight / 2 - (250 - Y0) * k).scale(k); moved = false; glide(to, smooth);
  }
  // 決めた所へ、なめらかに動かす
  let anim = 0;
  function glide(to, smooth) {
    cancelAnimationFrame(anim); if (!smooth || matchMedia("(prefers-reduced-motion: reduce)").matches) return sel.call(z.transform, to);
    const a = t, t0 = performance.now(); const go = (now) => { const p = Math.min(1, (now - t0) / 420), e = 1 - (1 - p) ** 3; sel.call(z.transform, zoomIdentity.translate(a.x + (to.x - a.x) * e, a.y + (to.y - a.y) * e).scale(a.k + (to.k - a.k) * e)); if (p < 1) anim = requestAnimationFrame(go); }; anim = requestAnimationFrame(go);
  }
  const by = (f) => { const c = [host.clientWidth / 2, host.clientHeight / 2], k = Math.max(z.scaleExtent()[0], Math.min(1.4, t.k * f)), p = t.invert(c); moved = true; glide(zoomIdentity.translate(c[0] - p[0] * k, c[1] - p[1] * k).scale(k), true); };
  function look(s) { if (!GEO[s]) return; const [x, y] = scr(s), m = 90, h = host.clientHeight - low; if (x > m && y > m && x < host.clientWidth - m && y < h - (low ? 24 : m)) return; moved = true; glide(zoomIdentity.translate(host.clientWidth / 2 - (GEO[s][0] - X0) * t.k, h / 2 + (low ? 30 : 0) - (GEO[s][1] - Y0) * t.k).scale(t.k), true); }
  // 下の札に隠れる駅も、その上まで動かせるようにする
  function lift(px) { if (low === px) return; low = px; z.translateExtent([[-300, -250], [W + 300, H + 250 + (px ? 2200 : 0)]]); }

  function draw() {                                           // 建物と灯り
    const go = data.list.filter((o) => !data.off.includes(o.s)), top = go[0]?.s, a = go[0]?.v, b = go.at(-1)?.v, m = Object.fromEntries(go.map((o, k) => [o.s, { L: a === b ? 1 : (o.v - b) / (a - b), k }]));
    data.rank = m; data.top = top;
    sts.innerHTML = `<defs><radialGradient id="gl"><stop offset="0" stop-color="#ffb457" stop-opacity=".8"/><stop offset="1" stop-color="#e06a22" stop-opacity="0"/></radialGradient><linearGradient id="beam" y1="1" y2="0" x2="0"><stop offset="0" stop-color="#ffcf80" stop-opacity=".6"/><stop offset="1" stop-color="#ff9b3d" stop-opacity="0"/></linearGradient><filter id="bl" x="-60%" y="-10%" width="220%" height="120%"><feGaussianBlur stdDeviation="16 4"/></filter></defs>` + [...IDS].sort((p, q) => (p === top) - (q === top)).map((s) => {
      const r = m[s], one = s === top, L = r?.L ?? 0, q = one ? 3.4 : 2.3 + 0.45 * L, lit = r ? `rgb(${mix(130, 255, L)},${mix(72, 218, L)},${mix(36, 140, L)})` : null, hot = r && r.k < 3;
      return `<g transform="translate(${GEO[s][0]} ${GEO[s][1]})"${data.off.includes(s) ? ' opacity=".45"' : ""}>${one ? '<path class="beam" d="M-60 0L-105-440H105L60 0Z" fill="url(#beam)" filter="url(#bl)"/>' : ""}${r ? `<ellipse rx="${one ? 210 : hot ? 130 : 80}" ry="${one ? 80 : hot ? 50 : 30}" fill="url(#gl)" opacity="${one ? 1 : hot ? 0.62 : 0.1 + 0.2 * L}"/>` : ""}${s === data.sel ? '<circle r="26" cy="6" fill="none" stroke="#ffe0a0" stroke-width="5"/>' : ""}<g transform="scale(${q})">${station(s, lit)}</g><circle cy="6" r="9" fill="#e9c27e" stroke="#0a0606" stroke-width="4"/></g>`;
    }).join("");
  }
  // 名札。近い所から順に試し、ほかの名札や建物に重ならず、隣の駅の名札に見えない所を選ぶ。離して置く時は細い線でつなぐ。どこにも置けなければ値段だけにする
  function place() {
    world.style.transform = `translate(${t.x}px,${t.y}px) scale(${t.k})`; mist.style.opacity = Math.max(0.25, 1.15 - t.k); tree.clear();
    const near = t.k > fit() * 1.7, k = t.k, bw = 66 * k, bh = 118 * k, all = Object.fromEntries(data.list.map((o) => [o.s, o]));
    const boxes = Object.fromEntries(IDS.map((s) => { const [x, y] = scr(s), g = s === data.top ? 1.4 : 1; return [s, { minX: x - bw * g, minY: y - bh * g, maxX: x + bw * g, maxY: y + 14 * k, s }]; })); tree.load(Object.values(boxes));
    const over = (b, s) => tree.search(b).reduce((a, o) => (o.s === s ? a : a + (Math.min(b.maxX, o.maxX) - Math.max(b.minX, o.minX)) * (Math.min(b.maxY, o.maxY) - Math.max(b.minY, o.minY))), 0);
    const order = [...IDS].sort((a, b) => (b === data.sel) - (a === data.sel) || (data.rank[a]?.k ?? 99) - (data.rank[b]?.k ?? 99)); let out = "", lines = "";
    // 名札の真ん中から見て、いちばん近い駅が自分かどうか
    const at = IDS.map((s) => [s, ...scr(s)]), mine = (b, s) => { const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, d = (p) => Math.hypot(p[1] - cx, p[2] - bh * 0.4 - cy), me = d(at.find((p) => p[0] === s)); return at.every((p) => p[0] === s || d(p) > me); };
    for (const s of order) {
      const [x, y] = scr(s), o = all[s], one = s === data.top, off = data.off.includes(s), fs = one ? 17 : 13, ps = one ? 26 : 15, nm = names[s], pr = o ? n(o.v) : "値段なし";
      const nw = wide(nm, `700 ${fs}px "Shippori Mincho"`) + 6, pw = wide(pr, `400 ${ps}px "Zen Antique"`) + 6, more = near && o, mw = more ? 104 : 0;
      const full = [Math.max(nw, pw, mw), fs + ps + (more ? 22 : 6)], tiny = [pw, ps + 4]; let pick = null;
      for (const [q, [w, h]] of [full, tiny].entries()) {
        const spots = [[x - w / 2, y + 10 * k + 3, "m"], [x + bw + 3, y - bh / 2 - h / 2, "l"], [x - bw - w - 3, y - bh / 2 - h / 2, "r"], [x + bw * 0.6, y + 4, "l"], [x - bw * 0.6 - w, y + 4, "r"], [x - w / 2, y - bh - h + 4, "m"], ...[26, 46, 66].flatMap((d) => [0, -0.45, 0.45, -0.8, 0.8].flatMap((f) => [[x - w / 2 + f * w, y + 10 * k + d, "m", d], [x - w / 2 + f * w, y - bh - h - d + 12, "m", d]]))];
        for (const [i, [l, u, c, far]] of spots.entries()) { const b = { minX: l, minY: u, maxX: l + w, maxY: u + h, s }, v = over(b, s) + (far ? 30 + far * 0.4 + Math.abs(l + w / 2 - x) * 0.1 : i * 5 + (mine(b, s) ? 0 : 200)) + q * 90 + (x > 0 && x < host.clientWidth ? 40 * (Math.max(0, 6 - b.minX) + Math.max(0, b.maxX + 6 - host.clientWidth)) : 0); if (!pick || v < pick.v) pick = { v, b, c, q, far }; }
        if (pick.v < 90) break;
      }
      tree.insert(pick.b); if (pick.far) { const b = pick.b, up = b.minY < y; lines += `<path d="M${x.toFixed(1)} ${(up ? y - bh : y + 4).toFixed(1)}L${Math.max(b.minX + 8, Math.min(b.maxX - 8, x)).toFixed(1)} ${(up ? b.maxY : b.minY + 2).toFixed(1)}"/>`; }
      out += `<button class="tag ${pick.c}${one ? " one" : ""}${off ? " off" : ""}${s === data.sel ? " on" : ""}" data-s="${s}" style="left:${pick.b.minX.toFixed(1)}px;top:${pick.b.minY.toFixed(1)}px;width:${(pick.b.maxX - pick.b.minX).toFixed(1)}px" aria-label="${esc(nm)} ${esc(pr)}${off ? " 行けない駅" : ""}">${pick.q ? "" : `<b>${esc(nm)}</b>`}<span>${pr}</span>${more && !pick.q ? `<small>${pct(o.q, o.rise)} ${hm(o.ti)}</small>` : ""}</button><i class="hot" data-s="${s}" style="left:${(x - bw).toFixed(1)}px;top:${(y - bh).toFixed(1)}px;width:${(2 * bw).toFixed(1)}px;height:${(bh + 12 * k).toFixed(1)}px"></i>`;
    }
    const f = document.activeElement?.closest?.(".tags") ? document.activeElement.dataset.s : null; tags.innerHTML = `<svg class="wires">${lines}</svg>${out}`; if (f) tags.querySelector(`button[data-s="${f}"]`)?.focus({ preventScroll: true });
    fx?.again();
  }
  tags.addEventListener("click", (e) => { const s = e.target.closest("[data-s]")?.dataset.s; if (s) onPick(s); });
  new ResizeObserver(() => { if (host.clientWidth) moved ? place() : home(); }).observe(host);
  atmos(host.querySelector(".air"), { fog: 0.16, sparks: 14, from: () => { if (!data.top) return []; const [x, y] = scr(data.top); return [{ x, y: y - 50 * t.k, w: 120 * t.k, r: 260 * t.k, a: 0.7 }]; } }).then((f) => { fx = f; fx.show(host.offsetParent !== null); });
  return { set(d) { const top = data.top; data = { ...data, ...d }; draw(); place(); if (data.top !== top && data.top && moved) look(data.top); }, home: () => { home(true); if (low) { const px = low; low = 0; lift(px); } }, by, look, lift, show: (v) => fx?.show(v), boxes: () => [...tags.querySelectorAll("button")].map((b) => { const r = b.getBoundingClientRect(); return [b.textContent, r.left, r.top, r.right, r.bottom]; }) };
}
