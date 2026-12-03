// Carte topographique officielle de Bavière (DTK de la Bayerische Vermessungsverwaltung) : gratuite, usage
// commercial permis dans les applis, mention obligatoire. Les tuiles sont transparentes hors de Bavière :
// pas de découpe à faire. En ligne seulement : les conditions ne disent rien du hors ligne (à demander au LDBV).
// En France, rien ne change : la source ne demande des tuiles que dans le rectangle de la Bavière.
import type * as maplibregl from 'maplibre-gl';
import type { Bbox } from '../config';

export const BAVARIA_BBOX: Bbox = [8.97, 47.27, 13.84, 50.57];
export const BAVARIA_ATTRIBUTION = '© Bayerische Vermessungsverwaltung, GeoBasis-DE / BKG';

/** Tuiles de la carte topo (couche by_amtl_karte, Web Mercator « smerc »), réparties sur 4 serveurs. */
export const bavariaTileUrls = [1, 2, 3, 4].map((n) => `https://wmtsod${n}.bayernwolke.de/wmts/by_amtl_karte/smerc/{z}/{x}/{y}`);

export const BAVARIA_SOURCE: maplibregl.RasterSourceSpecification = {
  type: 'raster', tiles: bavariaTileUrls, tileSize: 256, maxzoom: 16, bounds: BAVARIA_BBOX, attribution: BAVARIA_ATTRIBUTION,
};
