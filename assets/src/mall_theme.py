# モール全体の季節の飾り（クリスマス / グリーン）：手すりのガーランド・吹き抜けのつり飾り・門・柱・リース・旗・輪の照明
# made by hiro/ヒロ
from mall import *
import theme_green, theme_xmas
GO = 0xe9b656; RD = 0xc4141f; SV = 0xe6e8ec


def stamp(S, src, pos, R, s=1.0, tint=1.0):
    """ひな形 src を、いま作っているひな形の中に写す"""
    for (c, th, mat, md), b in list(S.b.items()):
        if c != '@' + src or not b.n: continue
        P, N, U, C, M, I = (np.concatenate(q) for q in (b.P, b.N, b.U, b.C, b.M, b.I)); t = np.array(srgb(tint) if isinstance(tint, int) else [tint] * 3); S.mode = md
        S.raw(mat, P @ (R * s).T + pos, N @ R.T, U, I, col=C[:, :3] * t, rough=C[:, 3], metal=M)
    S.mode = 'vx'


def fair(n):
    """前の方だけ描いても、かたよらない順番（遠くでは葉を減らして描く）"""
    return sorted(range(n), key=lambda i: (i * .6180339887) % 1)


def garland(S, nm, src, n, sag, extra, R, sz):
    """長さ2.5m の、たるんだガーランド（x の向き。つり目が両はし）"""
    with S.new(nm):
        for i in fair(n):
            t = (i + .5) / n; y = -sag * 4 * t * (1 - t); sl = -sag * 4 * (1 - 2 * t) / 2.5
            stamp(S, src[i % len(src)], (t * 2.5 - 1.25, y, 0), rot_y(math.pi / 2 + R.uniform(-.7, .7)) @ rot_ax('x', -math.atan(sl) + R.uniform(-.3, .3)) @ rot_ax('z', R.uniform(-1.5, 1.5)), R.uniform(*sz), R.uniform(.8, 1.0))
        extra(sag)


def ringof(S, nm, src, r, n, extra, R, sz, flat=False):
    """輪（リース：正面が +z ／ flat=柱に巻く水平の輪）"""
    with S.new(nm):
        for k in range(2):
            for i in fair(n):
                a = (i + k * .5) / n * TAU; q = r * (1 + (k - .5) * (.18 if not flat else .06)); t = np.array([-math.sin(a), math.cos(a), 0]) + np.array([math.cos(a), math.sin(a), 0]) * R.uniform(-.5, .5) + [0, 0, R.uniform(-.05, .35)]; t /= np.linalg.norm(t); Y = np.array([0, 0, 1.]); X = np.cross(Y, t); X /= np.linalg.norm(X); Y = np.cross(t, X); M = np.stack([X, Y, t], 1); p = np.array([math.cos(a) * q, math.sin(a) * q, .02])
                if flat: M = rot_ax('x', -math.pi / 2) @ M; p = rot_ax('x', -math.pi / 2) @ p + [0, (k - .5) * .10, 0]
                stamp(S, src[(i + k) % len(src)], p, M, R.uniform(*sz), R.uniform(.8, 1.0))
        extra(r)


def protos_x(S, R):
    F = ['firs0', 'firs1']; I = np.eye(3)
    with S.new('orb'): S.sphere('std', (0, -1, 0), 1, 7, 5, col=0xffffff, rough=.12, metal=1.0)
    def gx(sag):
        for dx, c, s in ((-.09, RD, .055), (.08, GO, .048), (0, SV, .040), (-.62, GO, .038), (.60, RD, .042)): stamp(S, 'orb', (dx, -sag * (1 - (dx / 1.25) ** 2) - .02, .05), I, s, c)
        stamp(S, 'bow', (-1.25, -.02, .08), I, .24, 0x930e19)
    garland(S, 'garx', F, 40, .34, gx, R, (.72, 1.0))
    def wx(r):
        for k in range(7): a = k * TAU / 7 + .4; stamp(S, 'orb', (math.cos(a) * r, math.sin(a) * r + .03, .08), I, .07 * r / .5, [RD, GO, SV][k % 3])
        stamp(S, 'bow', (0, -r, .11), I, .44, 0x9c101b)
    ringof(S, 'wrex', F, .42, 22, wx, R, (.75, 1.0))
    def cr(r):
        for k in range(9): a = k * TAU / 9; stamp(S, 'orb', (math.cos(a) * (r + .06), -.05, math.sin(a) * (r + .06)), I, .05, [RD, GO, SV][k % 3])
    ringof(S, 'crix', F, .48, 20, cr, R, (.75, 1.0), True)


