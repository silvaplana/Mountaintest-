import { describe, expect, it } from 'vitest';
import { etiquette, fiche, heureMesure, type Station } from '../src/weather/stations';

const s: Station = { id: '05046400', nom: 'Les Orres-Nivose', lat: 44.48, lon: 6.55, alti: 2700,
  mesure: { heure: '2026-12-01T20:00:00Z', t: -5.2, tn: -8, tx: -3, vent: 18, dir: 300, rafale: 43, neige: 85, pluie: 0, hum: 80 } };

describe('stations de montagne', () => {
  it('étiquette courte', () => {
    expect(etiquette(s)).toBe('-5° · 85 cm');
    expect(etiquette({ ...s, mesure: { ...s.mesure, t: null, neige: null } })).toBe('2700 m');
  });
  it('heure de France', () => expect(heureMesure('2026-12-01T20:00:00Z')).toBe('21 h'));
  it('fiche', () => expect(fiche(s)).toBe('Les Orres-Nivose (2700 m), mesuré à 21 h · -5° (mini -8°, maxi -3°) · neige 85 cm · vent 18 km/h ↘ (rafales 43)'));
});
