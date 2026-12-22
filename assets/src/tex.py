# 材質の画像を作る： python tex.py <Poly Haven 素材フォルダ>
# できる物： <名前>.webp（色） と <名前>_n.webp（R,G=でこぼこの向き B=ざらざら具合）
# made by hiro/ヒロ
import sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
SRC = sys.argv[1] if len(sys.argv) > 1 else ''
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'plaza', 'tex')
rng = np.random.default_rng(7)


def noise(n, base, octv=5, pers=.5):
    """つなぎ目のないノイズ"""
    o = np.zeros((n, n)); a = 1; t = 0
    for k in range(octv):
        m = base << k
        if m > n: break
        g = rng.random((m, m)); x = np.arange(n) / n * m; i = x.astype(int); f = x - i; f = f * f * (3 - 2 * f); j = (i + 1) % m
        r = g[i][:, i] * (1 - f)[None] + g[i][:, j] * f[None]; q = g[j][:, i] * (1 - f)[None] + g[j][:, j] * f[None]
        o += (r * (1 - f)[:, None] + q * f[:, None]) * a; t += a; a *= pers
    return o / t


def nrm(h, k):
    """高さ → でこぼこの向き（つなぎ目なし）"""
    dx = (np.roll(h, 1, 1) - np.roll(h, -1, 1)) * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    l = np.sqrt(dx * dx + dy * dy + 1); return dx / l * .5 + .5, dy / l * .5 + .5


