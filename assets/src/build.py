# 使い方： python build.py bake green|xmas l|d|v <作業フォルダ> [細かさの倍率] ／ python build.py export <作業フォルダ>
# made by hiro/ヒロ
import sys, os
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, importlib, pickle
from lib import *
import pack
PARTS = ['arch', 'props', 'shops', 'theme_green', 'theme_xmas']


def scene():
    S = Scene()
    for m in PARTS:
        if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), m + '.py')): importlib.import_module(m).build(S)
    return S


if __name__ == '__main__':
    S = scene(); print('verts', sum(b.n for b in S.b.values()), 'tris', sum(sum(len(i) for i in b.I) for b in S.b.values()), 'lights', len(S.lights), 'charts', len(S.charts), flush=True)
    if sys.argv[1] == 'bake':
        pack.TMP = sys.argv[4]; k = float(sys.argv[5]) if len(sys.argv) > 5 else 1
        pack.bake(S, sys.argv[2], sys.argv[4], max(1, int(48 * k)), max(1, int(96 * k)), sys.argv[3])
    else: pack.export(S, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'plaza'), sys.argv[2])
