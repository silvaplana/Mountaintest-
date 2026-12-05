import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TileCoord } from '../src/tiles/tileMath';
import { lonToTileX, latToTileY } from '../src/tiles/tileMath';

// Stockage des tuiles : vide (tout vient du « réseau » simulé ci-dessous).
vi.mock('../src/tiles/offlineStore', () => ({
  getTileStore: async () => ({ read: async () => null, put: async () => {}, flushIndex: async () => {} }),
}));
// Sources hors IGN simulées : on vérifie qui est appelé et le mélange.
const appels: string[] = [];
vi.mock('../src/relief/monde', async (orig) => ({
  ...(await orig<typeof import('../src/relief/monde')>()),
  loadWorldDemTile: async (t: TileCoord) => { appels.push(`monde ${t.z}/${t.x}/${t.y}`); return new Float32Array(256 * 256).fill(1000); },
}));
vi.mock('../src/relief/suisse', async (orig) => {
  const vrai = await orig<typeof import('../src/relief/suisse')>();
  return {
    ...vrai,
    loadSwissDemTile: async (t: TileCoord) => {
      appels.push(`suisse ${t.z}/${t.x}/${t.y}`);
      // Moitié ouest : 2000 m ; moitié est : hors de Suisse (NaN).
      const v = new Float32Array(256 * 256).fill(NaN);
      for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) v[y * 256 + x] = 2000;
      return v;
    },
  };
});

const { loadMntTile, TILE_BYTES } = await import('../src/shade/dem');
const { inFullFrance, inIgnZone } = await import('../src/relief/france');
const { decodeQuantizedMesh, rasterizeMeshes, swissDemTilesFor, swissLevel } = await import('../src/relief/suisse');
const { terrariumToDem } = await import('../src/relief/monde');

const tile = (lon: number, lat: number, z: number) => ({ z, x: lonToTileX(lon, z), y: latToTileY(lat, z) });

/** Tuile BIL IGN : 1500 m partout, ou trous (−99999) sur la moitié est. */
function bil(trouEst: boolean): ArrayBuffer {
  const v = new Float32Array(TILE_BYTES / 4).fill(1500);
  if (trouEst) for (let y = 0; y < 256; y++) for (let x = 128; x < 256; x++) v[y * 256 + x] = -99999;
  return v.buffer;
}

let ign: ArrayBuffer | null = null;
beforeEach(() => {
  appels.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    appels.push(url.startsWith('https://data.geopf.fr') ? 'ign' : url);
    return ign ? new Response(ign) : new Response('', { status: 404 });
  }));
});

describe('où le relief IGN fait foi', () => {
  it('pleine France : Écrins, Lyon, Ajaccio ; pas aux frontières ni à l\'étranger', () => {
    expect(inFullFrance(tile(6.35, 44.92, 14))).toBe(true); // Écrins
    expect(inFullFrance(tile(4.83, 45.76, 12))).toBe(true); // Lyon
    expect(inFullFrance(tile(8.9, 42.0, 14))).toBe(true); // Corse
    expect(inFullFrance(tile(6.87, 45.92, 14))).toBe(true); // Chamonix ville (à ~10 km de la frontière)
    expect(inFullFrance(tile(7.04, 45.92, 13))).toBe(false); // Col Ferret, frontière CH / IT
    expect(inFullFrance(tile(7.75, 46.02, 14))).toBe(false); // Zermatt
    expect(inFullFrance(tile(11.4, 47.26, 12))).toBe(false); // Innsbruck
    expect(inIgnZone(tile(11.4, 47.26, 12))).toBe(false);
    expect(inIgnZone(tile(55.5, -21.1, 12))).toBe(true); // La Réunion
  });
});

describe('choix de la source de relief', () => {
  it('en pleine France : l\'IGN seul, comme avant', async () => {
    ign = bil(false);
    const v = await loadMntTile(tile(6.35, 44.92, 14));
    expect(appels).toEqual(['ign']);
    expect(v![0]).toBe(1500);
  });

  it('en pleine Suisse : swissALTI3D, sans demander l\'IGN, le mondial bouche ce qui manque', async () => {
    ign = bil(false);
    const v = await loadMntTile(tile(7.75, 46.02, 14));
    expect(appels.some((a) => a === 'ign')).toBe(false);
    expect(appels[0]).toMatch(/^suisse /);
    expect(v![0]).toBe(2000);
    expect(v![255]).toBe(1000);
  });

  it('en Autriche : le relief mondial seul', async () => {
    const v = await loadMntTile(tile(11.4, 47.26, 13));
    expect(appels).toEqual([`monde 13/${lonToTileX(11.4, 13)}/${latToTileY(47.26, 13)}`]);
    expect(v![1234]).toBe(1000);
  });

  it('à la frontière italienne : l\'IGN là où il a des données, le mondial dans ses trous', async () => {
    ign = bil(true);
    const v = await loadMntTile(tile(6.75, 44.85, 12)); // Montgenèvre
    expect(appels[0]).toBe('ign');
    expect(appels.some((a) => a.startsWith('monde'))).toBe(true);
    expect(v![0]).toBe(1500);
    expect(v![200]).toBe(1000);
  });

  it('sans réseau et sans rien sur le téléphone : pas de tuile', async () => {
    ign = null;
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('hors ligne'); }));
    expect(await loadMntTile(tile(6.35, 44.92, 14))).toBeNull();
  });
});

