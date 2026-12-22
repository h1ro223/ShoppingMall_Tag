# モール全体のお店の外がわ・トイレ・大型施設。看板の文字と店内の商品は、ゲーム側（script.js）で作る
# made by hiro/ヒロ
from mall import *
FRAMES = [('K', 0xffffff), ('W', 0xf4f2ee), ('D', 0xffffff), ('B', 0xffffff), ('K', 0xffffff), ('W', 0x3c4148)]
lum = lambda c: sum(a * b for a, b in zip(srgb(c), (.3, .59, .11)))
INFO = {}                                   # ゲームへわたす、看板の文字の置き場所


def style(u):
    """看板の帯の材質と、文字の色をきめる"""
    k = (u['id'] * 7 + u['f'] * 3) % 10; bg, fg = u['bg'], u['fg']; pale = lum(bg) > .55; tpl = u['tpl']
    if u['maj'] or k < 4 and not pale: return ('std', dict(col=bg, rough=.42)), fg, None
    neu = [('oak', dict(col=0xf7eee2, rough=.5, grain='x', s=.6)), ('std', dict(col=0xf5f3ee, rough=.45)), ('stone', dict(col=0xe9dfd0, rough=1.0, s=.6)), ('std', dict(col=0x2b2c2f, rough=.4)), ('std', dict(col=0xe4d8c6, rough=.6))]
    n = neu[(u['id'] * 3 + 1) % 5]
    if tpl in ('cafe', 'restaurant') and k % 2: n = neu[0]
    dark = n[1]['col'] == 0x2b2c2f
    if k >= 7: return n, fg, bg                 # 色の板をのせる
    ink = (0xfbf7ee if dark else bg if lum(bg) < .30 else fg if lum(fg) < .30 else 0x2f2c2a)
    return n, ink, None


