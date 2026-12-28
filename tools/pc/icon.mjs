// アプリの印を作る： pc/node_modules/.bin/electron tools/pc/icon.mjs　小さい大きさは帽子の線画、大きいものはスマホ版と同じ顔
import { app, BrowserWindow } from "electron";
import { readFileSync, writeFileSync } from "node:fs";
const R = new URL("../../", import.meta.url), face = readFileSync(new URL("android/app/src/main/res/drawable-nodpi/ic_face.webp", R)).toString("base64"), hat = [...readFileSync(new URL("android/app/src/main/res/drawable/ic_hat.xml", R), "utf8").matchAll(/pathData="([^"]+)"/g)].map((m) => m[1]);
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false }); await w.loadURL("data:text/html,");
  const png = async (s) => Buffer.from(await w.webContents.executeJavaScript(`(async()=>{const s=${s},c=document.createElement("canvas");c.width=c.height=s;const g=c.getContext("2d");if(s>=48){const i=new Image();i.src="data:image/webp;base64,${face}";await i.decode();g.beginPath();g.roundRect(0,0,s,s,s*.16);g.clip();g.imageSmoothingQuality="high";g.drawImage(i,66,60,300,300,0,0,s,s);g.lineWidth=s*.05;g.strokeStyle="#c1935a";g.beginPath();g.roundRect(0,0,s,s,s*.16);g.stroke()}else{g.fillStyle="#2a1215";g.beginPath();g.roundRect(0,0,s,s,s*.2);g.fill();const k=s/44*1.08;g.translate(-s*.04,s*.04);g.scale(k,k);${JSON.stringify(hat)}.forEach((d,n)=>{g.fillStyle=n===2?"#f2ad5c":"#f0d9a8";g.fill(new Path2D(d))})}return c.toDataURL("image/png").split(",")[1]})()`), "base64");
  const sizes = [16, 20, 24, 32, 48, 64, 128, 256], pics = []; for (const s of sizes) pics.push(await png(s));
  const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4); let at = head.length;
  pics.forEach((p, n) => { const o = 6 + 16 * n; head[o] = head[o + 1] = sizes[n] % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(p.length, o + 8); head.writeUInt32LE(at, o + 12); at += p.length; });
  writeFileSync(new URL("pc/icon.ico", R), Buffer.concat([head, ...pics])); writeFileSync(new URL("pc/icon.png", R), pics.at(-1)); if (process.env.SEE) writeFileSync(process.env.SEE, pics[3]); app.quit();
});
