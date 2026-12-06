// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { joursSortie } from '../src/buddies/Buddies';

describe('dates d’une sortie dans le partage (Seb, 5/12, maquette A)', () => {
  it('aujourd’hui, un jour, plusieurs jours', () => {
    expect(joursSortie({ debut: '2026-12-05', fin: '2026-12-05' }, '2026-12-05')).toBe('aujourd’hui');
    expect(joursSortie({ debut: '2027-01-24', fin: '' }, '2026-12-05')).toBe('dim. 24 janv.');
    expect(joursSortie({ debut: '2027-01-23', fin: '2027-01-24' }, '2026-12-05')).toBe('sam. 23 – dim. 24 janv.');
    expect(joursSortie({ debut: '2027-01-31', fin: '2027-02-01' }, '2026-12-05')).toBe('dim. 31 janv. – lun. 1 févr.');
  });
});
