# 看板・案内・商品ラベルの絵を1枚にまとめる → art.webp。置き場所は ART['名前'] で取り出す
# made by hiro/ヒロ
import os, json
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); FONT = os.environ.get('PLAZA_FONT', '')
W = H = 2048
_p = [0, 0, 0]; ART = {}; _im = Image.new('RGB', (W, H), (255, 255, 255)); _d = ImageDraw.Draw(_im)


def F(n, wt='700Bold'): return ImageFont.truetype(f'{FONT}/expo-google-fonts-zen-kaku-gothic-new-0.4.2/package/{wt}/ZenKakuGothicNew_{wt}.ttf', n)


def cell(name, w, h, bg):
    if _p[0] + w > W: _p[0] = 0; _p[1] += _p[2] + 4; _p[2] = 0
    x, y = _p[0], _p[1]; assert y + h <= H, name; _p[0] += w + 4; _p[2] = max(_p[2], h); _d.rectangle((x, y, x + w - 1, y + h - 1), fill=bg)
    ART[name] = ((x + 1.5) / W, (y + h - 1.5) / H, (x + w - 1.5) / W, (y + 1.5) / H); return x, y


def text(x, y, s, f, col, a='mm'): _d.text((x, y), s, font=f, fill=col, anchor=a)


def arrow(cx, cy, s, a, col):
    import math
    R = lambda x, y: (cx + (x * math.cos(a) - y * math.sin(a)) * s, cy + (x * math.sin(a) + y * math.cos(a)) * s)
    _d.line([R(-.45, 0), R(.4, 0)], fill=col, width=max(3, int(s * .13))); _d.line([R(.05, -.38), R(.44, 0), R(.05, .38)], fill=col, width=max(3, int(s * .13)), joint='curve')


def pict(x, y, s, kind, col, bg):
    """案内の絵文字（自作）"""
    r = lambda a, b, c, d, q=0: _d.rounded_rectangle((x + a * s, y + b * s, x + c * s, y + d * s), q * s, fill=col)
    e = lambda a, b, q: _d.ellipse((x + (a - q) * s, y + (b - q) * s, x + (a + q) * s, y + (b + q) * s), fill=col)
    if kind == 'wc':
        e(.27, .16, .09); r(.17, .28, .37, .62, .05); r(.19, .6, .26, .92); r(.28, .6, .35, .92); _d.line((x + .5 * s, y + .1 * s, x + .5 * s, y + .92 * s), fill=col, width=max(2, int(.03 * s)))
        e(.73, .16, .09); _d.polygon([(x + .73 * s, y + .26 * s), (x + .88 * s, y + .66 * s), (x + .58 * s, y + .66 * s)], fill=col); r(.65, .64, .72, .92); r(.74, .64, .81, .92)
    if kind == 'esc':
        _d.line([(x + .08 * s, y + .84 * s), (x + .28 * s, y + .84 * s), (x + .72 * s, y + .4 * s), (x + .92 * s, y + .4 * s)], fill=col, width=int(.11 * s), joint='curve'); e(.44, .2, .08); r(.38, .3, .5, .56, .04)
    if kind == 'ev':
        _d.rounded_rectangle((x + .14 * s, y + .3 * s, x + .86 * s, y + .94 * s), .04 * s, outline=col, width=int(.06 * s))
        for q in (.32, .5, .68): e(q, .45, .06); r(q - .07, .53, q + .07, .84, .03)
        _d.polygon([(x + .36 * s, y + .08 * s), (x + .28 * s, y + .22 * s), (x + .44 * s, y + .22 * s)], fill=col); _d.polygon([(x + .64 * s, y + .22 * s), (x + .56 * s, y + .08 * s), (x + .72 * s, y + .08 * s)], fill=col)
    if kind == 'i': e(.5, .5, .42); _d.text((x + .5 * s, y + .5 * s), 'i', font=F(int(.62 * s), '900Black'), fill=bg, anchor='mm')
    if kind == 'exit':
        e(.56, .17, .085); _d.line([(x + .52 * s, y + .3 * s), (x + .44 * s, y + .58 * s), (x + .6 * s, y + .72 * s), (x + .56 * s, y + .94 * s)], fill=col, width=int(.11 * s), joint='curve'); _d.line([(x + .44 * s, y + .58 * s), (x + .3 * s, y + .74 * s), (x + .12 * s, y + .74 * s)], fill=col, width=int(.1 * s), joint='curve')
        _d.line([(x + .52 * s, y + .32 * s), (x + .3 * s, y + .36 * s), (x + .22 * s, y + .5 * s)], fill=col, width=int(.07 * s), joint='curve'); _d.line([(x + .52 * s, y + .32 * s), (x + .7 * s, y + .46 * s), (x + .84 * s, y + .42 * s)], fill=col, width=int(.07 * s), joint='curve')


