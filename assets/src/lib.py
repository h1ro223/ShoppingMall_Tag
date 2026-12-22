# 広場パックの形を作る道具（Blender の bpy で動かす）
# 座標はゲームと同じ： x=東西 / y=高さ / z=南北（m）。書き出しの時だけ Blender の向きに直す
# made by hiro/ヒロ
import math
import numpy as np
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

TAU = math.pi * 2
LEVEL = [0.0, 6.0, 11.5]
ROOF = 17.0
SLAB = 0.5
CX, CZ = 190.0, 54.0


def ceil_y(f):
    return (LEVEL[f + 1] if f < 2 else ROOF) - SLAB


def srgb(h):
    """0xRRGGBB → リニアの色"""
    if not isinstance(h, int):
        return tuple(h)
    out = []
    for s in (16, 8, 0):
        c = ((h >> s) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def mul(c, k):
    c = srgb(c)
    return (c[0] * k, c[1] * k, c[2] * k)


class Bucket:
    """同じ区画・同じ材質の形をためる入れ物"""

    def __init__(self):
        self.P, self.N, self.U, self.C, self.M, self.I = [], [], [], [], [], []
        self.L = []      # ライトマップ用：チャート番号とチャート内の座標(m)
        self.n = 0


class Scene:
    """mode: 'lm'=ライトマップに焼く / 'vx'=頂点に焼く / 'no'=焼かない（光る物・ガラス）"""

    def __init__(self):
        self.b = {}
        self.charts = []        # [幅m, 奥行m, 密度の倍率]
        self.lights = []        # 照明（種類, 位置, 向き, 大きさ, 強さ, 色, 広がり）
        self.insts = {}         # (区画, テーマ, ひな形) → [[3x3の向きと大きさ, 位置, 色]…]
        self.points = []        # 電飾の粒 [x,y,z,大きさ,色,点滅]
        self.chunk = 'hall'
        self.theme = 'all'      # all / green / xmas
        self.mode = 'vx'
        self.dens = 1.0
        self.share = None       # (名前, x0, z0, 幅, 奥行)
        self.shared = {}

    # ---- 同じ形をたくさん置く時の「ひな形」 ----
    def new(self, name):
        """with S.new('名前'): の中で作った形は、ひな形になる（置くのは inst）"""
        s = self

        class Ctx:
            def __enter__(self):
                self.o = (s.chunk, s.mode, s.theme, s.share); s.chunk = '@' + name; s.mode = 'vx'; s.theme = 'all'; s.share = None

            def __exit__(self, *a):
                s.chunk, s.mode, s.theme, s.share = self.o
        return Ctx()

    def inst(self, name, x, y, z, yaw=0.0, s=1.0, tint=0xffffff, rot=None):
        R = rot_y(yaw) if rot is None else np.asarray(rot, float)
        assert any(k[0] == '@' + name for k in self.b), name
        self.insts.setdefault((self.chunk, self.theme, name), []).append(np.concatenate([(R * s).ravel(), [x, y, z], srgb(tint)]))

    def bucket(self, mat):
        k = (self.chunk, self.theme, mat, self.mode)
        if k not in self.b:
            self.b[k] = Bucket()
        return self.b[k]

    def raw(self, mat, P, N, UV, I, col=0xffffff, rough=0.5, metal=0.0, chart=None):
        """頂点の束をそのまま足す。col は1色か頂点ごとの配列"""
        P = np.asarray(P, float).reshape(-1, 3)
        N = np.asarray(N, float).reshape(-1, 3)
        n = len(P)
        if mat == 'cut':                     # 両面の薄い物も、三角の巻き順を法線の向きにそろえる
            I = np.array(I, int).reshape(-1, 3); g = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); w = (g * N[I].sum(1)).sum(1) < 0; I[w] = I[w][:, [0, 2, 1]]
        b = self.bucket(mat)
        UV = np.zeros((n, 2)) if UV is None else np.asarray(UV, float).reshape(-1, 2)
        if isinstance(col, np.ndarray) and col.ndim == 2:
            C = col[:, :3]
        else:
            C = np.tile(srgb(col), (n, 1))
        C = np.concatenate([C, np.full((n, 1), rough) if np.isscalar(rough) else np.asarray(rough).reshape(-1, 1)], 1)
        b.P.append(P); b.N.append(N); b.U.append(UV); b.C.append(C)
        b.M.append(np.full(n, metal) if np.isscalar(metal) else np.asarray(metal, float))
        b.I.append(np.asarray(I, int).reshape(-1, 3) + b.n)
        if self.mode == 'lm':
            assert chart is not None, 'lm には chart が必要'
            if self.share:
                nm, sx, sz, sw, sh = self.share
                if nm not in self.shared:
                    self.shared[nm] = len(self.charts); self.charts.append([sw, sh, self.dens])
                cid = self.shared[nm]; q = P[:, [0, 2]]; lo = np.array([sx, sz])
            else:
                q = np.asarray(chart, float).reshape(-1, 2)
                lo = q.min(0); hi = q.max(0); cid = len(self.charts)
                self.charts.append([hi[0] - lo[0], hi[1] - lo[1], self.dens])
            b.L.append(np.concatenate([np.full((n, 1), cid), q - lo], 1))
        else:
            b.L.append(np.zeros((n, 3)))
        b.n += n

    # ---- 面 ----
    def quad(self, mat, p, nrm=None, uv=None, s=1.0, uvo=(0, 0), swap=False, **k):
        """4点の面。uv が無ければ m 単位で貼る（s=1mあたりの繰り返し）"""
        p = np.asarray(p, float)
        n = np.cross(p[1] - p[0], p[3] - p[0]); n /= (np.linalg.norm(n) or 1)
        idx = [0, 1, 2, 0, 2, 3]
        if nrm is not None and np.dot(n, nrm) < 0:
            idx = [0, 2, 1, 0, 3, 2]; n = -n
        e = p[1] - p[0]; L = np.linalg.norm(e) or 1; e /= L
        g = np.cross(n, e) if (nrm is None or idx[1] == 1) else -np.cross(n, e)
        q = np.stack([(p - p[0]) @ e, (p - p[0]) @ g], 1)
        if uv is None:
            uv = q * s + np.asarray(uvo)
            if swap:
                uv = uv[:, ::-1]
        self.raw(mat, p, np.tile(n, (4, 1)), uv, idx, chart=q, **k)

    def rect_y(self, mat, x0, z0, x1, z1, y, up=True, s=1.0, **k):
        P = [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]]
        uv = k.pop('uv', [[a[0] * s, a[2] * s] for a in P])
        self.quad(mat, P, (0, 1 if up else -1, 0), uv=uv, **k)

    def poly(self, mat, outline, holes, y, up=True, s=1.0, polar=None, **k):
        """平らな多角形（穴あき）。polar=(cx,cz,rs,as) なら円周方向に貼る"""
        rings = [outline] + list(holes or [])
        vs = [[Vector((p[0], p[1], 0)) for p in r] for r in rings]
        tris = tessellate_polygon(vs)
        al = np.array([p for r in rings for p in r], float)[:, :2]
        P = np.stack([al[:, 0], np.full(len(al), y), al[:, 1]], 1)
        I = []
        for t in tris:
            a, b, c = (al[i] for i in t)
            cr = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1])
            I.append(t if (cr > 0) == up else (t[0], t[2], t[1]))
        self.raw(mat, P, np.tile([0, 1 if up else -1, 0], (len(al), 1)), al * s, I, chart=al, **k)

    def ring_y(self, mat, cx, cz, r0, r1, y, seg=96, up=True, s=1.0, polar=False, a0=0.0, a1=TAU, sub=1, reps=None, **k):
        """ドーナツ形の床・天井。polar=True で円周方向にタイルを並べる"""
        a = np.linspace(a0, a1, seg + 1); r = np.linspace(r0, r1, sub + 1)
        A, R = np.meshgrid(a, r)
        P = np.stack([cx + np.cos(A) * R, np.full(A.shape, y), cz + np.sin(A) * R], -1).reshape(-1, 3)
        if polar:
            rm = (r0 + r1) / 2; rep = reps or round((a1 - a0) * rm * s)
            UV = np.stack([(A - a0) / (a1 - a0) * rep, (R - r0) * s], -1).reshape(-1, 2)
        else:
            UV = P[:, [0, 2]] * s
        I = []
        w = seg + 1
        for j in range(sub):
            for i in range(seg):
                v = j * w + i
                q = [v, v + 1, v + w + 1, v + w]
                I += [[q[0], q[1], q[2]], [q[0], q[2], q[3]]] if up else [[q[0], q[2], q[1]], [q[0], q[3], q[2]]]
        self.raw(mat, P, np.tile([0, 1 if up else -1, 0], (len(P), 1)), UV, I, chart=P[:, [0, 2]], **k)

    # ---- 箱（bv>0 で角を落とす。法線は面に合わせるので、なめらかに光る） ----
    def box(self, mat, x0, y0, z0, x1, y1, z1, bv=0.0, skip='', s=1.0, grain=None, yaw=0.0, **k):
        """grain: 木目の向き 'x' 'y' 'z'（None なら面ごとに自然な向き）"""
        if x0 > x1: x0, x1 = x1, x0
        if y0 > y1: y0, y1 = y1, y0
        if z0 > z1: z0, z1 = z1, z0
        c = np.array([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]); h = np.array([x1 - x0, y1 - y0, z1 - z0]) / 2
        self.obox(mat, c, h, bv=bv, skip=skip, s=s, grain=grain, rot=rot_y(yaw) if yaw else None, **k)

    def obox(self, mat, c, h, rot=None, bv=0.0, skip='', s=1.0, grain=None, uvrect=None, **k):
        c = np.asarray(c, float); h = np.asarray(h, float)
        bv = min(bv, float(h.min()) * 0.9)
        P, N, UV, I, Q = [], [], [], [], []
        faces = [('t', 1, 1, 0, 2), ('b', 1, -1, 0, 2), ('n', 2, -1, 0, 1), ('s', 2, 1, 0, 1), ('w', 0, -1, 2, 1), ('e', 0, 1, 2, 1)]
        ids = {}
        cu = 0.0
        ga = {'x': 0, 'y': 1, 'z': 2}.get(grain)
        for nm, ax, sg, ua, va in faces:
            if nm in skip and bv <= 0:
                continue
            n = np.zeros(3); n[ax] = sg
            b0 = len(P)
            for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                p = np.zeros(3); p[ax] = sg * h[ax]; p[ua] = su * (h[ua] - bv); p[va] = sv * (h[va] - bv)
                ids[(nm, su, sv)] = len(P)
                P.append(p); N.append(n)
                w = p + c
                if uvrect is not None:      # 絵を1面に1枚ずつ貼る
                    u0, v0, u1, v1 = uvrect
                    UV.append([u0 + (u1 - u0) * (su * (1 if nm in 'se' else -1) + 1) / 2, v0 + (v1 - v0) * (sv + 1) / 2])
                elif ga is not None and ga == ua:
                    UV.append([w[va] * s, w[ua] * s])
                else:
                    UV.append([w[ua] * s, w[va] * s])
                Q.append([cu + (su + 1) * h[ua], (sv + 1) * h[va]])
            cu += 2 * h[ua] + (0.12 if self.mode == 'lm' else 0.02)
            if nm in skip:
                continue
            f = [b0, b0 + 1, b0 + 2, b0 + 3]
            if np.dot(np.cross(P[f[1]] - P[f[0]], P[f[3]] - P[f[0]]), n) < 0:
                f = f[::-1]
            I += [[f[0], f[1], f[2]], [f[0], f[2], f[3]]]
        if bv > 0:
            I += _bevel_tris(P, N, faces, ids)
        P = np.array(P); N = np.array(N)
        if rot is not None:
            P = P @ rot.T; N = N @ rot.T
        self.raw(mat, P + c, N, UV, I, chart=Q, **k)

    # ---- 回転体・円柱 ----
    def lathe(self, mat, cx, cz, prof, seg=24, sharp=40, s=1.0, a0=0.0, a1=TAU, uvrep=None, y=0.0, scale=1.0, **k):
        """prof=[(半径,高さ)…]。曲がりがきつい所だけ角を立てる"""
        prof = [(p[0] * scale, p[1] * scale + y) for p in prof]
        segs = []
        for i in range(len(prof) - 1):
            d = (prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1]); L = math.hypot(*d) or 1
            segs.append((d[1] / L, -d[0] / L))
        rows = []       # (r,y,nr,ny,len)
        acc = 0.0; pairs = []
        for i, sg in enumerate(segs):
            def nm(j):
                if j < 0 or j >= len(segs) or math.degrees(math.acos(max(-1, min(1, sg[0] * segs[j][0] + sg[1] * segs[j][1])))) > sharp:
                    return sg
                a = (sg[0] + segs[j][0], sg[1] + segs[j][1]); l = math.hypot(*a) or 1
                return (a[0] / l, a[1] / l)
            na, nb = nm(i - 1), nm(i + 1)
            L = math.hypot(prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1])
            rows += [(prof[i][0], prof[i][1], na[0], na[1], acc), (prof[i + 1][0], prof[i + 1][1], nb[0], nb[1], acc + L)]
            pairs.append((len(rows) - 2, len(rows) - 1)); acc += L
        a = np.linspace(a0, a1, seg + 1); ca, sa = np.cos(a), np.sin(a)
        R = np.array(rows); w = seg + 1
        P = np.stack([cx + np.outer(R[:, 0], ca), np.repeat(R[:, 1:2], w, 1), cz + np.outer(R[:, 0], sa)], -1).reshape(-1, 3)
        N = np.stack([np.outer(R[:, 2], ca), np.repeat(R[:, 3:4], w, 1), np.outer(R[:, 2], sa)], -1).reshape(-1, 3)
        rm = max(p[0] for p in prof)
        Q = np.stack([np.tile(a - a0, (len(R), 1)) * rm, np.repeat(R[:, 4:5], w, 1)], -1).reshape(-1, 2)
        UV = Q * s if uvrep is None else np.stack([np.tile(np.linspace(0, uvrep[0], w), (len(R), 1)), np.repeat(R[:, 4:5] / (acc or 1) * uvrep[1], w, 1)], -1).reshape(-1, 2)
        I = []
        for r0, r1 in pairs:
            for i in range(seg):
                v0, v1 = r0 * w + i, r1 * w + i
                if R[r0][0] > 1e-6: I.append([v0, v1, v0 + 1])
                if R[r1][0] > 1e-6: I.append([v0 + 1, v1, v1 + 1])
        self.raw(mat, P, N, UV, I, chart=Q, **k)

    def cyl(self, mat, cx, cz, r, y0, y1, seg=24, bv=0.0, cap=True, bot=False, **k):
        pr = []
        if bot: pr += [(0, y0)]
        pr += [(r, y0)]
        if bv > 0: pr += [(r, y1 - bv), (r - bv, y1)]
        else: pr += [(r, y1)]
        if cap: pr += [(0, y1)]
        self.lathe(mat, cx, cz, pr, seg=seg, sharp=50 if bv else 40, **k)

    # ---- 断面を道にそって動かす（手すり・下がり壁・光の溝など） ----
    def sweep(self, mat, path, prof, closed=False, prof_closed=True, sharp=40, s=1.0, side=1, strips=None, caps=False, **k):
        """path=[(x,y,z)…]（ほぼ水平か斜め）、prof=[(横,高さ)…]。横は進む向きの右側が＋"""
        path = np.asarray(path, float); n = len(path)
        nx = np.zeros((n, 3))
        for i in range(n):
            a = path[i - 1] if (i > 0 or closed) else None
            b = path[(i + 1) % n] if (i < n - 1 or closed) else None
            ds = []
            if a is not None: ds.append(path[i] - a)
            if b is not None: ds.append(b - path[i])
            rs = []
            for d in ds:
                L = math.hypot(d[0], d[2]) or 1; rs.append(np.array([-d[2] / L, 0, d[0] / L]))
            v = sum(rs); l = np.linalg.norm(v) or 1; v = v / l
            c = max(0.35, float(np.dot(v, rs[0])))
            nx[i] = v / c * side
        m = len(prof); cnt = m if prof_closed else m - 1
        segN = []
        for j in range(cnt):
            a, b = prof[j], prof[(j + 1) % m]; d = (b[0] - a[0], b[1] - a[1]); L = math.hypot(*d) or 1
            segN.append((d[1] / L, -d[0] / L, L))
        ar = sum(prof[j][0] * prof[(j + 1) % m][1] - prof[(j + 1) % m][0] * prof[j][1] for j in range(m))
        fl = 1 if (ar >= 0 or not prof_closed) else -1
        dist = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.vstack([path, path[:1]]) if closed else path, axis=0), axis=1))])
        rows = n + 1 if closed else n
        rng = range(cnt) if strips is None else strips
        for grp in ([list(rng)] if self.mode != 'lm' else [[j for j in rng]]):
            P, N, UV, Q, I = [], [], [], [], []
            acc = 0.0
            for j in grp:
                a, b = prof[j], prof[(j + 1) % m]; sn = segN[j]
                def cn(jj):
                    if not prof_closed and (jj < 0 or jj >= cnt): return sn
                    o = segN[jj % cnt]
                    if math.degrees(math.acos(max(-1, min(1, sn[0] * o[0] + sn[1] * o[1])))) > sharp: return sn
                    v = (sn[0] + o[0], sn[1] + o[1]); l = math.hypot(*v) or 1
                    return (v[0] / l, v[1] / l)
                na, nb = cn(j - 1), cn(j + 1)
                b0 = len(P)
                for i in range(rows):
                    q = path[i % n]; e = nx[i % n]; eu = e / (np.linalg.norm(e) or 1)
                    for pt, nn, vv in ((a, na, acc), (b, nb, acc + sn[2])):
                        P.append(q + e * pt[0] + np.array([0, pt[1], 0])); N.append((eu * nn[0] + np.array([0, nn[1], 0])) * fl)
                        UV.append([dist[i] * s, vv * s]); Q.append([dist[i], vv])
                for i in range(rows - 1):
                    v = b0 + i * 2
                    t = [[v, v + 1, v + 3], [v, v + 3, v + 2]]
                    g = np.cross(P[t[0][1]] - P[t[0][0]], P[t[0][2]] - P[t[0][0]])
                    if np.dot(g, N[v]) < 0: t = [[x[0], x[2], x[1]] for x in t]
                    I += t
                acc += sn[2] + (0.10 if self.mode == 'lm' else 0.02)
            self.raw(mat, P, N, UV, I, chart=Q, **k)
        if caps and not closed:
            for i, sg in ((0, -1), (n - 1, 1)):
                d = path[1] - path[0] if i == 0 else path[-1] - path[-2]
                d = d / np.linalg.norm(d) * sg
                P = [path[i] + nx[i] * a[0] + np.array([0, a[1], 0]) for a in prof]
                tr = tessellate_polygon([[Vector((a[0], a[1], 0)) for a in prof]])
                I = []
                for t in tr:
                    g = np.cross(P[t[1]] - P[t[0]], P[t[2]] - P[t[0]])
                    I.append(t if np.dot(g, d) > 0 else (t[0], t[2], t[1]))
                self.raw(mat, P, np.tile(d, (m, 1)), np.array(prof) * s, I, chart=np.array(prof), **k)

    def tube(self, mat, pts, r, seg=8, closed=False, **k):
        """まるいパイプ（どの向きでもよい）"""
        pts = np.asarray(pts, float); n = len(pts)
        rr = np.full(n, r) if np.isscalar(r) else np.asarray(r, float)
        T = np.zeros((n, 3))
        for i in range(n):
            a = pts[i - 1] if (i or closed) else pts[i]; b = pts[(i + 1) % n] if (i < n - 1 or closed) else pts[i]
            T[i] = (b - a) / (np.linalg.norm(b - a) or 1)
        u = np.cross(T[0], [0, 1, 0]);
        if np.linalg.norm(u) < 1e-3: u = np.array([1.0, 0, 0])
        u /= np.linalg.norm(u); P, N, UV, I = [], [], [], []
        d = 0.0; rows = n + 1 if closed else n
        for i in range(rows):
            t = T[i % n]; u = u - t * np.dot(u, t); u /= (np.linalg.norm(u) or 1); v = np.cross(t, u)
            if i: d += np.linalg.norm(pts[i % n] - pts[(i - 1) % n])
            for j in range(seg + 1):
                a = j / seg * TAU; e = u * math.cos(a) + v * math.sin(a)
                P.append(pts[i % n] + e * rr[i % n]); N.append(e); UV.append([d, j / seg])
        w = seg + 1
        for i in range(rows - 1):
            for j in range(seg):
                a = i * w + j; I += [[a, a + 1, a + w], [a + 1, a + w + 1, a + w]]
        P = np.array(P); N = np.array(N); I = np.array(I)
        g = np.cross(P[I[0][1]] - P[I[0][0]], P[I[0][2]] - P[I[0][0]])
        if np.dot(g, N[I[0][0]]) < 0: I = I[:, [0, 2, 1]]
        self.raw(mat, P, N, UV, I, chart=np.array(UV) * [1, 2 * math.pi * float(np.max(rr))], **k)

    def sphere(self, mat, c, r, seg=16, rings=10, sy=1.0, **k):
        a = np.linspace(0, TAU, seg + 1); b = np.linspace(0, math.pi, rings + 1)
        A, B = np.meshgrid(a, b)
        N = np.stack([np.sin(B) * np.cos(A), np.cos(B), np.sin(B) * np.sin(A)], -1).reshape(-1, 3)
        P = N * [r, r * sy, r] + np.asarray(c)
        I = []; w = seg + 1
        for j in range(rings):
            for i in range(seg):
                v = j * w + i
                if j: I.append([v, v + 1, v + w])
                if j < rings - 1: I.append([v + 1, v + w + 1, v + w])
        self.raw(mat, P, N, np.stack([A / TAU, 1 - B / math.pi], -1).reshape(-1, 2), I, chart=np.stack([A * r, B * r], -1).reshape(-1, 2), **k)

    def mesh(self, mat, m, pos=(0, 0, 0), yaw=0.0, scale=1.0, col=0xffffff, rough=None, metal=0.0, tilt=None, uvmap=None):
        """読みこんだモデル（dict: P N U I）を置く"""
        R = rot_y(yaw)
        if tilt is not None: R = R @ tilt
        sc = np.asarray(scale if not np.isscalar(scale) else (scale,) * 3, float)
        P = (m['P'] * sc) @ R.T + np.asarray(pos)
        N = (m['N'] / sc) @ R.T; N /= np.maximum(1e-9, np.linalg.norm(N, axis=1, keepdims=True))
        U = m['U'] if uvmap is None else m['U'] * [uvmap[2] - uvmap[0], uvmap[3] - uvmap[1]] + [uvmap[0], uvmap[1]]
        C = m.get('C')
        self.raw(mat, P, N, U, m['I'], col=(C * srgb(col)) if C is not None else col, rough=m.get('R', 0.6) if rough is None else rough, metal=metal, chart=U)

    def light(self, kind, pos, power, col=(1, 0.86, 0.7), size=0.1, spread=2.2, dir=(0, -1, 0), size2=None, ax=None):
        self.lights.append(dict(kind=kind, pos=tuple(pos), power=power, col=tuple(col), size=size, size2=size2, spread=spread, dir=tuple(dir), theme=self.theme, ax=ax))

    def twinkle(self, x, y, z, s, col, sp=1.0):
        self.points.append((self.theme, x, y, z, s, col, sp))


