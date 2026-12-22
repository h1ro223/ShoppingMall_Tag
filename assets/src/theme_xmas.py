# 「クリスマス」の飾り：雪の舞台・大きなツリー・プレゼント・雪だるま・線路・ガーランド・電飾
# made by hiro/ヒロ
from lib import *
from arch import STEEL, DSTEEL, BRASS, LED, picture, UVF
from theme_green import rail_paths, along, flags, quad, WREATH, wreath
import random
Y0, Y1, TR = 2.35, 13.6, 4.35
rad = lambda t: TR * max(0, 1 - t) ** .92 + .12
GOLD = dict(col=0xe8b85a, rough=.22, metal=1.0)


def bough(S, half, L, W, segs, droop, strips, col=0xffffff):
    """もみの枝（つけ根が原点、+z へのびて先が下がる）：葉の絵を、まん中で折った帯に貼って、向きを変えて重ねる"""
    P, N, U, I, C = [], [], [], [], []; c0 = np.array(srgb(col))
    for ang, kw, kl, y0 in strips:
        b = len(P); M = rot_ax('z', ang)
        for i in range(segs + 1):
            v = i / segs
            for j in (-1, 0, 1):
                p = M @ np.array([j * W * kw / 2, -abs(j) * W * kw * .13, 0]); P.append([p[0], p[1] + y0 - droop * L * v * v, v * L * kl])
                n = M @ np.array([j * .55, 1, 0]) + [0, 0, .30 + droop * v]; N.append(n / np.linalg.norm(n)); U.append([half * .5 + .25 + j * .245, .995 - v * .99]); C.append(c0 * (.50 + .55 * min(1, v * 1.3) + .08 * abs(j)))
        for i in range(segs):
            for j in (0, 1): k = b + i * 3 + j; I += [[k, k + 3, k + 4], [k, k + 4, k + 1]]
    P, N, I = np.array(P), np.array(N), np.array(I); g = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); w = (g * N[I].sum(1)).sum(1) < 0; I[w] = I[w][:, [0, 2, 1]]
    S.raw('needle', P, N, U, I, col=np.array(C), rough=.62)


def star(S, mat, R, r, d, **k):
    """立体の星（表うらとも、まんなかがふくらむ）"""
    P, N, I = [], [], []
    for sg in (1, -1):
        for i in range(10):
            a, b = [math.pi / 2 + q * math.pi / 5 for q in (i, i + 1)]; ra, rb = (R, r) if i % 2 == 0 else (r, R); t = np.array([[math.cos(a) * ra, math.sin(a) * ra, 0], [math.cos(b) * rb, math.sin(b) * rb, 0], [0, 0, d * sg]]); g = np.cross(t[1] - t[0], t[2] - t[0]); g /= np.linalg.norm(g); f = [0, 1, 2]
            if g[2] * sg < 0: g = -g; f = [0, 2, 1]
            I.append([len(P) + q for q in f]); P += list(t); N += [g] * 3
    S.raw(mat, P, N, None, I, **k)


