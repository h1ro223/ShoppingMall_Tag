# 焼き込みと書き出し： 形 → ライトマップ・頂点の光 → assets/plaza/*.bin
# made by hiro/ヒロ
import bpy, json, gzip, os, sys, time
from bake import *

LW, LH, PAD = 2048, 4096, 3
REF, NS, CLIP, LMAX, ADJ, FILL = 9, 9, None, 1.8, None, 0      # ひな形の光の調べ方：全部の頂点を見る数・のこりで見る頂点の数・明るすぎる点の上限（モールで変える）
PW = 1024
MODES = ('lm', 'vx', 'no')


def layout(charts, W=LW, H=LH):
    """チャートを大きい順に並べる（スカイライン法）。入りきる一番細かい密度をさがす"""
    def tryd(D):
        sky = [(0, 0, W)]; out = [None] * len(charts)
        sz = [(math.ceil(c[0] * D * c[2]) + 1 + PAD * 2, math.ceil(c[1] * D * c[2]) + 1 + PAD * 2) for c in charts]
        for i in sorted(range(len(charts)), key=lambda i: (-max(sz[i]), -min(sz[i]))):
            best = None
            for rot in (0, 1):
                w, h = sz[i] if not rot else sz[i][::-1]
                if w > W: continue
                for j in range(len(sky)):
                    x = sky[j][0]
                    if x + w > W: break
                    y = 0; k = j; r = w
                    while r > 0 and k < len(sky): y = max(y, sky[k][1]); r -= sky[k][2] - (x + w - r - sky[k][0] if k == j and False else 0); k += 1
                    if y + h <= H and (best is None or (y + h, x) < best[:2]): best = (y + h, x, y, w, h, rot)
            if best is None: return None
            _, x, y, w, h, rot = best; out[i] = (x + PAD, y + PAD, rot, D * charts[i][2])
            ns = []
            for s in sky:
                a, b = s[0], s[0] + s[2]
                if a < x: ns.append((a, s[1], min(b, x) - a))
                if b > x + w: q = max(a, x + w); ns.append((q, s[1], b - q))
            ns.append((x, y + h, w)); ns.sort(); sky = ns
        return out
    lo, hi = 0.5, 40.0; best = None
    for _ in range(12):
        m = (lo + hi) / 2; r = tryd(m)
        if r: best, lo = r, m
        else: hi = m
    print('lightmap px/m', round(lo, 2), flush=True)
    return best


def lm_uv(L, lay):
    """チャート座標(m) → ライトマップのUV（v は上から下へ）"""
    lay = np.array(lay, float); q = lay[L[:, 0].astype(int)]
    u = np.where(q[:, 2] > 0, L[:, 2], L[:, 1]) * q[:, 3] + q[:, 0] + .5
    v = np.where(q[:, 2] > 0, L[:, 1], L[:, 2]) * q[:, 3] + q[:, 1] + .5
    return np.stack([u / LW, v / LH], 1)


def probes(g):
    """頂点ごとの小さな板。角に食いこまないように、面の内がわへ少し寄せて浮かせる"""
    P, N, I = g['P'], g['N'], g['I']; n = len(P)
    acc = np.zeros((n, 3)); cnt = np.zeros(n); cen = P[I].mean(1)
    for j in range(3): np.add.at(acc, I[:, j], cen); np.add.at(cnt, I[:, j], 1)
    d = acc / np.maximum(cnt, 1)[:, None] - P; d[cnt == 0] = 0; L = np.linalg.norm(d, axis=1, keepdims=True)
    Q = P + d / np.maximum(L, 1e-6) * np.minimum(.055, L * .26) + N * .004
    key = np.round(np.concatenate([Q * 500, N * 30], 1)).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return Q[first], N[first], inv.ravel()


