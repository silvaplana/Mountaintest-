import { describe, expect, it } from 'vitest';
import { traceCoverage } from '../src/tiles/coverage';

const z16 = (lon: number, lat: number) => {
  const r = (lat * Math.PI) / 180;
  return `16/${Math.floor(((lon + 180) / 360) * 2 ** 16)}/${Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** 16)}`;
};

describe('traceCoverage', () => {
  // ~5 km vers l'est : un point vérifié tous les ~100 m, sur plusieurs carrés du zoom 14.
  const pts = [{ lon: 5.6, lat: 44.5 }, { lon: 5.66, lat: 44.5 }];
  const all = () => {
    const have = new Set<string>();
    for (let i = 0; i <= 600; i++) have.add(z16(5.6 + (0.06 * i) / 600, 44.5));
    return have;
  };

  it('rien sans tuile', () => {
    const c = traceCoverage(pts, new Set());
    expect(c.etat).toBe('rien');
    expect(c.missing.length).toBe(c.squares.length);
    expect(c.squares.length).toBeGreaterThan(1);
  });

  it('complète quand toutes les tuiles de la trace sont là', () => {
    const c = traceCoverage(pts, all());
    expect(c.etat).toBe('complete');
    expect(c.missing).toEqual([]);
  });

  it('en partie, avec les carrés où il manque', () => {
    const have = all();
    have.delete(z16(5.66, 44.5));
    const c = traceCoverage(pts, have);
    expect(c.etat).toBe('partie');
    expect(c.missing.length).toBe(1);
  });
});
