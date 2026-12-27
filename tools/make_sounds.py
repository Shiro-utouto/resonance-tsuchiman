"""通知音3つを合成して res/raw に書き出す。録音や既存の曲は使っていない。"""
import math, struct, sys, wave
R = 22050
def tone(buf, f, t, d, g, tri=False):
    a = int(t * R)
    for k in range(int(d * R)):
        if a + k >= len(buf): break
        x = k / R
        env = min(1, x / .008) * math.exp(-6.9 * x / d)
        p = (f * x) % 1
        s = (4 * abs(p - .5) - 1) if tri else math.sin(2 * math.pi * p)
        buf[a + k] += g * env * s
def save(name, sec, notes):
    b = [0.0] * int(sec * R)
    for n in notes: tone(b, *n)
    m = max(map(abs, b)) or 1
    with wave.open(f"{sys.argv[1]}/{name}.wav", "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(R)
        w.writeframes(b"".join(struct.pack("<h", int(v / m * 28000)) for v in b))
save("bell", 3.4, [(f, t, d, g) for t in (0, 1.1) for f, g, d in ((196, .22, 2.6), (233, .1, 2), (392, .1, 1.6), (529, .07, 1.1), (787, .04, .7))])
save("box", 2.1, [n for f, t in ((659, 0), (784, .22), (740, .44), (587, .72), (622, 1.12)) for n in ((f * 2, t, .9, .12, True), (f * 4.02, t, .35, .03))])
save("glass", 1.4, [(f, t, 1.1, .07) for f, t in ((2093, 0), (2637, .07), (1865, .16), (3136, .2))])
