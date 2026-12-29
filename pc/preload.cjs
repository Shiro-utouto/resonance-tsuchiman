// 画面に渡すのは、この決まった口だけ。鍵と住所は渡さない
const { contextBridge, ipcRenderer: ipc } = require("electron");
contextBridge.exposeInMainWorld("pc", {
  app: true,
  on: (state, set) => { ipc.on("state", (e, x) => state(x)); ipc.on("set", (e, x) => set(x)); ipc.send("hello"); },
  onUpdate: (f) => { ipc.on("update", (e, x) => f(x)); ipc.send("helloUpdate"); }, findUpdate: () => ipc.invoke("findUpdate"), install: () => ipc.send("install"), licenses: () => ipc.send("licenses"),
  onGo: (f) => ipc.on("go", (e, x) => f(x)),
  saveWatch: (w) => ipc.invoke("saveWatch", w), dropWatch: (id) => ipc.invoke("dropWatch", id), poll: () => ipc.invoke("poll"),
  saveSet: (x) => ipc.send("saveSet", x), setup: (x) => ipc.invoke("setup", x), pair: (x) => ipc.invoke("pair", x), place: () => ipc.invoke("place"),
  newCode: () => ipc.invoke("newCode"), pcs: () => ipc.invoke("pcs"), dropPc: (id) => ipc.invoke("dropPc", id), history: (x) => ipc.invoke("history", x), open: (to) => ipc.send("open", to), menu: () => ipc.send("menu"),
});