def protos(S):
    for i, (dr, a) in enumerate(((.16, 1.05), (.10, -1.15), (.22, .9))):
        with S.new(f'fir{i}'): bough(S, 0, 1.0, .62, 4, dr, ((0, 1, 1, 0), (a, .72, .86, -.02), (-a * .8, .60, .74, -.03)))
    for i, a in enumerate((1.2, -1.0)):
        with S.new(f'firs{i}'): bough(S, 1, .36, .21, 2, .12, ((0, 1, 1, 0), (a, .9, .92, 0)), 0xf2fff0)
    for nm, k in (('orn', dict(rough=.10, metal=1.0)), ('ornm', dict(rough=.30, metal=1.0))):
        with S.new(nm):
            S.sphere('std', (0, -1, 0), 1, 14, 9, col=0xffffff, **k); S.lathe('std', 0, 0, [(.20, -.03), (.20, .14), (.16, .17), (0, .17)], seg=10, sharp=50, **GOLD)
    with S.new('orns'): S.sphere('std', (0, -1, 0), 1, 9, 6, col=0xffffff, rough=.12, metal=1.0)      # 手すり用の小さい玉（軽い形）
    with S.new('star'): star(S, 'std', 1, .42, .26, **GOLD)
    with S.new('bow'):                 # リボン結び（正面は +z）
        for sg in (-1, 1):
            p = [(0, 0, .02)] + [(sg * (.5 - math.cos(a) * .5), math.sin(a) * .26, .10 * math.sin(a / 2)) for a in np.linspace(.5, TAU - .5, 9)] + [(0, 0, .02)]
            for a, b in ((.17, 1), (.16, -1)):
                P, N, I = [], [], []
                for q in p:
                    for e in (-1, 1): P.append([q[0], q[1], q[2] + e * a * min(1, .35 + abs(q[0]) * 1.2)])
                P = np.array(P); 
                for i in range(len(p) - 1): I += [[i * 2, i * 2 + 1, i * 2 + 3], [i * 2, i * 2 + 3, i * 2 + 2]]
                n = np.zeros_like(P)
                for f in I: n[f] += np.cross(P[f[1]] - P[f[0]], P[f[2]] - P[f[0]])
                n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9); 
                if b == 1: S.raw('cut', P, n, None, I, col=0xffffff, rough=.42)
            S.quad('cut', [(sg * .04, -.03, .05), (sg * .16, .02, .05), (sg * .46, -.62, .02), (sg * .24, -.70, .02)], (0, 0, 1), col=0xe8e8e8, rough=.42)
        S.sphere('std', (0, 0, .06), .11, 10, 7, col=0xffffff, rough=.42)
    with S.new('gift'):                # プレゼントの箱（1m角、色は tint）
        S.box('std', -.485, 0, -.485, .485, .80, .485, bv=.012, skip='b', col=0xffffff, rough=.38); S.box('std', -.5, .78, -.5, .5, 1.0, .5, bv=.016, col=0xffffff, rough=.38)
    with S.new('giftr'):               # 箱のリボン
        for a, b in ((.5, .07), (.07, .5)): S.box('std', -a - .008, 0, -b - .008 if b > .1 else -b, a + .008, 1.012, b + .008 if b > .1 else b, skip='b', col=0xffffff, rough=.30)


def stage(S, R):
    """噴水の上をおおう雪の舞台"""
    S.chunk = 'ctr'; S.mode = 'vx'; SN = dict(rough=.92); n, rs = 120, [6.17, 6.15, 6.05, 5.85, 5.6, 5.0, 4.6, 4.2, 3.8, 3.4, 3.0, 2.6, 2.2, 1.7, 1.1, .5, .02]; hh = [.36, .45, .50, .515, .505, .505, .53, .57, .63, .72, .82, .93, 1.05, 1.18, 1.27, 1.31, 1.32]
    ph = [R.uniform(0, TAU) for _ in range(6)]; f = lambda a, r: (.05 * math.sin(5 * a + ph[0] + r) + .04 * math.sin(9 * a + ph[1] - r * 1.7) + .035 * math.sin(3 * a + r * 2.3 + ph[2])) * min(1, max(0, (4.75 - r) / .9)) * min(1, r / 1.5)
    P = np.array([[CX + math.cos(i / n * TAU) * r, h + f(i / n * TAU, r), CZ + math.sin(i / n * TAU) * r] for r, h in zip(rs, hh) for i in range(n + 1)]); w = n + 1; I = []
    for j in range(len(rs) - 1):
        for i in range(n): v = j * w + i; I += [[v, v + w, v + 1], [v + 1, v + w, v + w + 1]]
    I = np.array(I); N = np.zeros_like(P)
    for q in range(3): np.add.at(N, I[:, q], np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]))
    if N[:, 1].sum() < 0: N = -N; I = I[:, [0, 2, 1]]
    e = np.arange(len(rs)) * w; N[e] = N[e + n] = N[e] + N[e + n]; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    S.raw('std', P, N, None, I, col=0xf4f7fc, **SN)
    for i in range(12): a = (i + .5) / 12 * TAU; S.light('point', (CX + math.cos(a) * 4.9, 1.5, CZ + math.sin(a) * 4.9), 9, (1, .82, .58), .25)
    for i in range(96): a = i / 96 * TAU; S.twinkle(CX + math.cos(a) * 6.27, .35 - .07 * (i % 2), CZ + math.sin(a) * 6.27, .09, [0xffc873, 0xff5a4a, 0xffc873, 0x7be08a][i % 4], 1)
    for r in (5.18, 5.46):             # 線路（汽車はゲーム側で走る）
        S.lathe('std', CX, CZ, [(r + .018, .50), (r + .018, .565), (r - .018, .565), (r - .018, .50)], seg=120, sharp=30, col=0xb9bdc2, rough=.3, metal=1.0)
    for i in range(108): a = i / 108 * TAU; S.box('std', CX + math.cos(a) * 5.32 - .24, .495, CZ + math.sin(a) * 5.32 - .04, CX + math.cos(a) * 5.32 + .24, .530, CZ + math.sin(a) * 5.32 + .04, yaw=-a, skip='b', col=0x5a3d28, rough=.8)


