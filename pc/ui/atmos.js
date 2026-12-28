// 霧、火の粉、灯のゆらぎ。飾りなので、描けない環境では何も出さずに画面だけ使える
import "pixi.js/unsafe-eval";
import { Application, Assets, Container, Graphics, Sprite, TilingSprite } from "pixi.js";
import { AdvancedBloomFilter } from "pixi-filters/advanced-bloom";
const calm = matchMedia("(prefers-reduced-motion: reduce)");
// host に重ねる。from(w,h) は火の粉の出る所と大きさ [{x, y, w, r, a}]、fog は霧の濃さ
export async function atmos(host, { from = () => [], fog = 0, sparks = 26 }) {
  try {
    const app = new Application();
    await app.init({ preference: "webgl", backgroundAlpha: 0, resolution: Math.min(devicePixelRatio || 1, 2), autoDensity: true, resizeTo: host, antialias: false, powerPreference: "low-power" });
    app.canvas.className = "atmos"; app.canvas.setAttribute("aria-hidden", "true"); host.append(app.canvas); app.ticker.maxFPS = 30;
    const mist = new Container(), light = new Container(), fire = new Container(); app.stage.addChild(mist, light, fire);
    const tex = await Assets.load("art/map-fog.webp"), fogs = fog ? [0, 1].map((k) => { const t = new TilingSprite({ texture: tex, width: 10, height: 10 }); t.alpha = fog * (k ? 0.6 : 1); t.tileScale.set(k ? 1.7 : 1.1); mist.addChild(t); return t; }) : [];
    const dot = new Graphics().circle(0, 0, 4).fill(0xffc070), glow = new Graphics(); for (let i = 12; i; i--) glow.circle(0, 0, i * 8).fill({ color: 0xff9a3c, alpha: 0.03 });
    const td = app.renderer.generateTexture({ target: dot, resolution: 2 }), tg = app.renderer.generateTexture(glow);
    const bloom = new AdvancedBloomFilter({ threshold: 0.2, bloomScale: 1.3, brightness: 1.1, blur: 5, quality: 3 }); fire.filters = [bloom];
    const ps = Array.from({ length: sparks }, () => { const s = new Sprite(td); s.anchor.set(0.5); fire.addChild(s); return { s, t: 1, l: 0 }; }), ls = [];
    let T = 0, src = [], size = "";
    const step = (dt) => {
      T += dt; const { width: w, height: h } = app.screen;
      if (size !== w + "x" + h) { size = w + "x" + h; src = from(w, h); fogs.forEach((f) => { f.width = w; f.height = h; }); }
      while (ls.length < src.length) { const s = new Sprite(tg); s.anchor.set(0.5); s.blendMode = "add"; light.addChild(s); ls.push(s); }
      ls.forEach((s, k) => { const o = src[k]; s.visible = Boolean(o); if (!o) return; s.position.set(o.x, o.y); s.scale.set(o.r / 96); s.alpha = o.a * (0.72 + 0.16 * Math.sin(T * 2.1 + k) + 0.12 * Math.sin(T * 5.3 + k * 2)); });
      fogs.forEach((f, k) => { f.tilePosition.x += dt * (k ? -7 : 11); f.tilePosition.y = Math.sin(T * 0.07 + k) * 18; });
      for (const p of ps) {
        if (p.t >= 1) { const o = src[Math.floor(Math.random() * src.length)]; p.s.visible = Boolean(o); if (!o) continue; p.t = p.l ? 0 : Math.random(); p.l = 4 + Math.random() * 5; p.x = o.x + (Math.random() - 0.5) * o.w; p.y = o.y; p.u = 70 + Math.random() * 110; p.d = (Math.random() - 0.5) * 70; p.z = 0.12 + Math.random() * 0.26; }
        p.t += dt / p.l; const k = p.t; p.s.position.set(p.x + p.d * k + Math.sin(k * 9 + p.d) * 6, p.y - p.u * k); p.s.scale.set(p.z * (1 - k * 0.5)); p.s.alpha = Math.min(1, k * 8) * (1 - k) * 0.95;
      }
    };
    app.ticker.add((t) => step(Math.min(t.deltaMS, 100) / 1000));
    let shown = true; const run = () => { if (shown && !document.hidden && !calm.matches) app.start(); else { app.stop(); if (calm.matches && shown) { step(0); app.render(); } } };
    document.addEventListener("visibilitychange", run); calm.addEventListener("change", run); run();
    return { show(v) { if (v !== shown) { shown = v; run(); } }, again() { size = ""; }, get on() { return app.ticker.started; } };
  } catch (e) { console.warn("霧と火の粉を描けない", e?.message); return { show() {}, again() {}, on: false }; }
}
