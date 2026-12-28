// 新しい版を探して落とす。入れるのは、人が「入れ直す」を押した時だけ
export class Updater {
  // up: electron-updater の autoUpdater。say(state) で {s: off|none|look|load|ready|fail, v} を伝える
  constructor(up, say) {
    Object.assign(this, { up, say, s: { s: up ? "none" : "off" } });
    if (!up) return;
    up.autoDownload = true; up.autoInstallOnAppQuit = false; up.allowDowngrade = false; up.logger = null; up.disableDifferentialDownload = true;
    up.on("update-available", (i) => this.set({ s: "load", v: i.version })); up.on("update-not-available", () => this.set({ s: "none" }));
    up.on("update-downloaded", (i) => this.set({ s: "ready", v: i.version })); up.on("error", () => { if (this.s.s !== "ready") this.set({ s: "fail" }); });
  }
  set(s) { this.s = s; this.say(s); }
  async look() {
    if (!this.up || ["look", "load", "ready"].includes(this.s.s)) return this.s;     // 落としている間や、落とし終えた後は探し直さない
    this.set({ s: "look" }); try { await this.up.checkForUpdates(); } catch { this.set({ s: "fail" }); }
    return this.s;
  }
  install() { if (this.s.s !== "ready") return false; this.up.quitAndInstall(true, true); return true; }
}