def soft(a, m=1.5):
    """強すぎる光（照明のすぐ近く）を、なめらかにおさえる"""
    a = np.maximum(np.nan_to_num(a.astype(np.float32)), 0); L = a.max(-1, keepdims=True); return a * np.where(L > m, (m + (L - m) / (1 + (L - m) / m)) / np.maximum(L, 1e-6), 1)


def smooth(Q, N, a, rad=.55, k=32):
    """近くて、同じ向き・同じ面の点どうしでならして、ざらつきを取る（1回目で下絵を作り、2回目は下絵と比べて影の境目を残す）"""
    from scipy.spatial import cKDTree
    a = soft(a, 3).astype(np.float64); d, j = cKDTree(Q).query(Q, k=k, distance_upper_bound=rad, workers=-1); ok = j < len(Q); j = np.where(ok, j, 0)
    r = np.clip(np.where(ok, d, 0).max(1), .03, rad)[:, None]; nd = (N[j] * N[:, None]).sum(2); off = np.abs(((Q[j] - Q[:, None]) * N[:, None]).sum(2)); dark = a.sum(1) < .004
    g = ok * np.exp(-(d / (r * .6)) ** 2, where=ok, out=np.zeros_like(d)) * np.clip((nd - .6) / .4, 0, 1) * np.exp(-(off / .08) ** 2); g = np.where(dark[j] & ~dark[:, None], 0, g)      # ほかの物にかくれた真っ黒な点は、となりに混ぜない
    def avg(w, v):
        s = w.sum(1); return np.where((s > 1e-6)[:, None], (v[j] * w[..., None]).sum(1) / np.maximum(s, 1e-6)[:, None], v)
    L = np.log(a.mean(1) + .02); G = L
    for _ in range(3): G = avg(g, G[:, None])[:, 0]                       # 下絵：対数の平均（とびぬけた点に引っぱられにくい）
    b = a
    for _ in range(2): b = avg(g * np.exp(-((G[j] - G[:, None]) / .45) ** 2) * np.exp(-(np.maximum(np.abs(L[j] - G[:, None]) - .8, 0) / .8) ** 2), b); L = np.log(b.mean(1) + .02)
    return b.astype(np.float32)


def bake_img(ob, w, h, spp, margin):
    img = bpy.data.images.new('b', w, h, alpha=False, float_buffer=True); m = ob.data.materials[0]; nt = m.node_tree
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; nt.nodes.active = t; t.select = True
    for o in bpy.context.selected_objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    sc = bpy.context.scene; sc.cycles.samples = spp; sc.cycles.use_adaptive_sampling = False; sc.cycles.use_denoising = False
    t0 = time.time()
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=margin, margin_type='EXTEND', use_clear=True)
    a = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(h, w, 4)[::-1, :, :3].copy(); nt.nodes.remove(t); bpy.data.images.remove(img)
    print('BAKE', w, h, spp, round(time.time() - t0, 1), 's', flush=True); return a


def denoise(a):
    """Blender の合成機能（OpenImageDenoise）でざらつきを取る"""
    h, w = a.shape[:2]; sc = bpy.data.scenes.new('dn'); im = bpy.data.images.new('n', w, h, alpha=False, float_buffer=True)
    im.pixels.foreach_set(np.concatenate([a[::-1], np.ones((h, w, 1), np.float32)], 2).astype(np.float32).ravel()); im.update()
    tr = bpy.data.node_groups.new('dn', 'CompositorNodeTree'); sc.compositing_node_group = tr; tr.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    i = tr.nodes.new('CompositorNodeImage'); i.image = im; d = tr.nodes.new('CompositorNodeDenoise'); o = tr.nodes.new('NodeGroupOutput')
    tr.links.new(i.outputs[0], d.inputs[0]); tr.links.new(d.outputs[0], o.inputs[0])
    sc.render.resolution_x = w; sc.render.resolution_y = h; sc.render.resolution_percentage = 100; sc.render.compositor_device = 'CPU'; sc.render.engine = 'CYCLES'; sc.cycles.samples = 1; c = bpy.data.cameras.new('q'); co = bpy.data.objects.new('q', c); sc.collection.objects.link(co); sc.camera = co
    sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '32'; fp = os.path.join(TMP, 'dn_%d.exr' % os.getpid()); sc.render.filepath = fp; t0 = time.time()
    bpy.ops.render.render(write_still=True, scene=sc.name); r = bpy.data.images.load(fp); b = np.empty(w * h * 4, np.float32); r.pixels.foreach_get(b); bpy.data.images.remove(r); os.remove(fp)
    print('denoise', round(time.time() - t0, 1), flush=True); return b.reshape(h, w, 4)[::-1, :, :3].copy()