def protos_g(S, R):
    F = ['ivy', 'euca']; I = np.eye(3); fl = [0xfffaf0, 0xf6d9d2, 0xfff3d8]
    garland(S, 'garg', F, 24, .30, lambda sag: [stamp(S, 'fl', (dx, -sag * (1 - (dx / 1.25) ** 2) + .05, .06), rot_ax('x', 1.0), 1.4, fl[i % 3]) for i, dx in enumerate((-1.0, -.55, -.1, .35, .8))], R, (.9, 1.3))
    ringof(S, 'wreg', F, .42, 13, lambda r: [stamp(S, 'fl', (math.cos(k * 2.4) * r, math.sin(k * 2.4) * r, .12), rot_ax('x', math.pi / 2), 2.2, fl[k % 3]) for k in range(7)], R, (1.0, 1.4))
    ringof(S, 'crig', F, .47, 13, lambda r: None, R, (.9, 1.25), True)


def rails_(S, g, R):
    nm = 'gar' + ('x' if g else 'g')
    for h in holes(1) + holes(2):
        f = h['f']; pts = [tuple(p) for p in h['pts']]; n = len(pts); ar = sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1] for i in range(n)); side = 1 if ar > 0 else -1
        for r, _ in rail_edges(pts, h['edges'], f):
            for a, b in zip(r[:-1], r[1:]):
                a, b = np.array(a, float), np.array(b, float); e = np.linalg.norm(b - a)
                if e < 1.2: continue
                u = (b - a) / e; m = np.array([-u[1], u[0]]) * side; k = max(1, round(e / 2.5)); w = e / k
                for i in range(k):
                    c = a + u * w * (i + .5) + m * .085; S.chunk = ck('g', f, *c); S.inst(nm, c[0], LEVEL[f] + 1.05, c[1], rot=rot_y(math.atan2(m[0], m[1])) @ np.diag([w / 2.5, 1, 1]), tint=(1, 1, 1))
                if g:
                    for i in range(int(e / .5)):
                        t = (i + .5) * .5; q = (t / w) % 1; p = a + u * t + m * .15; S.twinkle(p[0], LEVEL[f] + 1.05 - .34 * 4 * q * (1 - q) + R.uniform(-.05, .05), p[1], .062, 0xffcf86 if i % 5 else 0xff6a50, 1)
                    for i in range(int(e / 1.1)):
                        p = a + u * (i + .5) * 1.1 + m * .08
                        for j in range([3, 5, 2, 4][i % 4]): S.twinkle(p[0], LEVEL[f] - 1.0 - j * .2, p[1], .065, 0xfff0d8 if j % 2 else 0xffffff, 1.4)


def cord(S, x, y0, z, y1=ROOF + .9): S.mode = 'vx'; S.cyl('std', x, z, .004, y0, y1, seg=4, cap=False, **STEEL)


