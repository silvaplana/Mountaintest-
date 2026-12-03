import { afterEach, describe, expect, it, vi } from 'vitest';
import { attributionDe, fetchForecast, modelePays } from '../src/weather/openMeteo';
import { slug3b } from '../src/weather/liensCourse';

const reponse = (n: number) => ({
  latitude: 0, longitude: 0,
  hourly: { time: ['2026-12-03T00:00'], weather_code: Array(n).fill(1), temperature_2m: Array(n).fill(0), wind_speed_10m: Array(n).fill(5),
    wind_gusts_10m: Array(n).fill(9), wind_direction_10m: Array(n).fill(0), is_day: Array(n).fill(1), precipitation: Array(n).fill(0) },
});

afterEach(() => vi.unstubAllGlobals());

describe('modèle météo selon le pays (Seb, 3/12)', () => {
  it('choisit le service du pays', () => {
    expect(modelePays(45.05, 6.3)).toBe('france'); // La Grave
    expect(modelePays(45.79, 6.97)).toBe('italie'); // Courmayeur
    expect(modelePays(46.02, 7.75)).toBe('suisse'); // Zermatt
    expect(modelePays(47.26, 11.39)).toBe('autriche'); // Innsbruck
  });
  it('dit la source, plusieurs près d’une frontière', () => {
    expect(attributionDe([{ modele: 'italie' }])).toBe('ItaliaMeteo (ICON-2I) via Open-Meteo');
    expect(attributionDe([{ modele: 'france' }, { modele: 'italie' }])).toBe('Météo-France (AROME, ARPEGE) · ItaliaMeteo (ICON-2I) via Open-Meteo');
  });
  it('demande le modèle italien, et Météo-France s’il ne répond pas', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (u: string) => {
      urls.push(u);
      if (u.includes('italia_meteo')) return new Response(JSON.stringify({ error: true, reason: 'non' }), { status: 400 });
      return new Response(JSON.stringify(reponse(u.includes('ecmwf') ? 336 : 96)));
    });
    const [p] = await fetchForecast([{ lat: 45.79, lon: 6.97 }]);
    expect(urls.some((u) => u.includes('models=italia_meteo_arpae_icon_2i'))).toBe(true);
    expect(p.modele).toBe('france');
    expect(p.code.length).toBe(336);
  });
});

describe('lien 3BMeteo', () => {
  it('nom de commune dans l’adresse', () => {
    expect(slug3b('La Thuile')).toBe('la+thuile');
    expect(slug3b("Cortina d'Ampezzo")).toBe("cortina+d'ampezzo");
    expect(slug3b('Bolzano - Bozen')).toBe('bolzano');
  });
});