describe('relief mondial (terrarium)', () => {
  it('décode les altitudes et met la mer à 0', () => {
    // 4478 m : 4478 + 32768 = 37246 = 145 × 256 + 126.
    const px = new Uint8ClampedArray([145, 126, 0, 255, 127, 0, 0, 255]); // 2e pixel : −256 m (mer)
    expect(Array.from(terrariumToDem(px))).toEqual([4478, 0]);
  });
});

/** Encode un maillage quantized-mesh 1.0 (spécification Cesium) pour tester le décodeur. */
function encodeMesh(u: number[], v: number[], hq: number[], tri: number[], minH: number, maxH: number): ArrayBuffer {
  const n = u.length;
  const size = 88 + 4 + n * 6 + 4 + tri.length * 2 + 16;
  const dv = new DataView(new ArrayBuffer(size));
  dv.setFloat32(24, minH, true); dv.setFloat32(28, maxH, true);
  let p = 88;
  dv.setUint32(p, n, true); p += 4;
  const zz = (d: number) => ((d << 1) ^ (d >> 31)) >>> 0;
  for (const arr of [u, v, hq]) {
    let prev = 0;
    for (const x of arr) { dv.setUint16(p, zz(x - prev), true); prev = x; p += 2; }
  }
  dv.setUint32(p, tri.length / 3, true); p += 4;
  let highest = 0;
  for (const i of tri) { const code = highest - i; dv.setUint16(p, code, true); p += 2; if (code === 0) highest++; }
  return dv.buffer;
}

describe('relief suisse (quantized-mesh swisstopo)', () => {
  it('tuiles géographiques sous une tuile Web Mercator', () => {
    const t = tile(7.75, 46.02, 14);
    expect(swissLevel(14)).toBe(13);
    const g = swissDemTilesFor(t);
    expect(g.length).toBeGreaterThanOrEqual(1);
    expect(g.length).toBeLessThanOrEqual(2);
    expect(g.every((x) => x.z === 13 && x.x === t.x)).toBe(true);
  });

  it('décode un maillage (zigzag, delta, high-water mark)', () => {
    const buf = encodeMesh([0, 32767, 0, 32767], [0, 0, 32767, 32767], [0, 32767, 0, 32767], [0, 1, 2, 2, 1, 3], 1000, 3000);
    const m = decodeQuantizedMesh(buf);
    expect(Array.from(m.u)).toEqual([0, 32767, 0, 32767]);
    expect(Array.from(m.v)).toEqual([0, 0, 32767, 32767]);
    expect(Array.from(m.h)).toEqual([1000, 3000, 1000, 3000]);
    expect(Array.from(m.tri)).toEqual([0, 1, 2, 2, 1, 3]);
  });

  it('redessine le maillage en altitudes : pente régulière d\'ouest en est', () => {
    // Une tuile géographique (niveau 13) qui monte de 1000 m à l'ouest à 3000 m à l'est.
    const t = tile(7.75, 46.02, 14);
    const buf = encodeMesh([0, 32767, 0, 32767], [0, 0, 32767, 32767], [0, 32767, 0, 32767], [0, 1, 2, 2, 1, 3], 1000, 3000);
    const meshes = swissDemTilesFor(t).map((g) => ({ g, mesh: decodeQuantizedMesh(buf) }));
    const dem = rasterizeMeshes(t, meshes);
    expect(dem.some(Number.isNaN)).toBe(false);
    // Même largeur de tuile : la pente traverse toute la tuile Web Mercator.
    expect(dem[128 * 256 + 0]).toBeCloseTo(1000 + 2000 * (0.5 / 256), 0);
    expect(dem[128 * 256 + 255]).toBeCloseTo(1000 + 2000 * (255.5 / 256), 0);
    expect(dem[0]).toBeCloseTo(dem[255 * 256], 3);
  });
});