def front(S, u):
    """店先：ガラス・細い枠・看板の帯・両はしの柱"""
    f, s, zf = u['f'], u['s'], u['zf']; y, yc = LEVEL[f], ceil_y(f); x0, x1 = u['x0'], u['x1']; xa, xb = x0 + (0 if x0 != 210 else -.1), x1 + (0 if x1 != 160 else .1); mx = (x0 + x1) / 2; Z = lambda d: zf + s * d; ns = (0, 0, -s); ch = ck('s', f, mx, zf); S.chunk = ch; S.mode = 'vx'
    fm, ft = FRAMES[(u['id'] * 5 + 2) % 6]; Bx = lambda a, h0, d0, b, h1, d1, m=fm, t=ft: bar(S, m, a, y + h0, Z(d0), b, y + h1, Z(d1), t); dA, dB = x0 + u['d0'], x0 + u['d1']; pw = .26; a, b = xa + pw, xb - pw
    for p, q in ((a, dA), (dB, b)):
        if q - p < .15: Bx(p, 0, .01, q, 3.2, .11); continue
        n = max(1, round((q - p) / 2.2)); Bx(p, 0, .01, q, .12, .11); Bx(p, 3.09, .01, q, 3.2, .11)
        for i in range(1, n): x = p + (q - p) * i / n; Bx(x - .011, .12, .02, x + .011, 3.09, .10)
        S.mode = 'no'
        for i in range(n): c, d = p + (q - p) * i / n + .012, p + (q - p) * (i + 1) / n - .012; S.quad('glass', [(c, y + .12, Z(.06)), (d, y + .12, Z(.06)), (d, y + 3.09, Z(.06)), (c, y + 3.09, Z(.06))], ns, col=0xffffff)
        S.mode = 'vx'
    for x in (dA, dB): Bx(x - .035, 0, -.01, x + .035, 3.2, .13)
    Bx(dA + .035, 3.08, .01, dB - .035, 3.2, .11); Bx(dA + .035, -.004, 0, dB - .035, .004, .12, 'S', 0xffffff)
    (m, kw), ink, board = style(u); H = yc - y; g = kw.get('col')
    n = max(1, round((xb - xa) / 6)); S.mode = 'lm'; S.dens = .8; S.quad(m, [(xa, y + 3.2, Z(-.07)), (xb, y + 3.2, Z(-.07)), (xb, yc, Z(-.07)), (xa, yc, Z(-.07))], ns, swap=kw.get('grain') == 'x', **{k: v for k, v in kw.items() if k != 'grain'}); S.mode = 'vx'
    for i in range(n): p, q = xa + (xb - xa) * i / n, xa + (xb - xa) * (i + 1) / n; S.quad('std', [(p, y + 3.2, Z(-.07)), (q, y + 3.2, Z(-.07)), (q, y + 3.2, Z(.42)), (p, y + 3.2, Z(.42))], (0, -1, 0), col=0xf0ede7, rough=.6)
    # 両はしの柱（石か、帯と同じ色）・巾木・帯の上下のふち
    pc = dict(col=0xe9dfd0, rough=1.0, s=.6) if u['id'] % 3 else None
    for p, q in ((xa, xa + pw), (xb - pw, xb)):
        if pc: S.box('stone', p, y + .14, Z(-.10), q, y + 3.2, Z(.16), skip='tb', **pc)
        else: S.box('std', p, y + .14, Z(-.10), q, y + 3.2, Z(.16), skip='tb', col=0x33322f if fm in 'KD' else 0xf1efea, rough=.45)
        Bx(p, 0, -.112, q, .14, .16, 'W', 0x3b3835)
    Bx(xa, 3.2, -.10, xb, 3.235, -.07, 'W', 0xdcd8d0); Bx(xa, H - .13, -.16, xb, H, -.07, 'W', 0xf6f4ef)
    S.mode = 'no'; z0, z1 = sorted((Z(-.005), Z(.03))); S.rect_y('glow', a + .2, z0, b - .2, z1, y + 3.197, up=False, col=(2.6, 2.2, 1.6)); S.mode = 'vx'
    n = max(1, int((xb - xa) / 3)); [S.light('area', (xa + (i + .5) * (xb - xa) / n, y + 3.17, Z(-.12)), 9 * (xb - xa) / n, LED, (xb - xa) / n * .8, size2=.06) for i in range(n)]
    # 文字：ゲーム側で置く。ここでは場所と、文字を照らす光だけ
    W = x1 - x0; hw = min(W * .72, 9.5) if u['maj'] else W * .74; yl = y + 3.2 + (H - 3.2) * .5; hh = min(.95 if u['maj'] else .62, (H - 3.2) * .46)
    if board: Bx(mx - hw / 2, yl - y - hh * .85, -.11, mx + hw / 2, yl - y + hh * .85, -.07, 'W', board)
    if u['x1'] - u['x0'] >= 6: hw = min(hw, (u['x1'] - u['x0'] - 2.1) / (.86 if board else 1))      # 両わきのリースに文字が重ならないように
    INFO[u['id']] = [round(mx, 3), round(yl, 3), round(Z(-.114 if board else -.074), 3), round(hw * (.86 if board else 1), 2), round(hh, 3), ink, -s]
    n = max(1, round(hw / 2)); [S.light('area', (mx - hw / 2 + (i + .5) * hw / n, yl + hh, Z(-.62)), 11, LED, .9, dir=(0, -.35, s), size2=.1) for i in range(n)]
    # つき出し看板の板（文字はゲーム側）
    c = u['bg']; x = xa + .42; Bx(x - .035, 2.56, -.20, x + .035, 3.02, -1.22, 'W', c); Bx(x - .012, 2.74, -.08, x + .012, 2.80, -.21, 'K')


