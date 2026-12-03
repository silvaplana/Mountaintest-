import { describe, expect, it } from 'vitest';
import { couleursPistes, famille, NUANCES, SANS_LONGUEUR, seuilsKm } from '../src/topos/couleurs';

describe('couleurs des itinéraires (pistes)', () => {
  it('range par longueur selon l’activité', () => {
    const vtt = seuilsKm('vtt');
    expect(famille(10000, vtt)).toBe(0);
    expect(famille(25000, vtt)).toBe(1);
    expect(famille(40000, vtt)).toBe(2);
    expect(famille(90000, vtt)).toBe(3);
    expect(famille(null, vtt)).toBe(-1);
    expect(famille(10000, seuilsKm('rando'))).toBe(1);
  });
  it('donne des nuances différentes à deux itinéraires de même famille', () => {
    const c = couleursPistes([{ id: 1, lengthM: 10000 }, { id: 2, lengthM: 12000 }, { id: 3, lengthM: null }], seuilsKm('vtt'));
    expect(c.get(1)).toBe(NUANCES[0][0]);
    expect(c.get(2)).toBe(NUANCES[0][1]);
    expect(c.get(3)).toBe(SANS_LONGUEUR);
  });
});
