// PCを番号で足す。番号は短いので、10分で切れ、1回だけ使え、5回間違えたら捨てる（当たる見込みは1つの番号につき20万分の1）
export const LIFE = 600;            // 秒
export const MISS = 5;
export const MAX_PCS = 20;          // 1分ごとに聞きに来ても、Cloudflareの無料の範囲（1日10万回）に収まる台数

// 000000〜999999 のどれも同じ出やすさにする
export function newCode(rnd = (a) => crypto.getRandomValues(a)) {
  const a = new Uint32Array(1); do rnd(a); while (a[0] >= 4294000000);
  return String(a[0] % 1000000).padStart(6, "0");
}
// 番号と、PCが自分で作った鍵の指紋。形が違えば null
export function pairForm(b) {
  if (!/^[0-9]{6}$/.test(b?.code ?? "") || typeof b.code !== "string" || typeof b.mark !== "string" || !/^[0-9a-f]{64}$/.test(b.mark)) return null;
  const name = [...String(b.name ?? "").replace(/[\p{C}\p{Z}]+/gu, " ").trim()].slice(0, 40).join("");
  return { code: b.code, mark: b.mark, name: name || "PC" };
}
export const idOf = (mark) => mark.slice(0, 12);     // 一覧で見分ける名札。指紋の頭だけなので、鍵の代わりにはならない
