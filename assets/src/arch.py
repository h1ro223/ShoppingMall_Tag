# 建物：床・天井・吹き抜けのふち・手すり・柱・壁・天窓・エスカレーター・エレベーター
from lib import *

RV = 16.0
ESC_HW, ESC_LEN, ESC_FLAT = 1.7, 14.0, 1.5
P1 = dict(id='P1', sx=180, sz=47, uz=1)
P2 = dict(id='P2', sx=200, sz=61, uz=-1)
BR = [(180, 47, 'N', 'P1', 0), (180, 61, 'S', 'P1', 14), (200, 61, 'S', 'P2', 0), (200, 47, 'N', 'P2', 14)]
WHITE, WARM = 0xf4f2ee, 0xefe9df
STEEL = dict(col=0xc9ccd0, rough=0.28, metal=1.0)
DSTEEL = dict(col=0x5a5d62, rough=0.4, metal=1.0)
BRASS = dict(col=0xc9a26a, rough=0.3, metal=1.0)
COLS = [(CX + math.cos(math.radians(22.5 + 45 * k)) * 16.7, CZ + math.sin(math.radians(22.5 + 45 * k)) * 16.7) for k in range(8)]
SCOLS = [(175, 79.5), (175, 84.5), (205, 79.5), (205, 84.5)]
EVS = [(172, 54, -1), (208, 54, 1)]
LED = (1.0, 0.83, 0.62)


def plaza_hole():
    """吹き抜けの穴（script.js の plazaHole と同じ形）。辺の種類つき"""
    pts, ed = [], []; N = 160; prev = None
    zc = lambda x, sd: CZ + (-1 if sd == 'N' else 1) * math.sqrt(max(0, RV * RV - (x - CX) ** 2))
    for i in range(N):
        a = i / N * TAU; x, z = CX + math.cos(a) * RV, CZ + math.sin(a) * RV
        b = next((b for b in BR if b[0] - ESC_HW <= x <= b[0] + ESC_HW and ((z < CZ) if b[2] == 'N' else (z > CZ))), None)
        if b:
            if prev is not b:
                x1, x2, sd = b[0] - ESC_HW, b[0] + ESC_HW, b[2]
                q = [(x1, zc(x1, sd)), (x1, b[1]), (x2, b[1]), (x2, zc(x2, sd))]
                if sd == 'S': q = q[::-1]
                pts += q; ed += ['r', (b[3], b[4]), 'r', 'r']
            prev = b; continue
        prev = None; pts.append((x, z)); ed.append('r')
    return pts, ed


def esc_open(f, end): return f <= 1 if end == 0 else f >= 1


# 2F・3F は、西の通路の吹き抜け（x=166 まで、z=23.5〜28.5。script.js の VOID_RECTS）が広場の範囲に入りこむので、その分を切り欠く
UPPER = [(160, 20), (214, 20), (214, 88), (166, 88), (166, 32), (160, 32), (160, 28.5), (166, 28.5), (166, 23.5), (160, 23.5)]


def floors(S):
    S.chunk = 'f0'; S.mode = 'lm'
    F0 = ('floor0', 160, 0, 54, 88)
    # ---- 1F ----
    S.share = F0; S.dens = 1.9
    T = dict(rough=1.0, s=1 / 2.4)
    y = 0.0
    out = [(160, 20), (214, 20), (214, 88), (166, 88), (166, 32), (160, 32)]
    S.poly('tile', out, [circle(CX, CZ, 23.9, 128)], y, col=0xffffff, **T)
    S.ring_y('stone', CX, CZ, 23.2, 23.9, y, 128, polar=True, col=0x8f8172, **T)
    S.ring_y('tile', CX, CZ, 16.9, 23.2, y, 128, col=0xffffff, **T)
    S.ring_y('stone', CX, CZ, 16.05, 16.9, y, 128, polar=True, col=0x6f6459, **T)
    S.ring_y('tile', CX, CZ, 12.78, 16.05, y, 128, polar=True, sub=2, reps=36, col=0xfffaf2, **T)
    S.ring_y('std', CX, CZ, 12.7, 12.78, y, 128, col=0xb08d58, rough=0.25, metal=1.0)
    S.ring_y('stone', CX, CZ, 11.38, 12.7, y, 128, polar=True, col=0xb7a48c, **T)
    S.ring_y('std', CX, CZ, 11.3, 11.38, y, 128, col=0xb08d58, rough=0.25, metal=1.0)
    S.ring_y('tile', CX, CZ, 7.0, 11.3, y, 96, polar=True, sub=2, reps=24, col=0xfffaf2, **T)
    S.ring_y('stone', CX, CZ, 5.9, 7.0, y, 96, polar=True, col=0x6f6459, **T)
    # ---- 2F・3F ----
    hole, _ = plaza_hole()
    for f in (1, 2):
        S.chunk = 'f%d' % f; y = LEVEL[f]; S.dens = 0.95; S.share = ('floor%d' % f, 160, 20, 54, 68)
        evh = [rect(x - 1.6, z - 1.6, x + 1.6, z + 1.6) for x, z, _ in EVS]
        ring = circle(CX, CZ, 17.35, 160)
        S.poly('stone', ring, [hole] + [], y, col=0x7a6d60, **T) if False else None
        S.poly('tile', UPPER, [hole] + evh, y, col=0xffffff, **T)
    S.share = None


