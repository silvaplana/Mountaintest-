/**
 * Photos d'une trace, gardées sur le téléphone jusqu'au tri du soir (Seb, 4/12 ; spec/buddies.md §7.41).
 *
 * - Pendant la rando : chaque photo prise est rangée ici, posée sur la trace (son lieu, sinon l'heure), sans rien
 *   envoyer au serveur. `trace` vaut null tant que la trace n'est pas terminée.
 * - Le soir : « Trier les photos » ; toutes sont gardées d'office, un toucher en enlève une.
 * - Puis « Où les mettre ? » : seules les gardées partent dans l'album d'une sortie (store.deposerPhotos), avec la
 *   trace ; ou bien elles restent seulement sur le téléphone.
 * Les fichiers (petite, grande) sont ceux de l'album (album.ts) : déposer une photo ne la recopie pas.
 */
import { Preferences } from '@capacitor/preferences';
import { oublier } from '../buddies/album';
import type { Sortie } from '../buddies/store';
import { nearestIndex } from './edit';

export type PhotoTrace = {
  id: string;
  /** Identifiant de la trace dans Mes traces ; null : la trace en cours. */
  trace: number | null;
  /** Heure locale AAAA-MM-JJTHH:MM:SS. */
  prise_le: string;
  lon: number | null; lat: number | null;
  /** 🕓 Posée d'après son heure sur la trace. */
  par_heure?: boolean;
  /** Enlevée au tri (toucher) : grisée, elle ne partira pas. */
  enlevee?: boolean;
  /** Triée, gardée seulement sur le téléphone (« Seulement sur mon téléphone ») : plus à trier. */
  ici?: boolean;
};

const KEY = 'photosDesTraces';
/** Prévenu à chaque changement (compteur du bouton appareil photo, pastille de Mes traces). */
export const PHOTOS_TRACE_CHANGED = 'photos-trace-changed';

export async function lirePhotos(): Promise<PhotoTrace[]> {
  try {
    const v = JSON.parse((await Preferences.get({ key: KEY })).value ?? '[]');
    return Array.isArray(v) ? v.filter((p) => typeof p?.id === 'string' && typeof p?.prise_le === 'string') : [];
  } catch { return []; }
}
/**
 * Les changements passent l'un après l'autre (lire, modifier, écrire) : des photos prises en rafale, préparées en même
 * temps, s'écrasaient (Seb, 5/12 : 3 photos, une seule gardée).
 */
let file: Promise<unknown> = Promise.resolve();
function changer(f: (l: PhotoTrace[]) => Promise<PhotoTrace[]> | PhotoTrace[]): Promise<void> {
  const suite = file.then(async () => { await ecrire(await f(await lirePhotos())); });
  file = suite.catch(() => undefined);
  return suite;
}
async function ecrire(l: PhotoTrace[]) {
  await Preferences.set({ key: KEY, value: JSON.stringify(l) });
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PHOTOS_TRACE_CHANGED));
}

/** Photos de la trace en cours (null), ou d'une trace gardée (choisies au tri) ; fichiers déjà gardés par album.garder. */
export async function ajouterPhotos(l: Omit<PhotoTrace, 'trace'>[], trace: number | null = null) {
  if (l.length) await changer((avant) => [...avant, ...l.map((p) => ({ ...p, trace }))]);
}

/** ⏹ La trace est sauvegardée : ses photos s'y rattachent. Sans trace gardée (Annuler), elles sont oubliées. */
export async function rattacher(trace: number | null) {
  await changer(async (l) => {
    if (trace != null) return l.map((p) => (p.trace == null ? { ...p, trace } : p));
    for (const p of l.filter((x) => x.trace == null)) await oublier(p.id);
    return l.filter((x) => x.trace != null);
  });
}

export const deLaTrace = (l: PhotoTrace[], trace: number | null) => l.filter((p) => p.trace === trace);

/** Enlever / remettre une photo au tri. */
export async function basculer(id: string) {
  await changer((l) => l.map((p) => (p.id === id ? { ...p, enlevee: !p.enlevee } : p)));
}

/** Trace effacée de Mes traces : ses photos pas encore triées partent avec elle (pas de fichier orphelin). */
export async function oublierTrace(trace: number) {
  await changer(async (l) => {
    for (const p of deLaTrace(l, trace)) await oublier(p.id);
    return l.filter((p) => p.trace !== trace);
  });
}

