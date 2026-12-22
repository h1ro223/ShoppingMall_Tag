# 1F 北側の4店：店先・看板・店内の什器と商品（什器の位置は、ゲームの当たり判定とそろえてある）
from lib import *
from arch import STEEL, DSTEEL, BRASS, LED, picture
from art import ART
import models, random
ZEN = 'expo-google-fonts-zen-kaku-gothic-new-0.4.2/package/%s/ZenKakuGothicNew_%s.ttf'
OAK = dict(col=0xf7eee2, rough=0.5)
BLK = dict(col=0x1d1e20, rough=0.45, metal=0.5)
LINEN = [0xefe9dd, 0xd9cfbd, 0xb9ab94, 0x8f8878, 0x5c6068, 0x3f454f, 0xc9c4ba, 0x7d7264, 0xf4f1ea, 0x96a0a4]
LADY = [0xe9ded0, 0xcbb193, 0x9b5a46, 0xe2b84c, 0x6d7b68, 0x35363c, 0xd8c7c2, 0x8c6b74, 0xf3efe7, 0x4b5a70]
CLOV = [0xf4efe6, 0x7f9a72, 0xc9b28a, 0x51604c, 0xd9d3c4, 0xa7694a, 0x2f3a34, 0xe3c9b0, 0x8fa9b0]
KIDS = [0xf2c14e, 0xe8745a, 0x6fb7c9, 0x86b56b, 0xf3a7b5, 0x4f6fae, 0xf7f3ea, 0xb58acb, 0xf39a4a]


def garment(kind='shirt', w=0.44, h=0.70, t=0.045):
    """ハンガーにかけた服（正面は +z）。りんかくの左右と、ふくらみから作る"""
    if kind == 'pants': W = [(0, .34), (.05, .36), (.3, .40), (1, .34)]
    elif kind == 'dress': W = [(0, .26), (.05, .62), (.09, .92), (.30, .80), (.45, .72), (1, 1.12)]
    elif kind == 'coat': W = [(0, .26), (.05, .70), (.10, 1.06), (.35, 1.08), (.7, 1.0), (1, 1.04)]
    else: W = [(0, .24), (.06, .66), (.12, 1.04), (.42, 1.12), (.55, .92), (1, .90)]
    ys = np.array([0, .06, .12, .42, .7, 1.0]); ws = np.interp(ys, [a for a, _ in W], [b for _, b in W]) * w / 2; m = 8; P = []
    for i, (q, a) in enumerate(zip(ys, ws)):
        for j in range(m):
            c = j / m * TAU; f = 1 + .22 * math.sin(c * 3 + 1.1) * q                   # すそのひだ
            P.append([math.cos(c) * a, -q * h, math.sin(c) * t * (.35 + .65 * min(1, q * 4)) * f])
    P = np.array(P); I = []
    for i in range(len(ys) - 1):
        for j in range(m):
            a, b = i * m + j, i * m + (j + 1) % m; I += [[a, b, b + m], [a, b + m, a + m]]
    P2 = np.array(P); N = np.zeros_like(P2)
    for f in I: n = np.cross(P2[f[1]] - P2[f[0]], P2[f[2]] - P2[f[0]]); [N.__setitem__(k, N[k] + n) for k in f]
    if (N * (P2 * [1, 0, 1])).sum() < 0: N = -N; I = [[a, c, b] for a, b, c in I]
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    return P2, N, I


