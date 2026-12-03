// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { datesChiffres } from '../src/buddies/Buddies';

describe('datesChiffres (en-tête de la conversation d’une sortie, Seb 3/12)', () => {
  it('un jour, deux jours, à cheval sur deux mois ou deux années', () => {
    expect(datesChiffres({ debut: '2026-01-24', fin: '2026-01-24' })).toBe('24/01/2026');
    expect(datesChiffres({ debut: '2026-01-24', fin: '2026-01-25' })).toBe('24-25/01/2026');
    expect(datesChiffres({ debut: '2026-01-31', fin: '2026-02-01' })).toBe('31/01-01/02/2026');
    expect(datesChiffres({ debut: '2026-12-30', fin: '2027-01-02' })).toBe('30/12/2026-02/01/2027');
  });
});
