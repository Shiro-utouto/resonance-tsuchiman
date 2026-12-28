// 画面を dist/ にまとめる。書体、月、羊皮紙、商品名はスマホ版と同じものを写す（元は1か所のまま）
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const at = (p) => fileURLToPath(new URL(p, import.meta.url)), APP = "../android/app/src/main/assets/";
export async function make() {
  rmSync(at("dist"), { recursive: true, force: true }); mkdirSync(at("dist/art"), { recursive: true });
  await build({ entryPoints: [at("ui/app.js"), at("ui/widget.js")], outdir: at("dist"), bundle: true, format: "esm", target: "chrome130", minify: true, legalComments: "eof", logLevel: "warning", define: { VERSION: JSON.stringify(JSON.parse(readFileSync(at("package.json"))).version) } });
  for (const f of ["index.html", "widget.html", "app.css", "widget.css", "frame.svg"]) cpSync(at("ui/" + f), at("dist/" + f));
  cpSync(at("ui/art"), at("dist/art"), { recursive: true });
  for (const f of ["moon-far", "moon-near", "moon-soon", "moon-hit", "moon-none", "cloud", "page"]) cpSync(at(APP + `art/${f}.webp`), at(`dist/art/${f}.webp`));
  cpSync(at(APP + "fonts"), at("dist/fonts"), { recursive: true }); cpSync(at(APP + "names.json"), at("dist/names.json"));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await make();