def protos(S):
    for k, (w, h, t) in dict(shirt=(.44, .66, .035), coat=(.46, .95, .05), dress=(.40, 1.02, .035), pants=(.36, .92, .035), kid=(.32, .44, .03), kdress=(.30, .56, .03)).items():
        P, N, I = garment('shirt' if k == 'kid' else 'dress' if k == 'kdress' else k, w, h, t)
        with S.new('g_' + k):
            S.raw('fabric', P, N, P[:, :2] * 1.6 + P[:, 2:] * 1.2, I, col=0xffffff, rough=1.0)
        with S.new('h_' + k): S.tube('std', [(-w * .42, -.055, 0), (0, .02, 0), (w * .42, -.055, 0)], .008, 5, col=0x9a7a58, rough=.5); S.tube('std', [(0, .02, 0), (0, .06, 0), (.016, .085, 0), (0, .10, 0), (-.012, .092, 0)], .0025, 4, col=0xb9bcc0, rough=.3, metal=1.0)
    with S.new('fold'):            # たたんだ服 1枚（重ねて使う）
        pr = [(-.13, 0), (.10, 0), (.125, .008), (.132, .020), (.125, .034), (.10, .040), (-.13, .036)]
        S.sweep('fabric', [(-.15, 0, 0), (-.05, .002, 0), (.05, .002, 0), (.15, 0, 0)], pr, side=1, s=1.6, sharp=60, caps=True, col=0xffffff, rough=1.0)
    with S.new('box'):             # ふた付きの収納箱
        S.box('std', -.13, 0, -.17, .13, .135, .17, skip='bt', col=0xffffff, rough=.75); S.box('std', -.135, .13, -.175, .135, .18, .175, skip='b', col=0xffffff, rough=.75); S.box('std', -.03, .055, .170, .03, .085, .1735, skip='bn', col=0xc9c9c9, rough=.4, metal=1.0)
    with S.new('ppbox'):           # 半透明の引き出しケース
        S.box('std', -.13, 0, -.18, .13, .18, .175, skip='b', bv=.006, col=0xe9edec, rough=.22); S.box('std', -.12, .012, .175, .12, .168, .182, skip='n', bv=.003, col=0xf4f6f5, rough=.2); S.box('std', -.04, .13, .182, .04, .142, .19, skip='n', col=0xdfe4e2, rough=.25)
    for i in range(8):             # ポンプボトル・詰めかえ・小びん
        with S.new(f'btl{i}'):
            r, h = [(.032, .155), (.032, .155), (.036, .19), (.033, .13), (.033, .15), (.022, .075), (.040, .20), (.034, .11)][i]; c = [0xf6f5f1, 0xf6f5f1, 0xf2f1ec, 0xe9efec, 0xf6f5f1, 0x6a3b1c, 0xe8edf0, 0xd9cdb4][i]
            S.lathe('std', 0, 0, [(r * .96, 0), (r, .006), (r, h * .86), (r * .82, h * .95), (r * .36, h), (r * .36, h + .012)], seg=8, sharp=50, col=c, rough=.3)
            if i in (2, 3, 4): S.lathe('std', 0, 0, [(.012, h + .01), (.012, h + .03), (.004, h + .032), (.004, h + .048), (.013, h + .05), (0, h + .06)], seg=5, col=0xf6f5f1, rough=.3); S.box('std', -.006, h + .048, 0, .006, h + .057, .04, col=0xf6f5f1, rough=.3)
            else: S.lathe('std', 0, 0, [(r * .44, h + .004), (r * .44, h + .028), (0, h + .029)], seg=6, col=0xf6f5f1 if i != 5 else 0x26221f, rough=.35)
            u0, v0, u1, v1 = ART[f'lb{i}']; P, N, U, I = [], [], [], []
            for k in range(4): a = math.pi / 2 + (1.5 - k) * .44; [(P.append([math.cos(a) * (r + .0008), y, math.sin(a) * (r + .0008)]), N.append([math.cos(a), 0, math.sin(a)]), U.append([u0 + (u1 - u0) * k / 3, v])) for y, v in ((h * .16, v0), (h * .78, v1))]
            for k in range(3): b = k * 2; I += [[b, b + 2, b + 3], [b, b + 3, b + 1]]
            S.raw('art', P, N, U, I, rough=.55)
    with S.new('mug'):
        S.lathe('std', 0, 0, [(.039, 0), (.041, .085), (.036, .085), (.034, .02), (0, .02)], seg=9, col=0xffffff, rough=.3); S.tube('std', [(.040, .07, 0), (.064, .055, 0), (.041, .02, 0)], .005, 3, col=0xffffff, rough=.3)
    with S.new('bowl'): S.lathe('std', 0, 0, [(.03, 0), (.045, .012), (.075, .045), (.078, .062), (.070, .056), (0, .012)], seg=11, sharp=60, col=0xffffff, rough=.3)
    with S.new('plates'):
        for k in range(5): S.lathe('std', 0, 0, [(.05, k * .011), (.115, k * .011 + .014), (.115, k * .011 + .018), (.09, k * .011 + .018)], seg=12, col=0xffffff, rough=.3)
    with S.new('towel'): S.lathe('fabric', 0, 0, [(0, 0), (.055, 0), (.065, .012), (.065, .15), (.05, .16), (0, .154)], seg=8, sharp=50, s=1.2, col=0xffffff, rough=1.0)
    with S.new('pouch'):
        P = [(-.055, 0, .0), (.055, 0, .0), (.055, .16, 0), (-.055, .16, 0)]; S.box('std', -.055, 0, -.018, .055, .15, .018, bv=.016, col=0xffffff, rough=.4); S.box('std', -.055, .148, -.003, .055, .17, .003, skip='b', col=0xffffff, rough=.4); picture(S, 'art', ART['lb7'], (0, .078, .0185), (0, 0, 1), .06, .075, rough=.5)
    with S.new('books'):
        u = ART['books']; S.box('std', -.19, 0, -.07, .19, .19, .068, skip='bs', col=0xe9e3d6, rough=.8); picture(S, 'art', u, (0, .095, .068), (0, 0, 1), .38, .19, rough=.55)
    with S.new('basket'):              # 編みかご：外がわ・内がわ・ふち・持ち手
        for g, sg, c in ((0, 1, 0xb48a58), (.012, -1, 0x8a6640)):
            A = [(sx * (.115 - g), .004 + g, sz * (.155 - g)) for sx, sz in ((-1, 1), (1, 1), (1, -1), (-1, -1))]; B = [(sx * (.135 - g), .19, sz * (.18 - g)) for sx, sz in ((-1, 1), (1, 1), (1, -1), (-1, -1))]
            for i in range(4): j = (i + 1) % 4; m_ = np.array(B[i]) + B[j]; S.quad('fabric', [A[i], A[j], B[j], B[i]], (m_[0] * sg, 0, m_[2] * sg), s=1.6, col=c, rough=1.0)
            if g: S.quad('fabric', A, (0, 1, 0), s=1.6, col=c, rough=1.0)
        S.tube('fabric', [(-.130, .19, .175), (.130, .19, .175), (.130, .19, -.175), (-.130, .19, -.175)], .010, 6, closed=True, col=0xc19a68, rough=1.0)
        for q in (-1, 1): S.tube('fabric', [(-.045, .19, q * .178), (-.04, .222, q * .186), (.04, .222, q * .186), (.045, .19, q * .178)], .007, 5, col=0xc19a68, rough=1.0)
    with S.new('cushion'):
        n = 9; g = np.linspace(-1, 1, n); X, Y = np.meshgrid(g, g); H = .055 * (1 - X ** 4) ** .7 * (1 - Y ** 4) ** .7; sh = 1 - .06 * (1 - np.abs(X) * np.abs(Y)) * (np.maximum(np.abs(X), np.abs(Y)) ** 6)
        for sg in (1, -1):
            P = np.stack([X * .2 * sh, Y * .2 * sh, H * sg], -1).reshape(-1, 3); gy, gx = np.gradient(H, .05); N = np.stack([-gx * sg, -gy * sg, np.full_like(H, sg)], -1).reshape(-1, 3); N /= np.linalg.norm(N, axis=1, keepdims=True); I = []
            for i in range(n - 1):
                for j in range(n - 1): a = i * n + j; q = [[a, a + 1, a + n + 1], [a, a + n + 1, a + n]]; I += q if sg > 0 else [[t[0], t[2], t[1]] for t in q]
            S.raw('fabric', P, N, P[:, :2] * 2, I, col=0xffffff, rough=1.0)
    with S.new('succ'): S.mesh('leaf', models.load('calathea_orbifolia_01', 200, ['01_a'], cell={'calathea': (2, 0)}), (0, .075, 0), scale=.32, rough=.5); S.lathe('std', 0, 0, [(.035, 0), (.045, .08), (.04, .08), (.04, .07), (0, .07)], seg=12, col=0xf1eee7, rough=.5)
    with S.new('price'): picture(S, 'art', ART['pr0'], (0, 0, 0), (0, 0, 1), .075, .045, rough=.4)
    with S.new('shoe'):
        for sx in (-.05, .05): S.sweep('std', [(sx, 0, -.12), (sx, 0, -.06), (sx, 0, .02), (sx, 0, .08), (sx, 0, .125)], [(-.036, .0), (.036, .0), (.038, .02), (.03, .055), (0, .068), (-.03, .055), (-.038, .02)], caps=True, sharp=60, col=0xffffff, rough=.45)
    with S.new('bag'):
        S.obox('std', (0, .11, 0), (.15, .11, .05), bv=.022, col=0xffffff, rough=.42)
        for z in (-.035, .035): S.tube('std', [(-.075, .20, z), (-.07, .30, z), (0, .345, z), (.07, .30, z), (.075, .20, z)], .0065, 5, col=0xffffff, rough=.42)
        S.box('std', -.02, .15, .05, .02, .175, .054, **BRASS)
    for i in range(6):
        with S.new(f'tag{i}'): picture(S, 'art', ART[f'pr{i}'], (0, 0, 0), (0, 0, 1), .15, .09, rough=.4)
    spot(S)


