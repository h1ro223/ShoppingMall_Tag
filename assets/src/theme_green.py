# 噴水（共通）と「おしゃれモール」の飾り：大きな木・リング照明・鳥・布・垂れ幕・手すりの緑
# made by hiro/ヒロ
from lib import *
from arch import STEEL, DSTEEL, BRASS, LED, RV, plaza_hole, esc_open, picture, UVF
import random

RO, RI, HW = 6.2, 5.68, 0.46


def rail_paths(f, o=0.09):
    """手すりのある所だけの道（吹き抜けの内がわへ o だけ出した線）。[(x,z)…] の束"""
    pts, ed = plaza_hole(); n = len(pts); isr = [(e == 'r') or not esc_open(f, e[1]) for e in ed]
    st = next(i for i in range(n) if not isr[i - 1] and isr[i]); runs, cur = [], None
    for k in range(n + 1):
        i = (st + k) % n
        if k < n and isr[i]: cur = cur or [pts[i]]; cur.append(pts[(i + 1) % n])
        else:
            if cur: runs.append(cur)
            cur = None
    out = []
    for r in runs:
        P = np.array(r, float); Q = []
        for i in range(len(P)):
            v = np.zeros(2)
            for a, b in ((i - 1, i), (i, i + 1)):
                if a < 0 or b >= len(P): continue
                d = P[b] - P[a]; L = np.linalg.norm(d)
                if L < 1e-6: continue
                m = np.array([-d[1], d[0]]) / L; c = (P[a] + P[b]) / 2
                if not pip(*(c + m * .03), pts): m = -m
                v += m
            l = np.linalg.norm(v); Q.append(P[i] + (v / l * o if l > .1 else 0))
        out.append(np.array(Q))
    return out


def along(P, step):
    """道にそって等間隔の点と向き"""
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); L = d[-1]; n = max(1, int(L / step))
    for i in range(n):
        t = (i + .5) * L / n; j = min(len(P) - 2, int(np.searchsorted(d, t, 'right') - 1)); q = (t - d[j]) / max(1e-9, d[j + 1] - d[j]); u = P[j + 1] - P[j]; yield t, P[j] + u * q, u / (np.linalg.norm(u) or 1), L


def leaf_cluster(S, R, n, spread, size, cols, droop=.25, up=.5):
    """葉のかたまり：1枚は、まんなかで折れたしずく形"""
    P, N, I, C = [], [], [], []
    for k in range(n):
        a = R.uniform(0, TAU); el = R.uniform(-.35, 1) * up; q = spread * R.uniform(.25, 1); d = np.array([math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el)]); o = d * q
        f = d + np.array([R.uniform(-.5, .5), -droop + R.uniform(-.3, .3), R.uniform(-.5, .5)]); f /= np.linalg.norm(f); s = np.cross(f, [0, 1, 0]); s /= np.linalg.norm(s); u = np.cross(s, f); L = size * R.uniform(.7, 1.15); W = L * .24; b = len(P)
        cc = np.array(srgb(R.choice(cols))) * R.uniform(.75, 1.2)
        for t, w, h in ((0, 0, 0), (.38, 1, .10), (.38, 0, 0), (.38, -1, .10), (1, 0, -.12)): P.append(o + f * L * t + s * W * w + u * L * h); N.append(u + s * w * .35 + d * .5); C.append(cc * (.72 if t == 0 else 1.0 if w else .88))
        I += [[b, b + 2, b + 1], [b, b + 3, b + 2], [b + 1, b + 2, b + 4], [b + 2, b + 3, b + 4]]
    N = np.array(N); N /= np.linalg.norm(N, axis=1, keepdims=True); S.raw('cut', P, N, None, I, col=np.array(C), rough=.42)


