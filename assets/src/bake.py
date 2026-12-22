# 光の焼き込み（Cycles）と確認用の絵。使い方は README の「広場パックの作り直し方」を見てね
# made by hiro/ヒロ
import bpy, sys, time
from mathutils import Matrix
from lib import *

# 材質ごとの平均の色（テクスチャを使う物は、焼き込みの照り返し計算用に平均で代用）
AVG = dict(gcar=(.06, .05, .10), needle=(.085, .16, .075), lane=(.45, .30, .17), carp=(.75, .75, .75), band=(.62, .6, .57), fir=(.10, .17, .09), tile=(.72, .68, .61), stone=(.62, .6, .57), oak=(.60, .43, .26), plank=(.45, .30, .17), rug=(.5, .5, .5), prod=(.45, .43, .40), poster=(.4, .3, .3), art=(.4, .4, .4),
           leaf=(.10, .16, .05), cut=(1, 1, 1), fabric=(.75, .75, .75))
LANE = ('lane', 'carp', 'band', 'trim')             # 床の上に重ねる帯：床と同じライトマップを使う（焼かない）
NOBAKE = ('glow', 'glass', 'sky', 'halo')


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; c = sc.cycles
    c.device = 'CPU'; c.max_bounces = 5; c.diffuse_bounces = 4; c.glossy_bounces = 2; c.transmission_bounces = 4; c.transparent_max_bounces = 16
    c.use_light_tree = True; c.caustics_reflective = False; c.caustics_refractive = False; c.sample_clamp_indirect = 6
    sc.view_settings.view_transform = 'Standard'
    return sc


def attr_mat(name='M', full=False, emis=False, holes=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial'); a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'Col'
    if emis: b = nt.nodes.new('ShaderNodeEmission'); nt.links.new(a.outputs['Color'], b.inputs['Color'])
    elif full:
        b = nt.nodes.new('ShaderNodeBsdfPrincipled'); r = nt.nodes.new('ShaderNodeAttribute'); r.attribute_name = 'RM'
        s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(r.outputs['Color'], s.inputs[0]); nt.links.new(s.outputs[0], b.inputs['Roughness']); nt.links.new(s.outputs[1], b.inputs['Metallic'])
        nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
    else: b = nt.nodes.new('ShaderNodeBsdfDiffuse'); nt.links.new(a.outputs['Color'], b.inputs['Color'])
    if holes:                          # 葉の絵のすき間：光を少し通す（すける割合は Col の4つめ）
        x = nt.nodes.new('ShaderNodeMixShader'); t = nt.nodes.new('ShaderNodeBsdfTransparent'); nt.links.new(a.outputs['Alpha'], x.inputs[0]); nt.links.new(t.outputs[0], x.inputs[1]); nt.links.new(b.outputs[0], x.inputs[2]); b = x
    nt.links.new(b.outputs[0], o.inputs[0])
    return m


def bl(P):
    P = np.asarray(P, float); return np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)


def add_mesh(name, P, N, I, col, rm=None, mat=None, uv=None):
    me = bpy.data.meshes.new(name); P = np.asarray(P); I = np.asarray(I, np.int32)
    me.vertices.add(len(P)); me.vertices.foreach_set('co', bl(P).astype(np.float32).ravel())
    me.loops.add(len(I) * 3); me.loops.foreach_set('vertex_index', I.ravel())
    me.polygons.add(len(I)); me.polygons.foreach_set('loop_start', np.arange(0, len(I) * 3, 3, np.int32)); me.polygons.foreach_set('loop_total', np.full(len(I), 3, np.int32))
    me.update()
    a = me.attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([col, np.ones((len(P), 4 - np.shape(col)[1]))], 1).astype(np.float32).ravel())
    if rm is not None:
        a = me.attributes.new('RM', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([rm, np.ones((len(P), 2))], 1).astype(np.float32).ravel())
    if uv is not None:
        l = me.uv_layers.new(name='LM'); l.data.foreach_set('uv', np.asarray(uv)[I.ravel()].astype(np.float32).ravel())
    if N is not None:
        me.polygons.foreach_set('use_smooth', np.ones(len(I), bool)); me.normals_split_custom_set_from_vertices(bl(N).tolist())
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    if mat: me.materials.append(mat)
    return ob


