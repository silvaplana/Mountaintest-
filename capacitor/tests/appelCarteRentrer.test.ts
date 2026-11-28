// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

// 🗺 Journal de Seb, 28/11 : après une négociation ratée puis une reconnexion, chaque envoi échouait (« PC manager is
// closed ») et la carte ne repartait plus. Celui qui montre sort de la salle et y rentre, sans arrêter sa carte.
let salles = 0;
let casse = false;
vi.mock('livekit-client', () => {
  class Room {
    remoteParticipants = new Map();
    localParticipant = {
      identity: 'seb', setMicrophoneEnabled: vi.fn(),
      publishData: vi.fn(async () => { if (casse) throw new Error('PC manager is closed'); }),
    };
    constructor() { salles++; }
    on() { return this; }
    connect = vi.fn(async () => undefined);
    disconnect = vi.fn(async () => undefined);
    startAudio = vi.fn(async () => undefined);
  }
  return { Room, RoomEvent: {}, Track: { Kind: {} }, LogLevel: { warn: 3 }, setLogExtension: () => undefined };
});
const api = vi.fn(async () => ({ id: 'm1', url: 'wss://x', jeton: 'j' }));
vi.mock('../src/compte/auth', () => ({ api: (...a: unknown[]) => (api as (...x: unknown[]) => unknown)(...a) }));
vi.mock('../src/buddies/store', () => ({ envoyerMessage: vi.fn(), synchroniser: vi.fn(async () => []) }));

describe('connexion cassée pendant que je montre ma carte', () => {
  it('rentre dans la même salle après 3 envois en échec, et la carte reste montrée', async () => {
    const { proposerMaCarte, appelEnCours, envoyerCarte, raccrocher } = await import('../src/buddies/appel');
    await proposerMaCarte({ groupe: 'g1' }, 'Jacqueline', async () => 'm1');
    expect(salles).toBe(1);
    casse = true;
    const vue = { carte: { c: [6, 45] as [number, number], z: 12, b: 0, p: 0, fond: 'auto' } };
    for (let i = 0; i < 3; i++) envoyerCarte(vue);
    casse = false;
    await vi.waitFor(() => expect(salles).toBe(2));
    await vi.waitFor(() => expect(appelEnCours()?.jeMontre).toBe(true));
    expect(appelEnCours()?.carte).toBe('m1');
    expect(api.mock.calls.filter((c) => (c as unknown[])[1] === '/cartes/m1').length).toBe(2);
    await raccrocher();
  });
});