def protos(S):
    R = random.Random(4); G = [0x86ad57, 0x96bb62, 0x74a04c, 0xabc977, 0x7fa655]
    for i in range(3):
        with S.new(f'lv{i}'): leaf_cluster(S, R, 34, .50, .19, G)
    with S.new('ivy'): leaf_cluster(S, R, 15, .11, .085, [0x5b8443, 0x7a9e58, 0x49703a], droop=.7, up=.9)
    with S.new('euca'): leaf_cluster(S, R, 13, .12, .085, [0x9db39a, 0x86a184, 0xb2c4ac], droop=.6, up=.9)
    with S.new('fl'):              # 小さな花（5枚の花びら）
        P, N, I, C = [], [], [], []
        for k in range(6):
            a = k / 6 * TAU; b = len(P); c, s = math.cos(a), math.sin(a)
            for r, w, h, m in ((0, 0, 0, .8), (.03, .016, .012, 1), (.052, 0, .008, 1), (.03, -.016, .012, 1)): P.append([c * r - s * w, h, s * r + c * w]); N.append([c * .3, 1, s * .3]); C.append([m, m, m])
            I += [[b, b + 2, b + 1], [b, b + 3, b + 2]]
        S.raw('cut', P, np.array(N) / 1.05, None, I, col=np.array(C, float), rough=.6); S.sphere('std', (0, .012, 0), .010, 7, 5, col=0xe2b84c, rough=.7)
    with S.new('bird'):            # 折り紙のような白い鳥（正面は +z）
        P = [(0, 0, .24), (0, .012, -.26), (.02, .05, .02), (.36, .15, -.06), (.05, .02, -.12), (-.02, .05, .02), (-.36, .15, -.06), (-.05, .02, -.12), (0, -.045, .02), (.055, .02, -.32), (-.055, .02, -.32)]
        F = [(2, 4, 3), (5, 6, 7), (0, 2, 8), (0, 8, 5), (0, 5, 2), (8, 2, 4), (8, 7, 5), (8, 4, 1), (8, 1, 7), (2, 5, 1), (4, 9, 1), (7, 1, 10)]; V, N, I = [], [], []
        for f in F:
            t = np.array([P[i] for i in f], float); g = np.cross(t[1] - t[0], t[2] - t[0]); g /= np.linalg.norm(g)
            if g[1] < 0 and 8 not in f: g = -g
            I.append([len(V), len(V) + 1, len(V) + 2]); V += list(t); N += [g] * 3
        S.raw('cut', V, N, None, I, col=0xffffff, rough=.55)


def fountain(S):
    """噴水：黒い御影石のふち（内側に光）、石の底、2段の台座、噴き出し口。水はゲーム側で動かす"""
    S.theme = 'all'; S.chunk = 'ctr'; S.mode = 'vx'; GR = dict(col=0x3a3c40, rough=.16)
    S.lathe('std', CX, CZ, [(RO - .05, 0), (RO - .05, .07)], seg=96, col=0x1c1d1f, rough=.6)
    S.lathe('std', CX, CZ, [(RO - .05, .07), (RO + .005, .075), (RO + .005, .385), (RO + .06, .39), (RO + .075, .405), (RO + .075, .445), (RO + .06, HW)], seg=112, sharp=40, **GR)
    S.ring_y('std', CX, CZ, RI, RO + .06, HW, 112, sub=2, **GR)
    S.lathe('std', CX, CZ, [(RI, HW), (RI - .012, HW - .012), (RI - .012, .02)], seg=96, col=0x4a4d52, rough=.3)
    S.mode = 'no'; S.ring_y('glow', CX, CZ, RO + .01, RO + .05, .387, 112, up=False, col=(2.6, 2.1, 1.5)); S.mode = 'vx'
    for i in range(20): a = (i + .5) / 20 * TAU; S.light('area', (CX + math.cos(a) * (RO + .05), .36, CZ + math.sin(a) * (RO + .05)), 4, LED, 1.7, size2=.05, ax=(-math.sin(a), 0, math.cos(a)))
    S.theme = 'green'
    S.ring_y('stone', CX, CZ, 1.95, RI, .022, 96, sub=6, col=0x9fc4cc, rough=1.0, s=.7)
    S.lathe('std', CX, CZ, [(1.95, .02), (1.95, .55)], seg=72, col=0xece7dd, rough=.45); S.lathe('std', CX, CZ, [(1.95, .55), (1.975, .555), (1.975, .615), (1.965, .625), (1.25, .625)], seg=72, **STEEL)
    S.lathe('std', CX, CZ, [(1.25, .62), (1.25, .95), (1.23, .98), (.98, .98), (.96, .95), (.96, .86)], seg=64, sharp=60, col=0xf3f0ea, rough=.4)
    for k in range(16):
        a = k / 16 * TAU; x, z = CX + math.cos(a) * 5.05, CZ + math.sin(a) * 5.05; S.lathe('std', x, z, [(.05, .05), (.05, .375), (.036, .385), (.036, .37), (0, .37)], seg=10, sharp=50, **STEEL)
        x, z = CX + math.cos(a) * 4.4, CZ + math.sin(a) * 4.4; S.lathe('std', x, z, [(.14, .024), (.14, .06), (.115, .066), (.115, .058)], seg=16, sharp=50, **STEEL); S.mode = 'no'; S.cyl('glow', x, z, .112, .05, .059, seg=16, col=(3.2, 3.6, 3.9)); S.mode = 'vx'
        S.light('point', (x, .16, z), 7, (.85, .95, 1), .06)
    for k in range(8): a = k / 8 * TAU + .2; S.cyl('std', CX + math.cos(a) * 1.58, CZ + math.sin(a) * 1.58, .045, .62, .65, seg=10, **DSTEEL)