def spot(S):
    with S.new('spot'):            # ライティングレールの照明
        S.box('std', -.012, -.05, -.05, .012, 0, .05, skip='t', **BLK); S.cyl('std', 0, 0, .007, -.11, -.05, seg=6, cap=False, **BLK)
        a = .5; c, s = math.cos(a), math.sin(a); o = np.array([0, -.13, 0]); d = np.array([0, -c, s]); u = np.array([1., 0, 0]); v = np.cross(d, u); m = 14
        ring = lambda t, r: [o + d * t + (u * math.cos(k / m * TAU) + v * math.sin(k / m * TAU)) * r for k in range(m + 1)]
        for t0, r0, t1, r1 in ((-.07, .036, .07, .040), (.07, .040, .055, .034)):
            A, B = ring(t0, r0), ring(t1, r1); P = A + B; N = [(u * math.cos(k / m * TAU) + v * math.sin(k / m * TAU)) * (1 if t1 > t0 else -1) for k in range(m + 1)] * 2; I = []
            for k in range(m): I += [[k, k + 1, m + 2 + k], [k, m + 2 + k, m + 1 + k]]
            g = np.cross(P[I[0][1]] - P[I[0][0]], P[I[0][2]] - P[I[0][0]]); I = I if np.dot(g, N[0]) > 0 else [[q[0], q[2], q[1]] for q in I]; S.raw('std', P, N, None, I, **BLK)
        S.raw('std', [o - d * .07] + ring(-.07, .036), np.tile(-d, (m + 2, 1)), None, [[0, k + 1, k + 2] for k in range(m)] + [[0, k + 2, k + 1] for k in range(m)], **BLK); S.mode = 'no'
        P = [o + d * .056] + ring(.056, .034); S.raw('glow', P, np.tile(d, (m + 2, 1)), None, [[0, k + 1, k + 2] for k in range(m)] + [[0, k + 2, k + 1] for k in range(m)], col=(5.0, 4.2, 3.2)); S.mode = 'vx'


def track(S, x, z0, z1, y, n, pw=200, targets=(-1, 1)):
    S.mode = 'vx'; S.box('std', x - .017, y - .03, z0, x + .017, y, z1, skip='t', **BLK)
    for i in range(n):
        z = z0 + (z1 - z0) * (i + .5) / n; sg = targets[i % len(targets)]; S.inst('spot', x, y - .03, z, sg * math.pi / 2, 1.0, tint=(1, 1, 1))
        S.light('spot', (x + sg * .06, y - .24, z), pw, (1, .87, .72), .04, 1.45, dir=(sg * .55, -1, 0))


def shell(S, x0, x1, wall, ceil, ceil_r=.9, fl='plank', fcol=0xffffff, fs=1.0):
    """床・壁・天井"""
    S.mode = 'lm'; S.dens = 1.0; a, b, yc = x0 + (.13 if x0 == 160 else .1), x1 - (.13 if x1 == 210 else .1), 4.0      # 両はしは、もとからある隣の店との壁に重ならないように少し内がわ
    S.rect_y(fl, a, .1, b, 19.90, 0, True, s=fs, col=fcol, rough=1.0); S.dens = .6
    S.rect_y('std', a, .1, b, 19.6, yc, False, col=ceil, rough=ceil_r)
    S.quad('std', [(a, 0, .1), (a, 0, 19.9), (a, yc, 19.9), (a, yc, .1)], (1, 0, 0), col=wall, rough=.8); S.quad('std', [(b, 0, .1), (b, 0, 19.9), (b, yc, 19.9), (b, yc, .1)], (-1, 0, 0), col=wall, rough=.8)
    S.quad('std', [(a, 0, .1), (b, 0, .1), (b, yc, .1), (a, yc, .1)], (0, 0, 1), col=wall, rough=.8); S.quad('std', [(a, 3.2, 19.60), (b, 3.2, 19.60), (b, yc, 19.60), (a, yc, 19.60)], (0, 0, -1), col=wall, rough=.8); S.mode = 'vx'
    for q, sg in ((a, 1), (b, -1)): S.box('std', q, 0, .1, q + sg * .012, .08, 19.88, col=0xd8d4cc, rough=.5, skip='b' + ('w' if sg > 0 else 'e'))


def front(S, x0, x1, d0, d1, frame, fascia, pil):
    """店先：ガラス・細い枠・看板の帯・両はしの柱"""
    S.mode = 'vx'; g = 19.94; dA, dB = x0 + d0, x0 + d1; a, b = x0 + .1, x1 - .1
    for (p, q) in ((a, dA), (dB, b)):
        n = max(1, round((q - p) / 2.0)); S.box('std', p, 0, g - .05, q, .10, g + .05, bv=.004, **frame); S.box('std', p, 3.10, g - .05, q, 3.2, g + .05, skip='t', **frame)
        for i in range(n + 1):
            x = p + (q - p) * i / n; w = .05 if x in (p, q) else .02; xa = max(p, x - w / 2); xb = min(q, x + w / 2); S.box('std', xa, .10, g - .05, xb, 3.10, g + .05, skip='tb', **frame)
        S.mode = 'no'
        for i in range(n): xa = p + (q - p) * i / n + .012; xb = p + (q - p) * (i + 1) / n - .012; S.quad('glass', [(xa, .10, g), (xb, .10, g), (xb, 3.10, g), (xa, 3.10, g)], (0, 0, 1), col=0xffffff)
        S.mode = 'vx'
    S.box('std', dA, 3.10, g - .05, dB, 3.2, g + .05, skip='twe', **frame)
    for x in (dA, dB): S.box('std', x - .03, 0, g - .07, x + .03, 3.2, g + .07, bv=.004, **frame)
    # 出入口の床：金属の見切り
    S.box('std', dA + .03, 0, 19.90, dB - .03, .004, 20.0, skip='b', **STEEL)
    m, kw = fascia; n = 1; S.mode = 'lm'; S.dens = 1.4
    for i in range(n): S.box(m, a + (b - a) * i / n, 3.2, 19.61, a + (b - a) * (i + 1) / n, 5.5, 20.07, skip='tn' + ('w' if i else '') + ('e' if i < n - 1 else ''), **kw)
    S.mode = 'vx'; S.dens = 1.0; m, kw = pil
    for (p, q) in ((x0 + .1, x0 + .34), (x1 - .34, x1 - .1)): S.box(m, p, .14, 19.99, q, 3.2, 20.10, skip='tb', **kw); S.box('std', p - .0, 0, 19.99, q + .0, .14, 20.115, col=0x3b3835, rough=.4, skip='b')
    S.box('std', a, 5.36, 20.0, b, 5.5, 20.16, bv=.01, col=0xf6f4ef, rough=.5); S.mode = 'no'
    S.box('glow', a + .25, 3.188, 20.015, b - .25, 3.1985, 20.05, col=(2.6, 2.2, 1.6), skip='tn'); S.mode = 'vx'
    for i in range(int((b - a) / 2)): S.light('area', (a + 1 + i * 2, 3.17, 20.1), 13, LED, 1.6, size2=.06)


