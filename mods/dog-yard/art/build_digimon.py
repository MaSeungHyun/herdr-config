"""Slice the Digimon UP Agumon sheet into the yard's animation strips (one PNG per animation, frames side by side)."""
import json, math, os
from PIL import Image, ImageOps

SHEET = r"C:\Users\seung\Desktop\footer\Mobile - Digimon UP - Partner Digimon - Rookie - Agumon.png"
OUT = r"C:\Users\seung\AppData\Local\Temp\claude\aa591b5b6b71922d\18051a55-2694-4496-b43f-947f8a35bd89\scratchpad\dog-work\art\digimon1"
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT):
    os.remove(os.path.join(OUT, f))

sheet = Image.open(SHEET).convert("RGBA")

def crop(x, y, w, h):
    return sheet.crop((x, y, x + w, y + h))

IDLE = [crop(*b) for b in [(4, 4, 46, 47), (58, 3, 44, 48), (114, 4, 43, 47), (168, 4, 44, 47), (225, 2, 42, 49), (278, 2, 41, 49), (327, 3, 42, 48)]]
RUN = [crop(*b) for b in [(3, 120, 61, 47), (66, 121, 60, 46), (128, 122, 58, 45), (193, 125, 60, 42),
                          (3, 176, 61, 47), (66, 176, 60, 46), (128, 176, 60, 45), (197, 178, 60, 40)]]
LIE = [crop(152, 87, 70, 25), crop(236, 88, 68, 24)]
ROAR = [crop(*b) for b in [(218, 240, 44, 46), (273, 240, 45, 46), (326, 241, 49, 45)]]

CW, CH = 64, 52   # common frame size of the sitting / running sprites (feet on the bottom row)

