// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

// 🗺 Seb, 28/11 : « Montrer ma carte » sans appel, la carte de Jacqueline ne bougeait pas. La salle muette passait
// « en ligne » avant d'être connectée : le premier envoi partait trop tôt, LiveKit l'accrochait à une connexion
// abandonnée, et tous les envois suivants échouaient 15 s plus tard (« could not establish Publisher connection »).
let finConnexion: () => void = () => undefined;
const publies: string[] = [];
vi.mock('livekit-client', () => {
  class Room {
    remoteParticipants = new Map();
    localParticipant = { setMicrophoneEnabled: vi.fn(), publishData: vi.fn(async (d: Uint8Array) => { publies.push(new TextDecoder().decode(d)); }) };
    on() { return this; }
    connect() { return new Promise<void>((ok) => { finConnexion = ok; }); }
    disconnect = vi.fn(async () => undefined);
    startAudio = vi.fn(async () => undefined);
  }
  return { Room, RoomEvent: {}, Track: { Kind: {} }, LogLevel: { warn: 3 }, setLogExtension: () => undefined };
});
vi.mock('../src/compte/auth', () => ({ api: vi.fn(async () => ({ id: 'm1', url: 'wss://x', jeton: 'j' })) }));
vi.mock('../src/buddies/store', () => ({ envoyerMessage: vi.fn(), synchroniser: vi.fn(async () => []) }));

describe('montrer ma carte sans appel', () => {
  it("n'envoie rien avant que la salle soit connectée, puis envoie tout de suite", async () => {
    const { proposerMaCarte, appelEnCours, envoyerCarte, suivreCartes, raccrocher } = await import('../src/buddies/appel');
    const vue = { carte: { c: [6, 45] as [number, number], z: 12, b: 0, p: 0, fond: 'auto' } };
    const stop = suivreCartes(() => undefined, () => envoyerCarte(vue)); // comme CarteSuivie : tout repart quand on arrive
    const p = proposerMaCarte({ groupe: 'g1' }, 'Jacqueline', async () => 'm1');
    await vi.waitFor(() => expect(appelEnCours()?.jeMontre).toBe(true));
    envoyerCarte(vue); // CarteSuivie envoie dès que « je montre » s'allume
    envoyerCarte({ traces: [] });
    expect(publies).toEqual([]);
    finConnexion();
    await p;
    expect(publies.some((x) => x.includes('"carte"'))).toBe(true);
    stop();
    await raccrocher();
  });
});
