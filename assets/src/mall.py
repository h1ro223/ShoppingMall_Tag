# モール全体（通路・コート・入口・店の外がわ・大型施設）の形。配置は mall_layout.json（ゲームから書き出した物）
# 広場（arch.py など）と同じ見た目の部品を使い、x=160〜214 の広場には何も置かない
# made by hiro/ヒロ
import json, os, random
from lib import *
import arch
from arch import STEEL, DSTEEL, BRASS, LED, WHITE, UVP, UVM, UVF, picture, esc_prof, ESC_HW, ESC_LEN, ESC_FLAT
from art import ART
HERE = os.path.dirname(os.path.abspath(__file__)); L = json.load(open(os.path.join(HERE, 'mall_layout.json')))
OAK = dict(col=0xf7eee2, rough=0.5); WT = dict(col=0xf1efea, rough=0.5); DARK = dict(col=0x2a2a2c, rough=0.6)
SQ = math.sqrt(.5)
TRI1 = [(100, 32), (117, 32), (117, 50), (116.36, 50)]; TRI2 = [(123.64, 58), (140, 58), (140, 76)]
WC2 = [tuple(p) for p in L['wcourt']]
RUNGS = L['rungs']


def cx(x): return '%x' % max(0, min(12, int((x - 30) // 40)))
CG = dict(s=3, a=2, g=2, l=2, i=2, h=2)      # 大きくまとめる種類（描く回数を減らす）


def ck(k, f, x, z): return f'{k}{f}{int(cx(x), 16) // CG.get(k, 1):x}{0 if z < 54 else 1}'


def protos(S):
    """何度も使う小さな部品（長さ1の箱は、のばして使う）"""
    for nm, k in (('barM', dict(col=0xffffff, rough=.3, metal=1.0)), ('barW', dict(col=0xffffff, rough=.5))):
        with S.new(nm): S.box('std', -.5, -.5, -.5, .5, .5, .5, **k)
    put = S.inst; same = dict(barS=('barM', STEEL['col']), barD=('barM', DSTEEL['col']), barB=('barM', BRASS['col']), barK=('barW', 0x1f2022))

    def inst(name, *a, tint=0xffffff, **k):      # 色ちがいの棒は、同じひな形に色をつけて使う（描く回数を減らす）
        if name in same: nm, c = same[name]; name, tint = nm, tuple(np.array(srgb(tint)) * srgb(c))
        put(name, *a, tint=tint, **k)
    S.inst = inst
    with S.new('dl'):
        S.lathe('std', 0, 0, [(.115, 0), (.108, -.009), (.075, -.002)], seg=9, col=0xf7f7f5, rough=0.4); S.mode = 'no'
        S.ring_y('glow', 0, 0, 0, .075, -.002, 9, up=False, col=(4.2, 3.5, 2.7))
    with S.new('rib'):                 # 木のたてリブ（幅0.9m、高さ5mを のばして使う）
        for h in range(4): S.quad('std', [(-.45, h * 1.25, .02), (.45, h * 1.25, .02), (.45, h * 1.25 + 1.25, .02), (-.45, h * 1.25 + 1.25, .02)], (0, 0, 1), col=0x8a6c4a, rough=0.8)
        S.box('std', -.45, 0, 0, .45, 5, .02, col=0x8a6c4a, rough=0.8, skip='tbns')
        for i in range(6): x = -.45 + (i + .5) * .15; S.box('oak', x - .045, 0, .02, x + .045, 5, .055, grain='y', s=.8, skip='tbn', **OAK)
    with S.new('slat'): S.box('oak', -2, -.16, -.03, 2, 0, .03, grain='x', s=.8, skip='t', **OAK)           # 天井の木（長さ4m）
    with S.new('clip'):
        S.box('std', -.012, 1.045, -.012, .012, 1.10, .012, skip='tb', **STEEL); S.box('std', -.022, 1.035, -.022, .022, 1.052, .022, **STEEL); S.box('std', -.02, .19, -.02, .02, .25, .02, skip='b', **STEEL)
    with S.new('sens'): S.lathe('std', 0, 0, [(0.06, 0), (0.058, -0.02), (0.035, -0.045), (0, -0.048)], seg=10, col=0xf2f1ec, rough=0.5)
    with S.new('vent'):
        S.box('std', -.6, -.01, -.05, .6, 0, .05, col=0xe9e7e1, rough=0.5, skip='t')
        for q in (-.022, 0, .022): S.box('std', -.57, -.018, q - .006, .57, -.0105, q + .006, col=0x1c1c1c, rough=.9, skip='t')
    with S.new('spotm'):               # 店内のスポットライト（かんたんな形）
        K = dict(col=0x1c1c1e, rough=.45, metal=.3); S.box('std', -.012, -.05, -.05, .012, 0, .05, skip='t', **K); S.box('std', -.005, -.11, -.005, .005, -.05, .005, skip='tb', **K)
        a = .5; o = np.array([0, -.13, 0]); d = np.array([0, -math.cos(a), math.sin(a)]); S.tube('std', [o - d * .07, o + d * .07], .038, 8, **K)
        u = np.array([1., 0, 0]); v = np.cross(d, u); S.mode = 'no'; S.quad('glow', [o + d * .071 + u * p * .028 + v * q * .028 for p, q in ((-1, -1), (1, -1), (1, 1), (-1, 1))], d, col=(4.2, 3.5, 2.7)); S.mode = 'vx'
    with S.new('spk'): S.lathe('std', 0, 0, [(0.11, 0), (0.108, -0.012), (0.095, -0.016), (0, -0.016)], seg=12, col=0xe8e6e0, rough=0.8)


def bar(S, m, x0, y0, z0, x1, y1, z1, tint=0xffffff, yaw=0.0):
    c = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); R = np.diag([abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)])
    S.inst('bar' + m, *c, rot=rot_y(yaw) @ R if yaw else R, tint=tint)


def dl(S, x, y, z, pw=55, sp=1.9):
    S.inst('dl', x, y, z); S.light('spot', (x, y - 0.03, z), pw, (1, .86, .69), 0.07, sp)


def strip(S, x0, z0, x1, z1, y, w=.09, pw=26, step=1.8, col=(2.1, 1.9, 1.65)):
    """天井の線の照明（x か z にそう）"""
    al = abs(x1 - x0) > abs(z1 - z0); S.mode = 'vx'
    for sg in (-1, 1):
        a = sg * (w + .017)
        if al: bar(S, 'W', x0, y - .02, z0 + a - .017, x1, y, z0 + a + .017, 0xdedbd5)
        else: bar(S, 'W', x0 + a - .017, y - .02, z0, x0 + a + .017, y, z1, 0xdedbd5)
    S.mode = 'no'
    S.rect_y('glow', *((x0, z0 - w, x1, z0 + w) if al else (x0 - w, z0, x0 + w, z1)), y - .009, up=False, col=col); S.mode = 'vx'
    n = max(1, int(max(abs(x1 - x0), abs(z1 - z0)) / step))
    for i in range(n): t = (i + .5) / n; S.light('area', (x0 + (x1 - x0) * t, y - .03, z0 + (z1 - z0) * t), pw, (1, .9, .78), step * .95, size2=.16, ax=(1, 0, 0) if al else (0, 0, 1))


# ---- 床と天井 ----
def holes(f): return [h for h in L['holes'] if h['f'] == f]


def zones(f, ceil=False):
    """(名前, 外の線, 穴, ライトマップの範囲)。広場にかかる通路は2つに分ける"""
    hf = f + 1 if ceil else f; H = {k: [[tuple(p) for p in h['pts']] for h in holes(hf) if h['k'] == k] for k in 'nswe'} if 1 <= hf <= 2 else {k: [] for k in 'nswe'}; out = []
    if ceil and f == 2: H = dict(n=[rect(76, 22.5, 376, 29.5)], s=[rect(146, 78.5, 376, 85.5)], w=[], e=[rect(384, 30, 400, 78)])
    def side(nm, x0, z0, x1, z1, hs):
        for a, b, tag in ((x0, 160 if nm == 'n' else 166, 'A'), (214, x1, 'B')):
            cut = [h for h in hs if min(p[0] for p in h) < b - .01 and max(p[0] for p in h) > a + .01]; o = [(a, z0), (b, z0)]; inn = []; e = b if tag == 'A' else a
            for h in cut:
                hx0, hx1, hz0, hz1 = min(p[0] for p in h), max(p[0] for p in h), min(p[1] for p in h), max(p[1] for p in h)
                if hx0 < e < hx1 or abs(hx0 - e) < .01 or abs(hx1 - e) < .01:          # 広場との境目にかかる穴は、外の線を切りかく
                    if tag == 'A': o += [(e, hz0), (max(a + .02, hx0), hz0), (max(a + .02, hx0), hz1), (e, hz1)]
                    else: tail = [(e, hz1), (min(b - .02, hx1), hz1), (min(b - .02, hx1), hz0), (e, hz0)]
                else: inn.append(h)
            o += [(b, z1), (a, z1)]
            if tag == 'B' and any(min(p[0] for p in h) <= e + .01 for h in cut): o += tail
            out.append((nm + tag, o, inn, (a, z0, b - a, z1 - z0)))
    side('n', 70, 20, 380, 32, H['n']); side('s', 140, 76, 380, 88, H['s'])
    ev3 = [rect(81.4, 37.4, 84.6, 40.6)] if (f > 0 or ceil) else []; ev4 = [rect(396.4, 8.4, 399.6, 11.6)] if (f > 0 or ceil) else []
    out.append(('w', WC2, H['w'] + ev3, (70, 32, 70, 56)))
    for i, r in enumerate(RUNGS): out.append((f'r{i}', rect(r[0], 32, r[1], 76), [], (r[0], 32, 8, 44)))
    out.append(('e', rect(380, 20, 404, 88), H['e'], (380, 20, 24, 68))); out.append(('v', rect(392, 0, 404, 20), ev4, (392, 0, 12, 20))); out.append(('q', rect(380, 88, 404, 108), [], (380, 88, 24, 20)))
    if f == 0: out += [('d0', rect(226, 0, 234, 20), [], (226, 0, 8, 20)), ('d1', rect(256, 88, 264, 108), [], (256, 88, 8, 20)), ('d2', rect(120, 88, 140, 108), [], (120, 88, 20, 20))]
    return out


def fshare(f, nm):
    z = next(q for q in zones(f) if q[0] == nm); return (f'mf{f}{nm}', *z[3])


def floors(S):
    T = dict(rough=1.0, s=1 / 2.4)
    for f in range(3):
        for nm, o, inn, sh in zones(f):
            x = sh[0] + sh[2] / 2; S.chunk = f'a{f}' + nm; S.mode = 'lm'; S.dens = 1.0; S.share = (f'mf{f}{nm}', *sh); y = LEVEL[f]
            pts = [circle(93.5, 45.5, 5.6, 72)] if nm == 'w' else [circle(392, 36.5, 5.2, 72), circle(392, 71.5, 5.2, 72)] if nm == 'e' else []
            S.poly('tile', o, inn + pts, y, col=0xffffff, **T)
            for c, r in (((93.5, 45.5), 5.6),) if nm == 'w' else (((392, 36.5), 5.2), ((392, 71.5), 5.2)) if nm == 'e' else ():      # 円い床もよう：石・金の線・放射のタイル
                K = dict(polar=True, **T); S.ring_y('stone', *c, r - .75, r, y, 72, col=0x6f6459, **K); S.ring_y('std', *c, r - .83, r - .75, y, 72, col=0xb08d58, rough=.25, metal=1.0)
                S.ring_y('tile', *c, 2.3, r - .83, y, 72, sub=2, reps=16, col=0xfffaf2, **K); S.ring_y('std', *c, 2.22, 2.3, y, 72, col=0xb08d58, rough=.25, metal=1.0); S.ring_y('stone', *c, 0.02, 2.22, y, 72, reps=6, col=0xb7a48c, **K)
    S.share = None


def lanes(S):
    """テーマごとの床の帯（位置は script.js の themeFloors と同じ。広場の中は広場パックにある）"""
    TH = dict(green=(0xf0dcc0, 0xe8d6ba, 0x7fa487, 0xc9ab84, 0x7fa487), xmas=(0x8a121c, 0x86121c, 0xe2b34a, 0xa88a5a, 0x8f1c26)); S.mode = 'lm'; S.dens = 1.0
    for th, (c0, c1, tr, bd, ar) in TH.items():
        S.theme = th; g = th == 'xmas'; m = 'carp' if g else 'lane'; K = dict(s=1 / 2.4, rough=1.0 if g else .9); T = dict(col=tr, rough=.35 if g else .5, metal=.8 if g else 0)
        for f in range(3):
            y = LEVEL[f]
            def lane(nm, x0, z0, x1, z1, al=True):
                S.chunk = f'a{f}' + nm; S.share = fshare(f, nm); S.rect_y(m, x0, z0, x1, z1, y + .006, col=c0 if f == 0 else c1, **K)
                for q in ((z0 + .16, z1 - .29) if al else (x0 + .16, x1 - .29)): S.rect_y('trim', *((x0, q, x1, q + .13) if al else (q, z0, q + .13, z1)), y + .008, **T)
            def band(nm, x0, x1, z): S.chunk = f'a{f}' + nm; S.share = fshare(f, nm); S.rect_y('band', x0, z, x1, z + .5, y + .005, s=1 / 2.4, col=bd, rough=1.0); S.rect_y('trim', x0, z + .17, x1, z + .33, y + .008, col=ar, rough=.4)
            zn = (24.1, 27.9), ; zs = (80.1, 83.9),
            if f: zn = (21.25, 22.85), (29.15, 30.75); zs = (77.25, 78.85), (85.15, 86.75)
            for a, b in zn: lane('nA', 72, a, 160, b); lane('nB', 214, a, 380, b)
            for a, b in zs: lane('sA', 142, a, 166, b); lane('sB', 214, a, 380, b)
            for a, b, n in ((72, 160, 'nA'), (214, 378, 'nB')): [band(n, a, b, z) for z in (20.45, 31.05)]
            for a, b, n in ((142, 166, 'sA'), (214, 378, 'sB')): [band(n, a, b, z) for z in (76.45, 87.05)]
            if f == 0:
                lane('e', 380, 24.1, 388, 27.9); lane('e', 380, 80.1, 388, 83.9)
                for a, b in ((28.2, 31.2), (41.8, 66.2), (76.8, 88)): lane('e', 390.1, a, 393.9, b, False)
                lane('q', 390.1, 88, 393.9, 107, False)
            for i, r in enumerate(RUNGS): q = (r[0] + r[1]) / 2; lane(f'r{i}', q - 1.7, 32.2, q + 1.7, 75.8, False)
    S.share = None; S.theme = 'all'; S.mode = 'vx'


def inside(x, z, o, hs, m=.0): return pip(x, z, o) and not any(pip(x + a, z + b, h) for h in hs for a in (-m, 0, m) for b in (-m, 0, m))


def ceilings(S):
    K = dict(col=WHITE, rough=0.9)
    for f in range(3):
        y = ceil_y(f); ph = 1.0 if f < 2 else 1.7; Z = {z[0]: z for z in zones(f, True)}
        for nm, o, inn, sh in Z.values():
            S.chunk = f'c{f}' + nm; S.mode = 'lm'; S.dens = .5; S.share = (f'mc{f}{nm}', *sh); S.poly('std', o, inn, y, False, **K); S.share = None
        S.dens = .4
        for i, t in enumerate((TRI1, TRI2)): S.chunk = f'c{f}w'; S.mode = 'lm'; x0, z0 = min(p[0] for p in t), min(p[1] for p in t); S.share = (f'mc{f}T{i}', x0, z0, max(p[0] for p in t) - x0, max(p[1] for p in t) - z0); S.poly('std', t, [], y, False, **K); S.share = None
        # 通路：店ぎわのダウンライトと、吹き抜けぎわの線の照明
        for nm, zs, zl, x0, x1 in (('n', (21.4, 30.6), (22.6, 29.4) if f == 2 else (22.75, 29.25), 70, 160), ('n', (21.4, 30.6), (22.6, 29.4) if f == 2 else (22.75, 29.25), 214, 380), ('s', (77.4, 86.6), (78.75, 85.25), 140, 166), ('s', (77.4, 86.6), (78.75, 85.25), 214, 380)):
            for z in zs:
                n = round((x1 - x0) / 2.4)
                for i in range(n): x = x0 + (i + .5) * (x1 - x0) / n; S.chunk = ck('l', f, x, z); dl(S, x, y, z, 62 * ph)
            if f < 2:
                for z in zl:
                    n = round((x1 - x0) / 20)
                    for i in range(n): a = x0 + (x1 - x0) * i / n; b = x0 + (x1 - x0) * (i + 1) / n; S.chunk = ck('l', f, (a + b) / 2, z); strip(S, a, z, b, z, y)
            for i, x in enumerate(np.arange(x0 + 2.2, x1 - 2, 4.8)):
                for z in (zs[0] + .5, zs[1] - .5): S.chunk = ck('d', f, x, z); S.inst(('sens', 'spk')[(i + int(z)) % 2], x, y, z); S.inst('vent', x + 1.7, y, z)
        # コート：ななめの木の天井とダウンライト。東は南北むき
        for nm, d, sp, col in (('w', (SQ, SQ), .62, 1), ('e', (0, 1), .62, 1), ('q', (0, 1), .62, 1), ('v', (0, 1), .62, 1), *((k, (0, 1), .62, 1) for k in ('d0', 'd1', 'd2') if f == 0)):
            _, o, hs, sh = Z[nm]; u = np.array(d); v = np.array([-u[1], u[0]]); c0 = np.array([sh[0] + sh[2] / 2, sh[1] + sh[3] / 2]); R = int(math.hypot(sh[2], sh[3]) / 2 / sp) + 1; yaw = -math.atan2(u[1], u[0])
            for i in range(-R, R + 1):
                if i % 9 in (0, 1, 2): continue                          # 木の束と束のあいだは白い天井（照明の帯）
                for j in range(-12, 13):
                    p = c0 + v * i * sp + u * j * 4
                    if all(inside(*(p + u * q), o, hs, .35) for q in (-2, -1, 0, 1, 2)): S.chunk = ck('l', f, *p); S.inst('slat', p[0], y - .02, p[1], yaw)
            for i in range(-R, R + 1):
                if i % 9 != 1: continue
                for j in range(-26, 27):
                    p = c0 + v * i * sp + u * j * 2.2
                    if inside(*p, o, hs, .4): S.chunk = ck('l', f, *p); dl(S, p[0], y, p[1], 118 * ph, 2.1)
        for i, r in enumerate(RUNGS):                                  # 横の通路
            q = (r[0] + r[1]) / 2; S.chunk = ck('l', f, q, 40)
            for z in np.arange(33.2, 76, 3.4):
                for a in (-2.4, 2.4): S.chunk = ck('l', f, q, z); dl(S, q + a, y, z, 62 * ph)
            for a, b in ((36.6, 52.0), (56.0, 71.4)):
                for z in np.arange(a, b - 3, 4):
                    for k in range(5): S.chunk = ck('l', f, q, z); S.inst('slat', q + (k - 2) * .30, y - .02, z + 2, math.pi / 2)
    S.mode = 'vx'


# ---- 吹き抜けのふちと手すり ----
def cutup(P, st=4.0):
    out = []
    for i in range(len(P)):
        a, b = np.array(P[i], float), np.array(P[(i + 1) % len(P)], float); n = max(1, round(np.linalg.norm(b - a) / st)); out += [(tuple(a + (b - a) * k / n), i) for k in range(n)]
    return out


def eopen(f, e): return f <= 1 if e['end'] == 0 else f >= 1


def voids(S):
    for h in holes(1) + holes(2):
        f = h['f']; y = LEVEL[f]; C = cutup(h['pts']); P2 = [p for p, _ in C]; n = len(P2); mx = sum(p[0] for p in P2) / n; mz = sum(p[1] for p in P2) / n; S.chunk = ck('a', f, mx, mz)
        ar = sum(P2[i][0] * P2[(i + 1) % n][1] - P2[(i + 1) % n][0] * P2[i][1] for i in range(n)); side = 1 if ar > 0 else -1; path = [(p[0], y, p[1]) for p in P2]; sw = dict(closed=True, prof_closed=False, side=side)
        S.mode = 'lm'; S.dens = .8; S.sweep('std', path, [(-0.12, 0.0), (-0.12, 0.10), (-0.10, 0.12), (0.035, 0.12), (0.05, 0.105), (0.05, -0.36), (0.035, -0.375), (-0.02, -0.375)][::-1], col=0xf6f4f0, rough=0.42, sharp=50, **sw)
        S.mode = 'no'; S.sweep('glow', path, [(-0.02, -0.43), (-0.02, -0.375)], col=(2.5, 2.2, 1.75), **sw); S.mode = 'lm'
        S.sweep('oak', path, [(-0.02, -0.43), (0.06, -0.43), (0.075, -0.445), (0.075, -0.86), (0.06, -0.90), (0.03, -0.92)][::-1], col=0xf7eee2, rough=0.45, s=0.7, sharp=60, **sw)
        S.mode = 'vx'; S.sweep('std', path, [(-0.30, -0.92), (0.03, -0.92)], col=0xf0eee9, rough=0.7, **sw); S.sweep('std', path, [(-0.42, -0.90), (-0.42, -0.50)], col=0xf0eee9, rough=0.8, **sw)
        S.mode = 'no'; S.sweep('glow', path, [(-0.42, -0.88), (-0.30, -0.88)], col=(3.6, 3.0, 2.2), **sw); S.mode = 'vx'
        for i in range(n):
            a, b = np.array(P2[i]), np.array(P2[(i + 1) % n]); e = np.linalg.norm(b - a); u = (b - a) / e; m = np.array([-u[1], u[0]]) * side
            if e > 1: q = (a + b) / 2 - m * .36; S.light('area', (q[0], y - .93, q[1]), 11 * e / 1.2, LED, e * .9, size2=.1, ax=(u[0], 0, u[1]))
        rails(S, [tuple(p) for p in h['pts']], h['edges'], f, y, side)


def rail_edges(pts, ed, f):
    """手すりのある辺を、つながった束にする"""
    n = len(pts); isr = [e == 'r' or not eopen(f, e) for e in ed]
    if all(isr): return [([*pts, pts[0]], True)]
    st = next(i for i in range(n) if not isr[i - 1] and isr[i]); runs, cur = [], None
    for k in range(n + 1):
        i = (st + k) % n
        if k < n and isr[i]: cur = cur or [pts[i]]; cur.append(pts[(i + 1) % n])
        else:
            if cur: runs.append((cur, False))
            cur = None
    return runs


def rails(S, pts, ed, f, y, side):
    off = -.035
    for r, closed in rail_edges(pts, ed, f):
        P = [(p[0], y, p[1]) for p, _ in cutup(r[:-1] if closed else r)] if closed else [(p[0], y, p[1]) for p, i in cutup(r) if i < len(r) - 1] + [(r[-1][0], y, r[-1][1])]; S.mode = 'vx'
        S.sweep('std', P, [(off - 0.045, 0.12), (off - 0.045, 0.19), (off + 0.045, 0.19), (off + 0.045, 0.12)][::-1], prof_closed=False, closed=closed, side=side, sharp=20, **STEEL)
        S.sweep('std', P, [(math.cos(a) * .026 + off, 1.12 + math.sin(a) * .026) for a in np.linspace(0, TAU, 7)[:-1]], closed=closed, side=side, sharp=70, caps=not closed, **STEEL)
        for a, b in zip(r[:-1], r[1:]):
            a, b = np.array(a, float), np.array(b, float); e = np.linalg.norm(b - a)
            if e < .3: continue
            u = (b - a) / e; m = np.array([-u[1], u[0]]) * side; n = max(1, round(e / 1.25)); a = a + m * off; ch = S.chunk
            for i in range(n):
                p, q = a + u * (e * i / n + .012 + (.04 if i == 0 else 0)), a + u * (e * (i + 1) / n - .012 - (.04 if i == n - 1 else 0)); S.mode = 'no'; nn = (m[0], 0, m[1])
                S.quad('glass', [(p[0], y + .15, p[1]), (q[0], y + .15, q[1]), (q[0], y + 1.05, q[1]), (p[0], y + 1.05, p[1])], nn, col=0xffffff); S.mode = 'vx'; t = m * .006
                S.quad('std', [(p[0] - t[0], y + 1.05, p[1] - t[1]), (q[0] - t[0], y + 1.05, q[1] - t[1]), (q[0] + t[0], y + 1.05, q[1] + t[1]), (p[0] + t[0], y + 1.05, p[1] + t[1])], (0, 1, 0), col=0x9fc7b8, rough=.15)
                for w in (.22, .78): c = p + (q - p) * w; S.chunk = ck('d', f, *c); S.inst('clip', c[0], y, c[1], -math.atan2(u[1], u[0]))
                S.chunk = ch


# ---- 柱 ----
def columns(S):
    for x, z in L['columns']:
        if 160 < x < 214: continue
        for f in range(3):
            y, yc = LEVEL[f], ceil_y(f); S.chunk = ck('a', f, x, z); S.mode = 'vx'; r = .42; n = 20
            S.lathe('std', x, z, [(r + .012, y), (r + .012, y + .14), (r + .004, y + .146)], seg=n, **STEEL); S.lathe('stone', x, z, [(r, y + q) for q in (.146, .45, 1.1, 1.8, 2.6)], seg=n, uvrep=(2, 1.7), col=0xe9dfd0, rough=1.0)
            S.lathe('std', x, z, [(r + .0015, y + 1.36), (r + .0015, y + 1.366)], seg=n, col=0x4a4238, rough=.7); S.lathe('std', x, z, [(r + .006, y + 2.6), (r + .006, y + 2.64), (r - .02, y + 2.64)], seg=n, **BRASS)
            S.lathe('std', x, z, [(r - .02, q) for q in np.linspace(y + 2.64, yc, 5)], seg=n, col=0xf5f3ef, rough=.55)
            S.lathe('std', x, z, [(.60, yc), (.60, yc - .07), (.58, yc - .085), (.54, yc - .085), (.54, yc - .03), (.41, yc - .03)], seg=n, col=0xf5f3ef, rough=.5); S.mode = 'no'; S.ring_y('glow', x, z, .44, .535, yc - .034, n, up=False, col=(2.6, 2.15, 1.6)); S.mode = 'vx'
            for k in range(2): a = k * math.pi + .4; S.light('area', (x + math.cos(a) * .5, yc - .06, z + math.sin(a) * .5), 13, LED, .3, size2=.3)


# ---- 壁 ----
def frame(S, c, n, w, h, fr=.045, d=.09, m='K', tint=0xffffff):
    """光るポスターの枠"""
    c = np.array(c, float); n = np.array(n, float); yaw = math.atan2(n[0], n[2]); R = rot_y(yaw)
    for sx, sy, hw, hh in ((0, 1, w + 2 * fr, fr), (0, -1, w + 2 * fr, fr), (1, 0, fr, h), (-1, 0, fr, h)):
        o = c + R @ np.array([sx * (w / 2 + fr / 2), sy * (h / 2 + fr / 2), d / 2]); S.inst('bar' + m, *o, rot=R @ np.diag([hw, hh, d]), tint=tint)


def lbox(S, uv, c, n, w, h, glow=1.0, mat='poster', **k):
    frame(S, c, n, w, h, **k); d = k.get('d', .09); c = np.array(c, float); n = np.array(n, float); S.mode = 'no'; picture(S, mat, uv, c + n * d * .55, n, w, h, col=(min(1, glow),) * 3 if mat == 'poster' else 0xd8d8d8); S.mode = 'vx'
    S.light('area', c + n * (d + .03), 7 * w * h * glow, (1, .97, .94), w * .9, dir=tuple(n), size2=h * .9)


def wall(S, f, a, b, n, k=0, mural=None, ribs=True, doors=(), y1=None, post=True, col=0xf3efe8, chunk=None):
    """通路の大きな壁。a→b は床の線、n は手前の向き。白い壁・木のリブ・光るポスターを順番に並べる"""
    a, b = np.array(a, float), np.array(b, float); W = np.linalg.norm(b - a); u = (b - a) / W; n = np.array(n, float); y, yc = LEVEL[f], y1 or ceil_y(f); H = yc - y; N3 = np.array([n[0], 0, n[1]]); yaw = math.atan2(n[0], n[1])
    m = (a + b) / 2; S.chunk = chunk or ck('a', f, *m); at = lambda t, h, d=0: np.array([a[0] + u[0] * t + n[0] * d, y + h, a[1] + u[1] * t + n[1] * d])
    S.mode = 'lm'; S.dens = .8; S.quad('std', [at(0, 0), at(W, 0), at(W, H), at(0, H)], N3, col=col, rough=.75); S.dens = 1.0; S.mode = 'vx'
    q = max(1, round(W / 4))
    for i in range(q): t0, t1 = W * i / q, W * (i + 1) / q; S.quad('stone', [at(t0, 0, .02), at(t1, 0, .02), at(t1, .16, .02), at(t0, .16, .02)], N3, col=0x6f6459, rough=1.0, s=.5); S.quad('std', [at(t0, .16, .02), at(t1, .16, .02), at(t1, .16, 0), at(t0, .16, 0)], (0, 1, 0), col=0x8a8076, rough=.6)
    # 区切りをきめる：まんなかに大きな画面、のこりは リブ・ポスターの交互
    spans = [(.25, W - .25)]
    for c, w in [(mural[0], mural[1])] if mural else []: spans = [(.25, c - w / 2 - .3), (c + w / 2 + .3, W - .25)]
    for c, w in doors: spans = [s for p, e in spans for s in ([(p, c - w / 2), (c + w / 2, e)] if p < c < e else [(p, e)])]
    ph = min(2.4, H - 2.2); pw = ph * 2 / 3; kk = k
    for p, e in spans:
        if e - p < 1.0: continue
        n_ = max(1, round((e - p) / 5.2)); w = (e - p) / n_
        for i in range(n_):
            s = p + w * i; rw = .9 * max(1, min(3, int((w - pw - 1.0) / .9))) if post else .9 * max(1, int(w * .45 / .9))
            if ribs and w > 2.6:
                for j in range(round(rw / .9)): c = at(s + (.35 if post else (w - rw) / 2) + .45 + j * .9, .16); S.inst('rib', *c, rot=rot_y(yaw) @ np.diag([1, (H - .28) / 5, 1]))
                c0 = at(s + (.35 if post else (w - rw) / 2), H - .11, .05); c1 = at(s + (.35 if post else (w - rw) / 2) + rw, H - .11, .05); S.mode = 'no'; S.quad('glow', [c0, c1, c1 + [0, .03, 0], c0 + [0, .03, 0]], N3, col=(2.3, 1.9, 1.35)); S.mode = 'vx'
                S.light('area', at(s + .35 + rw / 2, H - .05, .16), 24 * rw, LED, rw, dir=(-n[0] * .05, -1, -n[1] * .05), size2=.1, ax=(u[0], 0, u[1]))
            S.light('area', at(s + w / 2, H - .08, 1.1), 26 * w, (1, .91, .79), w * .8, dir=(-n[0] * .75, -1, -n[1] * .75), size2=.12, ax=(u[0], 0, u[1]))      # 壁を上から洗う光
            if post: lbox(S, UVP[kk % 8], at(s + w - (w - (rw + .35 if ribs and w > 2.6 else 0)) / 2, .95 + ph / 2), N3, pw, ph); kk += 1
    if mural: c, w, i = mural; h = w / 2; h = min(h, H - 1.2); w = h * 2; lbox(S, UVM[i % 4], at(c, .75 + h / 2), N3, w, h, fr=.06, d=.11, glow=1.15)
    return at


def walls(S):
    for f in range(3):
        for i, r in enumerate(RUNGS):
            wall(S, f, (r[0] + .10, 32.0), (r[0] + .10, 76.0), (1, 0), k=i * 3 + f, doors=[(22, 2.8)]); wall(S, f, (r[1] - .10, 32.0), (r[1] - .10, 76.0), (-1, 0), k=i * 3 + f + 4, doors=[(22, 2.8)])
            for x, sd in ((r[0] + .10, 1), (r[1] - .10, -1)): staff(S, f, x, 54, sd)
        wall(S, f, (380.10, 32), (380.10, 76), (1, 0), k=f + 2, mural=(22, 7.2, 3 - f))
        gap = [(20.02, 22), (30, 50), (58, 78), (86, 88)] if f != 1 else [(20.02, 21), (87, 88)]
        for a, b in gap: wall(S, f, (403.90, a), (403.90, b), (-1, 0), k=int(a) + f, ribs=b - a > 3, post=b - a > 3)
        wall(S, f, (117 - .10, 32), (117 - .10, 50), (-1, 0), k=f + 1, mural=(9, 7, f + 2)); wall(S, f, (140 - .10, 58), (140 - .10, 76), (-1, 0), k=f + 5, mural=(9, 7, f))
        wall(S, f, (116.36, 50), (123.64, 58), (-.7387, .6739), k=f, mural=(5.4, 5.6, f + 1)); wall(S, f, (70.10, 31), (70.10, 38.0), (1, 0), k=f + 6); wall(S, f, (70.10, 20.02), (70.10, 21), (1, 0), ribs=False, post=False)
        wall(S, f, (123.64, 58.05), (140, 58.05), (0, 1), ribs=False, post=False); wall(S, f, (116.36, 49.95), (117, 49.95), (0, -1), ribs=False, post=False)
        # 北東のエレベーターホール・東の休けい所
        wall(S, f, (392.10, .1), (392.10, 20), (1, 0), k=f + 5); wall(S, f, (403.90, .1), (403.90, 20.02), (-1, 0), k=f + 2); wall(S, f, (392.1, .1), (403.9, .1), (0, 1), k=f, post=False)
        if f < 2: wall(S, f, (380.10, 88), (380.10, 107.9), (1, 0), k=f + 1)
        wall(S, f, (403.90, 88), (403.90, 107.9), (-1, 0), k=f + 4)
        if f: wall(S, f, (380.1, 107.9), (403.9, 107.9), (0, -1), k=f, mural=(11.9, 7, f)); 
        if f: wall(S, f, (139.9, 87.0), (139.9, 88.0), (-1, 0), ribs=False, post=False)
    for x, sd, z0, z1, k in ((226.10, 1, .3, 20, 0), (233.90, -1, .3, 20, 3), (256.10, 1, 88, 107.7, 1), (263.90, -1, 88, 107.7, 6), (139.90, -1, 88, 107.9, 2)): wall(S, 0, (x, z0), (x, z1), (sd, 0), k=k)
    wall(S, 0, (120.3, 107.9), (139.9, 107.9), (0, -1), k=4, mural=(9.8, 7, 1))


def staff(S, f, x, z, sd):
    y = LEVEL[f]; S.mode = 'vx'; S.chunk = ck('a', f, x, z); X = lambda d: x + sd * d
    bar(S, 'W', X(0), y, z - .95, X(.03), y + 2.1, z + .95, 0xdcd9d2)
    for a, b, h0, h1 in ((-1.0, -.95, 0, 2.15), (.95, 1.0, 0, 2.15), (-.95, .95, 2.1, 2.15), (-.004, .004, 0, 2.1)): bar(S, 'S' if h0 or abs(a) > .5 else 'K', X(0), y + h0, z + a, X(.05 if abs(a) > .5 or h0 else .032), y + h1, z + b)
    for q in (-.12, .12): bar(S, 'S', X(.03), y + .95, z + q - .012, X(.07), y + 1.25, z + q + .012)
    picture(S, 'art', ART['staff'], (X(.032), y + 1.55, z - .48), (sd, 0, 0), .44, .22, rough=.5); arch.lightbox(S, None, (X(0), y + 2.55, z), (sd, 0, 0), .62, .315, fr=.012, d=.06, art='exit')


def glasswall(S, f, a, b, n, doors=False):
    """外に面した大きなガラス：白い角の柱、細い横のさん"""
    a, b = np.array(a, float), np.array(b, float); W = np.linalg.norm(b - a); u = (b - a) / W; y, H = LEVEL[f], ceil_y(f) - LEVEL[f]; S.chunk = ck('a', f, *((a + b) / 2)); yaw = -math.atan2(u[1], u[0]); R = rot_y(yaw); S.mode = 'vx'; m = max(1, round(W / 2.4)); n = np.array(n, float)
    B = lambda k, t, h, w, hh, d, off=0: S.inst('bar' + k, a[0] + u[0] * t + n[0] * off, y + h, a[1] + u[1] * t + n[1] * off, rot=R @ np.diag([w, hh, d]), tint=0xf0eeea if k == 'W' else 0xffffff)
    for i in range(m + 1): B('W', min(max(W * i / m, .04), W - .04), H / 2, .07, H, .16)
    for h, hh, d in ((.06, .12, .18), (3.0, .07, .14), (H - .10, .20, .18)): B('W', W / 2, h, W, hh, d)
    S.mode = 'no'
    for i in range(m):
        t0, t1 = W * i / m + .035, W * (i + 1) / m - .035; p, q = a + u * t0, a + u * t1
        for h0, h1 in ((.12, 2.965), (3.035, H - .2)): S.quad('glass', [(p[0], y + h0, p[1]), (q[0], y + h0, q[1]), (q[0], y + h1, q[1]), (p[0], y + h1, p[1])], (n[0], 0, n[1]), col=0xffffff)
    S.mode = 'vx'
    if doors:                                      # 自動ドア：まんなかの引き戸の枠とマット、「自動ドア」の帯
        for t in (W / 2 - 2.0, W / 2, W / 2 + 2.0): B('D', t, 1.2, .06, 2.4, .10, .10)
        B('D', W / 2, 2.52, 4.3, .24, .22, .10)
        for q in (-1.0, 1.0): B('K', W / 2 + q, 1.05, .30, .16, .02, .11)


def outer(S):
    for f in range(3):
        glasswall(S, f, (70, 38), (120, 88), (SQ, -SQ))
        if f: glasswall(S, f, (120, 88), (140, 88), (0, -1))
    glasswall(S, 2, (290, 87.9), (380, 87.9), (0, -1)); glasswall(S, 2, (380.05, 88), (380.05, 108), (1, 0))
    for a, b, n in (((226.1, .2), (233.9, .2), (0, 1)), ((256.1, 107.8), (263.9, 107.8), (0, -1)), ((120.2, 88), (120.2, 107.9), (1, 0)), ((380.1, 107.8), (403.9, 107.8), (0, -1))): glasswall(S, 0, a, b, n, True)


# ---- 天窓 ----
def skylights(S):
    yb, yt = ceil_y(2), ROOF + .9
    for x0, x1, z0, z1, ends in ((76, 160, 22.5, 29.5, 'w'), (214, 376, 22.5, 29.5, 'e'), (146, 166, 78.5, 85.5, 'w'), (214, 376, 78.5, 85.5, 'e'), (384, 400, 30, 78, 'z')):
        al = x1 - x0 > 20 or ends != 'z'; n = round(((x1 - x0) if al else (z1 - z0)) / 24) or 1; T = lambda a, b: (a, b) if al else (b, a); a0, a1, b0, b1 = (x0, x1, z0, z1) if al else (z0, z1, x0, x1)
        P = lambda a, y, b: (a, y, b) if al else (b, y, a)
        for i in range(n):
            p, q = a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n; S.chunk = ck('a', 2, *(((p + q) / 2, z0) if al else (x0, (p + q) / 2))); S.mode = 'vx'; m = 8
            for b, s in ((b0, 1), (b1, -1)):
                for j in range(m): c, d = p + (q - p) * j / m, p + (q - p) * (j + 1) / m; S.quad('std', [P(c, yb, b), P(d, yb, b), P(d, yt, b), P(c, yt, b)], (0, 0, s) if al else (s, 0, 0), col=0xf6f5f2, rough=.7)
            wd = b1 - b0; big = not al
            for j, a in enumerate(np.arange(math.ceil((p + .01) / 2.4) * 2.4, q, 2.4)):
                h = (.55 if big else .34) if round(a / 2.4) % 2 == 0 else .14; g = .06 if big else .04
                for r in range(3): S.box('std', *P(a - g, yt - h, b0 + wd * r / 3), *P(a + g, yt, b0 + wd * (r + 1) / 3), col=0xf4f4f2, rough=.45, skip='tns' if al else 'twe')
            for r in range(1, 6 if big else 3): b = b0 + wd * r / (6 if big else 3); S.box('std', *P(p, yt - .1, b - .03), *P(q, yt - .001, b + .03), col=0xf4f4f2, rough=.45, skip='twe' if al else 'tns')
            S.mode = 'no'; A, B = P(p, 0, b0), P(q, 0, b1); S.rect_y('sky', min(A[0], B[0]), min(A[2], B[2]), max(A[0], B[0]), max(A[2], B[2]), yt + .03, up=False, col=0xffffff); S.mode = 'vx'
        for e, a, s in ((0, a0, 1), (1, a1, -1)):
            if (ends == 'w' and e) or (ends == 'e' and not e): continue
            S.quad('std', [P(a, yb, b0), P(a, yb, b1), P(a, yt, b1), P(a, yt, b0)], (s, 0, 0) if al else (0, 0, s), col=0xf6f5f2, rough=.7)


# ---- エスカレーターの乗り口の合図（緑=乗れる / 赤=降り口） ----
def esc_marks(S, sites, chunk):
    for s in sites:
        ux, uz = s['ux'], s['uz']; nx, nz = -uz, ux; yaw = math.atan2(ux, uz)
        for fr in (0, 1):
            y0 = LEVEL[fr]; rise = LEVEL[fr + 1] - y0; W = lambda p, q, y: (s['sx'] + ux * p + nx * q, y0 + y, s['sz'] + uz * p + nz * q); S.chunk = chunk(s, fr)
            for p, q, ok in ((0.03, -0.85, 1), (13.97, -0.85, 0), (0.03, 0.85, 0), (13.97, 0.85, 1)):
                for e in (-0.80, 0.80):
                    if abs(q + e) < 0.1: e *= 0.9
                    h = esc_prof(p, rise); c = np.array(W(p, q + e, h + .26)); S.mode = 'vx'; S.obox('std', c, (.035, .16, .03), rot=rot_y(yaw), bv=.012, col=0x232528, rough=.3); S.mode = 'no'
                    d = -1 if p < 7 else 1; o = c + np.array([ux, 0, uz]) * d * .0315; t = np.array([nx, 0, nz]); S.quad('glow', [o - t * .02 - [0, .02, 0], o + t * .02 - [0, .02, 0], o + t * .02 + [0, .12, 0], o - t * .02 + [0, .12, 0]], (ux * d, 0, uz * d), col=(.15, 3.2, .7) if ok else (3.4, .25, .2))
            S.mode = 'vx'
            for p, q, ok in ((-0.6, -0.85, 1), (-0.6, 0.85, 0), (14.6, -0.85, 0), (14.6, 0.85, 1)):
                fl = fr if p < 0 else fr + 1; d = 1 if (p < 0) == bool(ok) else -1; y = LEVEL[fl] - y0 + 0.009; g = lambda a, b: W(p + d * a, q + b, y); c = 0x2fbf62 if ok else 0xd05048
                S.quad('std', [g(*t) for t in [(-.20, -.045), (.06, -.045), (.06, .045), (-.20, .045)]], (0, 1, 0), col=c, rough=.5); T = [g(.05, -.15), g(.26, 0), g(.05, .15)]; cr = np.cross(np.array(T[1]) - T[0], np.array(T[2]) - T[0]); S.raw('std', T, np.tile([0, 1., 0], (3, 1)), None, [[0, 1, 2] if cr[1] > 0 else [0, 2, 1]], col=c, rough=.5)


# ---- 壁つきエレベーター（西・北東） ----
def ev_towers(S):
    for x, z, d in ((83, 39, (1, 0)), (398, 10, (0, 1))):
        for f in range(3):
            y, y1 = LEVEL[f], LEVEL[f + 1] if f < 2 else ceil_y(2); H = ceil_y(f) - y; S.chunk = ck('a', f, x, z); S.mode = 'vx'; h = 1.6
            for n in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                N = np.array([n[0], 0, n[1]]); u = np.array([-n[1], 0, n[0]]); c = np.array([x, y, z]) + N * h; yaw = math.atan2(n[0], n[1]); T = lambda a, hh, o=0: c + u * a + [0, hh, 0] + N * o
                if n != d:
                    S.quad('std', [T(-h, 0), T(h, 0), T(h, y1 - y), T(-h, y1 - y)], N, col=0xe9e2d6, rough=.7)
                    for k in range(3): S.inst('rib', *T((k - 1) * 1.0, .10), rot=rot_y(yaw) @ np.diag([1.1, (H - .1) / 5, 1]))
                else:
                    for a, b in ((-h, -.8), (.8, h)): S.quad('std', [T(a, 0), T(b, 0), T(b, 2.3), T(a, 2.3)], N, col=0xe9e2d6, rough=.7)
                    S.quad('std', [T(-h, 2.3), T(h, 2.3), T(h, y1 - y), T(-h, y1 - y)], N, col=0xe9e2d6, rough=.7); R = rot_y(yaw); B = lambda k, a, hh, w, t, dd, o=0, ti=0xffffff: S.inst('bar' + k, *T(a, hh, o + dd / 2), rot=R @ np.diag([w, t, dd]), tint=ti)
                    for a in (-.86, .86): B('S', a, 1.16, .12, 2.32, .05)
                    B('S', 0, 2.38, 1.84, .12, .05); B('K', 0, 2.70, .62, .28, .03); B('K', 1.15, 1.13, .16, .32, .02)
                    for a in (-1.27, 1.27): S.inst('rib', *T(a, 2.62), rot=rot_y(yaw) @ np.diag([.6, (H - 2.62) / 5, 1]))
                    S.mode = 'no'
                    for q in (1.07, 1.18): S.quad('glow', [T(1.15 + a, q + b, .022) for a, b in ((-.025, -.025), (.025, -.025), (.025, .025), (-.025, .025))], N, col=(2.6, 1.6, .5))
                    S.mode = 'vx'
            for a in (-1, 1):
                for b in (-1, 1): bar(S, 'W', x + a * h - .05, y, z + b * h - .05, x + a * h + .05, y1, z + b * h + .05, 0xe9e2d6)


# ---- 木の門・ベンチ・植え込み ----
def arches(S):
    for r in RUNGS:
        for f in range(3):
            y, yc = LEVEL[f], ceil_y(f); xa, xb = r[0] + .10, r[1] - .10
            for z in (34.6, 41.4, 48.2, 59.8, 66.6, 73.4):
                S.chunk = ck('a', f, r[0] + 4, z); S.mode = 'vx'; K = dict(s=.7, **OAK); m = 3
                for i in range(m):
                    p, q = y + (yc - .2 - y) * i / m, y + (yc - .2 - y) * (i + 1) / m
                    S.box('oak', xa, p, z - .17, xa + .13, q, z + .17, grain='y', skip='tbw', **K); S.box('oak', xb - .13, p, z - .17, xb, q, z + .17, grain='y', skip='tbe', **K)
                for i in range(m): S.box('oak', xa + (xb - xa) * i / m, yc - .2, z - .17, xa + (xb - xa) * (i + 1) / m, yc, z + .17, grain='x', skip='twe', **K)
                S.mode = 'no'; c = (2.6, 2.2, 1.6)
                for X, s in ((xa + .133, 1), (xb - .133, -1)): S.quad('glow', [(X, y + .05, z - .02), (X, y + .05, z + .02), (X, yc - .2, z + .02), (X, yc - .2, z - .02)], (s, 0, 0), col=c)
                S.rect_y('glow', xa + .13, z - .02, xb - .13, z + .02, yc - .203, up=False, col=c); S.mode = 'vx'
                S.light('area', ((xa + xb) / 2, yc - .22, z), 55, LED, 7, size2=.06)


def benches(S):
    import props
    R = random.Random(31)
    for x, z in L['benches']:
        if 166 < x < 214: continue
        props.planter_bench(S, x, z, R, ck('p', 0, x, z))


def court_beds(S):
    """西のコートの三角の植え込み（各階）"""
    R = random.Random(9)
    for f in range(3):
        y = LEVEL[f]
        for t, tr in ((TRI1, (112, 35)), (TRI2, (136, 63))):
            mx, mz = np.mean(t, 0); S.chunk = ck('a', f, mx, mz); S.mode = 'vx'; ar = sum(t[i][0] * t[(i + 1) % len(t)][1] - t[(i + 1) % len(t)][0] * t[i][1] for i in range(len(t))); C = cutup(t, 3.0); P = [(p[0], y, p[1]) for p, _ in C]; sd = -1 if ar > 0 else 1
            S.sweep('std', P, [(0, 0), (0, .10)], closed=True, prof_closed=False, side=sd, **DARK); S.sweep('std', P, [(.03, .10), (.03, .60), (.02, .62), (-.30, .62), (-.32, .60), (-.32, .50)], closed=True, prof_closed=False, side=sd, sharp=50, **WT)
            S.poly('std', t, [], y + .54, col=0x3a2c22, rough=1.0)
            pts = []; tries = 0
            while len(pts) < (30 if f == 0 else 22) and tries < 3000:
                tries += 1; x, z = R.uniform(min(p[0] for p in t), max(p[0] for p in t)), R.uniform(min(p[1] for p in t), max(p[1] for p in t))
                if inside(x, z, t, []) and all(math.hypot(x - a, z - b) > 1.35 for a, b in pts) and all(pip(x + .75 * a, z + .75 * b, t) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))): pts.append((x, z))
            for i, (x, z) in enumerate(pts): S.chunk = ck('p', f, x, z); S.inst(('cala', 'ant', 'alo', 'pachA', 'cala')[i % 5], x, y + .53, z, R.uniform(0, 6), R.uniform(1.5, 2.0) if i % 5 != 3 else R.uniform(1.3, 1.6), tint=(1, 1, 1))
            for k in range(3): S.chunk = ck('p', f, *tr); S.inst(('pachA', 'pachB')[k % 2], tr[0] + R.uniform(-.5, .5), y + .5, tr[1] + R.uniform(-.5, .5), R.uniform(0, 6), R.uniform(1.8, 2.4), tint=(1, 1, 1))