def denoise_charts(a, lay, charts, uv, I, div):
    """小さい面は、となりの面とくっついたままだとざらつきが残るので、1枚ずつ切りはなして（ふちは折り返しで広げて）ざらつきを取る"""
    from PIL import Image, ImageDraw
    from scipy.ndimage import distance_transform_edt, gaussian_filter
    h, w = a.shape[:2]; out = denoise(a); a = out.copy(); im = Image.new('L', (w, h)); d = ImageDraw.Draw(im); T = (uv * [w, h] - .5)[I]
    for q in T: d.polygon([tuple(p) for p in q], fill=255, outline=255)
    cov = np.asarray(im) > 0; G = 14; W = 2048; jobs = []; x = y = rowh = 0
    for c, (lx, ly, rot, D) in zip(charts, lay):
        cw, ch = (c[1], c[0]) if rot else (c[0], c[1]); x0 = max(0, int(lx / div)); y0 = max(0, int(ly / div)); x1 = min(w, int(math.ceil((lx + cw * D + 1) / div)) + 1); y1 = min(h, int(math.ceil((ly + ch * D + 1) / div)) + 1); q = a[y0:y1, x0:x1]; m = cov[y0:y1, x0:x1]
        if q.shape[0] * q.shape[1] > 90000 or not m.any(): continue
        if not m.all(): i = distance_transform_edt(~m, return_distances=False, return_indices=True); q = q[i[0], i[1]]
        p = np.pad(q, ((G, G), (G, G), (0, 0)), 'symmetric'); jobs.append((x0, y0, x1, y1, p))
    jobs.sort(key=lambda j: -j[4].shape[0]); pos = []
    for j in jobs:
        ph, pw = j[4].shape[:2]
        if x + pw > W: x = 0; y += rowh; rowh = 0
        pos.append((x, y)); x += pw; rowh = max(rowh, ph)
    H = y + rowh; C = np.zeros((H, W, 3), np.float32)
    for (px, py), j in zip(pos, jobs): C[py:py + j[4].shape[0], px:px + j[4].shape[1]] = j[4]
    C = denoise(denoise(np.minimum(C, 12)))
    for (px, py), (x0, y0, x1, y1, p) in zip(pos, jobs):
        ph, pw = p.shape[:2]; b = C[py:py + ph, px:px + pw]; b = np.stack([gaussian_filter(b[..., k], 1.1) for k in range(3)], 2); out[y0:y1, x0:x1] = b[G:G + y1 - y0, G:G + x1 - x0]
    print('charts denoised', len(jobs), 'of', len(charts), flush=True); return out


TMP = '/tmp'


def up(a, k):
    """なめらかに拡大する（値はそのままの明るさ）"""
    for ax in (0, 1):
        n = a.shape[ax]; x = (np.arange(n * k) + .5) / k - .5; i = np.floor(x).astype(int); t = (x - i).astype(np.float32); i0 = i.clip(0, n - 1); i1 = (i + 1).clip(0, n - 1)
        t = t.reshape((-1, 1, 1) if ax == 0 else (1, -1, 1)); a = np.take(a, i0, ax) * (1 - t) + np.take(a, i1, ax) * t
    return a