def gather(S, theme, sel):
    """選んだ入れ物を1つの形にまとめる"""
    P, N, C, RM, L, I = [], [], [], [], [], []; n = 0; where = []   # flat: 薄い物は面の向きのまま
    for k, b in S.b.items():
        if k[1] not in ('all', theme) or not b.n or k[0][0] == '@' or not sel(k): continue
        p = np.concatenate(b.P); c = np.concatenate(b.C); m = np.concatenate(b.M)
        a = np.array(AVG.get(k[2], (1, 1, 1)))
        P.append(p); N.append(np.concatenate(b.N)); C.append(c[:, :3] * a); RM.append(np.stack([c[:, 3] * (.35 if k[2] in ('tile', 'stone') else .6 if k[2] in AVG else 1), m], 1)); L.append(np.concatenate(b.L)); I.append(np.concatenate(b.I) + n)
        where.append((k, n, len(p))); n += len(p)
    if not n: return None
    return dict(P=np.concatenate(P), N=np.concatenate(N), C=np.concatenate(C), RM=np.concatenate(RM), L=np.concatenate(L), I=np.concatenate(I), where=where)


def expand(S, theme, sel=lambda k: True, bake_only=True):
    """ひな形を置いた場所ぜんぶに広げて、1つの形にする（影と照り返しの計算用）"""
    P, N, C, RM, I = [], [], [], [], []; n = 0; info = []
    for ik, L in S.insts.items():
        if ik[1] not in ('all', theme) or not sel(ik): continue
        bs = [(k, b) for k, b in S.b.items() if k[0] == '@' + ik[2] and k[2] not in NOBAKE]
        if not bs: continue
        p = np.concatenate([np.concatenate(b.P) for _, b in bs]); q = np.concatenate([np.concatenate(b.N) for _, b in bs]); o = 0; ii = []
        c = np.concatenate([np.concatenate([np.concatenate(b.C)[:, :3] * np.array(AVG.get(k[2], (1, 1, 1))), np.full((b.n, 1), .32 if k[2] == 'needle' else 1.)], 1) for k, b in bs]); rm = np.concatenate([np.stack([np.concatenate(b.C)[:, 3] * (.6 if k[2] in AVG else 1), np.concatenate(b.M)], 1) for k, b in bs])
        for _, b in bs: ii.append(np.concatenate(b.I) + o); o += b.n
        ii = np.concatenate(ii); A = np.array(L); m = len(A); R = A[:, :9].reshape(-1, 3, 3)
        pp = np.einsum('mij,nj->mni', R, p) + A[:, None, 9:12]; nn = np.einsum('mij,nj->mni', R, q); nn /= np.linalg.norm(nn, axis=2, keepdims=True)
        P.append(pp.reshape(-1, 3)); N.append(nn.reshape(-1, 3)); C.append((c[None] * np.concatenate([A[:, 12:15], np.ones((m, 1))], 1)[:, None]).reshape(-1, 4)); RM.append(np.tile(rm, (m, 1))); I.append((ii[None] + np.arange(m)[:, None, None] * len(p)).reshape(-1, 3) + n)
        info.append((ik, n, m, len(p))); n += m * len(p)
    if not n: return None
    return dict(P=np.concatenate(P), N=np.concatenate(N), C=np.concatenate(C), RM=np.concatenate(RM), I=np.concatenate(I), info=info)


def lights(S, theme, k=1.0):
    memo = {}
    for i, l in enumerate(S.lights):
        if l['theme'] not in ('all', theme): continue
        key = (l['kind'], round(l['power'], 2), l['col'], l['size'], l['size2'], l['spread'])
        if key not in memo:
            if l['kind'] == 'spot':
                d = bpy.data.lights.new('l', 'SPOT'); d.spot_size = l['spread']; d.spot_blend = 0.75; d.shadow_soft_size = l['size']; d.energy = l['power'] * 4 * k
            elif l['kind'] == 'point':
                d = bpy.data.lights.new('l', 'POINT'); d.shadow_soft_size = l['size']; d.energy = l['power'] * k
            else:
                d = bpy.data.lights.new('l', 'AREA'); d.shape = 'RECTANGLE'; d.size = l['size']; d.size_y = l['size2'] or l['size']; d.energy = l['power'] * k; d.spread = math.radians(170)
            d.color = l['col']; memo[key] = d
            if len(S.lights) > 5000: d.cycles.use_multiple_importance_sampling = False      # 照明がとても多い時は、これを切らないと計算が何十倍も遅くなる
        ob = bpy.data.objects.new('l', memo[key]); bpy.context.collection.objects.link(ob)
        ob.location = (l['pos'][0], -l['pos'][2], l['pos'][1])
        dv = Vector((l['dir'][0], -l['dir'][2], l['dir'][1])).normalized()
        if l['kind'] == 'area':       # 長い辺を、なるべく円周や壁ぞいに向ける
            z = -dv; h = Vector((l['pos'][0] - CX, -(l['pos'][2] - CZ), 0)) if (abs(dv.z) > .5 and abs(math.hypot(l['pos'][0] - CX, l['pos'][2] - CZ) - 18) < 3 and l['size'] < 1.5) else None
            if l['ax']: x = Vector((l['ax'][0], -l['ax'][2], l['ax'][1])).normalized()
            elif h: x = Vector((-h.y, h.x, 0)).normalized()
            elif abs(dv.z) > .9: x = Vector((1, 0, 0))
            else: x = Vector((0, 0, 1)).cross(z).normalized()
            y = z.cross(x).normalized(); x = y.cross(z)
            ob.matrix_world = Matrix.Translation(ob.location) @ Matrix((x, y, z)).transposed().to_4x4()
        else: ob.rotation_mode = 'QUATERNION'; ob.rotation_quaternion = dv.to_track_quat('-Z', 'Y')


