# 広場の置き物：植え込み・ベンチ・インフォメーション・案内板・ごみ箱・誘導灯
from lib import *
from arch import STEEL, DSTEEL, BRASS, LED, picture, lightbox, P1, P2, ESC_LEN, UVF
from art import ART
import models

WT = dict(col=0xf1efea, rough=0.5)
OAK = dict(col=0xf7eee2, rough=0.5)
LEAF = {'aquatica_01_leaves': (0, 0), 'aquatica_01_bark': (1, 0), 'calathea': (2, 0), 'plant_02_leaves': (3, 0), 'plant_01_leaves': (0, 1), 'anthurium': (1, 1), 'mid_century': (2, 1), 'wicker': (3, 1)}


def protos(S):
    """植物などのひな形"""
    L = lambda n, t, o: models.load(n, t, o, cell=LEAF)
    for nm, src, t, ob, col in (('pachA', 'pachira_aquatica_01', 2600, ['bark_a', 'leaves_a'], 0xffffff), ('pachB', 'pachira_aquatica_01', 2400, ['bark_b', 'leaves_b'], 0xffffff), ('cala', 'calathea_orbifolia_01', 1500, ['01_a'], 0xffffff),
                                ('alo', 'potted_plant_02', 2200, ['leaves'], 0xffffff), ('ant', 'anthurium_botany_01', 1700, ['01_a'], 0xffffff)):
        m = L(src, t, ob)
        with S.new(nm): S.mesh('leaf', m, col=col, rough=0.42)
    with S.new('soil'):
        S.lathe('std', 0, 0, [(1.0, 0), (0.6, 0.03), (0, 0.05)], seg=20, col=0x3a2c22, rough=1.0)


def plants(S, x, y, z, r, R, tall=2, low=9, rx=None, scale=1.0):
    """土の上に、背の高い木と下草を植える"""
    rx = rx or r
    for i in range(tall):
        a = R.uniform(0, TAU); q = R.uniform(0.05, 0.35) if tall > 1 else 0
        S.inst(R.choice(['pachA', 'pachB']), x + math.cos(a) * q * rx, y, z + math.sin(a) * q * r, R.uniform(0, TAU), R.uniform(1.15, 1.45) * scale, tint=(1, 1, 1))
    for i in range(low):
        a = (i + R.uniform(-.2, .2)) / low * TAU; q = R.uniform(0.62, 0.80)
        S.inst(R.choice(['cala', 'alo', 'ant', 'cala']), x + math.cos(a) * q * rx, y - 0.02, z + math.sin(a) * q * r, R.uniform(0, TAU), R.uniform(1.15, 1.6) * scale * min(1, r + .1), tint=(1, 1, 1))