def shell(S, u):
    """店の中の床・壁・天井・照明"""
    f, s, zf, zb = u['f'], u['s'], u['zf'], u['zb']; y = LEVEL[f]; a, b = u['x0'] + .1, u['x1'] - .1; D = abs(zb - zf); W = b - a; mx = (a + b) / 2; Z = lambda d: zf + s * d; yc = y + 4.0; S.chunk = ck('s', f, mx, zf); S.mode = 'lm'; tpl = u['tpl']; ns = (0, 0, -s)
    fl, fc, fs = dict(wood=('plank', u['ft'], 1.0), carpet=('fabric', u['ft'], .4)).get(u['fm'], ('tile', u['ft'], 1 / 2.4)); q = lambda d0, d1: (a, min(Z(d0), Z(d1)), b, max(Z(d0), Z(d1)))
    S.dens = .36; S.rect_y(fl, *q(.1, D - .1), y, True, s=fs, col=fc, rough=1.0)
    dark = (tpl in ('cafe', 'restaurant') and u['id'] % 3 == 0) or (tpl == 'apparel' and u['id'] % 7 == 2); cc = 0x4a443e if dark else 0xf4f2ee; wc = u['wall']; S.dens = .24
    cc = 0xdbe4f0 if fl == 'plank' and not dark else cc; S.rect_y('std', *q(.42, D - .1), yc, False, col=cc, rough=.9)      # 木の床の照り返しで赤くなりすぎないように
    # 奥の壁は店ごとに変える（木・色・白）
    bm = [('std', dict(col=wc, rough=.8)), ('oak', dict(col=0xf7eee2, rough=.5, s=.5)), ('std', dict(col=[0x59695f, 0x6d7d8c, 0x8c6a52, 0x40464e][u['id'] % 4], rough=.8)), ('stone', dict(col=0xe9dfd0, rough=1.0, s=.5))][(u['id'] * 3 + u['f']) % 4]
    S.quad(bm[0], [(a, y, Z(D - .1)), (b, y, Z(D - .1)), (b, yc, Z(D - .1)), (a, yc, Z(D - .1))], ns, **bm[1])
    for x, n in ((a, 1), (b, -1)): S.quad('std', [(x, y, Z(.16)), (x, y, Z(D - .1)), (x, yc, Z(D - .1)), (x, yc, Z(.16))], (n, 0, 0), col=wc, rough=.8)
    S.quad('std', [(a, y + 3.2, Z(.42)), (b, y + 3.2, Z(.42)), (b, yc, Z(.42)), (a, yc, Z(.42))], (0, 0, s), col=cc, rough=.8); S.dens = 1.0; S.mode = 'vx'
    # 照明：ダウンライト・線・スポットのレール・四角いパネルのどれか
    k = {'mobile': 3, 'goods': 1 if u['sub'] in ('drug', 'toys') else 0, 'cosme': 1, 'showcase': 0, 'books': 1}.get(tpl, [0, 2, 0, 2][u['id'] % 4]); nx = max(1, round(W / 3.2)); nz = max(2, round((D - 1.5) / 3.2)); P = 165 * (1.45 if dark else 1.2 if tpl in ('cafe', 'restaurant') else 1.0) * (W / nx) * ((D - 1) / nz) / 10; S.chunk = ck('i', f, mx, zf)
    for i in range(nx):
        x = a + W * (i + .5) / nx
        if k == 1: strip(S, x, Z(1.2), x, Z(D - .8), yc, .07, 0, 99, (2.4, 2.3, 2.15))
        if k == 2: bar(S, 'K', x - .017, yc - .03, Z(1.0), x + .017, yc, Z(D - .8))
        for j in range(nz):
            d = 1.0 + (D - 1.8) * (j + .5) / nz; S.light('area', (x, yc - .12, Z(d)), P, (1, .90, .77) if k != 3 else (1, .97, .93), 1.0, size2=1.0)
            if k == 0:
                for e in (-.7, .7): S.inst('dl', x + e * W / nx / 3.2 * 1.1, yc, Z(d))
            if k == 2: S.inst('spotm', x, yc - .03, Z(d - .5), math.pi / 2 * (1 if (i + j) % 2 else -1)); S.inst('spotm', x, yc - .03, Z(d + .5), math.pi / 2 * (-1 if (i + j) % 2 else 1))
            if k == 3: S.mode = 'no'; S.rect_y('glow', x - .6, Z(d) - .6, x + .6, Z(d) + .6, yc - .006, up=False, col=(1.9, 1.9, 1.85)); S.mode = 'vx'
    for i in range(max(1, round(W / 3))): S.light('area', (a + W * (i + .5) / max(1, round(W / 3)), yc - .15, Z(D - .75)), 60, LED, 2.4, dir=(0, -1, .7 * s), size2=.12)      # 奥の壁を洗う光
    decor(S, u, a, b, Z, D, y, wc)
    fx(S, u)


