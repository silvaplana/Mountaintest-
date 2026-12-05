// Relief suisse : swissALTI3D de swisstopo (données ouvertes, « © swisstopo »), tel que leur service
// « Terrain 3D » le publie pour leur visionneuse 3D : maillages « quantized-mesh » (format Cesium) en
// tuiles géographiques (latitude/longitude, schéma TMS, niveaux 0 à 18).
// On les redessine en grille d'altitudes 256 × 256 sur nos tuiles Web Mercator, seulement à l'intérieur
// de la frontière suisse : dehors, c'est le relief mondial (ou l'IGN) qui sert.
import type { LayerDef } from '../config';
import { getTileStore } from '../tiles/offlineStore';
import type { TileCoord } from '../tiles/tileMath';
import FRONTIERE from '../suisse/frontiere.json';

export const SWISS_DEM_LAYER: LayerDef = {
  id: 'mnt-suisse',
  label: 'Relief suisse (swissALTI3D)',
  wmtsLayer: 'ch.swisstopo.terrain.3d',
  format: 'application/vnd.quantized-mesh',
  ext: 'terrain',
  needsKey: false,
  maxNativeZoom: 18,
  attribution: '© swisstopo – swissALTI3D',
};

const TILE = 256;
const RING = FRONTIERE as [number, number][];
const SWISS_MAX_LEVEL = 18;

/** Tuile géographique du service suisse : niveau L, x depuis l'ouest, y depuis le sud. */
export const swissDemUrl = (g: TileCoord) =>
  `https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/20250101/${g.z}/${g.x}/${g.y}.terrain`;

/** Niveau géographique pour un zoom Web Mercator : même largeur de tuile (180° / 2^L = 360° / 2^z). */
export const swissLevel = (z: number) => Math.max(0, Math.min(SWISS_MAX_LEVEL, z - 1));

const geoSize = (l: number) => 180 / 2 ** l;

/** Tuiles géographiques qui recouvrent une tuile Web Mercator (1 en largeur, 1 ou 2 en hauteur). */
export function swissDemTilesFor(t: TileCoord): TileCoord[] {
  const l = swissLevel(t.z), s = geoSize(l);
  const w = lonOf(t.x, t.z), e = lonOf(t.x + 1, t.z), n = latOf(t.y, t.z), so = latOf(t.y + 1, t.z);
  const out: TileCoord[] = [];
  for (let gx = Math.floor((w + 180) / s); gx <= Math.floor((e + 180) / s - 1e-9); gx++) {
    for (let gy = Math.floor((so + 90) / s); gy <= Math.floor((n + 90) / s - 1e-9); gy++) out.push({ z: l, x: gx, y: gy });
  }
  return out;
}

const lonOf = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const latOf = (y: number, z: number) => (180 / Math.PI) * Math.atan(Math.sinh(Math.PI - (2 * Math.PI * y) / 2 ** z));

export interface Mesh { u: Uint16Array; v: Uint16Array; h: Float32Array; tri: Uint32Array }

const zigzag = (n: number) => (n >> 1) ^ -(n & 1);

/** Décode une tuile quantized-mesh 1.0 (en-tête, sommets, triangles ; les extensions sont ignorées). */
export function decodeQuantizedMesh(buf: ArrayBuffer): Mesh {
  const dv = new DataView(buf);
  const minH = dv.getFloat32(24, true), maxH = dv.getFloat32(28, true);
  let p = 88;
  const n = dv.getUint32(p, true); p += 4;
  const u = new Uint16Array(n), v = new Uint16Array(n), h = new Float32Array(n);
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < n; i++) { a += zigzag(dv.getUint16(p + i * 2, true)); u[i] = a; }
  p += n * 2;
  for (let i = 0; i < n; i++) { b += zigzag(dv.getUint16(p + i * 2, true)); v[i] = b; }
  p += n * 2;
  for (let i = 0; i < n; i++) { c += zigzag(dv.getUint16(p + i * 2, true)); h[i] = minH + (c / 32767) * (maxH - minH); }
  p += n * 2;
  const big = n > 65536;
  if (big && p % 4) p += 4 - (p % 4);
  const nt = dv.getUint32(p, true); p += 4;
  const tri = new Uint32Array(nt * 3);
  let highest = 0;
  for (let i = 0; i < tri.length; i++) {
    const code = big ? dv.getUint32(p + i * 4, true) : dv.getUint16(p + i * 2, true);
    tri[i] = highest - code;
    if (code === 0) highest++;
  }
  return { u, v, h, tri };
}

