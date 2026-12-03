import { inBavaria } from './baviere/dtk';
import { inSwitzerland } from './suisse/swisstopo';
import { inAustria } from './autriche/osmTopo';
import { inItaly } from './italie/osmTopo';
import { inSpain } from './espagne/ignEspana';
import { inGermany } from './allemagne/osmTopo';

/**
 * Nom de la carte du pays sous ce point, ou null en France (et hors des pays couverts) :
 * hors de France, la carte du pays remplace le fond choisi (Seb, 3/12).
 * La Bavière avant l'Allemagne : sa carte la recouvre.
 */
export function paysCarte(lon: number, lat: number): string | null {
  if (inBavaria(lon, lat)) return 'Carte bavaroise';
  if (inSwitzerland(lon, lat)) return 'Carte suisse';
  if (inAustria(lon, lat)) return 'Carte autrichienne';
  if (inItaly(lon, lat)) return 'Carte italienne';
  if (inSpain(lon, lat)) return 'Carte espagnole';
  if (inGermany(lon, lat)) return 'Carte allemande';
  return null;
}