def voids_(S, g, R):
    for x0, z0, x1, z1 in L['voids']:
        zc, hw = (z0 + z1) / 2, (z1 - z0) / 2 - .7; n = max(1, int((x1 - x0) / 4.6))
        for i in range(n):
            x = x0 + (i + .5) * (x1 - x0) / n
            if 160 < x < 214: continue
            S.chunk = ck('h', 0, x, zc)
            if g:
                if i % 3 == 0:
                    for k in range(4): r = R.uniform(.20, .42); xx = x + (k - 1.5) * .85; z = zc + R.uniform(-hw, hw) * .8; y = R.uniform(8.4, 13.2); S.inst('orn' if k % 2 else 'ornm', xx, y + r, z, R.uniform(0, 6), r, tint=[RD, GO, SV, 0x8e0f1a][k]); cord(S, xx, y + r + .1, z)
                elif i % 3 == 1:
                    for k in range(3): y = 9.4 + k * 1.5; z = zc + (k - 1) * hw * .6; xx = x + (k - 1) * .8; S.inst('star', xx, y, z, R.uniform(-.4, .4) + math.pi / 2 * (k % 2), .52 + .1 * k); cord(S, xx, y + .5, z); S.twinkle(xx, y, z, .6, 0xffb347, .4)
                else:                          # 雪の結晶（細い金属の棒と光の粒）
                    y = R.uniform(9.6, 12.6); r = .95; w = R.uniform(-.5, .5) + math.pi / 2; A = rot_y(w); c = np.array([x, y, zc]); cord(S, x, y + r, zc); S.mode = 'vx'
                    for k in range(6):
                        a = k * TAU / 6 + math.pi / 6; d = A @ np.array([math.cos(a), math.sin(a), 0]); q = A @ np.array([-math.sin(a), math.cos(a), 0]); S.tube('std', [c, c + d * r], .020, 5, col=0xf3f6fa, rough=.3, metal=.6)
                        for t, l in ((.45, .30), (.72, .20)):
                            for s in (-1, 1): S.tube('std', [c + d * r * t, c + d * r * (t + l * .8) + q * s * l], .014, 4, col=0xf3f6fa, rough=.3, metal=.6)
                        for t in (.3, .6, 1.0): S.twinkle(*(c + d * r * t), .08, 0xe8f2ff, .8)
                    S.twinkle(*c, .2, 0xe8f2ff, .8)
                for yy in (5.05, 10.45):           # 吹き抜けをわたる電球
                    a, b = np.array([x - 1.8, yy, z0 + .1]), np.array([x + 1.8, yy, z1 - .1]); q = lambda t: a + (b - a) * t - np.array([0, 4 * t * (1 - t) * .5, 0]); S.tube('std', [q(t) for t in np.linspace(0, 1, 7)], .007, 4, col=0x24302a, rough=.6)
                    for k in range(13): S.twinkle(*(q(k / 12) - [0, .03, 0]), .085, 0xffd08a if k % 4 else 0xff6a50, 1)
            elif i % 2 == 0:                       # 白いガラスの玉の照明
                for k in range(5):
                    xx = x + (k - 2) * .72; z = zc + (1 if k % 2 else -1) * hw * R.uniform(.1, .7); y = R.uniform(8.4, 13); r = R.uniform(.13, .22); S.mode = 'no'; S.sphere('glow', (xx, y, z), r, 14, 9, col=(1.55, 1.38, 1.08)); S.mode = 'vx'; S.lathe('std', xx, z, [(.045, y + r - .01), (.045, y + r + .06), (0, y + r + .06)], seg=8, **BRASS); cord(S, xx, y + r + .05, z)
                S.light('point', (x, 11, zc), 60, (1, .88, .7), .5)
            else:                                  # つり鉢の緑
                for k in (-1, 1):
                    y = R.uniform(9.0, 12.2); z = zc + k * hw * .45; xx = x + k * .8; S.lathe('oak', xx, z, [(.10, y - .34), (.40, y - .22), (.52, y), (.49, y + .02), (.44, y - .06), (0, y - .06)], seg=20, s=.8, **OAK)
                    for j in range(5): S.inst(f'lv{j % 3}', xx + math.cos(j * 1.26) * .20, y + .16 + .05 * (j % 2), z + math.sin(j * 1.26) * .20, j * 1.3, .72, tint=(1, 1, 1))
                    for j in range(12): a = j / 12 * TAU; S.inst('ivy', xx + math.cos(a) * .50, y - .06 - .10 * (j % 3), z + math.sin(a) * .50, a, 1.5, tint=(1, 1, 1))
                    for a in (0, TAU / 3, TAU * 2 / 3): S.tube('std', [(xx + math.cos(a) * .5, y, z + math.sin(a) * .5), (xx, y + 1.3, z)], .004, 4, **STEEL)
                    cord(S, xx, y + 1.3, z)


