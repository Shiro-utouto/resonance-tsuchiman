// つなぎ先を決める画面。ふだんは番号だけ。最初の1台や困った時は、住所と鍵でもつなげる。打った鍵は、裏側へ渡したら画面には残さない
import { $, esc } from "./common.js";
export async function setup(B, again, done) {
  const el = $("setup"); if (!el.hidden) return; el.hidden = false;
  const place = await B.place(); let way = "code", boot = Boolean(again?.boot);
  const end = () => { el.hidden = true; el.innerHTML = ""; done(); };
  const show = () => {
    const code = way === "code";
    el.innerHTML = `<div class="scene"></div><form autocomplete="off"><h1>${again ? "つなぎ直す" : "はじめに"}</h1><div class="tell"><small>語り手</small>${code ? "つながっているPCに出た、六つの数をお聞かせください。" : "見張り役の居どころと、合言葉をお聞かせください。"}</div>
${code ? '<label>番号<input id="sn" inputmode="numeric" maxlength="12" spellcheck="false" placeholder="000 000"><small>つながっているPCの「設定」の「PCを足す」で出る</small></label>' : ""}
${code && place ? "" : '<label>見張り役の住所<input id="su" placeholder="https://…workers.dev" spellcheck="false"><small>Cloudflareの画面の、この見張り役のページにある</small></label>'}
${code ? "" : '<label>PC用の鍵<input id="sk" type="password" spellcheck="false"><small>道具を動かすと、クリップボードに入る。Ctrl+V で貼る</small></label>'}
<label class="tog"><span><b>パソコンと一緒に始める</b><small>起動すると、小窓だけを出す。あとで変えられる</small></span><input id="sb" type="checkbox" role="switch"></label>
<p class="err" role="alert"></p><div class="foot"><button type="button" class="way">${code ? "番号を出せるPCがない時" : "番号でつなぐ"}</button>${again ? '<button type="button" class="line">やめる</button>' : ""}<button class="main">つなぐ</button></div></form>`;
    const f = el.querySelector("form"), go = f.querySelector(".main"), err = f.querySelector(".err");
    $("sb").checked = boot; f.querySelector(".line")?.addEventListener("click", end); f.querySelector(".way").addEventListener("click", () => { boot = $("sb").checked; way = code ? "key" : "code"; show(); }); (code ? $("sn") : $("su")).focus();
    f.addEventListener("submit", async (e) => {
      e.preventDefault(); if (go.disabled) return; go.disabled = true; go.textContent = "確かめている"; err.textContent = "";
      const r = await (code ? B.pair({ code: $("sn").value, url: $("su")?.value, boot: $("sb").checked }) : B.setup({ url: $("su").value, key: $("sk").value, boot: $("sb").checked }));
      if (r?.ok) return end(); go.disabled = false; go.textContent = "つなぐ"; err.innerHTML = esc(r?.error || "つなげなかった。"); if (code) $("sn").select();
    });
  };
  show();
}
