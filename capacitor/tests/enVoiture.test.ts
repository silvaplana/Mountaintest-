import { describe, expect, it } from 'vitest';
import { enVoiture } from '../src/buddies/enVoiture';

// 1 km vers le nord ≈ 0,008993° de latitude.
const KM = 0.008993;
const fix = (km: number, min: number) => ({ lat: 45 + km * KM, lon: 6, t: min * 60_000 });

describe('enVoiture', () => {
  it('voit la voiture après deux trajets de 5 min au-dessus de 50 km/h', () => {
    expect(enVoiture([fix(0, 0), fix(6, 5), fix(12, 10)])).toBe(true); // 72 km/h
  });
  it('dans le doute, non', () => {
    expect(enVoiture([fix(0, 0), fix(6, 5)])).toBe(false); // un seul trajet
    expect(enVoiture([fix(0, 0), fix(1, 5), fix(7, 10)])).toBe(false); // 12 puis 72 km/h : pas soutenu
    expect(enVoiture([fix(0, 0), fix(3.5, 5), fix(7, 10)])).toBe(false); // 42 km/h, une descente à vélo
    expect(enVoiture([fix(0, 0), fix(1, 0.5), fix(2, 1)])).toBe(false); // trajets trop courts (saut du GPS)
    expect(enVoiture([fix(0, 0), fix(30, 25), fix(60, 50)])).toBe(false); // trajets trop longs
  });
});