def tree(S, R):
    S.chunk = 'tree'; S.mode = 'vx'; Q = lambda t: Y0 + (Y1 - Y0) * t
    S.cyl('std', CX, CZ, .34, 1.1, 3.6, seg=16, cap=False, col=0x5a3d28, rough=.9)
    S.lathe('std', CX, CZ, [(rad(t) * .74 + .02, Q(t) + .25) for t in np.linspace(.0, .985, 14)], seg=28, col=0x0e2415, rough=1.0); S.lathe('std', CX, CZ, [(.3, Y0 + .50), (rad(0) * .74 + .02, Y0 + .25)], seg=28, col=0x0e2415, rough=1.0)
    rows = 42
    for k in range(rows):              # 枝：下ほど長く、下から順に重ねる
        t = (k / rows) ** 1.08; r = rad(t); L = .48 + r * .31; n = max(6, round(r * TAU / (L * (.34 if k < 6 else .39))))
        for i in range(n):
            a = (i + (k % 2) * .5 + R.uniform(-.18, .18)) / n * TAU; sag = R.uniform(.02, .34) + .10 * (1 - t); b = r - L * .74 + R.uniform(-.10, .08); s = L * R.uniform(.88, 1.12)
            S.inst(f'fir{R.randrange(3)}', CX + math.cos(a) * b, Q(t) + .20 + R.uniform(-.07, .07), CZ + math.sin(a) * b, s=s, tint=np.array([1, 1, 1]) * R.uniform(.72, 1.0), rot=rot_y(math.pi / 2 - a) @ rot_ax('x', sag) @ rot_ax('z', R.uniform(-.35, .35)))
    for i in range(14): a = i * 2.4; S.inst('fir1', CX, Y1 - .45 + .03 * i, CZ, s=.5 - .018 * i, rot=rot_y(a) @ rot_ax('x', -.5 - .06 * i))
    on = lambda t, o: (rad(t) + o, Q(t))
    # 太いリボン（ベルベットの赤に金のふち）
    m = 420; tn = 5.5
    for lo, hi, off, c, kk in ((-.5, .5, 0, 0x740b15, dict(rough=.42)), (.5, .60, .0, 0xe8b85a, dict(rough=.25, metal=.9)), (-.60, -.5, .0, 0xe8b85a, dict(rough=.25, metal=.9))):
        P, N, I = [], [], []
        for i in range(m + 1):
            t = i / m * .955; a = t * TAU * tn; r = rad(t) + .10 + .07 * math.sin(i * .9) + .05 * math.sin(i * .37); w = .34 * (1 - t) + .10; y = Q(t) + .16 + .05 * math.sin(i * .9 + 1)
            for q in (lo, hi): P.append([CX + math.cos(a) * r, y + q * w, CZ + math.sin(a) * r]); N.append([math.cos(a), .12, math.sin(a)])
        for i in range(m): v = i * 2; I += [[v, v + 1, v + 3], [v, v + 3, v + 2]]
        P = np.array(P); G = np.zeros_like(P)
        for f in I: G[f] += np.cross(P[f[1]] - P[f[0]], P[f[2]] - P[f[0]])
        G /= np.linalg.norm(G, axis=1, keepdims=True); G *= np.sign((G * N).sum(1, keepdims=True)); S.raw('cut', P, G, None, I, col=c, **kk)
    oc = [0xc4141f, 0xe9b656, 0xe6e8ec, 0xb80f1c, 0xe9b656, 0x9c1430]
    for i in range(230):
        t = 1 - math.sqrt(1 - (i + .5) / 230 * .985); a = i * 2.39996 + R.uniform(-.1, .1); q = (.185 * (1 - t) + .07) * R.uniform(.7, 1.2); r = rad(t) + .02 + q * .3
        rb = ((a / TAU / tn) % (1 / tn)); 
        S.inst('ornm' if i % 3 == 1 else 'orn', CX + math.cos(a) * r, Q(t) + .10, CZ + math.sin(a) * r, R.uniform(0, 6), q, tint=oc[i % 6])
    for i in range(34):                # 金の星と赤い花のかざり
        t = 1 - math.sqrt(1 - (i + .5) / 34 * .93); a = i * 2.39996 + 1.1; r = rad(t) + .24; S.inst('star', CX + math.cos(a) * r, Q(t) + .02, CZ + math.sin(a) * r, s=.24 * (1 - t) + .10, rot=rot_y(math.pi / 2 - a) @ rot_ax('z', R.uniform(-.3, .3)))
    for i in range(13): t = .08 + .8 * i / 13; a = i * 2.39996 + 2.2; r = rad(t) + .26; S.inst('bow', CX + math.cos(a) * r, Q(t) + .05, CZ + math.sin(a) * r, s=.42 * (1 - t) + .20, tint=0xa81420, rot=rot_y(math.pi / 2 - a))
    for i in range(1000): t = 1 - math.sqrt(1 - R.random() * .97); a = i * 2.39996 + R.uniform(-.2, .2); r = rad(t) + R.uniform(-.10, .10); S.twinkle(CX + math.cos(a) * r, Q(t) + R.uniform(-.2, .2), CZ + math.sin(a) * r, R.uniform(.055, .095), 0xffcf86 if i % 9 else 0xfff3d8, 1.0)
    for i in range(44): t = 1 - math.sqrt(1 - (i + .5) / 44 * .97); a = i * 2.39996; r = rad(t) + .95; S.light('point', (CX + math.cos(a) * r, Q(t) - .1, CZ + math.sin(a) * r), 80, (1, .80, .54), .35)
    for i in range(18): a = (i + .5) / 18 * TAU; S.light('point', (CX + math.cos(a) * 2.6, 2.1, CZ + math.sin(a) * 2.6), 26, (1, .74, .44), .10)
    # てっぺんの星：金の立体＋光る芯
    for y in (0, math.pi / 2): S.inst('star', CX, Y1 + .78, CZ, y, .92, tint=(1.0, .95, .8))
    S.cyl('std', CX, CZ, .05, Y1 - .3, Y1 + .35, seg=8, **GOLD); S.twinkle(CX, Y1 + .78, CZ, 1.7, 0xffc46a, .25); S.twinkle(CX, Y1 + .78, CZ, .7, 0xfff0c0, .25); S.light('point', (CX, Y1 + 1.0, CZ + .5), 90, (1, .78, .45), .2); S.light('point', (CX, Y1 + 1.0, CZ - .5), 90, (1, .78, .45), .2)