def deco_uv(i, wide, tpl):
    """店の種類に合った絵をえらぶ"""
    if wide: return ART['deY%d' % ([2, 0, 3, 5, 1] if tpl in ('cafe', 'restaurant', 'sweets') else [4, 1, 5, 3, 0])[i % 5]]
    return ART['deT%d' % ([2, 0, 1] if tpl in ('cafe', 'restaurant', 'sweets') else [3, 1, 4, 3, 0] if tpl in ('apparel', 'shoes', 'showcase') else [1, 4, 0, 1])[i % (3 if tpl in ('cafe', 'restaurant', 'sweets') else 4)]]


def decor(S, u, a, b, Z, D, y, wc):
    """横の壁の手前がわ（什器のない 0.4〜2.5m）と、飲食店の壁を飾る"""
    tpl, i, s = u['tpl'], u['id'], u['s']; eat = tpl in ('cafe', 'restaurant', 'sweets', 'furniture'); S.mode = 'vx'; S.chunk = ck('i', u['f'], (a + b) / 2, u['zf'])
    for k, (x, n) in enumerate(((a, 1), (b, -1))):
        F = lambda d0, d1, h0, h1, o=.0: [(x + n * o, y + h0, Z(d0)), (x + n * o, y + h0, Z(d1)), (x + n * o, y + h1, Z(d1)), (x + n * o, y + h1, Z(d0))]
        def panel(d0, d1, h0, h1, o, mat, **q):
            m = max(1, round((d1 - d0) / 2.5))
            for j in range(m): S.quad(mat, F(d0 + (d1 - d0) * j / m, d0 + (d1 - d0) * (j + 1) / m, h0, h1, o), (n, 0, 0), **q)
            for d, e in ((d0, -1), (d1, 1)): S.quad('std', [(x, y + h0, Z(d)), (x + n * o, y + h0, Z(d)), (x + n * o, y + h1, Z(d)), (x, y + h1, Z(d))], (0, 0, e * s), col=0x9a7c58, rough=.6)
            S.quad('std', [(x, y + h1, Z(d0)), (x + n * o, y + h1, Z(d0)), (x + n * o, y + h1, Z(d1)), (x, y + h1, Z(d1))], (0, 1, 0), col=0xb0916a, rough=.6)
        end = D - .3 if eat else 2.45
        if end < 1.6: continue
        if eat: panel(.35, end, 0, 1.05, .035, 'oak', col=[0xf7eee2, 0xb08c66, 0x7c5b41][i % 3], rough=.5, s=.6)
        elif i % 3 == 0: panel(.45, end, 0, 3.95, .03, 'oak', col=0xf7eee2, rough=.5, s=.6)
        frames = [1.45] if not eat else list(np.arange(1.7, end - .8, 2.3))
        for j, d in enumerate(frames):
            w, h = (1.1, 1.5) if not eat else [(.62, .82), (.95, .64), (.62, .82)][(j + i) % 3]; c = (x + n * (.045 if not eat else .02), y + (1.75 if not eat else 1.95), Z(d))
            fr = 0x232325 if (i + k) % 2 else 0xe9e4da; e = .035
            for q0, q1, h0, h1 in ((-w / 2 - e, w / 2 + e, h / 2, h / 2 + e), (-w / 2 - e, w / 2 + e, -h / 2 - e, -h / 2), (-w / 2 - e, -w / 2, -h / 2, h / 2), (w / 2, w / 2 + e, -h / 2, h / 2)): bar(S, 'W', x, c[1] + h0, Z(d + q0), c[0] + n * .012, c[1] + h1, Z(d + q1), tint=fr)
            S.mode = 'vx'; picture(S, 'art', deco_uv(i * 2 + j + k * 3, w > h, tpl), c, (n, 0, 0), w, h, rough=.5)


