import { describe, expect, it } from 'vitest';
import { cameraAim, distAz, elevation, layout, lineOfSight, orientationMatrix, project, smooth } from './horizon';

describe('orientation', () => {
  it('téléphone debout face au nord : caméra vers le nord, à l’horizontale', () => {
    const a = cameraAim(orientationMatrix(0, 90, 0));
    expect(a.heading).toBeCloseTo(0, 5);
    expect(a.pitch).toBeCloseTo(0, 5);
  });
  it('tourné de 90° dans le sens inverse des aiguilles : caméra vers l’ouest', () => {
    expect(cameraAim(orientationMatrix(90, 90, 0)).heading).toBeCloseTo(270, 5);
  });
  it('penché vers le ciel', () => {
    expect(cameraAim(orientationMatrix(0, 120, 0)).pitch).toBeCloseTo(30, 5);
  });
  it('projection : un sommet droit devant tombe au centre, un sommet à droite tombe à droite', () => {
    const m = orientationMatrix(0, 90, 0);
    const c = project(m, 0, 0, 500)!;
    expect(c.x).toBeCloseTo(0, 5); expect(c.y).toBeCloseTo(0, 5);
    const r = project(m, 10, 5, 500)!;
    expect(r.x).toBeGreaterThan(0); expect(r.y).toBeLessThan(0);
    expect(project(m, 180, 0, 500)).toBeNull();
  });
  it('lissage : la matrice reste une rotation', () => {
    const s = smooth(orientationMatrix(0, 90, 0), orientationMatrix(20, 80, 5), 0.3);
    const col = (j: number) => [s[0][j], s[1][j], s[2][j]];
    for (const j of [0, 1, 2]) expect(Math.hypot(...col(j))).toBeCloseTo(1, 6);
    expect(cameraAim(s).heading).toBeGreaterThan(340);
  });
});

describe('relief', () => {
  it('distance et cap', () => {
    const { d, az } = distAz(6, 45, 6, 45.1);
    expect(d).toBeCloseTo(11054, -1); expect(az).toBeCloseTo(0, 3);
    expect(distAz(6, 45, 6.1, 45).az).toBeCloseTo(90, 3);
  });
  it('rotondité : un sommet à la même altitude, loin, passe sous l’horizon', () => {
    expect(elevation(2000, 50_000, 2000)).toBeLessThan(0);
  });
  it('un sommet derrière une crête plus haute est caché, devant elle il est visible', () => {
    const v = { lon: 6, lat: 45, alt: 1000 };
    const crete = (lon: number) => (lon > 6.04 && lon < 6.05 ? 3000 : 1000);
    const sample = (lon: number) => crete(lon);
    const derriere = lineOfSight(sample, v, { name: 'B', lon: 6.1, lat: 45, ele: 2800 }, 50);
    expect(derriere.visible).toBe(false);
    expect(derriere.obstacle!.lon).toBeGreaterThan(6.04);
    expect(lineOfSight((lon) => (crete(lon) > 1000 ? 1500 : 1000), v, { name: 'A', lon: 6.1, lat: 45, ele: 2800 }, 50).visible).toBe(true);
    expect(lineOfSight(() => null, v, { name: 'C', lon: 6.1, lat: 45, ele: 1500 }, 50).visible).toBe(true);
  });
});

describe('étiquettes', () => {
  it('deux étiquettes qui se chevauchent vont sur deux rangées ; la 3e sans place disparaît', () => {
    const p = layout([{ key: 'a', x: 100, y: 0, w: 100 }, { key: 'b', x: 150, y: 0, w: 100 }, { key: 'c', x: 120, y: 0, w: 100 }], 2);
    expect(p.map((q) => [q.key, q.row])).toEqual([['a', 0], ['b', 1]]);
  });
  it('au bord de l’écran, la pilule rentre dedans', () => {
    const [q] = layout([{ key: 'a', x: 380, y: 0, w: 100 }], 1, 390);
    expect(q.xc).toBe(332);
  });
});