def tree(S):
    """噴水のまんなかの大きな木：幹から枝を分けて、先に葉のかたまりをつける"""
    S.theme = 'green'; S.chunk = 'ctr'; S.mode = 'vx'; R = random.Random(8); np.random.seed(5); BK = dict(rough=.9); ends = []
    def limb(p, d, L, r, lv):
        n = 6; P = [np.array(p, float)]; d = np.array(d, float) / np.linalg.norm(d); rr = [r]
        for i in range(n):
            d = d + np.array([R.uniform(-.16, .16), R.uniform(-.05, .14), R.uniform(-.16, .16)]) * (1.0 if lv else .28); d /= np.linalg.norm(d); P.append(P[-1] + d * L / n); rr.append(r * (1 - .52 * (i + 1) / n))
        S.tube('std', P, rr, [16, 10, 7, 5][lv], col=[0x8a6c50, 0x83654a, 0x775b42, 0x6b5239][lv], **BK)
        if lv >= 2: ends.extend([(P[3], d), (P[4], d), (P[6], d)])
        if lv == 3: return
        m = [7, 5, 4][lv]
        for k in range(m):
            t = (.52 + .48 * (k + .6) / m) if lv == 0 else (.38 + .62 * (k + .7) / m); j = min(n - 1, int(t * n)); q = P[j] + (P[j + 1] - P[j]) * (t * n - j); a = k * 2.4 + R.uniform(-.3, .3) + lv; s = np.cross(d, [math.cos(a), .15, math.sin(a)]); s /= np.linalg.norm(s)
            e = d * R.uniform(.30, .5) + s * R.uniform(.8, 1.1); e[1] = max(e[1], .10) + .12; limb(q, e, L * R.uniform(.50, .66) * (1.0 if lv else .92), rr[j] * .62, lv + 1)
        if lv < 2: limb(P[-1], d + np.array([R.uniform(-.2, .2), .4, R.uniform(-.2, .2)]), L * .45, rr[-1], lv + 1)
    limb((CX, .84, CZ), (.03, 1, -.02), 5.6, .31, 0)
    S.lathe('std', CX, CZ, [(.62, .84), (.44, .95), (.34, 1.25), (.29, 1.6)], seg=16, col=0x86694e, **BK)
    k = 0
    for p, d in ends:
        for j in range(1 if k % 3 else 2):
            q = p + np.array([R.uniform(-.25, .25), R.uniform(-.1, .25), R.uniform(-.25, .25)]); S.inst(f'lv{R.randrange(3)}', *q, R.uniform(0, TAU), R.uniform(.85, 1.3), tint=np.array([1, 1, 1]) * R.uniform(.8, 1.15) * [R.uniform(.9, 1.15), 1, .95])
        k += 1
    print('tree leaves', k, flush=True)
    for i in range(230):
        p, d = R.choice(ends); S.twinkle(p[0] + R.uniform(-.35, .35), p[1] + R.uniform(-.3, .35), p[2] + R.uniform(-.35, .35), .07, 0xffe2ae, .6)
    S.inst('soil', CX, .86, CZ, 0, .965)
    for i in range(16): a = i / 16 * TAU + R.uniform(-.1, .1); q = .72 if i % 2 else .56; S.inst(['cala', 'alo', 'ant'][i % 3], CX + math.cos(a) * q, .87, CZ + math.sin(a) * q, R.uniform(0, TAU), R.uniform(.9, 1.25), tint=(1, 1, 1))
    for k in range(4):
        a = k * TAU / 4 + .4; x, z = CX + math.cos(a) * 1.6, CZ + math.sin(a) * 1.6; S.sphere('std', (x, .625 + .30, z), .30, 32, 20, col=0xe6e9ec, rough=.06, metal=1.0); S.cyl('std', x, z, .10, .625, .66, seg=16, **DSTEEL)