def fx(S, u):
    """什器：形はゲーム側で作るので、ここでは影と照り返しのためだけに置く"""
    S.mode = 'bk'; S.chunk = 'fx'
    Y = LEVEL[u['f']]
    for x0, y0, z0, x1, y1, z1, c in u['fx']: S.box('std', x0, Y + y0, z0, x1, Y + y1, z1, col=0x9a8f86 if c < 0 else c, rough=.8, skip='b')
    S.mode = 'vx'


def wc(S, w):
    f, s, zf, zb, x0, x1 = (w[k] for k in ('f', 's', 'zf', 'zb', 'x0', 'x1')); y = LEVEL[f]; yc = ceil_y(f); H = yc - y; Z = lambda d: zf + s * d; D = abs(zb - zf); dA, dB = x0 + w['d0'], x0 + w['d1']; mx = (x0 + x1) / 2; ch = ck('a', f, mx, zf); a, b = x0 + .1, x1 - .1; n = (0, -s)
    if not w['inA']:
        for p, q in ((x0, dA - .06), (dB + .06, x1)): wall(S, f, (p, zf), (q, zf), n, k=int(x0) + f, ribs=q - p > 2, post=False, col=0xece7de, chunk=ch)
        S.mode = 'vx'; S.chunk = ch
        S.quad('std', [(dA - .06, y + 2.6, zf), (dB + .06, y + 2.6, zf), (dB + .06, yc, zf), (dA - .06, yc, zf)], (0, 0, -s), col=0xece7de, rough=.75)
        for x in (dA, dB): bar(S, 'S', x - .06, y, Z(-.02), x + .06, y + 2.6, Z(.22))
        bar(S, 'S', dA + .06, y + 2.5, Z(-.02), dB - .06, y + 2.62, Z(.22))
    else:
        S.mode = 'vx'; S.chunk = ch
        for p, q in ((a, dA), (dB, b)): S.quad('std', [(p, y, zf), (q, y, zf), (q, y + 2.6, zf), (p, y + 2.6, zf)], (0, 0, -s), col=0xece7de, rough=.75)
        S.quad('std', [(x0, y + 2.6, zf), (x1, y + 2.6, zf), (x1, yc, zf), (x0, yc, zf)], (0, 0, -s), col=0xece7de, rough=.75)
        for x, k in ((x0, -1), (x1, 1)): S.quad('std', [(x, y, zf), (x, y, zb), (x, yc, zb), (x, yc, zf)], (k, 0, 0), col=0xece7de, rough=.75)
        S.quad('std', [(x0, y, zb), (x1, y, zb), (x1, yc, zb), (x0, yc, zb)], (0, 0, s), col=0xece7de, rough=.75)
    S.chunk = ck('s', f, mx, zf); S.mode = 'lm'; S.dens = .36; q = lambda d0, d1: (a, min(Z(d0), Z(d1)), b, max(Z(d0), Z(d1)))
    S.rect_y('tile', *q(0, D - .1), y + .004, True, s=1 / 2.4, col=0xe4e6e6, rough=1.0); S.dens = .24; S.rect_y('std', *q(.1, D - .1), y + 2.8, False, col=0xf4f4f2, rough=.9); K = dict(col=0xf0f1f0, rough=.5)
    S.quad('std', [(a, y, Z(D - .1)), (b, y, Z(D - .1)), (b, y + 2.8, Z(D - .1)), (a, y + 2.8, Z(D - .1))], (0, 0, -s), **K)
    for x, k in ((a, 1), (b, -1)): S.quad('std', [(x, y, Z(.2)), (x, y, Z(D - .1)), (x, y + 2.8, Z(D - .1)), (x, y + 2.8, Z(.2))], (k, 0, 0), **K)
    for p, q_ in ((a, dA), (dB, b)): S.quad('std', [(p, y, Z(.2)), (q_, y, Z(.2)), (q_, y + 2.8, Z(.2)), (p, y + 2.8, Z(.2))], (0, 0, s), **K)
    S.mode = 'vx'; S.chunk = ck('i', f, mx, zf); m = round((D - 1) / 2.6)
    for i in range(3):
        for j in range(m): x = a + (b - a) * (i + .5) / 3; d = .8 + (D - 1.4) * (j + .5) / m; S.inst('dl', x, y + 2.8, Z(d)); S.light('area', (x, y + 2.7, Z(d)), 62, (1, .95, .88), .5, size2=.5)


