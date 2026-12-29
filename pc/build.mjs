// 画面を dist/ にまとめる。書体、月、羊皮紙、商品名はスマホ版と同じものを写す（元は1か所のまま）
import { build } from "esbuild";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const at = (p) => fileURLToPath(new URL(p, import.meta.url)), APP = "../android/app/src/main/assets/";
// 使ったものの条件を1つの文にまとめる。画面に束ねたものと、アプリに入る部品を、もれなく拾う
function licenses(inputs) {
  const names = new Set(inputs.map((f) => /node_modules\/((?:@[^/]+\/)?[^/]+)\/(?!.*node_modules)/.exec(f)?.[1]).filter(Boolean)), lock = JSON.parse(readFileSync(at("package-lock.json"))).packages;
  for (const [k, v] of Object.entries(lock)) if (k.startsWith("node_modules/") && !v.dev && !v.devOptional) names.add(k.replace(/^.*node_modules\//, ""));
  const one = (n) => { const d = at("node_modules/" + n + "/"); if (!existsSync(d)) return null; const p = JSON.parse(readFileSync(d + "package.json")), f = readdirSync(d).find((x) => /^(licen[cs]e|copying)/i.test(x)); return `${n} ${p.version}（${p.license ?? "条件は下の文"}）\n\n${f ? readFileSync(d + f, "utf8").trim() : "全文は配布元にある： " + (p.homepage ?? p.repository?.url ?? "")}`; };
  const T = (f) => readFileSync(at(f), "utf8").trim(), line = "\n\n" + "=".repeat(72) + "\n\n";
  writeFileSync(at("dist/licenses.txt"), "\ufeff" + ["レゾナンス通知マン PC版で使ったものと、その条件\n\nアプリの元のコード： https://github.com/Shiro-utouto/resonance-tsuchiman\n絵印： game-icons.net の Lorc（lorcblog.blogspot.com）と Delapouite（delapouite.com）の作。CC BY 3.0 https://creativecommons.org/licenses/by/3.0/ 。色を変え、黒い地を外した\nElectron と Chromium の条件は、アプリを入れた場所の LICENSE.electron.txt と LICENSES.chromium.html にある",
    "商品名と駅名の表（names.json）\nhttps://github.com/drakontia/ResonanceRateChecker の lib/tradeDb.ts などから、2026-12-28に取り出して形を変えたもの。GPL-3.0\n\n" + T("licenses/GPL-3.0.txt"), "書体 Zen Antique\n\n" + T(APP + "fonts/LICENSE-zen-antique.txt"), "書体 しっぽり明朝\n\n" + T(APP + "fonts/LICENSE-shippori-mincho.txt"), ...[...names].sort().map(one).filter(Boolean)].join(line) + "\n");
}
export async function make() {
  rmSync(at("dist"), { recursive: true, force: true }); mkdirSync(at("dist/art"), { recursive: true });
  const made = await build({ metafile: true, entryPoints: [at("ui/app.js"), at("ui/widget.js")], outdir: at("dist"), bundle: true, format: "esm", target: "chrome130", minify: true, legalComments: "eof", logLevel: "warning", define: { VERSION: JSON.stringify(JSON.parse(readFileSync(at("package.json"))).version) } });
  for (const f of ["index.html", "widget.html", "app.css", "widget.css", "frame.svg"]) cpSync(at("ui/" + f), at("dist/" + f));
  cpSync(at("ui/art"), at("dist/art"), { recursive: true });
  for (const f of ["moon-far", "moon-near", "moon-soon", "moon-hit", "moon-none", "cloud", "page"]) cpSync(at(APP + `art/${f}.webp`), at(`dist/art/${f}.webp`));
  cpSync(at(APP + "fonts"), at("dist/fonts"), { recursive: true }); cpSync(at(APP + "names.json"), at("dist/names.json"));
  licenses(Object.keys(made.metafile.inputs));
  // 見張り役の住所。配布用に組み立てる時だけ SERVER_URL で渡す。鍵は入れない。なければ「はじめに」で住所も聞く
  const url = process.env.SERVER_URL || ""; if (url && !/^https:\/\/[a-z0-9.-]+$/.test(url)) throw Error("SERVER_URL の形が違う");
  writeFileSync(at("home.json"), JSON.stringify({ url }));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await make();
