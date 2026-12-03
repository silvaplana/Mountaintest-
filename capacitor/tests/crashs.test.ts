import { describe, expect, it, vi } from 'vitest';

// Un faux disque du téléphone (Filesystem) et un faux serveur.
const disque = new Map<string, string>();
const envois: { texte: string; resume: string }[] = [];
let reseau = false;
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Data: 'DATA' }, Encoding: { UTF8: 'utf8' },
  Filesystem: {
    writeFile: vi.fn(async ({ path, data }: { path: string; data: string }) => { disque.set(path, data); }),
    readdir: vi.fn(async ({ path }: { path: string }) => ({ files: [...disque.keys()].filter((k) => k.startsWith(`${path}/`)).map((k) => ({ name: k.slice(path.length + 1) })) })),
    readFile: vi.fn(async ({ path }: { path: string }) => ({ data: disque.get(path) })),
    deleteFile: vi.fn(async ({ path }: { path: string }) => { disque.delete(path); }),
  },
}));
vi.mock('../src/compte/auth', () => ({
  connecte: () => true, suivre: () => () => undefined,
  api: vi.fn(async (_m: string, _c: string, corps: { texte: string; resume: string }) => {
    if (!reseau) throw new Error('Pas de réseau');
    envois.push(corps); return { ok: true };
  }),
}));

describe('💥 rapports de plantage', () => {
  it("écrit le rapport sur le téléphone, puis l'envoie et l'efface quand le réseau revient", async () => {
    const { noterCrash, envoyerCrashs } = await import('../src/crashs');
    const { noter } = await import('../src/buddies/journal');
    noter('ouverture de la carte');
    await noterCrash(new TypeError("Cannot read properties of undefined (reading 'nom')"), 'écran');
    await noterCrash(new TypeError("Cannot read properties of undefined (reading 'nom')"), 'écran'); // une seule fois
    expect(disque.size).toBe(1);
    const texte = [...disque.values()][0];
    expect(texte).toMatch(/^Résumé : TypeError: Cannot read/);
    expect(texte).toContain('ouverture de la carte');
    // Sans réseau : il attend sur le téléphone.
    await envoyerCrashs().catch(() => undefined);
    expect(disque.size).toBe(1);
    // Un plantage Android écrit par Crashs.java part aussi.
    disque.set('crashs/crash-1-java.txt', 'Résumé : IllegalStateException: boum\nNature : java');
    reseau = true;
    await envoyerCrashs();
    expect(disque.size).toBe(0);
    expect(envois.map((e) => e.resume)).toEqual(['IllegalStateException: boum', "TypeError: Cannot read properties of undefined (reading 'nom')"]);
  });
});