def lanes(S):
    """テーマごとの床の帯：通路のまんなかの長いじゅうたん（グリーンは木の道）と、店の前のふち（位置は script.js の themeFloors と同じ）"""
    TH = dict(green=(0xf0dcc0, 0xe8d6ba, 0x7fa487, 0xc9ab84, 0x7fa487), xmas=(0x8a121c, 0x86121c, 0xe2b34a, 0xa88a5a, 0x8f1c26)); S.mode = 'lm'
    for f in range(3):
        S.chunk = 'f%d' % f; y = LEVEL[f]; S.share = ('floor0', 160, 0, 54, 88) if f == 0 else ('floor%d' % f, 160, 20, 54, 68); S.dens = 1
        S.theme = 'all'
        for a in (*(((160, 20.02, 160.5, 32),) if f == 0 else ((160, 20.02, 160.5, 23.4), (160, 28.6, 160.5, 32))), (213.5, 20.02, 214, 32), (166, 76, 166.5, 87.98), (213.5, 76, 214, 87.98)): S.rect_y('band', *a, y + .003, s=1 / 2.4, col=0x8f8172, rough=1.0)
        for th, (c0, c1, tr, bd, ar) in TH.items():
            S.theme = th; g = th == 'xmas'; m = 'carp' if g else 'lane'; K = dict(s=1 / 2.4, rough=1.0 if g else .9); T = dict(col=tr, rough=.35 if g else .5, metal=.8 if g else 0)
            for z0, z1, x0 in (((24.1, 27.9, 160), (80.1, 83.9, 166)) if f == 0 else ((21.25, 22.85, 160), (29.15, 30.75, 160), (77.25, 78.85, 166), (85.15, 86.75, 166))):
                S.rect_y(m, x0, z0, 214, z1, y + .006, col=c0 if f == 0 else c1, **K)
                for z in (z0 + .16, z1 - .29): S.rect_y('trim', x0, z, 214, z + .13, y + .008, **T)
            for z, x0 in ((20.45, 160), (87.05, 166)): S.rect_y('band', x0, z, 214, z + .5, y + .005, s=1 / 2.4, col=bd, rough=1.0); S.rect_y('trim', x0, z + .17, 214, z + .33, y + .008, col=ar, rough=.4)
    S.share = None; S.theme = 'all'