def ground(S, R):
    S.chunk = 'ctr'; hs = lambda r: float(np.interp(r, [2.2, 2.6, 3.0, 3.4, 3.8, 4.2, 4.6, 5.0], [1.05, .93, .82, .72, .63, .57, .53, .505]))
    gc = [(0xb3121f, 0xe9c06a), (0x1d5a38, 0xb3121f), (0xf2ede2, 0xb3121f), (0xd9a441, 0xf2ede2), (0x7d1626, 0xe9c06a), (0xe7dfd0, 0x1d5a38), (0x24344f, 0xe9c06a)]; put = []; i = 0; tries = 0
    ok = lambda x, z, q: all(math.hypot(x - a, z - b) > (q + c) * 1.03 for a, b, c in put)
    for a in (1.2, 4.3): put.append((math.cos(a) * 4.15, math.sin(a) * 4.15, .50))
    while i < 40 and tries < 4000:
        tries += 1; a = R.uniform(0, TAU); r = R.uniform(2.75, 4.55); w = R.uniform(.34, .80); h = w * R.uniform(.55, 1.1); q = w * .72; x, z = math.cos(a) * r, math.sin(a) * r
        if r + q > 4.95 or not ok(x, z, q): continue
        put.append((x, z, q)); c = gc[i % 7]; yaw = R.uniform(0, TAU); y = hs(r + q * .6) - .06; M = rot_y(yaw) @ np.diag([w, h, w]); S.inst('gift', CX + x, y, CZ + z, rot=M, tint=c[0]); S.inst('giftr', CX + x, y, CZ + z, rot=M, tint=c[1]); S.inst('bow', CX + x, y + h * 1.0 + w * .10, CZ + z, s=w * .42, tint=c[1], rot=rot_y(yaw) @ rot_ax('x', -math.pi / 2 * .55)); i += 1
        if w > .6 and R.random() < .6:
            w2 = w * .55; h2 = w2 * .8; c = gc[(i * 3 + 1) % 7]; M = rot_y(yaw + .5) @ np.diag([w2, h2, w2]); S.inst('gift', CX + x, y + h * 1.012, CZ + z, rot=M, tint=c[0]); S.inst('giftr', CX + x, y + h * 1.012, CZ + z, rot=M, tint=c[1]); S.insts[(S.chunk, S.theme, 'bow')].pop(); S.inst('bow', CX + x, y + h * 1.012 + h2 + w2 * .10, CZ + z, s=w2 * .42, tint=c[1], rot=rot_y(yaw + .5) @ rot_ax('x', -math.pi / 2 * .55))
    print('gifts', i)
    for a in (1.2, 4.3): snowman(S, CX + math.cos(a) * 4.15, .52, CZ + math.sin(a) * 4.15, .70, math.pi / 2 - a)