def round_planter(S, f, x, z, R):
    y = LEVEL[f]; S.chunk = 'f%d' % f; S.mode = 'vx'
    # 台座（黒いくぼみ）→ 白い鉢 → まわりの木のベンチ
    S.lathe('std', x, z, [(1.40, y), (1.40, y + 0.10)], seg=48, col=0x2a2a2c, rough=0.6)
    S.lathe('std', x, z, [(1.02, y + 0.43), (1.02, y + 0.70), (1.0, y + 0.74), (0.96, y + 0.755), (0.90, y + 0.755), (0.87, y + 0.74), (0.87, y + 0.62)], seg=56, sharp=60, **WT)
    S.lathe('std', x, z, [(1.40, y + 0.10), (1.52, y + 0.10), (1.545, y + 0.125), (1.545, y + 0.345), (1.53, y + 0.36), (1.50, y + 0.36)], seg=56, sharp=60, **WT)
    S.mode = 'no'; S.ring_y('glow', x, z, 1.42, 1.47, y + 0.097, 56, up=False, col=(2.6, 2.1, 1.5)); S.mode = 'vx'
    for i in range(10):
        a = (i + .5) / 10 * TAU; S.light('area', (x + math.cos(a) * 1.47, y + 0.09, z + math.sin(a) * 1.47), 1.6, LED, 0.8, size2=0.05, ax=(-math.sin(a), 0, math.cos(a)))
    # 木の座面：放射状の板 72枚
    n = 72
    for i in range(n):
        a = (i + .5) / n * TAU; c, s = math.cos(a), math.sin(a); r0, r1 = 1.05, 1.585; h0, h1 = math.pi / n * r0 - 0.006, math.pi / n * r1 - 0.006
        P = [(r0, -h0), (r1, -h1), (r1, h1), (r0, h0)]; T = [[x + c * p - s * q, y + 0.43, z + s * p + c * q] for p, q in P]; B = [[p[0], y + 0.385, p[2]] for p in T]; u0 = (i * 0.137) % 1
        S.quad('oak', T, (0, 1, 0), uv=[[u0, 0], [u0, .43], [u0 + .1, .43], [u0 + .1, 0]], **OAK)
        S.quad('oak', [T[1], T[2], B[2], B[1]], (c, 0, s), uv=[[u0, 0], [u0 + .1, 0], [u0 + .1, .04], [u0, .04]], **OAK)
        for e, nn in (((0, 1), 1), ((3, 2), -1)): S.quad('oak', [T[e[0]], T[e[1]], B[e[1]], B[e[0]]], (s * nn, 0, -c * nn), uv=[[u0, 0], [u0, .43], [u0 + .04, .43], [u0 + .04, 0]], **OAK)
    S.lathe('std', x, z, [(1.05, y + 0.385), (1.50, y + 0.385), (1.50, y + 0.36)], seg=40, col=0x3a3029, rough=0.9)
    S.inst('soil', x, y + 0.63, z, 0, 0.87)
    plants(S, x, y + 0.65, z, 0.87, R, 2, 9)


def bench(S, x0, x1, z0, z1):
    """背中合わせの大きなベンチ：白い石の台＋木の座面＋ひじかけ"""
    S.chunk = 'f0'; S.mode = 'vx'; zc = (z0 + z1) / 2
    S.box('std', x0 + 0.16, 0, z0 + 0.14, x1 - 0.16, 0.10, z1 - 0.14, col=0x2a2a2c, rough=0.6, skip='b')
    S.box('std', x0 + 0.03, 0.10, z0 + 0.03, x1 - 0.03, 0.375, z1 - 0.03, bv=0.022, **WT)
    S.mode = 'no'
    for z in (z0 + 0.09, z1 - 0.09): S.rect_y('glow', x0 + 0.2, z - 0.02, x1 - 0.2, z + 0.02, 0.097, up=False, col=(2.6, 2.1, 1.5)); S.light('area', ((x0 + x1) / 2, 0.09, z), 9, LED, x1 - x0 - .5, size2=0.05)
    S.mode = 'vx'
    for sd in (0, 1):
        a, b = (z0, zc - 0.10) if sd == 0 else (zc + 0.10, z1); n = 6
        for i in range(n):
            za = a + (b - a) * i / n + 0.004; zb = a + (b - a) * (i + 1) / n - 0.004
            S.box('oak', x0, 0.385, za, x1, 0.43, zb, bv=0.006, grain='x', **OAK)
    # まんなかの背もたれ（少しかたむいた木の板）
    for sg in (-1, 1):
        for k in range(3): S.obox('oak', ((x0 + x1) / 2, 0.52 + k * 0.105, zc + sg * (0.075 - k * 0.012)), ((x1 - x0) / 2 - 0.05, 0.046, 0.011), rot=rot_ax('x', -sg * 0.11), bv=0.004, grain='x', **OAK)
    for x in np.linspace(x0 + 0.25, x1 - 0.25, 4): S.box('std', x - 0.015, 0.40, zc - 0.045, x + 0.015, 0.80, zc + 0.045, bv=0.004, **DSTEEL)
    for x in (x0 + 0.68 * 2, x1 - 0.68 * 2):
        for sg in (-1, 1):
            zz = zc + sg * 0.33; S.tube('std', [(x, 0.43, zz - 0.17), (x, 0.60, zz - 0.17), (x, 0.635, zz - 0.13), (x, 0.635, zz + 0.13), (x, 0.60, zz + 0.17), (x, 0.43, zz + 0.17)], 0.013, 7, **STEEL)


