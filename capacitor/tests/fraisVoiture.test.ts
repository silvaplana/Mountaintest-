// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { enEuros, frais100, PRIX_DEFAUT, prixEnergie } from '../src/travel/frais';

describe('Frais de ma voiture aux 100 km (Seb, 5/12)', () => {
  beforeEach(() => localStorage.clear());

  it('conso × prix, plus le pourcentage d’usure (0 % par défaut)', () => {
    expect(frais100(6.8, 1.75)).toBe(11.9);
    expect(frais100(6.8, 1.75, 20)).toBe(14.28);
    expect(enEuros(11.9)).toBe('11,90 €');
  });

  it('prix moyens des données publiques, gardés une journée', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ results: [{ gazole: 1.6234, e10: 1.7111, gpl: 0.99 }] })));
    const p = await prixEnergie(1000, f as unknown as typeof fetch);
    expect(p).toEqual({ essence: 1.71, hybride: 1.71, diesel: 1.62, gpl: 0.99, electrique: PRIX_DEFAUT.electrique });
    await prixEnergie(1000 + 3600_000, f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('sans réseau : les derniers prix connus, sinon les prix de secours', async () => {
    const panne = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    expect(await prixEnergie(0, panne as unknown as typeof fetch)).toEqual(PRIX_DEFAUT);
    const ok = vi.fn(async () => new Response(JSON.stringify({ results: [{ gazole: 1.5, e10: 1.8, gpl: 1.1 }] })));
    await prixEnergie(0, ok as unknown as typeof fetch);
    expect((await prixEnergie(2 * 24 * 3600_000, panne as unknown as typeof fetch)).diesel).toBe(1.5);
  });
});
