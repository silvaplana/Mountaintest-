import { describe, expect, it, vi } from 'vitest';

// Préférences en mémoire, fichiers des photos oubliés sans IndexedDB.
const prefs = new Map<string, string>();
vi.mock('@capacitor/preferences', () => ({ Preferences: {
  get: async ({ key }: { key: string }) => ({ value: prefs.get(key) ?? null }),
  set: async ({ key, value }: { key: string; value: string }) => { prefs.set(key, value); },
} }));
const oubliees: string[] = [];
vi.mock('../src/buddies/album', () => ({ oublier: async (id: string) => { oubliees.push(id); } }));

const { ajouterPhotos, aTrier, basculer, dansLOrdre, deLaTrace, finirTri, jourDeLaTrace, lirePhotos, rattacher, sortiesDuJour } =
  await import('../src/trails/photosTrace');
import type { Sortie } from '../src/buddies/store';

const ph = (id: string, h: string, lon: number | null = null, lat: number | null = null) =>
  ({ id, prise_le: `2026-12-04T${h}:00`, lon, lat });

describe('📷 photos d’une trace, triées le soir (§7.41)', () => {
  it('rangées sur la trace en cours, rattachées à la trace gardée, puis triées', async () => {
    await ajouterPhotos([ph('a', '10:00', 6.4, 45), ph('b', '10:05'), ph('c', '10:10')]);
    expect(aTrier(await lirePhotos()).get(null)).toBe(3);
    await rattacher(7);
    expect(deLaTrace(await lirePhotos(), 7).map((p) => p.id)).toEqual(['a', 'b', 'c']);
    await basculer('b');
    await finirTri(7, 'ici');
    const l = await lirePhotos();
    expect(l.map((p) => [p.id, p.ici])).toEqual([['a', true], ['c', true]]);
    expect(oubliees).toEqual(['b']);
    expect(aTrier(l).get(7)).toBeUndefined();
  });

  it('envoyées dans une sortie : elles quittent la liste ; trace pas gardée : photos oubliées', async () => {
    prefs.clear(); oubliees.length = 0;
    await ajouterPhotos([ph('d', '11:00'), ph('e', '11:05')]);
    await rattacher(8);
    await finirTri(8, 'envoyees');
    expect(await lirePhotos()).toEqual([]);
    expect(oubliees).toEqual([]);
    await ajouterPhotos([ph('f', '12:00')]);
    await rattacher(null);
    expect(await lirePhotos()).toEqual([]);
    expect(oubliees).toEqual(['f']);
  });

  it('dans l’ordre de la trace, sans lieu à la fin par l’heure', () => {
    const ligne: [number, number][] = [[6.0, 45.0], [6.1, 45.0], [6.2, 45.0]];
    const l = [{ ...ph('fin', '09:00', 6.2, 45.0), trace: 1 }, { ...ph('sans', '08:00'), trace: 1 }, { ...ph('debut', '10:00', 6.0, 45.0), trace: 1 }];
    expect(dansLOrdre(l, ligne).map((p) => p.id)).toEqual(['debut', 'fin', 'sans']);
  });

  it('propose les sorties dont les dates couvrent le jour (un week-end compris), la plus courte d’abord', () => {
    const s = (id: string, debut: string, fin: string) => ({ id, debut, fin } as Sortie);
    const l = [s('we', '2026-12-04', '2026-12-06'), s('jour', '2026-12-04', '2026-12-04'), s('avant', '2026-11-28', '2026-11-29')];
    expect(sortiesDuJour(l, '2026-12-05').map((x) => x.id)).toEqual(['we']);
    expect(sortiesDuJour(l, '2026-12-04').map((x) => x.id)).toEqual(['jour', 'we']);
    expect(jourDeLaTrace([{ ...ph('x', '15:00'), trace: 1 }], 1)).toBe('2026-12-04');
  });
});
