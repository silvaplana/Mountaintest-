import { describe, expect, it, vi } from 'vitest';
import { auPlus } from '../src/signaler';

describe('signaler un souci : la capture ne bloque jamais la fenêtre (Seb, 3/12)', () => {
  it('rend la capture si elle arrive à temps, sinon le secours', async () => {
    vi.useFakeTimers();
    const jamais = new Promise<string>(() => {});
    const r = auPlus(jamais, 2500, 'trop long');
    await vi.advanceTimersByTimeAsync(2500);
    await expect(r).resolves.toBe('trop long');
    await expect(auPlus(Promise.resolve('photo'), 2500, 'trop long')).resolves.toBe('photo');
    vi.useRealTimers();
  });
});
