"""仮の端末の画面を読んで押す。使い方: ui.py tap 文字 / wait 文字 [秒] / none 文字 / dump"""
import re, subprocess, sys, time
def sh(*a): return subprocess.run(["adb", *a], capture_output=True, text=True, timeout=60).stdout
def nodes():
    sh("shell", "rm", "-f", "/sdcard/u.xml"); sh("shell", "uiautomator", "dump", "/sdcard/u.xml")
    out = []
    for m in re.finditer(r"<node [^>]*>", sh("shell", "cat", "/sdcard/u.xml")):
        g = lambda k: (re.search(rf'\b{k}="([^"]*)"', m.group(0)) or [0, ""])[1]
        b = list(map(int, re.findall(r"\d+", g("bounds"))))
        t = (g("text") + " " + g("content-desc")).strip()
        if t and len(b) == 4 and b[2] > b[0] and b[3] > b[1]: out.append((t, b, g("class")))
    return out
def find(q, secs):
    end = time.time() + secs
    while True:
        n = nodes(); hit = [x for x in n if x[0] == q] or [x for x in n if q in x[0]]
        if hit: return hit
        if time.time() > end: return []
        time.sleep(1)
cmd, q = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else "")
secs = float(sys.argv[3]) if len(sys.argv) > 3 else 25
if cmd == "dump": print("\n".join(x[0][:100] for x in nodes())); sys.exit()
if cmd == "none": sys.exit(1 if find(q, 0) else 0)
h = find(q, secs)
if not h: print(f"見つからない: {q}\n--- 画面 ---\n" + "\n".join(x[0][:100] for x in nodes())); sys.exit(1)
if cmd == "tap":
    b = h[-1][1]; sh("shell", "input", "tap", str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2))
print("見えた:", h[-1][0][:120])
