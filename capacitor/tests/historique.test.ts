import { describe, expect, it } from 'vitest';
import { ajouterPassages, heurePhoto, ouEtaisJe, type Passage } from '../src/track/historique';

const t0 = new Date('2026-10-18T09:00:00').getTime();
const min = 60_000;
const pt = (m: number, lon: number, lat: number) => ({ lat, lon, ele: null, time: t0 + m * min });

describe('placer une photo par son heure (Seb, 3/12)', () => {
  it('garde un point toutes les 15 s, sans doublon, et oublie après 120 jours', () => {
    const pts = [pt(0, 6, 44), { ...pt(0, 6.0001, 44), time: t0 + 5000 }, pt(1, 6.01, 44)];
    const h = ajouterPassages([], pts, t0);
    expect(h).toEqual([[t0, 6, 44], [t0 + min, 6.01, 44]]);
    expect(ajouterPassages(h, pts, t0)).toEqual(h); // même enregistrement sauvé deux fois
    expect(ajouterPassages(h, [], t0 + 121 * 86_400_000)).toEqual([]);
  });

  it('pose la photo sur la trace, entre deux points', () => {
    const h: Passage[] = [[t0, 6, 44], [t0 + 2 * min, 6.02, 44.02]];
    const q = ouEtaisJe(h, heurePhoto('2026-10-18T09:01:00'))!;
    expect(q.lon).toBeCloseTo(6.01); expect(q.lat).toBeCloseTo(44.01);
  });

  it('à 10 min près du point le plus proche, sinon rien', () => {
    const h: Passage[] = [[t0, 6, 44], [t0 + 60 * min, 7, 45]];
    expect(ouEtaisJe(h, t0 + 8 * min)).toEqual({ lon: 6, lat: 44 });   // trou d'une heure : pas de mi-chemin
    expect(ouEtaisJe(h, t0 + 55 * min)).toEqual({ lon: 7, lat: 45 });
    expect(ouEtaisJe(h, t0 + 30 * min)).toBeNull();
    expect(ouEtaisJe(h, t0 - 11 * min)).toBeNull();
    expect(ouEtaisJe(h, t0 + 69 * min)).toEqual({ lon: 7, lat: 45 });
    expect(ouEtaisJe([], t0)).toBeNull();
    expect(ouEtaisJe(h, heurePhoto('illisible'))).toBeNull();
  });
});