def sky(theme):
    sc = bpy.context.scene; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']
    if theme == 'green':
        bg.inputs[0].default_value = (.62, .78, 1, 1); bg.inputs[1].default_value = 2.4
        d = bpy.data.lights.new('sun', 'SUN'); d.energy = 6; d.angle = math.radians(1.2); d.color = (1, .93, .82)
        ob = bpy.data.objects.new('sun', d); bpy.context.collection.objects.link(ob); v = Vector((.42, .30, -1.0)).normalized()
        ob.rotation_mode = 'QUATERNION'; ob.rotation_quaternion = v.to_track_quat('-Z', 'Y')
    else:
        bg.inputs[0].default_value = (.13, .17, .29, 1); bg.inputs[1].default_value = 0.6


def shell(S):
    """焼き込みの時だけ使う囲い：広場の外にもモールが続いているのをまねる"""
    ch, md, th = S.chunk, S.mode, S.theme; S.chunk = 'shell'; S.mode = 'bk'; S.theme = 'all'
    X0, X1, Z0, Z1 = 146, 228, -2, 110; K = dict(col=0xd9d2c6, rough=.9)
    for a in ((X0, Z0, X1, Z0 - .2), (X0, Z1, X1, Z1 + .2), (X0 - .2, Z0, X0, Z1), (X1, Z0, X1 + .2, Z1)): S.box('std', a[0], -1, a[1], a[2], 19.4, a[3], **K)
    S.box('std', X0, -.6, Z0, X1, -.25, Z1, **K)
    for f in range(3):
        for (a, b, c, d) in ((X0, 20, 160, 32), (X0, 32, 166, 76), (214, 20, X1, 88), (X0, 76, 166, 88)):
            if f: S.box('std', a, LEVEL[f] - .5, b, c, LEVEL[f], d, **K)
            else: S.box('std', a, -.2, b, c, 0, d, **K)
            if f == 2: S.box('std', a, 16.5, b, c, 17, d, **K)
        yc = ceil_y(f)
        for (a, b, c, d) in ((X0, Z0, X1, 20.02), (X0, 87.98, X1, Z1)):      # 店のある側はひとまず壁
            pass
    for f in (1, 2):                             # 西の吹き抜けの下がり壁（ゲームでは元の形を使う）
        for a in ((160, 23.36, 166.14, 23.5), (160, 28.5, 166.14, 28.64), (166, 23.5, 166.14, 28.5), (213.86, 23.36, 214, 28.64), (213.86, 79.36, 214, 84.64)): S.box('std', a[0], LEVEL[f] - .92, a[1], a[2], LEVEL[f] - .004, a[3], **K)
    # 屋根（天窓の所は穴）
    S.poly('std', [(X0, Z0), (X1, Z0), (X1, Z1), (X0, Z1)], [circle(CX, CZ, 18, 96), rect(160, 22.5, 214, 29.5), rect(166, 78.5, 214, 85.5)], 17.3, **K)
    S.chunk, S.mode, S.theme = ch, md, th


