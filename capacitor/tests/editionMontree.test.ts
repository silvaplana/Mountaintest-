import { describe, expect, it } from 'vitest';
import { alleger, pourAppel, type EditionMontree } from '../src/buddies/editionMontree';

const ligne = (n: number) => Array.from({ length: n }, (_, i) => ({ lon: 6.1 + i * 1e-4, lat: 44.9 + i * 5e-5 }));

describe('Montrer ma carte : le panneau « Modifier »', () => {
  it('allège une longue trace et garde son dernier point', () => {
    const { ligne: l, gardes } = alleger(ligne(5000), 1500);
    expect(l.length).toBeLessThanOrEqual(1501);
    expect(gardes[gardes.length - 1]).toBe(4999);
  });
  it('dans une salle d\'appel, le message reste petit (LiveKit)', () => {
    const l = alleger(ligne(5000)).ligne;
    const e: EditionMontree = { id: -3, nom: 'Col de la Croix', couleur: '#7048e8', ligne: l, m0: 12000, outil: 'snap',
      a: l[10], b: l[900], apercu: { ligne: l.slice(10, 900), sur: l.slice(10, 900).map((_, i) => i % 3 > 0), part: 66 },
      prolonge: 'droit', densite: 1, live: l };
    const p = pourAppel(e);
    expect(JSON.stringify({ edition: p, s: 1e12, n: 99 }).length).toBeLessThan(15000);
    expect(p.apercu && typeof p.apercu === 'object' && p.apercu.sur.length).toBe(p.apercu && typeof p.apercu === 'object' && p.apercu.ligne.length);
    expect(p.a).toEqual(l[10]);
  });
});
