// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

// 🗺 Seb, 28/11 : la carte de Jacqueline « décrochait » quand le téléphone de Seb se reconnectait, et ne reprenait
// jamais : après 15 s de silence, elle quittait la salle. Maintenant elle attend, et la carte suivante fait resuivre.
const seb = { identity: 'seb', name: 'Sébastien' };
vi.mock('livekit-client', () => {
  class Room {
    remoteParticipants = new Map([['seb', seb]]);
    localParticipant = { identity: 'jac', setMicrophoneEnabled: vi.fn(), publishData: vi.fn(async () => undefined) };
    on() { return this; }
    connect = vi.fn(async () => undefined);
    disconnect = vi.fn(async () => undefined);
    startAudio = vi.fn(async () => undefined);
  }
  return { Room, RoomEvent: {}, Track: { Kind: {} }, LogLevel: { warn: 3 }, setLogExtension: () => undefined };
});
vi.mock('../src/compte/auth', () => ({ api: vi.fn(async () => ({ id: 'm1', url: 'wss://x', jeton: 'j' })) }));
vi.mock('../src/buddies/store', () => ({ envoyerMessage: vi.fn(), synchroniser: vi.fn(async () => []) }));

describe('carte suivie hors appel : silence', () => {
  it('reste dans la salle après 15 s de silence, puis resuit à la carte suivante', async () => {
    vi.useFakeTimers();
    const { suivreUneCarte, appelEnCours, _recevoirCarte, raccrocher } = await import('../src/buddies/appel');
    const vue = (n: number) => ({ carte: { c: [6, 45] as [number, number], z: 12, b: 0, p: 0, fond: 'auto' }, s: 1000, n });
    await suivreUneCarte('m1', { groupe: 'g1' }, 'Sébastien');
    _recevoirCarte(vue(1), { id: 'seb', pseudo: 'Sébastien' });
    expect(appelEnCours()?.suit?.id).toBe('seb');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(appelEnCours()?.muette).toBe(true); // toujours dans la salle
    expect(appelEnCours()?.suit).toBeNull();
    _recevoirCarte(vue(2), { id: 'seb', pseudo: 'Sébastien' });
    expect(appelEnCours()?.suit?.id).toBe('seb');
    await raccrocher();
    vi.useRealTimers();
  });
});
