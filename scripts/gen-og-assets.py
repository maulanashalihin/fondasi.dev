"""Generate elegant OG assets: background + brand lockup logo.

Outputs (exact OG size where it matters):
- src/assets/og/og-bg.png   1200x630, baked frame: gradient, dot grid,
  emerald/blue glows, left accent bar, footer divider + tagline.
- src/assets/og/og-logo.png transparent lockup (F-mark + fondasi.dev),
  rendered at 2x for crisp downscale in CanvasKit.
"""
from PIL import Image, ImageDraw, ImageFont
import math, os

OUT = "src/assets/og"
os.makedirs(OUT, exist_ok=True)

W, H = 1200, 630
INTER_B = "src/assets/fonts/Inter-Bold.ttf"
INTER_R = "src/assets/fonts/Inter-Regular.ttf"

def lerp(a, b, t):
    return tuple(int(x + (y - x) * t) for x, y in zip(a, b))

# ---------------------------------------------------------------- background
bg = Image.new("RGB", (W, H))
px = bg.load()
top, bottom = (13, 20, 32), (9, 12, 16)
for y in range(H):
    c = lerp(top, bottom, y / (H - 1))
    for x in range(W):
        px[x, y] = c

ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
d = ImageDraw.Draw(ov)

def radial(cx, cy, radius, color, peak):
    """Additive radial glow."""
    for r in range(radius, 0, -4):
        t = 1 - r / radius
        a = int(peak * (t ** 1.8))
        d.ellipse([cx - r, cy - r, cx + r, cy + r],
                  fill=color + (a,))

radial(1020, 40, 460, (16, 185, 129), 44)   # emerald, top-right
radial(120, 700, 520, (59, 130, 246), 22)   # slate blue, bottom-left
bg = Image.alpha_composite(bg.convert("RGBA"), ov)
d = ImageDraw.Draw(bg)

# dot grid: strongest near the top-right glow, fading out over the
# text zone (left / center-bottom) so glyphs stay clean.
STEP = 28
GX, GY, GR = 1050, 30, 520
for gy in range(36, H - 80, STEP):
    for gx in range(36, W - 24, STEP):
        dist = math.hypot(gx - GX, gy - GY) / GR
        a = int(8 * max(0.0, 1 - dist) ** 1.5)
        if a <= 0:
            continue
        d.ellipse([gx - 1, gy - 1, gx + 1, gy + 1],
                  fill=(148, 163, 184, a))

# left accent bar: 6px, emerald gradient
for y in range(H):
    c = lerp((52, 211, 153), (5, 150, 105), y / (H - 1))
    for x in range(6):
        bg.putpixel((x, y), c + (255,))

d = ImageDraw.Draw(bg)
PAD = 72
# footer divider (sits below the lowest possible text line)
d.line([(PAD, 566), (W - PAD, 566)], fill=(241, 245, 249, 12), width=1)

# footer tagline (baked, static so it never collides with dynamic text)
f_brand = ImageFont.truetype(INTER_B, 22)
f_sub = ImageFont.truetype(INTER_R, 22)
d.text((PAD, 583), "fondasi.dev", font=f_brand, fill=(226, 232, 240, 255))
w0 = d.textlength("fondasi.dev", font=f_brand)
d.text((PAD + w0 + 14, 583), "·  Performance & Security Engineering",
       font=f_sub, fill=(100, 116, 139, 255))

bg.convert("RGB").save(f"{OUT}/og-bg.png")
print("wrote", f"{OUT}/og-bg.png", bg.size)

# ---------------------------------------------------------------- logo lockup
S = 2                      # 2x supersample
MARK = 76 * S
R = 16 * S
logo_h = MARK + 8 * S
mark = Image.new("RGBA", (MARK + 8 * S, logo_h), (0, 0, 0, 0))
md = ImageDraw.Draw(mark)
mx, my = 4 * S, 4 * S
# tile
md.rounded_rectangle([mx, my, mx + MARK, my + MARK], radius=R,
                     fill=(19, 28, 46, 255),
                     outline=(42, 58, 85, 255), width=int(1.5 * S))
# F column (match favicon proportions)
fx, fy, fw = mx + MARK * 20 / 64, my + MARK * 13 / 64, MARK * 8 / 64
md.rounded_rectangle([fx, fy, fx + fw, fy + MARK * 29 / 64], radius=1.5 * S,
                     fill=(248, 250, 252, 255))
md.rounded_rectangle([fx, fy, fx + MARK * 26 / 64, fy + MARK * 8 / 64],
                     radius=1.5 * S, fill=(248, 250, 252, 255))
md.rounded_rectangle([fx, fy + MARK * 13 / 64, fx + MARK * 19 / 64,
                      fy + MARK * 20 / 64], radius=1.5 * S,
                     fill=(248, 250, 252, 255))
# emerald slab
md.rounded_rectangle([mx + MARK * 14 / 64, my + MARK * 46 / 64,
                      mx + MARK * 50 / 64, my + MARK * 52 / 64],
                     radius=2 * S, fill=(16, 185, 129, 255))

word = "fondasi.dev"
fw_font = ImageFont.truetype(INTER_B, 44 * S)
tmp = ImageDraw.Draw(Image.new("RGBA", (10, 10)))
tw = int(tmp.textlength(word, font=fw_font))
GAP = 22 * S
LW, LH = MARK + 8 * S + GAP + tw + 8 * S, logo_h
logo = Image.new("RGBA", (int(LW), int(LH)), (0, 0, 0, 0))
logo.alpha_composite(mark, (0, 0))
ld = ImageDraw.Draw(logo)
asc, desc = fw_font.getmetrics()
ty = (LH - (asc + desc)) // 2 - desc // 4
ld.text((MARK + 8 * S + GAP, ty), word, font=fw_font,
        fill=(248, 250, 252, 255))
logo.save(f"{OUT}/og-logo.png")
print("wrote", f"{OUT}/og-logo.png", logo.size,
      "-> display at width", round(logo.size[0] / S))