def ceilings(S):
    S.mode = 'lm'
    out = [(160, 20), (214, 20), (214, 88), (166, 88), (166, 32), (160, 32)]
    hole, _ = plaza_hole()
    K = dict(col=WHITE, rough=0.9)
    for f in (0, 1, 2):
        S.chunk = 'c%d' % f; y = ceil_y(f); S.dens = 0.85; S.mode = 'lm'
        S.share = ('ceil%d' % f, 160, 20, 54, 68)
        cr0, cr1 = 19.0, 20.3                       # 光の溝（折り上げ天井）
        evh = [rect(x - 1.6, z - 1.6, x + 1.6, z + 1.6) for x, z, _ in EVS]
        slots = []
        if f < 2:
            slots = [rect(160.05, zz - 0.09, 213.9, zz + 0.09) for zz in (22.9, 29.1)] + [rect(166.1, zz - 0.09, 213.9, zz + 0.09) for zz in (79.0, 85.0)]
            inner = hole
        else:
            inner = circle(CX, CZ, 18.0, 128)
            slots = [rect(160.05, 22.5, 213.95, 29.5), rect(166.05, 78.5, 213.95, 85.5)]
            cr0, cr1 = 19.3, 20.3
        S.poly('std', UPPER if f < 2 else out, [circle(CX, CZ, cr1, 128)] + [s for s in slots if s[0][1] != 0], y, False, **K)
        disc = circle(CX, CZ, cr0, 128); hw = 1.63; da = math.asin(hw / cr0); arcs = [(0, TAU)]
        if f < 2:                                   # エレベーターの穴は円のふちにかかるので、ふちごと切り欠く
            arcs = [(da, math.pi - da), (math.pi + da, TAU - da)]; disc = []
            for (a0, a1), s in zip(arcs, (-1, 1)):
                disc += [(CX + math.cos(a0 + (a1 - a0) * i / 60) * cr0, CZ + math.sin(a0 + (a1 - a0) * i / 60) * cr0) for i in range(61)]; e = CX + s * (18 - 1.6); disc += [(e, CZ - s * hw), (e, CZ + s * hw)]
        S.poly('std', disc, [inner], y, False, **K)
        S.share = ('cove%d' % f, 169, 33, 42, 42); S.dens = 0.4
        for a0, a1 in arcs: S.ring_y('std', CX, CZ, cr0 - 0.12, cr1 + 0.12, y + 0.24, 64 if f < 2 else 128, up=False, a0=a0, a1=a1, **K)
        if f < 2:
            for s in (-1, 1): S.rect_y('std', *sorted((CX + s * 19.6, CX + s * 20.5))[:1], CZ - 1.75, sorted((CX + s * 19.6, CX + s * 20.5))[1], CZ + 1.75, y + 0.243, up=False, **K)
        S.share = None; S.mode = 'vx'
        # 溝の立ち上がりと、かくれた間接照明
        for r, sd in ((cr0, 1), (cr1, -1)):
            if r == cr0 and f < 2:
                for a0, a1 in arcs: S.sweep('std', [(CX + math.cos(a0 + (a1 - a0) * i / 60) * r, y, CZ + math.sin(a0 + (a1 - a0) * i / 60) * r) for i in range(61)], [(0, 0), (0, 0.24)], prof_closed=False, col=WHITE, rough=0.9, side=1)
            else: S.sweep('std', [(x, y, z) for x, z in circle(CX, CZ, r, 128)], [(0, 0), (0, 0.24)], closed=True, prof_closed=False, col=WHITE, rough=0.9, side=1)
        S.mode = 'no'
        S.ring_y('glow', CX, CZ, cr1 - 0.10, cr1 - 0.02, y + 0.03, 128, up=True, col=mul(LED, 2.6))
        n = 64
        for i in range(n):
            a = (i + .5) / n * TAU
            S.light('area', (CX + math.cos(a) * (cr1 - 0.08), y + 0.05, CZ + math.sin(a) * (cr1 - 0.08)), 9.0, LED, 0.9, dir=(-math.cos(a) * 0.5, 1, -math.sin(a) * 0.5), size2=0.05)
        # 線の照明（通路の天井）
        if f < 2:
            for (xa, xb, zz) in ((160.05, 213.9, 22.9), (160.05, 213.9, 29.1), (166.1, 213.9, 79.0), (166.1, 213.9, 85.0)):
                S.mode = 'vx'
                S.box('std', xa, y, zz - 0.115, xb, y + 0.1, zz - 0.09, col=WHITE, rough=0.8, skip='tnwe'); S.box('std', xa, y, zz + 0.09, xb, y + 0.1, zz + 0.115, col=WHITE, rough=0.8, skip='tswe')
                S.box('std', xa, y - 0.012, zz - 0.125, xb, y, zz - 0.09, col=0xdedbd5, rough=0.5, skip='t'); S.box('std', xa, y - 0.012, zz + 0.09, xb, y, zz + 0.125, col=0xdedbd5, rough=0.5, skip='t')
                S.mode = 'no'
                S.rect_y('glow', xa, zz - 0.09, xb, zz + 0.09, y + 0.055, up=False, col=(2.1, 1.9, 1.65))
                m = int((xb - xa) / 1.8)
                for i in range(m): S.light('area', (xa + (i + .5) * (xb - xa) / m, y - 0.02, zz), 26, (1, .9, .78), 1.7, size2=0.16)
        # 木のルーバー（通路のまんなか）
        S.mode = 'vx'
        if f < 2:
            for (xa, xb, zc) in ((166.5, 213.9, 26), (166.1, 213.9, 82)):
                for i in range(9):
                    z = zc + (i - 4) * 0.24
                    for k in range(12):
                        a = xa + (xb - xa) * k / 12; b = xa + (xb - xa) * (k + 1) / 12
                        S.box('oak', a, y - 0.2, z - 0.03, b, y - 0.03, z + 0.03, col=0xf7eee2, rough=0.5, grain='x', s=0.8, skip='we' if 0 < k < 11 else '')
                for k in range(10):
                    x = xa + (k + .5) * (xb - xa) / 10
                    S.box('std', x - 0.02, y - 0.03, zc - 1.05, x + 0.02, y, zc + 1.05, col=0x2a2a2a, rough=0.6, skip='t')
        # 円にそったルーバー（吹き抜けのふち）
        if f < 2:
            n = 300
            for i in range(n):
                a = i / n * TAU; c, s = math.cos(a), math.sin(a); r0, r1 = 16.75, 18.45
                x, z = CX + c * (r0 + r1) / 2, CZ + s * (r0 + r1) / 2
                if any(abs(x - e[0]) < 2.6 and abs(z - e[1]) < 2.6 for e in EVS) or any(abs(x - b[0]) < 2.0 and (z < CZ) == (b[2] == 'N') for b in BR): continue
                if any(math.hypot(q[0] - (x + c * h), q[1] - (z + s * h)) < 0.72 for q in COLS for h in np.linspace(-(r1 - r0) / 2, (r1 - r0) / 2, 9)): continue      # 柱の上の輪に食いこまないように
                S.obox('oak', (x, y - 0.085, z), ((r1 - r0) / 2, 0.075, 0.022), rot=rot_y(-a), col=0xf7eee2, rough=0.5, s=0.8, grain='x', skip='t')
        # ダウンライト
        def dl(x, z, pw=60, sp=1.9, r=0.085):
            S.mode = 'vx'
            S.lathe('std', x, z, [(r + 0.03, y), (r + 0.026, y - 0.009), (r, y - 0.009), (r - 0.012, y - 0.001)], seg=14, col=0xf7f7f5, rough=0.4)
            S.mode = 'no'
            S.ring_y('glow', x, z, 0, r - 0.01, y - 0.002, 14, up=False, col=(4.2, 3.5, 2.7))
            S.light('spot', (x, y - 0.03, z), pw, (1, .86, .69), 0.07, sp)
        ph = 1.0 if f < 2 else 1.7
        for x in np.arange(161.2, 214, 2.4):
            for z in (21.4, 24.2, 27.8, 30.6):
                if f == 2 and 22.3 < z < 29.7: continue
                if f < 2 and x < 166.4 and 23 < z < 29: continue      # 西の吹き抜けの上
                dl(x, z, 55 * ph)
        for x in np.arange(167.4, 213.5, 2.4):
            for z in (77.4, 80.4, 83.6, 86.6):
                if f == 2 and 78.3 < z < 85.7: continue
                dl(x, z, 55 * ph)
        for k in range(44):
            a = (k + .5) / 44 * TAU; dl(CX + math.cos(a) * 21.4, CZ + math.sin(a) * 21.4, 60 * ph)
        for sx in (-1, 1):
            for sz in (-1, 1):
                for u, v in ((21.6, 19.6), (19.0, 20.4), (22.6, 17.2)): dl(CX + sx * u, CZ + sz * v, 60 * ph)
        # 天井の設備：感知器・スプリンクラー・空調の吹き出し口・スピーカー
        S.mode = 'vx'
        for i, x in enumerate(np.arange(162.5, 213.5, 4.8)):
            for z in (21.9, 30.1, 77.9, 86.1):
                if z > 70 and x < 167: continue
                k = (i + int(z)) % 3
                if k == 0: S.lathe('std', x, z, [(0.06, y), (0.058, y - 0.02), (0.035, y - 0.045), (0, y - 0.048)], seg=14, col=0xf2f1ec, rough=0.5)
                elif k == 1:
                    S.lathe('std', x, z, [(0.04, y), (0.036, y - 0.012), (0.012, y - 0.014), (0.010, y - 0.045), (0.022, y - 0.048), (0, y - 0.05)], seg=10, **STEEL)
                else:
                    S.lathe('std', x, z, [(0.11, y), (0.108, y - 0.012), (0.095, y - 0.016), (0, y - 0.016)], seg=18, col=0xe8e6e0, rough=0.8)
                S.box('std', x + 1.0, y - 0.01, z - 0.05, x + 2.2, y, z + 0.05, col=0xe9e7e1, rough=0.5, skip='t')
                for q in (-0.022, 0.0, 0.022): S.box('std', x + 1.03, y - 0.018, z + q - 0.006, x + 2.17, y - 0.0105, z + q + 0.006, col=0x1c1c1c, rough=0.9, skip='t')


