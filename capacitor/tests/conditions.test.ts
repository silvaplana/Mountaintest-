import { describe, expect, it } from 'vitest';
import { aLHeure, casesMoment, echeanceBulletin, familleBulletin, libelleBulletin, familleTemps, prolonger, type Prevision, lirePrevisions, massifsDeSkitour, neigeA, rose, urlPrevisions } from '../src/weather/conditions';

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
  it('tendance à 14 jours : Météo-France d’abord, puis le modèle européen, heure la plus proche', () => {
    const H = 3_600_000, t0 = new Date('2026-12-02T00:00').getTime();
    const vide = (n: number) => Array.from({ length: n }, () => null as number | null);
    const mf: Prevision = { start: t0, alti: 2000, code: [...Array(96).fill(0), ...vide(4)], temp: Array(100).fill(-3), iso0: vide(100), neige: vide(100), vent: vide(100), dir: vide(100) };
    const ec: Prevision = { start: t0, alti: 2000, code: Array.from({ length: 336 }, (_, i) => (i % 3 === 0 ? 3 : null)), temp: Array(336).fill(-8),
      iso0: vide(336), neige: vide(336), vent: vide(336), dir: vide(336) };
    expect(new URL(urlPrevisions([{ lat: 44.9, lon: 6.4 }], 2000, true)).searchParams.get('models')).toBe('ecmwf_ifs025');
    const p = prolonger(mf, ec);
    expect(p.code.length).toBe(336);
    expect(aLHeure(p, t0 + 10 * H)).toMatchObject({ code: 0, temp: -3, tendance: false });
    expect(aLHeure(p, t0 + 200 * H)).toMatchObject({ code: 3, temp: -8, tendance: true }); // 200 h : pas d'heure ECMWF, 201 h prise
    expect(aLHeure(p, t0 + 13 * 24 * H)?.tendance).toBe(true);
  });
  it('météo du bulletin : échéance la plus proche à moins de 3 h, libellés de la notice', () => {
    const m = { alt_vent1: 2000, alt_vent2: 3000, echeances: [6, 12, 18].map((h) => ({ date: `2026-12-03T${String(h).padStart(2, '0')}:00:00`, temps: h === 12 ? 80 : 1,
      ff1: 10, dd1: 'NW', ff2: 30, dd2: 'N', iso0: 1400, pluie_neige: null, mer_nuages: null })) };
    expect(echeanceBulletin(m, new Date('2026-12-03T13:00').getTime())?.temps).toBe(80);
    expect(echeanceBulletin(m, new Date('2026-12-03T09:30').getTime())?.date).toBe('2026-12-03T12:00:00');
    expect(echeanceBulletin(m, new Date('2026-12-04T09:00').getTime())).toBeNull();
    expect(libelleBulletin(80)).toBe('Averses de neige'); expect(familleBulletin(7)).toBe('brouillard');
  });
  it('sélecteur : heures aujourd’hui et demain, puis 4 quarts par jour', () => {
    const c = casesMoment(new Date('2026-12-02T20:30').getTime(), 14);
    expect(c.filter((x) => x.jour === 0).map((x) => x.libelle)).toEqual(['20 h', '21 h', '22 h', '23 h']);
    expect(c.filter((x) => x.jour === 1)).toHaveLength(24);
    expect(c.filter((x) => x.jour === 2).map((x) => `${x.libelle} ${x.heure}`)).toEqual(['Nuit 3 h', 'Matin 9 h', 'Aprèm 15 h', 'Soir 21 h']);
    expect(c.filter((x) => x.jour === 13)).toHaveLength(4);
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
