// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** 📰 Actus du Super User (Seb, 30/11) : « Ne plus me la montrer », date de fin, nouvel accueil qui revient. */
describe('actus', () => {
  beforeEach(() => { localStorage.clear(); vi.resetModules(); });
  const demain = () => { const d = new Date(); d.setDate(d.getDate() + 1); return d.toLocaleDateString('sv-SE'); };
  const hier = () => { const d = new Date(); d.setDate(d.getDate() - 1); return d.toLocaleDateString('sv-SE'); };
  const a = (id: string, jusqu_au: string | null, accueil = false) => ({ id, texte: id, accueil, publiee_le: new Date().toISOString(), jusqu_au });

  it('montre les actus en cours, pas celles finies ni masquées', async () => {
    const m = await import('../src/actus');
    localStorage.setItem('actus', JSON.stringify({ accueil: null, actus: [a('x', demain()), a('y', hier()), a('z', demain())] }));
    expect(m.actusAMontrer().map((x) => x.id)).toEqual(['x', 'z']);
    m.masquer('x');
    expect(m.actusAMontrer().map((x) => x.id)).toEqual(['z']);
  });

  it("l'accueil revient à chaque ouverture jusqu'à « Ne plus me la montrer », puis revient avec un nouveau texte", async () => {
    const acc = await import('../src/Accueil');
    const m = await import('../src/actus');
    expect(acc.accueilAOuvrir()).toBe(true);
    m.masquer(m.idAccueil());
    expect(acc.accueilAOuvrir()).toBe(false);
    localStorage.setItem('actus', JSON.stringify({ accueil: a('nouveau', null, true), actus: [] }));
    expect(acc.accueilAOuvrir()).toBe(true);
    acc.choisirAideAOuverture(false);
    expect(acc.aideAOuverture()).toBe(false);
  });

  it("qui avait décoché « Afficher l'aide à l'ouverture » ne revoit pas l'accueil d'origine", async () => {
    localStorage.setItem('accueilToujours', '0');
    const acc = await import('../src/Accueil');
    expect(acc.accueilAOuvrir()).toBe(false);
  });
});
