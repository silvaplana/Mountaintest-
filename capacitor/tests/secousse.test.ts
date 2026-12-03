import { describe, expect, it } from 'vitest';
import { mesure, pics0, SEUIL } from '../src/secousse';

describe('secouer pour signaler un souci (Seb, 3/12)', () => {
  const fort = SEUIL + 3;
  it('trois secousses franches en moins de 2 s déclenchent, une ou deux non', () => {
    const p = pics0();
    expect(mesure(p, fort, 1000)).toBe(false);
    expect(mesure(p, fort, 1400)).toBe(false);
    expect(mesure(p, fort, 1800)).toBe(true);
  });
  it('des secousses molles ou trop espacées ne déclenchent pas', () => {
    const p = pics0();
    expect([1000, 1400, 1800].map((t) => mesure(p, SEUIL - 5, t))).toEqual([false, false, false]);
    expect([5000, 6500, 8000].map((t) => mesure(p, fort, t))).toEqual([false, false, false]);
  });
  it('un même choc compté une fois, et 10 s de repos après un déclenchement', () => {
    const p = pics0();
    expect([1000, 1100, 1200].map((t) => mesure(p, fort, t)).some(Boolean)).toBe(false);
    expect([1500, 1900].map((t) => mesure(p, fort, t)).at(-1)).toBe(true);
    expect([3000, 3400, 3800].map((t) => mesure(p, fort, t)).some(Boolean)).toBe(false);
  });
});
