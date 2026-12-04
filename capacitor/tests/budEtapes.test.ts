import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('@capacitor/preferences', () => ({ Preferences: { get: async () => ({ value: null }) } }));
vi.mock('../src/compte/auth', async (orig) => ({ ...(await orig<typeof import('../src/compte/auth')>()), jetonAcces: async () => 'JETON' }));
import { demander } from '../src/buddies/bud';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('Bud dit où il en est', () => {
  it('lit l’étape toutes les 2 s pendant qu’il réfléchit, puis s’arrête', async () => {
    vi.useFakeTimers();
    let fini: (v: Response) => void = () => undefined;
    const corps: Record<string, unknown>[] = [];
    const fetchMock = vi.fn((url: string, o: { body: string }) => {
      corps.push(JSON.parse(o.body));
      if (url.endsWith('/bud-etat')) return Promise.resolve(new Response(JSON.stringify({ etape: 'je mesure les traces : 5 / 12' })));
      return new Promise<Response>((r) => { fini = r; });
    });
    vi.stubGlobal('fetch', fetchMock);
    const etapes: string[] = [];
    const p = demander('Bud, une rando ?', 'contexte', (e) => etapes.push(e));
    await vi.advanceTimersByTimeAsync(4100);
    expect(etapes).toEqual(['je mesure les traces : 5 / 12', 'je mesure les traces : 5 / 12']);
    const suivi = corps[0].suivi;
    expect(typeof suivi).toBe('string');
    expect(corps[0].jeton).toBe('JETON');
    expect(corps[1]).toEqual({ suivi });
    fini(new Response(JSON.stringify({ texte: 'Voilà', itineraires: [] })));
    expect((await p).texte).toBe('Voilà');
    const n = fetchMock.mock.calls.length;
    await vi.advanceTimersByTimeAsync(6000);
    expect(fetchMock.mock.calls.length).toBe(n);
  });
});