def snowman(S, x, y, z, s, yaw):
    S.mode = 'vx'; R = rot_y(yaw); at = lambda p: np.array([x, y, z]) + R @ np.array(p, float) * s; W = dict(col=0xf6f8fc, rough=.9); K = dict(col=0x1d2026, rough=.55)
    for h, r in ((.42, .50), (1.08, .37), (1.62, .27)): S.sphere('std', at((0, h, 0)), r * s, 32, 22, sy=.95, **W)
    S.lathe('fabric', x, z, [(.20, 1.80), (.36, 1.80), (.37, 1.815), (.36, 1.835), (.215, 1.84), (.205, 2.16), (.19, 2.19), (0, 2.20)], y=y, scale=s, seg=28, sharp=50, col=0x26282e, rough=1.0); S.lathe('fabric', x, z, [(.219, 1.842), (.216, 1.93)], y=y, scale=s, seg=28, col=0xb3121f, rough=1.0)
    ring = [at((math.cos(a) * .27, 1.385 + .02 * math.sin(a * 2), math.sin(a) * .27)) for a in np.linspace(0, TAU, 25)[:-1]]; S.tube('fabric', ring, .068 * s, 10, closed=True, col=0xb3121f, rough=1.0); S.tube('fabric', [at(p) for p in ((.13, 1.38, .27), (.17, 1.22, .345), (.20, 1.02, .385), (.20, .86, .42))], [.06 * s, .066 * s, .066 * s, .055 * s], 8, col=0xb3121f, rough=1.0)
    for q in (-1, 1):
        S.sphere('std', at((q * .092, 1.69, .238)), .030 * s, 12, 8, **K); A, B, C = (q * .33, 1.16, .02), (q * .56, 1.34, .06), (q * .80, 1.46, .10); S.tube('std', [at(A), at(B), at(C)], [.024 * s, .019 * s, .010 * s], 6, col=0x5d4028, rough=.9)
        S.tube('std', [at(B), at((q * .66, 1.52, .05))], [.014 * s, .006 * s], 5, col=0x5d4028, rough=.9); S.sphere('fabric', at((q * .815, 1.475, .10)), .072 * s, 12, 8, col=0x1d5a38, rough=1.0)
    for h, d in ((.94, .345), (1.09, .368), (1.23, .335)): S.sphere('std', at((0, h, d)), .030 * s, 12, 8, **K)
    for i in range(5): a = -.42 + i * .21; S.sphere('std', at((a * .26, 1.545 - .030 * math.cos(a * 2.4), .262 - abs(a) * .03)), .015 * s, 8, 6, **K)
    S.tube('std', [at((0, 1.62, .245)), at((0, 1.61, .36)), at((.012, 1.595, .47))], [.042 * s, .028 * s, .004 * s], 10, col=0xe87722, rough=.6)