def void_edge(S):
    """吹き抜けのふち：白い曲面＋光の溝＋木の帯、ガラスの手すり"""
    hole, ed = plaza_hole()
    n = len(hole)
    path0 = [(p[0], p[1]) for p in hole]
    ar = sum(path0[i][0] * path0[(i + 1) % n][1] - path0[(i + 1) % n][0] * path0[i][1] for i in range(n))
    side = 1 if ar > 0 else -1                       # 横が＋＝穴の中の向きにそろえる
    for f in (1, 2):
        S.chunk = 'f%d' % f; y = LEVEL[f]; S.mode = 'vx'
        path = [(p[0], y, p[1]) for p in path0]
        sw = dict(closed=True, prof_closed=False, side=side)
        def inside(prof): return prof
        # 上の白い立ち上がり → くぼみ（影のすじ） → 木の帯 → 丸いすそ
        S.mode = 'lm'; S.dens = 1.2; S.sweep('std', path, [(-0.12, 0.0), (-0.12, 0.10), (-0.10, 0.12), (0.035, 0.12), (0.05, 0.105), (0.05, -0.36), (0.035, -0.375), (-0.02, -0.375)][::-1], col=0xf6f4f0, rough=0.42, sharp=50, **sw)
        S.mode = 'no'; S.sweep('glow', path, [(-0.02, -0.43), (-0.02, -0.375)], col=(2.5, 2.2, 1.75), **sw); S.mode = 'lm'
        S.sweep('oak', path, [(-0.02, -0.43), (0.06, -0.43), (0.075, -0.445), (0.075, -0.86), (0.06, -0.90), (0.03, -0.92)][::-1], col=0xf7eee2, rough=0.45, s=0.7, sharp=60, **sw)
        S.mode = 'vx'; S.dens = 1.0; S.sweep('std', path, [(-0.30, -0.92), (0.03, -0.92)], col=0xf0eee9, rough=0.7, **sw)
        S.sweep('std', path, [(-0.42, -0.90), (-0.42, -0.50)], col=0xf0eee9, rough=0.8, **sw)
        S.sweep('std', path, [(-0.30, -0.86), (-0.30, -0.92)], col=0xf0eee9, rough=0.7, **sw)
        S.mode = 'no'
        S.sweep('glow', path, [(-0.42, -0.88), (-0.30, -0.88)], col=(3.6, 3.0, 2.2), **sw)
        for i in range(0, n, 2):
            a, b = path0[i], path0[(i + 1) % n]; mx, mz = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2; d = math.hypot(mx - CX, mz - CZ)
            if d > 15: S.light('area', (CX + (mx - CX) / d * 16.36, y - 0.93, CZ + (mz - CZ) / d * 16.36), 11, LED, 1.2, size2=0.1)
        # 手すり
        rail_runs(S, path0, ed, f, y, side)


def rail_runs(S, pts, ed, f, y, side):
    n = len(pts)
    isr = [(e == 'r') or not esc_open(f, e[1]) for e in ed]
    st = next(i for i in range(n) if not isr[i - 1] and isr[i])
    runs, cur = [], None
    for k in range(n + 1):
        i = (st + k) % n
        if k < n and isr[i]:
            if cur is None: cur = [pts[i]]
            cur.append(pts[(i + 1) % n])
        else:
            if cur: runs.append(cur)
            cur = None
    for r in runs:
        P = [(p[0], y, p[1]) for p in r]
        off = -0.035
        S.mode = 'vx'
        # 足元の金物・ガラスの上の細い金物・丸い手すり
        S.sweep('std', P, [(off - 0.045, 0.12), (off - 0.045, 0.185), (off - 0.04, 0.19), (off + 0.04, 0.19), (off + 0.045, 0.185), (off + 0.045, 0.12)][::-1], prof_closed=False, side=side, sharp=20, **STEEL)
        ci = [(math.cos(a) * 0.026 + off, 1.12 + math.sin(a) * 0.026) for a in np.linspace(0, TAU, 9)[:-1]]
        S.sweep('std', P, ci, side=side, sharp=60, caps=True, **STEEL)
        # ガラス：1.25m ごとに区切り、すき間をあける
        d = np.concatenate([[0], np.cumsum([math.hypot(P[i + 1][0] - P[i][0], P[i + 1][2] - P[i][2]) for i in range(len(P) - 1)])])
        L = d[-1]; m = max(1, round(L / 1.25))
        def at(t):
            j = min(len(d) - 2, max(0, int(np.searchsorted(d, t, 'right') - 1))); q = (t - d[j]) / max(1e-9, d[j + 1] - d[j])
            a, b = np.array(P[j]), np.array(P[j + 1]); u = (b - a) / np.linalg.norm(b - a)
            return a + (b - a) * q + np.array([-u[2], 0, u[0]]) * side * off, u
        for i in range(m):
            a, u = at(L * i / m + 0.008); b, v = at(L * (i + 1) / m - 0.008)
            nn = np.array([-u[2], 0, u[0]])
            S.mode = 'no'
            up = lambda p, h: p + np.array([0, h, 0])
            S.quad('glass', [up(a, 0.15), up(b, 0.15), up(b, 1.05), up(a, 1.05)], nn, col=0xffffff)
            t = nn * 0.006
            S.mode = 'vx'
            S.quad('std', [up(a - t, 1.05), up(b - t, 1.05), up(b + t, 1.05), up(a + t, 1.05)], (0, 1, 0), col=0x9fc7b8, rough=0.15)
            for q, w in ((a, -u), (b, v)): S.quad('std', [up(q - t, 0.19), up(q + t, 0.19), up(q + t, 1.05), up(q - t, 1.05)], w, col=0x8fbcae, rough=0.15)
            for h in ((0.22, 0.78) if m > 1 else (0.5,)):
                c = up(a + (b - a) * h, 0)
                S.box('std', c[0] - 0.012, y + 1.045, c[2] - 0.012, c[0] + 0.012, y + 1.10, c[2] + 0.012, skip='tb', **STEEL)
                S.box('std', c[0] - 0.022, y + 1.035, c[2] - 0.022, c[0] + 0.022, y + 1.052, c[2] + 0.022, bv=0.004, **STEEL)


