// 値段の記録。商品名ごとに1日1行へまとめ、書き込む行を Cloudflare の無料の範囲（1日10万行）に収める。
// 5分ごとに商品名の12分の1だけを書くので、どの商品も1時間に1回ずつ残る。

export const KEEP = 180;         // 日。これより古い記録は消す
export const MAX_ROWS = 48;      // 1回に書く行の上限。5分に1回なので、どう増えても1日15,000行を超えない
export const PARTS = 12;
const JST = 9 * 3600, HEAD = 9, SIZE = HEAD + 24 * 6;   // 1件：駅4 商品4 向き1 ＋ 24時間×（値段4 パーセント2）

export const dayOf = (t) => Math.floor((t + JST) / 86400);
export const hourOf = (t) => Math.floor(((t + JST) % 86400) / 3600);

// 前の記録に、points の値を書き足す。変わらなければ null
export function merge(old, points) {
  const size = old ? Math.floor(old.byteLength / SIZE) : 0, at = new Map(), fresh = [];
  const src = old && new DataView(old);
  for (let k = 0; k < size; k++) at.set(`${src.getUint32(k * SIZE)}/${src.getUint32(k * SIZE + 4)}/${src.getUint8(k * SIZE + 8)}`, k);
  for (const p of points) {
    p.key = `${p.s}/${p.i}/${p.sd === "buy" ? 1 : 0}`;
    if (!at.has(p.key)) { at.set(p.key, size + fresh.length); fresh.push(p); }
  }
  const out = new Uint8Array((size + fresh.length) * SIZE), v = new DataView(out.buffer);
  if (old) out.set(new Uint8Array(old, 0, size * SIZE));
  let changed = fresh.length > 0;
  fresh.forEach((p, n) => { const o = (size + n) * SIZE; v.setUint32(o, p.s); v.setUint32(o + 4, p.i); v.setUint8(o + 8, p.sd === "buy" ? 1 : 0); });
  for (const p of points) {
    const o = at.get(p.key) * SIZE + HEAD + p.h * 6, c = Math.min(4294967295, Math.round(p.v * 100)), q = p.q || 0;
    if (v.getUint32(o) !== c || v.getUint16(o + 4) !== q) { v.setUint32(o, c); v.setUint16(o + 4, q); changed = true; }
  }
  return changed ? out.buffer : null;
}

// 1日分を [{s, i, sd, p:[24個], q:[24個]}] に戻す。記録がない時間は null
export function unpack(buf) {
  const v = new DataView(buf), out = [];
  for (let o = 0; o + SIZE <= buf.byteLength; o += SIZE) {
    const p = [], q = [];
    for (let h = 0; h < 24; h++) { const c = v.getUint32(o + HEAD + h * 6); p.push(c ? c / 100 : null); q.push((c && v.getUint16(o + HEAD + h * 6 + 4)) || null); }
    out.push({ s: String(v.getUint32(o)), i: String(v.getUint32(o + 4)), sd: v.getUint8(o + 8) ? "buy" : "sell", p, q });
  }
  return out;
}

export class History {
  // sql: Durable Object の storage.sql、items: {商品の番号: 商品名}
  constructor(sql, items) {
    Object.assign(this, { sql, items });
    // どの組も同じ大きさ（いまは22前後）に分ける。日をまたいで2日分を書く時も MAX_ROWS に収まる
    this.part = new Map(["?", ...new Set(Object.values(items))].map((name, k) => [name, k % PARTS]));
    sql.exec("CREATE TABLE IF NOT EXISTS hist (day INTEGER NOT NULL, name TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY (day, name)) WITHOUT ROWID");
  }

  // 書いた行の数を返す。時刻は読んだ時ではなく、値段そのものの更新時刻で分ける
  record(prices, now) {
    const part = Math.floor(now / 300) % PARTS, today = dayOf(now), rows = new Map();
    for (const sd of ["sell", "buy"]) for (const [s, items] of Object.entries(prices[sd] ?? {})) for (const [i, p] of Object.entries(items)) {
      const name = Object.hasOwn(this.items, i) ? this.items[i] : "?";     // 表にない商品は1行にまとめる
      if (this.part.get(name) !== part || Number(s) > 4294967295 || Number(i) > 4294967295 || p[1] > now + 600) continue;
      const day = dayOf(p[1]), key = `${day} ${name}`;
      if (!rows.has(key)) rows.set(key, { day, name, points: [] });
      rows.get(key).points.push({ s: Number(s), i: Number(i), sd, h: hourOf(p[1]), v: p[0], q: p[2] });
    }
    let n = 0;
    for (const r of [...rows.values()].sort((a, b) => b.day - a.day)) {
      if (n >= MAX_ROWS) break;
      const old = this.sql.exec("SELECT data FROM hist WHERE day = ? AND name = ?", r.day, r.name).toArray()[0], data = merge(old?.data, r.points);
      if (!data) continue;
      this.sql.exec("INSERT INTO hist (day, name, data) VALUES (?, ?, ?) ON CONFLICT (day, name) DO UPDATE SET data = excluded.data", r.day, r.name, data);
      n++;
    }
    this.sql.exec("DELETE FROM hist WHERE day <= ?", today - KEEP);
    return n;
  }

  since() { return this.sql.exec("SELECT MIN(day) AS d FROM hist").toArray()[0]?.d ?? null; }

  // 駅を決めなければ31日まで、決めれば180日まで
  read({ name, days, s, sd }, now) {
    const n = Math.min(Math.max(1, Math.floor(Number(days)) || 7), s ? KEEP : 31);
    const rows = this.sql.exec("SELECT day, data FROM hist WHERE name = ? AND day > ? AND day <= ? ORDER BY day", String(name), dayOf(now) - n, dayOf(now)).toArray();
    return { name: String(name), since: this.since(), today: dayOf(now), days: rows.map((r) => ({ day: r.day, rows: unpack(r.data).filter((x) => (!s || x.s === s) && (!sd || x.sd === sd)) })) };
  }
}
