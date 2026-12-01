import { describe, expect, it } from 'vitest';
import { bulletinUrl, joursDici, massifBera, meteoblueUrl, weekEndSuivant } from '../src/weather/liensCourse';

describe('liens d’une course', () => {
  it('jour par défaut : le samedi qui vient, le jour même le week-end', () => {
    expect(weekEndSuivant(new Date(2026, 11, 1))).toBe('2026-12-05'); // mardi → samedi
    expect(weekEndSuivant(new Date(2026, 11, 5))).toBe('2026-12-05'); // samedi
    expect(weekEndSuivant(new Date(2026, 11, 6))).toBe('2026-12-06'); // dimanche
  });
  it('Meteoblue : lieu, altitude et jour choisi', () => {
    const auj = new Date(2026, 11, 1);
    expect(joursDici('2026-12-05', auj)).toBe(4);
    expect(meteoblueUrl(44.9, 6.4, 3011.6, '2026-12-05', auj))
      .toBe('https://www.meteoblue.com/fr/meteo/semaine/44.900N6.400E3012_Europe%2FParis?day=5');
    expect(meteoblueUrl(42.9, -0.55, null, '2026-12-12', auj))
      .toBe('https://www.meteoblue.com/fr/meteo/14-jours/42.900N-0.550E_Europe%2FParis');
  });
  it('massif du bulletin le plus proche', () => {
    expect(massifBera(44.92, 6.36)?.nom).toBe('Pelvoux'); // Ailefroide
    expect(massifBera(45.92, 6.87)?.nom).toBe('Mont-Blanc'); // Chamonix
    expect(massifBera(42.78, -0.45)?.nom).toBe('Aspe-Ossau');
    expect(massifBera(47.9, 7.0)).toBeNull(); // Vosges : pas de bulletin
    expect(bulletinUrl(massifBera(44.92, 6.36)!)).toBe('https://meteofrance.com/meteo-montagne/alpes-du-sud/risques-avalanche');
    expect(bulletinUrl({ n: 13 })).toBe('https://meteofrance.com/meteo-montagne/alpes-du-sud/risques-avalanche'); // Thabor
    expect(bulletinUrl({ n: 15 })).toBe('https://meteofrance.com/meteo-montagne/alpes-du-nord/risques-avalanche'); // Oisans
    expect(bulletinUrl(massifBera(45.92, 6.87)!)).toBe('https://meteofrance.com/meteo-montagne/alpes-du-nord/risques-avalanche');
  });
});

describe('Météo-France de la commune', () => {
  it('nom de commune en chemin d’adresse', async () => {
    const { slugMeteoFrance } = await import('../src/weather/liensCourse');
    expect(slugMeteoFrance('Vallouise-Pelvoux')).toBe('vallouise-pelvoux');
    expect(slugMeteoFrance("L'Argentière-la-Bessée")).toBe('l-argentiere-la-bessee');
    expect(slugMeteoFrance('Saint-Véran')).toBe('saint-veran');
  });
});