def _bevel_tris(P, N, faces, ids):
    """角を落とした箱の、ななめの面と三角"""
    I = []
    key = {}
    for (nm, su, sv), i in ids.items():
        f = next(q for q in faces if q[0] == nm)
        s = [0, 0, 0]; s[f[1]] = f[2]; s[f[3]] = su; s[f[4]] = sv
        key.setdefault(tuple(s), {})[f[1]] = i
    def add(t):
        g = np.cross(P[t[1]] - P[t[0]], P[t[2]] - P[t[0]]); m = N[t[0]] + N[t[1]] + N[t[2]]
        I.append(t if np.dot(g, m) > 0 else [t[0], t[2], t[1]])
    for s, d in key.items():
        if len(d) == 3: add([d[0], d[1], d[2]])
    for ax in range(3):
        o = [a for a in range(3) if a != ax]
        for s0 in (-1, 1):
            for s1 in (-1, 1):
                a = [0, 0, 0]; a[o[0]] = s0; a[o[1]] = s1; b = a[:]; a[ax] = -1; b[ax] = 1
                A, B = key.get(tuple(a), {}), key.get(tuple(b), {})
                if all(q in A and q in B for q in o):
                    add([A[o[0]], B[o[0]], B[o[1]]]); add([A[o[0]], B[o[1]], A[o[1]]])
    return I


def rot_y(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def rot_ax(ax, a):
    c, s = math.cos(a), math.sin(a)
    return {'x': np.array([[1, 0, 0], [0, c, -s], [0, s, c]]), 'z': np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]]), 'y': rot_y(a)}[ax]


def circle(cx, cz, r, n, a0=0.0):
    return [(cx + math.cos(a0 + i / n * TAU) * r, cz + math.sin(a0 + i / n * TAU) * r) for i in range(n)]


def rect(x0, z0, x1, z1):
    return [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]


def pip(x, z, pts):
    r = False; j = len(pts) - 1
    for i in range(len(pts)):
        a, b = pts[i], pts[j]
        if (a[1] > z) != (b[1] > z) and x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]: r = not r
        j = i
    return r