def planter_bench(S, x, z, R, chunk='f0'):
    """通路の長い植え込み（両側がベンチ）。大きさ x±1.5 z±1.15"""
    S.chunk = chunk; S.mode = 'vx'
    S.box('std', x - 1.38, 0, z - 1.0, x + 1.38, 0.10, z + 1.0, col=0x2a2a2c, rough=0.6, skip='b')
    S.box('std', x - 1.5, 0.10, z - 0.47, x + 1.5, 0.66, z + 0.47, bv=0.03, skip='', **WT)
    S.box('std', x - 1.40, 0.655, z - 0.37, x + 1.40, 0.664, z + 0.37, col=0x3a2c22, rough=1.0, skip='b')
    for sg in (-1, 1):
        a, b = z + sg * 0.50, z + sg * 1.13
        S.box('std', x - 1.44, 0.10, min(a, b) + 0.02, x + 1.44, 0.375, max(a, b) - 0.02, bv=0.02, **WT)
        for i in range(5):
            q = a + (b - a) * i / 5; w = (b - a) / 5; S.box('oak', x - 1.47, 0.385, min(q, q + w) + 0.004, x + 1.47, 0.43, max(q, q + w) - 0.004, bv=0.006, grain='x', **OAK)
        S.mode = 'no'; S.rect_y('glow', x - 1.3, b - sg * 0.10 - 0.02, x + 1.3, b - sg * 0.10 + 0.02, 0.097, up=False, col=(2.6, 2.1, 1.5)); S.mode = 'vx'; S.light('area', (x, 0.09, b - sg * 0.1), 6, LED, 2.5, size2=0.05)
    for k in (-0.9, 0.0, 0.9): S.inst(R.choice(['pachA', 'pachB']), x + k, 0.65, z, R.uniform(0, 6), 1.15, tint=(1, 1, 1))
    for i in range(12): S.inst(R.choice(['cala', 'ant', 'alo']), x - 1.2 + i * 0.218, 0.645, z + (0.17 if i % 2 else -0.17), R.uniform(0, 6), R.uniform(.65, .85), tint=(1, 1, 1))