FLOOR = dict(books=('plank', 0xe8d6bb, 1.0), game=('gcar', 0xffffff, 1 / 2.4), cinema=('fabric', 0x6a1e2a, .4), super=('tile', 0xf6f4f0, 1 / 2.4), food=('tile', 0xffffff, 1 / 2.4), elec=('tile', 0xe9ebee, 1 / 2.4))


def anchor(S, u):
    f, k = u['f'], u['kind']; y, yc = LEVEL[f], ceil_y(f); x0, x1, z0, z1 = u['x0'], u['x1'], u['z0'], u['z1']; W = u['side'] == 'W'; X = x1 if W else x0; n = 1 if W else -1; S.chunk = f'b{f}' + ('0' if W else '1'); S.mode = 'lm'; dark = k in ('game', 'cinema'); fl, fc, fs = FLOOR[k]; wcol = 0x3a3346 if dark else 0xf0ece5
    S.dens = .26; S.rect_y(fl, x0, z0, x1 - (.0 if W else 0), z1, y, True, s=fs, col=fc, rough=1.0); S.dens = .15; S.rect_y('std', x0, z0, x1, z1, yc, False, col=0x2c2833 if dark else 0xf4f2ee, rough=.9)
    e = .1; B = X - n * e
    for p, m in (([(x0 if W else x1, z0), (x0 if W else x1, z1)], (n, 0)), ([(x0, z0 + e), (x1, z0 + e)], (0, 1)), ([(x0, z1 - e), (x1, z1 - e)], (0, -1))): (a, b), (c, d) = p; S.quad('std', [(a, y, b), (c, y, d), (c, yc, d), (a, yc, b)], (m[0], 0, m[1]), col=wcol, rough=.8)
    gaps = u['open']; e0 = z0
    for a, b in [*gaps, (z1, z1)]:                 # 入口のある壁のうらがわ
        if a > e0: S.quad('std', [(B, y, e0), (B, y, a), (B, yc, a), (B, yc, e0)], (-n, 0, 0), col=wcol, rough=.8)
        if b > a: S.quad('std', [(B, y + 3.6, a), (B, y + 3.6, b), (B, yc, b), (B, yc, a)], (-n, 0, 0), col=wcol, rough=.8)
        e0 = b
    if not W:                                     # 東の外に面した所のない部分はそのまま壁
        pass
    S.mode = 'vx'; S.dens = 1.0
    for a, b in gaps:                              # 入口の看板の帯・枠
        F = X + n * .25; m = max(1, round((b - a) / 6)); S.chunk = ck('a', f, X + n, (a + b) / 2)
        for i in range(m): p, q = a + (b - a) * i / m, a + (b - a) * (i + 1) / m; S.box('std', min(X - n * .2, F), y + 3.6, p, max(X - n * .2, F), yc, q, skip='tns' if 0 < i < m - 1 else 'tn' if i else 'ts' if m > 1 else 't', col=u['bg'], rough=.42)
        for z in (a, b): bar(S, 'S', X - n * .2, y, z - .06, X + n * .2, y + 3.6, z + .06)
        S.mode = 'no'; q = sorted((X + n * .10, X + n * .14)); S.rect_y('glow', q[0], a + .15, q[1], b - .15, y + 3.597, up=False, col=(2.6, 2.2, 1.6)); S.mode = 'vx'
        for i in range(m): S.light('area', (X, y + 3.55, a + (i + .5) * (b - a) / m), 40, LED, 4, size2=.2, ax=(0, 0, 1))
        for i in range(max(1, round((b - a) / 3))): S.light('area', (X + n * 1.0, yc - .2, a + (i + .5) * 3), 26, LED, 1.6, dir=(-n, -.5, 0), size2=.1)
    S.chunk = f'b{f}' + ('0' if W else '1')
    # 照明：まっすぐな線の列（暗い店は、色つきの線とスポット）
    if dark:
        cs = [(3.0, .5, 1.9), (.5, 1.7, 3.0), (2.6, 1.6, .4), (1.4, .7, 3.0)] if k == 'game' else [(2.6, 1.8, 1.0)] * 4
        for i, z in enumerate(np.arange(z0 + 4, z1 - 2, 6)):
            S.mode = 'no'; S.rect_y('glow', x0 + 2, z - .05, x1 - 2, z + .05, yc - .008, up=False, col=cs[i % 4]); S.mode = 'vx'
            for x in np.arange(x0 + 5, x1, 7): S.light('area', (x, yc - .1, z), 150, tuple(np.array(cs[i % 4]) / max(cs[i % 4])), 5, size2=.2); S.light('area', (x + 3, yc - .1, z + 3), 170, (1, .88, .74), .6, size2=.6); S.inst('dl', x + 3, yc, z + 3)
    else:
        for z in np.arange(z0 + 3, z1 - 1, 4.5):
            S.mode = 'no'; S.rect_y('glow', x0 + 1.5, z - .07, x1 - 1.5, z + .07, yc - .008, up=False, col=(2.3, 2.2, 2.05)); S.mode = 'vx'
            for x in np.arange(x0 + 3.5, x1 - 1, 5.5): S.light('area', (x, yc - .1, z), 190, (1, .93, .83), 5, size2=.25)
            for d in (-.13, .13): bar(S, 'W', x0 + 1.4, yc - .05, z + d - .02, x1 - 1.4, yc, z + d + .02, 0xd9d9d6)      # 線の照明の両わきの枠
            for i, x in enumerate(np.arange(x0 + 5, x1 - 2, 9)):                                                         # 空調の吹き出し口・感知器・スピーカー
                if z + 2.25 < z1 - 1: S.inst(('vent', 'sens', 'vent', 'spk')[(i + int(z)) % 4], x, yc, z + 2.25)
        for x in np.arange(x0 + 4.5, x1 - 2, 4.5): bar(S, 'W', x - .035, yc - .09, z0 + .3, x + .035, yc, z1 - .3, 0xe9e7e2)      # 天井の見切り（浅いはり）
    fx(S, u)


