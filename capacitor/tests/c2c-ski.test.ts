import { describe, expect, it } from 'vitest';
import { enItalie, estZoneItalie, ficheItiDe, itiDe, sommetDuTitre, sortieDe, zoneDe } from '../src/ski/c2cSki';
import { toMercator } from '../src/topos/c2c';
import { chercherSur } from '../src/Ailleurs';

const geom = (lon: number, lat: number) => JSON.stringify({ type: 'Point', coordinates: toMercator(lon, lat) });

describe('Camptocamp en ski de rando (Italie)', () => {
  it('zones italiennes', () => {
    expect(zoneDe(7.25, 45.75)).toBe("Vallée d'Aoste");
    expect(zoneDe(6.3, 44.9)).toBeNull(); // Écrins : skitour
    expect(estZoneItalie("Vallée d'Aoste")).toBe(true);
    expect(estZoneItalie('Ecrins')).toBe(false);
  });
  it('une sortie devient une ligne de la liste, numéro négatif', () => {
    const o = sortieDe({ document_id: 1234, date_start: '2026-12-01', locales: [{ lang: 'fr', title: 'Mont Fallère : versant S' }],
      geometry: { geom: geom(7.2, 45.78) }, elevation_max: 3061, height_diff_up: 1360, ski_rating: '3.1', author: { name: 'marco' } }, "Vallée d'Aoste")!;
    expect(o.id).toBe(-1234);
    expect(o.sommet).toBe('Mont Fallère');
    expect(o.massif).toBe("Vallée d'Aoste");
    expect(o.lat).toBeCloseTo(45.78, 4);
    expect(o.denivele).toBe(1360);
    expect(o.auteurs).toBe('marco');
    expect(new Date(o.date * 1000).toISOString().slice(0, 10)).toBe('2026-12-01');
    expect(o.url).toBe('https://www.camptocamp.org/outings/1234/fr');
  });
  it('un itinéraire devient un topo, départ = point d’accès', () => {
    const d = { document_id: 55, locales: [{ lang: 'fr', title_prefix: 'Mont Fallère', title: 'Versant S', description: '**Montée** par le vallon' }],
      geometry: { geom: geom(7.2, 45.78), geom_detail: JSON.stringify({ type: 'LineString', coordinates: [toMercator(7.1, 45.7), toMercator(7.2, 45.78)] }) },
      ski_rating: '3.1', orientations: ['S', 'SE'], height_diff_up: 1360,
      associations: { waypoints: [
        { document_id: 1, waypoint_type: 'access', locales: [{ lang: 'fr', title: 'Vetan' }], elevation: 1700, geometry: { geom: geom(7.1, 45.7) } },
        { document_id: 2, waypoint_type: 'summit', locales: [{ lang: 'fr', title: 'Mont Fallère' }], elevation: 3061, geometry: { geom: geom(7.2, 45.78) } }] } };
    expect(itiDe(d, "Vallée d'Aoste")!.id).toBe(-55);
    const t = ficheItiDe(d);
    expect(t.nom).toBe('Mont Fallère : Versant S');
    expect(t.depart?.nom).toBe('Vetan');
    expect(t.depart?.altitude).toBe(1700);
    expect(t.sommets[0].nom).toBe('Mont Fallère');
    expect(t.orientation).toBe('S, SE');
    expect(t.itineraire).toBe('Montée par le vallon');
    expect(t.trace).toHaveLength(2);
  });
  it('hors d’Italie (Valais, Haute-Savoie) : écarté', () => {
    const pays = (t: string) => ({ document_id: 1, areas: [{ area_type: 'country', locales: [{ title: t }] }] });
    expect(enItalie(pays('Italie'))).toBe(true);
    expect(enItalie(pays('Suisse'))).toBe(false);
  });
  it('titre sans « : »', () => expect(sommetDuTitre('Becca di Nona')).toBe('Becca di Nona'));
  it('recherche sur un site', () => {
    expect(chercherSur('gulliver.it', 'Mont Fallère')).toBe('https://www.google.com/search?q=site%3Agulliver.it%20Mont%20Fall%C3%A8re%20scialpinismo');
  });
});
