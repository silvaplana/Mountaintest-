import { describe, expect, it } from 'vitest';
import { LA_CIOTAT_BBOX, OFFLINE_MAX_ZOOM, type Bbox } from '../src/config';
import { inItaly, italyPart, italyTileUrl, viewTouchesItaly } from '../src/italie/osmTopo';
import { lonToTileX, latToTileY, tilesForBbox } from '../src/tiles/tileMath';

const tile = (lon: number, lat: number, z: number) => ({ z, x: lonToTileX(lon, z), y: latToTileY(lat, z) });

describe('fond OpenStreetMap topo en Italie', () => {
  it("reconnaît l'Italie et ses voisins de part et d'autre de la frontière", () => {
    expect(inItaly(7.6869, 45.0703)).toBe(true); // Turin
    expect(inItaly(6.7920, 44.9530)).toBe(true); // Cesana Torinese, sous le Montgenèvre
    expect(inItaly(7.3205, 45.7370)).toBe(true); // Aoste
    expect(inItaly(6.9733, 45.7967)).toBe(true); // Courmayeur
    expect(inItaly(13.3615, 38.1157)).toBe(true); // Palerme
    expect(inItaly(9.1100, 39.2238)).toBe(true); // Cagliari
    expect(inItaly(6.6431, 44.8986)).toBe(false); // Briançon
    expect(inItaly(6.7244, 44.9310)).toBe(false); // Montgenèvre (France)
    expect(inItaly(6.8694, 45.9237)).toBe(false); // Chamonix
    expect(inItaly(7.7491, 46.0207)).toBe(false); // Zermatt
    expect(inItaly(7.4246, 43.7384)).toBe(false); // Monaco
  });

  it('ne demande aucune tuile italienne pour une zone en France', () => {
    expect(viewTouchesItaly(LA_CIOTAT_BBOX)).toBe(false);
    const ecrins: Bbox = [6.2, 44.8, 6.5, 45.0];
    // Zoom 12 et plus : une tuile au zoom 10 fait 35 km de large et peut toucher l'Italie (Chaberton).
    expect(tilesForBbox(ecrins, 12, OFFLINE_MAX_ZOOM).filter((t) => italyPart(t) !== 'out')).toEqual([]);
    const briancon: Bbox = [6.62, 44.88, 6.66, 44.91];
    expect(tilesForBbox(briancon, 15, 16).filter((t) => italyPart(t) !== 'out')).toEqual([]);
  });

  it('classe les tuiles : dedans, dehors, à cheval sur la frontière', () => {
    expect(italyPart(tile(7.6869, 45.0703, 16))).toBe('in');
    expect(italyPart(tile(5.6, 43.17, 16))).toBe('out');
    expect(italyPart(tile(6.6431, 44.8986, 16))).toBe('out');
    // Col de Montgenèvre : la frontière passe juste à l'est du col.
    expect(italyPart(tile(6.7450, 44.9380, 13))).toBe('edge');
  });

  it('URL des tuiles OpenTopoMap', () => {
    expect(italyTileUrl({ z: 14, x: 8500, y: 5880 })).toBe('https://b.tile.opentopomap.org/14/8500/5880.png');
  });
});