GRIDS = []         # 店内の明るさを調べた格子 [階, x0, z0, dx, dz, nx, nz]。ゲーム側で、什器と商品の明るさに使う


def probe(S):
    with S.new('pbU'): S.rect_y('std', -.05, -.05, .05, .05, 0, True)
    with S.new('pbS'): S.box('std', -.05, -.05, -.05, .05, .05, .05, skip='tb')
    GRIDS.clear(); R = [(u['f'], u['x0'], u['zf'], u['x1'], u['zb'], 3.0) for u in L['shops'] if not u['plaza']] + [(u['f'], u['x0'], u['z0'], u['x1'], u['z1'], 5.5) for u in L['anchors']]
    for i, (f, x0, za, x1, zb, st) in enumerate(R):
        z0, z1 = sorted((za, zb)); nx, nz = max(2, round((x1 - x0) / st)), max(2, round((z1 - z0) / st)); dx, dz = (x1 - x0) / nx, (z1 - z0) / nz; GRIDS.append([f, round(x0 + dx / 2, 3), round(z0 + dz / 2, 3), round(dx, 4), round(dz, 4), nx, nz]); S.chunk = f'~{i:03d}'
        for k in ('pbU', 'pbS'):
            for a in range(nz):
                for b in range(nx): S.inst(k, x0 + dx * (b + .5), LEVEL[f] + 2.62, z0 + dz * (a + .5))


def build(S):
    for u in L['shops']:
        if not u['plaza']: front(S, u); shell(S, u)
    for w in L['wcs']: wc(S, w)
    for u in L['anchors']: anchor(S, u)
    probe(S)