def on_canvas(im, w, h, dx=0):
    c = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    c.paste(im, ((w - im.width) // 2 + dx, h - im.height), im)
    return c

def strip(frames):
    w, h = frames[0].size
    s = Image.new("RGBA", (w * len(frames), h), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        s.paste(f, (i * w, 0), f)
    return s

def px(im, pts, color):
    for x, y in pts:
        if 0 <= x < im.width and 0 <= y < im.height:
            im.putpixel((x, y), color)

META = {}
NAME = "agumon"

# ── walk: the 8 run frames facing right, then mirrored (left); the mod slides the strip across the yard
run_r = [on_canvas(f, CW, CH) for f in RUN]
run_l = [ImageOps.mirror(f) for f in run_r]
strip(run_r + run_l).save(os.path.join(OUT, f"{NAME}-walk.png"))
W, step = 240, 3
xs = list(range(0, W - CW + 1, step))
seq = [[x, k % 8] for k, x in enumerate(xs)]
seq += [[xs[-1], 0]] * 14
seq += [[x, 8 + k % 8] for k, x in enumerate(reversed(xs))]
seq += [[0, 8]] * 14
META["walk"] = {"w": CW, "h": CH, "n": 16, "span": W, "seq": seq}

# ── idle: sits facing you (7 frames); the same strip serves "resting"
idle = [on_canvas(f, CW, CH) for f in IDLE]
strip(idle).save(os.path.join(OUT, f"{NAME}-idle.png"))
META["idle"] = {"w": CW, "h": CH, "n": 7}
strip(idle).save(os.path.join(OUT, f"{NAME}-rest.png"))
META["rest"] = {"w": CW, "h": CH, "n": 7}
ld = [idle[i] for i in (0, 1, 2, 3, 4, 5)]
strip(ld).save(os.path.join(OUT, f"{NAME}-liedown.png"))
META["liedown"] = {"w": CW, "h": CH, "n": 6}

# ── sleep (session closed): lying down, breathing, z's drifting up
Z = [(0, 0), (1, 0), (2, 0), (2, 1), (1, 2), (0, 3), (1, 3), (2, 3)]
SW, SH = 74, 25 + 20
NS = 8
sl = []
for i in range(NS):
    base = LIE[(i // 2) % 2]
    c = Image.new("RGBA", (SW, SH), (0, 0, 0, 0))
    c.paste(base, (2, SH - base.height), base)
    for k in range(3):
        t = ((i / NS) + k / 3) % 1.0
        if t < 0.85:
            big = 2 if t > 0.35 else 1
            zx, zy = 44 + int(10 * t), 18 - int(18 * t)
            col = (255, 255, 255, 255) if t < 0.6 else (184, 198, 234, 255)
            px(c, [(zx + a * big + da, zy + b * big + db) for a, b in Z for da in range(big) for db in range(big)], col)
    sl.append(c)
strip(sl).save(os.path.join(OUT, f"{NAME}-sleep.png"))
META["sleep"] = {"w": SW, "h": SH, "n": NS}

# ── gift (needs you): roaring, a red "!" bobbing above
GW, GH = 56, 49 + 16
gf = []
order = [0, 1, 2, 1, 0, 1, 2, 1]
for i, r in enumerate(order):
    f = ROAR[r]
    c = Image.new("RGBA", (GW, GH), (0, 0, 0, 0))
    c.paste(f, ((GW - f.width) // 2, GH - f.height), f)
    bob = 0 if i % 2 == 0 else 2
    ex = GW // 2 - 1
    px(c, [(ex + dx, 1 + bob + dy) for dx in range(3) for dy in range(9)], (230, 50, 50, 255))
    px(c, [(ex + dx, 12 + bob + dy) for dx in range(3) for dy in range(3)], (230, 50, 50, 255))
    gf.append(c)
strip(gf).save(os.path.join(OUT, f"{NAME}-gift.png"))
META["gift"] = {"w": GW, "h": GH, "n": len(gf)}

# ── done: sits happily, an XP orb bobbing above
ORB = ["...oooo...", ".ooggggoo.", ".ogGGGGgo.", "ogGGllGGgo", "ogGlcclGgo", "ogGlcclGgo", "ogGGllGGgo", ".ogGGGGgo.", ".ooggggoo.", "...oooo..."]
PH = [{"o": "#1b6b14", "g": "#2a9a1e", "G": "#3cc42c", "l": "#7ef05a", "c": "#2e8a22"},
      {"o": "#3f7410", "g": "#6aae1c", "G": "#9ad42a", "l": "#d6f75c", "c": "#5f9a1a"}]
def hexrgb(h):
    h = h.lstrip("#"); return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (255,)
DW, DH = CW, CH + 24
dn = []
for i in range(8):
    f = idle[i % 7]
    c = Image.new("RGBA", (DW, DH), (0, 0, 0, 0))
    c.paste(f, (0, DH - CH), f)
    ph = PH[(i // 2) % 2]
    oy = 2 + round(2 * math.sin(2 * math.pi * i / 8))
    for j, row in enumerate(ORB):
        for k, ch in enumerate(row):
            if ch in ph:
                for a in range(2):
                    for b in range(2):
                        px(c, [(DW // 2 - 10 + k * 2 + a, oy + j * 2 + b)], hexrgb(ph[ch]))
    dn.append(c)
strip(dn).save(os.path.join(OUT, f"{NAME}-done.png"))
META["done"] = {"w": DW, "h": DH, "n": len(dn)}

# preview
rows = [idle[0], run_r[0], sl[0], gf[0], dn[0]]
sheetp = Image.new("RGBA", (sum(r.width + 8 for r in rows) + 8, max(r.height for r in rows) + 16), (18, 24, 49, 255))
x = 8
for r in rows:
    sheetp.paste(r, (x, sheetp.height - r.height - 8), r); x += r.width + 8
sheetp.resize((sheetp.width * 3, sheetp.height * 3), Image.NEAREST).save(os.path.join(OUT, "..", "_digimon_preview.png"))

with open(os.path.join(OUT, "meta.js"), "w", encoding="utf-8") as f:
    f.write("// generated by build_digimon.py: frame size and count of each sprite strip, per Digimon\n")
    f.write("export const META = " + json.dumps({NAME: META}) + ";\n")
print("ok", {k: (v["w"], v["h"], v["n"]) for k, v in META.items()})
