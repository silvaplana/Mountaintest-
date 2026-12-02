import { describe, expect, it } from 'vitest';
import { forecastUrl, prolongerPoint, type PointForecast } from '../src/weather/openMeteo';

const pt = (start: number, n: number, v: number | null): PointForecast => ({
  lat: 45, lon: 6, start, fetched: 0,
  code: Array(n).fill(v), temp: Array(n).fill(v), wind: Array(n).fill(v), gust: Array(n).fill(v), dir: Array(n).fill(v), day: Array(n).fill(true), rain: Array(n).fill(0),
} as PointForecast);

describe('tendance de la barre météo', () => {
  it('Météo-France puis le modèle européen, marqué tendance', () => {
    const mf = pt(0, 96, 1), ec = pt(0, 336, 3);
    const p = prolongerPoint(mf, ec);
    expect(p.code.length).toBe(336);
    expect(p.code[95]).toBe(1);
    expect(p.tendance?.[95]).toBe(false);
    expect(p.code[96]).toBe(3);
    expect(p.tendance?.[200]).toBe(true);
  });
  it('heures manquantes du modèle européen : la plus proche', () => {
    const ec = pt(0, 336, null);
    ec.code[201] = 71; ec.temp[201] = -4;
    const p = prolongerPoint(pt(0, 96, 1), ec);
    expect(p.code[200]).toBe(71);
    expect(p.temp[200]).toBe(-4);
  });
  it('demande 14 jours au modèle européen', () => {
    expect(forecastUrl([{ lat: 45, lon: 6 }], true)).toContain('models=ecmwf_ifs025');
    expect(forecastUrl([{ lat: 45, lon: 6 }], true)).toContain('forecast_days=14');
  });
});
