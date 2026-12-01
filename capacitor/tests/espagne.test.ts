import { describe, expect, it } from 'vitest';
import { LA_CIOTAT_BBOX, OFFLINE_MAX_ZOOM, OFFLINE_MIN_ZOOM, type Bbox } from '../src/config';
import { inSpain, spainPart, spainTiles, spainTileUrl, viewTouchesSpain } from '../src/espagne/ignEspana';
import { aemetMontagne } from '../src/SkiPanel';
import { lonToTileX, latToTileY, tilesForBbox } from '../src/tiles/tileMath';

const tile = (lon: number, lat: number, z: number) => ({ z, x: lonToTileX(lon, z), y: latToTileY(lat, z) });

describe('carte espagnole (IGN España)', () => {
  it("reconnaît l'Espagne, la France et Andorre de part et d'autre de la frontière", () => {
    expect(inSpain(-3.7038, 40.4168)).toBe(true); // Madrid
    expect(inSpain(-0.3207, 42.7690)).toBe(true); // Panticosa
    expect(inSpain(0.7964, 42.7024)).toBe(true); // Vielha (val d'Aran)
    expect(inSpain(-1.7889, 43.3389)).toBe(true); // Irun
    expect(inSpain(2.6502, 39.5696)).toBe(true); // Palma (Majorque)
    expect(inSpain(-16.2546, 28.4636)).toBe(true); // Santa Cruz de Tenerife
    expect(inSpain(-1.7612, 43.3580)).toBe(false); // Hendaye, en face d'Irun
    expect(inSpain(-0.4005, 42.8494)).toBe(false); // Gabas (vallée d'Ossau)
    expect(inSpain(1.5218, 42.5063)).toBe(false); // Andorre-la-Vieille
    expect(inSpain(1.9603, 42.4325)).toBe(false); // Bourg-Madame (Llívia est espagnole mais hors du contour)
    expect(inSpain(-9.1393, 38.7223)).toBe(false); // Lisbonne
  });

  it('ne demande aucune tuile espagnole pour une zone en France', () => {
    expect(viewTouchesSpain(LA_CIOTAT_BBOX)).toBe(false);
    expect(spainTiles(tilesForBbox(LA_CIOTAT_BBOX, OFFLINE_MIN_ZOOM, OFFLINE_MAX_ZOOM))).toEqual([]);
    const ecrins: Bbox = [6.2, 44.8, 6.5, 45.0];
    expect(viewTouchesSpain(ecrins)).toBe(false);
    expect(spainTiles(tilesForBbox(ecrins, OFFLINE_MIN_ZOOM, OFFLINE_MAX_ZOOM))).toEqual([]);
    const gavarnie: Bbox = [-0.02, 42.72, 0.02, 42.74];
    expect(spainTiles(tilesForBbox(gavarnie, 15, 16))).toEqual([]);
  });

  it('classe les tuiles : dedans, dehors, à cheval sur la frontière', () => {
    expect(spainPart(tile(-3.7038, 40.4168, 16))).toBe('in');
    expect(spainPart(tile(5.6, 43.17, 16))).toBe('out');
    expect(spainPart(tile(-0.4005, 42.8494, 16))).toBe('out');
    // Col du Somport : la frontière passe au col.
    expect(spainPart(tile(-0.5250, 42.8020, 13))).toBe('edge');
  });

  it("télécharge les tuiles d'une zone en Espagne", () => {
    const panticosa: Bbox = [-0.34, 42.75, -0.3, 42.78];
    const all = tilesForBbox(panticosa, 14, 16);
    expect(spainTiles(all)).toHaveLength(all.length);
  });

  it('URL des tuiles IGN España en Web Mercator', () => {
    expect(spainTileUrl({ z: 14, x: 8170, y: 6010 })).toBe(
      'https://www.ign.es/wmts/mapa-raster?service=WMTS&request=GetTile&version=1.0.0&layer=MTN&style=default'
      + '&tilematrixset=GoogleMapsCompatible&tilematrix=14&tilerow=6010&tilecol=8170&format=image/jpeg');
  });

  it("prévision AEMET : Pyrénées aragonaises à l'ouest, catalanes à l'est", () => {
    expect(aemetMontagne(-0.32)).toContain('p=arn1');
    expect(aemetMontagne(1.9)).toContain('p=cat1');
  });
});
