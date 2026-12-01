import { afterEach, describe, expect, it, vi } from 'vitest';
import { elevate } from '../src/trails/elevation';
import type { Trail } from '../src/trails/osmTrails';

const trail = (pts: [number, number][]) => ({ id: 1, name: 't', segments: [pts.map(([lon, lat]) => ({ lon, lat }))], distanceM: 2000 } as unknown as Trail);

function fakeFetch() {
  const urls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    urls.push(u);
    const n = new URL(u).searchParams;
    if (u.includes('open-meteo')) return new Response(JSON.stringify({ elevation: n.get('latitude')!.split(',').map((_, i) => 2000 + i * 100) }));
    return new Response(JSON.stringify({ elevations: n.get('lon')!.split('|').map((_, i) => 500 + i * 10) }));
  }));
  return urls;
}

afterEach(() => vi.unstubAllGlobals());

describe('altitudes des traces en Suisse', () => {
  it('en France : seulement le service IGN, comme avant', async () => {
    const urls = fakeFetch();
    const r = await elevate(trail([[6.87, 45.92], [6.875, 45.925], [6.88, 45.93]]));
    expect(urls.every((u) => u.includes('data.geopf.fr'))).toBe(true);
    expect(r.segments[0].map((p) => p.ele)).toEqual([500, 510, 520]);
  });

  it('en Suisse : Open-Meteo, et le profil a ses altitudes', async () => {
    const urls = fakeFetch();
    const r = await elevate(trail([[7.75, 46.02], [7.755, 46.025], [7.76, 46.03]]));
    expect(urls.every((u) => u.includes('open-meteo'))).toBe(true);
    expect(r.segments[0].map((p) => p.ele)).toEqual([2000, 2100, 2200]);
    expect(r.gainM).toBe(200);
  });

  it('trace qui passe la frontière : chaque point à sa source, dans l\'ordre', async () => {
    fakeFetch();
    // Col de Balme : Chamonix (France) puis Trient (Suisse).
    const r = await elevate(trail([[6.95, 46.02], [6.99, 46.05], [7.0, 46.06]]));
    expect(r.segments[0].map((p) => p.ele)).toEqual([500, 2000, 2100]);
  });
});
