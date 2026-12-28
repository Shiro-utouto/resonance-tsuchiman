// Firebaseの秘密鍵から、アプリ用の鍵（app）、署名用の合言葉（signing）、鍵の登録をやり直す鍵（admin）を作る。元の鍵には戻せない。
import { createHmac } from "node:crypto";
const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT ?? "");
const use = process.argv[2];
if (!["app", "signing", "admin"].includes(use) || !sa.private_key || sa.private_key.length < 1000) { console.error("cannot derive"); process.exit(1); }
process.stdout.write(createHmac("sha256", sa.private_key).update(`kataribe-souba:${use}:v1`).digest("hex"));
