# Poly Haven（CC0）のモデルを読みこんで、軽くして、使いやすい形にする。結果はためておく
# made by hiro/ヒロ
import os, bpy
from lib import *
SRC = os.environ.get('PLAZA_SRC', '')          # 素材を置いたフォルダ（mdl/ と tex/）
CACHE = os.environ.get('PLAZA_CACHE', '/tmp/plaza_cache')


def load(name, tris, objs=None, mats=None, cell=None):
    """tris=目標の三角形の数 objs/mats=名前の一部で選ぶ cell=(列,行,分割) 画像をまとめた時の位置。足もとを原点にそろえる"""
    key = '_'.join([name, str(tris), str(objs), str(mats)]).replace(' ', '').replace("'", ''); fp = f'{CACHE}/{key}.npz'
    if not os.path.exists(fp):
        os.makedirs(CACHE, exist_ok=True); sc0 = bpy.context.window.scene if bpy.context.window else None
        before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{SRC}/mdl/{name}/{name}.gltf'); new = [o for o in bpy.data.objects if o not in before]
        P, N, U, I, K = [], [], [], [], []; n = 0; sel = [o for o in new if o.type == 'MESH' and (not objs or any(q in o.name for q in objs)) and (not mats or any(q in (o.data.materials[0].name if o.data.materials else '') for q in mats))]
        tot = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in sel)
        for o in sel:
            if tris < tot: m = o.modifiers.new('d', 'DECIMATE'); m.ratio = max(.002, tris / tot); m.use_collapse_triangulate = True
        dg = bpy.context.evaluated_depsgraph_get()
        for o in sel:
            e = o.evaluated_get(dg); me = e.to_mesh(); me.calc_loop_triangles(); nl = len(me.loops)
            co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi); no = np.empty(nl * 3); me.corner_normals.foreach_get('vector', no)
            uv = np.zeros(nl * 2)
            if me.uv_layers: me.uv_layers[0].data.foreach_get('uv', uv)
            t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', t); M = np.array(o.matrix_world)
            p = co.reshape(-1, 3)[vi] @ M[:3, :3].T + M[:3, 3]; q = no.reshape(-1, 3) @ np.linalg.inv(M[:3, :3]); q /= np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9)
            a = np.concatenate([p, q, uv.reshape(-1, 2)], 1); _, f, inv = np.unique(np.round(a, 4), axis=0, return_index=True, return_inverse=True); a = a[f]; inv = inv.ravel()
            P.append(a[:, :3]); N.append(a[:, 3:6]); U.append(a[:, 6:]); I.append(inv[t].reshape(-1, 3) + n); K.append(np.full(len(a), o.data.materials[0].name.split('.')[0] if o.data.materials else '', 'U60')); n += len(a); e.to_mesh_clear()
        for o in new: bpy.data.objects.remove(o)
        P = np.concatenate(P); N = np.concatenate(N); g = lambda A: np.stack([A[:, 0], A[:, 2], -A[:, 1]], 1); np.savez_compressed(fp, P=g(P), N=g(N), U=np.concatenate(U), I=np.concatenate(I), K=np.concatenate(K))
        print('model', key, tot, '→', sum(len(i) for i in I), 'tris', n, 'verts', flush=True)
    z = np.load(fp); m = {k: z[k].copy() for k in 'PNUIK'}; m['U'][:, 1] = 1 - m['U'][:, 1]      # 画像は上が0
    lo, hi = m['P'].min(0), m['P'].max(0); m['P'] -= [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]; m['size'] = hi - lo
    for q, (c, r) in (cell or {}).items():          # 1枚にまとめた画像（4×4マス）の中の場所へ
        w = np.char.find(m['K'].astype(str), q) >= 0; m['U'][w] = (m['U'][w] % 1.0001).clip(.006, .994) / 4 + np.array([c, r]) / 4
    return m


def text3d(txt, font, size, depth, cid):
    """立体の切り文字（正面が +z、中央そろえ）"""
    fp = f'{CACHE}/t_{cid}.npz'
    if not os.path.exists(fp):
        os.makedirs(CACHE, exist_ok=True); c = bpy.data.curves.new('t', 'FONT'); c.body = txt; c.font = bpy.data.fonts.load(os.environ['PLAZA_FONT'] + '/' + font); c.size = size; c.extrude = depth / 2; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.resolution_u = 3
        o = bpy.data.objects.new('t', c); bpy.context.scene.collection.objects.link(o); dg = bpy.context.evaluated_depsgraph_get(); me = o.evaluated_get(dg).to_mesh(); me.calc_loop_triangles()
        V = np.array([v.co for v in me.vertices]); P, N, I = [], [], []
        for t in me.loop_triangles: b = len(P); P += [V[i] for i in t.vertices]; N += [t.normal[:]] * 3; I.append([b, b + 1, b + 2])
        a = np.round(np.concatenate([P, N], 1), 4); _, f, inv = np.unique(a, axis=0, return_index=True, return_inverse=True); a = a[f]; np.savez_compressed(fp, P=a[:, :3], N=a[:, 3:], U=np.zeros((len(a), 2)), I=inv.ravel()[np.array(I)]); bpy.data.objects.remove(o)
    z = np.load(fp); m = {k: z[k] for k in 'PNUI'}; lo, hi = m['P'].min(0), m['P'].max(0); m['P'] = m['P'] - (lo + hi) / 2 + [0, 0, (hi[2] - lo[2]) / 2]; m['size'] = hi - lo; return m
