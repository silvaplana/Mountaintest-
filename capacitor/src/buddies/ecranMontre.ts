/**
 * 🗺 « Montrer ma carte » montre aussi l'écran d'activité ouvert (Seb, 2/12 : « que les écrans activité (ski, etc.)
 * soient partageables, comme la carte »). Celui qui montre envoie l'écran ouvert (Sorties, Carte sorties, Topos,
 * Carte topos, Conditions, itinéraires vélo et rando), la fiche ouverte, ses filtres et où il en est dans la page ;
 * chez ceux qui suivent, le même écran s'ouvre, sur la même fiche, et défile avec le sien. Leurs propres réglages
 * (massifs, jours…) ne sont pas touchés : ce qu'ils reçoivent n'est jamais gardé sur leur téléphone.
 *
 * Sans écran : chaque écran note ici son état (noterEcran), EcranSuivi l'envoie ; ce qui arrive est lu par les écrans
 * avec useEcranRecu (null quand on ne suit personne).
 */
import { useSyncExternalStore } from 'react';
import type { OutingRow, TopoRow } from '../ski/skitour';
import type { ChoixConditions } from '../weather/conditions';
import type { Bike, C2cActivity } from '../topos/c2c';

export type EcranActivite = 'sorties' | 'carte' | 'topos' | 'carteTopos' | 'itineraires';
export interface EcranMontre {
  /** L'écran d'activité ouvert (null : la carte seule). */
  e: EcranActivite | null;
  /** « Conditions », ouvert par-dessus : le choix des massifs et des points, le moment, et les massifs Skitour. */
  cond?: { choix: ChoixConditions; t: number; skitour: string[] } | null;
  /** Fiche de sortie ouverte, fiche de topo ouverte. */
  sortie?: OutingRow | null;
  topo?: TopoRow | null;
  /** Filtres des listes Skitour : massifs (vide = tous) et nombre de jours. */
  massifs?: string[];
  jours?: number;
  /** Itinéraires vélo ou rando : la zone cherchée, sur la carte ou en liste ; et la fiche ouverte. */
  iti?: { act: C2cActivity; bike?: Bike; ski?: boolean; bbox: [number, number, number, number]; center: { lon: number; lat: number }; carte: boolean } | null;
  ficheIti?: number | null;
  /**
   * 🌦 La météo sur la carte (Seb, 5/12 : « si on va sur […] les données météo, il faut que ça fasse la même chose chez
   * lui ») : le jour, le moment, temps ou vent, carte simple, stations, la légende, et la page des bulletins avalanche.
   */
  meteo?: { day: number; moment: number; mode: 'temps' | 'vent'; simple: boolean; stations: boolean; plus: boolean;
    bulletins: { ici: { n: number; nom: string } | null; centre: { lat: number; lon: number } } | null } | null;
  /** Où en est la page qui défile, de 0 (en haut) à 1 (en bas). */
  defil?: number;
}

let mien: EcranMontre = { e: null };
const changements = new Set<() => void>();
/** Un écran note son état (ce qui partira chez ceux qui suivent si je montre ma carte). */
export function noterEcran(p: Partial<EcranMontre>) {
  const n = { ...mien, ...p };
  if (JSON.stringify(n) === JSON.stringify(mien)) return;
  mien = n;
  changements.forEach((f) => f());
}
export const monEcran = () => mien;
export function siEcranChange(f: () => void) { changements.add(f); return () => { changements.delete(f); }; }

let recu: EcranMontre | null = null;
const recus = new Set<() => void>();
/** L'écran de celui que je suis (null : je ne suis personne). */
export function poserEcranRecu(e: EcranMontre | null) {
  if (JSON.stringify(e) === JSON.stringify(recu)) return;
  recu = e;
  recus.forEach((f) => f());
}
export const ecranRecu = () => recu;
export function useEcranRecu(): EcranMontre | null {
  return useSyncExternalStore((f) => { recus.add(f); return () => { recus.delete(f); }; }, () => recu);
}

/** Pour les tests. */
export function _viderEcrans() { mien = { e: null }; recu = null; }
