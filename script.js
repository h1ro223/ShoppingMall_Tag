/* =========================================================
   超巨大モール鬼ごっこ ～MEGA MALL TAG～  script.js
   マップ探索版（鬼・逃げCPU・スタミナ・アイテムは次の段階で追加）
   made by hiro/ヒロ  https://github.com/h1ro223
   ※非公式のパロディ作品です。実在の企業・店舗とは関係ありません。
   ========================================================= */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

window.__mallBoot = true;

// ---------------------------------------------------------
// 1. 調整用の設定値（ゲームのバランスはここにまとめる）
// ---------------------------------------------------------
const CONFIG = {
  walkSpeed: 4.0,          // 歩き（秒速m）
  dashSpeed: 7.0,          // ダッシュ（秒速m）
  escalatorBelt: 1.6,      // エスカレーターの速さ（秒速m）
  elevatorSpeed: 2.8,      // エレベーターの速さ（秒速m）
  elevatorDoorTime: 0.9,   // ドアの開け閉めにかかる秒数
  elevatorWait: 3.4,       // ドアが開いている秒数
  playerRadius: 0.3,
  eyeHeight: 1.6,
  // ↓ 次の段階（鬼ごっこ本体）で使う設定。ここで人数や時間を変える
  oniCount: 4,
  oniSpeed: 5.0,
  timeLimitSec: 600,
  // 画質ごとの設定。post=後処理 ao=隅の陰 bloom=光のにじみ refl=床の映り込み msaa=ふちのギザギザ取り
  quality: {
    low:  { prMax: 1.0,  prScale: 0.85, far: 150, fogNear: 50,  crowd: 31,  aniso: 2, spray: false, loadR: 24, post: false, ao: false, bloom: false, refl: false, msaa: 0 },
    mid:  { prMax: 1.5,  prScale: 1.0,  far: 240, fogNear: 90,  crowd: 73,  aniso: 4, spray: true,  loadR: 32, post: true,  ao: false, bloom: true,  refl: false, reflPz: 0.4, msaa: 4 },
    high: { prMax: 1.75, prScale: 1.0,  far: 380, fogNear: 140, crowd: 112, aniso: 8, spray: true,  loadR: 40, post: true,  ao: true, aoScale: 0.5, aoSamples: 12, bloom: true, refl: true, msaa: 4 },
  },
};
const CROWD_MAX = 160;

// ---------------------------------------------------------
// 2. 保存する設定（壊れていても起動できるようにする）
// ---------------------------------------------------------
const SETTINGS_KEY = 'megaMallTag.settings.v1';
const DEFAULT_SETTINGS = { quality: 'mid', sens: 1.0, vol: 0.7, invertY: false, showFps: false, view: 0, theme: 'xmas' };
function loadSettings() {
  const s = { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return s;
    const o = JSON.parse(raw);
    if (o && typeof o === 'object') {
      if (['low', 'mid', 'high'].includes(o.quality)) s.quality = o.quality;
      if (typeof o.sens === 'number' && isFinite(o.sens)) s.sens = Math.min(2.5, Math.max(0.3, o.sens));
      if (typeof o.vol === 'number' && isFinite(o.vol)) s.vol = Math.min(1, Math.max(0, o.vol));
      if (typeof o.invertY === 'boolean') s.invertY = o.invertY;
      if (typeof o.showFps === 'boolean') s.showFps = o.showFps;
      if (o.view === 0 || o.view === 1 || o.view === 2) s.view = o.view;   // 0=一人称 1=三人称（前から） 2=三人称（うしろから）
      if (o.theme === 'green' || o.theme === 'xmas') s.theme = o.theme;   // 館内のテーマ（green=おしゃれモール / xmas=クリスマス）
    }
  } catch (e) {
    try { localStorage.removeItem(SETTINGS_KEY); } catch (e2) { /* 何もしない */ }
  }
  return s;
}
const settings = loadSettings();
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* 保存できなくても続行 */ }
}

// ---------------------------------------------------------
// 3. 乱数（モールの形は毎回同じになるよう固定のタネを使う）
// ---------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeRng(seed) {
  const r = mulberry32(seed);
  return {
    r,
    f: (a, b) => a + (b - a) * r(),
    i: (a, b) => Math.floor(a + (b - a + 1) * r()),
    pick: (arr) => arr[Math.floor(r() * arr.length) % arr.length],
    chance: (p) => r() < p,
    shuffle: (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; },
  };
}
const RNG = makeRng(20261219);   // 店の並び・名前用
const TRNG = makeRng(777);       // テクスチャ用
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------
// 4. 高さの基本
// ---------------------------------------------------------
const LEVEL = [0, 6, 11.5];
const ROOF = 17;
const SLAB = 0.5;
const FLOORS = 3;
const ceilY = (f) => (f < 2 ? LEVEL[f + 1] : ROOF) - SLAB;   // モール通路の天井
const STORE_H = 3.2;     // 店のガラス面の高さ
const SHOP_CEIL = 4.0;   // 店内の天井
const FLOOR_NAMES = ['1F', '2F', '3F'];

// ---------------------------------------------------------
// 5. 当たり判定グリッド（0.25m単位・階ごと）
// ---------------------------------------------------------
const CELL = 0.25, GX0 = -8, GZ0 = -22, GW = 1960, GH = 576;
const C_SOLID = 0, C_WALK = 1, C_VOID = 2, C_ESC = 3, C_EV = 4;
const GRID = [new Uint8Array(GW * GH), new Uint8Array(GW * GH), new Uint8Array(GW * GH)];
const ZONE = [new Uint16Array(GW * GH), new Uint16Array(GW * GH), new Uint16Array(GW * GH)];

const Z_NMALL = 1, Z_SMALL = 2, Z_PLAZA = 3, Z_WCOURT = 4, Z_ECOURT = 5, Z_RUNG = 6, Z_ENT = 7, Z_WC = 8, Z_EVHALL = 9, Z_REST = 10, Z_PLANT = 11;
const ZONE_NAMES = {
  [Z_NMALL]: '北モール', [Z_SMALL]: '南モール', [Z_PLAZA]: 'センターコート', [Z_WCOURT]: 'ウエストコート',
  [Z_ECOURT]: 'イーストコート', [Z_RUNG]: '連絡通路', [Z_ENT]: '出入口', [Z_WC]: 'トイレ',
  [Z_EVHALL]: 'エレベーターホール', [Z_REST]: '休憩スペース', [Z_PLANT]: '植え込み',
};
const isPublicZone = (z) => z >= 1 && z <= 7;

function cellIdx(x, z) {
  const i = Math.floor((x - GX0) / CELL), k = Math.floor((z - GZ0) / CELL);
  if (i < 0 || k < 0 || i >= GW || k >= GH) return -1;
  return k * GW + i;
}
function cellCode(f, x, z) { const id = cellIdx(x, z); return id < 0 ? C_SOLID : GRID[f][id]; }
function cellZone(f, x, z) { const id = cellIdx(x, z); return id < 0 ? 0 : ZONE[f][id]; }

// mode 'c' = マスの中心が入っていれば塗る / 'k' = 少しでも重なれば塗る
function rasterRect(f, x0, z0, x1, z1, code, zid, mode) {
  if (x0 > x1) { const t = x0; x0 = x1; x1 = t; }
  if (z0 > z1) { const t = z0; z0 = z1; z1 = t; }
  let i0, i1, k0, k1;
  if (mode === 'k') {
    i0 = Math.floor((x0 - GX0) / CELL + 1e-4); i1 = Math.floor((x1 - GX0) / CELL - 1e-4);
    k0 = Math.floor((z0 - GZ0) / CELL + 1e-4); k1 = Math.floor((z1 - GZ0) / CELL - 1e-4);
  } else {
    i0 = Math.ceil((x0 - GX0) / CELL - 0.5); i1 = Math.floor((x1 - GX0) / CELL - 0.5);
    k0 = Math.ceil((z0 - GZ0) / CELL - 0.5); k1 = Math.floor((z1 - GZ0) / CELL - 0.5);
  }
  i0 = Math.max(0, i0); k0 = Math.max(0, k0); i1 = Math.min(GW - 1, i1); k1 = Math.min(GH - 1, k1);
  const g = GRID[f], zn = ZONE[f];
  for (let k = k0; k <= k1; k++) {
    let id = k * GW + i0;
    for (let i = i0; i <= i1; i++, id++) {
      if (code !== null) g[id] = code;
      if (zid !== undefined && zid !== null) zn[id] = zid;
    }
  }
}
function pip(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], zi = pts[i][1], xj = pts[j][0], zj = pts[j][1];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) inside = !inside;
  }
  return inside;
}
function rasterPoly(f, pts, code, zid) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  const i0 = Math.max(0, Math.floor((x0 - GX0) / CELL)), i1 = Math.min(GW - 1, Math.floor((x1 - GX0) / CELL));
  const k0 = Math.max(0, Math.floor((z0 - GZ0) / CELL)), k1 = Math.min(GH - 1, Math.floor((z1 - GZ0) / CELL));
  const g = GRID[f], zn = ZONE[f];
  for (let k = k0; k <= k1; k++) {
    const cz = GZ0 + (k + 0.5) * CELL;
    for (let i = i0; i <= i1; i++) {
      const cx = GX0 + (i + 0.5) * CELL;
      if (pip(cx, cz, pts)) { const id = k * GW + i; if (code !== null) g[id] = code; if (zid !== undefined && zid !== null) zn[id] = zid; }
    }
  }
}
function rasterCircle(f, cx, cz, r, code, zid) {
  const i0 = Math.max(0, Math.floor((cx - r - GX0) / CELL)), i1 = Math.min(GW - 1, Math.floor((cx + r - GX0) / CELL));
  const k0 = Math.max(0, Math.floor((cz - r - GZ0) / CELL)), k1 = Math.min(GH - 1, Math.floor((cz + r - GZ0) / CELL));
  for (let k = k0; k <= k1; k++) {
    const z = GZ0 + (k + 0.5) * CELL;
    for (let i = i0; i <= i1; i++) {
      const x = GX0 + (i + 0.5) * CELL;
      if ((x - cx) * (x - cx) + (z - cz) * (z - cz) <= r * r) { const id = k * GW + i; if (code !== null) GRID[f][id] = code; if (zid !== undefined && zid !== null) ZONE[f][id] = zid; }
    }
  }
}
// 斜めの壁（太さhalf）を少し大きめに塗る
function rasterSeg(f, x0, z0, x1, z1, half, code) {
  const pad = half + CELL * 0.72;
  const i0 = Math.max(0, Math.floor((Math.min(x0, x1) - pad - GX0) / CELL)), i1 = Math.min(GW - 1, Math.floor((Math.max(x0, x1) + pad - GX0) / CELL));
  const k0 = Math.max(0, Math.floor((Math.min(z0, z1) - pad - GZ0) / CELL)), k1 = Math.min(GH - 1, Math.floor((Math.max(z0, z1) + pad - GZ0) / CELL));
  const dx = x1 - x0, dz = z1 - z0, L2 = dx * dx + dz * dz || 1;
  for (let k = k0; k <= k1; k++) {
    const z = GZ0 + (k + 0.5) * CELL;
    for (let i = i0; i <= i1; i++) {
      const x = GX0 + (i + 0.5) * CELL;
      const t = clamp(((x - x0) * dx + (z - z0) * dz) / L2, 0, 1);
      const px = x0 + dx * t - x, pz = z0 + dz * t - z;
      if (px * px + pz * pz <= pad * pad) GRID[f][k * GW + i] = code;
    }
  }
}
function rasterFixtureRect(f, x0, z0, x1, z1) {
  const thin = Math.min(Math.abs(x1 - x0), Math.abs(z1 - z0)) < 0.32;
  rasterRect(f, x0, z0, x1, z1, C_SOLID, null, thin ? 'k' : 'c');
}

// ---------------------------------------------------------
// 6. 形状をまとめて作る仕組み（描画を軽くするため1つにまとめる）
// ---------------------------------------------------------
const _tmpColor = new THREE.Color();
const colorCache = new Map();
function lc(hex) {
  let v = colorCache.get(hex);
  if (!v) { _tmpColor.setHex(hex); v = [_tmpColor.r, _tmpColor.g, _tmpColor.b]; colorCache.set(hex, v); }
  return v;
}
const toLin = (c) => (typeof c === 'number' ? lc(c) : c);
const mulC = (c, k) => { const a = toLin(c); return [a[0] * k, a[1] * k, a[2] * k]; };

class GrowF {
  constructor(n) { this.a = new Float32Array(n); this.l = 0; }
  ensure(n) { if (this.l + n > this.a.length) { let m = this.a.length * 2; while (m < this.l + n) m *= 2; const b = new Float32Array(m); b.set(this.a.subarray(0, this.l)); this.a = b; } }
  out() { return this.a.slice(0, this.l); }
}
class GrowU {
  constructor(n) { this.a = new Uint32Array(n); this.l = 0; }
  ensure(n) { if (this.l + n > this.a.length) { let m = this.a.length * 2; while (m < this.l + n) m *= 2; const b = new Uint32Array(m); b.set(this.a.subarray(0, this.l)); this.a = b; } }
  out() { return this.a.slice(0, this.l); }
}
class Batch {
  constructor(mat) { this.mat = mat; this.p = new GrowF(1536); this.n = new GrowF(1536); this.u = new GrowF(1024); this.c = new GrowF(1536); this.i = new GrowU(1536); this.vc = 0; }
  vert(x, y, z, nx, ny, nz, u, v, c) {
    const P = this.p, N = this.n, U = this.u, C = this.c;
    P.ensure(3); N.ensure(3); U.ensure(2); C.ensure(3);
    P.a[P.l++] = x; P.a[P.l++] = y; P.a[P.l++] = z;
    N.a[N.l++] = nx; N.a[N.l++] = ny; N.a[N.l++] = nz;
    U.a[U.l++] = u; U.a[U.l++] = v;
    C.a[C.l++] = c[0]; C.a[C.l++] = c[1]; C.a[C.l++] = c[2];
    return this.vc++;
  }
  tri(a, b, c) { const I = this.i; I.ensure(3); I.a[I.l++] = a; I.a[I.l++] = b; I.a[I.l++] = c; }
}
// 広場パック用の目印：'K'=いつも残す 'P'=パックがある時は隠す ''=広場の範囲だけ隠す
let PTAG = '';
let MTAG = '';                                    // 'M'＝モール全体のパック（assets/mall）を使う時も残す物。ほかは隠して差しかえる
const withMall = (fn) => { const o = MTAG; MTAG = 'M'; fn(); MTAG = o; };
const withTag = (t, fn) => { const o = PTAG; PTAG = t; fn(); PTAG = o; };
class Builder {
  constructor(chunked) { this.chunked = chunked; this.map = new Map(); }
  b(mat, f, x) {
    const ch = this.chunked ? clamp(Math.floor((x + 8) / 62), 0, 7) : 0;
    const key = mat + '|' + f + '|' + ch + '|' + PTAG + MTAG;
    let bt = this.map.get(key);
    if (!bt) { bt = new Batch(mat); bt.f = f; bt.ch = ch; bt.tag = PTAG; bt.mall = MTAG; this.map.set(key, bt); }
    return bt;
  }
}
const DEF_UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
const _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _vn = new THREE.Vector3();
// 四角形1枚。nrmの向きに表が向くよう自動で並べ替える
function face(bt, P, nrm, col, uvs) {
  _va.set(P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]);
  _vb.set(P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]);
  _vn.crossVectors(_va, _vb);
  const ord = (_vn.x * nrm[0] + _vn.y * nrm[1] + _vn.z * nrm[2]) >= 0 ? [0, 1, 2, 3] : [0, 3, 2, 1];
  const multi = Array.isArray(col) && Array.isArray(col[0]);
  const uv = uvs || DEF_UV;
  const ids = [];
  for (const o of ord) {
    const p = P[o];
    const c = multi ? col[o] : toLin(col);
    ids.push(bt.vert(p[0], p[1], p[2], nrm[0], nrm[1], nrm[2], uv[o][0], uv[o][1], c));
  }
  bt.tri(ids[0], ids[1], ids[2]); bt.tri(ids[0], ids[2], ids[3]);
}
function quadN(P) { // 4点から法線を計算
  _va.set(P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]);
  _vb.set(P[3][0] - P[0][0], P[3][1] - P[0][1], P[3][2] - P[0][2]);
  _vn.crossVectors(_va, _vb).normalize();
  return [_vn.x, _vn.y, _vn.z];
}
// 箱。skip: t上 b下 n(-z) s(+z) w(-x) e(+x)
function box(B, mat, f, x0, y0, z0, x1, y1, z1, color, o) {
  o = o || {};
  if (x0 > x1) { const t = x0; x0 = x1; x1 = t; }
  if (z0 > z1) { const t = z0; z0 = z1; z1 = t; }
  const bt = B.b(mat, f, (x0 + x1) / 2);
  const c = toLin(color);
  const ao = o.ao === undefined ? 0.84 : o.ao;
  const cb = [c[0] * ao, c[1] * ao, c[2] * ao];
  const s = o.uvs || 1;
  const sk = o.skip || '';
  if (!sk.includes('t')) face(bt, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], o.top ? toLin(o.top) : c, [[x0 * s, z0 * s], [x1 * s, z0 * s], [x1 * s, z1 * s], [x0 * s, z1 * s]]);
  if (!sk.includes('b')) face(bt, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], cb, [[x0 * s, z0 * s], [x1 * s, z0 * s], [x1 * s, z1 * s], [x0 * s, z1 * s]]);
  if (!sk.includes('n')) face(bt, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], [cb, cb, c, c], [[x0 * s, y0 * s], [x1 * s, y0 * s], [x1 * s, y1 * s], [x0 * s, y1 * s]]);
  if (!sk.includes('s')) face(bt, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], [cb, cb, c, c], [[x0 * s, y0 * s], [x1 * s, y0 * s], [x1 * s, y1 * s], [x0 * s, y1 * s]]);
  if (!sk.includes('w')) face(bt, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], [cb, cb, c, c], [[z0 * s, y0 * s], [z1 * s, y0 * s], [z1 * s, y1 * s], [z0 * s, y1 * s]]);
  if (!sk.includes('e')) face(bt, [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], [cb, cb, c, c], [[z0 * s, y0 * s], [z1 * s, y0 * s], [z1 * s, y1 * s], [z0 * s, y1 * s]]);
}
// 向きのある箱（斜めの物用）
function obox(B, mat, f, cx, cz, ux, uz, hl, hw, y0, y1, color, o) {
  o = o || {};
  const nx = -uz, nz = ux;
  const bt = B.b(mat, f, cx);
  const c = toLin(color);
  const ao = o.ao === undefined ? 0.84 : o.ao;
  const cb = [c[0] * ao, c[1] * ao, c[2] * ao];
  const pt = (a, b, y) => [cx + ux * a + nx * b, y, cz + uz * a + nz * b];
  const A = pt(-hl, -hw, 0), Bq = pt(hl, -hw, 0), C = pt(hl, hw, 0), D = pt(-hl, hw, 0);
  const up = (p, y) => [p[0], y, p[2]];
  face(bt, [up(A, y1), up(Bq, y1), up(C, y1), up(D, y1)], [0, 1, 0], c);
  if (!(o.skip || '').includes('b')) face(bt, [up(A, y0), up(Bq, y0), up(C, y0), up(D, y0)], [0, -1, 0], cb);
  const sides = [[A, Bq, [-nx, 0, -nz]], [Bq, C, [ux, 0, uz]], [C, D, [nx, 0, nz]], [D, A, [-ux, 0, -uz]]];
  for (const [p, q, n] of sides) face(bt, [up(p, y0), up(q, y0), up(q, y1), up(p, y1)], n, [cb, cb, c, c]);
}
// 2点を結ぶ細い棒（手すり用）
function rod(B, mat, f, a, b, w, h, color) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const L = Math.hypot(dx, dz);
  // まっすぐ縦の棒は横向きの計算ができない（太さも面の向きも0になり、画面がこわれる）ので、細い箱で作る
  if (L < 1e-4) {
    if (Math.abs(dy) > 1e-6) box(B, mat, f, a[0] - w / 2, Math.min(a[1], b[1]), a[2] - w / 2, a[0] + w / 2, Math.max(a[1], b[1]), a[2] + w / 2, color, { ao: 1 });
    return;
  }
  const nx = -dz / L * w / 2, nz = dx / L * w / 2;
  const bt = B.b(mat, f, (a[0] + b[0]) / 2);
  const c = toLin(color);
  const P = (p, sx, sy) => [p[0] + nx * sx, p[1] + sy, p[2] + nz * sx];
  const top = [P(a, -1, h / 2), P(b, -1, h / 2), P(b, 1, h / 2), P(a, 1, h / 2)];
  face(bt, top, quadN(top)[1] >= 0 ? quadN(top) : quadN(top).map((v) => -v), c);
  const s1 = [P(a, -1, -h / 2), P(b, -1, -h / 2), P(b, -1, h / 2), P(a, -1, h / 2)];
  face(bt, s1, [-nx, 0, -nz].map((v) => v / (w / 2)), c);
  const s2 = [P(a, 1, -h / 2), P(b, 1, -h / 2), P(b, 1, h / 2), P(a, 1, h / 2)];
  face(bt, s2, [nx, 0, nz].map((v) => v / (w / 2)), c);
  const bo = [P(a, -1, -h / 2), P(b, -1, -h / 2), P(b, 1, -h / 2), P(a, 1, -h / 2)];
  face(bt, bo, [0, -1, 0], mulC(c, 0.7));
}
// 平らな多角形（穴あき対応）
// 大きな床・天井は、12mのマス目で切り分ける（何百mもある細長い三角形だと、奥行きの計算がずれて、上の帯やマットの前に一瞬出てくる）
const FLAT_CELL = 12;
function cutCells(poly, ax) {
  let lo = Infinity, hi = -Infinity;
  for (const p of poly) { lo = Math.min(lo, p[ax]); hi = Math.max(hi, p[ax]); }
  const out = [];
  let rest = poly;
  for (let k = Math.floor(lo / FLAT_CELL) + 1; k * FLAT_CELL < hi - 1e-6; k++) {
    const v = k * FLAT_CELL, A = [], C = [];
    if (v <= lo + 1e-6) continue;
    for (let i = 0; i < rest.length; i++) {
      const p = rest[i], q = rest[(i + 1) % rest.length], dp = p[ax] - v, dq = q[ax] - v;
      if (dp <= 0) A.push(p);
      if (dp >= 0) C.push(p);
      if (dp * dq < 0) {   // となりの三角形と切り口がぴったり同じになるよう、小さい側から計算する
        const [m, n] = dp < 0 ? [p, q] : [q, p], t = (v - m[ax]) / (n[ax] - m[ax]), w = [0, 0];
        w[ax] = v; w[1 - ax] = m[1 - ax] + (n[1 - ax] - m[1 - ax]) * t;
        A.push(w); C.push(w);
      }
    }
    if (A.length > 2) out.push(A);
    rest = C;
    if (rest.length < 3) break;
  }
  if (rest.length > 2) out.push(rest);
  return out;
}
function shapeFlat(B, mat, f, contour, holes, y, up, color, uvs) {
  uvs = uvs || 1;
  const cont = contour.map((p) => new THREE.Vector2(p[0], p[1]));
  const hs = (holes || []).map((h) => h.map((p) => new THREE.Vector2(p[0], p[1])));
  const tris = THREE.ShapeUtils.triangulateShape(cont, hs);
  const all = contour.concat(...(holes || []));
  let cx = 0; for (const p of contour) cx += p[0]; cx /= contour.length;
  const bt = B.b(mat, f, cx);
  const c = toLin(color);
  const ny = up ? 1 : -1;
  for (const t of tris) {
    let a = all[t[0]], b = all[t[1]], d = all[t[2]];
    const cy = (b[1] - a[1]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[1] - a[1]);
    if ((cy > 0) !== up) { const tmp = b; b = d; d = tmp; }
    for (const strip of cutCells([a, b, d], 0)) for (const g of cutCells(strip, 1)) {
      const id = g.map((p) => bt.vert(p[0], y, p[1], 0, ny, 0, p[0] * uvs, p[1] * uvs, c));
      for (let i = 1; i + 1 < id.length; i++) bt.tri(id[0], id[i], id[i + 1]);
    }
  }
}
// 穴のふち（床スラブの厚み）
function holeWalls(B, mat, f, pts, y0, y1, color) {
  const bt = B.b(mat, f, pts[0][0]);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    if (L < 1e-4) continue;
    let nx = dz / L, nz = -dx / L;
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    if (!pip(mx + nx * 0.05, mz + nz * 0.05, pts)) { nx = -nx; nz = -nz; }
    face(bt, [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [nx, 0, nz], color, [[0, 0], [L / 2.4, 0], [L / 2.4, 1], [0, 1]]);
  }
}
function cylinder(B, mat, f, x, z, r, y0, y1, seg, color, caps) {
  const bt = B.b(mat, f, x);
  const c = toLin(color), cb = mulC(c, 0.85);
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
    const p0 = [x + Math.cos(a0) * r, z + Math.sin(a0) * r], p1 = [x + Math.cos(a1) * r, z + Math.sin(a1) * r];
    face(bt, [[p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]]], [Math.cos(am), 0, Math.sin(am)], [cb, cb, c, c]);
    if (caps !== false) {
      const ia = bt.vert(x, y1, z, 0, 1, 0, 0.5, 0.5, c);
      const ib = bt.vert(p0[0], y1, p0[1], 0, 1, 0, 0, 0, c);
      const ic = bt.vert(p1[0], y1, p1[1], 0, 1, 0, 1, 0, c);
      bt.tri(ia, ic, ib);
    }
  }
}
// 低ポリの球（木の葉っぱなど）
const _ico = new THREE.IcosahedronGeometry(1, 1);
function blob(B, mat, f, x, y, z, rx, ry, rz, color) {
  const bt = B.b(mat, f, x);
  const pos = _ico.attributes.position;
  const c = toLin(color);
  for (let i = 0; i < pos.count; i += 3) {
    const ids = [];
    const pa = [pos.getX(i), pos.getY(i), pos.getZ(i)], pb = [pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1)], pc = [pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2)];
    const nx = (pa[0] + pb[0] + pc[0]) / 3, ny = (pa[1] + pb[1] + pc[1]) / 3, nz = (pa[2] + pb[2] + pc[2]) / 3;
    const nl = Math.hypot(nx, ny, nz) || 1;
    const sh = 0.82 + 0.18 * (ny / nl + 1) / 2;
    const cc = [c[0] * sh, c[1] * sh, c[2] * sh];
    for (const p of [pa, pb, pc]) ids.push(bt.vert(x + p[0] * rx, y + p[1] * ry, z + p[2] * rz, nx / nl, ny / nl, nz / nl, 0, 0, cc));
    bt.tri(ids[0], ids[1], ids[2]);
  }
}
// 三角形1枚（nrmの向きに表を合わせる）
function triN(bt, P, nrm, col, uvs) {
  _va.set(P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]);
  _vb.set(P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]);
  _vn.crossVectors(_va, _vb);
  const ord = (_vn.x * nrm[0] + _vn.y * nrm[1] + _vn.z * nrm[2]) >= 0 ? [0, 1, 2] : [0, 2, 1];
  const c = toLin(col);
  const ids = ord.map((o) => bt.vert(P[o][0], P[o][1], P[o][2], nrm[0], nrm[1], nrm[2], uvs ? uvs[o][0] : 0, uvs ? uvs[o][1] : 0, c));
  bt.tri(ids[0], ids[1], ids[2]);
}
const TAU = Math.PI * 2;
// 円盤（up=trueで上向き）
function disc(B, mat, f, cx, cz, r, y, seg, col, up, uvS) {
  const bt = B.b(mat, f, cx), n = up ? [0, 1, 0] : [0, -1, 0], k = uvS || 1;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * TAU, a1 = ((i + 1) / seg) * TAU;
    const p0 = [cx + Math.cos(a0) * r, cz + Math.sin(a0) * r], p1 = [cx + Math.cos(a1) * r, cz + Math.sin(a1) * r];
    triN(bt, [[cx, y, cz], [p0[0], y, p0[1]], [p1[0], y, p1[1]]], n, col, [[cx * k, cz * k], [p0[0] * k, p0[1] * k], [p1[0] * k, p1[1] * k]]);
  }
}
// ドーナツ形の平面（r0〜r1）
function annulus(B, mat, f, cx, cz, r0, r1, y, seg, col, up, uvS) {
  const bt = B.b(mat, f, cx), n = up ? [0, 1, 0] : [0, -1, 0], k = uvS || 1;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * TAU, a1 = ((i + 1) / seg) * TAU;
    const P = [[cx + Math.cos(a0) * r0, y, cz + Math.sin(a0) * r0], [cx + Math.cos(a1) * r0, y, cz + Math.sin(a1) * r0], [cx + Math.cos(a1) * r1, y, cz + Math.sin(a1) * r1], [cx + Math.cos(a0) * r1, y, cz + Math.sin(a0) * r1]];
    face(bt, P, n, col, P.map((p) => [p[0] * k, p[2] * k]));
  }
}
// 円柱の壁（inward=trueで内側に向く。噴水の水槽の内壁など）
function ringWall(B, mat, f, cx, cz, r, y0, y1, seg, col, inward, colTop) {
  const bt = B.b(mat, f, cx), s = inward ? -1 : 1;
  const c0 = toLin(col), c1 = colTop !== undefined ? toLin(colTop) : c0;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * TAU, a1 = ((i + 1) / seg) * TAU, am = (a0 + a1) / 2;
    const p0 = [cx + Math.cos(a0) * r, cz + Math.sin(a0) * r], p1 = [cx + Math.cos(a1) * r, cz + Math.sin(a1) * r];
    const L = r * (a1 - a0);
    face(bt, [[p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]]], [Math.cos(am) * s, 0, Math.sin(am) * s], [c0, c0, c1, c1], [[i * L, y0], [(i + 1) * L, y0], [(i + 1) * L, y1], [i * L, y1]]);
  }
}
// なめらかな球（ステンレスの彫刻・照明の玉など）
function sphere(B, mat, f, x, y, z, r, col, sw, sh, ry) {
  sw = sw || 20; sh = sh || 12; ry = ry || r;
  const bt = B.b(mat, f, x), c = toLin(col), base = bt.vc;
  for (let j = 0; j <= sh; j++) {
    const v = j / sh, ph = v * Math.PI;
    for (let i = 0; i <= sw; i++) {
      const u = i / sw, th = u * TAU;
      const nx = Math.sin(ph) * Math.cos(th), ny = Math.cos(ph), nz = Math.sin(ph) * Math.sin(th);
      bt.vert(x + nx * r, y + ny * ry, z + nz * r, nx, ny, nz, u, v, c);
    }
  }
  for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) {
    const a = base + j * (sw + 1) + i, b2 = a + sw + 1;
    bt.tri(a, a + 1, b2); bt.tri(a + 1, b2 + 1, b2);
  }
}
// ---------------------------------------------------------
// 6b. 複雑な形の道具（角の丸い箱・回転体・パイプ・断面の押し出し）
//     家具や厨房機器は、これらをいくつも組み合わせて作る
// ---------------------------------------------------------
// 4点の面（頂点ごとの法線つき＝なめらかに見える）。法線の向きに表を合わせる
function quadS(bt, P, N, C, UV) {
  _va.set(P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]);
  _vb.set(P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]);
  _vn.crossVectors(_va, _vb);
  if (_vn.lengthSq() < 1e-14) {
    _va.set(P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]);
    _vb.set(P[3][0] - P[0][0], P[3][1] - P[0][1], P[3][2] - P[0][2]);
    _vn.crossVectors(_va, _vb);
  }
  const sx = N[0][0] + N[1][0] + N[2][0] + N[3][0], sy = N[0][1] + N[1][1] + N[2][1] + N[3][1], sz = N[0][2] + N[1][2] + N[2][2] + N[3][2];
  const ord = (_vn.x * sx + _vn.y * sy + _vn.z * sz) >= 0 ? [0, 1, 2, 3] : [0, 3, 2, 1];
  const ids = [];
  for (const o of ord) {
    const p = P[o], n = N[o];
    ids.push(bt.vert(p[0], p[1], p[2], n[0], n[1], n[2], UV ? UV[o][0] : 0, UV ? UV[o][1] : 0, C[o]));
  }
  bt.tri(ids[0], ids[1], ids[2]); bt.tri(ids[0], ids[2], ids[3]);
}
// 角の丸い長方形の輪郭（[x, z, 外向き法線x, 外向き法線z] の列）
function rrectPts(x0, z0, x1, z1, r, seg) {
  const pts = [];
  const cs = [[x1 - r, z1 - r, 0], [x0 + r, z1 - r, 0.5], [x0 + r, z0 + r, 1], [x1 - r, z0 + r, 1.5]];
  for (const [cx, cz, a0] of cs) {
    for (let i = 0; i <= seg; i++) {
      const a = (a0 + (i / seg) * 0.5) * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
      pts.push([cx + ca * r, cz + sa * r, ca, sa]);
    }
  }
  return pts;
}
// 平らな多角形のふた（中心から扇形に張る。凸形用）
function capFan(bt, pts, y, up, col, s) {
  let cx = 0, cz = 0;
  for (const p of pts) { cx += p[0]; cz += p[1]; }
  cx /= pts.length; cz /= pts.length;
  const n = up ? [0, 1, 0] : [0, -1, 0];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 1e-7) continue;
    triN(bt, [[cx, y, cz], [a[0], y, a[1]], [b[0], y, b[1]]], n, col, [[cx * s, cz * s], [a[0] * s, a[1] * s], [b[0] * s, b[1] * s]]);
  }
}
// 角の丸い箱。o.r=角の丸み o.bev=上のふちの面取り o.top=上面の色 o.skip='b'で底なし
function rbox(B, mat, f, x0, y0, z0, x1, y1, z1, color, o) {
  o = o || {};
  if (x0 > x1) { const t = x0; x0 = x1; x1 = t; }
  if (z0 > z1) { const t = z0; z0 = z1; z1 = t; }
  const r = Math.min(o.r === undefined ? 0.04 : o.r, (x1 - x0) / 2 - 0.002, (z1 - z0) / 2 - 0.002);
  if (r < 0.004) return box(B, mat, f, x0, y0, z0, x1, y1, z1, color, o);
  const bev = Math.max(0, Math.min(o.bev || 0, r * 0.9, (y1 - y0) * 0.45));
  const seg = o.seg || (r > 0.08 ? 4 : r > 0.03 ? 3 : 2);
  const bt = B.b(mat, f, (x0 + x1) / 2);
  const c = toLin(color), ao = o.ao === undefined ? 0.84 : o.ao, cb = [c[0] * ao, c[1] * ao, c[2] * ao];
  const ct = o.top !== undefined ? toLin(o.top) : c;
  const s = o.uvs || 1, sk = o.skip || '';
  const P = rrectPts(x0, z0, x1, z1, r, seg), n = P.length;
  const yA = y1 - bev;
  let L0 = 0;
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-7) continue;
    quadS(bt, [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], yA, b[1]], [a[0], yA, a[1]]],
      [[a[2], 0, a[3]], [b[2], 0, b[3]], [b[2], 0, b[3]], [a[2], 0, a[3]]], [cb, cb, c, c],
      [[L0 * s, y0 * s], [(L0 + L) * s, y0 * s], [(L0 + L) * s, yA * s], [L0 * s, yA * s]]);
    L0 += L;
  }
  let Q = P;
  if (bev > 0) {
    Q = rrectPts(x0 + bev, z0 + bev, x1 - bev, z1 - bev, Math.max(0.0005, r - bev), seg);
    const k = Math.SQRT1_2;
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n], qa = Q[i], qb = Q[(i + 1) % n];
      quadS(bt, [[a[0], yA, a[1]], [b[0], yA, b[1]], [qb[0], y1, qb[1]], [qa[0], y1, qa[1]]],
        [[a[2] * k, k, a[3] * k], [b[2] * k, k, b[3] * k], [b[2] * k, k, b[3] * k], [a[2] * k, k, a[3] * k]], [c, c, ct, ct],
        [[a[0] * s, a[1] * s], [b[0] * s, b[1] * s], [qb[0] * s, qb[1] * s], [qa[0] * s, qa[1] * s]]);
    }
  }
  if (!sk.includes('t')) capFan(bt, Q, y1, true, ct, s);
  if (!sk.includes('b')) capFan(bt, P, y0, false, cb, s);
}
// 回転体（つぼ・脚・鍋・植木鉢など）。prof=[[半径, 高さ], ...]（下から上へ）
// o.flat=折れ目をはっきり o.capT/o.capB=上下のふた o.sx/o.sz=楕円にする o.cols=段ごとの色
function latheW(B, mat, f, x, z, prof, seg, col, o) {
  o = o || {};
  seg = seg || 12;
  const bt = B.b(mat, f, x), m = prof.length;
  const sx = o.sx || 1, sz = o.sz || 1, rot = o.rot || 0;
  const cols = prof.map((p, j) => toLin(o.cols ? o.cols[Math.min(j, o.cols.length - 1)] : col));
  const nrm = [];
  for (let j = 0; j < m; j++) {
    const a = prof[Math.max(0, j - 1)], b = prof[Math.min(m - 1, j + 1)];
    const dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1;
    nrm.push([dy / l, -dr / l]);
  }
  for (let j = 0; j < m - 1; j++) {
    const a = prof[j], b = prof[j + 1];
    if (Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]) < 1e-7) continue;
    let na = nrm[j], nb = nrm[j + 1];
    if (o.flat) { const dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1; na = nb = [dy / l, -dr / l]; }
    const base = bt.vc;
    for (let i = 0; i <= seg; i++) {
      const t = rot + (i / seg) * TAU, ca = Math.cos(t), sa = Math.sin(t);
      bt.vert(x + ca * a[0] * sx, a[1], z + sa * a[0] * sz, ca * na[0], na[1], sa * na[0], i / seg, a[1], cols[j]);
      bt.vert(x + ca * b[0] * sx, b[1], z + sa * b[0] * sz, ca * nb[0], nb[1], sa * nb[0], i / seg, b[1], cols[j + 1]);
    }
    for (let i = 0; i < seg; i++) { const v = base + i * 2; bt.tri(v, v + 1, v + 2); bt.tri(v + 2, v + 1, v + 3); }
  }
  const ring = (p) => { const out = []; for (let i = 0; i < seg; i++) { const t = rot + (i / seg) * TAU; out.push([x + Math.cos(t) * p[0] * sx, z + Math.sin(t) * p[0] * sz]); } return out; };
  if (o.capT && prof[m - 1][0] > 1e-4) capFan(bt, ring(prof[m - 1]), prof[m - 1][1], true, cols[m - 1], 1);
  if (o.capB && prof[0][0] > 1e-4) capFan(bt, ring(prof[0]), prof[0][1], false, cols[0], 1);
}
// 折れ線の角を丸める（パイプの曲げ用）
function roundPath(pts, rad, n) {
  if (pts.length < 3 || rad <= 0) return pts;
  n = n || 3;
  const out = [pts[0]];
  for (let j = 1; j < pts.length - 1; j++) {
    const p = pts[j], a = pts[j - 1], b = pts[j + 1];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1], a[2] - p[2]) || 1, lb = Math.hypot(b[0] - p[0], b[1] - p[1], b[2] - p[2]) || 1;
    const r = Math.min(rad, la * 0.45, lb * 0.45);
    const A = [p[0] + (a[0] - p[0]) / la * r, p[1] + (a[1] - p[1]) / la * r, p[2] + (a[2] - p[2]) / la * r];
    const C = [p[0] + (b[0] - p[0]) / lb * r, p[1] + (b[1] - p[1]) / lb * r, p[2] + (b[2] - p[2]) / lb * r];
    for (let k = 0; k <= n; k++) {
      const t = k / n, u = 1 - t;
      out.push([u * u * A[0] + 2 * u * t * p[0] + t * t * C[0], u * u * A[1] + 2 * u * t * p[1] + t * t * C[1], u * u * A[2] + 2 * u * t * p[2] + t * t * C[2]]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
// パイプ（折れ線に沿った丸い棒。いすの脚・手すり・蛇口・配管など）。pts=[[x,y,z],...]
function tubeW(B, mat, f, pts, r, seg, col) {
  seg = seg || 6;
  const m = pts.length;
  if (m < 2) return;
  const bt = B.b(mat, f, pts[0][0]), c = toLin(col);
  const Nn = [], Bn = [];
  let prev = null;
  for (let j = 0; j < m; j++) {
    const a = pts[Math.max(0, j - 1)], b = pts[Math.min(m - 1, j + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
    const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    let nx, ny, nz;
    if (prev) { const d = prev[0] * tx + prev[1] * ty + prev[2] * tz; nx = prev[0] - d * tx; ny = prev[1] - d * ty; nz = prev[2] - d * tz; }
    else if (Math.abs(ty) < 0.95) { nx = -tz; ny = 0; nz = tx; }
    else { nx = 0; ny = tz; nz = -ty; }
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    Nn.push([nx, ny, nz]);
    Bn.push([ty * nz - tz * ny, tz * nx - tx * nz, tx * ny - ty * nx]);
    prev = [nx, ny, nz];
  }
  const dir = (j, i) => { const t = (i / seg) * TAU, ca = Math.cos(t), sa = Math.sin(t); return [Nn[j][0] * ca + Bn[j][0] * sa, Nn[j][1] * ca + Bn[j][1] * sa, Nn[j][2] * ca + Bn[j][2] * sa]; };
  const at = (j, d) => [pts[j][0] + d[0] * r, pts[j][1] + d[1] * r, pts[j][2] + d[2] * r];
  for (let j = 0; j < m - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const d00 = dir(j, i), d01 = dir(j, i + 1), d10 = dir(j + 1, i), d11 = dir(j + 1, i + 1);
      quadS(bt, [at(j, d00), at(j, d01), at(j + 1, d11), at(j + 1, d10)], [d00, d01, d11, d10], [c, c, c, c]);
    }
  }
}
// 断面（閉じた多角形）をまっすぐ押し出す。axis='x': prof=[[z, y],...] を x=a0〜a1 へ / axis='z': prof=[[x, y],...] を z=a0〜a1 へ
// o.smooth=ゆるい角をなめらかに o.cols=頂点ごとの色 o.skip='c'で両端のふたなし
function extrudeW(B, mat, f, axis, a0, a1, prof, col, o) {
  o = o || {};
  const n = prof.length;
  if (n < 3) return;
  if (a0 > a1) { const t = a0; a0 = a1; a1 = t; }
  let area = 0;
  for (let i = 0; i < n; i++) { const p = prof[i], q = prof[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
  const sg = area >= 0 ? 1 : -1;
  const X = axis === 'x';
  let mid = (a0 + a1) / 2;
  if (!X) { mid = 0; for (const p of prof) mid += p[0]; mid /= n; }
  const bt = B.b(mat, f, mid);
  const s = o.uvs || 1;
  const cc = (i) => toLin(o.cols ? o.cols[i % n] : col);
  const P3 = (a, b, y) => (X ? [a, y, b] : [b, y, a]);
  const N3 = (nb, ny) => (X ? [0, ny, nb] : [nb, ny, 0]);
  const en = [];
  for (let i = 0; i < n; i++) {
    const p = prof[i], q = prof[(i + 1) % n];
    const db = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(db, dy) || 1;
    en.push([sg * dy / l, -sg * db / l, Math.hypot(db, dy)]);
  }
  const lim = o.smooth ? Math.cos((o.smoothDeg || 50) * Math.PI / 180) : 2;
  const blend = (e, g) => { if (e[0] * g[0] + e[1] * g[1] <= lim) return [e[0], e[1]]; const x = e[0] + g[0], y = e[1] + g[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  let L = 0;
  for (let i = 0; i < n; i++) {
    const e = en[i];
    if (e[2] < 1e-7) continue;
    const p = prof[i], q = prof[(i + 1) % n];
    const n0 = blend(e, en[(i - 1 + n) % n]), n1 = blend(e, en[(i + 1) % n]);
    const c0 = cc(i), c1 = cc(i + 1);
    quadS(bt, [P3(a0, p[0], p[1]), P3(a1, p[0], p[1]), P3(a1, q[0], q[1]), P3(a0, q[0], q[1])],
      [N3(n0[0], n0[1]), N3(n0[0], n0[1]), N3(n1[0], n1[1]), N3(n1[0], n1[1])], [c0, c0, c1, c1],
      [[a0 * s, L * s], [a1 * s, L * s], [a1 * s, (L + e[2]) * s], [a0 * s, (L + e[2]) * s]]);
    L += e[2];
  }
  if ((o.skip || '').includes('c')) return;
  let tris;
  try { tris = THREE.ShapeUtils.triangulateShape(prof.map((p) => new THREE.Vector2(p[0], p[1])), []); } catch (e) { tris = []; }
  const nA = X ? [-1, 0, 0] : [0, 0, -1], nB = X ? [1, 0, 0] : [0, 0, 1];
  for (const t of tris) {
    const A = prof[t[0]], Bq = prof[t[1]], Cq = prof[t[2]];
    const uv = [[A[0] * s, A[1] * s], [Bq[0] * s, Bq[1] * s], [Cq[0] * s, Cq[1] * s]];
    triN(bt, [P3(a0, A[0], A[1]), P3(a0, Bq[0], Bq[1]), P3(a0, Cq[0], Cq[1])], nA, cc(t[0]), uv);
    triN(bt, [P3(a1, A[0], A[1]), P3(a1, Bq[0], Bq[1]), P3(a1, Cq[0], Cq[1])], nB, cc(t[0]), uv);
  }
}
// 角の丸い長方形の断面（押し出し用）。中心(cb, cy)・幅w・高さh・丸みr
function rrectProf(cb, cy, w, h, r, seg) {
  seg = seg || 2;
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4);
  const out = [];
  for (const p of rrectPts(cb - w / 2, cy - h / 2, cb + w / 2, cy + h / 2, r, seg)) out.push([p[0], p[1]]);
  return out;
}

// cut=1（建物）/ 2（テーマの飾り）の時は、広場パックで差しかえる部分を別の形に分けておく
function finalizeBuilder(B, group, matFor, cut) {
  const meshes = [], list = [];
  for (const bt of B.map.values()) {
    if (!bt.vc) continue;
    if (!cut || bt.tag === 'K') list.push([bt, false]);
    else if (bt.tag === 'P') list.push([bt, true]);
    else { const [a, o] = pzSplit(bt); list.push([o, false], [a, true]); }
  }
  for (const [bt, inPlaza] of list) {
    if (!bt.i.l) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(bt.p.out(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(bt.n.out(), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(bt.u.out(), 2));
    g.setAttribute('color', new THREE.BufferAttribute(bt.c.out(), 3));
    g.setIndex(new THREE.BufferAttribute(bt.i.out(), 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, matFor(bt.mat));
    m.matrixAutoUpdate = false;
    m.userData.mat = bt.mat;
    m.userData.f = bt.f;
    if (bt.mat === 'glass' || bt.mat === 'water' || bt.mat === 'glassDark') m.renderOrder = 2;
    if (bt.mat === 'jet') m.renderOrder = 3;
    if (inPlaza) { m.userData.pz = cut; m.visible = !PZ.on; PZ.old.push(m); }
    else if (cut && !bt.mall) { m.userData.pz = cut; m.visible = !ML.on; ML.old.push(m); }
    group.add(m);
    meshes.push(m);
  }
  B.map.clear();
  return meshes;
}

// ---------------------------------------------------------
// 7. テクスチャ（画像ファイルを使わず、その場で描く）
// ---------------------------------------------------------
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function canvasTex(w, h, draw, opt) {
  opt = opt || {};
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (opt.repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 1;
  return t;
}
function rrect(g, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath(); }
const rgba = (r, g, b, a) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
const hexCss = (hex) => '#' + hex.toString(16).padStart(6, '0');
function hsl(h, s, l) { return `hsl(${h},${s}%,${l}%)`; }
const JP_FONT = '"Hiragino Kaku Gothic ProN","Hiragino Sans","Noto Sans JP","Yu Gothic UI","Yu Gothic","Meiryo",system-ui,sans-serif';

const TEX = {};
// ---- 高精細テクスチャ用の道具 ----
// つなぎ目のないノイズ（0〜1）。base=いちばん粗い格子の数、oct=重ねる回数
function tileNoise(R, w, h, base, oct, pers) {
  const out = new Float32Array(w * h);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const n = base << o, lat = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) lat[i] = R.r();
    for (let y = 0; y < h; y++) {
      const fy = (y / h) * n, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % n;
      for (let x = 0; x < w; x++) {
        const fx = (x / w) * n, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % n;
        const a = lat[y0 * n + x0] + (lat[y0 * n + x1] - lat[y0 * n + x0]) * sx;
        const b = lat[y1 * n + x0] + (lat[y1 * n + x1] - lat[y1 * n + x0]) * sx;
        out[y * w + x] += (a + (b - a) * sy) * amp;
      }
    }
    tot += amp; amp *= pers;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
// 高さ（0〜1の配列）から法線マップを作る
function normalFromHeight(hgt, w, h, strength) {
  const c = makeCanvas(w, h), g = c.getContext('2d');
  const img = g.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) {
    const ym = ((y - 1 + h) % h) * w, yp = ((y + 1) % h) * w, yc = y * w;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w, xp = (x + 1) % w;
      const dx = (hgt[yc + xp] - hgt[yc + xm]) * strength;
      const dy = (hgt[yp + x] - hgt[ym + x]) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (yc + x) * 4;
      d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
// 0〜1の配列から白黒のテクスチャ（ラフネス用など）
function grayTex(arr, w, h) {
  const c = makeCanvas(w, h), g = c.getContext('2d');
  const img = g.createImageData(w, h), d = img.data;
  for (let i = 0; i < w * h; i++) { const v = clamp(arr[i], 0, 1) * 255; d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
// RGB配列（0〜255）から色テクスチャ
function rgbTex(rgb, w, h, alpha) {
  const c = makeCanvas(w, h), g = c.getContext('2d');
  const img = g.createImageData(w, h), d = img.data;
  for (let i = 0; i < w * h; i++) { d[i * 4] = rgb[i * 3]; d[i * 4 + 1] = rgb[i * 3 + 1]; d[i * 4 + 2] = rgb[i * 3 + 2]; d[i * 4 + 3] = alpha ? alpha[i] : 255; }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// タイル床（n×n枚、目地あり）。tone=石の色、speck=粒の強さ
function makeTileSet(R, size, n, tone, grout, speck, vein, roughBase) {
  const w = size, s = w / n, gw = Math.max(2, Math.round(w / 340));
  const big = tileNoise(R, w, w, 4, 5, 0.55);
  const fine = tileNoise(R, w, w, 64, 2, 0.5);
  const warp = vein ? tileNoise(R, w, w, 3, 4, 0.6) : null;
  const rgb = new Uint8ClampedArray(w * w * 3), hgt = new Float32Array(w * w), rough = new Float32Array(w * w);
  const tileTone = [], tileRough = [];
  for (let i = 0; i < n * n; i++) { tileTone.push(R.f(-0.035, 0.03)); tileRough.push(roughBase + R.f(-0.04, 0.05)); }
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const tx = Math.floor(x / s), ty = Math.floor(y / s);
    const lx = x - tx * s, ly = y - ty * s;
    const edge = Math.min(lx, ly, s - 1 - lx, s - 1 - ly);
    const ti = ty * n + tx;
    let k = 1 + tileTone[ti] + (big[i] - 0.5) * 0.06 + (fine[i] - 0.5) * speck;
    if (vein) {
      const v = Math.abs(Math.sin((x * 0.006 + y * 0.004 + warp[i] * 5.5 + ti * 1.7) * Math.PI));
      k -= Math.pow(1 - v, 18) * vein;
    }
    let r = tone[0] * k, g = tone[1] * k, b = tone[2] * k, h = 1, ro = tileRough[ti] + (fine[i] - 0.5) * 0.08;
    if (edge < gw) { const t = edge / gw; r = lerp(grout[0], r, t * t); g = lerp(grout[1], g, t * t); b = lerp(grout[2], b, t * t); h = t * 0.9; ro = lerp(0.85, ro, t); }
    else if (edge < gw + 2) { h = 0.95; }
    rgb[i * 3] = r; rgb[i * 3 + 1] = g; rgb[i * 3 + 2] = b; hgt[i] = h; rough[i] = ro;
  }
  return { map: rgbTex(rgb, w, w), normal: normalFromHeight(hgt, w, w, 2.2), rough: grayTex(rough, w, w) };
}

function buildTextures() {
  const R = TRNG;
  const HQ = settings.quality !== 'low';
  const T = HQ ? 1024 : 512;
  // --- モールの床（磁器タイル 60cm角・4×4枚で2.4m） ---
  const tile = makeTileSet(R, T, 4, [234, 226, 212], [196, 186, 170], 0.07, 0.05, 0.16);
  TEX.tile = tile.map; TEX.tileN = tile.normal; TEX.tileR = tile.rough;
  // --- 店のタイル（白系・つや） ---
  const st = makeTileSet(R, HQ ? 512 : 256, 4, [243, 242, 239], [205, 203, 199], 0.035, 0, 0.22);
  TEX.stile = st.map; TEX.stileN = st.normal; TEX.stileR = st.rough;

  // --- 天井（石こうボードの塗装面。ほぼ無地） ---
  {
    const w = 256, nz = tileNoise(R, w, w, 8, 4, 0.5);
    const rgb = new Uint8ClampedArray(w * w * 3);
    for (let i = 0; i < w * w; i++) { const v = 246 + (nz[i] - 0.5) * 8; rgb[i * 3] = v; rgb[i * 3 + 1] = v - 0.5; rgb[i * 3 + 2] = v - 2; }
    TEX.ceil = rgbTex(rgb, w, w);
  }
  // --- 壁・小物の塗装（うっすら質感） ---
  {
    const w = 256, nz = tileNoise(R, w, w, 16, 4, 0.55);
    const rgb = new Uint8ClampedArray(w * w * 3);
    for (let i = 0; i < w * w; i++) { const v = 248 + (nz[i] - 0.5) * 10; rgb[i * 3] = v; rgb[i * 3 + 1] = v; rgb[i * 3 + 2] = v; }
    TEX.paint = rgbTex(rgb, w, w);
    TEX.paintN = normalFromHeight(nz, w, w, 1.2);
  }
  // --- 木の床（フローリング。1枚=2.4m） ---
  {
    const w = HQ ? 1024 : 512, rh = Math.round(w / 12.6);
    const grain = tileNoise(R, w, w, 8, 4, 0.55);
    const rgb = new Uint8ClampedArray(w * w * 3), hgt = new Float32Array(w * w);
    for (let y0 = 0; y0 < w; y0 += rh) {
      let x = -Math.floor(R.f(0, w * 0.4));
      while (x < w) {
        const len = Math.floor(R.f(w * 0.35, w * 0.7)), tone = R.f(-0.1, 0.08), ph = R.f(0, 100), fq = R.f(0.04, 0.09);
        for (let yy = y0; yy < Math.min(w, y0 + rh); yy++) for (let xx = Math.max(0, x); xx < Math.min(w, x + len); xx++) {
          const i = yy * w + xx;
          const gr = Math.sin((yy * fq * 6 + grain[i] * 9 + ph) + Math.sin(xx * 0.01 + ph) * 1.5) * 0.5 + 0.5;
          const k = 1 + tone + (gr - 0.5) * 0.12 + (grain[i] - 0.5) * 0.1;
          rgb[i * 3] = 222 * k; rgb[i * 3 + 1] = 196 * k; rgb[i * 3 + 2] = 160 * k;
          const e = Math.min(yy - y0, y0 + rh - 1 - yy, xx - x, x + len - 1 - xx);
          hgt[i] = e < 1 ? 0.2 : 0.85 + gr * 0.05;
          if (e < 1) { rgb[i * 3] *= 0.72; rgb[i * 3 + 1] *= 0.72; rgb[i * 3 + 2] *= 0.72; }
        }
        x += len;
      }
    }
    TEX.wood = rgbTex(rgb, w, w); TEX.woodN = normalFromHeight(hgt, w, w, 1.6);
  }
  // --- カーペット（1枚=1.2m） ---
  {
    const w = 256, nz = tileNoise(R, w, w, 64, 2, 0.6), nz2 = tileNoise(R, w, w, 8, 3, 0.5);
    const rgb = new Uint8ClampedArray(w * w * 3), hgt = new Float32Array(w * w);
    for (let i = 0; i < w * w; i++) { const v = 200 + (nz[i] - 0.5) * 70 + (nz2[i] - 0.5) * 30; rgb[i * 3] = v; rgb[i * 3 + 1] = v; rgb[i * 3 + 2] = v; hgt[i] = nz[i]; }
    TEX.carpet = rgbTex(rgb, w, w); TEX.carpetN = normalFromHeight(hgt, w, w, 3.0);
  }
  // --- みがいた石（大理石風。カウンター・柱・噴水のふち） ---
  {
    const w = HQ ? 512 : 256, warp = tileNoise(R, w, w, 3, 5, 0.6), fine = tileNoise(R, w, w, 32, 2, 0.5);
    const rgb = new Uint8ClampedArray(w * w * 3);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const v = Math.abs(Math.sin(((x + y * 0.6) / w * 3 + warp[i] * 6) * Math.PI));
      const k = 1 - Math.pow(1 - v, 14) * 0.28 - (1 - warp[i]) * 0.06 + (fine[i] - 0.5) * 0.05;
      rgb[i * 3] = 240 * k; rgb[i * 3 + 1] = 236 * k; rgb[i * 3 + 2] = 228 * k;
    }
    TEX.stone = rgbTex(rgb, w, w);
  }
  // --- ヘアライン金属（ステンレス） ---
  {
    const w = 256, rgb = new Uint8ClampedArray(w * w * 3);
    const rowv = []; for (let y = 0; y < w; y++) rowv.push(R.f(-1, 1));
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = y * w + x; const v = 236 + rowv[y] * 10 + R.f(-4, 4); rgb[i * 3] = v; rgb[i * 3 + 1] = v; rgb[i * 3 + 2] = v + 2; }
    TEX.metal = rgbTex(rgb, w, w);
  }
  // --- 観葉植物の葉（4種類を1枚にまとめる・透過） ---
  {
    const w = 512, c = makeCanvas(w, w), g = c.getContext('2d');
    const leaf = (cx, cy, len, wid, ang, col) => {
      g.save(); g.translate(cx, cy); g.rotate(ang);
      const gr = g.createLinearGradient(0, -wid, 0, wid);
      gr.addColorStop(0, col[0]); gr.addColorStop(0.5, col[1]); gr.addColorStop(1, col[2]);
      g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.45, -wid, len, 0); g.quadraticCurveTo(len * 0.45, wid, 0, 0); g.fill();
      g.strokeStyle = 'rgba(200,230,160,0.55)'; g.lineWidth = Math.max(1, wid * 0.08); g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.95, 0); g.stroke();
      g.restore();
    };
    const greens = [['#2f6b2c', '#4f9a3e', '#2a5c27'], ['#3d7a33', '#6aae4c', '#356b2d'], ['#25592a', '#3f8a3c', '#214e25'], ['#4a8a3a', '#7cbc5a', '#40782f']];
    // 0: フィカス（小さな葉が多い枝）
    for (let k = 0; k < 90; k++) { const a = R.f(0, Math.PI * 2), r = R.f(10, 110); leaf(128 + Math.cos(a) * r * 0.9, 128 + Math.sin(a) * r * 0.9, R.f(26, 40), R.f(9, 14), R.f(0, 6.3), greens[k % 4]); }
    // 1: パキラ風（手のひら状の大きな葉）
    for (let k = 0; k < 9; k++) { const cx = 384 + R.f(-60, 60), cy = 128 + R.f(-60, 60); for (let j = 0; j < 6; j++) leaf(cx, cy, R.f(48, 62), R.f(13, 17), j * 1.05 + R.f(-0.2, 0.2), greens[(k + j) % 4]); }
    // 2: 細長い葉（ドラセナ・サンスベリア風）
    for (let k = 0; k < 40; k++) { const a = -Math.PI / 2 + R.f(-0.9, 0.9); leaf(128 + R.f(-20, 20), 500, R.f(150, 230), R.f(7, 12), a, greens[k % 4]); }
    // 3: 低い植え込み（こんもり）
    for (let k = 0; k < 160; k++) { const a = R.f(0, Math.PI * 2), r = Math.sqrt(R.r()) * 115; leaf(384 + Math.cos(a) * r, 384 + Math.sin(a) * r * 0.85, R.f(18, 30), R.f(7, 11), R.f(0, 6.3), greens[k % 4]); }
    TEX.leaf = new THREE.CanvasTexture(c); TEX.leaf.colorSpace = THREE.SRGBColorSpace;
  }
  // --- 水面の法線（噴水） ---
  {
    const w = 256, a = tileNoise(R, w, w, 8, 4, 0.55), b = tileNoise(R, w, w, 16, 3, 0.5);
    const hgt = new Float32Array(w * w);
    for (let i = 0; i < w * w; i++) hgt[i] = a[i] * 0.7 + b[i] * 0.3;
    TEX.waterN = normalFromHeight(hgt, w, w, 5.0);
  }
  // --- 丸い影（人の足元） ---
  TEX.blobShadow = canvasTex(64, 64, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  });

  // --- エスカレーターのステップ（1段=0.4m） ---
  const stepDraw = (g, w, h) => {
    g.fillStyle = '#6f7378'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 6) { g.fillStyle = '#5a5e63'; g.fillRect(x, 0, 2.5, h); g.fillStyle = '#9a9ea4'; g.fillRect(x + 3, 0, 1, h); }
    g.fillStyle = '#f2c200'; g.fillRect(0, 0, w, 7);
    g.fillStyle = '#2b2d31'; g.fillRect(0, h - 14, w, 14);
    g.fillStyle = '#f2c200'; g.fillRect(0, 0, 10, h); g.fillRect(w - 10, 0, 10, h);
  };
  TEX.stepA = canvasTex(128, 128, stepDraw, { repeat: true });
  TEX.stepB = canvasTex(128, 128, stepDraw, { repeat: true });
  TEX.water = TEX.waterN;

  // --- 空（窓の外・天窓の上） ---
  TEX.sky = canvasTex(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#4f93d8'); gr.addColorStop(0.55, '#a9cdee'); gr.addColorStop(0.85, '#dcebf6'); gr.addColorStop(1, '#eef4f8');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const cx = R.f(0, w), cy = R.f(30, h * 0.6), sc = R.f(0.6, 1.4);
      for (let k = 0; k < 9; k++) {
        const ex = cx + R.f(-70, 70) * sc, ey = cy + R.f(-12, 12) * sc, rx = R.f(28, 70) * sc, ry = R.f(12, 26) * sc;
        const cg = g.createRadialGradient(ex, ey - ry * 0.3, 1, ex, ey, rx);
        cg.addColorStop(0, 'rgba(255,255,255,0.85)'); cg.addColorStop(0.6, 'rgba(245,248,252,0.5)'); cg.addColorStop(1, 'rgba(230,238,246,0)');
        g.fillStyle = cg; g.beginPath(); g.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2); g.fill();
      }
    }
    for (let x = 0; x < w; x += 3) { const hh = 26 + Math.sin(x * 0.02) * 8 + Math.sin(x * 0.07) * 4 + R.f(0, 8); g.fillStyle = '#5d8457'; g.fillRect(x, h - hh, 3, hh); }
    for (let i = 0; i < 22; i++) { const bx = R.f(0, w), bw = R.f(16, 56), bh = R.f(24, 96); g.fillStyle = `rgba(${R.i(140, 175)},${R.i(155, 185)},${R.i(175, 200)},0.7)`; g.fillRect(bx, h - 32 - bh, bw, bh); g.fillStyle = 'rgba(255,255,255,0.25)'; for (let yy = h - 30 - bh; yy < h - 34; yy += 6) g.fillRect(bx + 2, yy, bw - 4, 2); }
  });

  // --- 駐車場のアスファルト（1枚=10m、白線つき） ---
  TEX.asphalt = canvasTex(512, 512, (g, w) => {
    g.fillStyle = '#55585c'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 14000; i++) { const v = R.f(60, 125); g.fillStyle = rgba(v, v, v, 0.35); g.fillRect(R.f(0, w), R.f(0, w), R.f(1, 3), R.f(1, 3)); }
    g.fillStyle = 'rgba(240,240,235,0.88)';
    for (let x = 0; x < w; x += 128) g.fillRect(x, 40, 5, 200);
    for (let x = 0; x < w; x += 128) g.fillRect(x, 300, 5, 200);
  }, { repeat: true });
  TEX.grass = canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#6f9e4c'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 9000; i++) { g.fillStyle = hsl(R.f(80, 110), R.f(35, 55), R.f(28, 52)); g.fillRect(R.f(0, w), R.f(0, w), 1.2, R.f(2, 4)); }
  }, { repeat: true });

  // --- ゲームセンターのカーペット（紺地にカラフルな模様） ---
  TEX.carpetA = canvasTex(512, 512, (g, w) => {
    g.fillStyle = '#141633'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 9000; i++) { const v = R.f(10, 40); g.fillStyle = rgba(v, v, v + 30, 0.5); g.fillRect(R.f(0, w), R.f(0, w), 2, 2); }
    const cols = ['#ff3fa4', '#3fd2ff', '#ffd23f', '#7dff6a', '#b06bff', '#ff7a3f'];
    for (let i = 0; i < 70; i++) {
      g.save(); g.translate(R.f(0, w), R.f(0, w)); g.rotate(R.f(0, 6.3)); g.strokeStyle = cols[i % 6]; g.fillStyle = cols[(i + 2) % 6]; g.lineWidth = 4; g.globalAlpha = 0.8;
      const t = i % 4, sz = R.f(10, 22);
      if (t === 0) { g.beginPath(); g.arc(0, 0, sz, 0, Math.PI * 2); g.stroke(); }
      else if (t === 1) { g.beginPath(); g.moveTo(-sz, 0); g.lineTo(0, -sz); g.lineTo(sz, 0); g.stroke(); }
      else if (t === 2) { g.fillRect(-sz / 2, -3, sz, 6); g.fillRect(-3, -sz / 2, 6, sz); }
      else { g.beginPath(); g.moveTo(-sz, 0); g.bezierCurveTo(-sz / 2, -sz, sz / 2, sz, sz, 0); g.stroke(); }
      g.restore();
    }
  }, { repeat: true });
  // --- 天窓から見える空（つなぎ目なしの雲） ---
  {
    const w = 512, a = tileNoise(R, w, w, 4, 6, 0.55), b = tileNoise(R, w, w, 8, 4, 0.5);
    const rgb = new Uint8ClampedArray(w * w * 3);
    for (let i = 0; i < w * w; i++) {
      const v = a[i] * 0.75 + b[i] * 0.25, t = clamp((v - 0.46) / 0.22, 0, 1), k = t * t * (3 - 2 * t);
      rgb[i * 3] = lerp(96, 246, k); rgb[i * 3 + 1] = lerp(158, 248, k); rgb[i * 3 + 2] = lerp(226, 252, k);
    }
    TEX.clouds = rgbTex(rgb, w, w);
  }
  // --- しぶき（丸い粒）と波紋（輪） ---
  TEX.drop = canvasTex(32, 32, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(240,250,255,0.75)'); gr.addColorStop(1, 'rgba(230,245,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
  TEX.ripple = canvasTex(128, 128, (g, w) => { g.clearRect(0, 0, w, w); for (const [r, a, lw] of [[56, 0.85, 5], [44, 0.4, 3], [32, 0.2, 2]]) { g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = lw; g.beginPath(); g.arc(w / 2, w / 2, r, 0, Math.PI * 2); g.stroke(); } });
  // --- 厨房の壁タイル（10cm角の白いタイル）と床（15cm角の赤いクォーリータイル） ---
  TEX.ktile = canvasTex(512, 512, (g, w) => {
    g.fillStyle = '#b9bcbe'; g.fillRect(0, 0, w, w);
    const n = 10, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = 238 + Math.round(TRNG.f(-6, 6));
      g.fillStyle = `rgb(${v},${v},${v - 1})`; g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
      const gr = g.createLinearGradient(i * s, j * s, i * s + s, j * s + s); gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.06)');
      g.fillStyle = gr; g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
    }
  }, { repeat: true });
  TEX.qtile = canvasTex(512, 512, (g, w) => {
    g.fillStyle = '#6a5a50'; g.fillRect(0, 0, w, w);
    const n = 6, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const r = 168 + TRNG.f(-14, 14), gg = 84 + TRNG.f(-10, 10), b = 58 + TRNG.f(-8, 8);
      g.fillStyle = `rgb(${r | 0},${gg | 0},${b | 0})`; g.fillRect(i * s + 3, j * s + 3, s - 6, s - 6);
      for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${TRNG.chance(0.5) ? '40,20,10' : '255,230,200'},${TRNG.f(0.04, 0.12)})`; g.fillRect(i * s + 3 + TRNG.f(0, s - 8), j * s + 3 + TRNG.f(0, s - 8), TRNG.f(2, 6), TRNG.f(2, 6)); }
    }
  }, { repeat: true });
  // --- フロアガイドの画面 ---
  TEX.guide = canvasTex(512, 1024, drawFloorGuide);
  for (const k of ['tile', 'tileN', 'tileR', 'stile', 'stileN', 'stileR', 'ceil', 'paint', 'paintN', 'wood', 'woodN', 'carpet', 'carpetN', 'stone', 'metal', 'waterN', 'clouds']) { TEX[k].wrapS = TEX[k].wrapT = THREE.RepeatWrapping; TEX[k].generateMipmaps = true; }
  buildProductAtlas();
  buildScreenAtlas();
}

// フロアガイドの画面（モールを縦向きにした簡単な地図）
function drawFloorGuide(g, w, h) {
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#16203a'); gr.addColorStop(1, '#0d1426');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffffff'; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.font = `800 40px ${JP_FONT}`; g.fillText('FLOOR GUIDE', 28, 52);
  g.font = `700 22px ${JP_FONT}`; g.fillStyle = '#9fb3d9'; g.fillText('フロアガイド', 30, 92);
  g.fillStyle = '#ffd23f'; rrect(g, w - 120, 26, 92, 58, 12); g.fill();
  g.fillStyle = '#16203a'; g.font = `900 40px ${JP_FONT}`; g.textAlign = 'center'; g.fillText('1F', w - 74, 56);
  const k = 1.78, ox = w / 2 - 55 * k, oy = 130;
  const P = (x, z) => [ox + (120 - z) * k * 0.95, oy + x * k];
  const poly = (pts, fill) => { g.beginPath(); pts.forEach((p, i) => { const q = P(p[0], p[1]); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.closePath(); g.fillStyle = fill; g.fill(); };
  const rect = (x0, z0, x1, z1, fill) => poly([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], fill);
  rect(0, 0, 70, 70, '#3b6ea5'); rect(404, -6, 474, 114, '#3b8f6e');
  rect(70, 12, 380, 40, '#2a3550'); rect(140, 68, 380, 96, '#2a3550'); rect(380, 12, 404, 96, '#2a3550');
  rect(70, 20, 380, 32, '#e9e4da'); rect(140, 76, 380, 88, '#e9e4da'); rect(380, 20, 404, 88, '#e9e4da');
  poly(W_COURT, '#e9e4da');
  for (const [a, b] of RUNGS) rect(a, 32, b, 76, '#e9e4da');
  const pc = P(PLAZA.cx, PLAZA.cz); g.fillStyle = '#e9e4da'; g.beginPath(); g.arc(pc[0], pc[1], PLAZA.r * k * 0.97, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#7fb6d6'; g.beginPath(); g.arc(pc[0], pc[1], 6.2 * k, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff'; g.font = `800 22px ${JP_FONT}`; g.textAlign = 'center';
  const lab = (t, x, z, c) => { const q = P(x, z); g.fillStyle = c || '#ffffff'; g.fillText(t, q[0], q[1]); };
  lab('ツタヨ書店', 35, 35); lab('AEOM STYLE', 439, 54); lab('センターコート', 190, 54, '#2a3550');
  g.font = `700 18px ${JP_FONT}`; lab('北モール', 230, 26, '#55607a'); lab('南モール', 300, 82, '#55607a'); lab('イーストコート', 392, 54, '#55607a');
  const me = P(208.5, 37);
  g.fillStyle = 'rgba(255,60,60,0.35)'; g.beginPath(); g.arc(me[0], me[1], 22, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ff3c3c'; g.beginPath(); g.arc(me[0], me[1], 11, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff'; g.font = `800 22px ${JP_FONT}`; g.fillText('現在地', me[0] + 62, me[1]);
  g.fillStyle = '#9fb3d9'; g.font = `600 18px ${JP_FONT}`; g.fillText('画面にタッチして お店をさがす', w / 2, h - 40);
}
// 商品アトラス（512x256の区画が2列x4段）
// 0 食品 / 1 本 / 2 たたんだ服 / 3 吊るした服(透過) / 4 靴 / 5 化粧品・小物 / 6 雑貨・おもちゃ / 7 冷蔵ケースの飲み物
const PROD_TILE = [1.4, 1.2, 1.4, 1.5, 1.4, 1.2, 1.5, 1.4];
function buildProductAtlas() {
  const R = TRNG;
  const c = makeCanvas(1024, 1024), g = c.getContext('2d');
  const reg = (i, fn) => { const x = (i % 2) * 512, y = Math.floor(i / 2) * 256; g.save(); g.beginPath(); g.rect(x, y, 512, 256); g.clip(); g.translate(x, y); fn(512, 256); g.restore(); };
  const shelfRows = (w, h, rows, back, lip, item) => {
    g.fillStyle = back; g.fillRect(0, 0, w, h);
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const y0 = r * rh;
      g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(0, y0, w, rh * 0.18);
      let x = 3;
      while (x < w - 4) { x += item(x, y0, rh) + R.f(1, 3); }
      g.fillStyle = lip; g.fillRect(0, y0 + rh - 9, w, 9);
      g.fillStyle = 'rgba(255,255,255,0.8)'; for (let px = 8; px < w; px += R.f(40, 70)) g.fillRect(px, y0 + rh - 8, 14, 6);
    }
  };
  reg(0, (w, h) => shelfRows(w, h, 4, '#e8e6e1', '#c9c6c0', (x, y0, rh) => {
    const bw = R.f(12, 26), bh = R.f(rh * 0.45, rh * 0.8);
    const col = hsl(R.i(0, 360), R.i(45, 85), R.i(42, 66));
    g.fillStyle = col; g.fillRect(x, y0 + rh - 9 - bh, bw, bh);
    g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(x + 2, y0 + rh - 9 - bh * 0.6, bw - 4, bh * 0.18);
    g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(x + bw - 2, y0 + rh - 9 - bh, 2, bh);
    return bw;
  }));
  reg(1, (w, h) => shelfRows(w, h, 4, '#d9cdb8', '#9c7a52', (x, y0, rh) => {
    const bw = R.f(5, 12), bh = R.f(rh * 0.6, rh * 0.86);
    g.fillStyle = hsl(R.i(0, 360), R.i(15, 55), R.i(25, 70)); g.fillRect(x, y0 + rh - 9 - bh, bw, bh);
    g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(x + 1, y0 + rh - 9 - bh + 6, bw - 2, 2); g.fillRect(x + 1, y0 + rh - 9 - bh * 0.4, bw - 2, 3);
    return bw;
  }));
  reg(2, (w, h) => shelfRows(w, h, 4, '#f1eee9', '#cfc9bf', (x, y0, rh) => {
    const bw = R.f(40, 62), n = R.i(4, 7), col = R.i(0, 360), sat = R.i(10, 60), lit = R.i(30, 78);
    for (let k = 0; k < n; k++) { g.fillStyle = hsl(col, sat, lit + R.f(-4, 4)); g.fillRect(x, y0 + rh - 9 - (k + 1) * 7.5, bw, 7); g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x, y0 + rh - 9 - (k + 1) * 7.5 + 6, bw, 1); }
    return bw + 4;
  }));
  reg(3, (w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#9a9ea4'; g.fillRect(0, 6, w, 6);
    let x = 0;
    while (x < w) {
      const gw = R.f(20, 34), gh = R.f(150, 236), col = hsl(R.i(0, 360), R.i(10, 70), R.i(25, 80));
      g.strokeStyle = '#555'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + gw / 2, 8); g.lineTo(x + gw / 2, 20); g.stroke();
      g.fillStyle = col;
      g.beginPath(); g.moveTo(x + gw * 0.15, 20); g.lineTo(x + gw * 0.85, 20); g.lineTo(x + gw * 0.95, 20 + gh); g.lineTo(x + gw * 0.05, 20 + gh); g.closePath(); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x + gw * 0.82, 20, 3, gh);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x + gw * 0.2, 22, 3, gh - 4);
      x += gw * R.f(0.55, 0.8);
    }
  });
  reg(4, (w, h) => shelfRows(w, h, 5, '#efece6', '#bdb6aa', (x, y0, rh) => {
    const bw = R.f(34, 46), col = hsl(R.i(0, 360), R.i(10, 80), R.i(20, 75));
    g.fillStyle = col;
    g.beginPath(); g.ellipse(x + bw * 0.28, y0 + rh - 17, bw * 0.26, 7, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(x + bw * 0.72, y0 + rh - 17, bw * 0.26, 7, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(x + 2, y0 + rh - 13, bw - 4, 2);
    return bw + 6;
  }));
  reg(5, (w, h) => shelfRows(w, h, 4, '#fbf8f6', '#e2dbd6', (x, y0, rh) => {
    const bw = R.f(8, 16), bh = R.f(rh * 0.3, rh * 0.62);
    const col = R.chance(0.3) ? '#d9b46a' : hsl(R.i(0, 360), R.i(20, 70), R.i(55, 85));
    g.fillStyle = col; rrect(g, x, y0 + rh - 9 - bh, bw, bh, 3); g.fill();
    g.fillStyle = R.chance(0.5) ? '#222' : '#c9a24a'; g.fillRect(x + bw * 0.25, y0 + rh - 9 - bh - 5, bw * 0.5, 5);
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(x + 2, y0 + rh - 9 - bh + 3, 2, bh - 6);
    return bw;
  }));
  reg(6, (w, h) => shelfRows(w, h, 4, '#ecebe7', '#c4c0b8', (x, y0, rh) => {
    const bw = R.f(22, 44), bh = R.f(rh * 0.45, rh * 0.8), col = hsl(R.i(0, 360), R.i(50, 90), R.i(45, 65));
    g.fillStyle = col; g.fillRect(x, y0 + rh - 9 - bh, bw, bh);
    g.fillStyle = hsl(R.i(0, 360), 80, 70); g.beginPath(); g.arc(x + bw / 2, y0 + rh - 9 - bh / 2, Math.min(bw, bh) * 0.25, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(x + 3, y0 + rh - 9 - bh + 4, bw * 0.5, 4);
    return bw + 2;
  }));
  reg(7, (w, h) => {
    g.fillStyle = '#20262c'; g.fillRect(0, 0, w, h);
    const rows = 4, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const y0 = r * rh;
      let x = 4;
      while (x < w - 6) {
        const bw = R.f(9, 15), bh = R.f(rh * 0.55, rh * 0.78), col = hsl(R.i(0, 360), R.i(40, 90), R.i(45, 70));
        g.fillStyle = col; rrect(g, x, y0 + rh - 8 - bh, bw, bh, 3); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(x + 2, y0 + rh - 8 - bh * 0.6, bw - 4, bh * 0.2);
        x += bw + 2;
      }
      g.fillStyle = '#9aa3ab'; g.fillRect(0, y0 + rh - 8, w, 8);
    }
    const gl = g.createLinearGradient(0, 0, w, h); gl.addColorStop(0, 'rgba(255,255,255,0.22)'); gl.addColorStop(0.5, 'rgba(255,255,255,0)'); gl.addColorStop(1, 'rgba(255,255,255,0.12)');
    g.fillStyle = gl; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(200,235,255,0.9)'; g.fillRect(0, 0, w, 5);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  TEX.prod = t;
}
function prodUV(reg) {
  const cx = reg % 2, cy = Math.floor(reg / 2);
  const u0 = cx * 0.5 + 0.002, u1 = cx * 0.5 + 0.498;
  const v1 = 1 - cy * 0.25 - 0.002, v0 = 1 - (cy + 1) * 0.25 + 0.002;
  return [u0, v0, u1, v1];
}

// 画面アトラス（256x256の区画が2x2）0 テレビ / 1 ゲーム / 2 メニュー / 3 映画
function buildScreenAtlas() {
  const R = TRNG;
  const c = makeCanvas(512, 512), g = c.getContext('2d');
  const reg = (i, fn) => { const x = (i % 2) * 256, y = Math.floor(i / 2) * 256; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, 256, 256); g.clip(); fn(256, 256); g.restore(); };
  reg(0, (w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#3a8fe0'); gr.addColorStop(0.55, '#a9dcff'); gr.addColorStop(0.56, '#3d9a57'); gr.addColorStop(1, '#1f5f34');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffe58a'; g.beginPath(); g.arc(190, 60, 26, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2f7a46'; g.beginPath(); g.moveTo(0, 150); g.quadraticCurveTo(80, 90, 160, 150); g.quadraticCurveTo(210, 120, 256, 150); g.lineTo(256, 256); g.lineTo(0, 256); g.fill();
  });
  reg(1, (w, h) => {
    g.fillStyle = '#0b0820'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { g.fillStyle = hsl(R.i(0, 360), 100, 60); g.fillRect(R.f(0, w), R.f(0, h), R.f(8, 40), R.f(6, 20)); }
    g.strokeStyle = '#ff3fa4'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#fff'; g.font = `900 40px ${JP_FONT}`; g.textAlign = 'center'; g.fillText('GAME', w / 2, h / 2 + 14);
  });
  reg(2, (w, h) => {
    g.fillStyle = '#1b1b1d'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 2; r++) for (let k = 0; k < 3; k++) {
      const x = 14 + k * 80, y = 18 + r * 118;
      g.fillStyle = hsl(R.i(10, 50), 70, 55); g.beginPath(); g.arc(x + 34, y + 38, 32, 0, Math.PI * 2); g.fill();
      g.fillStyle = hsl(R.i(80, 130), 50, 45); g.beginPath(); g.arc(x + 24, y + 30, 10, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.fillRect(x + 4, y + 80, 60, 6); g.fillStyle = '#ffcc33'; g.fillRect(x + 4, y + 92, 34, 8);
    }
  });
  reg(3, (w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ffb36b'); gr.addColorStop(0.6, '#ff7a59'); gr.addColorStop(1, '#5b2a5e');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff3b0'; g.beginPath(); g.arc(128, 150, 40, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2a1734'; g.beginPath(); g.moveTo(0, 190); g.lineTo(60, 150); g.lineTo(110, 185); g.lineTo(170, 140); g.lineTo(256, 190); g.lineTo(256, 256); g.lineTo(0, 256); g.fill();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  TEX.screen = t;
}
function screenUV(reg) {
  const cx = reg % 2, cy = Math.floor(reg / 2);
  return [cx * 0.5 + 0.004, 1 - (cy + 1) * 0.5 + 0.004, cx * 0.5 + 0.496, 1 - cy * 0.5 - 0.004];
}

// 看板アトラス（1枚 2048x1024、256x64のマスが8x16=128個）
const SIGN_COLS = 8, SIGN_ROWS = 16, SIGN_PER = SIGN_COLS * SIGN_ROWS;
const signAtlases = [];
const signEntries = [];
function addSign(text, bg, fg, style) { signEntries.push({ text, bg, fg, style: style || 'bold' }); return signEntries.length - 1; }
function drawSignCell(g, x, y, w, h, e) {
  g.fillStyle = hexCss(e.bg); g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x, y, w, h * 0.45);
  g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  let size = h * 0.56;
  const weight = e.style === 'thin' ? 500 : 800;
  const italic = e.style === 'italic' ? 'italic ' : '';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (; size > h * 0.24; size -= 1) { g.font = `${italic}${weight} ${size}px ${JP_FONT}`; if (g.measureText(e.text).width < w - 18) break; }
  g.fillStyle = hexCss(e.fg);
  g.fillText(e.text, x + w / 2, y + h / 2 + 1);
}
function buildSignAtlases() {
  const n = Math.ceil(signEntries.length / SIGN_PER);
  for (let a = 0; a < n; a++) {
    const c = makeCanvas(2048, 1024), g = c.getContext('2d');
    for (let k = 0; k < SIGN_PER; k++) {
      const idx = a * SIGN_PER + k;
      if (idx >= signEntries.length) break;
      const col = k % SIGN_COLS, row = Math.floor(k / SIGN_COLS);
      drawSignCell(g, col * 256 + 3, row * 64 + 3, 250, 58, signEntries[idx]);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    signAtlases.push(t);
  }
}
function signUV(idx) {
  const k = idx % SIGN_PER, col = k % SIGN_COLS, row = Math.floor(k / SIGN_COLS);
  const u0 = (col * 256 + 4) / 2048, u1 = (col * 256 + 252) / 2048;
  const v1 = 1 - (row * 64 + 4) / 1024, v0 = 1 - (row * 64 + 60) / 1024;
  return { mat: 'sign' + Math.floor(idx / SIGN_PER), uv: [u0, v0, u1, v1] };
}
// 大型施設の大きな看板
function bigSignTex(text, sub, bg, fg) {
  return canvasTex(1024, 256, (g, w, h) => {
    g.fillStyle = hexCss(bg); g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(0, 0, w, h * 0.42);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = hexCss(fg);
    let size = 120;
    for (; size > 40; size -= 2) { g.font = `900 ${size}px ${JP_FONT}`; if (g.measureText(text).width < w - 60) break; }
    g.fillText(text, w / 2, sub ? h * 0.42 : h / 2);
    if (sub) { g.font = `700 40px ${JP_FONT}`; g.globalAlpha = 0.85; g.fillText(sub, w / 2, h * 0.8); g.globalAlpha = 1; }
  });
}

// ---------------------------------------------------------
// 8. 材質（PBR：光・反射・ざらつきを物理的に計算する）
// ---------------------------------------------------------
const MAT = {};
const signMatsBig = {};
// 光る物の明るさ（1より大きいとブルームでにじむ）
const GLOW_K = { basic: 2.6, glow: 2.4, screen: 1.5, sign: 1.3, skylight: 2.3 };
// 同じ面に貼る飾りの重なり順（数字が大きいほど上に見える）。
// 傾きの係数（Factor）は使わない。遠くで上下が入れかわったり、足もとの細長い面が一瞬だけ上に飛び出したりして、ちらつきの原因になる
const layerUp = (n) => ({ polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -n });
function buildMaterials(renderer) {
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true, roughness: 0.75, metalness: 0 }, o));
  const basicK = (k, o) => { const m = new THREE.MeshBasicMaterial(Object.assign({ vertexColors: true }, o)); m.color.setScalar(k); return m; };
  const nrm = (s) => new THREE.Vector2(s, s);
  // 床（目地のへこみ・つやのムラ・床の映り込み・焼き込みの光）
  MAT.tile = std({ map: TEX.tile, normalMap: TEX.tileN, normalScale: nrm(0.55), roughnessMap: TEX.tileR, roughness: 1.0, envMapIntensity: 1.0 });
  patchSurface(MAT.tile, { lm: true, refl: 1.0 });
  MAT.stile = std({ map: TEX.stile, normalMap: TEX.stileN, normalScale: nrm(0.45), roughnessMap: TEX.stileR, roughness: 1.0 });
  patchSurface(MAT.stile, { lm: true, refl: 0.7 });
  MAT.wood = std({ map: TEX.wood, normalMap: TEX.woodN, normalScale: nrm(0.5), roughness: 0.46 });
  patchSurface(MAT.wood, { lm: true, refl: 0.4 });
  MAT.carpet = std({ map: TEX.carpet, normalMap: TEX.carpetN, normalScale: nrm(0.7), roughness: 1.0, envMapIntensity: 0.6 });
  patchSurface(MAT.carpet, { lm: true, refl: 0 });
  MAT.carpetA = std({ map: TEX.carpetA, normalMap: TEX.carpetN, normalScale: nrm(0.7), roughness: 1.0, envMapIntensity: 0.5 });
  patchSurface(MAT.carpetA, { lm: true, refl: 0 });
  MAT.jet = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.85, 0.93, 1.0).multiplyScalar(1.5), transparent: true, opacity: 0.38, depthWrite: false });
  MAT.decal = std({ map: TEX.stone, roughness: 0.2, ...layerUp(2) });
  patchSurface(MAT.decal, { lm: true, refl: 0.9 });
  MAT.plate = std({ map: TEX.stone, roughness: 0.2, ...layerUp(8) });   // エスカレーターの矢印プレート（じゅうたんより上）
  patchSurface(MAT.plate, { lm: true, refl: 0.9 });
  // 天井・壁・小物
  MAT.ceil = std({ map: TEX.ceil, roughness: 0.93, envMapIntensity: 0.8 });
  MAT.lam = std({ map: TEX.paint, normalMap: TEX.paintN, normalScale: nrm(0.25), roughness: 0.68 });
  MAT.paint = MAT.lam;
  MAT.metal = std({ map: TEX.metal, roughness: 0.3, metalness: 0.92, envMapIntensity: 1.2 });
  MAT.chrome = std({ roughness: 0.1, metalness: 1.0, envMapIntensity: 1.4 });
  MAT.stone = std({ map: TEX.stone, roughness: 0.16, envMapIntensity: 1.1 });
  MAT.plastic = std({ roughness: 0.32, envMapIntensity: 1.0 });
  // 厨房のステンレス（金属感を残しつつ、まわりの光も受けて明るく見える）・壁タイル・床タイル
  MAT.steel = std({ map: TEX.metal, roughness: 0.38, metalness: 0.5, envMapIntensity: 1.3 });
  MAT.ktile = std({ map: TEX.ktile, roughness: 0.22, envMapIntensity: 1.0 });
  MAT.qtile = std({ map: TEX.qtile, roughness: 0.6, envMapIntensity: 0.8 });
  MAT.fabric = std({ map: TEX.carpet, roughness: 1.0, envMapIntensity: 0.5 });
  MAT.leaf = std({ map: TEX.leaf, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.55, envMapIntensity: 0.7 });
  for (const k of ['ceil', 'lam', 'metal', 'chrome', 'stone', 'plastic', 'fabric', 'leaf', 'steel', 'ktile', 'qtile']) patchSurface(MAT[k], { lm: true, refl: 0 });
  // 光る物
  MAT.basic = basicK(GLOW_K.basic, layerUp(2));   // 光のライン・照明は、壁や天井のすぐ手前に貼る
  MAT.glow = basicK(GLOW_K.glow);
  MAT.screen = basicK(GLOW_K.screen, { map: TEX.screen });
  MAT.skylight = new THREE.MeshBasicMaterial({ map: TEX.clouds, fog: false });
  MAT.skylight.color.setScalar(GLOW_K.skylight);
  MAT.guide = new THREE.MeshBasicMaterial({ map: TEX.guide, ...layerUp(4) });
  MAT.guide.color.setScalar(1.25);
  // ガラス（周りが映り込む）
  MAT.glass = new THREE.MeshStandardMaterial({ color: 0xeaf3f5, transparent: true, opacity: 0.14, roughness: 0.03, metalness: 0.0, envMapIntensity: 3.0, depthWrite: false, side: THREE.DoubleSide });
  MAT.glassDark = new THREE.MeshStandardMaterial({ color: 0x9cbfcc, transparent: true, opacity: 0.32, roughness: 0.04, metalness: 0.1, envMapIntensity: 2.4, depthWrite: false, side: THREE.DoubleSide });
  // 商品
  MAT.prod = std({ map: TEX.prod, roughness: 0.55 });
  MAT.prodC = std({ map: TEX.prod, roughness: 0.6, alphaTest: 0.5, side: THREE.DoubleSide });
  patchSurface(MAT.prod, { lm: true, refl: 0 }); patchSurface(MAT.prodC, { lm: true, refl: 0 });
  TEX.stepA.repeat.set(1, 1); TEX.stepB.repeat.set(1, 1);
  MAT.stepA = new THREE.MeshStandardMaterial({ map: TEX.stepA, roughness: 0.4, metalness: 0.6 });
  MAT.stepB = new THREE.MeshStandardMaterial({ map: TEX.stepB, roughness: 0.4, metalness: 0.6 });
  MAT.water = makeWaterMaterial();
  // テーマの飾り（絵と色は applyThemeLook で入れかえる）
  MAT.runner = std({ map: TEX.carpet, normalMap: TEX.carpetN, normalScale: nrm(0.5), roughness: 0.9, envMapIntensity: 0.7, ...layerUp(2) });
  patchSurface(MAT.runner, { lm: true, refl: 0.35 });
  MAT.trim = std({ map: TEX.stone, roughness: 0.3, metalness: 0.25, envMapIntensity: 1.2, ...layerUp(4) });
  patchSurface(MAT.trim, { lm: true, refl: 0.6 });
  MAT.doormat = std({ map: TEX.carpet, roughness: 1.0, envMapIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -10 });       // 床の帯より必ず上に見えるように
  patchSurface(MAT.doormat, { lm: true, refl: 0 });
  MAT.medal = std({ map: TEX.stone, roughness: 0.22, transparent: true, depthWrite: false, ...layerUp(6) });
  patchSurface(MAT.medal, { lm: true, refl: 0.8 });
  MAT.poster = basicK(1.12, { map: TEX.screen, ...layerUp(4) });
  MAT.deco = std({ ...layerUp(6), map: TEX.leaf, emissiveMap: TEX.leaf, emissive: 0xffffff, emissiveIntensity: 0.16, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7, envMapIntensity: 0.7 });
  MAT.orn = std({ roughness: 0.16, metalness: 0.45, envMapIntensity: 1.7 });
  MAT.gift = std({ roughness: 0.38, envMapIntensity: 1.1 });
  MAT.ribbon = std({ roughness: 0.28, metalness: 0.45, envMapIntensity: 1.5, side: THREE.DoubleSide });
  MAT.snow = std({ map: TEX.paint, normalMap: TEX.carpetN, normalScale: nrm(0.18), roughness: 0.85, emissive: 0x33415f, emissiveIntensity: 0.35 });
  MAT.paper = std({ roughness: 0.8, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0.12 });
  MAT.star = basicK(3.4);
  MAT.globe = basicK(2.2);
  MAT.sky = new THREE.MeshBasicMaterial({ map: TEX.sky, fog: false });
  MAT.asphalt = std({ map: TEX.asphalt, vertexColors: false, roughness: 0.95 });
  MAT.grass = std({ map: TEX.grass, vertexColors: false, roughness: 1.0 });
  signAtlases.forEach((t, i) => { MAT['sign' + i] = basicK(GLOW_K.sign, { map: t, ...layerUp(4) }); });
}
function matFor(key) {
  if (MAT[key]) return MAT[key];
  if (signMatsBig[key]) return signMatsBig[key];
  return MAT.lam;
}
function applyAnisotropy(maxA) {
  for (const k of ['tile', 'tileN', 'tileR', 'ceil', 'wood', 'woodN', 'stile', 'stileN', 'carpet', 'asphalt', 'stone']) { if (TEX[k]) { TEX[k].anisotropy = maxA; TEX[k].needsUpdate = true; } }
}

// ---------------------------------------------------------
// 9. モールの配置（設計図どおり）
// ---------------------------------------------------------
// 店の列：NO=北の外側 / NI=中央の北向き / SI=中央の南向き / SO=南の外側
const ROWS = {
  NO: { zf: 20, zb: 0 },
  NI: { zf: 32, zb: 50 },
  SI: { zf: 76, zb: 58 },
  SO: { zf: 88, zb: 108 },
};
const MIDN = [[117, 166], [214, 232], [240, 290], [298, 344], [352, 380]];
const MIDS = [[140, 166], [214, 232], [240, 290], [298, 344], [352, 380]];
const WC_RECTS = {
  NO: [[70, 82], [130, 142], [300, 312]],
  SO: [[200, 212], [330, 342]],
};
function rowSegs(r, f) {
  if (r === 'NI') return MIDN;
  if (r === 'SI') return MIDS;
  let st, en, gp;
  if (r === 'NO') { st = 70; en = 380; gp = WC_RECTS.NO.slice(); if (f === 0) gp.push([226, 234]); }
  else { st = 140; en = f === 2 ? 290 : 380; gp = WC_RECTS.SO.slice(); if (f === 0) gp.push([256, 264]); }
  gp = gp.filter((g) => g[0] < en).sort((a, b) => a[0] - b[0]);
  const o = []; let s = st;
  gp.forEach(([a, b]) => { if (a > s) o.push([s, a]); s = Math.max(s, b); });
  if (en > s) o.push([s, en]);
  return o;
}

// 大手店（専用デザイン）
const BRANDS = {
  'GV':                { tpl: 'apparel', sub: 'fast',   bg: 0x1d3c8c, fg: 0xffffff, floor: 'wood',  tint: 0xffffff },
  '無地良品':          { tpl: 'goods',   sub: 'mujo',   bg: 0x7a1f2b, fg: 0xffffff, floor: 'wood',  tint: 0xf2eadc },
  'DAIZO':             { tpl: 'goods',   sub: 'daizo',  bg: 0xe4007f, fg: 0xffffff, floor: 'stile', tint: 0xffffff },
  'STARBEANS':         { tpl: 'cafe',    sub: 'star',   bg: 0x0b6b3a, fg: 0xffffff, floor: 'wood',  tint: 0xb98a5e },
  'JINZ':              { tpl: 'showcase',sub: 'glasses',bg: 0x161616, fg: 0xffffff, floor: 'stile', tint: 0xffffff },
  'サーティツー':      { tpl: 'sweets',  sub: 'ice',    bg: 0x1e5aa8, fg: 0xff8cc0, floor: 'stile', tint: 0xfff1f7 },
  'ミセスドーナツ':    { tpl: 'sweets',  sub: 'donut',  bg: 0xf08a24, fg: 0xffffff, floor: 'stile', tint: 0xfff3e2 },
  'ABZマート':         { tpl: 'shoes',   sub: 'big',    bg: 0xd7141a, fg: 0xffffff, floor: 'stile', tint: 0xffffff },
  'マツモトキヨス':    { tpl: 'goods',   sub: 'drug',   bg: 0xffe100, fg: 0x1a3a8a, floor: 'stile', tint: 0xffffff },
  'コメタ珈琲':        { tpl: 'cafe',    sub: 'kometa', bg: 0x5a3a22, fg: 0xf6e6c8, floor: 'wood',  tint: 0x9a6a44 },
  'MONOQLO':           { tpl: 'apparel', sub: 'monoqlo',bg: 0xe60012, fg: 0xffffff, floor: 'wood',  tint: 0xf4efe6 },
  'ロフタ':            { tpl: 'goods',   sub: 'lofta',  bg: 0xffd400, fg: 0x222222, floor: 'stile', tint: 0xffffff },
  'Francfrank':        { tpl: 'furniture', sub: 'pink', bg: 0xffffff, fg: 0xd6337a, floor: 'stile', tint: 0xffffff },
  'PLAZO':             { tpl: 'goods',   sub: 'plazo',  bg: 0x1d1d6b, fg: 0xffffff, floor: 'stile', tint: 0xffffff },
  'ドトーノ':          { tpl: 'cafe',    sub: 'doto',   bg: 0x2c2c2c, fg: 0xf2c200, floor: 'wood',  tint: 0xc9a37a },
  'タリーヌ':          { tpl: 'cafe',    sub: 'tully',  bg: 0x1c1c3a, fg: 0xffffff, floor: 'wood',  tint: 0xa77a50 },
  '4COINS':            { tpl: 'goods',   sub: 'coins',  bg: 0xa8d8c8, fg: 0x234a3e, floor: 'wood',  tint: 0xf5efe5 },
  'ZORA':              { tpl: 'apparel', sub: 'zora',   bg: 0x111111, fg: 0xffffff, floor: 'stile', tint: 0xffffff },
  'H&N':               { tpl: 'apparel', sub: 'fast',   bg: 0xffffff, fg: 0xe1001a, floor: 'stile', tint: 0xffffff },
  'AOKO':              { tpl: 'apparel', sub: 'suits',  bg: 0x0e2a5a, fg: 0xffffff, floor: 'carpet',tint: 0x6a6f80 },
  'ニトレ':            { tpl: 'furniture', sub: 'nitre',bg: 0x00915a, fg: 0xffffff, floor: 'wood',  tint: 0xf0e4d2 },
  'トイザロス':        { tpl: 'goods',   sub: 'toys',   bg: 0xffffff, fg: 0x1d6fd8, floor: 'stile', tint: 0xffffff },
  'モズバーガー':      { tpl: 'restaurant', sub: 'fast',bg: 0xc8102e, fg: 0xffffff, floor: 'stile', tint: 0xfff4ec },
  'アニメイツ':        { tpl: 'books',   sub: 'anime',  bg: 0x1d4fa0, fg: 0xffffff, floor: 'stile', tint: 0xffffff },
  'ビレッジヴァンガーデ': { tpl: 'books', sub: 'vv',    bg: 0xffe400, fg: 0x111111, floor: 'wood',  tint: 0xb07f52 },
  'サイゼリオ':        { tpl: 'restaurant', sub: 'family', bg: 0x0a7a3e, fg: 0xffffff, floor: 'wood', tint: 0xd9b48f },
  'しまむろ':          { tpl: 'apparel', sub: 'family', bg: 0xff7a00, fg: 0xffffff, floor: 'stile', tint: 0xffffff },
  'ハンヅ':            { tpl: 'goods',   sub: 'hanz',   bg: 0x0b8a4a, fg: 0xffffff, floor: 'wood',  tint: 0xe9dcc6 },
  '西松家':            { tpl: 'apparel', sub: 'kids',   bg: 0x1f6fc4, fg: 0xffffff, floor: 'stile', tint: 0xffffff },
  'スポーツオーソリテ': { tpl: 'apparel', sub: 'sports', bg: 0x0b2559, fg: 0xffffff, floor: 'stile', tint: 0xffffff },
};
const MAJORS = {
  0: [['NO', 86, 110, 'GV'], ['NO', 160, 186, '無地良品'], ['NO', 250, 276, 'DAIZO'], ['NI', 150, 166, 'STARBEANS'], ['NI', 300, 316, 'JINZ'], ['SI', 140, 154, 'サーティツー'], ['SI', 214, 230, 'ミセスドーナツ'], ['SO', 146, 170, 'ABZマート'], ['SO', 272, 296, 'マツモトキヨス'], ['SO', 350, 370, 'コメタ珈琲']],
  1: [['NO', 84, 126, 'MONOQLO'], ['NO', 200, 226, 'ロフタ'], ['NO', 330, 352, 'Francfrank'], ['NI', 118, 138, 'PLAZO'], ['NI', 214, 230, 'ドトーノ'], ['SI', 150, 166, 'タリーヌ'], ['SI', 352, 368, '4COINS'], ['SO', 146, 172, 'ZORA'], ['SO', 214, 242, 'H&N'], ['SO', 350, 372, 'AOKO']],
  2: [['NO', 146, 190, 'ニトレ'], ['NO', 240, 272, 'トイザロス'], ['NO', 354, 370, 'モズバーガー'], ['NI', 118, 138, 'アニメイツ'], ['NI', 300, 320, 'ビレッジヴァンガーデ'], ['NI', 352, 378, 'ハンヅ'], ['SI', 240, 262, 'サイゼリオ'], ['SO', 146, 176, 'しまむろ'], ['SO', 214, 238, '西松家'], ['SO', 250, 288, 'スポーツオーソリテ']],
};

// 一般店のジャンルと名前（実在の店名を1〜2文字ずらしたパロディ＋架空の店）
const GENRES = [
  { key: 'ladies',  w: 18, tpl: 'apparel',    sub: 'ladies',  label: 'レディース',   floor: 'wood' },
  { key: 'mens',    w: 10, tpl: 'apparel',    sub: 'mens',    label: 'メンズ',       floor: 'wood' },
  { key: 'kids',    w: 5,  tpl: 'apparel',    sub: 'kids',    label: 'キッズ',       floor: 'stile' },
  { key: 'shoes',   w: 6,  tpl: 'shoes',      sub: '',        label: 'シューズ',     floor: 'wood' },
  { key: 'bags',    w: 5,  tpl: 'showcase',   sub: 'bags',    label: 'バッグ',       floor: 'wood' },
  { key: 'acc',     w: 7,  tpl: 'showcase',   sub: 'acc',     label: 'アクセサリー', floor: 'stile' },
  { key: 'glasses', w: 3,  tpl: 'showcase',   sub: 'glasses', label: 'メガネ',       floor: 'stile' },
  { key: 'cosme',   w: 7,  tpl: 'cosme',      sub: '',        label: 'コスメ',       floor: 'stile' },
  { key: 'sports',  w: 4,  tpl: 'apparel',    sub: 'sports',  label: 'スポーツ',     floor: 'stile' },
  { key: 'toys',    w: 4,  tpl: 'goods',      sub: 'toys',    label: 'おもちゃ',     floor: 'stile' },
  { key: 'interior',w: 7,  tpl: 'goods',      sub: 'interior',label: '雑貨・インテリア', floor: 'wood' },
  { key: 'drug',    w: 3,  tpl: 'goods',      sub: 'drug',    label: 'ドラッグストア', floor: 'stile' },
  { key: 'mobile',  w: 4,  tpl: 'mobile',     sub: '',        label: 'スマホ',       floor: 'stile' },
  { key: 'cafe',    w: 6,  tpl: 'cafe',       sub: '',        label: 'カフェ',       floor: 'wood' },
  { key: 'sweets',  w: 5,  tpl: 'sweets',     sub: '',        label: 'スイーツ',     floor: 'stile' },
  { key: 'rest',    w: 8,  tpl: 'restaurant', sub: 'family',  label: 'レストラン',   floor: 'wood' },
];
const NAME_POOL = {
  ladies: ['earth mosic&ecology', 'LOWRYS FARN', 'グローバルワーカ', 'ハミーズ', 'SN2', 'Te chuchi', 'INGMI', 'レプシィモ', 'niko and…', 'WEGA', 'olive des oliva', 'mysty womam', 'chocol raffiné rope', 'RETRO GIRI', 'LIZ LIZA', 'Maison Lumière', 'PETIT CLOVER', 'Rosy Lane', 'Atelier Mimosa', 'Blanc Noisette'],
  mens: ['ライトオソ', 'TAKEO KIKUCHO', 'SHIPZ any', 'BEEMS', 'coem', 'THE SHOP TX', 'ジーンズメイツ', 'ABAHAUSE', 'ikko', 'URBAN RESEACH', 'UNITED ARRAWS', 'メンズビギー', 'NORTH HARBOR', 'Grain & Iron', 'BLUE TIDE DENIM', 'Gentry Works'],
  kids: ['BREEZA', 'petit maim', 'F.O.KIDZ', 'bramshes', 'ハッシュアッシ', 'Kids zoa', 'Little Acorn', 'ぽかぽかキッズ', 'Tiny Parade', 'こぐまのおようふく'],
  shoes: ['ASBea', '東京靴流通センタ', 'グリーンボックヌ', 'ORiental TRaffik', 'Crogs', 'Skechars', 'DIAMA', 'REGAL SHOOS', 'STEP & STRIDE', 'くつのひだまり', 'Kicks Garage'],
  bags: ['サマンサタバヌ', 'LeSportsak', 'KITAMULA', 'ACE BAGS & LAGGAGE', 'Legato Larga', 'anelio', 'Bag Atelier SORA', 'かばんのいろは', 'Porter Cove', 'TRAVEL TOTE'],
  acc: ['5℃', 'THE KISZ', "Claira's", 'agate', 'TiCTOC', 'ラシッド', 'STAR JEWELLY', 'eta', 'Lumen Jewelry', 'Silver Fox', 'Ribbon Days', 'Pierce & Charm', 'Time Keeper'],
  glasses: ['Zaff', '眼鏡市庭', 'Paris Miko', 'OWNDAZ', 'メガネスーパ', 'ビジョソメガネ', 'Lens Garden'],
  cosme: ['@cosma', "L'OCCITANA", 'LASH', 'THE BODY SHAP', 'ショップイソ', 'アインズ&トルペー', 'SABOM', 'innisfrea', 'Petal Cosme', 'Mint Beauty Lab', 'SAKURA SOAP', 'コスメの森'],
  sports: ['XEBIA', 'Alpan', 'MURASAKO SPORTS', 'New Balanse', 'THE NORTH FACT', 'Golf Partnar', 'Peak Runner', 'FIELD & SUMMIT', 'Run Base'],
  toys: ['KIDDY LANE', 'ボーネルソド', 'Jamp Shop', 'ガシャポソのデパート', 'おもちゃのポッケ', 'Toy Planet', 'ブロック堂', 'Character Park'],
  interior: ['Afternoon Tee LIVING', 'salat!', 'NATURAL KITCHIN', 'KEYUKA', 'unice', 'ASOKA', 'Flying Tigar', 'THREEPPI', 'studio CLAP', 'ACTAS', 'Hygge Home', '木と暮らし', 'Lamp & Linen'],
  drug: ['ウエルシオ', 'スギ薬屋', 'ココカラファイソ', 'ツルバドラッグ', 'サンドラック', 'クスリのアオギ', 'ハートケア薬局'],
  mobile: ['dokomo shop', 'ao Style', 'SoftBenk', '楽大モバイル', 'UO spot', 'Y!mobila', 'スマホ修理ラボ', 'Phone Clinic'],
  cafe: ['Gang cha', "nana's green tee", 'KALDO COFFEE', 'ルピシオ', '上島珈琲亭', 'PRONTA', 'St.Mark Café', 'エクセルシオーノ', 'Café Lumière', 'パンのいろは'],
  sweets: ['Krispy Kremo', 'ゴディパ', 'シャトレーズ', 'Cinnabom', 'BEARD PAPO', 'Pabro', '銀のぶとう', 'たいやき日和', 'クレープのいろは', 'COOKIE TIME', 'Sweets Factory'],
  rest: ['丸瓶製麺', 'リンガーハッツ', 'ペッパーランク', '大戸家', 'CoCo弐番屋', 'すぎ家', '吉野宿', 'いきなり!ステーク', 'スシロウ', 'バーガーキソグ', 'でんや', 'しゃぶ菜', 'とんかつ匠庵', 'オムライス亭ふわり', '海鮮丼ひかり'],
};
const NAME_PARTS = {
  ladies: [['Rose', 'Lily', 'Mimi', 'Belle', 'Clair', 'Luna', 'Fleur', 'Muse', 'Amie', 'Pure'], ['Closet', 'Avenue', 'Room', 'Garden', 'Label', 'Mode', 'Days', 'Story']],
  mens: [['Urban', 'Iron', 'Grey', 'Noble', 'Rough', 'Harbor', 'Stone', 'Craft'], ['Works', 'Supply', 'Standard', 'Tailor', 'Outfitters', 'Denim']],
  kids: [['Happy', 'Little', 'Sunny', 'Puppy', 'Hello', 'Mini'], ['Kids', 'Baby', 'Land', 'Closet']],
  shoes: [['Step', 'Walk', 'Foot', 'Run', 'Sole', 'Heel'], ['Mart', 'Lab', 'Market', 'Works', 'Club']],
  bags: [['Bag', 'Travel', 'Leather', 'Canvas'], ['Atelier', 'Store', 'Works', 'Factory']],
  acc: [['Silver', 'Moon', 'Star', 'Ribbon', 'Pearl'], ['Charm', 'Jewelry', 'Accessory', 'Box']],
  glasses: [['Eye', 'Lens', 'Vision', 'Clear'], ['Plus', 'Labo', 'Style', 'Optics']],
  cosme: [['Petal', 'Mint', 'Peach', 'Honey', 'Aroma'], ['Cosme', 'Beauty', 'Botanical', 'Soap']],
  sports: [['Peak', 'Field', 'Active', 'Sport', 'Golf'], ['Station', 'Depot', 'Base', 'Pro']],
  toys: [['Toy', 'Puzzle', 'Robot', 'Hobby'], ['Box', 'Planet', 'Land', 'Shop']],
  interior: [['Hygge', 'Wood', 'Linen', 'Calm', 'Nordic'], ['Home', 'Living', 'Interior', 'Market']],
  drug: [['ハート', 'やさしい', 'まちの', 'あおば'], ['ドラッグ', '薬局', 'ドラッグストア']],
  mobile: [['Phone', 'Smart', 'Mobile', 'Net'], ['Shop', 'Spot', 'Clinic', 'Plaza']],
  cafe: [['Café', 'Coffee', 'Tea', 'Bakery'], ['Lumière', 'Stand', 'Room', 'Terrace', 'Bloom']],
  sweets: [['Sweets', 'Crepe', 'Donut', 'Gelato', 'Cookie'], ['Factory', 'Stand', 'House', 'Labo']],
  rest: [['とんかつ', 'うどん', 'ラーメン', '洋食', '中華', '寿司', 'カレー', 'パスタ'], ['さくら亭', 'ひなた屋', 'まる福', '華', 'ことぶき', 'かもめ']],
};
const FOOD_COURT = ['マクドナリド', 'ケンタッキン', 'はなまろうどん', '銀だご', '松家', 'ロッテリオ', '大阪玉将', 'ポムの林', '石焼ビビンバ ソウル', 'タピオカ茶房', 'クレープ・リリィ', '麺屋かがり', '天丼てんぺい', 'ちゃんぽん長崎亭', 'カレーハウス スパイス', '韓国チキン ドンドン', 'たこ焼き 大だこ', 'ステーキ ミートリー', 'パスタ ポモドーロ', '和定食 さくら', 'ジューススタンド', '鉄板焼 ジュウ', 'ベトナム屋台 フォー'];
const SIGN_BGS = [0xffffff, 0x1f2430, 0xf4efe6, 0x2e4a62, 0x7a2e3a, 0x2f5d50, 0xe8d5b5, 0x3c3c44, 0xf7d6d0, 0xd8e7f0, 0x8a5a3c, 0x111111, 0xf9f3d1, 0x5a4a7a];
const FASCIA_COLS = [0xf3efe8, 0xe9e3d8, 0x34363d, 0xd8ccb8, 0x40505e, 0xf7f5f1, 0xcfd6dc];
const WOOD_TINTS = [0xf3e2c8, 0xdcb892, 0xc89c70, 0xe9d4b6, 0xb08058, 0xf6eadb];
const TILE_TINTS = [0xffffff, 0xf4f1eb, 0xeceef1, 0xf7f0e6, 0xe9ece8];

const units = [];      // 店と大型施設（ZONE = 100 + id）
const wcs = [];        // トイレ
const usedNames = new Set(Object.keys(BRANDS));
const namePoolIdx = {};
for (const k of Object.keys(NAME_POOL)) { RNG.shuffle(NAME_POOL[k]); namePoolIdx[k] = 0; }
function genName(key) {
  const pool = NAME_POOL[key];
  while (namePoolIdx[key] < pool.length) { const n = pool[namePoolIdx[key]++]; if (!usedNames.has(n)) { usedNames.add(n); return n; } }
  const [a, b] = NAME_PARTS[key];
  for (let t = 0; t < 60; t++) {
    const n = key === 'rest' || key === 'drug' ? `${RNG.pick(a)} ${RNG.pick(b)}` : `${RNG.pick(a)} ${RNG.pick(b)}`;
    if (!usedNames.has(n)) { usedNames.add(n); return n; }
  }
  const n = `${RNG.pick(a)} ${RNG.i(2, 99)}`; usedNames.add(n); return n;
}
function pickGenre(W) {
  let list = GENRES;
  if (W < 6.5) list = GENRES.filter((g) => ['acc', 'glasses', 'sweets', 'cosme', 'mobile', 'bags', 'cafe', 'shoes'].includes(g.key));
  const tot = list.reduce((s, g) => s + g.w, 0);
  let r = RNG.r() * tot;
  for (const g of list) { r -= g.w; if (r <= 0) return g; }
  return list[list.length - 1];
}
function addUnit(u) { u.id = units.length; u.zone = 100 + u.id; units.push(u); return u; }
function makeShop(f, row, x0, x1, majorName) {
  const { zf, zb } = ROWS[row];
  const s = Math.sign(zb - zf);
  const W = x1 - x0, D = Math.abs(zb - zf);
  const u = { type: 'shop', f, row, x0, x1, zf, zb, s, W, D, major: !!majorName };
  if (majorName) {
    const b = BRANDS[majorName];
    Object.assign(u, { name: majorName, tpl: b.tpl, sub: b.sub, bg: b.bg, fg: b.fg, floorMat: b.floor, floorTint: b.tint, fascia: b.bg, label: '' });
    u.genreKey = b.tpl;
  } else {
    const g = pickGenre(W);
    const bg = RNG.pick(SIGN_BGS);
    const lum = lc(bg); const L = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
    Object.assign(u, {
      name: genName(g.key), tpl: g.tpl, sub: g.sub, bg, fg: L > 0.45 ? RNG.pick([0x1f2430, 0x7a2e3a, 0x2e4a62, 0x111111]) : 0xffffff,
      floorMat: g.floor, floorTint: g.floor === 'wood' ? RNG.pick(WOOD_TINTS) : RNG.pick(TILE_TINTS),
      fascia: RNG.pick(FASCIA_COLS), label: g.label, genreKey: g.key,
    });
  }
  const dw = u.major ? clamp(W * 0.4, 4, 10) : clamp(W * 0.45, 2.4, 4.0);
  u.doorU0 = (W - dw) / 2; u.doorU1 = u.doorU0 + dw;
  u.style = RNG.i(0, 3);
  u.wallCol = RNG.pick([0xf4f1ec, 0xefe9df, 0xe7ecef, 0xf3ece8, 0xe9e9e3]);
  u.sign = addSign(u.name, u.bg, u.fg, u.major ? 'bold' : RNG.pick(['bold', 'bold', 'thin', 'italic']));
  return addUnit(u);
}
function buildUnitsList() {
  for (let f = 0; f < FLOORS; f++) {
    for (const row of ['NO', 'NI', 'SI', 'SO']) {
      const majors = MAJORS[f].filter((m) => m[0] === row);
      for (const [a, b] of rowSegs(row, f)) {
        const ms = majors.filter((m) => m[1] >= a && m[2] <= b).sort((p, q) => p[1] - q[1]);
        const pieces = [];
        let cur = a;
        const fill = (s, e) => {
          const L = e - s;
          if (L <= 0.01) return;
          const n = Math.max(1, Math.round(L / 8));
          const w = L / n;
          for (let k = 0; k < n; k++) pieces.push([s + k * w, s + (k + 1) * w, null]);
        };
        for (const m of ms) { fill(cur, m[1]); pieces.push([m[1], m[2], m[3]]); cur = m[2]; }
        fill(cur, b);
        // 幅4.5m未満の端数は、となりの店にくっつける（細すぎる店を作らない）
        for (let i = 0; i < pieces.length; i++) {
          const p = pieces[i];
          if (p[2] || p[1] - p[0] >= 4.5) continue;
          if (pieces[i - 1]) pieces[i - 1][1] = p[1];
          else if (pieces[i + 1]) pieces[i + 1][0] = p[0];
          else continue;
          pieces.splice(i, 1); i--;
        }
        for (const p of pieces) makeShop(f, row, p[0], p[1], p[2]);
      }
    }
    // トイレ
    for (const [a, b] of WC_RECTS.NO) wcs.push({ f, x0: a, x1: b, zf: 20, zb: 0 });
    for (const [a, b] of WC_RECTS.SO) if (!(f === 2 && a >= 290)) wcs.push({ f, x0: a, x1: b, zf: 88, zb: 108 });
    wcs.push({ f, x0: 380, x1: 392, zf: 20, zb: 0 });
    wcs.push({ f, x0: 56, x1: 68, zf: 56, zb: 68, inAnchor: true });
    wcs.push({ f, x0: 406, x1: 418, zf: 100, zb: 112, inAnchor: true });
  }
  for (const w of wcs) { w.s = Math.sign(w.zb - w.zf); w.W = w.x1 - w.x0; w.D = Math.abs(w.zb - w.zf); w.doorU0 = w.W / 2 - 1.3; w.doorU1 = w.W / 2 + 1.3; }
  // 大型施設
  const WEST = [
    { kind: 'books', name: 'ツタヨ書店', sub: 'BOOKS & ZAKKA', bg: 0x0d3b66, fg: 0xffffff },
    { kind: 'game', name: 'nanco', sub: 'GAME CENTER', bg: 0x2a0f4f, fg: 0xffd23f },
    { kind: 'cinema', name: 'TOKOシネマズ', sub: 'CINEMAS', bg: 0x111111, fg: 0xffffff },
  ];
  const EAST = [
    { kind: 'super', name: 'AEOM STYLE', sub: 'スーパーマーケット', bg: 0x7b1fa2, fg: 0xffffff },
    { kind: 'food', name: 'フードフォレスタ', sub: 'FOOD COURT', bg: 0x2f7d32, fg: 0xffffff },
    { kind: 'elec', name: 'ヨドバス', sub: 'カメラ・家電', bg: 0xc4161c, fg: 0xffffff },
  ];
  for (let f = 0; f < FLOORS; f++) {
    const w = WEST[f], e = EAST[f];
    addUnit({ type: 'anchor', f, kind: w.kind, name: w.name, subName: w.sub, bg: w.bg, fg: w.fg, x0: 0, x1: 70, z0: f === 2 ? -14 : 0, z1: 70, side: 'W' });
    addUnit({ type: 'anchor', f, kind: e.kind, name: e.name, subName: e.sub, bg: e.bg, fg: e.fg, x0: 404, x1: 474, z0: -6, z1: 114, side: 'E' });
  }
}

// エスカレーター（各場所に1F→2F と 2F→3F の2基ずつ、上り/下りの2レーン）
const ESC_LEN = 14, ESC_FLAT = 1.5, ESC_HW = 1.7, LANE_IN = 0.15, LANE_OUT = 1.55;
const ESC_SITES = [
  { id: 'S1', sx: 103, sz: 26, ux: 1, uz: 0, hh: 2.5 },
  { id: 'S2', sx: 313, sz: 26, ux: 1, uz: 0, hh: 3.0 },
  { id: 'S3', sx: 146, sz: 82, ux: 1, uz: 0, hh: 2.5 },
  { id: 'S4', sx: 258, sz: 82, ux: 1, uz: 0, hh: 3.0 },
  { id: 'P1', sx: 180, sz: 47, ux: 0, uz: 1, hh: 0 },
  { id: 'P2', sx: 200, sz: 61, ux: 0, uz: -1, hh: 0 },
  { id: 'W', sx: 108 - 7 * Math.SQRT1_2, sz: 60 - 7 * Math.SQRT1_2, ux: Math.SQRT1_2, uz: Math.SQRT1_2, hh: 2.0 },
  { id: 'E', sx: 392, sz: 44, ux: 0, uz: 1, hh: 2.0 },
];
for (const s of ESC_SITES) { s.nx = -s.uz; s.nz = s.ux; }
const escPt = (s, p, q) => [s.sx + s.ux * p + s.nx * q, s.sz + s.uz * p + s.nz * q];
// その端がこの階で乗り降りできるか（p0=下の端 / p14=上の端）
const escEndOpen = (f, end) => (end === 0 ? f <= 1 : f >= 1);

// 吹き抜け（2F・3F）
const VOID_RECTS = [
  [76, 23.5, 100, 28.5], [120, 23.5, 166, 28.5], [214, 23.5, 298, 28.5], [300, 23, 310, 29], [330, 23, 344, 29], [347, 23.5, 376, 28.5],
  [214, 79.5, 243, 84.5], [245, 79, 255, 85], [275, 79, 285, 85], [288, 79.5, 376, 84.5],
];
const PLAZA = { cx: 190, cz: 54, r: 24, rv: 16 };
const PLAZA_BRIDGES = [
  { x1: 180 - ESC_HW, x2: 180 + ESC_HW, zEnd: 47, side: 'N', site: 'P1', end: 0 },
  { x1: 180 - ESC_HW, x2: 180 + ESC_HW, zEnd: 61, side: 'S', site: 'P1', end: 14 },
  { x1: 200 - ESC_HW, x2: 200 + ESC_HW, zEnd: 61, side: 'S', site: 'P2', end: 0 },
  { x1: 200 - ESC_HW, x2: 200 + ESC_HW, zEnd: 47, side: 'N', site: 'P2', end: 14 },
];
// 穴は点の列＋各辺の種類（'r'=手すり / {site,end}=エスカレーターの乗り口）
function plazaHole() {
  const { cx, cz, rv } = PLAZA;
  const zc = (x, side) => cz + (side === 'N' ? -1 : 1) * Math.sqrt(Math.max(0, rv * rv - (x - cx) * (x - cx)));
  const N = 160;
  const pts = [], edges = [];
  const inBridge = (x, z) => PLAZA_BRIDGES.find((b) => x >= b.x1 && x <= b.x2 && (b.side === 'N' ? z < cz : z > cz));
  let prevBridge = null;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const x = cx + Math.cos(a) * rv, z = cz + Math.sin(a) * rv;
    const b = inBridge(x, z);
    if (b) {
      if (prevBridge !== b) {
        // ノッチ（橋の切り欠き）
        if (b.side === 'N') {
          pts.push([b.x1, zc(b.x1, 'N')]); edges.push('r');
          pts.push([b.x1, b.zEnd]); edges.push({ site: b.site, end: b.end });
          pts.push([b.x2, b.zEnd]); edges.push('r');
          pts.push([b.x2, zc(b.x2, 'N')]); edges.push('r');
        } else {
          pts.push([b.x2, zc(b.x2, 'S')]); edges.push('r');
          pts.push([b.x2, b.zEnd]); edges.push({ site: b.site, end: b.end });
          pts.push([b.x1, b.zEnd]); edges.push('r');
          pts.push([b.x1, zc(b.x1, 'S')]); edges.push('r');
        }
      }
      prevBridge = b;
      continue;
    }
    prevBridge = null;
    pts.push([x, z]); edges.push('r');
  }
  return { pts, edges };
}
function siteHole(s) {
  const hh = s.hh, L = ESC_LEN;
  const P = (p, q) => escPt(s, p, q);
  const pts = [P(0, -hh), P(L, -hh), P(L, -ESC_HW), P(L, ESC_HW), P(L, hh), P(0, hh), P(0, ESC_HW), P(0, -ESC_HW)];
  const edges = ['r', 'r', { site: s.id, end: 14 }, 'r', 'r', 'r', { site: s.id, end: 0 }, 'r'];
  return { pts, edges };
}
const rectPts = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const rectHole = (r) => ({ pts: rectPts(r[0], r[1], r[2], r[3]), edges: ['r', 'r', 'r', 'r'] });
const W_COURT = [[70, 32], [100, 32], [140, 76], [140, 88], [120, 88], [70, 38]];
function siteById(id) { return ESC_SITES.find((s) => s.id === id); }

function floorHoles(f) {
  if (f === 0) return { n: [], s: [], w: [], p: [], e: [] };
  const n = VOID_RECTS.filter((r) => r[1] < 50).map(rectHole).concat([siteHole(siteById('S1')), siteHole(siteById('S2'))]);
  const s = VOID_RECTS.filter((r) => r[1] > 50).map(rectHole).concat([siteHole(siteById('S3')), siteHole(siteById('S4'))]);
  return { n, s, w: [siteHole(siteById('W'))], p: [plazaHole()], e: [siteHole(siteById('E'))] };
}

// エレベーター
const EV_SITES = [
  { id: 'EV1', cx: 172, cz: 54, door: '-x', glass: true },
  { id: 'EV2', cx: 208, cz: 54, door: '+x', glass: true },
  { id: 'EV3', cx: 83, cz: 39, door: '+x', glass: false },
  { id: 'EV4', cx: 398, cz: 10, door: '+z', glass: false },
];
const EV_HALF = 1.6, CAB_HALF = 1.3, EV_DOOR_HW = 0.8;
function evRects(ev) {
  const { cx, cz } = ev;
  const cab = [cx - CAB_HALF, cz - CAB_HALF, cx + CAB_HALF, cz + CAB_HALF];
  let door;
  // 出入口は壁の外側まで少しのばして、当たり判定のマスが残らないようにする
  const o = EV_HALF + 0.2;
  if (ev.door === '-x') door = [cx - o, cz - EV_DOOR_HW, cx - CAB_HALF, cz + EV_DOOR_HW];
  else if (ev.door === '+x') door = [cx + CAB_HALF, cz - EV_DOOR_HW, cx + o, cz + EV_DOOR_HW];
  else if (ev.door === '+z') door = [cx - EV_DOOR_HW, cz + CAB_HALF, cx + EV_DOOR_HW, cz + o];
  else door = [cx - EV_DOOR_HW, cz - o, cx + EV_DOOR_HW, cz - CAB_HALF];
  const dir = { '-x': [-1, 0], '+x': [1, 0], '+z': [0, 1], '-z': [0, -1] }[ev.door];
  return { cab, door, dir };
}
const inRect = (x, z, r, pad) => x >= r[0] - (pad || 0) && x <= r[2] + (pad || 0) && z >= r[1] - (pad || 0) && z <= r[3] + (pad || 0);

// 柱・ベンチ
const COLUMNS = [];
for (const x of [80, 130, 150, 230, 250, 270, 290, 355, 370]) { COLUMNS.push([x, 23.5], [x, 28.5]); }
for (const x of [175, 205, 230, 300, 320, 340, 360]) { COLUMNS.push([x, 79.5], [x, 84.5]); }
COLUMNS.push([384, 24], [400, 24], [384, 84], [400, 84]);
const PLAZA_COLS = [];
for (let k = 0; k < 8; k++) { const a = (22.5 + 45 * k) * Math.PI / 180; PLAZA_COLS.push([PLAZA.cx + Math.cos(a) * 16.7, PLAZA.cz + Math.sin(a) * 16.7]); }
const BENCHES = [[88, 26], [140, 26], [240, 26], [280, 26], [362, 26], [190, 82], [248, 82], [310, 82], [350, 82]];

// ---------------------------------------------------------
// 10. 建物を組み立てる（見た目＋当たり判定）
// ---------------------------------------------------------
const scene = new THREE.Scene();
const staticGroup = new THREE.Group();
scene.add(staticGroup);
const SB = new Builder(true);
const RUNGS = [[232, 240], [290, 298], [344, 352]];

function circlePts(cx, cz, r, n) { const o = []; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; o.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } return o; }

function publicShapes(f, mode) {
  const out = [];
  if (mode === 'roof') {
    out.push({ pts: rectPts(70, 20, 380, 32), holes: [rectPts(76, 22.5, 376, 29.5)], zone: Z_NMALL });
    out.push({ pts: rectPts(140, 76, 380, 88), holes: [rectPts(146, 78.5, 376, 85.5)], zone: Z_SMALL });
    out.push({ pts: W_COURT, holes: [], zone: Z_WCOURT });
    out.push({ pts: rectPts(166, 32, 214, 76), holes: [circlePts(PLAZA.cx, PLAZA.cz, 18, 64)], zone: Z_PLAZA });
    for (const r of RUNGS) out.push({ pts: rectPts(r[0], 32, r[1], 76), holes: [], zone: Z_RUNG });
    out.push({ pts: rectPts(380, 20, 404, 88), holes: [rectPts(384, 30, 400, 78)], zone: Z_ECOURT });
    out.push({ pts: rectPts(392, 0, 404, 20), holes: [], zone: Z_EVHALL });
    out.push({ pts: rectPts(380, 88, 404, 108), holes: [], zone: Z_REST });
    return out;
  }
  const H = mode === 'floor' ? floorHoles(f) : floorHoles(1);
  const hp = (k) => H[k].map((h) => h.pts);
  // エレベーターのシャフトの穴（2F・3Fの床と、1F・2Fの天井）
  const evh = (ids) => ((mode === 'floor' && f === 0) ? [] : EV_SITES.filter((e) => ids.includes(e.id)).map((e) => rectPts(e.cx - EV_HALF, e.cz - EV_HALF, e.cx + EV_HALF, e.cz + EV_HALF)));
  out.push({ pts: rectPts(70, 20, 380, 32), holes: hp('n'), zone: Z_NMALL });
  out.push({ pts: rectPts(140, 76, 380, 88), holes: hp('s'), zone: Z_SMALL });
  out.push({ pts: W_COURT, holes: hp('w').concat(evh(['EV3'])), zone: Z_WCOURT });
  out.push({ pts: rectPts(166, 32, 214, 76), holes: hp('p').concat(evh(['EV1', 'EV2'])), zone: Z_PLAZA });
  for (const r of RUNGS) out.push({ pts: rectPts(r[0], 32, r[1], 76), holes: [], zone: Z_RUNG });
  out.push({ pts: rectPts(380, 20, 404, 88), holes: hp('e'), zone: Z_ECOURT });
  out.push({ pts: rectPts(392, 0, 404, 20), holes: evh(['EV4']), zone: Z_EVHALL });
  out.push({ pts: rectPts(380, 88, 404, 108), holes: [], zone: f === 0 ? Z_ENT : Z_REST });
  if (f === 0) {
    out.push({ pts: rectPts(226, 0, 234, 20), holes: [], zone: Z_ENT });
    out.push({ pts: rectPts(256, 88, 264, 108), holes: [], zone: Z_ENT });
    out.push({ pts: rectPts(120, 88, 140, 108), holes: [], zone: Z_ENT });
  }
  return out;
}

// ---- 当たり判定：通路と店内を「歩ける」にする ----
function rasterBase() {
  for (let f = 0; f < FLOORS; f++) {
    for (const sh of publicShapes(f, 'floor')) rasterPoly(f, sh.pts, C_WALK, sh.zone);
    for (const u of units) {
      if (u.f !== f) continue;
      if (u.type === 'shop') rasterRect(f, u.x0 + 0.1, Math.min(u.zf, u.zb), u.x1 - 0.1, Math.max(u.zf, u.zb), C_WALK, u.zone, 'c');
      else rasterRect(f, u.x0, u.z0, u.x1, u.z1, C_WALK, u.zone, 'c');   // 壁はあとから塗るので、入口に隙間が残らないよう全体を塗る
    }
    for (const w of wcs) if (w.f === f) rasterRect(f, w.x0 + 0.1, Math.min(w.zf, w.zb), w.x1 - 0.1, Math.max(w.zf, w.zb), C_WALK, Z_WC, 'c');
  }
}
function rasterVoidsAndSpecial() {
  for (let f = 0; f < FLOORS; f++) {
    if (f >= 1) {
      const H = floorHoles(f);
      for (const k of ['n', 's', 'w', 'p', 'e']) for (const h of H[k]) rasterPoly(f, h.pts, C_VOID, null);
    }
    // エスカレーター（レーン部分）。下の階の床から見て、天井（エスカレーターの裏）が頭より高い所はくぐって歩ける
    for (const s of ESC_SITES) {
      const pts = [escPt(s, 0, -ESC_HW), escPt(s, ESC_LEN, -ESC_HW), escPt(s, ESC_LEN, ESC_HW), escPt(s, 0, ESC_HW)];
      rasterEsc(f, s, pts);
    }
    // エレベーター
    for (const ev of EV_SITES) {
      rasterRect(f, ev.cx - EV_HALF, ev.cz - EV_HALF, ev.cx + EV_HALF, ev.cz + EV_HALF, C_SOLID, null, 'k');
      const r = evRects(ev);
      rasterRect(f, r.cab[0], r.cab[1], r.cab[2], r.cab[3], C_EV, Z_EVHALL, 'c');
      rasterRect(f, r.door[0], r.door[1], r.door[2], r.door[3], C_EV, Z_EVHALL, 'c');
    }
    // 柱
    for (const [x, z] of COLUMNS) rasterRect(f, x - 0.4, z - 0.4, x + 0.4, z + 0.4, C_SOLID, null, 'k');
    for (const [x, z] of PLAZA_COLS) rasterCircle(f, x, z, 0.6, C_SOLID, null);
    // 広場の植え込み
    for (const [x, z] of [[170, 36], [170, 72], [210, 72]]) rasterCircle(f, x, z, 1.7, C_SOLID, null);
    if (f === 0) {
      for (const [x, z] of BENCHES) rasterRect(0, x - 1.5, z - 1.15, x + 1.5, z + 1.15, C_SOLID, null, 'c');
      rasterCircle(0, PLAZA.cx, PLAZA.cz, 6.3, C_SOLID, null);
      rasterRect(0, 188, 43.4, 192, 44.6, C_SOLID, null, 'c');
      rasterRect(0, 188, 63.4, 192, 64.6, C_SOLID, null, 'c');
      // インフォメーション：背面パネルとカーブしたカウンターだけ（中の通路は歩ける）
      rasterRect(0, 203.95, 33.2, 213.05, 33.6, C_SOLID, null, 'c');
      rasterArc(0, INFO.cx, INFO.cz, INFO.R - 0.68, INFO.R + 0.08, INFO.a0 - 1, INFO.a1 + 1);
      rasterRect(0, 213.55, 36.25, 214.45, 36.55, C_SOLID, null, 'k');
      rasterRect(0, 202.55, 36.25, 203.45, 36.55, C_SOLID, null, 'k');
    } else {
      rasterCircle(f, 210, 36, 1.7, C_SOLID, null);
    }
    // 中央ブロックの植え込み
    rasterPoly(f, [[100, 32], [117, 32], [117, 50], [116.36, 50]], C_SOLID, Z_PLANT);
    rasterPoly(f, [[123.64, 58], [140, 58], [140, 76]], C_SOLID, Z_PLANT);
  }
}

// ---- 映画館（3F西）の床の高さ：段々の客席・スロープの通路（それ以外の場所は0） ----
const CIN = {
  f: 2, h: 1.8,
  rooms: [[-13.6, 5], [5, 24], [24, 43], [43, 62]],     // 大きいスクリーン（z の範囲）
  rowX0: 10, rowDX: 2.2, rowN: 13, stepX0: 8.65, backX: 37.25,
  small: [[46.1, 57.9], [58.1, 69.8]],                  // 小さいスクリーン（x の範囲）
  sRowZ0: -6, sRowDZ: 2.1, sRowN: 5, sStepZ0: -7.3, sBackZ: 3.2,
  cx0: 42.2, cx1: 45.9, gateZ: 31, gates: [29.5, 30.85, 32.2],
  baffles: [[-8, true], [-2, false], [14, true], [17.5, false], [47, true], [52, false]],
};
function cinStepBig(x) {
  if (x < CIN.stepX0) return 0;
  const k = Math.floor((x - CIN.stepX0) / CIN.rowDX);
  return k >= CIN.rowN ? CIN.h : (k + 1) * CIN.h / (CIN.rowN + 1);
}
function cinStepSmall(z) {
  if (z < CIN.sStepZ0) return 0;
  const k = Math.floor((z - CIN.sStepZ0) / CIN.sRowDZ);
  return k >= CIN.sRowN ? CIN.h : (k + 1) * CIN.h / (CIN.sRowN + 1);
}
function cinRamp(z) { const t = clamp((Math.abs(z - CIN.gateZ) - 2) / 5, 0, 1); return CIN.h * t * t * (3 - 2 * t); }
// その場所の床が、階の床からどれだけ高いか
function floorOff(f, x, z) {
  if (f !== CIN.f || x > 69.9 || x < 0.2 || z < -13.9 || z > 62.1) return 0;
  if (x < 42.1) return cinStepBig(x);          // 大きいスクリーン
  if (x < 46.0) return cinRamp(z);             // たての通路（ゲートから両側へ上がる）
  if (z < 8.1) return cinStepSmall(z);         // 小さいスクリーン
  if (z < 11.7) return CIN.h;                  // 横の通路
  return 0;                                    // ロビー
}
// 映画館の明るさ：ロビーは明るく、通路は暗め、客席は座席が見えるくらい
function cinLight(x, z) {
  if (x >= 46.0 && z >= 11.7) return [1.25, 1.28];
  if (x >= 42.1 || z < -13.7) return [0.92, 1.02];
  return [1.15, 1.4];
}

// エスカレーターのレーンを塗る。裏側の高さが ESC_CLEAR 以上ある所は、下の階の床のまま（歩ける）
const ESC_CLEAR = 2.05;
function rasterEsc(f, s, pts) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  const i0 = Math.max(0, Math.floor((x0 - GX0) / CELL)), i1 = Math.min(GW - 1, Math.floor((x1 - GX0) / CELL));
  const k0 = Math.max(0, Math.floor((z0 - GZ0) / CELL)), k1 = Math.min(GH - 1, Math.floor((z1 - GZ0) / CELL));
  const g = GRID[f];
  const rise = f < FLOORS - 1 ? LEVEL[f + 1] - LEVEL[f] : 0;
  for (let k = k0; k <= k1; k++) {
    const cz = GZ0 + (k + 0.5) * CELL;
    for (let i = i0; i <= i1; i++) {
      const cx = GX0 + (i + 0.5) * CELL;
      if (!pip(cx, cz, pts)) continue;
      const id = k * GW + i;
      if (rise > 0 && g[id] === C_WALK) {
        const dx = cx - s.sx, dz = cz - s.sz, p = dx * s.ux + dz * s.uz;
        // 裏側の高さ＝ステップの高さ − 1.0m（骨組みの厚さ）
        const top = p <= ESC_FLAT ? 0 : p >= ESC_LEN - ESC_FLAT ? rise : ((p - ESC_FLAT) / (ESC_LEN - 2 * ESC_FLAT)) * rise;
        if (top - 1.0 >= ESC_CLEAR && p < ESC_LEN - 0.05) continue;
      }
      g[id] = C_ESC;
    }
  }
}
// 円弧の帯（カーブしたカウンターなど）を塗る。角度は度
function rasterArc(f, cx, cz, ri, ro, a0, a1) {
  const i0 = Math.max(0, Math.floor((cx - ro - GX0) / CELL)), i1 = Math.min(GW - 1, Math.floor((cx + ro - GX0) / CELL));
  const k0 = Math.max(0, Math.floor((cz - ro - GZ0) / CELL)), k1 = Math.min(GH - 1, Math.floor((cz + ro - GZ0) / CELL));
  for (let k = k0; k <= k1; k++) {
    const z = GZ0 + (k + 0.5) * CELL;
    for (let i = i0; i <= i1; i++) {
      const x = GX0 + (i + 0.5) * CELL;
      const r = Math.hypot(x - cx, z - cz);
      if (r < ri || r > ro) continue;
      let a = Math.atan2(z - cz, x - cx) * 180 / Math.PI;
      if (a < 0) a += 360;
      if (a < a0 || a > a1) continue;
      GRID[f][k * GW + i] = C_SOLID;
    }
  }
}

// ---- 床・天井・天窓 ----
function buildFloorsCeilings() {
  for (let f = 0; f < FLOORS; f++) {
    for (const sh of publicShapes(f, 'floor')) {
      shapeFlat(SB, 'tile', f, sh.pts, sh.holes, LEVEL[f], true, 0xffffff, 1 / 2.4);
      // 吹き抜けのふち：厚みのある白い下がり壁＋下面の間接照明ライン
      if (f >= 1) withTag(sh.zone === Z_PLAZA ? '' : 'K', () => { for (const h of sh.holes) voidBulkhead(f, h, LEVEL[f] - SLAB - 0.42, LEVEL[f] + 0.002); });      // 通路の吹き抜けは、広場パックの範囲でも元の形を残す
    }
    const cs = f < 2 ? publicShapes(f, 'ceil') : publicShapes(2, 'roof');
    for (const sh of cs) shapeFlat(SB, 'ceil', f, sh.pts, sh.holes, ceilY(f), false, 0xffffff, 1 / 2.4);
    // 広場の床の模様・店の前の帯は、テーマの飾り（themeFloors）で作る
  }
  // 天窓（ガラスの上に空が見える）
  for (const sh of publicShapes(2, 'roof')) {
    for (const h of sh.holes) {
      holeWalls(SB, 'lam', 2, h, ceilY(2) - 0.001, ROOF + 0.9, 0xf6f4f0);
      shapeFlat(SB, 'skylight', 2, h, [], ROOF + 0.9, false, 0xffffff, 1 / 36);
    }
  }
  const bar = (x0, z0, x1, z1) => box(SB, 'metal', 2, x0, ROOF + 0.7, z0, x1, ROOF + 0.88, z1, 0xd9dde2, { ao: 1 });
  for (let x = 76; x <= 376; x += 2.4) { bar(x - 0.05, 22.5, x + 0.05, 29.5); }
  bar(76, 25.94, 376, 26.06);
  for (let x = 146; x <= 376; x += 2.4) { bar(x - 0.05, 78.5, x + 0.05, 85.5); }
  bar(146, 81.94, 376, 82.06);
  for (let z = 30; z <= 78; z += 2.4) bar(384, z - 0.05, 400, z + 0.05);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    rod(SB, 'metal', 2, [PLAZA.cx, ROOF + 0.8, PLAZA.cz], [PLAZA.cx + Math.cos(a) * 18, ROOF + 0.8, PLAZA.cz + Math.sin(a) * 18], 0.12, 0.16, 0xd9dde2);
  }
  const rp = circlePts(PLAZA.cx, PLAZA.cz, 9, 32);
  for (let i = 0; i < rp.length; i++) { const a = rp[i], b = rp[(i + 1) % rp.length]; rod(SB, 'metal', 2, [a[0], ROOF + 0.8, a[1]], [b[0], ROOF + 0.8, b[1]], 0.12, 0.16, 0xd9dde2); }
  // 天井のダウンライト（丸い光＋金属のふち）
  for (let f = 0; f < FLOORS; f++) {
    const dl = (x, z) => downlight(SB, f, x, z, ceilY(f), 0.085);
    for (let x = 73; x <= 378; x += 2.4) { dl(x, 21.5); dl(x, 30.5); }
    for (let x = 143; x <= 378; x += 2.4) { dl(x, 77.5); dl(x, 86.5); }
    for (let k = 0; k < 40; k++) { const a = (k / 40) * Math.PI * 2; dl(PLAZA.cx + Math.cos(a) * 20.6, PLAZA.cz + Math.sin(a) * 20.6); }
    for (let k = 0; k < 28; k++) { const a = (k / 28 + 0.5 / 28) * Math.PI * 2; dl(PLAZA.cx + Math.cos(a) * 22.6, PLAZA.cz + Math.sin(a) * 22.6); }
    for (const r of RUNGS) for (let z = 33.5; z <= 75; z += 2.4) { dl(r[0] + 2.2, z); dl(r[1] - 2.2, z); }
    for (let x = 383.5; x <= 401; x += 3.5) for (let z = 21.5; z <= 87; z += 2.6) if (!(x > 383 && x < 401 && z > 29 && z < 79 && f === 2)) dl(x, z);
    for (let z = 21.5; z <= 87; z += 2.6) { dl(381.6, z); dl(402.4, z); }
    dl(398, 3); dl(398, 17); dl(386, 98); dl(398, 98); dl(392, 10); dl(392, 98);
    for (let i = 0; i < 10; i++) { const t = i / 9; dl(80 + t * 45, 36 + t * 44); dl(92 + t * 34, 33 + t * 40); }
    if (f === 0) { dl(230, 6); dl(230, 10); dl(230, 14); dl(260, 94); dl(260, 98); dl(260, 102); dl(130, 94); dl(130, 98); dl(130, 102); }
  }
}
// 吹き抜けの下がり壁（厚み0.14m）と、その下面の光るライン
function voidBulkhead(f, pts, y0, y1) {
  const wb = SB.b('lam', f, pts[0][0]), lb = SB.b('basic', f, pts[0][0]);
  const T = 0.14, cw = lc(0xf7f5f1), cb = mulC(0xf7f5f1, 0.9);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    if (L < 1e-4) continue;
    let nx = dz / L, nz = -dx / L;
    if (!pip((a[0] + b[0]) / 2 + nx * 0.05, (a[1] + b[1]) / 2 + nz * 0.05, pts)) { nx = -nx; nz = -nz; }
    const A2 = [a[0] - nx * T, a[1] - nz * T], B2 = [b[0] - nx * T, b[1] - nz * T];
    face(wb, [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [nx, 0, nz], [cb, cb, cw, cw], [[0, 0], [L, 0], [L, 1], [0, 1]]);
    face(wb, [[A2[0], y0, A2[1]], [B2[0], y0, B2[1]], [B2[0], y1 - SLAB, B2[1]], [A2[0], y1 - SLAB, A2[1]]], [-nx, 0, -nz], cb);
    face(wb, [[a[0], y0, a[1]], [b[0], y0, b[1]], [B2[0], y0, B2[1]], [A2[0], y0, A2[1]]], [0, -1, 0], cb);
    const m0 = -0.045, m1 = -0.095;
    face(lb, [[a[0] + nx * m0, y0 - 0.003, a[1] + nz * m0], [b[0] + nx * m0, y0 - 0.003, b[1] + nz * m0], [b[0] + nx * m1, y0 - 0.003, b[1] + nz * m1], [a[0] + nx * m1, y0 - 0.003, a[1] + nz * m1]], [0, -1, 0], 0xfff0d8);
  }
}
// 丸いダウンライト
function downlight(B, f, x, z, y, r) {
  disc(B, 'basic', f, x, z, r, y - 0.012, 10, 0xfff3df, false);
  annulus(B, 'chrome', f, x, z, r, r + 0.035, y - 0.008, 10, 0xe9edf2, false);
}

// ---- 手すり（枠のないガラス＋ステンレスの丸い手すり） ----
function railSeg(f, x0, z0, x1, z1) {
  const y = LEVEL[f];
  const L = Math.hypot(x1 - x0, z1 - z0);
  if (L < 0.05) return;
  const nx = -(z1 - z0) / L, nz = (x1 - x0) / L;
  face(SB.b('glass', f, (x0 + x1) / 2), [[x0, y + 0.08, z0], [x1, y + 0.08, z1], [x1, y + 1.0, z1], [x0, y + 1.0, z0]], [nx, 0, nz], 0xffffff);
  rod(SB, 'chrome', f, [x0, y + 1.045, z0], [x1, y + 1.045, z1], 0.055, 0.05, 0xeef1f4);
  rod(SB, 'metal', f, [x0, y + 1.005, z0], [x1, y + 1.005, z1], 0.024, 0.03, 0xc9cfd6);
  rod(SB, 'metal', f, [x0, y + 0.04, z0], [x1, y + 0.04, z1], 0.09, 0.08, 0xb7bec6);
  const n = Math.max(1, Math.round(L / 1.25));
  for (let i = 0; i <= n; i++) {
    const t = i / n, px = lerp(x0, x1, t), pz = lerp(z0, z1, t);
    box(SB, 'chrome', f, px - 0.016, y + 0.07, pz - 0.016, px + 0.016, y + 1.03, pz + 0.016, 0xdfe4ea, { ao: 1, skip: 'b' });
  }
}
function buildRailings() {
  for (const f of [1, 2]) {
    const H = floorHoles(f);
    for (const k of ['n', 's', 'w', 'p', 'e']) {
      for (const h of H[k]) {
        for (let i = 0; i < h.pts.length; i++) {
          const t = h.edges[i];
          const a = h.pts[i], b = h.pts[(i + 1) % h.pts.length];
          if (t === 'r' || (t && t.site && !escEndOpen(f, t.end))) withTag(k === 'p' ? '' : 'K', () => railSeg(f, a[0], a[1], b[0], b[1]));
        }
      }
    }
  }
}

// ---- 観葉植物（葉の板を何枚も重ねて立体的に見せる） ----
// quad: 0=フィカス 1=パキラ 2=細長い葉 3=低い植え込み
function leafCard(B, f, px, py, pz, w, h, yaw, tilt, quad, col, ncx, ncy, ncz) {
  const ax = Math.cos(yaw), az = Math.sin(yaw);
  const ux = -az * Math.sin(tilt), uy = Math.cos(tilt), uz = ax * Math.sin(tilt);
  const hw = w / 2, hh = h / 2;
  const P = [[px - ax * hw - ux * hh, py - uy * hh, pz - az * hw - uz * hh], [px + ax * hw - ux * hh, py - uy * hh, pz + az * hw - uz * hh], [px + ax * hw + ux * hh, py + uy * hh, pz + az * hw + uz * hh], [px - ax * hw + ux * hh, py + uy * hh, pz - az * hw + uz * hh]];
  let nx = px - ncx, ny = py - ncy + 0.4, nz = pz - ncz; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  const u0 = (quad % 2) * 0.5, v0 = quad < 2 ? 0.5 : 0;
  face(B.b('leaf', f, px), P, [nx, ny, nz], col, [[u0 + 0.004, v0 + 0.004], [u0 + 0.496, v0 + 0.004], [u0 + 0.496, v0 + 0.496], [u0 + 0.004, v0 + 0.496]]);
}
function foliageBall(B, f, cx, cy, cz, r, quad, n, R, tint) {
  for (let i = 0; i < n; i++) {
    const u = R.f(-0.75, 1), th = R.f(0, Math.PI * 2), rr = r * R.f(0.3, 0.8), sq = Math.sqrt(1 - u * u);
    const px = cx + sq * Math.cos(th) * rr, py = cy + u * rr * 0.85, pz = cz + sq * Math.sin(th) * rr;
    const w = r * R.f(0.95, 1.35), k = R.f(0.82, 1.08);
    leafCard(B, f, px, py, pz, w, w, R.f(0, Math.PI), R.f(-0.7, 0.7), quad, mulC(tint || 0xffffff, k), cx, cy - r * 0.2, cz);
  }
}
function plant(B, f, x, y, z, s, kind) {
  const R = makeRng(Math.floor(x * 131 + z * 71 + y * 17));
  kind = kind === undefined ? R.i(0, 2) : kind;
  if (kind === 2) { // 細長い葉（サンスベリア風）
    for (let i = 0; i < 7; i++) { const a = R.f(0, Math.PI); leafCard(B, f, x + R.f(-0.08, 0.08) * s, y + 0.42 * s, z + R.f(-0.08, 0.08) * s, 0.42 * s, 0.85 * s, a, R.f(-0.15, 0.15), 2, mulC(0xffffff, R.f(0.85, 1.05)), x, y, z); }
    return;
  }
  if (kind === 3) { foliageBall(B, f, x, y + 0.22 * s, z, 0.42 * s, 3, 9, R); return; }
  cylinder(B, 'lam', f, x, z, 0.025 * s, y, y + 0.45 * s, 5, 0x6b4f36, false);
  foliageBall(B, f, x, y + 0.62 * s, z, 0.45 * s, kind === 1 ? 1 : 0, 12, R);
}
function tree(B, f, x, y, z, h) {
  const R = makeRng(Math.floor(x * 97 + z * 53 + y * 13));
  cylinder(B, 'lam', f, x, z, 0.07, y, y + h * 0.62, 8, 0x6e5440, false);
  for (let k = 0; k < 3; k++) { const a = R.f(0, Math.PI * 2); rod(B, 'lam', f, [x, y + h * (0.4 + k * 0.12), z], [x + Math.cos(a) * h * 0.18, y + h * (0.55 + k * 0.1), z + Math.sin(a) * h * 0.18], 0.04, 0.04, 0x6e5440); }
  foliageBall(B, f, x, y + h * 0.72, z, h * 0.27, 0, 26, R);
  foliageBall(B, f, x + h * 0.1, y + h * 0.9, z - h * 0.05, h * 0.2, 0, 16, R);
  foliageBall(B, f, x - h * 0.12, y + h * 0.62, z + h * 0.08, h * 0.18, 0, 12, R);
}
// 丸い植え込み（白い石のプランター＋木＋下草）
function roundPlanter(f, x, z, r, treeH) {
  const y = LEVEL[f];
  ringWall(SB, 'stone', f, x, z, r, y, y + 0.58, 32, 0xece7de, false, 0xf4f0e8);
  annulus(SB, 'stone', f, x, z, r - 0.14, r + 0.03, y + 0.6, 32, 0xf1ede6, true);
  ringWall(SB, 'stone', f, x, z, r + 0.03, y + 0.54, y + 0.6, 32, 0xf1ede6);
  ringWall(SB, 'lam', f, x, z, r - 0.14, y + 0.48, y + 0.6, 32, 0xd6d0c6, true);
  disc(SB, 'lam', f, x, z, r - 0.14, y + 0.5, 32, 0x3b2e24, true);
  if (treeH) tree(SB, f, x, y + 0.5, z, treeH);
  const n = Math.round(r * 5);
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + 0.3; plant(SB, f, x + Math.cos(a) * (r - 0.45), y + 0.5, z + Math.sin(a) * (r - 0.45), 1.0, 3); }
}
// 木のベンチ（すのこ状の座面＋金属の脚）。x方向に長い
function slatBench(f, x0, x1, z0, z1) {
  const y = LEVEL[f], n = 5, d = (z1 - z0) / n;
  for (let i = 0; i < n; i++) box(SB, 'wood', f, x0, y + 0.41, z0 + i * d + 0.012, x1, y + 0.45, z0 + (i + 1) * d - 0.012, 0xc89a6c, { uvs: 1 / 2.4, ao: 0.9 });
  // 脚：アーチ形にくり抜いた鋳物のフレーム（断面を押し出して作る）＋床の留め具
  const zm = (z0 + z1) / 2;
  for (const lx of [x0 + 0.25, x1 - 0.25]) {
    extrudeW(SB, 'metal', f, 'x', lx - 0.028, lx + 0.028, [[z0 + 0.04, y], [z0 + 0.11, y], [zm - 0.06, y + 0.28], [zm + 0.06, y + 0.28], [z1 - 0.11, y], [z1 - 0.04, y], [z1 - 0.015, y + 0.36], [z1 - 0.05, y + 0.41], [z0 + 0.05, y + 0.41], [z0 + 0.015, y + 0.36]], 0x3c3f44, { smooth: true, smoothDeg: 35 });
    for (const zz of [z0 + 0.075, z1 - 0.075]) rbox(SB, 'metal', f, lx - 0.045, y, zz - 0.04, lx + 0.045, y + 0.016, zz + 0.04, 0x2b2d31, { r: 0.012, seg: 1, ao: 1 });
  }
  // 座面のふちは丸く（両端のこぐち）
  for (const ex of [x0, x1]) rbox(SB, 'wood', f, ex - 0.01, y + 0.405, z0 + 0.01, ex + 0.01, y + 0.455, z1 - 0.01, 0xb4885c, { r: 0.008, seg: 1, ao: 0.9 });
}

// ---- 柱・ベンチ・植え込み・噴水・インフォメーション ----
function buildFixturesPublic() {
  // 柱（白い丸柱＋ステンレスの足元）
  for (const [x, z] of COLUMNS.concat(PLAZA_COLS)) {
    ringWall(SB, 'lam', 0, x, z, 0.42, 0, ROOF, 24, 0xf4f2ee);
    for (let f = 0; f < FLOORS; f++) {
      const hasFloor = [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].some(([dx, dz]) => cellCode(f, x + dx, z + dz) === C_WALK);
      if (!hasFloor) continue;
      ringWall(SB, 'chrome', f, x, z, 0.445, LEVEL[f], LEVEL[f] + 0.11, 24, 0xe3e7ec);
      annulus(SB, 'chrome', f, x, z, 0.42, 0.445, LEVEL[f] + 0.11, 24, 0xe3e7ec, true);
    }
  }
  // 1Fのベンチ（真ん中に植え込み、両側に座面）
  for (const [x, z] of BENCHES) {
    box(SB, 'stone', 0, x - 1.5, 0, z - 0.45, x + 1.5, 0.5, z + 0.45, 0xeeeae2, { ao: 0.8 });
    box(SB, 'lam', 0, x - 1.38, 0.38, z - 0.33, x + 1.38, 0.47, z + 0.33, 0x3b2e24, { ao: 1, skip: 'b' });
    plant(SB, 0, x - 0.9, 0.47, z, 1.1, 2); plant(SB, 0, x, 0.47, z, 1.15, 0); plant(SB, 0, x + 0.9, 0.47, z + 0.05, 1.0, 1);
    for (let i = 0; i < 6; i++) plant(SB, 0, x - 1.15 + i * 0.46, 0.47, z + (i % 2 ? 0.2 : -0.2), 0.75, 3);
    slatBench(0, x - 1.45, x + 1.45, z + 0.5, z + 1.12);
    slatBench(0, x - 1.45, x + 1.45, z - 1.12, z - 0.5);
  }
  // 広場の植え込み（全階）
  for (let f = 0; f < FLOORS; f++) {
    for (const [x, z] of (f === 0 ? [[170, 36], [170, 72], [210, 72]] : [[170, 36], [170, 72], [210, 72], [210, 36]])) roundPlanter(f, x, z, 1.6, 3.4);
  }
  buildFountain();
  // 噴水の両側のベンチ
  for (const bz of [44, 64]) slatBench(0, 188, 192, bz - 0.6, bz + 0.6);
  buildInfoCounter();
  // 吹き抜けの垂れ幕（3Fの天井から）
  let bi = 0;
  const banner = (x, zc, hw) => withMall(() => {
    const sg = signUV(BANNER_SIGNS[bi++ % BANNER_SIGNS.length]);
    const y = ceilY(2) - 1.45, w = hw * 2 - 0.4, h = w / 4;
    signQuad(SB, sg, 2, x + 0.012, y, zc, 1, 0, w, h);
    signQuad(SB, sg, 2, x - 0.012, y, zc, -1, 0, w, h);
    box(SB, 'metal', 2, x - 0.03, y + h / 2, zc - w / 2, x + 0.03, y + h / 2 + 0.06, zc + w / 2, 0x6f757d, { ao: 1 });
    box(SB, 'metal', 2, x - 0.03, y - h / 2 - 0.06, zc - w / 2, x + 0.03, y - h / 2, zc + w / 2, 0x6f757d, { ao: 1 });
    for (const s of [-1, 1]) box(SB, 'metal', 2, x - 0.006, y + h / 2, zc + s * (w / 2 - 0.2) - 0.006, x + 0.006, ceilY(2), zc + s * (w / 2 - 0.2) + 0.006, 0x55585e, { ao: 1 });
  });
  for (const x of [88, 140, 160, 236, 262, 284, 362]) banner(x, 26, 2.5);
  for (const x of [222, 236, 300, 326, 352]) banner(x, 82, 2.5);
  // 中央ブロックの植え込み（各階）
  for (let f = 0; f < FLOORS; f++) {
    const y = LEVEL[f], yb = f === 0 ? 0 : y - SLAB;
    const tri1 = [[100, 32], [117, 32], [117, 50], [116.36, 50]];
    const tri2 = [[123.64, 58], [140, 58], [140, 76]];
    for (const t of [tri1, tri2]) {
      shapeFlat(SB, 'lam', f, t, [], y + 0.55, true, 0x3b2e24, 1);
      shapeFlat(SB, 'lam', f, t, [], yb, false, 0xf5f4f1, 1);
      for (let i = 0; i < t.length; i++) {
        const a = t[i], b = t[(i + 1) % t.length];
        const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
        if (L < 0.01) continue;
        let nx = dz / L, nz = -dx / L;
        if (pip((a[0] + b[0]) / 2 + nx * 0.05, (a[1] + b[1]) / 2 + nz * 0.05, t)) { nx = -nx; nz = -nz; }
        face(SB.b('stone', f, a[0]), [[a[0] + nx * 0.004, yb, a[1] + nz * 0.004], [b[0] + nx * 0.004, yb, b[1] + nz * 0.004], [b[0] + nx * 0.004, y + 0.6, b[1] + nz * 0.004], [a[0] + nx * 0.004, y + 0.6, a[1] + nz * 0.004]], [nx, 0, nz], [mulC(0xece7de, 0.88), mulC(0xece7de, 0.88), lc(0xf4f0e8), lc(0xf4f0e8)], [[0, yb], [L, yb], [L, y + 0.6], [0, y + 0.6]]);
      }
    }
    const R = makeRng(900 + f);
    for (let i = 0; i < 46; i++) {
      const t = i < 23 ? tri1 : tri2;
      let px, pz, tries = 0;
      do { px = R.f(100, 140); pz = R.f(32, 76); tries++; } while (!pip(px, pz, t) && tries < 60);
      if (tries < 60) plant(SB, f, px, y + 0.55, pz, R.f(0.9, 1.3), R.pick([0, 1, 2, 3, 3]));
    }
    tree(SB, f, 112, y + 0.55, 35, 3.2);
    tree(SB, f, 136, y + 0.55, 63, 3.2);
  }
}

// ---- 噴水（黒みかげ石の水盤・水面・ステンレスの球・アーチ状の噴水） ----
const FOUNTAIN = { RO: 6.2, RI: 5.68, HW: 0.46, WY: 0.33, jetR: 5.05, landR: 2.35 };
function buildFountain() {
  const { cx, cz } = PLAZA, f = 0, F = FOUNTAIN;
  ringWall(SB, 'stone', f, cx, cz, F.RO, 0, F.HW - 0.05, 72, 0x3f434a, false, 0x4a4e55);
  annulus(SB, 'stone', f, cx, cz, F.RI, F.RO + 0.07, F.HW, 72, 0x33363c, true, 0.5);
  ringWall(SB, 'stone', f, cx, cz, F.RO + 0.07, F.HW - 0.07, F.HW, 72, 0x33363c);
  annulus(SB, 'stone', f, cx, cz, F.RO, F.RO + 0.07, F.HW - 0.07, 72, 0x33363c, false);
  ringWall(SB, 'stone', f, cx, cz, F.RI, 0.02, F.HW, 72, 0x2f3238, true);
  ringWall(SB, 'lam', f, cx, cz, F.RO + 0.02, 0, 0.06, 72, 0x2a2c30);
  // 底（青いモザイク）と水中ライト
  disc(SB, 'stile', f, cx, cz, F.RI, 0.025, 72, 0x4f7f92, true, 1 / 1.2);
  for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU; disc(SB, 'basic', f, cx + Math.cos(a) * 4.4, cz + Math.sin(a) * 4.4, 0.13, 0.03, 12, 0xcfeeff, true); }
  // 水面
  withMall(() => withTag('K', () => disc(SB, 'water', f, cx, cz, F.RI, F.WY, 72, 0xffffff, true, 1 / 3)));
  // 中央の台座（2段）
  ringWall(SB, 'stone', f, cx, cz, 1.95, 0.02, 0.62, 48, 0xe6dfd2);
  annulus(SB, 'stone', f, cx, cz, 1.25, 1.95, 0.62, 48, 0xefe9de, true, 0.5);
  ringWall(SB, 'stone', f, cx, cz, 1.25, 0.62, 0.98, 40, 0xe6dfd2);
  disc(SB, 'stone', f, cx, cz, 1.25, 0.98, 40, 0xefe9de, true, 0.5);
  ringWall(SB, 'chrome', f, cx, cz, 1.97, 0.55, 0.62, 48, 0xd8dde3);
  // まんなかのシンボル（木・ステンレスの球・ツリー）はテーマの飾り（plazaGreen / plazaXmas）で作る
  // 噴き出し口
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * TAU, nx = cx + Math.cos(a) * F.jetR, nz = cz + Math.sin(a) * F.jetR;
    ringWall(SB, 'chrome', f, nx, nz, 0.05, F.WY - 0.05, F.WY + 0.05, 8, 0xdfe4ea);
    disc(SB, 'chrome', f, nx, nz, 0.05, F.WY + 0.05, 8, 0x9aa1a8, true);
  }
  for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + 0.2; disc(SB, 'chrome', f, cx + Math.cos(a) * 1.58, cz + Math.sin(a) * 1.58, 0.045, 0.625, 8, 0x9aa1a8, true); }
  // 水の筋（アーチ16本・縦8本）。しぶきの粒と重ねると水が流れて見える
  const vy = 3.75, T = 2 * vy / 9.8, vh = (F.jetR - F.landR) / T;
  withMall(() => withTag('K', () => {
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * TAU, ux = -Math.cos(a), uz = -Math.sin(a);
    waterTube(f, (t) => [cx + Math.cos(a) * F.jetR + ux * vh * t, F.WY + 0.05 + vy * t - 4.9 * t * t, cz + Math.sin(a) * F.jetR + uz * vh * t], T, 14, 0.018, 0.03);
  }
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU + 0.2, vv = 4.85, vo = 0.31;
    waterTube(f, (t) => [cx + Math.cos(a) * (1.58 + vo * t), 0.64 + vv * t - 4.9 * t * t, cz + Math.sin(a) * (1.58 + vo * t)], vv / 9.8 * 1.75, 12, 0.02, 0.034);
  }
  }));
}
// 放物線にそった細い管（半透明の水）
function waterTube(f, fn, T, n, r0, r1) {
  const bt = SB.b('jet', f, PLAZA.cx), seg = 6, base = bt.vc, c = [1, 1, 1];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * T, p = fn(t), q = fn(Math.min(T, t + T / n * 0.5)), pr = fn(Math.max(0, t - T / n * 0.5));
    let tx = q[0] - pr[0], ty = q[1] - pr[1], tz = q[2] - pr[2]; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    let ax = -tz, az = tx; const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
    const bx = ty * az, by = tz * ax - tx * az, bz = -ty * ax;
    const r = lerp(r0, r1, i / n);
    for (let j = 0; j <= seg; j++) {
      const w = (j / seg) * TAU, cw = Math.cos(w), sw = Math.sin(w);
      const nx = ax * cw + bx * sw, ny = by * sw, nz = az * cw + bz * sw;
      bt.vert(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz, j / seg, i / n, c);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const a = base + i * (seg + 1) + j, b = a + seg + 1; bt.tri(a, b, a + 1); bt.tri(a + 1, b, b + 1); }
}

// ---- インフォメーション（カーブしたカウンター・背面の木のパネル・案内係・フロアガイド） ----
const INFO = { cx: 208.5, cz: 30.6, R: 5.55, a0: 52, a1: 128, zb: 33.55 };
function buildInfoCounter() {
  const f = 0, I = INFO;
  // 背面パネル（木目）
  const X0 = 204.1, X1 = 212.9;
  box(SB, 'wood', f, X0, 0, I.zb - 0.3, X1, 3.05, I.zb, 0xd2a77c, { uvs: 1 / 2.4, ao: 0.92 });
  box(SB, 'lam', f, X0 - 0.15, 0, I.zb - 0.32, X0, 3.05, I.zb + 0.02, 0xf3f0ea, { ao: 0.9 });
  box(SB, 'lam', f, X1, 0, I.zb - 0.32, X1 + 0.15, 3.05, I.zb + 0.02, 0xf3f0ea, { ao: 0.9 });
  box(SB, 'lam', f, X0 - 0.15, 3.05, I.zb - 0.32, X1 + 0.15, 3.2, I.zb + 0.02, 0xf3f0ea, { ao: 1 });
  face(SB.b('basic', f, 208.5), [[X0, 3.04, I.zb + 0.005], [X1, 3.04, I.zb + 0.005], [X1, 3.0, I.zb + 0.005], [X0, 3.0, I.zb + 0.005]], [0, 0, 1], 0xfff0d8);
  const sg = signUV(MISC_SIGN.infoBig);
  signQuad(SB, sg, f, 209.3, 2.3, I.zb + 0.012, 0, 1, 5.2, 0.65);
  // iマーク
  const ib = SB.b('glow', f, 205.6);
  for (let i = 0; i < 24; i++) {
    const a0 = (i / 24) * TAU, a1 = ((i + 1) / 24) * TAU, r = 0.42, cy = 2.3, cxx = 205.6, zz = I.zb + 0.014;
    triN(ib, [[cxx, cy, zz], [cxx + Math.cos(a0) * r, cy + Math.sin(a0) * r, zz], [cxx + Math.cos(a1) * r, cy + Math.sin(a1) * r, zz]], [0, 0, 1], 0x1d6fd8);
  }
  face(SB.b('basic', f, 205.6), [[205.55, 2.0, I.zb + 0.02], [205.65, 2.0, I.zb + 0.02], [205.65, 2.42, I.zb + 0.02], [205.55, 2.42, I.zb + 0.02]], [0, 0, 1], 0xffffff);
  face(SB.b('basic', f, 205.6), [[205.55, 2.5, I.zb + 0.02], [205.65, 2.5, I.zb + 0.02], [205.65, 2.6, I.zb + 0.02], [205.55, 2.6, I.zb + 0.02]], [0, 0, 1], 0xffffff);
  // カーブしたカウンター（白い石＋木の天板＋足元の光）
  const n = 18, Ro = I.R, Ri = I.R - 0.62;
  const P = (r, a, y) => [I.cx + Math.cos(a) * r, y, I.cz + Math.sin(a) * r];
  for (let i = 0; i < n; i++) {
    const a0 = (I.a0 + (I.a1 - I.a0) * i / n) * Math.PI / 180, a1 = (I.a0 + (I.a1 - I.a0) * (i + 1) / n) * Math.PI / 180, am = (a0 + a1) / 2;
    const on = [Math.cos(am), 0, Math.sin(am)], inn = [-on[0], 0, -on[2]];
    face(SB.b('stone', f, I.cx), [P(Ro, a0, 0.14), P(Ro, a1, 0.14), P(Ro, a1, 1.0), P(Ro, a0, 1.0)], on, [mulC(0xf4f1ec, 0.9), mulC(0xf4f1ec, 0.9), lc(0xf7f5f1), lc(0xf7f5f1)], [[i * 0.6, 0], [(i + 1) * 0.6, 0], [(i + 1) * 0.6, 1], [i * 0.6, 1]]);
    face(SB.b('lam', f, I.cx), [P(Ro - 0.09, a0, 0), P(Ro - 0.09, a1, 0), P(Ro - 0.09, a1, 0.14), P(Ro - 0.09, a0, 0.14)], on, 0x2a2b2e);
    face(SB.b('basic', f, I.cx), [P(Ro - 0.02, a0, 0.13), P(Ro - 0.02, a1, 0.13), P(Ro - 0.09, a1, 0.13), P(Ro - 0.09, a0, 0.13)], [0, -1, 0], 0xfff0d8);
    face(SB.b('lam', f, I.cx), [P(Ri, a0, 0), P(Ri, a1, 0), P(Ri, a1, 1.0), P(Ri, a0, 1.0)], inn, 0xe9e5de);
    face(SB.b('wood', f, I.cx), [P(Ri - 0.04, a0, 1.06), P(Ri - 0.04, a1, 1.06), P(Ro + 0.04, a1, 1.06), P(Ro + 0.04, a0, 1.06)], [0, 1, 0], 0xb98a5e, [[i * 0.25, 0], [(i + 1) * 0.25, 0], [(i + 1) * 0.25, 0.3], [i * 0.25, 0.3]]);
    face(SB.b('wood', f, I.cx), [P(Ro + 0.04, a0, 1.0), P(Ro + 0.04, a1, 1.0), P(Ro + 0.04, a1, 1.06), P(Ro + 0.04, a0, 1.06)], on, 0xa77a50);
    face(SB.b('lam', f, I.cx), [P(Ri - 0.04, a0, 1.0), P(Ri - 0.04, a1, 1.0), P(Ro + 0.04, a1, 1.0), P(Ro + 0.04, a0, 1.0)], [0, -1, 0], 0x8a8f96);
  }
  for (const a of [I.a0, I.a1]) {
    const ar = a * Math.PI / 180, tn = [-Math.sin(ar) * (a === I.a0 ? -1 : 1), 0, Math.cos(ar) * (a === I.a0 ? -1 : 1)];
    face(SB.b('stone', f, I.cx), [P(Ri, ar, 0), P(Ro, ar, 0), P(Ro, ar, 1.0), P(Ri, ar, 1.0)], tn, 0xf1eee8);
  }
  // カウンターの上：モニターとパンフレット
  for (const a of [74, 106]) {
    const ar = a * Math.PI / 180, p = P(Ri + 0.2, ar, 1.06);
    box(SB, 'plastic', f, p[0] - 0.24, 1.06, p[2] - 0.03, p[0] + 0.24, 1.38, p[2] + 0.01, 0x1d1f23, { ao: 1 });
    box(SB, 'metal', f, p[0] - 0.03, 1.06, p[2] - 0.08, p[0] + 0.03, 1.2, p[2] - 0.03, 0x55595f, { ao: 1 });
  }
  { const p = P(Ro - 0.25, 62 * Math.PI / 180, 1.06); box(SB, 'glass', f, p[0] - 0.22, 1.06, p[2] - 0.08, p[0] + 0.22, 1.36, p[2] + 0.08, 0xffffff, { skip: 'b' }); prodWall(SB, f, p[0] - 0.2, p[2] + 0.085, p[0] + 0.2, p[2] + 0.085, 1.08, 1.34, 0, 1, 1, 0xffffff); }
  // 案内係（2人）
  // 案内係の人形は置かない（店員はなし。staffFigure は残してある）
  // 天井から下がる「i」の看板
  const hy = 4.1;
  box(SB, 'lam', f, 207.85, hy - 0.32, 35.2, 209.15, hy + 0.32, 35.6, 0x1d4f9c, { ao: 1 });
  signQuad(SB, signUV(MISC_SIGN.info), f, 208.5, hy, 35.62, 0, 1, 1.24, 0.31);
  signQuad(SB, signUV(MISC_SIGN.info), f, 208.5, hy, 35.18, 0, -1, 1.24, 0.31);
  for (const sx of [208.0, 209.0]) box(SB, 'metal', f, sx - 0.005, hy + 0.32, 35.395, sx + 0.005, ceilY(0), 35.405, 0x55585e, { ao: 1 });
  // フロアガイド（デジタルサイネージ）
  for (const [gx, gz] of [[214.0, 36.4], [203.0, 36.4]]) {
    box(SB, 'metal', f, gx - 0.42, 0, gz - 0.12, gx + 0.42, 0.08, gz + 0.12, 0x2b2d31, { ao: 1 });
    box(SB, 'plastic', f, gx - 0.38, 0.08, gz - 0.07, gx + 0.38, 2.0, gz + 0.07, 0x23252a, { ao: 0.95 });
    face(SB.b('guide', f, gx), [[gx - 0.33, 0.62, gz + 0.072], [gx + 0.33, 0.62, gz + 0.072], [gx + 0.33, 1.82, gz + 0.072], [gx - 0.33, 1.82, gz + 0.072]], [0, 0, 1], 0xffffff, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    signQuad(SB, signUV(MISC_SIGN.guide), f, gx, 1.92, gz + 0.073, 0, 1, 0.66, 0.15);
  }
}
// 立っている人（制服）
function staffFigure(f, x, z) {
  const y = LEVEL[f];
  box(SB, 'fabric', f, x - 0.16, y, z - 0.09, x - 0.02, y + 0.78, z + 0.07, 0x1f2a44);
  box(SB, 'fabric', f, x + 0.02, y, z - 0.09, x + 0.16, y + 0.78, z + 0.07, 0x1f2a44);
  box(SB, 'fabric', f, x - 0.2, y + 0.78, z - 0.11, x + 0.2, y + 1.36, z + 0.1, 0x1f2a44, { ao: 0.9 });
  box(SB, 'fabric', f, x - 0.27, y + 0.86, z - 0.07, x - 0.2, y + 1.33, z + 0.06, 0x1f2a44);
  box(SB, 'fabric', f, x + 0.2, y + 0.86, z - 0.07, x + 0.27, y + 1.33, z + 0.06, 0x1f2a44);
  box(SB, 'fabric', f, x - 0.07, y + 1.22, z + 0.095, x + 0.07, y + 1.36, z + 0.11, 0xf4f4f4);
  box(SB, 'fabric', f, x - 0.09, y + 1.3, z + 0.1, x + 0.09, y + 1.36, z + 0.12, 0xc0392b);
  cylinder(SB, 'lam', f, x, z, 0.05, y + 1.36, y + 1.44, 8, 0xe9c4a0, false);
  sphere(SB, 'lam', f, x, y + 1.55, z, 0.105, 0xeec9a6, 14, 10, 0.125);
  sphere(SB, 'lam', f, x, y + 1.6, z - 0.015, 0.112, 0x241a14, 14, 10, 0.1);
  sphere(SB, 'lam', f, x, y + 1.6, z - 0.09, 0.06, 0x241a14, 10, 8);
}

// ---- 看板の板 ----
function signQuad(B, sg, f, cx, cy, cz, nx, nz, w, h) {
  const Rx = nz, Rz = -nx;
  const L = [cx - Rx * w / 2, cz - Rz * w / 2], Rr = [cx + Rx * w / 2, cz + Rz * w / 2];
  const [u0, v0, u1, v1] = sg.uv;
  face(B.b(sg.mat, f, cx), [[L[0], cy - h / 2, L[1]], [Rr[0], cy - h / 2, Rr[1]], [Rr[0], cy + h / 2, Rr[1]], [L[0], cy + h / 2, L[1]]], [nx, 0, nz], 0xffffff, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
}
// 壁に貼る商品の板（横に並べて繰り返す）
function prodWall(B, f, x0, z0, x1, z1, y0, y1, nx, nz, reg, tint, mat) {
  const L = Math.hypot(x1 - x0, z1 - z0);
  if (L < 0.2) return;
  const n = Math.max(1, Math.round(L / PROD_TILE[reg]));
  const [u0, v0, u1, v1] = prodUV(reg);
  const Rx = nz, Rz = -nx;
  // 見る人から見て左→右になるよう並べる
  let ax = x0, az = z0, bx = x1, bz = z1;
  if ((bx - ax) * Rx + (bz - az) * Rz < 0) { [ax, bx] = [bx, ax]; [az, bz] = [bz, az]; }
  const bt = B.b(mat || (reg === 3 ? 'prodC' : 'prod'), f, (x0 + x1) / 2);
  const c = toLin(tint === undefined ? 0xffffff : tint);
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const p0 = [lerp(ax, bx, t0), lerp(az, bz, t0)], p1 = [lerp(ax, bx, t1), lerp(az, bz, t1)];
    face(bt, [[p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]]], [nx, 0, nz], c, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }
}
function prodTop(B, f, x0, z0, x1, z1, y, reg, tint) {
  const [u0, v0, u1, v1] = prodUV(reg);
  const lx = x1 - x0, lz = z1 - z0;
  const along = lx >= lz;
  const n = Math.max(1, Math.round((along ? lx : lz) / PROD_TILE[reg]));
  const bt = B.b('prod', f, (x0 + x1) / 2);
  const c = toLin(tint === undefined ? 0xffffff : tint);
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    let P;
    if (along) P = [[lerp(x0, x1, t0), y, z1], [lerp(x0, x1, t1), y, z1], [lerp(x0, x1, t1), y, z0], [lerp(x0, x1, t0), y, z0]];
    else P = [[x0, y, lerp(z0, z1, t0)], [x0, y, lerp(z0, z1, t1)], [x1, y, lerp(z0, z1, t1)], [x1, y, lerp(z0, z1, t0)]];
    face(bt, P, [0, 1, 0], c, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }
}
function screenQuad(B, f, x0, z0, x1, z1, y0, y1, nx, nz, reg) {
  const [u0, v0, u1, v1] = screenUV(reg);
  const Rx = nz, Rz = -nx;
  let ax = x0, az = z0, bx = x1, bz = z1;
  if ((bx - ax) * Rx + (bz - az) * Rz < 0) { [ax, bx] = [bx, ax]; [az, bz] = [bz, az]; }
  face(B.b('screen', f, (x0 + x1) / 2), [[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], [nx, 0, nz], 0xffffff, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
}

// ---- 壁 ----
const partyKeys = new Set();
function partyWall(f, key, x, za, zb, y1, col) {
  const k = f + '|' + key + '|' + x.toFixed(2) + '|' + Math.min(za, zb).toFixed(1);
  if (partyKeys.has(k)) return;
  partyKeys.add(k);
  const z0 = Math.min(za, zb), z1 = Math.max(za, zb);
  box(SB, 'lam', f, x - 0.1, LEVEL[f], z0, x + 0.1, y1, z1, col || 0xf1eee8, { ao: 0.86 });
  rasterRect(f, x - 0.1, z0, x + 0.1, z1, C_SOLID, null, 'k');
}
function wallX(f, x, z0, z1, y0, y1, col, gaps, t) { // x固定・z方向の壁（gapsは開口部）
  t = t || 0.1;
  const segs = []; let s = z0;
  for (const [a, b] of (gaps || []).slice().sort((p, q) => p[0] - q[0])) { if (a > s) segs.push([s, a]); s = Math.max(s, b); }
  if (z1 > s) segs.push([s, z1]);
  for (const [a, b] of segs) { box(SB, 'lam', f, x - t, y0, a, x + t, y1, b, col, { ao: 0.86 }); rasterRect(f, x - t, a, x + t, b, C_SOLID, null, 'k'); }
}
function wallZ(f, z, x0, x1, y0, y1, col, gaps, t) {
  t = t || 0.1;
  const segs = []; let s = x0;
  for (const [a, b] of (gaps || []).slice().sort((p, q) => p[0] - q[0])) { if (a > s) segs.push([s, a]); s = Math.max(s, b); }
  if (x1 > s) segs.push([s, x1]);
  for (const [a, b] of segs) { box(SB, 'lam', f, a, y0, z - t, b, y1, z + t, col, { ao: 0.86 }); rasterRect(f, a, z - t, b, z + t, C_SOLID, null, 'k'); }
}
// ガラスのカーテンウォール（斜めOK）
function glassWall(f, x0, z0, x1, z1, y0, y1) {
  const L = Math.hypot(x1 - x0, z1 - z0);
  const nx = -(z1 - z0) / L, nz = (x1 - x0) / L;
  const gx = nx * 0.006, gz = nz * 0.006;   // 壁のはしの面と同じ位置にならないよう、ガラスを6mmずらす
  face(SB.b('glassDark', f, (x0 + x1) / 2), [[x0 + gx, y0, z0 + gz], [x1 + gx, y0, z1 + gz], [x1 + gx, y1, z1 + gz], [x0 + gx, y1, z0 + gz]], [nx, 0, nz], 0xffffff);
  const n = Math.max(1, Math.round(L / 2.4));
  for (let i = 0; i <= n; i++) {
    const t = i / n, px = lerp(x0, x1, t), pz = lerp(z0, z1, t);
    box(SB, 'lam', f, px - 0.06, y0, pz - 0.06, px + 0.06, y1, pz + 0.06, 0x6f757d, { ao: 1 });
  }
  rod(SB, 'lam', f, [x0, y0 + 0.06, z0], [x1, y0 + 0.06, z1], 0.14, 0.12, 0x6f757d);
  rod(SB, 'lam', f, [x0, y0 + 2.6, z0], [x1, y0 + 2.6, z1], 0.1, 0.08, 0x6f757d);
  rod(SB, 'lam', f, [x0, y1 - 0.06, z0], [x1, y1 - 0.06, z1], 0.14, 0.12, 0x6f757d);
  rasterSeg(f, x0, z0, x1, z1, 0.06, C_SOLID);
}

// ---- 店の外観（壁・床・天井・ガラス・看板） ----
const MISC_SIGN = {};
const GENRE_BACK = { apparel: 2, shoes: 4, showcase: 5, cosme: 5, books: 1, furniture: 6 };
function backRegion(u) {
  if (u.tpl === 'goods') return ({ drug: 5, toys: 6, interior: 6, daizo: 6, mujo: 2, lofta: 6, plazo: 5, coins: 6, hanz: 6 })[u.sub] ?? 6;
  if (u.tpl === 'showcase' && u.sub === 'bags') return 6;
  if (u.tpl === 'apparel') return u.sub === 'sports' ? 4 : 2;
  return GENRE_BACK[u.tpl] ?? -1;
}
function buildShopShell(u) {
  const f = u.f, y0 = LEVEL[f], yc = ceilY(f), s = u.s, zf = u.zf, zb = u.zb, x0 = u.x0, x1 = u.x1;
  const z0 = Math.min(zf, zb), z1 = Math.max(zf, zb), cx = (x0 + x1) / 2;
  const edge = (x) => withTag(PTAG === 'P' && x !== 160 && x !== 210 ? 'P' : 'K', () => partyWall(f, u.row, x, zf, zb, yc));   // となりの店と共有の壁は残す
  edge(x0); edge(x1);
  // 奥の壁
  box(SB, 'lam', f, x0 + 0.1, y0, zb - 0.1, x1 - 0.1, yc, zb + 0.1, u.wallCol, { ao: 0.86 });
  rasterRect(f, x0, zb - 0.1, x1, zb + 0.1, C_SOLID, null, 'k');
  // 床
  face(SB.b(u.floorMat, f, cx), [[x0 + 0.1, y0, z0], [x1 - 0.1, y0, z0], [x1 - 0.1, y0, z1], [x0 + 0.1, y0, z1]], [0, 1, 0], u.floorTint, [[x0 / 2.4, z0 / 2.4], [x1 / 2.4, z0 / 2.4], [x1 / 2.4, z1 / 2.4], [x0 / 2.4, z1 / 2.4]]);
  // 天井と照明（服・靴・バッグの店は黒い天井＋スポットライト、ほかは白い天井＋丸いダウンライト）
  const ci0 = zf + s * 0.4;
  const yIn = y0 + SHOP_CEIL;
  const cz0 = Math.min(ci0, zb), cz1 = Math.max(ci0, zb);
  const darkCeil = u.tpl === 'apparel' || u.tpl === 'shoes' || u.tpl === 'showcase';
  const warmCeil = u.tpl === 'cafe' || u.tpl === 'restaurant' || u.tpl === 'sweets';
  face(SB.b(darkCeil ? 'lam' : 'ceil', f, cx), [[x0 + 0.1, yIn, cz0], [x1 - 0.1, yIn, cz0], [x1 - 0.1, yIn, cz1], [x0 + 0.1, yIn, cz1]], [0, -1, 0], darkCeil ? 0x2a2b2f : warmCeil ? 0xf1e4d2 : 0xffffff, [[x0 / 2.4, cz0 / 2.4], [x1 / 2.4, cz0 / 2.4], [x1 / 2.4, cz1 / 2.4], [x0 / 2.4, cz1 / 2.4]]);
  box(SB, 'lam', f, x0 + 0.1, y0 + STORE_H, Math.min(zf + s * 0.06, ci0), x1 - 0.1, yIn, Math.max(zf + s * 0.06, ci0), darkCeil ? 0x2a2b2f : u.wallCol, { ao: 1, skip: 'tbwe' });   // 下の面と横の面は看板の帯と同じ位置に重なるので作らない
  if (darkCeil) {
    const tracks = u.W > 7.5 ? [u.W * 0.3, u.W * 0.7] : [u.W * 0.5];
    for (const tx of tracks) {
      const lx = x0 + tx;
      box(SB, 'metal', f, lx - 0.022, yIn - 0.045, cz0 + 0.3, lx + 0.022, yIn, cz1 - 0.3, 0x1e1f22, { ao: 1 });
      const nsp = Math.max(2, Math.floor((cz1 - cz0 - 0.6) / 1.05));
      for (let i = 0; i <= nsp; i++) {
        const lz = cz0 + 0.3 + (cz1 - cz0 - 0.6) * i / nsp, sd = i % 2 ? 1 : -1;
        box(SB, 'metal', f, lx + sd * 0.06 - 0.008, yIn - 0.1, lz - 0.008, lx + sd * 0.06 + 0.008, yIn - 0.045, lz + 0.008, 0x1e1f22, { ao: 1 });
        cylinder(SB, 'metal', f, lx + sd * 0.06, lz, 0.045, yIn - 0.24, yIn - 0.1, 8, 0x1c1d20, true);
        disc(SB, 'basic', f, lx + sd * 0.06, lz, 0.034, yIn - 0.243, 8, 0xfff1d6, false);
      }
    }
  } else {
    const nl = Math.max(1, Math.round((u.W - 1) / 1.9)), nd = Math.max(1, Math.round((u.D - 1.4) / 2.0));
    for (let i = 0; i < nl; i++) for (let j = 0; j < nd; j++) {
      const lx = x0 + (i + 0.5) * (u.W / nl), lz = zf + s * (0.9 + (j + 0.5) * ((u.D - 1.2) / nd));
      downlight(SB, f, lx, lz, yIn, warmCeil ? 0.07 : 0.085);
    }
  }
  // ガラスの店先
  const gz = zf + s * 0.06;
  const dA = x0 + u.doorU0, dB = x0 + u.doorU1;
  const frame = u.major ? u.bg : 0x3d4047;
  for (const [a, b] of [[x0 + 0.1, dA], [dB, x1 - 0.1]]) {
    if (b - a < 0.05) continue;
    face(SB.b('glass', f, (a + b) / 2), [[a, y0 + 0.12, gz], [b, y0 + 0.12, gz], [b, y0 + STORE_H, gz], [a, y0 + STORE_H, gz]], [0, 0, -s], 0xffffff);
    box(SB, 'lam', f, a, y0, gz - 0.04, b, y0 + 0.12, gz + 0.04, 0x3a3d44, { ao: 1 });
    const nm = Math.max(1, Math.round((b - a) / 1.7));
    for (let i = 0; i <= nm; i++) { const mx = lerp(a, b, i / nm); box(SB, 'lam', f, mx - 0.025, y0, gz - 0.045, mx + 0.025, y0 + STORE_H, gz + 0.045, frame, { ao: 1 }); }
    rasterRect(f, a, gz - 0.04, b, gz + 0.04, C_SOLID, null, 'k');
  }
  box(SB, 'lam', f, x0 + 0.1, y0 + STORE_H - 0.07, gz - 0.06, x1 - 0.1, y0 + STORE_H, gz + 0.06, frame, { ao: 1 });
  for (const dx of [dA, dB]) box(SB, 'lam', f, dx - 0.05, y0, gz - 0.07, dx + 0.05, y0 + STORE_H, gz + 0.07, frame, { ao: 1 });
  // 看板の下の光るライン
  face(SB.b('basic', f, cx), [[x0 + 0.15, y0 + STORE_H - 0.004, zf - s * 0.055], [x1 - 0.15, y0 + STORE_H - 0.004, zf - s * 0.055], [x1 - 0.15, y0 + STORE_H - 0.004, zf - s * 0.015], [x0 + 0.15, y0 + STORE_H - 0.004, zf - s * 0.015]], [0, -1, 0], 0xfff2dc);
  // 看板の帯
  const fz0 = zf - s * 0.07, fz1 = zf + s * 0.42;
  box(SB, 'lam', f, x0 + 0.1, y0 + STORE_H, Math.min(fz0, fz1), x1 - 0.1, yc, Math.max(fz0, fz1), u.fascia, { ao: 0.95 });
  const fh = yc - (y0 + STORE_H);
  let wS = u.major ? Math.min(u.W * 0.62, 6.4) : clamp(u.W * 0.6, 2.4, 4.2);
  let hS = wS / 4;
  if (hS > fh - 0.3) { hS = fh - 0.3; wS = hS * 4; }
  const sg = signUV(u.sign);
  const scy = y0 + STORE_H + Math.min(fh * 0.5, 1.1);
  // 看板は厚みのある箱形。うしろの光がふちからもれる
  face(SB.b('basic', f, cx), [[cx - wS / 2 - 0.09, scy - hS / 2 - 0.09, zf - s * 0.078], [cx + wS / 2 + 0.09, scy - hS / 2 - 0.09, zf - s * 0.078], [cx + wS / 2 + 0.09, scy + hS / 2 + 0.09, zf - s * 0.078], [cx - wS / 2 - 0.09, scy + hS / 2 + 0.09, zf - s * 0.078]], [0, 0, -s], 0xb9b2a4);
  box(SB, 'lam', f, cx - wS / 2 - 0.03, scy - hS / 2 - 0.03, Math.min(zf - s * 0.1, zf - s * 0.215), cx + wS / 2 + 0.03, scy + hS / 2 + 0.03, Math.max(zf - s * 0.1, zf - s * 0.215), 0x2c2f35, { ao: 1 });
  signQuad(SB, sg, f, cx, scy, zf - s * 0.219, 0, -s, wS, hS);
  // 突き出し看板
  const bx = x0 + 0.42;
  const bz0 = zf - s * 0.12, bz1 = zf - s * 1.32;
  const bzc = (bz0 + bz1) / 2, by = y0 + STORE_H - 0.42;
  box(SB, 'lam', f, bx - 0.04, by - 0.2, Math.min(bz0, bz1), bx + 0.04, by + 0.2, Math.max(bz0, bz1), 0x2c2f35, { ao: 1 });
  signQuad(SB, sg, f, bx + 0.045, by, bzc, 1, 0, 1.12, 0.28);
  signQuad(SB, sg, f, bx - 0.045, by, bzc, -1, 0, 1.12, 0.28);
  box(SB, 'lam', f, bx - 0.02, by + 0.2, Math.min(bz0, bz0 - s * 0.05), bx + 0.02, y0 + STORE_H, Math.max(bz0, bz0 - s * 0.05), 0x2c2f35, { ao: 1 });
  // 奥の壁の陳列（遠くから見ても空っぽに見えないように）
  const reg = backRegion(u);
  if (reg >= 0) prodWall(SB, f, x0 + 0.45, zb - s * 0.115, x1 - 0.45, zb - s * 0.115, y0 + 0.25, y0 + 2.35, 0, -s, reg, u.floorTint === 0xffffff ? 0xffffff : 0xf4f4f4);
  else screenQuad(SB, f, x0 + 0.8, zb - s * 0.115, x1 - 0.8, zb - s * 0.115, y0 + 2.0, y0 + 2.9, 0, -s, 2);
}
function buildWcShell(w) {
  const f = w.f, y0 = LEVEL[f], yc = w.inAnchor ? anchorCeil(f, w.x0 < 200 ? 'W' : 'E') : ceilY(f), s = w.s, zf = w.zf, zb = w.zb, x0 = w.x0, x1 = w.x1;
  const z0 = Math.min(zf, zb), z1 = Math.max(zf, zb), cx = (x0 + x1) / 2;
  const key = w.inAnchor ? 'A' : (zf === 20 ? 'NO' : 'SO');
  partyWall(f, key, x0, zf, zb, yc, 0xe9ecef);
  partyWall(f, key, x1, zf, zb, yc, 0xe9ecef);
  wallZ(f, zb, x0 + 0.1, x1 - 0.1, y0, yc, 0xe9ecef);
  const dA = x0 + w.doorU0, dB = x0 + w.doorU1;
  wallZ(f, zf + s * 0.1, x0 + 0.1, x1 - 0.1, y0, y0 + 2.6, 0xdfe4e8, [[dA, dB]]);
  box(SB, 'lam', f, x0 + 0.1, y0 + 2.6, Math.min(zf, zf + s * 0.2), x1 - 0.1, yc, Math.max(zf, zf + s * 0.2), 0xdfe4e8, { ao: 1 });
  face(SB.b('stile', f, cx), [[x0 + 0.1, y0 + 0.004, z0], [x1 - 0.1, y0 + 0.004, z0], [x1 - 0.1, y0 + 0.004, z1], [x0 + 0.1, y0 + 0.004, z1]], [0, 1, 0], 0xdfe4e8, [[x0 / 2.4, z0 / 2.4], [x1 / 2.4, z0 / 2.4], [x1 / 2.4, z1 / 2.4], [x0 / 2.4, z1 / 2.4]]);
  face(SB.b('ceil', f, cx), [[x0 + 0.1, y0 + 2.8, z0], [x1 - 0.1, y0 + 2.8, z0], [x1 - 0.1, y0 + 2.8, z1], [x0 + 0.1, y0 + 2.8, z1]], [0, -1, 0], 0xffffff);
  for (let i = 0; i < 3; i++) for (let j = 0; j < Math.round(w.D / 4); j++) {
    const lx = x0 + 2 + i * (w.W - 4) / 2, lz = zf + s * (2 + j * 4);
    face(SB.b('basic', f, lx), [[lx - 0.35, y0 + 2.79, lz - 0.35], [lx + 0.35, y0 + 2.79, lz - 0.35], [lx + 0.35, y0 + 2.79, lz + 0.35], [lx - 0.35, y0 + 2.79, lz + 0.35]], [0, -1, 0], 0xfafcff);
  }
  const sg = signUV(MISC_SIGN.wc), mt = MTAG; MTAG = 'M';
  signQuad(SB, sg, f, cx, y0 + 3.05, zf - s * 0.005, 0, -s, 2.4, 0.6);
  if (!w.inAnchor) {
    const bz0 = zf - s * 0.12, bz1 = zf - s * 1.4, bx = x0 + 0.6;
    box(SB, 'lam', f, bx - 0.04, y0 + 2.75, Math.min(bz0, bz1), bx + 0.04, y0 + 3.15, Math.max(bz0, bz1), 0x2c2f35, { ao: 1 });
    signQuad(SB, sg, f, bx + 0.045, y0 + 2.95, (bz0 + bz1) / 2, 1, 0, 1.2, 0.3);
    signQuad(SB, sg, f, bx - 0.045, y0 + 2.95, (bz0 + bz1) / 2, -1, 0, 1.2, 0.3);
  }
  // 中のつくり（静的）
  const c = makeCtx(w, f);
  tplToilet(c, w);
  separateFaces(c.fx);
  buildFixtures(SB, f, c.fx, true);
  MTAG = mt;
}

// ---- 大型施設の外側 ----
function anchorCeil(f, side) { return ceilY(f); }
const ANCHOR_FLOOR = { books: ['wood', 0xe8d6bb], game: ['carpetA', 0xffffff], cinema: ['carpet', 0x6a1e2a], super: ['stile', 0xf6f4f0], food: ['tile', 0xffffff], elec: ['stile', 0xe9ebee] };
function anchorOpenings(a) {
  if (a.side === 'W') return [[21, 31]];
  if (a.kind === 'food') return [[21, 87]];
  return [[22, 30], [50, 58], [78, 86]];
}
function buildAnchorShell(a) {
  const f = a.f, y0 = LEVEL[f], yc = anchorCeil(f, a.side);
  const [fm, ft] = ANCHOR_FLOOR[a.kind];
  face(SB.b(fm, f, (a.x0 + a.x1) / 2), [[a.x0, y0, a.z0], [a.x1, y0, a.z0], [a.x1, y0, a.z1], [a.x0, y0, a.z1]], [0, 1, 0], ft, [[a.x0 / 2.4, a.z0 / 2.4], [a.x1 / 2.4, a.z0 / 2.4], [a.x1 / 2.4, a.z1 / 2.4], [a.x0 / 2.4, a.z1 / 2.4]]);
  const dark = a.kind === 'game' || a.kind === 'cinema';
  face(SB.b('ceil', f, (a.x0 + a.x1) / 2), [[a.x0, yc, a.z0], [a.x1, yc, a.z0], [a.x1, yc, a.z1], [a.x0, yc, a.z1]], [0, -1, 0], dark ? 0x3a3446 : 0xffffff, [[a.x0 / 2.4, a.z0 / 2.4], [a.x1 / 2.4, a.z0 / 2.4], [a.x1 / 2.4, a.z1 / 2.4], [a.x0 / 2.4, a.z1 / 2.4]]);
  for (let x = a.x0 + 3; x < a.x1 - 1; x += 5) for (let z = a.z0 + 3; z < a.z1 - 1; z += 5) {
    const col = dark ? [0xff4fa0, 0x4fd2ff, 0xffd23f, 0x9b6bff][((x * 7 + z * 3) | 0) % 4] : 0xfff8ea;
    face(SB.b('basic', f, x), [[x - 0.7, yc - 0.01, z - 0.2], [x + 0.7, yc - 0.01, z - 0.2], [x + 0.7, yc - 0.01, z + 0.2], [x - 0.7, yc - 0.01, z + 0.2]], [0, -1, 0], col);
  }
  const wc = a.kind === 'cinema' ? 0x2e2a36 : a.kind === 'game' ? 0x2d2140 : 0xf0ece5;
  const gaps = anchorOpenings(a);
  if (a.side === 'W') {
    wallX(f, 0, a.z0, a.z1, y0, yc, wc);
    wallZ(f, a.z0, 0, 70, y0, yc, wc);
    wallZ(f, 70, 0, 70, y0, yc, wc);
    const segs = [];
    if (a.z0 < 0) segs.push([a.z0, 0]);
    segs.push([20, 70]);
    for (const [p, q] of segs) wallX(f, 70, p, q, y0, yc, wc, gaps.filter((g) => g[0] >= p && g[1] <= q));
    box(SB, 'lam', f, 69.85, y0 + 3.6, 21, 70.35, yc, 31, a.bg, { ao: 1 });
    withMall(() => signQuad(SB, { mat: 'big' + a.id, uv: [0, 0, 1, 1] }, f, 70.37, y0 + 3.6 + (yc - y0 - 3.6) / 2, 26, 1, 0, Math.min(7.6, (yc - y0 - 3.8) * 4), Math.min(1.9, yc - y0 - 3.8)));
  } else {
    wallX(f, 474, a.z0, a.z1, y0, yc, wc);
    wallZ(f, a.z0, 404, 474, y0, yc, wc);
    wallZ(f, a.z1, 404, 474, y0, yc, wc);
    wallX(f, 404, a.z0, a.z1, y0, yc, wc, gaps);
    for (const [p, q] of gaps) {
      box(SB, 'lam', f, 403.65, y0 + 3.6, p, 404.15, yc, q, a.bg, { ao: 1 });
    }
    const signs = a.kind === 'food' ? [54] : [26, 54, 82];
    const hh = Math.min(1.6, yc - y0 - 3.8);
    for (const zc of signs) withMall(() => signQuad(SB, { mat: 'big' + a.id, uv: [0, 0, 1, 1] }, f, 403.63, y0 + 3.6 + (yc - y0 - 3.6) / 2, zc, -1, 0, Math.min(a.kind === 'food' ? 12 : 6.4, hh * 4), hh));
  }
}

// ---- 出入口・外壁・屋外 ----
function doorWall(f, axis, fixed, a, b) {
  const y0 = LEVEL[f], yc = ceilY(f);
  if (axis === 'z') {
    face(SB.b('glassDark', f, (a + b) / 2), [[a, y0, fixed], [b, y0, fixed], [b, y0 + 3.0, fixed], [a, y0 + 3.0, fixed]], [0, 0, 1], 0xffffff);
    box(SB, 'lam', f, a, y0 + 3.0, fixed - 0.15, b, yc, fixed + 0.15, 0xe6e1d8, { ao: 1 });
    for (let x = a; x <= b + 0.01; x += (b - a) / 4) box(SB, 'lam', f, x - 0.05, y0, fixed - 0.08, x + 0.05, y0 + 3.0, fixed + 0.08, 0x6f757d, { ao: 1 });
    box(SB, 'lam', f, a, y0 + 2.95, fixed - 0.08, b, y0 + 3.0, fixed + 0.08, 0x6f757d, { ao: 1 });
    rasterRect(f, a, fixed - 0.1, b, fixed + 0.1, C_SOLID, null, 'k');
  } else {
    face(SB.b('glassDark', f, fixed), [[fixed, y0, a], [fixed, y0, b], [fixed, y0 + 3.0, b], [fixed, y0 + 3.0, a]], [1, 0, 0], 0xffffff);
    box(SB, 'lam', f, fixed - 0.15, y0 + 3.0, a, fixed + 0.15, yc, b, 0xe6e1d8, { ao: 1 });
    for (let z = a; z <= b + 0.01; z += (b - a) / 6) box(SB, 'lam', f, fixed - 0.08, y0, z - 0.05, fixed + 0.08, y0 + 3.0, z + 0.05, 0x6f757d, { ao: 1 });
    box(SB, 'lam', f, fixed - 0.08, y0 + 2.95, a, fixed + 0.08, y0 + 3.0, b, 0x6f757d, { ao: 1 });
    rasterRect(f, fixed - 0.1, a, fixed + 0.1, b, C_SOLID, null, 'k');
  }
}
function buildOuterWalls() {
  const exterior = 0xe9e4db;
  for (let f = 0; f < FLOORS; f++) {
    const y0 = LEVEL[f], yc = ceilY(f);
    wallZ(f, 0, 392, 404, y0, yc, exterior);          // EVホールの外壁
    if (f === 0) {
      doorWall(0, 'z', 0.2, 226, 234);
      doorWall(0, 'z', 107.8, 256, 264);
      doorWall(0, 'x', 120.2, 88, 108);
      wallZ(0, 108, 120, 140, 0, yc, exterior);
      doorWall(0, 'z', 107.8, 380, 404);
    } else {
      wallZ(f, 108, 380, 404, y0, yc, exterior);
      glassWall(f, 120, 88, 140, 88, y0, yc);
    }
    glassWall(f, 70, 38, 120, 88, y0, yc);
    if (f === 2) {
      glassWall(2, 290, 88, 380, 88, y0, yc);
      glassWall(2, 380, 88, 380, 108, y0, yc);
    }
    // バックヤードの囲い
    const bc = 0xe3ded5;
    for (const x of [166, 214, 232, 240, 290, 298, 344, 352, 380]) wallX(f, x, 50, 58, y0, yc, bc);
    wallZ(f, 58, 123.64, 140, y0, yc, bc);
    wallZ(f, 50, 116.36, 117, y0, yc, bc);
    obox(SB, 'lam', f, 120, 54, 7.28 / 10.83, 8 / 10.83, 10.83 / 2, 0.1, y0, yc, bc);
    rasterSeg(f, 116.36, 50, 123.64, 58, 0.1, C_SOLID);
    // スタッフ用のドア（飾り）
    for (const x of [232, 240, 290, 298, 344, 352]) {
      const side = [232, 290, 344].includes(x) ? 0.12 : -0.12;
      box(SB, 'lam', f, x + side - 0.02, y0, 53, x + side + 0.02, y0 + 2.2, 55, 0x9aa1aa, { ao: 1 });
    }
  }
  // 屋外：地面・駐車場・庭・空
  const OB = SB; MTAG = 'M';
  face(OB.b('asphalt', 0, 230), [[-120, -0.05, -160], [600, -0.05, -160], [600, -0.05, 260], [-120, -0.05, 260]], [0, 1, 0], 0xffffff, [[-12, -16], [60, -16], [60, 26], [-12, 26]]);
  shapeFlat(OB, 'grass', 0, [[70, 38], [120, 88], [120, 116], [-6, 116], [-6, 72], [70, 72]], [], 0.02, true, 0xffffff, 1 / 4);
  for (const [x, z] of [[78, 60], [90, 72], [100, 86], [82, 95], [60, 90], [40, 84], [20, 96], [108, 104], [70, 108], [50, 104]]) tree(OB, 0, x, 0.02, z, 6 + ((x * 13 + z) % 3));
  for (let i = 0; i < 8; i++) box(OB, 'lam', 0, 74 + i * 5, 0.02, 98, 76 + i * 5, 0.06, 112, 0xd9d1c3, { ao: 1 });
  const carCols = [0xf2f2f2, 0x1f1f22, 0xb8bcc2, 0x9b1b1f, 0x274b8a, 0xd8d2c4, 0x44484f];
  let ci = 0;
  for (const [cx0, cz0, nx, dir] of [[150, -14, 22, 1], [150, -26, 22, 1], [250, 122, 20, -1], [250, 134, 20, -1]]) {
    for (let i = 0; i < nx; i++) {
      if ((i * 7 + cz0) % 5 === 0) continue;
      const x = cx0 + i * 2.5, z = cz0, col = carCols[(ci++) % carCols.length];
      box(OB, 'lam', 0, x - 0.85, 0.25, z - 2.1, x + 0.85, 0.95, z + 2.1, col, { ao: 0.7 });
      box(OB, 'lam', 0, x - 0.75, 0.95, z - 1.0 * dir - 0.2, x + 0.75, 1.5, z + 0.9 * dir + 0.2, mulC(col, 0.55), { ao: 1 });
      for (const [wx, wz] of [[-0.8, -1.3], [0.8, -1.3], [-0.8, 1.3], [0.8, 1.3]]) box(OB, 'lam', 0, x + wx - 0.12, 0, z + wz - 0.32, x + wx + 0.12, 0.5, z + wz + 0.32, 0x1a1a1a, { ao: 1 });
    }
  }
  // 3Fの屋上テラス
  const ty = LEVEL[2];
  face(OB.b('wood', 2, 335), [[290, ty, 88], [380, ty, 88], [380, ty, 112], [290, ty, 112]], [0, 1, 0], 0xb88a5e, [[290 / 2.4, 88 / 2.4], [380 / 2.4, 88 / 2.4], [380 / 2.4, 112 / 2.4], [290 / 2.4, 112 / 2.4]]);
  for (let x = 296; x < 378; x += 12) { box(OB, 'lam', 2, x - 1.2, ty, 100, x + 1.2, ty + 0.55, 101.4, 0xd9d1c3); plant(OB, 2, x - 0.4, ty + 0.55, 100.7, 1); plant(OB, 2, x + 0.5, ty + 0.55, 100.6, 0.9); }
  for (let x = 302; x < 378; x += 12) box(OB, 'lam', 2, x - 1, ty + 0.4, 94, x + 1, ty + 0.48, 94.6, 0xa8774f);
  railSeg(2, 290, 112, 380, 112);
  // 空（窓の外）
  const skyPlane = (P, n) => face(SB.b('sky', 0, P[0][0]), P, n, 0xffffff, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  skyPlane([[60, -10, -90], [420, -10, -90], [420, 90, -90], [60, 90, -90]], [0, 0, 1]);
  skyPlane([[440, -10, 200], [80, -10, 200], [80, 90, 200], [440, 90, 200]], [0, 0, -1]);
  skyPlane([[-80, -10, 200], [-80, -10, -40], [-80, 90, -40], [-80, 90, 200]], [1, 0, 0]);
  for (const [x, z, nz] of [[230, 1.6, 1], [260, 106.4, -1], [392, 106.4, -1]]) signQuad(SB, signUV(MISC_SIGN.soon), 0, x, 3.4, z, 0, nz, 2.8, 0.7);
  signQuad(SB, signUV(MISC_SIGN.soon), 0, 121.6, 3.4, 98, 1, 0, 2.8, 0.7);
  MTAG = '';
}

// ---------------------------------------------------------
// 10b. テーマ（A=おしゃれモール / B=クリスマス）の色・光・絵・飾り
//      当たり判定は変えない。飾りは切り替えのたびに作り直す
// ---------------------------------------------------------
const THEMES = {
  green: {
    name: 'おしゃれモール', night: false,
    hemi: [0xffffff, 0xf6eee0, 2.1], sun: [0xfff0d8, 1.0], envK: 0.75, exposure: 0.74,
    fog: 0xf0ebe0, bg: 0xe9eff2, sunCol: [1.0, 0.91, 0.76, 0.75], skyK: 2.1, lamp: [2.6, 2.48, 2.25],
    band: 0xb58d5e, band2: 0x5f8f6a, runner: 0xf0dcc0, runner2: 0xe8d6ba, trim: 0x7fa487, trim2: 0xa9855a,
    woodTint: 0xf3e2cb, woodDark: 0xd3b18a, wallTint: 0xf4efe5, ring: [0xb59f82, 0x6f9a78, 0xc2ae92],
    // エリアごとの色（北・南・西・東・中央）
    area: { N: 0x3f8f6b, S: 0xd9824a, W: 0x3e86a8, E: 0x8a6fb0, P: 0xc79a4a },
    grass: 0xffffff, asphalt: 0xffffff,
  },
  xmas: {
    name: 'クリスマス', night: true,
    hemi: [0xffecd6, 0xf4d9b6, 1.18], sun: [0xffd2a0, 0.55], envK: 0.85, exposure: 0.78,
    fog: 0x6a4a44, bg: 0x141a33, sunCol: [0.45, 0.6, 1.0, 0.16], skyK: 1.5, lamp: [2.9, 2.35, 1.55],
    band: 0xb8893a, band2: 0x1f6b3f, runner: 0xc01f2c, runner2: 0xb01c28, trim: 0xe2b34a, trim2: 0xe2b34a,
    woodTint: 0xdcb48c, woodDark: 0xa87a52, wallTint: 0xf3e4cf, ring: [0xd6a743, 0xa81d28, 0xd6a743],
    area: { N: 0xb3202c, S: 0x1f7a45, W: 0x2f5fa8, E: 0x8a3563, P: 0xc9853a },
    grass: 0xa9bde6, asphalt: 0x5c6784,
  },
};
const THEME_KEYS = ['green', 'xmas'];
const TH = () => THEMES[settings.theme] || THEMES.xmas;
const isXmas = () => settings.theme !== 'green';

// ---- 絵の部品（ポスターや壁画に使う。cx,cy=中心 s=大きさ） ----
const ILL = {
  star(g, cx, cy, s, col) { g.fillStyle = col || '#ffd54a'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? s * 0.42 : s; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.closePath(); g.fill(); },
  flake(g, cx, cy, s, col, lw) { g.strokeStyle = col || '#ffffff'; g.lineWidth = lw || Math.max(1.5, s * 0.09); g.lineCap = 'round'; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, c = Math.cos(a), n = Math.sin(a); g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + c * s, cy + n * s); for (const [t, q] of [[0.55, 0.3], [0.8, 0.2]]) for (const sg of [-1, 1]) { const b = a + sg * 0.95; g.moveTo(cx + c * s * t, cy + n * s * t); g.lineTo(cx + c * s * t + Math.cos(b) * s * q, cy + n * s * t + Math.sin(b) * s * q); } g.stroke(); } },
  ball(g, cx, cy, s, col) { const gr = g.createRadialGradient(cx - s * 0.35, cy - s * 0.35, s * 0.05, cx, cy, s); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.25, col); gr.addColorStop(1, 'rgba(0,0,0,0.55)'); g.fillStyle = col; g.beginPath(); g.arc(cx, cy, s, 0, TAU); g.fill(); g.globalAlpha = 0.75; g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, s, 0, TAU); g.fill(); g.globalAlpha = 1; g.fillStyle = '#d9b04a'; g.fillRect(cx - s * 0.18, cy - s * 1.2, s * 0.36, s * 0.26); },
  tree(g, cx, cy, s) {
    g.fillStyle = '#7a4c28'; g.fillRect(cx - s * 0.1, cy + s * 0.72, s * 0.2, s * 0.28);
    for (const [y, w, c] of [[0.75, 0.72, '#1c6b3c'], [0.36, 0.58, '#23804a'], [-0.02, 0.43, '#2c9457']]) { g.fillStyle = c; g.beginPath(); g.moveTo(cx, cy + (y - 0.78) * s); g.quadraticCurveTo(cx + w * s * 0.35, cy + (y - 0.2) * s, cx + w * s, cy + y * s); g.quadraticCurveTo(cx, cy + (y + 0.14) * s, cx - w * s, cy + y * s); g.quadraticCurveTo(cx - w * s * 0.35, cy + (y - 0.2) * s, cx, cy + (y - 0.78) * s); g.fill(); }
    const bc = ['#ff4d5a', '#ffd54a', '#5cc8ff', '#ff8ad0'];
    [[-0.42, 0.62], [-0.08, 0.66], [0.3, 0.6], [-0.25, 0.26], [0.12, 0.3], [0.32, 0.18], [-0.08, -0.12], [0.14, -0.2]].forEach(([x, y], i) => { g.fillStyle = bc[i % 4]; g.beginPath(); g.arc(cx + x * s, cy + y * s, s * 0.06, 0, TAU); g.fill(); });
    ILL.star(g, cx, cy - s * 0.84, s * 0.2);
  },
  gift(g, cx, cy, s, c1, c2) { g.fillStyle = c1 || '#d62f3c'; rrect(g, cx - s * 0.7, cy - s * 0.25, s * 1.4, s, s * 0.06); g.fill(); g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(cx - s * 0.7, cy + s * 0.02, s * 1.4, s * 0.08); g.fillStyle = c1 || '#d62f3c'; rrect(g, cx - s * 0.8, cy - s * 0.36, s * 1.6, s * 0.36, s * 0.05); g.fill(); g.fillStyle = c2 || '#ffe08a'; g.fillRect(cx - s * 0.13, cy - s * 0.36, s * 0.26, s * 1.11); g.lineWidth = s * 0.13; g.strokeStyle = c2 || '#ffe08a'; for (const q of [-1, 1]) { g.beginPath(); g.ellipse(cx + q * s * 0.28, cy - s * 0.56, s * 0.27, s * 0.17, q * -0.5, 0, TAU); g.stroke(); } },
  santa(g, cx, cy, s) {
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx, cy + s * 0.25, s * 0.66, 0, TAU); g.fill();
    g.fillStyle = '#ffd9b8'; g.beginPath(); g.arc(cx, cy + s * 0.02, s * 0.46, 0, TAU); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(cx - s * 0.5, cy + s * 0.1); g.quadraticCurveTo(cx, cy + s * 0.32, cx + s * 0.5, cy + s * 0.1); g.quadraticCurveTo(cx + s * 0.44, cy + s * 0.86, cx, cy + s * 0.92); g.quadraticCurveTo(cx - s * 0.44, cy + s * 0.86, cx - s * 0.5, cy + s * 0.1); g.fill();
    g.fillStyle = '#d9263a'; g.beginPath(); g.moveTo(cx - s * 0.56, cy - s * 0.22); g.quadraticCurveTo(cx - s * 0.3, cy - s * 0.98, cx + s * 0.5, cy - s * 0.86); g.quadraticCurveTo(cx + s * 0.8, cy - s * 0.7, cx + s * 0.78, cy - s * 0.36); g.quadraticCurveTo(cx + s * 0.62, cy - s * 0.6, cx + s * 0.44, cy - s * 0.56); g.lineTo(cx + s * 0.56, cy - s * 0.22); g.fill();
    g.fillStyle = '#ffffff'; rrect(g, cx - s * 0.64, cy - s * 0.34, s * 1.28, s * 0.24, s * 0.12); g.fill(); g.beginPath(); g.arc(cx + s * 0.78, cy - s * 0.28, s * 0.15, 0, TAU); g.fill();
    g.fillStyle = '#2a1f1c'; for (const q of [-1, 1]) { g.beginPath(); g.arc(cx + q * s * 0.17, cy + s * 0.04, s * 0.055, 0, TAU); g.fill(); }
    g.fillStyle = '#ff8f7a'; g.beginPath(); g.arc(cx, cy + s * 0.15, s * 0.09, 0, TAU); g.fill();
    g.strokeStyle = '#c0392b'; g.lineWidth = s * 0.05; g.beginPath(); g.arc(cx, cy + s * 0.3, s * 0.13, 0.2, Math.PI - 0.2); g.stroke();
  },
  snowman(g, cx, cy, s) {
    g.fillStyle = '#ffffff'; for (const [y, r] of [[0.5, 0.5], [-0.2, 0.36]]) { g.beginPath(); g.arc(cx, cy + y * s, r * s, 0, TAU); g.fill(); }
    g.fillStyle = 'rgba(120,160,220,0.25)'; for (const [y, r] of [[0.5, 0.5], [-0.2, 0.36]]) { g.beginPath(); g.arc(cx + r * s * 0.2, cy + y * s + r * s * 0.15, r * s * 0.8, -0.3, 1.8); g.fill(); }
    g.fillStyle = '#20242e'; g.fillRect(cx - s * 0.34, cy - s * 0.56, s * 0.68, s * 0.08); g.fillRect(cx - s * 0.22, cy - s * 0.96, s * 0.44, s * 0.42); g.fillStyle = '#d62f3c'; g.fillRect(cx - s * 0.22, cy - s * 0.64, s * 0.44, s * 0.08);
    rrect(g, cx - s * 0.36, cy + s * 0.04, s * 0.72, s * 0.14, s * 0.07); g.fill(); g.fillRect(cx + s * 0.12, cy + s * 0.1, s * 0.14, s * 0.36);
    g.fillStyle = '#20242e'; for (const [x, y] of [[-0.12, -0.28], [0.12, -0.28], [0, 0.38], [0, 0.58]]) { g.beginPath(); g.arc(cx + x * s, cy + y * s, s * 0.045, 0, TAU); g.fill(); }
    g.fillStyle = '#ff8a1f'; g.beginPath(); g.moveTo(cx, cy - s * 0.21); g.lineTo(cx + s * 0.26, cy - s * 0.14); g.lineTo(cx, cy - s * 0.12); g.fill();
  },
  cake(g, cx, cy, s, xm) {
    g.fillStyle = '#e9edf2'; g.beginPath(); g.ellipse(cx, cy + s * 0.66, s * 0.95, s * 0.2, 0, 0, TAU); g.fill();
    g.fillStyle = '#fff6ea'; g.fillRect(cx - s * 0.7, cy - s * 0.05, s * 1.4, s * 0.66); g.beginPath(); g.ellipse(cx, cy + s * 0.61, s * 0.7, s * 0.16, 0, 0, Math.PI); g.fill();
    g.fillStyle = xm ? '#e2616b' : '#f3a6b6'; g.fillRect(cx - s * 0.7, cy + s * 0.22, s * 1.4, s * 0.12);
    g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(cx, cy - s * 0.05, s * 0.7, s * 0.18, 0, 0, TAU); g.fill();
    for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(cx - s * 0.6 + i * s * 0.2, cy + s * 0.03 + Math.sin(i * 0.52) * s * 0.09, s * 0.12, 0, TAU); g.fill(); }
    for (let i = 0; i < 5; i++) { const x = cx - s * 0.44 + i * s * 0.22, y = cy - s * 0.16 + Math.sin(i * 0.78) * s * 0.06; g.fillStyle = '#e0283c'; g.beginPath(); g.moveTo(x - s * 0.1, y - s * 0.06); g.quadraticCurveTo(x, y - s * 0.14, x + s * 0.1, y - s * 0.06); g.quadraticCurveTo(x + s * 0.06, y + s * 0.12, x, y + s * 0.14); g.quadraticCurveTo(x - s * 0.06, y + s * 0.12, x - s * 0.1, y - s * 0.06); g.fill(); g.fillStyle = '#3d9a50'; g.fillRect(x - s * 0.05, y - s * 0.14, s * 0.1, s * 0.05); }
    if (xm) { ILL.tree(g, cx, cy - s * 0.55, s * 0.36); } else { g.fillStyle = '#ffd54a'; g.fillRect(cx - s * 0.03, cy - s * 0.62, s * 0.06, s * 0.36); g.fillStyle = '#ff9a3c'; g.beginPath(); g.ellipse(cx, cy - s * 0.7, s * 0.05, s * 0.1, 0, 0, TAU); g.fill(); }
  },
  candy(g, cx, cy, s) { g.save(); g.translate(cx, cy); g.rotate(0.25); g.lineCap = 'butt'; const path = () => { g.beginPath(); g.moveTo(0, s * 0.95); g.lineTo(0, -s * 0.35); g.arc(-s * 0.36, -s * 0.35, s * 0.36, 0, Math.PI, true); }; g.lineWidth = s * 0.28; g.strokeStyle = '#ffffff'; path(); g.stroke(); g.strokeStyle = '#db2b3a'; g.setLineDash([s * 0.16, s * 0.16]); path(); g.stroke(); g.setLineDash([]); g.restore(); g.fillStyle = '#1f8a4c'; for (const q of [-1, 1]) { g.beginPath(); g.ellipse(cx + q * s * 0.2, cy + s * 0.2, s * 0.24, s * 0.12, q * 0.5, 0, TAU); g.fill(); } },
  bell(g, cx, cy, s) { for (const q of [-1, 1]) { g.save(); g.translate(cx + q * s * 0.36, cy); g.rotate(q * -0.35); const gr = g.createLinearGradient(-s * 0.4, 0, s * 0.4, 0); gr.addColorStop(0, '#c98a1c'); gr.addColorStop(0.4, '#ffe48a'); gr.addColorStop(1, '#b87914'); g.fillStyle = gr; g.beginPath(); g.moveTo(-s * 0.5, s * 0.42); g.quadraticCurveTo(-s * 0.32, s * 0.2, -s * 0.3, -s * 0.12); g.quadraticCurveTo(-s * 0.26, -s * 0.5, 0, -s * 0.52); g.quadraticCurveTo(s * 0.26, -s * 0.5, s * 0.3, -s * 0.12); g.quadraticCurveTo(s * 0.32, s * 0.2, s * 0.5, s * 0.42); g.closePath(); g.fill(); g.fillStyle = '#a8690f'; g.beginPath(); g.arc(0, s * 0.5, s * 0.12, 0, TAU); g.fill(); g.restore(); } g.fillStyle = '#d62f3c'; for (const q of [-1, 1]) { g.beginPath(); g.moveTo(cx, cy - s * 0.5); g.lineTo(cx + q * s * 0.55, cy - s * 0.78); g.lineTo(cx + q * s * 0.5, cy - s * 0.32); g.closePath(); g.fill(); } g.beginPath(); g.arc(cx, cy - s * 0.52, s * 0.13, 0, TAU); g.fill(); },
  mitten(g, cx, cy, s, col) { g.save(); g.translate(cx, cy); g.rotate(-0.2); g.fillStyle = col || '#d62f3c'; rrect(g, -s * 0.42, -s * 0.8, s * 0.84, s * 1.3, s * 0.4); g.fill(); g.beginPath(); g.ellipse(s * 0.52, -s * 0.02, s * 0.2, s * 0.36, 0.55, 0, TAU); g.fill(); g.fillStyle = '#ffffff'; rrect(g, -s * 0.5, s * 0.42, s, s * 0.34, s * 0.12); g.fill(); ILL.flake(g, 0, -s * 0.2, s * 0.28); g.restore(); },
  leaf(g, cx, cy, s, col, ang) { g.save(); g.translate(cx, cy); g.rotate(ang || 0); g.fillStyle = col || '#4d9a62'; g.beginPath(); g.moveTo(0, s); g.quadraticCurveTo(s * 0.75, s * 0.1, 0, -s); g.quadraticCurveTo(-s * 0.75, s * 0.1, 0, s); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = Math.max(1, s * 0.05); g.beginPath(); g.moveTo(0, s * 0.95); g.lineTo(0, -s * 0.8); for (const t of [-0.4, 0, 0.4]) { g.moveTo(0, t * s + s * 0.1); g.lineTo(s * 0.26, t * s - s * 0.12); g.moveTo(0, t * s + s * 0.1); g.lineTo(-s * 0.26, t * s - s * 0.12); } g.stroke(); g.restore(); },
  cup(g, cx, cy, s) { g.fillStyle = 'rgba(0,0,0,0.12)'; g.beginPath(); g.ellipse(cx, cy + s * 0.7, s * 0.95, s * 0.16, 0, 0, TAU); g.fill(); g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(cx, cy + s * 0.62, s * 0.9, s * 0.16, 0, 0, TAU); g.fill(); g.lineWidth = s * 0.13; g.strokeStyle = '#ffffff'; g.beginPath(); g.arc(cx + s * 0.66, cy + s * 0.05, s * 0.24, -1.4, 1.5); g.stroke(); g.beginPath(); g.moveTo(cx - s * 0.66, cy - s * 0.25); g.lineTo(cx + s * 0.66, cy - s * 0.25); g.quadraticCurveTo(cx + s * 0.6, cy + s * 0.6, cx, cy + s * 0.62); g.quadraticCurveTo(cx - s * 0.6, cy + s * 0.6, cx - s * 0.66, cy - s * 0.25); g.fill(); g.fillStyle = '#7a4a26'; g.beginPath(); g.ellipse(cx, cy - s * 0.25, s * 0.6, s * 0.13, 0, 0, TAU); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = s * 0.07; g.lineCap = 'round'; for (const q of [-0.26, 0.02, 0.3]) { g.beginPath(); g.moveTo(cx + q * s, cy - s * 0.48); g.bezierCurveTo(cx + (q - 0.18) * s, cy - s * 0.66, cx + (q + 0.18) * s, cy - s * 0.8, cx + q * s, cy - s); g.stroke(); } },
  shoe(g, cx, cy, s, col) { g.save(); g.translate(cx, cy); g.rotate(-0.18); g.fillStyle = col || '#ff6b4a'; g.beginPath(); g.moveTo(-s * 0.9, -s * 0.36); g.lineTo(-s * 0.3, -s * 0.46); g.quadraticCurveTo(0, -s * 0.1, s * 0.5, s * 0.02); g.quadraticCurveTo(s * 1.0, s * 0.1, s, s * 0.38); g.lineTo(-s * 0.95, s * 0.38); g.closePath(); g.fill(); g.fillStyle = '#ffffff'; rrect(g, -s, s * 0.32, s * 2.02, s * 0.22, s * 0.1); g.fill(); g.strokeStyle = '#ffffff'; g.lineWidth = s * 0.07; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(-s * 0.26 + i * s * 0.16, -s * 0.3 + i * s * 0.1); g.lineTo(-s * 0.08 + i * s * 0.16, -s * 0.42 + i * s * 0.1); g.stroke(); } g.beginPath(); g.moveTo(-s * 0.7, s * 0.16); g.quadraticCurveTo(-s * 0.1, s * 0.26, s * 0.26, -s * 0.02); g.stroke(); g.restore(); },
  popcorn(g, cx, cy, s) { g.fillStyle = '#ffeeb8'; for (const [x, y] of [[-0.5, -0.32], [-0.22, -0.5], [0.08, -0.42], [0.36, -0.52], [0.52, -0.28], [-0.1, -0.7], [0.2, -0.74], [-0.36, -0.66]]) { g.beginPath(); g.arc(cx + x * s, cy + y * s, s * 0.2, 0, TAU); g.fill(); } g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(cx - s * 0.68, cy - s * 0.28); g.lineTo(cx + s * 0.68, cy - s * 0.28); g.lineTo(cx + s * 0.5, cy + s * 0.9); g.lineTo(cx - s * 0.5, cy + s * 0.9); g.fill(); g.fillStyle = '#d62f3c'; for (let i = 0; i < 4; i++) { const a = -0.68 + i * 0.39, b = -0.5 + i * 0.286; g.beginPath(); g.moveTo(cx + a * s, cy - s * 0.28); g.lineTo(cx + (a + 0.19) * s, cy - s * 0.28); g.lineTo(cx + (b + 0.14) * s, cy + s * 0.9); g.lineTo(cx + b * s, cy + s * 0.9); g.fill(); } },
  pad(g, cx, cy, s) { g.fillStyle = '#f7f9ff'; g.beginPath(); g.moveTo(cx - s * 0.5, cy - s * 0.42); g.lineTo(cx + s * 0.5, cy - s * 0.42); g.quadraticCurveTo(cx + s * 0.95, cy - s * 0.4, cx + s, cy + s * 0.4); g.quadraticCurveTo(cx + s * 0.86, cy + s * 0.72, cx + s * 0.42, cy + s * 0.2); g.lineTo(cx - s * 0.42, cy + s * 0.2); g.quadraticCurveTo(cx - s * 0.86, cy + s * 0.72, cx - s, cy + s * 0.4); g.quadraticCurveTo(cx - s * 0.95, cy - s * 0.4, cx - s * 0.5, cy - s * 0.42); g.fill(); g.fillStyle = '#2a2f45'; g.fillRect(cx - s * 0.68, cy - s * 0.13, s * 0.36, s * 0.12); g.fillRect(cx - s * 0.56, cy - s * 0.25, s * 0.12, s * 0.36); const cc = ['#ff4d6d', '#ffd23f', '#3fd2ff', '#6ee36a']; [[0.5, -0.22], [0.64, -0.07], [0.36, -0.07], [0.5, 0.08]].forEach(([x, y], i) => { g.fillStyle = cc[i]; g.beginPath(); g.arc(cx + x * s, cy + y * s, s * 0.075, 0, TAU); g.fill(); }); },
  books(g, cx, cy, s) { const cc = ['#e2572b', '#2f7f8f', '#f2b441', '#5a4a9a']; for (let i = 0; i < 4; i++) { const y = cy + s * 0.55 - i * s * 0.3, o = [0, 0.12, -0.08, 0.06][i] * s; g.fillStyle = cc[i]; rrect(g, cx - s * 0.8 + o, y, s * 1.6, s * 0.27, s * 0.05); g.fill(); g.fillStyle = '#fff8ea'; g.fillRect(cx + s * 0.62 + o, y + s * 0.05, s * 0.18, s * 0.17); g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(cx - s * 0.6 + o, y + s * 0.11, s * 0.6, s * 0.045); } },
  hanger(g, cx, cy, s, col) { g.strokeStyle = '#6a4a2c'; g.lineWidth = s * 0.07; g.lineCap = 'round'; g.beginPath(); g.arc(cx + s * 0.06, cy - s * 0.88, s * 0.12, Math.PI, Math.PI * 2.4); g.lineTo(cx, cy - s * 0.62); g.stroke(); g.fillStyle = col || '#f07f63'; g.beginPath(); g.moveTo(cx - s * 0.18, cy - s * 0.6); g.lineTo(cx + s * 0.18, cy - s * 0.6); g.lineTo(cx + s * 0.62, cy - s * 0.32); g.lineTo(cx + s * 0.46, cy - s * 0.08); g.lineTo(cx + s * 0.3, cy - s * 0.18); g.lineTo(cx + s * 0.56, cy + s * 0.86); g.lineTo(cx - s * 0.56, cy + s * 0.86); g.lineTo(cx - s * 0.3, cy - s * 0.18); g.lineTo(cx - s * 0.46, cy - s * 0.08); g.lineTo(cx - s * 0.62, cy - s * 0.32); g.closePath(); g.fill(); g.fillStyle = 'rgba(255,255,255,0.45)'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(cx + ((i % 3) - 1) * s * 0.22, cy + (Math.floor(i / 3) * 0.26 + 0.06) * s, s * 0.05, 0, TAU); g.fill(); } },
  deer(g, cx, cy, s, col) { g.fillStyle = col || '#ffffff'; g.beginPath(); for (const [x, y] of DEER_LINE) g.lineTo(cx + x * s, cy - y * s); g.closePath(); g.fill(); },
};
// トナカイの横向きの形（イルミネーションと壁画で共通。xは前が＋、yは上が＋）
const DEER_LINE = [[-0.62, 0.1], [-0.72, 0.24], [-0.6, 0.2], [-0.5, 0.22], [0.1, 0.2], [0.26, 0.46], [0.3, 0.66], [0.2, 0.74], [0.12, 0.96], [0.02, 1.12], [0.16, 1.02], [0.2, 1.2], [0.24, 0.98], [0.28, 0.78], [0.36, 0.78], [0.42, 0.96], [0.36, 1.16], [0.5, 1.02], [0.6, 1.14], [0.52, 0.94], [0.44, 0.76], [0.62, 0.62], [0.64, 0.54], [0.44, 0.52], [0.36, 0.3], [0.34, 0.04], [0.3, -0.08], [0.46, -0.3], [0.34, -0.58], [0.28, -0.58], [0.36, -0.3], [0.18, -0.12], [0.1, -0.36], [0.16, -0.6], [0.08, -0.6], [0, -0.34], [0.04, -0.08], [-0.36, -0.08], [-0.4, -0.3], [-0.54, -0.6], [-0.6, -0.58], [-0.5, -0.28], [-0.52, -0.1], [-0.66, -0.3], [-0.8, -0.54], [-0.86, -0.5], [-0.74, -0.24]];

// ポスターの一覧（題・小さい字・背景の2色・字の色・絵）
const POSTERS = {
  green: [
    ['GREEN DAYS', '緑とくらす、週末。', '#dcebd0', '#8fc19a', '#1f4a34', (g, x, y, s) => { for (let i = 0; i < 7; i++) { const a = -1.5 + i * 0.5; ILL.leaf(g, x + Math.sin(a) * s * 0.62, y - Math.cos(a) * s * 0.35 + s * 0.2, s * 0.52, ['#2f7d52', '#4da06b', '#7cbf80'][i % 3], a); } }],
    ['COFFEE FAIR', '1F  カフェめぐり', '#f3d9b4', '#c98f5a', '#4a2a14', (g, x, y, s) => ILL.cup(g, x, y, s * 0.82)],
    ['SNEAKER WEEK', '新作ぞくぞく入荷', '#ffd23f', '#ff9f43', '#20242e', (g, x, y, s) => ILL.shoe(g, x, y, s * 0.86, '#2f6fd6')],
    ['SWEETS PARTY', 'あまい、しあわせ。', '#ffd9e2', '#ff9db4', '#8a2747', (g, x, y, s) => ILL.cake(g, x, y, s * 0.82)],
    ['CINEMA', '3F  6スクリーン', '#2b2f52', '#6a3f8f', '#ffffff', (g, x, y, s) => ILL.popcorn(g, x, y, s * 0.8)],
    ['GAME ARENA', '2F  ゲームセンター', '#1d2b64', '#2fb5d6', '#ffffff', (g, x, y, s) => ILL.pad(g, x, y, s * 0.86)],
    ['BOOK FAIR', '次の一冊に、会いに。', '#e9efe9', '#a9c6c9', '#22424a', (g, x, y, s) => ILL.books(g, x, y, s * 0.86)],
    ['NEW ARRIVAL', 'NEW STYLE 2027', '#f8efe2', '#f0c9a8', '#6a3a26', (g, x, y, s) => ILL.hanger(g, x, y, s * 0.88, '#e8795a')],
  ],
  xmas: [
    ['MERRY XMAS', 'すてきなクリスマスを', '#7a1220', '#c4283a', '#ffe9b8', (g, x, y, s) => ILL.tree(g, x, y + s * 0.02, s * 0.92)],
    ['XMAS CAKE', 'ご予約受付中！', '#ffe6ea', '#ffb3c0', '#8a1f35', (g, x, y, s) => ILL.cake(g, x, y + s * 0.2, s * 0.8, true)],
    ['GIFT FAIR', '贈りもの、見つかる。', '#0f4a31', '#1f7a4d', '#ffe9b8', (g, x, y, s) => ILL.gift(g, x, y, s * 0.78)],
    ['HELLO SANTA', 'サンタがやってくる！', '#bfe3ff', '#6fb4ea', '#123a66', (g, x, y, s) => ILL.santa(g, x, y, s * 0.86)],
    ['SNOW WORLD', '雪あそび広場', '#1b3f7a', '#4f8fd0', '#ffffff', (g, x, y, s) => ILL.snowman(g, x, y + s * 0.12, s * 0.8)],
    ['WINTER SALE', '最大 50% OFF', '#f2f6fb', '#bcd6ef', '#b01c28', (g, x, y, s) => ILL.mitten(g, x, y, s * 0.78)],
    ['CANDY SHOP', 'おかしのまほう', '#ffd9ec', '#ff9ccc', '#8a1f5a', (g, x, y, s) => ILL.candy(g, x, y, s * 0.84)],
    ['HAPPY BELLS', '鐘の音とプレゼント', '#2a1240', '#6a2f7a', '#ffe08a', (g, x, y, s) => ILL.bell(g, x, y, s * 0.84)],
  ],
};
const AREA_SIGNS = [['N', 'NORTH MALL', '北モール'], ['S', 'SOUTH MALL', '南モール'], ['W', 'WEST COURT', 'ウエストコート'], ['E', 'EAST COURT', 'イーストコート']];
// ポスター・壁画・たて長の垂れ幕・エリア看板を1枚の絵にまとめる（2048×1024の座標で描く）
function drawPosterAtlas(g, W, H, key) {
  const xm = key === 'xmas', T = THEMES[key], R = makeRng(xm ? 31 : 37);
  g.save(); g.scale(W / 2048, H / 1024);
  g.fillStyle = xm ? '#5a1520' : '#e8efe6'; g.fillRect(0, 0, 2048, 1024);
  const sprinkle = (x, y, w, h, n) => { for (let i = 0; i < n; i++) { const px = x + R.f(6, w - 6), py = y + R.f(6, h - 6); if (xm) { if (i % 4 === 0) ILL.flake(g, px, py, R.f(5, 12), 'rgba(255,255,255,0.55)', 1.6); else { g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(px, py, R.f(1, 3.2), 0, TAU); g.fill(); } } else { g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(px, py, R.f(2, 9), 0, TAU); g.fill(); } } };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const fit = (t, x, y, size, max, wt) => { g.font = `${wt || 900} ${size}px ${JP_FONT}`; const w = g.measureText(t).width; if (w > max) g.font = `${wt || 900} ${Math.floor(size * max / w)}px ${JP_FONT}`; g.fillText(t, x, y); };
  POSTERS[key].forEach((p, i) => {
    const x = i * 256;
    g.save(); g.beginPath(); g.rect(x, 0, 256, 384); g.clip();
    const gr = g.createLinearGradient(0, 0, 0, 384); gr.addColorStop(0, p[2]); gr.addColorStop(1, p[3]);
    g.fillStyle = gr; g.fillRect(x, 0, 256, 384);
    const rg = g.createRadialGradient(x + 128, 190, 10, x + 128, 190, 150); rg.addColorStop(0, 'rgba(255,255,255,0.55)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(x, 0, 256, 384);
    sprinkle(x, 0, 256, 384, 22);
    p[5](g, x + 128, 196, 112);
    g.fillStyle = p[4]; fit(p[0], x + 128, 42, 38, 230);
    fit(p[1], x + 128, 332, 21, 226, 800);
    g.fillRect(x + 98, 352, 60, 3); g.font = `800 12px ${JP_FONT}`; g.fillText('MEGA MALL', x + 128, 368);
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 3; g.strokeRect(x + 7, 7, 242, 370);
    g.restore();
  });
  // 壁画（よこ長4枚）
  for (let i = 0; i < 4; i++) {
    const x = i * 512, y = 384;
    g.save(); g.beginPath(); g.rect(x, y, 512, 256); g.clip();
    if (xm) {
      const gr = g.createLinearGradient(0, y, 0, y + 256); gr.addColorStop(0, ['#0d1b45', '#2a1240', '#0f2f45', '#3a1226'][i]); gr.addColorStop(1, ['#35609e', '#8a4a86', '#2f8a7a', '#b0485a'][i]);
      g.fillStyle = gr; g.fillRect(x, y, 512, 256);
      sprinkle(x, y, 512, 190, 60);
      g.fillStyle = '#fff3c4'; g.beginPath(); g.arc(x + (i % 2 ? 400 : 110), y + 58, 30, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.moveTo(x, y + 256); for (let q = 0; q <= 512; q += 16) g.lineTo(x + q, y + 176 + Math.sin(q * 0.013 + i) * 22); g.lineTo(x + 512, y + 256); g.fill();
      for (let k = 0; k < 9; k++) { const tx = x + 20 + k * 60 + R.f(-14, 14), ts = R.f(26, 46); g.fillStyle = ['#0f3a34', '#15493d', '#1c5a48'][k % 3]; for (const [q, w] of [[0.4, 0.62], [0, 0.48], [-0.38, 0.32]]) { g.beginPath(); g.moveTo(tx, y + 176 + (q - 0.9) * ts); g.lineTo(tx + w * ts, y + 176 + (q + 0.2) * ts); g.lineTo(tx - w * ts, y + 176 + (q + 0.2) * ts); g.fill(); } }
      g.fillStyle = '#f4f8ff'; g.beginPath(); g.moveTo(x, y + 256); for (let q = 0; q <= 512; q += 16) g.lineTo(x + q, y + 212 + Math.sin(q * 0.018 + i * 2) * 14); g.lineTo(x + 512, y + 256); g.fill();
      if (i === 0) { for (let k = 0; k < 3; k++) ILL.deer(g, x + 150 + k * 92, y + 96 - k * 10, 42, '#ffe9b8'); g.fillStyle = '#ffe9b8'; g.beginPath(); g.moveTo(x + 40, y + 88); g.quadraticCurveTo(x + 52, y + 124, x + 104, y + 118); g.lineTo(x + 100, y + 88); g.fill(); g.fillStyle = '#d9263a'; g.beginPath(); g.arc(x + 70, y + 84, 18, 0, TAU); g.fill(); }
      if (i === 1) { ILL.snowman(g, x + 130, y + 180, 62); ILL.tree(g, x + 256, y + 158, 82); ILL.snowman(g, x + 390, y + 184, 56); }
      if (i === 2) { ILL.gift(g, x + 120, y + 190, 44, '#d62f3c', '#ffe08a'); ILL.gift(g, x + 206, y + 202, 34, '#2f6fd6', '#ffffff'); ILL.santa(g, x + 310, y + 158, 78); ILL.gift(g, x + 420, y + 192, 42, '#1f8a4c', '#ffd54a'); }
      if (i === 3) { g.fillStyle = '#ffe9b8'; fit('MERRY CHRISTMAS', x + 256, y + 92, 50, 470); ILL.bell(g, x + 256, y + 170, 44); ILL.star(g, x + 60, y + 50, 16); ILL.star(g, x + 452, y + 130, 14); }
    } else {
      const base = ['#eaf3ea', '#fdf0df', '#e6f1f6', '#f1ebf6'][i], cc = [['#2f7d52', '#5aa877', '#9bcf9f', '#d6ead0'], ['#d9824a', '#f0ab6e', '#f7cf9a', '#8fb58a'], ['#2f7f9e', '#66b0c8', '#a8d6e2', '#f2c46a'], ['#7a5fa6', '#a78cc8', '#d1bfe4', '#8fc19a']][i];
      g.fillStyle = base; g.fillRect(x, y, 512, 256);
      for (let k = 0; k < 9; k++) { g.fillStyle = cc[k % 4]; g.globalAlpha = 0.8; g.beginPath(); const bx = x + R.f(-20, 512), by = y + R.f(0, 256), br = R.f(36, 92); if (k % 3 === 0) g.arc(bx, by, br, 0, Math.PI, k % 2 === 0); else g.arc(bx, by, br, 0, TAU); g.fill(); }
      g.globalAlpha = 1;
      for (let k = 0; k < 16; k++) ILL.leaf(g, x + 20 + k * 32, y + (k % 2 ? 214 : 226), R.f(26, 52), cc[k % 2], R.f(-0.5, 0.5));
      for (let k = 0; k < 5; k++) { g.strokeStyle = cc[0]; g.lineWidth = 3; g.beginPath(); g.arc(x + R.f(30, 480), y + R.f(30, 150), R.f(14, 40), 0, TAU); g.stroke(); }
      const nm = AREA_SIGNS[i]; g.fillStyle = 'rgba(255,255,255,0.88)'; rrect(g, x + 86, y + 78, 340, 88, 44); g.fill(); g.fillStyle = cc[0]; fit(nm[1], x + 256, y + 110, 40, 300); fit(nm[2], x + 256, y + 146, 20, 300, 800);
    }
    g.restore();
  }
  // たて長の垂れ幕（8枚・128×384）
  for (let i = 0; i < 8; i++) {
    const x = i * 128, y = 640;
    g.save(); g.beginPath(); g.rect(x, y, 128, 384); g.clip();
    const cols = xm ? ['#a81824', '#14593a', '#1d3f7d', '#a81824', '#7a1f5a', '#14593a', '#b8862b', '#1d3f7d'] : ['#3f8f6b', '#f4efe5', '#d9824a', '#3e86a8', '#f4efe5', '#8a6fb0', '#3f8f6b', '#e0b04a'];
    const c = cols[i], light = c === '#f4efe5', ink = light ? '#2f6b4c' : '#fff3d6';
    g.fillStyle = c; g.fillRect(x, y, 128, 384);
    if (xm) { g.fillStyle = 'rgba(255,215,120,0.9)'; g.fillRect(x + 6, y, 3, 384); g.fillRect(x + 119, y, 3, 384); [ILL.star, ILL.flake, ILL.star, ILL.flake][i % 4](g, x + 64, y + 62, 34, i % 2 ? '#ffffff' : '#ffd97a'); if (i % 2) ILL.tree(g, x + 64, y + 300, 48); else ILL.gift(g, x + 64, y + 306, 32, i % 4 ? '#ffffff' : '#1f8a4c', i % 4 ? '#d62f3c' : '#ffd97a'); }
    else { g.fillStyle = light ? 'rgba(63,143,107,0.18)' : 'rgba(255,255,255,0.16)'; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(x + R.f(0, 128), y + R.f(0, 384), R.f(20, 60), 0, TAU); g.fill(); } for (const [q, w, a] of [[52, 34, -0.6], [44, 40, 0], [54, 34, 0.6]]) ILL.leaf(g, x + 64 + a * 34, y + q + 12, w, light ? '#4d9a62' : 'rgba(255,255,255,0.9)', a); ILL.leaf(g, x + 64, y + 312, 46, light ? '#d9824a' : 'rgba(255,255,255,0.8)', 0.3); }
    g.fillStyle = ink; g.save(); g.translate(x + 64, y + 178); g.rotate(-Math.PI / 2); fit(xm ? ['MERRY XMAS', 'HAPPY WINTER'][i % 2] : ['MEGA MALL', 'GREEN & SMILE'][i % 2], 0, 0, 28, 138); g.restore();
    g.restore();
  }
  // エリアの看板（4枚・512×192）
  AREA_SIGNS.forEach(([k, en, jp], i) => {
    const x = 1024 + (i % 2) * 512, y = 640 + (i >> 1) * 192;
    g.fillStyle = hexCss(T.area[k]); g.fillRect(x, y, 512, 192);
    g.fillStyle = 'rgba(255,255,255,0.16)'; g.beginPath(); g.moveTo(x + 340, y); g.lineTo(x + 512, y); g.lineTo(x + 512, y + 192); g.lineTo(x + 250, y + 192); g.fill();
    g.fillStyle = '#ffffff'; g.textAlign = 'left'; fit(en, x + 118, y + 76, 56, 372); fit(jp, x + 120, y + 138, 34, 372, 800); g.textAlign = 'center';
    g.beginPath(); g.arc(x + 62, y + 96, 40, 0, TAU); g.fill(); g.fillStyle = hexCss(T.area[k]); g.font = `900 52px ${JP_FONT}`; g.fillText(k, x + 62, y + 99);
    if (xm) { g.fillStyle = '#ffd97a'; g.fillRect(x, y, 512, 7); g.fillRect(x, y + 185, 512, 7); }
  });
  g.restore();
}
const posterUV = (i) => { i = ((i % 8) + 8) % 8; return [i / 8 + 0.0006, 0.6255, (i + 1) / 8 - 0.0006, 0.9995]; };
const muralUV = (i) => { i = ((i % 4) + 4) % 4; return [i / 4 + 0.0006, 0.3755, (i + 1) / 4 - 0.0006, 0.6245]; };
const flagUV = (i) => { i = ((i % 8) + 8) % 8; return [i / 16 + 0.0006, 0.0005, (i + 1) / 16 - 0.0006, 0.3745]; };
const areaUV = (i) => [0.5 + (i % 2) * 0.25, 0.1875 - (i >> 1) * 0.1875 + 0.0005, 0.75 + (i % 2) * 0.25, 0.375 - (i >> 1) * 0.1875 - 0.0005];

// ---- 透ける飾りの絵（ガーランド・つらら/ツタ・リース・枝・雪の結晶・窓の飾り） 1024×1024 ----
//  上から：0=手すりのガーランド（よこ4m・たて1m） 1=ふちから垂れる飾り 2=丸い飾り4つ 3=窓の飾り2つ
function drawDecoAtlas(g, W, H, key) {
  const xm = key === 'xmas', R = makeRng(xm ? 71 : 73);
  g.save(); g.scale(W / 1024, H / 1024);
  const needles = (x, y, r, n, cols) => { g.lineCap = 'round'; for (let i = 0; i < n; i++) { const a = R.f(0, TAU), l = R.f(r * 0.7, r * 1.5), ox = x + R.f(-r, r) * 0.5, oy = y + R.f(-r, r) * 0.5; g.strokeStyle = cols[i % cols.length]; g.lineWidth = R.f(2.4, 4.4); g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + Math.cos(a) * l, oy + Math.sin(a) * l); g.stroke(); } };
  const lf = (x, y, s, a, c) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * 0.6, -s * 0.5, s, 0); g.quadraticCurveTo(s * 0.6, s * 0.5, 0, 0); g.fill(); g.restore(); };
  const fir = ['#154f2c', '#1f6d3c', '#2c8a4c', '#3da05c', '#0f3f24'], ivy = ['#2f7440', '#4a9a55', '#6cb868', '#8fcf7e', '#25602f'];
  const bow = (x, y, s, c1, c2) => { g.fillStyle = c1; for (const q of [-1, 1]) { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + q * s * 0.6, y - s * 0.9, x + q * s, y - s * 0.3); g.quadraticCurveTo(x + q * s * 0.9, y + s * 0.4, x, y); g.fill(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + q * s * 0.6, y + s * 1.25); g.lineTo(x + q * s * 0.22, y + s * 1.12); g.closePath(); g.fill(); } g.fillStyle = c2; g.beginPath(); g.arc(x, y, s * 0.24, 0, TAU); g.fill(); };
  // 0: 手すりのガーランド（左右がつながる）
  g.save(); g.beginPath(); g.rect(0, 0, 1024, 254); g.clip();
  const sag = (x) => { const t = ((x % 512) + 512) % 512 / 512; return 46 + 96 * (4 * t * (1 - t)); };
  const wrap = (x, fn) => { for (const o of [-1024, 0, 1024]) if (x + o > -90 && x + o < 1114) fn(x + o); };
  if (xm) {
    for (let x = 0; x < 1024; x += 9) wrap(x, (q) => needles(q, sag(x), 21, 9, fir));
    const bc = ['#e0283c', '#ffcf5a', '#e0283c', '#f4f7ff', '#ffcf5a', '#3f8fe0'];
    for (let i = 0; i < 26; i++) { const x = i * 39.4 + 12; wrap(x, (q) => ILL.ball(g, q, sag(x) + R.f(-12, 20), R.f(9, 14), bc[i % 6])); }
    for (const x of [0, 512]) wrap(x, (q) => bow(q, 52, 44, '#d3202f', '#ffcf5a'));
  } else {
    for (let x = 0; x < 1024; x += 13) { const n = 5; for (let k = 0; k < n; k++) { const a = R.f(0, TAU), s = R.f(22, 40), dy = R.f(-16, 22), c = ivy[R.i(0, 4)]; wrap(x, (q) => lf(q, 40 + dy, s, a, c)); } }
    for (let i = 0; i < 15; i++) { const x = i * 68 + 20, L = R.f(70, 190); for (let y = 40; y < 40 + L; y += 13) { const c = ivy[R.i(0, 4)], a = R.f(0.3, 2.8), s = R.f(17, 28), ox = Math.sin(y * 0.05 + i) * 9; wrap(x, (q) => lf(q + ox, y, s, a, c)); } }
    for (let i = 0; i < 16; i++) { const x = i * 64 + 30, y = R.f(26, 70); wrap(x, (q) => { g.fillStyle = i % 3 ? '#ffffff' : '#ffd9a0'; for (let k = 0; k < 5; k++) { const a = k * TAU / 5; g.beginPath(); g.arc(q + Math.cos(a) * 7, y + Math.sin(a) * 7, 6, 0, TAU); g.fill(); } g.fillStyle = '#f2b441'; g.beginPath(); g.arc(q, y, 4.5, 0, TAU); g.fill(); }); }
  }
  g.restore();
  // 1: ふちから垂れる飾り
  g.save(); g.beginPath(); g.rect(0, 258, 1024, 252); g.clip();
  if (xm) {
    g.fillStyle = '#eaf4ff'; g.fillRect(0, 258, 1024, 16);
    for (let i = 0; i < 26; i++) { const x = i * 39.38 + 12, L = [70, 150, 100, 200, 60, 130, 180, 90][i % 8], w = 9 + L * 0.035; wrap(x, (q) => { const gr = g.createLinearGradient(0, 270, 0, 270 + L); gr.addColorStop(0, '#f4faff'); gr.addColorStop(1, '#a9d4ff'); g.fillStyle = gr; g.beginPath(); g.moveTo(q - w, 262); g.quadraticCurveTo(q - w * 0.5, 270 + L * 0.5, q, 270 + L); g.quadraticCurveTo(q + w * 0.5, 270 + L * 0.5, q + w, 262); g.fill(); }); }
  } else {
    for (let i = 0; i < 30; i++) { const x = i * 34.1 + 8, L = [110, 200, 80, 160, 230, 100, 140][i % 7]; for (let y = 262; y < 262 + L; y += 12) { const c = ivy[R.i(0, 4)], a = R.f(0.2, 2.9), s = R.f(16, 27), ox = Math.sin(y * 0.04 + i * 1.7) * 8; wrap(x, (q) => lf(q + ox, y, s, a, c)); } }
  }
  g.restore();
  // 2: 丸い飾り4つ（リース／枝／結晶・花／星・鳥）
  const C = (i) => [i * 256 + 128, 640];
  {
    let [x, y] = C(0);
    if (xm) { for (let i = 0; i < 64; i++) { const a = i / 64 * TAU; needles(x + Math.cos(a) * 80, y + Math.sin(a) * 80, 22, 8, fir); } const bc = ['#e0283c', '#ffcf5a', '#f4f7ff']; for (let i = 0; i < 15; i++) { const a = i / 15 * TAU + 0.2; ILL.ball(g, x + Math.cos(a) * 82 + R.f(-8, 8), y + Math.sin(a) * 82 + R.f(-8, 8), R.f(9, 13), bc[i % 3]); } bow(x, y + 72, 46, '#d3202f', '#ffcf5a'); }
    else { for (let i = 0; i < 46; i++) { const a = i / 46 * TAU; for (let k = 0; k < 3; k++) lf(x + Math.cos(a) * R.f(66, 92), y + Math.sin(a) * R.f(66, 92), R.f(26, 40), a + R.f(0.6, 2.4), ivy[R.i(0, 4)]); } for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, q = x + Math.cos(a) * 82, w = y + Math.sin(a) * 82; g.fillStyle = ['#ffffff', '#ffd9a0', '#ffb7a0'][i % 3]; for (let k = 0; k < 6; k++) { const b = k * TAU / 6; g.beginPath(); g.arc(q + Math.cos(b) * 10, w + Math.sin(b) * 10, 8, 0, TAU); g.fill(); } g.fillStyle = '#f2b441'; g.beginPath(); g.arc(q, w, 6, 0, TAU); g.fill(); } }
    [x, y] = C(1);
    if (xm) { g.strokeStyle = '#4a3220'; g.lineWidth = 6; g.beginPath(); g.moveTo(x, y - 118); g.lineTo(x, y + 116); g.stroke(); for (let t = 0; t <= 1; t += 0.02) { const yy = y - 112 + t * 226, w = 112 * Math.sin(Math.min(1, t * 1.25 + 0.14) * 1.75); for (const q of [-1, 1]) { g.strokeStyle = fir[R.i(0, 4)]; g.lineWidth = R.f(5, 8); g.lineCap = 'round'; g.beginPath(); g.moveTo(x, yy - 8); g.lineTo(x + q * w, yy + 20 + R.f(-6, 6)); g.stroke(); needles(x + q * w * R.f(0.3, 0.95), yy + 12, 11, 5, fir); } } }
    else { for (let i = 0; i < 70; i++) { const a = R.f(0, TAU), r = Math.sqrt(R.r()) * 92; lf(x + Math.cos(a) * r, y + Math.sin(a) * r, R.f(24, 40), R.f(0, TAU), ivy[R.i(0, 4)]); } }
    [x, y] = C(2);
    if (xm) { ILL.flake(g, x, y, 112, '#ffffff', 11); ILL.flake(g, x, y, 60, '#bfe0ff', 6); }
    else { for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; g.fillStyle = i % 2 ? '#ffffff' : '#ffe6c4'; g.beginPath(); g.ellipse(x + Math.cos(a) * 60, y + Math.sin(a) * 60, 50, 27, a, 0, TAU); g.fill(); } g.fillStyle = '#f2b441'; g.beginPath(); g.arc(x, y, 30, 0, TAU); g.fill(); }
    [x, y] = C(3);
    if (xm) { ILL.star(g, x, y + 6, 116, '#ffcf4a'); ILL.star(g, x, y + 6, 74, '#fff0b0'); }
    else { ILL.leaf(g, x, y, 112, '#4d9a62', 0.4); }
  }
  // 3: 窓の飾り（512×256を2つ。0=下のふち 1=上のふち）
  g.save(); g.beginPath(); g.rect(0, 770, 510, 254); g.clip();
  if (xm) { g.fillStyle = '#f4f9ff'; g.beginPath(); g.moveTo(0, 1024); g.lineTo(0, 900); for (let q = 0; q <= 512; q += 8) g.lineTo(q, 946 - 56 * Math.pow(Math.abs(q - 256) / 256, 2.2) + Math.sin(q * 0.09) * 6); g.lineTo(512, 1024); g.fill(); for (let i = 0; i < 9; i++) ILL.flake(g, 34 + i * 56, R.f(800, 890), R.f(14, 30), '#ffffff'); ILL.tree(g, 92, 936, 46); ILL.snowman(g, 420, 952, 34); }
  else { for (let i = 0; i < 26; i++) ILL.leaf(g, i * 20 + 6, 1024 - R.f(0, 22), R.f(34, 78), ['#4d9a62', '#2f7d52', '#86c290', '#ffffff'][i % 4], R.f(-0.6, 0.6)); for (let i = 0; i < 6; i++) { g.fillStyle = '#ffffff'; const q = 40 + i * 86, w = R.f(850, 900); for (let k = 0; k < 6; k++) { const b = k * TAU / 6; g.beginPath(); g.arc(q + Math.cos(b) * 11, w + Math.sin(b) * 11, 8, 0, TAU); g.fill(); } } }
  g.restore();
  g.save(); g.beginPath(); g.rect(514, 770, 510, 254); g.clip();
  if (xm) { for (let q = 514; q < 1024; q += 9) needles(q, 792 + 26 * Math.sin((q - 514) / 510 * Math.PI * 3) ** 2, 15, 7, fir); for (let i = 0; i < 12; i++) { const x = 536 + i * 42; g.strokeStyle = '#d9b04a'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, 800); g.lineTo(x, 838 + (i % 3) * 26); g.stroke(); if (i % 3 === 1) ILL.star(g, x, 846 + (i % 3) * 26, 17); else ILL.ball(g, x, 850 + (i % 3) * 26, 13, ['#e0283c', '#ffcf5a', '#3f8fe0'][i % 3]); } }
  else { for (let i = 0; i < 26; i++) { const x = 520 + i * 20, L = [40, 90, 60, 130, 50][i % 5]; for (let y = 778; y < 778 + L; y += 12) lf(x + Math.sin(y * 0.05 + i) * 6, y, R.f(16, 26), R.f(0.3, 2.8), ivy[R.i(0, 4)]); } }
  g.restore();
  g.restore();
}
const DUV = { swag: [0.7525, 0.9985], drop: [0.5025, 0.747], round: (i) => [i / 4 + 0.002, 0.252, (i + 1) / 4 - 0.002, 0.498], win: (i) => [i * 0.5 + 0.003, 0.003, i * 0.5 + 0.495, 0.246] };

// ---- 床の大きな紋様（透ける絵） ----
function drawMedal(g, W, H, key) {
  const xm = key === 'xmas';
  g.save(); g.scale(W / 1024, H / 1024); g.translate(512, 512);
  const c1 = xm ? '#a81a26' : '#6f9a78', c2 = xm ? '#d9a63a' : '#b98f5f', c3 = xm ? '#fff4dc' : '#efe5d2', c4 = xm ? '#1c6b40' : '#cdb48e';
  const ringW = (r0, r1, c) => { g.fillStyle = c; g.beginPath(); g.arc(0, 0, r1, 0, TAU); g.arc(0, 0, r0, 0, TAU, true); g.fill(); };
  ringW(486, 506, c2); ringW(470, 480, c1); ringW(330, 340, c2);
  for (let i = 0; i < 16; i++) { g.save(); g.rotate(i * TAU / 16); g.fillStyle = i % 2 ? c1 : c4; g.beginPath(); g.moveTo(0, -466); g.lineTo(46, -372); g.lineTo(0, -342); g.lineTo(-46, -372); g.closePath(); g.fill(); g.fillStyle = c2; g.beginPath(); g.moveTo(0, -446); g.lineTo(22, -378); g.lineTo(0, -358); g.lineTo(-22, -378); g.closePath(); g.fill(); g.restore(); }
  for (let i = 0; i < 16; i++) { g.save(); g.rotate((i + 0.5) * TAU / 16); if (xm) ILL.flake(g, 0, -430, 27, c3, 5); else ILL.leaf(g, 0, -430, 27, c1); g.restore(); }
  for (let i = 0; i < 8; i++) { g.save(); g.rotate(i * TAU / 8); g.fillStyle = i % 2 ? c4 : c1; g.beginPath(); g.moveTo(0, -326); g.lineTo(62, -110); g.lineTo(0, -60); g.closePath(); g.fill(); g.fillStyle = i % 2 ? c2 : c3; g.beginPath(); g.moveTo(0, -326); g.lineTo(-62, -110); g.lineTo(0, -60); g.closePath(); g.fill(); g.restore(); }
  ringW(212, 226, c2); ringW(0, 96, c1); ringW(84, 92, c2);
  if (xm) ILL.flake(g, 0, 0, 74, c3, 10); else for (let i = 0; i < 6; i++) { g.save(); g.rotate(i * TAU / 6); ILL.leaf(g, 0, -38, 34, c3); g.restore(); }
  g.restore();
}
// ---- 夜空（天窓の上）・夜の街（窓の外）・雪の地面 ----
function drawNightSky(g, w) {
  const R = makeRng(88);
  g.fillStyle = '#0a1230'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 26; i++) { const x = R.f(0, w), y = R.f(0, w), r = R.f(w * 0.12, w * 0.3), c = ['40,90,150', '30,120,120', '70,60,140', '24,60,120'][i % 4]; for (const ox of [-w, 0, w]) for (const oy of [-w, 0, w]) { if (x + ox + r < 0 || x + ox - r > w || y + oy + r < 0 || y + oy - r > w) continue; const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); gr.addColorStop(0, `rgba(${c},0.22)`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2); } }
  for (let i = 0; i < 520; i++) { const x = R.f(3, w - 3), y = R.f(3, w - 3), s = R.r() < 0.06 ? R.f(1.6, 2.6) : R.f(0.5, 1.3); g.fillStyle = `rgba(${R.pick(['255,255,255', '200,225,255', '255,236,200'])},${R.f(0.5, 1)})`; g.beginPath(); g.arc(x, y, s * w / 512, 0, TAU); g.fill(); }
}
function drawNightCity(g, w, h) {
  const R = makeRng(89);
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#070d26'); gr.addColorStop(0.6, '#1b2a5a'); gr.addColorStop(0.88, '#4a4a7c'); gr.addColorStop(1, '#8a6a7c'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(255,255,255,${R.f(0.3, 0.95)})`; g.fillRect(R.f(0, w), R.f(0, h * 0.7), R.f(0.8, 2), R.f(0.8, 2)); }
  g.fillStyle = '#fff6d6'; g.beginPath(); g.arc(w * 0.72, h * 0.2, 20, 0, TAU); g.fill(); g.fillStyle = '#101a40'; g.beginPath(); g.arc(w * 0.72 + 9, h * 0.2 - 5, 17, 0, TAU); g.fill();
  for (let i = 0; i < 60; i++) { const bx = R.f(-10, w), bw = R.f(18, 52), bh = R.f(30, 150), by = h - 18 - bh; g.fillStyle = ['#141c3c', '#1a2348', '#10172f'][i % 3]; g.fillRect(bx, by, bw, bh); for (let yy = by + 5; yy < h - 22; yy += 7) for (let xx = bx + 4; xx < bx + bw - 4; xx += 6) if (R.r() < 0.42) { g.fillStyle = R.pick(['#ffd98a', '#ffe9bb', '#ffb45a', '#cfe4ff']); g.fillRect(xx, yy, 3, 3.6); } }
  g.fillStyle = '#e8eefc'; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, h - 20 + Math.sin(x * 0.02) * 5); g.lineTo(w, h); g.fill();
}
function drawSnowGround(g, w) {
  const R = makeRng(90);
  g.fillStyle = '#eef3fb'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${R.pick(['255,255,255', '200,214,238'])},${R.f(0.2, 0.6)})`; g.beginPath(); g.arc(R.f(0, w), R.f(0, w), R.f(0.6, 3), 0, TAU); g.fill(); }
}
// テーマごとの絵（一度描いたら使い回す）
const themeTex = {};
function themeTextures(key) {
  if (themeTex[key]) return themeTex[key];
  const k = settings.quality === 'low' ? 0.5 : 1, o = {};
  const fin = (t) => { t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = settings.quality === 'low' ? 2 : 4; return t; };
  o.poster = fin(canvasTex(2048 * k, 1024 * k, (g, w, h) => drawPosterAtlas(g, w, h, key)));
  o.deco = fin(canvasTex(1024 * k, 1024 * k, (g, w, h) => drawDecoAtlas(g, w, h, key), { repeat: true }));
  o.deco.wrapT = THREE.ClampToEdgeWrapping;
  o.medal = fin(canvasTex(1024 * k, 1024 * k, (g, w, h) => drawMedal(g, w, h, key)));
  if (key === 'xmas') {
    o.skylight = fin(canvasTex(1024 * k, 1024 * k, (g, w) => drawNightSky(g, w), { repeat: true }));
    o.sky = canvasTex(1024, 512, drawNightCity);
    o.grass = canvasTex(256, 256, (g, w) => drawSnowGround(g, w), { repeat: true });
  } else { o.skylight = TEX.clouds; o.sky = TEX.sky; o.grass = TEX.grass; }
  return (themeTex[key] = o);
}

// ---- 飾りの形をためる入れ物（階で分けず、x方向だけで分けて描画回数をおさえる） ----
const lowQ = () => settings.quality === 'low';   // 画質「低」の時は、飾りの数と細かさを減らす
class ThemeBuilder extends Builder { b(mat, f, x) { return super.b(mat, 0, x); } }
let TB = null;                       // いま組み立て中のテーマの形
const LP = { a: [] };                // 電飾の粒 [x,y,z,大きさ,色,点滅の速さ]
const themeState = { key: '', group: null, lights: null, snow: null, train: null, hats: [], spin: [], built: false, hemi: null, sun: null };
const light = (x, y, z, s, col, sp) => { LP.a.push([x, y, z, s, col, sp === undefined ? 1 : sp]); };
// x方向に長い物を、描画のまとまり（62mごと）で切って作る
function splitX(a, b, fn) { let s = a; for (let k = 1; k < 8 && s < b; k++) { const e = k * 62 - 8; if (e <= s) continue; const q = Math.min(b, e); fn(s, q); s = q; } if (s < b) fn(s, b); }
const picQuad = (mat, uv, x, y, z, nx, nz, w, h) => signQuad(TB, { mat, uv }, 0, x, y, z, nx, nz, w, h);
// 額ぶちつきのポスター・壁画
function framed(uv, x, y, z, nx, nz, w, h, col) {
  const t = 0.06, d = 0.05, ex = Math.abs(nz) * (w / 2 + t), ez = Math.abs(nx) * (w / 2 + t);
  const ax = x - nx * 0.02, az = z - nz * 0.02;
  box(TB, 'lam', 0, nx ? Math.min(ax, ax + nx * d) : x - ex, y - h / 2 - t, nz ? Math.min(az, az + nz * d) : z - ez, nx ? Math.max(ax, ax + nx * d) : x + ex, y + h / 2 + t, nz ? Math.max(az, az + nz * d) : z + ez, col, { ao: 0.9 });
  picQuad('poster', uv, x + nx * 0.036, y, z + nz * 0.036, nx, nz, w, h);
}
const ledX = (x0, x1, y, z, w, down) => splitX(x0, x1, (a, b) => face(TB.b('basic', 0, (a + b) / 2), [[a, y, z - w], [b, y, z - w], [b, y, z + w], [a, y, z + w]], [0, down === false ? 1 : -1, 0], 0xffffff));
const ledZ = (z0, z1, y, x, w) => face(TB.b('basic', 0, x), [[x - w, y, z0], [x + w, y, z0], [x + w, y, z1], [x - w, y, z1]], [0, -1, 0], 0xffffff);
// 床の帯は、細長い1枚の面にすると足もとで計算が乱れてちらつきやすいので、8mくらいごとに区切る
const floorRect = (mat, x0, z0, x1, z1, y, col, s) => splitX(x0, x1, (xa, xb) => {
  const bt = TB.b(mat, 0, (xa + xb) / 2), nx = Math.max(1, Math.ceil((xb - xa) / 8)), nz = Math.max(1, Math.ceil((z1 - z0) / 8));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = xa + (xb - xa) * i / nx, b = xa + (xb - xa) * (i + 1) / nx, c = z0 + (z1 - z0) * j / nz, d = z0 + (z1 - z0) * (j + 1) / nz;
    face(bt, [[a, y, c], [b, y, c], [b, y, d], [a, y, d]], [0, 1, 0], col, [[a * s, c * s], [b * s, c * s], [b * s, d * s], [a * s, d * s]]);
  }
});

// ---- 床：エリア色の帯・まんなかの長いじゅうたん（Aは木の道）・大きな紋様 ----
function themeFloors(T) {
  const { cx, cz } = PLAZA;
  const medal = (f, x, z, r, r0) => {
    const y = LEVEL[f] + 0.01, seg = 64, bt = TB.b('medal', 0, x), k = 0.5 / r;
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * TAU, a1 = (i + 1) / seg * TAU, p = (rr, a) => [x + Math.cos(a) * rr, y, z + Math.sin(a) * rr], u = (q) => [0.5 + (q[0] - x) * k, 0.5 - (q[2] - z) * k];
      const P = [p(r0, a0), p(r, a0), p(r, a1), p(r0, a1)];
      if (r0 > 0.01) face(bt, P, [0, 1, 0], 0xffffff, P.map(u)); else triN(bt, [P[1], P[2], [x, y, z]], [0, 1, 0], 0xffffff, [u(P[1]), u(P[2]), [0.5, 0.5]]);
    }
  };
  const lane = (f, x0, z0, x1, z1, alongX) => {
    const y = LEVEL[f] + 0.006, e = 0.13, col = f === 0 ? T.runner : T.runner2;
    floorRect('runner', x0, z0, x1, z1, y, col, 1 / 2.4);
    if (alongX) for (const z of [z0 + 0.16, z1 - 0.16 - e]) floorRect('trim', x0, z, x1, z + e, y + 0.002, T.trim, 1 / 2.4);
    else for (const x of [x0 + 0.16, x1 - 0.16 - e]) floorRect('trim', x, z0, x + e, z1, y + 0.002, T.trim, 1 / 2.4);
  };
  for (let f = 0; f < FLOORS; f++) {
    const y = LEVEL[f] + 0.004;
    const ring = (r0, r1, col) => shapeFlat(TB, 'decal', 0, circlePts(cx, cz, r1, 96), [circlePts(cx, cz, r0, 96)], y + 0.001, true, col, 1 / 2.4);
    ring(23.0, 24, T.ring[0]); ring(22.6, 22.8, T.ring[1]);
    if (f > 0) ring(16.7, 17.3, T.ring[2]);
    // 店の前の帯（エリアの色）
    for (const [x0, x1, z] of [[72, 378, 20.45], [72, 378, 31.05]]) { floorRect('decal', x0, z, x1, z + 0.5, y, T.band, 1 / 2.4); floorRect('trim', x0, z + 0.17, x1, z + 0.33, y + 0.002, T.area.N, 1 / 2.4); }
    for (const [x0, x1, z] of [[142, 378, 76.45], [142, 378, 87.05]]) { floorRect('decal', x0, z, x1, z + 0.5, y, T.band, 1 / 2.4); floorRect('trim', x0, z + 0.17, x1, z + 0.33, y + 0.002, T.area.S, 1 / 2.4); }
    if (f === 0) {
      lane(0, 72, 24.1, 388, 27.9, true); lane(0, 142, 80.1, 388, 83.9, true);
      lane(0, 390.1, 28.2, 393.9, 107, false);
    } else {
      lane(f, 72, 21.25, 380, 22.85, true); lane(f, 72, 29.15, 380, 30.75, true);
      lane(f, 142, 77.25, 380, 78.85, true); lane(f, 142, 85.15, 380, 86.75, true);
    }
    // 横の通路
    for (const r of RUNGS) { const m = (r[0] + r[1]) / 2; lane(f, m - 1.7, 32.2, m + 1.7, 75.8, false); }
  }
  medal(0, cx, cz, 16.2, 6.4);
  for (let f = 0; f < FLOORS; f++) { medal(f, 93.5, 45.5, 5.6, 0); medal(f, 392, 36.5, 5.2, 0); medal(f, 392, 71.5, 5.2, 0); }
}

// ---- 天井：木のルーバー・光のライン・丸いリング照明 ----
function ringLamp(x, y, z, r, o) {
  o = o || {};
  const seg = o.seg || 40, w = o.w || 0.16, h = o.h || 0.16, tilt = o.tilt || 0, ph = o.ph || 0, col = o.col || 0xf3efe8;
  const mt = TB.b(o.mat || 'lam', 0, x), lt = TB.b('basic', 0, x);
  const p = (rr, a, dy) => [x + Math.cos(a) * rr, y + dy + Math.cos(a - ph) * tilt * r, z + Math.sin(a) * rr];
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * TAU, a1 = (i + 1) / seg * TAU, am = (a0 + a1) / 2, n = [Math.cos(am), 0, Math.sin(am)], m = [-n[0], 0, -n[2]];
    face(mt, [p(r + w, a0, 0), p(r + w, a1, 0), p(r + w, a1, h), p(r + w, a0, h)], n, col);
    face(mt, [p(r - w, a0, 0), p(r - w, a1, 0), p(r - w, a1, h), p(r - w, a0, h)], m, col);
    face(mt, [p(r - w, a0, h), p(r - w, a1, h), p(r + w, a1, h), p(r + w, a0, h)], [0, 1, 0], col);
    face(lt, [p(r - w, a0, 0), p(r - w, a1, 0), p(r + w, a1, 0), p(r + w, a0, 0)], [0, -1, 0], o.light || 0xffffff);
  }
  const top = o.top || y + 1;
  for (let k = 0; k < 4; k++) { const a = ph + (k + 0.5) * TAU / 4, q = p(r, a, h); rod(TB, 'metal', 0, q, [q[0], top, q[2]], 0.02, 0.02, 0x8d9299); }
}
function themeCeilings(T) {
  const slatX = (x0, x1, z, y) => splitX(x0, x1, (a, b) => box(TB, 'wood', 0, a, y - 0.16, z - 0.035, b, y, z + 0.035, T.woodTint, { uvs: 1 / 2.4, ao: 0.8, skip: 'twe' }));
  for (let f = 0; f < FLOORS; f++) {
    const y = ceilY(f), top = f === 2;
    for (const [x0, x1, za, zb] of [[70, 380, 20, 32], [140, 380, 76, 88]]) {
      ledX(x0, x1, y - 0.016, za + 0.42, 0.045); ledX(x0, x1, y - 0.016, zb - 0.42, 0.045);
      const n = top ? 3 : 6, s0 = top ? 1.78 : 2.05;
      for (let i = 0; i < n; i += lowQ() ? 2 : 1) { slatX(x0, x1, za + s0 + i * 0.22, y); slatX(x0, x1, zb - s0 - i * 0.22, y); }
    }
    for (const r of RUNGS) {
      const m = (r[0] + r[1]) / 2;
      for (let i = -4; i <= 4; i += lowQ() ? 2 : 1) box(TB, 'wood', 0, m + i * 0.3 - 0.04, y - 0.18, 32.1, m + i * 0.3 + 0.04, y, 75.9, T.woodTint, { uvs: 1 / 2.4, ao: 0.8, skip: 'tns' });
      ledZ(32.1, 75.9, y - 0.012, m - 1.55, 0.05); ledZ(32.1, 75.9, y - 0.012, m + 1.55, 0.05);
    }
    // センターコートの天井のふち（木の輪と光の輪）
    for (const [r, h] of top ? [[18.5, 0.3], [18.9, 0.22]] : [[17.5, 0.26], [17.9, 0.22], [18.3, 0.18]]) {
      ringWall(TB, 'wood', 0, PLAZA.cx, PLAZA.cz, r + 0.06, y - h, y, 72, T.woodTint); ringWall(TB, 'wood', 0, PLAZA.cx, PLAZA.cz, r - 0.06, y - h, y, 72, T.woodTint, true);
      annulus(TB, 'wood', 0, PLAZA.cx, PLAZA.cz, r - 0.06, r + 0.06, y - h, 72, T.woodDark, false);
    }
    annulus(TB, 'basic', 0, PLAZA.cx, PLAZA.cz, 19.35, 19.5, y - 0.012, 96, 0xffffff, false);
    // 広いコートのリング照明
    const rl = (x, z, r) => ringLamp(x, y - 0.95, z, r, { top: y, mat: 'wood', col: T.woodTint, w: 0.13 });
    for (const [x, z, r] of [[80, 34.5, 1.5], [92, 44, 2.4], [103, 47, 1.5], [116, 66, 1.6], [122, 76, 2.4], [131, 84, 1.6]]) rl(x, z, r);
    if (!top) for (const [x, z, r] of [[388, 30, 2.0], [397, 38, 1.5], [387, 66, 1.5], [397, 72, 2.2], [387, 82, 1.7], [392, 98, 2.4]]) rl(x, z, r); else rl(392, 98, 2.4);
  }
}

// ---- 柱：腰まわりの木・光の輪・エリア色の帯 ----
function themeColumns(T, X) {
  const sg = lowQ() ? 12 : 20;
  for (const [x, z] of COLUMNS.concat(PLAZA_COLS)) {
    const pl = Math.hypot(x - PLAZA.cx, z - PLAZA.cz) < 20, ac = pl ? T.area.P : x > 380 ? T.area.E : z < 50 ? T.area.N : T.area.S;
    for (let f = 0; f < FLOORS; f++) {
      if (![[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].some(([dx, dz]) => cellCode(f, x + dx, z + dz) === C_WALK)) continue;
      const y = LEVEL[f], yc = ceilY(f);
      ringWall(TB, 'wood', 0, x, z, 0.437, y + 0.11, y + 2.25, sg, T.woodTint);
      ringWall(TB, 'lam', 0, x, z, 0.446, y + 2.25, y + 2.5, sg, ac); annulus(TB, 'lam', 0, x, z, 0.42, 0.446, y + 2.5, sg, ac, true);
      ringWall(TB, 'basic', 0, x, z, 0.452, y + 2.52, y + 2.56, sg, 0xffffff);
      if (yc < ROOF - 1 || cellCode(2, x, z) !== C_VOID) { ringWall(TB, 'lam', 0, x, z, 0.56, yc - 0.12, yc, sg, 0xf7f3ec); annulus(TB, 'basic', 0, x, z, 0.44, 0.54, yc - 0.122, sg, 0xffffff, false); }
      if (X) {
        // ツリー色のモールと電飾をらせんに巻く
        const pts = []; const m = lowQ() ? 16 : 20, rr = lowQ() ? 0.54 : 0.51; for (let i = 0; i <= m; i++) { const t = i / m, a = t * TAU * 2.6 + x; pts.push([x + Math.cos(a) * rr, y + 0.35 + t * 1.85, z + Math.sin(a) * rr]); }
        tubeW(TB, 'lam', 0, pts, 0.055, 3, 0x1f6b3c);
        for (let i = 0; i < 24; i++) { const t = i / 24, a = t * TAU * 2.6 + x; light(x + Math.cos(a) * 0.57, y + 0.37 + t * 1.85, z + Math.sin(a) * 0.57, 0.1, i % 5 === 0 ? 0xff5a4a : 0xffc873, 1.2); }
      } else if (f === 0 && !pl) {
        for (const a of [0.8, 2.4, 4.0, 5.5]) picQuad('deco', DUV.round(1), x + Math.cos(a) * 0.5, y + 2.75, z + Math.sin(a) * 0.5, Math.cos(a), Math.sin(a), 0.9, 0.8);
      }
    }
  }
}

// ---- 広い壁：腰板・ポスター・木の縦格子・壁画 ----
function featureWall(T, X, f, x, nx, z0, z1, o) {
  o = o || {};
  const y = LEVEL[f], yc = ceilY(f), H = yc - y, n = nx > 0 ? 1 : -1, area = T.area[o.area || 'P'];
  const door = o.door ? [52.7, 55.3] : null;
  const segs = door && door[0] > z0 && door[1] < z1 ? [[z0, door[0]], [door[1], z1]] : [[z0, z1]];
  for (const [a, b] of segs) {
    // うすい色の塗り分け＋木の腰板＋光のライン
    face(TB.b('lam', 0, x), [[x + n * 0.012, y + 0.95, a], [x + n * 0.012, y + 0.95, b], [x + n * 0.012, yc, b], [x + n * 0.012, yc, a]], [n, 0, 0], [wallCol(area, T), wallCol(area, T), lc(T.wallTint), lc(T.wallTint)]);
    box(TB, 'wood', 0, x, y + 0.1, a, x + n * 0.035, y + 0.92, b, T.woodTint, { uvs: 1 / 2.4, ao: 0.85 });
    box(TB, 'lam', 0, x, y, a, x + n * 0.045, y + 0.1, b, 0x4a4038, { ao: 1 });
    box(TB, 'lam', 0, x, y + 0.92, a, x + n * 0.06, y + 0.985, b, 0xf6f1e8, { ao: 1 });
    face(TB.b('basic', 0, x), [[x + n * 0.02, y + 0.988, a], [x + n * 0.05, y + 0.988, a], [x + n * 0.05, y + 0.988, b], [x + n * 0.02, y + 0.988, b]], [0, 1, 0], 0xffffff);
    face(TB.b('basic', 0, x), [[x + n * 0.05, yc - 0.012, a], [x + n * 0.14, yc - 0.012, a], [x + n * 0.14, yc - 0.012, b], [x + n * 0.05, yc - 0.012, b]], [0, -1, 0], 0xffffff);
  }
  const fins = (zc, m) => { for (let i = 0; i < m; i++) { const q = zc + (i - (m - 1) / 2) * 0.24; box(TB, 'wood', 0, x, y + 0.99, q - 0.035, x + n * 0.09, yc - 0.03, q + 0.035, i % 2 ? T.woodTint : T.woodDark, { uvs: 1 / 2.4, ao: 0.85, skip: 'tb' }); } };
  const hp = Math.min(3.15, H - 1.75), wp = hp * 2 / 3, yp = y + 1.32 + hp / 2;
  let k = o.start || 0;
  const span = (a, b) => {
    const m = Math.max(1, Math.round((b - a) / 5.8)), w = (b - a) / m;
    for (let i = 0; i < m; i++) { const c = a + (i + 0.5) * w; framed(posterUV(k++), x + n * 0.02, yp, c, n, 0, wp, hp, X ? 0xc99a3c : 0x5c4630); if (i < m - 1) fins(c + w / 2, 7); if (X) picQuad('deco', DUV.round(0), x + n * 0.1, yp, c + w / 2, n, 0, 1.35, 1.35); }
    fins(a + 0.45, 3); fins(b - 0.45, 3);
  };
  if (o.mural) {
    const c = o.mural[0], w = o.mural[1], h = Math.min(3.4, H - 1.6);
    if (c - w / 2 - z0 > 3) span(z0, c - w / 2 - 0.3);
    framed(muralUV(o.pic || 0), x + n * 0.02, y + 1.25 + h / 2, c, n, 0, Math.min(w, h * 2), h, X ? 0xc99a3c : 0xf4efe5);
    if (z1 - c - w / 2 > 3) span(c + w / 2 + 0.3, z1);
  } else for (const [a, b] of segs) if (b - a > 2.5) span(a, b);
}
// 壁の下のほうの色（エリアの色を、少しだけ壁の色にまぜてやわらかくする）
function wallCol(area, T) { const a = lc(area), b = lc(T.wallTint); return [0, 1, 2].map((i) => lerp(a[i], b[i], 0.16)); }
// z方向を向いた壁（トイレの入口の左右など）
function featureWallZ(T, X, f, z, nz, x0, x1, o) {
  const y = LEVEL[f], yc = ceilY(f), area = T.area[o.area || 'P'], cx = (x0 + x1) / 2, H = yc - y;
  const slab = (mat, a, b, ya, yb, d, c, op) => box(TB, mat, 0, a, ya, Math.min(z, z + nz * d), b, yb, Math.max(z, z + nz * d), c, op);
  face(TB.b('lam', 0, cx), [[x0, y + 0.95, z + nz * 0.012], [x1, y + 0.95, z + nz * 0.012], [x1, yc, z + nz * 0.012], [x0, yc, z + nz * 0.012]], [0, 0, nz], [wallCol(area, T), wallCol(area, T), lc(T.wallTint), lc(T.wallTint)]);
  slab('wood', x0, x1, y + 0.1, y + 0.92, 0.035, T.woodTint, { uvs: 1 / 2.4, ao: 0.85 }); slab('lam', x0, x1, y, y + 0.1, 0.045, 0x4a4038, { ao: 1 }); slab('lam', x0, x1, y + 0.92, y + 0.985, 0.06, 0xf6f1e8, { ao: 1 });
  face(TB.b('basic', 0, cx), [[x0, yc - 0.012, z + nz * 0.05], [x1, yc - 0.012, z + nz * 0.05], [x1, yc - 0.012, z + nz * 0.14], [x0, yc - 0.012, z + nz * 0.14]], [0, -1, 0], 0xffffff);
  const hp = Math.min(3.0, H - 1.75), wp = hp * 2 / 3;
  framed(posterUV(o.start || 0), cx, y + 1.3 + hp / 2, z + nz * 0.02, 0, nz, wp, hp, X ? 0xc99a3c : 0x5c4630);
  for (const sg of [-1, 1]) for (let i = 0; i < 3; i++) { const q = cx + sg * (x1 - x0) / 2 - sg * (0.2 + i * 0.24); if (Math.abs(q - cx) < wp / 2 + 0.2) continue; slab('wood', q - 0.035, q + 0.035, y + 0.99, yc - 0.03, 0.09, i % 2 ? T.woodDark : T.woodTint, { uvs: 1 / 2.4, ao: 0.85, skip: 'tb' }); }
}
function themeWalls(T, X) {
  const e = 0.105;
  // トイレの入口の左右
  PTAG = 'K';
  wcs.forEach((w, i) => { if (w.inAnchor) return; const z = w.zf - w.s * 0.005, ar = w.x0 >= 380 ? 'E' : w.zf < 50 ? 'N' : 'S'; featureWallZ(T, X, w.f, z, -w.s, w.x0 + 0.1, w.x0 + w.doorU0, { start: i * 2, area: ar }); featureWallZ(T, X, w.f, z, -w.s, w.x0 + w.doorU1, w.x1 - 0.1, { start: i * 2 + 1, area: ar }); });
  PTAG = '';
  // 出入口のホール・東の休けい所・北東のエレベーターホール
  for (const [x, nx, z0, z1, k] of [[226 + e, 1, 0.6, 19.4, 'N'], [234 - e, -1, 0.6, 19.4, 'N'], [256 + e, 1, 88.6, 107.4, 'S'], [264 - e, -1, 88.6, 107.4, 'S'], [140 - e, -1, 88.6, 107.4, 'W']]) featureWall(T, X, 0, x, nx, z0, z1, { start: (x | 0) % 8, area: k });
  for (let f = 0; f < FLOORS; f++) {
    if (f < 2) featureWall(T, X, f, 380 + e, 1, 88.4, 107.4, { start: f + 1, area: 'E' });
    featureWall(T, X, f, 404 - e, -1, 88.4, 107.4, { start: f + 4, area: 'E' });
    featureWall(T, X, f, 392 + e, 1, 0.4, 19.6, { start: f + 5, area: 'E' }); featureWall(T, X, f, 404 - e, -1, 0.4, 19.6, { start: f + 2, area: 'E' });
  }
  for (let f = 0; f < FLOORS; f++) {
    featureWall(T, X, f, 166 + e, 1, 32.2, 75.8, { mural: [54, 7.2], pic: f, start: f, area: 'P' });
    featureWall(T, X, f, 214 - e, -1, 32.2, 75.8, { mural: [54, 7.2], pic: f + 1, start: f + 4, area: 'P' });
    RUNGS.forEach((r, i) => { const ar = i % 2 ? 'S' : 'N'; featureWall(T, X, f, r[0] + e, 1, 32.2, 75.8, { door: true, start: i * 3 + f, area: ar }); featureWall(T, X, f, r[1] - e, -1, 32.2, 75.8, { door: true, start: i * 3 + f + 4, area: ar }); });
    featureWall(T, X, f, 380 + e, 1, 32.2, 75.8, { mural: [54, 7.2], pic: 3 - f, start: f + 2, area: 'E' });
    if (f !== 1) { featureWall(T, X, f, 404 - e, -1, 30.3, 49.7, { start: f, area: 'E' }); featureWall(T, X, f, 404 - e, -1, 58.3, 77.7, { start: f + 3, area: 'E' }); }
    // ウエストコートの植え込みの奥の壁
    featureWall(T, X, f, 117 - e, -1, 32.2, 49.8, { mural: [41, 7], pic: f + 2, start: f + 1, area: 'W' });
    featureWall(T, X, f, 140 - e, -1, 58.2, 75.8, { mural: [67, 7], pic: f, start: f + 5, area: 'W' });
    if (f !== 2 || true) featureWall(T, X, f, 70 + e, 1, f === 2 ? 31.2 : 31.2, 37.6, { start: f + 6, area: 'W' });
    // 西のエレベーターの塔（木の格子とエリア看板）
    const y = LEVEL[f], yc = ceilY(f), x0 = 83 - EV_HALF, x1 = 83 + EV_HALF, z0 = 39 - EV_HALF, z1 = 39 + EV_HALF;
    for (let i = 0; i < 13; i += lowQ() ? 2 : 1) { const q = -EV_HALF + 0.13 + i * (EV_HALF * 2 - 0.26) / 12, c = i % 2 ? T.woodTint : T.woodDark; for (const [xa, za, xb, zb] of [[83 + q - 0.04, z0 - 0.07, 83 + q + 0.04, z0], [83 + q - 0.04, z1, 83 + q + 0.04, z1 + 0.07], [x0 - 0.07, 39 + q - 0.04, x0, 39 + q + 0.04]]) box(TB, 'wood', 0, xa, y + 0.02, za, xb, yc - 0.02, zb, c, { uvs: 1 / 2.4, ao: 0.85, skip: 'tb' }); }
    for (const [nx, nz] of [[0, -1], [0, 1], [-1, 0]]) framed(areaUV(2), 83 + nx * (EV_HALF + 0.1), y + 3.4, 39 + nz * (EV_HALF + 0.1), nx, nz, 2.7, 1.01, X ? 0xc99a3c : 0xf4efe5);
    picQuad('poster', areaUV(2), x1 + 0.03, y + 3.4, 39, 1, 0, 2.4, 0.9);
  }
}

// ---- 通路のアーチ（光のトンネル） ----
function themeArches(T, X) {
  for (const r of RUNGS) for (let f = 0; f < FLOORS; f++) {
    const y = LEVEL[f], yc = ceilY(f), xa = r[0] + 0.1, xb = r[1] - 0.1;
    for (const z of [34.6, 41.4, 48.2, 59.8, 66.6, 73.4]) {
      const c = X ? 0xe8d3a8 : T.woodTint, mt = X ? 'lam' : 'wood', o = { uvs: 1 / 2.4, ao: 0.9 };
      box(TB, mt, 0, xa, y, z - 0.17, xa + 0.13, yc - 0.2, z + 0.17, c, o); box(TB, mt, 0, xb - 0.13, y, z - 0.17, xb, yc - 0.2, z + 0.17, c, o); box(TB, mt, 0, xa, yc - 0.2, z - 0.17, xb, yc, z + 0.17, c, o);
      const lt = TB.b('basic', 0, xa);
      face(lt, [[xa + 0.134, y + 0.05, z - 0.04], [xa + 0.134, y + 0.05, z + 0.04], [xa + 0.134, yc - 0.2, z + 0.04], [xa + 0.134, yc - 0.2, z - 0.04]], [1, 0, 0], 0xffffff);
      face(lt, [[xb - 0.134, y + 0.05, z - 0.04], [xb - 0.134, y + 0.05, z + 0.04], [xb - 0.134, yc - 0.2, z + 0.04], [xb - 0.134, yc - 0.2, z - 0.04]], [-1, 0, 0], 0xffffff);
      face(lt, [[xa, yc - 0.204, z - 0.04], [xb, yc - 0.204, z - 0.04], [xb, yc - 0.204, z + 0.04], [xa, yc - 0.204, z + 0.04]], [0, -1, 0], 0xffffff);
      for (const s of [-1, 1]) picQuad('deco', DUV.round(X ? 0 : 1), (xa + xb) / 2, yc - 0.55, z + s * 0.19, 0, s, 1.3, 1.3);
      if (X) { const W = xb - xa; for (let i = 0; i <= 34; i++) { const t = i / 34, dy = Math.sin(t * Math.PI) * 0.55; light(xa + 0.2 + t * (W - 0.4), yc - 1.05 + dy * 0.9 - 0.1 * (i % 2), z, 0.13, i % 6 === 0 ? 0x9fd4ff : 0xffcf86, 1); } for (let i = 0; i < 13; i++) for (const q of [xa + 0.2, xb - 0.2]) light(q, y + 0.4 + i * 0.3, z, 0.1, 0xffcf86, 1); }
    }
    for (let k = 0; k < 2; k++) picQuad('poster', areaUV(k ? 1 : 0), (xa + xb) / 2, yc - 0.75, k ? 74.6 : 33.4, 0, k ? -1 : 1, 2.6, 0.97);
  }
}

// ---- お店の入口：付け柱・ふち飾り・ひさし・リース・窓の絵 ----
function themeShops(T, X) {
  let i = 0;
  for (const u of units) {
    if (u.type !== 'shop') continue;
    PTAG = pzShop(u) ? 'P' : 'K';
    i++;
    const f = u.f, y0 = LEVEL[f], yc = ceilY(f), s = u.s, zf = u.zf, x0 = u.x0, x1 = u.x1, cx = (x0 + x1) / 2, H = (u.id * 7 + i) % 5;
    const zb = (d) => zf - s * d, bx = (mat, a, ya, b, yb, d0, d1, col, o) => box(TB, mat, 0, a, ya, Math.min(zb(d0), zb(d1)), b, yb, Math.max(zb(d0), zb(d1)), col, o);
    const area = u.row[0] === 'N' ? T.area.N : T.area.S;
    // 付け柱（木・石・色の3種類）
    const pm = H < 2 ? ['wood', T.woodTint] : H < 4 ? ['stone', 0xf1ece2] : ['wood', T.woodDark];
    for (const [a, b] of [[x0 + 0.104, x0 + 0.34], [x1 - 0.34, x1 - 0.104]]) {   // 看板の帯の横の面と重ならないよう4mm内側
      bx(pm[0], a, y0 + 0.16, b, yc - 0.16, 0.02, 0.11, pm[1], { uvs: 1 / 2.4, ao: 0.88 }); bx('stone', a - 0.02, y0, b + 0.02, y0 + 0.16, 0, 0.13, 0x4b4742, { ao: 1 });
    }
    // 上のふち飾りと、看板の上下の細い金のライン
    bx('lam', x0 + 0.104, yc - 0.16, x1 - 0.104, yc, 0.05, 0.19, X ? 0xf3e6cf : 0xf8f5ee, { ao: 0.92, skip: 't' });
    bx('decal', x0 + 0.34, y0 + STORE_H + 0.02, x1 - 0.34, y0 + STORE_H + 0.07, 0.07, 0.1, T.trim2, { ao: 1 });
    bx('decal', x0 + 0.34, yc - 0.2, x1 - 0.34, yc - 0.16, 0.07, 0.1, T.trim2, { ao: 1 });
    // ひさし（食べ物の店と、一部の店）
    const food = u.tpl === 'cafe' || u.tpl === 'sweets' || u.tpl === 'restaurant';
    if (food || H === 1) withMall(() => {      // ひさし・窓の絵・入口のマットは、モール全体のパックがある時も残す
      const a = x0 + 0.95, b = x1 - 0.4, n = Math.max(4, Math.round((b - a) / 0.42)), y1 = y0 + STORE_H - 0.03, y2 = y1 - 0.42, d = 0.92;
      const ca = X ? (i % 2 ? 0xc3202e : 0x1f7a45) : food ? 0xd9824a : area, bt = TB.b('lam', 0, cx);
      const nl = Math.hypot(0.42, d - 0.09), nv = [0, (d - 0.09) / nl, -s * 0.42 / nl];
      for (let k = 0; k < n; k++) {
        const p = lerp(a, b, k / n), q = lerp(a, b, (k + 1) / n), c = k % 2 ? 0xfffaf0 : ca;
        face(bt, [[p, y1, zb(0.09)], [q, y1, zb(0.09)], [q, y2, zb(d)], [p, y2, zb(d)]], nv, c); face(bt, [[p, y1 - 0.02, zb(0.09)], [q, y1 - 0.02, zb(0.09)], [q, y2 - 0.02, zb(d)], [p, y2 - 0.02, zb(d)]], [0, -nv[1], -nv[2]], mulC(c, 0.75));
        for (const [sg, oo] of [[1, 0], [-1, 0.012]]) face(bt, [[p, y2, zb(d - oo)], [q, y2, zb(d - oo)], [q - 0.05, y2 - 0.17, zb(d - oo)], [p + 0.05, y2 - 0.17, zb(d - oo)]], [0, 0, -s * sg], mulC(c, sg > 0 ? 0.95 : 0.7));
      }
      const n0 = LP.a.length;
      if (X) for (let k = 0; k <= n * 2; k++) light(lerp(a, b, k / n / 2), y2 - 0.2, zb(d), 0.09, k % 2 ? 0xffd9a0 : 0xff6a5a, 1);
      if (!pzShop(u) && !pzIn(cx, zb(d))) LP.keep.push(...LP.a.splice(n0));      // ひさしの電球は、パックの差しかえで消えないようによけておく
    });
    // リース（Aは花のリース）と、窓の絵
    const fh = yc - (y0 + STORE_H), wS = u.major ? Math.min(u.W * 0.62, 6.4) : clamp(u.W * 0.6, 2.4, 4.2), wx = Math.min(wS / 2 + 0.62, u.W / 2 - 0.75);
    if (u.W > 5.5) for (const sg of [-1, 1]) picQuad('deco', DUV.round(0), cx + sg * wx, y0 + STORE_H + Math.min(fh * 0.5, 1.1), zb(0.23), 0, -s, 0.95, 0.95);
    const gz = zf + s * 0.005;
    withMall(() => { for (const [a, b] of [[x0 + 0.36, x0 + u.doorU0 - 0.06], [x0 + u.doorU1 + 0.06, x1 - 0.36]]) {
      const w = b - a; if (w < 0.7) continue;
      const m = Math.max(1, Math.round(w / 2.1));
      for (let k = 0; k < m; k++) { const ww = w / m, c = a + (k + 0.5) * ww; picQuad('deco', DUV.win(0), c, y0 + 0.12 + ww * 0.25, gz, 0, -s, ww, ww * 0.5); if (settings.quality !== 'low' && (X || k % 2 === 0)) picQuad('deco', DUV.win(1), c, y0 + STORE_H - 0.08 - ww * 0.25, gz, 0, -s, ww, ww * 0.5); }
    } });
    // 入口のマット
    withMall(() => face(TB.b('doormat', 0, cx), [[x0 + u.doorU0 + 0.2, y0 + 0.012, zb(0.25)], [x0 + u.doorU1 - 0.2, y0 + 0.012, zb(0.25)], [x0 + u.doorU1 - 0.2, y0 + 0.012, zb(1.15)], [x0 + u.doorU0 + 0.2, y0 + 0.012, zb(1.15)]], [0, 1, 0], X ? 0x1f6b3f : area, [[0, 0], [2, 0], [2, 0.6], [0, 0.6]]));
  }
  PTAG = '';
}

// ---- 手すりのガーランドと、吹き抜けのふちから垂れる飾り（Bは電飾つき） ----
function themeRails(T, X) {
  for (const f of [1, 2]) {
    const H = floorHoles(f);
    for (const k of ['n', 's', 'w', 'p', 'e']) for (const h of H[k]) withTag(k === 'p' ? '' : 'K', () => {
      let S = 0;
      for (let i = 0; i < h.pts.length; i++) {
        const a = h.pts[i], b = h.pts[(i + 1) % h.pts.length], t = h.edges[i], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
        if (L < 0.05) continue;
        let nx = dz / L, nz = -dx / L;
        if (!pip((a[0] + b[0]) / 2 + nx * 0.05, (a[1] + b[1]) / 2 + nz * 0.05, h.pts)) { nx = -nx; nz = -nz; }
        const u0 = S / 4, u1 = (S + L) / 4, y = LEVEL[f];
        const strip = (o, y1, y0, v) => splitX(Math.min(a[0], b[0]), Math.max(a[0], b[0]) + 1e-6, (p, q) => {
          const flip = b[0] < a[0], ta = Math.abs(dx) < 1e-4 ? 0 : (p - a[0]) / dx, tb = Math.abs(dx) < 1e-4 ? 1 : (q - a[0]) / dx, t0 = clamp(flip ? tb : ta, 0, 1), t1 = clamp(flip ? ta : tb, 0, 1);
          const A = [lerp(a[0], b[0], t0) + nx * o, lerp(a[1], b[1], t0) + nz * o], C = [lerp(a[0], b[0], t1) + nx * o, lerp(a[1], b[1], t1) + nz * o];
          face(TB.b('deco', 0, (A[0] + C[0]) / 2), [[A[0], y0, A[1]], [C[0], y0, C[1]], [C[0], y1, C[1]], [A[0], y1, A[1]]], [nx, 0, nz], 0xffffff, [[lerp(u0, u1, t0), v[0]], [lerp(u0, u1, t1), v[0]], [lerp(u0, u1, t1), v[1]], [lerp(u0, u1, t0), v[1]]]);
        });
        if (t === 'r' || (t && t.site && !escEndOpen(f, t.end))) {
          strip(0.09, y + 1.14, y + 0.24, DUV.swag);
          if (X) { const n = Math.max(1, Math.round(L / 0.34)); for (let q = 0; q < n; q++) { const tt = (q + 0.5) / n, sx = ((S + tt * L) % 2) / 2, yy = y + 1.14 - (0.18 + 0.36 * 4 * sx * (1 - sx)) * 0.9; light(a[0] + dx * tt + nx * 0.13, yy, a[1] + dz * tt + nz * 0.13, 0.095, [0xffd08a, 0xffd08a, 0xff6a5a, 0xffd08a, 0x8fd0ff][(q + i * 3) % 5], 1); } }
        }
        const yb = y - SLAB - 0.42;
        strip(0.03, yb + 0.12, yb - 0.78, DUV.drop);
        if (X) { const n = Math.max(1, Math.round(L / 0.62)); for (let q = 0; q < n; q++) { const tt = (q + 0.5) / n, m = [3, 5, 2, 4][(q + i) % 4]; for (let w = 0; w < m; w++) light(a[0] + dx * tt + nx * 0.06, yb - 0.1 - w * 0.24, a[1] + dz * tt + nz * 0.06, 0.1, w % 2 ? 0xcfe8ff : 0xffffff, 1.6); } }
        S += L;
      }
    });
  }
}

// ---- 吹き抜けの空中の飾り ----
function star3(x, y, z, r, mat, col, yaw) {
  const c = Math.cos(yaw || 0), n = Math.sin(yaw || 0), P = [];
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.42 : r; P.push([x + Math.cos(a) * q * c, y + Math.sin(a) * q, z + Math.cos(a) * q * n]); }
  const bt = TB.b(mat, 0, x);
  for (const s of [-1, 1]) { const tip = [x - n * s * r * 0.26, y, z + c * s * r * 0.26]; for (let i = 0; i < 10; i++) { const p = P[i], q = P[(i + 1) % 10]; const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = tip[0] - p[0], vy = tip[1] - p[1], vz = tip[2] - p[2]; let N = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...N) || 1; N = N.map((v) => v / l); if (N[0] * -n * s + N[2] * c * s < 0) N = N.map((v) => -v); triN(bt, [p, q, tip], N, mulC(col, i % 2 ? 0.8 : 1)); } }
}
function flake3(x, y, z, r, yaw) {
  const c = Math.cos(yaw), n = Math.sin(yaw), p = (u, v) => [x + u * c, y + v, z + u * n];
  for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.26, ca = Math.cos(a), sa = Math.sin(a); rod(TB, 'glow', 0, p(0, 0), p(ca * r, sa * r), r * 0.05, r * 0.05, 0xd8ecff); for (const [t, q] of [[0.5, 0.34], [0.78, 0.22]]) for (const s of [-1, 1]) { const b = a + s * 0.95; rod(TB, 'glow', 0, p(ca * r * t, sa * r * t), p(ca * r * t + Math.cos(b) * r * q, sa * r * t + Math.sin(b) * r * q), r * 0.04, r * 0.04, 0xbfe0ff); } }
}
const cord = (x, y0, y1, z) => box(TB, 'metal', 0, x - 0.008, y0, z - 0.008, x + 0.008, y1, z + 0.008, 0x8d9299, { ao: 1, skip: 'tb' });
function garlandLights(a, b, sag, n, cols, s) { for (let i = 0; i <= n; i++) { const t = i / n; light(lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t), s || 0.12, cols[i % cols.length], 1); } }
function cableSag(a, b, sag, col) { let p = a; for (let i = 1; i <= 7; i++) { const t = i / 7, q = [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t)]; rod(TB, 'lam', 0, p, q, 0.022, 0.022, col); p = q; } }
function themeVoids(T, X) {
  const R = makeRng(X ? 501 : 502), roof = ROOF + 0.6;
  const cols = [0xc9202e, 0xe0ae3c, 0x1f8a4c, 0xd9dfe8, 0x2f6fc0];
  PTAG = 'K';
  for (const [x0, z0, x1, z1] of VOID_RECTS) {
    const zc = (z0 + z1) / 2, hw = (z1 - z0) / 2 - 0.55, n = Math.max(1, Math.floor((x1 - x0) / 4.6));
    for (let i = 0; i < n; i++) {
      if (settings.quality === 'low' && i % 2 && n > 2) continue;   // 画質「低」は半分に減らす
      const x = x0 + (i + 0.5) * (x1 - x0) / n, kind = i % 4;
      if (X) {
        if (kind === 0) for (let k = 0; k < 3; k++) { const r = R.f(0.24, 0.5), xx = x + (k - 1) * 0.95, z = zc + R.f(-hw, hw) * 0.7, y = R.f(8.2, 12.8); sphere(TB, 'orn', 0, xx, y, z, r, cols[(i + k) % 5], lowQ() ? 9 : 14, lowQ() ? 6 : 10); cylinder(TB, 'metal', 0, xx, z, r * 0.2, y + r * 0.96, y + r * 1.2, 8, 0xe2b34a, true); cord(xx, y + r * 1.2, roof, z); }
        else if (kind === 1) { const y = R.f(9.5, 12.6), z = zc + R.f(-0.6, 0.6); star3(x, y, z, 0.78, 'star', 0xffc14a, R.f(-0.5, 0.5) + 1.57); cord(x, y + 0.78, roof, z); light(x, y, z, 0.9, 0xffb347, 0.4); }
        else if (kind === 2) { const y = R.f(9.2, 12.8), r = R.f(0.7, 1.0), z = zc + R.f(-0.6, 0.6); flake3(x, y, z, r, 1.57 + R.f(-0.5, 0.5)); cord(x, y + r, roof, z); }
        for (const yy of [5.0, 10.4]) { const a = [x, yy, z0 + 0.02], b = [x + (i % 2 ? 2.3 : -2.3), yy, z1 - 0.02]; if (b[0] < x0 + 0.2 || b[0] > x1 - 0.2) continue; cableSag(a, b, 0.55, 0x1f5a34); garlandLights(a, b, 0.55, 16, [0xffd08a, 0xff6050, 0xffd08a, 0x6fc4ff, 0xffd08a, 0x7be08a], 0.13); }
      } else {
        if (kind % 2 === 0) for (let k = 0; k < 4; k++) { const xx = x + (k - 1.5) * 0.75, z = zc + (k % 2 ? 1 : -1) * hw * R.f(0.15, 0.6), y = R.f(8.4, 13), r = R.f(0.17, 0.3); sphere(TB, 'globe', 0, xx, y, z, r, 0xffe9c4, lowQ() ? 9 : 14, lowQ() ? 6 : 10); cylinder(TB, 'metal', 0, xx, z, 0.05, y + r * 0.95, y + r + 0.09, 8, 0xb98a4a, true); cord(xx, y + r, roof, z); }
        else { const y = R.f(9.2, 12.4), z = zc, r = 0.52; latheW(TB, 'wood', 0, x, z, [[0.12, y - 0.32], [r * 0.8, y - 0.2], [r, y], [r * 0.94, y + 0.02]], 18, T.woodTint); foliageBall(TB, 0, x, y + 0.24, z, 0.66, 3, 12, R); for (let k = 0; k < 8; k++) { const a = k * TAU / 8 + 0.2; picQuad('deco', [k * 0.12, DUV.drop[0], k * 0.12 + 0.11, DUV.drop[1]], x + Math.cos(a) * r, y - 0.38, z + Math.sin(a) * r, Math.cos(a), Math.sin(a), 0.44, 0.9); } for (const q of [-1, 1]) rod(TB, 'metal', 0, [x + q * r * 0.8, y, z], [x, y + 1.5, z], 0.014, 0.014, 0x8d9299); cord(x, y + 1.5, roof, z); }
      }
    }
  }
  PTAG = '';
  // センターコートの垂れ幕（3Fの天井のふちから）と、東西コートの旗
  for (let k = 0; k < 8; k++) { const a = (k + 0.5) * TAU / 8 + 0.0, x = PLAZA.cx + Math.cos(a) * 17.4, z = PLAZA.cz + Math.sin(a) * 17.4; const y = ceilY(2) - 1.75; for (const s of [1, -1]) picQuad('poster', flagUV(k), x - Math.cos(a) * 0.012 * s, y, z - Math.sin(a) * 0.012 * s, -Math.cos(a) * s, -Math.sin(a) * s, 0.95, 2.85); cylinder(TB, 'metal', 0, x, z, 0.02, y + 1.42, ceilY(2), 6, 0x8d9299, false); }
  for (let f = 0; f < FLOORS; f++) {
    const yc = ceilY(f);
    [[88, 36], [98, 50], [110, 62], [126, 82]].forEach(([x, z], i) => { for (const s of [1, -1]) picQuad('poster', flagUV(i * 2 + f), x + 0.012 * s * 0.707, yc - 1.15, z + 0.012 * s * 0.707, s * 0.707, s * 0.707, 0.62, 1.86); cord(x, yc - 0.22, yc, z); });
    [[384.5, 40], [399.5, 40], [384.5, 54], [399.5, 60], [384.5, 74], [399.5, 80]].forEach(([x, z], i) => { if (f === 2 && z > 30 && z < 78) return; for (const s of [1, -1]) picQuad('poster', flagUV(i + f * 3), x, yc - 1.15, z + 0.012 * s, 0, s, 0.62, 1.86); cord(x, yc - 0.22, yc, z); });
    // エリアの看板（天井から）
    const asg = (k, x, z, nx, nz) => { const y = yc - 0.85, w = 2.9, h = 1.09; for (const s of [1, -1]) picQuad('poster', areaUV(k), x + nx * s * 0.05, y, z + nz * s * 0.05, nx * s, nz * s, w, h); const ex = Math.abs(nz) * (w / 2 + 0.046) + Math.abs(nx) * 0.045, ez = Math.abs(nx) * (w / 2 + 0.046) + Math.abs(nz) * 0.045; box(TB, 'lam', 0, x - ex, y - h / 2 - 0.05, z - ez, x + ex, y + h / 2 + 0.05, z + ez, X ? 0xc99a3c : 0xf4efe5, { ao: 1 }); for (const q of [-1, 1]) cord(x + q * Math.abs(nz) * 1.1, y + h / 2, yc, z + q * Math.abs(nx) * 1.1); };
    for (const x of [110, 176, 206, 296, 372]) asg(0, x, f === 0 ? 30.0 : 30.2, 1, 0);
    for (const x of [172, 236, 294, 372]) asg(1, x, f === 0 ? 78.0 : 77.9, 1, 0);
    asg(2, 74, 34.6, 0.6, 0.8); asg(3, 392, 20.9, 0, 1); asg(3, 392, 85.5, 0, 1);
  }
}

// ---- センターコートのシンボル ----
function plazaGreen(T) {
  const { cx, cz } = PLAZA, R = makeRng(611);
  // 噴水のまんなかの大きな木
  latheW(TB, 'lam', 0, cx, cz, [[0.62, 0.98], [0.46, 1.2], [0.36, 1.8], [0.31, 3.2], [0.27, 4.6], [0.16, 6.2]], 14, 0x7a5a40);
  const br = [];
  for (let k = 0; k < 9; k++) { const a = k * TAU / 9 + R.f(-0.2, 0.2), y0 = 2.9 + (k % 3) * 0.7, r = R.f(1.7, 2.7), y1 = y0 + R.f(1.5, 2.5); tubeW(TB, 'lam', 0, [[cx, y0, cz], [cx + Math.cos(a) * r * 0.45, y0 + (y1 - y0) * 0.6, cz + Math.sin(a) * r * 0.45], [cx + Math.cos(a) * r, y1, cz + Math.sin(a) * r]], 0.075, 6, 0x7a5a40); br.push([cx + Math.cos(a) * r, y1, cz + Math.sin(a) * r]); }
  for (const p of br) { foliageBall(TB, 0, p[0], p[1] + 0.25, p[2], 1.45, 0, 34, R, 0xf2ffe6); }
  foliageBall(TB, 0, cx, 7.0, cz, 2.0, 0, 60, R, 0xf6ffe9); foliageBall(TB, 0, cx, 5.7, cz, 2.3, 1, 40, R, 0xe9f7da); foliageBall(TB, 0, cx + 0.4, 8.1, cz - 0.2, 1.35, 0, 30, R, 0xffffff);
  for (let i = 0; i < 230; i++) { const a = R.f(0, TAU), u = R.f(-0.55, 1), r = 3.4 * Math.sqrt(1 - u * u * 0.9) * R.f(0.75, 1.02); light(cx + Math.cos(a) * r, 6.1 + u * 2.4, cz + Math.sin(a) * r, 0.1, 0xffe2ae, 0.6); }
  // 噴水の彫刻（ステンレスの球）と草花
  for (let k = 0; k < 4; k++) { const a = k * TAU / 4 + 0.4, x = cx + Math.cos(a) * 1.22, z = cz + Math.sin(a) * 1.22; sphere(TB, 'chrome', 0, x, 1.32, z, 0.34, 0xf4f6f8, 24, 16); }
  for (let k = 0; k < 14; k++) { const a = k * TAU / 14; plant(TB, 0, cx + Math.cos(a) * 0.78, 0.98, cz + Math.sin(a) * 0.78, 0.8, k % 3 ? 3 : 2); }
  // 空中のリング照明（かたむいた3つの輪＋ガラスのしずく）
  ringLamp(cx, 14.9, cz, 7.6, { seg: 72, w: 0.2, h: 0.22, tilt: 0.1, ph: 0.6, top: ROOF + 0.7, mat: 'wood', col: T.woodTint });
  ringLamp(cx, 13.5, cz, 5.5, { seg: 60, w: 0.18, h: 0.2, tilt: 0.14, ph: 2.6, top: ROOF + 0.7, mat: 'wood', col: T.woodTint });
  ringLamp(cx, 12.2, cz, 3.5, { seg: 48, w: 0.16, h: 0.18, tilt: 0.12, ph: 4.4, top: ROOF + 0.7, mat: 'wood', col: T.woodTint });
  for (const [r, y, n, tilt, ph] of [[7.6, 14.9, 52, 0.1, 0.6], [5.5, 13.5, 38, 0.14, 2.6], [3.5, 12.2, 26, 0.12, 4.4]]) for (let i = 0; i < n; i++) { const a = i * TAU / n, L = 0.35 + 0.5 * (0.5 + 0.5 * Math.sin(i * 0.9)), yy = y + Math.cos(a - ph) * tilt * r, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; box(TB, 'globe', 0, x - 0.022, yy - L - 0.12, z - 0.022, x + 0.022, yy - 0.12, z + 0.022, 0xfff0d4, { ao: 1 }); light(x, yy - L - 0.12, z, 0.12, 0xffe6bd, 0.5); }
  // 舞い上がる白い鳥
  for (let i = 0; i < 64; i++) {
    const t = i / 64, a = t * TAU * 2.4, r = 10.6 - t * 2.4 + R.f(-0.8, 0.8), y = 5.2 + t * 9.6 + R.f(-0.3, 0.3), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, h = a + Math.PI / 2, s = R.f(0.24, 0.36), up = R.f(0.25, 0.75);
    const fx = Math.cos(h), fz = Math.sin(h), rx = -fz, rz = fx, bt = TB.b('paper', 0, x);
    const N = [x + fx * s, y + 0.05, z + fz * s], Bk = [x - fx * s * 0.8, y, z - fz * s * 0.8];
    for (const q of [-1, 1]) triN(bt, [N, Bk, [x + rx * s * 1.7 * q - fx * s * 0.3, y + s * up * 1.4, z + rz * s * 1.7 * q - fz * s * 0.3]], [rx * q * -0.4, 0.9, rz * q * -0.4], i % 5 === 0 ? 0xffe0b0 : 0xffffff);
    if (y > 8) box(TB, 'metal', 0, x - 0.004, y, z - 0.004, x + 0.004, ROOF + 0.7, z + 0.004, 0xc9cfd6, { ao: 1, skip: 'tb' });
  }
  // 天窓の下の白い布（8枚）
  for (let k = 0; k < 8; k++) { const a = k * TAU / 8 + 0.2, m = 10, bt = TB.b('paper', 0, cx); for (let i = 0; i < m; i++) { const p = (t, q) => { const r = lerp(1.2, 15.4, t), y = ROOF - 0.25 - Math.sin(t * Math.PI) * 1.15, w = (0.16 + t * 0.42) * q, c = Math.cos(a), s = Math.sin(a); return [cx + c * r - s * w, y - Math.abs(q) * 0.15, cz + s * r + c * w]; }; const P = [p(i / m, -1), p((i + 1) / m, -1), p((i + 1) / m, 1), p(i / m, 1)]; face(bt, P, [0, -1, 0], k % 2 ? 0xffffff : 0xdff0dc); } }
}
function giftBox(x, y, z, w, h, yaw, c1, c2) {
  const ux = Math.cos(yaw), uz = Math.sin(yaw), g = w * 0.09;
  obox(TB, 'gift', 0, x, z, ux, uz, w / 2, w / 2, y, y + h * 0.8, c1); obox(TB, 'gift', 0, x, z, ux, uz, w / 2 + 0.03, w / 2 + 0.03, y + h * 0.8, y + h, mulC(c1, 1.12));
  obox(TB, 'gift', 0, x, z, ux, uz, w / 2 + 0.036, g, y + 0.001, y + h + 0.008, c2); obox(TB, 'gift', 0, x, z, ux, uz, g, w / 2 + 0.036, y + 0.001, y + h + 0.009, c2);
  for (const s of [-1, 1]) { const p = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * TAU, rr = w * 0.2; p.push([x + ux * s * (rr - Math.cos(a) * rr), y + h + Math.abs(Math.sin(a * 0.5)) * w * 0.26, z + uz * s * (rr - Math.cos(a) * rr) + Math.sin(a) * w * 0.05]); } tubeW(TB, 'gift', 0, p, w * 0.045, 5, c2); }
}
function snowmanAt(x, y, z, s, yaw) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = fz, rz = -fx;
  sphere(TB, 'snow', 0, x, y + 0.42 * s, z, 0.5 * s, 0xffffff, 20, 14); sphere(TB, 'snow', 0, x, y + 1.1 * s, z, 0.36 * s, 0xffffff, 18, 12); sphere(TB, 'snow', 0, x, y + 1.62 * s, z, 0.26 * s, 0xffffff, 18, 12);
  cylinder(TB, 'lam', 0, x, z, 0.32 * s, y + 1.8 * s, y + 1.84 * s, 18, 0x20242e, true); cylinder(TB, 'lam', 0, x, z, 0.2 * s, y + 1.84 * s, y + 2.18 * s, 18, 0x20242e, true); cylinder(TB, 'lam', 0, x, z, 0.206 * s, y + 1.85 * s, y + 1.93 * s, 18, 0xc3202e, false);
  latheW(TB, 'fabric', 0, x, z, [[0.24 * s, y + 1.36 * s], [0.3 * s, y + 1.4 * s], [0.26 * s, y + 1.47 * s]], 16, 0xc3202e);
  for (const q of [-1, 1]) { sphere(TB, 'lam', 0, x + fx * 0.235 * s + rx * 0.09 * s * q, y + 1.68 * s, z + fz * 0.235 * s + rz * 0.09 * s * q, 0.028 * s, 0x20242e, 8, 6); rod(TB, 'lam', 0, [x + rx * 0.3 * s * q, y + 1.14 * s, z + rz * 0.3 * s * q], [x + rx * 0.78 * s * q, y + 1.42 * s, z + rz * 0.78 * s * q], 0.03 * s, 0.03 * s, 0x5a3d28); }
  for (const yy of [0.98, 1.14, 1.28]) sphere(TB, 'lam', 0, x + fx * 0.35 * s, y + yy * s, z + fz * 0.35 * s, 0.03 * s, 0x20242e, 8, 6);
  rod(TB, 'lam', 0, [x + fx * 0.24 * s, y + 1.6 * s, z + fz * 0.24 * s], [x + fx * 0.46 * s, y + 1.58 * s, z + fz * 0.46 * s], 0.05 * s, 0.05 * s, 0xff8a1f);
}
// 光のトナカイ（形にそって管と電飾をならべる）
function deerLight(x, y, z, s, yaw, col) {
  const c = Math.cos(yaw), n = Math.sin(yaw), P = DEER_LINE.map(([u, v]) => [x + u * s * c, y + v * s, z + u * s * n]);
  for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; rod(TB, 'star', 0, p, q, 0.03, 0.03, col); light(p[0], p[1], p[2], 0.11, 0xffd9a0, 0.8); }
}
const TREE_H = { y0: 1.75, y1: 13.6, r: 4.35 };
function plazaXmas(T) {
  const { cx, cz } = PLAZA, R = makeRng(977), f = 0, TT = TREE_H;
  // 雪の舞台（噴水の上をふわっと覆う）
  latheW(TB, 'snow', f, cx, cz, [[6.16, 0.34], [6.14, 0.46], [5.98, 0.5], [5.0, 0.51], [4.4, 0.55], [3.4, 0.72], [2.2, 1.06], [1.1, 1.28], [0.01, 1.32]], 72, 0xf6f9ff);
  for (let i = 0; i < 26; i++) { const a = R.f(0, TAU), r = R.f(2.4, 4.5); if (Math.abs(a - 1.2) < 0.4 || Math.abs(a - 4.3) < 0.4) continue; sphere(TB, 'snow', f, cx + Math.cos(a) * r, 0.62, cz + Math.sin(a) * r, R.f(0.25, 0.6), 0xffffff, 12, 6, R.f(0.12, 0.24)); }
  for (let i = 0; i < 72; i++) { const a = i / 72 * TAU; light(cx + Math.cos(a) * 6.24, 0.42 - 0.1 * (i % 2), cz + Math.sin(a) * 6.24, 0.13, [0xffc873, 0xff5a4a, 0xffc873, 0x7be08a][i % 4], 1); }
  // 幹と、もみの木（芯の円すい＋枝の板をたくさん）
  cylinder(TB, 'lam', f, cx, cz, 0.42, 0.9, 3.2, 14, 0x5a3d28, false);
  const rad = (t) => TT.r * Math.pow(1 - t, 0.92) + 0.12;
  for (let k = 0; k < 11; k++) { const t0 = k / 11, t1 = (k + 1.25) / 11, ya = lerp(TT.y0, TT.y1, t0), yb = lerp(TT.y0, TT.y1, Math.min(1, t1)); latheW(TB, 'lam', f, cx, cz, [[rad(t0) * 0.36, ya + 0.24], [rad(t0) * 0.83, ya + 0.05], [rad(Math.min(1, t1)) * 0.5, yb]], 22, 0x123f26); }
  const uv = DUV.round(1), bt = TB.b('deco', f, cx);
  const NR = settings.quality === 'low' ? 30 : 42;
  for (let k = 0; k < NR; k++) {
    const t = k / NR, y = lerp(TT.y0 + 0.1, TT.y1 - 0.5, t), r = rad(t), L = lerp(1.65, 0.7, t), n = Math.max(6, Math.round(r * TAU / (L * 0.52)));
    for (let i = 0; i < n; i++) {
      const a = (i + (k % 2) * 0.5 + R.f(-0.12, 0.12)) / n * TAU, c = Math.cos(a), s = Math.sin(a), dr = R.f(0.3, 0.52), w = L * 0.46, sh = R.f(0.72, 1.08);
      const o = [cx + c * (r + L * 0.12), y - L * dr * 0.5, cz + s * (r + L * 0.12)], b = [cx + c * (r - L * 0.78), y + L * dr * 0.55, cz + s * (r - L * 0.78)];
      const P = [[o[0] - s * w, o[1], o[2] + c * w], [o[0] + s * w, o[1], o[2] - c * w], [b[0] + s * w * 0.8, b[1], b[2] - c * w * 0.8], [b[0] - s * w * 0.8, b[1], b[2] + c * w * 0.8]];
      const cc = mulC(0xffffff, sh);
      face(bt, P, [c * 0.62, 0.78, s * 0.62], [cc, cc, mulC(cc, 0.6), mulC(cc, 0.6)], [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
    }
  }
  // 玉飾り・小さな星・リボン・電飾
  const oc = [0xc9202e, 0xe0ae3c, 0xd9dfe8, 0xc9202e, 0x2f6fc0, 0xe0ae3c];
  for (let i = 0; i < (lowQ() ? 90 : 150); i++) { const t = Math.pow(R.r(), 1.35) * 0.93, a = i * 2.39996, r = rad(t) + 0.16, y = lerp(TT.y0, TT.y1, t) - 0.12, q = lerp(0.24, 0.12, t) * R.f(0.8, 1.15); if (i % 9 === 4) star3(cx + Math.cos(a) * (r + 0.05), y, cz + Math.sin(a) * (r + 0.05), q * 1.5, 'star', 0xffc14a, a + Math.PI / 2); else { sphere(TB, 'orn', f, cx + Math.cos(a) * r, y, cz + Math.sin(a) * r, q, oc[i % 6], lowQ() ? 8 : 10, lowQ() ? 5 : 7); } }
  const rb = [], turns = 5.5, rn = 190;
  for (let i = 0; i <= rn; i++) { const t = i / rn * 0.97, a = t * TAU * turns, r = rad(t) + 0.2, y = lerp(TT.y0 + 0.2, TT.y1, t); rb.push([Math.cos(a), Math.sin(a), r, y, lerp(0.3, 0.12, t)]); }
  for (let i = 0; i < rn; i++) { const p = rb[i], q = rb[i + 1], P = [[cx + p[0] * p[2], p[3] - p[4] / 2, cz + p[1] * p[2]], [cx + q[0] * q[2], q[3] - q[4] / 2, cz + q[1] * q[2]], [cx + q[0] * q[2], q[3] + q[4] / 2, cz + q[1] * q[2]], [cx + p[0] * p[2], p[3] + p[4] / 2, cz + p[1] * p[2]]]; face(TB.b('ribbon', f, cx), P, [p[0], 0.2, p[1]], i % 2 ? 0xe9b94c : 0xf6cf6c); }
  const NL = settings.quality === 'low' ? 420 : 900;
  for (let i = 0; i < NL; i++) { const t = 1 - Math.sqrt(1 - R.r() * 0.97), a = i * 2.39996 + R.f(-0.2, 0.2), r = rad(t) + 0.2 + R.f(-0.1, 0.08); light(cx + Math.cos(a) * r, lerp(TT.y0, TT.y1, t) + R.f(-0.2, 0.2), cz + Math.sin(a) * r, R.f(0.1, 0.17), i % 7 === 0 ? 0xff5a4a : i % 7 === 3 ? 0x6fc4ff : i % 7 === 5 ? 0x86e58e : 0xffcf86, 1.2); }
  // てっぺんの星
  star3(cx, TT.y1 + 0.75, cz, 1.0, 'star', 0xffcf5a, 0); star3(cx, TT.y1 + 0.75, cz, 1.0, 'star', 0xffc040, Math.PI / 2);
  light(cx, TT.y1 + 0.75, cz, 3.4, 0xffb84a, 0.25); light(cx, TT.y1 + 0.75, cz, 1.5, 0xfff0c0, 0.25);
  // プレゼントの山・雪だるま・小さな木
  const gc = [[0xc9202e, 0xf3d27a], [0x1f7a45, 0xfff4dc], [0x2f5fa8, 0xf3d27a], [0xf4efe5, 0xc9202e], [0xe0ae3c, 0xa81d28], [0x7a2f6f, 0xf3d27a]];
  for (let i = 0; i < 30; i++) { const a = i * 2.39996, r = 2.7 + (i % 5) * 0.38, w = R.f(0.42, 0.88), h = w * R.f(0.55, 1.05), y = lerp(0.92, 0.56, clamp((r - 2.7) / 1.4, 0, 1)); if (Math.abs(((a % TAU) + TAU) % TAU - 1.2) < 0.3 || Math.abs(((a % TAU) + TAU) % TAU - 4.3) < 0.3) continue; const c = gc[i % 6]; giftBox(cx + Math.cos(a) * r, y - 0.03, cz + Math.sin(a) * r, w, h, R.f(0, 3), c[0], c[1]); if (i % 4 === 0) giftBox(cx + Math.cos(a) * r, y + h - 0.02, cz + Math.sin(a) * r, w * 0.6, h * 0.6, R.f(0, 3), gc[(i + 2) % 6][0], gc[(i + 2) % 6][1]); }
  snowmanAt(cx + Math.cos(1.2) * 4.15, 0.5, cz + Math.sin(1.2) * 4.15, 0.95, Math.PI / 2 - 1.2); snowmanAt(cx + Math.cos(4.3) * 4.15, 0.5, cz + Math.sin(4.3) * 4.15, 0.95, Math.PI / 2 - 4.3);
  // 線路
  for (const r of [5.18, 5.46]) { ringWall(TB, 'metal', f, cx, cz, r + 0.018, 0.5, 0.565, 96, 0x9aa1a8); ringWall(TB, 'metal', f, cx, cz, r - 0.018, 0.5, 0.565, 96, 0x9aa1a8, true); annulus(TB, 'metal', f, cx, cz, r - 0.018, r + 0.018, 0.565, 96, 0xc9cfd6, true); }
  for (let i = 0; i < 96; i++) { const a = i / 96 * TAU; obox(TB, 'lam', f, cx + Math.cos(a) * 5.32, cz + Math.sin(a) * 5.32, Math.cos(a), Math.sin(a), 0.24, 0.045, 0.5, 0.53, 0x5a3d28); }
  // 空飛ぶソリとトナカイ（光の線）
  for (let k = 0; k < 4; k++) { const a = 0.75 + k * 0.23, r = 11.2; deerLight(cx + Math.cos(a) * r, 12.4 + k * 0.42, cz + Math.sin(a) * r, 1.0, a + Math.PI / 2, 0xffcf7a); }
  { const a = 0.42, r = 11.2, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, c = Math.cos(a + Math.PI / 2), n = Math.sin(a + Math.PI / 2), S = [[-1.0, 1.1], [-0.95, 0.45], [-0.6, 0.12], [0.5, 0.12], [0.8, 0.45], [0.95, 0.85], [0.62, 0.62], [-0.3, 0.6], [-0.62, 1.15]], y = 11.7; const P = S.map(([u, v]) => [x + u * c, y + v, z + u * n]); P.forEach((p, i) => { rod(TB, 'star', 0, p, P[(i + 1) % P.length], 0.035, 0.035, 0xff5a4a); light(p[0], p[1], p[2], 0.13, 0xffa08a, 0.8); }); rod(TB, 'star', 0, [x - 1.1 * c, y - 0.12, z - 1.1 * n], [x + 1.15 * c, y - 0.12, z + 1.15 * n], 0.035, 0.035, 0xffcf7a); sphere(TB, 'orn', 0, x - 0.25 * c, y + 1.0, z - 0.25 * n, 0.36, 0xc9202e, 14, 10); sphere(TB, 'snow', 0, x - 0.25 * c, y + 1.5, z - 0.25 * n, 0.22, 0xffffff, 12, 8); }
  // 天井からツリーへ広がる光のカーテン
  for (let k = 0; k < 16; k++) { const a = k * TAU / 16, A = [cx + Math.cos(a) * 1.6, ROOF + 0.3, cz + Math.sin(a) * 1.6], B2 = [cx + Math.cos(a) * 16.0, 15.7, cz + Math.sin(a) * 16.0]; cableSag(A, B2, 1.0, 0x3a3f47); garlandLights(A, B2, 1.0, 46, k % 2 ? [0xffd08a] : [0xffd08a, 0xffd08a, 0xff7a5a, 0xffd08a, 0x8fd0ff], 0.13); }
}
// 植え込み（全階）とベンチまわりの電飾
function themeGreens(T, X) {
  const R = makeRng(733);
  for (let f = 0; f < FLOORS; f++) {
    const y = LEVEL[f];
    for (const [x, z] of (f === 0 ? [[170, 36], [170, 72], [210, 72]] : [[170, 36], [170, 72], [210, 72], [210, 36]])) {
      if (X) { for (let i = 0; i < 70; i++) { const a = R.f(0, TAU), u = R.f(-0.7, 1), r = 1.1 * Math.sqrt(1 - u * u * 0.9); light(x + Math.cos(a) * r, y + 3.0 + u * 0.95, z + Math.sin(a) * r, 0.1, i % 5 ? 0xffd08a : 0xff6a5a, 1); } annulus(TB, 'snow', 0, x, z, 0.2, 1.47, y + 0.56, 24, 0xffffff, true); }
      ringWall(TB, 'wood', 0, x, z, 1.635, y + 0.05, y + 0.5, 32, T.woodTint);
    }
    if (X) for (let i = 0; i < 60; i++) { const first = i < 30, x = first ? R.f(104, 116) : R.f(127, 139), z = first ? R.f(33, 46) : R.f(59, 72); light(x, y + R.f(0.9, 1.7), z, 0.1, i % 3 ? 0xffd08a : 0x8fd0ff, 1); }
  }
  for (const [x, z] of BENCHES) { box(TB, 'wood', 0, x - 1.52, 0.06, z - 0.47, x + 1.52, 0.36, z + 0.47, T.woodTint, { uvs: 1 / 2.4, ao: 0.85, skip: 'tb' }); if (X) { for (let i = 0; i < 26; i++) light(x + R.f(-1.3, 1.3), 0.7 + R.f(0, 0.55), z + R.f(-0.35, 0.35), 0.09, [0xffd08a, 0xff6a5a, 0x86e58e][i % 3], 1); } }
}
// 庭（窓の外）：Bは木の電飾
function themeOutdoor(X) {
  if (!X) return;
  const R = makeRng(345);
  for (const [x, z] of [[78, 60], [90, 72], [100, 86], [82, 95], [60, 90], [40, 84], [20, 96], [108, 104], [70, 108], [50, 104]]) { const h = 6 + ((x * 13 + z) % 3); for (let i = 0; i < 70; i++) { const a = R.f(0, TAU), u = R.f(-0.8, 1), r = h * 0.3 * Math.sqrt(1 - u * u * 0.9); light(x + Math.cos(a) * r, h * 0.74 + u * h * 0.25, z + Math.sin(a) * r, 0.17, [0xffd08a, 0xffd08a, 0x8fd0ff, 0xff7a5a][i % 4], 1); } }
}

// ---- 電飾（点の集まり。またたきはGPUで計算） ----
const LIGHT_U = { uT: { value: 0 }, uPx: { value: 700 }, uK: { value: 1 }, uFar: { value: 120 } };
function pointsMaterial(vs, fs, uni) {
  return new THREE.ShaderMaterial({ uniforms: uni, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, clipping: true });
}
function buildLights() {
  const n = LP.a.length; if (!n) return null;
  // 順番をまぜる（画質「低」では前から一部だけ描く）
  const R = makeRng(5); for (let i = n - 1; i > 0; i--) { const j = Math.floor(R.r() * (i + 1)), t = LP.a[i]; LP.a[i] = LP.a[j]; LP.a[j] = t; }
  const p = new Float32Array(n * 3), c = new Float32Array(n * 3), d = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const q = LP.a[i], k = lc(q[4]); p[i * 3] = q[0]; p[i * 3 + 1] = q[1]; p[i * 3 + 2] = q[2]; c[i * 3] = k[0]; c[i * 3 + 1] = k[1]; c[i * 3 + 2] = k[2]; d[i * 3] = q[3]; d[i * 3 + 1] = R.f(0, TAU); d[i * 3 + 2] = q[5] * R.f(0.7, 1.4); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(c, 3)); g.setAttribute('aDat', new THREE.BufferAttribute(d, 3));
  const m = pointsMaterial(`
    #include <common>
    #include <clipping_planes_pars_vertex>
    attribute vec3 aCol; attribute vec3 aDat; uniform float uT; uniform float uPx; uniform float uFar; varying vec3 vC; varying float vA;
    void main(){
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      float dist = max(0.1, -mvPosition.z);
      float tw = 0.62 + 0.38 * sin(uT * aDat.z * 2.2 + aDat.y);
      float s = aDat.x * 1.55 * uPx / dist;
      vA = (1.0 - smoothstep(uFar * 0.6, uFar, dist)) * tw * min(1.0, s / 2.2);
      gl_PointSize = clamp(s, 2.2, 260.0);
      vC = aCol;
      gl_Position = projectionMatrix * mvPosition;
      if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      #include <clipping_planes_vertex>
    }`, `
    #include <common>
    #include <clipping_planes_pars_fragment>
    uniform float uK; varying vec3 vC; varying float vA;
    void main(){
      #include <clipping_planes_fragment>
      vec2 q = gl_PointCoord * 2.0 - 1.0; float r2 = dot(q, q); if (r2 > 1.0) discard;
      float core = exp(-r2 * 16.0), halo = exp(-r2 * 3.4) * (1.0 - r2);
      gl_FragColor = vec4((vC * (halo * 0.75 + core * 4.2) + vec3(core * 1.3)) * vA * uK, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`, LIGHT_U);
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false; pts.renderOrder = 4; pts.matrixAutoUpdate = false; pts.userData.n = n;
  LP.a = [];
  return pts;
}
// ---- 雪（吹き抜けと庭に舞う。落ちる動きはGPUで計算） ----
function buildSnow() {
  const R = makeRng(6), P = [], add = (n, fn, y0, y1) => { for (let i = 0; i < n; i++) { const q = fn(); P.push([q[0], q[1], y0, y1]); } };
  add(1500, () => { const a = R.f(0, TAU), r = Math.sqrt(R.r()) * 15.2; return [PLAZA.cx + Math.cos(a) * r, PLAZA.cz + Math.sin(a) * r]; }, 0.4, 17.4);
  for (const [x0, z0, x1, z1] of VOID_RECTS) add(Math.round((x1 - x0) * 4), () => [R.f(x0 + 0.2, x1 - 0.2), R.f(z0 + 0.3, z1 - 0.3)], 0.2, 17.0);
  add(1300, () => { const t = R.r(), d = R.f(1.5, 34); return [70 + t * 50 - d * 0.7, 38 + t * 50 + d * 0.7]; }, 0.1, 18);
  for (let i = P.length - 1; i > 0; i--) { const j = Math.floor(R.r() * (i + 1)), t = P[i]; P[i] = P[j]; P[j] = t; }
  const n = P.length, p = new Float32Array(n * 3), d = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const q = P[i]; p[i * 3] = q[0]; p[i * 3 + 1] = q[2]; p[i * 3 + 2] = q[1]; d[i * 4] = q[3] - q[2]; d[i * 4 + 1] = R.r(); d[i * 4 + 2] = R.f(0.55, 1.15); d[i * 4 + 3] = R.f(0.05, 0.12); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aDat', new THREE.BufferAttribute(d, 4));
  const m = pointsMaterial(`
    #include <common>
    #include <clipping_planes_pars_vertex>
    attribute vec4 aDat; uniform float uT; uniform float uPx; varying float vA;
    void main(){
      float t = fract(aDat.y + uT * aDat.z / aDat.x);
      vec3 q = position; q.y += aDat.x * (1.0 - t);
      q.x += sin(uT * 0.7 * aDat.z + aDat.y * 40.0) * 0.35; q.z += cos(uT * 0.55 * aDat.z + aDat.y * 60.0) * 0.35;
      vec4 mvPosition = modelViewMatrix * vec4(q, 1.0);
      float dist = max(0.1, -mvPosition.z), s = aDat.w * uPx / dist;
      vA = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.93, 1.0, t)) * (1.0 - smoothstep(45.0, 75.0, dist)) * smoothstep(0.35, 1.2, dist) * min(1.0, s / 2.0);
      gl_PointSize = clamp(s, 2.0, 16.0);
      gl_Position = projectionMatrix * mvPosition;
      if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      #include <clipping_planes_vertex>
    }`, `
    #include <common>
    #include <clipping_planes_pars_fragment>
    varying float vA;
    void main(){
      #include <clipping_planes_fragment>
      vec2 q = gl_PointCoord * 2.0 - 1.0; float r2 = dot(q, q); if (r2 > 1.0) discard;
      gl_FragColor = vec4(vec3(0.92, 0.96, 1.0) * (1.0 - r2) * vA * 0.95, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`, LIGHT_U);
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false; pts.renderOrder = 5; pts.matrixAutoUpdate = false; pts.userData.n = n;
  return pts;
}
// ---- ツリーのまわりを走る小さな汽車 ----
function buildTrain() {
  const grp = new THREE.Group(), cars = [];
  const car = (fn) => { const save = TB; TB = new ThemeBuilder(false); fn(); const g = new THREE.Group(); finalizeBuilder(TB, g, matFor); g.traverse((o) => { o.matrixAutoUpdate = true; }); TB = save; grp.add(g); cars.push(g); };
  const wheels = (L) => { for (const x of [-L * 0.32, L * 0.32]) for (const z of [-0.15, 0.15]) box(TB, 'lam', 0, x - 0.07, 0, z - 0.02, x + 0.07, 0.14, z + 0.02, 0x20242e, { ao: 1 }); };
  // 機関車（前は＋x）
  car(() => { wheels(0.9); box(TB, 'lam', 0, -0.42, 0.1, -0.16, 0.46, 0.18, 0.16, 0x20242e, { ao: 1 }); tubeW(TB, 'orn', 0, [[-0.05, 0.34, 0], [0.42, 0.34, 0]], 0.15, 12, 0xc9202e); sphere(TB, 'orn', 0, 0.42, 0.34, 0, 0.15, 0xe0ae3c, 12, 8); box(TB, 'lam', 0, -0.42, 0.18, -0.18, -0.06, 0.62, 0.18, 0xc9202e, { ao: 0.9 }); box(TB, 'lam', 0, -0.47, 0.62, -0.22, 0, 0.67, 0.22, 0x1f7a45, { ao: 1 }); cylinder(TB, 'lam', 0, 0.28, 0, 0.05, 0.46, 0.66, 10, 0x20242e, true); cylinder(TB, 'lam', 0, 0.28, 0, 0.08, 0.63, 0.68, 10, 0xe0ae3c, true); box(TB, 'basic', 0, 0.55, 0.3, -0.05, 0.575, 0.39, 0.05, 0xffffff, { ao: 1 }); });
  for (const [c1, c2] of [[0x1f7a45, 0], [0x2f5fa8, 1], [0xe0ae3c, 2], [0xc9202e, 3]]) car(() => { wheels(0.7); box(TB, 'lam', 0, -0.35, 0.12, -0.18, 0.35, 0.32, 0.18, c1, { ao: 0.9 }); box(TB, 'lam', 0, -0.37, 0.32, -0.2, 0.37, 0.35, 0.2, 0xf3d27a, { ao: 1 }); const gc = [0xc9202e, 0xf4efe5, 0x2f5fa8, 0x1f7a45, 0xe0ae3c]; for (let k = 0; k < 3; k++) giftBox(-0.22 + k * 0.22, 0.34, (k % 2 ? 0.04 : -0.04), 0.19, 0.16 + 0.05 * ((k + c2) % 3), k * 0.5, gc[(k + c2) % 5], gc[(k + c2 + 1) % 5]); });
  grp.userData.cars = cars;
  return grp;
}
function updateTrain(t) {
  const g = themeState.train; if (!g) return;
  const r = 5.32, sp = 0.17;
  g.userData.cars.forEach((c, i) => { const a = -(t * sp) + i * (i ? 0.152 : 0) + (i ? 0.012 : 0); c.position.set(PLAZA.cx + Math.cos(a) * r, 0.565, PLAZA.cz + Math.sin(a) * r); c.rotation.y = -a + Math.PI / 2; });
}
// ---- 買い物客のサンタ帽（人の位置をそのまま使うので計算は増えない） ----
function buildSantaHats() {
  if (themeState.hats.length || !crowd.people || !crowd.people.length) return;
  const B = new Builder(false), bt = B.b('x', 0, 0);
  lathe(bt, 0, 0.01, [{ y: 1.665, rx: 0.122, rz: 0.13 }, { y: 1.715, rx: 0.124, rz: 0.132 }], 14, 0xffffff);
  lathe(bt, 0, 0.012, [{ y: 1.71, rx: 0.108, rz: 0.116 }, { y: 1.78, rx: 0.086, rz: 0.092 }, { y: 1.86, rx: 0.045, rz: 0.05 }, { y: 1.9, rx: 0.012, rz: 0.014 }], 14, 0xd1202e);
  sphere(B, 'x', 0, 0, 1.905, 0.02, 0.038, 0xffffff, 10, 8);
  const g = geoFromBuilder(B), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  for (const p of crowd.people) { const h = new THREE.InstancedMesh(g, m, CROWD_MAX >> 1); h.instanceMatrix = p.instanceMatrix; h.frustumCulled = false; h.visible = false; scene.add(h); themeState.hats.push([h, p]); }
}

// ---- テーマの組み立てと切り替え ----
function disposeTheme() {
  const s = themeState;
  for (const k of ['group', 'lights', 'snow', 'train']) { const o = s[k]; if (!o) continue; scene.remove(o); o.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); if (k === 'lights' || k === 'snow') o.material.dispose(); s[k] = null; }
}
function applyThemeLook() {
  const T = TH(), X = isXmas(), tx = themeTextures(settings.theme), s = themeState;
  s.hemi.color.setHex(T.hemi[0]); s.hemi.groundColor.setHex(T.hemi[1]); s.hemi.intensity = T.hemi[2];
  s.sun.color.setHex(T.sun[0]); s.sun.intensity = T.sun[1];
  RENDER.envK = T.envK; renderer.toneMappingExposure = T.exposure;
  scene.fog.color.setHex(T.fog); scene.background.setHex(T.bg);
  SURF.sunCol.value.setRGB(T.sunCol[0], T.sunCol[1], T.sunCol[2]).multiplyScalar(T.sunCol[3]);
  MAT.basic.color.setRGB(T.lamp[0], T.lamp[1], T.lamp[2]);
  MAT.skylight.map = tx.skylight; MAT.skylight.color.setScalar(T.skyK);
  MAT.sky.map = tx.sky; MAT.grass.map = tx.grass; MAT.grass.color.setHex(T.grass); MAT.asphalt.color.setHex(T.asphalt);
  MAT.poster.map = tx.poster; MAT.deco.map = tx.deco; MAT.deco.emissiveMap = tx.deco; MAT.medal.map = tx.medal;
  MAT.runner.map = X ? TEX.carpet : TEX.wood; MAT.runner.normalMap = X ? TEX.carpetN : TEX.woodN; MAT.runner.roughness = X ? 0.95 : 0.5;
  MAT.runner.color.setScalar(X ? 1.25 : 1);
  MAT.deco.emissiveIntensity = X ? 0.34 : 0.1; MAT.poster.color.setScalar(X ? 1.0 : 1.15);
  MAT.jet.visible = !X; MAT.water.visible = !X;
  for (const [h] of s.hats) h.visible = X;
  pzLook();
}
function buildTheme() {
  const X = isXmas(), T = TH(), s = themeState;
  disposeTheme();
  PZ.old = PZ.old.filter((m) => m.userData.pz === 1); ML.old = ML.old.filter((m) => m.userData.pz === 1);
  pzApply(settings.theme); mlApply(settings.theme);
  TB = new ThemeBuilder(true); LP.a = []; LP.keep = [];
  themeFloors(T); themeCeilings(T); themeColumns(T, X); themeWalls(T, X); themeArches(T, X); themeShops(T, X); themeRails(T, X); themeVoids(T, X); themeGreens(T, X); withMall(() => themeOutdoor(X));
  if (X) plazaXmas(T); else plazaGreen(T);
  s.group = new THREE.Group();
  finalizeBuilder(TB, s.group, matFor, 2);
  TB = null;
  if (PZ.on) LP.a = LP.a.filter((p) => !pzIn(p[0], p[2]) || (p[0] < 166.2 && p[1] > 3 && p[2] > 23.2 && p[2] < 28.8) || p[2] > 86.4 || (p[2] < 21.6 && (p[1] > 6 || p[0] > 210))).concat(pzPart(settings.theme));
  if (ML.on) LP.a = LP.a.filter((p) => pzIn(p[0], p[2]) || !mlIn(p[0], p[2])).concat(mlPart(settings.theme));
  LP.a = LP.a.concat(LP.keep);
  scene.add(s.group); s.group.updateMatrixWorld(true);
  s.lights = buildLights(); if (s.lights) { s.lights.layers.enable(2); scene.add(s.lights); }
  if (X) { s.snow = buildSnow(); scene.add(s.snow); s.train = buildTrain(); scene.add(s.train); updateTrain(0); }
  buildSantaHats();
  s.key = settings.theme; s.low = settings.quality === 'low';
  applyThemeLook();
  themeQuality();
}
// 画質に合わせて粒の数を変える
function themeQuality() {
  if (themeState.built && !themeState.busy && themeState.low !== (settings.quality === 'low')) { themeState.busy = true; buildTheme(); themeState.busy = false; return; }
  const s = themeState, q = settings.quality, k = q === 'low' ? 0.42 : q === 'mid' ? 0.85 : 1;
  if (s.lights) s.lights.geometry.setDrawRange(0, Math.floor(s.lights.userData.n * k));
  if (s.snow) s.snow.geometry.setDrawRange(0, Math.floor(s.snow.userData.n * (q === 'low' ? 0.3 : q === 'mid' ? 0.75 : 1)));
  LIGHT_U.uFar.value = q === 'low' ? 85 : q === 'mid' ? 130 : 190;
  LIGHT_U.uK.value = q === 'low' ? 0.85 : 1;
}
// テーマを切り替える（タイトル・設定から）
function setTheme(key) {
  if (!THEME_KEYS.includes(key) || (key === themeState.key && key === settings.theme)) return;
  settings.theme = key; saveSettings();
  document.body.dataset.theme = key;
  if (!themeState.built) return;
  // 広場パックを読みこんでから切り替える（だめな時は、もとの見た目で切り替える）
  const go = () => { if (settings.theme === key) { buildTheme(); captureEnvironment(); } };
  if (!PZ.on || (pzHas(key) && (!ML.on || mlHas(key)))) go(); else pzPrepare(key).then(() => mlPrepare(key)).then(go, go);
}
function updateTheme(dt) {
  // 「HUNTER BOX」の看板は、まんなかのツリーにかくれないよう、見ている人の側に出す
  if (G.hboxSign && G.hbox) { const dx = camera.position.x - HBOX.cx, dz = camera.position.z - HBOX.cz, l = Math.hypot(dx, dz) || 1, r = Math.min(6.6, l * 0.6); G.hboxSign.position.set(HBOX.cx + dx / l * r, LEVEL[HBOX.f] + 4.2, HBOX.cz + dz / l * r); }
  LIGHT_U.uT.value += dt;
  if (camera && renderer) LIGHT_U.uPx.value = renderer.getContext().drawingBufferHeight * 0.5 / Math.tan(camera.fov * Math.PI / 360);
  updateTrain(LIGHT_U.uT.value);
  for (const [h, p] of themeState.hats) if (h.visible) h.count = Math.ceil(p.count * 0.7);
}

// ---------------------------------------------------------
// 11. 店内のつくり（入った時・近づいた時だけ形を作る。当たり判定は最初に全部計算）
// ---------------------------------------------------------
function makeCtx(u, f) {
  const fx = [];
  const isAnchor = u.type === 'anchor';
  const s = isAnchor ? 1 : u.s, x0 = isAnchor ? 0 : u.x0, zf = isAnchor ? 0 : u.zf;
  const reserve = [];
  if (!isAnchor && u.doorU0 !== undefined) reserve.push([u.doorU0 - 0.4, -5, u.doorU1 + 0.4, 2.4]);
  const R = (u0, v0, u1, v1) => {
    const a = x0 + Math.min(u0, u1), b = x0 + Math.max(u0, u1);
    const za = zf + s * v0, zb = zf + s * v1;
    return [a, Math.min(za, zb), b, Math.max(za, zb)];
  };
  const W2 = (u, v) => [x0 + u, zf + s * v];
  const hit = (u0, v0, u1, v1) => reserve.some((r) => Math.min(u0, u1) < r[2] && Math.max(u0, u1) > r[0] && Math.min(v0, v1) < r[3] && Math.max(v0, v1) > r[1]);
  const dirOf = (fc) => {
    switch (fc) {
      case 'front': return s > 0 ? '-z' : '+z';
      case 'back': return s > 0 ? '+z' : '-z';
      case 'left': return '-x';
      case 'right': return '+x';
      case 'top': return '+y';
      default: return fc;
    }
  };
  return {
    W: u.W, D: u.D, fx, f,
    reserve(u0, v0, u1, v1) { reserve.push([Math.min(u0, u1), Math.min(v0, v1), Math.max(u0, u1), Math.max(v0, v1)]); },
    free(u0, v0, u1, v1) { return !hit(u0, v0, u1, v1); },
    box(u0, v0, u1, v1, y0, y1, col, o) {
      o = o || {};
      const block = o.block !== false;
      if (block && !o.force && hit(u0, v0, u1, v1)) return false;
      const [a, b, c, d] = R(u0, v0, u1, v1);
      fx.push({ t: 'box', x0: a, z0: b, x1: c, z1: d, y0, y1, col, mat: o.mat || 'lam', block, top: o.top, ao: o.ao, plain: o.plain });
      return true;
    },
    prod(u0, v0, u1, v1, y0, y1, reg, fc, tint, o) { const [a, b, c, d] = R(u0, v0, u1, v1); fx.push({ t: 'prod', x0: a, z0: b, x1: c, z1: d, y0, y1, reg, dir: dirOf(fc), tint, deco: !(o && o.deco === false) }); },
    scr(u0, v0, u1, v1, y0, y1, reg, fc) { const [a, b, c, d] = R(u0, v0, u1, v1); fx.push({ t: 'scr', x0: a, z0: b, x1: c, z1: d, y0, y1, reg, dir: dirOf(fc) }); },
    glass(u0, v0, u1, v1, y0, y1) { const [a, b, c, d] = R(u0, v0, u1, v1); fx.push({ t: 'box', x0: a, z0: b, x1: c, z1: d, y0, y1, col: 0xffffff, mat: 'glass', block: false }); },
    cyl(u, v, r, y0, y1, col, o) {
      o = o || {};
      const block = o.block !== false;
      if (block && !o.force && hit(u - r, v - r, u + r, v + r)) return false;
      const [a, b, c, d] = R(u - r, v - r, u + r, v + r);
      fx.push({ t: 'cyl', x: (a + c) / 2, z: (b + d) / 2, r, y0, y1, col, seg: o.seg || 10, block });
      return true;
    },
    // いす：座面（当たり判定あり）＋脚＋背もたれ。back は背もたれの側。style: metal（金属脚）/ wood（木）/ fabric（布張り）/ stool（丸いす）
    chair(u0, v0, u1, v1, back, col, style) { return propChair(this, u0, v0, u1, v1, back, col, style || 'metal'); },
    // テーブル：天板＋脚（当たり判定は天板の範囲）。style: four（4本脚）/ ped（1本脚）/ ped2（2本脚）/ nest（下に棚）
    table(u0, v0, u1, v1, h, col, style, o) { return propTable(this, u0, v0, u1, v1, h, col, style || 'four', o || {}); },
    // ソファ席：背もたれの側（front/back/left/right）と高さ
    booth(u0, v0, u1, v1, back, col, h, o) { return propBooth(this, u0, v0, u1, v1, back, col, h || 1.15, o || {}); },
    blob(u, v, y, r, col) { const [a, b, c, d] = R(u, v, u, v); fx.push({ t: 'blob', x: (a + c) / 2, z: (b + d) / 2, y, r, col }); },
    // ---- 組み合わせ用の形（角の丸い箱・当たり判定だけ・回転体・パイプ・押し出し） ----
    rbox(u0, v0, u1, v1, y0, y1, col, o) {
      o = o || {};
      const block = o.block !== false;
      if (block && !o.force && hit(u0, v0, u1, v1)) return false;
      const [a, b, c, d] = R(u0, v0, u1, v1);
      fx.push({ t: 'rbox', x0: a, z0: b, x1: c, z1: d, y0, y1, col, mat: o.mat || 'lam', block, top: o.top, ao: o.ao, r: o.r, bev: o.bev, seg: o.seg, skip: o.skip, uvs: o.uvs });
      return true;
    },
    solid(u0, v0, u1, v1, o) {
      o = o || {};
      if (!o.force && hit(u0, v0, u1, v1)) return false;
      const [a, b, c, d] = R(u0, v0, u1, v1);
      fx.push({ t: 'hit', x0: a, z0: b, x1: c, z1: d });
      return true;
    },
    lathe(u, v, prof, col, o) {
      o = o || {};
      let rmax = 0;
      for (const p of prof) rmax = Math.max(rmax, p[0] * Math.max(o.sx || 1, o.sz || 1));
      const block = o.block === true;
      if (block && !o.force && hit(u - rmax, v - rmax, u + rmax, v + rmax)) return false;
      const P = W2(u, v);
      fx.push({ t: 'lathe', x: P[0], z: P[1], prof, col, mat: o.mat || 'lam', seg: o.seg || 12, block, rmax, flat: o.flat, capT: o.capT, capB: o.capB, cols: o.cols, sx: o.sx, sz: o.sz, rot: o.rot });
      return true;
    },
    tube(pts, r, col, o) {
      o = o || {};
      const wp = (o.round ? roundPath(pts, o.round, 3) : pts).map((p) => { const w = W2(p[0], p[2]); return [w[0], p[1], w[1]]; });
      fx.push({ t: 'tube', pts: wp, r, col, mat: o.mat || 'steel', seg: o.seg || 6 });
    },
    // axis='u': u=a0〜a1 に押し出す（prof=[[v, y],...]）/ axis='v': v=a0〜a1（prof=[[u, y],...]）
    ext(axis, a0, a1, prof, col, o) {
      o = o || {};
      if (o.hit) { if (!o.force && hit(o.hit[0], o.hit[1], o.hit[2], o.hit[3])) return false; }
      let wax, wa0, wa1, wp;
      if (axis === 'u') { wax = 'x'; wa0 = x0 + a0; wa1 = x0 + a1; wp = prof.map((p) => [zf + s * p[0], p[1]]); }
      else { wax = 'z'; wa0 = zf + s * a0; wa1 = zf + s * a1; wp = prof.map((p) => [x0 + p[0], p[1]]); }
      const hr = o.hit ? R(o.hit[0], o.hit[1], o.hit[2], o.hit[3]) : null;
      fx.push({ t: 'ext', ax: wax, a0: Math.min(wa0, wa1), a1: Math.max(wa0, wa1), prof: wp, col, mat: o.mat || 'lam', smooth: o.smooth, cols: o.cols, skip: o.skip, uvs: o.uvs, hit: hr });
      return true;
    },
    sign(idx, u0, v0, u1, v1, y, h, fc) { const [a, b, c, d] = R(u0, v0, u1, v1); fx.push({ t: 'sign', idx, x0: a, z0: b, x1: c, z1: d, y, h, dir: dirOf(fc) }); },
  };
}
// ---- 什器どうしの「同じ位置に重なった面」を、約2mmずつ外へずらす（ちらつき防止。当たり判定は元の大きさのまま） ----
// 小さい面（飾りや部品）が上に見えるようにする。o.e = [x0側, x1側, y0側, y1側, z0側, z1側] のふくらみ
const FACE_STEP = 0.0018;
function separateFaces(fx) {
  const dirs = [[], [], [], [], [], []];
  for (const o of fx) {
    let b, only = null;
    if (o.t === 'box' || o.t === 'rbox') b = [o.x0, o.x1, o.y0, o.y1, o.z0, o.z1];
    else if (o.t === 'ext') {   // 押し出しは、両はしのふただけ動かせる
      let p0 = Infinity, p1 = -Infinity, q0 = Infinity, q1 = -Infinity;
      for (const p of o.prof) { p0 = Math.min(p0, p[0]); p1 = Math.max(p1, p[0]); q0 = Math.min(q0, p[1]); q1 = Math.max(q1, p[1]); }
      b = o.ax === 'x' ? [o.a0, o.a1, q0, q1, p0, p1] : [p0, p1, q0, q1, o.a0, o.a1];
      only = o.ax === 'x' ? 0 : 2;
    } else continue;
    const lo = [Math.min(b[0], b[1]), Math.min(b[2], b[3]), Math.min(b[4], b[5])], hi = [Math.max(b[0], b[1]), Math.max(b[2], b[3]), Math.max(b[4], b[5])];
    for (let ax = 0; ax < 3; ax++) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, area = (hi[u] - lo[u]) * (hi[v] - lo[v]);
      for (let sd = 0; sd < 2; sd++) {
        if (ax === 1 && sd === 0 && lo[1] < 0.002) continue;   // 床に接した底は見えない
        dirs[ax * 2 + sd].push({ o, c: sd ? hi[ax] : lo[ax], u0: lo[u], u1: hi[u], v0: lo[v], v1: hi[v], area, fixed: only !== null && only !== ax, glass: o.mat === 'glass' || o.mat === 'glassDark', lv: 0, near: null });
      }
    }
  }
  const over = (a, b) => Math.min(a.u1, b.u1) - Math.max(a.u0, b.u0) > 0.002 && Math.min(a.v1, b.v1) - Math.max(a.v0, b.v0) > 0.002;
  // 同じ高さの面だけを集めて、重なっている組を探す
  const pairs = (list, fn) => {
    list.sort((a, b) => a.c - b.c);
    for (let i = 0; i < list.length;) {
      let j = i + 1; while (j < list.length && list[j].c - list[j - 1].c < 0.0008) j++;
      if (j - i > 1) {
        const g = list.slice(i, j).sort((a, b) => a.u0 - b.u0);
        for (let p = 0; p < g.length; p++) for (let q = p + 1; q < g.length && g[q].u0 < g[p].u1; q++) if (g[p].o !== g[q].o && over(g[p], g[q])) fn(g[p], g[q]);
      }
      i = j;
    }
  };
  const push = (o, k, d) => { if (!o.e) o.e = [0, 0, 0, 0, 0, 0]; o.e[k] = d; };
  dirs.forEach((list, k) => {
    const hit = [];
    pairs(list, (a, b) => { (a.near || (a.near = [])).push(b); (b.near || (b.near = [])).push(a); });
    list.forEach((a, i) => { a.i = i; if (a.near) hit.push(a); });
    hit.sort((a, b) => (b.fixed - a.fixed) || (b.area - a.area) || (a.i - b.i));
    const done = new Set();
    for (const a of hit) {
      if (!a.fixed) { const used = new Set(); for (const b of a.near) if (done.has(b)) used.add(b.lv); while (used.has(a.lv)) a.lv++; for (const b of a.near) if (done.has(b) && b.lv >= a.lv) a.lv = b.lv + 1; a.lv = Math.min(a.lv, 5); if (a.lv) push(a.o, k, a.lv * FACE_STEP); }
      done.add(a);
    }
  });
  // ガラスは両面が見えるので、となりの物とぴったり接した面も少し引っこめる
  for (let k = 0; k < 6; k += 2) {
    const g = dirs[k].concat(dirs[k + 1]);
    dirs[k].forEach((a) => { a.sd = 0; }); dirs[k + 1].forEach((a) => { a.sd = 1; });
    pairs(g, (a, b) => { if (a.sd === b.sd || a.glass === b.glass) return; const q = a.glass ? a : b; if (!q.lv) push(q.o, k + q.sd, -FACE_STEP); });
  }
}
// ずらした後の大きさ（ずらしていなければ、そのまま返す）
function shifted(o) {
  const e = o.e;
  if (!e) return o;
  if (o.t === 'ext') { const k = o.ax === 'x' ? 0 : 4; return Object.assign({}, o, { a0: o.a0 - e[k], a1: o.a1 + e[k + 1] }); }
  return Object.assign({}, o, { x0: o.x0 - e[0], x1: o.x1 + e[1], y0: o.y0 - e[2], y1: o.y1 + e[3], z0: o.z0 - e[4], z1: o.z1 + e[5] });
}
const DIRV = { '-z': [0, -1], '+z': [0, 1], '-x': [-1, 0], '+x': [1, 0] };
function buildFixtures(B, f, fx, doRaster) {
  const y0 = LEVEL[f];
  const lift = (prof) => prof.map((p) => [p[0], p[1] + y0]);
  for (const o of fx) {
    const m = shifted(o);
    if (o.t === 'box') {
      if (isFancyBox(o)) fancyBox(B, f, m, y0);
      else box(B, o.mat, f, m.x0, y0 + m.y0, m.z0, m.x1, y0 + m.y1, m.z1, o.col, { top: o.top, ao: o.ao, skip: o.mat === 'glass' ? 'b' : '' });
      if (doRaster && o.block) rasterFixtureRect(f, o.x0, o.z0, o.x1, o.z1);
    } else if (o.t === 'rbox') {
      rbox(B, o.mat, f, m.x0, y0 + m.y0, m.z0, m.x1, y0 + m.y1, m.z1, o.col, { top: o.top, ao: o.ao, r: o.r, bev: o.bev, seg: o.seg, skip: o.skip, uvs: o.uvs });
      if (doRaster && o.block) rasterFixtureRect(f, o.x0, o.z0, o.x1, o.z1);
    } else if (o.t === 'lathe') {
      latheW(B, o.mat, f, o.x, o.z, lift(o.prof), o.seg, o.col, o);
      if (doRaster && o.block) rasterRound(f, o.x, o.z, o.rmax);
    } else if (o.t === 'tube') {
      tubeW(B, o.mat, f, o.pts.map((p) => [p[0], p[1] + y0, p[2]]), o.r, o.seg, o.col);
    } else if (o.t === 'ext') {
      extrudeW(B, o.mat, f, o.ax, m.a0, m.a1, lift(o.prof), o.col, o);
      if (doRaster && o.hit) rasterFixtureRect(f, o.hit[0], o.hit[1], o.hit[2], o.hit[3]);
    } else if (o.t === 'hit') {
      if (doRaster) rasterFixtureRect(f, o.x0, o.z0, o.x1, o.z1);
    } else if (o.t === 'cyl') {
      cylinder(B, 'lam', f, o.x, o.z, o.r, y0 + o.y0, y0 + o.y1, o.seg, o.col, true);
      if (doRaster && o.block) rasterRound(f, o.x, o.z, o.r);
    } else if (o.t === 'prod' || o.t === 'scr') {
      const yy0 = y0 + o.y0, yy1 = y0 + o.y1;
      if (o.dir === '+y') { if (o.t === 'prod') prodTop(B, f, o.x0, o.z0, o.x1, o.z1, yy1 + 0.006, o.reg, o.tint); continue; }
      const [nx, nz] = DIRV[o.dir];
      let ax, az, bx, bz;
      if (o.dir === '-z') { ax = o.x0; bx = o.x1; az = bz = o.z0 - 0.012; }
      else if (o.dir === '+z') { ax = o.x0; bx = o.x1; az = bz = o.z1 + 0.012; }
      else if (o.dir === '-x') { az = o.z0; bz = o.z1; ax = bx = o.x0 - 0.012; }
      else { az = o.z0; bz = o.z1; ax = bx = o.x1 + 0.012; }
      if (o.t === 'prod') { prodWall(B, f, ax, az, bx, bz, yy0, yy1, nx, nz, o.reg, o.tint); if (o.deco) prodDeco(B, f, ax, az, bx, bz, yy0, yy1, nx, nz, o.reg); }
      else screenQuad(B, f, ax, az, bx, bz, yy0, yy1, nx, nz, o.reg);
    } else if (o.t === 'blob') {
      blob(B, 'lam', f, o.x, y0 + o.y, o.z, o.r, o.r, o.r, o.col);
    } else if (o.t === 'sign') {
      const [nx, nz] = DIRV[o.dir];
      const cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2;
      const w = Math.max(o.x1 - o.x0, o.z1 - o.z0);
      signQuad(B, signUV(o.idx), f, cx + nx * 0.02, y0 + o.y, cz + nz * 0.02, nx, nz, w, o.h);
    }
  }
}
// 当たり判定のある四角い什器は、角を丸めて足元に台輪（少し引っこんだ黒い台）を付ける
function isFancyBox(o) {
  if (!o.block || o.mat !== 'lam' || o.plain) return false;
  const h = o.y1 - o.y0, mn = Math.min(o.x1 - o.x0, o.z1 - o.z0), mx = Math.max(o.x1 - o.x0, o.z1 - o.z0);
  return h >= 0.3 && h <= 2.52 && mn >= 0.25 && mx <= 60;
}
function fancyBox(B, f, o, y0) {
  const h = o.y1 - o.y0, mn = Math.min(o.x1 - o.x0, o.z1 - o.z0);
  const kick = o.y0 < 0.001 && h >= 0.55 ? 0.085 : 0;
  if (kick) {
    const ins = Math.min(0.035, mn * 0.1);
    box(B, 'lam', f, o.x0 + ins, y0, o.z0 + ins, o.x1 - ins, y0 + kick, o.z1 - ins, mulC(o.col, 0.3), { skip: 'tb', ao: 1 });
  }
  rbox(B, 'lam', f, o.x0, y0 + o.y0 + kick, o.z0, o.x1, y0 + o.y1, o.z1, o.col, { top: o.top, ao: o.ao, r: Math.min(0.028, mn * 0.12), bev: 0.01, seg: 2, skip: kick ? '' : 'b' });
}
// 棚の商品の前に「値札レール」、吊るし服にはハンガーパイプ、冷蔵ケースにはガラス扉の枠を付ける
function prodDeco(B, f, ax, az, bx, bz, y0, y1, nx, nz, reg) {
  const L = Math.hypot(bx - ax, bz - az);
  if (L < 0.4) return;
  const tx = (bx - ax) / L, tz = (bz - az) / L;
  const piece = (t0, t1, out0, out1, ya, yb, col, mat) => {
    const p0 = [ax + tx * t0 + nx * out0, az + tz * t0 + nz * out0], p1 = [ax + tx * t1 + nx * out1, az + tz * t1 + nz * out1];
    box(B, mat || 'plastic', f, Math.min(p0[0], p1[0]), ya, Math.min(p0[1], p1[1]), Math.max(p0[0], p1[0]), yb, Math.max(p0[1], p1[1]), col, { ao: 0.92 });
  };
  if (reg === 3) {
    const yb = y1 - (y1 - y0) * 0.035;
    const p0 = [ax + nx * 0.035, yb, az + nz * 0.035], p1 = [bx + nx * 0.035, yb, bz + nz * 0.035];
    tubeW(B, 'chrome', f, [p0, p1], 0.011, 6, 0xdfe3e8);
    const nb = Math.max(2, Math.round(L / 1.2) + 1);
    for (let i = 0; i < nb; i++) { const t = (i / (nb - 1)) * (L - 0.06) + 0.03; piece(t - 0.012, t + 0.012, -0.012, 0.04, yb - 0.012, yb + 0.012, 0xcfd3d8, 'chrome'); }
    return;
  }
  if (reg === 7) {
    const nd = Math.max(1, Math.round(L / 0.75));
    for (let i = 0; i <= nd; i++) { const t = (i / nd) * L; piece(t - 0.018, t + 0.018, -0.012, 0.035, y0 - 0.02, y1 + 0.02, 0x2b2f35, 'metal'); }
    piece(0, L, -0.012, 0.035, y1, y1 + 0.07, 0x2b2f35, 'metal');
    piece(0, L, -0.012, 0.035, y0 - 0.08, y0, 0x2b2f35, 'metal');
    for (let i = 0; i < nd; i++) { const t = ((i + 0.5) / nd) * L + (L / nd) * 0.38; piece(t - 0.01, t + 0.01, 0.035, 0.06, y0 + (y1 - y0) * 0.3, y0 + (y1 - y0) * 0.7, 0xd8dce0, 'chrome'); }
    const g0 = [ax + nx * 0.03, az + nz * 0.03], g1 = [bx + nx * 0.03, bz + nz * 0.03];
    face(B.b('glass', f, (ax + bx) / 2), [[g0[0], y0, g0[1]], [g1[0], y0, g1[1]], [g1[0], y1, g1[1]], [g0[0], y1, g0[1]]], [nx, 0, nz], 0xffffff);
    return;
  }
  const rows = reg === 4 ? 5 : 4, rh = (y1 - y0) / rows;
  const lip = reg === 1 ? 0x8a6a48 : 0xe6e8ea, g = nx ? 0.004 : 0.002;   // g：台の四すみで、となりの面のレールと重ならないようにずらす
  for (let k = 0; k < rows; k++) {
    const yk = y0 + k * rh;
    piece(g, L - g, -0.012, 0.03, yk - 0.004 - g, yk + Math.min(0.045, rh * 0.12) + g, lip);
  }
  piece(g, L - g, -0.012, 0.02, y1 - g, y1 + 0.02 + g, lip);
}
// 丸い什器は丸く塗る（四角だと角のまわりを歩けない）。細いものは少しでも重なれば塗る
function rasterRound(f, x, z, r) {
  if (r < 0.2) rasterRect(f, x - r * 0.85, z - r * 0.85, x + r * 0.85, z + r * 0.85, C_SOLID, null, 'k');
  else rasterCircle(f, x, z, r * 0.96, C_SOLID, null);
}
function rasterFixtures(f, fx) {
  for (const o of fx) {
    if ((o.t === 'box' || o.t === 'rbox') && o.block) rasterFixtureRect(f, o.x0, o.z0, o.x1, o.z1);
    else if (o.t === 'hit') rasterFixtureRect(f, o.x0, o.z0, o.x1, o.z1);
    else if (o.t === 'ext' && o.hit) rasterFixtureRect(f, o.hit[0], o.hit[1], o.hit[2], o.hit[3]);
    else if (o.t === 'cyl' && o.block) rasterRound(f, o.x, o.z, o.r);
    else if (o.t === 'lathe' && o.block) rasterRound(f, o.x, o.z, o.rmax);
  }
}

// ---- 共通パーツ ----
function placeRegister(c, u, col) {
  const W = c.W;
  const fr = frameOf(c, 0, 0, 1, 0, 0, 1);
  // レジカウンター（角の丸い台＋天板）の上に POS端末・お客さま側の画面・カード端末・袋
  const deco = (u0, v0, u1, v1) => {
    posSet(fr, (u0 + u1) / 2 - 0.15, (v0 + v1) / 2, 1.0);
    c.rbox(u1 - 0.42, v0 + 0.08, u1 - 0.12, v0 + 0.3, 1.0, 1.0 + 0.18, 0xf4efe6, { block: false, r: 0.02, seg: 1, mat: 'lam' });
  };
  if (u.doorU0 >= 3.2 && c.free(0.75, 3.0, 2.35, 3.65)) { c.box(0.75, 3.0, 2.35, 3.65, 0, 1.0, col, { top: 0x3a3a3a }); deco(0.75, 3.0, 2.35, 3.65); return 'L'; }
  if (W - u.doorU1 >= 3.2 && c.free(W - 2.35, 3.0, W - 0.75, 3.65)) { c.box(W - 2.35, 3.0, W - 0.75, 3.65, 0, 1.0, col, { top: 0x3a3a3a }); deco(W - 2.35, 3.0, W - 0.75, 3.65); return 'R'; }
  if (c.D > 10) { c.box(0.75, c.D - 2.7, 2.35, c.D - 2.05, 0, 1.0, col, { top: 0x3a3a3a }); deco(0.75, c.D - 2.7, 2.35, c.D - 2.05); return 'B'; }
  return '';
}
function mannequin(c, u, v, cloth) {
  // 回転体の胴（肩・くびれ）＋腕＋首＋頭＋丸い台（いくつもの形を組み合わせる）
  propMannequin(c, u, v, cloth);
}
function gridPlace(a0, a1, size, gap) {
  const n = Math.max(0, Math.floor((a1 - a0 + gap) / (size + gap)));
  if (n === 0) return [];
  const total = n * size + (n - 1) * gap, off = a0 + ((a1 - a0) - total) / 2;
  const out = [];
  for (let i = 0; i < n; i++) out.push(off + i * (size + gap));
  return out;
}

// ---- 服屋 ----
function tplApparel(c, u, R) {
  const W = c.W, D = c.D, sub = u.sub;
  const tint = sub === 'suits' ? 0x5d6478 : sub === 'kids' ? 0xfff0f6 : sub === 'mens' ? 0xc9d1dc : sub === 'zora' ? 0xdedede : 0xffffff;
  const wallCol = sub === 'zora' ? 0xfafafa : sub === 'monoqlo' ? 0xffffff : u.wallCol;
  const tableCol = sub === 'zora' ? 0x1c1c1c : sub === 'suits' ? 0x5a4632 : R.pick([0xe8dccb, 0xffffff, 0xd7c3a6, 0x6b5844]);
  const fit = D >= 9 && W >= 7;
  const nFit = !fit ? 0 : W >= 16 ? 4 : W >= 10 ? 3 : 2;
  const fitW = nFit * 1.3;
  c.box(0.12, 2.6, 0.62, D - 0.75, 0, 2.5, wallCol);
  if (sub === 'sports') c.prod(0.12, 2.6, 0.62, D - 0.75, 0.2, 2.25, 4, 'right');
  else c.prod(0.12, 2.6, 0.62, D - 0.75, 0.3, 2.2, 3, 'right', tint);
  const rEnd = fit ? D - 2.5 : D - 0.75;
  c.box(W - 0.62, 2.6, W - 0.12, rEnd, 0, 2.5, wallCol);
  c.prod(W - 0.62, 2.6, W - 0.12, rEnd, 0.3, 2.2, 3, 'left', tint);
  const bEnd = fit ? W - 0.12 - fitW - 0.2 : W - 0.62;
  if (bEnd - 0.62 > 0.8) { c.box(0.62, D - 0.62, bEnd, D - 0.12, 0, 2.5, wallCol); c.prod(0.62, D - 0.62, bEnd, D - 0.12, 0.15, 2.3, 2, 'front', tint); }
  if (fit) {
    const fu0 = W - 0.12 - fitW, fv0 = D - 0.12 - 1.6, fv1 = D - 0.12;
    for (let i = 0; i <= nFit; i++) { const uu = fu0 + i * 1.3; c.box(uu - 0.03, fv0, uu + 0.03, fv1, 0, 2.2, 0xf7f5f2); }
    c.box(fu0, fv0 - 0.02, fu0 + fitW, fv0 + 0.04, 2.2, 2.5, 0xf7f5f2, { block: false });
    const cc = R.pick([0x8b2635, 0x2e4a62, 0x6b5844, 0x404048, 0xc9b79c]);
    for (let i = 0; i < nFit; i++) {
      const a = fu0 + i * 1.3 + 0.08;
      c.box(a, fv0 - 0.01, a + 0.66, fv0 + 0.03, 0.3, 2.15, cc, { block: false });
      c.box(fu0 + i * 1.3 + 0.2, fv1 - 0.06, fu0 + i * 1.3 + 1.1, fv1 - 0.02, 0.4, 1.9, 0xdfe7ec, { block: false });
    }
  }
  placeRegister(c, u, tableCol === 0x1c1c1c ? 0x1c1c1c : 0xf3efe8);
  const cloth = R.pick([0xc0392b, 0x2e4a62, 0xe8d5b5, 0x3c3c44, 0x8fb3c9, 0xf3a6b8]);
  if (u.doorU0 - 0.9 > 0.7) mannequin(c, u.doorU0 - 0.95, 0.95, cloth);
  if (u.doorU1 + 0.9 < W - 0.7) mannequin(c, u.doorU1 + 0.95, 0.95, R.pick([0x6b5844, 0x1f2430, 0xd9cbb3, 0x9b1b30]));
  const a0 = 1.55, a1 = W - 1.55, v0 = 4.3, v1 = D - (fit ? 2.6 : 1.7);
  const tables = ['monoqlo', 'fast', 'family'].includes(sub);
  const tw = 1.6, td = 1.0;
  const us = gridPlace(a0, a1, tw, 1.45), vs = gridPlace(v0, v1, td, 1.65);
  vs.forEach((vv, r) => us.forEach((uu, k) => {
    const isTable = tables ? (r % 3 !== 2) : ((r + k) % 2 === 0);
    if (isTable) {
      // 2段の陳列テーブル（天板＋脚＋下の棚）
      const woodT = tableCol === 0xd7c3a6 || tableCol === 0x6b5844 || tableCol === 0x5a4632;
      if (c.table(uu, vv, uu + tw, vv + td, 0.82, tableCol, 'nest', { prodReg: 2, tint, thick: 0.05, mat: woodT ? 'wood' : 'lam', legCol: tableCol === 0x1c1c1c ? 0x1c1c1c : 0x3a3d42 })) c.prod(uu + 0.06, vv + 0.06, uu + tw - 0.06, vv + td - 0.06, 0.82, 0.82, 2, 'top', tint);
    } else {
      // 吊るし服のラック（足・柱・パイプ）
      propRack(c, uu, vv + 0.28, uu + tw, vv + 0.72, sub === 'kids' ? 1.2 : 1.5, tint);
    }
  }));
  if (sub === 'sports' && W > 9 && D > 10) {
    const bu = W / 2 - 0.6, bv = 2.9;
    if (c.box(bu, bv, bu + 1.2, bv + 0.9, 0, 0.6, 0x2b2b2b)) for (let i = 0; i < 6; i++) c.blob(bu + 0.25 + (i % 3) * 0.35, bv + 0.25 + Math.floor(i / 3) * 0.4, 0.75, 0.17, [0xffffff, 0xf2a03d, 0x2d6bd8][i % 3]);
  }
}

// ---- 靴屋 ----
function tplShoes(c, u, R) {
  const W = c.W, D = c.D, wc = u.sub === 'big' ? 0xffffff : u.wallCol;
  c.box(0.12, 2.6, 0.6, D - 0.6, 0, 2.3, wc); c.prod(0.12, 2.6, 0.6, D - 0.6, 0.15, 2.2, 4, 'right');
  c.box(W - 0.6, 2.6, W - 0.12, D - 0.6, 0, 2.3, wc); c.prod(W - 0.6, 2.6, W - 0.12, D - 0.6, 0.15, 2.2, 4, 'left');
  c.box(0.6, D - 0.6, W - 0.6, D - 0.12, 0, 2.3, wc); c.prod(0.6, D - 0.6, W - 0.6, D - 0.12, 0.15, 2.2, 4, 'front');
  placeRegister(c, u, 0xf3efe8);
  const us = gridPlace(1.6, W - 1.6, 1.7, 1.4), vs = gridPlace(4.3, D - 1.8, 0.8, 1.6);
  vs.forEach((vv, r) => us.forEach((uu) => {
    if (r % 2 === 0) { if (c.table(uu, vv, uu + 1.7, vv + 0.8, 0.7, 0xe9e3d8, 'nest', { prodReg: 4, thick: 0.05 })) c.prod(uu + 0.05, vv + 0.05, uu + 1.65, vv + 0.75, 0.7, 0.7, 4, 'top'); }
    else benchSeat(c, uu + 0.15, vv + 0.18, uu + 1.55, vv + 0.62, 0.45, R.pick([0x2b2b2b, 0x6b5844, 0x8b2635]));
  }));
}

// ---- ショーケースの店（バッグ・アクセ・メガネ） ----
function tplShowcase(c, u, R) {
  const W = c.W, D = c.D, sub = u.sub;
  const reg = sub === 'bags' ? 6 : 5;
  const tint = sub === 'bags' ? 0xd6b48c : sub === 'glasses' ? 0xaab0ba : 0xffffff;
  const baseCol = sub === 'glasses' ? 0x1e1e1e : R.pick([0xf6f2ea, 0xe8dccb, 0x2b2b2b, 0xffffff]);
  const wc = sub === 'glasses' ? 0xf4f4f4 : u.wallCol;
  c.box(0.12, 2.6, 0.55, D - 0.55, 0, 2.3, wc); c.prod(0.12, 2.6, 0.55, D - 0.55, 0.4, 2.1, reg, 'right', tint);
  c.box(W - 0.55, 2.6, W - 0.12, D - 0.55, 0, 2.3, wc); c.prod(W - 0.55, 2.6, W - 0.12, D - 0.55, 0.4, 2.1, reg, 'left', tint);
  c.box(0.55, D - 0.55, W - 0.55, D - 0.12, 0, 2.3, wc); c.prod(0.55, D - 0.55, W - 0.55, D - 0.12, 0.4, 2.1, reg, 'front', tint);
  if (sub === 'glasses') { c.box(0.56, 4, 0.6, 6, 1.0, 2.0, 0xdfe7ec, { block: false }); c.box(W - 0.6, 4, W - 0.56, 6, 1.0, 2.0, 0xdfe7ec, { block: false }); }
  const us = gridPlace(1.5, W - 1.5, 1.2, 1.5), vs = gridPlace(3.0, D - 3.4, 0.6, 1.7);
  vs.forEach((vv) => us.forEach((uu) => {
    if (c.box(uu, vv, uu + 1.2, vv + 0.6, 0, 0.86, baseCol)) {
      c.glass(uu, vv, uu + 1.2, vv + 0.6, 0.86, 1.12);
      glassFrame(c, uu, vv, uu + 1.2, vv + 0.6, 0.86, 1.12);
      c.prod(uu + 0.05, vv + 0.05, uu + 1.15, vv + 0.55, 0.87, 0.87, reg, 'top', tint);
    }
  }));
  const ru = W / 2 - 1.0;
  if (c.box(ru, D - 2.4, ru + 2.0, D - 1.8, 0, 0.95, baseCol)) { c.glass(ru, D - 2.4, ru + 2.0, D - 1.8, 0.95, 1.15); glassFrame(c, ru, D - 2.4, ru + 2.0, D - 1.8, 0.95, 1.15); posSet(frameOf(c, 0, 0, 1, 0, 0, 1), ru + 1.0, D - 2.1, 1.15); }
}

// ---- コスメ ----
function tplCosme(c, u, R) {
  const W = c.W, D = c.D;
  c.box(0.12, 2.6, 0.55, D - 0.55, 0, 2.3, 0xffffff); c.prod(0.12, 2.6, 0.55, D - 0.55, 0.3, 2.2, 5, 'right');
  c.box(W - 0.55, 2.6, W - 0.12, D - 0.55, 0, 2.3, 0xffffff); c.prod(W - 0.55, 2.6, W - 0.12, D - 0.55, 0.3, 2.2, 5, 'left');
  c.box(0.55, D - 0.55, W - 0.55, D - 0.12, 0, 2.3, 0xffffff); c.prod(0.55, D - 0.55, W - 0.55, D - 0.12, 0.3, 2.2, 5, 'front');
  placeRegister(c, u, 0xffffff);
  const col = R.pick([0xffffff, 0xf7e6ea, 0xeaf3ee, 0xf3ece2]);
  const us = gridPlace(1.6, W - 1.6, 1.0, 1.6), vs = gridPlace(4.3, D - 1.6, 2.0, 1.6);
  vs.forEach((vv) => us.forEach((uu) => {
    if (c.box(uu, vv, uu + 1.0, vv + 2.0, 0, 1.0, col)) {
      c.prod(uu + 0.05, vv + 0.05, uu + 0.95, vv + 1.95, 1.0, 1.0, 5, 'top');
      c.box(uu + 0.35, vv + 0.9, uu + 0.65, vv + 1.1, 1.0, 1.45, 0xdfe7ec, { block: false });
    }
  }));
}

// ---- 雑貨・ドラッグストア・100円ショップ・本・おもちゃ ----
const GOODS_PRESET = {
  daizo: { h: 1.85, aisle: 1.4, regs: [6, 0, 5, 6], col: 0xffffff },
  drug: { h: 1.65, aisle: 1.6, regs: [5, 0, 5], col: 0xffffff },
  toys: { h: 1.8, aisle: 1.6, regs: [6], col: 0xf2f2f2 },
  interior: { h: 1.5, aisle: 1.6, regs: [6, 2, 6], col: 0xd9c4a0 },
  mujo: { h: 1.45, aisle: 1.7, regs: [2, 6, 0], col: 0xcdb38f },
  lofta: { h: 1.7, aisle: 1.5, regs: [6, 5, 1], col: 0xffffff },
  plazo: { h: 1.6, aisle: 1.5, regs: [5, 6, 0], col: 0xffffff },
  coins: { h: 1.5, aisle: 1.6, regs: [6, 0], col: 0xe8d9c0 },
  hanz: { h: 1.8, aisle: 1.5, regs: [6, 0, 1], col: 0x5a6b5a },
  anime: { h: 2.0, aisle: 1.4, regs: [1, 6], col: 0x2a2a2a },
  vv: { h: 2.0, aisle: 1.35, regs: [1, 6, 0], col: 0x7a5a3a },
};
function tplGoods(c, u, R) {
  const W = c.W, D = c.D;
  const p = GOODS_PRESET[u.sub] || GOODS_PRESET.interior;
  const regAt = (i) => p.regs[i % p.regs.length];
  const wh = Math.min(2.35, p.h + 0.4);
  c.box(0.12, 2.6, 0.62, D - 0.62, 0, wh, p.col); c.prod(0.12, 2.6, 0.62, D - 0.62, 0.15, wh - 0.1, regAt(0), 'right');
  c.box(W - 0.62, 2.6, W - 0.12, D - 0.62, 0, wh, p.col); c.prod(W - 0.62, 2.6, W - 0.12, D - 0.62, 0.15, wh - 0.1, regAt(1), 'left');
  c.box(0.62, D - 0.62, W - 0.62, D - 0.12, 0, wh, p.col); c.prod(0.62, D - 0.62, W - 0.62, D - 0.12, 0.15, wh - 0.1, regAt(2), 'front');
  placeRegister(c, u, u.sub === 'anime' ? 0x2a2a2a : 0xf3efe8);
  const a = p.aisle, gw = 0.9;
  const vs = 4.3, ve = D - 0.62 - a;
  if (ve - vs >= 1.2) {
    const us = gridPlace(0.62 + a, W - 0.62 - a, gw, a);
    us.forEach((uu, i) => {
      if (!c.box(uu, vs, uu + gw, ve, 0, p.h, p.col)) return;
      c.prod(uu, vs, uu + gw, ve, 0.12, p.h - 0.05, regAt(i), 'left');
      c.prod(uu, vs, uu + gw, ve, 0.12, p.h - 0.05, regAt(i + 1), 'right');
      c.prod(uu, vs, uu + gw, ve, 0.12, p.h - 0.05, regAt(i + 2), 'front');
      c.prod(uu, vs, uu + gw, ve, 0.12, p.h - 0.05, regAt(i), 'back');
      if (u.sub === 'vv' || u.sub === 'daizo') c.box(uu - 0.1, vs - 0.05, uu + gw + 0.1, vs + 0.02, p.h + 0.05, p.h + 0.55, R.pick([0xffe400, 0xff4f8b, 0x3fc1ff, 0xffffff]), { block: false });
    });
    if (us.length === 0 && c.box(W / 2 - 0.8, vs, W / 2 + 0.8, ve, 0, 0.9, p.col)) c.prod(W / 2 - 0.75, vs + 0.05, W / 2 + 0.75, ve - 0.05, 0.9, 0.9, regAt(0), 'top');
  }
  if (u.sub === 'toys') {
    for (const [bu, col] of [[1.4, 0xe74c3c], [W - 2.4, 0x3498db]]) if (c.box(bu, 2.6, bu + 1.0, 3.6, 0, 0.7, col)) c.blob(bu + 0.5, 3.1, 0.9, 0.25, 0xf1c40f);
  }
}

// ---- 家具・インテリア（ニトレ・Francfrank） ----
function tplFurniture(c, u, R) {
  const W = c.W, D = c.D, pink = u.sub === 'pink';
  const wood = pink ? 0xf4e6ea : 0xc9a77c, fabric = () => (pink ? R.pick([0xf7c6d4, 0xffffff, 0xe8b4c8]) : R.pick([0x8fa3a8, 0xd9cbb3, 0x6b7a5a, 0x4a5568, 0xc9b79c]));
  c.box(0.62, D - 0.6, W - 0.62, D - 0.12, 0, 1.8, wood); c.prod(0.62, D - 0.6, W - 0.62, D - 0.12, 0.1, 1.75, 6, 'front', pink ? 0xffeef3 : 0xffffff);
  c.box(0.12, 2.6, 0.55, D - 0.6, 0, 1.8, wood); c.prod(0.12, 2.6, 0.55, D - 0.6, 0.1, 1.75, 6, 'right');
  placeRegister(c, u, 0xffffff);
  const cw = 4.6, cd = 4.3;
  const nc = Math.max(1, Math.floor((W - 2.0) / cw)), nr = Math.max(1, Math.floor((D - 5.0) / cd));
  for (let ci = 0; ci < nc; ci++) for (let ri = 0; ri < nr; ri++) {
    const u0 = 1.2 + ci * cw + 0.5, v0 = 4.3 + ri * cd + 0.35;
    const type = (ci + ri * 3 + u.id) % 4;
    if (type === 0) {
      c.box(u0, v0, u0 + 3.2, v0 + 2.6, 0, 0.02, fabric(), { block: false });
      const fc = fabric();
      c.booth(u0 + 0.4, v0 + 1.7, u0 + 2.8, v0 + 2.6, 'back', fc, 0.92, { arms: true, frame: hexMul(fc, 0.8) });
      c.table(u0 + 1.1, v0 + 0.5, u0 + 2.1, v0 + 1.1, 0.4, wood, 'four', { mat: 'wood', legMat: 'wood', legCol: hexMul(wood, 0.8), thick: 0.04 });
    } else if (type === 1) {
      propBed(c, u0 + 0.8, v0 + 0.3, u0 + 2.4, v0 + 2.45, wood, fabric());
      c.box(u0 + 2.6, v0 + 1.9, u0 + 3.1, v0 + 2.4, 0, 0.55, wood);
    } else if (type === 2) {
      if (c.table(u0 + 0.9, v0 + 0.9, u0 + 2.3, v0 + 1.7, 0.74, wood, 'four', { mat: 'wood', legMat: 'wood', legCol: hexMul(wood, 0.85), thick: 0.04 })) {
        const fc2 = fabric();
        for (const [du, dv, bk] of [[1.1, 0.45, 'front'], [1.7, 0.45, 'front'], [1.1, 2.15, 'back'], [1.7, 2.15, 'back']]) c.chair(u0 + du - 0.2, v0 + dv - 0.2, u0 + du + 0.2, v0 + dv + 0.2, bk, fc2, 'fabric');
      }
    } else {
      for (const du of [0.3, 1.8]) if (c.box(u0 + du, v0 + 1.0, u0 + du + 1.2, v0 + 1.4, 0, 1.8, wood)) c.prod(u0 + du, v0 + 1.0, u0 + du + 1.2, v0 + 1.4, 0.1, 1.75, 6, 'front');
    }
  }
}

// ---- カフェ ----
function tplCafe(c, u, R) {
  const W = c.W, D = c.D, sub = u.sub;
  const counterCol = sub === 'star' ? 0x3d2b1f : sub === 'doto' ? 0x2c2c2c : R.pick([0x6b5a4a, 0x3a3a3a, 0xe9e2d6, 0x8a6a4a]);
  const seat = sub === 'star' ? 0x2f5d50 : sub === 'kometa' ? 0x8b2b2b : R.pick([0x6b5844, 0x2e4a62, 0x9b6b3f, 0x3c3c44]);
  // 奥のバックバー（エスプレッソマシン・グラインダー・シンク・食洗機・冷蔵庫）
  const cfr = frameOf(c, 0, 0, 1, 0, 0, 1);
  const BB = kLine(cfr, D - 0.7, D - 0.12); BB.wall = true; BB.body = 0x6b5a4a; BB.topCol = 0xd9d4cc; BB.topMat = 'stone';
  kFillLine(BB, 0.3, W - 0.3, KITCHEN_PLAN.cafe.back, R);
  c.box(0.3, D - 0.14, W - 0.3, D - 0.12, 0.012, 1.75, 0x5a4a3c, { block: false, mat: 'wood', plain: true });
  c.scr(0.8, D - 0.12, W - 0.8, D - 0.1, 1.9, 2.8, 2, 'front');
  cfr.box(0.3, D - 2.3, W - 0.3, D - 0.12, 0.0, 0.012, 0x6b5a4a, { block: false, mat: 'wood', plain: true });
  if (W >= 5) {
    c.box(0.9, D - 3.0, W - 2.0, D - 2.3, 0, 1.05, counterCol, { top: 0xe9e4dc });
    c.glass(0.9, D - 3.0, Math.min(2.8, W - 2.1), D - 2.3, 1.05, 1.4);
    glassFrame(c, 0.9, D - 3.0, Math.min(2.8, W - 2.1), D - 2.3, 1.05, 1.4);
    for (let uu = 1.05; uu < Math.min(2.8, W - 2.1) - 0.25; uu += 0.32) c.lathe(uu + 0.12, D - 2.65, [[0, 1.06], [0.1, 1.06], [0.11, 1.09], [0.08, 1.13], [0, 1.14]], R.pick([0xc68642, 0xa0522d, 0xe8c07a, 0x6b3e26]), { seg: 10 });
    posSet(cfr, W - 2.65, D - 2.65, 1.05);
  }
  const v0 = 3.0, v1 = D - 3.9;
  if (sub === 'kometa') {
    for (let vv = v0; vv + 2.3 <= v1; vv += 2.5) {
      for (const ub of gridPlace(0.6, W - 0.6, 2.2, 1.1)) {
        if (!c.booth(ub, vv, ub + 2.2, vv + 0.5, 'front', seat, 1.22, { frame: 0x3b2a1e })) continue;
        c.table(ub + 0.3, vv + 0.6, ub + 1.9, vv + 1.4, 0.72, 0x6b4a2e, 'ped', { mat: 'wood' });
        c.booth(ub, vv + 1.5, ub + 2.2, vv + 2.0, 'back', seat, 1.22, { frame: 0x3b2a1e });
      }
    }
    return;
  }
  const sofa = W >= 6;
  if (sofa && v1 - v0 > 1.5) c.booth(0.12, v0, 0.68, v1, 'left', seat, 1.0);
  for (let vv = v0 + 0.2; vv + 0.7 <= v1; vv += 2.1) {
    if (sofa) { c.table(1.0, vv, 1.7, vv + 0.7, 0.72, 0x7a5a3a, 'ped', { mat: 'wood' }); c.chair(2.05, vv + 0.14, 2.47, vv + 0.56, 'right', seat, 'wood'); }
    for (const uu of gridPlace(sofa ? 3.1 : 0.8, W - 0.7, 1.75, 1.2)) {
      c.chair(uu, vv + 0.14, uu + 0.42, vv + 0.56, 'left', seat, 'wood');
      c.table(uu + 0.57, vv + 0.04, uu + 1.19, vv + 0.66, 0.74, 0x7a5a3a, 'ped', { round: true, mat: 'wood', legCol: 0x2b2b2b });
      c.chair(uu + 1.33, vv + 0.14, uu + 1.75, vv + 0.56, 'right', seat, 'wood');
    }
  }
}

// ---- スイーツ（アイス・ドーナツなど） ----
function tplSweets(c, u, R) {
  const W = c.W, D = c.D, sub = u.sub;
  // 奥の作業場（冷蔵庫・作業台・シンク・ドリンク）
  const sfr = frameOf(c, 0, 0, 1, 0, 0, 1);
  const SB2 = kLine(sfr, D - 0.7, D - 0.12); SB2.wall = true; SB2.body = 0xf2f0ec; SB2.topCol = 0xe9e6e1; SB2.topMat = 'stone';
  kFillLine(SB2, 0.4, W - 0.4, KITCHEN_PLAN.sweets.back, R);
  c.scr(0.8, D - 0.12, W - 0.8, D - 0.1, 1.9, 2.8, 2, 'front');
  const su0 = 0.6, su1 = W - 1.9;
  if (su1 - su0 > 1.2 && c.box(su0, 2.6, su1, 3.4, 0, 0.95, 0xffffff, { top: 0xdfe3e6 })) {
    c.glass(su0, 2.6, su1, 3.4, 0.95, 1.3);
    glassFrame(c, su0, 2.6, su1, 3.4, 0.95, 1.3);
    const n = Math.floor((su1 - su0 - 0.2) / 0.36);
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
      const uu = su0 + 0.2 + i * 0.36, vv = 2.75 + j * 0.32;
      const col = sub === 'ice' ? R.pick([0xffc0cb, 0xfff1c1, 0x8b5a2b, 0xb5e7a0, 0xc9a0dc, 0xffffff, 0xff8c69]) : sub === 'donut' ? R.pick([0xd9a066, 0x6b3e26, 0xf7c6d4, 0xffffff]) : R.pick([0xf3e0c0, 0xe8b4c8, 0x8b5a2b, 0xffffff]);
      if (sub === 'donut') c.cyl(uu + 0.12, vv + 0.12, 0.12, 0.96, 1.02, col, { block: false, seg: 8 });
      else c.box(uu, vv, uu + 0.28, vv + 0.26, 0.95, 1.0, col, { block: false });
    }
  }
  if (D > 8) c.box(0.12, 4.0, 0.8, D - 1.2, 0, 0.9, 0xf4f4f4, { top: 0xdfe7ec });
  if (W > 7 && c.free(W - 1.6, 5.0, W - 0.5, 6.4)) { c.box(W - 1.5, 5.2, W - 0.7, 6.0, 0, 0.72, 0xe8dccb); }
}

// ---- レストラン（客席＋厨房。厨房には入れる） ----
function tplRestaurant(c, u, R) {
  const W = c.W, D = c.D, fast = u.sub === 'fast';
  const kv = D - 4.0;
  const counterCol = fast ? 0xb3122a : R.pick([0x6b5a4a, 0x3a3a3a, 0x8a6a4a]);
  const wallCol = u.wallCol;
  const kind = fast ? 'burger' : kitchenKind(u.name || '');
  const kfr = frameOf(c, 0, kv, 1, 0, 0, 1);
  if (fast) {
    // 注文カウンター（POS端末つき）＋上から下がるメニュー看板。カウンターの奥がそのまま厨房
    c.box(0.6, kv - 0.35, W - 1.7, kv + 0.35, 0, 1.05, counterCol, { top: 0xf2f2f2 });
    for (let uu = 1.3; uu < W - 2.2; uu += 1.6) posSet(kfr, uu, 0.0, 1.05);
    c.box(0.6, kv + 0.3, W - 1.7, kv + 0.36, 2.25, 3.3, 0x1c1c1c, { block: false });
    c.scr(0.8, kv + 0.27, W - 1.9, kv + 0.3, 2.38, 3.18, 2, 'front');
    for (const uu of [0.9, W - 2.0]) c.tube([[uu, 3.3, kv + 0.33], [uu, SHOP_CEIL, kv + 0.33]], 0.008, 0x9aa1aa, { seg: 4, mat: 'chrome' });
    buildKitchen(kfr, 0.12, W - 0.12, 0.35, D - kv - 0.12, kind, R, { door: [W - 1.7, W - 0.12], ductTo: SHOP_CEIL, sideTile: false });
  } else {
    // 客席と厨房の仕切り（料理を出す窓口＋右の出入口）
    c.box(0.12, kv - 0.08, W * 0.3, kv + 0.08, 0, 2.6, wallCol);
    c.box(W * 0.3, kv - 0.3, W * 0.7, kv + 0.3, 0, 1.05, counterCol, { top: 0xe9e4dc });
    c.box(W * 0.3, kv - 0.08, W * 0.7, kv + 0.08, 2.0, 2.6, wallCol, { block: false });
    c.box(W * 0.7, kv - 0.08, W - 1.7, kv + 0.08, 0, 2.6, wallCol);
    c.box(W - 0.6, kv - 0.08, W - 0.12, kv + 0.08, 0, 2.6, wallCol);
    c.box(W - 1.7, kv - 0.08, W - 0.6, kv + 0.08, 2.15, 2.6, wallCol, { block: false });
    // 料理を出す窓口：保温ランプと皿
    kfr.box(W * 0.3 + 0.1, -0.02, W * 0.7 - 0.1, 0.1, 1.93, 2.0, 0x9aa1aa, { block: false, mat: 'metal', plain: true });
    kfr.box(W * 0.3 + 0.2, 0.0, W * 0.7 - 0.2, 0.08, 1.925, 1.932, 0xff9a3a, { block: false, mat: 'glow', plain: true });
    for (let uu = W * 0.3 + 0.3; uu < W * 0.7 - 0.25; uu += 0.45) kfr.lathe(uu, 0.0, [[0, 1.05], [0.09, 1.05], [0.13, 1.07], [0.135, 1.075], [0, 1.062]], 0xfbfbf8, { seg: 14, mat: 'plastic' });
    if (MISC_SIGN.staff !== undefined) c.sign(MISC_SIGN.staff, W - 1.65, kv - 0.1, W - 0.65, kv - 0.1, 2.35, 0.16, 'front');
    buildKitchen(kfr, 0.12, W - 0.12, 0.08, D - kv - 0.12, kind, R, { door: [W - 1.7, W - 0.6], ceil: 2.6, staffDoor: 'w0', sideTile: true });
  }
  const tableCol = R.pick([0x7a5a3a, 0x3a3a3a, 0xe9e2d6, 0x9b6b3f]);
  const tMat = tableCol === 0x7a5a3a || tableCol === 0x9b6b3f ? 'wood' : 'lam';
  const booth = fast ? 0xc8102e : R.pick([0x8b2b2b, 0x2e4a62, 0x6b5844, 0x2f5d50]);
  const chairStyle = fast ? 'metal' : (R.chance(0.5) ? 'wood' : 'fabric');
  const v0 = 3.0, v1 = kv - 0.8;
  let uStart = 0.8;
  if (!fast && W >= 7) {
    for (let vv = v0; vv + 2.2 <= v1; vv += 2.45) {
      if (!c.booth(0.12, vv, 1.9, vv + 0.55, 'front', booth, 1.15)) continue;
      c.table(0.3, vv + 0.65, 1.7, vv + 1.55, 0.72, tableCol, 'ped', { mat: tMat });
      c.booth(0.12, vv + 1.65, 1.9, vv + 2.2, 'back', booth, 1.15);
    }
    uStart = 3.2;
  }
  for (let vv = v0 + 0.1; vv + 2.0 <= v1; vv += 2.6) {
    for (const uu of gridPlace(uStart, W - 0.8, 1.2, 1.6)) {
      if (!c.table(uu, vv + 0.6, uu + 1.2, vv + 1.4, 0.72, tableCol, fast ? 'ped2' : 'four', { mat: tMat, legMat: tMat === 'wood' ? 'wood' : 'metal', legCol: tMat === 'wood' ? 0x5a3e28 : 0x2e3136 })) continue;
      for (const du of [0.15, 0.65]) { c.chair(uu + du, vv, uu + du + 0.4, vv + 0.42, 'front', booth, chairStyle); c.chair(uu + du, vv + 1.58, uu + du + 0.4, vv + 2.0, 'back', booth, chairStyle); }
    }
  }
  if (c.free(W - 2.2, 1.0, W - 0.8, 1.6)) { c.box(W - 2.2, 1.0, W - 0.8, 1.6, 0, 1.05, counterCol, { top: 0x3a3a3a }); posSet(frameOf(c, 0, 0, 1, 0, 0, 1), W - 1.5, 1.3, 1.05); }
  if (c.free(0.4, 1.0, 1.9, 1.5)) c.booth(0.4, 1.0, 1.9, 1.5, 'front', booth, 0.9);
}

// ---- スマホショップ ----
function tplMobile(c, u, R) {
  const W = c.W, D = c.D;
  const col = R.pick([0xffffff, 0xf2f2f2]);
  for (let vv = 3.2; vv + 1.2 < D - 1.2; vv += 2.3) {
    if (c.box(0.12, vv, 1.0, vv + 1.2, 0, 0.75, col)) { c.chair(1.2, vv + 0.4, 1.62, vv + 0.82, 'right', 0x3a3a3a, 'fabric'); posSet(frameOf(c, 0, 0, 0, 1, 1, 0), vv + 0.6, 0.6, 0.75); }
  }
  if (W >= 6) for (const uu of gridPlace(2.3, W - 0.9, 1.6, 1.2)) for (const vv of gridPlace(3.6, D - 2.2, 0.8, 1.7)) {
    if (c.box(uu, vv, uu + 1.6, vv + 0.8, 0, 0.9, col)) c.prod(uu + 0.05, vv + 0.05, uu + 1.55, vv + 0.75, 0.9, 0.9, 6, 'top', 0x5a606b);
  }
  c.scr(0.8, D - 0.12, W - 0.8, D - 0.1, 1.2, 2.6, 0, 'front');
  c.box(0.8, D - 0.6, W - 0.8, D - 0.12, 0, 1.0, col);
}

// ---- トイレ（入口は1つ・個室はドアなし） ----
function tplToilet(c, w) {
  const W = c.W, D = c.D;
  const wc = 0xe9ecef, part = 0xb9c4cc, F = { force: true };
  const cv = D * 0.28, hv = cv + 2.4;
  const mid = W / 2;
  c.box(mid - 1.7, 0.01, mid - 1.55, cv, 0, 2.6, wc, F);
  c.box(mid + 1.55, 0.01, mid + 1.7, cv, 0, 2.6, wc, F);
  // 多目的トイレ（左手前）
  c.box(0.12, cv - 0.08, 0.9, cv + 0.07, 0, 2.6, wc, F);
  c.box(3.1, cv - 0.08, mid - 1.55, cv + 0.07, 0, 2.6, wc, F);
  c.box(0.4, 0.4, 1.0, 1.1, 0, 0.45, 0xffffff, F);
  c.box(2.8, 0.2, 3.5, 0.7, 0, 0.85, 0xffffff, F);
  // 右手前は倉庫（入れない）
  c.box(mid + 1.7, 0.12, W - 0.12, cv, 0, 2.6, wc, F);
  // 男女の仕切り
  c.box(mid - 0.08, hv, mid + 0.08, D - 0.12, 0, 2.6, wc, F);
  c.box(0.12, hv - 0.07, 1.6, hv + 0.08, 0, 2.6, wc, F);
  c.box(3.6, hv - 0.07, W - 3.6, hv + 0.08, 0, 2.6, wc, F);
  c.box(W - 1.6, hv - 0.07, W - 0.12, hv + 0.08, 0, 2.6, wc, F);
  // 個室
  const stallRow = (u0, u1) => {
    const n = Math.floor((u1 - u0) / 1.4);
    for (let i = 0; i <= n; i++) { const uu = u0 + i * 1.4; c.box(uu - 0.025, D - 1.72, uu + 0.025, D - 0.12, 0.12, 2.0, part, F); }
    for (let i = 0; i < n; i++) { const uu = u0 + i * 1.4 + 0.7; c.box(uu - 0.22, D - 0.62, uu + 0.22, D - 0.12, 0, 0.45, 0xffffff, F); c.box(uu - 0.25, D - 0.3, uu + 0.25, D - 0.12, 0.45, 1.0, 0xffffff, F); }
  };
  stallRow(0.12, mid - 0.08);
  stallRow(mid + 0.08, W - 0.12);
  // 小便器と洗面台
  for (let vv = hv + 1.2; vv < D - 2.4; vv += 1.0) c.box(mid - 0.5, vv, mid - 0.08, vv + 0.4, 0.5, 1.1, 0xffffff, F);
  c.box(0.12, hv + 0.6, 0.7, Math.min(hv + 3.0, D - 2.0), 0, 0.85, 0xd9d4cc, F);
  c.box(W - 0.7, hv + 0.6, W - 0.12, Math.min(hv + 3.0, D - 2.0), 0, 0.85, 0xd9d4cc, F);
  c.box(0.12, hv + 0.6, 0.16, Math.min(hv + 3.0, D - 2.0), 1.1, 2.0, 0xdfe7ec, { block: false });
  c.box(W - 0.16, hv + 0.6, W - 0.12, Math.min(hv + 3.0, D - 2.0), 1.1, 2.0, 0xdfe7ec, { block: false });
  // 男女マーク
  c.box(1.8, hv - 0.1, 3.4, hv - 0.08, 2.1, 2.5, 0x2d6bd8, { block: false });
  c.box(W - 3.4, hv - 0.1, W - 1.8, hv - 0.08, 2.1, 2.5, 0xd8344f, { block: false });
}

// ---------------------------------------------------------
// 12. 大型施設の内装
// ---------------------------------------------------------
function anchorBooks(c, a) {
  const y = (v) => v;
  c.reserve(54, 18, 71, 34);
  c.reserve(52, 50, 71, 56.5);
  const blocks = [[3, 17], [20, 34], [37, 51]];
  for (const zc of [4.5, 8.5, 12.5, 16.0]) for (const [xa, xb] of blocks) {
    if (c.box(xa, zc - 0.5, xb, zc + 0.5, 0, 2.1, 0x8a6a4a)) { c.prod(xa, zc - 0.5, xb, zc + 0.5, 0.1, 2.05, 1, '-z'); c.prod(xa, zc - 0.5, xb, zc + 0.5, 0.1, 2.05, 1, '+z'); c.prod(xa, zc - 0.5, xb, zc + 0.5, 0.1, 2.05, 1, '-x'); }
  }
  c.box(0.15, 2, 0.8, 68, 0, 2.4, 0x7a5a3a); c.prod(0.15, 2, 0.8, 68, 0.1, 2.3, 1, '+x');
  c.box(2, 0.15, 50, 0.8, 0, 2.4, 0x7a5a3a); c.prod(2, 0.15, 50, 0.8, 0.1, 2.3, 1, '+z');
  // カフェ
  c.box(63, 1.5, 69.5, 11, 0, 1.05, 0x3d2b1f, { top: 0xe9e4dc });
  c.scr(69.7, 2, 69.85, 10, 1.9, 2.8, 2, '-x');
  for (const [x, z] of [[54, 4], [58.5, 4], [54, 8.5], [58.5, 8.5], [54, 13], [58.5, 13]]) {
    c.table(x - 0.45, z - 0.45, x + 0.45, z + 0.45, 0.74, 0x7a5a3a, 'ped', { round: true, mat: 'wood', legCol: 0x2b2b2b });
    c.chair(x - 1.1, z - 0.2, x - 0.7, z + 0.2, 'left', 0x2f5d50, 'wood'); c.chair(x + 0.7, z - 0.2, x + 1.1, z + 0.2, 'right', 0x2f5d50, 'wood');
  }
  c.box(52, 14.6, 55.5, 17, 0, 1.0, 0xf3efe8, { top: 0x3a3a3a });
  for (const zc of [37, 41, 45, 49]) for (const [xa, xb] of blocks) {
    if (c.box(xa, zc - 0.5, xb, zc + 0.5, 0, 1.8, 0xffffff)) { const r = [6, 0, 5][(zc + xa) % 3]; c.prod(xa, zc - 0.5, xb, zc + 0.5, 0.1, 1.75, r, '-z'); c.prod(xa, zc - 0.5, xb, zc + 0.5, 0.1, 1.75, (r + 1) % 7, '+z'); }
  }
  for (const zc of [55, 60, 65]) for (const [xa, xb] of blocks) {
    if (c.box(xa, zc - 0.5, xb, zc + 0.5, 0, 1.8, 0xf2ece2)) { c.prod(xa, zc - 0.5, xb, zc + 0.5, 0.1, 1.75, 6, '-z'); c.prod(xa, zc - 0.5, xb, zc + 0.5, 0.1, 1.75, 2, '+z'); }
  }
  for (const [x, z] of [[55, 37], [55, 42], [55, 47]]) if (c.box(x - 1.2, z - 0.8, x + 1.2, z + 0.8, 0, 0.85, 0xd9c4a0)) c.prod(x - 1.15, z - 0.75, x + 1.15, z + 0.75, 0.85, 0.85, 6, 'top');
  for (const x of [8, 16, 24, 32, 40]) if (c.box(x - 1.4, 25.2, x + 1.4, 26.8, 0, 0.8, 0x8a6a4a)) { c.prod(x - 1.35, 25.25, x + 1.35, 26.75, 0.8, 0.8, 1, 'top'); c.box(x - 0.6, 25.9, x + 0.6, 26.1, 0.8, 1.5, 0xffffff, { block: false }); }
  void y;
}
function anchorGame(c, a) {
  c.reserve(54, 18, 71, 34);
  c.reserve(52, 50, 71, 56.5);
  const neon = [0xff3fa4, 0x3fd2ff, 0xffd23f, 0x7dff6a, 0xb06bff, 0xff7a3f];
  const bodyCols = [0xffffff, 0xf4f4f8, 0xff5fa8, 0x4fc3ff, 0xffd84a, 0x9a7bff, 0x37d39b, 0xff8a4f];
  const prizeCols = [0xffd1e3, 0xfff2b3, 0xc9f0ff, 0xd8ffd0, 0xffe0c2, 0xe8d6ff, 0xffffff];
  // UFOキャッチャー（前=front側にコイン口）。fz: 前が-zなら-1、+zなら1
  const ufo = (x, z0, z1, fz, ni) => {
    const W = 1.24, body = bodyCols[ni % bodyCols.length], nc = neon[ni % neon.length];
    if (!c.box(x, z0, x + W, z1, 0, 0.86, body, { mat: 'plastic' })) return;
    const zf = fz < 0 ? z0 : z1, zb = fz < 0 ? z1 : z0;
    c.box(x + 0.08, Math.min(zf, zf - fz * 0.02), x + W - 0.08, Math.max(zf, zf - fz * 0.02), 0.06, 0.18, 0x222226, { block: false, mat: 'metal' });
    c.box(x + 0.35, Math.min(zf, zf + fz * 0.03), x + W - 0.35, Math.max(zf, zf + fz * 0.03), 0.62, 0.8, 0x1b1c20, { block: false, mat: 'plastic' });
    c.box(x + 0.5, Math.min(zf, zf + fz * 0.05), x + 0.62, Math.max(zf, zf + fz * 0.05), 0.68, 0.74, 0xff2d2d, { block: false, mat: 'glow' });
    for (const px of [x, x + W - 0.06]) for (const pz of [z0, z1 - 0.06]) c.box(px, pz, px + 0.06, pz + 0.06, 0.86, 1.84, nc, { block: false, mat: 'glow' });
    c.glass(x + 0.06, z0 + 0.06, x + W - 0.06, z1 - 0.06, 0.86, 1.84);
    c.box(x + 0.1, z0 + 0.1, x + W - 0.1, z1 - 0.1, 0.86, 0.95, prizeCols[ni % prizeCols.length], { block: false, mat: 'plastic' });
    c.prod(x + 0.12, Math.min(zb, zb + fz * 0.1), x + W - 0.12, Math.max(zb, zb + fz * 0.1), 0.95, 1.55, 6, fz < 0 ? 'front' : 'back');
    c.blob(x + 0.45, (z0 + z1) / 2, 1.08, 0.14, [0xff8fb8, 0xffe066, 0x8fd8ff, 0xb4f08a, 0xffffff][ni % 5]);
    c.box(x + 0.68, (z0 + z1) / 2 - 0.12, x + 0.92, (z0 + z1) / 2 + 0.12, 0.95, 1.16, [0x8fd8ff, 0xffb3c7, 0xfff0a0][ni % 3], { block: false, mat: 'plastic' });
    c.box(x + W / 2 - 0.012, (z0 + z1) / 2 - 0.012, x + W / 2 + 0.012, (z0 + z1) / 2 + 0.012, 1.5, 1.84, 0xe6e9ee, { block: false, mat: 'chrome' });
    c.box(x + W / 2 - 0.09, (z0 + z1) / 2 - 0.09, x + W / 2 + 0.09, (z0 + z1) / 2 + 0.09, 1.42, 1.52, 0xe6e9ee, { block: false, mat: 'chrome' });
    c.box(x, z0, x + W, z1, 1.84, 2.12, body, { block: false, mat: 'plastic' });
    c.box(x + 0.04, Math.min(zf, zf + fz * 0.01), x + W - 0.04, Math.max(zf, zf + fz * 0.01), 1.88, 2.08, nc, { block: false, mat: 'glow' });
    c.box(x, z0, x + W, z1, 2.12, 2.16, nc, { block: false, mat: 'glow' });
  };
  // UFOキャッチャーの列（背中合わせ）。真ん中に通路を空ける
  let ni = 0;
  const xs = [];
  for (let x = 2.4; x + 1.24 <= 52; x += 1.3) if (!(x + 1.24 > 25.2 && x < 28.4)) xs.push(x);
  for (const x of xs) ufo(x, 0.25, 1.3, 1, ni++);
  for (let r = 0; r < 8; r++) {
    const z = 2.85 + r * 3.6;
    for (const x of xs) { ufo(x, z, z + 1.05, -1, ni++); ufo(x, z + 1.05, z + 2.1, 1, ni++); }
    c.box(2.3, z + 1.0, 2.4, z + 1.1, 0, 2.16, 0x1b1c20, { block: false });
  }
  // ビデオゲーム（背中合わせの筐体＋いす）
  const cab = (x, z, fz, k) => {
    const z0 = fz < 0 ? z : z - 0.85, z1 = fz < 0 ? z + 0.85 : z;
    if (!c.box(x, z0, x + 0.78, z1, 0, 0.74, 0x15161b, { mat: 'plastic' })) return;
    const zf = fz < 0 ? z0 : z1;
    c.box(x, z0, x + 0.78, z1, 0.74, 1.62, 0x1d1f26, { block: false, mat: 'plastic' });
    c.box(x + 0.02, Math.min(zf, zf - fz * 0.25), x + 0.76, Math.max(zf, zf - fz * 0.25), 0.74, 0.82, 0x2a2c33, { block: false, mat: 'plastic' });
    c.scr(x + 0.07, Math.min(zf, zf + fz * 0.02), x + 0.71, Math.max(zf, zf + fz * 0.02), 0.95, 1.44, 1, fz < 0 ? 'front' : 'back');
    c.box(x + 0.02, Math.min(zf, zf + fz * 0.02), x + 0.76, Math.max(zf, zf + fz * 0.02), 1.48, 1.6, neon[k % neon.length], { block: false, mat: 'glow' });
    c.cyl(x + 0.39, zf - fz * 0.55, 0.17, 0, 0.46, 0x3a2f55, { seg: 10, block: false });
  };
  let k = 0;
  for (const rz of [38.2, 43.6]) for (let x = 3; x + 0.78 <= 29; x += 0.82) { cab(x, rz, -1, k); cab(x, rz, 1, k + 1); k += 2; }
  // メダルゲーム（大きな丸い押し出し機）
  {
    const mx = 41, mz = 42.5;
    if (c.cyl(mx, mz, 3.2, 0, 0.95, 0x3a2a5c, { seg: 32 })) {
      c.cyl(mx, mz, 3.05, 0.95, 1.05, 0xffd23f, { seg: 32, block: false });
      c.cyl(mx, mz, 2.6, 1.05, 1.75, 0xffffff, { seg: 24, block: false });
      c.cyl(mx, mz, 1.1, 1.75, 3.1, 0x4b2a7a, { seg: 20, block: false });
      c.cyl(mx, mz, 1.5, 3.1, 3.3, 0xff3fa4, { seg: 24, block: false });
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; c.blob(mx + Math.cos(a) * 1.25, mz + Math.sin(a) * 1.25, 3.38, 0.12, neon[i % neon.length]); }
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + 0.26; c.cyl(mx + Math.cos(a) * 3.85, mz + Math.sin(a) * 3.85, 0.2, 0, 0.5, 0x2a2440, { seg: 10, block: false }); }
    }
    for (const [x, z] of [[33.2, 37.2], [33.2, 47.6], [48.6, 37.2]]) if (c.box(x - 1.3, z - 0.9, x + 1.3, z + 0.9, 0, 1.25, 0x2a1d44, { mat: 'plastic', top: 0xffd23f })) { c.glass(x - 1.2, z - 0.8, x + 1.2, z + 0.8, 1.25, 2.05); c.box(x - 1.3, z - 0.9, x + 1.3, z + 0.9, 2.05, 2.3, 0xff3fa4, { mat: 'glow', block: false }); }
  }
  // 音ゲー（西の壁）
  for (let z = 36; z < 54; z += 1.75) {
    if (c.box(0.3, z, 1.6, z + 1.45, 0, 2.1, 0x141419, { mat: 'plastic' })) {
      c.scr(0.3, z + 0.15, 1.6, z + 1.3, 1.05, 1.85, 1, '+x');
      c.box(1.6, z + 0.1, 2.2, z + 1.35, 0.8, 0.95, neon[Math.floor(z) % neon.length], { mat: 'glow', block: false });
    }
  }
  // キッズの乗り物
  for (const [x, z, col] of [[45.5, 50.2, 0xff6b6b], [48.5, 50.2, 0x6bc5ff]]) if (c.box(x - 1.1, z - 0.9, x + 1.1, z + 0.9, 0, 0.35, 0x2a1d44, { mat: 'plastic' })) { c.box(x - 0.6, z - 0.35, x + 0.6, z + 0.35, 0.35, 0.85, col, { mat: 'plastic', block: false }); c.blob(x, z, 1.0, 0.25, 0xffffff); }
  // プリ機（カーテンの中に隠れられる）
  for (let x = 4; x + 2.6 < 44; x += 3.4) {
    c.box(x, 56.5, x + 0.08, 59.6, 0, 2.3, 0xf7c6d4);
    c.box(x + 2.52, 56.5, x + 2.6, 59.6, 0, 2.3, 0xf7c6d4);
    c.box(x, 59.52, x + 2.6, 59.6, 0, 2.3, 0xf7c6d4);
    c.box(x, 56.4, x + 2.6, 56.5, 2.3, 2.6, 0xff4f8b, { mat: 'glow', block: false });
    c.box(x + 0.1, 56.48, x + 1.6, 56.52, 0.3, 2.2, 0xffd1e3, { block: false });
    c.scr(x + 0.5, 59.4, x + 2.1, 59.5, 1.0, 1.8, 0, '-z');
  }
  for (let x = 4; x + 2.6 < 44; x += 3.4) {
    c.box(x, 62.5, x + 0.08, 65.6, 0, 2.3, 0xc9e7ff);
    c.box(x + 2.52, 62.5, x + 2.6, 65.6, 0, 2.3, 0xc9e7ff);
    c.box(x, 65.52, x + 2.6, 65.6, 0, 2.3, 0xc9e7ff);
    c.box(x, 62.4, x + 2.6, 62.5, 2.3, 2.6, 0x3fd2ff, { mat: 'glow', block: false });
    c.box(x + 0.1, 62.48, x + 1.6, 62.52, 0.3, 2.2, 0xd7efff, { block: false });
  }
  // メダル交換機・景品カウンター
  c.box(52, 36, 56, 40, 0, 1.05, 0x2a1d44, { top: 0xffd23f, mat: 'plastic' });
  c.box(52, 36, 56, 36.1, 1.05, 2.4, 0x3fd2ff, { mat: 'glow', block: false });
}
// 映画館（3F西）
//  ロビー（明るい・券売機・ポップコーン売り場）→ 入場ゲート → 両側へ上がるスロープの通路（折れ曲がって迷路っぽい）
//  → 各スクリーンの入口（ドアなし）→ うしろが高く、スクリーンに向かって段々に下がる客席
function anchorCinema(c, a) {
  c.reserve(54, 18, 71, 34);
  c.reserve(52, 50, 71, 56.5);
  const wc = 0x2e2a36, H = CIN.h, carpet = 0x4a1620, aisle = 0x3a1a22;
  // ===== 大きいスクリーン4つ（西側）=====
  CIN.rooms.forEach(([z0, z1], i) => {
    // 入口のある壁（通路の床が上がっているので、入口の上の壁も高くする）
    c.box(42, z0, 42.2, z1 - 3.4, 0, 5.0, wc, { force: true });
    c.box(42, z1 - 1.4, 42.2, z1, 0, 5.0, wc, { force: true });
    c.box(42, z1 - 3.4, 42.2, z1 - 1.4, H + 2.5, 5.0, wc, { block: false });
    if (i < CIN.rooms.length - 1) c.box(0.2, z1 - 0.1, 42, z1 + 0.1, 0, 5.0, wc, { force: true });
    // スクリーン（黒いふち＋画面）
    c.box(0.2, z0 + 1.3, 0.26, z1 - 1.3, 0.5, 4.6, 0x101014, { block: false });
    c.scr(0.25, z0 + 1.5, 0.3, z1 - 1.5, 0.9, 4.2, 3, '+x');
    // 段（じゅうたん）と、段の前の足もとライト
    const za = z0 + 0.1, zb = z1 - 0.1;
    for (let k = 0; k < CIN.rowN; k++) {
      const xa = CIN.stepX0 + CIN.rowDX * k, hk = (k + 1) * H / (CIN.rowN + 1);
      c.box(xa, za, xa + CIN.rowDX, zb, 0, hk, carpet, { block: false, mat: 'fabric' });
      for (const zz of [z0 + 0.7, z0 + 1.9, z1 - 1.9, z1 - 0.7]) c.box(xa - 0.025, zz - 0.14, xa + 0.01, zz + 0.14, hk - 0.075, hk - 0.03, 0xffc46b, { block: false, mat: 'glow' });
    }
    // うしろの通路（入口のある高い所）と手すり
    c.box(CIN.backX, za, 42, zb, 0, H, carpet, { block: false, mat: 'fabric' });
    cinRail(c, CIN.backX - 0.03, z0 + 2.4, CIN.backX + 0.03, z1 - 2.4, H);
    // 客席（段の高さぶん持ち上げる）
    for (let k = 0; k < CIN.rowN; k++) {
      const x = CIN.rowX0 + CIN.rowDX * k;
      if (!c.solid(x, z0 + 2.4, x + 0.85, z1 - 2.4, { force: true })) continue;
      const n0 = c.fx.length;
      cinemaRow(c, x, x + 0.85, z0 + 2.4, z1 - 2.4, 0xb02a3c, false);
      liftFx(c.fx, n0, (k + 1) * H / (CIN.rowN + 1));
    }
    // 壁のやわらかいライト・非常口の緑のランプ
    for (let x = 4; x < 40; x += 6) {
      c.box(x, z0 + 0.1, x + 0.6, z0 + 0.18, 3.0, 3.35, 0xffb070, { block: false, mat: 'glow' });
      c.box(x, z1 - 0.18, x + 0.6, z1 - 0.1, 3.0, 3.35, 0xffb070, { block: false, mat: 'glow' });
    }
    c.box(41.85, z1 - 3.0, 41.98, z1 - 1.8, H + 2.55, H + 2.8, 0x22dd66, { block: false, mat: 'glow' });
    // 天井（暗い板）
    c.box(0.2, z0 + 0.1, 42, z1 - 0.1, 4.93, 4.97, 0x14121a, { block: false });
    // スクリーン番号（通路側、入口の上）
    c.sign(CINEMA_SIGNS[i], 42.25, z1 - 3.3, 42.3, z1 - 1.5, H + 2.75, 0.4, '+x');
  });
  c.box(0.2, 62, 42, 70, 0, 5.0, wc, { force: true });
  // ===== 小さいスクリーン2つ（北東）=====
  c.box(45.9, -13.8, 46.1, 8, 0, 5.0, wc, { force: true });
  CIN.small.forEach(([x0, x1], j) => {
    const dx = j === 0 ? 48 : 66, k = 4 + j;
    c.box(x0, 8, dx, 8.2, 0, 5.0, wc, { force: true });
    c.box(dx + 1.8, 8, x1, 8.2, 0, 5.0, wc, { force: true });
    c.box(dx, 8, dx + 1.8, 8.2, H + 2.5, 5.0, wc, { block: false });
    c.box(x0 + 0.8, -13.62, x1 - 0.8, -13.58, 0.6, 4.0, 0x101014, { block: false });
    c.scr(x0 + 1, -13.6, x1 - 1, -13.55, 0.9, 3.8, 3, '+z');
    for (let r = 0; r < CIN.sRowN; r++) {
      const za = CIN.sStepZ0 + CIN.sRowDZ * r, hr = (r + 1) * H / (CIN.sRowN + 1);
      c.box(x0 + 0.05, za, x1 - 0.05, za + CIN.sRowDZ, 0, hr, carpet, { block: false, mat: 'fabric' });
      for (const xx of [x0 + 0.6, x1 - 0.6]) c.box(xx - 0.14, za - 0.025, xx + 0.14, za + 0.01, hr - 0.075, hr - 0.03, 0xffc46b, { block: false, mat: 'glow' });
      const z = CIN.sRowZ0 + CIN.sRowDZ * r;
      if (!c.solid(x0 + 1.4, z, x1 - 1.4, z + 0.8, { force: true })) continue;
      const n0 = c.fx.length;
      cinemaRow(c, x0 + 1.4, x1 - 1.4, z, z + 0.8, 0xb02a3c, true);
      liftFx(c.fx, n0, hr);
    }
    c.box(x0 + 0.05, CIN.sBackZ, x1 - 0.05, 8, 0, H, carpet, { block: false, mat: 'fabric' });
    cinRail(c, x0 + 1.4, CIN.sBackZ - 0.03, x1 - 1.4, CIN.sBackZ + 0.03, H);
    c.box(x0 + 0.1, -13.7, x1 - 0.1, 7.9, 4.93, 4.97, 0x14121a, { block: false });
    c.box(dx + 0.3, 7.82, dx + 1.5, 7.95, H + 2.55, H + 2.8, 0x22dd66, { block: false, mat: 'glow' });
    c.sign(CINEMA_SIGNS[k], dx, 8.25, dx + 1.8, 8.3, H + 2.75, 0.4, '+z');
  });
  c.box(57.9, -13.8, 58.1, 8, 0, 5.0, wc, { force: true });
  // ===== 通路：入場ゲートから北と南へスロープで上がる。ところどころ壁が出っぱって折れ曲がる =====
  const cx0 = CIN.cx0, cx1 = CIN.cx1;
  c.box(45.9, 11.6, 46.1, CIN.gateZ - 1.5, 0, 5.0, wc, { force: true });   // ロビーとの仕切り（北）
  c.box(45.9, CIN.gateZ + 1.5, 46.1, 62.2, 0, 5.0, wc, { force: true });   // 同（南）
  c.box(45.9, CIN.gateZ - 1.5, 46.1, CIN.gateZ + 1.5, 2.8, 5.0, wc, { block: false });   // ゲートの上の壁
  c.box(46.1, 11.6, 69.8, 11.8, 0, 5.0, wc, { force: true });             // 横の通路とロビーの仕切り
  c.box(cx0, 62, cx1, 62.2, 0, 5.0, wc, { force: true });                 // 通路の南の端
  for (const [z, west] of CIN.baffles) {
    const xa = west ? cx0 : cx1 - 2.1, xb = west ? cx0 + 2.1 : cx1;
    c.box(xa, z - 0.1, xb, z + 0.1, 0, 5.0, wc, { force: true });
  }
  // 床（スロープの所は細かく分ける）
  c.box(cx0, -13.6, cx1, CIN.gateZ - 7, 0, H, aisle, { block: false, mat: 'fabric' });
  c.box(cx0, CIN.gateZ + 7, cx1, 62, 0, H, aisle, { block: false, mat: 'fabric' });
  for (let z = CIN.gateZ - 7; z < CIN.gateZ + 7 - 1e-3; z += 0.25) {
    const h = cinRamp(z + 0.125);
    if (h > 0.01) c.box(cx0, z, cx1, z + 0.25, 0, h, aisle, { block: false, mat: 'fabric' });
  }
  c.box(46.1, 8.2, 69.8, 11.6, 0, H, aisle, { block: false, mat: 'fabric' });
  // 足もとの明かり（壁ぞいの細い光の線。スロープでは段に分ける）
  const strip = (x0, z0, x1, z1, y) => c.box(x0, z0, x1, z1, y, y + 0.05, 0xff9a4a, { block: false, mat: 'glow' });
  for (const [za, zb] of [[-13.4, CIN.gateZ - 7], [CIN.gateZ + 7, 61.8]]) { strip(cx0 + 0.02, za, cx0 + 0.07, zb, H + 0.12); strip(cx1 - 0.07, za, cx1 - 0.02, zb, H + 0.12); }
  for (let z = CIN.gateZ - 7; z < CIN.gateZ + 7 - 1e-3; z += 1) {
    const y = cinRamp(z + 0.5) + 0.12;
    strip(cx0 + 0.02, z + 0.1, cx0 + 0.07, z + 0.9, y);
    if (Math.abs(z + 0.5 - CIN.gateZ) > 2) strip(cx1 - 0.07, z + 0.1, cx1 - 0.02, z + 0.9, y);
  }
  strip(46.2, 8.22, 69.7, 8.27, H + 0.12); strip(46.2, 11.53, 69.7, 11.58, H + 0.12);
  // 通路の天井（暗い板＋小さなダウンライト）とポスター
  c.box(cx0, -13.6, cx1, 62, 4.93, 4.97, 0x1b1820, { block: false });
  c.box(46.1, 8.2, 69.8, 11.6, 4.93, 4.97, 0x1b1820, { block: false });
  for (let z = -11; z < 61; z += 4) c.box(43.85, z, 44.25, z + 0.4, 4.89, 4.93, 0xffe2b0, { block: false, mat: 'glow' });
  for (let x = 48; x < 69; x += 4) c.box(x, 9.7, x + 0.4, 10.1, 4.89, 4.93, 0xffe2b0, { block: false, mat: 'glow' });
  for (const z of [-12.5, 4.6, 43, 55]) c.scr(45.85, z, 45.9, z + 2.2, H + 0.7, H + 2.4, 3, '-x');
  // ===== 入場ゲート（ロビーから通路へ）=====
  for (const z of CIN.gates) {
    c.box(46.5, z, 47.6, z + 0.3, 0, 1.0, 0xd9dde3, { force: true });
    c.box(46.5, z, 47.6, z + 0.3, 1.0, 1.04, 0x2fd06a, { block: false, mat: 'glow' });
  }
  c.box(48.4, 26.4, 49.6, 28.2, 0, 1.05, 0x1c1c1c, { top: 0xd9cbb3 });
  c.sign(CINEMA_SIGNS[6], 46.15, CIN.gateZ - 1.4, 46.2, CIN.gateZ + 1.4, 3.3, 0.5, '+x');
  // ===== ロビー：明るい木の床・暖かい天井の明かり（トイレの所はよける）=====
  const WCR = [56, 56, 68, 68];
  const lobbyRects = [[46.1, 11.8, 69.8, WCR[1]], [46.1, WCR[1], WCR[0], 70], [WCR[2], WCR[1], 69.8, 70], [WCR[0], WCR[3], WCR[2], 70]];
  // ロビー側の壁は明るい木のパネル張り（ゲートの所はあける）
  const clad = 0xa47c58;
  c.box(46.1, 11.8, 46.115, CIN.gateZ - 1.5, 0, 4.93, clad, { block: false, mat: 'wood' });
  c.box(46.1, CIN.gateZ + 1.5, 46.115, 62.2, 0, 4.93, clad, { block: false, mat: 'wood' });
  c.box(46.1, CIN.gateZ - 1.5, 46.115, CIN.gateZ + 1.5, 2.8, 4.93, clad, { block: false, mat: 'wood' });
  c.box(46.115, 11.8, 69.8, 11.815, 0, 4.93, clad, { block: false, mat: 'wood' });
  c.box(69.785, 11.8, 69.8, 21, 0, 4.93, clad, { block: false, mat: 'wood' });
  c.box(69.785, 31, 69.8, 69.97, 0, 4.93, clad, { block: false, mat: 'wood' });
  c.box(69.785, 21, 69.8, 31, 3.6, 4.93, clad, { block: false, mat: 'wood' });
  c.box(46.115, 69.955, 56, 69.97, 0, 4.93, clad, { block: false, mat: 'wood' });
  c.box(68, 69.955, 69.785, 69.97, 0, 4.93, clad, { block: false, mat: 'wood' });
  for (const [x0, z0, x1, z1] of lobbyRects) {
    c.box(x0, z0, x1, z1, 0, 0.015, 0xb48a5e, { block: false, mat: 'wood' });
    c.box(x0, z0, x1, z1, 4.93, 4.97, 0xe8dcc8, { block: false });
  }
  for (let x = 48; x < 69; x += 4) for (let z = 14; z < 69; z += 4) {
    if (x > WCR[0] - 0.5 && x < WCR[2] + 0.5 && z > WCR[1] - 0.5 && z < WCR[3] + 0.5) continue;
    c.box(x, z, x + 0.4, z + 0.4, 4.89, 4.93, 0xfff2d8, { block: false, mat: 'glow' });
  }
  // チケット券売機（仕切りの壁ぞい）
  for (let z = 12; z < 26; z += 2.2) if (c.box(46.5, z, 47.3, z + 1.2, 0, 1.6, 0xeeeeee)) c.scr(47.3, z + 0.1, 47.35, z + 1.1, 1.0, 1.5, 0, '+x');
  c.sign(CINEMA_SIGNS[7], 46.15, 15, 46.2, 22, 2.6, 0.45, '+x');
  // コンセッション（ポップコーン・ドリンク）：前のカウンター＋うしろの台＋メニュー
  c.box(62.5, 37, 63.7, 50, 0, 1.05, 0x2a2a30, { top: 0xe9e2d4, force: true });
  c.box(62.45, 37, 62.52, 50, 0.15, 0.95, 0xd8a24a, { block: false, mat: 'glow' });
  c.box(68.6, 37, 69.7, 50, 0, 1.0, 0x2a2a30, { top: 0xe9e2d4, force: true });
  for (const z of [38.0, 40.6, 43.2]) {
    c.box(68.7, z, 69.6, z + 1.2, 1.0, 1.08, 0xc0392b, { block: false });
    c.box(68.75, z + 0.05, 69.55, z + 1.15, 1.08, 1.45, 0xffd36a, { block: false, mat: 'glow' });
    c.glass(68.72, z + 0.02, 69.58, z + 1.18, 1.08, 1.85);
    c.box(68.7, z, 69.6, z + 1.2, 1.85, 2.0, 0xc0392b, { block: false });
  }
  for (const z of [46.0, 47.8]) {
    c.box(68.8, z, 69.6, z + 1.4, 1.0, 1.8, 0x1d1f23, { block: false });
    c.box(68.78, z + 0.1, 68.8, z + 1.3, 1.5, 1.7, 0x3fd2ff, { block: false, mat: 'glow' });
  }
  for (let z = 38; z < 49.5; z += 2.4) c.box(62.7, z, 63.5, z + 0.5, 1.05, 1.32, 0xffffff, { block: false, mat: 'glass' });
  c.scr(69.7, 37.5, 69.85, 49.5, 2.2, 3.4, 2, '-x');
  c.sign(CINEMA_SIGNS[8], 69.6, 39, 69.65, 48, 3.85, 0.45, '-x');
  // ベンチ・ポスターのライトボックス
  for (const [x, z] of [[52, 44], [52, 48], [57, 30], [61, 30]]) c.box(x - 1.2, z - 0.35, x + 1.2, z + 0.35, 0, 0.45, 0x6a1e2a);
  for (const z of [36, 41, 46, 51, 56]) {
    c.box(46.1, z - 0.1, 46.14, z + 3.1, 0.9, 3.3, 0x111111, { block: false });
    c.scr(46.1, z, 46.15, z + 3, 1.0, 3.2, 3, '+x');
  }
}
// 客席のうしろの手すり（ガラス板＋細い金属のバー＋支柱）
function cinRail(c, x0, z0, x1, z1, h) {
  c.glass(x0, z0, x1, z1, h + 0.05, h + 0.86);
  c.box(x0 - 0.02, z0 - 0.02, x1 + 0.02, z1 + 0.02, h + 0.86, h + 0.92, 0x8a8f96, { block: false, mat: 'metal' });
  const alongX = (x1 - x0) > (z1 - z0), L = alongX ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(L / 2));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (alongX) { const x = x0 + (x1 - x0) * t; c.box(x - 0.025, z0, x + 0.025, z1, h, h + 0.86, 0x6a6f76, { block: false, mat: 'metal' }); }
    else { const z = z0 + (z1 - z0) * t; c.box(x0, z - 0.025, x1, z + 0.025, h, h + 0.86, 0x6a6f76, { block: false, mat: 'metal' }); }
  }
}
// 映画館の段の上に置く物（客席など）を持ち上げる
function liftFx(fx, from, h) {
  for (let i = from; i < fx.length; i++) {
    const o = fx[i];
    if (o.y0 !== undefined) { o.y0 += h; o.y1 += h; }
    if ((o.t === 'ext' || o.t === 'lathe') && o.prof) o.prof = o.prof.map((p) => [p[0], p[1] + h]);
    if (o.t === 'tube' && o.pts) o.pts = o.pts.map((p) => [p[0], p[1] + h, p[2]]);
    if ((o.t === 'blob' || o.t === 'sign') && o.y !== undefined) o.y += h;
  }
}
function anchorSuper(c, a) {
  for (const [z0, z1] of [[19, 33], [47, 61], [75, 89]]) c.reserve(403, z0, 416, z1);
  c.reserve(404, 96, 420, 100.5);
  // レジ
  for (const z of [6, 9, 12, 15, 35, 38, 41, 44, 63, 66, 69, 72, 89, 92, 95]) {
    if (c.box(412, z, 414.5, z + 1.0, 0, 0.9, 0xe9e4dc, { top: 0x6a6f78 })) {
      // レジ：POS端末・ベルトコンベア・レーン番号のポール
      posSet(frameOf(c, 0, 0, 1, 0, 0, 1), 412.6, z + 0.5, 0.9);
      c.rbox(413.0, z + 0.18, 414.45, z + 0.82, 0.9, 0.915, 0x1d1d1f, { block: false, r: 0.02, seg: 1, mat: 'fabric' });
      for (const vz of [z + 0.14, z + 0.86]) c.rbox(413.0, vz - 0.03, 414.45, vz + 0.03, 0.9, 0.96, 0xb8bec6, { block: false, r: 0.01, seg: 1, mat: 'metal' });
      c.tube([[414.35, 0.96, z + 0.9], [414.35, 2.05, z + 0.9]], 0.02, 0xc9ced4, { seg: 6, mat: 'chrome' });
      c.lathe(414.35, z + 0.9, [[0, 2.05], [0.09, 2.05], [0.09, 2.2], [0, 2.2]], 0x7b1fa2, { seg: 10, mat: 'glow', capT: true });
    }
  }
  for (const z of [5, 34, 62, 88]) c.box(411, z - 0.6, 415.5, z - 0.5, 1.9, 2.5, 0x7b1fa2, { block: false, mat: 'glow' });
  // 棚（迷路）
  const regs = [0, 0, 7, 0, 6, 0, 5, 0];
  let k = 0;
  for (let zc = 14; zc <= 98; zc += 3.6) {
    for (const [xa, xb] of [[420, 441], [445, 466]]) {
      const r = regs[(k++) % regs.length];
      if (!c.box(xa, zc - 0.6, xb, zc + 0.6, 0, 1.8, 0xf4f4f4)) continue;
      c.prod(xa, zc - 0.6, xb, zc + 0.6, 0.1, 1.75, r, '-z');
      c.prod(xa, zc - 0.6, xb, zc + 0.6, 0.1, 1.75, r === 7 ? 0 : r, '+z');
      c.prod(xa, zc - 0.6, xb, zc + 0.6, 0.1, 1.75, 6, '-x');
      c.prod(xa, zc - 0.6, xb, zc + 0.6, 0.1, 1.75, 0, '+x');
    }
    if (((zc - 14) / 3.6) % 4 === 0) c.box(430, zc + 0.9, 432, zc + 1.0, 2.4, 2.9, [0xe74c3c, 0x27ae60, 0x2980b9, 0xf39c12][Math.round(zc) % 4], { block: false, mat: 'glow' });
  }
  // 青果（低い台に野菜と果物）
  const veg = [0x3fa34d, 0xe74c3c, 0xf39c12, 0xf1c40f, 0x8e44ad, 0x7cb342];
  for (const zc of [1.2, 6.2]) for (let x = 420; x < 466; x += 4.5) {
    if (!c.box(x, zc, x + 3.6, zc + 2.2, 0, 0.8, 0x8a6a4a)) continue;
    for (let i = 0; i < 6; i++) c.box(x + 0.15 + (i % 3) * 1.15, zc + 0.15 + Math.floor(i / 3) * 1.0, x + 1.15 + (i % 3) * 1.15, zc + 1.05 + Math.floor(i / 3) * 1.0, 0.8, 0.98, veg[(i + Math.round(x)) % 6], { block: false });
  }
  // 壁ぞいの冷蔵ケース
  c.box(418, -5.8, 472, -4.6, 0, 2.0, 0xdfe3e6); c.prod(418, -5.8, 472, -4.6, 0.2, 1.9, 7, '+z');
  c.box(472.6, -4, 473.8, 112, 0, 2.0, 0xdfe3e6); c.prod(472.6, -4, 473.8, 112, 0.2, 1.9, 7, '-x');
  c.box(420, 112.6, 472, 113.8, 0, 2.0, 0xdfe3e6); c.prod(420, 112.6, 472, 113.8, 0.2, 1.9, 0, '-z');
  // パン売り場
  for (const [x, z] of [[424, 103.5], [430, 103.5], [436, 103.5]]) if (c.box(x - 2, z - 1, x + 2, z + 1, 0, 0.85, 0x8a6a4a)) for (let i = 0; i < 5; i++) c.blob(x - 1.4 + i * 0.7, z, 0.95, 0.22, 0xc68642);
}
function anchorFood(c, a) {
  c.reserve(403, 19, 413, 89);
  c.reserve(404, 96, 420, 100.5);
  // お店の区画：客向けカウンター＋入れる厨房＋奥の倉庫
  let si = 0;
  const stallAt = (fr, W, Dt, endWall) => {
    const idx = FOOD_SIGNS[si % FOOD_SIGNS.length];
    const name = FOOD_COURT[si % FOOD_COURT.length];
    const col = [0xc0392b, 0x2c3e50, 0x8e5a2b, 0x16a085, 0xd35400, 0x7b1fa2][(si + 1) % 6];
    si++;
    foodStall(c, fr, W, Dt, idx, col, name, makeRng(7100 + si * 13), endWall);
  };
  for (let z = 4; z < 100; z += 8) stallAt(frameOf(c, 466, z, 0, 1, 1, 0), 8, 8, z + 8 >= 100);
  for (let x = 412; x < 460; x += 8) stallAt(frameOf(c, x, 1.2, 1, 0, 0, -1), 8, 7.2, x + 8 >= 460);
  for (let x = 420; x < 460; x += 8) stallAt(frameOf(c, x, 106.8, 1, 0, 0, 1), 8, 7.2, x + 8 >= 460);
  // 客席
  const chairCol = [0xe67e22, 0x27ae60, 0x2980b9, 0xc0392b];
  for (let z = 7; z <= 99; z += 3.6) {
    for (let x = 416; x <= 460; x += 3.4) {
      if (z > 49 && z < 57) continue;
      if (x > 435 && x < 440) continue;
      if (x >= 440 && x <= 457 && z >= 60 && z <= 90) continue;
      if (x <= 431 && z >= 58 && z <= 73) continue;
      if (!c.table(x, z, x + 1.2, z + 0.8, 0.72, 0xe9e2d6, 'ped2')) continue;
      const cc = chairCol[Math.round(x + z) % 4];
      for (const dx of [0.1, 0.7]) { c.chair(x + dx, z - 0.55, x + dx + 0.4, z - 0.15, 'front', cc); c.chair(x + dx, z + 0.95, x + dx + 0.4, z + 1.35, 'back', cc); }
    }
  }
  // ソファ席（背もたれが高い）
  for (let z = 60; z <= 88; z += 3.2) for (const x of [440.5, 449]) {
    if (!c.booth(x, z, x + 7.5, z + 0.55, 'front', 0x6b4a2e, 1.2)) continue;
    c.table(x + 0.5, z + 0.75, x + 7, z + 1.55, 0.72, 0xe9e2d6, 'ped2');
    c.booth(x, z + 1.75, x + 7.5, z + 2.3, 'back', 0x6b4a2e, 1.2);
  }
  // キッズスペース
  c.box(416, 58.5, 431, 58.7, 0, 0.7, 0xf39c12);
  c.box(416, 72.8, 431, 73, 0, 0.7, 0xf39c12);
  c.box(416, 58.5, 416.2, 73, 0, 0.7, 0xf39c12);
  c.box(430.8, 58.5, 431, 63, 0, 0.7, 0xf39c12);
  c.box(430.8, 68, 431, 73, 0, 0.7, 0xf39c12);
  c.box(416.3, 58.8, 430.7, 72.7, 0, 0.04, 0x7fd3e8, { block: false });
  for (const [x, z, col] of [[420, 62, 0xe74c3c], [425, 66, 0xf1c40f], [421, 69, 0x2ecc71]]) if (c.box(x - 0.8, z - 0.8, x + 0.8, z + 0.8, 0, 0.6, col)) c.blob(x, z, 0.8, 0.4, 0xffffff);
  // 給水機・返却口のコーナー（台・給水機・コップ・トレー返却棚）
  if (c.solid(436, 2, 440, 5)) {
    const wf = frameOf(c, 436, 5, 1, 0, 0, -1);
    c.rbox(436, 2, 440, 5, 0.09, 0.9, 0xd9d4cc, { block: false, r: 0.04, bev: 0.012, seg: 2 });
    c.box(436.04, 2.04, 439.96, 4.96, 0, 0.09, 0x2a2a2a, { block: false, plain: true });
    c.rbox(435.97, 1.97, 440.03, 5.03, 0.9, 0.95, 0xe7e2da, { block: false, r: 0.04, bev: 0.01, seg: 2, mat: 'stone' });
    for (let i = 0; i < 3; i++) {
      const w = 0.6 + i * 0.9;
      wf.rbox(w - 0.22, 0.05, w + 0.22, 0.5, 0.95, 1.55, 0xf2f2f2, { block: false, r: 0.04, bev: 0.015, seg: 2, mat: 'plastic' });
      wf.rbox(w - 0.18, 0.02, w + 0.18, 0.08, 1.05, 1.1, 0x9aa1aa, { block: false, r: 0.01, seg: 1, mat: 'steel' });
      wf.tube([[w, 1.32, 0.05], [w, 1.32, 0.0], [w, 1.27, -0.02]], 0.012, 0xdfe3e8, { seg: 5, mat: 'chrome' });
      wf.box(w - 0.12, 0.04, w + 0.12, 0.05, 1.42, 1.5, 0x38a0ff, { block: false, mat: 'glow', plain: true });
    }
    for (let k = 0; k < 2; k++) for (let j = 0; j < 4; j++) wf.lathe(3.0 + j * 0.12, 0.15 + k * 0.14, [[0.03, 0.95], [0.038, 1.04], [0, 1.04]], 0xe8f0f4, { seg: 8, mat: 'glass' });
    wf.ext('w', 2.7, 3.9, [[0.0, 0.95], [0.6, 0.95], [0.6, 1.7], [0.55, 1.7], [0.55, 1.0], [0.0, 1.0]], 0xb8bec6, { mat: 'steel' });
    for (let k = 0; k < 4; k++) wf.rbox(2.75, 0.02, 3.85, 0.55, 1.05 + k * 0.17, 1.07 + k * 0.17, 0xb8bec6, { block: false, r: 0.01, seg: 1, mat: 'steel' });
  }
  for (const [x, z] of [[437.5, 30], [437.5, 78]]) c.cyl(x, z, 0.5, 0, 5.0, 0xf1eee8, { seg: 14 });
}
function anchorElec(c, a) {
  for (const [z0, z1] of [[19, 33], [47, 61], [75, 89]]) c.reserve(403, z0, 414, z1);
  c.reserve(404, 96, 420, 100.5);
  // テレビの壁
  for (let z = -4; z < 110; z += 3.2) {
    c.box(472.4, z, 473.8, z + 3.0, 0, 0.6, 0x1c1c1c);
    c.box(473.1, z + 0.15, 473.3, z + 2.85, 0.6, 2.4, 0x111111, { block: false });
    c.scr(473.05, z + 0.25, 473.1, z + 2.75, 0.75, 2.25, 0, '-x');
  }
  for (const zr of [10, 22, 40, 64, 76, 94]) for (let x = 452; x < 468; x += 4) {
    if (!c.box(x, zr, x + 3.4, zr + 1.0, 0, 0.75, 0x2b2b2b)) continue;
    c.box(x + 0.2, zr + 0.45, x + 3.2, zr + 0.55, 0.75, 2.2, 0x111111, { block: false });
    c.scr(x + 0.3, zr + 0.4, x + 3.1, zr + 0.45, 0.85, 2.1, 0, '-z');
  }
  // 冷蔵庫・洗濯機
  for (const zr of [1, 7, 13, 19]) for (let x = 418; x < 448; x += 0.9) {
    const tall = (Math.round(x * 10) % 3) !== 0;
    const ac = [0xf4f4f4, 0xc8ccd2, 0xe8e2d6, 0x9aa1aa][Math.round(x) % 4];
    if (tall) propFridge(c, x, zr, x + 0.8, zr + 0.75, 1.8, ac, false);
    else propWasher(c, x, zr, x + 0.8, zr + 0.75, 1.0, ac, false);
  }
  // パソコン・スマホの台
  for (const zr of [36, 41, 46, 61, 66]) for (let x = 418; x < 446; x += 3.6) {
    if (c.box(x, zr, x + 2.4, zr + 1.2, 0, 0.9, 0xffffff)) {
      c.prod(x + 0.05, zr + 0.05, x + 2.35, zr + 1.15, 0.9, 0.9, 6, 'top', 0x5a606b);
      c.box(x + 0.4, zr + 0.5, x + 0.9, zr + 0.6, 0.9, 1.25, 0x222222, { block: false });
      c.scr(x + 0.42, zr + 0.48, x + 0.88, zr + 0.5, 0.95, 1.22, 0, '-z');
    }
  }
  // マッサージチェア
  for (const zr of [90, 94.5]) for (let x = 418; x < 448; x += 2.2) propMassage(c, x, zr, x + 0.9, zr + 1.6);
  for (let x = 418; x < 450; x += 3) if (c.box(x, 104, x + 2.4, 104.6, 0, 1.8, 0xeeeeee)) c.prod(x, 104, x + 2.4, 104.6, 0.1, 1.75, 6, '-z', 0xb0b6c0);
  // レジ
  for (const [z0, z1] of [[36, 46], [64, 72]]) if (c.box(410, z0, 412.5, z1, 0, 1.0, 0xc4161c, { top: 0x2b2b2b })) c.box(410.5, (z0 + z1) / 2 - 0.3, 411, (z0 + z1) / 2 + 0.3, 1.0, 1.35, 0x111111, { block: false });
}
const ANCHOR_TPL = { books: anchorBooks, game: anchorGame, cinema: anchorCinema, super: anchorSuper, food: anchorFood, elec: anchorElec };
const TPL = { apparel: tplApparel, shoes: tplShoes, showcase: tplShowcase, cosme: tplCosme, goods: tplGoods, books: tplGoods, furniture: tplFurniture, cafe: tplCafe, sweets: tplSweets, restaurant: tplRestaurant, mobile: tplMobile };
let CINEMA_SIGNS = [], FOOD_SIGNS = [], BANNER_SIGNS = [];

function planInteriors() {
  for (const u of units) {
    const c = makeCtx(u, u.f);
    const R = makeRng(5000 + u.id * 31);
    if (u.type === 'anchor') ANCHOR_TPL[u.kind](c, u);
    else (TPL[u.tpl] || tplGoods)(c, u, R);
    u.fx = c.fx;
    separateFaces(u.fx);
    rasterFixtures(u.f, u.fx);
  }
}

// ---- 近くの店だけ中身を作る ----
const interiorLoaded = new Map();
function loadInterior(u) {
  if (interiorLoaded.has(u.id) || (PZ.on && PZ_SHOPS.has(u.id))) return;
  let g;
  if (ML.on) g = mlInterior(u);
  else {
    const B = new Builder(false);
    buildFixtures(B, u.f, u.fx, false);
    g = new THREE.Group();
    finalizeBuilder(B, g, matFor);
  }
  g.matrixAutoUpdate = false;
  scene.add(g);
  interiorLoaded.set(u.id, g);
}
function unloadInterior(id) {
  const g = interiorLoaded.get(id);
  if (!g) return;
  scene.remove(g);
  g.traverse((o) => {
    if (!o.geometry) return;
    // 商品は、ひな形の形をみんなで使っているので、店ごとの分だけ片づける
    if (o.isInstancedMesh) { for (const k of Object.keys(o.geometry.attributes)) if (k !== 'iTint' && k !== 'iIrr') o.geometry.deleteAttribute(k); o.geometry.setIndex(null); o.dispose(); }
    o.geometry.dispose();
  });
  interiorLoaded.delete(id);
}
function unitRectDist(u, x, z) {
  const r = u.type === 'anchor' ? [u.x0, u.z0, u.x1, u.z1] : [u.x0, Math.min(u.zf, u.zb), u.x1, Math.max(u.zf, u.zb)];
  const dx = Math.max(r[0] - x, 0, x - r[2]), dz = Math.max(r[1] - z, 0, z - r[3]);
  return Math.hypot(dx, dz);
}
let interiorTimer = 0;
function updateInteriors(dt, force) {
  interiorTimer -= dt;
  if (interiorTimer > 0 && !force) return;
  interiorTimer = 0.2;
  const R = Q().loadR;
  const pf = player.f, px = player.x, pz = player.z;
  const want = [];
  for (const u of units) {
    if (u.f !== pf) continue;
    const d = unitRectDist(u, px, pz);
    if (d < (u.type === 'anchor' ? R + 26 : R)) want.push([d, u]);
  }
  want.sort((a, b) => a[0] - b[0]);
  const keep = new Set(want.map((w) => w[1].id));
  for (const id of [...interiorLoaded.keys()]) {
    if (keep.has(id)) continue;
    const u = units[id];
    const d = unitRectDist(u, px, pz);
    if (u.f !== pf || d > (u.type === 'anchor' ? R + 40 : R + 14)) unloadInterior(id);
  }
  let budget = force ? 9999 : 3;
  for (const [, u] of want) {
    if (interiorLoaded.has(u.id) || (PZ.on && PZ_SHOPS.has(u.id))) continue;
    loadInterior(u);
    if (--budget <= 0) break;
  }
}
// ---------------------------------------------------------
// 11b. 家具・什器・厨房機器のパーツ（いくつもの形を組み合わせて作る）
// ---------------------------------------------------------
// 向きのある置き場所。原点(ou,ov)から w方向(wu,wv)・d方向(du,dv) に並べる（各±1か0）
// 厨房やいすを、どの向きでも同じ書き方で作れるようにするための道具
function frameOf(c, ou, ov, wu, wv, du, dv) {
  const P = (w, d) => [ou + wu * w + du * d, ov + wv * w + dv * d];
  const Rr = (w0, d0, w1, d1) => { const a = P(w0, d0), b = P(w1, d1); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; };
  const fcName = (fc) => {
    if (fc === 'top') return 'top';
    let a, b;
    if (fc === 'd-') { a = -du; b = -dv; } else if (fc === 'd+') { a = du; b = dv; } else if (fc === 'w-') { a = -wu; b = -wv; } else { a = wu; b = wv; }
    return a < 0 ? 'left' : a > 0 ? 'right' : b < 0 ? 'front' : 'back';
  };
  return {
    c, P, rect: Rr,
    free(w0, d0, w1, d1) { const r = Rr(w0, d0, w1, d1); return c.free(r[0], r[1], r[2], r[3]); },
    box(w0, d0, w1, d1, y0, y1, col, o) { const r = Rr(w0, d0, w1, d1); return c.box(r[0], r[1], r[2], r[3], y0, y1, col, o); },
    rbox(w0, d0, w1, d1, y0, y1, col, o) { const r = Rr(w0, d0, w1, d1); return c.rbox(r[0], r[1], r[2], r[3], y0, y1, col, o); },
    solid(w0, d0, w1, d1, o) { const r = Rr(w0, d0, w1, d1); return c.solid(r[0], r[1], r[2], r[3], o); },
    glass(w0, d0, w1, d1, y0, y1) { const r = Rr(w0, d0, w1, d1); c.glass(r[0], r[1], r[2], r[3], y0, y1); },
    cyl(w, d, r, y0, y1, col, o) { const p = P(w, d); return c.cyl(p[0], p[1], r, y0, y1, col, o); },
    lathe(w, d, prof, col, o) { const p = P(w, d); return c.lathe(p[0], p[1], prof, col, o); },
    tube(pts, r, col, o) {
      const q = (o && o.round ? roundPath(pts, o.round, 3) : pts).map((p) => { const w = P(p[0], p[2]); return [w[0], p[1], w[1]]; });
      c.tube(q, r, col, Object.assign({}, o, { round: 0 }));
    },
    // axis='w': w=a0〜a1 に押し出す（prof=[[d, y],...]）/ axis='d': d=a0〜a1（prof=[[w, y],...]）
    ext(axis, a0, a1, prof, col, o) {
      const oo = Object.assign({}, o || {});
      if (oo.hit) oo.hit = Rr(oo.hit[0], oo.hit[1], oo.hit[2], oo.hit[3]);
      if (axis === 'w') {
        if (wu !== 0) return c.ext('u', ou + wu * a0, ou + wu * a1, prof.map((p) => [ov + dv * p[0], p[1]]), col, oo);
        return c.ext('v', ov + wv * a0, ov + wv * a1, prof.map((p) => [ou + du * p[0], p[1]]), col, oo);
      }
      if (du !== 0) return c.ext('u', ou + du * a0, ou + du * a1, prof.map((p) => [ov + wv * p[0], p[1]]), col, oo);
      return c.ext('v', ov + dv * a0, ov + dv * a1, prof.map((p) => [ou + wu * p[0], p[1]]), col, oo);
    },
    scr(w0, d0, w1, d1, y0, y1, reg, fc) { const r = Rr(w0, d0, w1, d1); c.scr(r[0], r[1], r[2], r[3], y0, y1, reg, fcName(fc)); },
    prod(w0, d0, w1, d1, y0, y1, reg, fc, tint, o) { const r = Rr(w0, d0, w1, d1); c.prod(r[0], r[1], r[2], r[3], y0, y1, reg, fcName(fc), tint, o); },
    sign(idx, w0, d0, w1, d1, y, h, fc) { const r = Rr(w0, d0, w1, d1); c.sign(idx, r[0], r[1], r[2], r[3], y, h, fcName(fc)); },
    blob(w, d, y, r, col) { const p = P(w, d); c.blob(p[0], p[1], y, r, col); },
  };
}
// いすの向き：背もたれの側へ d 軸を向けた置き場所
function seatFrame(c, u0, v0, u1, v1, back) {
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  if (back === 'left' || back === 'right') return { fr: frameOf(c, cu, cv, 0, 1, back === 'right' ? 1 : -1, 0), hw: (v1 - v0) / 2, hd: (u1 - u0) / 2 };
  return { fr: frameOf(c, cu, cv, 1, 0, 0, back === 'front' ? -1 : 1), hw: (u1 - u0) / 2, hd: (v1 - v0) / 2 };
}
const hexMul = (hex, k) => { const r = Math.min(255, Math.round(((hex >> 16) & 255) * k)), g = Math.min(255, Math.round(((hex >> 8) & 255) * k)), b = Math.min(255, Math.round((hex & 255) * k)); return (r << 16) | (g << 8) | b; };

// ---- いす ----
const LEG_WOOD = [[0.013, 0], [0.017, 0.2], [0.02, 0.4]];
function propChair(c, u0, v0, u1, v1, back, col, style) {
  const { fr, hw, hd } = seatFrame(c, u0, v0, u1, v1, back);
  const hasBack = back === 'front' || back === 'back' || back === 'left' || back === 'right';
  const woody = style === 'wood' || style === 'fabric';
  const legC = woody ? 0x5a3e28 : 0x34373c;
  const seatM = style === 'fabric' ? 'fabric' : style === 'wood' ? 'wood' : 'plastic';
  const ys0 = style === 'fabric' ? 0.38 : 0.42, ys1 = style === 'fabric' ? 0.475 : 0.46;
  if (style === 'stool' || !hasBack) {
    // 丸いす：クッション＋4本脚＋足かけリング
    const r = Math.min(hw, hd);
    const p = fr.P(0, 0);
    if (!c.lathe(p[0], p[1], [[0, 0.6], [r * 0.92, 0.6], [r, 0.63], [r * 0.97, 0.67], [r * 0.6, 0.685], [0, 0.69]], col, { block: true, seg: 14, mat: 'fabric' })) return false;
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; fr.tube([[Math.cos(a) * r * 0.55, 0.6, Math.sin(a) * r * 0.55], [Math.cos(a) * r * 0.95, 0, Math.sin(a) * r * 0.95]], 0.012, 0x34373c, { seg: 4 }); }
    const ring = [];
    for (let i = 0; i <= 12; i++) { const a = (i / 12) * TAU; ring.push([Math.cos(a) * r * 0.8, 0.24, Math.sin(a) * r * 0.8]); }
    fr.tube(ring, 0.009, 0x34373c, { seg: 4 });
    return true;
  }
  const lite = style === 'metal';
  if (!fr.rbox(-hw, -hd, hw, hd, ys0, ys1, col, { r: Math.min(0.06, hw * 0.3), bev: lite ? 0 : style === 'fabric' ? 0.025 : 0.01, seg: lite ? 1 : 2, mat: seatM, skip: 'b' })) return false;
  const lw = hw - 0.04, ld = hd - 0.04;
  for (const sw of [-1, 1]) for (const sd of [-1, 1]) {
    if (woody) fr.lathe(sw * lw, sd * ld, LEG_WOOD, legC, { seg: 5, mat: 'wood' });
    else fr.tube([[sw * (lw - 0.03), ys0, sd * (ld - 0.03)], [sw * lw, 0, sd * ld]], 0.011, legC, { seg: 3 });
  }
  if (woody) for (const sw of [-1, 1]) fr.tube([[sw * lw, 0.16, -ld], [sw * lw, 0.16, ld]], 0.009, legC, { seg: 4, mat: 'wood' });
  if (style === 'fabric') {
    fr.ext('w', -hw + 0.015, hw - 0.015, [[hd - 0.075, ys1 - 0.02], [hd - 0.012, ys1 - 0.02], [hd + 0.03, 0.88], [hd + 0.02, 0.915], [hd - 0.02, 0.92], [hd - 0.05, 0.86], [hd - 0.07, 0.6]], col, { smooth: true, mat: 'fabric' });
  } else if (style === 'wood') {
    for (const sw of [-1, 1]) fr.tube([[sw * lw, ys0, ld], [sw * lw, 0.62, hd - 0.005], [sw * (lw - 0.004), 0.87, hd + 0.025]], 0.014, legC, { seg: 5, mat: 'wood' });
    fr.ext('w', -lw, lw, [[hd - 0.008, 0.77], [hd + 0.018, 0.77], [hd + 0.03, 0.865], [hd + 0.005, 0.87]], legC, { mat: 'wood' });
    fr.ext('w', -lw, lw, [[hd - 0.01, 0.58], [hd + 0.01, 0.58], [hd + 0.014, 0.62], [hd - 0.006, 0.62]], legC, { mat: 'wood' });
    for (const w of [-0.07, 0, 0.07]) fr.tube([[w, 0.62, hd + 0.002], [w, 0.77, hd + 0.012]], 0.007, legC, { seg: 4, mat: 'wood' });
  } else {
    for (const sw of [-1, 1]) fr.tube([[sw * lw, ys1 - 0.01, ld + 0.005], [sw * (lw - 0.012), 0.87, hd + 0.025]], 0.01, legC, { seg: 3 });
    fr.ext('w', -hw + 0.01, hw - 0.01, [[hd - 0.032, 0.58], [hd - 0.014, 0.58], [hd + 0.02, 0.875], [hd + 0.012, 0.9], [hd - 0.004, 0.905], [hd - 0.014, 0.89]], col, { smooth: true, mat: 'plastic' });
  }
  return true;
}

// ---- テーブル ----
function propTable(c, u0, v0, u1, v1, h, col, style, o) {
  if (!c.solid(u0, v0, u1, v1, o)) return false;
  const W = u1 - u0, D = v1 - v0, cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  const mat = o.mat || 'lam', th = o.thick || 0.035;
  const legC = o.legCol !== undefined ? o.legCol : 0x2e3136, legM = o.legMat || 'metal';
  if (o.round) {
    const R = Math.min(W, D) / 2;
    c.lathe(cu, cv, [[0, h - th], [R - 0.012, h - th], [R, h - th + 0.01], [R, h - 0.008], [R - 0.01, h], [0, h]], col, { seg: 22, mat });
  } else {
    c.rbox(u0, v0, u1, v1, h - th, h, col, { r: Math.min(0.035, Math.min(W, D) * 0.1), bev: 0.007, seg: 1, mat, block: false, top: o.top });
  }
  const yt = h - th;
  if (style === 'four' || style === 'nest') {
    const ins = 0.06, lw = 0.022;
    for (const [lu, lv] of [[u0 + ins, v0 + ins], [u1 - ins, v0 + ins], [u0 + ins, v1 - ins], [u1 - ins, v1 - ins]]) {
      if (legM === 'wood') c.lathe(lu, lv, [[0.016, 0], [0.02, yt * 0.5], [0.024, yt]], legC, { seg: 6, mat: 'wood' });
      else c.rbox(lu - lw, lv - lw, lu + lw, lv + lw, 0, yt, legC, { r: 0.008, seg: 1, mat: legM, block: false, skip: 'tb' });
    }
    if (W > 0.5) {
      c.rbox(u0 + ins, v0 + ins - 0.01, u1 - ins, v0 + ins + 0.01, yt - 0.08, yt, legC, { r: 0.004, seg: 1, mat: legM, block: false, skip: 'b' });
      c.rbox(u0 + ins, v1 - ins - 0.01, u1 - ins, v1 - ins + 0.01, yt - 0.08, yt, legC, { r: 0.004, seg: 1, mat: legM, block: false, skip: 'b' });
    }
    if (style === 'nest') {
      c.rbox(u0 + 0.04, v0 + 0.04, u1 - 0.04, v1 - 0.04, 0.22, 0.25, col, { r: 0.02, seg: 1, mat, block: false });
      if (o.prodReg !== undefined) c.prod(u0 + 0.08, v0 + 0.08, u1 - 0.08, v1 - 0.08, 0.25, 0.25, o.prodReg, 'top', o.tint);
    }
  } else if (style === 'ped') {
    c.lathe(cu, cv, [[0.03, 0.03], [0.03, yt - 0.03], [0.07, yt - 0.01], [0.07, yt]], legC, { seg: 8, mat: legM });
    if (o.round || Math.abs(W - D) < 0.2) c.lathe(cu, cv, [[0, 0], [Math.min(W, D) * 0.36, 0], [Math.min(W, D) * 0.36, 0.012], [0.06, 0.035], [0, 0.04]], legC, { seg: 16, mat: legM });
    else {
      const a = Math.min(W, D) * 0.42;
      c.rbox(cu - a, cv - 0.025, cu + a, cv + 0.025, 0, 0.04, legC, { r: 0.012, seg: 1, mat: legM, block: false });
      c.rbox(cu - 0.025, cv - a, cu + 0.025, cv + a, 0, 0.04, legC, { r: 0.012, seg: 1, mat: legM, block: false });
    }
  } else {
    // ped2：2本の柱＋T字の足（フードコートの長いテーブル）
    const along = W >= D;
    for (const s of [-1, 1]) {
      const pu = along ? cu + s * W * 0.27 : cu, pv = along ? cv : cv + s * D * 0.27;
      c.lathe(pu, pv, [[0.028, 0.03], [0.028, yt]], legC, { seg: 6, mat: legM });
      const a = (along ? D : W) * 0.4;
      if (along) c.rbox(pu - 0.03, pv - a, pu + 0.03, pv + a, 0, 0.035, legC, { r: 0.012, seg: 1, mat: legM, block: false, skip: 'b' });
      else c.rbox(pu - a, pv - 0.03, pu + a, pv + 0.03, 0, 0.035, legC, { r: 0.012, seg: 1, mat: legM, block: false, skip: 'b' });
    }
    if (along) c.rbox(cu - W * 0.3, cv - 0.02, cu + W * 0.3, cv + 0.02, yt - 0.05, yt, legC, { r: 0.006, seg: 1, mat: legM, block: false });
    else c.rbox(cu - 0.02, cv - D * 0.3, cu + 0.02, cv + D * 0.3, yt - 0.05, yt, legC, { r: 0.006, seg: 1, mat: legM, block: false });
  }
  return true;
}

// ---- ソファ席（台座＋座面クッション＋傾いた背もたれ＋木の枠） ----
function propBooth(c, u0, v0, u1, v1, back, col, h, o) {
  if (!c.solid(u0, v0, u1, v1, o)) return false;
  const { fr, hw, hd } = seatFrame(c, u0, v0, u1, v1, back);
  const frameCol = o.frame !== undefined ? o.frame : 0x4e3a2a;
  fr.rbox(-hw + 0.02, -hd + 0.07, hw - 0.02, hd - 0.02, 0, 0.1, 0x221d19, { block: false, r: 0.01, seg: 1, skip: 'tb' });
  const sd = Math.min(0.2, hd * 0.75);
  fr.ext('w', -hw, hw, [[-hd, 0.13], [-hd + 0.03, 0.1], [hd - sd, 0.1], [hd - sd, 0.42], [-hd + 0.06, 0.47], [-hd + 0.012, 0.455]], col, { smooth: true, mat: 'fabric' });
  fr.ext('w', -hw, hw, [[hd - sd - 0.04, 0.43], [hd - 0.04, 0.43], [hd - 0.04, h - 0.05], [hd - 0.075, h], [hd - 0.13, h - 0.025], [hd - sd + 0.01, 0.7]], col, { smooth: true, mat: 'fabric' });
  fr.rbox(-hw, hd - 0.045, hw, hd, 0.1, h + 0.03, frameCol, { block: false, r: 0.01, bev: 0.006, seg: 1, mat: 'wood' });
  const nt = Math.max(1, Math.round((hw * 2) / 0.55));
  for (let i = 1; i < nt; i++) {
    const w = -hw + i * (hw * 2 / nt);
    fr.ext('w', w - 0.006, w + 0.006, [[hd - sd + 0.005, 0.72], [hd - sd + 0.025, 0.72], [hd - 0.115, h - 0.04], [hd - 0.135, h - 0.045]], hexMul(col, 0.55), { mat: 'fabric' });
  }
  if (o.arms) for (const s of [-1, 1]) fr.rbox(s > 0 ? hw - 0.16 : -hw, -hd + 0.02, s > 0 ? hw : -hw + 0.16, hd - 0.02, 0.1, 0.64, col, { block: false, r: 0.05, bev: 0.03, seg: 2, mat: 'fabric' });
  return true;
}

// ---- レジ（POS端末・カード端末・お客さま側の画面） ----
// d軸の+側に店員が立つ向きで置く
function posSet(fr, w, d, y) {
  const K = 0x24262a;
  fr.rbox(w - 0.17, d - 0.13, w + 0.17, d + 0.14, y, y + 0.07, K, { block: false, r: 0.02, seg: 1, mat: 'plastic' });
  fr.tube([[w, y + 0.07, d + 0.06], [w, y + 0.22, d + 0.04]], 0.018, 0x3a3d42, { seg: 6 });
  fr.ext('w', w - 0.19, w + 0.19, [[d + 0.07, y + 0.2], [d + 0.1, y + 0.2], [d + 0.0, y + 0.47], [d - 0.03, y + 0.46]], K, { mat: 'plastic' });
  fr.ext('w', w - 0.165, w + 0.165, [[d + 0.098, y + 0.22], [d + 0.106, y + 0.22], [d + 0.012, y + 0.445], [d + 0.004, y + 0.442]], 0x5aa0d8, { mat: 'glow' });
  fr.ext('w', w - 0.09, w + 0.09, [[d - 0.08, y + 0.2], [d - 0.06, y + 0.2], [d - 0.07, y + 0.33], [d - 0.09, y + 0.33]], K, { mat: 'plastic' });
  fr.tube([[w, y + 0.07, d - 0.06], [w, y + 0.21, d - 0.07]], 0.01, 0x3a3d42, { seg: 4 });
  fr.rbox(w + 0.22, d - 0.08, w + 0.31, d + 0.06, y, y + 0.03, K, { block: false, r: 0.012, seg: 1, mat: 'plastic' });
  fr.ext('w', w + 0.225, w + 0.305, [[d - 0.06, y + 0.03], [d + 0.05, y + 0.03], [d + 0.03, y + 0.075], [d - 0.04, y + 0.06]], 0x34373c, { mat: 'plastic' });
}

// ---- 服を着たトルソー（回転体の胴＋腕＋頭） ----
function propMannequin(c, u, v, cloth) {
  if (!c.lathe(u, v, [[0, 0], [0.24, 0], [0.245, 0.012], [0.23, 0.03], [0.05, 0.04], [0, 0.042]], 0x2b2b2b, { block: true, seg: 18, mat: 'metal' })) return false;
  c.lathe(u, v, [[0.016, 0.04], [0.016, 0.84]], 0xd9dde2, { seg: 6, mat: 'chrome' });
  c.lathe(u, v, [[0.0, 0.8], [0.13, 0.82], [0.165, 0.9], [0.17, 0.98], [0.145, 1.09], [0.152, 1.2], [0.185, 1.32], [0.19, 1.38], [0.16, 1.44], [0.07, 1.47], [0, 1.475]], cloth, { seg: 16, sz: 0.64, mat: 'fabric' });
  c.lathe(u, v, [[0.045, 1.46], [0.04, 1.55], [0.046, 1.57]], 0xeeeeee, { seg: 8 });
  c.lathe(u, v, [[0, 1.555], [0.06, 1.575], [0.085, 1.63], [0.088, 1.69], [0.076, 1.75], [0.042, 1.785], [0, 1.795]], 0xf2f2f2, { seg: 12, sz: 0.88 });
  for (const s of [-1, 1]) c.tube([[u + s * 0.17, 1.37, v], [u + s * 0.21, 1.2, v + 0.01], [u + s * 0.215, 1.02, v + 0.04], [u + s * 0.2, 0.92, v + 0.05]], 0.034, cloth, { seg: 6, mat: 'fabric' });
  return true;
}

// ---- 吊るし服のラック（足・柱・パイプ） ----
function propRack(c, u0, v0, u1, v1, rh, tint) {
  if (!c.solid(u0, v0, u1, v1)) return false;
  const vm = (v0 + v1) / 2;
  for (const uu of [u0 + 0.03, u1 - 0.03]) {
    c.rbox(uu - 0.025, v0, uu + 0.025, v1, 0, 0.035, 0x3a3d42, { block: false, r: 0.012, seg: 1, mat: 'metal' });
    c.tube([[uu, 0.035, vm], [uu, rh, vm]], 0.014, 0xd5d9de, { seg: 6, mat: 'chrome' });
    for (const vv of [v0 + 0.02, v1 - 0.02]) c.lathe(uu, vv, [[0.02, 0], [0.02, 0.03], [0, 0.035]], 0x222222, { seg: 6 });
  }
  c.tube([[u0 + 0.03, rh, vm], [u1 - 0.03, rh, vm]], 0.013, 0xd5d9de, { seg: 6, mat: 'chrome' });
  c.prod(u0, vm - 0.2, u1, vm + 0.2, 0.25, rh - 0.02, 3, 'front', tint, { deco: false });
  c.prod(u0, vm - 0.2, u1, vm + 0.2, 0.25, rh - 0.02, 3, 'back', tint, { deco: false });
  return true;
}

// ---- ガラスケースの金属の枠 ----
function glassFrame(c, u0, v0, u1, v1, y0, y1) {
  const col = 0xd5d9de;
  for (const [u, v] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]]) c.tube([[u, y0, v], [u, y1, v]], 0.008, col, { seg: 4, mat: 'chrome' });
  c.tube([[u0, y1, v0], [u1, y1, v0], [u1, y1, v1], [u0, y1, v1], [u0, y1, v0]], 0.008, col, { seg: 4, mat: 'chrome' });
}
// ---- 布張りのベンチ（靴屋の試し履き用など） ----
function benchSeat(c, u0, v0, u1, v1, h, col) {
  if (!c.rbox(u0, v0, u1, v1, h - 0.13, h, col, { r: 0.07, bev: 0.035, seg: 2, mat: 'fabric' })) return false;
  for (const [lu, lv] of [[u0 + 0.08, v0 + 0.08], [u1 - 0.08, v0 + 0.08], [u0 + 0.08, v1 - 0.08], [u1 - 0.08, v1 - 0.08]]) c.lathe(lu, lv, [[0.016, 0], [0.022, h - 0.13]], 0x5a3e28, { seg: 6, mat: 'wood' });
  c.rbox(u0 + 0.05, v0 + 0.05, u1 - 0.05, v1 - 0.05, h - 0.16, h - 0.13, 0x5a3e28, { block: false, r: 0.03, seg: 1, mat: 'wood' });
  return true;
}
// ---- ベッド（木の枠・マットレス・掛け布団・まくら・ヘッドボード） ----
function propBed(c, u0, v0, u1, v1, wood, cover) {
  if (!c.solid(u0, v0, u1, v1)) return false;
  c.rbox(u0, v0, u1, v1, 0.08, 0.3, wood, { block: false, r: 0.02, bev: 0.01, seg: 1, mat: 'wood' });
  for (const [lu, lv] of [[u0 + 0.06, v0 + 0.06], [u1 - 0.06, v0 + 0.06], [u0 + 0.06, v1 - 0.06], [u1 - 0.06, v1 - 0.06]]) c.lathe(lu, lv, [[0.025, 0], [0.03, 0.08]], wood, { seg: 6, mat: 'wood' });
  c.rbox(u0 + 0.04, v0 + 0.04, u1 - 0.04, v1 - 0.12, 0.3, 0.52, 0xf7f5f0, { block: false, r: 0.07, bev: 0.04, seg: 2, mat: 'fabric' });
  c.rbox(u0 + 0.0, v0 - 0.01, u1 - 0.0, v1 - 0.75, 0.32, 0.565, cover, { block: false, r: 0.09, bev: 0.05, seg: 2, mat: 'fabric' });
  for (const s of [0, 1]) { const a = u0 + 0.12 + s * ((u1 - u0) / 2 - 0.04); c.rbox(a, v1 - 0.62, a + (u1 - u0) / 2 - 0.2, v1 - 0.2, 0.52, 0.64, 0xffffff, { block: false, r: 0.09, bev: 0.055, seg: 2, mat: 'fabric' }); }
  c.ext('u', u0 - 0.02, u1 + 0.02, [[v1 - 0.12, 0.08], [v1, 0.08], [v1, 1.12], [v1 - 0.03, 1.15], [v1 - 0.12, 1.12]], wood, { mat: 'wood' });
  return true;
}
// ---- マッサージチェア ----
function propMassage(c, u0, v0, u1, v1) {
  if (!c.solid(u0, v0, u1, v1)) return false;
  const fr = frameOf(c, (u0 + u1) / 2, v0, 1, 0, 0, 1);
  const hw = (u1 - u0) / 2, L = v1 - v0, K = 0x26272a, K2 = 0x3c3e42;
  fr.rbox(-hw + 0.05, 0.25, hw - 0.05, L - 0.15, 0, 0.32, K, { block: false, r: 0.06, seg: 2, mat: 'plastic' });
  fr.ext('w', -hw + 0.14, hw - 0.14, [[0.0, 0.12], [0.08, 0.06], [0.4, 0.38], [0.42, 0.5], [0.34, 0.52], [0.02, 0.24]], K2, { smooth: true, mat: 'fabric' });
  fr.ext('w', -hw + 0.14, hw - 0.14, [[0.4, 0.36], [1.0, 0.4], [1.05, 0.5], [0.42, 0.52]], K2, { smooth: true, mat: 'fabric' });
  fr.ext('w', -hw + 0.12, hw - 0.12, [[0.98, 0.42], [1.2, 0.4], [L - 0.05, 1.18], [L - 0.12, 1.25], [L - 0.25, 1.2], [1.02, 0.55]], K2, { smooth: true, mat: 'fabric' });
  for (const s of [-1, 1]) fr.ext('w', s > 0 ? hw - 0.15 : -hw, s > 0 ? hw : -hw + 0.15, [[0.4, 0.3], [1.3, 0.3], [1.3, 0.72], [1.15, 0.76], [0.55, 0.72], [0.4, 0.6]], K, { smooth: true, mat: 'plastic' });
  fr.rbox(hw - 0.12, 0.9, hw - 0.02, 1.05, 0.72, 0.76, 0x7fd0ff, { block: false, r: 0.01, seg: 1, mat: 'glow' });
  return true;
}
// ---- 映画館の座席の列（座面と背もたれの断面を押し出し＋ひじ掛け） ----
// x 方向に並ぶ席。back は背もたれの側（'+x' 固定の向きで使う）
function cinemaRow(c, x0, x1, za, zb, col, horizontal) {
  // horizontal=false: 列は z 方向に長い（席は +x を向く＝スクリーンは -x 側）
  const back = col, seatC = col, armC = 0x2a2426;
  if (!horizontal) {
    const fr = frameOf(c, x0, za, 0, 1, 1, 0);
    const L = zb - za, D = x1 - x0;
    fr.rbox(0, 0.1, L, D - 0.05, 0, 0.2, 0x1a1618, { block: false, r: 0.01, seg: 1 });
    fr.ext('w', 0.02, L - 0.02, [[0.0, 0.36], [0.03, 0.3], [D - 0.3, 0.3], [D - 0.3, 0.46], [0.05, 0.5], [0.01, 0.48]], seatC, { smooth: true, mat: 'fabric' });
    fr.ext('w', 0.02, L - 0.02, [[D - 0.34, 0.42], [D - 0.1, 0.42], [D - 0.02, 1.02], [D - 0.06, 1.08], [D - 0.14, 1.07], [D - 0.3, 0.6]], back, { smooth: true, mat: 'fabric' });
    const n = Math.max(1, Math.round(L / 0.56));
    for (let i = 0; i <= n; i++) {
      const w = (i / n) * L;
      fr.rbox(w - 0.03, 0.05, w + 0.03, D - 0.12, 0.2, 0.66, armC, { block: false, r: 0.02, bev: 0.01, seg: 1, mat: 'plastic', skip: 'b' });
      fr.lathe(w, 0.12, [[0.042, 0.62], [0.042, 0.665], [0.03, 0.665], [0.03, 0.64]], 0x1c1c1c, { seg: 6, mat: 'plastic' });
    }
    return;
  }
  const fr = frameOf(c, x0, za, 1, 0, 0, 1);
  const L = x1 - x0, D = zb - za;
  fr.rbox(0, 0.1, L, D - 0.05, 0, 0.2, 0x1a1618, { block: false, r: 0.01, seg: 1 });
  fr.ext('w', 0.02, L - 0.02, [[0.0, 0.36], [0.03, 0.3], [D - 0.3, 0.3], [D - 0.3, 0.46], [0.05, 0.5], [0.01, 0.48]], seatC, { smooth: true, mat: 'fabric' });
  fr.ext('w', 0.02, L - 0.02, [[D - 0.34, 0.42], [D - 0.1, 0.42], [D - 0.02, 1.02], [D - 0.06, 1.08], [D - 0.14, 1.07], [D - 0.3, 0.6]], back, { smooth: true, mat: 'fabric' });
  const n = Math.max(1, Math.round(L / 0.56));
  for (let i = 0; i <= n; i++) {
    const w = (i / n) * L;
    fr.rbox(w - 0.03, 0.05, w + 0.03, D - 0.12, 0.2, 0.66, armC, { block: false, r: 0.02, bev: 0.01, seg: 1, mat: 'plastic', skip: 'b' });
    fr.lathe(w, 0.12, [[0.042, 0.62], [0.042, 0.665], [0.03, 0.665], [0.03, 0.64]], 0x1c1c1c, { seg: 6, mat: 'plastic' });
  }
}

// ---- 家電（冷蔵庫・洗濯機） ----
function propFridge(c, u0, v0, u1, v1, h, col, faceBack) {
  if (!c.solid(u0, v0, u1, v1)) return false;
  const fr = frameOf(c, u0, faceBack ? v1 : v0, 1, 0, 0, faceBack ? -1 : 1);
  const W = u1 - u0, D = v1 - v0;
  fr.rbox(0.01, 0.05, W - 0.01, D, 0.04, h, col, { block: false, r: 0.035, bev: 0.012, seg: 2, mat: 'plastic' });
  fr.rbox(0.03, 0.06, W - 0.03, D - 0.04, 0, 0.04, 0x2a2a2a, { block: false, r: 0.01, seg: 1, skip: 'tb' });
  const cuts = [h * 0.62, h * 0.4, h * 0.22];
  for (const y of cuts) fr.box(0.015, 0.035, W - 0.015, 0.05, y - 0.004, y + 0.004, 0x55595f, { block: false, plain: true });
  fr.box(W * 0.5 - 0.003, 0.035, W * 0.5 + 0.003, 0.05, cuts[0], h - 0.02, 0x55595f, { block: false, plain: true });
  fr.rbox(0.01, 0.0, W - 0.01, 0.05, cuts[0] + 0.004, h - 0.01, hexMul(col, 1.04), { block: false, r: 0.02, bev: 0.008, seg: 2, mat: 'plastic', skip: 'b' });
  for (const s of [-1, 1]) fr.rbox(W * 0.5 + s * 0.04 - 0.012, -0.03, W * 0.5 + s * 0.04 + 0.012, 0.0, cuts[0] + 0.15, cuts[0] + 0.55, 0xc9ced4, { block: false, r: 0.008, seg: 1, mat: 'chrome' });
  for (const y of [cuts[1] + 0.06, cuts[2] + 0.06]) fr.rbox(0.12, -0.025, W - 0.12, 0.0, y, y + 0.025, 0xc9ced4, { block: false, r: 0.008, seg: 1, mat: 'chrome' });
  fr.box(0.08, -0.002, 0.17, 0.0, cuts[0] + 0.42, cuts[0] + 0.47, 0x7fd0ff, { block: false, mat: 'glow', plain: true });
  return true;
}
function propWasher(c, u0, v0, u1, v1, h, col, faceBack) {
  if (!c.solid(u0, v0, u1, v1)) return false;
  const fr = frameOf(c, u0, faceBack ? v1 : v0, 1, 0, 0, faceBack ? -1 : 1);
  const W = u1 - u0, D = v1 - v0;
  fr.rbox(0.01, 0.02, W - 0.01, D, 0.03, h, col, { block: false, r: 0.04, bev: 0.015, seg: 2, mat: 'plastic' });
  fr.rbox(0.03, -0.006, W - 0.03, 0.03, h - 0.13, h - 0.03, 0x3a3d42, { block: false, r: 0.01, seg: 1, mat: 'plastic' });
  fr.box(0.08, 0.0, 0.3, 0.02, h - 0.1, h - 0.06, 0x7fd0ff, { block: false, mat: 'glow', plain: true });
  const cw = W / 2, cy = h * 0.46, R = Math.min(W * 0.36, h * 0.3);
  // 丸い扉（リング＋ガラス）。d軸に沿った回転体の代わりに薄い輪を押し出しで作る
  const ring = [], glassP = [];
  for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU; ring.push([cw + Math.cos(a) * R, cy + Math.sin(a) * R]); glassP.push([cw + Math.cos(a) * R * 0.78, cy + Math.sin(a) * R * 0.78]); }
  fr.ext('d', -0.03, 0.02, ring, 0xd5d9de, { mat: 'chrome', smooth: true, smoothDeg: 30 });
  fr.ext('d', -0.035, -0.03, glassP, 0x2a3540, { mat: 'glassDark' });
  return true;
}

// =========================================================
// 厨房（キッチン）
//   line = { fr, dA:機器の正面（人が立つ側）, dB:壁側, k:+1/-1 }
//   各機器は「正面から t の距離」で形を書くので、どの向きにも置ける
// =========================================================
const SS = 0xcfd4da, SS2 = 0xb7bdc5, SSD = 0x8e959e, KBLK = 0x2a2c30;
const KFOOT = [[0.021, 0.0], [0.013, 0.032], [0.013, 0.13]];
const KW = { fridge: 0.9, drawers: 0.8, prep: 1.2, sink: 1.1, fryer: 0.85, griddle: 1.0, range: 0.9, wok: 1.0, boiler: 1.0, takoyaki: 1.0, crepe: 1.0, rice: 0.9, drink: 1.2, espresso: 1.1, dish: 0.65, reach: 0.75, warmer: 1.0, steam: 0.9 };
const KHOT = new Set(['fryer', 'griddle', 'range', 'wok', 'boiler', 'takoyaki', 'steam']);
const KITCHEN_PLAN = {
  burger:   { back: ['reach', 'fryer', 'fryer', 'griddle', 'griddle', 'prep', 'sink'], front: ['warmer', 'drawers', 'pos'], island: true },
  fry:      { back: ['reach', 'fryer', 'fryer', 'fryer', 'prep', 'sink'], front: ['warmer', 'pos', 'drawers'], island: true },
  noodle:   { back: ['reach', 'boiler', 'boiler', 'range', 'prep', 'sink'], front: ['drawers', 'pos', 'fridge'], island: true },
  takoyaki: { back: ['reach', 'prep', 'sink', 'fridge', 'drawers'], front: ['takoyaki', 'takoyaki', 'pos'], island: true },
  griddle:  { back: ['reach', 'griddle', 'griddle', 'range', 'prep', 'sink'], front: ['warmer', 'pos', 'fridge'], island: true },
  curry:    { back: ['reach', 'range', 'range', 'rice', 'prep', 'sink'], front: ['warmer', 'pos', 'drawers'], island: true },
  sushi:    { back: ['reach', 'sink', 'prep', 'rice', 'fridge'], front: ['fridge', 'pos', 'drawers'], island: true },
  drink:    { back: ['reach', 'sink', 'fridge', 'drink'], front: ['drink', 'pos', 'fridge'], island: false },
  crepe:    { back: ['reach', 'fridge', 'sink', 'prep'], front: ['crepe', 'pos', 'fridge'], island: false },
  wok:      { back: ['reach', 'wok', 'wok', 'range', 'prep', 'sink'], front: ['warmer', 'pos', 'fridge'], island: true },
  pots:     { back: ['reach', 'range', 'steam', 'rice', 'prep', 'sink'], front: ['warmer', 'pos', 'drawers'], island: true },
  general:  { back: ['reach', 'range', 'griddle', 'fryer', 'prep', 'sink'], front: ['warmer', 'pos', 'fridge'], island: true },
  cafe:     { back: ['espresso', 'sink', 'dish', 'fridge', 'drawers'], front: [], island: false },
  sweets:   { back: ['fridge', 'prep', 'sink', 'drink', 'fridge'], front: [], island: false },
};
function kitchenKind(name) {
  const has = (...ws) => ws.some((w) => name.includes(w));
  if (has('バーガー', 'マクド', 'ロッテ', 'モズ')) return 'burger';
  if (has('たこ焼', '銀だ')) return 'takoyaki';
  if (has('タピオカ', 'ジュース', '茶房', 'ドリンク')) return 'drink';
  if (has('クレープ')) return 'crepe';
  if (has('ケンタ', 'チキン', 'とんかつ', '天丼', 'てんぺい', 'でんや')) return 'fry';
  if (has('うどん', '製麺', '麺', 'ラーメン', 'ちゃんぽん', 'リンガー', 'フォー', 'パスタ')) return 'noodle';
  if (has('ステーキ', 'ステーク', 'ペッパー', '鉄板', 'オム', 'ポム')) return 'griddle';
  if (has('カレー', 'CoCo')) return 'curry';
  if (has('寿司', 'スシ', '海鮮')) return 'sushi';
  if (has('玉将', '中華')) return 'wok';
  if (has('ビビンバ', '韓国', '松家', 'すぎ家', '吉野', '定食', '大戸', 'しゃぶ', 'さくら')) return 'pots';
  return 'general';
}
function kLine(fr, dA, dB) { return { fr, dA, dB, k: dB >= dA ? 1 : -1, dep: Math.abs(dB - dA) }; }
const kD = (L, t) => L.dA + L.k * t;
// 足つきの台（中は扉か引き出し）。o.top=天板の高さ o.worktop=false で天板なし
function kBase(L, a, b, o) {
  o = o || {};
  const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
  const top = o.top === undefined ? 0.88 : o.top;
  fr.solid(a, D(0), b, D(dep), { force: true });
  const bodyC = o.body || L.body || SS, bodyM = L.body ? 'lam' : 'steel';
  fr.rbox(a + 0.008, D(0.025), b - 0.008, D(dep), 0.13, top - 0.04, bodyC, { block: false, r: 0.012, seg: 1, mat: bodyM, skip: 'b' });
  for (const w of [a + 0.07, b - 0.07]) fr.lathe(w, D(0.09), KFOOT, SSD, { seg: 5, mat: 'steel' });
  if (o.worktop !== false) {
    fr.rbox(a, D(-0.015), b, D(dep), top - 0.04, top, L.topCol || SS, { block: false, r: 0.012, bev: 0.006, seg: 1, mat: L.topMat || 'metal' });
    if (L.wall) fr.box(a, D(dep - 0.015), b, D(dep), top, top + 0.16, L.topCol || SS, { block: false, mat: L.topMat || 'metal', plain: true });
  }
  const nd = o.doors === undefined ? Math.max(1, Math.round((b - a) / 0.62)) : o.doors;
  const dw = (b - a) / Math.max(1, nd);
  for (let i = 0; i < nd; i++) {
    const w0 = a + i * dw;
    if (i > 0) fr.box(w0 - 0.004, D(0.014), w0 + 0.004, D(0.026), 0.15, top - 0.06, 0x5d636b, { block: false, plain: true });
    if (o.handle === false) continue;
    if (o.drawers) {
      for (const y of [top - 0.13, 0.52, 0.3]) {
        fr.box(w0 + 0.02, D(0.014), w0 + dw - 0.02, D(0.026), y - 0.1, y - 0.094, 0x5d636b, { block: false, plain: true });
        fr.tube([[w0 + 0.12, y, D(0.025)], [w0 + 0.12, y, D(-0.012)], [w0 + dw - 0.12, y, D(-0.012)], [w0 + dw - 0.12, y, D(0.025)]], 0.008, SS2, { seg: 4, mat: 'chrome' });
      }
    } else {
      const hw = i % 2 === 0 ? w0 + dw - 0.07 : w0 + 0.07;
      fr.tube([[hw, 0.38, D(0.025)], [hw, 0.38, D(-0.014)], [hw, top - 0.15, D(-0.014)], [hw, top - 0.15, D(0.025)]], 0.009, SS2, { seg: 4, mat: 'chrome' });
    }
  }
}
// 上に物を並べる（容器・ボウル・まな板など）
function kTopItems(L, a, b, y, R, kind) {
  const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
  const n = Math.max(1, Math.floor((b - a) / 0.4));
  for (let i = 0; i < n; i++) {
    const w = a + (i + 0.5) * ((b - a) / n), r = R.r();
    if (r < 0.3) {
      fr.rbox(w - 0.2, D(0.12), w + 0.2, D(0.42), y, y + 0.02, R.pick([0xf4f4f0, 0x4f9a5c, 0xe8e2c8]), { block: false, r: 0.015, seg: 1, mat: 'plastic' });
    } else if (r < 0.62) {
      fr.rbox(w - 0.13, D(dep - 0.36), w + 0.13, D(dep - 0.08), y, y + 0.1, 0xf3f5f6, { block: false, r: 0.02, seg: 1, mat: 'plastic', top: R.pick([0xd9532c, 0xf0c64a, 0x6aa84f, 0xf6f1e4, 0x8a4b2a]) });
    } else if (r < 0.85) {
      fr.lathe(w, D(dep - 0.22), [[0.0, y], [0.08, y], [0.14, y + 0.075], [0.125, y + 0.075], [0, y + 0.012]], SS, { seg: 10, mat: 'steel' });
      fr.lathe(w, D(dep - 0.22), [[0.0, y + 0.075], [0.08, y + 0.075], [0.14, y + 0.15], [0.125, y + 0.15], [0, y + 0.087]], SS, { seg: 10, mat: 'steel' });
    } else {
      for (let k = 0; k < 3; k++) fr.lathe(w - 0.1 + k * 0.1, D(dep - 0.15), [[0, y], [0.04, y], [0.045, y + 0.18], [0.03, y + 0.2], [0.012, y + 0.24], [0, y + 0.245]], R.pick([0xb2321d, 0xf2efe6, 0x2b2b2b, 0xc88f2a]), { seg: 8, mat: 'plastic' });
    }
  }
}

const KMOD = {
  fridge(L, a, b) {
    kBase(L, a, b, {});
    L.fr.box(a + 0.06, kD(L, 0.0), a + 0.2, kD(L, 0.012), 0.76, 0.8, 0x38c8ff, { block: false, mat: 'glow', plain: true });
  },
  drawers(L, a, b) { kBase(L, a, b, { drawers: true }); },
  dish(L, a, b) {
    kBase(L, a, b, { doors: 1, handle: false });
    const { fr } = L;
    fr.tube([[a + 0.1, 0.78, kD(L, 0.025)], [a + 0.1, 0.78, kD(L, -0.02)], [b - 0.1, 0.78, kD(L, -0.02)], [b - 0.1, 0.78, kD(L, 0.025)]], 0.011, SS2, { seg: 4, mat: 'chrome' });
    fr.box(a + 0.1, kD(L, 0.0), a + 0.3, kD(L, 0.012), 0.66, 0.7, 0x44e07a, { block: false, mat: 'glow', plain: true });
  },
  prep(L, a, b, R) {
    const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
    fr.solid(a, D(0), b, D(dep), { force: true });
    for (const w of [a + 0.04, b - 0.04]) for (const t of [0.05, dep - 0.04]) fr.tube([[w, 0.0, D(t)], [w, 0.85, D(t)]], 0.019, SS, { seg: 6, mat: 'steel' });
    fr.rbox(a + 0.02, D(0.03), b - 0.02, D(dep - 0.02), 0.18, 0.205, SS, { block: false, r: 0.01, seg: 1, mat: 'steel' });
    fr.rbox(a, D(-0.01), b, D(dep), 0.85, 0.89, SS, { block: false, r: 0.012, bev: 0.006, seg: 1, mat: 'steel' });
    if (L.wall) fr.box(a, D(dep - 0.015), b, D(dep), 0.89, 1.05, SS, { block: false, mat: 'steel', plain: true });
    kTopItems(L, a, b, 0.89, R);
    const n = Math.max(1, Math.floor((b - a) / 0.45));
    for (let i = 0; i < n; i++) {
      const w = a + 0.08 + i * ((b - a - 0.16) / n);
      if (R.chance(0.5)) fr.rbox(w, D(0.1), w + 0.34, D(dep - 0.1), 0.205, 0.38, R.pick([0xf4f4f0, 0x2f6fb0, 0xe8e0cc]), { block: false, r: 0.02, seg: 1, mat: 'plastic' });
      else for (let k = 0; k < 4; k++) fr.rbox(w + 0.02, D(0.12), w + 0.32, D(dep - 0.12), 0.205 + k * 0.035, 0.235 + k * 0.035, SS, { block: false, r: 0.01, seg: 1, mat: 'steel' });
    }
  },
  sink(L, a, b) {
    const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
    kBase(L, a, b, { worktop: false });
    const nb = b - a > 1.0 ? 2 : 1, bw = (b - a - 0.12) / nb;
    fr.rbox(a, D(-0.015), b, D(0.08), 0.84, 0.89, SS, { block: false, r: 0.01, seg: 1, mat: 'steel' });
    fr.rbox(a, D(dep - 0.18), b, D(dep), 0.84, 0.89, SS, { block: false, r: 0.01, seg: 1, mat: 'steel' });
    for (let i = 0; i <= nb; i++) { const w = a + 0.06 + i * bw; fr.box(w - (i === 0 || i === nb ? 0.06 : 0.025), D(0.08), w + (i === 0 || i === nb ? 0.0 : 0.025), D(dep - 0.18), 0.66, 0.89, SS, { block: false, mat: 'steel', plain: true }); }
    for (let i = 0; i < nb; i++) {
      const w0 = a + 0.06 + i * bw + 0.025, w1 = a + 0.06 + (i + 1) * bw - 0.025;
      fr.box(w0, D(0.08), w1, D(dep - 0.18), 0.66, 0.67, 0x9ea6ae, { block: false, mat: 'steel', plain: true });
      fr.box(w0, D(0.08), w1, D(0.09), 0.67, 0.84, SS2, { block: false, mat: 'steel', plain: true });
      fr.box(w0, D(dep - 0.19), w1, D(dep - 0.18), 0.67, 0.84, SS2, { block: false, mat: 'steel', plain: true });
      const fw = (w0 + w1) / 2;
      fr.lathe(fw, D(dep - 0.09), [[0.025, 0.89], [0.025, 0.93], [0.016, 0.95], [0.016, 1.0]], SS, { seg: 8, mat: 'chrome' });
      fr.tube([[fw, 1.0, D(dep - 0.09)], [fw, 1.24, D(dep - 0.09)], [fw, 1.26, D(dep - 0.25)], [fw, 1.1, D(dep - 0.33)]], 0.011, 0xdfe3e8, { seg: 6, round: 0.07, mat: 'chrome' });
      for (const s of [-1, 1]) fr.tube([[fw + s * 0.07, 0.93, D(dep - 0.09)], [fw + s * 0.07, 0.93, D(dep - 0.03)]], 0.012, 0xdfe3e8, { seg: 4, mat: 'chrome' });
    }
    if (L.wall) fr.box(a, D(dep - 0.015), b, D(dep), 0.89, 1.15, SS, { block: false, mat: 'steel', plain: true });
  },
  reach(L, a, b) {
    const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
    fr.solid(a, D(0), b, D(dep), { force: true });
    fr.rbox(a + 0.01, D(0.03), b - 0.01, D(dep), 0.13, 2.0, SS, { block: false, r: 0.015, seg: 1, mat: 'steel', skip: 'b' });
    for (const w of [a + 0.07, b - 0.07]) fr.lathe(w, D(0.09), KFOOT, SSD, { seg: 5, mat: 'steel' });
    const nd = b - a > 0.7 ? 2 : 1, dw = (b - a - 0.04) / nd;
    for (let i = 0; i < nd; i++) {
      const w0 = a + 0.02 + i * dw;
      fr.rbox(w0 + 0.006, D(0.0), w0 + dw - 0.006, D(0.035), 0.2, 1.72, SS, { block: false, r: 0.012, bev: 0.005, seg: 1, mat: 'steel' });
      const hw = nd === 2 ? (i === 0 ? w0 + dw - 0.06 : w0 + 0.06) : w0 + dw - 0.06;
      fr.tube([[hw, 0.7, D(0.0)], [hw, 0.7, D(-0.035)], [hw, 1.45, D(-0.035)], [hw, 1.45, D(0.0)]], 0.011, SS2, { seg: 4, mat: 'chrome' });
    }
    fr.box(a + 0.03, D(-0.002), b - 0.03, D(0.03), 1.74, 1.96, 0x2b2f35, { block: false, plain: true });
    for (let k = 0; k < 6; k++) fr.box(a + 0.06, D(-0.006), b - 0.06, D(0.0), 1.77 + k * 0.03, 1.785 + k * 0.03, 0x15171a, { block: false, plain: true });
    fr.box(a + 0.08, D(-0.008), a + 0.24, D(0.0), 1.83, 1.88, 0x38c8ff, { block: false, mat: 'glow', plain: true });
  },
  fryer(L, a, b) {
    const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
    fr.solid(a, D(0), b, D(dep), { force: true });
    fr.rbox(a + 0.008, D(0.025), b - 0.008, D(dep), 0.13, 0.81, SS, { block: false, r: 0.012, seg: 1, mat: 'steel', skip: 'b' });
    for (const w of [a + 0.07, b - 0.07]) fr.lathe(w, D(0.09), KFOOT, SSD, { seg: 5, mat: 'steel' });
    const n = Math.max(1, Math.floor((b - a) / 0.4)), vw = (b - a) / n;
    const t0 = 0.1, t1 = dep - 0.2;
    for (let i = 0; i < n; i++) {
      const c0 = a + i * vw, c1 = c0 + vw, w0 = c0 + 0.05, w1 = c1 - 0.05;
      fr.box(w0, D(t0), w1, D(t1), 0.79, 0.8, 0x7a5414, { block: false, mat: 'plastic', plain: true });
      fr.box(c0, D(-0.01), c1, D(t0), 0.79, 0.9, SS, { block: false, mat: 'steel', plain: true });
      fr.box(c0, D(t1), c1, D(dep), 0.79, 0.9, SS, { block: false, mat: 'steel', plain: true });
      fr.box(c0, D(t0), w0, D(t1), 0.79, 0.9, SS, { block: false, mat: 'steel', plain: true });
      fr.box(w1, D(t0), c1, D(t1), 0.79, 0.9, SS, { block: false, mat: 'steel', plain: true });
      const bw0 = w0 + 0.03, bw1 = w1 - 0.03, bt0 = t0 + 0.04, bt1 = t1 - 0.04, yb = 0.93;
      fr.tube([[bw0, yb, D(bt0)], [bw1, yb, D(bt0)], [bw1, yb, D(bt1)], [bw0, yb, D(bt1)], [bw0, yb, D(bt0)]], 0.006, 0x8c8f93, { seg: 4, round: 0.02 });
      fr.box(bw0, D(bt0), bw1, D(bt1), 0.83, 0.835, 0x5c5f63, { block: false, plain: true });
      for (const w of [bw0, bw1]) fr.tube([[w, 0.83, D(bt0)], [w, yb, D(bt0)]], 0.005, 0x8c8f93, { seg: 3 });
      const hm = (bw0 + bw1) / 2;
      fr.tube([[hm, yb, D(bt0)], [hm, 1.0, D(0.0)], [hm, 1.03, D(-0.16)]], 0.009, 0x8c8f93, { seg: 4 });
      fr.tube([[hm, 1.035, D(-0.12)], [hm, 1.05, D(-0.22)]], 0.016, 0x1a1a1a, { seg: 6, mat: 'plastic' });
    }
    fr.rbox(a + 0.04, D(dep - 0.13), b - 0.04, D(dep - 0.02), 0.9, 1.15, SSD, { block: false, r: 0.01, seg: 1, mat: 'steel' });
    fr.box(a + 0.03, D(0.012), b - 0.03, D(0.026), 0.66, 0.78, 0x2b2f35, { block: false, plain: true });
    for (let w = a + 0.1; w < b - 0.08; w += 0.14) fr.rbox(w, D(-0.01), w + 0.035, D(0.012), 0.7, 0.735, 0x111111, { block: false, r: 0.01, seg: 1, mat: 'plastic' });
  },
  griddle(L, a, b, R) {
    const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
    fr.solid(a, D(0), b, D(dep), { force: true });
    fr.rbox(a + 0.008, D(0.03), b - 0.008, D(dep), 0.13, 0.8, SS, { block: false, r: 0.012, seg: 1, mat: 'steel', skip: 'b' });
    for (const w of [a + 0.07, b - 0.07]) fr.lathe(w, D(0.09), KFOOT, SSD, { seg: 5, mat: 'steel' });
    fr.rbox(a, D(0.06), b, D(dep), 0.8, 0.885, 0x2f3236, { block: false, r: 0.01, seg: 1, mat: 'steel', top: 0x45484d });
    fr.rbox(a + 0.02, D(-0.01), b - 0.02, D(0.07), 0.82, 0.87, SS, { block: false, r: 0.015, seg: 1, mat: 'steel' });
    fr.box(a, D(dep - 0.02), b, D(dep), 0.885, 1.12, SS, { block: false, mat: 'steel', plain: true });
    for (const w of [a, b - 0.012]) fr.box(w, D(0.3), w + 0.012, D(dep), 0.885, 1.04, SS, { block: false, mat: 'steel', plain: true });
    for (let w = a + 0.1; w < b - 0.08; w += 0.2) fr.rbox(w, D(0.005), w + 0.04, D(0.03), 0.68, 0.72, 0x111111, { block: false, r: 0.012, seg: 1, mat: 'plastic' });
    const n = Math.floor((b - a - 0.2) / 0.16);
    for (let i = 0; i < n; i++) if (R.chance(0.6)) fr.lathe(a + 0.18 + i * 0.16, D(0.2 + R.f(0, 0.25)), [[0, 0.885], [0.05, 0.885], [0.052, 0.9], [0.045, 0.905], [0, 0.906]], R.pick([0x6b3a1e, 0x5a2f18, 0x7a4524]), { seg: 10 });
    fr.tube([[b - 0.25, 0.9, D(0.25)], [b - 0.1, 0.9, D(0.35)]], 0.01, SS, { seg: 4 });
    fr.rbox(b - 0.1, D(0.33), b - 0.02, D(0.42), 0.888, 0.892, SS, { block: false, r: 0.005, seg: 1, mat: 'steel' });
  },
  range(L, a, b, R) {
    const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
    fr.solid(a, D(0), b, D(dep), { force: true });
    fr.rbox(a + 0.008, D(0.03), b - 0.008, D(dep), 0.13, 0.86, SS, { block: false, r: 0.012, seg: 1, mat: 'steel', skip: 'b' });
    for (const w of [a + 0.07, b - 0.07]) fr.lathe(w, D(0.09), KFOOT, SSD, { seg: 5, mat: 'steel' });
    fr.rbox(a + 0.06, D(0.0), b - 0.06, D(0.035), 0.2, 0.68, SS, { block: false, r: 0.012, bev: 0.005, seg: 1, mat: 'steel' });
    fr.box(a + 0.15, D(-0.004), b - 0.15, D(0.0), 0.32, 0.56, 0x1c2228, { block: false, mat: 'glassDark', plain: true });
    fr.tube([[a + 0.12, 0.62, D(0.0)], [a + 0.12, 0.62, D(-0.04)], [b - 0.12, 0.62, D(-0.04)], [b - 0.12, 0.62, D(0.0)]], 0.01, SS2, { seg: 4, mat: 'chrome' });
    fr.box(a + 0.02, D(0.0), b - 0.02, D(0.03), 0.72, 0.86, 0x34383e, { block: false, plain: true });
    const nk = Math.max(2, Math.floor((b - a) / 0.2));
    for (let i = 0; i < nk; i++) fr.rbox(a + 0.08 + i * ((b - a - 0.16) / nk), D(-0.025), a + 0.12 + i * ((b - a - 0.16) / nk), D(0.0), 0.77, 0.81, 0x111111, { block: false, r: 0.012, seg: 1, mat: 'plastic' });
    fr.box(a, D(0.03), b, D(dep), 0.86, 0.875, 0x26282c, { block: false, mat: 'steel', plain: true });
    const nc = Math.max(1, Math.round((b - a) / 0.45));
    const cw = (b - a) / nc;
    let k = 0;
    for (let i = 0; i < nc; i++) for (const t of [0.24, dep - 0.22]) {
      const w = a + (i + 0.5) * cw, d = D(t);
      fr.lathe(w, d, [[0.05, 0.875], [0.085, 0.875], [0.085, 0.89], [0.05, 0.89]], 0x1a1b1d, { seg: 10, flat: true, mat: 'steel' });
      fr.box(w - 0.15, d - 0.012, w + 0.15, d + 0.012, 0.89, 0.905, 0x141414, { block: false, plain: true });
      fr.box(w - 0.012, d - 0.15, w + 0.012, d + 0.15, 0.89, 0.905, 0x141414, { block: false, plain: true });
      const r = R.r(), sy = 1.12 + (k % 4) * 0.002;   // となりの鍋と中身の高さをそろえない（重なり防止）
      if (r < 0.4) {
        fr.lathe(w, d, [[0, 0.905], [0.16, 0.905], [0.165, 0.915], [0.165, 1.2], [0.172, 1.205], [0.158, 1.205], [0.158, sy], [0.158, sy], [0, sy]], SS, { seg: 16, mat: 'steel', cols: [SS, SS, SS, SS, SS, SS, SS, R.pick([0xb5651d, 0xd9c08a, 0x6b3a1e, 0xe8dcc0]), R.pick([0xb5651d, 0xd9c08a, 0x6b3a1e, 0xe8dcc0])] });
        for (const s of [-1, 1]) fr.tube([[w + s * 0.165, 1.15, d], [w + s * 0.21, 1.15, d]], 0.012, SS, { seg: 4 });
      } else if (r < 0.75) {
        fr.lathe(w, d, [[0, 0.905], [0.12, 0.905], [0.125, 0.915], [0.125, 1.0], [0.118, 1.0], [0.118, 0.97], [0.118, 0.97], [0, 0.97]], SS, { seg: 14, mat: 'steel', cols: [SS, SS, SS, SS, SS, SS, 0xc98a3a, 0xc98a3a] });
        fr.tube([[w, 0.98, kD(L, t - 0.12)], [w, 1.0, kD(L, t - 0.38)]], 0.012, 0x1a1a1a, { seg: 5, mat: 'plastic' });
      }
      k++;
    }
  },
  steam(L, a, b, R) {
    KMOD.range(L, a, b, R);
  },
  wok(L, a, b) {
    const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
    fr.solid(a, D(0), b, D(dep), { force: true });
    fr.rbox(a + 0.008, D(0.03), b - 0.008, D(dep), 0.13, 0.82, SS, { block: false, r: 0.012, seg: 1, mat: 'steel', skip: 'b' });
    for (const w of [a + 0.07, b - 0.07]) fr.lathe(w, D(0.09), KFOOT, SSD, { seg: 5, mat: 'steel' });
    fr.box(a, D(-0.01), b, D(dep), 0.82, 0.86, SS, { block: false, mat: 'steel', plain: true });
    fr.box(a, D(dep - 0.02), b, D(dep), 0.86, 1.1, SS, { block: false, mat: 'steel', plain: true });
    const n = Math.max(1, Math.round((b - a) / 0.5)), cw = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const w = a + (i + 0.5) * cw, d = D(0.34);
      fr.lathe(w, d, [[0.2, 0.86], [0.2, 0.865], [0.16, 0.865], [0.16, 0.86]], 0x111111, { seg: 14, flat: true, mat: 'steel' });
      fr.lathe(w, d, [[0, 0.88], [0.11, 0.9], [0.19, 0.95], [0.235, 1.02], [0.24, 1.03], [0.232, 1.03], [0.185, 0.958], [0.105, 0.91], [0, 0.89]], 0x2b2d30, { seg: 16, mat: 'steel' });
      fr.tube([[w, 1.0, kD(L, 0.34 - 0.23)], [w, 1.05, kD(L, 0.34 - 0.45)]], 0.014, 0x2b2d30, { seg: 5 });
      fr.tube([[w, 1.05, kD(L, 0.34 - 0.45)], [w, 1.07, kD(L, 0.34 - 0.6)]], 0.018, 0x5b3a22, { seg: 6, mat: 'wood' });
    }
    fr.tube([[a + 0.05, 1.1, D(dep - 0.06)], [b - 0.05, 1.1, D(dep - 0.06)]], 0.014, 0xdfe3e8, { seg: 5, mat: 'chrome' });
  },
  boiler(L, a, b, R) {
    const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
    fr.solid(a, D(0), b, D(dep), { force: true });
    fr.rbox(a + 0.008, D(0.03), b - 0.008, D(dep), 0.13, 0.8, SS, { block: false, r: 0.012, seg: 1, mat: 'steel', skip: 'b' });
    for (const w of [a + 0.07, b - 0.07]) fr.lathe(w, D(0.09), KFOOT, SSD, { seg: 5, mat: 'steel' });
    const t0 = 0.08, t1 = dep - 0.12;
    fr.box(a + 0.06, D(t0), b - 0.06, D(t1), 0.8, 0.81, 0x8fb0bb, { block: false, mat: 'plastic', plain: true });
    fr.box(a, D(-0.01), b, D(t0), 0.78, 0.9, SS, { block: false, mat: 'steel', plain: true });
    fr.box(a, D(t1), b, D(dep), 0.78, 0.9, SS, { block: false, mat: 'steel', plain: true });
    fr.box(a, D(t0), a + 0.06, D(t1), 0.78, 0.9, SS, { block: false, mat: 'steel', plain: true });
    fr.box(b - 0.06, D(t0), b, D(t1), 0.78, 0.9, SS, { block: false, mat: 'steel', plain: true });
    const cols = Math.max(2, Math.floor((b - a - 0.12) / 0.19)), rows = 2;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const w = a + 0.06 + (i + 0.5) * ((b - a - 0.12) / cols), t = t0 + (j + 0.5) * ((t1 - t0) / rows);
      fr.lathe(w, D(t), [[0.0, 0.72], [0.055, 0.76], [0.068, 0.9], [0.072, 0.91]], 0x9aa0a6, { seg: 10, mat: 'steel' });
      fr.tube([[w, 0.91, kD(L, t - 0.07)], [w, 1.02, kD(L, t - 0.16)], [w, 1.1, kD(L, t - 0.2)]], 0.008, 0x9aa0a6, { seg: 4 });
      fr.tube([[w, 1.1, kD(L, t - 0.2)], [w, 1.2, kD(L, t - 0.24)]], 0.013, 0x5b3a22, { seg: 5, mat: 'wood' });
    }
    fr.box(a + 0.03, D(0.012), b - 0.03, D(0.03), 0.62, 0.74, 0x2b2f35, { block: false, plain: true });
    fr.box(a + 0.08, D(0.0), a + 0.22, D(0.012), 0.66, 0.7, 0xff6a3a, { block: false, mat: 'glow', plain: true });
  },
  takoyaki(L, a, b, R) {
    const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
    fr.solid(a, D(0), b, D(dep), { force: true });
    fr.rbox(a + 0.008, D(0.03), b - 0.008, D(dep), 0.13, 0.8, SS, { block: false, r: 0.012, seg: 1, mat: 'steel', skip: 'b' });
    fr.rbox(a, D(-0.01), b, D(dep), 0.8, 0.86, SS, { block: false, r: 0.01, seg: 1, mat: 'steel' });
    const np = Math.max(1, Math.floor((b - a) / 0.36)), pw = (b - a) / np;
    for (let p = 0; p < np; p++) {
      const w0 = a + p * pw + 0.03;
      fr.rbox(w0, D(0.12), w0 + pw - 0.06, D(0.12 + pw - 0.06), 0.86, 0.9, 0x1d1e20, { block: false, r: 0.01, seg: 1, mat: 'steel' });
      const g = 4, cell = (pw - 0.1) / g;
      for (let i = 0; i < g; i++) for (let j = 0; j < g; j++) {
        const w = w0 + 0.02 + (i + 0.5) * cell, d = D(0.14 + (j + 0.5) * cell);
        fr.lathe(w, d, [[0, 0.895], [cell * 0.38, 0.9], [cell * 0.44, 0.915], [cell * 0.36, 0.935], [0, 0.94]], R.pick([0xb8782f, 0xa8692a, 0xc58a3c, 0x8e5522]), { seg: 6 });
      }
    }
    fr.box(a, D(dep - 0.02), b, D(dep), 0.86, 1.2, 0xeaeaea, { block: false, mat: 'glass', plain: true });
    fr.tube([[b - 0.15, 0.95, D(0.06)], [b - 0.05, 0.92, D(0.3)]], 0.006, 0x4a3a2a, { seg: 3, mat: 'wood' });
  },
  crepe(L, a, b) {
    const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
    kBase(L, a, b, {});
    const n = Math.max(1, Math.floor((b - a) / 0.5)), cw = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const w = a + (i + 0.5) * cw, d = D(dep * 0.48);
      fr.rbox(w - 0.22, kD(L, dep * 0.48 - 0.22), w + 0.22, kD(L, dep * 0.48 + 0.22), 0.88, 0.96, SS, { block: false, r: 0.04, seg: 2, mat: 'steel' });
      fr.lathe(w, d, [[0, 0.96], [0.19, 0.96], [0.195, 0.97], [0.185, 0.975], [0, 0.975]], 0x232426, { seg: 18, mat: 'steel' });
      if (i === 0) fr.lathe(w, d, [[0, 0.976], [0.17, 0.976], [0.17, 0.979], [0, 0.98]], 0xf3d48c, { seg: 18 });
    }
    fr.tube([[a + 0.1, 0.89, D(0.1)], [a + 0.1, 0.89, D(0.25)]], 0.005, 0x6b4a2a, { seg: 3, mat: 'wood' });
  },
  rice(L, a, b, R) {
    KMOD.prep(L, a, b, R);
    const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
    for (let i = 0; i < 2; i++) {
      const w = a + (i + 0.5) * ((b - a) / 2), d = D(dep * 0.55);
      fr.lathe(w, d, [[0, 0.89], [0.17, 0.89], [0.19, 0.93], [0.19, 1.1], [0.185, 1.12], [0.175, 1.125], [0.15, 1.17], [0.05, 1.19], [0, 1.19]], 0xf2f2ee, { seg: 16, mat: 'plastic', cols: [0x333333, 0x333333, 0xf2f2ee, 0xf2f2ee, 0xf2f2ee, 0x9aa0a6, 0xf2f2ee, 0xf2f2ee, 0xf2f2ee] });
      fr.box(w - 0.06, kD(L, dep * 0.55 - 0.19), w + 0.06, kD(L, dep * 0.55 - 0.185), 1.0, 1.05, 0xff8a3a, { block: false, mat: 'glow', plain: true });
    }
  },
  drink(L, a, b, R) {
    kBase(L, a, b, {});
    const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
    const n = Math.max(2, Math.floor((b - a) / 0.3));
    for (let i = 0; i < n; i++) {
      const w = a + (i + 0.5) * ((b - a) / n);
      if (i % 3 === 0) {
        fr.lathe(w, D(dep * 0.6), [[0, 0.88], [0.13, 0.88], [0.13, 1.3], [0.12, 1.33], [0.04, 1.36], [0, 1.36]], SS, { seg: 14, mat: 'steel' });
        fr.rbox(w - 0.03, kD(L, dep * 0.6 - 0.18), w + 0.03, kD(L, dep * 0.6 - 0.12), 0.98, 1.04, 0x222222, { block: false, r: 0.01, seg: 1, mat: 'plastic' });
      } else if (i % 3 === 1) {
        fr.rbox(w - 0.09, D(dep * 0.5 - 0.09), w + 0.09, D(dep * 0.5 + 0.09), 0.88, 1.05, 0x2b2b2b, { block: false, r: 0.03, seg: 2, mat: 'plastic' });
        fr.lathe(w, D(dep * 0.5), [[0.05, 1.05], [0.075, 1.12], [0.085, 1.32], [0.088, 1.33], [0.0, 1.335]], 0xe8f0f4, { seg: 12, mat: 'glass' });
        fr.lathe(w, D(dep * 0.5), [[0, 1.33], [0.09, 1.33], [0.09, 1.36], [0, 1.36]], 0x2b2b2b, { seg: 12, mat: 'plastic' });
      } else {
        for (let k = 0; k < 2; k++) fr.lathe(w - 0.06 + k * 0.12, D(dep * 0.4), [[0.035, 0.88], [0.045, 1.2], [0.0, 1.2]], 0xf6f6f6, { seg: 10, mat: 'plastic' });
      }
    }
  },
  espresso(L, a, b, R) {
    kBase(L, a, b, { drawers: true });
    const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
    const m0 = a + 0.05, m1 = Math.min(b - 0.3, a + 0.85);
    fr.rbox(m0, D(0.12), m1, D(dep - 0.04), 0.88, 1.28, 0xb8bec6, { block: false, r: 0.03, bev: 0.02, seg: 2, mat: 'chrome' });
    fr.rbox(m0 + 0.02, D(0.08), m1 - 0.02, D(0.2), 0.88, 0.91, 0x1d1d1f, { block: false, r: 0.012, seg: 1, mat: 'steel' });
    for (let i = 0; i < 2; i++) {
      const w = m0 + (i + 1) * ((m1 - m0) / 3);
      fr.lathe(w, D(0.17), [[0.045, 1.04], [0.05, 1.12], [0.03, 1.15]], 0xd8dce1, { seg: 10, mat: 'chrome', capB: true });
      fr.tube([[w, 1.03, D(0.17)], [w, 1.03, kD(L, 0.17 - 0.16)]], 0.016, 0x151515, { seg: 6, mat: 'plastic' });
      fr.lathe(w, D(0.17), [[0.032, 0.92], [0.035, 0.98], [0.0, 0.98]], 0xffffff, { seg: 8, mat: 'plastic' });
    }
    for (const w of [m0 + 0.05, m1 - 0.05]) fr.tube([[w, 1.18, D(0.14)], [w, 1.18, D(0.05)], [w + 0.01, 0.98, D(0.04)]], 0.006, 0xdfe3e8, { seg: 4, round: 0.03, mat: 'chrome' });
    fr.tube([[m0 + 0.02, 1.3, D(0.13)], [m1 - 0.02, 1.3, D(0.13)]], 0.008, 0xdfe3e8, { seg: 4, mat: 'chrome' });
    for (let k = 0; k < 6; k++) fr.lathe(m0 + 0.08 + k * ((m1 - m0 - 0.16) / 5), D(dep * 0.55), [[0.03, 1.28], [0.04, 1.36], [0, 1.36]], 0xf8f8f4, { seg: 8, mat: 'plastic' });
    const gw = (m1 + b) / 2;
    if (b - m1 > 0.2) {
      fr.rbox(gw - 0.09, D(0.12), gw + 0.09, D(0.4), 0.88, 1.25, 0x2a2a2c, { block: false, r: 0.03, seg: 2, mat: 'plastic' });
      fr.lathe(gw, D(0.28), [[0.03, 1.25], [0.1, 1.42], [0.105, 1.44], [0.0, 1.44]], 0xe8eef2, { seg: 12, mat: 'glass' });
      fr.lathe(gw, D(0.28), [[0.025, 1.25], [0.08, 1.37], [0, 1.37]], 0x3b2416, { seg: 10 });
    }
  },
  warmer(L, a, b, R) {
    kBase(L, a, b, { doors: Math.max(1, Math.round((b - a) / 0.5)) });
    const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
    for (const w of [a + 0.04, b - 0.04]) fr.tube([[w, 0.88, D(dep * 0.5)], [w, 1.42, D(dep * 0.5)]], 0.014, SS, { seg: 5, mat: 'chrome' });
    fr.rbox(a + 0.02, D(0.12), b - 0.02, D(dep - 0.1), 1.14, 1.16, SS, { block: false, r: 0.01, seg: 1, mat: 'steel' });
    fr.rbox(a, D(0.08), b, D(dep - 0.06), 1.42, 1.5, SS, { block: false, r: 0.015, seg: 1, mat: 'steel' });
    fr.box(a + 0.06, D(0.15), b - 0.06, D(dep - 0.15), 1.405, 1.42, 0xff9a3a, { block: false, mat: 'glow', plain: true });
    const nt = Math.max(1, Math.floor((b - a) / 0.34));
    for (let i = 0; i < nt; i++) {
      const w = a + 0.05 + i * ((b - a - 0.1) / nt);
      for (const y of [0.88, 1.16]) fr.rbox(w + 0.02, D(0.16), w + (b - a - 0.1) / nt - 0.02, D(dep - 0.14), y, y + 0.04, R.pick([0xc98a3a, 0xd9a54a, 0xb8642a, 0xe8c27a]), { block: false, r: 0.012, seg: 1, mat: 'plastic' });
    }
  },
  pos(L, a, b) {
    kBase(L, a, b, { drawers: true });
    posSet(L.fr, (a + b) / 2, kD(L, L.dep * 0.5), L.yTop || 0.88);
  },
};
// 機器を1列に並べる（足りない幅は作業台で埋める）
function kFillLine(L, a, b, list, R) {
  const placed = [];
  let w = a, i = 0;
  while (w < b - 0.45 && i < 40) {
    let name = list[i % list.length];
    let wd = KW[name] || 0.9;
    if (i >= list.length) { name = 'prep'; wd = 1.2; }
    if (w + wd > b - 0.45) wd = b - w;
    if (wd < 0.45) break;
    (KMOD[name] || KMOD.prep)(L, w, w + wd, R);
    placed.push([name, w, w + wd]);
    w += wd;
    i++;
  }
  return placed;
}
// 換気フード（熱い機器の上）＋ダクト
function kHood(L, a, b, ceil) {
  const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
  fr.ext('w', a, b, [[D(-0.16), 1.97], [D(dep), 1.97], [D(dep), 2.5], [D(0.12), 2.5], [D(-0.16), 2.22]], SS, { mat: 'steel' });
  fr.box(a, D(-0.16), b, D(-0.1), 1.92, 1.97, SS2, { block: false, mat: 'steel', plain: true });
  for (let w = a + 0.06; w < b - 0.3; w += 0.52) {
    fr.box(w, D(0.25), w + 0.48, D(dep - 0.02), 1.955, 1.965, 0x7f868e, { block: false, mat: 'steel', plain: true });
    for (let k = 1; k < 6; k++) fr.box(w + k * 0.08 - 0.004, D(0.25), w + k * 0.08 + 0.004, D(dep - 0.02), 1.951, 1.955, 0x5c626a, { block: false, plain: true });
  }
  for (let w = a + 0.4; w < b - 0.2; w += 1.2) fr.box(w, D(0.0), w + 0.3, D(0.12), 1.955, 1.962, 0xfff6e6, { block: false, mat: 'glow', plain: true });
  if (ceil && ceil > 2.6) {
    const m = (a + b) / 2;
    fr.rbox(m - 0.22, D(dep - 0.48), m + 0.22, D(dep - 0.04), 2.5, ceil, SS2, { block: false, r: 0.02, seg: 1, mat: 'steel' });
  }
}
// 壁の棚（ブラケット＋棚板＋鍋や容器）
function kWallShelf(L, a, b, y, R) {
  const { fr } = L, D = (t) => kD(L, t), dep = L.dep;
  fr.rbox(a, D(dep - 0.32), b, D(dep), y, y + 0.025, SS, { block: false, r: 0.006, seg: 1, mat: 'steel' });
  for (const w of [a + 0.08, b - 0.08]) fr.ext('w', w - 0.012, w + 0.012, [[D(dep - 0.02), y - 0.22], [D(dep), y - 0.22], [D(dep), y], [D(dep - 0.28), y]], SS2, { mat: 'steel' });
  let w = a + 0.12;
  while (w < b - 0.2) {
    const r = R.r();
    if (r < 0.35) { fr.lathe(w + 0.1, D(dep - 0.16), [[0, y + 0.025], [0.1, y + 0.025], [0.11, y + 0.2], [0.115, y + 0.205], [0, y + 0.205]], SS, { seg: 12, mat: 'steel' }); w += 0.26; }
    else if (r < 0.7) { for (let k = 0; k < 4; k++) fr.lathe(w + 0.09, D(dep - 0.16), [[0.0, y + 0.025 + k * 0.03], [0.06, y + 0.025 + k * 0.03], [0.09, y + 0.06 + k * 0.03], [0.0, y + 0.06 + k * 0.03]], 0xf5f3ee, { seg: 10, mat: 'plastic' }); w += 0.22; }
    else { fr.rbox(w, D(dep - 0.28), w + 0.24, D(dep - 0.04), y + 0.025, y + 0.18, R.pick([0xf2f2ee, 0xd9e6ee, 0xe8dcc0]), { block: false, r: 0.02, seg: 1, mat: 'plastic' }); w += 0.3; }
  }
}
// ワイヤーラック（倉庫）
function kRack(fr, a, b, dA, dB, h, R) {
  fr.solid(a, Math.min(dA, dB), b, Math.max(dA, dB), { force: true });
  const d0 = Math.min(dA, dB), d1 = Math.max(dA, dB);
  for (const w of [a + 0.02, b - 0.02]) for (const d of [d0 + 0.02, d1 - 0.02]) fr.tube([[w, 0, d], [w, h, d]], 0.012, 0xb8bec6, { seg: 5, mat: 'chrome' });
  const lv = [0.15, 0.6, 1.05, 1.5, h - 0.05];
  for (const y of lv) {
    fr.rbox(a, d0, b, d1, y, y + 0.02, 0xc4c9cf, { block: false, r: 0.008, seg: 1, mat: 'steel' });
    if (y > h - 0.1) continue;
    let w = a + 0.05;
    while (w < b - 0.25) {
      const bw = R.f(0.22, 0.45), bh = R.f(0.16, 0.36);
      if (w + bw > b - 0.04) break;
      const r = R.r();
      if (r < 0.55) fr.rbox(w, d0 + 0.04, w + bw, d1 - 0.04, y + 0.02, y + 0.02 + bh, R.pick([0xb88a5a, 0xc49a68, 0xa87a4a]), { block: false, r: 0.01, seg: 1, mat: 'lam' });
      else if (r < 0.8) fr.rbox(w, d0 + 0.05, w + bw, d1 - 0.05, y + 0.02, y + 0.02 + Math.min(0.3, bh), R.pick([0xf2f2ee, 0x2f6fb0, 0xe9e2c8]), { block: false, r: 0.02, seg: 1, mat: 'plastic' });
      else for (let k = 0; k < Math.floor(bw / 0.1); k++) fr.lathe(w + 0.05 + k * 0.1, (d0 + d1) / 2, [[0, y + 0.02], [0.045, y + 0.02], [0.045, y + 0.17], [0, y + 0.17]], R.pick([0xc0392b, 0xe8c547, 0x2e86c1, 0x27ae60]), { seg: 8, mat: 'steel', capT: true });
      w += bw + R.f(0.03, 0.08);
    }
  }
}
// 天井（キッチンの天井板＋蛍光灯）
function kCeiling(fr, w0, w1, d0, d1, y) {
  fr.box(w0, d0, w1, d1, y, y + 0.03, 0xf4f4f2, { block: false, mat: 'ceil', plain: true });
  const nx = Math.max(1, Math.round((w1 - w0) / 2.4)), nz = Math.max(1, Math.round((d1 - d0) / 2.2));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const w = w0 + (i + 0.5) * ((w1 - w0) / nx), d = d0 + (j + 0.5) * ((d1 - d0) / nz);
    fr.rbox(w - 0.65, d - 0.12, w + 0.65, d + 0.12, y - 0.06, y, 0xf6f6f6, { block: false, r: 0.02, seg: 1, mat: 'plastic' });
    fr.box(w - 0.6, d - 0.07, w + 0.6, d + 0.07, y - 0.065, y - 0.06, 0xfdfcf6, { block: false, mat: 'glow', plain: true });
  }
}
// スタッフ用のドア（飾り）＋「STAFF ONLY」
function kStaffDoor(fr, w0, w1, d, nrm) {
  const t = 0.04 * nrm;
  fr.box(w0 - 0.05, d, w1 + 0.05, d + t * 0.5, 0, 2.15, 0x9aa1aa, { block: false, mat: 'steel', plain: true });
  fr.box(w0, d + t * 0.5, w1, d + t, 0.0, 2.05, 0xc9cdd2, { block: false, mat: 'steel', plain: true });
  fr.box(w0 + 0.25, d + t, w1 - 0.25, d + t * 1.1, 1.3, 1.75, 0x2a3540, { block: false, mat: 'glassDark', plain: true });
  fr.box(w0 + 0.05, d + t, w1 - 0.05, d + t * 1.2, 0.0, 0.25, 0xe0e4e8, { block: false, mat: 'chrome', plain: true });
  const hw = w1 - 0.12;
  fr.rbox(hw - 0.02, d + t, hw + 0.02, d + t * 1.8, 0.85, 1.15, 0xdfe3e8, { block: false, r: 0.01, seg: 1, mat: 'chrome' });
  if (MISC_SIGN.staff !== undefined) fr.sign(MISC_SIGN.staff, w0, d + t * 1.3, w1, d + t * 1.3, 1.95, 0.16, nrm > 0 ? 'd-' : 'd+');
}
// 厨房をまるごと作る
//   fr: 向き（d=0側が客席側）。範囲 w∈[w0,w1] d∈[d0,d1]
//   opt.door=[a,b]（d0側の入口：通り道として空けておく） opt.front=d0側の作業列の奥行き opt.ceil=天井の高さ
//   opt.staffDoor='w0'|'w1'（奥の壁の端にドア／開口） opt.noStaffDeco=開口だけ（飾りのドアなし）
function buildKitchen(fr, w0, w1, d0, d1, kind, R, opt) {
  opt = opt || {};
  const plan = KITCHEN_PLAN[kind] || KITCHEN_PLAN.general;
  fr.box(w0, d0, w1, d1, 0, 0.012, 0xffffff, { block: false, mat: 'qtile', plain: true });
  const wallTop = opt.ceil ? Math.min(opt.ceil, 2.4) : 2.2;
  const gap = opt.openGap || null;
  if (gap) { fr.box(w0, d1 - 0.022, gap[0], d1, 0.012, wallTop, 0xffffff, { block: false, mat: 'ktile', plain: true }); fr.box(gap[1], d1 - 0.022, w1, d1, 0.012, wallTop, 0xffffff, { block: false, mat: 'ktile', plain: true }); }
  else fr.box(w0, d1 - 0.022, w1, d1, 0.012, wallTop, 0xffffff, { block: false, mat: 'ktile', plain: true });
  if (opt.sideTile !== false) {
    fr.box(w0, d0 + 0.02, w0 + 0.022, d1, 0.012, wallTop, 0xffffff, { block: false, mat: 'ktile', plain: true });
    fr.box(w1 - 0.022, d0 + 0.02, w1, d1, 0.012, wallTop, 0xffffff, { block: false, mat: 'ktile', plain: true });
  }
  // 奥の列（調理機器＋フード）
  let la = w0 + 0.03, lb = w1 - 0.03;
  if (opt.staffDoor === 'w1') lb -= 1.1; else if (opt.staffDoor === 'w0') la += 1.1;
  const BL = kLine(fr, d1 - 0.78, d1 - 0.022); BL.wall = true;
  const placed = kFillLine(BL, la, lb, plan.back, R);
  let h0 = null, h1 = null;
  for (const [name, a, b] of placed) {
    if (KHOT.has(name)) { if (h0 === null) h0 = a; h1 = b; }
    else if (h0 !== null) { kHood(BL, h0, h1, opt.ductTo || opt.ceil); h0 = h1 = null; }
    if (name === 'prep' || name === 'sink' || name === 'fridge' || name === 'drawers') kWallShelf(BL, a + 0.05, b - 0.05, 1.55, R);
  }
  if (h0 !== null) kHood(BL, h0, h1, opt.ductTo || opt.ceil);
  for (const [name, a, b] of placed) if (KHOT.has(name)) fr.rbox(a + 0.05, d1 - 1.38, b - 0.05, d1 - 0.82, 0.012, 0.025, 0x1c1c1e, { block: false, r: 0.03, seg: 1, mat: 'fabric' });
  if (opt.staffDoor && !opt.noStaffDeco) {
    const a = opt.staffDoor === 'w1' ? w1 - 1.05 : w0 + 0.15;
    kStaffDoor(fr, a, a + 0.9, d1 - 0.022, -1);
  }
  // 手前の列（客席側のカウンターの裏）
  let dF = d0;
  if (opt.front && plan.front.length) {
    const FL = kLine(fr, d0 + opt.front, d0);
    let fa = w0 + 0.03, fb = w1 - 0.03;
    if (opt.door) { if (opt.door[0] - w0 < w1 - opt.door[1]) fa = opt.door[1] + 0.05; else fb = opt.door[0] - 0.05; }
    kFillLine(FL, fa, fb, plan.front, R);
    dF = d0 + opt.front;
  }
  // 真ん中の作業台（両側から使える）
  const avail = (d1 - 0.78) - dF;
  if (plan.island && avail >= 2.75) {
    const di0 = dF + (avail - 0.75) / 2;
    let ia = w0 + 0.95, ib = w1 - 0.95;
    if (opt.door) { if (opt.door[0] - w0 < w1 - opt.door[1]) ia = Math.max(ia, opt.door[1] + 0.1); else ib = Math.min(ib, opt.door[0] - 0.1); }
    if (ib - ia >= 0.9) {
      const IL = kLine(fr, di0, di0 + 0.75);
      KMOD.prep(IL, ia, ib, R);
      fr.tube([[ia + 0.05, 1.55, di0 + 0.375], [ib - 0.05, 1.55, di0 + 0.375]], 0.012, 0xdfe3e8, { seg: 5, mat: 'chrome' });
      for (const w of [ia + 0.1, ib - 0.1]) fr.tube([[w, 1.55, di0 + 0.375], [w, (opt.ceil || 2.6) + 0.01, di0 + 0.375]], 0.008, 0xb8bec6, { seg: 4, mat: 'chrome' });
      for (let w = ia + 0.25; w < ib - 0.2; w += 0.22) fr.tube([[w, 1.55, di0 + 0.375], [w + 0.01, 1.47, di0 + 0.39]], 0.004, 0x9aa0a6, { seg: 3 });
    }
  }
  // 消火器・ごみ箱
  const ew = opt.door ? (opt.door[0] - w0 < w1 - opt.door[1] ? w0 + 0.12 : w1 - 0.12) : w0 + 0.12;
  fr.lathe(ew, d0 + 0.25, [[0, 0.05], [0.07, 0.05], [0.075, 0.08], [0.075, 0.5], [0.06, 0.56], [0.02, 0.58], [0, 0.58]], 0xd0261e, { seg: 10, mat: 'plastic' });
  fr.lathe(ew, d0 + 0.25, [[0.016, 0.58], [0.016, 0.65], [0, 0.66]], 0x222222, { seg: 6 });
  if (opt.ceil) kCeiling(fr, w0, w1, d0, d1, opt.ceil);
}

// ---- フードコートの1区画（客向けカウンター＋厨房＋奥の倉庫） ----
//   fr: d=0 が客席側。幅 W、奥行き Dt（壁まで）。endWall=右端にも仕切り壁を立てる
function foodStall(c, fr, W, Dt, signIdx, col, name, R, endWall) {
  const kind = kitchenKind(name);
  const plan = KITCHEN_PLAN[kind] || KITCHEN_PLAN.general;
  // 仕切り壁
  fr.box(-0.1, 0, 0.1, Dt, 0, 4.4, 0xe9e4dc, { force: true });
  if (endWall) fr.box(W - 0.1, 0, W + 0.1, Dt, 0, 4.4, 0xe9e4dc, { force: true });
  // 客向けカウンター（色のついた前板・石の天板・トレーを滑らせるレール）
  const ca = 1.15, cb = W - 0.12;
  fr.rbox(ca, 0.08, cb, 0.22, 0.1, 0.92, col, { block: false, r: 0.02, bev: 0.008, seg: 2 });
  fr.box(ca + 0.04, 0.12, cb - 0.04, 0.22, 0, 0.1, 0x222222, { block: false, plain: true });
  for (const y of [0.8, 0.86]) fr.tube([[ca + 0.05, y, -0.15], [cb - 0.05, y, -0.15]], 0.011, 0xdfe3e8, { seg: 5, mat: 'chrome' });
  for (let w = ca + 0.3; w < cb - 0.1; w += 1.2) fr.tube([[w, 0.83, 0.08], [w, 0.83, -0.15]], 0.01, 0xb8bec6, { seg: 4, mat: 'chrome' });
  const FL = kLine(fr, 0.86, 0.22);
  FL.yTop = 0.97;
  const fp = kFillLine(FL, ca, cb, plan.front.length ? plan.front : ['pos', 'drawers'], R);
  // 石の天板：レジや引き出しの上は全面、調理機器の上はお客さま側のふちだけ
  for (const [nm, a, b] of fp) {
    const full = nm === 'pos' || nm === 'drawers' || nm === 'fridge';
    fr.rbox(a - (a <= ca + 0.01 ? 0.03 : 0), -0.06, b, full ? 0.88 : 0.24, 0.92, 0.97, 0xe7e2da, { block: false, r: 0.015, bev: 0.006, seg: 1, mat: 'stone' });
  }
  // カウンターの上：ショーケースやメニュー立て
  if (kind === 'burger' || kind === 'fry' || kind === 'curry' || kind === 'general' || kind === 'pots') {
    const sw = Math.min(1.4, (cb - ca) * 0.3), s0 = cb - sw - 0.15;
    fr.rbox(s0, 0.0, s0 + sw, 0.42, 0.97, 1.02, SS, { block: false, r: 0.01, seg: 1, mat: 'steel' });
    fr.glass(s0, 0.0, s0 + sw, 0.42, 1.02, 1.32);
    fr.rbox(s0, 0.0, s0 + sw, 0.42, 1.32, 1.35, SS, { block: false, r: 0.01, seg: 1, mat: 'steel' });
    for (let i = 0; i < 4; i++) fr.rbox(s0 + 0.05 + i * (sw - 0.1) / 4, 0.06, s0 + 0.05 + (i + 1) * (sw - 0.1) / 4 - 0.03, 0.36, 1.02, 1.06, R.pick([0xc98a3a, 0xd9a54a, 0xb8642a]), { block: false, r: 0.01, seg: 1, mat: 'plastic' });
    fr.box(s0 + 0.03, 0.05, s0 + sw - 0.03, 0.37, 1.315, 1.32, 0xffb060, { block: false, mat: 'glow', plain: true });
  }
  for (let w = ca + 0.5; w < cb - 0.5; w += 2.2) {
    fr.rbox(w, -0.02, w + 0.24, 0.06, 0.97, 0.99, 0x2b2b2b, { block: false, r: 0.008, seg: 1, mat: 'plastic' });
    fr.ext('w', w + 0.01, w + 0.23, [[0.0, 0.99], [0.02, 0.99], [0.04, 1.3], [0.025, 1.3]], 0xf4efe4, { mat: 'lam' });
  }
  // 上の看板（下を通れるよう高さ2.3から上）・メニュー画面・店名
  fr.box(0.1, 0.86, W - 0.1, 0.92, 2.3, 4.3, col, { block: false });
  fr.box(0.1, 0.84, W - 0.1, 0.86, 2.28, 2.32, 0x2b2b2b, { block: false, plain: true });
  fr.scr(0.6, 0.83, W - 0.6, 0.86, 2.44, 3.26, 2, 'd-');
  fr.sign(signIdx, 0.6, 0.82, W - 0.6, 0.83, 3.8, 0.8, 'd-');
  // 厨房（奥は仕切って倉庫）
  const kd1 = Math.min(Dt - 0.1, 0.86 + 3.7);
  const hasStore = Dt - 0.1 - (kd1 + 0.1) >= 1.2;
  buildKitchen(fr, 0.1, W - 0.1, 0.86, kd1, kind, R, { door: [0.1, 1.15], ceil: 2.9, staffDoor: 'w1', noStaffDeco: hasStore, openGap: hasStore ? [W - 1.3, W - 0.1] : null, sideTile: true });
  if (hasStore) {
    const s0 = kd1, s1 = Dt - 0.1;
    const g0 = W - 1.3, g1 = W - 0.1;
    fr.box(0.1, s0, g0, s0 + 0.1, 0, 2.9, 0xf0ede8, { force: true });
    fr.box(g0, s0, g1, s0 + 0.1, 2.15, 2.9, 0xf0ede8, { block: false });
    for (const w of [g0, g1 - 0.02]) fr.box(w, s0 - 0.02, w + 0.02, s0 + 0.12, 0, 2.15, 0x9aa1aa, { block: false, mat: 'steel', plain: true });
    fr.box(g0, s0 - 0.02, g1, s0 + 0.12, 2.13, 2.17, 0x9aa1aa, { block: false, mat: 'steel', plain: true });
    if (MISC_SIGN.staff !== undefined) fr.sign(MISC_SIGN.staff, g0 + 0.05, s0 - 0.03, g1 - 0.05, s0 - 0.03, 2.4, 0.16, 'd-');
    fr.box(0.1, s0 + 0.1, W - 0.1, s1, 0, 0.012, 0x9a9ea2, { block: false, mat: 'stile', plain: true });
    const rd = Math.min(0.5, (s1 - s0 - 0.1) - 1.0);
    kRack(fr, 0.2, W * 0.5 - 0.1, s1 - rd, s1 - 0.02, 1.95, R);
    // 冷凍庫（ウォークイン）の扉
    const fz0 = W * 0.5 + 0.1, fz1 = W - 1.45;
    if (fz1 - fz0 > 1.0) {
      fr.solid(fz0, s1 - rd, fz1, s1 - 0.02, { force: true });
      fr.rbox(fz0, s1 - rd, fz1, s1 - 0.02, 0, 2.3, 0xe8ebee, { block: false, r: 0.02, seg: 1, mat: 'plastic' });
      const dm = (fz0 + fz1) / 2;
      fr.rbox(dm - 0.45, s1 - rd - 0.04, dm + 0.45, s1 - rd, 0.05, 2.0, 0xdfe3e7, { block: false, r: 0.015, bev: 0.008, seg: 1, mat: 'plastic' });
      fr.rbox(dm + 0.28, s1 - rd - 0.1, dm + 0.36, s1 - rd - 0.04, 0.9, 1.25, 0x3a3d42, { block: false, r: 0.015, seg: 1, mat: 'steel' });
      fr.box(dm - 0.2, s1 - rd - 0.045, dm - 0.05, s1 - rd - 0.04, 1.6, 1.68, 0x38c8ff, { block: false, mat: 'glow', plain: true });
    }
    kCeiling(fr, 0.1, W - 0.1, s0 + 0.1, s1, 2.9);
  }
}

// ---------------------------------------------------------
// 13. エスカレーター
// ---------------------------------------------------------
const escProf = (p, rise) => (p <= ESC_FLAT ? 0 : p >= ESC_LEN - ESC_FLAT ? rise : ((p - ESC_FLAT) / (ESC_LEN - 2 * ESC_FLAT)) * rise);
function buildEscalators() {
  const P = [0, ESC_FLAT, ESC_LEN - ESC_FLAT, ESC_LEN];
  for (const s of ESC_SITES) for (const from of [0, 1]) {
    const y0 = LEVEL[from], rise = LEVEL[from + 1] - y0;
    const W3 = (p, q, y) => { const [x, z] = escPt(s, p, q); return [x, y0 + y, z]; };
    const pr = (p) => escProf(p, rise);
    for (const lane of [{ q0: -LANE_OUT, q1: -LANE_IN, mat: 'stepA' }, { q0: LANE_IN, q1: LANE_OUT, mat: 'stepB' }]) {
      let acc = 0;
      for (let i = 0; i < 3; i++) {
        const pa = P[i], pb = P[i + 1], ya = pr(pa) + 0.04, yb = pr(pb) + 0.04;
        const len = Math.hypot(pb - pa, yb - ya);
        const pts = [W3(pa, lane.q0, ya), W3(pb, lane.q0, yb), W3(pb, lane.q1, yb), W3(pa, lane.q1, ya)];
        let n = quadN(pts); if (n[1] < 0) n = n.map((v) => -v);
        face(SB.b(lane.mat, from, s.sx), pts, n, 0xffffff, [[0, acc / 0.4], [0, (acc + len) / 0.4], [1, (acc + len) / 0.4], [1, acc / 0.4]]);
        acc += len;
      }
    }
    for (const qb of [-ESC_HW + 0.06, 0, ESC_HW - 0.06]) {
      for (let i = 0; i < 3; i++) {
        const pa = P[i], pb = P[i + 1], ya = pr(pa), yb = pr(pb);
        face(SB.b('glass', from, s.sx), [W3(pa, qb, ya + 0.18), W3(pb, qb, yb + 0.18), W3(pb, qb, yb + 0.98), W3(pa, qb, ya + 0.98)], [s.nx, 0, s.nz], 0xffffff);
        rod(SB, 'lam', from, W3(pa, qb, ya + 1.02), W3(pb, qb, yb + 1.02), 0.09, 0.08, 0x1b1b1d);
        rod(SB, 'lam', from, W3(pa, qb, ya + 0.12), W3(pb, qb, yb + 0.12), qb === 0 ? 0.3 : 0.18, 0.1, 0xc8ccd2);
      }
    }
    for (const qs of [-ESC_HW, ESC_HW]) {
      const nrm = [s.nx * Math.sign(qs), 0, s.nz * Math.sign(qs)];
      for (let i = 0; i < 3; i++) {
        const pa = P[i], pb = P[i + 1];
        face(SB.b('lam', from, s.sx), [W3(pa, qs, pr(pa) - 1.0), W3(pb, qs, pr(pb) - 1.0), W3(pb, qs, pr(pb) + 0.12), W3(pa, qs, pr(pa) + 0.12)], nrm, [mulC(0xdfe3e8, 0.86), mulC(0xdfe3e8, 0.86), lc(0xdfe3e8), lc(0xdfe3e8)]);
      }
    }
    for (let i = 0; i < 3; i++) {
      const pa = P[i], pb = P[i + 1];
      const pts = [W3(pa, -ESC_HW, pr(pa) - 1.0), W3(pb, -ESC_HW, pr(pb) - 1.0), W3(pb, ESC_HW, pr(pb) - 1.0), W3(pa, ESC_HW, pr(pa) - 1.0)];
      let n = quadN(pts); if (n[1] > 0) n = n.map((v) => -v);
      face(SB.b('lam', from, s.sx), pts, n, 0xe8ebef);
    }
    face(SB.b('lam', from, s.sx), [W3(0, -ESC_HW, -1.0), W3(0, ESC_HW, -1.0), W3(0, ESC_HW, 0.12), W3(0, -ESC_HW, 0.12)], [-s.ux, 0, -s.uz], 0xdfe3e8);
    face(SB.b('lam', from, s.sx), [W3(ESC_LEN, -ESC_HW, rise - 1.0), W3(ESC_LEN, ESC_HW, rise - 1.0), W3(ESC_LEN, ESC_HW, rise + 0.12), W3(ESC_LEN, -ESC_HW, rise + 0.12)], [s.ux, 0, s.uz], 0xdfe3e8);
    // 乗り口のランプ（緑=乗れる / 赤=降り口）
    const lamp = (p, q, col) => { const [x, z] = escPt(s, p, q); const y = y0 + pr(p) + 1.07; box(SB, 'glow', from, x - 0.09, y, z - 0.09, x + 0.09, y + 0.07, z + 0.09, col, { ao: 1 }); };
    lamp(0.3, -ESC_HW + 0.06, 0x22dd55); lamp(ESC_LEN - 0.3, -ESC_HW + 0.06, 0xee3333);
    lamp(0.3, ESC_HW - 0.06, 0xee3333); lamp(ESC_LEN - 0.3, ESC_HW - 0.06, 0x22dd55);
    // 床の矢印プレート
    for (const [p, q, ok] of [[-0.6, -0.85, true], [-0.6, 0.85, false], [ESC_LEN + 0.6, -0.85, false], [ESC_LEN + 0.6, 0.85, true]]) {
      const fl = p < 0 ? from : from + 1;
      const [x, z] = escPt(s, p, q);
      const yy = LEVEL[fl] + 0.012;
      box(SB, 'plate', fl, x - 0.35, yy - 0.002, z - 0.35, x + 0.35, yy, z + 0.35, ok ? 0x2fbf62 : 0xc8ccd2, { ao: 1, skip: 'nswe' + 'b' });
    }
  }
}
const LANE_C = 0.85, LANE_SPAN = 0.4;
function laneClamp(q) { const sg = q < 0 ? -1 : 1; return sg * clamp(Math.abs(q), LANE_C - LANE_SPAN, LANE_C + LANE_SPAN); }
function tryBoard(f, x, z, mvx, mvz) {
  const ml = Math.hypot(mvx, mvz);
  if (ml < 1e-4) return null;
  for (const s of ESC_SITES) {
    const dx = x - s.sx, dz = z - s.sz;
    const p = dx * s.ux + dz * s.uz, q = dx * s.nx + dz * s.nz;
    if (Math.abs(q) > ESC_HW - 0.1) continue;
    const along = (mvx * s.ux + mvz * s.uz) / ml;
    if (p > -0.75 && p < 0.9 && f <= 1 && along > 0.25) return { site: s, from: f, p: Math.max(0.08, p), q: laneClamp(q) };
    if (p > ESC_LEN - 0.9 && p < ESC_LEN + 0.75 && f >= 1 && along < -0.25) return { site: s, from: f - 1, p: Math.min(ESC_LEN - 0.08, p), q: laneClamp(q) };
  }
  return null;
}

// ---------------------------------------------------------
// 14. エレベーター
// ---------------------------------------------------------
const evs = [];
const evMatSteel = new THREE.MeshLambertMaterial({ color: 0xc6ccd4 });
const evMatDoor = new THREE.MeshLambertMaterial({ color: 0xb9c0c9 });
const evMatFloor = new THREE.MeshLambertMaterial({ color: 0x4a4e57 });
const evMatLight = new THREE.MeshBasicMaterial({ color: 0xfff6e2 });
const evMatFrame = new THREE.MeshLambertMaterial({ color: 0x8f969f });
function buildElevators() {
  const startFloors = [0, 2, 1, 0];
  EV_SITES.forEach((site, i) => {
    const r = evRects(site);
    const ev = { site, r, y: LEVEL[startFloors[i]], atF: startFloors[i], targetF: startFloors[i], queue: [], state: 'idle', door: 0, timer: 0, landing: [], cabDoors: [],
      riders: [], claim: null, hold: 0, service: 0, lamps: [], lampKey: '' };
    const { cx, cz } = site;
    const [dx, dz] = r.dir;
    const ax = dz !== 0 ? 1 : 0, az = dx !== 0 ? 1 : 0;   // ドアの幅の向き
    // シャフト（静止部分）
    const H = ROOF + 0.9;
    if (site.glass) {
      for (const [px, pz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(SB, 'lam', 0, cx + px * EV_HALF - 0.08, 0, cz + pz * EV_HALF - 0.08, cx + px * EV_HALF + 0.08, H, cz + pz * EV_HALF + 0.08, 0xb8bec6, { ao: 1 });
      const sides = [['-x', [cx - EV_HALF, cz - EV_HALF, cx - EV_HALF, cz + EV_HALF], [-1, 0]], ['+x', [cx + EV_HALF, cz - EV_HALF, cx + EV_HALF, cz + EV_HALF], [1, 0]], ['-z', [cx - EV_HALF, cz - EV_HALF, cx + EV_HALF, cz - EV_HALF], [0, -1]], ['+z', [cx - EV_HALF, cz + EV_HALF, cx + EV_HALF, cz + EV_HALF], [0, 1]]];
      for (const [nm, ln, nv] of sides) {
        const gi = 0.006, gl = [ln[0] - nv[0] * gi, ln[1] - nv[1] * gi, ln[2] - nv[0] * gi, ln[3] - nv[1] * gi];   // ガラスは床のふちの面と重ならないよう少し内側
        if (nm === site.door) {
          for (let f = 0; f < FLOORS; f++) {
            const yTop = f < 2 ? LEVEL[f + 1] - SLAB : H;
            face(SB.b('glassDark', 0, cx), [[gl[0], LEVEL[f] + 2.3, gl[1]], [gl[2], LEVEL[f] + 2.3, gl[3]], [gl[2], yTop, gl[3]], [gl[0], yTop, gl[1]]], [nv[0], 0, nv[1]], 0xffffff);
            const a0 = [ln[0], ln[1]], a1 = [ln[2], ln[3]];
            const dcx = cx + dx * EV_HALF, dcz = cz + dz * EV_HALF;
            const dA = [dcx - ax * EV_DOOR_HW, dcz - az * EV_DOOR_HW], dB = [dcx + ax * EV_DOOR_HW, dcz + az * EV_DOOR_HW];
            box(SB, 'lam', f, Math.min(a0[0], dA[0]) - (ax ? 0 : 0.06), LEVEL[f], Math.min(a0[1], dA[1]) - (az ? 0 : 0.06), Math.max(a0[0], dA[0]) + (ax ? 0 : 0.06), LEVEL[f] + 2.3, Math.max(a0[1], dA[1]) + (az ? 0 : 0.06), 0x9aa1aa, { ao: 1 });
            box(SB, 'lam', f, Math.min(a1[0], dB[0]) - (ax ? 0 : 0.06), LEVEL[f], Math.min(a1[1], dB[1]) - (az ? 0 : 0.06), Math.max(a1[0], dB[0]) + (ax ? 0 : 0.06), LEVEL[f] + 2.3, Math.max(a1[1], dB[1]) + (az ? 0 : 0.06), 0x9aa1aa, { ao: 1 });
            box(SB, 'lam', f, ln[0] - (ax ? 0 : 0.07), LEVEL[f] + 2.25, ln[1] - (az ? 0 : 0.07), ln[2] + (ax ? 0 : 0.07), LEVEL[f] + 2.42, ln[3] + (az ? 0 : 0.07), 0x8f969f, { ao: 1 });
          }
        } else {
          face(SB.b('glassDark', 0, cx), [[gl[0], 0, gl[1]], [gl[2], 0, gl[3]], [gl[2], H, gl[3]], [gl[0], H, gl[1]]], [nv[0], 0, nv[1]], 0xffffff);
        }
      }
      for (let f = 0; f < FLOORS; f++) box(SB, 'lam', f, cx - EV_HALF - 0.05, LEVEL[f] - 0.504, cz - EV_HALF - 0.05, cx + EV_HALF + 0.05, LEVEL[f] - 0.05, cz + EV_HALF + 0.05, 0xe6e2da, { ao: 1, skip: 't' });
    } else {
      const wc = 0xdcd7cf;
      const t = 0.15;
      for (let f = 0; f < FLOORS; f++) {
        const y0 = LEVEL[f], y1 = f < 2 ? LEVEL[f + 1] : ceilY(2);
        const sides = { '-x': [cx - EV_HALF, cz - EV_HALF, cx - EV_HALF + t, cz + EV_HALF], '+x': [cx + EV_HALF - t, cz - EV_HALF, cx + EV_HALF, cz + EV_HALF], '-z': [cx - EV_HALF, cz - EV_HALF, cx + EV_HALF, cz - EV_HALF + t], '+z': [cx - EV_HALF, cz + EV_HALF - t, cx + EV_HALF, cz + EV_HALF] };
        for (const [nm, b] of Object.entries(sides)) {
          if (nm !== site.door) { box(SB, 'lam', f, b[0], y0, b[1], b[2], y1, b[3], wc, { ao: 0.86 }); continue; }
          if (az) { box(SB, 'lam', f, b[0], y0, b[1], b[2], y1, cz - EV_DOOR_HW, wc, { ao: 0.86 }); box(SB, 'lam', f, b[0], y0, cz + EV_DOOR_HW, b[2], y1, b[3], wc, { ao: 0.86 }); }
          else { box(SB, 'lam', f, b[0], y0, b[1], cx - EV_DOOR_HW, y1, b[3], wc, { ao: 0.86 }); box(SB, 'lam', f, cx + EV_DOOR_HW, y0, b[1], b[2], y1, b[3], wc, { ao: 0.86 }); }
          box(SB, 'lam', f, az ? b[0] : cx - EV_DOOR_HW, y0 + 2.3, az ? cz - EV_DOOR_HW : b[1], az ? b[2] : cx + EV_DOOR_HW, y1, az ? cz + EV_DOOR_HW : b[3], wc);
          // 枠と表示板
          const ox = dx * (EV_HALF + 0.02), oz = dz * (EV_HALF + 0.02);
          box(SB, 'lam', f, cx + ox - (ax ? 0 : 0.05) - ax * 0.95, y0, cz + oz - (az ? 0 : 0.05) - az * 0.95, cx + ox + (ax ? 0 : 0.05) + ax * 0.95, y0 + 0.06, cz + oz + (az ? 0 : 0.05) + az * 0.95, 0x8f969f, { ao: 1 });
          box(SB, 'lam', f, cx + ox - (ax ? 0 : 0.05) - ax * 0.95, y0 + 2.296, cz + oz - (az ? 0 : 0.05) - az * 0.95, cx + ox + (ax ? 0 : 0.05) + ax * 0.95, y0 + 2.4, cz + oz + (az ? 0 : 0.05) + az * 0.95, 0x8f969f, { ao: 1 });
        }
      }
    }
    // 呼び出しボタンの板
    for (let f = 0; f < FLOORS; f++) {
      const bx = cx + dx * (EV_HALF + 0.03) + ax * 1.15, bz = cz + dz * (EV_HALF + 0.03) + az * 1.15;
      box(SB, 'lam', f, bx - 0.08 - (ax ? 0 : 0.0), LEVEL[f] + 1.0, bz - 0.08, bx + 0.08, LEVEL[f] + 1.3, bz + 0.08, 0x3a3d44, { ao: 1 });
      box(SB, 'glow', f, bx - 0.05 + dx * 0.05, LEVEL[f] + 1.1, bz - 0.05 + dz * 0.05, bx + 0.05 + dx * 0.05, LEVEL[f] + 1.2, bz + 0.05 + dz * 0.05, 0xffb547, { ao: 1 });
    }
    // かご（動く部分）
    const cab = new THREE.Group();
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); cab.add(m); return m; };
    const C = CAB_HALF * 2;
    add(new THREE.BoxGeometry(C - 0.012, 0.1, C - 0.012), evMatFloor, 0, 0.05, 0);   // 壁の外側の面と重ならないよう少し小さく
    add(new THREE.BoxGeometry(C, 0.08, C), evMatSteel, 0, 2.5, 0);
    add(new THREE.BoxGeometry(C * 0.6, 0.02, C * 0.6), evMatLight, 0, 2.45, 0);
    const wallMat = site.glass ? MAT.glass : evMatSteel;
    const wallDefs = [['-x', [-CAB_HALF + 0.03, 1.25, 0], [0.06, 2.4, C]], ['+x', [CAB_HALF - 0.03, 1.25, 0], [0.06, 2.4, C]], ['-z', [0, 1.25, -CAB_HALF + 0.03], [C, 2.4, 0.06]], ['+z', [0, 1.25, CAB_HALF - 0.03], [C, 2.4, 0.06]]];
    for (const [nm, pos, sz] of wallDefs) {
      if (nm === site.door) {
        const side = (ax ? [CAB_HALF - EV_DOOR_HW - 0.006, 2.4, 0.06] : [0.06, 2.4, CAB_HALF - EV_DOOR_HW - 0.006]);
        const off = (CAB_HALF - 0.006 + EV_DOOR_HW) / 2;
        add(new THREE.BoxGeometry(...side), evMatSteel, pos[0] + (ax ? -off : 0), 1.25, pos[2] + (ax ? 0 : -off));
        add(new THREE.BoxGeometry(...side), evMatSteel, pos[0] + (ax ? off : 0), 1.25, pos[2] + (ax ? 0 : off));
        continue;
      }
      const m = add(new THREE.BoxGeometry(...sz), wallMat, ...pos);
      if (site.glass) m.renderOrder = 2;
    }
    const rail = add(new THREE.BoxGeometry(ax ? C * 0.8 : 0.06, 0.05, ax ? 0.06 : C * 0.8), evMatFrame, -dx * (CAB_HALF - 0.1), 0.95, -dz * (CAB_HALF - 0.1));
    void rail;
    const doorGeo = new THREE.BoxGeometry(ax ? EV_DOOR_HW : 0.05, 2.25, ax ? 0.05 : EV_DOOR_HW);
    for (const sg of [-1, 1]) {
      const m = add(doorGeo, evMatDoor, dx * (CAB_HALF - 0.02) + ax * sg * EV_DOOR_HW / 2, 1.18, dz * (CAB_HALF - 0.02) + az * sg * EV_DOOR_HW / 2);
      ev.cabDoors.push({ m, sg, bx: m.position.x, bz: m.position.z });
    }
    cab.position.set(cx, ev.y, cz);
    scene.add(cab);
    ev.cab = cab;
    for (let f = 0; f < FLOORS; f++) {
      const arr = [];
      for (const sg of [-1, 1]) {
        const m = new THREE.Mesh(doorGeo, evMatDoor);
        const bx = cx + dx * (EV_HALF - 0.04) + ax * sg * EV_DOOR_HW / 2, bz = cz + dz * (EV_HALF - 0.04) + az * sg * EV_DOOR_HW / 2;
        m.position.set(bx, LEVEL[f] + 1.13, bz);
        scene.add(m);
        arr.push({ m, sg, bx, bz });
      }
      ev.landing.push(arr);
    }
    ev.ax = ax; ev.az = az;
    // 乗り場の上の階数ランプ（いまの階と、動いている向き）
    for (let f = 0; f < FLOORS; f++) {
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 48;
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.23), new THREE.MeshBasicMaterial({ map: tex }));
      m.position.set(cx + dx * (EV_HALF + 0.07), LEVEL[f] + 2.62, cz + dz * (EV_HALF + 0.07));
      m.rotation.y = Math.atan2(dx, dz);
      scene.add(m);
      ev.lamps.push({ cv, tex, m });
    }
    evs.push(ev);
  });
}
// 乗り場の外で待つ所（ドアの正面）
function evDoorOut(ev, k) {
  const [dx, dz] = ev.r.dir, o = EV_HALF + (k === undefined ? 0.9 : k);
  return [ev.site.cx + dx * o, ev.site.cz + dz * o];
}
// いまの階（動いている時は近い階）
function evCurFloor(ev) {
  if (ev.state !== 'moving') return ev.atF;
  return ev.y < (LEVEL[0] + LEVEL[1]) / 2 ? 0 : ev.y < (LEVEL[1] + LEVEL[2]) / 2 ? 1 : 2;
}
function updateEvLamps(ev) {
  const cur = evCurFloor(ev);
  const dir = ev.state === 'moving' ? (LEVEL[ev.targetF] > ev.y ? 1 : -1) : 0;
  const key = cur + ':' + dir + ':' + (ev.service > 0 ? 1 : 0);
  if (key === ev.lampKey) return;
  ev.lampKey = key;
  for (const L of ev.lamps) {
    const g = L.cv.getContext('2d');
    g.fillStyle = '#0b0c10'; g.fillRect(0, 0, 128, 48);
    g.fillStyle = ev.service > 0 ? '#ff4040' : '#ffb547';
    g.font = `900 30px ${JP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (ev.service > 0) g.fillText('点検中', 64, 25);
    else g.fillText((dir > 0 ? '▲' : dir < 0 ? '▼' : '') + FLOOR_NAMES[cur], 64, 25);
    L.tex.needsUpdate = true;
  }
}
function evAt(x, z) { for (const ev of evs) if (inRect(x, z, ev.r.cab, 0.001) || inRect(x, z, ev.r.door, 0.001)) return ev; return null; }
function evCall(ev, f) {
  if (ev.service > 0) return;   // 点検中は動かない
  if (ev.atF === f && ev.state !== 'moving') {
    if (ev.state === 'closing' || ev.state === 'idle') ev.state = 'opening';
    else if (ev.state === 'open') ev.timer = Math.max(ev.timer, 2.0);
    return;
  }
  if (!ev.queue.includes(f) && !(ev.state === 'moving' && ev.targetF === f)) ev.queue.push(f);
}
function playerInDoorway(ev) {
  if (player.ride) return false;
  if (player.f !== ev.atF && player.cab !== ev) return false;
  return inRect(player.x, player.z, ev.r.door, CONFIG.playerRadius + 0.05);
}
function updateElevators(dt) {
  for (const ev of evs) {
    ev.hold = Math.max(0, ev.hold - dt);   // 鬼が乗り降りしている間はドアを閉めない
    if (ev.service > 0) {
      // 点検中：いまの階でドアを開けたまま止まる
      ev.service -= dt;
      if (ev.state !== 'moving') { ev.queue.length = 0; if (ev.state === 'idle' || ev.state === 'closing') ev.state = 'opening'; if (ev.state === 'open') ev.timer = Math.max(ev.timer, 0.5); }
      if (ev.service <= 0) { ev.service = 0; if (ev.state === 'open') ev.timer = Math.min(ev.timer, 1.5); }
    }
    switch (ev.state) {
      case 'idle':
        if (ev.queue.length) {
          const t = ev.queue.shift();
          if (t === ev.atF) ev.state = 'opening';
          else { ev.targetF = t; ev.state = 'moving'; ev.atF = -1; }
        }
        break;
      case 'moving': {
        const ty = LEVEL[ev.targetF], d = ty - ev.y, st = CONFIG.elevatorSpeed * dt;
        if (Math.abs(d) <= st) {
          ev.y = ty; ev.atF = ev.targetF; ev.state = 'opening';
          for (const a of ev.riders) a.f = ev.atF;
          if (player.cab === ev) { player.f = ev.atF; sfxDing(); }
          else if (!player.ride && player.f === ev.atF) {
            // 近くにいれば「ポーン」と鳴る（だれが乗っているかは、開くまでわからない）
            const [ox, oz] = evDoorOut(ev);
            if (Math.hypot(player.x - ox, player.z - oz) < 16) sfxDing();
          }
        }
        else ev.y += Math.sign(d) * st;
        break;
      }
      case 'opening':
        ev.door = Math.min(1, ev.door + dt / CONFIG.elevatorDoorTime);
        if (ev.door >= 1) { ev.state = 'open'; ev.timer = CONFIG.elevatorWait; }
        break;
      case 'open':
        ev.timer -= dt;
        if (playerInDoorway(ev)) ev.timer = Math.max(ev.timer, 1.2);
        if (ev.hold > 0) ev.timer = Math.max(ev.timer, 0.6);
        if (ev.timer <= 0) ev.state = 'closing';
        break;
      case 'closing':
        if (playerInDoorway(ev) || ev.hold > 0) { ev.state = 'opening'; break; }
        ev.door = Math.max(0, ev.door - dt / CONFIG.elevatorDoorTime);
        if (ev.door <= 0) ev.state = 'idle';
        break;
    }
    ev.cab.position.y = ev.y;
    updateEvLamps(ev);
    const open = ev.door * (EV_DOOR_HW - 0.04);
    for (const d of ev.cabDoors) { d.m.position.x = d.bx + ev.ax * d.sg * open; d.m.position.z = d.bz + ev.az * d.sg * open; }
    for (let f = 0; f < FLOORS; f++) {
      const o = ev.atF === f ? open : 0;
      for (const d of ev.landing[f]) { d.m.position.x = d.bx + ev.ax * d.sg * o; d.m.position.z = d.bz + ev.az * d.sg * o; }
    }
  }
}
function evPassable(f, x, z) {
  const ev = evAt(x, z);
  if (!ev) return false;
  if (player.cab === ev) {
    if (inRect(x, z, ev.r.cab, 0.001)) return true;
    return ev.atF === player.f && ev.door > 0.85;
  }
  return ev.atF === f && ev.door > 0.85 && ev.state !== 'moving';
}

// ---------------------------------------------------------
// 15. 買い物客（にぎわい）
// ---------------------------------------------------------
const crowd = { list: [], spots: [[], [], []], shopSpots: [[], [], []], people: [], shadow: null };
const _dummy = new THREE.Object3D();
_dummy.rotation.order = 'YXZ';
const _col = new THREE.Color();
function geoFromBuilder(B) {
  const bt = [...B.map.values()][0];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(bt.p.out(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(bt.n.out(), 3));
  g.setAttribute('color', new THREE.BufferAttribute(bt.c.out(), 3));
  g.setIndex(new THREE.BufferAttribute(bt.i.out(), 1));
  return g;
}
function buildCrowd() {
  for (let f = 0; f < FLOORS; f++) {
    for (let k = 0; k < GH; k += 6) for (let i = 0; i < GW; i += 6) {
      const id = k * GW + i;
      if (GRID[f][id] !== C_WALK) continue;
      const z = ZONE[f][id];
      const x = GX0 + (i + 0.5) * CELL, zz = GZ0 + (k + 0.5) * CELL;
      if (isPublicZone(z) && z !== Z_ENT) crowd.spots[f].push([x, zz]);
      else if (z >= 100 && units[z - 100].type === 'shop') crowd.shopSpots[f].push([x, zz, z]);
    }
  }
  buildPeopleMeshes();
  const shirts = [0xffffff, 0xf4f1ea, 0x1f2430, 0x2b3a55, 0xc0392b, 0x2e86c1, 0xd9b38c, 0x27ae60, 0x8e44ad, 0xe8d5b5, 0xf1948a, 0x5d6d7e, 0x9c6b4a, 0x76a7c4, 0xe7c86e, 0x34495e, 0x6b7f5a, 0xb8c4cf, 0x8a2f3c, 0x3b3b3b];
  const pants = [0x1f2430, 0x2c3e50, 0x34495e, 0x5d4e3a, 0x7f8c8d, 0x1b2631, 0xd5c4a1, 0x283747, 0x3e4a5c, 0x6b6157, 0xbfb6a8, 0x20252c];
  const skins = [0xf3d2b5, 0xeec6a3, 0xe7bb95, 0xdcae86, 0xf6dcc3, 0xd9a77e];
  const hairs = [0x1a1411, 0x241a14, 0x2e2119, 0x3a2a1e, 0x4a3426, 0x6b4a32, 0x8a6a4a, 0x2b2b2b, 0x9a9a9a];
  const R = makeRng(4242);
  for (let i = 0; i < CROWD_MAX; i++) {
    const rf = R.r();
    const f = rf < 0.42 ? 0 : rf < 0.72 ? 1 : 2;
    const idle = R.chance(0.2) && crowd.shopSpots[f].length > 0;
    const sp = idle ? R.pick(crowd.shopSpots[f]) : R.pick(crowd.spots[f]);
    const kid = R.chance(0.1);
    const n = { f, x: sp[0] + R.f(-0.4, 0.4), z: sp[1] + R.f(-0.4, 0.4), yaw: R.f(0, Math.PI * 2), tx: sp[0], tz: sp[1], speed: R.f(1.15, 1.75) * (kid ? 1.1 : 1), phase: R.f(0, 6), wait: R.f(0, 3), scale: kid ? R.f(0.62, 0.75) : R.f(0.92, 1.08), idle, R, amp: 0 };
    if (cellCode(f, n.x, n.z) !== C_WALK) { n.x = sp[0]; n.z = sp[1]; }
    crowd.list.push(n);
    const m = crowd.people[i & 1], k = i >> 1, A = m.geometry.attributes;
    const setC = (att, hex) => { _col.setHex(hex); att.setXYZ(k, _col.r, _col.g, _col.b); };
    setC(A.iShirt, R.pick(shirts)); setC(A.iPants, R.pick(pants)); setC(A.iSkin, R.pick(skins)); setC(A.iHair, R.pick(hairs));
  }
  for (const m of crowd.people) for (const a of ['iShirt', 'iPants', 'iSkin', 'iHair']) m.geometry.attributes[a].needsUpdate = true;
}
// ---- 人のモデル（手足はGPUで振る。服・ズボン・肌・髪の色は一人ずつ） ----
// 部位の印：slot 0=服 1=ズボン/スカート 2=肌 3=髪 4=そのまま（靴）  grp 1=左足 2=右足 3=左腕 4=右腕
function lathe(bt, x, z, rings, seg, col) {
  const c = toLin(col), base = bt.vc;
  for (let j = 0; j < rings.length; j++) {
    const r = rings[j], pr = rings[Math.max(0, j - 1)], nr = rings[Math.min(rings.length - 1, j + 1)];
    const dy = nr.y - pr.y || 1e-3, drx = nr.rx - pr.rx, drz = nr.rz - pr.rz;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU, ca = Math.cos(a), sa = Math.sin(a);
      let nx = ca / Math.max(r.rx, 1e-3), ny = -(drx * ca * ca + drz * sa * sa) / dy * 0.5, nz = sa / Math.max(r.rz, 1e-3);
      const l = Math.hypot(nx, ny, nz) || 1;
      bt.vert(x + ca * r.rx, r.y, z + sa * r.rz, nx / l, ny / l, nz / l, 0, 0, c);
    }
  }
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < seg; i++) {
    const a = base + j * (seg + 1) + i, b = a + seg + 1;
    bt.tri(a, b, a + 1); bt.tri(a + 1, b, b + 1);
  }
}
function personGeometry(female) {
  const B = new Builder(false);
  const bt = B.b('x', 0, 0);
  const tag = (from, slot, grp) => { for (let v = from; v < bt.vc; v++) { bt.u.a[v * 2] = slot; bt.u.a[v * 2 + 1] = grp; } };
  let v0;
  const lr = female ? 0.062 : 0.074;
  for (const [sx, grp] of [[-1, 1], [1, 2]]) {
    const lx = sx * (female ? 0.08 : 0.095);
    v0 = bt.vc; lathe(bt, lx, 0, [{ y: 0.07, rx: lr * 0.75, rz: lr * 0.75 }, { y: 0.45, rx: lr * 0.85, rz: lr * 0.9 }, { y: 0.88, rx: lr * 1.15, rz: lr * 1.2 }], 10, 0xffffff); tag(v0, female ? 2 : 1, grp);
    v0 = bt.vc; box(B, 'x', 0, lx - 0.048, 0, -0.16, lx + 0.048, 0.075, 0.06, female ? 0x2a2224 : 0x2b2b2e, { ao: 0.9 }); tag(v0, 4, grp);
  }
  if (female) {
    v0 = bt.vc; lathe(bt, 0, 0, [{ y: 0.5, rx: 0.2, rz: 0.17 }, { y: 0.8, rx: 0.165, rz: 0.13 }, { y: 1.0, rx: 0.145, rz: 0.1 }], 14, 0xffffff); tag(v0, 1, 0);
  } else {
    v0 = bt.vc; lathe(bt, 0, 0, [{ y: 0.8, rx: 0.17, rz: 0.11 }, { y: 0.98, rx: 0.165, rz: 0.105 }], 14, 0xffffff); tag(v0, 1, 0);
  }
  const sh = female ? 0.175 : 0.205;
  v0 = bt.vc; lathe(bt, 0, 0, [{ y: 0.95, rx: female ? 0.14 : 0.16, rz: 0.1 }, { y: 1.15, rx: female ? 0.15 : 0.175, rz: 0.11 }, { y: 1.34, rx: sh, rz: 0.12 }, { y: 1.42, rx: sh * 0.72, rz: 0.1 }, { y: 1.45, rx: 0.06, rz: 0.05 }], 14, 0xffffff); tag(v0, 0, 0);
  for (const [sx, grp] of [[-1, 3], [1, 4]]) {
    const ax = sx * (sh + 0.02);
    v0 = bt.vc; lathe(bt, ax, 0, [{ y: 0.98, rx: 0.038, rz: 0.04 }, { y: 1.2, rx: 0.044, rz: 0.046 }, { y: 1.38, rx: 0.05, rz: 0.055 }], 8, 0xffffff); tag(v0, 0, grp);
    v0 = bt.vc; sphere(B, 'x', 0, ax, 0.94, 0, 0.04, 0xffffff, 8, 6, 0.055); tag(v0, 2, grp);
  }
  v0 = bt.vc; lathe(bt, 0, 0, [{ y: 1.4, rx: 0.045, rz: 0.045 }, { y: 1.5, rx: 0.042, rz: 0.042 }], 8, 0xffffff); tag(v0, 2, 0);
  v0 = bt.vc; sphere(B, 'x', 0, 0, 1.585, 0, 0.098, 0xffffff, 14, 10, 0.118); tag(v0, 2, 0);
  v0 = bt.vc; sphere(B, 'x', 0, 0, 1.625, 0.014, 0.106, 0xffffff, 14, 10, 0.098); tag(v0, 3, 0);
  if (female) { v0 = bt.vc; lathe(bt, 0, 0.04, [{ y: 1.3, rx: 0.1, rz: 0.06 }, { y: 1.5, rx: 0.115, rz: 0.08 }, { y: 1.62, rx: 0.1, rz: 0.08 }], 12, 0xffffff); tag(v0, 3, 0); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(bt.p.out(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(bt.n.out(), 3));
  g.setAttribute('color', new THREE.BufferAttribute(bt.c.out(), 3));
  g.setAttribute('aPart', new THREE.BufferAttribute(bt.u.out(), 2));
  g.setIndex(new THREE.BufferAttribute(bt.i.out(), 1));
  g.computeBoundingSphere();
  return g;
}
// ---- ブロック風の人（プレイヤー・逃げCPU・ハンター）。手足の振り方は買い物客と同じしくみ ----
//  hunter=true：黒スーツ・白シャツに黒ネクタイ・サングラス・赤い腕章・背中に白い「HUNTER」
const PIX_FONT = {
  H: ['101', '101', '111', '101', '101'], U: ['101', '101', '101', '101', '111'], N: ['1001', '1101', '1011', '1001', '1001'],
  T: ['111', '010', '010', '010', '010'], E: ['111', '100', '110', '100', '111'], R: ['110', '101', '110', '101', '101'],
};
function blockyGeometry(hunter) {
  const B = new Builder(false);
  const bt = B.b('x', 0, 0);
  const tag = (from, slot, grp) => { for (let v = from; v < bt.vc; v++) { bt.u.a[v * 2] = slot; bt.u.a[v * 2 + 1] = grp; } };
  const W = 0xffffff;
  let v0;
  // 足（ズボン）と靴
  for (const [sx, grp] of [[-1, 1], [1, 2]]) {
    const lx = sx * 0.105;
    v0 = bt.vc; box(B, 'x', 0, lx - 0.1, 0.09, -0.11, lx + 0.1, 0.9, 0.11, W, { ao: 0.92 }); tag(v0, 1, grp);
    v0 = bt.vc; box(B, 'x', 0, lx - 0.104, 0, -0.135, lx + 0.104, 0.1, 0.114, hunter ? 0x0d0d10 : 0x3b3a40, { ao: 0.9 }); tag(v0, 4, grp);
  }
  // 胴体（服）
  v0 = bt.vc; box(B, 'x', 0, -0.21, 0.86, -0.115, 0.21, 1.42, 0.115, W, { ao: 0.9 }); tag(v0, 0, 0);
  if (hunter) {
    // 白いシャツのえりと黒いネクタイ
    v0 = bt.vc; box(B, 'x', 0, -0.065, 1.2, -0.121, 0.065, 1.42, -0.114, 0xf2f2f2, { ao: 1 }); tag(v0, 4, 0);
    v0 = bt.vc; box(B, 'x', 0, -0.024, 0.98, -0.127, 0.024, 1.38, -0.119, 0x08080a, { ao: 1 }); tag(v0, 4, 0);
    // 背中の「HUNTER」（白いドット文字。うしろから読めるよう、-x から +x へ並べる）
    const word = 'HUNTER', px = 0.0158;
    let wpx = 0; for (const ch of word) wpx += PIX_FONT[ch][0].length + 1; wpx -= 1;
    let cx = -wpx * px / 2;
    const yTop = 1.28;
    for (const ch of word) {
      const rows = PIX_FONT[ch], w = rows[0].length;
      for (let r = 0; r < 5; r++) {
        // 横につながったドットは1つの箱にまとめる
        let c = 0;
        while (c < w) {
          if (rows[r][c] !== '1') { c++; continue; }
          let e = c; while (e + 1 < w && rows[r][e + 1] === '1') e++;
          // うしろから見ると左右が逆になるので、xを反転して置く
          const x0 = -(cx + (e + 1) * px), x1 = -(cx + c * px);
          v0 = bt.vc; box(B, 'x', 0, x0, yTop - (r + 1) * px, 0.114, x1, yTop - r * px, 0.121, 0xffffff, { ao: 1 }); tag(v0, 4, 0);
          c = e + 1;
        }
      }
      cx += (w + 1) * px;
    }
  }
  // 腕（そで）と手
  for (const [sx, grp] of [[-1, 3], [1, 4]]) {
    const ax = sx * 0.3;
    v0 = bt.vc; box(B, 'x', 0, ax - 0.09, 1.0, -0.09, ax + 0.09, 1.42, 0.09, W, { ao: 0.9 }); tag(v0, 0, grp);
    v0 = bt.vc; box(B, 'x', 0, ax - 0.085, 0.84, -0.085, ax + 0.085, 1.0, 0.085, W, { ao: 0.92 }); tag(v0, 2, grp);
    if (hunter && sx < 0) { v0 = bt.vc; box(B, 'x', 0, ax - 0.096, 1.2, -0.096, ax + 0.096, 1.29, 0.096, 0xd41a1a, { ao: 1 }); tag(v0, 4, grp); }
  }
  // 頭（肌）と髪
  v0 = bt.vc; box(B, 'x', 0, -0.2, 1.42, -0.2, 0.2, 1.82, 0.2, W, { ao: 0.95 }); tag(v0, 2, 0);
  v0 = bt.vc; box(B, 'x', 0, -0.207, 1.73, -0.207, 0.207, 1.84, 0.207, W, { ao: 1 }); tag(v0, 3, 0);
  if (!hunter) {
    v0 = bt.vc; box(B, 'x', 0, -0.207, 1.5, 0.12, 0.207, 1.74, 0.207, W, { ao: 1 }); tag(v0, 3, 0);
    v0 = bt.vc; box(B, 'x', 0, -0.207, 1.69, -0.209, 0.207, 1.74, -0.19, W, { ao: 1 }); tag(v0, 3, 0);
    // 目（白目＋黒目）
    for (const sx of [-1, 1]) {
      v0 = bt.vc; box(B, 'x', 0, sx * 0.045, 1.6, -0.206, sx * 0.12, 1.65, -0.2, 0xf4f4f4, { ao: 1 }); tag(v0, 4, 0);
      v0 = bt.vc; box(B, 'x', 0, sx * 0.045, 1.6, -0.209, sx * 0.08, 1.65, -0.204, 0x2a3550, { ao: 1 }); tag(v0, 4, 0);
    }
    v0 = bt.vc; box(B, 'x', 0, -0.05, 1.51, -0.205, 0.05, 1.535, -0.199, 0x9a5a4a, { ao: 1 }); tag(v0, 4, 0);
  } else {
    v0 = bt.vc; box(B, 'x', 0, -0.207, 1.66, 0.15, 0.207, 1.74, 0.207, W, { ao: 1 }); tag(v0, 3, 0);
    // サングラス
    v0 = bt.vc; box(B, 'x', 0, -0.19, 1.585, -0.214, 0.19, 1.665, -0.199, 0x050507, { ao: 1 }); tag(v0, 4, 0);
    for (const sx of [-1, 1]) { v0 = bt.vc; box(B, 'x', 0, sx * 0.2, 1.62, -0.2, sx * 0.21, 1.65, 0.05, 0x050507, { ao: 1 }); tag(v0, 4, 0); }
    v0 = bt.vc; box(B, 'x', 0, -0.055, 1.505, -0.205, 0.055, 1.525, -0.199, 0x6a3a32, { ao: 1 }); tag(v0, 4, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(bt.p.out(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(bt.n.out(), 3));
  g.setAttribute('color', new THREE.BufferAttribute(bt.c.out(), 3));
  g.setAttribute('aPart', new THREE.BufferAttribute(bt.u.out(), 2));
  g.setIndex(new THREE.BufferAttribute(bt.i.out(), 1));
  g.computeBoundingSphere();
  return g;
}
// 歩く時の手足の動き。見た目の材質と、高画質の影づけ(GTAO)の下描きで、同じ計算を使う
// （下描きだけ直立のままだと、透明の足の影が出る。人じゃない物は aPart が 0 なので、形は変わらない）
function walkVertex(sh) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec2 aPart; attribute vec2 iWalk;')
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float cAng = 0.0; float cPy = 0.0;
      {
        float grp = aPart.y; float sw = sin(iWalk.x) * iWalk.y;
        if (grp > 0.5) { cAng = grp < 1.5 ? sw : (grp < 2.5 ? -sw : (grp < 3.5 ? -sw * 0.85 : sw * 0.85)); cPy = grp < 2.5 ? 0.88 : 1.38; }
        float cc = cos(cAng), ss = sin(cAng);
        objectNormal = vec3(objectNormal.x, objectNormal.y * cc - objectNormal.z * ss, objectNormal.y * ss + objectNormal.z * cc);
      }`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        float cc = cos(cAng), ss = sin(cAng);
        vec3 pp = transformed - vec3(0.0, cPy, 0.0);
        transformed = vec3(pp.x, pp.y * cc - pp.z * ss, pp.y * ss + pp.z * cc) + vec3(0.0, cPy, 0.0);
      }`);
}
function buildPeopleMeshes() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    walkVertex(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 iShirt; attribute vec3 iPants; attribute vec3 iSkin; attribute vec3 iHair;')
      .replace('#include <color_vertex>', `#include <color_vertex>
        vec3 pc = aPart.x < 0.5 ? iShirt : (aPart.x < 1.5 ? iPants : (aPart.x < 2.5 ? iSkin : (aPart.x < 3.5 ? iHair : vec3(1.0))));
        vColor.rgb *= pc;`);
  };
  mat.customProgramCacheKey = () => 'people1';
  const half = CROWD_MAX >> 1;
  crowd.people = [];
  for (const female of [false, true]) {
    const g = personGeometry(female);
    for (const a of ['iShirt', 'iPants', 'iSkin', 'iHair']) g.setAttribute(a, new THREE.InstancedBufferAttribute(new Float32Array(half * 3), 3));
    const w = new THREE.InstancedBufferAttribute(new Float32Array(half * 2), 2); w.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iWalk', w);
    const m = new THREE.InstancedMesh(g, mat, half);
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(m);
    crowd.people.push(m);
  }
  // 足元の影
  const sg = new THREE.PlaneGeometry(1, 1); sg.rotateX(-Math.PI / 2);
  const sm = new THREE.MeshBasicMaterial({ map: TEX.blobShadow, transparent: true, depthWrite: false, ...layerUp(9), color: 0x000000 });
  sm.color.setRGB(1, 1, 1);
  crowd.shadow = new THREE.InstancedMesh(sg, sm, CROWD_MAX);
  crowd.shadow.frustumCulled = false;
  crowd.shadow.renderOrder = 1;
  crowd.shadow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(crowd.shadow);
}
function losClear(f, x0, z0, x1, z1) {
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 0.5);
  for (let i = 1; i <= n; i++) { const t = i / n; if (cellCode(f, lerp(x0, x1, t), lerp(z0, z1, t)) !== C_WALK) return false; }
  return true;
}
function npcRetarget(n) {
  const list = crowd.spots[n.f];
  for (let t = 0; t < 6; t++) {
    const sp = list[Math.floor(Math.random() * list.length)];
    const d = Math.hypot(sp[0] - n.x, sp[1] - n.z);
    if (d < 3 || d > 70) continue;
    if (losClear(n.f, n.x, n.z, sp[0], sp[1])) { n.tx = sp[0]; n.tz = sp[1]; return true; }
  }
  n.wait = 0.8 + Math.random() * 1.5;
  return false;
}
// 遠くの人を、プレイヤーの近く（見えにくい距離）に置き直して、まわりを常ににぎやかにする
let crowdCursor = 0;
function crowdRelocate(n, cx, cz, pf, minD) {
  const f = Math.random() < 0.7 ? pf : Math.floor(Math.random() * 3);
  const list = n.idle ? crowd.shopSpots[f] : crowd.spots[f];
  if (!list.length) return;
  const lo = minD === undefined ? 30 : minD;
  for (let t = 0; t < 40; t++) {
    const sp = list[Math.floor(Math.random() * list.length)];
    const d = Math.hypot(sp[0] - cx, sp[1] - cz);
    if (d < lo || d > 70) continue;
    n.f = f; n.x = sp[0]; n.z = sp[1]; n.tx = sp[0]; n.tz = sp[1];
    n.wait = Math.random() * 2;
    return;
  }
}
// ゲーム開始時など：全員をまとめてプレイヤーのまわりに配置する
function crowdScatter(cx, cz, pf) {
  for (const n of crowd.list) {
    crowdRelocate(n, cx, cz, pf, 5);
    if (!n.idle) { n.wait = Math.random() * 1.5; n.x += (Math.random() - 0.5) * 0.8; n.z += (Math.random() - 0.5) * 0.8; if (cellCode(n.f, n.x, n.z) !== C_WALK) { n.x = n.tx; n.z = n.tz; } }
    n.yaw = Math.random() * Math.PI * 2;
  }
}
function updateCrowd(dt) {
  const active = Math.min(CROWD_MAX, Q().crowd);
  const cx = camera.position.x, cz = camera.position.z;
  const pf = player.ride ? player.ride.from : player.f;
  for (let k = 0; k < 8 && active > 0; k++) {
    crowdCursor = (crowdCursor + 1) % active;
    const n = crowd.list[crowdCursor];
    const d = Math.hypot(n.x - cx, n.z - cz);
    if (d > 88 || (n.f !== pf && d > 60 && Math.random() < 0.5)) crowdRelocate(n, cx, cz, pf);
  }
  for (let i = 0; i < active; i++) {
    const n = crowd.list[i];
    let moving = false;
    if (n.idle) {
      n.wait -= dt;
      if (n.wait <= 0) { n.wait = 3 + Math.random() * 6; n.yawT = n.yaw + (Math.random() - 0.5) * 2.4; }
      if (n.yawT !== undefined) n.yaw += (n.yawT - n.yaw) * Math.min(1, dt * 2);
    } else if (n.wait > 0) {
      n.wait -= dt;
      if (n.wait <= 0 && Math.hypot(n.tx - n.x, n.tz - n.z) < 0.6) npcRetarget(n);
    } else {
      const dx = n.tx - n.x, dz = n.tz - n.z, d = Math.hypot(dx, dz);
      if (d < 0.45) { n.wait = 0.6 + Math.random() * 3.5; }
      else {
        let sp = n.speed;
        if (n.f === player.f && !player.ride) {
          const pd = Math.hypot(player.x - n.x, player.z - n.z);
          if (pd < 1.3) sp *= 0.25;
        }
        const st = Math.min(d, sp * dt);
        const nx = n.x + (dx / d) * st, nz = n.z + (dz / d) * st;
        if (cellCode(n.f, nx, nz) !== C_WALK) { npcRetarget(n); }
        else {
          n.x = nx; n.z = nz;
          const ty = Math.atan2(-dx, -dz);
          let dy = ty - n.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
          n.yaw += dy * Math.min(1, dt * 8);
          n.phase += st * 2.6;
          moving = true;
        }
      }
    }
    const sc = n.scale, y = LEVEL[n.f] + floorOff(n.f, n.x, n.z);
    n.amp += ((moving ? 0.48 : 0) - n.amp) * Math.min(1, dt * 6);
    const bob = Math.abs(Math.sin(n.phase)) * 0.03 * sc * (n.amp / 0.48);
    const m = crowd.people[i & 1], k = i >> 1;
    _dummy.position.set(n.x, y + bob, n.z); _dummy.rotation.set(0, n.yaw, 0); _dummy.scale.setScalar(sc); _dummy.updateMatrix();
    m.setMatrixAt(k, _dummy.matrix);
    m.geometry.attributes.iWalk.setXY(k, n.phase, n.amp);
    _dummy.position.set(n.x, y + 0.012, n.z); _dummy.rotation.set(0, n.yaw, 0); _dummy.scale.set(0.62 * sc, 1, 0.5 * sc); _dummy.updateMatrix();
    crowd.shadow.setMatrixAt(i, _dummy.matrix);
  }
  crowd.people[0].count = (active + 1) >> 1; crowd.people[1].count = active >> 1;
  for (const m of crowd.people) { m.instanceMatrix.needsUpdate = true; m.geometry.attributes.iWalk.needsUpdate = true; }
  crowd.shadow.count = active; crowd.shadow.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------
// 16. 噴水のしぶき
// ---------------------------------------------------------
const spray = { pts: null, pos: null, vel: null, n: 1040, jet: null, rip: null, ripT: null };
// 噴き出し口：16本のアーチ（外から内へ）＋球のまわりの8本の縦の噴水
function sprayNozzle(i) {
  const F = FOUNTAIN, cx = PLAZA.cx, cz = PLAZA.cz;
  if (i < 16 * 46) {
    const k = i % 16, a = (k / 16) * TAU;
    return { x: cx + Math.cos(a) * F.jetR, y: F.WY + 0.05, z: cz + Math.sin(a) * F.jetR, vx: -Math.cos(a), vz: -Math.sin(a), kind: 0 };
  }
  const k = i % 8, a = (k / 8) * TAU + 0.2;
  return { x: cx + Math.cos(a) * 1.58, y: 0.64, z: cz + Math.sin(a) * 1.58, vx: Math.cos(a), vz: Math.sin(a), kind: 1 };
}
function buildSpray() {
  const g = new THREE.BufferGeometry();
  spray.pos = new Float32Array(spray.n * 3);
  spray.vel = new Float32Array(spray.n * 3);
  spray.jet = [];
  for (let i = 0; i < spray.n; i++) { spray.jet.push(sprayNozzle(i)); resetDrop(i, Math.random() * 0.9); }
  g.setAttribute('position', new THREE.BufferAttribute(spray.pos, 3));
  g.attributes.position.setUsage(THREE.DynamicDrawUsage);
  const m = new THREE.PointsMaterial({ color: 0xf2f9ff, map: TEX.drop, size: 0.075, transparent: true, opacity: 0.8, depthWrite: false, sizeAttenuation: true });
  m.color.multiplyScalar(1.6);
  spray.pts = new THREE.Points(g, m);
  spray.pts.frustumCulled = false;
  scene.add(spray.pts);
  // 着水点の波紋
  const rg = new THREE.PlaneGeometry(1, 1); rg.rotateX(-Math.PI / 2);
  const rm = new THREE.MeshBasicMaterial({ map: TEX.ripple, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffffff });
  spray.rip = new THREE.InstancedMesh(rg, rm, 48);
  spray.rip.frustumCulled = false;
  spray.rip.renderOrder = 3;
  spray.ripT = [];
  for (let i = 0; i < 48; i++) spray.ripT.push({ t: Math.random(), x: 0, z: 0, s: 1 });
  for (let i = 0; i < 48; i++) placeRipple(i);
  spray.rip.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(48 * 3), 3);
  scene.add(spray.rip);
}
function placeRipple(i) {
  const r = spray.ripT[i], F = FOUNTAIN;
  if (i < 32) { const a = ((i % 16) / 16) * TAU + (Math.random() - 0.5) * 0.08, rr = F.landR + (Math.random() - 0.5) * 0.3; r.x = PLAZA.cx + Math.cos(a) * rr; r.z = PLAZA.cz + Math.sin(a) * rr; r.s = 0.9 + Math.random() * 0.5; }
  else { const a = Math.random() * TAU, rr = 2.0 + Math.random() * 0.4; r.x = PLAZA.cx + Math.cos(a) * rr; r.z = PLAZA.cz + Math.sin(a) * rr; r.s = 0.6 + Math.random() * 0.4; }
}
function resetDrop(i, age) {
  const j = spray.jet[i], F = FOUNTAIN;
  let vh, vy;
  if (j.kind === 0) { vy = 3.75 + (Math.random() - 0.5) * 0.18; const t = 2 * vy / 9.8; vh = (F.jetR - F.landR) / t * (0.97 + Math.random() * 0.06); }
  else { vy = 4.6 + Math.random() * 0.5; vh = 0.25 + Math.random() * 0.12; }
  const jx = (Math.random() - 0.5) * 0.04, jz = (Math.random() - 0.5) * 0.04;
  spray.pos[i * 3] = j.x + jx; spray.pos[i * 3 + 1] = j.y; spray.pos[i * 3 + 2] = j.z + jz;
  spray.vel[i * 3] = j.vx * vh + jx; spray.vel[i * 3 + 1] = vy; spray.vel[i * 3 + 2] = j.vz * vh + jz;
  if (age) { for (let k = 0; k < 3; k++) spray.pos[i * 3 + k] += spray.vel[i * 3 + k] * age; spray.pos[i * 3 + 1] -= 4.9 * age * age; spray.vel[i * 3 + 1] -= 9.8 * age; }
}
const _rd = new THREE.Object3D();
function updateSpray(dt) {
  if (!spray.pts) return;
  const near = Math.hypot(camera.position.x - PLAZA.cx, camera.position.z - PLAZA.cz) < 140;
  const water = !isXmas();   // クリスマスの間は、噴水の上が雪の舞台になる
  const on = Q().spray && near && water;
  spray.pts.visible = on;
  spray.rip.visible = near && water;
  if (near && water) {
    for (let i = 0; i < 48; i++) {
      const r = spray.ripT[i];
      r.t += dt * (i < 32 ? 1.25 : 0.9);
      if (r.t >= 1) { r.t -= 1; placeRipple(i); }
      const sc = (0.15 + r.t * 0.85) * r.s, fade = (1 - r.t) * (1 - r.t) * 0.55;
      _rd.position.set(r.x, FOUNTAIN.WY + 0.006, r.z); _rd.scale.set(sc, 1, sc); _rd.updateMatrix();
      spray.rip.setMatrixAt(i, _rd.matrix);
      spray.rip.instanceColor.setXYZ(i, fade, fade, fade);
    }
    spray.rip.instanceMatrix.needsUpdate = true; spray.rip.instanceColor.needsUpdate = true;
  }
  if (!on) return;
  const n = settings.quality === 'high' ? spray.n : Math.floor(spray.n * 0.6);
  spray.pts.geometry.setDrawRange(0, n);
  for (let i = 0; i < n; i++) {
    spray.vel[i * 3 + 1] -= 9.8 * dt;
    spray.pos[i * 3] += spray.vel[i * 3] * dt;
    spray.pos[i * 3 + 1] += spray.vel[i * 3 + 1] * dt;
    spray.pos[i * 3 + 2] += spray.vel[i * 3 + 2] * dt;
    if (spray.pos[i * 3 + 1] < FOUNTAIN.WY || (spray.jet[i].kind === 1 && spray.vel[i * 3 + 1] < 0 && spray.pos[i * 3 + 1] < 1.0 && Math.hypot(spray.pos[i * 3] - PLAZA.cx, spray.pos[i * 3 + 2] - PLAZA.cz) < 1.95)) resetDrop(i, 0);
  }
  spray.pts.geometry.attributes.position.needsUpdate = true;
}
// ---------------------------------------------------------
// 16b. リアル描画（床の光の焼き込み・床の映り込み・環境光・後処理）
// ---------------------------------------------------------
// 床に焼き込む光（R=明るさ×陰、G=日だまり、B=天窓からの昼光）
const SURF = {
  lm: { value: null },
  lmLv: { value: new THREE.Vector3(LEVEL[0], LEVEL[1], LEVEL[2]) },
  lmBox: { value: new THREE.Vector4(GX0, GZ0, GW * CELL, GH * CELL) },
  sunCol: { value: new THREE.Color(1.0, 0.9, 0.74).multiplyScalar(2.1) },
  lmOn: { value: 1 },
};
// 床の映り込み（「高」だけ）
const REFL = {
  on: false, rt: null, cam: new THREE.PerspectiveCamera(), y: 0,
  dummy: null,
  uni: { tRefl: { value: null }, uReflMat: { value: new THREE.Matrix4() }, uReflY: { value: -999 }, uReflOn: { value: 0 } },
};
const WATER_T = { value: 0 };

// 材質の計算式に「焼き込みの光」と「映り込み」を足す
function patchSurface(mat, o) {
  const refl = o.refl || 0;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uLM = SURF.lm; sh.uniforms.uLMLv = SURF.lmLv; sh.uniforms.uLMBox = SURF.lmBox; sh.uniforms.uSunCol = SURF.sunCol; sh.uniforms.uLMOn = SURF.lmOn;
    if (refl > 0) { Object.assign(sh.uniforms, REFL.uni); sh.uniforms.uReflStr = { value: refl }; }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying float vWNy;\n' + (refl > 0 ? 'uniform mat4 uReflMat;\nvarying vec4 vReflUv;\n' : ''))
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 wp4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4;
        #endif
        wp4 = modelMatrix * wp4;
        vWPos = wp4.xyz;
        vWNy = normalize((modelMatrix * vec4(objectNormal, 0.0)).xyz).y;
        ${refl > 0 ? 'vReflUv = uReflMat * wp4;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying float vWNy;
        uniform sampler2D uLM; uniform vec3 uLMLv; uniform vec4 uLMBox; uniform vec3 uSunCol; uniform float uLMOn;
        ${refl > 0 ? 'uniform sampler2D tRefl; uniform float uReflY; uniform float uReflOn; uniform float uReflStr; varying vec4 vReflUv;' + SAFE_COL : ''}
        float floorIndex() {
          if (vWNy < 0.85) return -1.0;
          if (abs(vWPos.y - uLMLv.x) < 0.035) return 0.0;
          if (abs(vWPos.y - uLMLv.y) < 0.035) return 1.0;
          if (abs(vWPos.y - uLMLv.z) < 0.035) return 2.0;
          return -1.0;
        }`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        float fIdx = floorIndex();
        if (fIdx >= 0.0 && uLMOn > 0.5) {
          vec2 lu = vec2((vWPos.x - uLMBox.x) / uLMBox.z, ((vWPos.z - uLMBox.y) / uLMBox.w + fIdx) / 3.0);
          vec4 lmv = texture2D(uLM, lu);
          float L = lmv.r * 2.0;
          reflectedLight.directDiffuse *= L;
          reflectedLight.indirectDiffuse *= L;
          reflectedLight.directDiffuse += diffuseColor.rgb * uSunCol * lmv.g;
          reflectedLight.indirectSpecular *= mix(1.0, clamp(L, 0.0, 1.2), 0.65);
          reflectedLight.directSpecular += uSunCol * lmv.g * 0.04;
        } else if (uLMOn > 0.5) {
          float fz = vWPos.y < uLMLv.y - 0.3 ? 0.0 : (vWPos.y < uLMLv.z - 0.3 ? 1.0 : 2.0);
          vec2 lu2 = vec2((vWPos.x - uLMBox.x) / uLMBox.z, ((vWPos.z - uLMBox.y) / uLMBox.w + fz) / 3.0);
          float zbv = texture2D(uLM, lu2).a * 2.0;
          reflectedLight.directDiffuse *= zbv;
          reflectedLight.indirectDiffuse *= zbv;
        }`)
      .replace('#include <opaque_fragment>', (refl > 0 ? `
        if (uReflOn > 0.5 && fIdx >= 0.0 && abs(vWPos.y - uReflY) < 0.035) {
          vec2 ruv = vReflUv.xy / vReflUv.w + (normal.xy - nonPerturbedNormal.xy) * 0.035;
          float NdV = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          float fres = 0.045 + 0.955 * pow(1.0 - NdV, 5.0);
          float lod = clamp(roughnessFactor * 7.0 + 0.6, 0.0, 6.0);
          vec3 rc = safeCol(textureLod(tRefl, ruv, lod).rgb);
          float k = clamp((fres * 0.85 + 0.1) * uReflStr * (1.2 - roughnessFactor * 1.7), 0.0, 0.7);
          outgoingLight = mix(outgoingLight, rc, k);
        }
      ` : '') + '#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'surf' + refl;
}

// 噴水の水面（2枚の波を重ねて動かす）
function makeWaterMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x2f6f7e, roughness: 0.04, metalness: 0.0, normalMap: TEX.waterN, normalScale: new THREE.Vector2(0.35, 0.35), transparent: true, opacity: 0.9, envMapIntensity: 1.8, depthWrite: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWT = WATER_T;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWT;')
      .replace('#include <normal_fragment_maps>', `
        vec3 n1 = texture2D(normalMap, vNormalMapUv * 1.0 + vec2(uWT * 0.031, uWT * 0.017)).xyz * 2.0 - 1.0;
        vec3 n2 = texture2D(normalMap, vNormalMapUv * 1.9 + vec2(-uWT * 0.022, uWT * 0.039)).xyz * 2.0 - 1.0;
        vec3 mapN = normalize(vec3(n1.xy + n2.xy, n1.z * n2.z));
        mapN.xy *= normalScale;
        normal = normalize(tbn * mapN);`);
  };
  m.customProgramCacheKey = () => 'water1';
  return m;
}

// ---- 床の光を計算して焼き込む ----
function boxBlur(a, W, H, r, tmp) {
  if (r < 1) return;
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < H; y++) {
    const o = y * W; let s = 0;
    for (let x = -r; x <= r; x++) s += a[o + clamp(x, 0, W - 1)];
    for (let x = 0; x < W; x++) { tmp[o + x] = s * inv; s += a[o + Math.min(W - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; }
  }
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[clamp(y, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) { a[y * W + x] = s * inv; s += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x]; }
  }
}
// 床以外（壁・棚・商品）の明るさ。お店の中は明るく、ゲーセン・映画館は暗い
function zoneBoost(z) {
  if (z >= 100) {
    const u = units[z - 100];
    if (!u) return 1;
    if (u.type === 'shop') return 1.32;
    return ({ game: 1.0, cinema: 0.62, food: 1.12, super: 1.22, elec: 1.25, books: 1.15 })[u.kind] || 1.15;
  }
  if (z === Z_WC) return 1.12;
  return 1.0;
}
function zoneLight(z) {
  if (z >= 100) {
    const u = units[z - 100];
    if (!u) return 1;
    if (u.type === 'shop') return 1.2;
    return ({ game: 0.85, cinema: 0.55, food: 1.06, super: 1.12, elec: 1.14, books: 1.08 })[u.kind] || 1.08;
  }
  if (z === Z_EVHALL) return 0.94;
  return 1.0;
}
// 天窓の骨組み（日だまりに細い影を落とす）
function skyBar(x, z) {
  const fr = (v, p) => { const t = v / p; return t - Math.floor(t); };
  if (z > 22 && z < 30 && x > 75 && x < 377) return fr(x - 76, 2.4) < 0.11 || Math.abs(z - 26) < 0.12;
  if (z > 78 && z < 86 && x > 145 && x < 377) return fr(x - 146, 2.4) < 0.11 || Math.abs(z - 82) < 0.12;
  if (x > 383 && x < 401) return fr(z - 30, 2.4) < 0.11;
  const dx = x - PLAZA.cx, dz = z - PLAZA.cz, r = Math.hypot(dx, dz);
  if (r < 19) { const a = Math.atan2(dz, dx) / (Math.PI * 2 / 12); return Math.abs(r - 9) < 0.15 || Math.abs(a - Math.round(a)) * (Math.PI * 2 / 12) * r < 0.08; }
  return false;
}
const SUN_DIR = (() => { const el = 62 * Math.PI / 180, az = 25 * Math.PI / 180, t = 1 / Math.tan(el); return { tx: -t * Math.sin(az), tz: t * Math.cos(az) }; })();
function bakeFloorLight() {
  const W = GW, H = GH, N = W * H, W2 = W >> 1, H2 = H >> 1;
  const out = new Uint8Array(W2 * H2 * 3 * 4);
  const sky = new Uint8Array(N);
  for (const sh of publicShapes(2, 'roof')) for (const h of sh.holes) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const p of h) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    const i0 = Math.max(0, Math.floor((x0 - GX0) / CELL)), i1 = Math.min(W - 1, Math.ceil((x1 - GX0) / CELL));
    const k0 = Math.max(0, Math.floor((z0 - GZ0) / CELL)), k1 = Math.min(H - 1, Math.ceil((z1 - GZ0) / CELL));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      const x = GX0 + (i + 0.5) * CELL, z = GZ0 + (k + 0.5) * CELL;
      if (pip(x, z, h)) sky[k * W + i] = 1;
    }
  }
  const zb = new Float32Array(N), dist = new Float32Array(N), base = new Float32Array(N), sun = new Float32Array(N), day = new Float32Array(N), tmp = new Float32Array(N);
  const { tx, tz } = SUN_DIR;
  const S2 = Math.SQRT2;
  for (let f = 0; f < FLOORS; f++) {
    const G = GRID[f], Z = ZONE[f];
    for (let i = 0; i < N; i++) dist[i] = G[i] === C_SOLID ? 0 : 1e6;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; let d = dist[i]; if (d === 0) continue;
      if (x > 0) d = Math.min(d, dist[i - 1] + 1);
      if (y > 0) { d = Math.min(d, dist[i - W] + 1); if (x > 0) d = Math.min(d, dist[i - W - 1] + S2); if (x < W - 1) d = Math.min(d, dist[i - W + 1] + S2); }
      dist[i] = d;
    }
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x; let d = dist[i]; if (d === 0) continue;
      if (x < W - 1) d = Math.min(d, dist[i + 1] + 1);
      if (y < H - 1) { d = Math.min(d, dist[i + W] + 1); if (x < W - 1) d = Math.min(d, dist[i + W + 1] + S2); if (x > 0) d = Math.min(d, dist[i + W - 1] + S2); }
      dist[i] = d;
    }
    for (let i = 0; i < N; i++) { base[i] = zoneLight(Z[i]); zb[i] = zoneBoost(Z[i]); }
    // 映画館の中は場所ごとに明るさを変える
    if (f === CIN.f) {
      const cu = units.find((u) => u.type === 'anchor' && u.kind === 'cinema' && u.f === CIN.f);
      if (cu) {
        const zid = 100 + cu.id;
        const i0 = Math.max(0, Math.floor((cu.x0 - GX0) / CELL)), i1 = Math.min(W - 1, Math.ceil((cu.x1 - GX0) / CELL));
        const k0 = Math.max(0, Math.floor((cu.z0 - GZ0) / CELL)), k1 = Math.min(H - 1, Math.ceil((cu.z1 - GZ0) / CELL));
        for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
          const id = k * W + i;
          if (Z[id] !== zid) continue;
          const L = cinLight(GX0 + (i + 0.5) * CELL, GZ0 + (k + 0.5) * CELL);
          base[id] = L[0]; zb[id] = L[1];
        }
      }
    }
    boxBlur(base, W, H, 3, tmp);
    // 壁の上は区画が0なので、まわりの区画の明るさを広げてから使う
    for (let i = 0; i < N; i++) if (G[i] === C_SOLID) zb[i] = -1;
    for (let pass = 0; pass < 3; pass++) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x; if (zb[i] >= 0) continue;
      let sum = 0, c = 0; for (const j of [i - 1, i + 1, i - W, i + W]) if (zb[j] >= 0) { sum += zb[j]; c++; }
      if (c) zb[i] = sum / c + 1e-4;
    }
    for (let i = 0; i < N; i++) if (zb[i] < 0) zb[i] = 1;
    boxBlur(zb, W, H, 2, tmp);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, c = G[i];
      if (c === C_SOLID || c === C_VOID) { sun[i] = 0; day[i] = 0; continue; }
      const wx = GX0 + (x + 0.5) * CELL, wz = GZ0 + (y + 0.5) * CELL;
      let open = sky[i];
      for (let k = f + 1; k < FLOORS && open; k++) if (GRID[k][i] !== C_VOID) open = 0;
      day[i] = open;
      let s = 1;
      for (const hh of [0.3, 0.8, 1.6, 2.6]) { const id = cellIdx(wx + tx * hh, wz + tz * hh); if (id < 0 || G[id] === C_SOLID) { s = 0; break; } }
      for (let k = f + 1; k < FLOORS && s; k++) { const hk = LEVEL[k] - LEVEL[f], id = cellIdx(wx + tx * hk, wz + tz * hk); if (id < 0 || GRID[k][id] !== C_VOID) s = 0; }
      if (s) { const hr = ROOF - LEVEL[f], sx = wx + tx * hr, sz = wz + tz * hr, id = cellIdx(sx, sz); if (id < 0 || !sky[id]) s = 0; else if (skyBar(sx, sz)) s = 0.2; }
      sun[i] = s;
    }
    boxBlur(day, W, H, 20, tmp); boxBlur(day, W, H, 20, tmp);
    boxBlur(sun, W, H, 1, tmp);
    const dayK = [0.6, 0.8, 1.0][f];
    for (let y2 = 0; y2 < H2; y2++) for (let x2 = 0; x2 < W2; x2++) {
      let L = 0, S = 0, D = 0, Zb = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const i = (y2 * 2 + dy) * W + x2 * 2 + dx;
        const dm = dist[i] * CELL;
        const ao = (1 - 0.34 * Math.exp(-dm / 0.32)) * (1 - 0.13 * Math.exp(-dm / 1.6));
        const dd = Math.min(1, day[i] * 1.6) * dayK;
        L += base[i] * ao * (0.9 + 0.45 * dd); S += sun[i]; D += dd; Zb += zb[i];
      }
      const o = ((f * H2 + y2) * W2 + x2) * 4;
      out[o] = clamp(L / 8, 0, 1) * 255; out[o + 1] = clamp(S / 4, 0, 1) * 255; out[o + 2] = clamp(D / 4, 0, 1) * 255; out[o + 3] = clamp(Zb / 8, 0, 1) * 255;
    }
  }
  const t = new THREE.DataTexture(out, W2, H2 * 3, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  SURF.lm.value = t;
  LIGHTMAP_SUN = out;
}
let LIGHTMAP_SUN = null;

// ---- モールの中を360度撮影して、その光で全体を照らす ----
function captureEnvironment() {
  const cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cc = new THREE.CubeCamera(0.3, 420, cubeRT);
  cc.position.set(PLAZA.cx, LEVEL[1] + 2.4, PLAZA.cz + 12);
  scene.add(cc);
  const pm = new THREE.PMREMGenerator(renderer);
  const tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  // 1回だけ撮影する（何度も重ねると白い壁の反射で光が増えすぎる）
  const prev = scene.environment;
  scene.environment = null;
  const hid = [themeState.lights, themeState.snow].filter(Boolean);
  for (const o of hid) o.visible = false;
  cc.update(renderer, scene);
  for (const o of hid) o.visible = true;
  const env = pm.fromCubemap(cubeRT.texture).texture;
  if (prev && prev !== RENDER.roomEnv) prev.dispose();
  scene.environment = env;
  scene.environmentIntensity = RENDER.envK;
  renderer.toneMapping = tone;
  pm.dispose(); cubeRT.dispose(); scene.remove(cc);
  pzCapture(); mlCapture();
}

// ---- 後処理（隅の陰・光のにじみ・色の仕上げ） ----
// こわれた色（計算できない値・明るすぎる値）を直す。1点でも残ると、光のにじみで大きな黒い四角に広がってしまう
const SAFE_COL = `
    float safeV(float v) { return (v > 0.0 && v < 60000.0) ? min(v, 64.0) : 0.0; }
    vec3 safeCol(vec3 c) { return vec3(safeV(c.r), safeV(c.g), safeV(c.b)); }
`;
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 0.22 }, uGrain: { value: 0.022 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform float uVig; uniform float uGrain; varying vec2 vUv;
    ${SAFE_COL}
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      c.rgb = safeCol(c.rgb);
      vec2 d = vUv - 0.5;
      float v = 1.0 - uVig * smoothstep(0.18, 0.85, dot(d, d) * 2.2);
      float n = fract(sin(dot(vUv * 1024.0 + fract(uTime) * 91.7, vec2(12.9898, 78.233))) * 43758.5453);
      vec3 col = c.rgb * v * (1.0 + (n - 0.5) * uGrain);
      gl_FragColor = vec4(col, c.a);
    }`,
};
const RENDER = { envK: 0.5, composer: null, gtao: null, bloom: null, grade: null, roomEnv: null, built: '' };
function disposeComposer() {
  if (!RENDER.composer) return;
  for (const p of RENDER.composer.passes) if (p.dispose) p.dispose();
  RENDER.composer.renderTarget1.dispose(); RENDER.composer.renderTarget2.dispose();
  RENDER.composer = null; RENDER.gtao = null; RENDER.bloom = null; RENDER.grade = null;
}
function buildComposer() {
  disposeComposer();
  const q = Q();
  if (!q.post) { RENDER.built = settings.quality; return; }
  const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
  const isGL2 = renderer.capabilities.isWebGL2;
  const rt = new THREE.WebGLRenderTarget(sz.x, sz.y, { type: THREE.HalfFloatType, samples: isGL2 ? q.msaa : 0 });
  const comp = new EffectComposer(renderer, rt);
  comp.setPixelRatio(renderer.getPixelRatio());
  comp.setSize(window.innerWidth, window.innerHeight);
  comp.addPass(new RenderPass(scene, camera));
  if (q.ao) {
    const g = new GTAOPass(scene, camera, sz.x, sz.y);
    const ss = g.setSize.bind(g);
    g.setSize = (w, h) => ss(Math.max(1, Math.ceil(w * q.aoScale)), Math.max(1, Math.ceil(h * q.aoScale)));
    g.setSize(sz.x, sz.y);
    const ov = g.overrideVisibility.bind(g);
    g.overrideVisibility = function () { ov(); this.scene.traverse((o) => { if (o.material && (o.material.transparent || o.material.isMeshBasicMaterial)) o.visible = false; }); };
    g.normalMaterial.onBeforeCompile = walkVertex;   // 影づけの下描きでも、人の手足を歩くポーズにする
    g.updateGtaoMaterial({ radius: 0.85, distanceExponent: 1.4, thickness: 1.4, distanceFallOff: 1.0, scale: 1.1, samples: q.aoSamples, screenSpaceRadius: false });
    g.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, radiusExponent: 1, rings: 2, samples: 16 });
    g.blendIntensity = 1.0;
    comp.addPass(g);
    // 広場の細かい物（商品・葉・枝）は、影を焼き込んであるので下描きに入れない（軽くするため）。広場の中では、影が二重にならないように弱める
    const gr = g.render.bind(g); g.render = (...a) => { g.blendIntensity = ML.on ? 0.25 : PZ.on ? THREE.MathUtils.clamp((Math.hypot(camera.position.x - 188, camera.position.z - 46) - 36) / 20, 0.25, 1) : 1; const k = camera.layers.mask; camera.layers.disable(1); camera.layers.disable(3); gr(...a); camera.layers.mask = k; };
    RENDER.gtao = g;
  }
  if (q.bloom) {
    const b = new UnrealBloomPass(new THREE.Vector2(sz.x, sz.y), 0.38, 0.55, 2.0);
    // にじみを作る前に、こわれた色を取りのぞく
    const hp = b.materialHighPassFilter;
    hp.fragmentShader = hp.fragmentShader.replace('void main() {', SAFE_COL + 'void main() {').replace('vec4 texel = texture2D( tDiffuse, vUv );', 'vec4 texel = texture2D( tDiffuse, vUv ); texel = vec4( safeCol( texel.rgb ), 1.0 );');
    comp.addPass(b);
    RENDER.bloom = b;
  }
  const gp = new ShaderPass(GradeShader);
  comp.addPass(gp);
  RENDER.grade = gp;
  comp.addPass(new OutputPass());
  RENDER.composer = comp;
  RENDER.built = settings.quality;
}
function resizeRender() {
  if (RENDER.composer) { RENDER.composer.setPixelRatio(renderer.getPixelRatio()); RENDER.composer.setSize(window.innerWidth, window.innerHeight); }
  if (REFL.rt) {
    const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
    const k = REFL.on ? 0.5 : Q().reflPz || 0.4;
    REFL.rt.setSize(Math.max(2, Math.floor(sz.x * k)), Math.max(2, Math.floor(sz.y * k)));
  }
}
function setupReflection() {
  const q = Q();
  REFL.on = !!q.refl;
  if (!REFL.dummy) { REFL.dummy = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); REFL.dummy.needsUpdate = true; }
  const want = REFL.on || !!q.reflPz;       // 画質「中」は、中央の広場の床だけに映りこみを出す
  if (want && !REFL.rt) {
    REFL.rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  }
  if (!want && REFL.rt) { REFL.rt.dispose(); REFL.rt = null; }
  REFL.uni.tRefl.value = want ? REFL.rt.texture : REFL.dummy;
  REFL.uni.uReflOn.value = 0; PZ.uRefl.value = 0;
  resizeRender();
}
const _rv1 = new THREE.Vector3(), _rv2 = new THREE.Vector3(), _rv3 = new THREE.Vector3();
const _clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function renderReflection() {
  PZ.uRefl.value = 0;
  const pf = state === 'play' ? (player.ride ? -1 : player.f) : 0, part = !REFL.on;     // part=画質「中」：広場の物だけを映す
  if (part && (!PZ.on || camera.position.x < 150 || camera.position.x > 226 || camera.position.z < 12 || camera.position.z > 96)) return;
  if (pf < 0 || mapOpen) { REFL.uni.uReflOn.value = 0; return; }
  const Y = LEVEL[pf];
  camera.updateMatrixWorld();
  const p = camera.getWorldPosition(_rv1);
  if (p.y < Y + 0.3) { REFL.uni.uReflOn.value = 0; return; }
  const dir = camera.getWorldDirection(_rv2);
  const up = _rv3.set(0, 1, 0).applyQuaternion(camera.quaternion);
  const cam = REFL.cam;
  cam.position.set(p.x, 2 * Y - p.y, p.z);
  cam.up.set(up.x, -up.y, up.z);
  cam.lookAt(p.x + dir.x, 2 * Y - (p.y + dir.y), p.z + dir.z);
  cam.near = camera.near; cam.far = camera.far;
  cam.projectionMatrix.copy(camera.projectionMatrix);
  cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  cam.updateMatrixWorld();
  cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
  _clipPlane.constant = -(Y + 0.03);
  REFL.uni.tRefl.value = REFL.dummy;
  REFL.uni.uReflOn.value = 0;
  const oldRT = renderer.getRenderTarget(), oldClip = renderer.clippingPlanes;
  const oldSpray = spray.pts ? spray.pts.visible : false, oldBg = scene.background, oldMask = cam.layers.mask;
  if (part) { cam.layers.set(2); scene.background = null; renderer.setClearColor(0x000000, 0); }
  if (spray.pts) spray.pts.visible = false;
  renderer.clippingPlanes = [_clipPlane];
  renderer.setRenderTarget(REFL.rt);
  renderer.clear();
  LIGHT_U.uPx.value *= 0.5;   // 映り込みは半分の大きさで描くので、電飾の粒も半分にする
  renderer.render(scene, cam);
  LIGHT_U.uPx.value *= 2;
  renderer.setRenderTarget(oldRT);
  renderer.clippingPlanes = oldClip;
  if (spray.pts) spray.pts.visible = oldSpray;
  if (part) { scene.background = oldBg; cam.layers.mask = oldMask; }
  REFL.uni.uReflMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  REFL.uni.tRefl.value = REFL.rt.texture;
  REFL.uni.uReflY.value = Y;
  REFL.uni.uReflOn.value = part ? 0 : 1; PZ.uRefl.value = 1;
}
function renderFrame(dt) {
  WATER_T.value += dt;
  renderer.info.reset();
  if (REFL.rt) renderReflection(); else { REFL.uni.uReflOn.value = 0; PZ.uRefl.value = 0; }
  if (RENDER.composer) {
    if (RENDER.grade) RENDER.grade.uniforms.uTime.value += dt;
    RENDER.composer.render(dt);
  } else {
    renderer.render(scene, camera);
  }
}

// ---------------------------------------------------------
// 17a. 中央の吹き抜け広場パック（assets/plaza）
//      前もって作っておいた細かい形と、焼き込んだ光を読みこみ、広場の範囲だけ見た目を差しかえる。
//      当たり判定・マップの形・遊び方はそのまま。読みこめない時は、もとの見た目のまま遊べる
// ---------------------------------------------------------
const PZ = { on: false, ready: false, old: [], group: null, th: {}, files: new Map(), mats: new Map(), tex: new Map(), proto: new Map(), lm: { value: null }, lmTex: {}, env: null, boot: null, steps: null, lod: 0, uK: { value: 1 }, uSky: { value: null }, uDay: { value: 1 }, uRefl: { value: 0 } };
const PZ_DIR = './assets/plaza/';
const pzUrl = (n) => (n.startsWith('mall/') ? './assets/' : PZ_DIR) + n;
const ML = { uK: { value: 1 }, on: false, old: [], group: null, th: {}, lm: { value: null }, lmTex: {}, env: null, signs: null, lod: 0, grids: [], lowGeo: null, art: {} };      // モール全体のパック（17b）
const PZ_SHOPS = new Set();                       // 差しかえるお店（1F 北側の4店）の番号
const pzShop = (u) => u.type === 'shop' && u.f === 0 && u.zf === 20 && u.x0 >= 160 && u.x1 <= 210;
const pzIn = (x, z) => z > 20 && z < 88 && x > 160 && x < 214 && (x > 166 || z < 32);

// 三角形を、広場の中と外に切り分ける。[中のBatch, 外のBatch] を返す
function pzSplit(bt) {
  const mk = () => { const b = new Batch(bt.mat); b.f = bt.f; b.ch = bt.ch; b.mall = bt.mall; return b; };
  const A = mk(), O = mk(), P = bt.p.a, N = bt.n.a, U = bt.u.a, C = bt.c.a, I = bt.i.a;
  const mapA = new Map(), mapO = new Map();
  const copy = (B, mp, i) => { let k = mp.get(i); if (k === undefined) { k = B.vert(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2], U[i * 2], U[i * 2 + 1], [C[i * 3], C[i * 3 + 1], C[i * 3 + 2]]); mp.set(i, k); } return k; };
  const vtx = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2], U[i * 2], U[i * 2 + 1], C[i * 3], C[i * 3 + 1], C[i * 3 + 2]];
  const put = (B, poly) => { if (poly.length < 3) return; const k = poly.map((v) => B.vert(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], [v[8], v[9], v[10]])); for (let i = 1; i < k.length - 1; i++) B.tri(k[0], k[i], k[i + 1]); };
  // ax=0(x) か 2(z) の値 v で切る。[大きい側, 小さい側]
  const cut = (poly, ax, v) => {
    const hi = [], lo = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], da = a[ax] - v, db = b[ax] - v;
      if (da >= 0) hi.push(a); if (da <= 0) lo.push(a);
      if (da * db < 0) { const t = da / (da - db), m = a.map((q, k) => q + (b[k] - q) * t); hi.push(m); lo.push(m); }
    }
    return [hi, lo];
  };
  const inBox = (poly, x0, z0, x1, z1) => {      // 四角の中に入る部分は A へ。残りを返す
    const rest = []; let p = poly, r;
    [p, r] = cut(p, 0, x0); rest.push(r); [r, p] = cut(p, 0, x1); rest.push(r); [p, r] = cut(p, 2, z0); rest.push(r); [r, p] = cut(p, 2, z1); rest.push(r);
    put(A, p);
    return rest.filter((q) => q.length > 2 && (Math.max(...q.map((v) => v[0])) - Math.min(...q.map((v) => v[0])) > 1e-5 || Math.max(...q.map((v) => v[2])) - Math.min(...q.map((v) => v[2])) > 1e-5));
  };
  for (let t = 0; t < bt.i.l; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const xa = P[a * 3], xb = P[b * 3], xc = P[c * 3], za = P[a * 3 + 2], zb = P[b * 3 + 2], zc = P[c * 3 + 2];
    const x0 = Math.min(xa, xb, xc), x1 = Math.max(xa, xb, xc), z0 = Math.min(za, zb, zc), z1 = Math.max(za, zb, zc), e = 0.002;
    const out = x1 <= 160 + e || x0 >= 214 - e || z1 <= 20 + e || z0 >= 88 - e || (x1 <= 166 + e && z0 >= 32 - e);
    if (out) { O.tri(copy(O, mapO, a), copy(O, mapO, b), copy(O, mapO, c)); continue; }
    const inn = (x0 >= 166 - e && x1 <= 214 + e && z0 >= 20 - e && z1 <= 88 + e) || (x0 >= 160 - e && x1 <= 166 + e && z0 >= 20 - e && z1 <= 32 + e);
    if (inn) { A.tri(copy(A, mapA, a), copy(A, mapA, b), copy(A, mapA, c)); continue; }
    let left = inBox([vtx(a), vtx(b), vtx(c)], 166, 20, 214, 88);
    left = left.flatMap((q) => inBox(q, 160, 20, 166, 32));
    for (const q of left) put(O, q);
  }
  return [A, O];
}

// ---- ファイルの読みこみ ----
async function pzFetch(name) {
  if (PZ.files.has(name)) return PZ.files.get(name);
  const r = await fetch(pzUrl(name) + '.bin');
  if (!r.ok || typeof DecompressionStream === 'undefined') throw new Error('plaza: ' + name);
  const buf = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const o = { head, d: new Uint8Array(buf, 4 + n), p: 0 };
  PZ.files.set(name, o);
  return o;
}
// 差分でしまってある数の列をもとに戻す（n=個数 k=1個あたりの数 b=バイト数 w=書きこむ間隔）
function pzPlanes(o, n, k, b, T, w) {
  w = w || k;
  const N = n * k, D = o.d, p = o.p, out = new T(n * w);
  for (let c = 0; c < k; c++) {
    let v = 0;
    for (let i = 0, q = p + c * n; i < n; i++, q++) {
      let d = D[q]; if (b > 1) { d |= D[q + N] << 8; if (b > 2) d |= (D[q + N * 2] << 16) | (D[q + N * 3] << 24); }
      v = (v + d) | 0; out[i * w + c] = v;
    }
  }
  o.p += N * b;
  return out;
}
function pzImg(url, srgb, repeat, half) {
  if (PZ.tex.has(url)) return PZ.tex.get(url);
  const p = new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => {
      let src = im;
      if (half) { const c = makeCanvas(im.width >> 1, im.height >> 1), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); src = c; }
      const t = new THREE.Texture(src);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.flipY = false;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = Math.min(Q().aniso, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
      res(t);
    };
    im.onerror = () => rej(new Error('plaza: ' + url));
    im.src = pzUrl(url);
  });
  PZ.tex.set(url, p);
  return p;
}

// ---- 材質：光は焼き込みだけを使い、つや（映り込み）だけをその場で計算する ----
const PZ_SPEC = {          // tex=画像 s=画像の細かさ rough=ざらつきの倍率 refl=床の映り込み n=でこぼこの強さ
  std: {}, tile: { tex: 'tile', refl: 1, n: 0.5 }, stone: { tex: 'stone', refl: 1, n: 0.3 }, oak: { tex: 'oak', n: 0.6 }, plank: { tex: 'plank', s: 1 / 2, refl: 0.6, n: 0.6 }, fabric: { tex: 'fabric', s: 3, n: 1 },
  prod: { tex: 'prod', plain: 1 }, art: { tex: 'art', plain: 1, off: 1 }, leaf: { tex: 'leaf', plain: 1, cut: 1 }, needle: { tex: 'fir', plain: 1, cut: 1, alpha: 0.42 }, cut: { cut: 1 }, step: { step: 1 }, poster: { poster: 1 }, artg: { tex: 'art', plain: 1, glow: 1 },
  fprod: { own: 'prod' }, gcar: { own: 'carpetA' }, fprodC: { own: 'prodC', cut: 1, alpha: 0.5 }, lane: { tex: 'plank', s: 1 / 2, refl: 0.6, n: 0.6, off: 2 }, carp: { tex: 'carpet', s: 2, n: 0.8, off: 2 }, band: { tex: 'stone', refl: 1, n: 0.3, off: 1 }, trim: { refl: 0.6, off: 3 },      // 床の帯・じゅうたん（off=手前に寄せる強さ）
};
const PZ_VERT = `
  attribute vec4 aCol; attribute vec4 aIrr; centroid varying vec4 vPC; centroid varying vec4 vPI; varying vec3 vPW;
  #ifdef USE_INSTANCING
    attribute vec3 iTint; attribute vec3 iIrr;
  #endif
  #ifdef PZ_LM
    attribute vec2 aLm; centroid varying vec2 vPL;
  #endif
  #ifdef PZ_REFL
    uniform mat4 uReflMat; varying vec4 vReflUv;
  #endif`;
const PZ_FRAG = `
  centroid varying vec4 vPC; centroid varying vec4 vPI; varying vec3 vPW; uniform float uPzK; uniform float uMlK; uniform sampler2D uPzLM;
  #ifdef PZ_LM
    centroid varying vec2 vPL;
  #endif
  #ifdef PZ_REFL
    uniform sampler2D tRefl; uniform float uReflY; uniform float uReflOnP; uniform float uReflStr; varying vec4 vReflUv;
  #endif
  ${SAFE_COL}
  vec3 pzDec(vec3 s) { s = clamp(s, 0.0, 0.9); s *= s; return s / max(vec3(0.004), 1.0 - s); }
  // 部屋の形に合わせて、映り込みの向きを直す
  vec3 pzBox(vec3 r) {
    #ifdef PZ_M
      return r;
    #endif
    vec3 a = (vec3(214.0, 17.8, 88.0) - vPW) / r, b = (vec3(166.0, 0.0, 20.0) - vPW) / r, m = max(a, b);
    float t = max(0.5, min(min(m.x, m.y), m.z));
    return normalize(vPW + r * t - vec3(190.0, 7.5, 58.0));
  }`;
function pzMaterial(kind, lm, mall) {             // mall=モール全体のパック用（ライトマップと映り込みの画像がちがう）
  if (mall && ['glow', 'poster', 'artg', 'sky'].includes(kind)) mall = false;
  const key = kind + (lm ? '|lm' : '') + (mall ? '|m' : '');
  if (PZ.mats.has(key)) return PZ.mats.get(key);
  const sp = PZ_SPEC[kind] || {};
  let m;
  if (kind === 'glow' || kind === 'poster' || kind === 'artg') {
    m = new THREE.MeshBasicMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });      // 絵や光る面は、下の板よりほんの少し手前に描く
    if (kind === 'poster') m.map = MAT.poster.map;
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCol; centroid varying vec4 vPC;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPC = aCol;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\ncentroid varying vec4 vPC;').replace('#include <map_fragment>', `#include <map_fragment>\ndiffuseColor.rgb *= vPC.rgb * vPC.rgb * ${kind === 'glow' ? '8.0' : kind === 'poster' ? '1.25' : '1.6'};`);
    };
    m.customProgramCacheKey = () => 'pzb' + kind;
    if (sp.tex) pzImg('tex/' + sp.tex + '.webp', true, false).then((t) => { m.map = t; m.needsUpdate = true; }, () => {});
  } else if (kind === 'glass') {
    m = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.02, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPW;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvPW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + PZ_FRAG.replace('centroid varying vec4 vPC; centroid varying vec4 vPI;', ''))
        .replace('#include <opaque_fragment>', `
          vec3 gv = normalize(vViewPosition), gn = normalize(vNormal); if (dot(gn, gv) < 0.0) gn = -gn;
          float gf = 0.04 + 0.96 * pow(1.0 - clamp(dot(gn, gv), 0.0, 1.0), 5.0);
          vec3 gr = pzBox(inverseTransformDirection(reflect(-gv, gn), viewMatrix));
          outgoingLight = min(textureCubeUV(envMap, gr, ${mall ? '0.22' : '0.03'}).rgb, vec3(6.0)) * min(1.0, gf * ${mall ? '1.0' : '1.5'}) + vec3(0.010, 0.016, 0.014);
          diffuseColor.a = clamp(gf + 0.07, 0.0, 0.9);
          #include <opaque_fragment>`);
    };
    if (mall) m.defines = { STANDARD: '', PZ_M: '' };
    m.customProgramCacheKey = () => 'pz' + key;
  } else if (kind === 'sky') {
    m = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: false });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uSky = PZ.uSky; sh.uniforms.uDay = PZ.uDay;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPW;').replace('#include <project_vertex>', '#include <project_vertex>\nvPW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPW; uniform sampler2D uSky; uniform float uDay;').replace('#include <map_fragment>', `
        vec3 d = normalize(vPW - cameraPosition); float h = max(d.y, 0.05); vec2 q = d.xz / (h + 0.25) * 0.22 + 0.5;
        vec3 c = texture2D(uSky, q).rgb;
        diffuseColor.rgb = uDay > 0.5 ? mix(vec3(0.30, 0.55, 0.98), vec3(1.25), smoothstep(0.35, 0.95, c.r)) * mix(1.9, 1.35, h) : mix(vec3(0.012, 0.022, 0.065), vec3(0.03, 0.045, 0.10), 1.0 - h) + c * c * 0.5;`);
    };
    m.customProgramCacheKey = () => 'pzsky';
  } else {
    m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1 });
    m.defines = Object.assign(m.defines || {}, { STANDARD: '' });
    if (lm) m.defines.PZ_LM = '';
    if (mall) m.defines.PZ_M = '';
    if (sp.refl) m.defines.PZ_REFL = '';
    if (sp.cut) m.side = THREE.DoubleSide;
    if (sp.alpha) { m.alphaTest = sp.alpha; m.alphaToCoverage = true; }       // 葉の絵のすける部分（ふちはなめらかに）
    if (sp.off) { m.polygonOffset = true; m.polygonOffsetFactor = -sp.off; m.polygonOffsetUnits = -sp.off * 2; }
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uPzK = PZ.uK; sh.uniforms.uMlK = ML.uK; sh.uniforms.uPzLM = mall ? ML.lm : PZ.lm;
      if (sp.refl) { Object.assign(sh.uniforms, REFL.uni); sh.uniforms.uReflStr = { value: sp.refl }; sh.uniforms.uReflOnP = PZ.uRefl; }
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + PZ_VERT)
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
          vec4 pw4 = vec4(transformed, 1.0); vPC = aCol; vPI = aIrr;
          #ifdef USE_INSTANCING
            // ひな形：置いた場所の光 × 形の中での明るさの差
            pw4 = instanceMatrix * pw4; vPC.rgb *= iTint;
            vec3 pzI = iIrr * iIrr; pzI = pzI / max(vec3(0.004), 1.0 - pzI) * aIrr.r * aIrr.r * 4.0; vPI.rgb = sqrt(pzI / (1.0 + pzI));
          #endif
          pw4 = modelMatrix * pw4; vPW = pw4.xyz;
          #ifdef PZ_LM
            vPL = aLm;
          #endif
          #ifdef PZ_REFL
            vReflUv = uReflMat * pw4;
          #endif`);
      const tail = `
        vec3 pzL = pzDec(vPI.rgb);
        #ifdef PZ_LM
          pzL = pzDec(texture2D(uPzLM, vPL).rgb);
        #endif
        pzL *= uPzK * vec3(0.94, 1.0, 1.12);        // 電球色が強くなりすぎないように、少しだけ白へ寄せる
        #ifdef PZ_M
          pzL *= 1.0 + (uMlK - 1.0) * smoothstep(30.0, 60.0, distance(vPW.xz, vec2(190.0, 54.0))) / (1.0 + 0.3 * dot(pzL, vec3(0.3, 0.5, 0.2)));      // 広場から離れた所を、テーマに合わせて明るく（広場とのつぎ目は変えない）
        #endif
        vec3 pV = normalize(vViewPosition), pN = normal;
        float pLum = dot(pzL, vec3(0.3, 0.5, 0.2));
        reflectedLight.indirectDiffuse = pzL * material.diffuseColor;
        vec3 pR = inverseTransformDirection(reflect(-pV, pN), viewMatrix);
        vec3 pS = textureCubeUV(envMap, pzBox(pR), material.roughness).rgb;
        float pOcc = clamp(pLum * 1.7 + 0.06, 0.0, 1.0); pOcc = mix(pOcc, sqrt(pOcc), metalnessFactor);
        pS *= pOcc;
        #ifdef PZ_REFL
          if (uReflOnP > 0.5 && abs(vPW.y - uReflY) < 0.035) {
            vec2 ruv = vReflUv.xy / vReflUv.w + (normal.xy - nonPerturbedNormal.xy) * 0.03;
            vec4 rt = textureLod(tRefl, ruv, clamp(material.roughness * 11.0, 0.0, 5.0)); float ra = clamp(rt.a, 0.0, 1.0);
            pS = mix(pS, safeCol(rt.rgb) / max(ra, 0.05), uReflStr * ra);
          }
          #ifdef PZ_M
            // 広場から離れるほど、つやを強くする（広場との境目が見えないように、少しずつ変える）
            float pG = smoothstep(33.0, 52.0, distance(vPW.xz, vec2(190.0, 54.0)));
            reflectedLight.indirectDiffuse *= 1.0 - 0.30 * pG;
          #else
            const float pG = 0.0;
          #endif
          float pF = 0.055 + 0.075 * pG + (0.80 - 0.06 * pG) * pow(1.0 - clamp(dot(pN, pV), 0.0, 1.0), 4.2 - 1.0 * pG);
          reflectedLight.indirectSpecular = pS * pF * (1.0 - material.roughness * 0.7);
          reflectedLight.indirectDiffuse *= 1.0 - pF * 0.55;
        #else
          reflectedLight.indirectSpecular = pS * EnvironmentBRDF(pN, pV, material.specularColor, material.specularF90, material.roughness);
        #endif`;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + PZ_FRAG)
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= vPC.rgb * vPC.rgb;')
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = vPC.a;
          #ifdef USE_NORMALMAP
            vec3 pzT = texture2D(normalMap, vNormalMapUv).xyz; roughnessFactor *= pzT.b;
          #endif`)
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPI.a;')
        .replace('#include <normal_fragment_maps>', `
          #ifdef USE_NORMALMAP
            vec3 mapN = vec3((pzT.xy * 2.0 - 1.0) * normalScale, 0.0); mapN.z = sqrt(max(0.05, 1.0 - dot(mapN.xy, mapN.xy))); normal = normalize(tbn * mapN);
          #endif`)
        .replace('#include <lights_fragment_begin>', '').replace('#include <lights_fragment_maps>', '').replace('#include <lights_fragment_end>', tail).replace('#include <aomap_fragment>', '');
    };
    m.customProgramCacheKey = () => 'pz' + key;
    m.userData.sp = sp;
    if (sp.step) m.map = pzStepTex();
    if (sp.own) m.map = MAT[sp.own].map;
    if (sp.tex) {
      const s = sp.s || 1;
      pzImg('tex/' + sp.tex + '.webp', true, !sp.plain).then((t) => { if (s !== 1) { t = t.clone(); t.repeat.set(s, s); t.needsUpdate = true; } m.map = t; m.needsUpdate = true; }, () => {});
      if (sp.n) { m.normalScale.set(sp.n, sp.n); pzImg('tex/' + sp.tex + '_n.webp', false, true).then((t) => { if (s !== 1) { t = t.clone(); t.repeat.set(s, s); t.needsUpdate = true; } m.normalMap = t; m.needsUpdate = true; }, () => {}); }
    }
  }
  m.userData.mall = !!mall;
  if (m.isMeshStandardMaterial) m.envMap = (mall ? ML.env : PZ.env) || RENDER.roomEnv;
  PZ.mats.set(key, m);
  return m;
}

// エスカレーターのふみ板の絵（上半分=ふみ板のみぞと黄色いふち / 下半分=けこみ）
function pzStepTex() {
  if (TEX.pzStep) return TEX.pzStep;
  return (TEX.pzStep = canvasTex(512, 256, (g) => {
    g.fillStyle = '#85898e'; g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 64; i++) { g.fillStyle = '#4c4f53'; g.fillRect(i * 8 + 5, 0, 3, 256); g.fillStyle = '#a9adb2'; g.fillRect(i * 8, 0, 1, 256); }
    g.fillStyle = '#e3b21c'; g.fillRect(0, 114, 512, 14); g.fillRect(0, 0, 12, 128); g.fillRect(500, 0, 12, 128);
    const h = g.createLinearGradient(0, 128, 0, 256); h.addColorStop(0, 'rgba(0,0,0,0.05)'); h.addColorStop(1, 'rgba(0,0,0,0.6)'); g.fillStyle = h; g.fillRect(0, 128, 512, 128);
  }));
}
// 動くふみ板（立体）。広場の4台ぶんを、まとめて1つの形で描く
const PZ_STEP_N = 34;
function pzSteps(sites) {
  const g = new THREE.BufferGeometry(), w = 0.694, d = 0.198, P = [], N = [], U = [], I = [];
  const quad = (a, n, u) => { const b = P.length / 3; for (let i = 0; i < 4; i++) { P.push(...a[i]); N.push(...n); U.push(...u[i]); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  // 下り側（-z）がけこみ。けこみは少しだけ奥へ丸く引っこむ
  quad([[-w, 0, d], [w, 0, d], [w, 0, -d], [-w, 0, -d]], [0, 1, 0], [[0, 1], [1, 1], [1, 0.502], [0, 0.502]]);
  quad([[-w, 0, -d], [w, 0, -d], [w, -0.12, -d + 0.012], [-w, -0.12, -d + 0.012]], [0, 0, -1], [[0, 0.498], [1, 0.498], [1, 0.25], [0, 0.25]]);
  quad([[-w, -0.12, -d + 0.012], [w, -0.12, -d + 0.012], [w, -0.235, -d + 0.045], [-w, -0.235, -d + 0.045]], [0, -0.27, -0.96], [[0, 0.25], [1, 0.25], [1, 0], [0, 0]]);
  const n = P.length / 3, C = new Uint8Array(n * 4), L = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { C[i * 4] = C[i * 4 + 1] = C[i * 4 + 2] = 255; C[i * 4 + 3] = 105; const k = i < 4 ? 128 : i < 8 ? 108 : 66; L[i * 4] = L[i * 4 + 1] = L[i * 4 + 2] = k; L[i * 4 + 3] = 150; }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('aCol', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aIrr', new THREE.BufferAttribute(L, 4, true)); g.setIndex(I);
  const M = sites.length * 2 * 2 * PZ_STEP_N;
  g.setAttribute('iTint', new THREE.InstancedBufferAttribute(new Uint8Array(M * 3).fill(255), 3, true)); g.setAttribute('iIrr', new THREE.InstancedBufferAttribute(new Uint8Array(M * 3), 3, true));
  const mat = pzMaterial('step', false); mat.side = THREE.DoubleSide;
  const m = new THREE.InstancedMesh(g, mat, M); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.userData.sites = sites; m.userData.t = 0;
  for (let i = 0; i < M; i++) { m.instanceMatrix.array[i * 16 + 15] = 1; }
  return m;
}
function pzStepsMove(dt) {
  const m = PZ.steps; if (!m || !PZ.on) return;
  const L = PZ_STEP_N * 0.4, A = m.instanceMatrix.array; let i = 0;
  m.userData.t = (m.userData.t + dt * CONFIG.escalatorBelt) % 0.4;
  m.count = (ML.on ? m.userData.sites.length : 2) * 4 * PZ_STEP_N;
  for (const s of m.userData.sites.slice(0, ML.on ? undefined : 2)) for (const from of [0, 1]) {
    const y0 = LEVEL[from], rise = LEVEL[from + 1] - y0;
    for (const lane of [-1, 1]) for (let k = 0; k < PZ_STEP_N; k++, i++) {
      const p = 0.2 + ((k * 0.4 + (lane < 0 ? m.userData.t : 0.4 - m.userData.t)) % L), q = lane * 0.85, o = i * 16;
      const y = y0 + (escProf(p - 0.18, rise) + escProf(p, rise) + escProf(p + 0.18, rise)) / 3 + 0.04;
      A[o] = -s.uz; A[o + 2] = s.ux; A[o + 5] = 1; A[o + 8] = s.ux; A[o + 10] = s.uz; A[o + 12] = s.sx + s.ux * p + s.nx * q; A[o + 13] = y; A[o + 14] = s.sz + s.uz * p + s.nz * q;
    }
  }
  m.instanceMatrix.needsUpdate = true;
}

// ---- 形を組み立てる（part: all=共通 / green / xmas=テーマごとの飾り） ----
function pzBuild(part, mall) {
  const o = PZ.files.get(part), H = o.head.meshes, G = [];
  o.p = 0;
  for (const h of H) G.push({ h, g: new THREE.BufferGeometry() });
  for (const { h, g } of G) { const a = pzPlanes(o, h.n, 3, 2, Uint16Array, 4); g.setAttribute('position', new THREE.BufferAttribute(a, 4, true)); }
  for (const { h, g } of G) g.setAttribute('normal', new THREE.BufferAttribute(pzPlanes(o, h.n, 3, 1, Int8Array, 4), 4, true));
  for (const q of G) { q.c = pzPlanes(o, q.h.n, 5, 1, Uint8Array); }
  for (const { h, g } of G) if (h.u) { const a = pzPlanes(o, h.n, 2, 2, Uint16Array), f = new Float32Array(h.n * 2); for (let i = 0; i < h.n; i++) { f[i * 2] = h.u[0] + a[i * 2] / 65535 * h.u[2]; f[i * 2 + 1] = h.u[1] + a[i * 2 + 1] / 65535 * h.u[3]; } g.setAttribute('uv', new THREE.BufferAttribute(f, 2)); }
  for (const { h, g } of G) if (h.b === 'lm') g.setAttribute('aLm', new THREE.BufferAttribute(pzPlanes(o, h.n, 2, 2, Uint16Array), 2, true));
  for (const { h, g } of G) { const a = pzPlanes(o, h.t * 3, 1, 4, Uint32Array); g.setIndex(new THREE.BufferAttribute(h.n < 65536 ? new Uint16Array(a) : a, 1)); }
  const grp = new THREE.Group(), prot = []; grp.name = 'plaza-' + part; grp.userData.prot = prot;
  for (const { h, g, c } of G) {
    const col = new Uint8Array(h.n * 4), irr = new Uint8Array(h.n * 4);
    for (let i = 0; i < h.n; i++) { col[i * 4] = c[i * 5]; col[i * 4 + 1] = c[i * 5 + 1]; col[i * 4 + 2] = c[i * 5 + 2]; col[i * 4 + 3] = c[i * 5 + 3]; irr[i * 4 + 3] = c[i * 5 + 4]; }
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 4, true));
    if (h.b === 'vx' || h.b === 'lm') g.setAttribute('aIrr', new THREE.BufferAttribute(irr, 4, true));
    const e = h.hi.map((v, i) => Math.max(0, (v - h.o[i]) / h.s));
    g.boundingBox = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(...e)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    const pc = h.c[0] === '@';
    const m = new THREE.Mesh(g, pzMaterial(h.m, h.b === 'lm', mall));
    if (pc) { const nm = h.c.slice(1); m.userData.h = h; if (!PZ.proto.has(nm)) PZ.proto.set(nm, []); PZ.proto.get(nm).push(m); m.position.set(...h.o); m.scale.setScalar(h.s); m.updateMatrix(); prot.push(m); continue; }
    m.position.set(...h.o); m.scale.setScalar(h.s); m.updateMatrix(); m.matrixAutoUpdate = false; m.userData.c = h.c; m.userData.h = h;
    if (h.m === 'glass') m.renderOrder = 2; else if (!mall || !/^[gh]/.test(h.c)) m.layers.enable(2);
    grp.add(m);
  }
  grp.userData.insts = pzInsts(o, grp, mall);
  grp.updateMatrixWorld(true);
  return grp;
}
// 同じ形をたくさん置く物（商品・葉・枝・玉かざりなど）。画質に合わせて数を減らせるよう、順番をまんべんなく混ぜる
const PZ_THIN = /^(fir|lv|ivy|euca|fl$|orn)/;
const PZ_LOWPLANT = /^(cala|alo|ant|soil|succ)/;
const PZ_NOLOW = /^(h_|fir|orn|bow|euca|fl$|spot|cala|alo|ant|pach|soil|tag|price|lv|succ)/;
// ひな形を、同じ大きさ・平均の色の箱に置きかえた物
function pzLowBox(name) {
  const L = PZ.proto.get(name); if (!L) return null;
  if (L.low) return L.low;
  const bb = new THREE.Box3(), c = [0, 0, 0, 0]; let n = 0;
  for (const p of L) {
    bb.union(p.geometry.boundingBox.clone().applyMatrix4(p.matrix));
    const a = p.geometry.attributes.aCol; for (let i = 0; i < a.count; i++) { for (let k = 0; k < 4; k++) c[k] += a.array[i * 4 + k]; n++; }
  }
  const g = new THREE.BoxGeometry(1, 1, 1), m = g.attributes.position.count, C = new Uint8Array(m * 4), I = new Uint8Array(m * 4), up = g.attributes.normal;
  for (let i = 0; i < m; i++) { for (let k = 0; k < 4; k++) C[i * 4 + k] = Math.min(255, c[k] / n * (k < 3 ? 1.12 : 1)); I[i * 4] = Math.min(255, (up.getY(i) > 0.5 ? 158 : 134) * (/^(mug|bowl|plates)/.test(name) ? 1.6 : 1)); }      // 食器は、つやのぶん少し明るく
  g.setAttribute('aCol', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aIrr', new THREE.BufferAttribute(I, 4, true));
  const s = bb.getSize(new THREE.Vector3()).multiplyScalar(0.92), o = bb.getCenter(new THREE.Vector3());
  return (L.low = { g, m: new THREE.Matrix4().makeScale(s.x, s.y, s.z).setPosition(o) });
}
function pzInsts(o, grp, mall) {
  const list = o.head.insts || [], out = [];
  const M = list.map((q) => { const a = new Float32Array(o.d.slice(o.p, o.p + q.n * 48).buffer); o.p += q.n * 48; return a; });
  const T = list.map((q) => pzPlanes(o, q.n, 3, 1, Uint8Array));
  const mi = new THREE.Matrix4(), mm = new THREE.Matrix4();
  list.forEach((q, j) => {
    const a = M[j], ord = Array.from({ length: q.n }, (_, i) => i), it = { q, ord, irr: new THREE.InstancedBufferAttribute(new Uint8Array(q.n * 3), 3, true), meshes: [] };
    if (PZ_THIN.test(q.p)) ord.sort((x, y) => ((x * 0.6180339887) % 1) - ((y * 0.6180339887) % 1));
    const tint = new Uint8Array(q.n * 3); ord.forEach((s, i) => { for (let c = 0; c < 3; c++) tint[i * 3 + c] = T[j][s * 3 + c]; });
    const tA = new THREE.InstancedBufferAttribute(tint, 3, true);
    for (const pr of PZ.proto.get(q.p) || []) {
      const g = new THREE.BufferGeometry(); for (const k in pr.geometry.attributes) g.setAttribute(k, pr.geometry.attributes[k]); g.setIndex(pr.geometry.index); g.boundingBox = pr.geometry.boundingBox; g.boundingSphere = pr.geometry.boundingSphere;
      g.setAttribute('iTint', tA); g.setAttribute('iIrr', it.irr);
      const m = new THREE.InstancedMesh(g, mall ? pzMaterial(pr.userData.h.m, false, true) : pr.material, q.n);
      ord.forEach((s, i) => { const b = s * 12; mi.set(a[b], a[b + 1], a[b + 2], a[b + 9], a[b + 3], a[b + 4], a[b + 5], a[b + 10], a[b + 6], a[b + 7], a[b + 8], a[b + 11], 0, 0, 0, 1); mm.multiplyMatrices(mi, pr.matrix); m.setMatrixAt(i, mm); });
      m.matrixAutoUpdate = false; m.computeBoundingSphere(); m.userData.c = q.c; m.userData.n = q.n; m.userData.p = q.p; m.userData.thin = PZ_THIN.test(q.p); m.userData.inst = 1;
      if (mall) { if (!/^[acsl]/.test(q.c)) m.layers.set(1); else m.layers.enable(2); } else if ((/p$/.test(q.c) && q.c[0] === 's') || (q.c[0] === 'f' && (m.userData.thin || +q.c[1] > 0))) m.layers.set(1); else if (/^fir/.test(q.p)) { m.layers.set(3); m.layers.enable(2); } else m.layers.enable(2);       // 店の商品と手すりの葉は、床の映り込みには描かない（軽くするため）
      grp.add(m); it.meshes.push(m);
    }
    const lo = !mall && q.c[0] === 's' && !PZ_NOLOW.test(q.p) && pzLowBox(q.p);
    if (lo) {                       // 遠くから見る時の、かんたんな箱
      const g = new THREE.BufferGeometry(); for (const k in lo.g.attributes) g.setAttribute(k, lo.g.attributes[k]); g.setIndex(lo.g.index);
      g.setAttribute('iTint', tA); g.setAttribute('iIrr', it.irr);
      const m = new THREE.InstancedMesh(g, pzMaterial('std', false), q.n);
      ord.forEach((s, i) => { const b = s * 12; mi.set(a[b], a[b + 1], a[b + 2], a[b + 9], a[b + 3], a[b + 4], a[b + 5], a[b + 10], a[b + 6], a[b + 7], a[b + 8], a[b + 11], 0, 0, 0, 1); m.setMatrixAt(i, mm.multiplyMatrices(mi, lo.m)); });
      m.matrixAutoUpdate = false; m.computeBoundingSphere(); m.userData.c = q.c; m.userData.n = q.n; m.userData.inst = 1; m.userData.low = 1; m.visible = false;
      for (const k of it.meshes) k.userData.hasLow = 1;
      grp.add(m);
    } else if (!mall && q.c[0] === 's' && /^h_/.test(q.p)) for (const k of it.meshes) k.userData.hasLow = 1;      // ハンガーは遠くでは描かない
    out.push(it);
  });
  return out;
}
// テーマごとの焼き込みの光を、頂点に入れる
function pzLightTo(o, parts) {
  o.p = 0;
  for (const part of parts) for (const m of part.children) {
    const h = m.userData.h; if (!h || h.b !== 'vx' || ['glow', 'glass', 'sky', 'halo'].includes(h.m)) continue;
    const a = pzPlanes(o, h.n, 3, 1, Uint8Array), t = m.geometry.attributes.aIrr;
    for (let i = 0; i < h.n; i++) { t.array[i * 4] = a[i * 3]; t.array[i * 4 + 1] = a[i * 3 + 1]; t.array[i * 4 + 2] = a[i * 3 + 2]; }
    t.needsUpdate = true;
  }
  // ひな形：形の中での明るさの差 → 置いた場所ごとの光
  for (const part of parts) {
    for (const m of part.userData.prot) {
      const h = m.userData.h; if (h.b !== 'vx' || ['glow', 'glass', 'sky', 'halo'].includes(h.m)) continue;
      const a = pzPlanes(o, h.n, 1, 1, Uint8Array), t = m.geometry.attributes.aIrr;
      for (let i = 0; i < h.n; i++) t.array[i * 4] = a[i];
      t.needsUpdate = true;
    }
    for (const it of part.userData.insts) { const a = pzPlanes(o, it.q.n, 3, 1, Uint8Array); it.ord.forEach((s, i) => { for (let c = 0; c < 3; c++) it.irr.array[i * 3 + c] = a[s * 3 + c]; }); it.irr.needsUpdate = true; }
  }
}
function pzLight(theme) {
  pzLightTo(PZ.files.get('light_' + theme), [PZ.th.all, PZ.th[theme]]);
  if (!PZ.steps) { PZ.steps = pzSteps(ESC_SITES.filter((s) => /^P/.test(s.id)).concat(ESC_SITES.filter((s) => !/^P/.test(s.id)))); PZ.steps.layers.enable(2); PZ.group.add(PZ.steps); }
  const e = theme === 'green' ? 178 : 142, ia = PZ.steps.geometry.attributes.iIrr; for (let i = 0; i < ia.count; i++) { ia.array[i * 3] = e; ia.array[i * 3 + 1] = e - 3; ia.array[i * 3 + 2] = e - 8; } ia.needsUpdate = true;
}
async function pzPrepare(theme) {
  await Promise.all([pzFetch('all'), pzFetch(theme), pzFetch('light_' + theme), pzImg('lm_' + theme + '.webp', false, false, settings.quality === 'low').then((t) => { PZ.lmTex[theme] = t; }),
    pzImg('tex/leaf.webp', true, false), pzImg('tex/art.webp', true, false),
    ...['tile', 'stone', 'oak', 'plank', 'fabric'].flatMap((n) => [pzImg('tex/' + n + '.webp', true, true), pzImg('tex/' + n + '_n.webp', false, true)])]);
}
// 読みこみ終わっているテーマに合わせて、広場を差しかえる（だめな時はもとの見た目に戻す）
function pzApply(theme) {
  const ok = PZ.files.has('all') && PZ.files.has(theme) && PZ.files.has('light_' + theme) && PZ.lmTex[theme];
  if (ok) {
    if (!PZ.group) { PZ.group = new THREE.Group(); scene.add(PZ.group); }
    for (const p of ['all', theme]) if (!PZ.th[p]) { PZ.th[p] = pzBuild(p); PZ.group.add(PZ.th[p]); }
    for (const p in PZ.th) PZ.th[p].visible = p === 'all' || p === theme;
    pzLight(theme);
    PZ.lm.value = PZ.lmTex[theme]; PZ.uDay.value = theme === 'green' ? 1 : 0;
  }
  PZ.on = !!ok;
  if (PZ.group) PZ.group.visible = PZ.on;
  for (const m of PZ.old) m.visible = !PZ.on;
  return PZ.on;
}
const pzPart = (theme) => (PZ.on ? PZ.files.get(theme).head.points.concat(PZ.files.get('all').head.points) : []);
// 広場のまんなかで撮った360度画像（つやの映り込み用）
function pzCapture() { if (PZ.on) PZ.env = pzCube([190, 7.5, 58], false, PZ.env); }
function mlCapture() { if (ML.on) ML.env = pzCube([246, 2.6, 29.2], true, ML.env); }
function pzCube(pos, mall, old) {
  const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cc = new THREE.CubeCamera(0.3, 200, rt);
  cc.position.set(...pos); scene.add(cc);
  const pm = new THREE.PMREMGenerator(renderer), tone = renderer.toneMapping, hid = [themeState.snow, ...Object.values(PZ.th).flatMap((g) => g.children.filter((m) => m.userData.c === 'tree' && m.visible))].filter(Boolean), rf = REFL.uni.uReflOn.value;
  const mats = [...PZ.mats.values()].filter((m) => m.isMeshStandardMaterial && !!m.userData.mall === mall);
  renderer.toneMapping = THREE.NoToneMapping; REFL.uni.uReflOn.value = 0; for (const o of hid) o.visible = false;
  for (const m of mats) { m.envMap = RENDER.roomEnv; m.envMapIntensity = 0.5; }
  const px = LIGHT_U.uPx.value; LIGHT_U.uPx.value = 230;       // 電飾の粒も映りこませる
  cc.update(renderer, scene);
  LIGHT_U.uPx.value = px;
  const env = pm.fromCubemap(rt.texture).texture;
  for (const m of mats) { m.envMap = env; m.envMapIntensity = 1; }
  if (old) old.dispose();
  for (const o of hid) o.visible = true;
  renderer.toneMapping = tone; REFL.uni.uReflOn.value = rf; pm.dispose(); rt.dispose(); scene.remove(cc);
  return env;
}
// テーマや画質が変わった時に、画像と明るさを合わせる
const pzHas = (theme) => PZ.files.has(theme) && PZ.files.has('light_' + theme) && !!PZ.lmTex[theme];
const PZ_K = { green: 1.03, xmas: 1.05 };
function pzLook() {
  PZ.uK.value = PZ_K[settings.theme]; PZ.uSky.value = MAT.skylight.map;
  for (const [k, m] of PZ.mats) if (k === 'poster') { m.map = MAT.poster.map; m.needsUpdate = true; }
  if (PZ.on) for (const id of PZ_SHOPS) unloadInterior(id);
  camera.layers.enable(1); camera.layers.enable(3); REFL.cam.layers.enable(3); PZ.lod = 0; pzLod(0);
}
// 見ている場所と画質に合わせて、こまかい物を減らす（遠い時の商品・葉など）
const PZ_FAR = { low: [34, 60, 0.45, 5], mid: [54, 90, 0.7, 8], high: [80, 130, 1, 12] };     // 商品が見える距離・店が見える距離・葉の量・商品を細かく描く距離
function pzLod(dt) {
  if (!PZ.on || (PZ.lod -= dt) > 0) return;
  PZ.lod = 0.15;
  const [ds, da, k, dl] = PZ_FAR[settings.quality] || PZ_FAR.mid, c = camera.position, d = Math.hypot(c.x - 190, c.z - 54), dn = Math.hypot(Math.max(160 - c.x, 0, c.x - 210), Math.max(c.z - 20, 0)) , kk = k * (d > 60 ? 0.6 : 1);
  for (const p in PZ.th) for (const m of PZ.th[p].children) {
    const ch = m.userData.c;
    if (ch[0] === 's') {
      m.visible = m.userData.inst ? dn < ds && c.y < 9 : dn < da && c.y < 13;
      if (m.visible && (m.userData.low || m.userData.hasLow)) { const b = m.boundingSphere, far = Math.hypot(b.center.x - c.x, b.center.z - c.z) - b.radius > dl; m.visible = far === !!m.userData.low; }
    } else if (m.userData.inst) {
      m.visible = d < da + 24 && !(PZ_LOWPLANT.test(m.userData.p) && +ch[1] > 0 && ch[0] === 'f' && c.y < LEVEL[+ch[1]]);      // 上の階の低い植えこみは、下からは見えないので描かない
      if (m.userData.thin) { const b = m.boundingSphere, e = ch[0] === 'f' && !/^orn/.test(m.userData.p) && b.center.distanceTo(c) > b.radius + 7 ? 0.55 : 1; m.count = Math.max(1, Math.ceil(m.userData.n * kk * e)); }
    }
  }
}

// ---------------------------------------------------------
// 17b. モール全体のパック（assets/mall）：広場の外の通路・コート・店の外がわを差しかえる
//      広場パックと同じ道具で作る。読めない時は、広場の外は元の見た目のまま
// ---------------------------------------------------------
const mlIn = (x, z) => x > 69 && x < 475 && z > -1 && z < 109 && !(x < 120.2 && z > x - 32);      // 建物の中（西の庭は外）
async function mlPrepare(theme) {
  await Promise.all([pzFetch('mall/all'), pzFetch('mall/' + theme), pzFetch('mall/light_' + theme), pzImg('mall/lm_' + theme + '.webp', false, false, settings.quality === 'low').then((t) => { ML.lmTex[theme] = t; })]);
}
const mlHas = (theme) => ['all', theme, 'light_' + theme].every((n) => PZ.files.has('mall/' + n)) && !!ML.lmTex[theme];
function mlApply(theme) {
  ML.uK.value = theme === 'green' ? 1.6 : 1.12;      // 昼のテーマは、奥の通路とお店の中も明るく
  const ok = PZ.on && mlHas(theme);
  if (ok) {
    if (!ML.group) { ML.group = new THREE.Group(); ML.group.name = 'mall'; scene.add(ML.group); }
    for (const p of ['all', theme]) if (!ML.th[p]) { ML.th[p] = pzBuild(p === 'all' ? 'mall/all' : 'mall/' + p, true); ML.group.add(ML.th[p]); }
    for (const p in ML.th) ML.th[p].visible = p === 'all' || p === theme;
    pzLightTo(PZ.files.get('mall/light_' + theme), [ML.th.all, ML.th[theme]]);
    ML.art = PZ.files.get('mall/all').head.art;
    ML.lm.value = ML.lmTex[theme]; mlGrids(theme);
    if (!ML.signs) { ML.signs = mlSigns(PZ.files.get('mall/all').head.shops); ML.group.add(ML.signs); }
  }
  ML.on = !!ok; ML.lod = 0;
  if (ML.group) ML.group.visible = ML.on;
  for (const m of ML.old) m.visible = !ML.on;
  for (const id of [...interiorLoaded.keys()]) unloadInterior(id);        // 店の中も、明るさに合わせて作りなおす
  return ML.on;
}
const mlPart = (theme) => (ML.on ? PZ.files.get('mall/' + theme).head.points.concat(PZ.files.get('mall/all').head.points) : []);

// お店の看板の文字：文字だけの絵を1枚にまとめ、少しずつずらして重ねて、厚みのある切り文字に見せる
function mlSigns(info) {
  const ids = Object.keys(info), W = 2048, CH = 64, CW = 512, H = Math.ceil(ids.length / 4) * CH, k = 1;
  const c = makeCanvas(W * k, H * k), g = c.getContext('2d'); g.scale(k, k); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  const P = [], N = [], U = [], C = [], I = [];
  const quad = (p, n, uv, col) => { const b = P.length / 3; p.forEach((q, i) => { P.push(...q); N.push(...n); U.push(...uv[i]); C.push(...col); }); I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  ids.forEach((id, i) => {
    const u = units[id], [mx, y, z, hw, hh, ink, nz] = info[id], x0 = (i % 4) * CW, y0 = Math.floor(i / 4) * CH, st = u.style || 0;
    const font = (s) => `${st === 2 ? 'italic ' : ''}${st === 1 ? 500 : 800} ${s}px ${JP_FONT}`;
    let s = 46; for (; s > 12; s--) { g.font = font(s); if (g.measureText(u.name).width < CW - 12) break; }
    const w = g.measureText(u.name).width; g.fillText(u.name, x0 + 6, y0 + CH / 2 + 2);
    const ua = (x0 + 3) / W, ub = (x0 + 9 + w) / W, va = (y0 + 2) / H, vb = (y0 + CH - 2) / H, asp = (w + 6) / (CH - 4), cap = s / (CH - 4);      // cap=文字の高さの割合
    let qh = hh / cap, qw = qh * asp; if (qw > hw) { qh *= hw / qw; qw = hw; }
    const col = toLin(ink), lit = 0.2126 * col[0] + 0.7152 * col[1] + 0.0722 * col[2] > 0.35 ? 1.25 : 1.0, dk = col.map((v) => v * 0.3 + 0.012), sx = nz * qw / 2;
    const put = (zz, cc) => quad([[mx - sx, y - qh / 2, zz], [mx + sx, y - qh / 2, zz], [mx + sx, y + qh / 2, zz], [mx - sx, y + qh / 2, zz]], [0, 0, nz], [[ua, vb], [ub, vb], [ub, va], [ua, va]], cc);
    for (let j = 0; j < 4; j++) put(z + nz * (0.012 + j * 0.011), j < 3 ? dk : col.map((v) => v * lit));
    // つき出し看板（両面）
    const bx = u.x0 + 0.42, bz = u.zf - u.s * 0.71, bw = Math.min(0.92, 0.34 / cap * asp), bh = bw / asp, fc = toLin(u.fg);
    for (const e of [-1, 1]) { const q = -e * bw / 2; quad([[bx + e * 0.0365, LEVEL[u.f] + 2.79 - bh / 2, bz - q], [bx + e * 0.0365, LEVEL[u.f] + 2.79 - bh / 2, bz + q], [bx + e * 0.0365, LEVEL[u.f] + 2.79 + bh / 2, bz + q], [bx + e * 0.0365, LEVEL[u.f] + 2.79 + bh / 2, bz - q]], [e, 0, 0], [[ua, vb], [ub, vb], [ub, va], [ua, va]], fc); }
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.minFilter = THREE.LinearMipmapLinearFilter;
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); geo.setIndex(I);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t, vertexColors: true, transparent: true, alphaTest: 0.35, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  m.material.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a = smoothstep(0.3, 0.7, texture2D(map, vMapUv).a);'); };
  m.frustumCulled = false; m.renderOrder = 1; m.layers.enable(2);
  return m;
}

// 見ている場所から遠い物・ちがう階の物を減らす。区画の名前の1文字目＝種類、2文字目＝階
const ML_FAR = { a: [999, 95], c: [999, 95], b: [200, 60], s: [190, 80], l: [130, 60], d: [24, 13], i: [44, 26], p: [75, 45], g: [84, 60], w: [56, 34], h: [170, 170], r: [999, 95] };       // [同じ階, ちがう階] の見える距離
const ML_UP = /^(tile|plank|carp|trim|band|fabric|gcar|lane|stone)$/;      // 上を向いた平らな面（床）の材質
const ML_K = { low: 0.5, mid: 0.78, high: 1 };
function mlLod(dt) {
  if (!ML.on || (ML.lod -= dt) > 0) return;
  ML.lod = 0.12;
  const c = camera.position, k = ML_K[settings.quality] || 1, cf = c.y > LEVEL[2] - 0.6 ? 2 : c.y > LEVEL[1] - 0.6 ? 1 : 0;
  for (const p of ['all', settings.theme]) if (ML.th[p]) for (const m of ML.th[p].children) {
    let q = m.userData.q;
    if (!q) { m.updateWorldMatrix(false, false); const s = (m.boundingSphere || m.geometry.boundingSphere).clone(); if (!m.userData.inst) s.applyMatrix4(m.matrix); const h = m.userData.h, r = m.userData.inst ? null : [h.o[0], h.o[2], h.hi[0], h.hi[2]]; q = m.userData.q = { far: /^wre/.test(m.userData.p || '') ? ML_FAR.w : ML_FAR[m.userData.c[0]] || ML_FAR.a, f: +m.userData.c[1], x: s.center.x, z: s.center.z, r: s.radius, b: r, leaf: /^(gar|wre|cri)/.test(m.userData.p || '') && m.material.alphaTest > 0, l2: m.layers.isEnabled(2), up: r && h.hi[1] - h.o[1] < 0.2 && ML_UP.test(h.m) ? h.o[1] : 99, dn: r ? m.userData.c[0] === 'c' && h.hi[1] - h.o[1] < 0.6 ? h.hi[1] : 99 : /^(dl|sens|vent|spk|slat)$/.test(m.userData.p) ? (LEVEL[+m.userData.c[1] + 1] || 99) - 0.4 : 99 }; }
    const d = q.b ? Math.hypot(Math.max(q.b[0] - c.x, 0, c.x - q.b[2]), Math.max(q.b[1] - c.z, 0, c.z - q.b[3])) : Math.max(0, Math.hypot(q.x - c.x, q.z - c.z) - q.r), far = q.far[q.f === cf ? 0 : 1];
    m.visible = d < (far > 900 ? far : far * k) && !(q.up < 99 && c.y < q.up - 0.05) && c.y < q.dn;      // 上の階の床の表と、下の階の天井の裏側は見えないので描かない
    if (q.l2) { if (settings.quality !== 'mid' || (d < 30 && q.f === cf)) m.layers.enable(2); else m.layers.disable(2); }      // 画質「中」の床の映り込みは、近くの物だけ
    if (q.leaf) { const n = m.geometry.index.count, r = (d < 6 * k ? 1 : d < 24 * k ? 0.5 : 0.26) * (settings.quality === 'low' ? 0.6 : 1); m.geometry.setDrawRange(0, Math.floor(n * r / 3) * 3); }      // 葉の飾りは、遠いほど葉の数を減らす
  }
  // 店の商品：近い時だけ細かい形、遠い時は同じ大きさの箱
  const dn = ML_ITEM[settings.quality] || ML_ITEM.mid;
  for (const g of interiorLoaded.values()) { const q = g.userData.items; if (!q) continue; for (const e of q) { const d = Math.hypot(Math.max(e.r[0] - c.x, 0, c.x - e.r[2]), Math.max(e.r[1] - c.z, 0, c.z - e.r[3])); const hi = d < dn[0]; for (const m of e.hi) m.visible = hi; if (e.lo) e.lo.visible = !hi && d < dn[1]; } }
}
const ML_ITEM = { low: [1.5, 20], mid: [3, 32], high: [11, 60] };       // 商品を細かく描く距離・箱で描く距離

// ---------------------------------------------------------
// 17c. 店の中（モール全体のパックがある時）：什器の材質を広場の店と同じ物にして、棚と商品を立体にする
//      置き場所と当たり判定は、もとの設計（u.fx）のまま。棚は、もとの箱の中に収める
// ---------------------------------------------------------
const ML_MAT = {            // もとの材質 → [広場の材質, ざらつき, 金属]
  lam: ['std', 0.5, 0], plastic: ['std', 0.4, 0], chrome: ['std', 0.14, 1], steel: ['std', 0.3, 1], metal: ['std', 0.36, 0.85], fabric: ['fabric', 0.95, 0], wood: ['oak', 0.5, 0], stone: ['stone', 0.4, 0],
  qtile: ['std', 0.25, 0], ktile: ['std', 0.25, 0], stile: ['std', 0.3, 0], ceil: ['std', 0.9, 0], glassDark: ['std', 0.08, 0], basic: ['glow', 0, 0], glow: ['glow', 0, 0], glass: ['glass', 0, 0], mlart: ['art', 0.5, 0],
};
function mlGrids(theme) {                 // 店内の明るさの格子を取り出す
  const o = PZ.files.get('mall/light_' + theme), G = PZ.files.get('mall/all').head.grids, n = G.reduce((a, q) => a + q[5] * q[6], 0);
  const dec = (a) => { const f = new Float32Array(a.length); for (let i = 0; i < f.length; i++) { const v = Math.min(a[i] / 255, 0.9), q = v * v; f[i] = q / (1 - q); } return f; };
  const U = dec(pzPlanes(o, n, 3, 1, Uint8Array)), S = dec(pzPlanes(o, n, 3, 1, Uint8Array));
  let k = 0; ML.grids = G.map((q) => { const r = { q, k, U, S }; k += q[5] * q[6]; return r; });
}
function mlGridOf(u) {
  const r = unitBox(u), x = (r[0] + r[2]) / 2, z = (r[1] + r[3]) / 2;
  return ML.grids.find(({ q }) => q[0] === u.f && x > q[1] - q[3] / 2 && x < q[1] + q[3] * (q[5] - 0.5) && z > q[2] - q[4] / 2 && z < q[2] + q[4] * (q[6] - 0.5));
}
const unitBox = (u) => (u.type === 'anchor' ? [u.x0, u.z0, u.x1, u.z1] : [u.x0, Math.min(u.zf, u.zb), u.x1, Math.max(u.zf, u.zb)]);
// 場所 (x,z) の明るさ。up=上向きの面 side=横向きの面
function mlIrr(gr, x, z, up, out) {
  if (!gr) { out[0] = out[1] = out[2] = 0.5; return out; }
  const { q, k, U, S } = gr, a = clamp((x - q[1]) / q[3], 0, q[5] - 1), b = clamp((z - q[2]) / q[4], 0, q[6] - 1), i = Math.min(Math.floor(a), Math.max(0, q[5] - 2)), j = Math.min(Math.floor(b), Math.max(0, q[6] - 2)), fa = a - i, fb = b - j, w = q[5];
  for (let c = 0; c < 3; c++) {
    const f = (A) => { const p = (k + j * w + i) * 3 + c, i1 = i + 1 < w ? 3 : 0, j1 = j + 1 < q[6] ? w * 3 : 0; return (A[p] * (1 - fa) + A[p + i1] * fa) * (1 - fb) + (A[p + j1] * (1 - fa) + A[p + j1 + i1] * fa) * fb; };
    const s = f(S); out[c] = up > 0 ? s + (f(U) * 0.85 - s) * up : s * (1 + 0.35 * up);
  }
  return out;
}
const lum = (c) => { const l = toLin(c); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
const mlQuad = (...a) => face(...a);        // mlInterior の中では face を別の意味で使っているため
const mlEnc = (v) => clamp(Math.sqrt(v / (1 + v)), 0, 1) * 255;

const ML_LINEN = [0xefe9df, 0xd9cdb9, 0xb9a88f, 0x8c8f8a, 0x5e6a72, 0x3b4450, 0xf6f4f0, 0xc7b8a5];
const ML_PALS = [
  [0xf3efe7, 0xd8ccb8, 0xa9967c, 0x6f6a60, 0x35383d, 0x4d5d6c, 0xb7553f], [0xf6f3ee, 0xe6c9c3, 0xcf9d97, 0x9a6b6c, 0x5a4a50, 0xc9c5bd, 0x8a9a86], [0xf1f1ef, 0x1f2329, 0x4b5058, 0x878c92, 0x25344c, 0xb9bcc0, 0x7c2430],
  [0xefe8d6, 0x5a6a4a, 0x8b7b52, 0x3e4635, 0xc3a873, 0x9b5a34, 0xd9d3c4], [0xf4f6f8, 0x7fa3c7, 0x2f4f7c, 0xd8e2ea, 0xe7c35a, 0x1d2b44, 0xb8c9d6], [0xfbf3f4, 0xe59aae, 0xa9c8dc, 0xf2d488, 0xb7a3cf, 0x8fc0a6, 0xffffff],
];
const ML_GOODS = [0xd8c6a4, 0xf0ece2, 0xb5463c, 0x2f5f6e, 0xe2b04a, 0x6f8f5e, 0x3a3f46, 0xc8d3d8, 0xe08a5a];

// 商品の区画を、棚・ラック・台の上に分ける
function mlSortFx(u) {
  const fx = u.fx, keep = new Set(fx), sh = [], racks = [], tops = [];
  const P = fx.filter((o) => o.t === 'prod'), used = new Set();
  const near = (a, b, e) => a.x0 > b.x0 - e && a.x1 < b.x1 + e && a.z0 > b.z0 - e && a.z1 < b.z1 + e;
  for (const p of P) {
    if (used.has(p)) continue;
    if (p.dir === '+y') { used.add(p); keep.delete(p); tops.push(p); continue; }
    if (p.reg === 7) continue;                                   // 冷蔵ケースは、ガラスの中の絵のまま
    const w = p.x1 - p.x0, d = p.z1 - p.z0, box = fx.find((o) => o.t === 'box' && o.block && o.y1 - o.y0 > 1 && near(p, o, 0.08) && (o.x1 - o.x0) - w < 0.7 && (o.z1 - o.z0) - d < 0.7);
    const al = p.dir[1] === 'z', mates = P.filter((o) => !used.has(o) && o !== p && o.reg !== 7 && o.dir !== '+y' && Math.abs(o.x0 - p.x0) + Math.abs(o.x1 - p.x1) + Math.abs(o.z0 - p.z0) + Math.abs(o.z1 - p.z1) < 0.05);
    if (box) {
      if (Math.min(box.x1 - box.x0, box.z1 - box.z0) < 0.34) continue;
      const all = [p, ...mates], long = box.x1 - box.x0 >= box.z1 - box.z0 ? 'z' : 'x', face = all.filter((o) => o.dir[1] === long); if (!face.length) face.push(...all.filter((o) => o.dir[1] !== long).slice(0, 1));
      for (const o of all) { used.add(o); keep.delete(o); } keep.delete(box);
      sh.push({ box, face });
    } else if (p.reg === 3 && mates.length && (al ? d : w) < 0.6) { for (const o of [p, ...mates]) { used.add(o); keep.delete(o); } racks.push(p); }
  }
  return { keep: [...keep], sh, racks, tops };
}

// メニュー板の絵：横長の板を4種類（0 飲み物 / 1 軽食 / 2 定食 / 3 めん・丼）。横に長い画面は、同じ形の板をならべて作る
function mlMenuMat() {
  const c = makeCanvas(1024, 512), g = c.getContext('2d');
  const disc = (x, y, r, col, sy = 0.62) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, r, r * sy, 0, 0, Math.PI * 2); g.fill(); };
  const rr = (x, y, w, h, r, col) => { g.fillStyle = col; g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fill(); };
  const plate = (x, y, r = 56) => { disc(x + 3, y + 7, r, 'rgba(0,0,0,.35)'); disc(x, y, r, '#f6f3ec'); disc(x, y, r * 0.8, '#e6e1d6'); disc(x, y - 1, r * 0.78, '#faf8f3'); };
  const cup = (x, y, col, foam) => { disc(x, y + 26, 46, '#e9e4da', 0.36); disc(x, y + 24, 34, '#fbf9f4', 0.36); g.fillStyle = '#fbf9f4'; g.beginPath(); g.moveTo(x - 33, y - 14); g.quadraticCurveTo(x - 28, y + 28, x, y + 28); g.quadraticCurveTo(x + 28, y + 28, x + 33, y - 14); g.fill(); g.strokeStyle = '#fbf9f4'; g.lineWidth = 7; g.beginPath(); g.arc(x + 36, y + 0, 12, -1.4, 1.6); g.stroke(); disc(x, y - 14, 33, '#e8e2d6', 0.34); disc(x, y - 13, 29, col, 0.32); if (foam) { disc(x, y - 13, 15, foam, 0.36); disc(x - 4, y - 14, 7, col, 0.36); } };
  const bowl = (x, y, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(x - 56, y - 6); g.quadraticCurveTo(x - 44, y + 40, x, y + 40); g.quadraticCurveTo(x + 44, y + 40, x + 56, y - 6); g.fill(); disc(x, y - 6, 56, '#f4efe4', 0.44); };
  const F = {
    coffee: (x, y) => cup(x, y, '#3a1f12'), latte: (x, y) => cup(x, y, '#b98555', '#f6e8d2'), matcha: (x, y) => cup(x, y, '#7f9a45', '#e6eccb'),
    sand: (x, y) => { plate(x, y); for (const d of [-20, 14]) { rr(x + d - 14, y - 30, 32, 40, 4, '#e9c58d'); rr(x + d - 9, y - 26, 6, 33, 1, '#f7efdc'); rr(x + d - 3, y - 26, 4, 33, 1, '#6da04a'); rr(x + d + 1, y - 26, 5, 33, 1, '#d2503c'); rr(x + d + 6, y - 26, 6, 33, 1, '#f7efdc'); } },
    pan: (x, y) => { plate(x, y); for (let i = 0; i < 3; i++) { disc(x, y + 4 - i * 9, 36, '#a86a2f', 0.42); disc(x, y + 1 - i * 9, 36, '#e2a95c', 0.42); } rr(x - 9, y - 27, 18, 11, 2, '#fff0a8'); g.fillStyle = 'rgba(140,70,15,.75)'; g.fillRect(x + 12, y - 16, 6, 22); },
    cake: (x, y) => { plate(x, y); g.fillStyle = '#f7e6ae'; g.beginPath(); g.moveTo(x - 34, y - 10); g.lineTo(x + 32, y - 24); g.lineTo(x + 32, y + 4); g.lineTo(x - 34, y + 14); g.fill(); g.fillStyle = '#d99a4a'; g.beginPath(); g.moveTo(x - 34, y - 10); g.lineTo(x + 10, y - 34); g.lineTo(x + 32, y - 24); g.fill(); g.fillStyle = '#a8662c'; g.fillRect(x - 34, y + 9, 66, 5); disc(x + 6, y - 28, 7, '#c22138', 0.9); },
    hamb: (x, y) => { plate(x, y, 60); disc(x - 10, y, 30, '#4a2413', 0.62); disc(x - 10, y - 4, 29, '#7a4021', 0.58); disc(x - 14, y - 9, 13, '#a35a2e', 0.5); for (const [a, b, q] of [[30, -14, '#5c9a3a'], [38, -4, '#77b84d'], [32, 8, '#e8842e'], [22, 15, '#f0b13c']]) disc(x + a, y + b, 10, q, 0.7); },
    curry: (x, y) => { plate(x, y, 60); disc(x - 20, y - 4, 28, '#fffdf6', 0.62); disc(x + 14, y + 2, 34, '#8a4a16', 0.6); for (const [a, b, q] of [[8, -4, '#e58a34'], [24, 4, '#e8c06a'], [14, 11, '#c9702a'], [30, -7, '#b85a22']]) disc(x + a, y + b, 7, q, 0.75); },
    omu: (x, y) => { plate(x, y, 60); disc(x, y, 42, '#dfa21f', 0.5); disc(x, y - 4, 41, '#f8cf4a', 0.48); g.strokeStyle = '#c5271f'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - 26, y - 4); g.bezierCurveTo(x - 12, y - 20, x - 6, y + 10, x + 6, y - 6); g.bezierCurveTo(x + 14, y - 18, x + 18, y + 6, x + 28, y - 6); g.stroke(); },
    ramen: (x, y) => { bowl(x, y, '#b3261e'); disc(x, y - 5, 49, '#b5762c', 0.4); g.strokeStyle = '#f3d98a'; g.lineWidth = 3; for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(x - 6 + i * 2, y - 2, 36 - i * 4, 11 - i, 0, 0.2, 2.9); g.stroke(); } disc(x - 20, y - 12, 14, '#c98a6a', 0.6); disc(x + 6, y - 14, 10, '#fff', 0.7); disc(x + 6, y - 14, 5, '#f2a02c', 0.7); rr(x + 22, y - 30, 16, 22, 2, '#1f3a28'); for (let i = 0; i < 5; i++) disc(x - 6 + i * 5, y - 1 + (i % 2) * 3, 3, '#6fae45', 0.8); },
    udon: (x, y) => { bowl(x, y, '#24405e'); disc(x, y - 5, 49, '#d8b06a', 0.4); g.strokeStyle = '#fff8e6'; g.lineWidth = 5; for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(x, y - 1, 38 - i * 7, 12 - i * 2, 0, 0.1, 3); g.stroke(); } for (const d of [-14, 6]) { g.strokeStyle = '#e3a03c'; g.lineWidth = 13; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + d - 10, y - 6); g.quadraticCurveTo(x + d + 6, y - 24, x + d + 24, y - 14); g.stroke(); disc(x + d + 28, y - 14, 5, '#e2583a', 0.9); } },
    kara: (x, y) => { bowl(x, y, '#3b2a22'); disc(x, y - 7, 48, '#fffdf4', 0.4); for (const [a, b] of [[-24, -10], [-4, -17], [18, -11], [-10, -3], [10, -2]]) { disc(x + a, y + b, 14, '#7c4316', 0.75); disc(x + a - 2, y + b - 3, 11, '#bd6e27', 0.7); } disc(x + 32, y - 4, 9, '#6fae45', 0.7); },
  };
  const P = [
    ['DRINK', '#1f2a26', '#e9d9b8', [['coffee', 'ブレンドコーヒー', 380], ['latte', 'カフェラテ', 450], ['matcha', '抹茶ラテ', 480]]],
    ['FOOD & SWEETS', '#33241b', '#f1dcb4', [['sand', 'ミックスサンド', 520], ['pan', 'ホットケーキ', 620], ['cake', 'チーズケーキ', 490]]],
    ['おすすめ', '#7c1f1a', '#ffe9b8', [['hamb', 'ハンバーグ定食', 980], ['curry', 'ビーフカレー', 850], ['omu', 'オムライス', 920]]],
    ['人気メニュー', '#22201e', '#ffd98a', [['ramen', 'しょうゆラーメン', 780], ['udon', '天ぷらうどん', 860], ['kara', 'からあげ丼', 820]]],
  ];
  P.forEach(([head, bg, ink, items], i) => {
    g.save(); g.translate((i % 2) * 512, Math.floor(i / 2) * 256); g.beginPath(); g.rect(0, 0, 512, 256); g.clip();
    g.fillStyle = bg; g.fillRect(0, 0, 512, 256); g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, 0, 512, 48);
    g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = ink; g.font = `800 28px ${JP_FONT}`; g.fillText(head, 22, 26); g.fillStyle = ink; g.globalAlpha = 0.5; g.fillRect(22, 47, 468, 2); g.globalAlpha = 1;
    items.forEach(([k, n, yen], j) => {
      const x = 92 + j * 164; F[k](x, 114);
      g.textAlign = 'center'; g.fillStyle = '#fff'; let s = 20; for (; s > 11; s--) { g.font = `700 ${s}px ${JP_FONT}`; if (g.measureText(n).width < 150) break; } g.fillText(n, x, 190);
      g.fillStyle = ink; g.font = `800 25px ${JP_FONT}`; g.fillText('¥' + yen, x, 222);
    });
    g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.25, 1.25, 1.25) });
}
const ML_WORDS = ['キッチン', '文房具', '収納用品', 'お菓子', 'バス用品', '手芸・工作', 'おもちゃ', 'お掃除', '新刊', '雑誌', 'まんが', '小説', '絵本', '音楽', '雑貨', 'おすすめ'];
function mlWordMat() {      // 売り場の札の文字（白い文字の絵を1枚作って、頂点の色で染める）
  const c = makeCanvas(512, 512), g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  ML_WORDS.forEach((w, i) => { let s = 46; for (; s > 16; s--) { g.font = `800 ${s}px ${JP_FONT}`; if (g.measureText(w).width < 236) break; } g.fillText(w, (i % 2) * 256 + 128, Math.floor(i / 2) * 64 + 34); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const m = new THREE.MeshBasicMaterial({ map: t, vertexColors: true, transparent: true, alphaTest: 0.35, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a = smoothstep(0.3, 0.7, texture2D(map, vMapUv).a);'); };
  return m;
}
function mlInterior(u) {
  if (!MAT.mlword) { MAT.mlword = mlWordMat(); MAT.mlmenu = mlMenuMat(); }
  const f = u.f, Y = LEVEL[f], S = mlSortFx(u), B = new Builder(false), rnd = makeRng(9100 + u.id * 7), gr = mlGridOf(u), pal = ML_PALS[u.id % ML_PALS.length], occ = [], E = [0, 0, 0];
  const menu = S.keep.filter((o) => o.t === 'scr' && o.reg === 2 && o.dir[1] !== 'y');
  buildFixtures(B, f, S.keep.filter((o) => !menu.includes(o)), false);
  // メニュー板：横にのびた1枚の絵のかわりに、同じ形の板を横にならべる
  for (const o of menu) {
    const alX = o.dir[1] === 'z', sg = o.dir[0] === '+' ? 1 : -1, a0 = alX ? o.x0 : o.z0, a1 = alX ? o.x1 : o.z1, h = o.y1 - o.y0, n = Math.max(1, Math.round((a1 - a0) / (h * 1.95))), bw = (a1 - a0) / n, qf = alX ? (sg > 0 ? o.z1 : o.z0) : (sg > 0 ? o.x1 : o.x0), b0 = u.tpl === 'cafe' || u.tpl === 'sweets' || u.kind === 'cinema' ? 0 : 2;
    const fl = alX ? sg > 0 : sg < 0;      // 手前から見て左から右へ
    for (let i = 0; i < n; i++) {
      const g0 = a0 + bw * i + 0.02, g1 = a0 + bw * (i + 1) - 0.02, k = b0 + (i + u.id) % 2, u0 = (k % 2) / 2, v0 = Math.floor(k / 2) / 2, L = fl ? g0 : g1, Rr = fl ? g1 : g0, V = (t, y) => (alX ? [t, Y + y, qf] : [qf, Y + y, t]);
      mlQuad(B.b('mlmenu', f, a0), [V(L, o.y0), V(Rr, o.y0), V(Rr, o.y1), V(L, o.y1)], alX ? [0, 0, sg] : [sg, 0, 0], 0xffffff, [[u0, v0 + 0.5], [u0 + 0.5, v0 + 0.5], [u0 + 0.5, v0], [u0, v0]]);
    }
  }
  // ---- 商品を置く ----
  const cells = new Map();          // 場所ごとに分けて、近い所だけ細かく描く
  const put = (n, x, y, z, yaw, tint, k = 1, sc = 1, up = 0.35, pitch = 0) => {
    if (!PZ.proto.has(n)) return;
    const key = Math.floor(x / 8) + '_' + Math.floor(z / 8); let c = cells.get(key); if (!c) cells.set(key, c = new Map());
    let a = c.get(n); if (!a) c.set(n, a = []);
    mlIrr(gr, x, z, up, E); a.push(x, Y + y, z, yaw, sc, tint, E[0] * k, E[1] * k, E[2] * k, pitch);
  };
  const stack = (x, y, z, yaw, h, k, up) => { const c = rnd.pick(pal), n = Math.min(rnd.i(3, 6), Math.max(1, Math.floor(h / 0.042))); for (let j = 0; j < n; j++) put('fold', x, y + j * 0.041, z, yaw + rnd.f(-0.03, 0.03), c, k, 1, j === n - 1 ? up : 0.1); };
  // 棚の1段（幅w・奥行きd・高さh）に、種類に合った商品をならべる。at(横, 手前からの奥行き)
  const goods = (reg, at, w, d, h, y, yaw, k, up) => {
    const line = (nm, step, dd, fn) => { const n = Math.max(1, Math.floor(w / step)); for (let i = 0; i < n; i++) { const [x, z] = at(-w / 2 + w * (i + 0.5) / n, dd); fn(nm, x, z, i, n); } };
    const one = (nm, tint, sc = 1, jit = 0.1) => (_, x, z) => put(nm, x, y, z, yaw + rnd.f(-jit, jit), typeof tint === 'function' ? tint() : tint, k, sc, up);
    const col = () => rnd.pick(ML_GOODS), white = 0xffffff;
    if (reg === 2) return line('fold', 0.335, 0.15, (_, x, z) => stack(x, y, z, yaw, h - 0.05, k, up));
    if (reg === 4) return line('shoe', 0.25, 0.14, one('shoe', () => rnd.pick(pal), 1, 0.05));
    if (reg === 1) return line('books', 0.39, 0.09, (_, x, z) => { put('books', x, y, z, yaw, white, k, Math.min(1.25, h / 0.24), up); if (h > 0.46) put('books', x, y + 0.24, z, yaw, white, k * 0.9, 1, up); });
    if (reg === 5) { const t = rnd.i(0, 3); if (t === 3) return line('pouch', 0.14, 0.07, one('pouch', () => rnd.pick(pal), 1, 0.05)); const b = 'btl' + rnd.pick([0, 1, 3, 4, 5, 7]); for (const dd of [0.06, 0.15]) line(b, b === 'btl5' ? 0.07 : 0.095, dd, one(b, white, 1, 0.05)); return; }
    if (reg === 0) { const t = rnd.i(0, 3); if (t === 0) return line('box', 0.29, 0.18, (_, x, z) => { const c = col(); for (let j = 0; j < Math.min(2, Math.floor(h / 0.185)); j++) put('box', x, y + j * 0.182, z, yaw, c, k, 1, up); }); if (t === 1) return [0.05, 0.12].forEach((dd) => line('pouch', 0.13, dd, one('pouch', col, 1.1, 0.05))); const b = 'btl' + rnd.pick([2, 4, 6, 7, 3]); return [0.06, 0.15].forEach((dd) => line(b, 0.1, dd, one(b, white, 1, 0.05))); }
    // 6 雑貨
    switch (rnd.i(0, 8)) {
      case 0: return line('box', 0.31, 0.18, (_, x, z) => { const c = col(); for (let j = 0; j < Math.min(2, Math.floor(h / 0.185)); j++) put('box', x, y + j * 0.182, z, yaw, c, k, 1, up); });
      case 1: { const c = [rnd.pick(ML_LINEN), rnd.pick(ML_GOODS)]; return [0.07, 0.18].forEach((dd, j) => line('mug', 0.13, dd, one('mug', c[j], 1, 0.3))); }
      case 2: return line('basket', 0.32, 0.2, one('basket', white, 1, 0));
      case 3: return line('cushion', 0.42, 0.13, (_, x, z) => put('cushion', x, y + 0.185, z, yaw, rnd.pick(pal), k, 0.92, 0, -0.2));
      case 4: return line('towel', 0.155, 0.1, (_, x, z, i, n) => { const c = pal[Math.floor(i / n * 3) % pal.length]; put('towel', x, y, z, 0, c, k, 1, up); if (h > 0.36) put('towel', x, y + 0.16, z, 0, c, k, 1, up); });
      case 5: return line('plates', 0.27, 0.15, one('plates', () => rnd.pick([0xffffff, 0xdfe6e6, 0x9fb3ba, 0xe8dcc8]), 1, 0));
      case 6: return line('ppbox', 0.29, 0.2, (_, x, z) => { for (let j = 0; j < Math.min(2, Math.floor(h / 0.185)); j++) put('ppbox', x, y + j * 0.182, z, yaw, 0xffffff, k, 1, up); });
      case 7: return line('bag', 0.33, 0.12, one('bag', () => rnd.pick(pal), Math.min(1, h / 0.38), 0.05));
      default: return line('books', 0.39, 0.09, (_, x, z) => put('books', x, y, z, yaw, 0xffffff, k, 1.1, up));
    }
  };
  // つるした服。rod＝棒の高さ、a→b に沿って
  const hangers = (ax, az, bx, bz, rod, kinds, k, step = 0.075) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.floor((L - 0.12) / step)), yaw = Math.atan2(bx - ax, bz - az); let kd = rnd.pick(kinds), c = rnd.pick(pal), left = 0;
    for (let i = 0; i < n; i++) {
      if (left-- <= 0) { left = rnd.i(4, 9); c = rnd.pick(pal); kd = rnd.pick(kinds); if (rnd.f(0, 1) < 0.25) continue; }
      const t = (0.06 + (L - 0.12) * (i + 0.5) / n) / L, x = lerp(ax, bx, t), z = lerp(az, bz, t), w = yaw + rnd.f(-0.1, 0.1);
      put('g_' + kd, x, rod - 0.1, z, w, c, k, rnd.f(0.95, 1.03), 0); put('h_' + kd, x, rod - 0.1, z, w, 0xffffff, k, 1, 0.2);
    }
  };
  const kid = u.sub === 'kids', TOP = kid ? ['kid', 'kid', 'kdress'] : ['shirt', 'shirt', 'coat'], LONG = kid ? ['kdress', 'kid'] : ['dress', 'coat', 'dress'], LOW = kid ? ['kid'] : ['pants', 'shirt', 'pants'];
  // ---- 壁の棚・島の棚 ----
  for (const { box: b, face } of S.sh) {
    const lz = b.x1 - b.x0 >= b.z1 - b.z0 || face[0].dir[1] === 'z' && face.length === 1, H = b.y1, T = 0.03, alongX = face[0].dir[1] === 'z', two = face.length > 1, col = b.col, wd = face[0].reg === 1 || lum(col) < 0.42 ? 'wood' : 'lam', pc = wd === 'wood' && lum(col) > 0.6 ? 0xd9b98c : col;
    const [a0, a1, c0, c1] = alongX ? [b.x0, b.x1, b.z0, b.z1] : [b.z0, b.z1, b.x0, b.x1], mid = (c0 + c1) / 2, BX = (p0, q0, y0, p1, q1, y1, o, cc = pc, m = wd) => (alongX ? box(B, m, f, p0, Y + y0, q0, p1, Y + y1, q1, cc, o) : box(B, m, f, q0, Y + y0, p0, q1, Y + y1, p1, cc, o));
    BX(a0, c0, 0, a1, c1, 0.09, { ao: 1, skip: 'b' }, 0x2b2b2d, 'lam'); BX(a0, c0, H - 0.05, a1, c1, H, { ao: 1 });                 // 台輪と天板
    BX(a0, c0, 0.09, a0 + T, c1, H - 0.05, { ao: 1, skip: 'tb' }); BX(a1 - T, c0, 0.09, a1, c1, H - 0.05, { ao: 1, skip: 'tb' });  // 両はしの板
    if (two) BX(a0 + T, mid - 0.012, 0.09, a1 - T, mid + 0.012, H - 0.05, { ao: 1, skip: 'tb' });
    // 島の棚の両はしに、絵のパネルをかける
    if (two && c1 - c0 > 0.75 && H > 1.5) for (const e of [-1, 1]) {
      const uv = ML.art[['deT4', 'deT1', 'deT0', 'deT4'][rnd.i(0, 3)]], w = Math.min(0.66, (c1 - c0) * 0.62) / 2, y0 = H * 0.5 - w * 0.5, y1 = y0 + w * 2 / 0.75, a = (e < 0 ? a0 : a1), f0 = a + e * 0.012, V = (c, y) => (alongX ? [f0, Y + y, c] : [c, Y + y, f0]), l = (alongX ? -e : e) * w;      // l＝見る人から見て左から右へ
      BX(Math.min(a, a + e * 0.01), mid - w - 0.025, y0 - 0.025, Math.max(a, a + e * 0.01), mid + w + 0.025, y1 + 0.025, { ao: 1 }, 0x2b2b2d, 'lam');
      mlQuad(B.b('mlart', f, b.x0), [V(mid - l, y0), V(mid + l, y0), V(mid + l, y1), V(mid - l, y1)], alongX ? [e, 0, 0] : [0, 0, e], 0xffffff, [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
    }
    for (const p of face) {
      const sg = p.dir[0] === '+' ? 1 : -1, back = two ? mid + sg * 0.012 : sg > 0 ? c0 + 0.02 : c1 - 0.02, front = sg > 0 ? c1 : c0, dp = Math.abs(front - back), yaw = alongX ? (sg > 0 ? 0 : Math.PI) : sg * Math.PI / 2, n = Math.max(1, Math.round((a1 - a0 - T * 2) / 1.05)), bw = (a1 - a0 - T * 2) / n;
      if (!two) BX(a0 + T, Math.min(back, back - sg * 0.02), 0.09, a1 - T, Math.max(back, back - sg * 0.02), H - 0.05, { ao: 1, skip: 'tb' });
      occ.push({ x0: alongX ? a0 : Math.min(back, front), x1: alongX ? a1 : Math.max(back, front), z0: alongX ? Math.min(back, front) : a0, z1: alongX ? Math.max(back, front) : a1, y1: H - 0.05, ax: alongX ? 2 : 0, back, dp });
      const hang = p.reg === 3 && dp > 0.4;
      let m0 = -1;
      for (let i = 0; i < n; i++) {
        const s0 = a0 + T + bw * i, sc = s0 + bw / 2; if (i) BX(s0 - 0.012, Math.min(back, front - sg * 0.03), 0.09, s0 + 0.012, Math.max(back, front - sg * 0.03), H - 0.05, { ao: 1, skip: 'tb' });
        const at = (t, d) => { const q = front - sg * (d + 0.05); return alongX ? [sc + t * (sg > 0 ? 1 : -1), q] : [q, sc - t * sg]; };
        const board = (y) => BX(s0 + (i ? 0.012 : 0), Math.min(back, front - sg * 0.035), y - 0.024, s0 + bw - (i < n - 1 ? 0.012 : 0), Math.max(back, front - sg * 0.035), y, { ao: 0.9 });
        let mode = hang ? (m0 = (m0 + rnd.i(1, 2)) % 3) : 9;
        if (mode === 9) {
          const rows = p.reg === 4 ? 6 : p.reg === 1 ? 6 : H > 2 ? 5 : 4, y0 = 0.115, rh = (H - 0.08 - y0) / rows;
          for (let r = 0; r < rows; r++) { const y = y0 + rh * r; board(y); goods(p.reg === 3 ? 2 : p.reg, at, bw - 0.08, dp, rh - 0.05, y + 0.001, yaw, 0.62 + 0.3 * r / rows, r === rows - 1 ? 0.35 : 0.2); }
        } else {
          const rod = (y, kinds, k) => { const q = back + sg * Math.min(dp * 0.52, 0.29), e = 0.03; const [x0, z0, x1, z1] = alongX ? [s0 + e, q, s0 + bw - e, q] : [q, s0 + e, q, s0 + bw - e]; tubeW(B, 'chrome', f, [[x0 - (alongX ? e : 0), Y + y, z0 - (alongX ? 0 : e)], [x1 + (alongX ? e : 0), Y + y, z1 + (alongX ? 0 : e)]], 0.011, 6, 0xdfe3e8); hangers(x0, z0, x1, z1, y, kinds, k); };
          const top = H - 0.42;
          board(top); goods(rnd.i(0, 1) ? 2 : 6, at, bw - 0.08, dp, 0.3, top + 0.001, yaw, 0.95, 0.35);
          if (mode === 0) { rod(top - 0.1, LONG, 0.8); board(0.34); goods(4, at, bw - 0.08, dp, 0.2, 0.341, yaw, 0.6, 0.2); }
          else if (mode === 1) { rod(top - 0.1, TOP, 0.85); const h2 = Math.max(0.95, top - 0.98); rod(h2, LOW, 0.7); }
          else { const y0 = 0.115, rh = (top - y0) / 4; for (let r = 0; r < 4; r++) { board(y0 + rh * r); goods(2, at, bw - 0.08, dp, rh - 0.05, y0 + rh * r + 0.001, yaw, 0.6 + 0.08 * r, 0.25); } }
        }
      }
    }
  }
  // ---- 島の棚の上の札に、売り場の名前を入れる（札の形と場所は元のまま。棚との間に短い支えを足す） ----
  if (u.tpl === 'goods' || u.tpl === 'books') for (const o of S.keep) {
    const w = o.x1 - o.x0, d = o.z1 - o.z0, L = Math.max(w, d), y = o.y1 - o.y0;
    if (o.t !== 'box' || o.y0 < 1.8 || o.y0 > 2.3 || y < 0.4 || y > 0.6 || Math.min(w, d) > 0.1 || L < 0.9 || L > 1.4) continue;
    const alX = w > d, mx = (o.x0 + o.x1) / 2, mz = (o.z0 + o.z1) / 2, k = rnd.i(0, 7) + (u.tpl === 'books' ? 8 : 0), v0 = (Math.floor(k / 2)) / 8, u0 = (k % 2) / 2, hw = L * 0.44, hh = hw / 4, col = lum(o.col) > 0.5 ? 0xb01824 : 0xffffff;
    for (const q of [-0.36, 0.36]) { const px = mx + (alX ? q : 0), pz = mz + (alX ? 0 : q); box(B, 'lam', f, px - 0.018, Y + o.y0 - 0.05, pz - 0.018, px + 0.018, Y + o.y0, pz + 0.018, 0x8d9298, { ao: 1, skip: 'tb' }); }
    for (const e of [-1, 1]) {
      const V = (c, h) => (alX ? [mx + e * c, Y + o.y0 + y / 2 + h, e < 0 ? o.z0 - 0.006 : o.z1 + 0.006] : [e < 0 ? o.x0 - 0.006 : o.x1 + 0.006, Y + o.y0 + y / 2 + h, mz - e * c]);
      mlQuad(B.b('mlword', f, mx), [V(-hw, -hh), V(hw, -hh), V(hw, hh), V(-hw, hh)], alX ? [0, 0, e] : [e, 0, 0], col, [[u0, v0 + 0.125], [u0 + 0.5, v0 + 0.125], [u0 + 0.5, v0], [u0, v0]]);
    }
  }
  // ---- 服のラック ----
  for (const p of S.racks) { const al = p.x1 - p.x0 > p.z1 - p.z0, xm = (p.x0 + p.x1) / 2, zm = (p.z0 + p.z1) / 2, rod = p.y1 + 0.02; if (al) hangers(p.x0 + 0.04, zm, p.x1 - 0.04, zm, rod, rod > 1.35 ? LONG.concat(TOP) : TOP, 0.95); else hangers(xm, p.z0 + 0.04, xm, p.z1 - 0.04, rod, rod > 1.35 ? LONG.concat(TOP) : TOP, 0.95); }
  // ---- 台の上 ----
  for (const p of S.tops) {
    const w = p.x1 - p.x0, d = p.z1 - p.z0, al = w >= d, L = al ? w : d, D = al ? d : w, low = p.y1 < 0.4, sides = D > 0.62 ? [-1, 1] : [1], y = p.y1 + 0.002, k = low ? 0.55 : 1, up = low ? 0.4 : 0.9;
    for (const sg of sides) {
      const yaw = al ? (sg > 0 ? 0 : Math.PI) : sg * Math.PI / 2, n = Math.max(1, Math.round(L / 1.2)), bw = L / n;
      for (let i = 0; i < n; i++) {
        const sc = (al ? p.x0 : p.z0) + bw * (i + 0.5), dep = sides.length > 1 ? D / 2 : D, edge = al ? (sg > 0 ? p.z1 : p.z0) : (sg > 0 ? p.x1 : p.x0), reg = p.reg === 3 ? 2 : p.reg;
        const rows = Math.max(1, Math.floor(dep / (reg === 2 || reg === 4 ? 0.3 : 0.32)));
        for (let r = 0; r < rows; r++) goods(reg, (t, dd) => { const q = edge - sg * (dd + dep * r / rows); return al ? [sc + t * sg, q] : [q, sc - t * sg]; }, bw - 0.06, dep / rows, low ? 0.3 : 0.26, y, yaw, k, up);
      }
    }
  }
  // ---- 形をまとめる ----
  const g = new THREE.Group(), by = new Map();
  for (const bt of B.map.values()) {
    if (!bt.i.l) continue;
    const mm = ML_MAT[bt.mat] || (bt.mat === 'prod' || bt.mat === 'prodC' ? ['f' + bt.mat, 0.6, 0] : null), key = mm ? mm[0] : '=' + bt.mat;
    let q = by.get(key); if (!q) by.set(key, q = []); q.push([bt, mm]);
  }
  for (const [key, L] of by) {
    let nv = 0, ni = 0; for (const [bt] of L) { nv += bt.vc; ni += bt.i.l; }
    const P = new Float32Array(nv * 3), N = new Int8Array(nv * 3), U = new Float32Array(nv * 2), C = new Uint8Array(nv * 4), I = new Uint8Array(nv * 4), X = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni), old = key[0] === '=', FC = old ? new Float32Array(nv * 3) : null;
    let v = 0, x = 0;
    for (const [bt, mm] of L) {
      P.set(bt.p.a.subarray(0, bt.vc * 3), v * 3); U.set(bt.u.a.subarray(0, bt.vc * 2), v * 2);
      for (let i = 0; i < bt.i.l; i++) X[x++] = bt.i.a[i] + v;
      for (let i = 0; i < bt.vc; i++) {
        const a = i * 3, o = (v + i) * 4, px = bt.p.a[a], py = bt.p.a[a + 1] - Y, pz = bt.p.a[a + 2], ny = bt.n.a[a + 1];
        N[(v + i) * 3] = bt.n.a[a] * 127; N[(v + i) * 3 + 1] = ny * 127; N[(v + i) * 3 + 2] = bt.n.a[a + 2] * 127;
        if (old) { FC.set(bt.c.a.subarray(a, a + 3), (v + i) * 3); continue; }
        const gl = mm[0] === 'glow' ? 2.0 / 8 : 1;
        if (u.kind === 'food' && mm[0] === 'std') { const cr = bt.c.a[a], cg = bt.c.a[a + 1], cb = bt.c.a[a + 2], lu = 0.3 * cr + 0.59 * cg + 0.11 * cb; if (Math.max(cr, cg, cb) - Math.min(cr, cg, cb) > 0.12) { bt.c.a[a] = lerp(cr, lu * 1.12, 0.42); bt.c.a[a + 1] = lerp(cg, lu, 0.42); bt.c.a[a + 2] = lerp(cb, lu * 0.82, 0.42); } }      // フードコートの家具は、原色を少し落ちついた色に
        for (let c = 0; c < 3; c++) C[o + c] = Math.min(255, Math.sqrt(Math.max(0, bt.c.a[a + c]) * gl) * 255);
        C[o + 3] = mm[1] * 255; I[o + 3] = mm[2] * 255;
        mlIrr(gr, px, pz, ny, E);
        let k = Math.min(1, 0.5 + 0.5 * py / 0.5) * (ny > -0.2 ? 1 : 0.8);
        for (const q of occ) if (px > q.x0 + 0.004 && px < q.x1 - 0.004 && pz > q.z0 - 0.001 && pz < q.z1 + 0.001 && py < q.y1 + 0.002 && py > 0.08) { const t = clamp(Math.abs((q.ax ? pz : px) - q.back) / q.dp, 0, 1); k = 0.42 + 0.5 * t; break; }
        for (let c = 0; c < 3; c++) I[o + c] = mlEnc(E[c] * k);
      }
      v += bt.vc;
    }
    const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.BufferAttribute(P, 3)); ge.setAttribute('normal', new THREE.BufferAttribute(N, 3, true)); ge.setAttribute('uv', new THREE.BufferAttribute(U, 2)); ge.setIndex(new THREE.BufferAttribute(X, 1));
    if (old) ge.setAttribute('color', new THREE.BufferAttribute(FC, 3)); else { ge.setAttribute('aCol', new THREE.BufferAttribute(C, 4, true)); ge.setAttribute('aIrr', new THREE.BufferAttribute(I, 4, true)); }
    const m = new THREE.Mesh(ge, old ? matFor(key.slice(1)) : pzMaterial(key, false, true)); m.matrixAutoUpdate = false; ge.computeBoundingSphere();
    if (key === 'glass') m.renderOrder = 2;
    g.add(m);
  }
  // ---- 商品のひな形をならべる ----
  g.userData.items = [];
  const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ'), qt = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const inst = (geo, mat, n) => { const ge = new THREE.BufferGeometry(); for (const k in geo.attributes) ge.setAttribute(k, geo.attributes[k]); ge.setIndex(geo.index); ge.boundingBox = geo.boundingBox; ge.boundingSphere = geo.boundingSphere; const m = new THREE.InstancedMesh(ge, mat, n); m.matrixAutoUpdate = false; m.layers.set(1); return m; };
  for (const c of cells.values()) {
    const it = { hi: [], lo: null, r: [1e9, 1e9, -1e9, -1e9] }; let nl = 0;
    for (const [n, a] of c) if (!/^h_/.test(n)) nl += a.length / 10;
    let low = null, lk = 0, LT, LI, l0 = null;
    if (nl) { l0 = mlLowGeo(); LT = new Uint8Array(nl * 3); LI = new Uint8Array(nl * 3); }
    for (const [n, a] of c) {
      const cnt = a.length / 10, T = new Uint8Array(cnt * 3), I = new Uint8Array(cnt * 3), hi = PZ.proto.get(n).map((pr) => [pr, inst(pr.geometry, pzMaterial(pr.userData.h.m, false, true), cnt)]), lb = /^h_/.test(n) ? null : pzLowBox(n);
      if (lb && !low) low = inst(l0, pzMaterial('std', false, true), nl);
      for (let i = 0; i < cnt; i++) {
        const o = i * 10; e.set(a[o + 9], a[o + 3], 0); M.compose(v1.set(a[o], a[o + 1], a[o + 2]), qt.setFromEuler(e), v2.setScalar(a[o + 4])); const t = toLin(a[o + 5]);
        it.r[0] = Math.min(it.r[0], a[o]); it.r[2] = Math.max(it.r[2], a[o]); it.r[1] = Math.min(it.r[1], a[o + 2]); it.r[3] = Math.max(it.r[3], a[o + 2]);
        for (let q = 0; q < 3; q++) { T[i * 3 + q] = Math.sqrt(t[q]) * 255; I[i * 3 + q] = mlEnc(a[o + 6 + q]); }
        for (const [pr, m] of hi) m.setMatrixAt(i, M2.multiplyMatrices(M, pr.matrix));
        if (lb) { low.setMatrixAt(lk, M2.multiplyMatrices(M, lb.m)); const lc = lb.g.attributes.aCol.array; for (let q = 0; q < 3; q++) { LT[lk * 3 + q] = T[i * 3 + q] * lc[q] / 255; LI[lk * 3 + q] = I[i * 3 + q]; } lk++; }
      }
      const tA = new THREE.InstancedBufferAttribute(T, 3, true), iA = new THREE.InstancedBufferAttribute(I, 3, true);
      for (const [, m] of hi) { m.geometry.setAttribute('iTint', tA); m.geometry.setAttribute('iIrr', iA); m.computeBoundingSphere(); m.visible = false; g.add(m); it.hi.push(m); }
    }
    if (low) { low.geometry.setAttribute('iTint', new THREE.InstancedBufferAttribute(LT, 3, true)); low.geometry.setAttribute('iIrr', new THREE.InstancedBufferAttribute(LI, 3, true)); low.computeBoundingSphere(); low.visible = false; g.add(low); it.lo = low; }
    g.userData.items.push(it);
  }
  ML.lod = 0;
  return g;
}
// 遠くの商品に使う、白い箱（色は1つずつ付ける）
function mlLowGeo() {
  if (ML.lowGeo) return ML.lowGeo;
  const g = new THREE.BoxGeometry(1, 1, 1), n = g.attributes.position.count, C = new Uint8Array(n * 4).fill(255), I = new Uint8Array(n * 4), up = g.attributes.normal;
  for (let i = 0; i < n; i++) { C[i * 4 + 3] = 190; I[i * 4] = up.getY(i) > 0.5 ? 158 : 132; }
  g.setAttribute('aCol', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aIrr', new THREE.BufferAttribute(I, 4, true)); g.computeBoundingBox(); g.computeBoundingSphere();
  return (ML.lowGeo = g);
}

// ---------------------------------------------------------
// 17b. 鬼ごっこ本体（ルール設定・道順さがし・鬼CPU・逃げCPU・スタミナ・時間）
// ---------------------------------------------------------

// ---- ルール設定（保存する。壊れていても起動できる） ----
const RULES_KEY = 'megaMallTag.rules.v1';
// 画面で変えられるのは「鬼の人数・逃げCPUの人数・制限時間」だけ
const RULE_DEFS = {
  oniCount:     { min: 1,   max: 30,  step: 1,   def: 5 },   // 鬼になって遊ぶ時は、自分も1人に数える（CPUは最大29体）
  runnerCount:  { min: 0,   max: 30,  step: 1,   def: 20 },
  timeMin:      { min: 3,   max: 20,  step: 1,   def: 10 },
};
// 決まった値（設定画面からは外した。賢さはいちばん上にそろえる）
//  oniSpeed=鬼の速さ oniVision=視界 oniSmart=賢さ stamina=スタミナの量 staminaRegen=回復の速さ releaseSec=放出までの秒数 wave2Min=追加ハンターまでの分
const RULE_FIXED = { oniSpeed: 5.2, oniVision: 30, oniSmart: 5, stamina: 8, staminaRegen: 1.0, releaseSec: 30, wave2Min: 2 };
function defaultRules() { const o = {}; for (const k in RULE_DEFS) o[k] = RULE_DEFS[k].def; return Object.assign(o, RULE_FIXED); }
function loadRules() {
  const r = defaultRules();
  try {
    const raw = localStorage.getItem(RULES_KEY);
    if (!raw) return r;
    const o = JSON.parse(raw);
    if (o && typeof o === 'object') {
      for (const k in RULE_DEFS) {
        const d = RULE_DEFS[k], v = o[k];
        if (typeof v === 'number' && isFinite(v)) r[k] = Math.min(d.max, Math.max(d.min, v));
      }
    }
  } catch (e) { /* 壊れていたら初期値で動かす */ }
  return Object.assign(r, RULE_FIXED);   // 昔のセーブに残っている「速さ」なども、決まった値にそろえる
}
function saveRules() { try { localStorage.setItem(RULES_KEY, JSON.stringify(rules)); } catch (e) { /* 保存できない環境 */ } }
const rules = loadRules();

// ---- 記録（勝った回数・最長の逃げ時間） ----
const RECORD_KEY = 'megaMallTag.record.v1';
function loadRecord() {
  // hPlays／hWins／hBest＝鬼になって遊んだ回数・勝った回数・全員確保までの最速秒数
  const r = { plays: 0, wins: 0, best: 0, coins: 0, hPlays: 0, hWins: 0, hBest: 0 };
  try {
    const o = JSON.parse(localStorage.getItem(RECORD_KEY) || 'null');
    if (o && typeof o === 'object') {
      for (const k of ['plays', 'wins', 'best', 'coins', 'hPlays', 'hWins', 'hBest']) if (typeof o[k] === 'number' && isFinite(o[k]) && o[k] >= 0) r[k] = o[k];
    }
  } catch (e) { /* 壊れていたら0から */ }
  return r;
}
function saveRecord() { try { localStorage.setItem(RECORD_KEY, JSON.stringify(record)); } catch (e) { /* 保存できない環境 */ } }
const record = loadRecord();

// 鬼の賢さ（1〜5）ごとの中身
//  search=見失ってから探す秒数 assist=仲間を呼ぶ距離 predict=逃げる先を読む秒数 react=気づくまでの秒数 hear=足音が聞こえる距離 wc=トイレや店の奥を調べる確率
const SMART = [null,
  { search: 12, assist: 0,  predict: 0.0, react: 0.75, hear: 7,  wc: 0.2 },
  { search: 18, assist: 22, predict: 0.4, react: 0.6,  hear: 10, wc: 0.35 },
  { search: 25, assist: 34, predict: 0.8, react: 0.45, hear: 13, wc: 0.5 },
  { search: 36, assist: 46, predict: 1.1, react: 0.32, hear: 16, wc: 0.65 },
  { search: 60, assist: 75, predict: 1.6, react: 0.16, hear: 24, wc: 0.85 },   // 最大（いまはこれに固定）。前より少し賢くした
];
const smartOf = () => SMART[Math.round(clamp(rules.oniSmart, 1, 5))];

// ---------------------------------------------------------
// 道順さがし用の地図（0.5mマス。当たり判定の4マス分＝1マス）
// ---------------------------------------------------------
const NC = 0.5, NW = GW >> 1, NH = GH >> 1, NN = NW * NH;
// 0=通れない 1=通れる 2=壁ぎわ（通れるけど、なるべく真ん中を歩きたい）
const NAV = [new Uint8Array(NN), new Uint8Array(NN), new Uint8Array(NN)];
const navIdx = (x, z) => {
  const i = Math.floor((x - GX0) / NC), k = Math.floor((z - GZ0) / NC);
  if (i < 0 || k < 0 || i >= NW || k >= NH) return -1;
  return k * NW + i;
};
const navX = (idx) => GX0 + ((idx % NW) + 0.5) * NC;
const navZ = (idx) => GZ0 + (Math.floor(idx / NW) + 0.5) * NC;
// エスカレーター（上り・下り）を「階をまたぐ近道」として持つ
const PORTALS = [];               // { fa, xa, za, na, fb, xb, zb, nb, cost, site, up }
const PORTAL_AT = new Map();      // 乗り口のマス番号 → そこから行ける PORTALS の一覧
// 巡回先の候補（16mごとの区画）
const REG = 16, RXN = Math.ceil((GW * CELL) / REG), RZN = Math.ceil((GH * CELL) / REG);
const regions = [[], [], []];     // regions[f][r] = { pts:[[x,z,kind]...], last, f, r }
const regionsList = [];
const wcPoints = [[], [], []];

function navNearest(f, x, z, maxR) {
  const i0 = Math.floor((x - GX0) / NC), k0 = Math.floor((z - GZ0) / NC);
  const nav = NAV[f];
  const R = maxR === undefined ? 8 : maxR;
  for (let r = 0; r <= R; r++) {
    let best = -1, bd = 1e9;
    for (let dk = -r; dk <= r; dk++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dk)) !== r) continue;
      const i = i0 + di, k = k0 + dk;
      if (i < 0 || k < 0 || i >= NW || k >= NH) continue;
      const id = k * NW + i;
      if (!nav[id]) continue;
      const d = (navX(id) - x) ** 2 + (navZ(id) - z) ** 2 + (nav[id] === 2 ? 0.2 : 0);
      if (d < bd) { bd = d; best = id; }
    }
    if (best >= 0) return best;
  }
  return -1;
}

function buildNav() {
  for (let f = 0; f < FLOORS; f++) {
    const G = GRID[f], nav = NAV[f];
    for (let k = 0; k < NH; k++) {
      const r0 = (k * 2) * GW, r1 = r0 + GW;
      for (let i = 0; i < NW; i++) {
        const a = i * 2;
        nav[k * NW + i] = (G[r0 + a] === C_WALK && G[r0 + a + 1] === C_WALK && G[r1 + a] === C_WALK && G[r1 + a + 1] === C_WALK) ? 1 : 0;
      }
    }
    // 壁ぎわの印
    const tmp = new Uint8Array(nav);
    for (let k = 1; k < NH - 1; k++) for (let i = 1; i < NW - 1; i++) {
      const id = k * NW + i;
      if (!tmp[id]) continue;
      if (!tmp[id - 1] || !tmp[id + 1] || !tmp[id - NW] || !tmp[id + NW] || !tmp[id - NW - 1] || !tmp[id - NW + 1] || !tmp[id + NW - 1] || !tmp[id + NW + 1]) nav[id] = 2;
    }
  }
  // エスカレーター：上りは左レーン(q<0)、下りは右レーン(q>0)
  PORTALS.length = 0; PORTAL_AT.clear();
  for (const s of ESC_SITES) {
    for (let f = 0; f < 2; f++) {
      // up=進む向き（上へ） / rev=ベルトと逆向きに歩く（鬼だけが使う。プレイヤーもできるので）
      const add = (fa, pa, qa, fb, pb, qb, up, rev) => {
        const [xa, za] = escPt(s, pa, qa), [xb, zb] = escPt(s, pb, qb);
        const na = navNearest(fa, xa, za, 4), nb = navNearest(fb, xb, zb, 4);
        if (na < 0 || nb < 0) return;
        const P = { fa, xa, za, na: fa * NN + na, fb, xb, zb, nb: fb * NN + nb, cost: rev ? ESC_LEN * 1.6 + 2.5 : ESC_LEN * 0.75 + 1.5, site: s, up, from: f, rev: !!rev, lane: qa };
        PORTALS.push(P);
        if (!PORTAL_AT.has(P.na)) PORTAL_AT.set(P.na, []);
        PORTAL_AT.get(P.na).push(P);
      };
      add(f, -0.75, -LANE_C, f + 1, ESC_LEN + 0.75, -LANE_C, true);
      add(f + 1, ESC_LEN + 0.75, LANE_C, f, -0.75, LANE_C, false);
      // 逆走（上りレーンを下る・下りレーンを上る）
      add(f + 1, ESC_LEN + 0.75, -LANE_C, f, -0.75, -LANE_C, false, true);
      add(f, -0.75, LANE_C, f + 1, ESC_LEN + 0.75, LANE_C, true, true);
    }
  }
  // 区画ごとの巡回先（通路・店の中・トイレ）
  for (let f = 0; f < FLOORS; f++) {
    regions[f] = [];
    for (let r = 0; r < RXN * RZN; r++) regions[f].push(null);
    const addPt = (x, z, kind) => {
      const id = navIdx(x, z);
      if (id < 0 || NAV[f][id] !== 1) return;
      const rx = Math.floor((x - GX0) / REG), rz = Math.floor((z - GZ0) / REG), r = rz * RXN + rx;
      let R = regions[f][r];
      if (!R) { R = regions[f][r] = { pts: [], last: -1e9, f, r, cx: GX0 + (rx + 0.5) * REG, cz: GZ0 + (rz + 0.5) * REG }; regionsList.push(R); }
      if (R.pts.length < 14 || Math.random() < 0.15) { if (R.pts.length >= 14) R.pts[Math.floor(Math.random() * 14)] = [x, z, kind]; else R.pts.push([x, z, kind]); }
    };
    for (const [x, z] of crowd.spots[f]) addPt(x, z, 0);
    for (const [x, z] of crowd.shopSpots[f]) addPt(x, z, 1);
    for (const w of wcs) if (w.f === f) {
      // トイレの中の点（個室の前あたり）
      const z0 = Math.min(w.zf, w.zb), z1 = Math.max(w.zf, w.zb);
      for (let x = w.x0 + 0.75; x < w.x1 - 0.5; x += 1.5) for (let z = z0 + 0.75; z < z1 - 0.5; z += 1.5) {
        const id = navIdx(x, z);
        if (id >= 0 && NAV[f][id]) wcPoints[f].push([x, z]);
      }
      for (const p of wcPoints[f]) addPt(p[0], p[1], 2);
    }
  }
}
// 0.5mマスの地図の上で、まっすぐ通れるか（壁ぎわは通らない）
function navLos(f, x0, z0, x1, z1) {
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 0.25), nav = NAV[f];
  for (let i = 1; i < n; i++) {
    const t = i / n, id = navIdx(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
    if (id < 0 || nav[id] !== 1) {
      // 始点・終点のすぐ近くは壁ぎわでも許す
      if (id >= 0 && nav[id] === 2 && (t * d < 0.8 || (1 - t) * d < 0.8)) continue;
      return false;
    }
  }
  return true;
}
// 見通し（棚や壁で見えないか）
function sightClear(f, x0, z0, x1, z1) {
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 0.4), G = GRID[f];
  for (let i = 1; i < n; i++) {
    const t = i / n, id = cellIdx(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
    if (id < 0) return false;
    const c = G[id];
    if (c === C_SOLID || c === C_EV) return false;
  }
  return true;
}

// ---------------------------------------------------------
// 道順さがし（A*）。重くならないよう、1フレームに使う時間を決めて少しずつ進める
// ---------------------------------------------------------
const NAVF = FLOORS * NN;
const AS = {
  g: new Float32Array(NAVF), par: new Int32Array(NAVF), seen: new Uint32Array(NAVF), done: new Uint32Array(NAVF), gen: 0,
  hn: new Int32Array(1 << 18), hf: new Float32Array(1 << 18), hl: 0,
};
function heapPush(n, fv) {
  if (AS.hl >= AS.hn.length) return false;
  let i = AS.hl++;
  while (i > 0) { const p = (i - 1) >> 1; if (AS.hf[p] <= fv) break; AS.hn[i] = AS.hn[p]; AS.hf[i] = AS.hf[p]; i = p; }
  AS.hn[i] = n; AS.hf[i] = fv;
  return true;
}
function heapPop() {
  const top = AS.hn[0], L = --AS.hl;
  const ln = AS.hn[L], lf = AS.hf[L];
  let i = 0;
  for (;;) {
    let c = 2 * i + 1;
    if (c >= L) break;
    if (c + 1 < L && AS.hf[c + 1] < AS.hf[c]) c++;
    if (AS.hf[c] >= lf) break;
    AS.hn[i] = AS.hn[c]; AS.hf[i] = AS.hf[c]; i = c;
  }
  AS.hn[i] = ln; AS.hf[i] = lf;
  return top;
}
const pathQueue = [];
let pathActive = null;
const PATH_W = 1.25;          // 少しだけ「ゴール方向」を強めて速くする
const PATH_LIMIT = 70000;     // 1回で調べるマスの上限
// 階をまたぐ時の目安（エスカレーターまでの距離＋その先）を先に計算する
function pathHeurInfo(q) {
  const hp = [null, null, null];
  const tf = q.tf;
  const costFrom = (f, x, z) => {
    if (f === tf) return Math.hypot(x - q.tx, z - q.tz);
    let best = 1e9;
    for (const e of hp[f] || []) { const d = Math.hypot(x - e.x, z - e.z) + e.c; if (d < best) best = d; }
    return best;
  };
  const order = tf === 0 ? [1, 2] : tf === 2 ? [1, 0] : [0, 2];
  for (const f of order) {
    if (f === tf) continue;
    const up = tf > f;
    const list = [];
    for (const P of PORTALS) {
      if (P.fa !== f || P.up !== up) continue;
      const c = P.cost + costFrom(P.fb, P.xb, P.zb);
      if (c < 1e8) list.push({ x: P.xa, z: P.za, c });
    }
    hp[f] = list;
  }
  q.hp = hp;
}
function pathH(q, f, x, z) {
  if (f === q.tf) {
    const dx = Math.abs(x - q.tx), dz = Math.abs(z - q.tz);
    return dx > dz ? dx + 0.414 * dz : dz + 0.414 * dx;
  }
  let best = 1e9;
  const l = q.hp[f];
  if (l) for (let i = 0; i < l.length; i++) { const e = l[i]; const d = Math.hypot(x - e.x, z - e.z) + e.c; if (d < best) best = d; }
  return best;
}
// 道順を頼む。同じ人の古い依頼は置き換える
function requestPath(a, tf, tx, tz, prio) {
  a.pathReqT = G.t;
  if (a.pathReq && !a.pathReq.started) { a.pathReq.tf = tf; a.pathReq.tx = tx; a.pathReq.tz = tz; a.pathReq.prio = Math.max(a.pathReq.prio, prio || 0); return; }
  const q = { a, tf, tx, tz, prio: prio || 0, started: false, cancel: false };
  if (a.pathReq) a.pathReq.cancel = true;
  a.pathReq = q;
  pathQueue.push(q);
}
function startPathQuery(q) {
  const a = q.a;
  q.started = true;
  const sf = a.ride ? (a.ride.P.fb) : a.f;
  const sx = a.ride ? a.ride.P.xb : a.x, sz = a.ride ? a.ride.P.zb : a.z;
  const si = navNearest(sf, sx, sz, 6);
  const ti = navNearest(q.tf, q.tx, q.tz, 10);
  if (si < 0 || ti < 0) return false;
  q.sf = sf; q.sx = sx; q.sz = sz;
  q.start = sf * NN + si; q.goal = q.tf * NN + ti;
  pathHeurInfo(q);
  AS.gen++; AS.hl = 0;
  const gen = AS.gen;
  AS.g[q.start] = 0; AS.par[q.start] = -1; AS.seen[q.start] = gen;
  heapPush(q.start, pathH(q, sf, navX(si), navZ(si)) * PATH_W);
  q.exp = 0; q.bestN = q.start; q.bestH = 1e9;
  return true;
}
// 少しずつ進める。true=終わった
function stepPathQuery(q, deadline) {
  const gen = AS.gen;
  const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
  let cnt = 0;
  while (AS.hl > 0) {
    if ((++cnt & 255) === 0 && performance.now() > deadline) return false;
    const n = heapPop();
    if (AS.done[n] === gen) continue;
    AS.done[n] = gen;
    if (n === q.goal) { q.found = q.goal; return true; }
    if (++q.exp > PATH_LIMIT) { q.found = q.bestN; return true; }
    const f = (n / NN) | 0, idx = n - f * NN, i = idx % NW, k = (idx / NW) | 0;
    const nav = NAV[f], g0 = AS.g[n], base = f * NN;
    const x = GX0 + (i + 0.5) * NC, z = GZ0 + (k + 0.5) * NC;
    const h0 = pathH(q, f, x, z);
    if (h0 < q.bestH) { q.bestH = h0; q.bestN = n; }
    for (let d = 0; d < 8; d++) {
      const ni = i + DX[d], nk = k + DZ[d];
      if (ni < 0 || nk < 0 || ni >= NW || nk >= NH) continue;
      const id2 = nk * NW + ni, v = nav[id2];
      if (!v) continue;
      if (d >= 4 && (!nav[k * NW + ni] || !nav[nk * NW + i])) continue;
      const m = base + id2;
      if (AS.done[m] === gen) continue;
      const g = g0 + (d >= 4 ? 0.7071 : 0.5) * (v === 2 ? 2.4 : 1);
      if (AS.seen[m] !== gen || g < AS.g[m]) {
        AS.seen[m] = gen; AS.g[m] = g; AS.par[m] = n;
        if (!heapPush(m, g + pathH(q, f, GX0 + (ni + 0.5) * NC, GZ0 + (nk + 0.5) * NC) * PATH_W)) { q.found = q.bestN; return true; }
      }
    }
    const pl = PORTAL_AT.get(n);
    if (pl) for (const P of pl) {
      if (P.rev && q.a.kind !== 'oni') continue;   // 逆走は鬼だけ
      const m = P.nb;
      if (AS.done[m] === gen) continue;
      const g = g0 + P.cost;
      if (AS.seen[m] !== gen || g < AS.g[m]) {
        AS.seen[m] = gen; AS.g[m] = g; AS.par[m] = n;
        heapPush(m, g + pathH(q, P.fb, P.xb, P.zb) * PATH_W);
      }
    }
  }
  q.found = q.bestN;
  return true;
}
// 見つかったマスの並びを、曲がり角だけの道順にする
function finishPath(q) {
  const nodes = [];
  let n = q.found, guard = 0;
  while (n >= 0 && guard++ < 200000) { nodes.push(n); if (n === q.start) break; n = AS.par[n]; }
  nodes.reverse();
  const out = [];
  let seg = [{ x: q.sx, z: q.sz }], segF = q.sf;
  const flush = (escP) => {
    // ひもを引っぱるように、見通せる所まで飛ばす
    const pts = seg;
    let i = 0;
    while (i < pts.length - 1) {
      let j = Math.min(pts.length - 1, i + 48);
      while (j > i + 1 && !navLos(segF, pts[i].x, pts[i].z, pts[j].x, pts[j].z)) j = i + Math.max(1, (j - i) >> 1);
      // 届いた所から、少しずつ先へ伸ばせるか
      while (j + 1 < pts.length && j - i < 60 && navLos(segF, pts[i].x, pts[i].z, pts[j + 1].x, pts[j + 1].z)) j++;
      out.push({ f: segF, x: pts[j].x, z: pts[j].z, esc: null });
      i = j;
    }
    if (escP) {
      if (!out.length || out[out.length - 1].f !== segF || Math.hypot(out[out.length - 1].x - escP.xa, out[out.length - 1].z - escP.za) > 0.3) out.push({ f: segF, x: escP.xa, z: escP.za, esc: escP });
      else out[out.length - 1].esc = escP;
    }
  };
  for (let t = 1; t < nodes.length; t++) {
    const a = nodes[t - 1], b = nodes[t];
    const fa = (a / NN) | 0, fb = (b / NN) | 0;
    if (fa !== fb) {
      const P = (PORTAL_AT.get(a) || []).find((p) => p.nb === b);
      flush(P);
      seg = P ? [{ x: P.xb, z: P.zb }] : [];
      segF = fb;
      continue;
    }
    const idx = b - fb * NN;
    seg.push({ x: navX(idx), z: navZ(idx) });
  }
  // 最後は目的地そのもの（通れる場所なら）
  if (q.found === q.goal && seg.length) {
    const id = navIdx(q.tx, q.tz);
    if (id >= 0 && NAV[q.tf][id]) seg.push({ x: q.tx, z: q.tz });
  }
  flush(null);
  if (out.length && out[0].f === q.sf && Math.hypot(out[0].x - q.sx, out[0].z - q.sz) < 0.05) out.shift();
  return out;
}
function updatePaths() {
  const deadline = performance.now() + (Q().crowd < 80 ? 2.2 : 3.0);
  let guard = 0;
  while (performance.now() < deadline && guard++ < 12) {
    if (!pathActive) {
      if (!pathQueue.length) return;
      // 急ぎ（追跡・逃走）を先に
      let bi = 0;
      for (let i = 1; i < pathQueue.length; i++) if (pathQueue[i].prio > pathQueue[bi].prio) bi = i;
      const q = pathQueue.splice(bi, 1)[0];
      if (q.cancel || !q.a.alive) continue;
      if (!startPathQuery(q)) { q.a.pathReq = null; q.a.pathFail = (q.a.pathFail || 0) + 1; continue; }
      pathActive = q;
    }
    const q = pathActive;
    if (stepPathQuery(q, deadline)) {
      pathActive = null;
      if (q.cancel || !q.a.alive) continue;
      const a = q.a;
      a.pathReq = null;
      const p = finishPath(q);
      a.path = p; a.pi = 0;
      a.pathOk = q.found === q.goal;
      a.pathFail = a.pathOk ? 0 : (a.pathFail || 0) + 1;
      a.pathGotT = G.t;
    }
  }
}

// ---------------------------------------------------------
// ゲームの状態
// ---------------------------------------------------------
const G = {
  mode: 'explore', phase: 'none', t: 0, count: 0, timeLeft: 600, timeTotal: 600,
  agents: [], oni: [], runners: [],
  stamina: 8, staminaMax: 8, tired: false,
  noise: null, danger: 0, dangerShown: 0, spottedCount: 0, dist: 0,
  heartT: 0, caughtBy: null, caughtT: 0, result: null, warned60: false, warned10: 0, chasing: false, lastLeft: -1,
  meshes: null, fx: [],
  hbox: false, hboxMesh: null, hboxSign: null, countTotal: 0, bcT: 0,
  wave2Left: 0, wave2At: 0, wave2Warned: false, wave2Beep: 0,
};
// 当たり判定（エレベーターのかごには入らない）
function agentBlocked(f, x, z, r) {
  const g = GRID[f];
  const i0 = Math.floor((x - r - GX0) / CELL), i1 = Math.floor((x + r - GX0) / CELL);
  const k0 = Math.floor((z - r - GZ0) / CELL), k1 = Math.floor((z + r - GZ0) / CELL);
  for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
    if (i < 0 || k < 0 || i >= GW || k >= GH) return true;
    if (g[k * GW + i] === C_WALK) continue;
    const cx0 = GX0 + i * CELL, cz0 = GZ0 + k * CELL;
    const px = clamp(x, cx0, cx0 + CELL), pz = clamp(z, cz0, cz0 + CELL);
    if ((x - px) * (x - px) + (z - pz) * (z - pz) < r * r) return true;
  }
  return false;
}
const AGENT_R = 0.22;   // 少し細めにして、厨房の入口などの狭い所も通れるようにする
function randomPublicSpot(f) { const l = crowd.spots[f]; return l[Math.floor(Math.random() * l.length)]; }
function spotOk(f, x, z) { const id = navIdx(x, z); return id >= 0 && NAV[f][id] === 1; }

function makeAgent(kind, f, x, z, i) {
  const a = {
    kind, idx: i, alive: true, f, x, z, y: LEVEL[f], yaw: Math.random() * Math.PI * 2, vx: 0, vz: 0, spd: 0,
    path: null, pi: 0, pathReq: null, pathReqT: -9, pathGotT: -9, pathFail: 0, ride: null,
    state: 'wander', stateT: 0, phase: Math.random() * 6, amp: 0, lod: 0, think: Math.random() * 0.3,
    stuckT: 0, lastX: x, lastZ: z, lastCheck: 0, skipT: 0, wait: 0, target: null,
  };
  return a;
}

// ---- 見た目（買い物客と同じ人型を使い、鬼はツノと光る目をつける） ----
// 鬼は最大30体（終盤の追加分も入れて32）、逃げCPUは最大30人
const AGENT_MAX = 64, ONI_MAX = 32;
const ONI_CLASSIC = false;   // true にすると、むかしの鬼（ツノと光る目）にもどる
function buildAgentMeshes() {
  if (G.meshes) return;
  const mat = crowd.people[0].material;
  const M = { body: [], shadow: null, horn: null, eye: null };
  // 0=ふつうの人（ブロック風） 1=ハンター（ブロック風・黒スーツ）
  for (const hunter of [false, true]) {
    const g = blockyGeometry(hunter);
    for (const a of ['iShirt', 'iPants', 'iSkin', 'iHair']) g.setAttribute(a, new THREE.InstancedBufferAttribute(new Float32Array(AGENT_MAX * 3), 3));
    const w = new THREE.InstancedBufferAttribute(new Float32Array(AGENT_MAX * 2), 2); w.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iWalk', w);
    const m = new THREE.InstancedMesh(g, mat, AGENT_MAX);
    m.frustumCulled = false; m.count = 0;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(m);
    M.body.push(m);
  }
  M.shadow = new THREE.InstancedMesh(crowd.shadow.geometry, crowd.shadow.material, AGENT_MAX * 2);
  M.shadow.frustumCulled = false; M.shadow.count = 0; M.shadow.renderOrder = 1;
  M.shadow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(M.shadow);
  // ツノ（少し反った円すい）
  const hg = new THREE.ConeGeometry(0.03, 0.13, 8, 2);
  { const p = hg.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 0.065; p.setX(i, p.getX(i) + y * y * 0.9); } hg.computeVertexNormals(); }
  hg.translate(0, 0.065, 0);
  M.horn = new THREE.InstancedMesh(hg, new THREE.MeshStandardMaterial({ color: 0xf1e6cf, roughness: 0.45, metalness: 0 }), ONI_MAX * 2);
  M.horn.frustumCulled = false; M.horn.count = 0; M.horn.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(M.horn);
  const eg = new THREE.SphereGeometry(0.016, 8, 6);
  const em = new THREE.MeshBasicMaterial({ color: 0xffffff }); em.color.setRGB(3.2, 2.4, 0.4);
  M.eye = new THREE.InstancedMesh(eg, em, ONI_MAX * 2);
  M.eye.frustumCulled = false; M.eye.count = 0; M.eye.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(M.eye);
  // プレイヤー自身（三人称の時だけ見える）
  {
    const g = blockyGeometry(false);
    for (const a of ['iShirt', 'iPants', 'iSkin', 'iHair']) g.setAttribute(a, new THREE.InstancedBufferAttribute(new Float32Array(3), 3));
    const w = new THREE.InstancedBufferAttribute(new Float32Array(2), 2); w.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iWalk', w);
    const me = new THREE.InstancedMesh(g, mat, 1);
    me.frustumCulled = false; me.count = 0; me.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const A = g.attributes, setC = (att, hex) => { _col.setHex(hex); att.setXYZ(0, _col.r, _col.g, _col.b); att.needsUpdate = true; };
    setC(A.iShirt, 0x1fb39a); setC(A.iPants, 0x2d4f86); setC(A.iSkin, 0xeec6a3); setC(A.iHair, 0x3a2a1e);
    // 鬼になって遊ぶ時は、ハンターと同じ黒スーツにする
    M.mePaint = (hunter) => {
      if (hunter) { setC(A.iShirt, 0x17181d); setC(A.iPants, 0x111216); setC(A.iHair, 0x0c0c0e); }
      else { setC(A.iShirt, 0x1fb39a); setC(A.iPants, 0x2d4f86); setC(A.iHair, 0x3a2a1e); }
    };
    scene.add(me);
    M.me = me;
    const ms = new THREE.Mesh(crowd.shadow.geometry, crowd.shadow.material);
    ms.renderOrder = 1; ms.visible = false; scene.add(ms);
    M.meShadow = ms;
  }
  G.meshes = M;
}
const RUN_SHIRTS = [0xffd21f, 0xb8f02a, 0x38e1ff, 0xff8a1f, 0xff5fa2, 0x9b7bff];
function paintAgents() {
  const M = G.meshes, R = makeRng(777);
  const pants = [0x1f2a44, 0x2c3e50, 0x34495e, 0x283747, 0x5d4e3a];
  const skins = [0xf3d2b5, 0xeec6a3, 0xe7bb95, 0xdcae86, 0xf6dcc3];
  const hairs = [0x1a1411, 0x241a14, 0x3a2a1e, 0x6b4a32, 0x2b2b2b];
  const slots = [0, 0];
  for (const a of G.agents) {
    a.mi = a.kind === 'oni' ? 1 : 0; a.slot = slots[a.mi]++;
    const m = M.body[a.mi], A = m.geometry.attributes, k = a.slot;
    const setC = (att, hex) => { _col.setHex(hex); att.setXYZ(k, _col.r, _col.g, _col.b); };
    if (a.kind === 'oni') {
      // ハンター：黒いスーツ・黒ズボン・黒い短髪
      setC(A.iShirt, 0x17181d); setC(A.iPants, 0x111216); setC(A.iSkin, R.pick(skins)); setC(A.iHair, 0x0c0c0e);
      a.scale = 1.06;
    } else {
      setC(A.iShirt, RUN_SHIRTS[a.idx % RUN_SHIRTS.length]); setC(A.iPants, R.pick(pants)); setC(A.iSkin, R.pick(skins)); setC(A.iHair, R.pick(hairs));
      a.scale = R.f(0.94, 1.04);
    }
  }
  for (const m of M.body) for (const n of ['iShirt', 'iPants', 'iSkin', 'iHair']) m.geometry.attributes[n].needsUpdate = true;
}
const _am = new THREE.Matrix4(), _ao = new THREE.Object3D();
_ao.rotation.order = 'YXZ';
// 表示用の位置と向きは、計算上の位置になめらかに追いつかせる（遠くの人を間引いて計算してもカクカクしない）
function smoothAgent(a, dt) {
  const far = a.rx === undefined || Math.hypot(a.x - a.rx, a.z - a.rz) > 2.5 || Math.abs(a.y - a.ry) > 1.6;
  if (far || dt <= 0) { a.rx = a.x; a.rz = a.z; a.ry = a.y; a.ryaw = a.yaw; return; }
  const k = 1 - Math.exp(-dt * 16), ky = 1 - Math.exp(-dt * 12), kr = 1 - Math.exp(-dt * 11);
  a.rx += (a.x - a.rx) * k; a.rz += (a.z - a.rz) * k; a.ry += (a.y - a.ry) * ky;
  let d = a.yaw - a.ryaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  a.ryaw += d * kr;
}
function drawAgents(dt) {
  const M = G.meshes;
  if (!M) return;
  const cnt = [0, 0];
  let sh = 0, hi = 0;
  for (const a of G.agents) {
    const m = M.body[a.mi], k = a.slot;
    cnt[a.mi] = Math.max(cnt[a.mi], k + 1);
    if (!a.alive && !a.jailed) { _ao.position.set(0, -50, 0); _ao.scale.setScalar(0.001); _ao.rotation.set(0, 0, 0); _ao.updateMatrix(); m.setMatrixAt(k, _ao.matrix); continue; }
    const sc = a.scale;
    smoothAgent(a, dt || 0);
    const bob = Math.abs(Math.sin(a.phase)) * 0.035 * sc * Math.min(1, a.amp / 0.5);
    _ao.position.set(a.rx, a.ry + bob, a.rz); _ao.rotation.set(a.lean || 0, a.ryaw, 0); _ao.scale.setScalar(sc); _ao.updateMatrix();
    m.setMatrixAt(k, _ao.matrix);
    m.geometry.attributes.iWalk.setXY(k, a.phase, a.amp);
    if (ONI_CLASSIC && a.kind === 'oni' && hi < ONI_MAX) {
      _am.copy(_ao.matrix);
      for (const sx of [-1, 1]) {
        _ao.position.set(sx * 0.055, 1.66, -0.02); _ao.rotation.set(-0.25, 0, -sx * 0.35); _ao.scale.setScalar(1); _ao.updateMatrix();
        _ao.matrix.premultiply(_am); M.horn.setMatrixAt(hi * 2 + (sx > 0 ? 1 : 0), _ao.matrix);
        _ao.position.set(sx * 0.036, 1.6, -0.094); _ao.rotation.set(0, 0, 0); _ao.scale.set(1.2, 0.8, 0.6); _ao.updateMatrix();
        _ao.matrix.premultiply(_am); M.eye.setMatrixAt(hi * 2 + (sx > 0 ? 1 : 0), _ao.matrix);
      }
      hi++;
    }
    if (!a.ride) {
      _ao.position.set(a.rx, a.ry + 0.013, a.rz); _ao.rotation.set(0, a.ryaw, 0); _ao.scale.set(0.62 * sc, 1, 0.5 * sc); _ao.updateMatrix();
      M.shadow.setMatrixAt(sh++, _ao.matrix);
    }
  }
  M.body[0].count = cnt[0]; M.body[1].count = cnt[1];
  M.shadow.count = sh; M.horn.count = hi * 2; M.eye.count = hi * 2;
  for (const m of M.body) { m.instanceMatrix.needsUpdate = true; m.geometry.attributes.iWalk.needsUpdate = true; }
  M.shadow.instanceMatrix.needsUpdate = true; M.horn.instanceMatrix.needsUpdate = true; M.eye.instanceMatrix.needsUpdate = true;
}
function hideAgents() {
  const M = G.meshes;
  if (!M) return;
  M.body[0].count = 0; M.body[1].count = 0; M.shadow.count = 0; M.horn.count = 0; M.eye.count = 0;
  if (M.me) { M.me.count = 0; M.meShadow.visible = false; }
}

// ---------------------------------------------------------
// ハンターボックス（1Fセンターコートの噴水のまわりで、放出まで待機する）
// ---------------------------------------------------------
const HBOX = { f: 0, cx: PLAZA.cx, cz: PLAZA.cz, r: 10.2, wait: 7.6 };
// 待機中は、プレイヤーと逃げCPUは柵の中に入れない
function hboxHit(f, x, z, r) {
  return !!G.hbox && f === HBOX.f && Math.hypot(x - HBOX.cx, z - HBOX.cz) < HBOX.r + r;
}
// ハンターが並ぶ場所（噴水のまわりの輪の上。通れる所だけ）
function hboxSpots(n) {
  const out = [];
  for (const rr of [HBOX.wait, HBOX.wait + 0.8, HBOX.wait + 1.5]) {
    const cand = [];
    for (let k = 0; k < 72; k++) {
      const a = (k / 72) * Math.PI * 2;
      const x = HBOX.cx + Math.cos(a) * rr, z = HBOX.cz + Math.sin(a) * rr;
      if (!spotOk(HBOX.f, x, z) || agentBlocked(HBOX.f, x, z, AGENT_R + 0.1)) continue;
      cand.push([x, z]);
    }
    // 輪の上でなるべく等間隔になるように選ぶ
    const want = n - out.length;
    if (cand.length && want > 0) {
      const stepK = Math.max(1, Math.floor(cand.length / want));
      for (let i = 0; i < cand.length && out.length < n; i += stepK) {
        const c = cand[i];
        if (out.some((o) => Math.hypot(o[0] - c[0], o[1] - c[1]) < 1.4)) continue;
        out.push(c);
      }
    }
    if (out.length >= n) break;
  }
  // それでも足りなければ、柵の外の近くでも
  for (let t = 0; t < 400 && out.length < n; t++) {
    const a = Math.random() * Math.PI * 2, rr = HBOX.r - 1 - Math.random() * 3;
    const x = HBOX.cx + Math.cos(a) * rr, z = HBOX.cz + Math.sin(a) * rr;
    if (!spotOk(HBOX.f, x, z)) continue;
    if (out.some((o) => Math.hypot(o[0] - x, o[1] - z) < 1.2)) continue;
    out.push([x, z]);
  }
  return out;
}
// 柵（赤白のポール＋ロープ＋床の光る輪＋看板）。待機中だけ見せる
function buildHboxMesh() {
  if (G.hboxMesh) return G.hboxMesh;
  const grp = new THREE.Group();
  const y0 = LEVEL[HBOX.f];
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xd8262b, roughness: 0.5, metalness: 0.2 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.4, metalness: 0.3 });
  const ropeMat = new THREE.MeshBasicMaterial({ color: 0xff3030 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x2b2d33, roughness: 0.6, metalness: 0.4 });
  const N = 30, poles = [];
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2;
    const x = HBOX.cx + Math.cos(a) * HBOX.r, z = HBOX.cz + Math.sin(a) * HBOX.r;
    const ok = cellCode(HBOX.f, x, z) === C_WALK;
    poles.push(ok ? [x, z] : null);
  }
  const poleG = new THREE.CylinderGeometry(0.035, 0.035, 0.95, 8);
  const capG = new THREE.SphereGeometry(0.055, 10, 8);
  const baseG = new THREE.CylinderGeometry(0.17, 0.19, 0.04, 14);
  const cnt = poles.filter(Boolean).length;
  const mPole = new THREE.InstancedMesh(poleG, poleMat, cnt), mCap = new THREE.InstancedMesh(capG, capMat, cnt), mBase = new THREE.InstancedMesh(baseG, baseMat, cnt);
  const o = new THREE.Object3D();
  let i = 0;
  for (const p of poles) {
    if (!p) continue;
    o.position.set(p[0], y0 + 0.475, p[1]); o.updateMatrix(); mPole.setMatrixAt(i, o.matrix);
    o.position.set(p[0], y0 + 0.97, p[1]); o.updateMatrix(); mCap.setMatrixAt(i, o.matrix);
    o.position.set(p[0], y0 + 0.02, p[1]); o.updateMatrix(); mBase.setMatrixAt(i, o.matrix);
    i++;
  }
  grp.add(mPole, mCap, mBase);
  // ロープ（となりのポールどうしをつなぐ。少したるませる）
  const ropeG = new THREE.CylinderGeometry(0.014, 0.014, 1, 6);
  ropeG.translate(0, 0.5, 0); ropeG.rotateX(Math.PI / 2);
  const segs = [];
  for (let k = 0; k < N; k++) { const a = poles[k], b = poles[(k + 1) % N]; if (a && b) segs.push([a, b]); }
  const mRope = new THREE.InstancedMesh(ropeG, ropeMat, Math.max(1, segs.length * 2));
  let ri = 0;
  for (const [a, b] of segs) {
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, sag = y0 + 0.78;
    for (const [p, q] of [[[a[0], y0 + 0.88, a[1]], [mx, sag, mz]], [[mx, sag, mz], [b[0], y0 + 0.88, b[1]]]]) {
      const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], L = Math.hypot(dx, dy, dz);
      o.position.set(p[0], p[1], p[2]); o.scale.set(1, 1, L);
      o.lookAt(q[0], q[1], q[2]); o.updateMatrix(); mRope.setMatrixAt(ri++, o.matrix);
      o.scale.set(1, 1, 1); o.rotation.set(0, 0, 0);
    }
  }
  mRope.count = ri;
  grp.add(mRope);
  // 床の光る輪
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.55, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(HBOX.r - 0.18, HBOX.r + 0.18, 96), ringMat);
  ring.rotation.x = -Math.PI / 2; ring.position.set(HBOX.cx, y0 + 0.025, HBOX.cz); ring.renderOrder = 2;
  grp.add(ring);
  // 看板（噴水の上に浮かぶ）
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 160;
  const g = cv.getContext('2d');
  g.fillStyle = 'rgba(16,16,20,0.88)'; g.fillRect(0, 0, 512, 160);
  g.strokeStyle = '#ff3030'; g.lineWidth = 10; g.strokeRect(5, 5, 502, 150);
  g.fillStyle = '#ff3b3b'; g.font = `900 58px ${JP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('HUNTER BOX', 256, 62);
  g.fillStyle = '#ffffff'; g.font = `800 30px ${JP_FONT}`; g.fillText('ハンター待機中・立入禁止', 256, 120);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  spr.scale.set(5.2, 1.625, 1); spr.position.set(HBOX.cx, y0 + 4.6, HBOX.cz);
  grp.add(spr);
  G.hboxSign = spr;
  grp.visible = false;
  scene.add(grp);
  G.hboxMesh = grp;
  return grp;
}
function setHbox(on) {
  G.hbox = on;
  const m = buildHboxMesh();
  m.visible = on;
}
// 放出（wave=1：最初 / wave=2：追加）
function releaseHunters(wave) {
  let n = 0;
  for (const o of G.oni) {
    if (!o.held || o.wave !== wave) continue;
    o.held = false; n++;
    oniSetState(o, 'patrol'); o.path = null; o.wait = Math.random() * 0.6; o.tgt = null; o.claim = null;
  }
  if (!G.oni.some((o) => o.held)) setHbox(false);
  sfxSiren();
  if (wave === 1 && G.hunter) {
    // 鬼になって遊ぶ時（プレイヤーもいっしょに放出）
    broadcast(n > 0 ? `放出！ あなたとハンター${n}体で、逃げCPUを追いかけよう${G.wave2Left > 0 ? `（あとで${G.wave2Left}体追加）` : ''}` : '放出！ 逃げCPUを全員つかまえよう', 4.5);
    splash('放出！', '逃げCPUをつかまえろ！', true);
  } else if (wave === 1) {
    broadcast(G.wave2Left > 0 ? `ハンター${n}体を放出しました！ のこり${G.wave2Left}体はあとで放出されます` : `ハンター${n}体を放出しました！`, 4.5);
    splash('ハンター放出！', 'にげろ！', true);
  } else {
    G.wave2Left = 0;
    broadcast(`追加のハンター${n}体を放出しました！`, 4.5);
    toast('追加のハンターが放出された！', 2.4);
  }
}
// 館内放送の表示
function broadcast(msg, sec) {
  const el = $('broadcast');
  if (!el) return;
  $('bc-text').textContent = msg;
  el.classList.remove('hidden');
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  G.bcT = sec || 4;
  sfxAnnounce();
}
function updateBroadcast(dt) {
  if (!(G.bcT > 0)) return;
  G.bcT -= dt;
  if (G.bcT <= 0) $('broadcast').classList.remove('show');
}
// 画面の演出をもどす（チカチカ・確保・白黒）
function resetScreenFx() {
  $('flicker').style.opacity = '0';
  $('blackout').classList.remove('on');
  $('caught-fx').classList.add('hidden'); $('caught-fx').classList.remove('go');
  canvas.style.filter = '';
  G.shake = 0; G.nearK = 0;
}
function hideBroadcast() {
  G.bcT = 0;
  const el = $('broadcast');
  if (el) { el.classList.remove('show'); el.classList.add('hidden'); }
}
// 放出の流れ（カウントダウン中の放送・第2波）
function updateRelease(dt) {
  if (G.phase === 'count') {
    const before = G.count + dt;
    if (before > 10 && G.count <= 10 && G.countTotal > 12) broadcast('まもなく、ハンターが放出されます', 3.5);
    return;
  }
  if (G.phase !== 'run' || !(G.wave2Left > 0)) return;
  const el = G.timeTotal - G.timeLeft;      // 放出からの経過秒
  const left = G.wave2At - el;
  if (left <= 10 && !G.wave2Warned) { G.wave2Warned = true; broadcast(`10秒後、追加のハンター${G.wave2Left}体を放出します`, 4); }
  if (left <= 3 && left > 0 && Math.ceil(left) !== G.wave2Beep) { G.wave2Beep = Math.ceil(left); sfxBeep(false); }
  if (left <= 0) releaseHunters(2);
}
// ミニマップ・全体マップに柵の場所を描く
function drawHboxOnMap(g, P, size) {
  if (!G.hbox) return;
  const [px, pz] = P(HBOX.cx, HBOX.cz);
  const r = size;
  g.save();
  g.fillStyle = 'rgba(220,30,30,0.35)'; g.strokeStyle = '#ff3030'; g.lineWidth = 2;
  g.beginPath(); g.arc(px, pz, r, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.font = `900 ${Math.max(9, Math.min(13, r * 0.7))}px ${JP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('HUNTER', px, pz);
  g.restore();
}
// 鬼ごっこのスタート地点（ハンターボックスから遠い所。階はランダム）
function tagStartSpot() {
  for (let t = 0; t < 400; t++) {
    const f = Math.floor(Math.random() * 3);
    const s = randomPublicSpot(f);
    if (!spotOk(f, s[0], s[1])) continue;
    const z = cellZone(f, s[0], s[1]);
    if (z === Z_PLAZA || z === Z_ENT) continue;
    const d = Math.hypot(s[0] - HBOX.cx, s[1] - HBOX.cz);
    if (d < (f === HBOX.f ? (t < 300 ? 90 : 60) : (t < 300 ? 70 : 45))) continue;
    if (blockedAt(f, s[0], s[1], CONFIG.playerRadius)) continue;
    return { f, x: s[0], z: s[1] };
  }
  return { f: 0, x: 60, z: 26 };
}

// ---------------------------------------------------------
// ランダムイベント（2分前後ごと）と、終盤の追い込み（のこり2分）
//   blackout：停電（暗くなる。鬼もプレイヤーも見える距離が短くなる）
//   alarm   ：火災報知器（近くのハンター2体に、だいたいの居場所がバレる）
//   speed   ：ハンターの動きが速くなる
//   lost    ：迷子のお知らせ（何も起きない。油断させる）
// ---------------------------------------------------------
const oniSpd = () => rules.oniSpeed * (G.spdK || 1);
const oniVis = () => rules.oniVision * (G.visK || 1);
const EVENT_KINDS = ['blackout', 'alarm', 'speed', 'lost'];
function eventsReset() {
  G.spdK = 1; G.visK = 1; G.event = null; G.eventEnd = 0; G.lastEvent = '';
  G.eventNext = 95 + Math.random() * 30;   // 放出からの秒数
  G.late = false;
  const bo = $('blackout'); if (bo) bo.classList.remove('on');
}
function eventApplyK() {
  // 速さと視界の倍率（イベントと終盤の追い込みをかけあわせる）
  let s = 1, v = 1;
  if (G.event === 'speed') s *= 1.18;
  if (G.event === 'blackout') v *= 0.5;
  if (G.late) { s *= 1.1; v *= 1.15; }
  G.spdK = s; G.visK = v;
}
function startEvent(kind) {
  G.event = kind; G.lastEvent = kind;
  const el = G.timeTotal - G.timeLeft;
  if (kind === 'blackout') {
    G.eventEnd = el + 18;
    $('blackout').classList.add('on');
    broadcast('停電が発生しました。復旧まで、しばらくお待ちください', 4.5);
    sfxPowerDown();
  } else if (kind === 'alarm') {
    G.eventEnd = el + 6;
    broadcast('火災報知器が作動しました！ ハンターに居場所が伝わった！', 4.5);
    // 近いハンター2体が、だいたいの場所（数m ずれる）へ向かう
    const p = playerNavPos();
    const list = G.oni.filter((o) => o.alive && !o.held && !o.cab && o.state !== 'chase')
      .map((o) => ({ o, d: Math.hypot(o.x - p.x, o.z - p.z) + Math.abs(o.f - p.f) * 40 })).sort((a, b) => a.d - b.d).slice(0, 2);
    for (const { o } of list) {
      let tx = p.x + (Math.random() - 0.5) * 10, tz = p.z + (Math.random() - 0.5) * 10;
      if (!spotOk(p.f, tx, tz)) { tx = p.x; tz = p.z; }
      oniSetState(o, 'assist'); o.goal = { f: p.f, x: tx, z: tz }; o.path = null;
      requestPath(o, p.f, tx, tz, 2);
    }
    G.alarmT = 0;
  } else if (kind === 'speed') {
    G.eventEnd = el + 25;
    broadcast('ハンターの動きが速くなった！（25秒間）', 4.5);
    sfxSiren();
  } else {
    G.eventEnd = el + 1;
    broadcast('迷子のお知らせです。赤いぼうしの男の子をお見かけの方は、サービスカウンターまで', 5);
  }
  eventApplyK();
}
function endEvent() {
  const k = G.event;
  G.event = null;
  if (k === 'blackout') { $('blackout').classList.remove('on'); broadcast('停電が復旧しました', 3); }
  else if (k === 'speed') toast('ハンターの速さがもとにもどった', 2);
  eventApplyK();
}
function updateEvents(dt) {
  if (G.phase !== 'run') return;
  const el = G.timeTotal - G.timeLeft;
  // 火災報知器の音
  if (G.event === 'alarm') { G.alarmT -= dt; if (G.alarmT <= 0) { G.alarmT = 0.9; sfxAlarm(0.8); } }
  if (G.event && el >= G.eventEnd) endEvent();
  // 次のイベント（のこり2分を切ったら起こさない）
  // 追加ハンターの放出と重ならないようにずらす
  if (!G.event && G.wave2Left > 0 && Math.abs(G.wave2At - el) < 15 && el >= G.eventNext - 1) G.eventNext = G.wave2At + 20;
  if (!G.event && el >= G.eventNext && G.timeLeft > 130) {
    // 鬼になって遊ぶ時は「火災報知器（プレイヤーの居場所がバレる）」は起こさない
    const pool = EVENT_KINDS.filter((k) => k !== G.lastEvent && !(G.hunter && k === 'alarm'));
    startEvent(pool[Math.floor(Math.random() * pool.length)]);
    G.eventNext = el + 100 + Math.random() * 50;
  }
  // 終盤の追い込み：のこり2分でハンターが速くなり、もう1体ふえる
  if (!G.late && G.timeLeft <= 120 && G.timeTotal > 150) {
    G.late = true;
    if (G.event) endEvent();
    eventApplyK();
    const added = addLateHunter();
    broadcast(added ? 'のこり2分！ ハンターが1体追加され、動きも速くなった！' : 'のこり2分！ ハンターの動きが速くなった！', 5);
    sfxSiren();
  }
}
// 終盤に追加するハンター（ハンターボックスから出てくる）
function addLateHunter() {
  if (G.oni.length >= ONI_MAX || G.agents.length >= AGENT_MAX) return false;
  const sp = hboxSpots(1)[0];
  if (!sp) return false;
  const a = makeAgent('oni', HBOX.f, sp[0], sp[1], G.oni.length);
  a.state = 'patrol'; a.sus = 0; a.target = null; a.claim = null; a.held = false; a.wave = 3;
  a.yaw = Math.atan2(-(sp[0] - HBOX.cx), -(sp[1] - HBOX.cz));
  G.agents.push(a); G.oni.push(a);
  paintAgents();
  return true;
}
function sfxPowerDown() {
  if (!auOk()) return;
  const ctx = AU.ctx, t = ctx.currentTime;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(30, t + 1.2);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
  o.connect(g); g.connect(AU.master); o.start(t); o.stop(t + 1.35);
}

// ---------------------------------------------------------
// コイン（スコア）とアイテム
//   アイテム：おとり／煙玉／スタミナドリンク／テレポーター（種類ごとに最大2個まで持てる）
//   マップのランダムな所に落ちていて、拾われると60〜90秒後に別の所へ出てくる
//   PC：Tab を押している間リングメニュー → 左クリック＝スロット1・右クリック＝スロット2 にセット
//       ふだんは 左クリック＝スロット1・右クリック＝スロット2 を使う
//   スマホ：「アイテム」ボタンでリングを開いてセット、スロットをタップで使う
//   逃げCPUも 煙玉・ドリンク・テレポーター を拾って、危ない時に使う
// ---------------------------------------------------------
const COIN_N = 45, LURE_SEC = 9, ITEM_MAX = 2;
const ITEM_KINDS = ['lure', 'smoke', 'drink', 'tele'];
const ITEM_DEF = {
  lure:  { name: 'おとり',           n: 9,  color: 0xff4a3a, css: '#ff4a3a', info: '投げると鳴って、ハンターを引きつける' },
  smoke: { name: '煙玉',             n: 9,  color: 0xb8bec8, css: '#c4c8d0', info: 'けむりで、ハンターの視界を約8秒さえぎる' },
  drink: { name: 'スタミナドリンク', n: 10, color: 0x3d8bff, css: '#3d8bff', info: 'スタミナがすぐに満タンになる' },
  tele:  { name: 'テレポーター',     n: 8,  color: 0xb46bff, css: '#b46bff', info: 'ランダムな場所へワープ（鬼の前に出ることも…）' },
};
const LURE_N = ITEM_DEF.lure.n;
const SMOKE_SEC = 8, SMOKE_R = 4.6, SMOKE_MAX = 6, SMOKE_PUFF = 16, TELE_MIN = 10;
// リングとスロットに出すアイコン
const ITEM_ICON = {
  lure: '<svg viewBox="0 0 32 32"><rect x="8" y="9" width="16" height="17" rx="3" fill="#ff4a3a"/><rect x="8" y="15" width="16" height="3" fill="#ffd23f"/><circle cx="16" cy="6" r="2.4" fill="#fff"/><path d="M4 8q-2 4 0 8M28 8q2 4 0 8" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
  smoke: '<svg viewBox="0 0 32 32"><circle cx="15" cy="19" r="9" fill="#6a707c"/><circle cx="12" cy="16" r="3" fill="#9aa1ad"/><path d="M20 11q3-4 7-3" stroke="#ffb03a" stroke-width="2.4" fill="none" stroke-linecap="round"/><circle cx="27" cy="7" r="2" fill="#ffd23f"/></svg>',
  drink: '<svg viewBox="0 0 32 32"><rect x="10" y="5" width="12" height="23" rx="3" fill="#3d8bff"/><rect x="10" y="5" width="12" height="4" rx="2" fill="#c8d6ea"/><path d="M17 12l-4 7h4l-2 6 6-8h-4l2-5z" fill="#ffe14a"/></svg>',
  tele: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="11" fill="none" stroke="#b46bff" stroke-width="4"/><circle cx="16" cy="16" r="5" fill="#e8d4ff"/><path d="M16 2v5M16 25v5M2 16h5M25 16h5" stroke="#e8d4ff" stroke-width="2" stroke-linecap="round"/></svg>',
};
function pickSpot() {
  for (let t = 0; t < 60; t++) {
    const f = Math.floor(Math.random() * 3);
    const shop = Math.random() < 0.3 && crowd.shopSpots[f].length;
    const l = shop ? crowd.shopSpots[f] : crowd.spots[f];
    const s = l[Math.floor(Math.random() * l.length)];
    if (!spotOk(f, s[0], s[1])) continue;
    if (f === HBOX.f && Math.hypot(s[0] - HBOX.cx, s[1] - HBOX.cz) < HBOX.r + 2) continue;
    return { f, x: s[0], z: s[1] };
  }
  return null;
}
function buildPickupMeshes() {
  if (G.pickMesh) return;
  const coinG = new THREE.CylinderGeometry(0.17, 0.17, 0.045, 18); coinG.rotateX(Math.PI / 2);
  const coinM = new THREE.MeshStandardMaterial({ color: 0xffc928, emissive: 0x6a4a00, roughness: 0.3, metalness: 0.85 });
  // アイテムの形（おとり＝赤い防犯ブザー／煙玉＝黒っぽい玉／ドリンク＝青い缶／テレポーター＝むらさきに光る輪）
  const geo = {
    lure: new THREE.BoxGeometry(0.26, 0.2, 0.14),
    smoke: new THREE.SphereGeometry(0.15, 16, 12),
    drink: new THREE.CylinderGeometry(0.085, 0.085, 0.27, 18),
    tele: new THREE.TorusGeometry(0.15, 0.042, 10, 30),
  };
  const mat = {
    lure: new THREE.MeshStandardMaterial({ color: 0xe8352b, emissive: 0x5a0c08, roughness: 0.45, metalness: 0.2 }),
    smoke: new THREE.MeshStandardMaterial({ color: 0x5c6370, emissive: 0x1a1c22, roughness: 0.7, metalness: 0.1 }),
    drink: new THREE.MeshStandardMaterial({ color: 0x2a7bff, emissive: 0x0b2f7a, roughness: 0.25, metalness: 0.7 }),
    tele: new THREE.MeshStandardMaterial({ color: 0xc27bff, emissive: 0x7a22d8, roughness: 0.3, metalness: 0.4 }),
  };
  const cap = { lure: LURE_N + 8, smoke: ITEM_DEF.smoke.n + 2, drink: ITEM_DEF.drink.n + 2, tele: ITEM_DEF.tele.n + 2 };
  const M = { coin: new THREE.InstancedMesh(coinG, coinM, COIN_N) };
  for (const k of ITEM_KINDS) M[k] = new THREE.InstancedMesh(geo[k], mat[k], cap[k]);
  // 足もとの光る輪と、ふわっと立つ光の柱（アイテムの種類ごとの色）
  const NI = 64;
  const ringG = new THREE.RingGeometry(0.3, 0.5, 32); ringG.rotateX(-Math.PI / 2);
  M.ring = new THREE.InstancedMesh(ringG, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }), NI);
  const beamG = new THREE.CylinderGeometry(0.2, 0.3, 1.7, 16, 1, true); beamG.translate(0, 0.85, 0);
  M.beam = new THREE.InstancedMesh(beamG, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.15, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), NI);
  M.ring.renderOrder = 2; M.beam.renderOrder = 3;
  // 煙玉のけむり（もこもこした玉をたくさん重ねる）
  M.puff = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ color: 0xd6d9de, emissive: 0x4a4d54, roughness: 1, metalness: 0, transparent: true, opacity: 0.66, depthWrite: false }), SMOKE_MAX * SMOKE_PUFF);
  M.puff.renderOrder = 4;
  for (const m of Object.values(M)) { m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
  for (const m of [M.ring, M.beam]) { for (let i = 0; i < NI; i++) m.setColorAt(i, _col.setHex(0xffffff)); m.instanceColor.setUsage(THREE.DynamicDrawUsage); }
  G.pickMesh = M;
}
function pickupsSetup(on) {
  buildPickupMeshes();
  G.pick = []; G.lures = []; G.smokes = []; G.coins = 0;
  G.inv = { lure: 0, smoke: 0, drink: 0, tele: 0 }; G.slots = [null, null]; G.itemsUsed = 0; G.cpuPickT = 0;
  if (on) {
    for (let i = 0; i < COIN_N; i++) { const p = pickSpot(); if (p) G.pick.push({ kind: 'coin', ...p, alive: true, t: 0, ph: Math.random() * 6 }); }
    for (const k of ITEM_KINDS) for (let i = 0; i < ITEM_DEF[k].n; i++) { const p = pickSpot(); if (p) G.pick.push({ kind: k, ...p, alive: true, t: 0, ph: Math.random() * 6 }); }
  }
  closeRing(true);
  updateItemHud();
  drawPickups();
}
function updateItemHud() {
  $('coin-n').textContent = G.coins || 0;
  const show = G.mode === 'tag' && !G.hunter;
  const slots = $('item-slots');
  slots.classList.toggle('hidden', !show);
  slots.classList.toggle('touch', isTouch);
  $('item-ring').classList.toggle('touch', isTouch);
  const inv = G.inv || { lure: 0, smoke: 0, drink: 0, tele: 0 }, sl = G.slots || [null, null];
  for (let i = 0; i < 2; i++) {
    const k = sl[i], el = $('slot-' + i), n = k ? inv[k] : 0;
    const ico = el.querySelector('.ico');
    if (ico.dataset.k !== String(k)) { ico.dataset.k = String(k); ico.innerHTML = k ? ITEM_ICON[k] : ''; }
    el.querySelector('.sn').textContent = k ? n : '';
    el.querySelector('.sname').textContent = k ? ITEM_DEF[k].name : 'からっぽ';
    el.classList.toggle('empty', !k || n <= 0);
  }
  for (const el of document.querySelectorAll('#item-ring .ring-item')) {
    const k = el.dataset.k, n = inv[k] || 0;
    el.querySelector('.ri-n').textContent = `${n}/${ITEM_MAX}`;
    el.classList.toggle('none', !(n > 0));
    el.classList.toggle('s0', sl[0] === k);
    el.classList.toggle('s1', sl[1] === k);
  }
  const tot = ITEM_KINDS.reduce((s, k) => s + (inv[k] || 0), 0);
  $('btn-ring-n').textContent = tot;
}

// ---- リングメニュー（Tab を押している間／スマホは「アイテム」ボタン） ----
const ring = { open: false, vx: 0, vy: 0, sel: null, target: 0 };
// 右・下・左・上の順（リングの並び）
const RING_DIR = ['smoke', 'drink', 'tele', 'lure'];
function buildItemUI() {
  for (const el of document.querySelectorAll('#item-ring .ring-item')) {
    const k = el.dataset.k;
    el.querySelector('.ri-ico').innerHTML = ITEM_ICON[k];
    el.querySelector('.ri-name').textContent = ITEM_DEF[k].name;
  }
}
function openRing() {
  if (state !== 'play' || G.mode !== 'tag' || G.hunter || mapOpen || ring.open) return;
  ring.open = true; ring.vx = 0; ring.vy = 0; ring.sel = null;
  $('item-ring').classList.remove('hidden');
  document.body.classList.add('ring-open');
  updateItemHud();
  updateRingSel();
}
function closeRing(silent) {
  if (!ring.open && silent) { const el = $('item-ring'); if (el) el.classList.add('hidden'); return; }
  ring.open = false;
  const el = $('item-ring'); if (el) el.classList.add('hidden');
  document.body.classList.remove('ring-open');
}
function toggleRing() { if (ring.open) closeRing(); else openRing(); }
// マウスを動かした方向のアイテムを選ぶ
function ringMove(dx, dy) {
  ring.vx += dx; ring.vy += dy;
  const l = Math.hypot(ring.vx, ring.vy), max = 110;
  if (l > max) { ring.vx = (ring.vx / l) * max; ring.vy = (ring.vy / l) * max; }
  if (Math.hypot(ring.vx, ring.vy) > 26) {
    const idx = ((Math.round(Math.atan2(ring.vy, ring.vx) / (Math.PI / 2)) % 4) + 4) % 4;
    ring.sel = RING_DIR[idx];
  }
  updateRingSel();
}
function updateRingSel() {
  const cur = $('ring-cursor');
  if (cur) cur.style.transform = `translate(${ring.vx * 0.55}px, ${ring.vy * 0.55}px)`;
  for (const el of document.querySelectorAll('#item-ring .ring-item')) el.classList.toggle('sel', el.dataset.k === ring.sel);
  const k = ring.sel;
  $('ring-label').textContent = k ? ITEM_DEF[k].name : 'アイテム';
  $('ring-info').textContent = k ? ITEM_DEF[k].info : (isTouch ? 'セット先をえらんで、アイテムをタップ' : 'マウスを動かしてえらぶ');
  for (const b of document.querySelectorAll('#ring-target button')) b.classList.toggle('on', parseInt(b.dataset.s, 10) === ring.target);
}
// アイテムをスロットにセットする（もう片方のスロットにあったら入れかえる）
function assignSlot(k, i) {
  if (!k || !G.slots || ITEM_KINDS.indexOf(k) < 0) return;
  const o = 1 - i;
  if (G.slots[o] === k) G.slots[o] = G.slots[i];
  G.slots[i] = k;
  ring.sel = k;
  sfxClick();
  toast(`スロット${i + 1}：${ITEM_DEF[k].name}${G.inv[k] > 0 ? '' : '（まだ持っていない）'}`, 1.4);
  updateItemHud(); updateRingSel();
}
function useSlot(i) {
  if (G.mode !== 'tag' || G.hunter || state !== 'play' || !G.slots) return;
  const k = G.slots[i];
  if (!k) { toast(isTouch ? 'スロットがからっぽ（「アイテム」でセット）' : 'スロットがからっぽ（Tabでセット）', 1.6); return; }
  if (!(G.inv[k] > 0)) { toast(`${ITEM_DEF[k].name}を持っていない`, 1.4); return; }
  useItem(k);
}
function useItem(k) {
  if (G.mode !== 'tag' || G.hunter || state !== 'play' || !G.inv || !(G.inv[k] > 0) || G.phase === 'over') return false;
  if (G.inJail) { toast('牢屋の中では使えない', 1.4); return false; }
  if (k === 'lure') return throwLure();
  if ((k === 'smoke' || k === 'tele') && (player.ride || player.cab)) { toast('エスカレーター・エレベーターでは使えない', 1.6); return false; }
  let ok = false;
  if (k === 'smoke') { dropSmoke(player.f, player.x, player.z, player); toast('煙玉！ けむりの中はハンターから見えない', 1.8); ok = true; }
  else if (k === 'drink') { G.stamina = G.staminaMax; G.tired = false; sfxDrink(); toast('スタミナ満タン！', 1.4); ok = true; }
  else if (k === 'tele') ok = teleportPlayer();
  if (ok) { G.inv[k]--; G.itemsUsed = (G.itemsUsed || 0) + 1; updateItemHud(); }
  return ok;
}
// おとりを投げる（向いている方へ最大9m。壁があればその手前に落ちる）
function throwLure() {
  if (G.mode !== 'tag' || G.hunter || !G.inv || !(G.inv.lure > 0) || state !== 'play' || player.ride || player.cab) return false;
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  let x = player.x, z = player.z;
  for (let t = 0.5; t <= 9; t += 0.25) {
    const nx = player.x + fx * t, nz = player.z + fz * t;
    if (cellCode(player.f, nx, nz) !== C_WALK) break;
    x = nx; z = nz;
  }
  G.inv.lure--; G.itemsUsed = (G.itemsUsed || 0) + 1;
  G.lures.push({ f: player.f, x, z, t: LURE_SEC, ringT: 0 });
  updateItemHud();
  toast('おとりを投げた！', 1.4);
  sfxClick();
  return true;
}

// ---- 煙玉 ----
function dropSmoke(f, x, z, by) {
  if (!G.smokes) G.smokes = [];
  const puffs = [];
  for (let i = 0; i < SMOKE_PUFF; i++) puffs.push({ a: Math.random() * Math.PI * 2, r: Math.sqrt(Math.random()) * SMOKE_R * 0.72, h: 0.25 + Math.random() * 1.9, sz: 0.95 + Math.random() * 0.75, sp: (Math.random() - 0.5) * 0.6, ph: Math.random() * 6 });
  G.smokes.push({ f, x, z, r: SMOKE_R, t: SMOKE_SEC, age: 0, puffs });
  while (G.smokes.length > SMOKE_MAX) G.smokes.shift();
  const d = Math.hypot(x - player.x, z - player.z) + (f !== playerSightFloor() ? 30 : 0);
  if (d < 40) sfxSmoke(1 - d / 40);
  // 賢いハンターは、近くでけむりが上がったら調べに来る（追いかけている最中は除く）
  for (const o of G.oni) {
    if (!o.alive || o.held || o.ride || o.cab || o.f !== f) continue;
    if (o.state === 'chase' || o.state === 'evuse' || o.state === 'elev' || o.state === 'ambush' || o.state === 'jailguard') continue;
    if (Math.hypot(o.x - x, o.z - z) > 26) continue;
    oniSetState(o, 'listen'); o.goal = { f, x, z }; o.path = null;
    requestPath(o, f, x, z, 1);
  }
  if (G.hunter && by !== player && d < 35) toast('逃げCPUが煙玉を使った！', 1.6);
}
// けむりの広がり（0〜1。出たばかりは小さく、消える前に小さくなる）
const smokeGrow = (s) => clamp(s.age / 0.8, 0.35, 1) * (s.t < 1.2 ? Math.max(0.2, s.t / 1.2) : 1);
// 2点を結ぶ線が、けむりを通るか（ハンターの視線をさえぎる）
function smokeBlocks(f, x0, z0, x1, z1) {
  const L = G.smokes;
  if (!L || !L.length) return false;
  for (const s of L) {
    if (s.f !== f) continue;
    const r = s.r * smokeGrow(s);
    const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz;
    const t = l2 > 1e-6 ? clamp(((s.x - x0) * dx + (s.z - z0) * dz) / l2, 0, 1) : 0;
    const px = x0 + dx * t - s.x, pz = z0 + dz * t - s.z;
    if (px * px + pz * pz < r * r) return true;
  }
  return false;
}
function inSmoke(f, x, z) {
  const L = G.smokes;
  if (!L || !L.length) return 0;
  let k = 0;
  for (const s of L) {
    if (s.f !== f) continue;
    const r = s.r * smokeGrow(s), d = Math.hypot(x - s.x, z - s.z);
    if (d < r) k = Math.max(k, clamp((r - d) / 1.5, 0, 1) * Math.min(1, s.t / 1.2));
  }
  return k;
}

// ---- テレポーター（本当にランダムな場所へ。使った所から10m以内には出ない） ----
function randomTeleSpot(f0, x0, z0, isPlayer) {
  for (let t = 0; t < 300; t++) {
    const f = Math.floor(Math.random() * 3);
    const shop = Math.random() < 0.35 && crowd.shopSpots[f].length;
    const l = shop ? crowd.shopSpots[f] : crowd.spots[f];
    if (!l.length) continue;
    const s = l[Math.floor(Math.random() * l.length)];
    const x = s[0] + (Math.random() - 0.5) * 1.5, z = s[1] + (Math.random() - 0.5) * 1.5;
    if (!spotOk(f, x, z)) continue;
    if (f === f0 && Math.hypot(x - x0, z - z0) < TELE_MIN) continue;
    if (f === HBOX.f && Math.hypot(x - HBOX.cx, z - HBOX.cz) < HBOX.r + 1.5) continue;
    if (f === JAIL.f && Math.hypot(x - JAIL.cx, z - JAIL.cz) < JAIL.r + 1.5) continue;
    if (isPlayer ? blockedAt(f, x, z, CONFIG.playerRadius + 0.05) : agentBlocked(f, x, z, AGENT_R + 0.05)) continue;
    return { f, x, z };
  }
  return null;
}
function teleportPlayer() {
  const sp = randomTeleSpot(player.f, player.x, player.z, true);
  if (!sp) { toast('テレポートできなかった…', 1.4); return false; }
  player.f = sp.f; player.x = sp.x; player.z = sp.z; player.y = LEVEL[sp.f] + floorOff(sp.f, sp.x, sp.z);
  player.vx = 0; player.vz = 0; player.ride = null; player.cab = null; player.falling = false;
  setCrouch(false);
  updateInteriors(0, true);
  crowdScatter(player.x, player.z, player.f);
  // 追っていたハンターは、いったん見失う（もとの場所を探しに行く）
  for (const o of G.oni) if (o.state === 'chase' && o.tgtPlayer) { o.seeing = false; o.lostReq = false; o.lostT = 0; }
  const fx = $('tele-fx'); fx.classList.remove('on'); void fx.offsetWidth; fx.classList.add('on');
  sfxTele(1);
  toast(`テレポート！ ${FLOOR_NAMES[sp.f]}のどこかへ…`, 2);
  return true;
}
function teleportAgent(a) {
  const sp = randomTeleSpot(a.f, a.x, a.z, false);
  if (!sp) return false;
  const near = a.f === playerSightFloor() && Math.hypot(a.x - player.x, a.z - player.z) < 35;
  if (a.pathReq) a.pathReq.cancel = true;
  a.pathReq = null; a.path = null; a.ride = null;
  a.f = sp.f; a.x = sp.x; a.z = sp.z; a.y = LEVEL[sp.f] + floorOff(sp.f, sp.x, sp.z); a.vx = 0; a.vz = 0;
  a.lastX = a.x; a.lastZ = a.z; a.stuckT = 0;
  a.state = 'wander'; a.stateT = 0;
  for (const o of G.oni) if (o.state === 'chase' && o.tgt === a) { o.seeing = false; o.lostReq = false; }
  if (near) { sfxTele(0.5); if (G.hunter) toast('逃げCPUがテレポートで消えた！', 1.6); }
  return true;
}
// 逃げCPUがアイテムを使う（危ない時だけ）
function runnerUseItem(a, o) {
  if (G.phase !== 'run' || a.ride || !a.inv) return;
  const iv = a.inv, d = Math.hypot(o.x - a.x, o.z - a.z);
  if (iv.drink && a.st < a.pers.stMax * 0.25 && d < 14) { iv.drink = 0; a.st = a.pers.stMax; return; }
  if (iv.tele && d < 2.4 && Math.random() < 0.7) { iv.tele = 0; teleportAgent(a); return; }
  if (iv.smoke && d < 7 && d > 1.2 && Math.random() < 0.5) { iv.smoke = 0; dropSmoke(a.f, a.x, a.z, a); }
}

function updatePickups(dt) {
  if (G.mode !== 'tag' || !G.pick) return;
  const pf = player.ride ? -1 : player.f;
  const canPick = !G.hunter && !G.inJail;
  G.cpuPickT -= dt;
  const cpu = G.cpuPickT <= 0 && G.phase !== 'over';
  if (cpu) G.cpuPickT = 0.2;
  for (const p of G.pick) {
    if (!p.alive) {
      p.t -= dt;
      if (p.t <= 0) { const s = pickSpot(); if (s) { p.f = s.f; p.x = s.x; p.z = s.z; p.alive = true; } else p.t = 10; }
      continue;
    }
    // 逃げCPUが拾う（煙玉・ドリンク・テレポーター。種類ごとに1個まで）
    if (cpu && p.kind !== 'coin' && p.kind !== 'lure') {
      for (const r of G.runners) {
        if (!r.alive || r.ride || r.f !== p.f) continue;
        if (Math.abs(r.x - p.x) > 0.9 || Math.abs(r.z - p.z) > 0.9) continue;
        if (!r.inv) r.inv = {};
        if (r.inv[p.kind]) continue;
        r.inv[p.kind] = 1; p.alive = false; p.t = 60 + Math.random() * 30;
        break;
      }
      if (!p.alive) continue;
    }
    if (!canPick) continue;
    if (p.f !== pf || Math.abs(p.x - player.x) > 1 || Math.abs(p.z - player.z) > 1) continue;
    if (Math.hypot(p.x - player.x, p.z - player.z) > 0.85) continue;
    if (p.kind === 'coin') {
      p.alive = false; p.t = 45; G.coins++; sfxCoin();
    } else {
      if (G.inv[p.kind] >= ITEM_MAX) continue;
      p.alive = false; p.t = 60 + Math.random() * 30; G.inv[p.kind]++; sfxCoin(true);
      // あいているスロットに自動でセット
      if (G.slots.indexOf(p.kind) < 0) { const e = G.slots.indexOf(null); if (e >= 0) G.slots[e] = p.kind; }
      const si = G.slots.indexOf(p.kind);
      const how = si >= 0 ? (isTouch ? `スロット${si + 1}をタップで使う` : `${si === 0 ? '左' : '右'}クリックで使う`) : (isTouch ? '「アイテム」でスロットにセット' : 'Tabでスロットにセット');
      toast(`${ITEM_DEF[p.kind].name}を拾った！ ${how}`, 2.4);
    }
    updateItemHud();
  }
  // 鳴っているおとり
  for (let i = G.lures.length - 1; i >= 0; i--) {
    const L = G.lures[i];
    L.t -= dt; L.ringT -= dt;
    if (L.ringT <= 0) {
      L.ringT = 0.5;
      const d = Math.hypot(L.x - player.x, L.z - player.z) + (L.f !== player.f ? 30 : 0);
      if (d < 45) sfxLureRing(1 - d / 45);
    }
    if (L.t <= 0) G.lures.splice(i, 1);
  }
  // けむり
  if (G.smokes) for (let i = G.smokes.length - 1; i >= 0; i--) {
    const s = G.smokes[i];
    s.t -= dt; s.age += dt;
    if (s.t <= 0) G.smokes.splice(i, 1);
  }
  drawPickups();
}
function drawPickups() {
  const M = G.pickMesh;
  if (!M) return;
  const cnt = { coin: 0, lure: 0, smoke: 0, drink: 0, tele: 0 };
  let ng = 0, np = 0;
  const t = G.t || 0;
  const put = (k) => { const m = M[k]; if (cnt[k] < m.instanceMatrix.count) m.setMatrixAt(cnt[k]++, _ao.matrix); };
  if (G.mode === 'tag' && G.pick) {
    for (const p of G.pick) {
      if (!p.alive) continue;
      const y0 = LEVEL[p.f] + floorOff(p.f, p.x, p.z);
      if (p.kind === 'coin') {
        _ao.position.set(p.x, y0 + 0.55 + Math.sin(t * 2 + p.ph) * 0.06, p.z); _ao.rotation.set(0, t * 2.2 + p.ph, 0); _ao.scale.setScalar(1); _ao.updateMatrix();
        put('coin');
        continue;
      }
      // アイテムは少し高い所で、ふわふわ浮いてくるくる回る
      const y = y0 + 0.8 + Math.sin(t * 2.2 + p.ph) * 0.09, sp = t * 1.8 + p.ph;
      _ao.position.set(p.x, y, p.z);
      if (p.kind === 'drink') _ao.rotation.set(0.25, sp, 0); else _ao.rotation.set(0, sp, 0);
      _ao.scale.setScalar(1.15); _ao.updateMatrix();
      put(p.kind);
      // 足もとの光る輪と光の柱
      if (ng < M.ring.instanceMatrix.count) {
        const pul = 1 + Math.sin(t * 3 + p.ph) * 0.14;
        _ao.position.set(p.x, y0 + 0.03, p.z); _ao.rotation.set(0, 0, 0); _ao.scale.set(pul, 1, pul); _ao.updateMatrix();
        M.ring.setMatrixAt(ng, _ao.matrix);
        _ao.scale.set(1, 1, 1); _ao.updateMatrix();
        M.beam.setMatrixAt(ng, _ao.matrix);
        _col.setHex(ITEM_DEF[p.kind].color); M.ring.setColorAt(ng, _col); M.beam.setColorAt(ng, _col);
        ng++;
      }
    }
    for (const L of G.lures) {
      // 鳴っているおとりは、床の上でぶるぶるふるえる
      _ao.position.set(L.x + (Math.random() - 0.5) * 0.03, LEVEL[L.f] + floorOff(L.f, L.x, L.z) + 0.1, L.z + (Math.random() - 0.5) * 0.03); _ao.rotation.set(0, Math.random() * 0.3, (Math.random() - 0.5) * 0.2); _ao.scale.setScalar(1); _ao.updateMatrix();
      put('lure');
    }
    // けむり（ゆっくり回りながら広がって、最後は小さくなって消える）
    if (G.smokes) for (const s of G.smokes) {
      const g = smokeGrow(s), yb = LEVEL[s.f] + floorOff(s.f, s.x, s.z);
      for (const q of s.puffs) {
        if (np >= M.puff.instanceMatrix.count) break;
        const a = q.a + s.age * q.sp;
        _ao.position.set(s.x + Math.cos(a) * q.r * g, yb + q.h * (0.5 + g * 0.5) + Math.sin(s.age * 0.8 + q.ph) * 0.08, s.z + Math.sin(a) * q.r * g);
        _ao.rotation.set(q.ph, s.age * 0.3 + q.ph, 0);
        _ao.scale.setScalar(q.sz * g * (1 + Math.sin(s.age * 1.3 + q.ph) * 0.08)); _ao.updateMatrix();
        M.puff.setMatrixAt(np++, _ao.matrix);
      }
    }
  }
  for (const k of ['coin', ...ITEM_KINDS]) { M[k].count = cnt[k]; M[k].instanceMatrix.needsUpdate = true; }
  M.ring.count = ng; M.beam.count = ng; M.puff.count = np;
  for (const m of [M.ring, M.beam, M.puff]) m.instanceMatrix.needsUpdate = true;
  if (ng) { M.ring.instanceColor.needsUpdate = true; M.beam.instanceColor.needsUpdate = true; }
}
// ミニマップ・全体マップに落ちているアイテムを描く
function drawItemsOnMap(g, P, floor, rad, S) {
  if (G.mode !== 'tag' || !G.pick) return;
  g.save();
  g.lineWidth = 1.5; g.strokeStyle = '#fff';
  for (const p of G.pick) {
    if (!p.alive || p.kind === 'coin' || p.f !== floor) continue;
    const [px, pz] = P(p.x, p.z);
    if (S && (px < -6 || pz < -6 || px > S + 6 || pz > S + 6)) continue;
    g.fillStyle = ITEM_DEF[p.kind].css;
    g.beginPath(); g.arc(px, pz, rad, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  g.restore();
}
function sfxSmoke(vol) {
  if (!auOk() || vol <= 0) return;
  const ctx = AU.ctx, t = ctx.currentTime;
  const s = ctx.createBufferSource(); s.buffer = AU.noise;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(2400, t); lp.frequency.exponentialRampToValueAtTime(300, t + 1.4);
  const g = ctx.createGain(), v = 0.05 + vol * 0.25;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
  s.connect(lp); lp.connect(g); g.connect(AU.master);
  s.start(t, Math.random()); s.stop(t + 1.6);
  tone(180, t, 0.25, 'triangle', 0.04 * vol + 0.01);
}
function sfxDrink() {
  if (!auOk()) return;
  const t = AU.ctx.currentTime;
  tone(523, t, 0.1, 'square', 0.04); tone(784, t + 0.08, 0.1, 'square', 0.04); tone(1047, t + 0.16, 0.3, 'square', 0.045);
}
function sfxTele(vol) {
  if (!auOk()) return;
  const ctx = AU.ctx, t = ctx.currentTime;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(300, t); o.frequency.exponentialRampToValueAtTime(2400, t + 0.45);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09 * vol, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
  o.connect(g); g.connect(AU.master); o.start(t); o.stop(t + 0.65);
  tone(1568, t + 0.35, 0.4, 'triangle', 0.04 * vol); tone(2093, t + 0.45, 0.5, 'triangle', 0.03 * vol);
}
function sfxCoin(item) {
  if (!auOk()) return;
  const t = AU.ctx.currentTime;
  if (item) { tone(660, t, 0.12, 'square', 0.05); tone(990, t + 0.09, 0.2, 'square', 0.05); return; }
  tone(1318, t, 0.08, 'square', 0.045); tone(1976, t + 0.07, 0.28, 'square', 0.045);
}
function sfxLureRing(vol) {
  if (!auOk() || vol <= 0) return;
  const t = AU.ctx.currentTime, v = 0.015 + vol * 0.06;
  for (let k = 0; k < 4; k++) tone(2093, t + k * 0.06, 0.04, 'square', v, 0.002);
}

// ---------------------------------------------------------
// 牢屋（2Fイーストコート）。捕まると牢屋に入る。なかまが牢屋にさわると全員が出られる
//   プレイヤーが牢屋にいる時：90秒だれも助けに来ない／逃げている人が0人になる → ゲームオーバー
// ---------------------------------------------------------
const JAIL = { f: 1, cx: 390, cz: 63, r: 3.2, wait: 90 };
function jailCount() { let n = 0; for (const r of G.runners) if (r.jailed) n++; return n + (G.inJail ? 1 : 0); }
function freeRunners() { let n = 0; for (const r of G.runners) if (r.alive) n++; return n; }
function buildJailMesh() {
  if (G.jailMesh) return G.jailMesh;
  const grp = new THREE.Group(), y0 = LEVEL[JAIL.f];
  const barMat = new THREE.MeshStandardMaterial({ color: 0x3c4048, roughness: 0.45, metalness: 0.8 });
  const N = 40, bars = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 2.6, 8), barMat, N);
  const o = new THREE.Object3D();
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2;
    o.position.set(JAIL.cx + Math.cos(a) * JAIL.r, y0 + 1.3, JAIL.cz + Math.sin(a) * JAIL.r); o.updateMatrix(); bars.setMatrixAt(k, o.matrix);
  }
  grp.add(bars);
  for (const h of [0.08, 1.2, 2.58]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(JAIL.r, 0.05, 6, 64), barMat);
    ring.rotation.x = Math.PI / 2; ring.position.set(JAIL.cx, y0 + h, JAIL.cz); grp.add(ring);
  }
  // 床：さわると開く場所（緑に光る輪）
  const glow = new THREE.Mesh(new THREE.RingGeometry(JAIL.r + 0.15, JAIL.r + 0.6, 64), new THREE.MeshBasicMaterial({ color: 0x35e07a, transparent: true, opacity: 0.45, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.set(JAIL.cx, y0 + 0.025, JAIL.cz); glow.renderOrder = 2; grp.add(glow);
  G.jailGlow = glow;
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 160;
  const g = cv.getContext('2d');
  g.fillStyle = 'rgba(16,20,18,0.9)'; g.fillRect(0, 0, 512, 160);
  g.strokeStyle = '#35e07a'; g.lineWidth = 10; g.strokeRect(5, 5, 502, 150);
  g.fillStyle = '#ffffff'; g.font = `900 64px ${JP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('牢屋  JAIL', 256, 62);
  g.fillStyle = '#9ff5bf'; g.font = `800 28px ${JP_FONT}`; g.fillText(`緑の輪に${RESCUE_HOLD}秒ふれると、なかまを助けられる`, 256, 122);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  spr.scale.set(4.2, 1.31, 1); spr.position.set(JAIL.cx, y0 + 3.4, JAIL.cz); grp.add(spr);
  grp.visible = false;
  scene.add(grp);
  G.jailMesh = grp;
  return grp;
}
function jailSpot(i) {
  const a = i * 2.39996, rr = 0.6 + (i % 4) * 0.55;
  return [JAIL.cx + Math.cos(a) * rr, JAIL.cz + Math.sin(a) * rr];
}
// 逃げCPUを牢屋へ
function runnerToJail(r) {
  r.alive = false; r.jailed = true; r.path = null; r.ride = null; r.inv = null; r.rescueHold = 0;   // 持っていたアイテムは没収
  if (r.pathReq) r.pathReq.cancel = true;
  const [x, z] = jailSpot(G.runners.indexOf(r));
  r.f = JAIL.f; r.x = x; r.z = z; r.y = LEVEL[JAIL.f]; r.vx = 0; r.vz = 0; r.amp = 0;
  r.yaw = Math.atan2(-(x - JAIL.cx), -(z - JAIL.cz)) + Math.PI;
}
// プレイヤーを牢屋へ
function playerToJail() {
  G.inJail = true; G.jailT = JAIL.wait; G.jailedTimes = (G.jailedTimes || 0) + 1;
  G.caughtBy = null;
  player.f = JAIL.f; player.ride = null; player.cab = null; player.vx = 0; player.vz = 0;
  player.x = JAIL.cx; player.z = JAIL.cz + 0.8; player.y = LEVEL[JAIL.f]; player.pitch = -0.05;
  setCrouch(false);
  resetScreenFx();
  state = 'play';
  lastResume = performance.now();
  updateInteriors(0, true);
  broadcast(`牢屋に入れられた！ ${JAIL.wait}秒以内に、なかまが助けに来るのを待とう`, 5);
  $('jail-info').classList.remove('hidden');
}
// 牢屋を開ける（だれかが外からさわった）
function openJail(by) {
  let n = 0;
  for (const r of G.runners) {
    if (!r.jailed) continue;
    r.jailed = false; r.alive = true; n++;
    // 牢屋の外の通れる所へ出す
    const a = Math.random() * Math.PI * 2;
    let x = JAIL.cx + Math.cos(a) * (JAIL.r + 1.4), z = JAIL.cz + Math.sin(a) * (JAIL.r + 1.4);
    if (!spotOk(JAIL.f, x, z)) { x = JAIL.cx; z = JAIL.cz + JAIL.r + 1.4; }
    r.x = x; r.z = z; r.safeT = 5; r.state = 'wander'; r.stateT = 0; r.path = null; r.lastX = x; r.lastZ = z; r.stuckT = 0;
  }
  if (G.inJail) {
    G.inJail = false; G.safeT = 5; n++;
    const a = Math.atan2(player.z - JAIL.cz, player.x - JAIL.cx);
    const [x, z] = findFree(JAIL.f, JAIL.cx + Math.cos(a) * (JAIL.r + 1.2), JAIL.cz + Math.sin(a) * (JAIL.r + 1.2));
    player.x = x; player.z = z;
    $('jail-info').classList.add('hidden');
  }
  if (n > 0) {
    G.rescues = (G.rescues || 0) + (by === player ? n : 0);
    if (G.hunter) { broadcast(`逃げCPUが牢屋を開けた！ ${n}人が逃げ出した！`, 4); sfxAlert(); }
    else { broadcast(by === player ? `牢屋を開けた！ ${n}人を助けた！` : `なかまが牢屋を開けた！ ${n}人が逃げ出した！`, 4); sfxWin(); }
  }
}
function jailBlocks(f, x, z, r) {
  // 牢屋の中にいる間は、外に出られない
  return G.inJail && (f !== JAIL.f || Math.hypot(x - JAIL.cx, z - JAIL.cz) > JAIL.r - 0.35 - r);
}
// 救出：緑の輪に RESCUE_HOLD 秒ふれ続けると開く（はなれるとやり直し）
// 見張り：牢屋にだれかいる間、ハンター1体が牢屋のまわりを見張る（GUARD_DUTY 秒ごとに交代。交代の間は GUARD_REST 秒あく）
const RESCUE_HOLD = 4, GUARD_DUTY = 45, GUARD_REST = 20, JAIL_DANGER = 14;
// 牢屋の近くにハンター（鬼になって遊んでいる時はプレイヤーも）がいるか
function jailThreat() {
  for (const o of G.oni) {
    if (!o.alive || o.held || o.ride || o.f !== JAIL.f) continue;
    if (Math.hypot(o.x - JAIL.cx, o.z - JAIL.cz) < JAIL_DANGER) return true;
  }
  if (G.hunter && player.f === JAIL.f && Math.hypot(player.x - JAIL.cx, player.z - JAIL.cz) < JAIL_DANGER) return true;
  return false;
}
function updateJailGuard(dt, occupied) {
  const gd = G.guard;
  if (gd && (!gd.alive || gd.state !== 'jailguard')) { G.guard = null; G.guardCool = Math.max(G.guardCool || 0, 8); }
  if (G.guardCool > 0) G.guardCool -= dt;
  if (G.guard && (!occupied || G.t > G.guard.guardEnd)) {
    const o = G.guard; G.guard = null;
    oniSetState(o, 'patrol'); o.path = null; o.wait = 0.5;
    if (occupied) G.guardCool = GUARD_REST;
  }
  if (!occupied || G.guard || G.guardCool > 0) return;
  G.guardCool = 2;   // 見つからなければ2秒後にまた探す
  let out = 0; for (const o of G.oni) if (o.alive && !o.held) out++;
  if (out < 2) return;   // ハンターが1体だけの時は見張らない
  let best = null, bd = 1e9;
  for (const o of G.oni) {
    if (!o.alive || o.held || o.ride || o.cab) continue;
    if (o.state !== 'patrol' && o.state !== 'search' && o.state !== 'listen') continue;
    const d = Math.hypot(o.x - JAIL.cx, o.z - JAIL.cz) + Math.abs(o.f - JAIL.f) * 40;
    if (d < bd) { bd = d; best = o; }
  }
  if (!best) return;
  oniSetState(best, 'jailguard'); best.path = null; best.claim = null; best.look = 0;
  best.guardEnd = G.t + GUARD_DUTY + Math.min(40, bd / 5);
  G.guard = best;
}
function showRescueBar(k) {
  const el = $('rescue-bar');
  if (!el) return;
  if (k < 0) { if (!el.classList.contains('hidden')) el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  $('rescue-fill').style.transform = `scaleX(${clamp(k, 0, 1)})`;
  $('rescue-t').textContent = Math.max(0, RESCUE_HOLD * (1 - k)).toFixed(1);
}
function updateJail(dt) {
  if (G.mode !== 'tag') return;
  const occupied = jailCount() > 0;
  if (G.jailGlow) G.jailGlow.material.opacity = occupied ? 0.35 + Math.sin(G.t * 5) * 0.2 : 0.18;
  if (G.safeT > 0) G.safeT -= dt;
  for (const r of G.runners) if (r.safeT > 0) r.safeT -= dt;
  if (G.phase !== 'run') { showRescueBar(-1); return; }
  updateJailGuard(dt, occupied);
  // 外から緑の輪にふれ続けると開く（プレイヤー）
  let pHold = false;
  if (!G.hunter && !G.inJail && occupied && player.f === JAIL.f && !player.ride && Math.hypot(player.x - JAIL.cx, player.z - JAIL.cz) < JAIL.r + 0.75) {
    pHold = true;
    G.rescueHold = (G.rescueHold || 0) + dt;
    if (G.rescueHold >= RESCUE_HOLD) { G.rescueHold = 0; pHold = false; openJail(player); }
  } else G.rescueHold = 0;
  showRescueBar(pHold ? G.rescueHold / RESCUE_HOLD : -1);
  // 外から緑の輪にふれ続けると開く（逃げCPU）
  if (occupied) for (const r of G.runners) {
    if (!r.alive || r.f !== JAIL.f || r.ride || Math.hypot(r.x - JAIL.cx, r.z - JAIL.cz) >= JAIL.r + 0.75) { r.rescueHold = 0; continue; }
    if (!(r.rescueHold > 0) && G.hunter && G.t - (G.rescueWarnT || -99) > 6) { G.rescueWarnT = G.t; toast('逃げCPUが牢屋を開けようとしている！', 2); }
    r.rescueHold = (r.rescueHold || 0) + dt;
    if (r.rescueHold >= RESCUE_HOLD) { r.rescueHold = 0; openJail(r); break; }
  }
  // プレイヤーが牢屋にいる時は、近くの逃げCPU（2人まで）が助けに向かう
  if (G.inJail) {
    G.rescueT = (G.rescueT || 0) - dt;
    if (G.rescueT <= 0) {
      G.rescueT = 3;
      let going = 0; for (const r of G.runners) if (r.alive && r.state === 'rescue') going++;
      if (going < 2) {
        let best = null, bd = 1e9;
        for (const r of G.runners) {
          if (!r.alive || r.ride || r.state === 'rescue' || r.state === 'flee') continue;
          const d = Math.hypot(r.x - JAIL.cx, r.z - JAIL.cz) + Math.abs(r.f - JAIL.f) * 30;
          if (d < bd) { bd = d; best = r; }
        }
        if (best && !jailThreat()) { best.path = null; if (best.pathReq) best.pathReq.cancel = true; best.pathReq = null; runnerTryRescue(best, true); }
      }
    }
  }
  // 牢屋のプレイヤー
  if (G.inJail) {
    G.jailT -= dt;
    $('jail-t').textContent = Math.max(0, Math.ceil(G.jailT));
    if (G.jailT <= 0) { G.jailLose = '助けが来なかった…'; gameEnd(false); return; }
    if (freeRunners() === 0) { G.jailLose = '助けに来られるなかまがいなくなった…'; gameEnd(false); }
  }
}
// 逃げCPU：牢屋にだれかいたら、助けに行くことがある
function runnerTryRescue(a, force) {
  if (jailCount() === 0) return false;
  // 牢屋の近くにハンターがいる時は、助けに行かない
  if (jailThreat()) return false;
  if (!force) {
    let going = 0; for (const r of G.runners) if (r.alive && r.state === 'rescue') going++;
    if (going >= (G.inJail ? 3 : 2)) return false;
    const near = a.f === JAIL.f ? Math.hypot(a.x - JAIL.cx, a.z - JAIL.cz) : 999;
    const p = (G.inJail ? 0.3 : 0.12) + (near < 60 ? 0.2 : 0);
    if (Math.random() > p) return false;
  }
  a.state = 'rescue'; a.stateT = 0; a.path = null;
  const ang = Math.atan2(a.z - JAIL.cz, a.x - JAIL.cx);
  let tx = JAIL.cx + Math.cos(ang) * (JAIL.r + 0.5), tz = JAIL.cz + Math.sin(ang) * (JAIL.r + 0.5);
  if (!spotOk(JAIL.f, tx, tz)) { tx = JAIL.cx; tz = JAIL.cz + JAIL.r + 0.5; }
  a.goal = { f: JAIL.f, x: tx, z: tz };
  requestPath(a, JAIL.f, tx, tz, 1);
  return true;
}
function drawJailMap(g, P, size) {
  if (G.mode !== 'tag') return;
  const [px, pz] = P(JAIL.cx, JAIL.cz);
  g.save();
  g.fillStyle = 'rgba(40,200,110,0.35)'; g.strokeStyle = '#2fd06e'; g.lineWidth = 2;
  g.beginPath(); g.arc(px, pz, size, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.font = `900 ${Math.max(9, Math.min(13, size * 0.8))}px ${JP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const n = jailCount();
  g.fillText(n ? `牢屋${n}` : '牢屋', px, pz);
  g.restore();
}

// ---------------------------------------------------------
// 位置バレ：90秒ごとに、プレイヤーのだいたいの位置がハンターに送られる
//   鬼になって遊ぶ時は反対に、逃げCPU全員の位置がプレイヤー（とハンター）に届く
//   マップに赤い円が出る（＝ハンターが知っている場所）。近いハンターはまっすぐ向かい、
//   ほかのハンターはエスカレーターの乗り口や円のまわりへ回りこんで、逃げ道をふさぐ
// ---------------------------------------------------------
const REVEAL_EVERY = 90, REVEAL_SHOW = 7, REVEAL_R = 8, REVEAL_WARN = 5;
function revealReset() {
  G.revealT = REVEAL_EVERY; G.reveal = null; G.revealN = 0; G.revealWarn = false;
  $('reveal-warn').classList.add('hidden'); $('reveal-fx').classList.remove('on');
  $('reveal-label').textContent = G.hunter ? '逃げCPUの位置を受信まで' : '位置送信まで';
}
function updateReveal(dt) {
  if (G.reveal && G.t - G.reveal.t > REVEAL_SHOW) G.reveal = null;
  const w = $('reveal-warn');
  // 牢屋の中・捕まっている間は止める
  if (G.inJail || G.caughtBy) { w.classList.add('hidden'); return; }
  G.revealT -= dt;
  if (G.revealT <= REVEAL_WARN) {
    if (!G.revealWarn) { G.revealWarn = true; sfxBeep(false); }
    const n = Math.max(1, Math.ceil(G.revealT));
    if (w.dataset.n !== String(n)) { w.dataset.n = String(n); $('reveal-t').textContent = n; if (n <= 3) sfxBeep(false); }
    w.classList.remove('hidden');
  } else w.classList.add('hidden');
  if (G.revealT <= 0) { if (G.hunter) doRevealHunter(); else doReveal(); G.revealT = REVEAL_EVERY; G.revealWarn = false; w.classList.add('hidden'); }
}
function doReveal() {
  const p = playerNavPos();
  // だいたいの位置：中心をプレイヤーから最大4mずらす
  let cx = p.x, cz = p.z;
  for (let i = 0; i < 10; i++) {
    const an = Math.random() * Math.PI * 2, r = 1.5 + Math.random() * 2.5;
    const x = p.x + Math.cos(an) * r, z = p.z + Math.sin(an) * r;
    if (spotOk(p.f, x, z)) { cx = x; cz = z; break; }
  }
  G.reveal = { f: p.f, x: cx, z: cz, r: REVEAL_R, t: G.t };
  G.revealN = (G.revealN || 0) + 1;
  sfxAlarm(0.55); sfxSiren();
  const fx = $('reveal-fx'); fx.classList.remove('on'); void fx.offsetWidth; fx.classList.add('on');
  setTimeout(() => fx.classList.remove('on'), 1800);
  toast('あなたの位置がハンターに送信された！（マップの赤い円）', 2.8);
  oniOnReveal(G.reveal);
}
// 鬼になって遊ぶ時：逃げCPU全員の位置が届く（マップに赤い点）。CPUのハンターは近い逃げCPUへ分かれて向かう
function doRevealHunter() {
  const pts = [];
  for (const r of G.runners) {
    if (!r.alive) continue;
    const f = r.ride ? r.ride.P.fb : r.f, x = r.ride ? r.ride.P.xb : r.x, z = r.ride ? r.ride.P.zb : r.z;
    pts.push({ f, x, z });
  }
  G.reveal = { multi: pts, f: -1, x: 0, z: 0, r: REVEAL_R, t: G.t };
  G.revealN = (G.revealN || 0) + 1;
  sfxBeep(true);
  const fx = $('reveal-fx'); fx.classList.remove('on'); void fx.offsetWidth; fx.classList.add('on');
  setTimeout(() => fx.classList.remove('on'), 1800);
  toast(`逃げCPU${pts.length}人の位置を受信した！（マップの赤い点）`, 2.8);
  const free = G.oni.filter((o) => o.alive && !o.held && !o.ride && !o.cab && o.state !== 'evuse' && o.state !== 'elev' && o.state !== 'jailguard' && !(o.state === 'chase' && o.seeing));
  const used = new Set();
  for (const P of pts) {
    let best = null, bd = 1e9;
    for (const o of free) {
      if (used.has(o)) continue;
      const d = Math.hypot(o.x - P.x, o.z - P.z) + Math.abs(o.f - P.f) * 35;
      if (d < bd) { bd = d; best = o; }
    }
    if (!best) break;
    used.add(best);
    oniSetState(best, 'assist'); best.goal = { f: P.f, x: P.x, z: P.z }; best.path = null; best.guard = false;
    requestPath(best, P.f, P.x, P.z, 2);
  }
}
// 送られた位置に対して、ハンターを分けて動かす
function oniOnReveal(R) {
  const free = G.oni.filter((o) => o.alive && !o.held && !o.ride && !o.cab && o.state !== 'evuse' && o.state !== 'elev' && o.state !== 'jailguard' && !(o.state === 'chase' && o.seeing));
  if (!free.length) return;
  const cost = (o) => Math.hypot(o.x - R.x, o.z - R.z) + Math.abs(o.f - R.f) * 35;
  free.sort((a, b) => cost(a) - cost(b));
  const send = (o, g, guard) => {
    oniSetState(o, 'assist');
    o.goal = { f: g.f, x: g.x, z: g.z }; o.path = null; o.guard = !!guard; o.last = { f: R.f, x: R.x, z: R.z, vx: 0, vz: 0 };
    requestPath(o, g.f, g.x, g.z, 3);
  };
  // 近い1〜3体は円の中心へまっすぐ（ハンターが多いほど、まっすぐ来る数も増える）
  const nDirect = free.length >= 7 ? 3 : free.length >= 4 ? 2 : 1;
  const used = [{ x: R.x, z: R.z, f: R.f }];
  for (let i = 0; i < nDirect && i < free.length; i++) send(free[i], R, false);
  // 残りは逃げ道（エスカレーターの乗り口・円のまわり）へ回りこむ
  const cands = [];
  for (const P of PORTALS) {
    if (P.rev || P.fa !== R.f) continue;
    const d = Math.hypot(P.xa - R.x, P.za - R.z);
    if (d > 6 && d < 48) cands.push({ f: P.fa, x: P.xa, z: P.za });
  }
  for (let k = 0; k < 10; k++) {
    const an = (k / 10) * Math.PI * 2, rr = 15 + (k % 2) * 6;
    const x = R.x + Math.cos(an) * rr, z = R.z + Math.sin(an) * rr;
    if (spotOk(R.f, x, z)) cands.push({ f: R.f, x, z });
  }
  for (let i = nDirect; i < free.length && i < nDirect + 6; i++) {
    const o = free[i];
    let best = null, bs = -1e9;
    for (const c of cands) {
      let md = 1e9;
      for (const u of used) md = Math.min(md, Math.hypot(c.x - u.x, c.z - u.z));
      const sc = Math.min(md, 30) - (Math.hypot(c.x - o.x, c.z - o.z) + Math.abs(o.f - c.f) * 35) * 0.25;
      if (sc > bs) { bs = sc; best = c; }
    }
    if (!best) { send(o, R, false); continue; }
    used.push(best); cands.splice(cands.indexOf(best), 1);
    send(o, best, true);
  }
}
// 追いかけ中の先回り：自分より近い仲間が追っていて、自分が少し離れていたら、逃げる先に向かう
function oniLeadPoint(a, p) {
  const d = Math.hypot(p.x - a.x, p.z - a.z);
  if (d < 3.5) return null;
  const vx = player.vx, vz = player.vz, vl = Math.hypot(vx, vz);
  if (vl < 1) return null;
  let closer = false;
  for (const o of G.oni) {
    if (o === a || !o.alive || o.state !== 'chase' || !o.tgtPlayer || o.f !== a.f) continue;
    if (Math.hypot(p.x - o.x, p.z - o.z) < d - 1) { closer = true; break; }
  }
  const lead = closer ? clamp(d / oniSpd(), 0.6, 2.4) : clamp(d / oniSpd() * 0.35, 0, 0.6);
  if (lead <= 0.05) return null;
  const tx = p.x + vx * lead, tz = p.z + vz * lead;
  if (!spotOk(a.f, tx, tz) || !navLos(a.f, a.x, a.z, tx, tz)) return null;
  return [tx, tz];
}
// マップに「ハンターが知っているあなたの位置」を赤い円で描く
function drawRevealMap(g, P, size, floor) {
  const R = G.reveal;
  if (!R || G.mode !== 'tag') return;
  const age = G.t - R.t, a = clamp(1 - age / REVEAL_SHOW, 0, 1);
  if (R.multi) {
    // 鬼になって遊ぶ時：逃げCPUの場所に赤い点
    g.save();
    g.globalAlpha = 0.4 + 0.6 * a;
    const rr = Math.max(3.5, size * 0.3), pulse = rr * (1 + ((age * 1.4) % 1) * 1.6);
    for (const q of R.multi) {
      if (q.f !== floor) continue;
      const [qx, qz] = P(q.x, q.z);
      g.strokeStyle = '#ff3030'; g.lineWidth = 2;
      g.beginPath(); g.arc(qx, qz, pulse, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#ff2020'; g.beginPath(); g.arc(qx, qz, rr, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke();
    }
    g.restore();
    return;
  }
  const [px, pz] = P(R.x, R.z);
  g.save();
  g.globalAlpha = 0.35 + 0.65 * a;
  g.fillStyle = 'rgba(255,40,40,0.28)'; g.strokeStyle = '#ff3030'; g.lineWidth = 2;
  g.beginPath(); g.arc(px, pz, size, 0, Math.PI * 2); g.fill(); g.stroke();
  const pr = size * (0.4 + ((age * 1.4) % 1) * 0.9);
  g.globalAlpha = (0.35 + 0.65 * a) * (1 - ((age * 1.4) % 1));
  g.beginPath(); g.arc(px, pz, pr, 0, Math.PI * 2); g.stroke();
  g.globalAlpha = 0.35 + 0.65 * a;
  g.fillStyle = '#ff2020';
  g.beginPath(); g.arc(px, pz, Math.max(3, size * 0.18), 0, Math.PI * 2); g.fill();
  g.restore();
}

// ---------------------------------------------------------
// ゲームの開始・終了
// ---------------------------------------------------------
function gameSetup(mode) {
  G.mode = mode;
  G.agents = []; G.oni = []; G.runners = [];
  pathQueue.length = 0; pathActive = null;
  G.t = 0; G.noise = null; G.danger = 0; G.spottedCount = 0; G.dist = 0; G.caughtBy = null; G.result = null;
  G.warned60 = false; G.warned10 = 0; G.chasing = false; G.lastLeft = -1; G.heartT = 0;
  G.staminaMax = rules.stamina; G.stamina = G.staminaMax; G.tired = false;
  G.timeTotal = Math.round(rules.timeMin * 60); G.timeLeft = G.timeTotal;
  for (const R of regionsList) R.last = -1e9;
  G.bcT = 0; G.wave2Left = 0; G.wave2At = 0; G.wave2Warned = false; G.wave2Beep = 0;
  G.cabT = 0; G.cabWarned = false; G.alarmT = 0;
  G.escLog = []; G.escLoop = null; G.ambushNoted = false;
  revealReset();
  eventsReset();
  pickupsSetup(mode === 'tag');
  G.inJail = false; G.jailT = 0; G.safeT = 0; G.jailedTimes = 0; G.rescues = 0; G.jailLose = '';
  G.guard = null; G.guardCool = 0; G.rescueHold = 0; G.rescueWarnT = -99; G.catches = 0;
  buildJailMesh().visible = mode === 'tag';
  $('jail-info').classList.add('hidden');
  for (const ev of evs) { ev.riders.length = 0; ev.claim = null; ev.service = 0; ev.hold = 0; }
  if (mode !== 'tag') { G.phase = 'none'; hideAgents(); setHbox(false); return; }
  // 放出までの待ち時間（ルール設定）
  G.phase = 'count'; G.count = Math.round(rules.releaseSec); G.countTotal = G.count;
  // 逃げCPU：各階にばらけて、プレイヤーから少し離れた所
  //   鬼になって遊ぶ時：鬼の人数にはプレイヤーも入る（CPUのハンターは1体少ない）。逃げCPUは最低1人
  const nR = Math.max(G.hunter ? 1 : 0, Math.round(rules.runnerCount));
  const nO = Math.round(clamp(rules.oniCount, 1, RULE_DEFS.oniCount.max)) - (G.hunter ? 1 : 0);
  for (let i = 0; i < nR; i++) {
    const f = i % 3;
    let p = null;
    for (let t = 0; t < 60; t++) {
      const s = randomPublicSpot(f);
      if (!spotOk(f, s[0], s[1])) continue;
      if (f === player.f && Math.hypot(s[0] - player.x, s[1] - player.z) < 14) continue;
      if (f === HBOX.f && Math.hypot(s[0] - HBOX.cx, s[1] - HBOX.cz) < HBOX.r + 4) continue;   // ハンターボックスの近くには置かない
      p = s; break;
    }
    if (!p) continue;
    const a = makeAgent('run', f, p[0], p[1], i);
    a.pers = {
      spd: 0.9 + Math.random() * 0.16,          // 足の速さ
      caution: 0.8 + Math.random() * 0.7,       // 警戒心（鬼に気づく距離）
      hider: Math.random() < 0.35,              // 隠れるのが好き
      shopper: Math.random() < 0.5,             // 店に入りがち
      stMax: 5.5 + Math.random() * 3.5,         // スタミナ
    };
    a.st = a.pers.stMax;
    a.state = 'wander';
    G.agents.push(a); G.runners.push(a);
  }
  // 鬼（ハンター）：1Fセンターコートのハンターボックスに並んで待機する
  //   最初に放出されるのは約6割。のこりは「追加ハンター」として、あとで放出する
  const w2 = rules.wave2Min * 60;
  const useW2 = nO >= 2 && w2 > 0 && w2 < G.timeTotal - 15;
  const n1 = useW2 ? Math.max(1, Math.round(nO * 0.6)) : nO;
  G.wave2Left = nO - n1; G.wave2At = useW2 ? w2 : 0;
  const spots = hboxSpots(nO);
  for (let i = 0; i < nO && i < spots.length; i++) {
    const [x, z] = spots[i];
    const a = makeAgent('oni', HBOX.f, x, z, i);
    a.state = 'patrol'; a.sus = 0; a.target = null; a.claim = null;
    a.held = true; a.wave = i < n1 ? 1 : 2;
    a.yaw = Math.atan2(-(x - HBOX.cx), -(z - HBOX.cz));   // 外を向いて立つ
    a.holdYaw = a.yaw;
    G.agents.push(a); G.oni.push(a);
  }
  setHbox(G.oni.length > 0 || !!G.hunter);
  buildAgentMeshes();
  paintAgents();
  drawAgents();
}
function runnersLeft() { let n = 0; for (const r of G.runners) if (r.alive) n++; return n; }

// ---------------------------------------------------------
// 人の動き（共通）
// ---------------------------------------------------------
function agentFace(a, tx, tz, dt, rate) {
  const ty = Math.atan2(-(tx - a.x), -(tz - a.z));
  let d = ty - a.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  a.yaw += d * Math.min(1, dt * (rate || 9));
}
// 1歩ずつ動かす（壁ではすべる）。戻り値＝実際に動いた距離
function agentMoveDir(a, dx, dz, speed, dt) {
  const l = Math.hypot(dx, dz);
  if (l < 1e-5) { a.vx *= 0.8; a.vz *= 0.8; return 0; }
  const k = Math.min(1, dt * 8);
  a.vx += ((dx / l) * speed - a.vx) * k;
  a.vz += ((dz / l) * speed - a.vz) * k;
  const mx = a.vx * dt, mz = a.vz * dt;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(mx), Math.abs(mz)) / 0.1));
  const sx = mx / n, sz = mz / n, ox = a.x, oz = a.z;
  for (let i = 0; i < n; i++) {
    const nx = a.x + sx, nz = a.z + sz;
    const hb = a.kind === 'run' && G.hbox;   // 待機中のハンターボックスには入らない
    if (!agentBlocked(a.f, nx, nz, AGENT_R) && !(hb && hboxHit(a.f, nx, nz, AGENT_R))) { a.x = nx; a.z = nz; continue; }
    // 壁や柱にそって、なめらかにすべる
    {
      const po = pushOutGrid(a.f, nx, nz, AGENT_R, false);
      if (po && !agentBlocked(a.f, po[0], po[1], AGENT_R) && !(hb && hboxHit(a.f, po[0], po[1], AGENT_R)) && Math.hypot(po[0] - a.x, po[1] - a.z) <= Math.hypot(sx, sz) + 0.02) { a.x = po[0]; a.z = po[1]; continue; }
    }
    let ok = false;
    if (!agentBlocked(a.f, nx, a.z, AGENT_R) && !(hb && hboxHit(a.f, nx, a.z, AGENT_R))) { a.x = nx; ok = true; }
    else if (!agentBlocked(a.f, a.x, nz, AGENT_R) && !(hb && hboxHit(a.f, a.x, nz, AGENT_R))) { a.z = nz; ok = true; }
    if (!ok) { a.vx *= 0.4; a.vz *= 0.4; break; }
  }
  return Math.hypot(a.x - ox, a.z - oz);
}
// 道順にそって進む。true=着いた（または道順なし）
function agentFollow(a, speed, dt) {
  if (a.ride) { agentRide(a, dt); return false; }
  if (!a.path || a.pi >= a.path.length) return true;
  const w = a.path[a.pi];
  if (w.f !== a.f) { a.path = null; return true; }
  // 先の点が見通せれば飛ばす（曲がり角を自然に）
  a.skipT -= dt;
  if (a.skipT <= 0 && a.pi + 1 < a.path.length && !w.esc) {
    a.skipT = 0.3;
    const w2 = a.path[a.pi + 1];
    if (w2.f === a.f && navLos(a.f, a.x, a.z, w2.x, w2.z)) { a.pi++; return agentFollow(a, speed, dt); }
  }
  const dx = w.x - a.x, dz = w.z - a.z, d = Math.hypot(dx, dz);
  const reach = w.esc ? 0.45 : (a.pi === a.path.length - 1 ? 0.35 : 0.6);
  if (d < reach) {
    if (w.esc) { agentBoard(a, w.esc); }
    a.pi++;
    return a.pi >= a.path.length;
  }
  // 曲がり角の手前から、次の点の方へ少しずつ向きを変える（カクッと曲がらない）
  let mx = dx, mz = dz;
  if (!w.esc && d < 2.0 && a.pi + 1 < a.path.length) {
    const w2 = a.path[a.pi + 1];
    if (w2.f === a.f) {
      const ex = w2.x - w.x, ez = w2.z - w.z, el = Math.hypot(ex, ez);
      if (el > 0.05) {
        const t = (2.0 - d) * 0.75;
        const ax = w.x + (ex / el) * t, az = w.z + (ez / el) * t;
        if (navLos(a.f, a.x, a.z, ax, az)) { mx = ax - a.x; mz = az - a.z; }
      }
    }
  }
  const moved = agentMoveDir(a, mx, mz, Math.min(speed, d / dt + 0.5), dt);
  agentAnim(a, moved, dt);
  agentFace(a, a.x + a.vx, a.z + a.vz, dt);
  return false;
}
function agentAnim(a, moved, dt) {
  a.phase += moved * 2.4;
  const run = a.spd > 4.2 ? 0.85 : 0.5;
  a.amp += ((moved > 0.0005 ? run : 0) - a.amp) * Math.min(1, dt * 7);
  a.lean = (a.lean || 0) + (((moved / Math.max(dt, 1e-3)) > 4.5 ? 0.12 : 0) - (a.lean || 0)) * Math.min(1, dt * 5);
}
function agentBoard(a, P) {
  a.ride = { P, p: P.up ? 0.05 : ESC_LEN - 0.05 };
  a.x = P.xa; a.z = P.za;
}
function agentRide(a, dt) {
  const r = a.ride, P = r.P, s = P.site;
  // 鬼は追いかけている時、エスカレーターの上でも走る（ベルトの速さに足す）
  const chasing = a.kind === 'oni' && (a.state === 'chase' || a.state === 'assist' || a.state === 'ambush');
  const walk = a.kind === 'oni' ? (chasing ? oniSpd() * 0.85 : (P.rev ? 2.4 : 1.2)) : (a.state === 'flee' ? 3.0 : 0.8);
  // 逆走はベルトにさからうので遅くなる
  const v = P.rev ? Math.max(0.8, walk - CONFIG.escalatorBelt) : CONFIG.escalatorBelt + walk;
  r.p += (P.up ? 1 : -1) * v * dt;
  const q = P.lane !== undefined ? P.lane : (P.up ? -LANE_C : LANE_C);
  const rise = LEVEL[P.from + 1] - LEVEL[P.from];
  if ((P.up && r.p >= ESC_LEN) || (!P.up && r.p <= 0)) {
    a.ride = null; a.f = P.fb; a.y = LEVEL[a.f];
    // 降り口は「通れるマスの中心」にそろえる（壁にめり込まないように）
    { const id = P.nb - P.fb * NN; a.x = navX(id); a.z = navZ(id); }
    a.lastX = a.x; a.lastZ = a.z; a.stuckT = 0;
    return;
  }
  const [x, z] = escPt(s, r.p, q);
  a.x = x; a.z = z; a.y = LEVEL[P.from] + escProf(r.p, rise) + 0.04;
  a.yaw = Math.atan2(-(P.up ? s.ux : -s.ux), -(P.up ? s.uz : -s.uz));
  a.phase += walk * dt * 2.4;
  a.amp += ((walk > 1 ? 0.6 : 0.15) - a.amp) * Math.min(1, dt * 6);
}
// 引っかかりチェック（動けていなければ道順をやり直す）
function agentStuck(a, dt, wantMove) {
  a.lastCheck += dt;
  if (a.lastCheck < 1.2) return false;
  const d = Math.hypot(a.x - a.lastX, a.z - a.lastZ);
  a.lastX = a.x; a.lastZ = a.z; a.lastCheck = 0;
  if (wantMove && !a.ride && d < 0.35) {
    a.stuckT++;
    // 壁にめり込んでいたら、近くの通れる場所に戻す
    if (agentBlocked(a.f, a.x, a.z, AGENT_R) || a.stuckT > 3) {
      const id = navNearest(a.f, a.x, a.z, 6);
      if (id >= 0) { a.x = navX(id); a.z = navZ(id); a.vx = 0; a.vz = 0; }
    }
    return true;
  }
  a.stuckT = 0;
  return false;
}
// 人どうしで重ならないように少し押し合う
function separateAgents() {
  const L = G.agents;
  for (let i = 0; i < L.length; i++) {
    const a = L[i];
    if (!a.alive || a.ride || a.cab) continue;
    for (let j = i + 1; j < L.length; j++) {
      const b = L[j];
      if (!b.alive || b.ride || b.cab || b.f !== a.f) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
      if (d2 > 0.42 || d2 < 1e-6) continue;
      if (a.kind !== b.kind) continue;  // 鬼と逃げCPUは捕まえる判定にまかせる
      const d = Math.sqrt(d2), push = (0.65 - d) * 0.5, ux = dx / d, uz = dz / d;
      // 正面から向き合っている時は、おたがい右によけてすれ違う（押し合って止まらないように）
      // 相手に向かって歩いている側だけが横によける（相手が止まっていても回りこめる）
      const sideA = (a.vx * ux + a.vz * uz) > 0.3 ? push * 1.3 : 0, sideB = (b.vx * -ux + b.vz * -uz) > 0.3 ? push * 1.3 : 0, px = -uz, pz = ux;
      const ax = a.x - ux * push - px * sideA, az = a.z - uz * push - pz * sideA;
      const bx = b.x + ux * push + px * sideB, bz = b.z + uz * push + pz * sideB;
      if (!agentBlocked(a.f, ax, az, AGENT_R)) { a.x = ax; a.z = az; }
      else if (!agentBlocked(a.f, a.x - ux * push, a.z - uz * push, AGENT_R)) { a.x -= ux * push; a.z -= uz * push; }
      if (!agentBlocked(b.f, bx, bz, AGENT_R)) { b.x = bx; b.z = bz; }
      else if (!agentBlocked(b.f, b.x + ux * push, b.z + uz * push, AGENT_R)) { b.x += ux * push; b.z += uz * push; }
    }
  }
}

// ---------------------------------------------------------
// プレイヤーの情報（エスカレーターやエレベーターの途中も考える）
// ---------------------------------------------------------
function playerNavPos() {
  // 道順の目的地として使う場所（エスカレーターなら降り口）
  if (player.ride) {
    const r = player.ride, s = r.site;
    // 進んでいる向き（逆走もある）
    const up = (player.vx * s.ux + player.vz * s.uz) * 0.85 + (r.q < 0 ? CONFIG.escalatorBelt : -CONFIG.escalatorBelt) > 0;
    const [x, z] = escPt(s, up ? ESC_LEN + 0.8 : -0.8, r.q);
    return { f: up ? r.from + 1 : r.from, x, z };
  }
  return { f: player.f, x: player.x, z: player.z };
}
function playerSightFloor() { return player.ride ? player.ride.from : player.f; }
function playerPos3() { return { x: player.x, y: player.y, z: player.z }; }
function playerVisibleFrom(a, maxD) {
  if (state !== 'play' || G.caughtBy || G.god || G.hunter || G.inJail) return 0;
  const pf = playerSightFloor();
  let okF = a.f === pf || (player.ride && a.f === pf + 1);
  if (!okF) return 0;
  if (player.cab && player.cab.door < 0.5) return 0;
  const dx = player.x - a.x, dz = player.z - a.z, d = Math.hypot(dx, dz);
  if (player.crouch) maxD *= 0.6;   // しゃがんでいると見つかりにくい
  if (d > maxD) return 0;
  if (d > 3.2) {
    // 視野（左右およそ75度ずつ）
    const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw);
    if ((fx * dx + fz * dz) / d < 0.26) return 0;
  }
  if (!sightClear(a.f, a.x, a.z, player.x, player.z)) return 0;
  // 煙玉のけむりの向こう（中）は見えない（すぐ目の前は別）
  if (d > 1.6 && smokeBlocks(a.f, a.x, a.z, player.x, player.z)) return 0;
  return d;
}
function runnerVisibleFrom(a, r, maxD) {
  if (!r.alive) return 0;
  if (r.f !== a.f && !(r.ride && (r.ride.P.fa === a.f || r.ride.P.fb === a.f))) return 0;
  const dx = r.x - a.x, dz = r.z - a.z, d = Math.hypot(dx, dz);
  if (d > maxD) return 0;
  if (d > 3.2) {
    const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw);
    if ((fx * dx + fz * dz) / d < 0.26) return 0;
  }
  if (!sightClear(a.f, a.x, a.z, r.x, r.z)) return 0;
  if (d > 1.6 && smokeBlocks(a.f, a.x, a.z, r.x, r.z)) return 0;
  return d;
}

// ---------------------------------------------------------
// 鬼CPU
//   patrol（巡回）→ 見つけたら chase（追跡）→ 見失ったら lost（最後に見た所へ）→ search（周りを探す）
//   assist（仲間に呼ばれて向かう） / listen（足音の方へ） / elev（エレベーターを呼んで開ける）
// ---------------------------------------------------------
function regionOf(f, x, z) { const rx = Math.floor((x - GX0) / REG), rz = Math.floor((z - GZ0) / REG); return regions[f][rz * RXN + rx] || null; }
function oniPickPatrol(a) {
  const S = smartOf();
  // 牢屋にだれかいる時は、ときどき見回りに行く
  if (G.mode === 'tag' && jailCount() > 0 && Math.random() < 0.12 + S.wc * 0.15) {
    const ang = Math.random() * Math.PI * 2;
    let tx = JAIL.cx + Math.cos(ang) * (JAIL.r + 5), tz = JAIL.cz + Math.sin(ang) * (JAIL.r + 5);
    if (spotOk(JAIL.f, tx, tz)) { a.claim = null; a.goal = { f: JAIL.f, x: tx, z: tz }; requestPath(a, JAIL.f, tx, tz, 0); return true; }
  }
  let best = null, bs = -1e18;
  for (let t = 0; t < 22; t++) {
    const R = regionsList[Math.floor(Math.random() * regionsList.length)];
    if (!R.pts.length) continue;
    const dist = Math.hypot(R.cx - a.x, R.cz - a.z) + (R.f !== a.f ? 45 : 0);
    if (dist < 12) continue;
    const age = Math.min(240, G.t - R.last);
    let sc = age * 1.0 - dist * 0.55 + Math.random() * 20;
    if (G.oni.some((o) => o !== a && o.alive && o.claim === R)) sc -= 300;
    // 賢い鬼は、ほかの鬼から遠い所を担当しようとする
    if (S.assist > 0) for (const o of G.oni) if (o !== a && o.f === R.f) { const d = Math.hypot(o.x - R.cx, o.z - R.cz); if (d < 40) sc -= (40 - d) * 1.5; }
    if (sc > bs) { bs = sc; best = R; }
  }
  if (!best) return false;
  a.claim = best;
  // 店の奥やトイレを選ぶこともある
  let pts = best.pts;
  if (Math.random() < S.wc) { const deep = pts.filter((p) => p[2] > 0); if (deep.length) pts = deep; }
  const p = pts[Math.floor(Math.random() * pts.length)];
  a.goal = { f: best.f, x: p[0], z: p[1] };
  requestPath(a, best.f, p[0], p[1], 0);
  return true;
}
function oniSetState(a, st) {
  // エレベーターを使うのをやめる時は、予約を外す（かごの中にいたら外に出す）
  if (a.state === 'evuse' && st !== 'evuse' && a.ev) {
    if (a.ev.claim === a) a.ev.claim = null;
    if (a.cab) oniLeaveCab(a);
  }
  a.state = st; a.stateT = 0;
}
function oniStartChase(a, tgt, isPlayer) {
  const was = a.state;
  oniSetState(a, 'chase');
  a.tgt = tgt; a.tgtPlayer = isPlayer; a.lostT = 0; a.repathT = 0; a.chaseT = 0;
  if (isPlayer && was !== 'chase') {
    G.spottedCount++;
    if (!G.chasing) { toast('鬼に見つかった！にげろ！', 1.8); sfxAlert(); }
  }
  // 仲間に知らせる
  const S = smartOf();
  if (S.assist > 0) {
    const pos = isPlayer ? playerNavPos() : { f: tgt.f, x: tgt.x, z: tgt.z };
    for (const o of G.oni) {
      if (o === a || !o.alive || o.held || o.state === 'chase' || o.state === 'evuse') continue;
      if (o.f !== pos.f && Math.abs(o.f - pos.f) > 1) continue;
      const d = Math.hypot(o.x - pos.x, o.z - pos.z) + (o.f !== pos.f ? 25 : 0);
      if (d > S.assist) continue;
      oniSetState(o, 'assist'); o.goal = { f: pos.f, x: pos.x, z: pos.z };
      requestPath(o, pos.f, pos.x, pos.z, 2);
    }
  }
}
// ---------------------------------------------------------
// 鬼がエレベーターを使う
//   go（ドアの前まで歩く）→ wait（呼んで待つ）→ enter（乗る）→ ride（乗っている）→ exit（降りる）
//   why：patrol=巡回で別の階へ / follow=プレイヤーが乗って行った階へ追いかける
// ---------------------------------------------------------
function oniStartEv(a, ev, toF, why, phase) {
  oniSetState(a, 'evuse');
  a.ev = ev; a.evTo = toF; a.evWhy = why; a.evp = phase || 'go'; a.evT = 0; a.evCallT = 0; a.evChase = false;
  a.path = null; a.claim = null;
  ev.claim = a;
}
// 鬼がエレベーターから出る（乗っていたら、かごの外へ）
function oniLeaveCab(a) {
  const ev = a.cab;
  if (!ev) return;
  const i = ev.riders.indexOf(a); if (i >= 0) ev.riders.splice(i, 1);
  a.cab = null;
  a.f = ev.atF >= 0 ? ev.atF : evCurFloor(ev);
  a.y = LEVEL[a.f];
}
// 巡回のついでに、近くのエレベーターで別の階へ行くことがある
function oniTryPatrolEv(a) {
  let best = null, bd = 40;
  for (const ev of evs) {
    if (ev.claim || ev.riders.length || ev.service > 0) continue;
    const [ox, oz] = evDoorOut(ev);
    if (!spotOk(a.f, ox, oz)) continue;
    const d = Math.hypot(ox - a.x, oz - a.z);
    if (d < bd) { bd = d; best = ev; }
  }
  if (!best) return false;
  let toF = Math.floor(Math.random() * 2); if (toF >= a.f) toF++;
  oniStartEv(a, best, toF, 'patrol', 'go');
  return true;
}
function oniEvUse(a, dt, S) {
  const ev = a.ev, sp = oniSpd();
  a.evT += dt;
  a.evCallT -= dt;
  const [ox, oz] = evDoorOut(ev);
  let moved = 0;
  // うまくいかない時はあきらめる（外にいる時だけ）
  if (!a.cab && (a.evT > 30 || (a.evp === 'go' && a.pathFail > 3))) {
    if (ev.claim === a) ev.claim = null;
    oniSetState(a, 'patrol'); a.path = null; a.wait = 0.5;
    return;
  }
  if (a.evp === 'go') {
    a.spd = a.evWhy === 'follow' ? sp : sp * 0.6;
    const d = Math.hypot(ox - a.x, oz - a.z);
    if (d < 0.9) { a.evp = 'wait'; a.path = null; return; }
    if (navLos(a.f, a.x, a.z, ox, oz)) { a.path = null; moved = agentMoveDir(a, ox - a.x, oz - a.z, a.spd, dt); agentAnim(a, moved, dt); agentFace(a, ox, oz, dt); }
    else {
      if ((!a.path || a.pi >= a.path.length) && !a.pathReq) requestPath(a, a.f, ox, oz, a.evWhy === 'follow' ? 3 : 1);
      agentFollow(a, a.spd, dt);
    }
    if (agentStuck(a, dt, true)) a.path = null;
    return;
  }
  if (a.evp === 'wait') {
    agentAnim(a, 0, dt);
    agentFace(a, ev.site.cx, ev.site.cz, dt);
    const here = ev.atF === a.f && ev.state !== 'moving';
    if (here && ev.door > 0.85) {
      // 乗りこむ（中に人がいても入る）
      a.evp = 'enter'; a.cab = ev; if (!ev.riders.includes(a)) ev.riders.push(a);
      const off = (Math.random() - 0.5) * 0.9;
      a.evIn = [ev.site.cx - ev.r.dir[0] * 0.35 + ev.az * off, ev.site.cz - ev.r.dir[1] * 0.35 + ev.ax * off];
      ev.hold = 0.3;
      return;
    }
    if (a.evCallT <= 0) {
      a.evCallT = 1.0;
      const coming = ev.queue.includes(a.f) || (ev.state === 'moving' && ev.targetF === a.f);
      if (!coming && !(here && (ev.state === 'opening' || ev.state === 'open'))) evCall(ev, a.f);
    }
    return;
  }
  if (a.evp === 'enter' || a.evp === 'exit') {
    // ドアを通る間はまっすぐ歩く（当たり判定は見ない）
    ev.hold = 0.3;
    if (ev.state === 'closing') ev.state = 'opening';
    const [tx, tz] = a.evp === 'enter' ? a.evIn : evDoorOut(ev, 1.3);
    const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
    a.spd = sp * 0.7;
    const st = Math.min(d, a.spd * dt);
    if (d > 1e-4) { a.x += (dx / d) * st; a.z += (dz / d) * st; a.vx = (dx / d) * a.spd; a.vz = (dz / d) * a.spd; }
    moved = st; agentAnim(a, moved, dt); agentFace(a, tx, tz, dt, 12);
    a.y = ev.y;
    if (d < 0.06) {
      if (a.evp === 'enter') {
        a.evp = 'ride'; a.evT = 0;
        if (a.evTo !== ev.atF) { evCall(ev, a.evTo); if (ev.state === 'open') ev.timer = Math.min(ev.timer, 1.0); }
        else { a.evp = 'exit'; }
      } else {
        oniLeaveCab(a);
        if (ev.claim === a) ev.claim = null;
        a.vx = 0; a.vz = 0; a.path = null;
        if (a.evChase && !G.caughtBy) { oniStartChase(a, player, true); a.last = { f: player.f, x: player.x, z: player.z, vx: 0, vz: 0 }; a.seeing = true; a.lostReq = false; }
        else if (a.evWhy === 'follow') { oniSetState(a, 'search'); a.searchLeft = S.search; a.searchCenter = { f: a.f, x: a.x, z: a.z, vx: 0, vz: 0 }; a.look = 0.6; }
        else { oniSetState(a, 'patrol'); a.wait = 0.3; }
      }
    }
    return;
  }
  // ride：かごの中
  a.y = ev.y;
  if (ev.state !== 'moving' && ev.atF >= 0) a.f = ev.atF;
  if (player.cab === ev && !G.caughtBy) {
    // 同じかごにプレイヤーがいたら、つかまえに行く
    const r = ev.r.cab, m = 0.3;
    const tx = clamp(player.x, r[0] + m, r[2] - m), tz = clamp(player.z, r[1] + m, r[3] - m);
    const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
    if (d > 0.05) { const st = Math.min(d, sp * dt); a.x += (dx / d) * st; a.z += (dz / d) * st; moved = st; }
    agentFace(a, player.x, player.z, dt, 12);
  } else agentFace(a, ox, oz, dt, 4);
  agentAnim(a, moved, dt);
  if (ev.state !== 'moving' && ev.door > 0.85) {
    if (ev.atF === a.evTo) { a.evp = 'exit'; return; }
    // 目的の階でなくても、ドアの外にプレイヤーが見えたら飛び出す
    if (!player.cab && !player.ride && player.f === ev.atF && state === 'play' && !G.god && !G.hunter) {
      const d = Math.hypot(player.x - ox, player.z - oz);
      if (d < Math.min(16, oniVis()) && sightClear(ev.atF, ox, oz, player.x, player.z)) { a.evChase = true; a.evp = 'exit'; return; }
    }
    if (a.evT > 40) { a.evp = 'exit'; return; }
  }
  if (a.evCallT <= 0 && ev.state === 'idle' && ev.atF !== a.evTo) { a.evCallT = 1.0; evCall(ev, a.evTo); }
}

// ---------------------------------------------------------
// エスカレーターのぐるぐる対策：同じエスカレーターを何度も使うと、賢い鬼は乗り口で待ち伏せする
// ---------------------------------------------------------
function playerBoardedEsc(b) {
  setCrouch(false);
  if (G.mode !== 'tag') return;
  const now = G.t;
  G.escLog = (G.escLog || []).filter((e) => now - e.t < 45);
  G.escLog.push({ id: b.site.id, t: now });
  if (G.escLog.filter((e) => e.id === b.site.id).length >= 2) G.escLoop = { id: b.site.id, t: now };
}
function escLooping() {
  return !!(G.escLoop && player.ride && player.ride.site.id === G.escLoop.id && G.t - G.escLoop.t < 60);
}
// 待ち伏せの場所：プレイヤーが乗った側の乗り口の前（ぐるぐる回ると、ここへもどってくる）
function ambushSpot() {
  const r = player.ride, s = r.site;
  const up = playerNavPos().f > r.from;
  const f = up ? r.from : r.from + 1;
  const [x, z] = escPt(s, up ? -2.0 : ESC_LEN + 2.0, 0);
  const id = navNearest(f, x, z, 6);
  if (id < 0) return null;
  return { f, x: navX(id), z: navZ(id), look: escPt(s, up ? 0 : ESC_LEN, 0) };
}

function oniUpdate(a, dt, S) {
  a.stateT += dt;
  const sp = oniSpd();
  // ---- 見る・聞く（0.15秒ごと。エレベーターのかごの中では見ない） ----
  a.think -= dt;
  if (a.think <= 0 && !a.ride && !a.cab) {
    a.think = 0.15;
    const vis = oniVis();
    let best = null, bd = 1e9, bestP = false;
    const pd = playerVisibleFrom(a, vis);
    if (pd > 0) { best = player; bd = pd * 0.92; bestP = true; }
    for (const r of G.runners) {
      if (!r.alive) continue;
      const qd = Math.abs(r.x - a.x) + Math.abs(r.z - a.z);
      if (qd > vis * 1.4) continue;
      if (r === a.ignore && G.t < a.ignoreUntil) continue;
      const d = runnerVisibleFrom(a, r, vis);
      if (d > 0 && d < bd) { bd = d; best = r; bestP = false; }
    }
    if (a.state === 'chase') {
      // 追っている相手が見えていれば位置を覚える。もっと近い相手が見えたら乗りかえる
      const cur = a.tgtPlayer ? (pd > 0 ? pd : 0) : (a.tgt.alive ? runnerVisibleFrom(a, a.tgt, vis * 1.15) : 0);
      if (cur > 0) {
        a.lostT = 0;
        const p = a.tgtPlayer ? playerNavPos() : { f: a.tgt.ride ? a.tgt.ride.P.fb : a.tgt.f, x: a.tgt.ride ? a.tgt.ride.P.xb : a.tgt.x, z: a.tgt.ride ? a.tgt.ride.P.zb : a.tgt.z };
        const vx = a.tgtPlayer ? player.vx : a.tgt.vx, vz = a.tgtPlayer ? player.vz : a.tgt.vz;
        a.last = { f: p.f, x: p.x, z: p.z, vx, vz };
        a.seeing = true; a.lostReq = false;
        if (best && best !== a.tgt && bd < cur * 0.55) oniStartChase(a, best, bestP);
      } else a.seeing = false;
    } else if (best && a.state === 'ambush' && bestP && player.ride) {
      // 待ち伏せ中：エスカレーターの上のプレイヤーは見ているだけ（降りてくるのを待つ）
      const p = playerNavPos(); a.last = { f: p.f, x: p.x, z: p.z, vx: 0, vz: 0 };
    } else if (best) {
      // 気づくまでの時間（近いほど早い）
      const nearK = clamp(bd / vis, 0, 1);
      a.sus += 0.15 / Math.max(0.05, S.react * (0.25 + nearK * 1.6));
      if (bd < 5 || a.sus >= 1) {
        a.sus = 0;
        oniStartChase(a, best, bestP);
        const p = bestP ? playerNavPos() : { f: best.f, x: best.x, z: best.z };
        a.last = { f: p.f, x: p.x, z: p.z, vx: best.vx || 0, vz: best.vz || 0 };
        a.seeing = true; a.lostReq = false;
      } else agentFace(a, best.x, best.z, 0.15, 6);
    } else {
      a.sus = Math.max(0, a.sus - 0.08);
      // 足音（プレイヤーがダッシュしていると遠くまで聞こえる）
      const nz = G.noise;
      if (nz && G.t - nz.t < 0.3 && a.state !== 'assist') {
        const d = Math.hypot(nz.x - a.x, nz.z - a.z);
        if (nz.f === a.f && d < S.hear * nz.loud && (a.state !== 'listen' || a.stateT > 1.5)) {
          oniSetState(a, 'listen'); a.goal = { f: nz.f, x: nz.x, z: nz.z };
          requestPath(a, nz.f, nz.x, nz.z, 1);
        }
      }
      // 鳴っているおとり（遠くまで聞こえる）
      if (G.lures && G.lures.length && a.state !== 'assist' && a.state !== 'listen') {
        for (const L of G.lures) {
          if (L.f !== a.f || Math.hypot(L.x - a.x, L.z - a.z) > S.hear * 2.6) continue;
          oniSetState(a, 'listen'); a.goal = { f: L.f, x: L.x, z: L.z };
          requestPath(a, L.f, L.x, L.z, 1);
          break;
        }
      }
    }
  }
  // ---- 行動 ----
  let moved = 0;
  if (a.ride) { agentRide(a, dt); return; }
  if (a.state === 'evuse') { oniEvUse(a, dt, S); return; }
  if (a.state === 'chase') {
    a.spd = sp;
    if (!a.tgtPlayer && !a.tgt.alive) { oniSetState(a, 'patrol'); a.path = null; return; }
    if (a.tgtPlayer && G.inJail) { oniSetState(a, 'patrol'); a.path = null; a.wait = 1; return; }
    // 逃げCPUを長く追っても捕まらない時は、あきらめて別の所を探す（プレイヤー相手はあきらめない）
    a.chaseT += dt;
    if (!a.tgtPlayer && a.chaseT > 10 + rules.oniSmart * 2) {
      a.ignore = a.tgt; a.ignoreUntil = G.t + 25;
      oniSetState(a, 'patrol'); a.path = null; a.wait = 1.5; a.tgt = null;
      return;
    }
    // エレベーターに逃げこまれた
    if (a.tgtPlayer && player.cab && a.f === player.cab.atF && player.cab.state !== 'moving') {
      oniSetState(a, 'elev'); a.ev = player.cab; a.path = null; return;
    }
    // 同じエスカレーターでぐるぐる逃げている：うしろを追わずに、乗り口で待ち伏せする（賢さ3以上）
    if (a.tgtPlayer && rules.oniSmart >= 3 && escLooping()) {
      const sp2 = ambushSpot();
      if (sp2 && !G.oni.some((o) => o !== a && o.state === 'ambush' && o.goal && o.goal.f === sp2.f && Math.hypot(o.goal.x - sp2.x, o.goal.z - sp2.z) < 3)) {
        oniSetState(a, 'ambush'); a.goal = sp2; a.path = null; a.ambT = 0;
        requestPath(a, sp2.f, sp2.x, sp2.z, 3);
        if (!G.ambushNoted) { G.ambushNoted = true; toast('ハンターに先回りされるかも…！', 2.2); }
        return;
      }
    }
    if (a.seeing) {
      const p = a.tgtPlayer ? { f: playerSightFloor(), x: player.x, z: player.z } : a.tgt;
      const direct = p.f === a.f && !(a.tgtPlayer ? player.ride : a.tgt.ride) && navLos(a.f, a.x, a.z, p.x, p.z);
      if (direct) {
        a.path = null;
        // 回りこみ：ほかのハンターがもっと近くで追っていたら、逃げる先へ先回りする
        let tx = p.x, tz = p.z;
        if (a.tgtPlayer) {
          const ld = oniLeadPoint(a, p);
          if (ld) { tx = ld[0]; tz = ld[1]; }
        }
        moved = agentMoveDir(a, tx - a.x, tz - a.z, sp, dt);
        agentAnim(a, moved, dt);
        agentFace(a, tx, tz, dt, 12);
      } else {
        a.repathT -= dt;
        if (a.repathT <= 0 && !a.pathReq) { a.repathT = 0.45; requestPath(a, a.last.f, a.last.x, a.last.z, 3); }
        agentFollow(a, sp, dt);
      }
    } else {
      a.lostT += dt;
      // 見えなくなった：最後に見た所＋逃げた方向の少し先へ（1回だけ道順を頼む）
      if (!a.lostReq) {
        a.lostReq = true; a.path = null;
        let tx = a.last.x + a.last.vx * S.predict, tz = a.last.z + a.last.vz * S.predict;
        if (!spotOk(a.last.f, tx, tz)) { tx = a.last.x; tz = a.last.z; }
        a.goal = { f: a.last.f, x: tx, z: tz };
        requestPath(a, a.last.f, tx, tz, 3);
        // 見失ったら、近くの仲間に左右から回りこんでもらう（プレイヤーを追っていた時）
        if (a.tgtPlayer && S.assist > 0) oniFlank(a, tx, tz, a.last.f);
      }
      let done = false;
      if (!a.path && a.pathReq && a.last.f === a.f) {
        // 道順ができるまでは、最後に見た方へそのまま走る
        moved = agentMoveDir(a, a.last.x - a.x, a.last.z - a.z, sp, dt);
        agentAnim(a, moved, dt); agentFace(a, a.x + a.vx, a.z + a.vz, dt);
      } else done = agentFollow(a, sp, dt);
      if ((done && !a.pathReq) || a.lostT > (a.goal && a.goal.f !== a.f ? 18 : 9)) {
        oniSetState(a, 'search'); a.searchLeft = S.search; a.searchCenter = { ...a.goal, vx: 0, vz: 0 }; a.path = null; a.look = 0.8;
      }
    }
    if (agentStuck(a, dt, true)) { a.path = null; a.repathT = 0; if (a.last) requestPath(a, a.last.f, a.last.x, a.last.z, 3); }
    return;
  }
  if (a.state === 'elev') {
    const ev = a.ev;
    a.spd = sp;
    if (!player.cab || player.cab !== ev) { oniSetState(a, 'search'); a.searchLeft = S.search * 0.6; a.searchCenter = { f: a.f, x: a.x, z: a.z, vx: 0, vz: 0 }; return; }
    // プレイヤーを乗せたかごが行ってしまった：階数ランプを見て、その階へ追いかける
    if (ev.state === 'moving' && ev.atF !== a.f) {
      const toF = ev.targetF;
      if (toF !== a.f) {
        const [wx, wz] = evDoorOut(ev);
        // エレベーターを呼びもどして乗る（ほかの鬼が使っていなければ）
        if ((rules.oniSmart >= 3 || Math.random() < 0.5) && !ev.claim) { oniStartEv(a, ev, toF, 'follow', Math.hypot(wx - a.x, wz - a.z) < 1.4 ? 'wait' : 'go'); return; }
        // エスカレーターでその階のエレベーター前へ
        const [tx, tz] = evDoorOut(ev, 1.6);
        oniSetState(a, 'assist'); a.goal = { f: toF, x: tx, z: tz }; a.path = null;
        requestPath(a, toF, tx, tz, 3);
        return;
      }
    }
    const [dx, dz] = ev.r.dir;
    const ox = ev.site.cx + dx * (EV_HALF + 0.9), oz = ev.site.cz + dz * (EV_HALF + 0.9);
    const d = Math.hypot(ox - a.x, oz - a.z);
    if (d > 0.8) {
      if (navLos(a.f, a.x, a.z, ox, oz)) { a.path = null; moved = agentMoveDir(a, ox - a.x, oz - a.z, sp, dt); agentAnim(a, moved, dt); agentFace(a, ox, oz, dt); }
      else {
        if ((!a.path || a.pi >= a.path.length) && !a.pathReq) requestPath(a, a.f, ox, oz, 3);
        agentFollow(a, sp, dt);
      }
      if (agentStuck(a, dt, true)) a.path = null;
    }
    if (d < 1.4) {
      agentFace(a, ev.site.cx, ev.site.cz, dt);
      if (ev.atF === a.f && ev.state !== 'moving' && ev.door < 0.3 && ev.state !== 'opening') evCall(ev, a.f);
    }
    return;
  }
  if (a.state === 'ambush') {
    a.spd = sp;
    const g = a.goal;
    const d = g.f === a.f ? Math.hypot(g.x - a.x, g.z - a.z) : 99;
    if (d > 0.7) {
      if (g.f === a.f && navLos(a.f, a.x, a.z, g.x, g.z)) { a.path = null; moved = agentMoveDir(a, g.x - a.x, g.z - a.z, sp, dt); agentAnim(a, moved, dt); agentFace(a, g.x, g.z, dt); }
      else { if ((!a.path || a.pi >= a.path.length) && !a.pathReq) requestPath(a, g.f, g.x, g.z, 3); agentFollow(a, sp, dt); }
      if (agentStuck(a, dt, true)) a.path = null;
    } else {
      a.ambT += dt;
      agentAnim(a, 0, dt);
      agentFace(a, g.look[0], g.look[1], dt, 6);
    }
    // 待ちすぎた／プレイヤーが別の方へ行った：探しに行く
    if (a.stateT > 22 || (!player.ride && a.ambT > 5) || (!player.ride && a.stateT > 12)) {
      oniSetState(a, 'search'); a.searchLeft = S.search; a.searchCenter = { ...(a.last || { f: a.f, x: a.x, z: a.z }), vx: 0, vz: 0 }; a.path = null; a.look = 0.5;
    }
    return;
  }
  if (a.state === 'search') {
    a.spd = sp * 0.72;
    a.searchLeft -= dt;
    if (a.searchLeft <= 0) { oniSetState(a, 'patrol'); a.path = null; return; }
    if (a.look > 0) {
      // 立ち止まって見回す
      a.look -= dt;
      a.yaw += dt * 2.4 * (a.idx % 2 ? 1 : -1);
      agentAnim(a, 0, dt);
      return;
    }
    if (!a.path && !a.pathReq) {
      // 近くのエレベーターにプレイヤーが乗っていそうなら、調べに行く
      const pc = player.cab;
      if (pc && pc.atF === a.f && pc.state !== 'moving' && !G.god && !G.hunter) {
        const [ex, ez] = evDoorOut(pc);
        if (Math.hypot(ex - a.x, ez - a.z) < 22 && Math.random() < 0.35 + S.wc * 0.5) { oniSetState(a, 'elev'); a.ev = pc; a.tgtPlayer = true; a.path = null; return; }
      }
      // 最後に見た場所のまわりの「隠れていそうな所」を選ぶ
      const c = a.searchCenter;
      let best = null, bs = -1e9;
      for (let t = 0; t < 10; t++) {
        const R = regionOf(c.f, c.x + (Math.random() - 0.5) * 40, c.z + (Math.random() - 0.5) * 40);
        if (!R || !R.pts.length) continue;
        const p = R.pts[Math.floor(Math.random() * R.pts.length)];
        const d = Math.hypot(p[0] - c.x, p[1] - c.z);
        if (d > 30) continue;
        let sc = -d * 0.4 + Math.random() * 6 + (p[2] > 0 ? 8 : 0) + (p[2] === 2 ? S.wc * 10 : 0);
        if (!sightClear(c.f, c.x, c.z, p[0], p[1])) sc += 6;
        if (sc > bs) { bs = sc; best = p; }
      }
      // 近くにエスカレーターがあれば、別の階に逃げたと読むことも
      if (S.predict > 0.5 && Math.random() < 0.25) {
        for (const P of PORTALS) if (P.fa === c.f && Math.hypot(P.xa - c.x, P.za - c.z) < 14) {
          a.searchCenter = { f: P.fb, x: P.xb, z: P.zb, vx: 0, vz: 0 };
          best = [P.xb + (Math.random() - 0.5) * 6, P.zb + (Math.random() - 0.5) * 6];
          if (!spotOk(P.fb, best[0], best[1])) best = [P.xb, P.zb];
          requestPath(a, P.fb, best[0], best[1], 1);
          best = null;
          break;
        }
      }
      if (best) requestPath(a, c.f, best[0], best[1], 1);
      else if (!a.pathReq) a.look = 0.6;
    }
    const done = agentFollow(a, a.spd, dt);
    if (done && a.path && !a.pathReq) { a.path = null; a.look = 0.7 + Math.random() * 0.8; }
    if (agentStuck(a, dt, !!a.path)) a.path = null;
    return;
  }
  if (a.state === 'assist' || a.state === 'listen') {
    a.spd = sp * (a.state === 'assist' ? 0.92 : 0.8);
    const done = agentFollow(a, a.spd, dt);
    if ((done && !a.pathReq) || a.stateT > 25) {
      const pc = player.cab;
      if (pc && pc.atF === a.f && pc.state !== 'moving' && !G.god && !G.hunter) {
        const [ex, ez] = evDoorOut(pc);
        if (Math.hypot(ex - a.x, ez - a.z) < 12) { oniSetState(a, 'elev'); a.ev = pc; a.tgtPlayer = true; a.path = null; return; }
      }
      // 逃げ道で待つ係（位置バレの時）は、しばらくその場で見張る
      const guard = a.guard; a.guard = false;
      oniSetState(a, 'search'); a.searchLeft = S.search * (guard ? 0.8 : 0.6); a.searchCenter = { ...(a.goal || { f: a.f, x: a.x, z: a.z }), vx: 0, vz: 0 }; a.path = null; a.look = guard ? 5.5 : 0.8;
    }
    if (agentStuck(a, dt, true)) { a.path = null; if (a.goal) requestPath(a, a.goal.f, a.goal.x, a.goal.z, 1); }
    return;
  }
  if (a.state === 'jailguard') {
    // 牢屋の見張り：牢屋のまわり（6〜18m）を歩いては立ち止まって見回す
    a.spd = sp * 0.55;
    if (a.look > 0) { a.look -= dt; a.yaw += dt * 1.6 * (a.idx % 2 ? 1 : -1); agentAnim(a, 0, dt); return; }
    if (!a.path && !a.pathReq) {
      for (let t = 0; t < 12; t++) {
        const an = Math.random() * Math.PI * 2, rr = 6 + Math.random() * 12;
        const x = JAIL.cx + Math.cos(an) * rr, z = JAIL.cz + Math.sin(an) * rr;
        if (spotOk(JAIL.f, x, z)) { a.goal = { f: JAIL.f, x, z }; requestPath(a, JAIL.f, x, z, 1); break; }
      }
      if (!a.pathReq) a.look = 1;
      return;
    }
    const done = agentFollow(a, a.spd, dt);
    if (done && a.path && !a.pathReq) { a.path = null; a.look = 1.5 + Math.random() * 2.5; }
    if (agentStuck(a, dt, !!a.path)) a.path = null;
    return;
  }
  // patrol
  a.spd = sp * 0.6;
  if (a.wait > 0) { a.wait -= dt; agentAnim(a, 0, dt); if (a.wait < 0.6) a.yaw += dt * 1.2; return; }
  if (!a.path && !a.pathReq) {
    // ときどき、エレベーターで別の階へ（ドアが開いたら鬼が乗っていた、が起きる）
    if (Math.random() < 0.06 + rules.oniSmart * 0.02 && oniTryPatrolEv(a)) return;
    oniPickPatrol(a); return;
  }
  const done = agentFollow(a, a.spd, dt);
  if (done && a.path && !a.pathReq) { a.path = null; a.wait = 0.8 + Math.random() * 2.2; if (a.claim) a.claim.last = G.t; }
  if (agentStuck(a, dt, !!a.path)) { a.path = null; if (a.stuckT > 2) { a.wait = 0.5; } }
}

// 見失った時の回りこみ：逃げた方向の左右・少し先へ、近くの仲間を2体まで向かわせる
function oniFlank(a, tx, tz, f) {
  const list = [];
  for (const o of G.oni) {
    if (o === a || !o.alive || o.held || o.ride || o.cab || o.f !== f) continue;
    if (o.state !== 'patrol' && o.state !== 'search' && o.state !== 'listen') continue;
    const d = Math.hypot(o.x - tx, o.z - tz);
    if (d < 45) list.push({ o, d });
  }
  list.sort((p, q) => p.d - q.d);
  const vx = a.last.vx || 0, vz = a.last.vz || 0, vl = Math.hypot(vx, vz);
  const ux = vl > 0.3 ? vx / vl : 0, uz = vl > 0.3 ? vz / vl : 0;
  for (let i = 0; i < 2 && i < list.length; i++) {
    const o = list[i].o, side = i === 0 ? 1 : -1;
    let gx = tx + ux * 8 - uz * 7 * side, gz = tz + uz * 8 + ux * 7 * side;
    if (vl <= 0.3) { const an = Math.random() * Math.PI * 2; gx = tx + Math.cos(an) * 9; gz = tz + Math.sin(an) * 9; }
    if (!spotOk(f, gx, gz)) { const id = navNearest(f, gx, gz, 6); if (id < 0) continue; gx = navX(id); gz = navZ(id); }
    oniSetState(o, 'assist'); o.goal = { f, x: gx, z: gz }; o.path = null; o.guard = true;
    requestPath(o, f, gx, gz, 2);
  }
}

// ---------------------------------------------------------
// 逃げCPU
//   wander（歩き回る）/ browse（店で立ち止まる）/ flee（逃げる）/ hide（隠れてじっとする）
// ---------------------------------------------------------
function runnerPickWander(a) {
  const P = a.pers;
  // ときどき、近くに落ちているアイテムを拾いに行く
  if (G.pick && Math.random() < 0.25) {
    let best = null, bd = 32;
    for (const p of G.pick) {
      if (!p.alive || p.f !== a.f || p.kind === 'coin' || p.kind === 'lure' || (a.inv && a.inv[p.kind])) continue;
      const d = Math.hypot(p.x - a.x, p.z - a.z);
      if (d < bd) { bd = d; best = p; }
    }
    if (best) { a.goal = { f: best.f, x: best.x, z: best.z, kind: 0 }; requestPath(a, best.f, best.x, best.z, 0); return; }
  }
  let R = null;
  for (let t = 0; t < 10 && !R; t++) {
    const f = Math.random() < 0.82 ? a.f : Math.floor(Math.random() * 3);
    const cand = regionsList[Math.floor(Math.random() * regionsList.length)];
    if (cand.f !== f || !cand.pts.length) continue;
    const d = Math.hypot(cand.cx - a.x, cand.cz - a.z);
    if (cand.f === a.f && (d < 10 || d > 90)) continue;
    // 鬼がいそうな所は避ける（最後に見た位置）
    if (a.fearAt && a.fearAt.f === cand.f && Math.hypot(a.fearAt.x - cand.cx, a.fearAt.z - cand.cz) < 30 && G.t - a.fearAt.t < 40) continue;
    R = cand;
  }
  if (!R) return;
  let pts = R.pts;
  if (P.shopper || P.hider) { const s = pts.filter((p) => p[2] === 1); if (s.length && Math.random() < 0.6) pts = s; }
  const p = pts[Math.floor(Math.random() * pts.length)];
  a.goal = { f: R.f, x: p[0], z: p[1], kind: p[2] };
  requestPath(a, R.f, p[0], p[1], 0);
}
function runnerThreat(a) {
  // 近くの鬼（見えている or 追われている）
  let best = null, bd = 1e9;
  const see = 24 * a.pers.caution;
  for (const o of G.oni) {
    if (!o.alive) continue;
    const chasingMe = o.state === 'chase' && o.tgt === a;
    if (o.f !== a.f && !chasingMe) continue;
    const d = Math.hypot(o.x - a.x, o.z - a.z);
    if (o.held && d > 9) continue;   // 待機中のハンターは、すぐ近くの時だけこわがる
    if (d > (chasingMe ? 45 : see)) continue;
    if (!chasingMe && d > 4 && !sightClear(a.f, a.x, a.z, o.x, o.z)) continue;
    const k = chasingMe ? d * 0.6 : d;
    if (k < bd) { bd = k; best = o; }
  }
  // 鬼になって遊んでいる時は、プレイヤーもこわがる（少し強めに）
  if (G.hunter && G.phase === 'run' && state === 'play' && playerSightFloor() === a.f) {
    const d = Math.hypot(player.x - a.x, player.z - a.z);
    if (d < see * 1.1 && (d < 5 || sightClear(a.f, a.x, a.z, player.x, player.z))) {
      const k = d * 0.7;
      if (k < bd) {
        bd = k;
        best = G.meObj || (G.meObj = { alive: true, isPlayer: true, kind: 'player' });
        best.f = a.f; best.x = player.x; best.z = player.z;
      }
    }
  }
  return best;
}
function runnerPickFlee(a, o) {
  // 鬼から遠ざかる方向で、見えにくい所を選ぶ
  const ax = a.x - o.x, az = a.z - o.z, al = Math.hypot(ax, az) || 1;
  let best = null, bs = -1e9;
  for (let t = 0; t < 16; t++) {
    const ang = Math.atan2(az, ax) + (Math.random() - 0.5) * 2.6;
    const r = 10 + Math.random() * 26;
    const tx = a.x + Math.cos(ang) * r, tz = a.z + Math.sin(ang) * r;
    const id = navNearest(a.f, tx, tz, 6);
    if (id < 0) continue;
    const px = navX(id), pz = navZ(id);
    // いちばん近い鬼からの距離（追ってくる鬼だけでなく、まわりの鬼もよける）
    let dO = Math.hypot(px - o.x, pz - o.z);
    for (const o2 of G.oni) {
      if (o2 === o || !o2.alive || o2.f !== a.f || o2.held) continue;
      if (Math.abs(o2.x - a.x) + Math.abs(o2.z - a.z) > 60) continue;
      dO = Math.min(dO, Math.hypot(px - o2.x, pz - o2.z) * 1.15);
    }
    const dA = Math.hypot(px - a.x, pz - a.z);
    const dirDot = ((px - a.x) * ax + (pz - a.z) * az) / (Math.max(0.1, dA) * al);
    let sc = dO - dA * 0.35 + dirDot * 6 + Math.random() * 3;
    if (!sightClear(a.f, o.x, o.z, px, pz)) sc += 7;
    if (sc > bs) { bs = sc; best = [px, pz, a.f]; }
  }
  // 近くのエスカレーターで別の階へ逃げる手も
  for (const P of PORTALS) {
    if (P.fa !== a.f || P.rev) continue;
    const d = Math.hypot(P.xa - a.x, P.za - a.z);
    if (d > 16) continue;
    const dO = Math.hypot(P.xa - o.x, P.za - o.z);
    if (dO < d + 3) continue;
    const sc = dO - d * 0.3 + 10 + Math.random() * 6;
    if (sc > bs) {
      const id = navNearest(P.fb, P.xb + (P.xb - P.xa) * 0, P.zb, 4);
      const R = regionOf(P.fb, P.xb, P.zb);
      const pp = R && R.pts.length ? R.pts[Math.floor(Math.random() * R.pts.length)] : (id >= 0 ? [navX(id), navZ(id)] : null);
      if (pp) { bs = sc; best = [pp[0], pp[1], P.fb]; }
    }
  }
  if (best) { a.goal = { f: best[2], x: best[0], z: best[1] }; requestPath(a, best[2], best[0], best[1], 2); }
}
function runnerUpdate(a, dt) {
  a.stateT += dt;
  const P = a.pers;
  // スタミナ
  const dashing = a.state === 'flee' && a.st > 0.2 && !a.ride;
  if (dashing && a.spd > 5) a.st = Math.max(0, a.st - dt);
  else a.st = Math.min(P.stMax, a.st + dt * (a.state === 'hide' || a.state === 'browse' ? 1.2 : 0.8));
  // 危険チェック
  a.think -= dt;
  if (a.think <= 0 && !a.ride) {
    a.think = 0.25;
    const o = runnerThreat(a);
    if (o) {
      a.fearAt = { f: o.f, x: o.x, z: o.z, t: G.t };
      a.threat = o;
      if (a.inv) runnerUseItem(a, o);
      if (a.state !== 'flee') { a.state = 'flee'; a.stateT = 0; a.path = null; a.fleeRe = 0; }
      a.calmT = 0;
    } else if (a.state === 'flee') {
      a.calmT = (a.calmT || 0) + 0.25;
      if (a.calmT > 4) {
        a.calmT = 0; a.path = null;
        if (P.hider || Math.random() < 0.3) { a.state = 'hideGo'; a.stateT = 0; runnerPickHide(a); }
        else { a.state = 'wander'; a.stateT = 0; }
      }
    }
  }
  if (a.ride) { agentRide(a, dt); return; }
  if (a.state === 'flee') {
    const o = a.threat;
    a.spd = (a.st > 0.2 ? 6.6 : 4.4) * P.spd;
    a.fleeRe -= dt;
    const close = o && o.f === a.f && Math.hypot(o.x - a.x, o.z - a.z) < 9;
    if (o && (a.fleeRe <= 0 || (!a.path && !a.pathReq))) { a.fleeRe = close ? 0.9 : 1.6; runnerPickFlee(a, o); }
    // すぐ後ろに鬼がいる時は道順を待たずにとにかく離れる
    if ((!a.path || a.pathReq) && o && o.f === a.f) {
      const m = agentMoveDir(a, a.x - o.x, a.z - o.z, a.spd, dt);
      agentAnim(a, m, dt); agentFace(a, a.x + a.vx, a.z + a.vz, dt);
      if (m < 0.01 * dt) a.fleeRe = 0;
    } else {
      const done = agentFollow(a, a.spd, dt);
      if (done && !a.pathReq) a.fleeRe = 0;
    }
    if (agentStuck(a, dt, true)) { a.path = null; a.fleeRe = 0; }
    return;
  }
  if (a.state === 'hideGo') {
    a.spd = 3.4 * P.spd;
    const done = agentFollow(a, a.spd, dt);
    if (done && !a.pathReq) { a.state = 'hide'; a.stateT = 0; a.hideFor = 15 + Math.random() * 35; a.path = null; }
    if (agentStuck(a, dt, true)) { a.state = 'wander'; a.path = null; }
    return;
  }
  if (a.state === 'hide' || a.state === 'browse') {
    agentAnim(a, 0, dt);
    a.idleTurn = (a.idleTurn || 0) - dt;
    if (a.idleTurn <= 0) { a.idleTurn = 2 + Math.random() * 4; a.yawT = a.yaw + (Math.random() - 0.5) * 2.5; }
    if (a.yawT !== undefined) a.yaw += (a.yawT - a.yaw) * Math.min(1, dt * 2);
    const lim = a.state === 'hide' ? a.hideFor : a.browseFor;
    if (a.stateT > lim) { a.state = 'wander'; a.stateT = 0; }
    return;
  }
  if (a.state === 'rescue') {
    // 牢屋へ助けに行く（緑の輪に着いたら、開くまで立ち止まる。開けるのは updateJail）
    a.spd = 3.6 * P.spd;
    const inRing = a.f === JAIL.f && Math.hypot(a.x - JAIL.cx, a.z - JAIL.cz) < JAIL.r + 0.75;
    if (inRing && jailCount() > 0 && a.stateT < 90) {
      a.vx = 0; a.vz = 0; a.path = null;
      agentAnim(a, 0, dt); agentFace(a, JAIL.cx, JAIL.cz, dt);
      return;
    }
    // 牢屋の近くにハンターがいたら、いったんあきらめる
    a.rescueChk = (a.rescueChk || 0) - dt;
    if (a.rescueChk <= 0) {
      a.rescueChk = 0.5;
      if (a.f === JAIL.f && Math.hypot(a.x - JAIL.cx, a.z - JAIL.cz) < 30 && jailThreat()) { a.state = 'wander'; a.stateT = 0; a.path = null; return; }
    }
    const done = agentFollow(a, a.spd, dt);
    const arrived = a.f === JAIL.f && Math.hypot(a.x - JAIL.cx, a.z - JAIL.cz) < JAIL.r + 0.75;
    if ((done && !a.pathReq && !arrived) || a.stateT > 90 || jailCount() === 0) { a.state = 'wander'; a.stateT = 0; a.path = null; }
    if (agentStuck(a, dt, true)) { a.path = null; if (a.goal) requestPath(a, a.goal.f, a.goal.x, a.goal.z, 1); }
    return;
  }
  // wander
  a.spd = (P.shopper ? 1.7 : 2.6) * P.spd;
  if (!a.path && !a.pathReq) { if (runnerTryRescue(a)) return; runnerPickWander(a); return; }
  const done = agentFollow(a, a.spd, dt);
  if (done && a.path && !a.pathReq) {
    a.path = null;
    if (a.goal && a.goal.kind === 1 && Math.random() < 0.7) { a.state = 'browse'; a.stateT = 0; a.browseFor = 4 + Math.random() * 14; }
  }
  if (agentStuck(a, dt, !!a.path)) a.path = null;
}
function runnerPickHide(a) {
  // 店の奥（通路から見えにくい所）
  let best = null, bs = -1e9;
  for (let t = 0; t < 12; t++) {
    const R = regionOf(a.f, a.x + (Math.random() - 0.5) * 50, a.z + (Math.random() - 0.5) * 50);
    if (!R) continue;
    for (const p of R.pts) {
      if (p[2] === 0) continue;
      const d = Math.hypot(p[0] - a.x, p[1] - a.z);
      let sc = -d * 0.3 + Math.random() * 8 + (p[2] === 2 ? 4 : 0);
      if (a.fearAt && a.fearAt.f === a.f) sc += Math.min(30, Math.hypot(p[0] - a.fearAt.x, p[1] - a.fearAt.z)) * 0.4;
      if (sc > bs) { bs = sc; best = p; }
    }
  }
  if (best) { a.goal = { f: a.f, x: best[0], z: best[1], kind: best[2] }; requestPath(a, a.f, best[0], best[1], 0); }
  else { a.state = 'wander'; }
}

// ---------------------------------------------------------
// 毎フレームの処理
// ---------------------------------------------------------
function updateGame(dt) {
  if (G.mode !== 'tag') return;
  G.t += dt;
  const S = smartOf();
  // 開始前のカウントダウン（鬼は止まっている）
  if (G.phase === 'count') {
    const before = Math.ceil(G.count);
    G.count -= dt;
    const now = Math.ceil(G.count);
    if (now !== before && now > 0 && now <= 3) sfxBeep(false);
    if (G.count <= 0) { G.count = 0; G.phase = 'run'; sfxBeep(true); releaseHunters(1); }
  } else if (G.phase === 'run') {
    G.timeLeft -= dt;
    if (G.timeLeft <= 60 && !G.warned60) { G.warned60 = true; toast('のこり1分！', 2.2); sfxChime(); }
    if (G.timeLeft <= 10 && Math.ceil(G.timeLeft) !== G.warned10) { G.warned10 = Math.ceil(G.timeLeft); if (G.warned10 > 0) sfxBeep(false); }
    if (G.timeLeft <= 0) {
      G.timeLeft = 0;
      // 牢屋の中で時間切れは負け。鬼になって遊んでいる時は、時間切れ＝逃げ切られて負け
      if (G.hunter) { G.jailLose = '時間切れ…'; gameEnd(false); }
      else if (G.inJail) { G.jailLose = '牢屋の中で時間切れ…'; gameEnd(false); } else gameEnd(true);
      return;
    }
  }
  updateRelease(dt);
  updateBroadcast(dt);
  if (G.phase === 'run') { updateCabCamp(dt); updateEvents(dt); updateReveal(dt); }
  updatePickups(dt);
  updateJail(dt);
  if (G.result) return;
  updatePaths();
  // 遠くの人は、計算の回数を減らす（見た目はなめらかなまま）
  //   人数が多い時（鬼と逃げCPUで36人より多い）は、もっと近くから間引いて軽くする
  const pf = playerSightFloor();
  const heavy = G.agents.length > 36;
  const lodNear = heavy ? 46 : 70, lodGap = heavy ? 0.14 : 0.1, lodMax = heavy ? 0.3 : 0.25;
  for (const a of G.agents) {
    if (!a.alive) continue;
    const far = a.f !== pf ? Math.hypot(a.x - player.x, a.z - player.z) > 25 : Math.hypot(a.x - player.x, a.z - player.z) > lodNear;
    const busy = a.kind === 'oni' && (a.state === 'chase' || a.state === 'elev' || a.state === 'evuse' || a.state === 'ambush');
    let step = dt;
    if (far && !busy) {
      a.lod += dt;
      if (a.lod < lodGap) continue;
      step = Math.min(lodMax, a.lod); a.lod = 0;
    }
    if (a.kind === 'oni') {
      // 放出前のハンターは、ボックスの中で外を向いて立っている（ときどき首をふる）
      if (G.phase === 'count' || a.held) {
        a.yaw = a.holdYaw + Math.sin(G.t * 0.7 + a.idx * 1.7) * 0.35;
        a.vx = 0; a.vz = 0; agentAnim(a, 0, step); continue;
      }
      oniUpdate(a, step, S);
    } else runnerUpdate(a, step);
    // 床の高さ（映画館の段・スロープ）
    if (!a.ride && !a.cab && a.alive) a.y = LEVEL[a.f] + floorOff(a.f, a.x, a.z);
  }
  separateAgents();
  // 捕まえる判定
  if (G.phase === 'run') {
    for (const o of G.oni) {
      if (!o.alive || o.held) continue;
      // プレイヤー
      if (!G.caughtBy && state === 'play' && !G.god && !G.hunter && !G.inJail && !(G.safeT > 0)) {
        const dy = Math.abs(o.y - player.y);
        const d = Math.hypot(o.x - player.x, o.z - player.z);
        let hit = dy < 1.1 && d < 0.85;
        // 開いたエレベーターの中まで手が届く
        if (!hit && player.cab && o.state === 'elev' && o.ev === player.cab && player.cab.atF === o.f && player.cab.door > 0.85 && player.cab.state !== 'moving') {
          const ev = player.cab, [ddx, ddz] = ev.r.dir;
          if (Math.hypot(ev.site.cx + ddx * (EV_HALF + 0.9) - o.x, ev.site.cz + ddz * (EV_HALF + 0.9) - o.z) < 1.3) hit = true;
        }
        if (hit) { playerCaught(o); return; }
      }
      for (const r of G.runners) {
        if (!r.alive) continue;
        if (Math.abs(r.y - o.y) > 1.1) continue;
        if (Math.abs(r.x - o.x) > 0.9 || Math.abs(r.z - o.z) > 0.9) continue;
        if (Math.hypot(r.x - o.x, r.z - o.z) < 0.8) runnerCaught(r, o);
      }
    }
    // 鬼になって遊んでいる時：プレイヤーがさわると確保
    if (G.hunter && state === 'play') {
      for (const r of G.runners) {
        if (!r.alive || r.safeT > 0) continue;
        if (Math.abs(r.y - player.y) > 1.1) continue;
        if (Math.abs(r.x - player.x) > 1 || Math.abs(r.z - player.z) > 1) continue;
        if (Math.hypot(r.x - player.x, r.z - player.z) < 0.9) runnerCaught(r, player);
      }
      // 全員が牢屋に入ったら勝ち
      if (G.runners.length > 0 && runnersLeft() === 0) { gameEnd(true); return; }
    }
  }
  // 足音（ダッシュ中は大きい）→ 鬼に聞こえる
  // （プレイヤー側で G.noise を更新する）
  updateDanger(dt);
  updateGameHud(dt);
  drawAgents(dt);
}
// エレベーターに長くいると「点検」で止まり、警報が鳴って鬼が集まってくる（無敵の場所にしない）
const CAB_WARN = 12, CAB_LIMIT = 20, CAB_SERVICE = 10;
function updateCabCamp(dt) {
  const ev = player.cab;
  if (ev && !G.god && !G.hunter) {
    G.cabT += dt;
    if (G.cabT > CAB_WARN && !G.cabWarned) { G.cabWarned = true; toast('エレベーターに長くいると、点検で止まります！', 2.4); }
    if (G.cabT > CAB_LIMIT && !(ev.service > 0) && ev.state !== 'moving' && ev.atF >= 0) {
      ev.service = CAB_SERVICE; ev.queue.length = 0;
      broadcast(`${FLOOR_NAMES[ev.atF]}のエレベーターは、点検のため一時停止します`, 4);
      G.cabT = CAB_LIMIT - 10; G.cabWarned = false;
    }
  } else G.cabT = Math.max(0, G.cabT - dt * 2);
  // 点検中のエレベーターは警報を鳴らす（鬼に聞こえる）
  for (const e of evs) {
    if (!(e.service > 0) || e.atF < 0) continue;
    const [ox, oz] = evDoorOut(e);
    G.noise = { f: e.atF, x: ox, z: oz, t: G.t, loud: 3.2 };
    G.alarmT -= dt;
    if (G.alarmT <= 0) {
      G.alarmT = 0.9;
      const d = Math.hypot(player.x - ox, player.z - oz) + (player.f !== e.atF ? 30 : 0);
      if (d < 50) sfxAlarm(1 - d / 50);
    }
  }
}
function runnerCaught(r, o) {
  if (r.safeT > 0) return;   // 牢屋から出たばかりは捕まらない
  const d = Math.hypot(r.x - player.x, r.z - player.z), sameF = r.f === playerSightFloor();
  runnerToJail(r);
  const left = runnersLeft();
  if (o === player) {
    // プレイヤー（鬼）が捕まえた
    G.catches = (G.catches || 0) + 1;
    toast(`確保！ 牢屋へ送った！ のこり${left}人`, 2.0);
    sfxGotcha();
    return;
  }
  o.state = 'patrol'; o.path = null; o.wait = 1.2; o.tgt = null;
  toast(G.hunter ? `ハンターが逃げCPUを確保！ のこり${left}人` : `逃げCPUが捕まって牢屋へ！ のこり${left}人`, 2.0);
  if (d < 45 && sameF) sfxCatchFar(d);
}
function sfxGotcha() {
  if (!auOk()) return;
  const t = AU.ctx.currentTime;
  tone(784, t, 0.12, 'square', 0.06); tone(1047, t + 0.1, 0.12, 'square', 0.06); tone(1568, t + 0.2, 0.4, 'square', 0.05);
}
function playerCaught(o) {
  closeRing();
  G.caughtBy = o; G.caughtT = 0;
  state = 'caught';
  // 確保の演出：画面が白く光って「確保！」、カメラがゆれる
  const fx = $('caught-fx'); fx.classList.remove('hidden', 'go'); void fx.offsetWidth; fx.classList.add('go');
  G.shake = 1; $('flicker').style.opacity = '0';
  input.keys.clear(); input.joyX = 0; input.joyY = 0;
  if (mapOpen) toggleMapForce(false);
  if (document.pointerLockElement) document.exitPointerLock();
  sfxCaught();
}
function toggleMapForce(open) { mapOpen = open; $('map-overlay').classList.toggle('hidden', !open); }
// 捕まった時の演出（鬼の方を向く）
function updateCaught(dt) {
  G.caughtT += dt;
  if (G.meshes && G.meshes.me) { G.meshes.me.count = 0; G.meshes.meShadow.visible = false; }   // つかまった演出は一人称で
  const o = G.caughtBy;
  if (o) {
    const ty = Math.atan2(-(o.x - player.x), -(o.z - player.z));
    let d = ty - player.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    player.yaw += d * Math.min(1, dt * 9);
    player.pitch += (0.08 - player.pitch) * Math.min(1, dt * 6);
    o.yaw = Math.atan2(-(player.x - o.x), -(player.z - o.z));
    // ハンターが目の前までつめよってくる
    const od = Math.hypot(player.x - o.x, player.z - o.z);
    if (od > 0.75 && !o.cab) { const k = Math.min(1, dt * 6) * (od - 0.75) / od; o.x += (player.x - o.x) * k; o.z += (player.z - o.z) * k; agentAnim(o, 0.05, dt); }
    else agentAnim(o, 0, dt);
    o.lean = 0.18;
    G.shake = Math.max(0, (G.shake || 0) - dt * 1.6);
    const sh = G.shake * G.shake * 0.06;
    camera.position.set(player.x + (Math.random() - 0.5) * sh, player.y + CONFIG.eyeHeight - Math.min(0.35, G.caughtT * 0.4) + (Math.random() - 0.5) * sh, player.z + (Math.random() - 0.5) * sh);
    camera.rotation.set(player.pitch + (Math.random() - 0.5) * sh * 0.6, player.yaw, Math.min(0.12, G.caughtT * 0.15), 'YXZ');
    // 最後は色がぬけていく
    if (G.caughtT > 0.8) canvas.style.filter = `grayscale(${Math.min(1, (G.caughtT - 0.8) * 1.4).toFixed(2)})`;
  }
  G.danger = 1;
  $('danger').style.opacity = String(Math.min(1, 0.5 + G.caughtT));
  drawAgents();
  if (G.caughtT > 1.6) {
    // なかまが残っていれば牢屋へ。だれもいなければゲームオーバー
    if (freeRunners() > 0) playerToJail(); else { G.jailLose = '助けに来られるなかまがいなかった…'; gameEnd(false); }
  }
}
function gameEnd(win) {
  if (G.result) return;
  hideSplash();
  const survived = G.timeTotal - G.timeLeft;
  closeRing();
  if (G.hunter) {
    // 鬼になって遊んだ時の記録（逃げる側の記録とは別）
    G.result = { win, survived, left: runnersLeft(), total: G.runners.length, catches: G.catches || 0, dist: G.dist, hunter: true };
    record.hPlays++;
    let hb = false;
    if (win) { record.hWins++; if (!(record.hBest > 0) || survived < record.hBest - 0.5) { hb = record.hBest > 0; record.hBest = survived; } }
    saveRecord();
    state = 'over'; G.phase = 'over';
    $('jail-info').classList.add('hidden'); showRescueBar(-1);
    input.keys.clear(); input.joyX = 0; input.joyY = 0;
    if (mapOpen) toggleMapForce(false);
    if (document.pointerLockElement) document.exitPointerLock();
    if (win) sfxWin(); else sfxLose();
    showResult(G.result, hb);
    return;
  }
  G.result = { win, survived, left: runnersLeft(), total: G.runners.length, spotted: G.spottedCount, dist: G.dist, coins: G.coins || 0 };
  G.result.bestCoins = G.result.coins > record.coins;
  if (G.result.coins > record.coins) record.coins = G.result.coins;
  record.plays++;
  if (win) record.wins++;
  const isBest = record.plays > 0 && survived > record.best + 0.5;
  if (survived > record.best) record.best = survived;
  saveRecord();
  state = 'over';
  G.phase = 'over';
  $('jail-info').classList.add('hidden'); showRescueBar(-1);
  input.keys.clear(); input.joyX = 0; input.joyY = 0;
  if (mapOpen) toggleMapForce(false);
  if (document.pointerLockElement) document.exitPointerLock();
  if (win) sfxWin(); else sfxLose();
  showResult(G.result, isBest);
}
const fmtTime = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
// 成績の1マス（（）の中は小さい文字にする）
const statRow = ([k, v]) => `<div><span>${k}</span><b>${String(v).replace(/（[^）]*）/g, (m) => `<small>${m}</small>`)}</b></div>`;
function showResult(r, isBest) {
  if (r.hunter) {
    $('res-title').textContent = r.win ? '全員確保！' : '逃げ切られた…';
    $('res-title').className = r.win ? 'win' : 'lose';
    $('res-sub').textContent = r.win ? `${fmtTime(r.survived)}で全員を牢屋に入れた！${isBest ? '（最速記録！）' : ''}` : `${G.jailLose ? G.jailLose + ' ' : ''}${r.left}人に逃げ切られた`;
    const rowsH = [
      ['あなたが捕まえた人数', `${r.catches}人`],
      ['牢屋の中 ／ 逃げCPU', `${r.total - r.left} / ${r.total}人`],
      ['かかった時間', fmtTime(r.survived)],
      ['走った距離', `${Math.round(r.dist)}m`],
      ['鬼での成績', `${record.hWins}勝 / ${record.hPlays}回${record.hBest > 0 ? `（最速 ${fmtTime(record.hBest)}）` : ''}`],
    ];
    $('res-stats').innerHTML = rowsH.map(statRow).join('');
    showScreen('result');
    if (r.win) startConfetti();
    $('hud').classList.add('hidden');
    $('touch-ui').classList.add('hidden');
    return;
  }
  $('res-title').textContent = r.win ? '逃げ切り成功！' : 'つかまった…';
  $('res-title').className = r.win ? 'win' : 'lose';
  $('res-sub').textContent = r.win ? `${fmtTime(G.timeTotal)} 逃げ切った！` : `${G.jailLose ? G.jailLose + ' ' : ''}${fmtTime(r.survived)} 逃げた${isBest ? '（自己ベスト！）' : ''}`;
  const rows = [
    ['逃げた時間', fmtTime(r.survived) + (isBest && r.win ? '（自己ベスト！）' : '')],
    ['生き残った逃げCPU', `${r.left} / ${r.total}人`],
    ['集めたコイン', `${r.coins}枚${r.bestCoins ? '（最高記録！）' : ''}`],
    ['使ったアイテム', `${G.itemsUsed || 0}個`],
    ['牢屋に入った回数／助けた人数', `${G.jailedTimes || 0}回 ／ ${G.rescues || 0}人`],
    ['鬼に見つかった回数', `${r.spotted}回`],
    ['走った距離', `${Math.round(r.dist)}m`],
    ['これまでの成績', `${record.wins}勝 / ${record.plays}回`],
  ];
  $('res-stats').innerHTML = rows.map(statRow).join('');
  showScreen('result');
  if (r.win) startConfetti();
  $('hud').classList.add('hidden');
  $('touch-ui').classList.add('hidden');
}

// ---------------------------------------------------------
// スタミナ（プレイヤー）
// ---------------------------------------------------------
function staminaCanDash() {
  if (G.mode !== 'tag') return true;
  return !G.tired && G.stamina > 0;
}
function staminaTick(dt, dashing, moved) {
  if (G.mode !== 'tag') return;
  const m = rules.staminaRegen;
  if (dashing && moved > 0.002) {
    G.stamina -= dt;
    if (G.stamina <= 0) { G.stamina = 0; G.tired = true; }
    // ダッシュの足音は遠くまで聞こえる
    G.noise = { f: player.f, x: player.x, z: player.z, t: G.t, loud: 1 };
  } else if (player.ride) {
    // エスカレーターに乗っている間は回復しない（ぐるぐる回って休めないように）
  } else {
    const rate = moved > 0.002 ? G.staminaMax / 13 : G.staminaMax / 8;
    G.stamina = Math.min(G.staminaMax, G.stamina + dt * rate * m);
    if (G.tired && G.stamina >= G.staminaMax * 0.35) G.tired = false;
    // しゃがんで歩くと足音がしない
    if (moved > 0.002 && !player.ride && !player.crouch) G.noise = { f: player.f, x: player.x, z: player.z, t: G.t, loud: 0.35 };
  }
  if (!player.ride) G.dist += moved;
}

// ---------------------------------------------------------
// 危険度（赤いふち・心臓の音・鬼の方向）
// ---------------------------------------------------------
function updateDanger(dt) {
  if (G.hunter) {
    // 鬼になって遊んでいる時は、危険の演出はなし
    G.danger = 0; G.chasing = false; G.nearK = 0;
    $('danger').style.opacity = '0'; $('flicker').style.opacity = '0'; $('oni-dir').classList.add('hidden');
    return;
  }
  let dz = 0, dirO = null, dirD = 1e9;
  G.chasing = false;
  const pf = playerSightFloor();
  for (const o of G.oni) {
    if (!o.alive || o.held) continue;
    const d = Math.hypot(o.x - player.x, o.z - player.z) + (o.f !== pf ? 30 : 0);
    if (o.state === 'chase' && o.tgtPlayer) {
      G.chasing = true;
      dz = Math.max(dz, clamp(1 - d / 28, 0.25, 1));
      if (d < dirD) { dirD = d; dirO = o; }
    } else if ((o.state === 'elev') && o.ev === player.cab) {
      dz = Math.max(dz, 0.8);
    } else if (d < 14) {
      dz = Math.max(dz, (1 - d / 14) * 0.45);
    }
  }
  G.danger += (dz - G.danger) * Math.min(1, dt * 3);
  const el = $('danger');
  el.style.opacity = String(G.danger * 0.85);
  // 追ってくる鬼が近いと、照明がチカチカする
  const near = dirO && G.phase === 'run' ? clamp(1 - dirD / 16, 0, 1) : 0;
  G.nearK = near;
  G.flickT = (G.flickT || 0) - dt;
  if (G.flickT <= 0) {
    const fl = $('flicker');
    if (near > 0 && Math.random() < 0.3 + near * 0.45) { fl.style.opacity = String(0.06 + Math.random() * 0.32 * near); G.flickT = 0.04 + Math.random() * 0.09; }
    else { fl.style.opacity = '0'; G.flickT = 0.08 + Math.random() * 0.45 * (1 - near) + 0.04; }
  }
  // 心臓の音
  if (G.danger > 0.2) {
    G.heartT -= dt;
    if (G.heartT <= 0) { G.heartT = 1.05 - G.danger * 0.6; sfxHeart(G.danger); }
  }
  // 追ってくる鬼が画面の外にいたら、その方向に矢印
  const arr = $('oni-dir');
  if (dirO && G.phase === 'run') {
    const dx = dirO.x - player.x, dzz = dirO.z - player.z;
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw), rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
    const ang = Math.atan2(dx * rx + dzz * rz, dx * fx + dzz * fz);
    if (Math.abs(ang) > 0.75) { arr.classList.remove('hidden'); arr.style.transform = `rotate(${ang}rad)`; }
    else arr.classList.add('hidden');
  } else arr.classList.add('hidden');
  // 鬼の足音（近い鬼だけ・左右にふる）
  for (const o of G.oni) {
    if (!o.alive || o.ride || o.held || G.phase !== 'run') continue;
    if (o.f !== pf) { o.stepAcc = 0; continue; }
    const d = Math.hypot(o.x - player.x, o.z - player.z);
    if (d > 24) { o.stepAcc = 0; continue; }
    o.stepAcc = (o.stepAcc || 0) + (o.spd || 0) * dt * (o.amp > 0.2 ? 1 : 0);
    if (o.stepAcc > 1.15) {
      o.stepAcc = 0;
      const dx = o.x - player.x, dzz = o.z - player.z;
      const pan = clamp((dx * Math.cos(player.yaw) + dzz * -Math.sin(player.yaw)) / Math.max(1, d), -1, 1);
      sfxOniStep(1 - d / 24, pan, o.state === 'chase');
    }
  }
}
function updateGameHud(dt) {
  if (G.mode !== 'tag') return;
  const t = $('timer');
  if (G.phase === 'count') {
    t.textContent = fmtTime(G.timeLeft);
    const c = $('countdown');
    c.classList.remove('hidden');
    // 残り10秒までは小さく上に、10秒を切ったら大きく真ん中に
    const big = G.count <= 10;
    c.classList.toggle('small', !big);
    const lb = G.hunter ? 'あなたの放出まで' : 'ハンター放出まで', num = Math.ceil(G.count);
    const key = (big ? 'b' : 's') + num + (G.hunter ? 'h' : '');
    // 数字が変わった時だけ書きかえる（書きかえるたびに、数字がはねる動きになる）
    if (c.dataset.k !== key) { c.dataset.k = key; c.innerHTML = big ? `<small>${lb}</small><b class="cd-num${num <= 3 ? ' hot' : ''}">${num}</b>` : `<small>${lb}</small>${fmtTime(G.count)}`; }
  } else {
    $('countdown').classList.add('hidden');
    t.textContent = fmtTime(G.timeLeft);
  }
  t.classList.toggle('warn', G.phase === 'run' && G.timeLeft <= 60);
  const left = runnersLeft();
  if (left !== G.lastLeft) { G.lastLeft = left; $('left-n').textContent = left; $('left-count').classList.toggle('pop', true); setTimeout(() => $('left-count').classList.remove('pop'), 300); }
  const fill = $('stamina-fill');
  fill.style.transform = `scaleX(${clamp(G.stamina / G.staminaMax, 0, 1)})`;
  $('stamina').classList.toggle('tired', G.tired);
  $('btn-dash').classList.toggle('tired', G.tired);
  // 煙玉のけむりの中にいる時は、画面が白っぽくかすむ
  const sm = inSmoke(playerSightFloor(), player.x, player.z);
  const sf = $('smoke-fx');
  if (sf.dataset.k !== sm.toFixed(2)) { sf.dataset.k = sm.toFixed(2); sf.style.opacity = String(sm * 0.75); }
}

// ---------------------------------------------------------
// 効果音
// ---------------------------------------------------------
const auOk = () => AU.ctx && AU.ctx.state === 'running';
function sfxBeep(go) { if (!auOk()) return; const t = AU.ctx.currentTime; tone(go ? 1320 : 880, t, go ? 0.6 : 0.18, 'square', 0.07); if (go) tone(1760, t + 0.08, 0.5, 'square', 0.04); }
function sfxAlert() {
  if (!auOk()) return;
  const t = AU.ctx.currentTime;
  tone(220, t, 0.5, 'sawtooth', 0.09, 0.005); tone(233, t, 0.5, 'sawtooth', 0.07, 0.005);
  tone(880, t + 0.02, 0.25, 'square', 0.05); tone(1175, t + 0.14, 0.35, 'square', 0.05);
}
function sfxHeart(k) {
  if (!auOk()) return;
  const t = AU.ctx.currentTime, v = 0.08 + k * 0.22;
  tone(58, t, 0.16, 'sine', v, 0.01); tone(52, t + 0.2, 0.18, 'sine', v * 0.75, 0.01);
}
function sfxOniStep(vol, pan, run) {
  if (!auOk() || vol <= 0) return;
  const ctx = AU.ctx, t = ctx.currentTime;
  const s = ctx.createBufferSource(); s.buffer = AU.noise;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = run ? 520 : 380;
  const g = ctx.createGain(), v = (run ? 0.55 : 0.35) * vol * vol + 0.02;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  s.connect(lp); lp.connect(g);
  let out = g;
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
  out.connect(AU.master);
  s.start(t, Math.random() * 1.5); s.stop(t + 0.2);
}
function sfxCatchFar(d) { if (!auOk()) return; const t = AU.ctx.currentTime, v = 0.08 * (1 - d / 45) + 0.01; tone(523, t, 0.25, 'triangle', v); tone(392, t + 0.15, 0.4, 'triangle', v); }
function sfxCaught() {
  if (!auOk()) return;
  const t = AU.ctx.currentTime;
  tone(110, t, 1.2, 'sawtooth', 0.14, 0.005); tone(116, t, 1.2, 'sawtooth', 0.1, 0.005);
  tone(660, t, 0.3, 'square', 0.06); tone(440, t + 0.25, 0.6, 'square', 0.06);
}
function sfxWin() { if (!auOk()) return; const t = AU.ctx.currentTime; [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, t + i * 0.12, 0.6, 'triangle', 0.1)); tone(1047, t + 0.7, 1.4, 'sine', 0.08); }
// サイレン（ハンター放出の合図。上がって下がる音を2回）
function sfxSiren() {
  if (!auOk()) return;
  const ctx = AU.ctx, t = ctx.currentTime;
  for (const [type, vol, mul] of [['sawtooth', 0.05, 1], ['square', 0.025, 1.006]]) {
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = type; lp.type = 'lowpass'; lp.frequency.value = 2400;
    o.frequency.setValueAtTime(520 * mul, t);
    for (let k = 0; k < 2; k++) {
      o.frequency.linearRampToValueAtTime(1150 * mul, t + k * 1.3 + 0.65);
      o.frequency.linearRampToValueAtTime(520 * mul, t + k * 1.3 + 1.3);
    }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.08);
    g.gain.setValueAtTime(vol, t + 2.35); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    o.connect(lp); lp.connect(g); g.connect(AU.master);
    o.start(t); o.stop(t + 2.65);
  }
}
// 館内放送の前のチャイム（ピンポンパンポーン）
function sfxAnnounce() {
  if (!auOk()) return;
  const t = AU.ctx.currentTime;
  [784, 988, 1175, 1568].forEach((f, i) => { tone(f, t + i * 0.2, 0.7, 'sine', 0.07, 0.01); tone(f * 2, t + i * 0.2, 0.3, 'sine', 0.012, 0.01); });
}
// 点検の警報（ジリリリ）
function sfxAlarm(vol) {
  if (!auOk() || vol <= 0) return;
  const t = AU.ctx.currentTime, v = 0.02 + vol * 0.06;
  for (let k = 0; k < 6; k++) { tone(1480, t + k * 0.11, 0.06, 'square', v, 0.003); tone(1960, t + k * 0.11 + 0.03, 0.05, 'square', v * 0.6, 0.003); }
}
function sfxLose() { if (!auOk()) return; const t = AU.ctx.currentTime; [392, 349, 311, 262].forEach((f, i) => tone(f, t + i * 0.22, 0.5, 'triangle', 0.08)); }

// ---------------------------------------------------------
// ルール設定の画面
// ---------------------------------------------------------
const RULE_FMT = {
  oniCount: (v) => `${v}体`,
  oniSpeed: (v) => `${v.toFixed(1)}m/秒`,
  oniVision: (v) => `${v}m`,
  oniSmart: (v) => `${'★'.repeat(v)}${'☆'.repeat(5 - v)}`,
  runnerCount: (v) => `${v}人`,
  stamina: (v) => `${v.toFixed(1)}秒`,
  staminaRegen: (v) => `${v.toFixed(1)}倍`,
  timeMin: (v) => `${v}分`,
  releaseSec: (v) => `${v}秒`,
  wave2Min: (v) => (v <= 0 ? 'なし（最初に全員）' : `放出の${v}分後`),
};
function refreshRulesUI() {
  for (const k in RULE_DEFS) {
    const el = $('r-' + k);
    if (!el) continue;
    el.value = rules[k];
    $('r-' + k + '-v').textContent = RULE_FMT[k](rules[k]);
  }
  Object.assign(rules, RULE_FIXED);
  $('rules-note').textContent = `ハンターは本気モード：見失っても約${smartOf().search}秒探し、仲間を呼び、左右から回りこみます。${RULE_FIXED.releaseSec}秒後に放出、${RULE_FIXED.wave2Min}分後に追加ハンター。${REVEAL_EVERY}秒ごとに、あなたの位置がハンターに送信されます。鬼になって遊ぶ時は、鬼の人数にあなたも入ります。`;
}
function bindRules() {
  for (const k in RULE_DEFS) {
    const el = $('r-' + k);
    if (!el) continue;
    const d = RULE_DEFS[k];
    el.min = d.min; el.max = d.max; el.step = d.step;
    el.addEventListener('input', () => {
      let v = parseFloat(el.value);
      if (!isFinite(v)) v = d.def;
      rules[k] = Math.min(d.max, Math.max(d.min, v));
      saveRules(); refreshRulesUI();
    });
  }
  $('rules-reset').addEventListener('click', () => { Object.assign(rules, defaultRules()); saveRules(); refreshRulesUI(); sfxClick(); });
  $('rules-back').addEventListener('click', () => { refreshTitleRecord(); showScreen('title'); });
}

// ---------------------------------------------------------
// 17. プレイヤー
// ---------------------------------------------------------
const Q = () => CONFIG.quality[settings.quality] || CONFIG.quality.mid;
const player = { f: 0, x: 190, z: 35, y: 0, yaw: Math.PI, pitch: -0.04, vx: 0, vz: 0, ride: null, cab: null, bob: 0, stepDist: 0, moving: false };
function blockedAt(f, x, z, r) {
  if (G.hbox && !G.hunter && hboxHit(f, x, z, r)) return true;   // ハンターボックスの柵（鬼になって遊ぶ時は通れる）
  if (G.inJail && jailBlocks(f, x, z, r)) return true;   // 牢屋の中
  const g = GRID[f];
  const i0 = Math.floor((x - r - GX0) / CELL), i1 = Math.floor((x + r - GX0) / CELL);
  const k0 = Math.floor((z - r - GZ0) / CELL), k1 = Math.floor((z + r - GZ0) / CELL);
  for (let k = k0; k <= k1; k++) {
    for (let i = i0; i <= i1; i++) {
      if (i < 0 || k < 0 || i >= GW || k >= GH) return true;
      const c = g[k * GW + i];
      if (c === C_WALK) continue;
      const cx0 = GX0 + i * CELL, cz0 = GZ0 + k * CELL;
      const px = clamp(x, cx0, cx0 + CELL), pz = clamp(z, cz0, cz0 + CELL);
      const dx = x - px, dz = z - pz;
      if (dx * dx + dz * dz >= r * r) continue;
      if (c === C_EV && evPassable(f, cx0 + CELL / 2, cz0 + CELL / 2)) continue;
      return true;
    }
  }
  return false;
}
function findFree(f, x, z) {
  if (!blockedAt(f, x, z, CONFIG.playerRadius)) return [x, z];
  for (let r = 0.5; r < 12; r += 0.5) for (let a = 0; a < 16; a++) {
    const nx = x + Math.cos((a / 16) * Math.PI * 2) * r, nz = z + Math.sin((a / 16) * Math.PI * 2) * r;
    if (!blockedAt(f, nx, nz, CONFIG.playerRadius)) return [nx, nz];
  }
  return [x, z];
}
// ぶつかった所から、いちばん深くめり込んだマスの外へ押し出す（丸い柱や曲がった手すりにそって、なめらかにすべる）
//  evOk=true：エレベーターのマスは開いている時だけ通れる（プレイヤー用）/ false：エレベーターは壁あつかい（CPU用）
function pushOutGrid(f, x, z, r, evOk) {
  const g = GRID[f], r2 = r * r;
  for (let it = 0; it < 6; it++) {
    let best = 0, bx = 0, bz = 0;
    const i0 = Math.floor((x - r - GX0) / CELL), i1 = Math.floor((x + r - GX0) / CELL);
    const k0 = Math.floor((z - r - GZ0) / CELL), k1 = Math.floor((z + r - GZ0) / CELL);
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      if (i < 0 || k < 0 || i >= GW || k >= GH) return null;
      const c = g[k * GW + i];
      if (c === C_WALK) continue;
      const cx0 = GX0 + i * CELL, cz0 = GZ0 + k * CELL;
      if (c === C_EV && evOk && evPassable(f, cx0 + CELL / 2, cz0 + CELL / 2)) continue;
      const px = clamp(x, cx0, cx0 + CELL), pz = clamp(z, cz0, cz0 + CELL);
      const dx = x - px, dz = z - pz, d2 = dx * dx + dz * dz;
      if (d2 >= r2) continue;
      if (d2 < 1e-10) return null;   // 中心がマスの中＝押し出せない
      const d = Math.sqrt(d2), pen = r - d;
      if (pen > best) { best = pen; bx = dx / d; bz = dz / d; }
    }
    if (best <= 0) return [x, z];
    x += bx * (best + 1e-4); z += bz * (best + 1e-4);
  }
  return null;
}
const input = { keys: new Set(), joyX: 0, joyY: 0, touchDash: false, lookDX: 0, lookDY: 0 };
function moveInput() {
  let ix = 0, iz = 0;
  const k = input.keys;
  if (k.has('KeyW') || k.has('ArrowUp')) iz += 1;
  if (k.has('KeyS') || k.has('ArrowDown')) iz -= 1;
  if (k.has('KeyD') || k.has('ArrowRight')) ix += 1;
  if (k.has('KeyA') || k.has('ArrowLeft')) ix -= 1;
  ix += input.joyX; iz += input.joyY;
  const l = Math.hypot(ix, iz);
  if (l > 1) { ix /= l; iz /= l; }
  return [ix, iz];
}
function updatePlayer(dt) {
  // 視点
  const sens = settings.sens;
  player.yaw -= input.lookDX * sens;
  player.pitch -= input.lookDY * sens * (settings.invertY ? -1 : 1);
  input.lookDX = 0; input.lookDY = 0;
  player.pitch = clamp(player.pitch, -1.45, 1.45);
  // 探索モードの空中移動
  if (player.fly) { updateFly(dt); return; }
  // 移動（鬼になって遊ぶ時は、放出まで動けない。見回すことはできる）
  const lockMove = G.mode === 'tag' && G.hunter && G.phase === 'count';
  const [ix, iz] = lockMove ? [0, 0] : moveInput();
  const wantDash = input.keys.has('ShiftLeft') || input.keys.has('ShiftRight') || input.touchDash;
  // ダッシュしようとしたら立ち上がる
  if (wantDash && player.crouch && (ix || iz)) setCrouch(false);
  const dash = wantDash && staminaCanDash() && !player.crouch;   // 鬼ごっこ中はスタミナが切れるとダッシュできない
  const speed = player.crouch ? CONFIG.walkSpeed * 0.45 : dash ? CONFIG.dashSpeed : CONFIG.walkSpeed;
  player.eye = (player.eye || CONFIG.eyeHeight) + ((player.crouch ? 1.05 : CONFIG.eyeHeight) - (player.eye || CONFIG.eyeHeight)) * Math.min(1, dt * 10);
  const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
  const wx = (ix * cy + iz * -sy) * speed, wz = (ix * -sy + iz * -cy) * speed;
  const k = Math.min(1, dt * 11);
  player.vx += (wx - player.vx) * k;
  player.vz += (wz - player.vz) * k;
  const R = CONFIG.playerRadius;
  let moved = 0;
  if (player.ride) {
    updateRide(dt);
    moved = Math.hypot(player.vx, player.vz) * dt;
  } else {
    const dx = player.vx * dt, dz = player.vz * dt;
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.08));
    const sx = dx / n, sz = dz / n;
    const ox = player.x, oz = player.z;
    for (let i = 0; i < n && !player.ride; i++) {
      const f = player.f;
      const nx = player.x + sx, nz = player.z + sz;
      if (!blockedAt(f, nx, nz, R)) { player.x = nx; player.z = nz; continue; }
      {
        // エスカレーターの乗り口に向かって進んだら乗る
        const vl = Math.hypot(player.vx, player.vz) || 1;
        const prx = player.x + (player.vx / vl) * (R + 0.2), prz = player.z + (player.vz / vl) * (R + 0.2);
        if (cellCode(f, prx, prz) === C_ESC) {
          const b = tryBoard(f, prx, prz, player.vx, player.vz);
          if (b) { player.ride = b; player.cab = null; playerBoardedEsc(b); break; }
        }
      }
      // まずは押し出してすべらせる（丸い柱・カーブした手すりにそって進める）
      {
        const po = pushOutGrid(f, nx, nz, R, true);
        if (po && !blockedAt(f, po[0], po[1], R) && Math.hypot(po[0] - player.x, po[1] - player.z) <= Math.hypot(sx, sz) + 0.02) { player.x = po[0]; player.z = po[1]; continue; }
      }
      let ok = false;
      if (!blockedAt(f, nx, player.z, R)) { player.x = nx; ok = true; }
      if (!blockedAt(f, player.x, nz, R)) { player.z = nz; ok = true; }
      if (!ok) { player.vx *= 0.5; player.vz *= 0.5; break; }
    }
    moved = Math.hypot(player.x - ox, player.z - oz);
    // 買い物客にぶつかったら少し押し戻す
    for (let i = 0; i < Math.min(CROWD_MAX, Q().crowd); i++) {
      const c = crowd.list[i];
      if (c.f !== player.f) continue;
      const ddx = player.x - c.x, ddz = player.z - c.z, d2 = ddx * ddx + ddz * ddz;
      if (d2 < 0.36 && d2 > 1e-6) {
        const d = Math.sqrt(d2), push = (0.6 - d) * 0.5;
        const px = player.x + (ddx / d) * push, pz = player.z + (ddz / d) * push;
        if (!blockedAt(player.f, px, pz, R)) { player.x = px; player.z = pz; }
      }
    }
    // エレベーターのかご
    const ev = evAt(player.x, player.z);
    if (ev && (ev.atF === player.f || player.cab === ev)) { player.cab = ev; if (player.crouch) setCrouch(false); }
    else if (!ev) player.cab = null;
    // 床の高さ（映画館の段差・スロープ）。段差はなめらかに上り下りし、着地の時は落ちるように下がる
    if (player.cab) { player.y = player.cab.y; player.falling = false; }
    else {
      const ty = LEVEL[player.f] + floorOff(player.f, player.x, player.z);
      const dy = ty - player.y;
      if (Math.abs(dy) > 2.5 && !player.falling) player.y = ty;
      else if (Math.abs(dy) < 0.002) { player.y = ty; player.falling = false; }
      else player.y += dy * Math.min(1, dt * (player.falling ? 7 : 14));
    }
  }
  // スタミナ（鬼ごっこ中だけ）
  staminaTick(dt, dash, moved);
  // 足音と揺れ
  player.moving = moved > 0.002;
  if (player.moving) {
    player.bob += moved * 2.1;
    player.stepDist += moved;
    const stepLen = dash ? 1.05 : 0.78;
    if (player.stepDist > stepLen) { player.stepDist = 0; if (!player.ride && !player.crouch) sfxStep(dash); }
  }
  const bobY = player.ride ? 0 : Math.sin(player.bob * Math.PI) * 0.035;
  player.walkPh = (player.walkPh || 0) + moved * 2.4;
  player.walkAmp = (player.walkAmp || 0) + (((moved / Math.max(dt, 1e-3)) > 0.3 ? (dash ? 0.85 : 0.5) : 0) - (player.walkAmp || 0)) * Math.min(1, dt * 7);
  updateCamera(dt, bobY);
}
// ---------------------------------------------------------
// 探索モード：空中に浮いて飛ぶ（Space）。建物の中なら壁もすり抜けられる
//   W＋視点の上下 → その向きに飛ぶ / Space 押しっぱなし → 上昇 / C 押しっぱなし → 下降
//   Space 2回 → 着地 / 下降して床に着いたら自動で着地
// ---------------------------------------------------------
const FLY = { speed: 7, fast: 16, vSpeed: 5, pad: 4 };
let FLY_MASK = null;
function flyMask() {
  if (FLY_MASK) return FLY_MASK;
  // どれかの階で「壁ではないマス」＝建物の中。壁の厚みぶん（1m）広げる
  const N = GW * GH, m = new Uint8Array(N), t = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (GRID[0][i] !== C_SOLID || GRID[1][i] !== C_SOLID || GRID[2][i] !== C_SOLID) m[i] = 1;
  const R = FLY.pad;
  for (let k = 0; k < GH; k++) {
    let last = -1e9;
    for (let i = 0; i < GW; i++) { if (m[k * GW + i]) last = i; if (i - last <= R) t[k * GW + i] = 1; }
    last = 1e9;
    for (let i = GW - 1; i >= 0; i--) { if (m[k * GW + i]) last = i; if (last - i <= R) t[k * GW + i] = 1; }
  }
  m.fill(0);
  for (let i = 0; i < GW; i++) {
    let last = -1e9;
    for (let k = 0; k < GH; k++) { if (t[k * GW + i]) last = k; if (k - last <= R) m[k * GW + i] = 1; }
    last = 1e9;
    for (let k = GH - 1; k >= 0; k--) { if (t[k * GW + i]) last = k; if (last - k <= R) m[k * GW + i] = 1; }
  }
  FLY_MASK = m;
  return m;
}
function flyInside(x, z) { const id = cellIdx(x, z); return id >= 0 && flyMask()[id] === 1; }
// その高さで、いちばん近い下の階
function floorBelowY(y) { let f = 0; for (let k = 0; k < FLOORS; k++) if (LEVEL[k] <= y + 0.05) f = k; return f; }
function landable(f, x, z) {
  const c = cellCode(f, x, z);
  return (c === C_WALK || (c === C_EV && evPassable(f, x, z))) && !blockedAt(f, x, z, CONFIG.playerRadius);
}
function startFly() {
  if (G.mode === 'tag' || state !== 'play') return;
  if (player.ride || player.cab) { toast('エスカレーター・エレベーターの中では飛べません', 1.8); return; }
  setCrouch(false);
  flyMask();
  player.fly = true; player.flyT = 0; player.falling = false;
  player.fvx = player.vx; player.fvz = player.vz; player.fvy = 3.2;
  const b = $('btn-fly'); if (b) b.classList.add('on');
  toast(isTouch ? '飛行中：見ている向きへ飛ぶ' : '飛行中：W＋視点で飛ぶ／Space上昇・C下降／Space 2回で着地', 2.8);
}
function stopFly(quiet) {
  if (!player.fly) return;
  player.fly = false;
  const b = $('btn-fly'); if (b) b.classList.remove('on');
  // 今の高さから下へ、着地できる床をさがす
  const R = CONFIG.playerRadius;
  let f = floorBelowY(player.y), landed = false;
  for (let k = f; k >= 0; k--) if (landable(k, player.x, player.z)) { f = k; landed = true; break; }
  if (!landed) {
    for (let k = f; k >= 0 && !landed; k--) {
      const [x, z] = findFree(k, player.x, player.z);
      if (!blockedAt(k, x, z, R)) { f = k; player.x = x; player.z = z; landed = true; }
    }
  }
  if (!landed) { const [x, z] = findFree(0, player.x, player.z); f = 0; player.x = x; player.z = z; }
  player.f = f; player.falling = true; player.vx = 0; player.vz = 0;
  if (!quiet) toast('着地しました', 1.2);
}
function updateFly(dt) {
  player.flyT += dt;
  const [ix, iz] = moveInput();
  const k = input.keys;
  const fast = k.has('ShiftLeft') || k.has('ShiftRight') || input.touchDash;
  const sp = fast ? FLY.fast : FLY.speed;
  const cp = Math.cos(player.pitch), spc = Math.sin(player.pitch);
  const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
  let vx = (-sy * cp * iz + cy * ix) * sp, vz = (-cy * cp * iz - sy * ix) * sp, vy = spc * iz * sp;
  if (k.has('Space')) vy += FLY.vSpeed * (fast ? 1.8 : 1);
  if (k.has('KeyC') || k.has('ControlLeft')) vy -= FLY.vSpeed * (fast ? 1.8 : 1);
  const a = Math.min(1, dt * 6);
  player.fvx += (vx - player.fvx) * a; player.fvz += (vz - player.fvz) * a; player.fvy += (vy - player.fvy) * a;
  // 横：建物の外には出られない（壁はすり抜ける）
  const nx = player.x + player.fvx * dt, nz = player.z + player.fvz * dt;
  if (flyInside(nx, nz)) { player.x = nx; player.z = nz; }
  else if (flyInside(nx, player.z)) { player.x = nx; player.fvz *= 0.5; }
  else if (flyInside(player.x, nz)) { player.z = nz; player.fvx *= 0.5; }
  else { player.fvx = 0; player.fvz = 0; }
  // 縦：1Fの床から屋根の下まで
  const eye = CONFIG.eyeHeight;
  player.y = clamp(player.y + player.fvy * dt, LEVEL[0], ROOF - 0.35 - eye);
  player.f = floorBelowY(player.y);
  player.vx = player.fvx; player.vz = player.fvz;
  // 下がっていて床に着いたら着地
  const fl = LEVEL[player.f];
  if (player.fvy < -0.4 && player.flyT > 0.5 && player.y <= fl + 0.06 && landable(player.f, player.x, player.z)) { player.y = fl; stopFly(true); }
  player.moving = false;
  player.walkAmp = (player.walkAmp || 0) * Math.max(0, 1 - dt * 6);
  player.eye = player.eye || eye;
  updateCamera(dt, Math.sin(player.flyT * 1.6) * 0.03);
}

// ---------------------------------------------------------
// Alt キー：ポーズせずにマウスカーソルを出す（もう一度 Alt でもとの視点操作に戻る）
// ---------------------------------------------------------
let cursorFree = false;
function toggleCursor() {
  if (isTouch || state !== 'play') return;
  if (!cursorFree) {
    cursorFree = true;
    input.keys.clear();
    if (document.pointerLockElement) document.exitPointerLock();
    document.body.classList.add('cursor-free');
    toast('カーソル表示中（Alt でもどる）', 1.6);
  } else {
    cursorFree = false;
    document.body.classList.remove('cursor-free');
    lastResume = performance.now();
    if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
      try { const pr = canvas.requestPointerLock(); if (pr && pr.catch) pr.catch(() => {}); } catch (err) { /* 使えない環境 */ }
    }
  }
}
function clearCursorFree() { cursorFree = false; document.body.classList.remove('cursor-free'); }

// ---------------------------------------------------------
// 視点（F4／視点ボタンで 一人称 → 三人称・前から → 三人称・うしろから）
// ---------------------------------------------------------
const VIEW_NAMES = ['一人称', '三人称（前から）', '三人称（うしろから）'];
// しゃがむ（C／しゃがむボタン）：遅いけど足音がせず、鬼に見つかりにくい
function setCrouch(on) {
  if (player.ride || player.cab) on = false;
  if (player.crouch === on) return;
  player.crouch = on;
  const b = $('btn-crouch'); if (b) b.classList.toggle('on', on);
  $('hud').classList.toggle('crouching', on);
}
function cycleView() {
  settings.view = (settings.view + 1) % 3;
  saveSettings();
  camDist = 0.5;
  toast(`視点：${VIEW_NAMES[settings.view]}`, 1.4);
}
let camDist = 0.5;
// カメラを置ける所か（壁・柱・店のガラスの中には入れない）
function camFree(f, x, y, z) {
  if (y < LEVEL[f] + 0.15 || y > ceilY(f) - 0.12 + (f < 2 ? 0 : 0)) {
    // 吹き抜けの上なら天井を気にしない
    if (!(y > LEVEL[f] && cellCode(f, x, z) === C_VOID)) return false;
  }
  const c = cellCode(f, x, z);
  if (c === C_WALK || c === C_ESC || c === C_VOID) return true;
  if (c === C_EV && player.cab) return inRect(x, z, player.cab.r.cab, -0.12);
  return false;
}
function updateCamera(dt, bobY) {
  const view = settings.view;
  const M = G.meshes;
  const hy = player.y + (player.eye || CONFIG.eyeHeight) + (bobY || 0);
  const third = view !== 0 && state === 'play';
  const ch = $('crosshair'), hide = third && view === 1;
  if (ch.dataset.h !== String(hide)) { ch.dataset.h = String(hide); ch.style.visibility = hide ? 'hidden' : ''; }
  if (M && M.me) {
    M.me.count = third ? 1 : 0;
    M.meShadow.visible = third && !player.ride;
    if (third) {
      _ao.position.set(player.x, player.y, player.z); _ao.rotation.set(player.crouch ? 0.18 : 0, player.yaw, 0); _ao.scale.set(1, player.crouch ? 0.72 : 1, 1); _ao.updateMatrix();
      M.me.setMatrixAt(0, _ao.matrix); M.me.instanceMatrix.needsUpdate = true;
      M.me.geometry.attributes.iWalk.setXY(0, player.walkPh || 0, player.walkAmp || 0); M.me.geometry.attributes.iWalk.needsUpdate = true;
      M.meShadow.position.set(player.x, player.y + 0.013, player.z); M.meShadow.rotation.set(0, player.yaw, 0); M.meShadow.scale.set(0.62, 1, 0.5);
    }
  }
  if (!third) {
    camera.position.set(player.x, hy, player.z);
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
    return;
  }
  const f = player.ride ? player.ride.from : player.f;
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  const cp = Math.cos(player.pitch), sp = Math.sin(player.pitch);
  const head = [player.x, player.y + (player.crouch ? 1.15 : 1.55), player.z];
  let dir, want;
  if (view === 2) { dir = [-fx * cp, -sp + 0.12, -fz * cp]; want = 3.6; }    // うしろの少し上
  else { dir = [fx * cp, sp * 0.6 + 0.05, fz * cp]; want = 2.8; }             // 前から自分の顔を見る
  const dl = Math.hypot(dir[0], dir[1], dir[2]); dir = dir.map((v) => v / dl);
  // 壁に当たる所までカメラを近づける
  let free = want;
  const cf = player.ride ? (player.y > LEVEL[f] + 2.5 && f < 2 ? f + 1 : f) : f;
  for (let t = 0.3; t <= want; t += 0.1) {
    if (!camFree(cf, head[0] + dir[0] * t, head[1] + dir[1] * t, head[2] + dir[2] * t)) { free = Math.max(0.25, t - 0.3); break; }
  }
  camDist = free < camDist ? free : camDist + (free - camDist) * Math.min(1, dt * 4);
  camera.position.set(head[0] + dir[0] * camDist, head[1] + dir[1] * camDist, head[2] + dir[2] * camDist);
  if (view === 2) camera.rotation.set(player.pitch - 0.08, player.yaw, 0, 'YXZ');
  else camera.lookAt(head[0], head[1] - 0.1, head[2]);
  // カメラがとても近い時は、自分の体で前が見えなくならないように隠す
  if (M && M.me && camDist < 0.7) { M.me.count = 0; M.meShadow.visible = false; }
}
function updateRide(dt) {
  const r = player.ride, s = r.site;
  const rise = LEVEL[r.from + 1] - LEVEL[r.from];
  const along = player.vx * s.ux + player.vz * s.uz;
  const side = player.vx * s.nx + player.vz * s.nz;
  const belt = r.q < 0 ? CONFIG.escalatorBelt : -CONFIG.escalatorBelt;
  r.p += (along * 0.85 + belt) * dt;
  r.q = laneClamp(r.q + side * dt * 0.4);
  const R = CONFIG.playerRadius;
  if (r.p < 0) {
    const [x, z] = escPt(s, -0.62, r.q);
    if (!blockedAt(r.from, x, z, R)) { player.ride = null; player.f = r.from; player.x = x; player.z = z; player.y = LEVEL[r.from]; return; }
    r.p = 0;
  } else if (r.p > ESC_LEN) {
    const [x, z] = escPt(s, ESC_LEN + 0.62, r.q);
    if (!blockedAt(r.from + 1, x, z, R)) { player.ride = null; player.f = r.from + 1; player.x = x; player.z = z; player.y = LEVEL[player.f]; return; }
    r.p = ESC_LEN;
  }
  const [x, z] = escPt(s, r.p, r.q);
  player.x = x; player.z = z;
  player.y = LEVEL[r.from] + escProf(r.p, rise) + 0.04;
}

// ---------------------------------------------------------
// 18. 画面・入力
// ---------------------------------------------------------
const $ = (id) => document.getElementById(id);
const canvas = $('game');
let renderer, camera;
let state = 'loading';
let mapOpen = false;
let isTouch = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints > 0 && !(window.matchMedia && matchMedia('(pointer: fine)').matches));
function setTouchUI(on) {
  isTouch = on;
  $('touch-ui').classList.toggle('hidden', !on);
  $('pc-hint').classList.toggle('hidden', on);
}
function showScreen(id) {
  for (const s of ['title', 'settings', 'help', 'pause', 'rules', 'result']) $(s).classList.toggle('hidden', s !== id);
  if (id !== 'result') stopConfetti();
}
// ---- 画面のかざりと演出 ----
// タイトルの上のかざり（クリスマス＝電飾／おしゃれモール＝葉っぱ）
function buildGarland() {
  const X = isXmas(), W = 1600, n = 8, w = W / n, P = [], sag = 44;
  let rope = '';
  for (let i = 0; i < n; i++) {
    const x0 = i * w;
    rope += `${i ? '' : 'M0 -4'}Q${x0 + w / 2} ${sag * 2 - 4} ${x0 + w} -4`;
    for (let k = 1; k < 7; k++) {
      const t = k / 7, x = x0 + w * t, y = -4 + sag * 4 * t * (1 - t);
      if (X) {
        const c = ['#ff5a4a', '#ffc53d', '#53d68a', '#5fc0ff', '#ff9ad0'][(i * 6 + k) % 5];
        P.push(`<g class="bulb" style="animation-delay:${(-(i * 6 + k) * 0.37 % 1.8).toFixed(2)}s"><circle cx="${x}" cy="${y + 15}" r="19" fill="${c}" opacity="0.28"/><rect x="${x - 3.5}" y="${y - 1}" width="7" height="7" rx="2" fill="#2c4a38"/><path d="M${x} ${y + 25}c-8-6-8-19 0-20c8 1 8 14 0 20z" fill="${c}"/><circle cx="${x - 2}" cy="${y + 11}" r="2" fill="#fff" opacity="0.9"/></g>`);
      } else {
        const c = ['#2f9e63', '#57bd7d', '#1f8450'][(i + k) % 3], L = 20 + ((i * 5 + k * 3) % 4) * 6;
        P.push(`<g class="leaf" style="animation-delay:${(-(i * 6 + k) * 0.41 % 3.6).toFixed(2)}s"><path d="M${x} ${y}q-13 ${L * 0.5} 0 ${L}q13 ${-L * 0.5} 0 ${-L}z" fill="${c}"/><path d="M${x} ${y}q${k % 2 ? 22 : -22} ${L * 0.2} ${k % 2 ? 20 : -20} ${L * 0.8}q${k % 2 ? -20 : 20} ${-L * 0.1} ${k % 2 ? -20 : 20} ${-L * 0.8}z" fill="${c}" opacity="0.85"/>${k % 3 === 0 ? `<circle cx="${x}" cy="${y + 4}" r="7" fill="#fff"/><circle cx="${x}" cy="${y + 4}" r="3" fill="#ffb52e"/>` : ''}</g>`);
      }
    }
  }
  $('title-garland').innerHTML = `<svg viewBox="0 0 ${W} 80" preserveAspectRatio="xMidYMin slice"><path d="${rope}" fill="none" stroke="${X ? '#1f5a3a' : '#7a5a38'}" stroke-width="4"/>${P.join('')}</svg>`;
}
function refreshThemeUI() {
  document.body.dataset.theme = settings.theme;
  for (const b of document.querySelectorAll('[data-theme-pick]')) { const on = b.dataset.themePick === settings.theme; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  buildGarland();
}
// テーマを選んだ時：シャッターを閉めて、模様がえして、また開ける
let themeBusy = false;
function pickTheme(key) {
  if (themeBusy || key === settings.theme || !THEME_KEYS.includes(key)) return;
  sfxClick();
  themeBusy = true;
  $('sh-text').textContent = '模様がえ中';
  $('shutter').classList.add('down');
  setTimeout(() => requestAnimationFrame(() => {
    try { setTheme(key); } catch (e) { console.error(e); }
    refreshThemeUI();
    requestAnimationFrame(() => setTimeout(() => { $('shutter').classList.remove('down'); themeBusy = false; }, 160));
  }), 400);
}
// 大きな帯の文字（スタート・ハンター放出）
let splashTimer = 0;
function splash(main, sub, danger) {
  const el = $('splash');
  $('splash-main').textContent = main; $('splash-sub').textContent = sub || '';
  el.classList.toggle('danger', !!danger);
  el.classList.add('hidden'); void el.offsetWidth; el.classList.remove('hidden');
  clearTimeout(splashTimer);
  splashTimer = setTimeout(() => el.classList.add('hidden'), 2100);
}
function hideSplash() { clearTimeout(splashTimer); $('splash').classList.add('hidden'); }
// 勝った時の紙ふぶき
const conf = { raf: 0, a: [] };
function startConfetti() {
  stopConfetti();
  const c = $('confetti'), g = c.getContext('2d'), k = Math.min(2, window.devicePixelRatio || 1);
  if (!g) return;
  c.width = Math.round(window.innerWidth * k); c.height = Math.round(window.innerHeight * k);
  const cols = isXmas() ? ['#d3222f', '#ffc53d', '#1f9d61', '#ffffff', '#5fc0ff'] : ['#1f9d67', '#ffb52e', '#ff6a3d', '#ffffff', '#4aa8e0'];
  conf.a = [];
  for (let i = 0; i < 170; i++) {
    const left = i % 2 === 0;
    conf.a.push({ x: left ? -0.02 : 1.02, y: 0.72 + Math.random() * 0.2, vx: (left ? 1 : -1) * (0.25 + Math.random() * 0.75), vy: -(0.75 + Math.random() * 0.85), s: 6 + Math.random() * 8, r: Math.random() * 6.3, vr: (Math.random() - 0.5) * 12, c: cols[i % cols.length], d: Math.random() * 0.5 });
  }
  let last = performance.now(), t = 0;
  const step = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    g.clearRect(0, 0, c.width, c.height);
    for (const p of conf.a) {
      if (t < p.d) continue;
      p.vy += 1.15 * dt; p.vx *= 1 - 1.1 * dt; if (p.vy > 0.34) p.vy = 0.34;
      p.x += (p.vx + Math.sin(t * 3 + p.r) * 0.03) * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      g.save(); g.translate(p.x * c.width, p.y * c.height); g.rotate(p.r); g.scale(1, Math.cos(p.r * 1.7)); g.fillStyle = p.c; g.fillRect(-p.s * k / 2, -p.s * k * 0.32, p.s * k, p.s * k * 0.64); g.restore();
    }
    if (t < 6) conf.raf = requestAnimationFrame(step); else g.clearRect(0, 0, c.width, c.height);
  };
  conf.raf = requestAnimationFrame(step);
}
function stopConfetti() {
  if (conf.raf) cancelAnimationFrame(conf.raf);
  conf.raf = 0;
  const c = $('confetti'), g = c && c.getContext('2d'); if (g) g.clearRect(0, 0, c.width, c.height);
}
// 操作方法のタブ
function helpTab(k) {
  for (const b of document.querySelectorAll('#help-tabs button')) { b.classList.toggle('on', b.dataset.tab === k); b.setAttribute('aria-selected', b.dataset.tab === k ? 'true' : 'false'); }
  for (const el of document.querySelectorAll('.tab-body > *')) el.classList.toggle('on', el.dataset.page === k);
}
function bindDecor() {
  for (const b of document.querySelectorAll('[data-theme-pick]')) b.addEventListener('click', () => pickTheme(b.dataset.themePick));
  for (const b of document.querySelectorAll('#help-tabs button')) b.addEventListener('click', () => { helpTab(b.dataset.tab); sfxClick(); });
  for (const el of document.querySelectorAll('.item-card')) el.querySelector('.ic').innerHTML = ITEM_ICON[el.dataset.k] || '';
  helpTab(isTouch ? 'touch' : 'pc');
  refreshThemeUI();
}
let toastTimer = 0;
function toast(msg, sec) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  toastTimer = sec || 2.2;
}

function bindInput() {
  window.addEventListener('keydown', (e) => {
    if (state !== 'play') { if (e.code === 'Escape' && state === 'pause') resumeGame(); return; }
    if (e.code === 'AltLeft' || e.code === 'AltRight') { e.preventDefault(); if (!e.repeat) toggleCursor(); return; }
    // Tab を押している間はアイテムのリングメニュー
    if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat) openRing(); return; }
    input.keys.add(e.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    // 探索モード：Space で飛ぶ（飛んでいる時は Space 2回で着地）
    if (e.code === 'Space' && !e.repeat && G.mode !== 'tag') {
      const now = e.timeStamp || performance.now();
      if (!player.fly) startFly();
      else if (now - (player.lastSpace || 0) < 380 && player.flyT > 0.3) stopFly();
      player.lastSpace = now;
    }
    if (e.code === 'KeyE' || e.code === 'Enter') doAction();
    if (e.code === 'KeyM') toggleMap();
    if (e.code === 'F4') { e.preventDefault(); cycleView(); }
    if (e.code === 'KeyC' && !e.repeat && !player.fly) setCrouch(!player.crouch);
    if (e.code === 'KeyP') pauseGame();
    if (e.code === 'Escape' && mapOpen) toggleMap(false);
    else if (e.code === 'Escape' && cursorFree) { clearCursorFree(); pauseGame(); }
    if (player.cab && ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].includes(e.code)) evSelect(parseInt(e.code.slice(-1), 10) - 1);
  });
  window.addEventListener('keyup', (e) => {
    input.keys.delete(e.code);
    if (e.key === 'Alt' && state === 'play') e.preventDefault();
    if (e.code === 'Tab') { e.preventDefault(); if (!isTouch) closeRing(); }
  });
  window.addEventListener('blur', () => { input.keys.clear(); if (!isTouch) closeRing(); });
  // マウス
  let dragging = false;
  canvas.addEventListener('mousedown', (e) => {
    if (state !== 'play' || isTouch) return;
    // リングを開いている間：左クリック＝スロット1・右クリック＝スロット2 にセット
    if (ring.open) {
      if (ring.sel && (e.button === 0 || e.button === 2)) assignSlot(ring.sel, e.button === 2 ? 1 : 0);
      e.preventDefault();
      return;
    }
    // 視点操作中：左クリック＝スロット1・右クリック＝スロット2 のアイテムを使う
    if (document.pointerLockElement === canvas && (e.button === 0 || e.button === 2) && G.mode === 'tag' && !G.hunter && !mapOpen) {
      useSlot(e.button === 2 ? 1 : 0);
      e.preventDefault();
      return;
    }
    if (cursorFree) clearCursorFree();   // 画面をクリックしたら視点操作に戻る
    if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
      try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (err) { /* 使えない環境 */ }
    }
    dragging = true;
    e.preventDefault();
  });
  window.addEventListener('mouseup', () => { dragging = false; });
  window.addEventListener('mousemove', (e) => {
    if (state !== 'play' || mapOpen) return;
    if (ring.open && !isTouch) { ringMove(e.movementX || 0, e.movementY || 0); return; }   // リング中は視点を動かさない
    if (document.pointerLockElement === canvas || dragging) {
      input.lookDX += (e.movementX || 0) * 0.0022;
      input.lookDY += (e.movementY || 0) * 0.0022;
    }
  });
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement !== canvas && state === 'play' && !mapOpen && !isTouch && !cursorFree && performance.now() - lastResume > 400) pauseGame();
  });
  // タッチ：左で移動・右で視点
  const joyZone = $('joy-zone'), lookZone = $('look-zone'), base = $('joy-base'), knob = $('joy-knob');
  let joyId = null, jx = 0, jy = 0;
  joyZone.addEventListener('pointerdown', (e) => {
    if (joyId !== null) return;
    joyId = e.pointerId; jx = e.clientX; jy = e.clientY;
    base.style.left = jx + 'px'; base.style.top = jy + 'px';
    base.classList.remove('hidden'); knob.style.transform = 'translate(0px,0px)';
    try { joyZone.setPointerCapture(e.pointerId); } catch (err) { /* 何もしない */ }
    e.preventDefault();
  });
  joyZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyId) return;
    let dx = e.clientX - jx, dy = e.clientY - jy;
    const l = Math.hypot(dx, dy), max = 52;
    if (l > max) { dx = (dx / l) * max; dy = (dy / l) * max; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    const dead = 0.12;
    let vx = dx / max, vy = -dy / max;
    const m = Math.hypot(vx, vy);
    if (m < dead) { vx = 0; vy = 0; } else { const s2 = (m - dead) / (1 - dead) / m; vx *= s2; vy *= s2; }
    input.joyX = vx; input.joyY = vy;
    e.preventDefault();
  });
  const joyEnd = (e) => {
    if (e.pointerId !== joyId) return;
    joyId = null; input.joyX = 0; input.joyY = 0;
    base.classList.add('hidden');
    if (input.touchDash) { input.touchDash = false; $('btn-dash').classList.remove('on'); }
  };
  joyZone.addEventListener('pointerup', joyEnd);
  joyZone.addEventListener('pointercancel', joyEnd);
  let lookId = null, lx = 0, ly = 0;
  lookZone.addEventListener('pointerdown', (e) => {
    if (lookId !== null) return;
    lookId = e.pointerId; lx = e.clientX; ly = e.clientY;
    try { lookZone.setPointerCapture(e.pointerId); } catch (err) { /* 何もしない */ }
    e.preventDefault();
  });
  lookZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId) return;
    input.lookDX += (e.clientX - lx) * 0.0048;
    input.lookDY += (e.clientY - ly) * 0.0048;
    lx = e.clientX; ly = e.clientY;
    e.preventDefault();
  });
  const lookEnd = (e) => { if (e.pointerId === lookId) lookId = null; };
  lookZone.addEventListener('pointerup', lookEnd);
  lookZone.addEventListener('pointercancel', lookEnd);
  $('btn-crouch').addEventListener('pointerdown', (e) => {
    setCrouch(!player.crouch);
    if (player.crouch && input.touchDash) { input.touchDash = false; $('btn-dash').classList.remove('on'); }
    e.preventDefault(); e.stopPropagation();
  });
  $('btn-dash').addEventListener('pointerdown', (e) => {
    if (player.crouch) setCrouch(false);
    input.touchDash = !input.touchDash;
    $('btn-dash').classList.toggle('on', input.touchDash);
    e.preventDefault(); e.stopPropagation();
  });
  window.addEventListener('touchstart', () => { if (!isTouch) setTouchUI(true); audioResume(); }, { passive: true });
  window.addEventListener('pointerdown', (e) => {
    audioResume();
    if (e.pointerType === 'mouse' && isTouch && state === 'play' && !(matchMedia('(pointer: coarse)').matches)) setTouchUI(false);
  });
  // ボタン
  $('btn-map').addEventListener('click', () => toggleMap());
  $('btn-view').addEventListener('click', () => { if (state === 'play') cycleView(); });
  $('btn-fly').addEventListener('pointerdown', (e) => {
    if (state === 'play') { if (player.fly) stopFly(); else startFly(); }
    e.preventDefault(); e.stopPropagation();
  });
  // アイテム：スロット（タップ／クリックで使う）・リングを開くボタン・リングの中
  for (let i = 0; i < 2; i++) $('slot-' + i).addEventListener('pointerdown', (e) => { if (state === 'play') useSlot(i); e.preventDefault(); e.stopPropagation(); });
  $('btn-ring').addEventListener('pointerdown', (e) => { if (state === 'play') toggleRing(); e.preventDefault(); e.stopPropagation(); });
  for (const el of document.querySelectorAll('#item-ring .ring-item')) {
    el.addEventListener('pointerdown', (e) => {
      if (state !== 'play') return;
      if (e.pointerType === 'mouse') assignSlot(el.dataset.k, e.button === 2 ? 1 : 0);
      else assignSlot(el.dataset.k, ring.target);
      e.preventDefault(); e.stopPropagation();
    });
  }
  for (const b of document.querySelectorAll('#ring-target button')) b.addEventListener('pointerdown', (e) => { ring.target = parseInt(b.dataset.s, 10) || 0; updateRingSel(); e.preventDefault(); e.stopPropagation(); });
  $('ring-close').addEventListener('pointerdown', (e) => { closeRing(); e.preventDefault(); e.stopPropagation(); });
  $('minimap-wrap').addEventListener('click', () => toggleMap(true));
  $('btn-pause').addEventListener('click', () => pauseGame());
  $('map-close').addEventListener('click', () => toggleMap(false));
  for (const b of document.querySelectorAll('#map-tabs button')) b.addEventListener('click', () => { mapFloor = parseInt(b.dataset.f, 10); drawBigMap(); });
  $('act-btn').addEventListener('click', () => doAction());
  for (const b of document.querySelectorAll('#ev-panel button')) b.addEventListener('click', () => evSelect(parseInt(b.dataset.f, 10)));
  $('btn-start').addEventListener('click', () => startGame('tag'));
  $('btn-hunter').addEventListener('click', () => startGame('hunter'));
  $('btn-explore').addEventListener('click', () => startGame('explore'));
  $('btn-rules').addEventListener('click', () => { showScreen('rules'); refreshRulesUI(); });
  $('res-retry').addEventListener('click', () => { if (state === 'over') { state = 'title'; startGame(G.startMode || G.mode); } });
  $('res-totitle').addEventListener('click', () => backToTitle());
  $('pause-retry').addEventListener('click', () => { if (state === 'pause') { state = 'title'; startGame(G.startMode || G.mode); } });
  $('btn-help').addEventListener('click', () => { helpFrom = 'title'; helpTab(isTouch ? 'touch' : 'pc'); showScreen('help'); });
  $('btn-settings').addEventListener('click', () => { settingsFrom = 'title'; openSettings(); });
  $('settings-back').addEventListener('click', () => showScreen(settingsFrom));
  $('help-back').addEventListener('click', () => showScreen(helpFrom));
  $('pause-resume').addEventListener('click', () => resumeGame());
  $('pause-settings').addEventListener('click', () => { settingsFrom = 'pause'; openSettings(); });
  $('pause-help').addEventListener('click', () => { helpFrom = 'pause'; helpTab(isTouch ? 'touch' : 'pc'); showScreen('help'); });
  $('pause-title').addEventListener('click', () => backToTitle());
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 250));
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') pauseGame(); });
}
let settingsFrom = 'title', helpFrom = 'title';
let lastResume = 0;

// ---- 設定画面 ----
function openSettings() {
  showScreen('settings');
  refreshSettingsUI();
}
function refreshSettingsUI() {
  for (const b of $('set-quality').querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === settings.quality);
  for (const b of $('set-invert').querySelectorAll('button')) b.classList.toggle('on', (b.dataset.v === '1') === settings.invertY);
  for (const b of $('set-fps').querySelectorAll('button')) b.classList.toggle('on', (b.dataset.v === '1') === settings.showFps);
  $('set-sens').value = settings.sens; $('set-sens-v').textContent = settings.sens.toFixed(1);
  $('set-vol').value = settings.vol; $('set-vol-v').textContent = Math.round(settings.vol * 100);
  $('quality-note').textContent = { low: '低：軽さ優先。遠くはぼやけ、人も少なめ。古いスマホ向け。', mid: '中：見た目と軽さのバランス。床のツヤあり。', high: '高：遠くまでくっきり、人も多め。新しいPC・スマホ向け。' }[settings.quality];
}
function bindSettings() {
  for (const b of $('set-quality').querySelectorAll('button')) b.addEventListener('click', () => { settings.quality = b.dataset.v; saveSettings(); applyQuality(); refreshSettingsUI(); });
  for (const b of $('set-invert').querySelectorAll('button')) b.addEventListener('click', () => { settings.invertY = b.dataset.v === '1'; saveSettings(); refreshSettingsUI(); });
  for (const b of $('set-fps').querySelectorAll('button')) b.addEventListener('click', () => { settings.showFps = b.dataset.v === '1'; saveSettings(); refreshSettingsUI(); $('fps').classList.toggle('hidden', !settings.showFps); });
  $('set-sens').addEventListener('input', (e) => { settings.sens = parseFloat(e.target.value) || 1; $('set-sens-v').textContent = settings.sens.toFixed(1); saveSettings(); });
  $('set-vol').addEventListener('input', (e) => { settings.vol = parseFloat(e.target.value); if (!isFinite(settings.vol)) settings.vol = 0.7; $('set-vol-v').textContent = Math.round(settings.vol * 100); setVolume(settings.vol); saveSettings(); });
}
let floorMeshes = [];
function applyQuality() {
  const q = Q();
  if (!renderer) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.prMax) * q.prScale);
  camera.far = q.far; camera.updateProjectionMatrix();
  scene.fog.near = q.fogNear; scene.fog.far = q.far - 8;
  applyAnisotropy(Math.min(q.aniso, renderer.capabilities.getMaxAnisotropy()));
  onResize();
  if (MAT.tile) { buildComposer(); setupReflection(); }
  themeQuality();
}
function onResize() {
  if (!renderer) return;
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 0.8 ? 80 : 72;
  camera.updateProjectionMatrix();
  resizeRender();
  const showRot = isTouch && state === 'play' && h > w;
  $('rotate-hint').classList.toggle('hidden', !showRot);
  clearTimeout(onResize.t);
  if (showRot) onResize.t = setTimeout(() => $('rotate-hint').classList.add('hidden'), 5000);
}

// ---- アクション（エレベーター） ----
function nearCallEV() {
  if (player.cab || player.ride) return null;
  for (const ev of evs) {
    const [dx, dz] = ev.r.dir;
    const ox = ev.site.cx + dx * (EV_HALF + 0.9), oz = ev.site.cz + dz * (EV_HALF + 0.9);
    if (Math.hypot(player.x - ox, player.z - oz) < 2.3) return ev;
  }
  return null;
}
function doAction() {
  const ev = nearCallEV();
  if (!ev) return;
  if (ev.atF === player.f && (ev.state === 'open' || ev.state === 'opening')) { toast('どうぞ、乗れます', 1.4); return; }
  evCall(ev, player.f);
  sfxClick();
  toast('エレベーターを呼びました', 1.6);
}
function evSelect(f) {
  const ev = player.cab;
  if (!ev || f < 0 || f > 2) return;
  sfxClick();
  if (ev.service > 0) { toast('点検中です。しばらく動きません', 1.6); return; }
  if (ev.atF === f && ev.state !== 'moving') { evCall(ev, f); return; }
  evCall(ev, f);
  if (ev.state === 'open') ev.timer = Math.min(ev.timer, 0.5);
  toast(`${FLOOR_NAMES[f]}へまいります`, 1.6);
}

// ---------------------------------------------------------
// 19. HUD・ミニマップ・全体マップ
// ---------------------------------------------------------
const mapImgs = [];
let mapFloor = 0;
function zoneColor(z) {
  if (z >= 100) { const u = units[z - 100]; if (!u) return [220, 221, 226]; return u.type === 'anchor' ? [201, 195, 242] : u.major ? [143, 217, 193] : [220, 221, 226]; }
  if (z === Z_WC) return [246, 196, 106];
  if (z === Z_PLANT) return [120, 170, 100];
  if (z >= 1) return [247, 241, 230];
  return null;
}
function buildMapImages() {
  const W = Math.floor(GW / 2), H = Math.floor(GH / 2);
  for (let f = 0; f < FLOORS; f++) {
    const c = makeCanvas(W, H), g = c.getContext('2d');
    const img = g.createImageData(W, H), d = img.data;
    for (let k = 0; k < H; k++) for (let i = 0; i < W; i++) {
      const id = (k * 2 + 1) * GW + (i * 2 + 1);
      const code = GRID[f][id], z = ZONE[f][id];
      let col;
      if (code === C_VOID) col = [159, 203, 227];
      else if (code === C_ESC || code === C_EV) col = [239, 138, 93];
      else if (code === C_WALK) col = zoneColor(z) || [247, 241, 230];
      else { const zc = zoneColor(z); col = zc ? [zc[0] * 0.62, zc[1] * 0.62, zc[2] * 0.62] : null; }
      const p = (k * W + i) * 4;
      if (col) { d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2]; d[p + 3] = 255; }
      else { d[p] = 28; d[p + 1] = 37; d[p + 2] = 51; d[p + 3] = 255; }
    }
    g.putImageData(img, 0, 0);
    mapImgs.push(c);
  }
}
const mm = { ctx: null, timer: 0 };
function drawMinimap() {
  const c = $('minimap'), g = mm.ctx || (mm.ctx = c.getContext('2d'));
  const S = c.width, scale = 3.2;
  const img = mapImgs[player.ride ? player.ride.from : player.f];
  g.fillStyle = '#1c2533'; g.fillRect(0, 0, S, S);
  const mx = (player.x - GX0) / 0.5, mz = (player.z - GZ0) / 0.5;
  const view = 160;   // 画像のピクセル数（=80m四方）
  g.imageSmoothingEnabled = true;
  drawClipped(g, img, mx - view / 2, mz - view / 2, view, view, S / view);
  void scale;
  // ハンターボックス（待機中だけ）
  if ((player.ride ? player.ride.from : player.f) === HBOX.f) {
    const k = (S / view) / 0.5;
    drawHboxOnMap(g, (x, z) => [S / 2 + (x - player.x) * k, S / 2 + (z - player.z) * k], HBOX.r * k);
  }
  if ((player.ride ? player.ride.from : player.f) === JAIL.f) {
    const k = (S / view) / 0.5;
    drawJailMap(g, (x, z) => [S / 2 + (x - player.x) * k, S / 2 + (z - player.z) * k], (JAIL.r + 1) * k);
  }
  {
    // 落ちているアイテム
    const k = (S / view) / 0.5, mf = player.ride ? player.ride.from : player.f;
    drawItemsOnMap(g, (x, z) => [S / 2 + (x - player.x) * k, S / 2 + (z - player.z) * k], mf, 4.5, S);
  }
  if (G.reveal && (G.reveal.multi || (player.ride ? player.ride.from : player.f) === G.reveal.f)) {
    const k = (S / view) / 0.5;
    drawRevealMap(g, (x, z) => [S / 2 + (x - player.x) * k, S / 2 + (z - player.z) * k], REVEAL_R * k, player.ride ? player.ride.from : player.f);
  }
  // 自分
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  const ang = Math.atan2(fz, fx);
  g.save();
  g.translate(S / 2, S / 2); g.rotate(ang);
  g.fillStyle = 'rgba(226,87,43,0.25)';
  g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 46, -0.55, 0.55); g.closePath(); g.fill();
  g.fillStyle = '#e2572b'; g.strokeStyle = '#fff'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(14, 0); g.lineTo(-9, -9); g.lineTo(-5, 0); g.lineTo(-9, 9); g.closePath(); g.fill(); g.stroke();
  g.restore();
}
// 画像の外を読まないように切り取って描く（Safari対策）
function drawClipped(g, img, sx, sy, sw, sh, k) {
  let x0 = Math.max(0, sx), y0 = Math.max(0, sy);
  const x1 = Math.min(img.width, sx + sw), y1 = Math.min(img.height, sy + sh);
  if (x1 <= x0 || y1 <= y0) return;
  g.drawImage(img, x0, y0, x1 - x0, y1 - y0, (x0 - sx) * k, (y0 - sy) * k, (x1 - x0) * k, (y1 - y0) * k);
}
function drawBigMap() {
  const c = $('bigmap'), body = $('map-body');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = body.clientWidth, h = body.clientHeight;
  c.width = Math.max(1, Math.floor(w * dpr)); c.height = Math.max(1, Math.floor(h * dpr));
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#1c2533'; g.fillRect(0, 0, w, h);
  for (const b of document.querySelectorAll('#map-tabs button')) b.classList.toggle('on', parseInt(b.dataset.f, 10) === mapFloor);
  // 表示範囲（建物のある所）。縦長の画面では90度回して大きく見せる
  const x0 = -6, x1 = 478, z0 = -16, z1 = 116;
  const rot = h > w * 1.15;
  const sc = rot ? Math.min((w - 20) / (z1 - z0), (h - 20) / (x1 - x0)) : Math.min((w - 20) / (x1 - x0), (h - 20) / (z1 - z0));
  const ox = rot ? (w - (z1 - z0) * sc) / 2 : (w - (x1 - x0) * sc) / 2;
  const oz = rot ? (h - (x1 - x0) * sc) / 2 : (h - (z1 - z0) * sc) / 2;
  const P = rot ? (x, z) => [ox + (z1 - z) * sc, oz + (x - x0) * sc] : (x, z) => [ox + (x - x0) * sc, oz + (z - z0) * sc];
  g.imageSmoothingEnabled = true;
  const img = mapImgs[mapFloor];
  const ix = (x0 - GX0) / 0.5, iz = (z0 - GZ0) / 0.5;
  g.save();
  if (rot) { g.translate(ox + (z1 - z0) * sc, oz); g.rotate(Math.PI / 2); g.drawImage(img, ix, iz, (x1 - x0) / 0.5, (z1 - z0) / 0.5, 0, 0, (x1 - x0) * sc, (z1 - z0) * sc); }
  else g.drawImage(img, ix, iz, (x1 - x0) / 0.5, (z1 - z0) / 0.5, ox, oz, (x1 - x0) * sc, (z1 - z0) * sc);
  g.restore();
  // 方角（北）
  g.save();
  g.translate(w - 28, 28);
  if (rot) g.rotate(Math.PI / 2);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath(); g.moveTo(0, -16); g.lineTo(7, 4); g.lineTo(0, 0); g.lineTo(-7, 4); g.closePath(); g.fill();
  g.restore();
  g.fillStyle = '#fff'; g.font = `900 12px ${JP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('北', rot ? w - 8 : w - 28, rot ? 28 : 52);
  // 名前
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const label = (txt, x, z, size, col, bg) => {
    const [px, pz] = P(x, z);
    g.font = `800 ${size}px ${JP_FONT}`;
    const tw = g.measureText(txt).width;
    if (bg) { g.fillStyle = bg; g.beginPath(); g.rect(px - tw / 2 - 5, pz - size * 0.7, tw + 10, size * 1.4); g.fill(); }
    g.fillStyle = col; g.fillText(txt, px, pz);
  };
  const fs = clamp(sc * 5.2, 9, 16);
  for (const u of units) if (u.type === 'anchor' && u.f === mapFloor) label(u.name, (u.x0 + u.x1) / 2, (u.z0 + u.z1) / 2, fs, '#2a2350', 'rgba(255,255,255,0.75)');
  if (sc > 2.2) for (const u of units) if (u.type === 'shop' && u.major && u.f === mapFloor) label(u.name, (u.x0 + u.x1) / 2, (u.zf + u.zb) / 2, clamp(sc * 3.4, 8, 12), '#0f4f3c');
  label('センターコート', PLAZA.cx, PLAZA.cz - 27, fs * 0.8, '#7a4a12');
  label('北モール', 255, 26, fs * 0.75, '#8a5a1a');
  label('南モール', 320, 82, fs * 0.75, '#8a5a1a');
  label('ウエストコート', 98, 58, fs * 0.7, '#8a5a1a');
  label('イースト', 392, 54, fs * 0.7, '#8a5a1a');
  for (const w of wcs) if (w.f === mapFloor) { const [px, pz] = P((w.x0 + w.x1) / 2, (w.zf + w.zb) / 2); g.fillStyle = '#7a4a00'; g.font = `900 ${clamp(sc * 4, 9, 13)}px ${JP_FONT}`; g.fillText('WC', px, pz); }
  // ハンターボックス（待機中だけ）
  if (mapFloor === HBOX.f) drawHboxOnMap(g, P, Math.max(8, HBOX.r * sc));
  if (mapFloor === JAIL.f) drawJailMap(g, P, Math.max(9, (JAIL.r + 1) * sc));
  drawItemsOnMap(g, P, mapFloor, clamp(sc * 1.4, 3.5, 6));
  if (G.reveal && (G.reveal.multi || mapFloor === G.reveal.f)) drawRevealMap(g, P, Math.max(8, REVEAL_R * sc), mapFloor);
  // 自分
  const pf = player.ride ? player.ride.from : player.f;
  if (pf === mapFloor && state !== 'title') {
    const [px, pz] = P(player.x, player.z);
    const ang = Math.atan2(-Math.cos(player.yaw), -Math.sin(player.yaw)) + (rot ? Math.PI / 2 : 0);
    g.save(); g.translate(px, pz); g.rotate(ang);
    g.fillStyle = '#e2572b'; g.strokeStyle = '#fff'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(12, 0); g.lineTo(-8, -8); g.lineTo(-4, 0); g.lineTo(-8, 8); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
}
function toggleMap(force) {
  const open = force === undefined ? !mapOpen : force;
  if (state !== 'play') return;
  mapOpen = open;
  $('map-overlay').classList.toggle('hidden', !open);
  if (open) {
    closeRing();
    mapFloor = player.ride ? player.ride.from : player.f;
    input.keys.clear(); input.joyX = 0; input.joyY = 0;
    if (document.pointerLockElement) document.exitPointerLock();
    requestAnimationFrame(drawBigMap);
  } else {
    lastResume = performance.now();
  }
}
let locLast = '';
function updateHud(dt) {
  const pf = player.ride ? player.ride.from : player.f;
  let fl = FLOOR_NAMES[pf];
  if (player.ride) fl = (player.ride.q < 0 ? '↑' : '↓') + FLOOR_NAMES[player.ride.q < 0 ? player.ride.from + 1 : player.ride.from];
  if (player.cab && player.cab.state === 'moving') fl = (player.cab.targetF > pf ? '↑' : '↓') + FLOOR_NAMES[player.cab.targetF];
  $('floor-badge').textContent = fl;
  let loc = 'エスカレーター';
  if (!player.ride) {
    if (player.cab) loc = 'エレベーター';
    else {
      const z = cellZone(player.f, player.x, player.z);
      if (z >= 100) { const u = units[z - 100]; loc = u.type === 'anchor' ? `${u.name}（${u.subName}）` : (u.label ? `${u.name}（${u.label}）` : u.name); }
      else loc = ZONE_NAMES[z] || 'モール';
    }
  }
  if (loc !== locLast) { $('loc-name').textContent = loc; locLast = loc; }
  mm.timer -= dt;
  if (mm.timer <= 0) { mm.timer = 0.05; drawMinimap(); }
  // エレベーター
  const near = nearCallEV();
  const act = $('act-btn');
  if (near && !(near.atF === player.f && near.door > 0.5)) { act.textContent = isTouch ? 'エレベーターを呼ぶ' : 'E：エレベーターを呼ぶ'; act.classList.remove('hidden'); }
  else act.classList.add('hidden');
  const panel = $('ev-panel');
  if (player.cab) {
    panel.classList.remove('hidden');
    panel.classList.toggle('pc', !isTouch);
    panel.classList.toggle('service', player.cab.service > 0);
    const ev = player.cab;
    const cur = ev.state === 'moving' ? (ev.y < (LEVEL[0] + LEVEL[1]) / 2 ? 0 : ev.y < (LEVEL[1] + LEVEL[2]) / 2 ? 1 : 2) : ev.atF;
    $('ev-now').textContent = FLOOR_NAMES[cur] + (ev.state === 'moving' ? (ev.targetF > cur || ev.y < LEVEL[ev.targetF] ? ' ▲' : ' ▼') : '');
    for (const b of panel.querySelectorAll('button')) { const f = parseInt(b.dataset.f, 10); b.classList.toggle('lit', ev.queue.includes(f) || (ev.state === 'moving' && ev.targetF === f)); }
  } else panel.classList.add('hidden');
  if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) $('toast').classList.remove('show'); }
}

// ---------------------------------------------------------
// 20. 音（最初のタップのあとに鳴らし始める）
// ---------------------------------------------------------
const AU = { ctx: null, master: null, noise: null, musicT: 0, chimeT: 45, chord: 0, amb: null };
function audioInit() {
  if (AU.ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try {
    const ctx = new AC();
    AU.ctx = ctx;
    AU.master = ctx.createGain(); AU.master.gain.value = settings.vol * 0.9;
    const comp = ctx.createDynamicsCompressor();
    AU.master.connect(comp); comp.connect(ctx.destination);
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2 + w * 0.15; }
    AU.noise = buf;
    // 館内のざわざわ
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 0.6;
    const g = ctx.createGain(); g.gain.value = 0.09;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
    const lg = ctx.createGain(); lg.gain.value = 0.035;
    lfo.connect(lg); lg.connect(g.gain);
    src.connect(bp); bp.connect(g); g.connect(AU.master);
    src.start(); lfo.start();
    AU.amb = g;
  } catch (e) { AU.ctx = null; }
}
function audioResume() { if (AU.ctx && AU.ctx.state === 'suspended') AU.ctx.resume().catch(() => {}); }
function setVolume(v) { if (AU.master) AU.master.gain.value = v * 0.9; }
function tone(freq, t0, dur, type, vol, attack) {
  const ctx = AU.ctx;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type || 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + (attack || 0.02));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(AU.master);
  o.start(t0); o.stop(t0 + dur + 0.05);
}
function sfxStep(dash) {
  if (!AU.ctx || AU.ctx.state !== 'running') return;
  const ctx = AU.ctx, t = ctx.currentTime;
  const s = ctx.createBufferSource(); s.buffer = AU.noise;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = (dash ? 1500 : 1000) + Math.random() * 300;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(dash ? 0.32 : 0.22, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  s.connect(lp); lp.connect(g); g.connect(AU.master);
  s.start(t, Math.random() * 1.5); s.stop(t + 0.12);
}
function sfxClick() { if (AU.ctx && AU.ctx.state === 'running') tone(1320, AU.ctx.currentTime, 0.08, 'square', 0.05); }
function sfxDing() { if (AU.ctx && AU.ctx.state === 'running') { const t = AU.ctx.currentTime; tone(1046, t, 1.2, 'sine', 0.16); tone(2093, t, 0.6, 'sine', 0.04); } }
function sfxChime() {
  if (!AU.ctx || AU.ctx.state !== 'running') return;
  const t = AU.ctx.currentTime;
  [698.5, 880, 1046.5, 1396.9].forEach((f, i) => { tone(f, t + i * 0.42, 1.6, 'sine', 0.12, 0.01); tone(f * 2, t + i * 0.42, 0.8, 'sine', 0.025, 0.01); });
}
const CHORDS = [[261.6, 329.6, 392.0, 493.9], [220.0, 261.6, 329.6, 392.0], [174.6, 220.0, 261.6, 329.6], [196.0, 246.9, 293.7, 349.2]];
// 追跡の曲（150BPMの8分音符ごと：ベース・キック・ハイハット）
// クリスマスの曲（どれも作曲者がわからない昔の歌か、著作権の切れた曲）。[音の高さ（ドの4＝60）, 長さ（拍）]。0は休み
const XMAS_SONGS = [
  // ジングルベル
  { bpm: 104, bar: 4, bass: [48, 48, 48, 48, 53, 48, 50, 43, 48, 48, 48, 48, 53, 48, 43, 48], n: [[64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2], [64, 1], [67, 1], [60, 1.5], [62, 0.5], [64, 4], [65, 1], [65, 1], [65, 1.5], [65, 0.5], [65, 1], [64, 1], [64, 1], [64, 0.5], [64, 0.5], [64, 1], [62, 1], [62, 1], [64, 1], [62, 2], [67, 2], [64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2], [64, 1], [67, 1], [60, 1.5], [62, 0.5], [64, 4], [65, 1], [65, 1], [65, 1.5], [65, 0.5], [65, 1], [64, 1], [64, 1], [64, 0.5], [64, 0.5], [67, 1], [67, 1], [65, 1], [62, 1], [60, 4]] },
  // きよしこの夜
  { bpm: 82, bar: 3, bass: [48, 48, 48, 48, 43, 43, 48, 48, 53, 53, 48, 48, 53, 53, 48, 48, 43, 43, 48, 48, 48, 43, 48, 48], n: [[67, 1.5], [69, 0.5], [67, 1], [64, 3], [67, 1.5], [69, 0.5], [67, 1], [64, 3], [74, 2], [74, 1], [71, 3], [72, 2], [72, 1], [67, 3], [69, 2], [69, 1], [72, 1.5], [71, 0.5], [69, 1], [67, 1.5], [69, 0.5], [67, 1], [64, 3], [69, 2], [69, 1], [72, 1.5], [71, 0.5], [69, 1], [67, 1.5], [69, 0.5], [67, 1], [64, 3], [74, 2], [74, 1], [77, 1.5], [74, 0.5], [71, 1], [72, 3], [76, 3], [72, 1], [67, 1], [64, 1], [67, 1.5], [65, 0.5], [62, 1], [60, 6]] },
  // ひいらぎかざろう
  { bpm: 112, bar: 4, bass: [48, 48, 43, 48, 48, 48, 43, 48, 43, 48, 50, 43, 48, 48, 53, 48], n: [[67, 1.5], [65, 0.5], [64, 1], [62, 1], [60, 1], [62, 1], [64, 1], [60, 1], [62, 0.5], [64, 0.5], [65, 0.5], [62, 0.5], [64, 1.5], [62, 0.5], [60, 1], [59, 1], [60, 2], [67, 1.5], [65, 0.5], [64, 1], [62, 1], [60, 1], [62, 1], [64, 1], [60, 1], [62, 0.5], [64, 0.5], [65, 0.5], [62, 0.5], [64, 1.5], [62, 0.5], [60, 1], [59, 1], [60, 2], [62, 1.5], [64, 0.5], [65, 1], [62, 1], [64, 1.5], [65, 0.5], [67, 1], [62, 1], [64, 0.5], [66, 0.5], [67, 1], [69, 0.5], [71, 0.5], [72, 1], [71, 1], [69, 1], [67, 2], [67, 1.5], [65, 0.5], [64, 1], [62, 1], [60, 1], [62, 1], [64, 1], [60, 1], [69, 0.5], [69, 0.5], [69, 0.5], [69, 0.5], [67, 1.5], [65, 0.5], [64, 1], [62, 1], [60, 2]] },
];
const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
// オルゴールみたいな音（高い音をうすく重ねる）
function bell(m, t, dur, vol) { const f = midi(m); tone(f, t, dur * 1.6 + 0.5, 'sine', vol, 0.004); tone(f * 2, t, dur + 0.3, 'sine', vol * 0.35, 0.003); tone(f * 4.07, t, 0.18, 'sine', vol * 0.16, 0.002); }
// すず（シャンシャン）
function sleighBell(t, vol) {
  const ctx = AU.ctx, s = ctx.createBufferSource(); s.buffer = AU.noise;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6800;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
  s.connect(hp); hp.connect(g); g.connect(AU.master); s.start(t, Math.random()); s.stop(t + 0.16);
  tone(5270, t, 0.09, 'sine', vol * 0.09, 0.002); tone(6420, t, 0.08, 'sine', vol * 0.07, 0.002);
}
// 1秒先までの音を先に予約しておく（重い場面でもリズムがくずれない）
function xmasMusic() {
  const now = AU.ctx.currentTime, x = AU.xm || (AU.xm = { song: 0, i: 0, beat: 0, sb: 0, t: now + 0.4 });
  if (x.t < now - 1.5) { x.t = now + 0.3; x.i = 0; x.beat = 0; x.sb = 0; }
  while (x.t < now + 1) {
    const S = XMAS_SONGS[x.song], bt = 60 / S.bpm;
    if (x.i >= S.n.length) { x.song = (x.song + 1) % XMAS_SONGS.length; x.i = 0; x.beat = 0; x.sb = 0; x.t += 3.2; continue; }
    const [m, d] = S.n[x.i++];
    if (m) { bell(m + 12, x.t, d * bt, 0.03); bell(m, x.t, d * bt, 0.014); }
    // この音の長さの中に入る、すずと低い音
    while (x.sb < x.beat + d - 1e-6) {
      const at = x.t + (x.sb - x.beat) * bt, b = S.bass[Math.floor(x.sb / S.bar) % S.bass.length], k = x.sb % S.bar;
      if (at > now) { sleighBell(at, k === 0 ? 0.045 : 0.026); if (k === 0) tone(midi(b), at, bt * S.bar * 0.95, 'triangle', 0.03, 0.02); else tone(midi(b + (k % 2 ? 16 : 19)), at, bt * 0.9, 'sine', 0.011, 0.02); }
      x.sb++;
    }
    x.beat += d; x.t += d * bt;
  }
}
const CHASE_BASS = [55, 55, 65.4, 55, 55, 49, 58.3, 61.7];
function chaseBeat(k) {
  const ctx = AU.ctx, t = ctx.currentTime + 0.02, b = AU.beat = ((AU.beat || 0) + 1) % 32;
  const n = CHASE_BASS[Math.floor(b / 4) % 8];
  tone(n * (b % 2 ? 2 : 1), t, 0.18, 'sawtooth', 0.035 * k, 0.004);
  tone(n * 2, t, 0.16, 'square', 0.012 * k, 0.004);
  if (b % 4 === 0) {
    // キック
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22 * k, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g); g.connect(AU.master); o.start(t); o.stop(t + 0.25);
  }
  if (b % 2 === 1 || b % 8 === 6) {
    // ハイハット
    const s = ctx.createBufferSource(); s.buffer = AU.noise;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05 * k, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    s.connect(hp); hp.connect(g); g.connect(AU.master); s.start(t, Math.random()); s.stop(t + 0.06);
  }
  if (b % 16 === 12) tone(880, t, 0.35, 'triangle', 0.02 * k, 0.01);
}
function updateAudio(dt) {
  if (!AU.ctx || AU.ctx.state !== 'running') return;
  // 追われている時は追跡の曲に切りかえる（ゆっくり入れかわる）
  const chase = G.mode === 'tag' && G.phase === 'run' && state === 'play' && G.chasing;
  AU.chaseK = (AU.chaseK || 0) + ((chase ? 1 : 0) - (AU.chaseK || 0)) * Math.min(1, dt * (chase ? 2.5 : 0.6));
  if (AU.amb) AU.amb.gain.value = 0.09 * (1 - AU.chaseK * 0.6);
  if (AU.chaseK > 0.04) {
    AU.beatT = (AU.beatT || 0) - dt;
    while (AU.beatT <= 0) { AU.beatT += 0.2; chaseBeat(AU.chaseK); }
  } else AU.beat = 0;
  // 放出までのカウント中は、時計の音がきざむ
  if (G.mode === 'tag' && G.phase === 'count' && state === 'play') {
    AU.tickT = (AU.tickT || 0) - dt;
    if (AU.tickT <= 0) { AU.tickT = 1; const t = AU.ctx.currentTime; tone(G.count <= 10 ? 1500 : 1200, t, 0.05, 'square', G.count <= 10 ? 0.035 : 0.02, 0.002); tone(55, t, 0.5, 'sine', 0.05, 0.01); }
  }
  AU.musicT -= dt;
  if (AU.musicT <= 0 && AU.chaseK > 0.5) AU.musicT = 0.5;   // 追跡中はおだやかな曲を止める
  if (isXmas()) { if (AU.chaseK <= 0.5) xmasMusic(); if (AU.musicT <= 0) AU.musicT = 0.5; }
  if (AU.musicT <= 0) {
    AU.musicT = 3.2;
    const ch = CHORDS[AU.chord++ % CHORDS.length], t = AU.ctx.currentTime + 0.05;
    ch.forEach((f) => tone(f / 2, t, 3.4, 'sine', 0.018, 0.6));
    tone(ch[0] / 4, t, 3.0, 'triangle', 0.022, 0.3);
    for (let i = 0; i < 4; i++) tone(ch[(i * 2 + AU.chord) % 4] * 2, t + i * 0.8 + 0.4, 0.9, 'triangle', 0.016, 0.02);
  }
  AU.chimeT -= dt;
  if (AU.chimeT <= 0) { AU.chimeT = 90 + Math.random() * 60; sfxChime(); }
}

// ---------------------------------------------------------
// 21. 画面の流れ
// ---------------------------------------------------------
let pcHintTimer = 0;
// 鬼になって遊ぶ時のスタート地点（ハンターボックスの中）
function hunterStartSpot() {
  for (const rr of [6.6, 8.2, 9.2, 5.8]) for (let k = 0; k < 36; k++) {
    const an = (k / 36) * Math.PI * 2 + 0.3;
    const x = HBOX.cx + Math.cos(an) * rr, z = HBOX.cz + Math.sin(an) * rr;
    if (spotOk(HBOX.f, x, z) && !blockedAt(HBOX.f, x, z, CONFIG.playerRadius + 0.1)) return { f: HBOX.f, x, z, yaw: Math.atan2(-(x - HBOX.cx), -(z - HBOX.cz)) };
  }
  const [x, z] = findFree(HBOX.f, HBOX.cx + 8, HBOX.cz);
  return { f: HBOX.f, x, z, yaw: 0 };
}
function refreshTitleRecord() {
  $('start-sub').textContent = `ハンター${rules.oniCount}体から、${rules.timeMin}分逃げきれ！`;
  const parts = [];
  if (record.plays > 0) parts.push(`これまでの成績：${record.wins}勝 / ${record.plays}回　最長 ${fmtTime(record.best)}`);
  if (record.hPlays > 0) parts.push(`鬼：${record.hWins}勝 / ${record.hPlays}回`);
  $('title-record').textContent = parts.join('　');
}
function startGame(mode) {
  if (state !== 'title') return;
  // 'hunter'＝鬼になって遊ぶ（中身は鬼ごっこと同じ流れで、プレイヤーが鬼側）
  const hunter = mode === 'hunter';
  mode = mode === 'explore' ? 'explore' : 'tag';
  G.hunter = hunter && mode === 'tag';
  G.startMode = G.hunter ? 'hunter' : mode;
  audioInit(); audioResume();
  state = 'play';
  showScreen(null);
  $('hud').classList.remove('hidden');
  setTouchUI(isTouch);
  player.f = 0; player.ride = null; player.cab = null; player.vx = 0; player.vz = 0;
  player.fly = false; player.falling = false; clearCursorFree();
  setCrouch(false); player.eye = CONFIG.eyeHeight;
  G.hbox = false;
  if (mode === 'tag' && G.hunter) {
    // 鬼になって遊ぶ：ハンターボックスの中から、外を向いてスタート
    const sp = hunterStartSpot();
    player.f = sp.f; player.x = sp.x; player.z = sp.z; player.y = LEVEL[sp.f];
    player.yaw = sp.yaw; player.pitch = -0.04;
  } else if (mode === 'tag') {
    // 鬼ごっこ：ハンターボックス（1Fセンターコート）から遠い所。階もランダム
    const sp = tagStartSpot();
    const [sx, sz] = findFree(sp.f, sp.x, sp.z);
    player.f = sp.f; player.x = sx; player.z = sz; player.y = LEVEL[sp.f];
    player.yaw = Math.random() * Math.PI * 2; player.pitch = -0.04;
  } else {
    const [sx, sz] = findFree(0, 190, 35);
    player.x = sx; player.z = sz; player.y = 0; player.yaw = Math.PI; player.pitch = -0.04;
  }
  input.keys.clear(); input.joyX = 0; input.joyY = 0;
  if (input.touchDash) { input.touchDash = false; $('btn-dash').classList.remove('on'); }
  updateInteriors(0, true);
  crowdScatter(player.x, player.z, player.f);
  // 鬼ごっこの準備（探索モードなら鬼も逃げCPUも出さない）
  gameSetup(mode);
  const tag = mode === 'tag';
  for (const id of ['game-info', 'stamina']) $(id).classList.toggle('hidden', !tag);
  $('coin-count').classList.toggle('hidden', !!G.hunter);
  $('hud').classList.toggle('hunter', !!G.hunter);
  if (G.meshes && G.meshes.mePaint) G.meshes.mePaint(!!G.hunter);
  closeRing(true); showRescueBar(-1);
  updateItemHud();
  $('btn-fly').classList.toggle('hidden', tag); $('btn-fly').classList.remove('on');
  $('danger').style.opacity = '0';
  $('oni-dir').classList.add('hidden');
  $('countdown').classList.toggle('hidden', !tag);
  lastResume = performance.now();
  pcHintTimer = 9;
  $('pc-hint').classList.remove('fade');
  hideBroadcast();
  resetScreenFx();
  $('countdown').dataset.k = '';
  if (G.hunter) splash('鬼になって追いかけろ！', `${fmtTime(G.timeTotal)}以内に、${G.runners.length}人を全員つかまえよう`, true);
  else if (tag) splash('鬼ごっこスタート！', `ハンター${rules.oniCount}体から、${fmtTime(G.timeTotal)} 逃げ切ろう`);
  else splash('モール探索', '鬼は出ないので、のんびりどうぞ');
  if (G.hunter) {
    broadcast(`${G.countTotal}秒後に放出。逃げCPU${G.runners.length}人を全員、牢屋に入れよう（ハンター${G.oni.length}体もいっしょ）`, 5);
  } else {
    if (!tag) toast('センターコート（1F）からスタート', 2.6);
    if (tag) broadcast(`ハンターは1Fセンターコートで待機中。${G.countTotal}秒後に放出されます`, 5);
  }
  onResize();
}
function pauseGame() {
  if (state !== 'play') return;
  clearCursorFree();
  closeRing();
  if (mapOpen) toggleMap(false);
  state = 'pause';
  input.keys.clear(); input.joyX = 0; input.joyY = 0;
  if (document.pointerLockElement) document.exitPointerLock();
  showScreen('pause');
  if (AU.ctx) AU.ctx.suspend().catch(() => {});
}
function resumeGame() {
  if (state !== 'pause') return;
  state = 'play';
  showScreen(null);
  lastResume = performance.now();
  audioResume();
}
function backToTitle() {
  state = 'title';
  hideSplash();
  player.fly = false; player.falling = false; clearCursorFree();
  revealReset();
  G.mode = 'explore'; G.phase = 'none';
  hideAgents();
  setHbox(false);
  hideBroadcast();
  resetScreenFx();
  G.inJail = false; if (G.jailMesh) G.jailMesh.visible = false; $('jail-info').classList.add('hidden');
  if (G.pickMesh) { G.pick = []; G.lures = []; G.smokes = []; drawPickups(); }
  closeRing(true); showRescueBar(-1);
  G.hunter = false; $('hud').classList.remove('hunter');
  if (G.meshes && G.meshes.mePaint) G.meshes.mePaint(false);
  $('smoke-fx').style.opacity = '0'; $('smoke-fx').dataset.k = '0';
  refreshTitleRecord();
  for (const ev of evs) { ev.riders.length = 0; ev.claim = null; ev.service = 0; ev.hold = 0; }
  if (mapOpen) toggleMapForce(false);
  $('danger').style.opacity = '0';
  $('hud').classList.add('hidden');
  $('touch-ui').classList.add('hidden');
  showScreen('title');
  if (AU.ctx) AU.ctx.suspend().catch(() => {});
}
// タイトル画面の背景（広場のツリーをながめるカメラ）
let titleT = 0;
function titleCamera(dt) {
  // 北側から、まんなかの大きな木をながめて、ゆっくり左右にゆれる
  titleT += dt;
  const w = window.innerWidth, h = window.innerHeight, port = h > w, cx = PLAZA.cx, cz = PLAZA.cz;
  const a = -Math.PI / 2 + Math.sin(titleT * 0.11) * 0.42, r = 15.4 + Math.sin(titleT * 0.07) * 0.7;
  camera.position.set(cx + Math.cos(a) * r, 7.6 + Math.sin(titleT * 0.09) * 0.9, cz + Math.sin(a) * r);
  camera.lookAt(cx, port ? 6.6 : 8.7, cz);
  // 横長の画面では、左のロゴとかさならないよう木を右よりに置く
  if (!port) camera.rotateY(Math.min(0.42, camera.aspect * 0.17));
  player.f = 1; player.x = camera.position.x; player.z = camera.position.z;
}

// ---------------------------------------------------------
// 22. 起動
// ---------------------------------------------------------
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
function setLoad(p, txt) { $('load-fill').style.width = Math.round(p * 100) + '%'; if (txt) $('load-text').textContent = txt; }
async function boot() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    $('boot-error-msg').textContent = 'この端末では3D表示（WebGL）が使えないようです。別のブラウザでお試しください。';
    $('boot-error').classList.remove('hidden');
    return;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.72;
  renderer.info.autoReset = false;
  camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, Q().far);
  scene.background = new THREE.Color(0xe9e3d9);
  scene.fog = new THREE.Fog(0xe2dbd0, Q().fogNear, Q().far - 8);
  // 光：館内の反射光は「環境光（撮影した360度画像）」で、形の立体感は弱い平行光でつける
  themeState.hemi = new THREE.HemisphereLight(0xfffaf0, 0xcdbda4, 0.35);   // 色と強さはテーマごとに変える（applyThemeLook）
  scene.add(themeState.hemi);
  const sun = new THREE.DirectionalLight(0xfff3df, 0.5);
  sun.position.set(-40, 120, 60);
  scene.add(sun);
  themeState.sun = sun;
  document.body.dataset.theme = settings.theme;
  try {
    const pm = new THREE.PMREMGenerator(renderer);
    RENDER.roomEnv = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    scene.environment = RENDER.roomEnv;
    scene.environmentIntensity = 0.8;
  } catch (e) { /* 環境光なしでも動く */ }
  // 広場パックとモール全体のパックは、ほかの準備と同時に読みこむ（読めなかった方は、もとの見た目のまま）
  const plaza = Promise.all([pzPrepare(settings.theme), mlPrepare(settings.theme).catch(() => {})]).then(() => true, () => false);
  buildItemUI();
  bindInput(); bindSettings(); bindRules(); bindDecor();
  setTouchUI(isTouch);
  onResize();
  const steps = [
    [0.06, 'テクスチャを描いています…', () => buildTextures()],
    [0.12, 'お店を並べています…', () => {
      buildUnitsList();
      MISC_SIGN.wc = addSign('トイレ  Restroom', 0x2f3b4a, 0xffffff);
      MISC_SIGN.info = addSign('インフォメーション', 0x1d6fd8, 0xffffff);
      MISC_SIGN.infoBig = addSign('INFORMATION  インフォメーション', 0x5a4030, 0xfaf1e4);
      MISC_SIGN.guide = addSign('フロアガイド', 0x23252a, 0xffffff);
      MISC_SIGN.soon = addSign('外のエリアは準備中です', 0x3c3c44, 0xffd23f);
      MISC_SIGN.staff = addSign('STAFF ONLY  関係者以外立入禁止', 0x2b2f36, 0xffffff);
      CINEMA_SIGNS = [1, 2, 3, 4, 5, 6].map((n) => addSign(`スクリーン ${n}`, 0x111111, 0xffd23f));
      CINEMA_SIGNS.push(addSign('入場口  ENTRANCE', 0x111111, 0xffffff), addSign('チケット  TICKET', 0x8a1a24, 0xffffff), addSign('コンセッション  POPCORN & DRINK', 0x1d1d22, 0xffd23f));
      BANNER_SIGNS = [['WINTER SALE 最大50%OFF', 0xc8102e, 0xffffff], ['MEGA MALL', 0x1f2a44, 0xffd23f], ['NEW SHOP OPEN', 0x1d9e75, 0xffffff], ['HAPPY HOLIDAYS', 0x7a1f2b, 0xf6e6c8], ['フードコートは2F東', 0xf08a24, 0xffffff], ['ゲームセンター 2F西', 0x2a0f4f, 0xffd23f]].map(([t, b, c]) => addSign(t, b, c));
      FOOD_SIGNS = FOOD_COURT.map((n, i) => addSign(n, [0xc0392b, 0x2c3e50, 0x8e5a2b, 0x16a085, 0xd35400, 0x7b1fa2, 0x1d6fd8][i % 7], 0xffffff));
      buildSignAtlases();
      for (const u of units) if (u.type === 'anchor') { const bm = new THREE.MeshBasicMaterial({ map: bigSignTex(u.name, u.subName, u.bg, u.fg), ...layerUp(4) }); bm.color.setScalar(GLOW_K.sign); signMatsBig['big' + u.id] = bm; }
    }],
    [0.2, '材質を準備しています…', () => buildMaterials(renderer)],
    [0.28, '床と通路をつくっています…', () => { rasterBase(); buildFloorsCeilings(); }],
    [0.42, 'お店をつくっています…', () => { for (const u of units) if (u.type === 'shop') { if (pzShop(u)) PZ_SHOPS.add(u.id); withTag(pzShop(u) ? 'P' : 'K', () => buildShopShell(u)); } }],
    [0.5, 'トイレと大型施設…', () => withTag('K', () => { for (const w of wcs) buildWcShell(w); for (const u of units) if (u.type === 'anchor') buildAnchorShell(u); })],
    [0.58, '外まわりと吹き抜け…', () => { buildOuterWalls(); rasterVoidsAndSpecial(); buildRailings(); buildFixturesPublic(); }],
    [0.68, 'エスカレーターとエレベーター…', () => { buildEscalators(); buildElevators(); }],
    [0.78, 'お店の中を計算しています…', () => planInteriors()],
    [0.86, '組み立てています…', () => {
      const meshes = finalizeBuilder(SB, staticGroup, matFor, 1);
      floorMeshes = meshes.filter((m) => m.userData.mat === 'tile');
      staticGroup.updateMatrixWorld(true);
      bakeFloorLight();
    }],
    [0.92, 'お客さんを呼んでいます…', () => { buildCrowd(); buildSpray(); buildMapImages(); }],
    [0.94, '鬼の道順を計算しています…', () => { buildNav(); buildAgentMeshes(); }],
    [0.96, '仕上げ…', () => { applyQuality(); player.f = 1; player.x = PLAZA.cx; player.z = PLAZA.cz; updateInteriors(0, true); }],
    [0.975, '館内を飾りつけています…', async () => { await Promise.race([plaza, new Promise((r) => setTimeout(r, 15000))]); buildTheme(); themeState.built = true; }],
    [0.99, '館内の光を計算しています…', () => { updateCrowd(0.016); captureEnvironment(); }],
  ];
  for (const [p, txt, fn] of steps) {
    setLoad(p - 0.05, txt);
    await nextFrame();
    await fn();
  }
  // 通信がおそくて間に合わなかった時は、届いてから差しかえる
  plaza.then((ok) => { if (ok && (!PZ.on || (!ML.on && mlHas(settings.theme)))) { buildTheme(); captureEnvironment(); } });
  crowdScatter(PLAZA.cx, PLAZA.cz, 0);
  setLoad(1, '準備OK！');
  state = 'title';
  $('btn-start').disabled = false; $('start-name').textContent = '鬼ごっこスタート';
  $('btn-explore').disabled = false;
  $('btn-hunter').disabled = false;
  refreshTitleRecord();
  window.__mallReady = true;
  renderer.setAnimationLoop(loop);
  // 館内が1枚描けてから、シャッターを開ける
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove('loading')));
}

let lastT = performance.now(), fpsAcc = 0, fpsN = 0;
function loop() {
  const now = performance.now();
  let dt = (now - lastT) / 1000; lastT = now;
  if (!(dt > 0)) dt = 0.016;
  dt = Math.min(dt, 0.05);
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 0.5) { if (settings.showFps) $('fps').textContent = Math.round(fpsN / fpsAcc) + ' fps'; fpsAcc = 0; fpsN = 0; }
  if (state === 'play') {
    if (!mapOpen) updatePlayer(dt);
    updateElevators(dt);
    if (!mapOpen) { updateCrowd(dt); updateInteriors(dt); }
    updateGame(dt);   // 鬼と逃げCPU・時間（マップを開いていても進む）
    updateHud(dt);
    updateAudio(dt);
    if (pcHintTimer > 0) { pcHintTimer -= dt; if (pcHintTimer <= 0) $('pc-hint').classList.add('fade'); }
  } else if (state === 'caught') {
    updateCaught(dt);
    updateElevators(dt);
    updateCrowd(dt);
  } else if (state === 'over') {
    updateElevators(dt);
    updateCrowd(dt);
  } else if (state === 'title' || state === 'pause') {
    if (state === 'title') { titleCamera(dt); updateInteriors(dt); }
    updateElevators(dt);
    updateCrowd(dt);
  }
  const belt = CONFIG.escalatorBelt / 0.4;
  if (TEX.stepA) { TEX.stepA.offset.y = (TEX.stepA.offset.y - belt * dt) % 1; TEX.stepB.offset.y = (TEX.stepB.offset.y + belt * dt) % 1; }
  updateSpray(dt);
  updateTheme(dt);
  pzStepsMove(dt); pzLod(dt); mlLod(dt);
  renderFrame(dt);
}

// テスト用（ブラウザのコンソールから確認できるようにする）
window.__mall = {
  get player() { return player; }, get state() { return state; }, evs, units, wcs, CONFIG, settings,
  teleport(f, x, z, yaw) { player.f = f; player.ride = null; player.cab = null; const [a, b] = findFree(f, x, z); player.x = a; player.z = b; if (yaw !== undefined) player.yaw = yaw; player.pitch = 0; updateInteriors(0, true); crowdScatter(a, b, f); },
  cell: (f, x, z) => [cellCode(f, x, z), cellZone(f, x, z)],
  grid: { GRID, ZONE, GW, GH, CELL, GX0, GZ0 }, blockedAt: (f, x, z, r) => blockedAt(f, x, z, r === undefined ? CONFIG.playerRadius : r),
  input, crowd,
  dbg: {
    get scene() { return scene; }, get renderer() { return renderer; }, RENDER, SURF, REFL, MAT, GLOW_K, captureEnvironment, buildComposer, themeState, setTheme, THEMES, LIGHT_U, AU,
    // 店の中身の三角形の数を、形の種類ごとに数える（確認用）
    fxStats(id) {
      const u = units[id], out = {};
      for (const o of u.fx) {
        const B = new Builder(false);
        buildFixtures(B, u.f, [o], false);
        let n = 0; for (const bt of B.map.values()) n += bt.i.l / 3;
        out[o.t] = (out[o.t] || 0) + n;
      }
      return out;
    },
  },
  start: (mode) => startGame(mode),
  game: {
    G, rules, record, NAV, PORTALS, regionsList, requestPath, navNearest, buildNav, gameEnd, playerNavPos, agentBlocked, navLos,
    oniStartEv, evDoorOut, oniSetState, evCall, evSelect, startEvent, oniSpd, oniVis, throwLure, JAIL, openJail, useItem, useSlot, assignSlot, openRing, closeRing, ring, dropSmoke, smokeBlocks, teleportPlayer, teleportAgent, jailThreat, doRevealHunter, ITEM_DEF, RESCUE_HOLD,
    floorOff, CIN, startFly, stopFly, toggleCursor, doReveal, oniOnReveal, get cursorFree() { return cursorFree; }, pushOutGrid,
    // 確認用：描画せずにAIだけ早送りする（プレイヤーは動かない）
    sim(n, dt) { const t0 = performance.now(); let worst = 0; for (let i = 0; i < n && state === 'play'; i++) { const a = performance.now(); updateElevators(dt); updateGame(dt); worst = Math.max(worst, performance.now() - a); } return { ms: performance.now() - t0, worst }; },
  },
  stats: () => ({ q: settings.quality, post: !!RENDER.composer, refl: REFL.uni.uReflOn.value, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures, loaded: interiorLoaded.size }),
};

boot().catch((e) => {
  console.error(e);
  const m = $('boot-error-msg');
  if (m) m.textContent = 'エラーが発生しました：' + (e && e.message ? e.message : e);
  $('boot-error').classList.remove('hidden');
});
