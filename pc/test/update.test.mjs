import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { Updater } from "../src/update.js";
test("更新は自分で落とし、押した時だけ入れる", async () => {
  const up = new EventEmitter(), said = []; let looks = 0, put = 0; up.checkForUpdates = async () => { looks++; up.emit("update-available", { version: "2" }); }; up.quitAndInstall = () => put++;
  const u = new Updater(up, (s) => said.push(s.s)); assert.equal(up.autoInstallOnAppQuit, false); assert.equal(u.install(), false);
  await u.look(); await u.look(); assert.equal(looks, 1); up.emit("update-downloaded", { version: "2" }); up.emit("error", new Error("x")); assert.deepEqual(u.s, { s: "ready", v: "2" }); assert.equal(u.install(), true); assert.equal(put, 1); assert.deepEqual(said, ["look", "load", "ready"]);
});
test("探せなくても止まらず、また探せる", async () => { const up = new EventEmitter(); let k = 0; up.checkForUpdates = async () => { if (!k++) throw Error("net"); up.emit("update-not-available", {}); }; const u = new Updater(up, () => {}); await u.look(); assert.equal(u.s.s, "fail"); await u.look(); assert.equal(u.s.s, "none"); assert.equal((await new Updater(null, () => {}).look()).s, "off"); });