def info(S):
    cx, cz, Ro, Ri, zb = 208.5, 30.6, 5.55, 4.93, 33.55; a0, a1 = math.radians(52), math.radians(128)
    S.chunk = 'f0'; S.mode = 'vx'; X0, X1 = 203.95, 213.05
    # 背面：木のたて格子＋白い枠＋光る看板
    S.box('std', X0, 0, zb - 0.32, X0 + 0.15, 3.2, zb + 0.02, bv=0.01, **WT); S.box('std', X1 - 0.15, 0, zb - 0.32, X1, 3.2, zb + 0.02, bv=0.01, **WT); S.box('std', X0 + 0.15, 3.05, zb - 0.32, X1 - 0.15, 3.2, zb + 0.02, bv=0.01, **WT)
    S.box('std', X0 + 0.15, 0, zb - 0.27, X1 - 0.15, 3.05, zb - 0.05, col=0x6e5238, rough=0.7, skip='tb')
    n = 92; w = (X1 - X0 - 0.30) / n
    for i in range(n):
        x = X0 + 0.15 + (i + .5) * w
        for (ya, yb) in ((0.12, 1.55), (1.55, 3.0)):
            S.box('oak', x - w * .30, ya, zb - 0.05, x + w * .30, yb, zb - 0.012, grain='y', s=.8, skip='tbnwe' if yb > 2 and abs(x - 205.6) < .36 else 'tbn', **OAK)      # 「i」マークの裏は、横の面をはぶく
            S.box('oak', x - w * .30, ya, zb - 0.308, x + w * .30, yb, zb - 0.27, grain='y', s=.8, skip='tbs', **OAK)
    S.box('std', X0 + 0.15, 0, zb - 0.31, X1 - 0.15, 0.12, zb - 0.01, col=0x3a3a3c, rough=0.4, skip='bwe')
    S.mode = 'no'; S.rect_y('glow', X0 + 0.2, zb - 0.046, X1 - 0.2, zb - 0.016, 3.04, up=False, col=(3, 2.5, 1.8)); S.mode = 'vx'
    for i in range(5): S.light('area', (X0 + 0.9 + i * 1.83, 3.02, zb + 0.06), 16, LED, 1.6, dir=(0, -1, 0.1), size2=0.08)
    m = models.text3d('INFORMATION', 'expo-google-fonts-zen-kaku-gothic-new-0.4.2/package/700Bold/ZenKakuGothicNew_700Bold.ttf', 0.62, 0.05, 'info'); S.mesh('std', m, (209.3, 2.36, zb - 0.010), col=0xfbfaf6, rough=0.4)
    m = models.text3d('インフォメーション', 'expo-google-fonts-zen-kaku-gothic-new-0.4.2/package/700Bold/ZenKakuGothicNew_700Bold.ttf', 0.22, 0.03, 'infoj'); S.mesh('std', m, (209.3, 1.88, zb - 0.010), col=0xfbfaf6, rough=0.4)
    P = lambda r, a, y: (cx + math.cos(a) * r, y, cz + math.sin(a) * r)
    S.mode = 'no'
    S.raw('glow', [(205.6 + math.cos(k / 32 * TAU) * .44, 2.3 + math.sin(k / 32 * TAU) * .44, zb + 0.012) for k in range(32)], np.tile([0, 0, 1.], (32, 1)), None, [[0, k, k + 1] for k in range(1, 31)], col=(.06, .32, 1.1))
    S.quad('glow', [(205.55, 2.02, zb + .026), (205.65, 2.02, zb + .026), (205.65, 2.38, zb + .026), (205.55, 2.38, zb + .026)], (0, 0, 1), col=(1.8, 1.8, 1.8)); S.quad('glow', [(205.55, 2.46, zb + .026), (205.65, 2.46, zb + .026), (205.65, 2.56, zb + .026), (205.55, 2.56, zb + .026)], (0, 0, 1), col=(1.8, 1.8, 1.8)); S.mode = 'vx'
    # カーブしたカウンター：石の腰板（目地つき）＋木の天板＋足もとの光
    arc = [P(1, a, 0) for a in np.linspace(a0, a1, 40)]; pth = lambda r: [P(r, a, 0) for a in np.linspace(a0, a1, 40)]
    S.sweep('std', pth(Ro - 0.11), [(0, 0), (0, 0.13)], prof_closed=False, side=-1, col=0x232325, rough=0.5)
    for k in range(9):
        b0, b1 = a0 + (a1 - a0) * k / 9 + 0.0012, a0 + (a1 - a0) * (k + 1) / 9 - 0.0012
        S.sweep('stone', [P(Ro, a, 0) for a in np.linspace(b0, b1, 6)], [(-0.08, 0.13), (0, 0.13), (0, 1.0)], prof_closed=False, side=-1, s=0.6, col=0xf2ece2, rough=1.0, sharp=20)
    S.sweep('std', pth(Ri), [(0, 0), (0, 1.0)], prof_closed=False, side=1, col=0xe9e5de, rough=0.6)
    S.sweep('oak', pth((Ro + Ri) / 2), [(-0.36, 1.0), (0.36, 1.0), (0.37, 1.01), (0.37, 1.045), (0.36, 1.055), (-0.36, 1.055), (-0.37, 1.045), (-0.37, 1.01)], side=-1, sharp=20, caps=True, **OAK)
    for a, sg in ((a0, -1), (a1, 1)):
        t = (-math.sin(a) * sg, 0, math.cos(a) * sg); S.quad('stone', [P(Ri, a, 0), P(Ro, a, 0), P(Ro, a, 1.0), P(Ri, a, 1.0)], t, col=0xf2ece2, rough=1.0, s=.6)
    S.mode = 'no'; S.sweep('glow', pth(Ro - 0.05), [(-0.02, 0.127), (0.02, 0.127)], prof_closed=False, side=-1, col=(2.8, 2.3, 1.7)); S.mode = 'vx'
    for k in range(7): a = a0 + (a1 - a0) * (k + .5) / 7; S.light('area', P(Ro - 0.03, a, 0.11), 4, LED, 0.9, size2=0.05, ax=(-math.sin(a), 0, math.cos(a)))
    for d in (74, 106):          # パソコン
        a = math.radians(d); p = P(Ri + 0.22, a, 1.055); R = rot_y(math.pi / 2 - a + math.pi); o = lambda x, y, z: np.array(p) + R @ np.array([x, y, z])
        S.obox('std', o(0, 0.30, 0), (0.27, 0.165, 0.012), rot=R, bv=0.005, col=0xd9dbde, rough=0.35, metal=0.8); S.obox('std', o(0, 0.30, 0.0125), (0.258, 0.153, 0.001), rot=R, col=0x0d0f12, rough=0.15)
        S.obox('std', o(0, 0.08, -0.03), (0.03, 0.08, 0.006), rot=R, col=0xd9dbde, rough=0.35, metal=0.8); S.obox('std', o(0, 0.005, -0.01), (0.10, 0.005, 0.075), rot=R, bv=0.002, col=0xd9dbde, rough=0.35, metal=0.8); S.obox('std', o(0, 0.008, 0.18), (0.20, 0.008, 0.06), rot=R, bv=0.003, col=0xeeeeec, rough=0.5)
    for d, c in ((60, 0xffffff), (120, 0xffffff)):       # パンフレット立てと花
        p = P(Ro - 0.22, math.radians(d), 1.055)
        for k in range(5):
            u = ART['pic%d' % (k % 3)]; yaw = math.pi / 2 - math.radians(d); R = rot_y(yaw); c0 = np.array(p) + R @ np.array([(k - 2) * 0.115, 0.09, 0]); S.obox('std', c0 - R @ np.array([0, 0, .012]), (.05, .085, .008), rot=R, col=0xf4f2ee, rough=.6)
            picture(S, 'art', u, c0, R @ np.array([0, 0, 1.0]), .098, .165, rough=.4)
        S.obox('std', np.array(p) + [0, 0.012, 0], (0.31, 0.012, 0.045), rot=rot_y(math.pi / 2 - math.radians(d)), col=0xe8e8e8, rough=0.3)
    p = P(Ro - 0.3, math.radians(90), 1.055)      # 白い花びん
    S.lathe('std', p[0], p[2], [(r, p[1] + h) for r, h in ((.045, 0), (.062, .012), (.082, .055), (.088, .095), (.080, .140), (.055, .185), (.036, .215), (.032, .245), (.038, .275), (.043, .285), (.038, .283), (.028, .245), (.026, .20))], seg=28, sharp=60, col=0xf0ece4, rough=0.28); S.inst('alo', p[0], p[1] + 0.27, p[2], 1.0, 0.5, tint=(1, 1, 1))
    # 天井からの看板
    hang(S, (208.5, 4.12, 35.4), (0, 0, 1), 'info', 2.1, 0.6, ceil_y(0))
    for gx in (203.0,): kiosk(S, gx, 36.4)
    kiosk(S, 212.9, 38.2, (-1, 0, 0))