/**
 * Fin du tri. Les enlevées sont effacées de l'appli (elles restent dans la galerie du téléphone). Les gardées :
 * 'envoyees' : déposées dans une sortie, leurs fichiers sont désormais ceux de l'album ; elles quittent cette liste.
 * 'ici' : seulement sur le téléphone ; elles restent sur la trace, mais ne sont plus à trier.
 */
export async function finirTri(trace: number, suite: 'envoyees' | 'ici') {
  await changer(async (l) => {
    for (const p of deLaTrace(l, trace)) if (p.enlevee) await oublier(p.id);
    return l.filter((p) => p.trace !== trace || (suite === 'ici' && !p.enlevee))
      .map((p) => (p.trace === trace ? { ...p, ici: true } : p));
  });
}

/** Photos encore à trier, par trace (pastille de Mes traces, bandeau du soir). */
export function aTrier(l: PhotoTrace[]): Map<number | null, number> {
  const m = new Map<number | null, number>();
  for (const p of l) if (!p.ici) m.set(p.trace, (m.get(p.trace) ?? 0) + 1);
  return m;
}

/** Les photos dans l'ordre de la trace (du départ à l'arrivée) ; sans lieu, par l'heure, à la fin. */
export function dansLOrdre(l: PhotoTrace[], ligne: [number, number][]): PhotoTrace[] {
  const pts = ligne.map(([lon, lat]) => ({ lon, lat }));
  const rang = (p: PhotoTrace) => (p.lon != null && p.lat != null && pts.length ? nearestIndex(pts, { lon: p.lon, lat: p.lat }).i : Infinity);
  return [...l].map((p) => ({ p, r: rang(p) }))
    .sort((a, b) => a.r - b.r || a.p.prise_le.localeCompare(b.p.prise_le)).map((x) => x.p);
}

/** Jour (AAAA-MM-JJ) d'une trace : celui de ses photos, sinon celui de son enregistrement (id = horodatage). */
export function jourDeLaTrace(l: PhotoTrace[], traceId: number): string {
  const p = [...l].sort((a, b) => a.prise_le.localeCompare(b.prise_le))[0];
  if (p) return p.prise_le.slice(0, 10);
  const d = new Date(traceId), z = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

/** Sorties dont les dates couvrent ce jour (un week-end compris), la plus courte d'abord. */
export function sortiesDuJour(sorties: Sortie[], jour: string): Sortie[] {
  const duree = (x: Sortie) => Date.parse(x.fin || x.debut) - Date.parse(x.debut);
  return sorties.filter((x) => x.debut <= jour && jour <= (x.fin || x.debut)).sort((a, b) => duree(a) - duree(b));
}

/** Appareil photo pendant une trace (réglage du profil, Seb 4/12) : celui de l'appli, ou celui du téléphone (alors on
 * choisit les photos du jour au moment du tri). */
export type FaconPhoto = 'appli' | 'telephone';
export function faconPhoto(): FaconPhoto {
  try { return localStorage.getItem('appareilTrace') === 'telephone' ? 'telephone' : 'appli'; } catch { return 'appli'; }
}
export function choisirFaconPhoto(f: FaconPhoto) { try { localStorage.setItem('appareilTrace', f); } catch { /* ignoré */ } }

/**
 * Photos partagées vers l'appli (Seb, 4/12) : la trace enregistrée au moment où elles ont été prises. Une trace est
 * gardée à sa fin (son id est cette heure) : on prend la première gardée après la photo, dans les 16 h ; si l'on sait
 * où l'on était à cette heure (historique du GPS), on préfère une trace qui passe à moins de 300 m de ce point.
 */
export function traceAuMoment(traces: { id: number; line: [number, number][] }[], heures: number[],
  ouEtais?: (t: number) => { lon: number; lat: number } | null): number | null {
  const ok = heures.filter(Number.isFinite).sort((a, b) => a - b);
  if (!ok.length) return null;
  const t = ok[Math.floor(ok.length / 2)];
  const l = traces.filter((x) => x.id >= t && x.id - t < 16 * 3600e3).sort((a, b) => a.id - b.id);
  const p = ouEtais?.(t);
  if (p) {
    const pres = l.find((x) => x.line.length && nearestIndex(x.line.map(([lon, lat]) => ({ lon, lat })), p).d < 300);
    if (pres) return pres.id;
  }
  return l[0]?.id ?? null;
}