def misc(S, g, R):
    w = 'x' if g else 'g'
    for r in RUNGS:
        for f in range(3):
            yc = ceil_y(f)
            for i, z in enumerate((34.6, 41.4, 48.2, 59.8, 66.6, 73.4)):
                S.chunk = ck('g', f, r[0] + 4, z)
                for sg in (-1, 1): S.inst('wre' + w, r[0] + 4, yc - .52, z + sg * .20, 0 if sg > 0 else math.pi, 1.0, tint=(1, 1, 1))
                for k in (-1, 1):
                    for sg in (-1, 1): S.inst('gar' + w, r[0] + 4 + k * 2.18, yc - .20, z + sg * .20, 0 if sg > 0 else math.pi, 1.3, tint=(1, 1, 1))
                if g:
                    for k in range(26): t = (k + .5) / 26; S.twinkle(r[0] + .3 + t * 7.4, yc - .24 - .44 * abs(math.sin(t * TAU)), z + (.24 if k % 2 else -.24), .075, 0xffcf86 if k % 6 else 0xfff3d8, 1)
    for x, z in L['columns']:
        if 160 < x < 214: continue
        for f in range(3): S.chunk = ck('g', f, x, z); S.inst('cri' + w, x, LEVEL[f] + 2.70, z, R.uniform(0, 6), 1.0, tint=(1, 1, 1)); g and [S.twinkle(x + math.cos(k * .9) * .56, LEVEL[f] + 2.70 + .06 * (k % 2), z + math.sin(k * .9) * .56, .06, 0xffcf86, 1) for k in range(7)]
    for u in L['shops']:                       # 店の看板のわきのリース
        if u['plaza'] or u['x1'] - u['x0'] < 6: continue
        f = u['f']; H = ceil_y(f) - LEVEL[f]; z = u['zf'] - u['s'] * .12; W = u['x1'] - u['x0']; q = .46
        for sg in (-1, 1): x = (u['x0'] + u['x1']) / 2 + sg * (W / 2 - q); S.chunk = ck('g', f, x, u['zf']); S.inst('wre' + w, x, LEVEL[f] + 3.2 + (H - 3.2) * .5, z, 0 if u['s'] < 0 else math.pi, .72, tint=(1, 1, 1))
    for f in range(3):                         # 旗
        yc = ceil_y(f); P = [(88, 36, SQ, SQ), (98, 50, SQ, SQ), (110, 62, SQ, SQ), (126, 82, SQ, SQ), *((x, z, 0, 1) for x, z in ((384.5, 40), (399.5, 40), (384.5, 54), (399.5, 60), (384.5, 74), (399.5, 80)) if f < 2)]
        for i, (x, z, nx, nz) in enumerate(P):
            S.chunk = ck('h', f, x, z); S.mode = 'vx'; tx, tz = nz, -nx; h = 1.75; wd = .75; y = yc - .5
            for yy, rr in ((y, .014), (y - h, .011)): S.tube('std', [(x - tx * (wd / 2 + .05), yy, z - tz * (wd / 2 + .05)), (x + tx * (wd / 2 + .05), yy, z + tz * (wd / 2 + .05))], rr, 6, **BRASS)
            for q in (-.28, .28): S.cyl('std', x + tx * q, z + tz * q, .004, y, yc, seg=4, cap=False, **STEEL)
            for sg in (1, -1): picture(S, 'poster', UVF[(i * 2 + f) % 8], (x + nx * sg * .004, y - h / 2, z + nz * sg * .004), (nx * sg, 0, nz * sg), wd, h - .02, rough=.85)


def ringlamps(S):
    """コートの天井からつる、輪の照明（どちらの季節も）"""
    A = [(80, 34.5, 1.5), (92, 44, 2.4), (103, 47, 1.5), (116, 66, 1.6), (122, 76, 2.4), (131, 84, 1.6)]; B = [(388, 30, 2), (397, 38, 1.5), (387, 66, 1.5), (397, 72, 2.2), (387, 82, 1.7)]; C = [(392, 98, 2.4)]
    for f in range(3):
        for x, z, r in A + (B if f < 2 else []) + C:
            y = ceil_y(f) - 1.05; S.chunk = ck('h', f, x, z); S.mode = 'vx'; n = 48; P = [(x + math.cos(i / n * TAU) * r, y, z + math.sin(i / n * TAU) * r) for i in range(n)]; w, h = .07, .13
            S.sweep('oak', P, [(w, 0), (w, h), (-w, h), (-w, 0)], closed=True, prof_closed=False, sharp=20, s=.7, **OAK); S.mode = 'no'; S.sweep('glow', P, [(-w, .008), (w, .008)], closed=True, prof_closed=False, col=(3.0, 2.7, 2.2)); S.mode = 'vx'
            for k in range(3): a = k / 3 * TAU + .5; S.cyl('std', x + math.cos(a) * r, z + math.sin(a) * r, .005, y + h, ceil_y(f), seg=4, cap=False, **STEEL)
            m = 6
            for k in range(m): a = (k + .5) / m * TAU; S.light('area', (x + math.cos(a) * r, y - .03, z + math.sin(a) * r), 36 * r, (1, .90, .74), r * TAU / m, size2=.14, ax=(-math.sin(a), 0, math.cos(a)))


def build(S):
    ringlamps(S); theme_green.protos(S); theme_xmas.protos(S); R = random.Random(5); protos_x(S, R); protos_g(S, R)
    for g in (True, False): S.theme = 'xmas' if g else 'green'; R = random.Random(41); rails_(S, g, R); voids_(S, g, R); misc(S, g, R)
    S.theme = 'all'