def rails(S, R):
    """手すりのもみのガーランド（たるみ・電飾・赤いリボンと玉）"""
    for f in (1, 2):
        S.chunk = 'f%d' % f
        for P in rail_paths(f, .085):
            for t, p, u, L in along(P, .056):
                S.chunk = quad(f, p); k = max(1, round(L / 2)); q = (t / L * k) % 1; y = LEVEL[f] + 1.05 - .34 * 4 * q * (1 - q); sl = -.34 * 4 * (1 - 2 * q) * k / L; yaw = math.atan2(u[0], u[1]) + R.uniform(-.7, .7)
                S.inst(f'firs{R.randrange(2)}', p[0], y, p[1], s=R.uniform(.72, 1.0), rot=rot_y(yaw) @ rot_ax('x', -math.atan(sl) + R.uniform(-.3, .3)) @ rot_ax('z', R.uniform(-1.6, 1.6)), tint=np.array([1, 1, 1]) * R.uniform(.8, 1.0))
            for t, p, u, L in along(P, .30): k = max(1, round(L / 2)); q = (t / L * k) % 1; n = np.array([-u[1], u[0]]); n = n if np.dot(n, [CX - p[0], CZ - p[1]]) > 0 else -n; S.twinkle(p[0] + n[0] * .06, LEVEL[f] + 1.05 - .34 * 4 * q * (1 - q) + R.uniform(-.05, .05), p[1] + n[1] * .06, .062, 0xffcf86, 1)
            S.chunk = 'f%d' % f; L = sum(np.linalg.norm(np.diff(P, axis=0), axis=1)); k = max(1, round(L / 2))
            for t, p, u, _ in along(P, L / (k * 1.0001)):          # たるみの底に玉、つり目にリボン
                n = np.array([-u[1], u[0]]); n = n if np.dot(n, [CX - p[0], CZ - p[1]]) > 0 else -n; yb = LEVEL[f] + 1.05 - .34
                for j, (dx, c, s) in enumerate(((-.09, 0xc4141f, .055), (.08, 0xe9b656, .048), (0, 0xe6e8ec, .040))): S.inst('orns', p[0] + u[0] * dx + n[0] * .05, yb - .02 - .02 * j, p[1] + u[1] * dx + n[1] * .05, 0, s, tint=c)
                e = p + u * L / k / 2
                if t + L / k / 2 < L - .3: S.inst('bow', e[0] + n[0] * .08, LEVEL[f] + 1.03, e[1] + n[1] * .08, s=.24, tint=0x930e19, rot=rot_y(math.atan2(n[0], n[1])))
            for t, p, u, L in along(P, .55):                       # ふちから下がる、つらら型の電飾
                m = [3, 5, 2, 4][int(t / .55) % 4]
                for w in range(m): S.twinkle(p[0], LEVEL[f] - 1.0 - w * .2, p[1], .065, 0xfff0d8 if w % 2 else 0xffffff, 1.4)