def kiosk(S, x, z, n=(0, 0, 1)):
    """フロアガイドの画面"""
    R = rot_y(math.atan2(n[0], n[2])); o = lambda a, b, c: np.array([x, 0, z]) + R @ np.array([a, b, c]); S.mode = 'vx'
    S.obox('std', o(0, 0.02, 0), (0.42, 0.02, 0.18), rot=R, bv=0.008, **DSTEEL); S.obox('std', o(0, 1.05, 0), (0.39, 1.01, 0.045), rot=R, bv=0.012, col=0x17181a, rough=0.22); S.mode = 'no'
    picture(S, 'artg', ART['guide'], o(0, 1.26, 0.0465), n, 0.70, 1.245, col=0xe0e0e0); picture(S, 'artg', ART['guide'], o(0, 1.26, -0.0465), (-n[0], 0, -n[2]), 0.70, 1.245, col=0xe0e0e0)
    S.light('area', o(0, 1.26, 0.1), 5, (.8, .9, 1), .6, dir=n, size2=1.1); S.mode = 'vx'


def hang(S, c, n, name, w, h, top, back=None, d=0.05):
    """天井からつるした、光る案内板（両面）"""
    S.mode = 'vx'; n = np.array(n, float); R = rot_y(math.atan2(n[0], n[2])); c = np.array(c, float); ex = R @ np.array([1.0, 0, 0])
    S.obox('std', c, (w / 2 + 0.025, h / 2 + 0.025, d), rot=R, bv=0.012, col=0x3a3c40, rough=0.35, metal=0.8); S.mode = 'no'
    picture(S, 'artg', ART[name], c + n * (d + 0.0015), n, w, h, col=0xb0b0b0); picture(S, 'artg', ART[back or name], c - n * (d + 0.0015), -n, w, h, col=0xb0b0b0); S.mode = 'vx'
    for sg in (-1, 1): p = c + ex * sg * (w / 2 - 0.25); S.cyl('std', p[0], p[2], 0.006, c[1] + h / 2 + 0.02, top, seg=6, cap=False, **STEEL); S.lathe('std', p[0], p[2], [(0.03, top), (0.03, top - 0.012), (0, top - 0.012)], seg=10, **STEEL)


