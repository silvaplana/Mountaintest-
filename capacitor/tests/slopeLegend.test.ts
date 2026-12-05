import { describe, expect, it } from 'vitest';
import { dansEcran } from '../src/SlopeLegend';
import { SLOPE_LEGEND } from '../src/iconHelp';

describe('légende des pentes', () => {
  it('reste entière dans l’écran quand on la glisse au bord', () => {
    expect(dansEcran({ x: -50, y: -20 }, 100, 90, 390, 844)).toEqual({ x: 4, y: 4 });
    expect(dansEcran({ x: 380, y: 900 }, 100, 90, 390, 844)).toEqual({ x: 286, y: 750 });
    expect(dansEcran({ x: 120, y: 300 }, 100, 90, 390, 844)).toEqual({ x: 120, y: 300 });
  });
  it('donne les plages en court (30 à 35° … + de 45°)', () => {
    expect(SLOPE_LEGEND.map((l) => l.court)).toEqual(['30 à 35°', '35 à 40°', '40 à 45°', '+ de 45°']);
  });
});
