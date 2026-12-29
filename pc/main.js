// PC版の本体。右下の印に常駐し、小窓、普通の画面、Windowsの通知を出す。値段は見張り役からだけ受け取る
import { app, BrowserWindow, ipcMain, Menu, nativeTheme, net, Notification, powerMonitor, protocol, safeStorage, screen, session, shell, Tray } from "electron";
import { createHash, randomBytes } from "node:crypto";
import { hostname } from "node:os";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Feed } from "./src/feed.js";
import { Updater } from "./src/update.js";
import { cleanAsk, cleanCode, cleanGo, cleanLink, cleanSet, cleanUrl, cleanWatch, DEFAULTS, letters, loud, pickLetter, spot } from "./src/shell.js";
const at = (p) => fileURLToPath(new URL(p, import.meta.url)), DIST = at("dist/"), DEV = !app.isPackaged, W = 340, H = 136;
const TYPE = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".woff2": "font/woff2", ".webp": "image/webp", ".svg": "image/svg+xml" };
if (DEV && process.env.RESO_DATA) app.setPath("userData", process.env.RESO_DATA);       // 試験の時だけ、別の置き場を使う
app.setAppUserModelId(DEV ? process.execPath : "app.kataribe.souba.pc");
protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
// 2つめは、何も書かずに終わる。app.quit() だと、暗号の元（Local State）を別のもので書き、つないだ直後の1つめの鍵が、次から開けなくなることがある
if (!app.requestSingleInstanceLock()) app.exit(0); else {
  const names = JSON.parse(readFileSync(join(DIST, "names.json"), "utf8")), now = () => Math.floor(Date.now() / 1000);
  let mem = {}, link = null, feed = null, main = null, small = null, tray = null, hideTill = 0, hideTimer, moveTimer, first = true;
  let HOME = ""; try { HOME = JSON.parse(readFileSync(at("home.json"), "utf8")).url; } catch { /* 手元で動かす時は、ないこともある */ }
  if (DEV && process.env.RESO_HOME) HOME = process.env.RESO_HOME;                          // 組み立てた時に入れた、見張り役の住所
  const alive = new Set();                                                                // 出した通知。捨てられると、押しても動かない

  /* 覚えておくもの */
  const file = (n) => join(app.getPath("userData"), n);
  const write = (n, b) => { mkdirSync(app.getPath("userData"), { recursive: true }); writeFileSync(file(n + ".new"), b); renameSync(file(n + ".new"), file(n)); };
  const save = (x) => { mem = { ...mem, ...x }; try { write("state.json", JSON.stringify(mem)); } catch (e) { console.warn("残せない", e?.message); } };
  const settings = () => ({ ...DEFAULTS, ...cleanSet(mem.set, names.stations) });
  async function load() {
    try { mem = JSON.parse(readFileSync(file("state.json"), "utf8")) ?? {}; } catch { mem = {}; }
    try { link = JSON.parse((await safeStorage.decryptStringAsync(readFileSync(file("link.bin")))).result); } catch { link = null; }   // このWindowsの、この人でしか開けない
  }

  /* 見張り役 */
  const caller = (l) => async (method, path, body) => {
    const r = await net.fetch(l.url + path, { method, headers: { ...(l.key ? { authorization: "Bearer " + l.key } : {}), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: "error", credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(20000) });
    let b = null; try { b = await r.json(); } catch { /* 中身なし */ }
    return [r.status, b];
  };
  const EMPTY = { link: "setup", watches: [], events: [], log: [], status: {}, prices: null, device: true, now: 0 };
  const state = () => feed?.s ?? EMPTY;
  const send = (ch, x) => { for (const w of [main, small]) if (w && !w.isDestroyed()) w.webContents.send(ch, x); };
  function begin() {
    feed?.stop(); feed = null; first = true; if (!link) return send("state", EMPTY);
    let read = mem.pickAt ?? 0;
    feed = new Feed({
      call: caller(link), after: mem.after ?? null,
      onEvents: (list, after) => { const away = first; first = false; save({ after }); if (settings().notif) letters(loud(list, settings().mute), names, away).forEach(notify); },
      onChange: (s) => {
        send("state", s); hint();
        if (!s.priceAt || s.priceAt === read) return; read = s.priceAt;
        if (!settings().pick) return;
        const r = pickLetter(s.prices, names, settings().off, mem.told, now()); save({ told: r.told, pickAt: read }); if (r.letter) notify(r.letter);
      },
    });
    send("state", feed.s); feed.start();
  }
  function notify({ title, body, go }) {
    if (!Notification.isSupported()) return;
    const t = new Notification({ title, body, icon: at("icon.png") }); alive.add(t); if (alive.size > 20) alive.delete(alive.values().next().value);
    t.on("click", () => { alive.delete(t); openMain(go); }); t.on("failed", (e, m) => console.warn("通知を出せない", m)); if (DEV) t.on("show", () => shown.push(title));
    t.show();
  }
  const shown = [];

  /* 更新。配布用に組み立てたアプリでだけ動く */
  let upd = new Updater(null, () => {});
  async function updates() {
    if (!DEV) { const { default: m } = await import("electron-updater"); upd = new Updater(m.autoUpdater, (s) => { send("update", s); if (s.s === "ready" && mem.told0 !== s.v) { save({ told0: s.v }); notify({ title: `新しい版 ${s.v} がある`, body: "「設定」の「入れ直す」を押すと、すぐに替わる", go: "set" }); } }); setTimeout(() => upd.look(), 20000); setInterval(() => upd.look(), 6 * 3600 * 1000); }
    send("update", upd.s);
  }

  /* 窓 */
  const web = { preload: at("preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, devTools: DEV, spellcheck: false };
  function openMain(go = "watch") {
    const to = cleanGo(go);
    if (main) { if (main.isMinimized()) main.restore(); main.show(); main.focus(); main.webContents.send("go", to); return; }
    const a = screen.getPrimaryDisplay().workAreaSize, b = mem.win && screen.getAllDisplays().some((d) => { const v = d.workArea; return mem.win.x < v.x + v.width - 100 && mem.win.x + mem.win.width > v.x + 100 && mem.win.y >= v.y - 10 && mem.win.y < v.y + v.height - 60; }) ? mem.win : null;
    main = new BrowserWindow({ width: Math.min(1280, a.width), height: Math.min(800, a.height), ...b, minWidth: Math.min(1100, a.width), minHeight: Math.min(660, a.height), show: false, backgroundColor: "#0c090a", title: "レゾナンス通知マン", icon: at("icon.ico"), autoHideMenuBar: true, webPreferences: web });
    main.removeMenu(); if (mem.max) main.maximize();
    main.once("ready-to-show", () => { main?.show(); main?.focus(); });
    main.on("close", () => save({ win: main.getNormalBounds(), max: main.isMaximized() }));
    main.on("closed", () => { main = null; });                                            // 閉じたら捨てて、軽くする。小窓と見張りは続く
    main.loadURL("app://ui/index.html#" + encodeURIComponent(to));
  }
  const keepSpot = () => { clearTimeout(moveTimer); if (!small || small.isDestroyed()) return; const [x, y] = small.getPosition(); if (mem.pos?.x !== x || mem.pos?.y !== y) save({ pos: { x, y } }); };
  function widget() {
    const want = Boolean(link) && settings().widget && now() >= hideTill;
    if (!want) { keepSpot(); small?.destroy(); small = null; return; }
    if (small) return;
    const p = spot(mem.pos, screen.getAllDisplays().map((d) => d.workArea), screen.getPrimaryDisplay().workArea, W, H);
    small = new BrowserWindow({ ...p, width: W, height: H, useContentSize: true, frame: false, thickFrame: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, focusable: false, show: false, backgroundColor: "#130c0d", title: "レゾナンス通知マン 小窓", webPreferences: web });
    small.setAlwaysOnTop(true, "pop-up-menu");                                             // floating だとタスクバーの後ろに付くので、ゲームが全画面の間に始めると、手前に出ない
    small.once("ready-to-show", () => small?.showInactive());                              // 打ち込み中の窓から操作を奪わない
    small.on("move", () => { clearTimeout(moveTimer); moveTimer = setTimeout(keepSpot, 300); });
    small.on("system-context-menu", (e) => { e.preventDefault(); menu().popup(); });
    small.on("closed", () => { small = null; });
    small.loadURL("app://ui/widget.html");
  }
  const refit = () => { if (!small) return; const [x, y] = small.getPosition(), p = spot({ x, y }, screen.getAllDisplays().map((d) => d.workArea), screen.getPrimaryDisplay().workArea, W, H); if (p.x !== x || p.y !== y) small.setBounds({ ...p, width: W, height: H }); };
  const hide = (s) => { hideTill = s ? now() + s : 0; clearTimeout(hideTimer); if (s) hideTimer = setTimeout(() => hide(0), s * 1000 + 500); widget(); };
  function change(x) {
    const set = { ...settings(), ...cleanSet(x, names.stations) }; save({ set }); send("set", set); if (x.widget) hideTill = 0; widget();
    if ("boot" in x) boot();
    if (x.pick === true) save({ told: {} });
  }
  const boot = () => { if (!DEV) app.setLoginItemSettings({ openAtLogin: settings().boot, name: "app.kataribe.souba.pc", args: ["--boot"] }); };
  const menu = () => Menu.buildFromTemplate([
    { label: "見張りを開く", click: () => openMain("watch") }, { label: "地図を開く", click: () => openMain("map") }, { label: "設定", click: () => openMain("set") }, { type: "separator" },
    ...(link ? [small ? { label: "小窓を1時間隠す", click: () => hide(3600) } : { label: "小窓を出す", click: () => { hide(0); change({ widget: true }); } }] : []),
    ...(upd.s.s === "ready" ? [{ label: `新しい版 ${upd.s.v} に入れ直す`, click: () => upd.install() }] : []),
    { label: "終了", click: () => app.quit() },
  ]);
  const hint = () => { const s = state(); tray?.setToolTip("レゾナンス通知マン" + ({ setup: "\nつなぎ先がまだない", down: "\n見張り役につながらない", key: "\n見張り役から外れている" }[s.link] ?? "")); };

  /* 画面からの頼み。自分の画面から来たものだけ聞く */
  const mine = (e) => e.senderFrame?.url.startsWith("app://ui/") && [main, small].some((w) => w && !w.isDestroyed() && w.webContents === e.sender);
  const on = (ch, f) => ipcMain.on(ch, (e, x) => { if (mine(e)) f(x, e); }), ask = (ch, f) => ipcMain.handle(ch, (e, x) => (mine(e) ? f(x) : false));
  on("hello", (x, e) => { e.sender.send("set", settings()); e.sender.send("state", state()); });
  on("saveSet", change); on("open", openMain); on("menu", () => menu().popup());
  ask("saveWatch", (w) => feed?.saveWatch(cleanWatch(w)) ?? false); ask("dropWatch", (id) => feed?.dropWatch(Number(id)) ?? false); ask("poll", () => feed?.poll() ?? false);
  on("helloUpdate", (x, e) => e.sender.send("update", upd.s)); ask("findUpdate", () => upd.look()); on("install", () => upd.install()); on("licenses", () => shell.openPath(DEV ? join(DIST, "licenses.txt") : join(process.resourcesPath, "licenses.txt")));
  ask("setup", async (x) => {
    const l = cleanLink(x?.url, x?.key, DEV); if (l.error) return l;
    if (!(await safeStorage.isAsyncEncryptionAvailable())) return { error: NOBOX };
    let st = 0; try { st = (await caller(l)("GET", "/pc?after=0"))[0]; } catch { /* つながらない */ }
    if (st === 401 || st === 403) return { error: "鍵が合わない。PC用の鍵を貼り直す。" };
    if (st !== 200) return { error: st ? `見張り役の返事がおかしい（${st}）。住所を確かめる。` : "つながらない。住所とネットのつながりを確かめる。" };
    try { write("link.bin", await safeStorage.encryptStringAsync(JSON.stringify(l))); } catch { return { error: "鍵を残せなかった。" }; }
    return joined(l, x);
  });
  const NOBOX = "Windowsの暗号化を使えず、鍵を安全に残せない。", markOf = (key) => createHash("sha256").update(key).digest("hex");
  function joined(l, x) {
    const was = link; if (was?.url !== l.url) save({ after: null });
    link = l; change({ boot: Boolean(x.boot) }); begin(); widget();
    if (was?.url === l.url && was.key !== l.key) caller(l)("POST", "/pcs/drop", { id: markOf(was.key).slice(0, 12) }).catch(() => {});   // つなぎ直したら、前の自分の登録を片づける
    return { ok: true };
  }
  // 番号でつなぐ。鍵はこのPCで作り、見張り役には指紋だけを送る。残せると分かってから登録する
  let mine0 = null;                                                                       // 登録の返事を受け取れなかった時のために、同じ鍵で試し直す
  ask("place", () => Boolean(HOME || link)); ask("pair", async (x) => {
    const code = cleanCode(x?.code), to = x?.url ? cleanUrl(x.url, DEV) : HOME || link ? { url: HOME || link.url } : { error: "見張り役の住所を入れる。" };
    if (to.error) return to; if (!code) return { error: "番号は、数字6けた。" };
    if (!(await safeStorage.isAsyncEncryptionAvailable())) return { error: NOBOX };
    if (mine0?.url !== to.url) mine0 = { url: to.url, key: randomBytes(32).toString("hex"), sent: false };
    const l = { url: to.url, key: mine0.key }; let st = 0;
    try { write("link.wait", await safeStorage.encryptStringAsync(JSON.stringify(l))); } catch { return { error: "鍵を残せなかった。" }; }
    try { st = (await caller({ url: l.url })("POST", "/pair", { code, mark: markOf(l.key), name: hostname() }))[0]; } catch { /* つながらない */ }
    if (st !== 200 && mine0.sent) { try { if ((await caller(l)("GET", "/pc?after=0"))[0] === 200) st = 200; } catch { /* つながらない */ } }
    if (st !== 200) {
      mine0.sent ||= st === 0 || st >= 500; rmSync(file("link.wait"), { force: true });
      return { error: st === 403 ? "番号が違うか、もう切れている。通らなければ、つながっているPCで新しい番号を出す。" : st === 409 ? "つなげるPCの数がいっぱい。使っていないPCを外してから、番号を出し直す。" : st === 401 ? "見張り役が、まだ番号に対応していない。" : st ? `見張り役の返事がおかしい（${st}）。` : "つながらない。ネットのつながりを確かめる。" };
    }
    try { renameSync(file("link.wait"), file("link.bin")); } catch { caller(l)("POST", "/pcs/drop", { id: markOf(l.key).slice(0, 12) }).catch(() => {}); mine0 = null; return { error: "鍵を残せなかった。番号を出し直して、もう一度つなぐ。" }; }
    mine0 = null; return joined(l, x);
  });
  // つながっているPC。中身か、{error: 状態} を返す
  const talk = async (m, p, b) => { if (!link) return { error: 0 }; try { const [st, d] = await caller(link)(m, p, b); return st === 200 ? d : { error: st }; } catch { return { error: 0 }; } };
  ask("history", (x) => { const q = cleanAsk(x); return q ? talk("GET", "/history?" + q) : { error: 400 }; });      // 値段の記録。相場チェッカーではなく、見張り役がためたもの
  ask("newCode", () => talk("POST", "/pcs/new", {})); ask("pcs", () => talk("GET", "/pcs")); ask("dropPc", (id) => talk("POST", "/pcs/drop", { id: String(id) }));

  app.on("second-instance", (e, argv) => { if (!argv.includes("--boot")) openMain("watch"); });
  app.on("before-quit", keepSpot);
  app.on("window-all-closed", () => { /* 小窓も画面もなくても、右下の印で動き続ける */ });
  app.on("web-contents-created", (e, c) => { c.on("will-navigate", (v) => v.preventDefault()); c.setWindowOpenHandler(() => ({ action: "deny" })); c.on("will-attach-webview", (v) => v.preventDefault()); });
  app.whenReady().then(async () => {
    nativeTheme.themeSource = "dark"; Menu.setApplicationMenu(null); session.defaultSession.setPermissionRequestHandler((w, p, done) => done(false));
    protocol.handle("app", (q) => {
      const u = new URL(q.url), f = normalize(join(DIST, decodeURIComponent(u.pathname)));
      if (u.host !== "ui" || !f.startsWith(DIST.endsWith(sep) ? DIST : DIST + sep) || !existsSync(f)) return new Response("", { status: 404 });
      return new Response(readFileSync(f), { headers: { "content-type": TYPE[extname(f)] ?? "application/octet-stream" } });
    });
    await load(); tray = new Tray(at("icon.ico")); tray.on("click", () => openMain("watch")); tray.on("right-click", () => tray.popUpContextMenu(menu())); hint();
    if (settings().boot) boot(); begin(); widget(); updates(); if (!link || !process.argv.includes("--boot")) openMain("watch");
    powerMonitor.on("resume", () => feed?.poll()); for (const k of ["display-removed", "display-metrics-changed"]) screen.on(k, refit);
    if (DEV) globalThis.__pc = { shown, get main() { return main; }, get small() { return small; }, get feed() { return feed; }, menu, hide, openMain, quit: () => app.quit(), alive, forget: () => rmSync(file("link.bin"), { force: true }) };
  });
}