def trash(S, x, z, n):
    """分別ごみ箱（壁ぎわ）"""
    R = rot_y(math.atan2(n[0], n[2])); o = lambda a, b, c: np.array([x, 0, z]) + R @ np.array([a, b, c]); S.mode = 'vx'
    S.obox('oak', o(0, 0.50, 0), (0.62, 0.42, 0.19), rot=R, bv=0.012, **OAK); S.obox('std', o(0, 0.04, 0), (0.58, 0.04, 0.16), rot=R, col=0x2a2a2c, rough=.6); S.obox('std', o(0, 0.945, 0), (0.64, 0.025, 0.21), rot=R, bv=0.008, **WT)
    for k, c in enumerate((0xc05038, 0x3f78b8, 0x3c9468)):
        S.obox('std', o((k - 1) * 0.39, 0.72, 0.1905), (0.14, 0.055, 0.001), rot=R, col=0x101010, rough=.8); S.obox('std', o((k - 1) * 0.39, 0.60, 0.1905), (0.14, 0.018, 0.0015), rot=R, col=c, rough=.5)


def esc_marks(S):
    """乗り口の合図：緑=乗れる / 赤=降り口（もとの見た目と同じ意味・同じ場所）"""
    from arch import esc_prof
    for s in (P1, P2):
        for fr in (0, 1):
            y0 = LEVEL[fr]; rise = LEVEL[fr + 1] - y0; uz = s['uz']; W = lambda p, q, y: (s['sx'] - uz * q, y0 + y, s['sz'] + uz * p); S.chunk = 'esc'
            for p, q, ok in ((0.03, -0.85, 1), (13.97, -0.85, 0), (0.03, 0.85, 0), (13.97, 0.85, 1)):
                for e in (-0.80, 0.80):
                    if abs(q + e) < 0.1: e *= 0.9
                    h = esc_prof(p, rise); c = np.array(W(p, q + e, h + 0.26)); S.mode = 'vx'; S.box('std', c[0] - .035, c[1] - .16, c[2] - .03, c[0] + .035, c[1] + .16, c[2] + .03, bv=.012, col=0x232528, rough=.3); S.mode = 'no'
                    z = -uz if p < 7 else uz; S.quad('glow', [(c[0] - .02, c[1] - .02, c[2] + z * .0315), (c[0] + .02, c[1] - .02, c[2] + z * .0315), (c[0] + .02, c[1] + .12, c[2] + z * .0315), (c[0] - .02, c[1] + .12, c[2] + z * .0315)], (0, 0, z), col=(.15, 3.2, .7) if ok else (3.4, .18, .14))
            S.mode = 'vx'
            for p, q, ok in ((-0.6, -0.85, 1), (-0.6, 0.85, 0), (14.6, -0.85, 0), (14.6, 0.85, 1)):      # 床の矢印
                fl = fr if p < 0 else fr + 1; d = 1 if (p < 0) == bool(ok) else -1; y = LEVEL[fl] - y0 + 0.009; g = lambda a, b: W(p + d * a, q + b, y)
                for tri in ([(-.20, -.045), (.06, -.045), (.06, .045), (-.20, .045)],): S.quad('std', [g(*t) for t in tri], (0, 1, 0), col=0x2fbf62 if ok else 0xd05048, rough=.5)
                T = [g(.05, -.15), g(.26, 0), g(.05, .15)]; cr = np.cross(np.array(T[1]) - T[0], np.array(T[2]) - T[0]); S.raw('std', T, np.tile([0, 1., 0], (3, 1)), None, [[0, 1, 2] if cr[1] > 0 else [0, 2, 1]], col=0x2fbf62 if ok else 0xd05048, rough=.5)