def signs(S):
    """天井からの案内板"""
    import props
    for f in range(3):
        yc = ceil_y(f)
        for x in (110, 296, 372): S.chunk = ck('a', f, x, 30); props.hang(S, (x, yc - .85, 30.4), (1, 0, 0), 'mallN', 1.98, .6, yc)
        for x in (236, 294, 372): S.chunk = ck('a', f, x, 78); props.hang(S, (x, yc - .85, 77.6), (1, 0, 0), 'mallS', 1.98, .6, yc)
        for x, z, a in ((130, 21.6, 'dirN'), (262, 21.6, 'dirN'), (262, 86.4, 'dirS'), (340, 86.4, 'dirS')): S.chunk = ck('a', f, x, z); props.hang(S, (x, yc - .72, z), (1, 0, 0), a, 2.0, .5, yc)


def outside(S):
    """焼き込みの時だけ使う囲いと、広場の形・照明（境目の明るさをそろえるため）"""
    ch = S.chunk; S.chunk = 'shell'; S.mode = 'bk'; S.theme = 'all'; K = dict(col=0xd9d2c6, rough=.9)
    B = lambda *a: S.box('std', *a, **K)
    for y0, y1, segs in ((-1, 3.0, ((70, 226), (234, 392))), (3.0, 19, ((70, 392),))):
        for a, b in segs: B(a, y0, -.4, b, y1, -.2)
    B(392, -1, -.4, 404, 19, -.2)
    for a, b, y0, y1 in ((140, 256, -1, 3), (264, 380, -1, 3), (140, 380, 3, 11), (140, 290, 11, 19), (380, 404, 3, 19), (120, 140, -1, 5.7)): B(a, y0, 108.2, b, y1, 108.4)
    B(119.8, 3.2, 88, 120.0, 5.7, 108); B(139.98, 5.7, 88.2, 140.02, 19, 108.2)
    vh = {f: [[tuple(p) for p in h['pts']] for h in holes(f)] for f in (1, 2)}; out = [(-8, -20), (482, -20), (482, 122), (69.9, 122), (69.9, 88), (69.9, 60), (69.9, 38), (-8, 38)]
    out = [(-8, -20), (482, -20), (482, 122), (120, 122), (120, 88), (69.9, 38), (69.9, 71), (-8, 71)]
    for f in (1, 2): S.poly('std', out, vh[f] + [circle(CX, CZ, 15.9, 64)], LEVEL[f] - .25, False, **K)
    S.poly('std', out, [circle(CX, CZ, 18, 96), rect(76, 22.5, 376, 29.5), rect(146, 78.5, 376, 85.5), rect(384, 30, 400, 78)], 17.3, **K)
    S.box('std', -200, -.6, -200, 700, -.3, 320, col=0x5d6a50, rough=1.0); S.chunk = ch
    Q = Scene(); arch.build(Q); n = 0
    for k, b in Q.b.items():
        if k[0][0] == '@' or k[1] != 'all' or not b.n or k[2] in ('glow', 'glass', 'sky'): continue
        t = S.b.setdefault(('plaza', 'all', k[2], 'bk'), Bucket())
        for a in 'PNUCM': getattr(t, a).extend(getattr(b, a))
        t.I += [i + t.n for i in b.I]; t.L += [q * 0 for q in b.L]; t.n += b.n
    S.lights += [l for l in Q.lights if l['theme'] == 'all']; S.mode = 'vx'


def echunk(s, fr): return ck('a', fr, s['sx'], s['sz'])


def build(S):
    protos(S); S.chunk = 'a00'; floors(S); lanes(S); ceilings(S); voids(S); columns(S); walls(S); outer(S); skylights(S)
    st = [s for s in L['sites'] if s['id'] not in ('P1', 'P2')]; arch.escalators(S, st, echunk); esc_marks(S, st, echunk); ev_towers(S); arches(S); benches(S); court_beds(S); signs(S)
