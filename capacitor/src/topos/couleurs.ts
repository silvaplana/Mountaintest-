// Couleurs des itinéraires trouvés selon leur longueur, comme les pistes de ski (Seb, 3/12) :
// vert = court, bleu, rouge, noir = long. Les seuils dépendent de l'activité.
import type { Activity } from '../activity';

export const PISTES = ['#2e9d4a', '#1e6fd6', '#e0262b', '#1d2421'] as const;
/**
 * Nuances de chaque famille (claire, moyenne, foncée) : deux itinéraires de même longueur ne se confondent pas
 * (Seb, 3/12 : « les traces s'emmêlent »).
 */
export const NUANCES = [
  ['#5cc26b', '#2e9d4a', '#16642b'],
  ['#5c9cf0', '#1e6fd6', '#0f3f8c'],
  ['#f2686b', '#e0262b', '#8f1215'],
  ['#6e7370', '#1d2421', '#4a3b5c'],
] as const;
/** Longueur inconnue : gris clair. */
export const SANS_LONGUEUR = '#a9aeab';

/** Seuils en km entre vert/bleu, bleu/rouge, rouge/noir. */
export function seuilsKm(a: Activity): [number, number, number] {
  return a === 'route' ? [50, 80, 120] : a === 'gravel' ? [30, 50, 80] : a === 'vtt' ? [20, 35, 55] : [8, 15, 25];
}

/** Famille (0 vert … 3 noir) d'après la longueur ; -1 si inconnue. */
export function famille(lengthM: number | null | undefined, s: [number, number, number]) {
  if (lengthM == null || !Number.isFinite(lengthM) || lengthM <= 0) return -1;
  const km = lengthM / 1000;
  return km < s[0] ? 0 : km < s[1] ? 1 : km < s[2] ? 2 : 3;
}

/** Couleur de chaque itinéraire : sa famille, et une nuance qui tourne dans l'ordre de la liste (du plus proche au plus loin). */
export function couleursPistes(routes: { id: number; lengthM?: number | null }[], s: [number, number, number]) {
  const vus = [0, 0, 0, 0];
  return new Map(routes.map((r) => {
    const f = famille(r.lengthM, s);
    if (f < 0) return [r.id, SANS_LONGUEUR] as const;
    const n = vus[f] ?? 0;
    vus[f] = n + 1;
    return [r.id, NUANCES[f as 0 | 1 | 2 | 3][n % 3]] as const;
  }));
}

/** Légende : « < 20 », « 20-35 », « 35-55 », « > 55 km ». */
export const legende = (s: [number, number, number]) =>
  [`< ${s[0]}`, `${s[0]}-${s[1]}`, `${s[1]}-${s[2]}`, `> ${s[2]} km`].map((t, i) => ({ couleur: PISTES[i], texte: t }));

/** Couleurs de la légende cachées d'un appui (Seb, 4/12), par activité, gardées pour la prochaine recherche. */
const CACHES_KEY = 'kmCaches';
export function loadCaches(a: Activity): number[] {
  try { return (JSON.parse(localStorage.getItem(CACHES_KEY) ?? '{}') as Record<string, number[]>)[a] ?? []; } catch { return []; }
}
export function saveCaches(a: Activity, f: number[]) {
  try {
    const all = JSON.parse(localStorage.getItem(CACHES_KEY) ?? '{}') as Record<string, number[]>;
    localStorage.setItem(CACHES_KEY, JSON.stringify({ ...all, [a]: f }));
  } catch { /* plein */ }
}
/** Itinéraire montré : sa couleur n'est pas cachée (longueur inconnue : toujours montré). */
export const montre = (lengthM: number | null | undefined, s: [number, number, number], caches: number[]) =>
  !caches.includes(famille(lengthM, s));