def build(S):
    import random
    protos(S); R = random.Random(12)
    for f in range(3):
        for x, z in ([(170, 36), (170, 72), (210, 72)] if f == 0 else [(170, 36), (170, 72), (210, 72), (210, 36)]): round_planter(S, f, x, z, R)
    for z in (44, 64): bench(S, 188, 192, z - 0.6, z + 0.6)
    planter_bench(S, 190, 82, R); info(S); esc_marks(S)
    S.chunk = 'f0'
    for x in (176, 206): hang(S, (x, ceil_y(0) - 0.95, 31.2), (0, 0, 1), 'mallN', 2.64, 0.8, ceil_y(0))
    for x in (176, 204): hang(S, (x, ceil_y(0) - 0.95, 77.2), (0, 0, -1), 'mallS', 2.64, 0.8, ceil_y(0))
    hang(S, (190, ceil_y(0) - 0.72, 30.6), (0, 0, -1), 'dirN', 2.8, 0.7, ceil_y(0), back='mallN' if False else 'dirN')
    hang(S, (190, ceil_y(0) - 0.72, 78.0), (0, 0, 1), 'dirS', 2.8, 0.7, ceil_y(0))
    for f in (1, 2):
        S.chunk = 'f%d' % f
        for x in (176, 204): hang(S, (x, ceil_y(f) - 0.85, 31.2), (0, 0, 1), 'mallN', 2.31, 0.7, ceil_y(f)); hang(S, (x, ceil_y(f) - 0.85, 77.2), (0, 0, -1), 'mallS', 2.31, 0.7, ceil_y(f))
    # 誘導灯
    for f in range(3):
        S.chunk = 'w%d' % f
        for sd, X in ((1, 166.1), (-1, 213.9)): lightbox(S, None, (X, LEVEL[f] + 2.55, 50.1 if sd > 0 else 58.0), (sd, 0, 0), 0.62, 0.315, fr=.012, d=.06, art='exit')
