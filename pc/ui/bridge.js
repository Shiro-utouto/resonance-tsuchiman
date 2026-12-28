// 画面と裏側のつなぎ。アプリでは window.pc（preload）が裏側の Feed とつなぐ。試し版では、このページの中で動かす
import { Feed } from "../src/feed.js";
export const DEFAULTS = { off: [], notif: true, widget: true, pick: false, boot: false, good: "" };
export function connect(onState, onSet) {
  if (window.pc) { window.pc.on(onState, onSet); return window.pc; }
  let set = { ...DEFAULTS, ...JSON.parse(localStorage.getItem("set") || "{}") };
  const call = async (m, p, b) => { const r = await fetch(p, { method: m, body: b ? JSON.stringify(b) : undefined }); return [r.status, await r.json()]; };
  const feed = new Feed({ call, onChange: onState });
  onSet(set); feed.start();
  addEventListener("storage", () => { set = { ...DEFAULTS, ...JSON.parse(localStorage.getItem("set") || "{}") }; onSet(set); });
  return {
    app: false, saveWatch: (w) => feed.saveWatch(w), dropWatch: (id) => feed.dropWatch(id), poll: () => feed.poll(), retry: () => feed.change("POST", "/retry", {}),
    saveSet: (x) => { set = { ...set, ...x }; localStorage.setItem("set", JSON.stringify(set)); onSet(set); }, open: (to) => window.open("index.html#" + encodeURIComponent(to), "main"), menu: () => {},
  };
}