def columns(S):
    for i, (x, z) in enumerate(COLS + SCOLS):
        S.chunk = 'hall'; S.mode = 'vx'
        for f in range(3):
            y, yc = LEVEL[f], ceil_y(f)
            big = i < 8
            top = yc if (not big or True) else yc
            r = 0.45
            # 足元のステンレス → 石の腰まわり → 金の細い帯 → 白い柱
            S.lathe('std', x, z, [(r + 0.012, y), (r + 0.012, y + 0.14), (r + 0.004, y + 0.146)], seg=32, **STEEL)
            ys = [y + 0.146, y + 0.5, y + 1.0, y + 1.6, y + 2.2, y + 2.6]
            S.mode = 'lm'; S.dens = 1.3; S.lathe('stone', x, z, [(r, q) for q in ys], seg=32, uvrep=(2, 1.7), col=0xe9dfd0, rough=1.0); S.mode = 'vx'
            for h in (y + 1.36,): S.lathe('std', x, z, [(r + 0.0015, h), (r + 0.0015, h + 0.006)], seg=32, col=0x4a4238, rough=0.7)
            S.lathe('std', x, z, [(r + 0.006, y + 2.6), (r + 0.006, y + 2.64), (r - 0.02, y + 2.64)], seg=32, **BRASS)
            if big:                             # 階数の表示（吹き抜けの側と通路の側）
                from art import ART
                dx, dz = (CX - x) / 16.7, (CZ - z) / 16.7
                for sg in (1, -1):
                    a0 = math.atan2(dz * sg, dx * sg); u0, v0, u1, v1 = ART['col%d' % (f + 1)]; m = 8; P, N, U, I = [], [], [], []
                    for i in range(m + 1):
                        t = i / m; a = a0 + (0.5 - t) * 0.62 / r; c, s_ = math.cos(a), math.sin(a)
                        for h, v in ((2.72, v0), (3.42, v1)): P.append([x + c * (r - 0.0165), y + h, z + s_ * (r - 0.0165)]); N.append([c, 0, s_]); U.append([u0 + (u1 - u0) * t, v])
                        if i: b = i * 2; I += [[b - 2, b - 1, b + 1], [b - 2, b + 1, b]]
                    g = np.cross(np.array(P[I[0][1]]) - P[I[0][0]], np.array(P[I[0][2]]) - P[I[0][0]])
                    if np.dot(g, N[0]) < 0: I = [[q[0], q[2], q[1]] for q in I]
                    S.raw('art', P, N, U, I, rough=0.55)
            n = 7; hs = np.linspace(y + 2.64, top + (0.92 if big and f < 2 else 0), n)
            S.mode = 'lm'; S.lathe('std', x, z, [(r - 0.02, q) for q in hs], seg=32, col=0xf5f3ef, rough=0.55)
            if big and f < 2: S.lathe('std', x, z, [(r - 0.02, top), (r - 0.02, LEVEL[f + 1])], seg=32, col=0xf5f3ef, rough=0.55)
            S.mode = 'vx'; S.dens = 1.0
            # 柱の上の光の輪
            S.lathe('std', x, z, [(0.62, top), (0.62, top - 0.07), (0.60, top - 0.085), (0.56, top - 0.085), (0.56, top - 0.03), (0.43, top - 0.03)], seg=32, col=0xf5f3ef, rough=0.5)
            S.mode = 'no'
            S.ring_y('glow', x, z, 0.46, 0.555, top - 0.034, 32, up=False, col=(2.6, 2.15, 1.6)); S.mode = 'vx'
            for k in range(3):
                a = k / 3 * TAU + .4; S.light('area', (x + math.cos(a) * 0.5, top - 0.06, z + math.sin(a) * 0.5), 9, LED, 0.3, size2=0.3)


UVP = [(0.0006 + k * 0.125, 0.6255, 0.1244 + k * 0.125, 0.9995) for k in range(8)]
UVM = [(0.0006 + k * 0.25, 0.3755, 0.2494 + k * 0.25, 0.6245) for k in range(4)]
UVA = [(0.5, 0.188, 0.75, 0.3745), (0.75, 0.188, 1, 0.3745), (0.5, 0.0005, 0.75, 0.187), (0.75, 0.0005, 1, 0.187)]
UVF = [(0.0006 + k * 0.0625, 0.0005, 0.0619 + k * 0.0625, 0.3745) for k in range(8)]


def picture(S, mat, uv, c, n, w, h, col=0xffffff, **k):
    """n の向きを向いた絵"""
    c = np.asarray(c, float); n = np.asarray(n, float); r = np.array([n[2], 0, -n[0]]); u = np.array([0, 1, 0])
    P = [c - r * w / 2 - u * h / 2, c + r * w / 2 - u * h / 2, c + r * w / 2 + u * h / 2, c - r * w / 2 + u * h / 2]
    S.quad(mat, P, n, uv=[(uv[0], uv[1]), (uv[2], uv[1]), (uv[2], uv[3]), (uv[0], uv[3])], col=col, **k)


def lightbox(S, uv, c, n, w, h, fr=0.045, d=0.09, frame=None, glow=1.0, art=None):
    """内側から光るポスターケース"""
    c = np.asarray(c, float); n = np.asarray(n, float); a = math.atan2(n[0], n[2]); R = rot_y(a)
    fk = frame or dict(col=0x2b2b2d, rough=0.35, metal=0.9)
    S.mode = 'vx'
    for sx, sy, hw, hh in ((0, 1, w / 2 + fr, fr / 2), (0, -1, w / 2 + fr, fr / 2), (1, 0, fr / 2, h / 2), (-1, 0, fr / 2, h / 2)):
        o = np.array([sx * (w / 2 + fr / 2), sy * (h / 2 + fr / 2), d / 2])
        S.obox('std', c + R @ o, (hw, hh, d / 2), rot=R, bv=0.006, **fk)
    S.mode = 'no'
    if art:
        from art import ART
        picture(S, 'artg', ART[art], c + n * (d * 0.8), n, w, h, col=0xd8d8d8)
    else: picture(S, 'poster', uv, c + n * (d * 0.55), n, w, h, col=(min(1, glow),) * 3)
    S.light('area', c + n * (d + 0.03), 7 * w * h * glow, (1, .97, .94), w * .9, dir=tuple(n), size2=h * .9)


