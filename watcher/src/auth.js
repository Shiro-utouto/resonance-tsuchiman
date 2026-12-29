// だれが何をしてよいか。
//   phone スマホが自分で作って登録した鍵 / app 配布したAPKに入っている鍵 / pc PC版の鍵（PC_KEY か、番号で足したPCが自分で作った鍵） / new 番号で足してもらうPC（鍵なし） / admin 登録のやり直しと、置いたあとの確かめ専用
// app の鍵は、phone が登録されたあとは更新の確認にしか使えない。

import { idOf } from "./pair.js";
const enc = new TextEncoder();
export const digest = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))].map((x) => x.toString(16).padStart(2, "0")).join("");
export const same = (a, b) => { if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false; let d = 0; for (let k = 0; k < a.length; k++) d |= a.charCodeAt(k) ^ b.charCodeAt(k); return d === 0; };

const UPDATE = ["GET /update", "GET /update/apk"];
const PHONE = [...UPDATE, "GET /state", "GET /prices", "PUT /watches", "PUT /token", "POST /test", "POST /retry"];
const MAY = {
  phone: [...PHONE, "PUT /key"],     // 登録の答えが届かなかったとき、同じ鍵でもう一度送れる
  app: [...PHONE, "PUT /key"],
  old: UPDATE,
  pc: ["GET /pc", "GET /prices", "GET /history", "PUT /watch", "POST /watch/delete", "GET /pcs", "POST /pcs/new", "POST /pcs/drop"],
  new: ["POST /pair"],
  admin: ["POST /key/reset", "GET /state", "GET /prices"],
};
export const may = (role, method, path) => Boolean(MAY[role]?.includes(`${method} ${path}`));

// book: 登録ずみの鍵の指紋 {phone, pcs} を返す関数。鍵の形をしていないものには呼ばない
// → {role, me}。me は PC の名札（PC_KEY で来たPCは "key"）
export async function whoIs(method, path, header, env, book) {
  if (method === "POST" && path === "/pair") return { role: "new", me: null };   // 鍵がまだないので、番号だけで確かめる（core.js）
  const none = { role: null, me: null };
  const key = /^Bearer ([0-9a-f]{64})$/.exec(header ?? "")?.[1];
  if (!key) return none;
  const h = await digest(key), is = async (k) => typeof k === "string" && k.length >= 32 && same(h, await digest(k));   // 鍵が入っていないうちは、だれも通さない
  if (await is(env.PC_KEY)) return { role: "pc", me: "key" };
  if (await is(env.ADMIN_KEY)) return { ...none, role: "admin" };
  const app = await is(env.APP_KEY), { phone, pcs } = await book();
  if (phone && same(h, phone)) return { ...none, role: "phone" };
  if (pcs.some((m) => same(h, m))) return { role: "pc", me: idOf(h) };
  return app ? { ...none, role: phone ? "old" : "app" } : none;
}
