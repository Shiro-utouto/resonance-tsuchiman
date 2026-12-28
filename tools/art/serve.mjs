// 挿絵を描いて assets/art に置く: node tools/art/serve.mjs を動かし、http://localhost:8791/hero.html などを開く（?draft=1 で控えだけ作る）
import http from "node:http"; import { readFileSync, writeFileSync, mkdirSync } from "node:fs"; import { join, basename } from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const HERE = fileURLToPath(new URL(".", import.meta.url)), OUT = process.env.OUT || join(HERE, "../../android/app/src/main/assets/art"); mkdirSync(OUT, { recursive: true });
http.createServer(async (q, r) => { const u = new URL(q.url, "http://x");
  if (u.pathname === "/save") { const a = []; for await (const c of q) a.push(c); writeFileSync(join(OUT, basename(u.searchParams.get("name"))), Buffer.concat(a)); return r.end("ok"); }
  if (/^\/pc\/(ui|dist)\/[\w@./-]+$/.test(u.pathname) && !u.pathname.includes("..")) { try { const b = readFileSync(join(ROOT, u.pathname)); r.writeHead(200, { "content-type": u.pathname.endsWith("js") ? "text/javascript" : u.pathname.endsWith("svg") ? "image/svg+xml" : u.pathname.endsWith("html") ? "text/html; charset=utf-8" : "application/octet-stream" }); return r.end(b); } catch { r.writeHead(404); return r.end(); } }
  if (u.pathname === "/pc/art.html") { r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return r.end(readFileSync(join(ROOT, "tools/pc/art.html"))); }
  try { const f = basename(u.pathname), b = readFileSync(join(u.pathname.startsWith("/art/") ? OUT : HERE, f)); r.writeHead(200, { "content-type": f.endsWith("js") ? "text/javascript" : "text/html; charset=utf-8", "cache-control": "no-store" }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(8791, "127.0.0.1");