def walls(S):
    """東西の大きな壁：白い壁・木のリブ・光るポスター・大きな画面・非常口・消火栓"""
    for sd, X in ((1, 166.13), (-1, 213.87)):          # もとの壁(166.1/213.9)より少し手前
        for f in range(3):
            y, yc = LEVEL[f], ceil_y(f); H = yc - y; S.chunk = 'w%d' % f
            n = np.array([sd, 0, 0.0])
            def slab(mat, z0, z1, y0, y1, d, lm=False, **k):
                S.mode = 'lm' if lm else 'vx'
                if lm:
                    S.dens = 1.0; S.quad(mat, [(X, y0, z0), (X, y0, z1), (X, y1, z1), (X, y1, z0)], n, **k)
                else: S.box(mat, X, y0, z0, X + sd * d, y1, z1, **k)
            slab('std', 32, 76, y, yc, 0, lm=True, col=0xf3efe8, rough=0.75)
            for a in np.arange(32, 76, 4.0):
                slab('stone', a, a + 4, y, y + 0.16, 0.02, col=0x6f6459, rough=1.0, s=0.5, skip='wb' if sd > 0 else 'eb')
            # 木のリブの面（3か所）
            zs = [(33.2, 37.2), (44.6, 48.6), (59.4, 63.4), (70.8, 74.8)]
            for (a, b) in zs:
                S.mode = 'vx'
                S.box('std', X, y + 0.16, a, X + sd * 0.02, yc - 0.12, b, col=0x5e4630, rough=0.8, skip='tb' + ('w' if sd > 0 else 'e'))
                m = int((b - a) / 0.09)
                for i in range(m):
                    z = a + (i + .5) * (b - a) / m
                    ys = np.linspace(y + 0.16, yc - 0.12, 4)
                    for q in range(3): S.box('oak', X + sd * 0.02, ys[q], z - 0.022, X + sd * 0.065, ys[q + 1], z + 0.022, col=0xf7eee2, rough=0.5, grain='y', s=0.8, skip='tb' + ('w' if sd > 0 else 'e'))
                S.mode = 'no'
                S.box('glow', X + sd * 0.0, yc - 0.12, a, X + sd * 0.05, yc - 0.09, b, col=(2.3, 1.9, 1.35), skip='tb')
                for i in range(3): S.light('area', (X + sd * 0.14, yc - 0.05, a + (i + .5) * (b - a) / 3), 22, LED, 1.2, dir=(-sd * 0.05, -1, 0), size2=0.1)
            # 光るポスター
            ph = min(2.55, H - 2.0); pw = ph * 2 / 3; k = f * 3 + (0 if sd > 0 else 4)
            for i, z in enumerate((39.0, 42.4, 65.6, 69.0)):
                lightbox(S, UVP[(k + i) % 8], (X, y + 0.95 + ph / 2, z), n, pw, ph)
            # 大きな横長の画面（1F・2F・3F）
            w, h = (7.6, 3.8) if f == 0 else (6.4, 3.2)
            zc = 54.0; cy = y + 0.75 + h / 2
            lightbox(S, UVM[(f + (0 if sd > 0 else 1)) % 4], (X, cy, zc), n, w, h, fr=0.06, d=0.11, frame=dict(col=0x141416, rough=0.25, metal=0.6), glow=1.15)
            # 誘導灯・消火栓・コンセント板・手すり
            z = 50.0 if sd > 0 else 58.0
            S.mode = 'vx'
            S.box('std', X, y + 0.55, 75.05, X + sd * 0.035, y + 1.75, 75.75, bv=0.006, col=0xb3221e, rough=0.4)
            S.box('std', X + sd * 0.034, y + 0.62, 75.12, X + sd * 0.04, y + 1.40, 75.68, col=0xc42a25, rough=0.35)
            S.sphere('std', (X + sd * 0.04, y + 1.58, 75.4), 0.045, 12, 8, col=0xd8302a, rough=0.3)
            for zz in (38.0, 50.1, 58.2, 68.0): S.box('std', X, y + 0.3, zz - 0.035, X + sd * 0.008, y + 0.42, zz + 0.035, bv=0.002, col=0xf2f1ed, rough=0.4)


def skylight(S):
    """丸い天窓：ゆるいドーム形の白い骨組みとガラス。通路の天窓は平ら"""
    S.chunk = 'roof'; R, y0, rise = 18.0, ROOF + 0.75, 2.0
    yy = lambda r: y0 + rise * (1 - (r / R) ** 2)
    S.mode = 'vx'
    ring = [(x, ceil_y(2), z) for x, z in circle(CX, CZ, R, 128)]
    S.sweep('std', ring, [(0, 0), (0, 0.45), (0, 0.9), (0, 1.27)], closed=True, prof_closed=False, col=0xf6f5f2, rough=0.7)
    S.sweep('std', ring, [(0.0, -0.10), (0.0, 0.0), (-0.22, 0.0)], closed=True, prof_closed=False, col=0xf6f5f2, rough=0.6) if False else None
    n = 24
    for k in range(n):
        a = k / n * TAU; c, s = math.cos(a), math.sin(a)
        rs = np.linspace(1.4, R - 0.02, 12)
        P = [(CX + c * r, yy(r), CZ + s * r) for r in rs]
        hh = 0.16 if k % 2 else 0.30
        prof = [(-0.035, 0), (0.035, 0), (0.035, -hh), (-0.035, -hh)]
        S.sweep('std', P, prof, col=0xf4f4f2, rough=0.45)
    for r, h, w in ((1.4, 0.4, 0.06), (5.5, 0.1, 0.03), (9.6, 0.1, 0.03), (13.8, 0.1, 0.03), (17.9, 0.32, 0.1)):
        P = [(CX + math.cos(i / 96 * TAU) * r, yy(r), CZ + math.sin(i / 96 * TAU) * r) for i in range(96)]
        S.sweep('std', P, [(-w, 0), (w, 0), (w, -h), (-w, -h)], closed=True, col=0xf4f4f2, rough=0.45)
    S.mode = 'no'
    # ガラス（空はその上の面に、見る向きで貼る）
    rs = np.linspace(0, R, 10)
    for j in range(9):
        a = np.linspace(0, TAU, 49); A, Rr = np.meshgrid(a, rs[j:j + 2])
        P = np.stack([CX + np.cos(A) * Rr, y0 + rise * (1 - (Rr / R) ** 2) + 0.06, CZ + np.sin(A) * Rr], -1).reshape(-1, 3)
        I = []
        for i in range(48): I += [[i, i + 50, i + 1], [i, i + 49, i + 50]] if j else [[i, i + 49, i + 50]]
        S.raw('sky', P, np.tile([0, -1, 0], (len(P), 1)), None, [[t[0], t[2], t[1]] for t in I] if False else I)
    for (x0, x1, z0, z1, yv) in ((160, 214, 22.5, 29.5, 1), (166, 214, 78.5, 85.5, 1)):
        S.mode = 'vx'; yb, yt = ceil_y(2), ROOF + 0.9
        for z, nz in ((z0, 1), (z1, -1)):
            m = 18
            for i in range(m):
                a, b = x0 + (x1 - x0) * i / m, x0 + (x1 - x0) * (i + 1) / m
                S.quad('std', [(a, yb, z), (b, yb, z), (b, yt, z), (a, yt, z)], (0, 0, nz), col=0xf6f5f2, rough=0.7)
        for i, x in enumerate(np.arange(math.ceil(x0 / 2.4) * 2.4, x1, 2.4)):
            h = 0.34 if i % 2 == 0 else 0.14
            S.box('std', x - 0.04, yt - h, z0, x + 0.04, yt, z1, col=0xf4f4f2, rough=0.45, skip='tns')
        for z in (z0 + 2.33, z0 + 4.67): S.box('std', x0, yt - 0.1, z - 0.03, x1, yt - 0.001, z + 0.03, col=0xf4f4f2, rough=0.45, skip='twe')
        S.mode = 'no'
        S.rect_y('sky', x0, z0, x1, z1, yt + 0.03, up=False, col=0xffffff)