def cam(eye, tgt, fov, w, h):
    c = bpy.data.cameras.new('c'); ob = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(ob)
    e = Vector((eye[0], -eye[2], eye[1])); t = Vector((tgt[0], -tgt[2], tgt[1])); ob.location = e; ob.rotation_mode = 'QUATERNION'; ob.rotation_quaternion = (t - e).to_track_quat('-Z', 'Y')
    c.sensor_fit = 'VERTICAL'; c.angle = math.radians(fov); c.clip_start = .03; sc = bpy.context.scene; sc.camera = ob; sc.render.resolution_x = w; sc.render.resolution_y = h; return ob


def preview(S, theme, views, out, w=800, h=450, spp=24, sel=lambda k: True, expo=0.0):
    sc = reset(); shell(S)
    g = gather(S, theme, lambda k: k[2] not in NOBAKE and sel(k)); add_mesh('all', g['P'], g['N'], g['I'], g['C'], g['RM'], attr_mat(full=True))
    g = gather(S, theme, lambda k: k[2] == 'glow' and sel(k)); o = g and add_mesh('glow', g['P'], g['N'], g['I'], g['C'], None, attr_mat(emis=True))
    if o: o.visible_diffuse = False; o.visible_shadow = False
    g = gather(S, theme, lambda k: k[2] == 'glass' and sel(k))
    if g:
        m = bpy.data.materials.new('G'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); ou = nt.nodes.new('ShaderNodeOutputMaterial'); mx = nt.nodes.new('ShaderNodeMixShader'); t = nt.nodes.new('ShaderNodeBsdfTransparent'); q = nt.nodes.new('ShaderNodeBsdfGlossy'); q.inputs['Roughness'].default_value = .02; fr = nt.nodes.new('ShaderNodeLayerWeight'); fr.inputs[0].default_value = .15; t.inputs[0].default_value = (.92, .97, .95, 1)
        nt.links.new(fr.outputs['Fresnel'], mx.inputs[0]); nt.links.new(t.outputs[0], mx.inputs[1]); nt.links.new(q.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], ou.inputs[0])
        o = add_mesh('glass', g['P'], g['N'], g['I'], g['C'], None, m); o.visible_shadow = False; o.visible_diffuse = False
    g = expand(S, theme, lambda k: sel((k[0], k[1], 'inst', 'vx')))
    if g: add_mesh('inst', g['P'], g['N'], g['I'], g['C'], g['RM'], attr_mat(full=True))
    lights(S, theme); sky(theme)
    c = sc.cycles; c.samples = spp; c.use_denoising = True; c.use_adaptive_sampling = False; sc.view_settings.view_transform = 'AgX'; sc.view_settings.exposure = expo; sc.render.image_settings.file_format = 'JPEG'
    for nm, e, t, fov in views:
        cam(e, t, fov, w, h); sc.render.filepath = f'{out}/{nm}.jpg'; t0 = time.time(); bpy.ops.render.render(write_still=True); print('PV', nm, round(time.time() - t0, 1), flush=True)


VIEWS = [('ctr', (190, 1.6, 69), (190, 4.5, 54), 70), ('ctr2', (199, 7.7, 66.5), (190, 7, 54), 72), ('tree', (194.5, 2.2, 61.5), (190.5, 2.6, 54), 62), ('rail', (190.4, 7.6, 71.6), (184, 6.7, 66), 60), ('muji', (173, 1.6, 24.5), (173, 2.4, 14), 66), ('mujiin', (170.4, 1.6, 17.6), (176, 1.0, 6), 66), ('mim', (190, 1.6, 25), (190, 2.3, 14), 62), ('mimin', (190, 1.6, 18), (189.6, 1.1, 6), 66), ('clo', (198, 1.6, 17), (199.5, 1.0, 8), 66), ('tiny', (206, 1.6, 24), (206.5, 2.0, 12), 66), ('plant', (173.6, 1.6, 75.2), (170, .9, 72), 55), ('bench', (186.6, 1.5, 67.4), (190, .4, 64), 50), ('info', (206.5, 1.6, 40.5), (209, 1.6, 33.5), 60), ('1f', (190, 1.6, 74), (190, 4.6, 50), 62), ('2f', (176, 7.6, 69.5), (194, 6.4, 46), 62), ('up', (190, 1.6, 66), (190, 17, 48), 75), ('esc', (186, 1.6, 40), (180, 3, 55), 60), ('wall', (190, 1.6, 30), (166, 3, 54), 62), ('sign', (190, 1.7, 26), (190, 4.2, 20), 62), ('cor', (163, 1.6, 26), (213, 2.6, 26), 60)]
