import { describe, expect, it } from 'vitest';
import { avecVraisNoms, type Etat } from './store';

describe('vrais noms pour le Super User (Seb, 5/12)', () => {
  const l = [{ id: 'a', pseudo: 'jujul', photo: null }, { id: 'b', pseudo: 'Luc', photo: null }];
  it('remplace le surnom par « Prénom Nom (surnom) » quand le serveur l’envoie', () => {
    const e = { vrais_noms: { a: 'Julie Martin (jujul)' } } as unknown as Etat;
    expect(avecVraisNoms(l, e).map((b) => b.pseudo)).toEqual(['Julie Martin (jujul)', 'Luc']);
  });
  it('ne change rien pour les autres (rien reçu du serveur)', () => {
    expect(avecVraisNoms(l, {} as Etat)).toBe(l);
  });
});
