// つなぎ先を入れる画面。鍵は伏せ字で受け取り、裏側へ渡したら画面には残さない
import { $, esc } from "./common.js";
export function setup(B, again, done) {
  const el = $("setup"); if (!el.hidden) return; el.hidden = false;
  el.innerHTML = `<div class="scene"></div><form autocomplete="off"><h1>${again ? "つなぎ先を入れ直す" : "はじめに"}</h1><div class="tell"><small>語り手</small>見張り役の居どころと、合言葉をお聞かせください。</div>
<label>見張り役の住所<input id="su" placeholder="https://…workers.dev" spellcheck="false"><small>Cloudflareの画面の、この見張り役のページにある</small></label>
<label>PC用の鍵<input id="sk" type="password" spellcheck="false"><small>道具を動かすと、クリップボードに入る。Ctrl+V で貼る</small></label>
<label class="tog"><span><b>パソコンと一緒に始める</b><small>起動すると、小窓だけを出す。あとで変えられる</small></span><input id="sb" type="checkbox" role="switch"></label>
<p class="err" role="alert"></p><div class="foot">${again ? '<button type="button" class="line">やめる</button>' : ""}<button class="main">つなぐ</button></div></form>`;
  const f = el.querySelector("form"), go = f.querySelector(".main"), err = f.querySelector(".err"), end = () => { el.hidden = true; el.innerHTML = ""; done(); };
  $("sb").checked = Boolean(again?.boot); f.querySelector(".line")?.addEventListener("click", end); $("su").focus();
  f.addEventListener("submit", async (e) => { e.preventDefault(); if (go.disabled) return; go.disabled = true; go.textContent = "確かめている"; err.textContent = ""; const r = await B.setup({ url: $("su").value, key: $("sk").value, boot: $("sb").checked }); if (r?.ok) return end(); go.disabled = false; go.textContent = "つなぐ"; err.innerHTML = esc(r?.error || "つなげなかった。"); });
}
