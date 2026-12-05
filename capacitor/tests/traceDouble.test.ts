// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { _reinitialiser as reinitCompte, ecrire as ecrireCompte } from '../src/compte/auth';
import { _reinitialiser, dejaPartagee, lire, partagerTrace, synchroniser, vue } from '../src/buddies/store';

const ligne: [number, number][] = [[6.7, 44.65], [6.71, 44.66]];
const sortie = { id: 's', groupe: 'g', nom: 'Ristolas', photo: null, debut: '2027-01-24', fin: '2027-01-25', lieu: '', modifie_le: '', participants: [], invitations: [] };
const trace = (par: string) => ({ id: `t-${par}`, sortie: 's', groupe: null, nom: 'aiguille lauze', ligne, mot: '', cree_le: '',
  par: { id: par, pseudo: par, photo: null } });

beforeEach(async () => {
  localStorage.clear(); reinitCompte(); _reinitialiser(); vi.unstubAllGlobals();
  ecrireCompte({ refresh: 'R', access: 'A', accessExp: Date.now() + 3600e3, config: { logto: 'https://auth.test', ressource: 'r', appId: 'a' },
    profil: { id: 'u-ben', email: 'ben@exemple.fr', pseudo: 'Ben', photo: null } });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ curseur: 'c', moi: 'u-ben', ids: [], groupes: [],
    ids_sorties: ['s'], sorties: [sortie], ids_traces: ['t-u-ben'], traces: [trace('u-ben')], refus: [] }), { status: 200 })));
  await synchroniser();
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
});

describe('pas deux fois la même trace dans une sortie (Seb, 3/12)', () => {
  it('la trace déjà associée n’est pas renvoyée, une autre si', () => {
    partagerTrace('aiguille lauze', ligne, '', { sorties: ['s'], groupes: [] });
    partagerTrace('Aiguille Lauze', [...ligne, [6.71, 44.66]], '', { sorties: ['s'], groupes: [] });
    expect(lire().attente).toHaveLength(0);
    partagerTrace('Le Roux', [[6.7, 44.65], [6.8, 44.7]], '', { sorties: ['s'], groupes: ['g'] });
    expect(lire().attente).toHaveLength(2);
    // Hors ligne, deux appuis de suite : une seule part.
    partagerTrace('Col Girardin', ligne.map(([x, y]) => [x + 1, y]), '', { sorties: ['s'], groupes: [] });
    partagerTrace('Col Girardin', ligne.map(([x, y]) => [x + 1, y]), '', { sorties: ['s'], groupes: [] });
    expect(vue(lire()).traces.filter((t) => t.nom === 'Col Girardin')).toHaveLength(1);
  });
});

describe('partager une trace : où elle est déjà (Seb, 5/12 : « elle n’apparaît pas dans le chat »)', () => {
  it('dit les discussions où la même trace est déjà, pour que le panneau l’affiche', () => {
    expect([...dejaPartagee('Aiguille Lauze', ligne)]).toEqual(['s']);
    expect(dejaPartagee('Le Roux', [[6.7, 44.65], [6.8, 44.7]]).size).toBe(0);
  });
  it('à une personne : la trace va dans la discussion à deux et apparaît dans son fil', async () => {
    const { fil } = await import('../src/buddies/messages');
    partagerTrace('Le Roux', [[6.7, 44.65], [6.8, 44.7]], '', { sorties: [], groupes: ['duo-julie'] });
    const v = vue(lire());
    expect(fil({ groupe: 'duo-julie' }, v.messages, v.traces, v.hebergements).map((b) => b.genre)).toEqual(['trace']);
    expect(dejaPartagee('Le Roux', [[6.7, 44.65], [6.8, 44.7]]).has('duo-julie')).toBe(true);
  });
});
