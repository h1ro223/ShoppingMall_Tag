# モール全体のパック（assets/mall）を作る： python mall_build.py bake green|xmas l|d|v <作業フォルダ> [倍率] ／ export <作業フォルダ> ／ prev green|xmas <出力> <視点>
# made by hiro/ヒロ
import sys, os
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from lib import *
import bake, pack, mall, mall_shops, props, shops, theme_green, theme_xmas
THEME = os.path.exists(os.path.join(mall.HERE, 'mall_theme.py'))


def scene(out=True):
    S = Scene(); props.protos(S); shops.spot(S); mall.build(S); mall_shops.build(S)
    if THEME: import mall_theme; mall_theme.build(S)
    if out: mall.outside(S)
    return S


SHARED = {}


def tune(t):
    """階ごとの床の明るさをそろえる（広場パックの床とつながるように）"""
    out = []
    for f in range(3):
        for z in mall.zones(f): out.append((f'mf{f}{z[0]}', *TUNE[t][f]))
    out += [(k, 1.1, (1.75, 1.75, 1.8)) for k in SHARED if k[:2] == 'mc']
    return out


def adj(name, P, q):
    """ひな形の明るさの直し：木のリブと天井の木は、近くの5つのまん中の値にそろえる（むらを消す）。葉の飾りは少し明るく"""
    if name in ('rib', 'slat'):
        D = ((P[:, None, :] - P[None, :, :]) ** 2).sum(2) if len(P) < 3000 else None
        if D is not None and len(P) > 5: q = np.median(q[np.argsort(D, 1)[:, :7]], 1)
        return q * (1.9 if name == 'rib' else 1.6)
    if name == 'barW':                 # 大型店の天井のはりと照明の枠：下からの照り返しだけだと黒く見えるので、天井と同じくらいの明るさにする
        up = np.zeros(len(P), bool)
        for f in range(3): up |= np.abs(P[:, 1] - (mall.ceil_y(f) - .035)) < .03
        q = q.copy(); q[up] = np.maximum(q[up], np.array([.60, .58, .55]))
    return q * 1.9 if name[:3] in ('gar', 'wre', 'cri') else q


TUNE = dict(xmas=[(1.05, (1, 1, 1)), (1.4, (1, 1, 1)), (1.4, (1, 1, 1))], green=[(1.05, (1, 1, 1)), (.95, (1, 1, 1)), (.95, (1, 1, 1))])

if __name__ == '__main__':
    bake.shell = pack.shell = lambda s: None; pack.LW = pack.LH = 2048; pack.REF, pack.NS, pack.CLIP, pack.LMAX = 4, 14, 1.6, 1.15; a = sys.argv; S = scene(a[1] != 'export'); SHARED.update(S.shared); pack.ADJ, pack.FILL = adj, .8
    pack.layout.__defaults__ = (2048, 2048)
    V = [(k, sum(b.n for q, b in S.b.items() if q[3] == k), sum(sum(len(i) for i in b.I) for q, b in S.b.items() if q[3] == k)) for k in ('lm', 'vx', 'no', 'bk')]; print(V, 'insts', sum(len(v) for v in S.insts.values()), 'lights', len(S.lights), 'charts', len(S.charts), flush=True)
    if a[1] == 'prev':
        VW = eval(open(a[4]).read()); os.makedirs(a[3], exist_ok=True); bake.preview(S, a[2], [v for v in VW if len(a) < 6 or v[0] in a[5].split(',')], a[3], int(os.environ.get('W', 640)), int(os.environ.get('H', 360)), int(os.environ.get('SPP', 12)))
    if a[1] == 'bake':
        pack.TMP = a[4]; k = float(a[5]) if len(a) > 5 else 1; pack.bake(S, a[2], a[4], max(1, int(48 * k)), max(1, int(96 * k)), a[3])
    if a[1] == 'export':
        import re, gzip, json
        raw = [json.loads((lambda d: d[4:4 + int.from_bytes(d[:4], 'little')])(gzip.open(f'{mall.HERE}/../plaza/{p}.bin').read())) for p in ('all', 'green', 'xmas')]; have = [{m['c'][1:] for m in r['meshes'] if m['c'][0] == '@'} for r in raw]
        pack.export(S, os.path.join(mall.HERE, '..', 'mall'), a[2], skip=set().union(*have, {'pbU', 'pbS'}), extra=dict(shops=mall_shops.INFO, grids=mall_shops.GRIDS, art={k: [round(q, 5) for q in v] for k, v in mall.ART.items() if k[:2] == 'de'}), tune=tune, themes=(a[3].split(',') if len(a) > 3 else ('green', 'xmas')))