def save(name, rgb, nr=None, q=86):
    os.makedirs(OUT, exist_ok=True)
    Image.fromarray((rgb.clip(0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{name}.webp', quality=q, method=6)
    if nr is not None: Image.fromarray((np.stack(nr, -1).clip(0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{name}_n.webp', quality=90, method=6)
    print(name, rgb.shape, rgb.mean((0, 1)).round(3), [os.path.getsize(f'{OUT}/{f}') // 1024 for f in os.listdir(OUT) if f.startswith(name)])


def load(d, k='diffuse', n=1024):
    return np.asarray(Image.open(f'{SRC}/{d}/{k}.jpg').convert('RGB').resize((n, n), Image.LANCZOS)) / 255.


def to_mean(a, m):
    """平均の色を合わせる（模様の濃さはそのまま）"""
    return a * (np.array(m) / a.mean((0, 1)))


def tile():
    n = 1024; t = n // 4; base = np.array([.905, .875, .815]); c = np.ones((n, n, 3)) * base
    big = noise(n, 6, 6, .55) - .5; fine = noise(n, 128, 3, .8) - .5
    vein = np.abs(noise(n, 5, 6, .5) - .5); vein = np.exp(-(vein / .012) ** 2) * (noise(n, 4, 3) > .5)
    tone = rng.normal(0, .012, (4, 4)); warm = rng.normal(0, .006, (4, 4)); sh = np.zeros((n, n)); cb = np.zeros((n, n)); rg = np.zeros((n, n))
    for i in range(4):
        for j in range(4):
            s = np.s_[i * t:(i + 1) * t, j * t:(j + 1) * t]; oy, ox = rng.integers(0, n, 2); q = np.roll(big, (oy, ox), (0, 1))[s]; v = np.roll(vein, (oy, ox), (0, 1))[s]
            sh[s] = q * .10 + tone[i, j] - v * .035; cb[s] = warm[i, j] + q * .02; rg[s] = rng.normal(0, .015)
    c = c * (1 + sh[..., None] + fine[..., None] * .035); c[..., 2] *= 1 - cb; sp = rng.random((n, n)); c -= ((sp > .9965) * .07)[..., None]
    x = np.minimum(np.arange(n) % t, t - 1 - np.arange(n) % t); d = np.minimum(x[None], x[:, None]).astype(float)     # 目地まで何ピクセルか
    g = np.clip(1.6 - d, 0, 1); c = c * (1 - g[..., None]) + np.array([.60, .56, .50]) * g[..., None]
    h = np.minimum(d, 3) / 3; nx, ny = nrm(h, .9); r = .13 + rg + (noise(n, 8, 5) - .5) * .07 + g * .55
    save('tile', c, (nx, ny, r), 84)


def stone():
    n = 1024; a = noise(n, 4, 7, .58); w = noise(n, 3, 5); v = np.exp(-(np.abs(noise(n, 4, 7, .55) - .5) / .010) ** 2) * (w > .47); v2 = np.exp(-(np.abs(noise(n, 9, 6, .55) - .5) / .008) ** 2)
    sp = noise(n, 256, 2, .9) - .5; k = .93 + (a - .5) * .15 + sp * .06 - v * .045 + v2 * .03; c = k[..., None] * np.array([1.0, .985, .955]); x = np.arange(n)
    save('stone', c, (*nrm(np.zeros((n, n)), 1), .16 + (noise(n, 8, 4) - .5) * .06), 84)


def wood():
    a = load('oak_veneer_01'); m = a.mean((0, 1)); a = m + (a - m) * .8; r = load('oak_veneer_01', 'rough')[..., 0]; h = load('oak_veneer_01', 'displacement')[..., 0]
    save('oak', to_mean(a, (.80, .69, .55)), (*nrm(h, 3.0), .42 + (r - r.mean()) * .8))
    a = load('laminate_floor_02'); N = load('laminate_floor_02', 'nor_gl'); r = load('laminate_floor_02', 'rough')[..., 0]
    save('plank', to_mean(a, (.70, .565, .43)), (N[..., 0], N[..., 1], .34 + (r - r.mean()) * .8))


def fabric():
    n = 512; x = np.arange(n) / n * TAU * 64; X, Y = np.meshgrid(x, x); h = np.maximum(np.sin(X) * (np.sin(Y * .5) > 0), np.sin(Y) * (np.sin(X * .5) > 0)); h = h * .5 + .5
    c = (.80 + h * .16 + (noise(n, 64, 3) - .5) * .12)[..., None] * np.ones(3); save('fabric', c, (*nrm(h, .8), .86 + h * .1), 80)


def carpet():
    """じゅうたん：毛足のむらと、ふまれた跡のうすい濃淡"""
    n = 512; f = noise(n, 128, 2, .9); m = noise(n, 10, 4); g = rng.random((n, n)); h = f * .6 + g * .4
    save('carpet', (.80 + (h - .5) * .42 + (m - .5) * .30)[..., None] * np.ones(3), (*nrm(np.asarray(Image.fromarray((h * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1))) / 255., 1.2), np.full((n, n), .95)), 80)


def fir():
    """もみの枝の絵（左=大きな枝、右=手すりやリース用の小枝。下がつけ根）→ fir.webp（すける部分つき）"""
    W, H = 1024, 2048; out = Image.new('RGB', (W * 2, H), (78, 122, 76)); al = Image.new('L', (W * 2, H), 0)
    for side, (tw, nl, nw, lt, gap, an) in enumerate(((9, 88, 7, .385, 1.25, (.66, .86)), (4, 160, 11, .37, 1.75, (.62, .92)))):
        im = Image.new('RGB', (W, H), (78, 122, 76)); a = Image.new('L', (W, H), 0); d, e = ImageDraw.Draw(im), ImageDraw.Draw(a)
        def twig(x, y, ang, L, k):
            """1本の小枝：軸の両がわに葉をならべ、手前にも重ねる"""
            dx, dy = np.sin(ang), -np.cos(ang); m = int(L / (nw * gap))
            for lay in range(3):
                for i in range(m):
                    t = (i + rng.random()) / m; px, py = x + dx * L * t, y + dy * L * t; l = nl * (1 - .45 * t ** 3) * rng.uniform(.8, 1.12) * (1, .92, .7)[lay]
                    for sg in (-1, 1):
                        q = ang + sg * rng.uniform(.62, 1.02) * (1, .85, .45)[lay]; X, Y = px + np.sin(q) * l, py - np.cos(q) * l; b = (.50, .80, 1.12)[lay] * rng.uniform(.8, 1.18) * k * (.80 + .35 * t); c = np.array([92, 140, 88]) * b + np.array([40, 34, 8]) * max(0, b - .75) * 1.5
                        c = tuple(int(v) for v in c.clip(0, 255)); w = max(2, int(nw * rng.uniform(.75, 1.1))); mx, my = px + (X - px) * .62, py + (Y - py) * .62
                        for D, f in ((d, c), (e, 255)): D.line((px, py, mx, my), fill=f, width=w); D.line((mx, my, X, Y), fill=f, width=max(2, w * 2 // 3))
                if lay == 0: d.line((x, y, x + dx * L, y + dy * L), fill=(74, 56, 38), width=nw + 3); e.line((x, y, x + dx * L, y + dy * L), fill=255, width=nw + 3)
        top = nl * .9 + 20
        for i in range(tw * 2):
            t = .04 + .86 * (i // 2 + .5 * (i % 2)) / tw; sg = 1 if i % 2 else -1; twig(W / 2, H - 10 - (H - top) * t, sg * rng.uniform(*an), H * lt * (1 - .72 * t) * rng.uniform(.88, 1.05), rng.uniform(.72, .95))
        twig(W / 2, H - 10, 0, H - 10 - top, .86); out.paste(im, (W * side, 0)); al.paste(a, (W * side, 0))
    out.putalpha(al); r = Image.merge('RGB', out.split()[:3]).resize((1024, 1024), Image.LANCZOS); r.putalpha(al.resize((1024, 1024), Image.LANCZOS)); r.save(f'{OUT}/fir.webp', quality=74, method=6, exact=True); print('fir', os.path.getsize(f'{OUT}/fir.webp') // 1024, 'KB')


TAU = np.pi * 2
if __name__ == '__main__':
    want = sys.argv[2].split(',') if len(sys.argv) > 2 else ['tile', 'stone', 'wood', 'fabric', 'carpet', 'fir']
    for w in want: globals()[w]()
