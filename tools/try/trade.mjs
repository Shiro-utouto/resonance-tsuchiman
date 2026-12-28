// 作った値段を返す、相場チェッカーの代わり。/set?p=数 で値段を変える
import http from "node:http";
let p = 2000;   // パーセントはいつも116%
http.createServer((q, r) => {
  const u = new URL(q.url, "http://x"); if (u.pathname === "/set") p = Number(u.searchParams.get("p"));
  const ti = Math.floor(Date.now() / 1000) - 60, it = (itemId, price) => ({ itemId, price, ti, quota: 1.16 });
  r.setHeader("content-type", "application/json");
  r.end(JSON.stringify({ stations: [{ stationId: "83000006", buyItems: [it("84700003", p)], sellItems: [it("84700010", 900)] }, { stationId: "83000001", buyItems: [it("84700006", 1800)], sellItems: [] }] }));
}).listen(8790);
