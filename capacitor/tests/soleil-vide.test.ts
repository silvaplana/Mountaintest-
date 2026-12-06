import { describe, expect, it, vi } from 'vitest';

// Disque du téléphone simulé : une tuile déjà gardée vide (réponse 204 d'avant le calcul).
const disque = new Map<string, ArrayBuffer>();
vi.mock('../src/tiles/offlineStore', () => ({
  getTileStore: async () => ({
    read: async (t: { z: number; x: number; y: number }) => disque.get(`${t.z}/${t.x}/${t.y}`) ?? null,
    put: async (t: { z: number; x: number; y: number }, b: ArrayBuffer) => { disque.set(`${t.z}/${t.x}/${t.y}`, b); },
    flushIndex: async () => {},
  }),
}));

import { loadSoleilTile } from '../src/shade/soleil';

describe('carte Ensoleillement : tuile vide', () => {
  it('une tuile gardée vide (pas encore calculée) est redemandée au serveur', async () => {
    disque.set('13/4239/2946', new ArrayBuffer(0));
    const appels: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { appels.push(url); return new Response(null, { status: 204 }); });
    await loadSoleilTile('energie', 1, { z: 13, x: 4239, y: 2946 });
    expect(appels).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it('204 : pas gardé sur le disque, pour reprendre la tuile une fois calculée', async () => {
    disque.clear();
    vi.stubGlobal('fetch', async () => new Response(null, { status: 204 }));
    expect(await loadSoleilTile('duree', 2, { z: 13, x: 1, y: 1 })).toBeNull();
    expect(disque.size).toBe(0);
    vi.unstubAllGlobals();
  });
});
