import { describe, expect, it } from 'vitest';
import { TILE, type DemGrid } from '../src/shade/dem';
import { duree, gridPixel, horizon, sunAtPoint, sunText } from '../src/shade/horizon';

// Grille 4 × 4 tuiles z13 autour de la Meije (45,0° N, 6,3° E) ; maille ≈ 13,5 m.
const spec = { z: 13, x0: 4238, y0: 2945, nx: 4, ny: 4 };
const W = spec.nx * TILE, H = spec.ny * TILE;
const grid = (f: (x: number, y: number) => number): DemGrid => {
  const dem = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) dem[y * W + x] = f(x, y);
  return { spec, w: W, h: H, dem, missing: 0 };
};
// Centre de la grille.
const LON = ((spec.x0 + 2) / 2 ** 13) * 360 - 180;
const LAT = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (spec.y0 + 2)) / 2 ** 13))) * 180) / Math.PI;

describe('soleil en un point', () => {
  it('le centre de la grille tombe au milieu', () => {
    const p = gridPixel(grid(() => 0), LON, LAT)!;
    expect(p.px).toBeCloseTo(W / 2, 3);
    expect(p.py).toBeCloseTo(H / 2, 3);
  });

  it('plaine : soleil du lever au coucher, ~9 h au 15 janvier', () => {
    const r = sunAtPoint(grid(() => 1000), LON, LAT, '2027-01-15')!;
    expect(r.windows).toHaveLength(1);
    expect(r.minutes).toBeGreaterThan(8.8 * 60);
    expect(r.minutes).toBeLessThan(9.6 * 60);
    // Sur le plat, le soleil bas d'hiver vaut bien moins que ses heures.
    expect(r.fullMinutes).toBeLessThan(r.minutes / 2);
  });

  it('crête de 1500 m à 2 km au sud : pas de soleil en janvier, du soleil en juin', () => {
    // Ligne 512 = le point ; crête sur les lignes 660-680 (≈ 2 km au sud).
    const g = grid((_, y) => (y >= 660 && y <= 680 ? 2500 : 1000));
    expect(horizon(g, W / 2, H / 2)[180]).toBeGreaterThan(30);
    expect(sunAtPoint(g, LON, LAT, '2027-01-15')!.minutes).toBe(0);
    expect(sunAtPoint(g, LON, LAT, '2027-06-15')!.minutes).toBeGreaterThan(4 * 60);
  });

  it('face nord à 70° : à l\'ombre en hiver, soleil du matin et du soir en été, pas à midi', () => {
    // Monte vers le sud : altitude = 1000 + (y − 512) × maille × tan 70°.
    const g = grid((_, y) => 1000 + (y - 512) * 13.5 * Math.tan((70 * Math.PI) / 180));
    expect(sunAtPoint(g, LON, LAT, '2027-01-15')!.minutes).toBe(0);
    const ete = sunAtPoint(g, LON, LAT, '2027-06-15')!;
    expect(ete.windows.length).toBe(2);
  });

  it('textes de la bulle', () => {
    expect(duree(130)).toBe('2 h 10');
    expect(duree(40)).toBe('40 min');
    expect(duree(120)).toBe('2 h');
    expect(sunText({ windows: [], minutes: 0, fullMinutes: 0 }).lines[0]).toBe('pas de soleil direct ce jour-là');
    const t = sunText({ windows: [[new Date(2027, 0, 15, 9, 40), new Date(2027, 0, 15, 14, 10)]], minutes: 270, fullMinutes: 95 });
    expect(t.lines).toEqual(['soleil de 9 h 40 à 14 h 10', '4 h 30 de soleil', 'vaut 1 h 35 de plein soleil']);
  });
});