def ringlamp(S, y, r, tilt, ph, w=.19, h=.20):
    """かたむいた輪の照明：外は木、下とうち側が光る。細いワイヤーでつる"""
    S.mode = 'vx'; n = 112; path = [(CX + math.cos(i / n * TAU) * r, y + math.cos(i / n * TAU - ph) * tilt * r, CZ + math.sin(i / n * TAU) * r) for i in range(n)]
    S.sweep('oak', path, [(w, 0), (w, h), (-w, h), (-w, 0)], closed=True, prof_closed=False, sharp=20, col=0xf7eee2, rough=.45, s=.7)
    S.sweep('std', path, [(-w, 0), (-w + .03, 0), (-w + .03, .03), (w - .03, .03), (w - .03, 0), (w, 0)], closed=True, prof_closed=False, sharp=20, col=0xf6f4f0, rough=.5); S.mode = 'no'
    S.sweep('glow', path, [(-w + .03, .028), (w - .03, .028)], closed=True, prof_closed=False, col=(3.0, 2.7, 2.2)); S.mode = 'vx'
    for i in range(0, n, 7): p = path[i]; S.light('area', (p[0], p[1] - .03, p[2]), 26, (1, .90, .74), r * TAU / 16, size2=w * 1.6, ax=(-math.sin(i / n * TAU), 0, math.cos(i / n * TAU)))
    for k in range(8): p = path[int((k + .5) * n / 8)]; S.cyl('std', p[0], p[2], .006, p[1] + h, ROOF + .78, seg=5, cap=False, **STEEL)
    return path


def drops(S, R):
    """輪から下がるガラスの玉（長さをずらした雨のような飾り）"""
    for i in range(96):
        a = i * 2.39996; r = math.sqrt((i + .5) / 96) * 2.9; x, z = CX + math.cos(a) * r, CZ + math.sin(a) * r; y = 14.6 - 2.2 * math.cos(r / 2.9 * 1.4) + R.uniform(-.55, .55)
        S.mode = 'vx'; S.cyl('std', x, z, .0035, y + .05, ROOF + 1.2, seg=4, cap=False, **STEEL); S.sphere('std', (x, y, z), .052, 10, 7, col=0xf7f5ef, rough=.08)
        S.mode = 'no'; S.cyl('glow', x, z, .018, y - .056, y - .05, seg=6, bot=True, col=(3.2, 2.9, 2.3)); S.mode = 'vx'


def sails(S):
    """天窓の下にゆるく張った白い布"""
    S.mode = 'vx'
    for k in range(8):
        a = k * TAU / 8 + .2; c, s = math.cos(a), math.sin(a); m, w = 16, 5; P, N, U, I = [], [], [], []
        for i in range(m + 1):
            t = i / m; r = 1.7 + (15.3 - 1.7) * t; y = ROOF - .05 - math.sin(t * math.pi) * 1.25; hw = .16 + .55 * t
            for j in range(w + 1): q = (j / w * 2 - 1); P.append([CX + c * r - s * hw * q, y - .16 * (1 - q * q) * hw, CZ + s * r + c * hw * q]); N.append([0, 1, 0]); U.append([r, hw * q])
        for i in range(m):
            for j in range(w): v = i * (w + 1) + j; I += [[v, v + 1, v + w + 2], [v, v + w + 2, v + w + 1]]
        P = np.array(P); g = np.zeros_like(P)
        for f in I: q = np.cross(P[f[1]] - P[f[0]], P[f[2]] - P[f[0]]); g[f] += q
        g /= np.linalg.norm(g, axis=1, keepdims=True); g = g if g[0][1] > 0 else -g      # 上から受けた光が布を通りぬける見た目
        S.raw('cut', P, g, None, I, col=0xe4e0d8, rough=.95)
        for t in (0, m):
            p = (P[t * (w + 1)] + P[t * (w + 1) + w]) / 2; S.tube('std', [P[t * (w + 1)], P[t * (w + 1) + w]], .012, 6, **STEEL); S.cyl('std', p[0], p[2], .005, p[1], ROOF + .8, seg=5, cap=False, **STEEL)


def quad(f, p): return 'f%dg%d' % (f, (p[0] > CX) + 2 * (p[1] > CZ))      # 遠くの分だけ減らせるように4つに分ける


WREATH = [(166.4, .46), (179.6, .46), (187.0, .36), (193.0, .36), (194.72, .30), (201.28, .30), (202.75, .36), (209.2, .36)]      # 店の看板のわき（x, 半径）