def bake(S, theme, out, spp_l=48, spp_v=96, what='lv', div=2):
    """l=やわらかい光(ライトマップ・半分の細かさ) d=太陽の直接光(細かい) v=頂点の光"""
    sc = reset(); shell(S); lay = layout(S.charts); os.makedirs(out, exist_ok=True); c = sc.cycles; c.diffuse_bounces = 3; c.max_bounces = 3
    gl = gather(S, theme, lambda k: k[3] == 'lm' and k[2] not in LANE); m1 = attr_mat('ML')
    uv = lm_uv(gl['L'], lay); uvb = uv.copy(); uvb[:, 1] = 1 - uvb[:, 1]
    ol = add_mesh('lm', gl['P'], gl['N'], gl['I'], gl['C'], None, m1, uvb)
    gv = gather(S, theme, lambda k: k[3] in ('vx', 'bk') and k[2] not in NOBAKE); add_mesh('vx', gv['P'], gv['N'], gv['I'], gv['C'], None, attr_mat('MV'))
    gi = expand(S, theme)
    if gi: add_mesh('inst', gi['P'], gi['N'], gi['I'], gi['C'], None, attr_mat('MI', holes=True))
    lights(S, theme); sky(theme); sun = bpy.data.objects.get('sun')
    others = [o for o in bpy.data.objects if o.type == 'LIGHT' and o is not sun]
    if 'd' in what:
        d = np.zeros((LH, LW, 3), np.float32)
        if sun:
            for o in others: bpy.data.objects.remove(o)
            w = sc.world; sc.world = None; c.max_bounces = 0; c.diffuse_bounces = 0; d = bake_img(ol, LW, LH, 12, 6); sc.world = w
        np.save(f'{out}/sun_{theme}.npy', d.astype(np.float16)); return
    if 'l' in what:                 # 太陽の直接光は別に焼くので、ここでは照り返しだけ
        raw = bake_img(ol, LW // div, LH // div, spp_l, 4); np.save(f'{out}/raw_{theme}.npy', raw.astype(np.float16)); dn = lambda q: denoise_charts(q, lay, S.charts, uv, gl['I'], div); a = dn(raw)
        if sun:
            for o in others: o.hide_render = True
            w = sc.world; sc.world = None; c.max_bounces = 0; c.diffuse_bounces = 0; a = np.maximum(a - dn(bake_img(ol, LW // div, LH // div, 12, 4)), 0); sc.world = w
        np.save(f'{out}/lm_{theme}.npy', up(a, div).astype(np.float16))
    if 'v' in what:
        g = gather(S, theme, lambda k: k[3] == 'vx' and k[2] not in NOBAKE); Q, N, inv = probes(g); nv = len(Q)
        if gi:                      # ひな形：見本は全部の頂点、のこりは12点だけ調べる
            Qi, Ni, inv_i = probes(gi); use = []; rng = np.random.default_rng(3)
            for ik, n0, m, nk in gi['info']:
                ref = set(rng.permutation(m)[:REF].tolist())
                for j in range(m): use.append(n0 + j * nk + (np.arange(nk) if j in ref else rng.integers(0, nk, min(nk, NS))))
            use = np.concatenate(use); ui, back = np.unique(inv_i[use], return_inverse=True); Q = np.concatenate([Q, Qi[ui]]); N = np.concatenate([N, Ni[ui]])
        a = probe_bake(Q, N, spp_v); np.save(f'{out}/vx_{theme}.npy', smooth(Q[:nv], N[:nv], a[:nv])[inv].astype(np.float16))
        if gi:
            full = np.full((len(gi['P']), 3), np.nan, np.float32); full[use] = a[nv:][back]; res = {}
            for ik, n0, m, nk in gi['info']:
                A = full[n0:n0 + m * nk].reshape(m, nk, 3); mean = np.nanmean(A if CLIP is None else np.minimum(A, CLIP), 1); res['i|' + '|'.join(ik)] = mean.astype(np.float16)
                with np.errstate(all='ignore'):
                    ref = np.isfinite(A[..., 0]).mean(1) > .9; A = A[ref]; mean = np.minimum(np.nanmean(A, 1), 1.5); A = np.minimum(A, 2.5 * mean[:, None] + .1); rel = np.nansum(np.nanmean(A, 2), 0) / np.maximum(np.nansum(np.where(np.isnan(A[..., 0]), 0, mean.mean(1)[:, None]), 0), 1e-4)
                res.setdefault('r|' + ik[2], []).append((m, rel))
            for k in [k for k in res if k[0] == 'r']: w = sum(x[0] for x in res[k]); res[k] = (sum(x[0] * x[1] for x in res[k]) / w).astype(np.float16)
            np.savez(f'{out}/in_{theme}.npz', **res)


def probe_bake(Q, N, spp):
    n = len(Q); H = math.ceil(n / PW); print('probes', n, flush=True)
    ua = np.where(np.abs(N[:, 1:2]) > .9, np.array([[1., 0, 0]]), np.array([[0, 1., 0]])); u = np.cross(ua, N); u /= np.linalg.norm(u, axis=1, keepdims=True); v = np.cross(N, u); e = .0015
    C = np.stack([Q - u * e - v * e, Q + u * e - v * e, Q + u * e + v * e, Q - u * e + v * e], 1).reshape(-1, 3)
    ii = np.arange(n); px, py = ii % PW, ii // PW
    U = np.stack([np.stack([px + a, H - (py + 1) + b], 1) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))], 1).reshape(-1, 2) / [PW, H]
    b0 = ii[:, None] * 4; I = np.concatenate([b0 + [0, 1, 2], b0 + [0, 2, 3]], 1).reshape(-1, 3)
    op = add_mesh('probe', C, None, I, np.ones((n * 4, 3)) * .8, None, attr_mat('MP'), U)
    for q in ('visible_camera', 'visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_shadow', 'visible_volume_scatter'): setattr(op, q, False)
    return bake_img(op, PW, H, spp, 0).reshape(-1, 3)[:n]


# ---- 書き出し ----
def enc_l(a):  # 明るさ → 0〜1（暗い所を細かく）
    a = np.maximum(np.nan_to_num(a.astype(np.float32)), 0); return np.sqrt(a / (a + 1))


def planes(a):
    """差分をとって、上の桁と下の桁に分ける（gzip がよく効く）"""
    a = np.asarray(a); d = np.diff(a.astype(np.int64), axis=0, prepend=np.zeros((1,) + a.shape[1:], np.int64)); n = a.dtype.itemsize
    d = (d & ((1 << (8 * n)) - 1)).astype({1: np.uint8, 2: '<u2', 4: '<u4'}[n]); d = d.T.reshape(-1); b = d.view(np.uint8).reshape(-1, n)
    return b.T.tobytes()


def write(path, head, blobs):
    j = json.dumps(head, separators=(',', ':')).encode(); raw = len(j).to_bytes(4, 'little') + j + b''.join(blobs); z = gzip.compress(raw, 9, mtime=0)
    open(path, 'wb').write(z); print(os.path.basename(path), len(raw) // 1024, 'KB →', len(z) // 1024, 'KB', flush=True)


def export(S, out, bk, themes=('green', 'xmas'), scale=1, skip=(), extra=None, tune=None):
    """skip=ほかのパックにあるひな形（書き出さない） extra=おまけの情報 tune=床などの明るさの調整 [(名前, 上限, 色)]"""
    from PIL import Image
    os.makedirs(out, exist_ok=True); lay = layout(S.charts)
    keys = [k for k in S.b if S.b[k].n and k[3] in MODES and k[0][1:] not in skip]; used = {}
    for ik in [k for k in S.insts if k[0][0] != '~']: used.setdefault(ik[2], set()).add(ik[1])
    where = lambda k: k[1] if k[0][0] != '@' else (list(used.get(k[0][1:], [None]))[0] if len(used.get(k[0][1:], [])) == 1 else 'all' if k[0][1:] in used else None)   # ひな形は、使うテーマのファイルに入れる
    order = {'all': 0, 'green': 1, 'xmas': 2}; keys.sort(key=lambda k: (order[k[1]], k[0], k[2], k[3]))
    for part in ('all', 'green', 'xmas'):
        head = dict(v=1, meshes=[], points=[]); blobs = {q: [] for q in ('pos', 'nrm', 'col', 'uv', 'lm', 'idx')}
        for k in keys:
            if where(k) != part: continue
            b = S.b[k]; P = np.concatenate(b.P); N = np.concatenate(b.N); U = np.concatenate(b.U); C = np.concatenate(b.C); M = np.concatenate(b.M); I = np.concatenate(b.I); L = np.concatenate(b.L)
            lo = P.min(0); sz = float((P.max(0) - lo).max()) or 1; h = dict(c=k[0], m=k[2], b=k[3], n=len(P), t=len(I), o=[round(float(x), 5) for x in lo], s=round(sz, 5), hi=[round(float(x), 3) for x in P.max(0)])
            ul = U.min(0); us = np.maximum(U.max(0) - ul, 1e-6); tex = us.max() > 2e-6
            blobs['pos'].append(planes(np.round((P - lo) / h['s'] * 65535).clip(0, 65535).astype(np.uint16))); blobs['nrm'].append(planes(np.round(N * 127).astype(np.int8).view(np.uint8)))
            kk = 1 / 8 if k[2] in ('glow', 'halo') else 1
            blobs['col'].append(planes(np.round(np.concatenate([np.sqrt((C[:, :3] * kk).clip(0, 1)), C[:, 3:4], M[:, None]], 1) * 255).clip(0, 255).astype(np.uint8)))
            if tex: h['u'] = [round(float(x), 5) for x in (*ul, *us)]; blobs['uv'].append(planes(np.round((U - ul) / us * 65535).astype(np.uint16)))
            if k[3] == 'lm': blobs['lm'].append(planes(np.round(lm_uv(L, lay) * 65535).astype(np.uint16)))
            blobs['idx'].append(planes(I.reshape(-1).astype(np.uint32))); head['meshes'].append(h)
        head['insts'] = []; blobs['mat'] = []; blobs['tint'] = []
        for ik, L in [(k, v) for k, v in S.insts.items() if k[0][0] != '~']:
            if ik[1] != part: continue
            A = np.array(L, np.float32); head['insts'].append(dict(c=ik[0], p=ik[2], n=len(A))); blobs['mat'].append(A[:, :12].astype('<f4').tobytes()); blobs['tint'].append(planes(np.round(np.sqrt(A[:, 12:15].clip(0, 1)) * 255).astype(np.uint8)))
        if part == 'all' and extra: head.update(extra)
        head['points'] = [[round(float(q), 3) for q in p[1:5]] + [p[5], p[6]] for p in S.points if p[0] == part]
        write(f'{out}/{part}.bin', head, [x for q in blobs for x in blobs[q]])
    for t in themes:
        if not os.path.exists(f'{bk}/vx_{t}.npy'): continue
        v = soft(np.load(f'{bk}/vx_{t}.npy')); lift = lambda q, e: q * (np.maximum(q.mean(-1, keepdims=True), 1e-3) ** (e - 1)).clip(0, 3) if e != 1 else q; sg = 1.3 if t == 'green' else 1.1; vk = [k for k in S.b if k[3] == 'vx' and k[0][0] != '@' and k[1] in ('all', t) and k[2] not in NOBAKE and S.b[k].n]; off = {}; o = 0
        for k in vk: off[k] = o; o += S.b[k].n
        assert o == len(v), (o, len(v))
        L = [planes(np.round(enc_l(soft(lift(v[off[k]:off[k] + S.b[k].n], .82) * sg, 1.2) if k[0][0] == 's' else v[off[k]:off[k] + S.b[k].n]) * 255).astype(np.uint8)) for k in keys if k in off]
        if os.path.exists(f'{bk}/in_{t}.npz'):
            z = np.load(f'{bk}/in_{t}.npz')
            for part in ('all', t):
                for k in keys:
                    if k[0][0] == '@' and where(k) == part and k[3] == 'vx' and k[2] not in NOBAKE:
                        o = 0
                        for q in S.b:
                            if q == k: break
                            if q[0] == k[0] and q[2] not in NOBAKE: o += S.b[q].n
                        r = np.nan_to_num(z['r|' + k[0][1:]].astype(np.float32), nan=1); a = max(float(r.mean()), 1e-3); r = a * np.maximum(r / a, .05) ** (.4 if k[0][1:3] == 'g_' else .8); r = r[o:o + S.b[k].n];        # つるした服は、となりと重なった所が黒くなりすぎないように差をゆるめる
                        L.append(planes(np.round(np.sqrt(np.nan_to_num(r, nan=1).clip(0, 4) / 4) * 255).astype(np.uint8)[:, None]))
                for ik in [k for k in S.insts if k[0][0] != '~']:
                    if ik[1] == part: q = z.get('i|' + '|'.join(ik)); q = ADJ(ik[2], np.array(S.insts[ik])[:, 9:12], q.astype(np.float32)) if ADJ and q is not None else q; L.append(planes(np.round(enc_l(lift(soft(q.astype(np.float32), 1.1), .68 if ik[0][0] == 's' else 1) * (sg if ik[0][0] == 's' else 1) if q is not None else np.ones((len(S.insts[ik]), 3))) * 255).astype(np.uint8)))
        for k in ('pbU', 'pbS'):      # 店内の明るさの格子（モールだけ）
            g = [z['i|' + '|'.join(ik)] for ik in S.insts if ik[2] == k]
            if g: L.append(planes(np.round(enc_l(soft(np.nan_to_num(np.concatenate(g).astype(np.float32)), 1.3)) * 255).astype(np.uint8)))
        write(f'{out}/light_{t}.bin', dict(v=1), L)
        a = soft(np.load(f'{bk}/lm_{t}.npy').astype(np.float32) + (np.load(f'{bk}/sun_{t}.npy') if os.path.exists(f'{bk}/sun_{t}.npy') else 0), LMAX)
        if FILL: a *= 1 + FILL * np.exp(-(a.max(-1, keepdims=True) / .4) ** 2)      # 暗い天井などを少し持ち上げる
        for nm, m, g in tune(t) if tune else (('floor0', 1.05, (1, 1, 1)), ('floor1', *((1.8, (1, 1, 1)) if t == 'xmas' else (.75, (.80, .78, .74)))), ('floor2', *((1.8, (1.42, 1.36, 1.26)) if t == 'xmas' else (.75, (.64, .62, .58))))):      # 1階の床は白く飛びすぎないように、夜の3階の床は暗くなりすぎないように
            x, y, rot, D = lay[S.shared[nm]]; w, h = [math.ceil(q * D) + PAD for q in S.charts[S.shared[nm]][:2]][::-1 if rot else 1]; r = np.s_[max(0, y - PAD):y + h, max(0, x - PAD):x + w]; a[r] = soft(a[r] * np.array(g, np.float32), m)
        a = enc_l(a); im = Image.fromarray(np.round(a * 255).clip(0, 255).astype(np.uint8)); im.save(f'{out}/lm_{t}.webp', quality=88, method=5); print('lm', t, os.path.getsize(f'{out}/lm_{t}.webp') // 1024, 'KB')
