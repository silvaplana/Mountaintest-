import { describe, expect, it } from 'vitest';
import { maxRiseOver, profileZoom, PROFILE_EXAG, PROFILE_H_MAX, PROFILE_PX_PER_M_MAX, windowRange, type ProfileData } from '../src/trails/profile';

/** Profil de test : un point tous les 50 m, altitude donnée par f(distance). */
const prof = (total: number, f: (d: number) => number): ProfileData => {
  const d: number[] = [];
  for (let x = 0; x <= total; x += 50) d.push(x);
  return { d, z: d.map(f), lon: d.map(() => 6), lat: d.map(() => 45), total };
};
const plat = prof(17200, (x) => 330 + 60 * Math.sin(x / 2600)); // 17 km, ~120 m d'écart
const ski = prof(5600, (x) => 1650 + x * 0.21); // 5,6 km, +1 176 m

describe('profil zoomable à angle constant', () => {
  it('garde toujours le même rapport hauteur / distance', () => {
    for (const p of [plat, ski]) for (const want of [null, 0.01, 290 / 5000, 290 / 2000, 5]) {
      const z = profileZoom(p, 290, want);
      expect(z.vPxPerM / z.s).toBe(PROFILE_EXAG);
    }
  });
  it('« Tout » : la trace plate tient en largeur, basse', () => {
    const z = profileZoom(plat, 290, null);
    expect(z.contentW).toBeCloseTo(290);
    expect(z.plotH).toBeLessThan(40);
    expect(z.all).toBe(true);
  });
  it('« Tout » : la trace raide tient en hauteur, plus étroite', () => {
    const z = profileZoom(ski, 290, null);
    expect(z.plotH).toBeCloseTo(PROFILE_H_MAX);
    expect(z.contentW).toBeLessThan(290);
  });
  it('« 2 km » sur la trace plate : 2 km dans la largeur, ça défile', () => {
    const z = profileZoom(plat, 290, 290 / 2000);
    expect(z.s).toBeCloseTo(290 / 2000);
    expect(z.contentW).toBeGreaterThan(290);
    expect(z.all).toBe(false);
  });
  it('trop raide pour 2 km : on montre plus large pour que ça tienne en hauteur', () => {
    const z = profileZoom(ski, 290, 290 / 2000);
    expect(z.s).toBeLessThan(290 / 2000);
    expect(maxRiseOver(ski, 290 / z.s) * z.vPxPerM).toBeLessThanOrEqual(PROFILE_H_MAX + 1);
  });
  it('pas de zoom au-delà de 1 km = 300 px, ni en deçà de « Tout »', () => {
    expect(profileZoom(plat, 290, 50).s).toBeLessThanOrEqual(PROFILE_PX_PER_M_MAX);
    expect(profileZoom(plat, 290, 0.0001).all).toBe(true);
  });
  it('écart d’altitude sur une fenêtre et mini/maxi d’une portion', () => {
    expect(maxRiseOver(ski, 1000)).toBeCloseTo(210);
    expect(windowRange(ski, 1000, 2000)).toEqual({ min: 1860, max: 2070 });
  });
});
