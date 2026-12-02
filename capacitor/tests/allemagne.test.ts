import { describe, expect, it } from 'vitest';
import { LA_CIOTAT_BBOX, OFFLINE_MAX_ZOOM, type Bbox } from '../src/config';
import { germanyPart, germanyTileUrl, inGermany, viewTouchesGermany } from '../src/allemagne/osmTopo';
import { tilesForBbox } from '../src/tiles/tileMath';

describe("Allemagne hors Bavière (OSM topo)", () => {
  it("reconnaît l'Allemagne et ses voisins", () => {
    expect(inGermany(8.0042, 47.8741)).toBe(true); // Feldberg (Forêt-Noire)
    expect(inGermany(10.6156, 51.7991)).toBe(true); // Brocken (Harz)
    expect(inGermany(11.0953, 47.4920)).toBe(true); // Garmisch (Bavière, recouverte par sa carte)
    expect(inGermany(13.4050, 52.52)).toBe(true); // Berlin
    expect(inGermany(7.7521, 48.5734)).toBe(false); // Strasbourg
    expect(inGermany(7.5886, 47.5596)).toBe(false); // Bâle
    expect(inGermany(11.3928, 47.2692)).toBe(false); // Innsbruck
  });

  it('ne touche rien en France', () => {
    expect(viewTouchesGermany(LA_CIOTAT_BBOX)).toBe(false);
    const ecrins: Bbox = [6.2, 44.8, 6.5, 45.0];
    expect(viewTouchesGermany(ecrins)).toBe(false);
    const vosges: Bbox = [6.9, 47.9, 7.1, 48.1];
    expect(tilesForBbox(vosges, 12, OFFLINE_MAX_ZOOM).filter((t) => germanyPart(t) !== 'out')).toEqual([]);
  });

  it('URL des tuiles OpenTopoMap', () => {
    expect(germanyTileUrl({ z: 14, x: 8556, y: 5777 })).toMatch(/^https:\/\/[abc]\.tile\.opentopomap\.org\/14\/8556\/5777\.png$/);
  });
});
