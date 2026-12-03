import { describe, expect, it } from 'vitest';
import { altitudeEaws, aspectsEaws, regionEaws } from '../src/weather/eaws';

describe('bulletins avalanche hors de France', () => {
  it('trouve la région du lieu', () => {
    expect(regionEaws(45.79, 6.97)?.id).toBe('IT-23'); // Courmayeur
    expect(regionEaws(46.02, 7.75)?.id).toBe('CH'); // Zermatt
    expect(regionEaws(47.27, 11.39)?.id).toBe('AT-07'); // Innsbruck
    expect(regionEaws(46.5, 11.35)?.id).toBe('IT-32-BZ'); // Bolzano
    expect(regionEaws(42.51, 1.52)?.id).toBe('AD'); // Andorre-la-Vieille
    expect(regionEaws(48.85, 2.35)).toBeNull(); // Paris
  });
  it('dit l’altitude et les orientations en français', () => {
    expect(altitudeEaws('2400', '')).toBe('au-dessus de 2 400 m'.replace(' ', ' ').replace('2 400', (2400).toLocaleString('fr-FR')));
    expect(altitudeEaws('', 'treeline')).toBe('en dessous de la limite des forêts');
    expect(altitudeEaws('', '')).toBe('à toutes les altitudes');
    expect(aspectsEaws(['N', 'NW', 'W'])).toBe('N, NO, O');
    expect(aspectsEaws([])).toBe('toutes orientations');
  });
});