def letters(S, txt, font, size, x, y, z, col, cid, glow=None, depth=.06):
    """後ろからほんのり光る切り文字"""
    m = models.text3d(txt, font, size, depth, cid); S.mode = 'vx'; S.mesh('std', dict(m, C=np.where(np.abs(m['N'][:, 2:3]) > .7, 1.0, .25) * np.ones(3)), (x, y, z + .035), col=col, rough=.35) ; S.mode = 'no'      # 文字の横の面は暗くして、ななめから見ても読めるように
    if glow: h = models.text3d(txt, font, size, .001, cid + 'g'); S.mesh('glow', dict(h, P=h['P'] * [1.0, 1.0, 1]), (x, y, z + .004), col=glow)
    S.mode = 'vx'
    for k in range(max(1, round(m['size'][0] / 1.2))): S.light('area', (x - m['size'][0] / 2 + (k + .5) * m['size'][0] / max(1, round(m['size'][0] / 1.2)), y - .1, z + .42), 11, LED, .9, dir=(0, .12, -1), size2=size * .5)
    return m['size']


def blade(S, x0, name_art, col, txt, font, size, cid, fg):
    """通路に突き出した看板"""
    S.mode = 'vx'; x = x0 + .42; S.box('std', x - .03, 2.55, 20.18, x + .03, 3.02, 21.20, bv=.012, col=col, rough=.45); S.box('std', x - .015, 2.75, 20.06, x + .015, 2.80, 20.20, **BLK)
    m = models.text3d(txt, font, size, .012, cid)
    for sg in (1, -1): S.mesh('std', m, (x + sg * .030, 2.785, 20.69), yaw=sg * math.pi / 2, col=fg, rough=.4)


