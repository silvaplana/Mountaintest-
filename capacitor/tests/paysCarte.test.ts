import { describe, expect, it } from 'vitest';
import { paysCarte } from '../src/paysCarte';

describe('paysCarte', () => {
  it('rien en France', () => {
    expect(paysCarte(6.08, 45.07)).toBeNull(); // Écrins (La Grave)
    expect(paysCarte(6.87, 45.92)).toBeNull(); // Chamonix
  });
  it('nomme la carte du pays ailleurs', () => {
    expect(paysCarte(11.58, 48.14)).toBe('Carte bavaroise'); // Munich
    expect(paysCarte(7.75, 46.02)).toBe('Carte suisse'); // Zermatt
    expect(paysCarte(11.39, 47.27)).toBe('Carte autrichienne'); // Innsbruck
    expect(paysCarte(7.32, 45.74)).toBe('Carte italienne'); // Aoste
    expect(paysCarte(0.0, 42.65)).toBe('Carte espagnole'); // Pyrénées aragonaises
    expect(paysCarte(8.0, 47.87)).toBe('Carte allemande'); // Feldberg
  });
});
