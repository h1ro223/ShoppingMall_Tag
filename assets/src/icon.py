"""ドット絵のアイコン（ショッピングモールで鬼に追われる）。使い方: python icon.py <書き出すフォルダ>"""
import sys
from PIL import Image, ImageDraw
N = 64
OL = (30, 16, 38, 255)

def layer(): im = Image.new('RGBA', (N, N), (0, 0, 0, 0)); return im, ImageDraw.Draw(im)
def rgb(h, a=255): return ((h >> 16) & 255, (h >> 8) & 255, h & 255, a)
def rect(d, x0, y0, x1, y1, c): d.rectangle([x0, y0, x1, y1], fill=rgb(c))
def poly(d, pts, c): d.polygon(pts, fill=rgb(c), outline=rgb(c))
def oval(d, x0, y0, x1, y1, c): d.ellipse([x0, y0, x1, y1], fill=rgb(c))
def px(d, pts, c):
    for p in pts: d.point(p, fill=rgb(c))
def line(d, pts, c, w=1): d.line(pts, fill=rgb(c), width=w)
def outline(im, col=OL):
    """透明でない所のまわりに1ドットのふち"""
    src = im.load(); out = im.copy(); o = out.load()
    for y in range(N):
        for x in range(N):
            if src[x, y][3]: continue
            if any(0 <= x + a < N and 0 <= y + b < N and src[x + a, y + b][3] for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))): o[x, y] = col
    return out