def esc_prof(p, rise):
    if p <= ESC_FLAT: return 0.0
    if p >= ESC_LEN - ESC_FLAT: return rise
    return (p - ESC_FLAT) / (ESC_LEN - 2 * ESC_FLAT) * rise


def escalators(S, sites=None, chunk=None):
    for s in sites or (P1, P2):
        for fr in (0, 1):
            y0 = LEVEL[fr]; rise = LEVEL[fr + 1] - y0; ux, uz = s.get('ux', 0), s['uz']; nx, nz = -uz, ux; S.chunk = chunk(s, fr) if chunk else 'esc'
            W = lambda p, q, y: (s['sx'] + ux * p + nx * q, y0 + y, s['sz'] + uz * p + nz * q)
            ps = [0, ESC_FLAT - 0.25, ESC_FLAT, ESC_FLAT + 0.25] + list(np.linspace(2.6, 11.4, 6)) + [ESC_LEN - ESC_FLAT - 0.25, ESC_LEN - ESC_FLAT, ESC_LEN - ESC_FLAT + 0.25, ESC_LEN]
            sm = lambda p: (esc_prof(p - 0.18, rise) + esc_prof(p, rise) + esc_prof(p + 0.18, rise)) / 3 if 0.3 < p < 13.7 else esc_prof(p, rise)
            line = lambda q, h: [W(p, q, sm(p) + h) for p in ps]
            S.mode = 'vx'
            # 外側の板（白いパネル、2m ごとの目地）・裏の板・裏の光のすじ
            for q in (-1, 1):
                Q = q * ESC_HW; S.mode = 'lm'
                for i in range(len(ps) - 1):
                    a, b = ps[i], ps[i + 1]
                    S.quad('std', [W(a, Q, sm(a) - 1.0), W(b, Q, sm(b) - 1.0), W(b, Q, sm(b) + 0.02), W(a, Q, sm(a) + 0.02)], (nx * q, 0, nz * q), col=0xeceae6, rough=0.38)
                S.mode = 'vx'
                S.sweep('std', line(Q, 0), [(-0.012, -0.98), (0.012, -0.98), (0.012, -0.93), (-0.012, -0.93)], **STEEL)
                S.sweep('std', line(Q, 0), [(-0.006, -0.30), (0.006, -0.30), (0.006, -0.28), (-0.006, -0.28)], **STEEL)
            S.mode = 'lm'
            for i in range(len(ps) - 1):
                a, b = ps[i], ps[i + 1]
                S.quad('std', [W(a, -ESC_HW, sm(a) - 1.0), W(b, -ESC_HW, sm(b) - 1.0), W(b, ESC_HW, sm(b) - 1.0), W(a, ESC_HW, sm(a) - 1.0)], (0, -1, 0), col=0xeceae6, rough=0.5)
            S.quad('std', [W(0, -ESC_HW, -1), W(0, ESC_HW, -1), W(0, ESC_HW, 0.02), W(0, -ESC_HW, 0.02)], (-ux, 0, -uz), col=0xeceae6, rough=0.4)
            S.quad('std', [W(14, -ESC_HW, rise - 1), W(14, ESC_HW, rise - 1), W(14, ESC_HW, rise + 0.02), W(14, -ESC_HW, rise + 0.02)], (ux, 0, uz), col=0xeceae6, rough=0.4)
            S.mode = 'no'
            for q in (-0.9, 0.9): S.sweep('glow', line(q, -1.012), [(-0.035, 0), (0.035, 0)], prof_closed=False, col=(2.6, 2.3, 1.9), side=1)
            for p in (4, 7, 10):
                S.light('area', W(p, 0, sm(p) - 1.05), 26, (1, .9, .78), 1.6, size2=1.8)
            S.mode = 'vx'
            # 内側の板・天板・ガラス・黒いゴムの手すり
            for q, w in ((-ESC_HW + 0.075, 0.075), (0, 0.15), (ESC_HW - 0.075, 0.075)):
                S.sweep('std', line(q, 0.02), [(-w, 0.0), (w, 0.0), (w, 0.10), (w - 0.02, 0.13), (-w + 0.02, 0.13), (-w, 0.10)], sharp=20, caps=True, **STEEL)
                S.mode = 'no'
                gp = [0.42] + [p for p in ps if 0.6 < p < 13.4] + [13.58]
                for i in range(len(gp) - 1):
                    a, b = gp[i], gp[i + 1]
                    S.quad('glass', [W(a, q, sm(a) + 0.15), W(b, q, sm(b) + 0.15), W(b, q, sm(b) + 0.97), W(a, q, sm(a) + 0.97)], (-nx, 0, -nz), col=0xffffff)
                S.mode = 'vx'
                S.mode = 'no'
                for e in ((-1, 1) if q == 0 else (1,) if q < 0 else (-1,)):      # 足もとの光のすじ（乗る側だけ）
                    S.sweep('glow', [W(p, q + e * (w + 0.001), sm(p) + 0.02) for p in ps if 0.3 < p < 13.7], [(0, 0.062), (0, 0.086)], prof_closed=False, col=(2.3, 2.3, 2.25), side=1)
                S.mode = 'vx'; rr = 0.40; mid = 0.57
                nl = [(0.42 - math.sin(t) * rr, sm(0) + mid - math.cos(t) * rr) for t in np.linspace(0.35, math.pi, 9)]
                nr = [(13.58 + math.sin(t) * rr, sm(14) + mid - math.cos(t) * rr) for t in np.linspace(math.pi, 0.35, 9)]
                hp = nl + [(p, sm(p) + mid + rr) for p in gp[1:-1]] + nr
                S.tube('std', [W(p, q, h) for p, h in hp], 0.036, 8, col=0x141415, rough=0.42)
                S.tube('std', [W(p, q, h - 0.045) if 0.5 < p < 13.5 else W(0.42 + (p - 0.42) * .88 if p < 1 else 13.58 + (p - 13.58) * .88, q, sm(0 if p < 1 else 14) + mid + (h - sm(0 if p < 1 else 14) - mid) * .88) for p, h in hp], 0.014, 6, **STEEL)
                for sg, gx in ((-1, 0.42), (1, 13.58)):       # 丸い端のガラス
                    base = sm(0 if sg < 0 else 14); c = W(gx, q, base + mid); arc = [W(gx + sg * math.sin(t) * 0.36, q, base + mid - math.cos(t) * 0.36) for t in np.linspace(0, math.pi, 9)]
                    P = [c] + arc; S.mode = 'no'
                    S.raw('glass', P, np.tile([-nx, 0, -nz], (10, 1)), None, [[0, i, i + 1] for i in range(1, 9)]); S.mode = 'vx'
            # くし板・乗り口の床板
            for p0, p1, h in ((0.0, 0.42, 0.0), (13.58, 14.0, rise)):
                for q in (-0.85, 0.85):
                    S.quad('std', [W(p0, q - 0.70, h + 0.045), W(p1, q - 0.70, h + 0.045), W(p1, q + 0.70, h + 0.045), W(p0, q + 0.70, h + 0.045)], (0, 1, 0), col=0xa9adb2, rough=0.35, metal=1.0)
                    pe = p1 if p0 == 0 else p0
                    S.quad('std', [W(pe - .03, q - 0.70, h + 0.049), W(pe + .03, q - 0.70, h + 0.049), W(pe + .03, q + 0.70, h + 0.049), W(pe - .03, q + 0.70, h + 0.049)], (0, 1, 0), col=0xe0b020, rough=0.5)
            # 乗り口の床の金属プレート
            for p, fl in ((-0.55, fr), (14.55, fr + 1)):
                S.quad('std', [W(p - .5, -1.6, 0.006 + LEVEL[fl] - y0), W(p + .5, -1.6, 0.006 + LEVEL[fl] - y0), W(p + .5, 1.6, 0.006 + LEVEL[fl] - y0), W(p - .5, 1.6, 0.006 + LEVEL[fl] - y0)], (0, 1, 0), col=0x9da1a6, rough=0.38, metal=1.0)