def shelf_run(S, R, o, ux, L, hs, depth, kinds, face, gap=1.1, dens=1.0):
    """棚に商品をならべる。o=左手前の点, ux=棚の向き, face=手前の向き, hs=棚板の高さ"""
    n = max(1, round(L / gap)); w = L / n; yaw = math.atan2(face[0], face[2]); ux = np.array(ux, float); fc = np.array(face, float); o = np.array(o, float)
    for b in range(n):
        th = R.choice(kinds)
        for si, y in enumerate(hs):
            k = th if R.random() < .72 else R.choice(kinds); c = o + ux * (b * w); pal = LINEN; at = lambda t, d: c + ux * t - fc * d + [0, y, 0]
            hh = (hs[si + 1] - y if si + 1 < len(hs) else .5) - .05
            if k == 'fold':
                m = 3; col = R.sample(pal, 3)
                for i in range(m):
                    for j in range(min(int(hh / .042), R.randint(4, 7))): p = at(w * (i + .5) / m + R.uniform(-.006, .006), .16 + R.uniform(-.006, .006)); S.inst('fold', *(p + [0, j * .041, 0]), yaw - math.pi / 2 + math.pi / 2 + R.uniform(-.02, .02), min(1.05, w / m / .325), tint=col[i])
            elif k == 'box':
                m = max(2, int(w / .30)); col = R.choice([0xc9a878, 0xe8e3d8, 0x9a8a72, 0xb9b2a4])
                for i in range(m):
                    for j in range(1 if hh < .38 else 2): S.inst('box', *(at(w * (i + .5) / m, .19) + [0, j * .182, 0]), yaw, 1.0, tint=col)
            elif k == 'pp':
                m = max(2, int(w / .28))
                for i in range(m):
                    for j in range(max(1, int(hh / .185))): S.inst('ppbox', *(at(w * (i + .5) / m, .195) + [0, j * .182, 0]), yaw, 1.0, tint=(1, 1, 1))
            elif k == 'btl':
                m = int(w / .078); t = R.randrange(8)
                for i in range(m):
                    if i % 6 == 0: t = R.randrange(8)
                    for r in range(2): S.inst(f'btl{t}', *at(w * (i + .5) / m, .06 + r * .085), yaw, 1.0, tint=(1, 1, 1))
            elif k == 'cup':
                m = int(w / .115); col = R.choice([0xf6f4ee, 0xd8cdbc, 0x6e7a80, 0x4a4643]); q = R.choice(['mug', 'bowl', 'mug'])
                for i in range(m):
                    for r in range(2): S.inst(q, *at(w * (i + .5) / m, .08 + r * .13), yaw + R.uniform(-.2, .2), 1.0 if q == 'mug' else .72, tint=col)
            elif k == 'plate':
                m = int(w / .26); col = R.choice([0xf6f4ee, 0xe2dacb, 0x8d9698])
                for i in range(m): S.inst('plates' if i % 3 else 'bowl', *at(w * (i + .5) / m, .16), 0, 1.0 if i % 3 else 1.3, tint=col)
            elif k == 'towel':
                m = int(w / .145); col = R.sample(pal, 2)
                for i in range(m):
                    for j in range(max(1, min(2, int(hh / .165)))): S.inst('towel', *(at(w * (i + .5) / m, .10) + [0, j * .16, 0]), 0, 1.0, tint=col[i * 2 // m])
            elif k == 'pouch':
                m = int(w / .125); col = R.sample([0xe9dfc8, 0xc8b48c, 0xb98a6a, 0x8f9a78, 0xd9c7b0], 3)
                for i in range(m):
                    for r in range(2): S.inst('pouch', *at(w * (i + .5) / m, .05 + r * .06), yaw + R.uniform(-.04, .04), 1.0, tint=col[i * 3 // m])
            elif k == 'book':
                m = int(w / .39)
                for i in range(m): S.inst('books', *at(w * (i + .5) / m, .10), yaw, 1.0, tint=(1, 1, 1))
            elif k == 'basket':
                m = int(w / .33)
                for i in range(m): S.inst('basket', *at(w * (i + .5) / m, .19), yaw, 1.0, tint=(1, 1, 1))
            elif k == 'cush':
                m = int(w / .36); col = R.sample(pal, 2)
                for i in range(m): S.inst('cushion', *(at(w * (i + .5) / m, .14) + [0, .185, 0]), yaw, .92, tint=col[i % 2], rot=rot_y(yaw) @ rot_ax('x', -.22))
            elif k == 'green':
                m = int(w / .17)
                for i in range(m): S.inst('succ', *at(w * (i + .5) / m, .10), R.uniform(0, 6), R.uniform(.9, 1.15), tint=(1, 1, 1))
            if si and R.random() < .8: S.inst(f'tag{R.randrange(6)}', *(at(w * .5, -.0165) + [0, -.014, 0]), yaw, .42, tint=(1, 1, 1))


def backs(S, o, u, f, cuts, ys, **k):
    """棚の背板：段と仕切りごとに分ける（1枚の大きな板だと、すみの暗さが全体に広がるため）"""
    o, u, f = np.array(o, float), np.array(u, float), np.array(f, float)
    for a, b in cuts:
        for y0, y1 in zip(ys, ys[1:]): S.quad('oak', [o + u * a + [0, y0, 0], o + u * b + [0, y0, 0], o + u * b + [0, y1 - .026, 0], o + u * a + [0, y1 - .026, 0]], f, swap=True, **k)


def muji(S, R):
    x0, x1 = 160, 186; S.chunk = 's6'; shell(S, x0, x1, 0xefeae0, 0xf6f4ef, fl='plank', fcol=0xffffff)
    front(S, x0, x1, 8, 18, dict(col=0x2a2624, rough=.45, metal=.3), ('oak', dict(col=0xf3e6d4, rough=.5, grain='x', s=.7)), ('oak', dict(col=0xf3e6d4, rough=.5, grain='y', s=.7)))
    S.box('std', 169.0, 3.62, 20.071, 177.0, 5.12, 20.13, bv=.012, col=0x7a1f2b, rough=.5); letters(S, '無地良品', ZEN % ('700Bold', '700Bold'), 1.12, 173, 4.37, 20.13, 0xfffdf8, 'muji', (1.5, 1.35, 1.1))
    blade(S, x0, None, 0x7a1f2b, '無地良品', ZEN % ('700Bold', '700Bold'), .21, 'mujib', 0xfffdf8)
    # 天井：黒いレールの照明と木の格子
    for x in (161.9, 164.0 + 1.1, 167.7, 170.3, 172.9 + .1, 175.5, 178.1, 180.7, 183.9): track(S, x, 1.0, 19.0, 4.0, 9, 210)
    for z in np.arange(1.2, 19.4, 1.8): S.box('std', x0 + .12, 3.90, z - .03, x1 - .12, 3.97, z + .03, col=0x37322d, rough=.7, skip='')
    hs = [.14, .52, .90, 1.24]
    def gondola(x, z0, z1):           # 両面の木の棚
        S.mode = 'vx'; n = 8; w = (z1 - z0) / n
        [backs(S, (x + .45 + sg * .02, 0, z0), (0, 0, 1), (sg, 0, 0), [(i * w + .026, (i + 1) * w - .001) for i in range(n)], hs[:3] + [1.20, 1.455], **OAK) for sg in (-1, 1)]; S.box('std', x + .05, 0, z0 + .04, x + .85, .07, z1 - .04, col=0x4a4038, rough=.6, skip='bt')
        for z in np.linspace(z0, z1 - .025, n + 1): S.box('oak', x, .0, z, x + .9, 1.43, z + .025, grain='y', skip='n' if z < z0 + .01 else 's' if z > z1 - .03 else '', **OAK)
        for z, sg in ((z0, -1), (z1, 1)):         # はしの板は細かく分けて、すみの暗さが広がらないように
            X, Yh = np.linspace(x, x + .9, 5), [0, .10, .28, .6, 1.0, 1.43]
            for a, b in zip(X, X[1:]):
                for p, q in zip(Yh, Yh[1:]): S.quad('oak', [(a, p, z), (b, p, z), (b, q, z), (a, q, z)], (0, 0, sg), uv=[(p, a), (p, b), (q, b), (q, a)], **OAK)
        for h in hs[:3] + [1.20]:
            for i in range(n): S.box('oak', x + .005, h - .025, z0 + i * w + .025, x + .895, h, z0 + (i + 1) * w, grain='z', skip='ns', **OAK)
        for i in range(n): S.box('oak', x - .005, 1.43, z0 + i * w, x + .905, 1.455, z0 + (i + 1) * w, grain='z', skip=('n' if i else '') + ('s' if i < n - 1 else ''), **OAK)
    K = [('fold', 'fold', 'towel', 'cush'), ('btl', 'btl', 'pouch'), ('box', 'pp', 'basket'), ('cup', 'plate', 'cup'), ('book', 'box', 'green'), ('fold', 'box', 'towel'), ('btl', 'cup', 'towel'), ('pouch', 'btl', 'book')]
    for g in range(8):
        x = 163.45 + 2.6 * g; gondola(x, 2.32, 15.70); S.chunk = f's6{g}p'
        for sg in (-1, 1): shelf_run(S, R, (x + (0.0 if sg < 0 else .9), 0, 2.36 if sg < 0 else 15.66), (0, 0, 1 if sg < 0 else -1), 13.3, [.14, .52, .90], .42, K[g], (sg, 0, 0), 1.66)
        # 棚の上：低い物をぽつぽつ置く
        for i in range(16):
            z = 2.9 + i * .82; q = R.choice(['basket', 'green', 'box', 'fold', 'cup'])
            if q == 'fold': c = R.choice(LINEN); [S.inst('fold', x + .45, 1.455 + j * .041, z, math.pi / 2, 1.0, tint=c) for j in range(4)]
            elif q == 'cup': [S.inst('mug', x + .25 + j * .13, 1.455, z, R.uniform(0, 6), 1.0, tint=0xf0ece2) for j in range(4)]
            else: S.inst(dict(basket='basket', green='succ', box='box')[q], x + .45, 1.455, z, R.choice([0, math.pi / 2]), 1.0 if q != 'green' else 1.9, tint=(1, 1, 1) if q != 'box' else 0xd8c6a4)
        S.inst(f'tag{g % 6}', x + .45, 1.62, 15.72, 0, 2.0, tint=(1, 1, 1)); S.chunk = 's6'
    # 壁の棚（左右と奥）と、その上の大きな写真・木の壁
    def wall(o, ux, L, fc):
        S.mode = 'vx'; o = np.array(o, float); u = np.array(ux, float); f = np.array(fc, float); n = max(1, round(L / 1.12)); w = L / n; hs = [.10, .46, .82, 1.18, 1.52]
        bx = lambda a, b, y0, y1, d0, d1, **k: S.box('oak', *(lambda p, q: (min(p[0], q[0]), y0, min(p[2], q[2]), max(p[0], q[0]), y1, max(p[2], q[2])))(o + u * a - f * d0, o + u * b - f * d1), **k)
        for i in range(n + 1): a = min(i * w, L - .025); bx(a, a + .025, 0, 1.825, 0, .47, grain='y', skip='b', **OAK)
        backs(S, o - f * .47, u, f, [(i * w + .026, min((i + 1) * w, L - .025) - .001) for i in range(n)], [.0] + hs + [1.85, 2.4, 3.026], **OAK)
        for h in hs + [1.85]:
            for i in range(n): bx(i * w + .025 if h < 1.8 else i * w, (i + 1) * w, h - .025, h, 0.005 if h < 1.8 else 0, .47, grain='x' if abs(u[0]) > .5 else 'z', **OAK)
        S.chunk = 's6wp'; shelf_run(S, R, o, ux, L, hs[:4], .45, ['fold', 'box', 'pp', 'btl', 'towel', 'basket', 'plate', 'book', 'cush', 'cup'], fc, 1.12)
        for i in range(n):
            p = o + u * (i + .5) * w - f * .25; q = R.choice(['box', 'basket', 'green', None])
            if q: [S.inst(dict(box='box', basket='basket', green='succ')[q], *(p + u * j * .34 + [0, 1.85, 0]), math.atan2(f[0], f[2]), 1.0 if q != 'green' else 2.2, tint=0xd8c6a4 if q == 'box' else (1, 1, 1)) for j in ((-1, 0, 1) if q == 'box' else (0,))]
        S.chunk = 's6'
        for i in range(max(1, round(L / 4.2))):
            c = o + u * (i + .5) * L / max(1, round(L / 4.2)) - f * .455; picture(S, 'art', ART['pic%d' % (i % 3)], c + [0, 2.58, 0], f, 1.5, .78, rough=.6)
    wall((160.62, 0, 17.4), (0, 0, -1), 16.78, (1, 0, 0)); wall((185.38, 0, .62), (0, 0, 1), 16.78, (-1, 0, 0)); wall((160.62, 0, .62), (1, 0, 0), 24.76, (0, 0, 1))
    register(S, 160.75, 162.35, 16.35, 17.0, OAK, 0xf2efe8)
    # 店の入口：上からつるした布の幕
    S.mode = 'vx'
    for x, u in ((164.0, 'pic0'), (182.0, 'pic1')):
        S.tube('std', [(x - 1.0, 3.06, 19.4), (x + 1.0, 3.06, 19.4)], .012, 6, **BLK); picture(S, 'art', ART[u], (x, 2.55, 19.4), (0, 0, 1), 1.8, .95, rough=.9); picture(S, 'art', ART[u], (x, 2.55, 19.396), (0, 0, -1), 1.8, .95, rough=.9)
        for q in (-.9, .9): S.cyl('std', x + q, 19.4, .004, 3.06, 4.0, seg=5, cap=False, **BLK)


def register(S, x0, x1, z0, z1, wood, top):
    S.mode = 'vx'; S.box('oak', x0, .08, z0, x1, .95, z1, grain='y', skip='tb', **wood); S.box('std', x0 + .04, 0, z0 + .04, x1 - .04, .08, z1 - .04, col=0x2a2a2c, rough=.6, skip='tb'); S.box('std', x0 - .015, .95, z0 - .015, x1 + .015, 1.0, z1 + .015, bv=.006, col=top, rough=.3)
    c = (x0 + x1) / 2 + .35; zc = (z0 + z1) / 2; S.obox('std', (c, 1.18, zc), (.17, .115, .010), rot=rot_ax('x', -.3), bv=.004, col=0x17181a, rough=.25); S.box('std', c - .05, 1.0, zc - .06, c + .05, 1.10, zc + .02, bv=.005, col=0xe9e9e7, rough=.4); S.box('std', x0 + .15, 1.0, zc - .14, x0 + .42, 1.09, zc + .16, bv=.01, col=0x232427, rough=.4); S.box('std', x0 + .6, 1.0, zc - .1, x0 + .72, 1.05, zc + .08, bv=.006, col=0x303236, rough=.4)


def mannequin(S, x, z, yaw, top, bottom, kid=False, skirt=True):
    """頭のないトルソー型のマネキン（服つき）"""
    S.mode = 'vx'; k = .70 if kid else 1.0; R = rot_y(yaw)
    def loft(mat, rings, col, m=18, **q):
        P = []
        for y, cx, cz, rx, rz in rings:
            for j in range(m + 1): a = j / m * TAU; P.append(R @ np.array([cx + math.cos(a) * rx, y, cz + math.sin(a) * rz]) * k)
        P = np.array(P); w = m + 1; I = []
        for i in range(len(rings) - 1):
            for j in range(m): a = i * w + j; I += [[a, a + w, a + w + 1], [a, a + w + 1, a + 1]]
        N = np.zeros_like(P)
        for f in I: n = np.cross(P[f[1]] - P[f[0]], P[f[2]] - P[f[0]]); N[f] += n
        for i in range(len(rings)): N[i * w] = N[i * w + m] = N[i * w] + N[i * w + m]
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); c = P.reshape(len(rings), w, 3).mean(1)
        if ((P - np.repeat(c, w, 0)) * N).sum() < 0: N = -N; I = [[a, c_, b] for a, b, c_ in I]
        S.raw(mat, P + [x, 0, z], N, np.stack([np.tile(np.arange(w) / m * 2.4, len(rings)), P[:, 1] * 2], 1), I, col=col, **q)
    sk = dict(rough=.35); W = 0xf2efe9
    S.lathe('std', x, z, [(.235 * (1 if not kid else .85), 0), (.235 * (1 if not kid else .85), .012), (0, .016)], seg=28, **STEEL); S.cyl('std', x, z, .011, .012, .82 * k, seg=8, cap=False, **STEEL)
    for sx in (-1, 1): loft('std', [(.02, sx * .085, .03, .035, .085), (.06, sx * .085, .0, .034, .05), (.12, sx * .085, -.01, .034, .036), (.30, sx * .085, -.012, .050, .052), (.48, sx * .082, 0, .046, .048), (.70, sx * .080, 0, .068, .072), (.88, sx * .072, 0, .080, .088)], W, 12, **sk)
    if skirt: loft('fabric', [(.42, 0, 0, .225, .19), (.60, 0, 0, .205, .17), (.80, 0, 0, .178, .145), (.95, 0, 0, .150, .118), (1.02, 0, 0, .132, .102)], bottom, 24, rough=1.0)
    else:
        for sx in (-1, 1): loft('fabric', [(.10, sx * .088, -.005, .072, .074), (.45, sx * .086, 0, .074, .076), (.75, sx * .080, 0, .088, .094), (.95, sx * .066, 0, .092, .106)], bottom, 14, rough=1.0)
    loft('fabric', [(.90, 0, 0, .168, .128), (1.00, 0, 0, .156, .118), (1.10, 0, .004, .150, .114), (1.22, 0, .010, .166, .126), (1.32, 0, .006, .176, .118), (1.40, 0, 0, .172, .092), (1.445, 0, -.004, .120, .070), (1.47, 0, -.004, .068, .062)], top, 22, rough=1.0)
    loft('std', [(1.455, 0, -.004, .058, .054), (1.50, 0, 0, .050, .048), (1.555, 0, .004, .050, .050), (1.56, 0, .004, .0, .0)], W, 14, **sk)
    for sx in (-1, 1):
        S.tube('fabric', [np.array([x, 0, z]) + R @ np.array(p) * k for p in ((sx * .160, 1.375, -.004), (sx * .205, 1.30, -.004), (sx * .228, 1.16, .0), (sx * .238, 1.04, .02))], [.052 * k, .056 * k, .046 * k, .044 * k], 10, col=top, rough=1.0)
        S.tube('std', [np.array([x, 0, z]) + R @ np.array(p) * k for p in ((sx * .234, 1.06, .016), (sx * .240, .94, .05), (sx * .236, .84, .085), (sx * .232, .78, .10))], [.032 * k, .028 * k, .022 * k, .010 * k], 8, col=W, **sk)


def apparel(S, x0, R, sid, pal, kinds, fold_c, wood, wall, ceil, floor, name, kid=False):
    S.chunk = f's{sid}'; X = lambda u: x0 + u; metal = BRASS if sid == 7 else BLK if sid == 8 else dict(col=0xf4f2ec, rough=.35)
    shell(S, x0, x0 + 8, wall, ceil, fl=floor[0], fcol=floor[1], fs=floor[2])
    for tx in (2.4, 5.6): track(S, X(tx), .8, 19.2, 4.0, 12, 190)
    def rail(p, q, y, d):            # つり下げの服の列。d=服の正面の向き
        S.mode = 'vx'; p, q = np.array(p, float), np.array(q, float); S.tube('std', [p + [0, y, 0], q + [0, y, 0]], .0125, 7, **metal); L = np.linalg.norm(q - p); u = (q - p) / L; n = int(L / (.062 if not kid else .055)); g = R.choice(kinds); c = R.choice(pal); yaw = math.atan2(u[0], u[2])
        S.chunk = f's{sid}p'
        for i in range(n):
            if i % R.randint(4, 8) == 0: c = R.choice(pal); g = R.choice(kinds) if R.random() < .4 else g
            t = p + u * (i + .5) * L / n + [0, y - .10, 0]; a = yaw + R.uniform(-.10, .10); S.inst('g_' + g, *t, a, R.uniform(.96, 1.03), tint=c); S.inst('h_' + g, *t, a, 1.0, tint=(1, 1, 1))
        S.chunk = f's{sid}'
    def wallrun(o, ux, L, f):        # 壁の什器（高さ2.5）：つり下げ・棚・正面見せ
        o, u, f = np.array(o, float), np.array(ux, float), np.array(f, float); n = max(1, round(L / 1.5)); w = L / n; S.mode = 'vx'
        bx = lambda m, a, b, y0, y1, d0, d1, **k: S.box(m, *(lambda p, q: (min(p[0], q[0]), y0, min(p[2], q[2]), max(p[0], q[0]), y1, max(p[2], q[2])))(o + u * a - f * d0, o + u * b - f * d1), **k)
        backs(S, o - f * .47, u, f, [(max(0, i * w - .0125) + .026, min((i + 1) * w - .0125, L - .025) - .001) for i in range(n)], [.12, .7, 1.3, 1.9, 2.466], **wood); bx('oak', 0, L, 2.44, 2.5, .47, .5, skip='b', **wood); bx('oak', 0, L, 2.44, 2.5, 0, .47, grain='x' if abs(u[0]) > .5 else 'z', **wood); bx('oak', 0, L, 0, .12, .03, .47, skip='b', **wood); S.mode = 'no'
        bx('glow', .03, L - .03, 2.43, 2.438, .06, .085, col=(1.9, 1.6, 1.25), skip='t'); S.mode = 'vx'
        for i in range(max(1, round(L / 2.6))): m_ = max(1, round(L / 2.6)); S.light('area', tuple(o + u * (i + .5) * L / m_ - f * .1 + [0, 2.41, 0]), 13, LED, 2.4, dir=tuple(np.array([0, -1, 0]) - f * .1), size2=.05, ax=tuple(u))
        for i in range(n + 1): a = min(max(0, i * w - .0125), L - .025); bx('oak', a, a + .025, .12, 2.44, 0, .47, grain='y', **wood)
        yaw = math.atan2(f[0], f[2])
        for i in range(n):
            a0 = o + u * (i * w + .04) - f * .24; a1 = o + u * ((i + 1) * w - .04) - f * .24; m = R.choice(['hang', 'hang', 'two', 'shelf'] if not kid else ['two', 'two', 'shelf', 'hang'])
            if m == 'hang':
                rail(a0, a1, 1.72, f); bx('oak', i * w + .0125, (i + 1) * w - .0125, 2.0, 2.02, .02, .47, skip='', **wood); S.chunk = f's{sid}p'
                for j in range(3): S.inst(R.choice(['bag', 'shoe', 'bag']), *(o + u * (i * w + w * (j + .5) / 3) - f * .22 + [0, 2.02, 0]), yaw, .92, tint=R.choice(pal))
                for j in range(4): S.inst('shoe', *(o + u * (i * w + w * (j + .5) / 4) - f * .2 + [0, .12, 0]), yaw, 1.0, tint=R.choice(pal))
                S.chunk = f's{sid}'
            elif m == 'two': rail(a0, a1, 2.18, f); rail(a0, a1, 1.16, f)
            else:
                hs = [.12, .56, .94, 1.32, 1.70, 2.06]
                for h in hs[1:]: bx('oak', i * w + .0125, (i + 1) * w - .0125, h - .022, h, .02, .47, **wood)
                S.chunk = f's{sid}p'
                for h in hs:
                    q = R.choice(['fold', 'fold', 'fold', 'bag'])
                    for j in range(4):
                        p = o + u * (i * w + w * (j + .5) / 4) - f * .2 + [0, h, 0]
                        if q == 'bag': (j % 2 == 0) and S.inst('bag', *(p + u * .17), yaw, .8, tint=R.choice(pal)); continue
                        c = R.choice(pal); [S.inst('fold', *(p + [0, t * .041, 0]), yaw + R.uniform(-.03, .03), 1.0, tint=c) for t in range(R.randint(3, 6))]
                S.chunk = f's{sid}'
    wallrun((X(.62), 0, 17.4), (0, 0, -1), 16.65, (1, 0, 0)); wallrun((X(7.38), 0, 2.5), (0, 0, 1), 14.9, (-1, 0, 0)); wallrun((X(.62), 0, .62), (1, 0, 0), 4.46, (0, 0, 1))
    # 試着室：カーテンと鏡
    S.mode = 'vx'
    for u0, u1 in ((5.25, 6.55), (6.55, 7.91)):
        S.box('oak', X(u0), 0, .12, X(u0) + .06, 2.42, 1.72, grain='y', **wood)
        n = 26; P = [(X(u0 + .08 + (u1 - u0 - .14) * i / n), 0, 1.66 + .035 * math.sin(i * 1.9)) for i in range(n + 1)]; S.sweep('fabric', P, [(0, .06), (0, 2.32)], prof_closed=False, sharp=80, col=fold_c, rough=1.0, side=-1, s=1.5); S.sweep('fabric', P, [(0, .06), (0, 2.32)], prof_closed=False, sharp=80, col=fold_c, rough=1.0, side=1, s=1.5)
        S.tube('std', [(X(u0 + .05), 2.34, 1.66), (X(u1), 2.34, 1.66)], .012, 7, **metal)
    S.box('oak', X(7.85), 0, .12, X(7.91) - .008, 2.42, 1.72, grain='y', **wood); S.box('oak', X(5.246), 2.42, 1.60, X(7.91) - .005, 2.5, 1.74, grain='x', **wood)
    register(S, X(.75), X(2.35), 2.05, 2.70, wood, 0xf4f1ea)
    # テーブルと服のラック
    for i, z in enumerate((14.45, 11.8, 9.15, 6.5, 3.85)):
        L = X(1.675), X(3.275); Q = X(4.725), X(6.325); tb, rk = (L, Q) if i % 2 == 0 else (Q, L); S.mode = 'vx'
        a, b = tb; S.box('oak', a, .78, z - .5, b, .82, z + .5, bv=.006, grain='x', **wood); S.box('oak', a + .08, .22, z - .42, b - .08, .245, z + .42, grain='x', **wood)
        for sx in (a + .05, b - .09):
            for sz in (z - .45, z + .41): S.box('std', sx, 0, sz, sx + .04, .78, sz + .04, skip='tb', **metal)
        S.chunk = f's{sid}p'
        for j in range(4):
            for e in (-1, 1):
                c = R.choice(pal); [S.inst('fold', a + .23 + j * .38, .82 + t * .041, z + e * .27, 0 if e > 0 else math.pi, 1.05, tint=c) for t in range(R.randint(2, 6))]
        for j in range(4): c = R.choice(pal); [S.inst('fold', a + .23 + j * .38, .245 + t * .041, z, 0, 1.05, tint=c) for t in range(5)]
        S.chunk = f's{sid}'; S.obox('std', ((a + b) / 2, .90, z), (.10, .08, .006), rot=rot_ax('x', -.15), bv=.003, col=0xfafafa, rough=.3); picture(S, 'art', ART['pop%d' % ((i + sid) % 4)], ((a + b) / 2, .90, z + .0075), (0, 0, 1), .19, .10, rough=.4)
        a, b = rk; h = 1.46 if not kid else 1.16
        for sx in (a + .03, b - .03): S.tube('std', [(sx, .02, z - .2), (sx, .02, z + .2)], .014, 7, **metal); S.tube('std', [(sx, .02, z), (sx, h, z)], .0125, 7, **metal)
        S.tube('std', [(a + .03, .20, z), (b - .03, .20, z)], .009, 6, **metal); rail((a + .05, 0, z), (b - .05, 0, z), h, (0, 0, 1))
    for i, u in enumerate((1.25, 6.75)): mannequin(S, X(u), 19.05, (.35, -.35)[i], pal[i * 3 % len(pal)], pal[(i * 2 + 3) % len(pal)], kid, i == 0 or sid == 7)


def build(S):
    protos(S); R = random.Random(31); muji(S, R); CG = 'fontsource-cormorant-garamond-5.3.1/package/files/x.ttf'
    walnut = dict(col=0xb98f66, rough=.5); pale = dict(col=0xffeed8, rough=.5)
    apparel(S, 186, R, 7, LADY, ['shirt', 'dress', 'coat', 'pants', 'dress'], 0xd9c39a, walnut, 0xf3ecdf, 0x2b2a2a, ('plank', 0xf0dcc4, 1.0), 'Atelier Mimosa')
    front(S, 186, 194, 2.2, 5.8, dict(col=0x9c7a48, rough=.32, metal=1.0), ('std', dict(col=0xf4ecd4, rough=.6)), ('stone', dict(col=0xf4efe4, rough=1.0, s=.6)))
    letters(S, 'Atelier Mimosa', CG, .82, 190, 4.32, 20.07, 0x7a2e3a, 'mim', (1.5, 1.3, 1.0)); blade(S, 186, None, 0xf4ecd4, 'Mimosa', CG, .30, 'mimb', 0x7a2e3a)
    apparel(S, 194, R, 8, CLOV, ['shirt', 'coat', 'dress', 'pants', 'shirt'], 0x7f9a72, OAK, 0xeceee6, 0xf1efea, ('plank', 0xe0c49c, 1.0), 'PETIT CLOVER')
    front(S, 194, 202, 2.2, 5.8, dict(col=0x3a4a3a, rough=.45, metal=.2), ('oak', dict(col=0xb98a60, rough=.5, grain='x', s=.7)), ('oak', dict(col=0xb98a60, rough=.5, grain='y', s=.7)))
    letters(S, 'PETIT CLOVER', ZEN % ('500Medium', '500Medium'), .62, 198, 4.32, 20.07, 0xffffff, 'clo', (1.6, 1.45, 1.2)); blade(S, 194, None, 0x51604c, 'CLOVER', ZEN % ('700Bold', '700Bold'), .19, 'clob', 0xffffff)
    apparel(S, 202, R, 9, KIDS, ['kid', 'kdress', 'kid'], 0xf2c14e, pale, 0xf6f1e6, 0xf6f4ee, ('tile', 0xf4e6d4, 1 / 2.4), 'Tiny Parade', kid=True)
    front(S, 202, 210, 2.2, 5.8, dict(col=0xf4f2ec, rough=.4), ('std', dict(col=0xf6d98a, rough=.55)), ('std', dict(col=0xf6f1e6, rough=.55)))
    m = [('T', 0xe8745a), ('i', 0x4f6fae), ('n', 0x86b56b), ('y', 0xf39a4a), (' ', 0), ('P', 0x4f6fae), ('a', 0xe8745a), ('r', 0x6fb7c9), ('a', 0x86b56b), ('d', 0xb58acb), ('e', 0xf39a4a)]; x = 206 - 2.12
    for i, (c, col) in enumerate(m):
        if c != ' ': g = models.text3d(c, ZEN % ('900Black', '900Black'), .78, .08, f'tp{i}'); S.mode = 'vx'; S.mesh('std', g, (x + g['size'][0] / 2, 4.32 + .05 * math.sin(i * 1.7) + (-.16 if c == 'y' else .02 if c == 'i' else .09 if c in 'Td' else 0) + (.09 if c == 'P' else 0), 20.075), col=col, rough=.35); x += g['size'][0] + .055
        else: x += .22
    for k in range(3): S.light('area', (204.6 + k * 1.4, 4.9, 20.9), 14, (1, .92, .8), .3, dir=(0, -.4, -1))
    blade(S, 202, None, 0xffffff, 'Tiny Parade', ZEN % ('900Black', '900Black'), .15, 'tinb', 0xe8745a)