# ======== 背景：ショッピングモール ========
bg = Image.new('RGBA', (N, N), rgb(0xf3e3c3)); d = ImageDraw.Draw(bg)
# 天窓と夜空
for y, c in enumerate((0x1b2a63, 0x1b2a63, 0x22357a, 0x22357a, 0x2b4492, 0x2b4492, 0x3858a8, 0x3858a8, 0x4a6cba, 0x4a6cba, 0x5d82c8)): rect(d, 0, y, 63, y, c)
px(d, [(6, 3), (19, 6), (27, 2), (41, 4), (58, 2), (52, 7), (11, 8)], 0xffffff)
d.arc([-6, 1, 69, 30], 180, 360, fill=rgb(0xe8eef8))
for x in (8, 20, 32, 44, 56): line(d, [(x, {8: 5, 20: 2, 32: 1, 44: 2, 56: 5}[x]), (x, 10)], 0xe8eef8)
# 上の階のはり
rect(d, 0, 10, 63, 12, 0xfff3d8); rect(d, 0, 12, 63, 12, 0xc9a86a)
def shop(x, y0, y1, sign, wall, awning=None):
    rect(d, x, y0, x + 15, y1, wall)
    rect(d, x + 2, y0 + 1, x + 13, y0 + 3, sign)
    for k in range(x + 4, x + 12, 2): px(d, [(k, y0 + 2)], 0xffffff)
    top = y0 + 5
    rect(d, x + 2, top, x + 13, y1, 0x6b4a52); rect(d, x + 3, top + 1, x + 12, y1, 0xffd488); rect(d, x + 3, top + 1, x + 12, top + 2, 0xffe9b8)
    rect(d, x + 7, top + 1, x + 8, y1, 0xb98a62)
    if awning:
        for i in range(x + 1, x + 15):
            c = awning if ((i - x - 1) // 2) % 2 == 0 else 0xfff8ea
            rect(d, i, top - 1, i, top + 1, c)
            if (i - x - 1) % 2 == 0: px(d, [(i, top + 2)], c)
# 2階の店
for i, (s, w) in enumerate(((0xc83b4c, 0xe9d3ae), (0x2e8a78, 0xf1e0c0), (0x3d63b0, 0xe9d3ae), (0xb4579a, 0xf1e0c0))): shop(i * 16, 13, 23, s, w)
for x, c in ((4, 0xe0506a), (11, 0x4aa0d8), (20, 0x6ac070), (27, 0xf0a030), (36, 0xd060a0), (43, 0x4aa0d8), (52, 0xf0a030), (59, 0x6ac070)): rect(d, x, 21, x + 1, 23, c)
# 2階の手すりと床の厚み
for x in range(64):
    if x % 2 == 0: px(d, [(x, 23)], 0xbfe6f2)
rect(d, 0, 22, 63, 22, 0xf2c14e)
for x in range(2, 64, 8): rect(d, x, 22, x, 24, 0xc8952e)
rect(d, 0, 25, 63, 27, 0xfff3d8); rect(d, 0, 27, 63, 27, 0xc9a86a); rect(d, 0, 28, 63, 28, 0x8c6a58)
# 1階の店
for i, (s, w, a) in enumerate(((0x2f7d4f, 0xf6e7c8, 0xd8404a), (0x8a4fb0, 0xead2a8, None), (0xd8742c, 0xf6e7c8, 0x2f9a62), (0x2a6fb8, 0xead2a8, None))): shop(i * 16, 29, 45, s, w, a)
for x, c in ((4, 0xe0506a), (10, 0x4aa0d8), (19, 0x6ac070), (22, 0xf0a030), (28, 0xd060a0), (35, 0x4aa0d8), (44, 0x6ac070), (51, 0xf0a030), (55, 0xe0506a), (60, 0x4aa0d8)):
    rect(d, x, 41, x + 1, 45, c); px(d, [(x, 40)], 0xf2c8a0)
# ガーランドと電飾
for x in range(64):
    y = 25 + [0, 1, 1, 2, 2, 2, 1, 1][x % 8]
    px(d, [(x, y), (x, y + 1)], 0x1f7a45)
    if x % 4 == 1: px(d, [(x, y + 1)], (0xff5a50, 0xffd23f, 0x6fd8ff)[(x // 4) % 3])
# 床
rect(d, 0, 46, 63, 46, 0x8c6a58); rect(d, 0, 47, 63, 63, 0xead9bc)
for y in (49, 53, 59): rect(d, 0, y, 63, y, 0xd3bd9a)
for x in range(-40, 110, 12): line(d, [(32 + (x - 32) * .55, 47), (32 + (x - 32) * 1.25, 63)], 0xd3bd9a)
rect(d, 0, 52, 63, 61, 0xb8283a); rect(d, 0, 52, 63, 52, 0xf2c14e); rect(d, 0, 61, 63, 61, 0xf2c14e)
for x in range(3, 64, 9): px(d, [(x, 55), (x + 4, 59)], 0x9c1f30)
# 背景は少し白っぽくして、人物を目立たせる
bg = Image.blend(bg, Image.new('RGBA', (N, N), rgb(0x9a90b8)), .14)

# ======== 鬼（右向きで追いかける） ========
def ink(parts):
    """部品ごとにふちを付けて重ねる"""
    base = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    for fn in parts:
        im, dd = layer(); fn(dd); base.alpha_composite(outline(im))
    return base

def club(d):
    line(d, [(10, 40), (6, 30)], 0x7a4a2a, 3)
    poly(d, [(1, 12), (7, 10), (11, 27), (6, 29)], 0x5a6078); line(d, [(3, 13), (7, 26)], 0x8a92ac)
    px(d, [(0, 14), (1, 19), (3, 24), (8, 11), (9, 16), (11, 21), (12, 25), (4, 10)], 0xffd23f)
    px(d, [(4, 17), (8, 21), (6, 14)], 0xffd23f)
def back_arm(d): line(d, [(13, 42), (9, 40), (9, 36)], 0xc4222c, 4); oval(d, 6, 34, 11, 39, 0xc4222c)
def back_leg(d):
    line(d, [(15, 50), (11, 55), (7, 55)], 0xb51e2a, 4); oval(d, 3, 51, 8, 57, 0xc4222c)
def front_leg(d):
    line(d, [(22, 50), (25, 55), (25, 58)], 0xe0303a, 4); oval(d, 23, 56, 30, 60, 0xe0303a); px(d, [(30, 58), (30, 60)], 0xfff0d0)
def torso(d):
    oval(d, 10, 36, 28, 52, 0xe0303a); oval(d, 12, 37, 20, 43, 0xf25048)
    poly(d, [(10, 46), (28, 46), (29, 52), (25, 50), (22, 53), (18, 50), (15, 53), (12, 50), (10, 51)], 0xffc62e)
    for x in (13, 19, 25): line(d, [(x, 47), (x - 1, 50)], 0x3a2030)
    line(d, [(11, 46), (28, 46)], 0x8a5a10)
def horns(d):
    poly(d, [(12, 21), (12, 16), (14, 12), (15, 17), (18, 20)], 0xfff0c0); poly(d, [(23, 20), (27, 16), (30, 11), (31, 17), (28, 22)], 0xfff0c0)
    px(d, [(13, 19), (14, 19), (15, 20), (27, 19), (28, 19), (29, 18)], 0xe0a83a); line(d, [(12, 21), (18, 20)], 0xc88a24); line(d, [(23, 20), (28, 22)], 0xc88a24)
def head(d):
    oval(d, 9, 19, 32, 41, 0xe8343c); oval(d, 17, 22, 26, 26, 0xf85a50)
    d.chord([9, 30, 32, 41], 20, 160, fill=rgb(0xc4222c))
def hair(d):
    for x, y, r in ((13, 21, 4), (18, 19, 4), (24, 20, 4), (29, 23, 3), (10, 25, 4), (9, 30, 3), (16, 22, 3), (27, 22, 3)): oval(d, x - r, y - r, x + r, y + r, 0x2c1c44)
    px(d, [(12, 19), (13, 18), (18, 16), (19, 17), (24, 18), (8, 25), (29, 21), (9, 29)], 0x6a4a90)
oni = ink([club, back_arm, back_leg, torso, front_leg, head, hair, horns])
d = ImageDraw.Draw(oni)
line(d, [(17, 27), (21, 29)], 0x1e1026, 2); line(d, [(31, 26), (26, 29)], 0x1e1026, 2)             # まゆ
rect(d, 18, 30, 22, 33, 0xffffff); rect(d, 26, 30, 30, 33, 0xffffff); rect(d, 21, 31, 22, 33, 0x1e1026); rect(d, 29, 31, 30, 33, 0x1e1026)
px(d, [(18, 30), (26, 30)], 0xf0c8c8)
poly(d, [(18, 35), (31, 35), (29, 39), (25, 40), (21, 39)], 0x54081a); line(d, [(18, 35), (31, 35)], 0x1e1026)
px(d, [(20, 36), (20, 37), (21, 36), (28, 36), (29, 36), (29, 37), (23, 39), (27, 39)], 0xffffff); rect(d, 23, 38, 27, 38, 0xf0707c)
px(d, [(24, 33), (25, 34)], 0x9a1420)
def front_arm(dd):
    line(dd, [(23, 43), (29, 45), (33, 42)], 0xe8343c, 4); oval(dd, 31, 38, 36, 44, 0xe8343c)
    line(dd, [(27, 44), (28, 47)], 0xffc62e, 2)
    px(dd, [(37, 38), (38, 39), (37, 41), (38, 42), (37, 43)], 0xfff0c0)
oni.alpha_composite(ink([front_arm]))

# ======== 逃げる人（右へ走りながら振り返る） ========
def p_back_arm(d): line(d, [(48, 45), (44, 46), (42, 43)], 0x1d62b8, 3); rect(d, 41, 41, 43, 43, 0xf0bc92)
def p_back_leg(d):
    line(d, [(49, 50), (45, 54), (42, 52)], 0x2a3150, 3); rect(d, 40, 49, 43, 52, 0xffffff); line(d, [(40, 49), (40, 52)], 0xff4a5a)
def p_front_leg(d):
    line(d, [(52, 50), (56, 53), (55, 57)], 0x39426a, 3); rect(d, 54, 57, 59, 59, 0xffffff); line(d, [(54, 59), (59, 59)], 0xff4a5a)
def p_body(d):
    poly(d, [(47, 41), (55, 41), (55, 51), (47, 51)], 0x2b8cf0); rect(d, 47, 48, 55, 51, 0x2275d0)
    line(d, [(52, 42), (52, 45)], 0xffffff); line(d, [(54, 42), (54, 44)], 0xffffff)
def p_head(d):
    oval(d, 43, 28, 58, 43, 0xffd2ae)
def p_hair(d):
    d.chord([42, 26, 59, 42], 165, 350, fill=rgb(0x7a4420)); oval(d, 51, 28, 59, 36, 0x7a4420)
    poly(d, [(43, 33), (49, 31), (47, 35), (52, 31), (55, 33)], 0x7a4420); px(d, [(59, 29), (60, 31), (59, 37), (58, 38)], 0x7a4420)
    px(d, [(46, 28), (47, 28), (48, 27), (53, 29), (54, 29)], 0xb06c34)
def p_front_arm(d): line(d, [(53, 44), (58, 45), (60, 41)], 0x2b8cf0, 3); rect(d, 59, 39, 61, 41, 0xffd2ae)
man = ink([p_back_arm, p_back_leg, p_body, p_front_leg, p_head, p_hair, p_front_arm])
d = ImageDraw.Draw(man)
rect(d, 45, 35, 47, 38, 0xffffff); rect(d, 51, 35, 53, 38, 0xffffff); rect(d, 45, 36, 46, 38, 0x1e1026); rect(d, 51, 36, 52, 38, 0x1e1026)   # うしろ（鬼）を見る目
px(d, [(45, 36), (51, 36)], 0x6a5a80)
line(d, [(45, 33), (47, 34)], 0x4a2410); line(d, [(52, 34), (54, 33)], 0x4a2410)
rect(d, 48, 40, 50, 41, 0x54081a); px(d, [(49, 41)], 0xf0707c)
px(d, [(44, 39), (54, 39), (55, 39)], 0xff9a8a)

# ======== あせ・土けむり・スピード線 ========
def sweat(x, y):
    def f(d): px(d, [(x, y), (x, y + 1)], 0x9fe4ff); rect(d, x - 1, y + 2, x + 1, y + 3, 0x9fe4ff); px(d, [(x - 1, y + 2)], 0xffffff)
    return f
def dust(x, y, r):
    def f(d): oval(d, x - r, y - r, x + r, y + r, 0xfff6e6); px(d, [(x, y + r)], 0xd8c4a0)
    return f
fx = ink([sweat(40, 26), sweat(61, 23), dust(39, 59, 1), dust(35, 60, 1)])
d = ImageDraw.Draw(fx)
for x0, x1, y in ((37, 42, 47), (36, 39, 55), (0, 3, 45)): line(d, [(x0, y), (x1, y)], 0xffffff)

art = bg.copy()
for l in (oni, man, fx): art.alpha_composite(l)

def save(out, name, size):
    big = art.resize((N * 32, N * 32), Image.NEAREST)          # 大きくしてから縮めると、どの大きさでもドットがくっきり
    big.resize((size, size), Image.BOX).convert('RGB').save(f'{out}/{name}.png', optimize=True)

if __name__ == '__main__':
    out = sys.argv[1]
    for name, size in (('icon-512', 512), ('icon-192', 192), ('apple-touch-icon', 180)): save(out, name, size)
    # タブ用は小さいので、鬼の顔を1ドット＝1ピクセルで切り出す
    art.crop((5, 9, 37, 41)).convert('RGB').save(f'{out}/favicon-32.png', optimize=True)
