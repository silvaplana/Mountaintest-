// Relief mondial hors de France : tuiles « Terrain Tiles » de Mapzen sur AWS (données ouvertes, sans clé,
// CORS ouvert). En Europe elles viennent d'EU-DEM (~25 m), ailleurs de SRTM (~30 m). Format terrarium :
// altitude = R × 256 + G + B / 256 − 32768, même découpage Web Mercator que nos tuiles de relief.
import type { LayerDef } from '../config';
import { getTileStore } from '../tiles/offlineStore';
import type { TileCoord } from '../tiles/tileMath';

export const WORLD_DEM_LAYER: LayerDef = {
  id: 'mnt-monde',
  label: 'Relief mondial (EU-DEM, SRTM)',
  wmtsLayer: 'terrarium',
  format: 'image/png',
  ext: 'png',
  needsKey: false,
  maxNativeZoom: 15,
  attribution: 'Relief : Mapzen Terrain Tiles (EU-DEM, SRTM)',
};

export const worldDemUrl = (t: TileCoord) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${t.z}/${t.x}/${t.y}.png`;

/** Pixels terrarium (RGBA) → altitudes ; la mer (altitudes négatives) est mise à 0, comme l'IGN. */
export function terrariumToDem(rgba: Uint8ClampedArray | Uint8Array): Float32Array {
  const out = new Float32Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) {
    const v = rgba[i * 4] * 256 + rgba[i * 4 + 1] + rgba[i * 4 + 2] / 256 - 32768;
    out[i] = v > 0 && v < 9000 ? v : 0;
  }
  return out;
}

async function decodePng(buf: ArrayBuffer): Promise<Float32Array | null> {
  try {
    const img = await createImageBitmap(new Blob([buf], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0);
    return terrariumToDem(g.getImageData(0, 0, img.width, img.height).data);
  } catch {
    return null;
  }
}

/** Une tuile de relief mondial (256 × 256) : disque d'abord, réseau ensuite (et gardée). */
export async function loadWorldDemTile(t: TileCoord, signal?: AbortSignal): Promise<Float32Array | null> {
  const store = await getTileStore(WORLD_DEM_LAYER);
  const local = await store.read(t).catch(() => null);
  const fromDisk = local ? await decodePng(local) : null;
  if (fromDisk) return fromDisk;
  try {
    const res = await fetch(worldDemUrl(t), { signal });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    const v = await decodePng(buf);
    if (v) await store.put(t, buf).catch(() => {});
    return v;
  } catch (e) {
    if (signal?.aborted) throw e;
    return null;
  }
}
