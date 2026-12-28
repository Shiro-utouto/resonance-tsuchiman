// PC用の鍵を作り、GitHubのSecrets（PC_KEY）に入れ、クリップボードに写す。鍵は画面にもファイルにも出さない
//   node tools/pc/make_key.mjs   （Kenが自分で動かす。gh にログインしていること）
// もう一度動かすと鍵が替わる。「見張り役だけ置く」を押すまでは、前の鍵が使われる
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
const key = randomBytes(32).toString("hex"), dry = process.argv.includes("--dry"), pass = (cmd, args) => spawnSync(cmd, args, { input: key, stdio: ["pipe", "ignore", "pipe"], encoding: "utf8" });
if (dry) { console.log("試し：鍵の長さ", key.length, "。どこにも入れていない"); process.exit(0); }
const g = pass("gh", ["secret", "set", "PC_KEY", "--repo", "Shiro-utouto/resonance-tsuchiman"]);
if (g.status !== 0) { console.error("GitHubに入れられなかった。クリップボードにも写していない。\n" + (g.stderr || g.error?.message || "")); process.exit(1); }
const c = pass("clip.exe", []);
if (c.status !== 0) { console.error("GitHubには入れたが、クリップボードに写せなかった。もう一度動かす。"); process.exit(1); }
console.log("できた。PC用の鍵をGitHubに入れ、クリップボードに写した。\n次は、GitHubの「見張り役だけ置く」が終わってから、PC版の「はじめに」に貼る。貼り終えたら、別の文字をコピーして消しておく。");