def wreath(R, r, n):
    """リースの輪にそった置き方：(位置x, 位置y, 前へ, 向き)。向きは z が輪にそう"""
    for i in range(n):
        a = i / n * TAU; t = np.array([-math.sin(a), math.cos(a), 0]) + np.array([math.cos(a), math.sin(a), 0]) * R.uniform(-.55, .55) + [0, 0, R.uniform(-.05, .35)]; t /= np.linalg.norm(t); Y = np.array([0, 0, 1.]); X = np.cross(Y, t); X /= np.linalg.norm(X); Y = np.cross(t, X)
        yield math.cos(a) * r, math.sin(a) * r, np.stack([X, Y, t], 1)


def flags(S):
    """柱と柱のあいだの垂れ幕（両面）"""
    for f in range(3):
        for k in range(8):
            a = k * TAU / 8; c, s = math.cos(a), math.sin(a); x, z = CX + c * 17.4, CZ + s * 17.4; y = ceil_y(f); S.mode = 'vx'; S.chunk = 'f%d' % f; tx, tz = -s, c; w, h = .95, 2.2
            if k % 2 == 0: continue                                                         # 正面の見通し・案内看板・エレベーターの所はあける
            for yy, r in ((y - .55, .014), (y - .55 - h, .011)): S.tube('std', [(x - tx * (w / 2 + .05), yy, z - tz * (w / 2 + .05)), (x + tx * (w / 2 + .05), yy, z + tz * (w / 2 + .05))], r, 7, **BRASS)
            for q in (-.36, .36): S.cyl('std', x + tx * q, z + tz * q, .004, y - .55, y, seg=5, cap=False, **STEEL)
            for sg in (1, -1): n = (c * sg, 0, s * sg); picture(S, 'poster', UVF[k], (x + n[0] * .004, y - .56 - h / 2, z + n[2] * .004), n, w, h - .02, rough=.85)


def build(S):
    protos(S); fountain(S); S.theme = 'green'; tree(S); R = random.Random(21); S.chunk = 'air'
    ringlamp(S, 14.7, 7.6, .07, .6); ringlamp(S, 13.6, 5.5, .10, 2.6); drops(S, R); sails(S)
    for i in range(46):                 # 鳥の群れ：らせんに舞い上がる
        t = i / 46; a = t * TAU * 1.9 + R.uniform(-.16, .16); r = 12.6 - 3.4 * t + R.uniform(-.9, .9); y = 7.6 + 7.0 * t + R.uniform(-.5, .5); x, z = CX + math.cos(a) * r, CZ + math.sin(a) * r
        rot = rot_y(-a + R.uniform(-.25, .25)) @ rot_ax('x', -.22) @ rot_ax('z', R.uniform(-.25, .25) - .18); S.inst('bird', x, y, z, s=R.uniform(.85, 1.35), rot=rot); S.mode = 'vx'; S.cyl('std', x, z, .003, y + .05, ROOF + 1.6, seg=4, cap=False, **STEEL)
    flags(S)
    for x, r in WREATH:                 # 店の看板のわきのリース（葉と小花）
        S.chunk = 's%d' % (6 if x < 186 else 7 if x < 194 else 8 if x < 202 else 9)
        for k, (u, v, M) in enumerate([*wreath(R, r * .92, round(r * 60)), *wreath(R, r * 1.10, round(r * 60))]): S.inst('ivy' if k % 3 else 'euca', x + u, 4.36 + v, 20.13, s=R.uniform(1.0, 1.35) * (.75 + r), rot=np.stack([M[:, 0], -M[:, 2], M[:, 1]], 1), tint=(1, 1, 1))
        for k in range(7): a = k * 2.4 + 1; S.inst('fl', x + math.cos(a) * r, 4.36 + math.sin(a) * r, 20.21, s=2.2, tint=[0xfffaf0, 0xf6d9d2, 0xfff3d8][k % 3], rot=rot_ax('x', math.pi / 2))
    for f in (1, 2):                    # 手すりの緑：ゆるくたるませた葉と小花
        S.chunk = 'f%d' % f
        for P in rail_paths(f, .075):
            for t, p, u, L in along(P, .105):
                S.chunk = quad(f, p); q = (t / L * max(1, round(L / 2))) % 1; y = LEVEL[f] + 1.06 - .30 * 4 * q * (1 - q); S.inst('ivy' if R.random() < .55 else 'euca', p[0], y + R.uniform(-.02, .02), p[1], R.uniform(0, TAU), R.uniform(.85, 1.2), tint=(1, 1, 1))
                if R.random() < .20: S.inst('fl', p[0], y + .05, p[1], R.uniform(0, TAU), R.uniform(.9, 1.4), tint=R.choice([0xfffaf0, 0xf6d9d2, 0xfff3d8]), rot=rot_y(R.uniform(0, TAU)) @ rot_ax('x', 1.0))
