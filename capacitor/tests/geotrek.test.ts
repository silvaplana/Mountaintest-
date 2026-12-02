import { describe, expect, it } from 'vitest';
import { geotrekRoute } from '../src/topos/geotrek';
import { vgpxRoute } from '../src/topos/visugpx';
import { srcKey, srcLabel, srcLink, toggleSource } from '../src/topos/sources';

const row = { id: 'ecrins:5', titre: 'Lac', description: 'Joli lac', distance_m: 8200, denivele_m: 640.4, duree: '3 h 30',
  nature: 'rando' as const, source: 'Geotrek · Écrins', lien: 'https://destination.ecrins-parcnational.fr/trek/5-lac', lat: 44.8, lon: 6.3 };

describe('Geotrek', () => {
  it('présente un itinéraire comme les autres sources, marqué de son territoire', () => {
    const r = geotrekRoute(row);
    expect(r.id).toBeLessThan(0);
    expect(r.heightUpM).toBe(640);
    expect(r.bike).toBeUndefined();
    expect(srcLabel(r)).toBe('Geotrek · Écrins');
    expect(srcLink(r).url).toBe(row.lien);
    expect(srcKey(r)).toBe('geotrek');
  });
  it('garde la nature vélo pour le filtre des modes', () => {
    expect(geotrekRoute({ ...row, nature: 'gravel' }).bike).toBe('gravel');
  });
  it('ne croise pas un circuit VisuGPX de même identifiant', () => {
    const v = vgpxRoute({ id: 'ecrins:5', titre: '', description: '', distance_m: null, denivele_m: null, duree: '', lat: 0, lon: 0 });
    expect(geotrekRoute(row).id).not.toBe(v.id);
    expect(srcLabel(v)).toBe('VisuGPX');
  });
  it('masque puis remet une source', () => {
    const h = toggleSource([], 'c2c');
    expect(h).toEqual(['c2c']);
    expect(toggleSource(h, 'c2c')).toEqual([]);
  });
});

import { inBox, mayCross, searchArea } from '../src/C2cPanel';
describe('zone cherchée', () => {
  it('donne la taille de l’écran en km', () => {
    const t = searchArea([5.5, 43.1, 5.7, 43.3]);
    expect(t).toContain("l'écran, 16 × 22 km");
    expect(t).toContain('25 km autour du centre');
  });
  it('ne garde que les départs dans l’écran (liste et carte au même nombre)', () => {
    const b: [number, number, number, number] = [5.5, 43.1, 5.7, 43.3];
    expect(inBox({ lon: 5.6, lat: 43.2 }, b)).toBe(true);
    expect(inBox({ lon: 5.8, lat: 43.2 }, b)).toBe(false);
    expect(inBox({ lon: 5.6, lat: 43.35 }, b)).toBe(false);
  });
  it('vérifie le tracé des itinéraires partis assez près de l’écran pour y entrer', () => {
    const b: [number, number, number, number] = [5.5, 43.1, 5.7, 43.3];
    // Départ à environ 8 km à l'est de l'écran.
    expect(mayCross({ lon: 5.8, lat: 43.2, lengthM: 30000 }, b)).toBe(true);
    expect(mayCross({ lon: 5.8, lat: 43.2, lengthM: 10000 }, b)).toBe(false);
    expect(mayCross({ lon: 5.6, lat: 43.2, lengthM: 30000 }, b)).toBe(false); // déjà dans l'écran
  });
});

import { isCovered } from '../src/C2cPanel';
describe('Rechercher ici', () => {
  const s: [number, number, number, number] = [5.5, 43.1, 5.7, 43.3];
  it('grisé tant que le centre reste dans la zone cherchée', () => {
    expect(isCovered(s, [5.55, 43.15, 5.75, 43.35])).toBe(true);
  });
  it('actif quand le centre sort de la zone', () => {
    expect(isCovered(s, [5.7, 43.1, 5.9, 43.3])).toBe(false);
  });
  it('actif quand on a beaucoup dézoomé', () => {
    expect(isCovered(s, [5.3, 42.9, 5.9, 43.5])).toBe(false);
  });
});