def elevators(S):
    H = ROOF + 0.4
    for x, z, dx in EVS:
        S.chunk = 'esc'; S.mode = 'vx'; h = 1.6
        for a in (-1, 1):
            for b in (-1, 1):
                for k in range(7): S.box('std', x + a * h - 0.05, H * k / 7, z + b * h - 0.05, x + a * h + 0.05, H * (k + 1) / 7, z + b * h + 0.05, skip='tb', **STEEL)
        lv = [0.06, 2.85, LEVEL[1] - 0.45, LEVEL[1] - 0.05, LEVEL[1] + 2.75, LEVEL[2] - 0.45, LEVEL[2] - 0.05, LEVEL[2] + 2.6, H - 0.06]
        for yv in lv:
            for a in (-1, 1): S.box('std', x - h, yv - 0.04, z + a * h - 0.035, x + h, yv + 0.04, z + a * h + 0.035, skip='we', **STEEL)
            for a in (-1, 1):
                if a == dx and any(abs(yv - (LEVEL[f] + 0.06)) < 0.2 for f in range(3)): continue
                S.box('std', x + a * h - 0.035, yv - 0.04, z - h, x + a * h + 0.035, yv + 0.04, z + h, skip='ns', **STEEL)
        # ガラス（後ろ・両横）とドアまわり
        S.mode = 'no'
        yb = [0.1, 2.81, LEVEL[1] - 0.49, LEVEL[1], LEVEL[1] + 2.71, LEVEL[2] - 0.49, LEVEL[2], LEVEL[2] + 2.56, H - 0.1]
        for i in (0, 1, 3, 4, 6, 7):
            a, b = yb[i], yb[i + 1]
            for sg in (-1, 1):
                for u0, u1 in ((-1.54, -0.01), (0.01, 1.54)): S.quad('glass', [(x + u0, a, z + sg * h), (x + u1, a, z + sg * h), (x + u1, b, z + sg * h), (x + u0, b, z + sg * h)], (0, 0, sg), col=0xffffff)
            for u0, u1 in ((-1.54, -0.01), (0.01, 1.54)): S.quad('glass', [(x - dx * h, a, z + u0), (x - dx * h, a, z + u1), (x - dx * h, b, z + u1), (x - dx * h, b, z + u0)], (-dx, 0, 0), col=0xffffff)
            if i in (1, 4, 7): S.quad('glass', [(x + dx * h, a, z - 1.54), (x + dx * h, a, z + 1.54), (x + dx * h, b, z + 1.54), (x + dx * h, b, z - 1.54)], (dx, 0, 0), col=0xffffff)
        for f in range(3):
            y = LEVEL[f]; S.mode = 'vx'; X = x + dx * h
            for sg in (-1, 1): S.box('std', X - 0.06, y, z + sg * 0.80, X + 0.06, y + 2.8, z + sg * 1.56, bv=0.006, col=0xd6d8db, rough=0.3, metal=1.0)
            S.box('std', X - 0.06, y + 2.26, z - 0.80, X + 0.06, y + 2.8, z + 0.80, bv=0.006, col=0xd6d8db, rough=0.3, metal=1.0)
            S.box('std', X + dx * 0.050, y + 2.46, z - 0.36, X + dx * 0.063, y + 2.78, z + 0.36, col=0x0c0c0e, rough=0.2)
            S.box('std', X - 0.05, y - 0.002, z - 0.80, X + dx * 0.12, y + 0.006, z + 0.80, col=0x9da1a6, rough=0.4, metal=1.0)
            S.box('std', X + dx * 0.06, y + 0.92, z + 1.08, X + dx * 0.075, y + 1.24, z + 1.22, bv=0.003, col=0x2a2c2f, rough=0.3, metal=0.8)
            S.mode = 'no'
            for q in (1.02, 1.13): S.box('glow', X + dx * 0.075, y + q, z + 1.13, X + dx * 0.079, y + q + 0.05, z + 1.17, col=(2.6, 1.6, 0.5))
        # シャフトの中の床の厚み
        S.mode = 'vx'
        for f in (1, 2): S.box('std', x - h - 0.03, LEVEL[f] - 0.5, z - h - 0.03, x + h + 0.03, LEVEL[f] - 0.03, z + h + 0.03, col=0xdedbd5, rough=0.5, skip='tb')


def build(S):
    floors(S); lanes(S); ceilings(S); void_edge(S); columns(S); walls(S); skylight(S); escalators(S); elevators(S)
