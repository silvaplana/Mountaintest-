import { describe, expect, it } from 'vitest';
import { aLHeure, familleTemps, lirePrevisions, massifsDeSkitour, neigeA, rose, urlPrevisions } from '../src/weather/conditions';

describe('écran Conditions', () => {
  it('massifs skitour → massifs du bulletin, sans doublon, accents ignorés', () => {
    expect(massifsDeSkitour(['Ecrins', 'Cerces - Thabor - Mont Cenis', 'Devoluy'])).toEqual([16, 15, 13, 18]);
    expect(massifsDeSkitour(['Écrins', 'Taillefer - Matheysine'])).toEqual([16, 15]);
    expect(massifsDeSkitour(['Jura', 'Vosges'])).toEqual([]);
  });
  it('adresse Open-Meteo : altitude imposée pour les massifs, relief du point sinon', () => {
    const u = new URL(urlPrevisions([{ lat: 44.9, lon: 6.4 }, { lat: 45.08, lon: 6.55 }], 2000));
    expect(u.searchParams.get('elevation')).toBe('2000,2000');
    expect(u.searchParams.get('latitude')).toBe('44.9000,45.0800');
    expect(u.searchParams.get('hourly')).toContain('freezing_level_height');
    expect(new URL(urlPrevisions([{ lat: 44.9, lon: 6.4 }])).searchParams.has('elevation')).toBe(false);
  });
  it('lit la réponse et donne l’heure choisie, neige cumulée sur 24 h', () => {
    const time = Array.from({ length: 30 }, (_, i) => `2026-12-06T${String(i % 24).padStart(2, '0')}:00`);
    time.forEach((_, i) => { if (i >= 24) time[i] = `2026-12-07T${String(i - 24).padStart(2, '0')}:00`; });
    const n = time.map(() => 0.5);
    const [p] = lirePrevisions({ elevation: 2058, hourly: { time, weather_code: time.map(() => 73), temperature_2m: time.map(() => -5),
      freezing_level_height: time.map(() => 1340), snowfall: n, wind_speed_10m: time.map(() => 20), wind_direction_10m: time.map(() => 270) } });
    expect(p.alti).toBe(2058);
    const h = aLHeure(p, new Date('2026-12-06T09:00').getTime())!;
    expect(h).toMatchObject({ code: 73, temp: -5, iso0: 1340, vent: 20 });
    expect(h.neige24).toBe(5); // 10 heures depuis minuit
    expect(aLHeure(p, new Date('2026-12-07T05:00').getTime())!.neige24).toBe(12);
    expect(aLHeure(p, new Date('2026-12-08T09:00').getTime())).toBeNull();
  });
  it('vent et icône', () => {
    expect(rose(270)).toBe('O'); expect(rose(10)).toBe('N'); expect(rose(225)).toBe('SO');
    expect(familleTemps(0)).toBe('soleil'); expect(familleTemps(2)).toBe('eclaircies'); expect(familleTemps(3)).toBe('couvert');
    expect(familleTemps(61)).toBe('pluie'); expect(familleTemps(86)).toBe('neige'); expect(familleTemps(95)).toBe('orage');
  });
  it('neige à une altitude, entre deux niveaux du bulletin', () => {
    const niv = [{ alti: 2500, n: 120, s: 100 }, { alti: 2000, n: 70, s: 50 }];
    expect(neigeA(2000, niv)).toBe(60);
    expect(neigeA(2250, niv)).toBe(85);
    expect(neigeA(3000, niv)).toBe(110);
    expect(neigeA(1500, niv)).toBeNull();
    expect(neigeA(2000, [])).toBeNull();
  });
});

describe('libellés Météo-France', () => {
  it('mots de Météo-France', async () => {
    const { libelleMeteoFrance } = await import('../src/weather/conditions');
    expect(libelleMeteoFrance(0)).toBe('Ensoleillé');
    expect(libelleMeteoFrance(61)).toBe('Pluie faible');
    expect(libelleMeteoFrance(80)).toBe('Averses');
    expect(libelleMeteoFrance(85)).toBe('Averses de neige');
  });
});
