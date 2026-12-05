import { describe, expect, it } from 'vitest';
import { colorer, maxDuMois, minutesDe, moisDuJour, plages, UNITE_MIN } from '../src/shade/soleil';

describe('carte Soleil', () => {
  it('mois proposé : celui du jour', () => {
    expect(moisDuJour(new Date(2026, 11, 5))).toBe(12);
  });

  it('maximum du mois : jour court en décembre, long en juin', () => {
    const decembre = maxDuMois('duree', 12), juin = maxDuMois('duree', 6);
    expect(decembre / 60).toBeGreaterThan(8.4);
    expect(decembre / 60).toBeLessThan(9);
    expect(juin / 60).toBeGreaterThan(15.3);
    // Face au soleil de midi : en décembre, bien plus que la plaine (~1 h 15 le 15/1), moins que la durée du jour.
    expect(maxDuMois('energie', 12)).toBeGreaterThan(150);
    expect(maxDuMois('energie', 12)).toBeLessThan(decembre);
  });

  it('cinq plages par mois, au quart d\'heure, la dernière sans limite', () => {
    for (let mois = 1; mois <= 12; mois++) for (const m of ['energie', 'duree'] as const) {
      const p = plages(m, mois);
      expect(p).toHaveLength(5);
      expect(p[4].max).toBe(Infinity);
      for (let i = 0; i < 4; i++) expect(p[i].max % 15).toBe(0);
      for (let i = 1; i < 4; i++) expect(p[i].max).toBeGreaterThan(p[i - 1].max);
    }
    expect(plages('duree', 12)[0].court).toMatch(/^moins de 1 h 4[05]$/);
  });

  it('colore la valeur grise, transparent sans données', () => {
    expect(minutesDe(0)).toBeNull();
    expect(minutesDe(1 + 600 / UNITE_MIN)).toBe(600);
    // Pixel 1 : 10 h de soleil en décembre (plus que le jour : orange) ; pixel 2 : 0 min (bleu foncé) ; pixel 3 : rien.
    const px = new Uint8ClampedArray([1 + 600 / UNITE_MIN, 0, 0, 255, 1, 1, 1, 255, 0, 0, 0, 255]);
    const c = colorer(px, 'duree', 12);
    expect([...c.slice(0, 4)]).toEqual([0xf0, 0x78, 0x28, 255]);
    expect([...c.slice(4, 8)]).toEqual([0x28, 0x3c, 0xa0, 255]);
    expect(c[11]).toBe(0);
  });
});