def air(S, R):
    """天井からツリーへ広がる光のすじと、光のソリとトナカイ"""
    S.chunk = 'air'; S.mode = 'vx'
    for k in range(16):
        a = k * TAU / 16; A = np.array([CX + math.cos(a) * 1.4, ROOF + .3, CZ + math.sin(a) * 1.4]); B = np.array([CX + math.cos(a) * 15.9, 15.75, CZ + math.sin(a) * 15.9]); g = lambda t: A + (B - A) * t - np.array([0, 4 * t * (1 - t) * 1.0, 0])
        S.tube('std', [g(t) for t in np.linspace(0, 1, 13)], .006, 4, col=0x3a3f47, rough=.6)
        for i in range(47): p = g(i / 46); S.twinkle(p[0], p[1] - .02, p[2], .085, 0xffd08a if i % 7 else 0xfff3d8, 1)
        if k % 2 == 0:
            for t, s in ((.34, .16), (.58, .22), (.80, .15)): p = g(t); h = R.uniform(.35, .9); S.cyl('std', p[0], p[2], .003, p[1] - h, p[1], seg=4, cap=False, **STEEL); S.inst('orn' if t != .58 else 'star', p[0], p[1] - h - (0 if t != .58 else s), p[2], R.uniform(0, 3), s, tint=[0xe9b656, 0xc4141f, 0xe6e8ec][int(t * 10) % 3] if t != .58 else 0xffffff)
    import re, os
    D = eval(re.search(r'const DEER_LINE = (\[\[.*?\]\]);', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'script.js')).read()).group(1))
    def line(pts, r=.022): S.mode = 'no'; S.tube('glow', pts, r, 5, col=(3.2, 2.0, .75)); S.mode = 'vx'
    for k in range(4):
        a = .75 + k * .23; x, z = CX + math.cos(a) * 11.2, CZ + math.sin(a) * 11.2; y = 12.4 + k * .42; c, n = math.cos(a + math.pi / 2), math.sin(a + math.pi / 2); P = [(x + u * c, y + v, z + u * n) for u, v in D]; line(P + P[:1])
        for p in P[::2]: S.twinkle(*p, .08, 0xffd9a0, .8)
        for q in (-.4, .3): S.cyl('std', x + q * c, z + q * n, .003, y + .2, 16.0, seg=4, cap=False, **STEEL)
    a = .42; x, z = CX + math.cos(a) * 11.2, CZ + math.sin(a) * 11.2; c, n = math.cos(a + math.pi / 2), math.sin(a + math.pi / 2); y = 11.7; P = [(x + u * c, y + v, z + u * n) for u, v in ((-1.0, 1.1), (-.95, .45), (-.6, .12), (.5, .12), (.8, .45), (.95, .85), (.62, .62), (-.3, .6), (-.62, 1.15))]; line(P + P[:1]); line([(x + u * c, y + v, z + u * n) for u, v in ((-1.1, -.05), (.7, -.05), (1.0, .08), (1.1, .3))])
    for q in (-.7, .5): S.cyl('std', x + q * c, z + q * n, .003, y + .6, 16.0, seg=4, cap=False, **STEEL)
    for p in P: S.twinkle(*p, .08, 0xffd9a0, .8)


def build(S):
    protos(S); S.theme = 'xmas'; R = random.Random(77); stage(S, R); tree(S, R); ground(S, R); rails(S, R); air(S, R); flags(S)
    for x, r in WREATH:                # 店の看板のわきのリース（もみ・玉・リボン）
        S.chunk = 's%d' % (6 if x < 186 else 7 if x < 194 else 8 if x < 202 else 9)
        for u, v, M in [*wreath(R, r * .90, round(r * 95)), *wreath(R, r * 1.12, round(r * 110))]: S.inst(f'firs{R.randrange(2)}', x + u, 4.36 + v, 20.13, s=R.uniform(.7, .95) * (.72 + r), rot=M, tint=(1, 1, 1))
        for k in range(8): a = k * TAU / 8 + .4; S.inst('orns', x + math.cos(a) * r, 4.36 + math.sin(a) * r + .05, 20.19, s=.045 + .04 * r, tint=[0xc4141f, 0xe9b656, 0xe6e8ec][k % 3])
        for k in range(10): a = k * TAU / 10; S.twinkle(x + math.cos(a) * r * 1.05, 4.36 + math.sin(a) * r * 1.05, 20.24, .05, 0xffcf86, 1)
        S.inst('bow', x, 4.36 - r, 20.24, s=.34 + .3 * r, tint=0x9c101b)
    for f in range(3):                 # 植え込みの木の電飾
        for x, z in ([(170, 36), (170, 72), (210, 72)] if f == 0 else [(170, 36), (170, 72), (210, 72), (210, 36)]):
            for i in range(60): a = R.uniform(0, TAU); u = R.uniform(-.7, 1); r = .75 * math.sqrt(1 - u * u * .9); S.twinkle(x + math.cos(a) * r, LEVEL[f] + 1.75 + u * .8, z + math.sin(a) * r, .055, 0xffd08a, 1)
    S.theme = 'all'
