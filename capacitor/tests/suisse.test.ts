import { describe, expect, it } from 'vitest';
import { LA_CIOTAT_BBOX, OFFLINE_MAX_ZOOM, OFFLINE_MIN_ZOOM, type Bbox } from '../src/config';
import { inSwitzerland, swissPart, swissTiles, swissTileUrl, viewTouchesSwitzerland } from '../src/suisse/swisstopo';
import { lonToTileX, latToTileY, tilesForBbox } from '../src/tiles/tileMath';

const tile = (lon: number, lat: number, z: number) => ({ z, x: lonToTileX(lon, z), y: latToTileY(lat, z) });

describe('carte suisse (swisstopo)', () => {
  it('reconnaît la Suisse et la France de part et d\'autre de la frontière', () => {
    expect(inSwitzerland(7.4474, 46.948)).toBe(true); // Berne
    expect(inSwitzerland(7.7491, 46.0207)).toBe(true); // Zermatt
    expect(inSwitzerland(7.2286, 46.0964)).toBe(true); // Verbier
    expect(inSwitzerland(6.8694, 45.9237)).toBe(false); // Chamonix
    expect(inSwitzerland(6.1294, 45.8992)).toBe(false); // Annecy
    expect(inSwitzerland(6.2355, 46.1934)).toBe(false); // Annemasse, collée à Genève
    expect(inSwitzerland(6.1432, 46.2044)).toBe(true); // Genève
  });

  it('ne demande aucune tuile suisse pour une zone en France', () => {
    expect(viewTouchesSwitzerland(LA_CIOTAT_BBOX)).toBe(false);
    expect(swissTiles(tilesForBbox(LA_CIOTAT_BBOX, OFFLINE_MIN_ZOOM, OFFLINE_MAX_ZOOM))).toEqual([]);
    const ecrins: Bbox = [6.2, 44.8, 6.5, 45.0];
    expect(swissTiles(tilesForBbox(ecrins, OFFLINE_MIN_ZOOM, OFFLINE_MAX_ZOOM))).toEqual([]);
    const chamonix: Bbox = [6.85, 45.9, 6.9, 45.94];
    expect(swissTiles(tilesForBbox(chamonix, 14, 16))).toEqual([]);
  });

  it('classe les tuiles : dedans, dehors, à cheval sur la frontière', () => {
    expect(swissPart(tile(7.4474, 46.948, 16))).toBe('in');
    expect(swissPart(tile(5.6, 43.17, 16))).toBe('out');
    expect(swissPart(tile(6.8694, 45.9237, 16))).toBe('out');
    // Col de Balme : la frontière passe au col.
    expect(swissPart(tile(6.9622, 46.0278, 13))).toBe('edge');
  });

  it('télécharge les tuiles d\'une zone en Suisse', () => {
    const zermatt: Bbox = [7.7, 46.0, 7.76, 46.03];
    const all = tilesForBbox(zermatt, 14, 16);
    expect(swissTiles(all)).toHaveLength(all.length);
  });

  it('URL des tuiles swisstopo en Web Mercator', () => {
    expect(swissTileUrl({ z: 15, x: 17000, y: 11550 }))
      .toBe('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/15/17000/11550.jpeg');
  });
});
