// アプリの裏側の計算。Electron には触らない
import { pickup } from "./logic.js";
export const DEFAULTS = { off: [], mute: [], notif: true, widget: true, pick: false, boot: false, good: "" };
export const AGAIN = 6 * 3600;                       // 同じ商品のPICKUPを、もう一度知らせるまで
// 画面から来た設定は、知っている項目の、正しい形のものだけ受け取る
export function cleanSet(x, stations) {
  const o = {};
  for (const k of ["notif", "widget", "pick", "boot"]) if (typeof x?.[k] === "boolean") o[k] = x[k];
  if (Array.isArray(x?.off)) o.off = [...new Set(x.off)].filter((s) => typeof s === "string" && Object.hasOwn(stations, s));
  if (Array.isArray(x?.mute)) o.mute = [...new Set(x.mute)].filter((i) => Number.isSafeInteger(i) && i > 0).slice(-200);   // このPCでは知らせない見張り
  if (typeof x?.good === "string" && x.good.length <= 80) o.good = x.good;
  return o;
}
// 見張り役の住所の形。よければ {url}、だめなら {error}
export function cleanUrl(url, local = false) {
  let u; try { u = new URL(String(url ?? "").trim().replace(/^(?!https?:)/i, "https://")); } catch { return { error: "住所の形が違う。" }; }
  if (u.protocol !== "https:" && !(local && u.protocol === "http:" && u.hostname === "127.0.0.1")) return { error: "住所は https:// で始まるものを入れる。" };
  if (u.username || u.password || !(u.hostname.includes("."))) return { error: "住所の形が違う。" };
  return { url: u.origin };
}
// 住所と鍵。よければ {url, key}
export function cleanLink(url, key, local = false) {
  const u = cleanUrl(url, local), k = String(key ?? "").trim(); if (u.error) return u;
  if (!/^[0-9a-f]{64}$/.test(k)) return { error: "鍵の形が違う。0〜9とa〜fの64文字。" };
  return { url: u.url, key: k };
}
// 打った番号。全角や、間の空きがあってもよい。違えば null
export const cleanCode = (x) => { const c = String(x ?? "").normalize("NFKC").replace(/[\s-]/g, ""); return /^[0-9]{6}$/.test(c) ? c : null; };
// このPCで知らせる分だけにする
export const loud = (events, mute) => events.filter((e) => !mute.includes(e.id));
// 画面から来た見張りの、通してよい形だけ
export const cleanWatch = (w) => ({ id: Number(w?.id), i: String(w?.i), s: String(w?.s), sd: w?.sd === "buy" ? "buy" : "sell", op: w?.op === "le" ? "le" : "ge", t: Number(w?.t), on: w?.on ? 1 : 0, ...(w?.u === "pct" ? { u: "pct" } : {}) });
// 値段の記録の頼み方。1つの商品名と向きの、31日まで。駅を決めなければ全部の駅。形が違えば null
export function cleanAsk(x) {
  if (typeof x?.name !== "string" || !x.name || x.name.length > 80 || (x.s !== undefined && !/^[0-9]{1,10}$/.test(x.s ?? ""))) return null;
  return String(new URLSearchParams({ name: x.name, ...(x.s === undefined ? {} : { s: x.s }), sd: x.sd === "buy" ? "buy" : "sell", days: Math.min(31, Math.max(1, Math.floor(Number(x.days)) || 1)) }));
}
const n = (x) => x.toLocaleString("ja-JP");
// 届いた知らせを、通知の文にする。たくさんある時は1つにまとめる
export function letters(events, names, away = false) {
  const item = (e) => names.items[e.i] ?? "商品 " + e.i, at = (s) => names.stations[s] ?? "駅 " + s, sta = (e) => at(e.s) + (e.more?.length ? ` ほか${e.more.length}駅` : "");
  // 「どこかの駅」で同時に届いた分。3駅まで並べる
  const all = (e) => [[e.s, e.v, e.q], ...(e.more ?? [])], one = ([s, v, q]) => `${at(s)}で ${n(v)}${q ? `（${q}%）` : ""}`;
  if (events.length > 3 || (away && events.length > 1)) return [{ title: `${away ? "留守の間に" : ""}${events.length}件が届いた`, body: events.slice(-3).reverse().map((e) => `${item(e)} ${n(e.v)}（${sta(e)}）`).join("\n"), go: "log" }];
  return events.map((e) => ({ title: `${item(e)}が${e.more?.length ? `${all(e).length}つの駅で` : ""}届いた`, body: `${all(e).slice(0, 3).map(one).join("、")}${all(e).length > 3 ? `、ほか${all(e).length - 3}駅` : ""}。目標は ${e.u === "pct" ? e.t + "%" : n(e.t)} ${e.op === "ge" ? "以上" : "以下"}`, go: e.sd === "buy" ? "log" : "map/" + item(e) }));
}
// PICKUPの通知。told は {商品名: 前に知らせた時刻}。→ {letter, told}
export function pickLetter(prices, names, off, told, now) {
  const keep = Object.fromEntries(Object.entries(told ?? {}).filter(([, t]) => now - t < AGAIN)), add = pickup(prices, names.items, off, now).filter((p) => !(p.name in keep));
  if (!add.length) return { letter: null, told: keep };
  return { letter: { title: "いま高い", body: add.map((p) => `${p.name} ${n(p.v)}（${p.q}%、${names.stations[p.s] ?? p.s}）`).join("\n"), go: "map/" + add[0].name }, told: { ...keep, ...Object.fromEntries(add.map((p) => [p.name, now])) } };
}
// 小窓の置き場所。覚えた場所が今の画面のどこかに入っていればそこ、なければ右下
export function spot(pos, areas, main, w, h, gap = 16) {
  if (pos && areas.some((a) => pos.x >= a.x - 8 && pos.y >= a.y - 8 && pos.x + w <= a.x + a.width + 8 && pos.y + h <= a.y + a.height + 8)) return { x: Math.round(pos.x), y: Math.round(pos.y) };
  return { x: Math.round(main.x + main.width - w - gap), y: Math.round(main.y + main.height - h - gap) };
}
// 開いてよい行き先
export const cleanGo = (g) => (typeof g === "string" && /^(watch|map|log|set)(\/.{1,80})?$/u.test(g) ? g : "watch");