def make():
    DK, WH = (38, 40, 44), (250, 249, 246)
    for f in (1, 2, 3):
        x, y = cell(f'col{f}', 128, 168, (245, 243, 238)); text(x + 56, y + 84, str(f), F(150), (86, 72, 58)); text(x + 108, y + 122, 'F', F(56), (86, 72, 58))
    x, y = cell('exit', 330, 168, (0, 138, 78)); pict(x + 12, y + 10, 148, 'exit', WH, None); text(x + 244, y + 56, '非常口', F(46), WH); text(x + 244, y + 112, 'EXIT', F(44), WH)
    x, y = cell('hydrant', 200, 168, (178, 32, 28)); text(x + 100, y + 84, '消火栓', F(58), WH)
    x, y = cell('staff', 330, 168, (240, 239, 235)); text(x + 165, y + 64, 'STAFF ONLY', F(46), DK); text(x + 165, y + 118, '関係者以外立入禁止', F(28, '500Medium'), DK)
    for nm, L in (('dirN', [('esc', 'エスカレーター', -math_pi / 2), ('ev', 'エレベーター', -math_pi / 2)]), ('dirS', [('esc', 'エスカレーター', -math_pi / 2), ('i', 'インフォメーション', -math_pi / 2)])):
        x, y = cell(nm, 672, 168, DK)
        for i, (p, t, a) in enumerate(L):
            q = x + 14 + i * 328; pict(q, y + 36, 88, p, WH, DK); text(q + 206, y + 58, t, F(29 if len(t) < 9 else 23), WH); arrow(q + 206, y + 116, 58, a, (255, 205, 90))
            if i: _d.line((q - 8, y + 24, q - 8, y + 144), fill=(110, 112, 118), width=2)
    for nm, a, b, c in (('mallN', '北モール', 'NORTH MALL', (43, 110, 82)), ('mallS', '南モール', 'SOUTH MALL', (178, 84, 48))):
        x, y = cell(nm, 660, 200, WH); _d.rectangle((x, y, x + 26, y + 199), fill=c); text(x + 340, y + 78, a, F(96), DK); text(x + 340, y + 160, b, F(38, '500Medium'), c)
    x, y = cell('info', 700, 200, (244, 238, 228)); pict(x + 24, y + 40, 120, 'i', (90, 64, 48), (244, 238, 228)); text(x + 420, y + 78, 'INFORMATION', F(66), (70, 52, 40)); text(x + 420, y + 146, 'インフォメーション', F(36, '500Medium'), (110, 88, 72))
    # フロアガイドの画面
    x, y = cell('guide', 360, 640, (18, 24, 34)); text(x + 180, y + 40, 'フロアガイド', F(36), WH); text(x + 180, y + 74, 'FLOOR GUIDE', F(18, '500Medium'), (150, 170, 190))
    for i, (fl, c, L) in enumerate(((3, (70, 130, 190), ('シネマ', 'ゲーム', 'キッズ')), (2, (210, 130, 60), ('フードコート', 'ファッション', '書籍')), (1, (60, 150, 110), ('スーパー', '雑貨', 'カフェ')))):
        q = y + 104 + i * 174; _d.rounded_rectangle((x + 16, q, x + 344, q + 162), 10, fill=(34, 42, 56)); _d.rounded_rectangle((x + 16, q, x + 74, q + 162), 10, fill=c); text(x + 45, q + 80, f'{fl}F', F(34), WH)
        for j, (a, w, h) in enumerate(((0, 70, 60), (76, 90, 60), (172, 78, 60), (0, 110, 62), (116, 60, 62), (182, 68, 62))): _d.rectangle((x + 84 + a, q + 12 + (j // 3) * 74, x + 84 + a + w, q + 12 + (j // 3) * 74 + h), fill=tuple(int(v * (.55 + .12 * (j % 4))) for v in c))
        for j, t in enumerate(L): text(x + 130 + j * 86, q + 146, t, F(13), WH)
    # 商品のラベル・値札・本の背・ポップ
    for i, (t, u) in enumerate((('化粧水', '敏感肌用 200ml'), ('乳液', '敏感肌用 200ml'), ('シャンプー', '400ml'), ('ハンドソープ', '250ml'), ('ボディミルク', '250ml'), ('アロマオイル', '30ml'), ('洗剤', '500ml'), ('緑茶', '20包'))):
        x, y = cell(f'lb{i}', 120, 160, (246, 243, 236)); text(x + 60, y + 34, t, F(20 if len(t) < 6 else 18), (70, 50, 44)); text(x + 60, y + 60, u, F(12, '500Medium'), (110, 96, 88))
        for k in range(4): _d.line((x + 18, y + 86 + k * 10, x + 102 - (k * 17) % 34, y + 86 + k * 10), fill=(190, 182, 172), width=3)
        for k in range(16): _d.line((x + 34 + k * 3.4, y + 130, x + 34 + k * 3.4, y + 150), fill=(70, 60, 56), width=1 + (k * 7 % 3 == 0))
    for i, (t, p) in enumerate((('オーガニックコットン', '1,990'), ('木製ボックス', '2,490'), ('アロマ', '890'), ('ウールニット', '4,990'), ('収納ケース', '1,290'), ('タオル', '690'))):
        x, y = cell(f'pr{i}', 200, 120, (255, 254, 250)); text(x + 100, y + 28, t, F(18), (122, 31, 43)); text(x + 92, y + 78, p, F(48), (50, 46, 44)); text(x + 176, y + 90, '円', F(20), (50, 46, 44))
    for i, (t, c) in enumerate((('SALE', (196, 32, 40)), ('NEW', (32, 104, 84)), ('2点で10%OFF', (212, 148, 40)), ('WINTER', (52, 74, 112)))):
        x, y = cell(f'pop{i}', 300, 170, c); text(x + 150, y + 78, t, F(74 if len(t) < 7 else 40), WH); text(x + 150, y + 140, 'RECOMMEND', F(20, '500Medium'), WH)
    x, y = cell('noren', 420, 300, (122, 31, 43)); text(x + 210, y + 118, '無地良品', F(92), WH); text(x + 210, y + 210, '素材を生かした、くらしの道具', F(24, '500Medium'), WH)
    # 本の背（12冊）
    import random; R = random.Random(4); C = [(214, 206, 190), (120, 60, 52), (62, 84, 96), (190, 160, 110), (90, 104, 82), (232, 228, 218), (48, 50, 56), (170, 96, 70)]
    x, y = cell('books', 512, 200, (200, 190, 175)); q = 0
    T = ['くらし', '木の家', '旅', '料理', '庭', 'LIFE', '器', '手しごと', 'DESIGN', '北欧', '布', '珈琲', '花', '本棚', '森']
    while q < 512:
        w = min(R.randint(24, 46), 512 - q); c = R.choice(C); _d.rectangle((x + q, y, x + q + w - 1, y + 199), fill=c); _d.line((x + q, y, x + q, y + 199), fill=tuple(int(v * .6) for v in c), width=2); fg = WH if sum(c) < 420 else DK
        for j, ch in enumerate(R.choice(T)): text(x + q + w / 2, y + 34 + j * 22, ch, F(18), fg)
        q += w
    # 店の中に飾る写真ふうの絵（グラデーションの風景）
    for i, (a, b, c) in enumerate((((226, 214, 196), (170, 150, 126), (110, 96, 82)), ((206, 216, 218), (150, 166, 164), (92, 108, 100)), ((240, 226, 214), (214, 170, 150), (150, 92, 80)))):
        x, y = cell(f'pic{i}', 300, 300, a)
        for k in range(300): t = k / 299; _d.line((x, y + k, x + 299, y + k), fill=tuple(int(a[j] + (b[j] - a[j]) * t) for j in range(3)))
        import math as m
        for l in range(3): _d.polygon([(x, y + 299)] + [(x + k, y + 170 + l * 40 + 22 * m.sin(k / (38 + l * 9) + i + l * 2) + 9 * m.sin(k / 13 + l)) for k in range(0, 300, 3)] + [(x + 299, y + 299)], fill=tuple(int(b[j] + (c[j] - b[j]) * (l + 1) / 3) for j in range(3)))
    pictures(); out = os.path.join(HERE, '..', 'plaza', 'tex'); os.makedirs(out, exist_ok=True); _im.save(f'{out}/art.webp', quality=90, method=6); json.dump(ART, open(os.path.join(HERE, 'art.json'), 'w')); print('art', _p, os.path.getsize(f'{out}/art.webp') // 1024, 'KB')


def pictures():
    """お店の壁に飾る絵（たて5枚・よこ6枚）。4倍の大きさでかいて縮める"""
    import math as m
    global _d
    K = 4; keep = _d
    def begin(nm, w, h, bg):
        global _d
        _d = keep; x, y = cell(nm, w, h, bg); im = Image.new('RGB', (w * K, h * K), bg); return im, ImageDraw.Draw(im), x, y
    def end(im, x, y): _im.paste(im.resize((im.size[0] // K, im.size[1] // K), Image.LANCZOS), (x, y))
    W0, H0 = 240 * K, 320 * K; P = lambda *q: [(a * K, b * K) for a, b in q]
    def leaf(d, x, y, a, L, w, c):         # 1まいの葉
        n = 14; up = [(t / n, m.sin(t / n * m.pi) ** .8 * w) for t in range(n + 1)]; pts = [(u * L, v) for u, v in up] + [(u * L, -v) for u, v in up[::-1]]; ca, sa = m.cos(a), m.sin(a)
        d.polygon([((x + u * ca - v * sa) * K, (y + u * sa + v * ca) * K) for u, v in pts], fill=c)
        d.line([(x * K, y * K), ((x + L * ca) * K, (y + L * sa) * K)], fill=tuple(int(v * .8) for v in c), width=3)
    im, d, x, y = begin('deT0', 240, 320, (243, 238, 228))                                # 葉の絵
    d.line([(120 * K + 14 * K * m.sin(t / 40), (290 - t * 2.3) * K) for t in range(101)], fill=(88, 104, 78), width=7)
    for i in range(9):
        t = 12 + i * 10; X, Y = 120 + 14 * m.sin(t / 40), 290 - t * 2.3
        for sg in (-1, 1): leaf(d, X, Y, -m.pi / 2 + sg * (1.05 - i * .05), 78 - i * 5, 13 - i * .7, [(88, 112, 84), (122, 140, 104), (68, 92, 74)][(i + (sg > 0)) % 3])
    end(im, x, y)
    im, d, x, y = begin('deT1', 240, 320, (238, 226, 208))                                # 半円と丸
    d.ellipse((70 * K, 40 * K, 170 * K, 140 * K), fill=(206, 112, 72)); d.pieslice((30 * K, 150 * K, 210 * K, 330 * K), 180, 360, fill=(62, 84, 96)); d.pieslice((58 * K, 178 * K, 182 * K, 302 * K), 180, 360, fill=(214, 176, 110)); d.pieslice((86 * K, 206 * K, 154 * K, 274 * K), 180, 360, fill=(238, 226, 208)); d.rectangle((30 * K, 240 * K, 210 * K, 252 * K), fill=(120, 70, 58)); end(im, x, y)
    im, d, x, y = begin('deT2', 240, 320, (56, 46, 42))                                   # コーヒー
    d.ellipse((50 * K, 196 * K, 190 * K, 226 * K), fill=(120, 102, 88)); d.polygon(P((74, 140), (166, 140), (154, 196), (138, 210), (102, 210), (86, 196)), fill=(242, 236, 226)); d.ellipse((74 * K, 130 * K, 166 * K, 150 * K), fill=(226, 218, 206)); d.ellipse((80 * K, 133 * K, 160 * K, 148 * K), fill=(110, 66, 40)); d.arc((152 * K, 146 * K, 188 * K, 190 * K), -90, 110, fill=(242, 236, 226), width=9 * K)
    for q in (100, 120, 140): d.line([((q + 6 * m.sin(t / 9)) * K, (120 - t) * K) for t in range(52)], fill=(168, 150, 134), width=9)
    d.text((120 * K, 262 * K), 'COFFEE', font=F(34 * K), fill=(242, 236, 226), anchor='mm'); d.text((120 * K, 290 * K), 'FRESH ROASTED', font=F(12 * K, '500Medium'), fill=(190, 172, 154), anchor='mm'); end(im, x, y)
    im, d, x, y = begin('deT3', 240, 320, (222, 212, 204))                                # ワンピース
    d.ellipse((36 * K, 52 * K, 204 * K, 220 * K), fill=(236, 228, 220)); d.line(P((84, 82), (120, 66), (156, 82)), fill=(90, 78, 70), width=9); d.arc((112 * K, 48 * K, 128 * K, 66 * K), 150, 400, fill=(90, 78, 70), width=8)
    d.polygon(P((98, 80), (110, 92), (130, 92), (142, 80), (154, 88), (144, 138), (176, 246), (64, 246), (96, 138), (86, 88)), fill=(150, 64, 66)); d.polygon(P((95, 136), (145, 136), (146, 144), (94, 144)), fill=(92, 38, 42))
    for q in (-24, -9, 8, 23): d.line(P((120 + q * .5, 150), (120 + q * 1.7, 242)), fill=(126, 50, 54), width=6)
    d.text((120 * K, 280 * K), 'NEW COLLECTION', font=F(18 * K), fill=(90, 74, 66), anchor='mm'); end(im, x, y)
    im, d, x, y = begin('deT4', 240, 320, (196, 34, 42))                                  # セール
    d.ellipse((30 * K, 60 * K, 210 * K, 240 * K), fill=(250, 246, 240)); d.text((120 * K, 132 * K), 'SALE', font=F(60 * K, '900Black'), fill=(196, 34, 42), anchor='mm'); d.text((120 * K, 184 * K), '最大50%OFF', font=F(24 * K), fill=(60, 44, 42), anchor='mm'); d.text((120 * K, 280 * K), 'おすすめ商品', font=F(26 * K), fill=(250, 246, 240), anchor='mm'); end(im, x, y)
    def grad(im, a, b):
        d = ImageDraw.Draw(im); w, h = im.size
        for k in range(h): t = k / h; d.line((0, k, w, k), fill=tuple(int(a[j] + (b[j] - a[j]) * t) for j in range(3)))
        return d
    im, d, x, y = begin('deY0', 300, 200, (0, 0, 0)); d = grad(im, (240, 206, 170), (214, 130, 104)); d.ellipse((190 * K, 50 * K, 240 * K, 100 * K), fill=(252, 236, 208))      # 夕やけの海
    d.rectangle((0, 118 * K, 300 * K, 200 * K), fill=(78, 104, 122)); [d.line((R * K, (124 + i * 7) * K, (R + 60 + i * 5) * K, (124 + i * 7) * K), fill=(224, 176, 142), width=7) for i, R in enumerate((180, 172, 190, 160, 176, 150, 182, 140, 168, 156))]; end(im, x, y)
    im, d, x, y = begin('deY1', 300, 200, (0, 0, 0)); d = grad(im, (214, 226, 230), (240, 234, 222))                                                                        # 街なみ
    import random; R = random.Random(3)
    for l, c in enumerate(((176, 192, 198), (132, 152, 162), (82, 100, 114))):
        q = -6
        while q < 300: w = R.randint(18, 40); h = R.randint(50, 110) - l * 18; d.rectangle((q * K, (200 - h) * K, (q + w) * K, 200 * K), fill=c); [d.rectangle(((q + 4 + a * 7) * K, (200 - h + 6 + b * 10) * K, (q + 7 + a * 7) * K, (200 - h + 11 + b * 10) * K), fill=(244, 226, 180)) for a in range(max(1, (w - 6) // 7)) for b in range(h // 12) if R.random() < .45 and l]; q += w + R.randint(0, 5)
    end(im, x, y)
    im, d, x, y = begin('deY2', 300, 200, (248, 244, 236))                                                                                                                  # ごはん
    d.ellipse((60 * K, 34 * K, 240 * K, 172 * K), fill=(214, 206, 194)); d.ellipse((66 * K, 30 * K, 234 * K, 164 * K), fill=(64, 80, 92)); d.ellipse((80 * K, 42 * K, 220 * K, 152 * K), fill=(232, 196, 132))
    for i in range(16): a = i * 2.4; r = 8 + i * 2.6; X, Y = 150 + m.cos(a) * r * 1.2, 97 + m.sin(a) * r; e = 9 + i % 3 * 3; d.ellipse(((X - e) * K, (Y - e * .8) * K, (X + e) * K, (Y + e * .8) * K), fill=[(196, 70, 48), (110, 146, 74), (246, 236, 214), (222, 150, 60)][i % 4])
    end(im, x, y)
    im, d, x, y = begin('deY3', 300, 200, (36, 58, 66))                                                                                                                     # 山
    d.ellipse((206 * K, 26 * K, 246 * K, 66 * K), fill=(238, 226, 196)); d.polygon(P((0, 170), (84, 60), (150, 142), (200, 86), (300, 176), (300, 200), (0, 200)), fill=(92, 124, 128)); d.polygon(P((84, 60), (64, 86), (80, 94), (90, 84), (104, 92), (106, 87)), fill=(238, 238, 232)); d.polygon(P((200, 86), (184, 104), (198, 108), (206, 102), (222, 108)), fill=(238, 238, 232)); d.polygon(P((0, 186), (120, 150), (300, 190), (300, 200), (0, 200)), fill=(56, 84, 82)); end(im, x, y)
    im, d, x, y = begin('deY4', 300, 200, (246, 240, 230))                                                                                                                  # 新商品
    d.rectangle((0, 0, 110 * K, 200 * K), fill=(44, 96, 84)); [d.rounded_rectangle(((22 + i * 24) * K, (150 - q) * K, (40 + i * 24) * K, 150 * K), 5 * K, fill=c) for i, (q, c) in enumerate(((70, (240, 232, 214)), (94, (222, 176, 104)), (56, (206, 118, 88))))]
    d.text((206 * K, 82 * K), 'NEW', font=F(50 * K, '900Black'), fill=(44, 96, 84), anchor='mm'); d.text((206 * K, 128 * K), '新商品 入荷', font=F(24 * K), fill=(70, 58, 50), anchor='mm'); end(im, x, y)
    im, d, x, y = begin('deY5', 300, 200, (232, 216, 212))                                                                                                                  # 丸い花
    for i, (X, Y, r, c) in enumerate(((76, 84, 40, (206, 120, 112)), (158, 62, 32, (238, 196, 120)), (226, 98, 38, (156, 92, 108)), (128, 126, 26, (244, 236, 226)))):
        d.line(((X * K, Y * K), (150 * K, 230 * K)), fill=(96, 112, 86), width=9)
        for k in range(9): a = k * m.tau / 9; e = r * .42; d.ellipse(((X + m.cos(a) * r * .6 - e) * K, (Y + m.sin(a) * r * .6 - e) * K, (X + m.cos(a) * r * .6 + e) * K, (Y + m.sin(a) * r * .6 + e) * K), fill=c)
        e = r * .3; d.ellipse(((X - e) * K, (Y - e) * K, (X + e) * K, (Y + e) * K), fill=(96, 62, 52))
    end(im, x, y)
    _d = keep


math_pi = 3.14159265
if __name__ == '__main__': make()
else: ART.update(json.load(open(os.path.join(HERE, 'art.json'))))
