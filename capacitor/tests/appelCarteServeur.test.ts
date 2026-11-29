// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

// 🗺 Seb, 29/11 : « Montrer ma carte » hors appel par REST + SSE. Celui qui montre envoie par POST ; celui qui suit
// lit l'état complet en arrivant et à chaque reconnexion du flux, et reçoit les morceaux par le flux entre-temps.
vi.mock('livekit-client', () => ({ Room: class {}, RoomEvent: {}, Track: { Kind: {} }, LogLevel: { warn: 3 }, setLogExtension: () => undefined }));
const seb = { id: 'seb', pseudo: 'Sébastien' }, julie = { id: 'julie', pseudo: 'Julie' };
const vue = (z: number, n: number) => ({ carte: { c: [6, 45] as [number, number], z, b: 0, p: 0, fond: 'auto' }, s: 1000, n });
let moi = seb;
let etatServeur: { messages: unknown[]; par: typeof seb | null; doigts: unknown[] } = { messages: [], par: null, doigts: [] };
const api = vi.fn(async (_m: string, chemin: string, _corps?: unknown): Promise<unknown> => {
  if (chemin === '/cartes/m1') return { id: 'm1', mode: 'sse', moi };
  if (chemin === '/cartes/m1/etat' && _m === 'GET') return etatServeur;
  return { ok: true };
});
vi.mock('../src/compte/auth', () => ({ api: (...a: [string, string, unknown?]) => api(...a) }));
vi.mock('../src/buddies/store', () => ({ envoyerMessage: vi.fn(), synchroniser: vi.fn(async () => []) }));
type Ecoute = { evenement: (ev: Record<string, unknown>) => void; ouvert: () => void };
const ecoutes = new Set<Ecoute>();
vi.mock('../src/buddies/evenements', () => ({ ecouterFlux: (e: Ecoute) => { ecoutes.add(e); return () => { ecoutes.delete(e); }; } }));

describe('carte montrée par le serveur', () => {
  it('celui qui montre : chaque morceau part par POST, sans salle LiveKit ; la fin aussi', async () => {
    moi = seb;
    const { proposerMaCarte, appelEnCours, envoyerCarte, montrerMaCarte } = await import('../src/buddies/appel');
    await proposerMaCarte({ groupe: 'g1' }, 'Julie', async () => 'm1');
    expect(appelEnCours()?.jeMontre).toBe(true);
    envoyerCarte({ carte: vue(12, 0).carte });
    const posts = () => api.mock.calls.filter(([m, c]) => m === 'POST' && c === '/cartes/m1/etat').map(([, , b]) => b as Record<string, unknown>);
    await vi.waitFor(() => expect(posts().some((b) => 'carte' in b)).toBe(true));
    montrerMaCarte(false);
    await vi.waitFor(() => expect(posts().some((b) => 'carteFin' in b)).toBe(true));
    expect(appelEnCours()).toBeNull();
    expect(api.mock.calls.some(([, c]) => c === '/cartes/m1/quitter')).toBe(true);
  });

  it('celui qui suit : lit tout en arrivant, reçoit par le flux, relit à la reconnexion, s’arrête à la fin', async () => {
    moi = julie; api.mockClear();
    etatServeur = { messages: [vue(12, 5)], par: seb, doigts: [] };
    const { suivreUneCarte, appelEnCours, suivreCartes } = await import('../src/buddies/appel');
    const zooms: number[] = [];
    const stop = suivreCartes((m) => { if ('carte' in m) zooms.push(m.carte.z); }, () => undefined);
    await suivreUneCarte('m1', { groupe: 'g1' }, 'Sébastien');
    expect(appelEnCours()?.suit?.id).toBe('seb');
    expect(zooms).toEqual([12]);
    // Par le flux, avec la donnée ; un vieux morceau arrivé en retard est jeté.
    ecoutes.forEach((e) => e.evenement({ type: 'carte', carte: 'm1', de: seb, m: vue(13, 6) }));
    ecoutes.forEach((e) => e.evenement({ type: 'carte', carte: 'm1', de: seb, m: vue(11, 4) }));
    expect(zooms).toEqual([12, 13]);
    // Le flux s'est coupé et rouvert : ce qui est passé pendant la coupure arrive par la relecture.
    etatServeur = { messages: [vue(15, 9)], par: seb, doigts: [] };
    ecoutes.forEach((e) => e.ouvert());
    await vi.waitFor(() => expect(zooms).toEqual([12, 13, 15]));
    // Le serveur rend les morceaux avec `s` et `n` en tête (Pydantic) : chaque nature garde son propre numéro, une vue
    // n'est pas jetée parce que des traces plus récentes sont passées avant (banc, 29/11).
    ecoutes.forEach((e) => e.evenement({ type: 'carte', carte: 'm1', de: seb, m: { s: 1000, n: 12, traces: [] } }));
    ecoutes.forEach((e) => e.evenement({ type: 'carte', carte: 'm1', de: seb, m: { s: 1000, n: 11, carte: vue(16, 11).carte } }));
    expect(zooms).toEqual([12, 13, 15, 16]);
    ecoutes.forEach((e) => e.evenement({ type: 'carte', carte: 'm1', de: seb, m: { carteFin: true, s: 1000, n: 20 } }));
    await vi.waitFor(() => expect(appelEnCours()).toBeNull());
    expect(ecoutes.size).toBe(0);
    stop();
  });
});