async function gunzipIfNeeded(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf;
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** Lignes de pixels → intervalles [ouest, est) dans la frontière suisse, pour chaque latitude de ligne. */
function swissRowMask(t: TileCoord): (px: number, py: number) => boolean {
  const rows: number[][] = [];
  for (let py = 0; py < TILE; py++) {
    const lat = latOf(t.y + (py + 0.5) / TILE, t.z);
    const xs: number[] = [];
    for (let i = 0, j = RING.length - 1; i < RING.length; j = i++) {
      const [xi, yi] = RING[i], [xj, yj] = RING[j];
      if ((yi > lat) !== (yj > lat)) xs.push(((xj - xi) * (lat - yi)) / (yj - yi) + xi);
    }
    rows.push(xs.sort((p, q) => p - q));
  }
  return (px, py) => {
    const lon = lonOf(t.x + (px + 0.5) / TILE, t.z);
    let k = 0;
    for (const x of rows[py]) if (x < lon) k++; else break;
    return k % 2 === 1;
  };
}

/**
 * Dessine les maillages dans la grille de la tuile Web Mercator : altitude interpolée dans chaque
 * triangle, au centre de chaque pixel. Les pixels non couverts restent NaN.
 */
export function rasterizeMeshes(t: TileCoord, meshes: { g: TileCoord; mesh: Mesh }[], out = new Float32Array(TILE * TILE).fill(NaN)): Float32Array {
  const n2 = 2 ** t.z;
  for (const { g, mesh } of meshes) {
    const s = geoSize(g.z), west = g.x * s - 180, south = g.y * s - 90;
    const nv = mesh.u.length;
    const X = new Float64Array(nv), Y = new Float64Array(nv);
    for (let i = 0; i < nv; i++) {
      const lon = west + (mesh.u[i] / 32767) * s, lat = south + (mesh.v[i] / 32767) * s;
      const r = (lat * Math.PI) / 180;
      X[i] = (((lon + 180) / 360) * n2 - t.x) * TILE - 0.5;
      Y[i] = (((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n2 - t.y) * TILE - 0.5;
    }
    for (let k = 0; k < mesh.tri.length; k += 3) {
      const i0 = mesh.tri[k], i1 = mesh.tri[k + 1], i2 = mesh.tri[k + 2];
      const x0 = X[i0], y0 = Y[i0], x1 = X[i1], y1 = Y[i1], x2 = X[i2], y2 = Y[i2];
      const xa = Math.max(0, Math.ceil(Math.min(x0, x1, x2))), xb = Math.min(TILE - 1, Math.floor(Math.max(x0, x1, x2)));
      const ya = Math.max(0, Math.ceil(Math.min(y0, y1, y2))), yb = Math.min(TILE - 1, Math.floor(Math.max(y0, y1, y2)));
      if (xa > xb || ya > yb) continue;
      const d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
      if (d === 0) continue;
      const h0 = mesh.h[i0], h1 = mesh.h[i1], h2 = mesh.h[i2];
      for (let py = ya; py <= yb; py++) {
        for (let px = xa; px <= xb; px++) {
          const w0 = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / d;
          const w1 = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / d;
          const w2 = 1 - w0 - w1;
          if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
          out[py * TILE + px] = w0 * h0 + w1 * h1 + w2 * h2;
        }
      }
    }
  }
  return out;
}

/** Derniers maillages décodés : une tuile géographique sert à 1 ou 2 tuiles de relief voisines. */
const meshCache = new Map<string, Mesh | null>();

async function loadMesh(g: TileCoord, signal?: AbortSignal): Promise<Mesh | null> {
  const k = `${g.z}/${g.x}/${g.y}`;
  if (meshCache.has(k)) return meshCache.get(k)!;
  const store = await getTileStore(SWISS_DEM_LAYER);
  let mesh: Mesh | null = null;
  const local = await store.read(g).catch(() => null);
  if (local) { try { mesh = decodeQuantizedMesh(await gunzipIfNeeded(local)); } catch { mesh = null; } }
  if (!mesh) {
    try {
      const res = await fetch(swissDemUrl(g), { signal });
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      mesh = decodeQuantizedMesh(await gunzipIfNeeded(buf));
      await store.put(g, buf).catch(() => {});
    } catch (e) {
      if (signal?.aborted) throw e;
      return null;
    }
  }
  meshCache.set(k, mesh);
  if (meshCache.size > 64) meshCache.delete(meshCache.keys().next().value!);
  return mesh;
}

/**
 * Altitudes swissALTI3D d'une tuile Web Mercator, dans la frontière suisse seulement (NaN ailleurs
 * ou si le service n'a pas répondu). null si rien n'a pu être lu.
 */
export async function loadSwissDemTile(t: TileCoord, signal?: AbortSignal): Promise<Float32Array | null> {
  const meshes: { g: TileCoord; mesh: Mesh }[] = [];
  for (const g of swissDemTilesFor(t)) {
    const mesh = await loadMesh(g, signal);
    if (mesh) meshes.push({ g, mesh });
  }
  if (!meshes.length) return null;
  const dem = rasterizeMeshes(t, meshes);
  const inside = swissRowMask(t);
  for (let py = 0; py < TILE; py++) for (let px = 0; px < TILE; px++) if (!inside(px, py)) dem[py * TILE + px] = NaN;
  return dem;
}
