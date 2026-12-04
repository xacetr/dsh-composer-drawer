# -*- coding: utf-8 -*-
from PIL import Image, ImageDraw
import os

S = 180
img = Image.new("RGB", (S, S), (0, 0, 0))
d = ImageDraw.Draw(img)

# vertical gradient background: deep slate -> near-black
for y in range(S):
    t = y / (S - 1)
    r = int(24 + 10 * (1 - t))
    g = int(33 + 14 * (1 - t))
    b = int(48 + 22 * (1 - t))
    d.line([(0, y), (S, y)], fill=(r, g, b))

# rounded card hint
d.rounded_rectangle([18, 52, 162, 128], radius=22, fill=(255, 255, 255, 26), outline=(120, 150, 190))

# 3x3 dot grid (the plugin's trigger)
cx, cy, step, rad = 90, 90, 22, 6
for i in range(-1, 2):
    for j in range(-1, 2):
        x, y = cx + i * step, cy + j * step
        d.ellipse([x - rad, y - rad, x + rad, y + rad], fill=(226, 236, 250))

out = r"E:/AI/dsh-data/dsh-plugins/dsh-composer-drawer/assets/icon-180.png"
os.makedirs(os.path.dirname(out), exist_ok=True)
img.save(out, optimize=True)
print(out, img.size, os.path.getsize(out))
