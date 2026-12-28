// 配布物に、鍵や見張り役の住所が入っていないかを調べる： node tools/pc/scan.mjs 展開した置き場
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
const root = process.argv[2], RULE = [[/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev/gi, "見張り役の住所"], [/Bearer [0-9a-f]{64}/g, "鍵"], [/-----BEGIN (RSA |EC )?PRIVATE KEY-----[A-Za-z0-9+/=\s]{100}/g, "秘密鍵"], [/"private_key(_id)?"\s*:/g, "Firebaseの鍵"], [/[A-Za-z]:[\\/]Users[\\/](?!runneradmin)[A-Za-z0-9._-]+[\\/]/g, "PCの利用者名"]];
let n = 0, bad = 0; const files = readdirSync(root, { recursive: true }).map((f) => join(root, f)).filter((f) => statSync(f).isFile() && /(\.asar|\.txt|\.yml|\.json|\.js)$/.test(f));
for (const f of files) { n++; const t = readFileSync(f, "latin1"); for (const [r, what] of RULE) for (const m of new Set(t.match(r) ?? [])) { bad++; console.log("だめ", what, f.slice(root.length)); } }
if (!files.some((f) => f.endsWith("app.asar"))) { bad++; console.log("だめ app.asar がない"); } console.log(bad ? `だめ ${bad}件` : `鍵も住所も入っていない（${n}個を調べた）`); process.exit(bad ? 1 : 0);
