import { DurableObject } from "cloudflare:workers";
import { Core, release } from "./core.js";
import { History } from "./history.js";
import { may, whoIs } from "./auth.js";
import { pairForm } from "./pair.js";
import names from "../../android/app/src/main/assets/names.json";

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export class WatcherObject extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    let history = null;
    try { history = new History(ctx.storage.sql, names.items); } catch (e) { console.log("記録を始められない", e?.message); }   // 記録がなくても、見張りは続ける
    this.core = new Core(ctx.storage, env, (u, o) => fetch(u, o), () => Math.floor(Date.now() / 1000), history, names.items);
    this.line = Promise.resolve();
  }
  // 見張りの更新と5分ごとの確認が重ならないよう、1つずつ順番に行う
  queue(job) {
    const run = this.line.then(job);
    this.line = run.catch(() => {});
    return run;
  }
  tick() { return this.queue(async () => { const r = await this.core.tick(); await this.core.announce(); return r; }); }
  api(method, path, body, query, me) { return this.queue(() => this.core.api(method, path, body, query, me)); }
  book() { return this.core.book(); }
}

const watcher = (env) => env.WATCHER.get(env.WATCHER.idFromName("ken"));

export default {
  async scheduled(event, env) { console.log("tick", await watcher(env).tick()); },
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname, app = release(env);
    const { role, me } = await whoIs(request.method, path, request.headers.get("authorization"), env, () => watcher(env).book());
    if (!role) return json(401, { error: "no" });
    if (!may(role, request.method, path)) return json(403, { error: "not allowed" });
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
    if (role === "new" && !pairForm(body)) return json(400, { error: "bad pair" });    // 形の違うものは、見張り役の中まで通さない
    const [status, out] = await watcher(env).api(request.method, path, body, Object.fromEntries(url.searchParams), role === "admin" ? "admin" : me);
    return json(status, out);
  },
};
