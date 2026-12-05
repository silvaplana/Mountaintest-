/**
 * 🗺 « Montrer ma carte » montre aussi le panneau « Modifier » d'une trace (Seb, 5/12 : « si tu édites une trace […]
 * faut partager presque tout pour que le gars il ait la même vision que nous »). TraceEdit note ici où il en est (la
 * trace en cours, l'outil, les bornes, l'aperçu, le rond qui glisse) ; CarteSuivie l'envoie. Chez ceux qui suivent, le
 * même panneau s'ouvre en lecture seule (TraceEdit avec `vu`).
 *
 * Les lignes partent allégées (un message reste petit) ; les bornes partent en coordonnées, pas en numéros de point.
 */
import type { LonLat } from '../trails/osmTrails';

type Ligne = [number, number][];
export interface EditionMontree {
  /** Identifiant de la trace chez celui qui montre : la même trace reçue avec les autres n'est pas dessinée deux fois. */
  id: number;
  nom: string; couleur: string;
  ligne: Ligne;
  /** Longueur au départ de la modification (le « +0,4 km » du panneau). */
  m0: number;
  outil: 'snap' | 'add' | 'spline' | null;
  a?: [number, number] | null; b?: [number, number] | null;
  apercu?: { ligne: Ligne; sur: boolean[]; part: number } | 'calcul' | 'erreur' | null;
  etape?: { fait: number; total: number } | null;
  prolonge?: 'droit' | 'chemin'; densite?: number;
  /** La trace pendant qu'un rond glisse. */
  live?: Ligne | null;
}

const r5 = (p: LonLat): [number, number] => [+p.lon.toFixed(5), +p.lat.toFixed(5)];
/** Au plus `max` points : un sur `pas`, le dernier toujours gardé. Rend aussi les numéros gardés. */
export function alleger(l: LonLat[], max = 1500): { ligne: Ligne; gardes: number[] } {
  const pas = Math.max(1, Math.ceil(l.length / max));
  const gardes = l.map((_, i) => i).filter((i) => i % pas === 0);
  if (l.length && gardes[gardes.length - 1] !== l.length - 1) gardes.push(l.length - 1);
  return { ligne: gardes.map((i) => r5(l[i])), gardes };
}
export const enLonLat = (l: Ligne): LonLat[] => l.map(([lon, lat]) => ({ lon, lat }));
export const point = (p: LonLat | undefined | null): [number, number] | null => (p ? r5(p) : null);

const reduire = (l: Ligne, max: number) => alleger(enLonLat(l), max).ligne;
/** Dans une salle d'appel (LiveKit), un message doit rester petit : les lignes partent encore allégées. */
export function pourAppel(e: EditionMontree): EditionMontree {
  const ap = e.apercu && typeof e.apercu === 'object'
    ? (() => { const r = alleger(enLonLat(e.apercu.ligne), 150); return { ...e.apercu, ligne: r.ligne, sur: r.gardes.map((i) => e.apercu && typeof e.apercu === 'object' ? e.apercu.sur[i] : false) }; })()
    : e.apercu;
  return { ...e, ligne: reduire(e.ligne, 350), apercu: ap, live: e.live ? reduire(e.live, 150) : e.live };
}

let mienne: EditionMontree | null = null;
const changements = new Set<() => void>();
/** TraceEdit note où il en est (null : panneau fermé). */
export function noterEdition(e: EditionMontree | null) {
  if (JSON.stringify(e) === JSON.stringify(mienne)) return;
  mienne = e;
  changements.forEach((f) => f());
}
export const monEdition = () => mienne;
export function siEditionChange(f: () => void) { changements.add(f); return () => { changements.delete(f); }; }
