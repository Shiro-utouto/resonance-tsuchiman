// 2つの窓で使う、字と月の出し方
import { ANY, phase, valueOf } from "../src/logic.js";
export const $ = (i) => document.getElementById(i);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
export const n = (x) => (Math.round(x * 100) / 100).toLocaleString("ja-JP");
export const hm = (t) => { const d = new Date(t * 1000); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
export const pct = (q, rise) => (q ? `<i class="pc${q > 100 ? " up" : q < 100 ? " dn" : ""}">${q}%${rise === null || rise === undefined ? "" : rise ? '<var aria-label="上がり">▲</var>' : '<var aria-label="下がり">▼</var>'}</i>` : "");
// 見張りの駅。「どこかの駅」なら、いま目標にいちばん近い駅を添える
export const placeOf = (w, sta) => (w.s === ANY ? `どこかの駅${w.ps ? `<small>いま ${esc(sta(w.ps))}</small>` : ""}` : esc(sta(w.s)));
export const num = (w, v) => (w.u === "pct" ? v + "%" : n(v));
export const word = (op) => (op === "ge" ? "以上" : "以下");
export const moon = (ph, on = 1, cloud = "", hush = false) => `<span class="moon ${ph}${hush ? " hush" : ""}" aria-hidden="true">${on && ph === "hit" && !hush ? '<i class="ring"></i>' : ""}<img src="art/moon-${ph}.webp" alt="">${!on || cloud === "cout" ? `<img src="art/cloud.webp" alt="" class="cloud ${cloud}">` : ""}</span>`;
export const left = (w) => { const v = valueOf(w, w.p), ph = phase(w, v); return { v, ph, text: !w.on ? "休み中" : ph === "none" ? "値段なし" : ph === "hit" ? "届いた" : `あと ${num(w, Math.round(Math.abs(v - w.t) * 100) / 100)}` }; };
// 中身が変わった時だけ描き直し、打ち込み中の場所と巻いた位置を保つ
export function put(el, html) {
  if (el._h === html) return false;
  const a = document.activeElement, k = el.contains(a) ? a.dataset?.k : null, sel = k && a.selectionStart !== undefined ? [a.selectionStart, a.selectionEnd] : null, top = [...el.querySelectorAll("[data-roll]")].map((x) => [x.dataset.roll, x.scrollTop]);
  el.innerHTML = html; el._h = html;
  for (const [r, y] of top) { const x = el.querySelector(`[data-roll="${r}"]`); if (x) x.scrollTop = y; }
  if (k) { const b = [...el.querySelectorAll("[data-k]")].find((x) => x.dataset.k === k); if (b) { b.focus({ preventScroll: true }); if (sel) try { b.setSelectionRange(...sel); } catch { /* 選べない欄 */ } } }
  return true;
}
