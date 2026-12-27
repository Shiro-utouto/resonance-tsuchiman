import { DurableObject } from "cloudflare:workers";
import { Core, release } from "./core.js";

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

async function allowed(request, key) {
  if (!key || key.length < 32) return false;   // 鍵が入っていないうちは、だれも通さない
  const h = (s) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  const [a, b] = await Promise.all([h(request.headers.get("authorization") ?? ""), h(`Bearer ${key}`)]);
  return crypto.subtle.timingSafeEqual(a, b);
}

export class WatcherObject extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.core = new Core(ctx.storage, env, (u, o) => fetch(u, o), () => Math.floor(Date.now() / 1000));
    this.line = Promise.resolve();
  }
  // 見張りの更新と5分ごとの確認が重ならないよう、1つずつ順番に行う
  queue(job) {
    const run = this.line.then(job);
    this.line = run.catch(() => {});
    return run;
  }
  tick() { return this.queue(async () => { const r = await this.core.tick(); await this.core.announce(); return r; }); }
  api(method, path, body) { return this.queue(() => this.core.api(method, path, body)); }
}

const watcher = (env) => env.WATCHER.get(env.WATCHER.idFromName("ken"));

export default {
  async scheduled(event, env) { console.log("tick", await watcher(env).tick()); },
  async fetch(request, env) {
    if (!(await allowed(request, env.APP_KEY))) return json(401, { error: "no" });
    const path = new URL(request.url).pathname, app = release(env);
    if (request.method === "GET" && path === "/update") return json(200, app ?? {});
    if (request.method === "GET" && path === "/update/apk") {
      const file = app && await env.UPDATE.fetch(new Request(`https://update.local/app-${app.code}.apk`));
      if (!file?.ok) return json(404, { error: "no apk" });
      return new Response(file.body, { headers: { "content-type": "application/vnd.android.package-archive", "content-length": String(app.size), "cache-control": "no-store" } });
    }
    let body = null;
    if (request.method === "PUT" || request.method === "POST") {
      const text = await request.text();
      if (text.length > 20000) return json(413, { error: "too big" });
      try { body = text ? JSON.parse(text) : null; } catch { return json(400, { error: "bad json" }); }
    }
    const [status, out] = await watcher(env).api(request.method, path, body);
    return json(status, out);
  },
};
