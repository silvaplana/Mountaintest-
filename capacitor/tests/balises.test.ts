import { describe, expect, it } from 'vitest';
import { baliseRoute, komootLink, niveauNom, osmLink, titreBalise, toggleNiveau } from '../src/topos/balises';
import { geotrekRoute } from '../src/topos/geotrek';
import { srcKey, srcLabel, srcLink, SOURCES } from '../src/topos/sources';

const row = { id: 123, act: 'rando' as const, niveau: 1 as const, nom: "Tour de l'Oisans et des Écrins", ref: 'GR 54', reseau: 'nwn',
  symbole: 'red:white:red_bar', couleur: '', description: '', site: '', boucle: true, distance_m: 176000, lat: 44.9, lon: 6.3 };

describe('itinéraires balisés OpenStreetMap', () => {
  it('présente un GR comme les autres sources, marqué « Balisé »', () => {
    const r = baliseRoute(row);
    expect(r.id).toBeLessThan(0);
    expect(r.title).toBe("GR 54 · Tour de l'Oisans et des Écrins");
    expect(r.rating).toBe('GR · boucle');
    expect(r.lengthM).toBe(176000);
    expect(r.bike).toBeUndefined();
    expect(srcLabel(r)).toBe('Balisé');
    expect(srcKey(r)).toBe('osm');
    expect(srcLink(r)).toEqual({ url: 'https://www.openstreetmap.org/relation/123', label: 'Voir sur OpenStreetMap' });
    expect(SOURCES.map((s) => s.name)).toContain('Balisés');
  });
  it('ne répète pas le numéro déjà dans le nom, et nomme un itinéraire sans nom', () => {
    expect(titreBalise('GR 5 Grande Traversée', 'GR 5')).toBe('GR 5 Grande Traversée');
    expect(titreBalise('', 'PR 12')).toBe('PR 12');
    expect(titreBalise('', '')).toBe('Itinéraire balisé');
  });
  it('range VTT et vélo dans leur mode, et le ski de rando à part', () => {
    expect(baliseRoute({ ...row, act: 'vtt', niveau: 3 }).bike).toBe('vtt');
    expect(baliseRoute({ ...row, act: 'velo', niveau: 2 }).bike).toBe('route');
    expect(baliseRoute({ ...row, act: 'velo', niveau: 2, boucle: false }).rating).toBe('Régional');
    expect(baliseRoute({ ...row, act: 'ski', boucle: false }).rating).toBe('Ski de rando');
  });
  it('nomme les niveaux des pastilles', () => {
    expect([1, 2, 3].map((n) => niveauNom(n as 1 | 2 | 3, 'rando', true))).toEqual(['GR', 'GR de Pays', 'Petites randos']);
    expect([1, 2, 3].map((n) => niveauNom(n as 1 | 2 | 3, 'velo', true))).toEqual(['Grands itinéraires', 'Régionaux', 'Locaux']);
  });
  it('masque puis remet un niveau', () => {
    const h = toggleNiveau([], 3);
    expect(h).toEqual([3]);
    expect(toggleNiveau(h, 3)).toEqual([]);
  });
  it('ne croise pas un itinéraire Geotrek', () => {
    const g = geotrekRoute({ id: '123', titre: '', description: '', distance_m: null, denivele_m: null, duree: '', nature: 'rando',
      source: 'Geotrek', lien: '', lat: 0, lon: 0 });
    expect(baliseRoute(row).id).not.toBe(g.id);
  });
  it('ouvre OpenStreetMap sur une voie seule (ski) et Komoot à l’endroit de la carte', () => {
    expect(osmLink('-77')).toBe('https://www.openstreetmap.org/way/77');
    expect(komootLink(44.912345, 6.3, 12.6)).toBe('https://www.komoot.com/plan/@44.91235,6.30000,13z');
  });
});
