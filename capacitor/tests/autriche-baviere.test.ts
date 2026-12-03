import { describe, expect, it } from 'vitest';
import { LA_CIOTAT_BBOX, OFFLINE_MAX_ZOOM, type Bbox } from '../src/config';
import { austriaPart, inAustria, viewTouchesAustria } from '../src/autriche/osmTopo';
import { BAVARIA_BBOX, bavariaPart, bavariaTileUrls, inBavaria } from '../src/baviere/dtk';
import { tilesForBbox } from '../src/tiles/tileMath';

const overlaps = (a: Bbox, b: Bbox) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

describe('Autriche (OSM topo) et Bavière (carte topo officielle)', () => {
  it("reconnaît l'Autriche et ses voisins", () => {
    expect(inAustria(11.3928, 47.2692)).toBe(true); // Innsbruck
    expect(inAustria(11.18, 47.03)).toBe(true); // Stubai
    expect(inAustria(13.0550, 47.8095)).toBe(true); // Salzbourg
    expect(inAustria(11.0953, 47.4920)).toBe(false); // Garmisch (Bavière)
    expect(inAustria(9.8355, 46.4908)).toBe(false); // Saint-Moritz
    expect(inAustria(11.3548, 46.4983)).toBe(false); // Bolzano
  });

  it("ne touche rien en France", () => {
    expect(viewTouchesAustria(LA_CIOTAT_BBOX)).toBe(false);
    const ecrins: Bbox = [6.2, 44.8, 6.5, 45.0];
    expect(viewTouchesAustria(ecrins)).toBe(false);
    expect(tilesForBbox(ecrins, 12, OFFLINE_MAX_ZOOM).filter((t) => austriaPart(t) !== 'out')).toEqual([]);
    expect(overlaps(ecrins, BAVARIA_BBOX)).toBe(false);
    expect(overlaps(LA_CIOTAT_BBOX, BAVARIA_BBOX)).toBe(false);
  });

  it('reconnaît la Bavière (découpe de ses tuiles)', () => {
    expect(inBavaria(11.575, 48.137)).toBe(true); // Munich
    expect(inBavaria(11.0953, 47.4920)).toBe(true); // Garmisch
    expect(inBavaria(11.3928, 47.2692)).toBe(false); // Innsbruck
    expect(inBavaria(9.1829, 48.7758)).toBe(false); // Stuttgart
    expect(inBavaria(13.0550, 47.8095)).toBe(false); // Salzbourg
    expect(bavariaPart({ z: 12, x: 2179, y: 1421 })).toBe('in'); // Munich
    expect(bavariaPart({ z: 12, x: 2152, y: 1428 })).toBe('out'); // Stuttgart
  });

  it('URL des tuiles de Bavière (Web Mercator)', () => {
    expect(bavariaTileUrls[0]).toBe('https://wmtsod1.bayernwolke.de/wmts/by_amtl_karte/smerc/{z}/{x}/{y}');
  });
});
