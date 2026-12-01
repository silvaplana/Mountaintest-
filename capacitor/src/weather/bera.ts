// Bulletin avalanche Météo-France d'un massif, lu par le relais du VPS (API officielle, clé gardée sur le serveur).
// Le dernier bulletin de chaque massif est gardé sur le téléphone pour le hors ligne.
import { Preferences } from '@capacitor/preferences';
import { relay, relayPost } from '../travel/travel';
import { IA_MOT_DE_PASSE_INTEGRE } from '../trails/webHikes';

export interface Bera {
  massif: string; id: number; date: string; validite: string; amendement: boolean;
  risque: { r1: number | null; r2: number | null; loc1: string; loc2: string; altitude: number | null; evol1: string; evol2: string;
    maxi: number | null; commentaire: string; maxi_j2: number | null; date_j2: string };
  /** Orientations les plus dangereuses (N, NE, E, SE, S, SW, W, NW). */
  pentes: string[]; pentes_commentaire: string;
  avis: string; resume: string; accidentel: string; naturel: string; j2: string;
  stabilite: string; qualite: string; meteo: string;
  enneigement: { sud: number | null; nord: number | null; niveaux: { alti: number | null; n: number | null; s: number | null }[] };
}

const cle = (n: number) => `bera:${n}`;
export function beraGarde(n: number): Bera | null {
  try { return JSON.parse(localStorage.getItem(cle(n)) ?? 'null') as Bera | null; } catch { return null; }
}

export async function chargerBera(n: number): Promise<Bera> {
  const mdp = IA_MOT_DE_PASSE_INTEGRE || (await Preferences.get({ key: 'iaPassword' })).value || '';
  const b = await relayPost<Bera>('bera', { massif: n }, mdp);
  try { localStorage.setItem(cle(n), JSON.stringify(b)); } catch { /* plein */ }
  return b;
}

/** Noms des niveaux de risque (échelle européenne). */
export const NIVEAUX = ['', 'Faible', 'Limité', 'Marqué', 'Fort', 'Très fort'];

/** « mer. 2/12 à 18 h » depuis une date AAAA-MM-JJTHH:MM:SS (heure de Paris, telle quelle). */
export function quand(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})/.exec(iso);
  if (!m) return '';
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return `${['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'][d.getDay()]} ${+m[3]}/${+m[2]} à ${+m[4]} h`;
}

/** PDF officiel complet du bulletin (même source, par le relais). */
export async function chargerPdfBera(n: number): Promise<ArrayBuffer> {
  const mdp = IA_MOT_DE_PASSE_INTEGRE || (await Preferences.get({ key: 'iaPassword' })).value || '';
  let res: Response | null = null;
  for (const p of mdp.split('\n').filter(Boolean)) {
    res = await fetch(relay('bera-pdf'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Mot-De-Passe': p }, body: JSON.stringify({ massif: n }) });
    if (res.status !== 401) break;
  }
  if (!res) throw new Error('mot de passe du serveur absent');
  if (!res.ok) {
    let e = `serveur HTTP ${res.status}`;
    try { e = ((await res.json()) as { erreur?: string }).erreur ?? e; } catch { /* pas JSON */ }
    throw new Error(e);
  }
  return res.arrayBuffer();
}
