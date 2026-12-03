// Bulletins avalanche hors de France (Seb, 3/12) : Italie, Suisse, Autriche, Espagne et Andorre, par les données
// ouvertes des services européens (EAWS, format CAAMLv6), lues par le relais du VPS (POST /eaws).
import { Preferences } from '@capacitor/preferences';
import { relayPost } from '../travel/travel';
import { IA_MOT_DE_PASSE_INTEGRE } from '../trails/webHikes';

export type PaysEaws = 'Italie' | 'Suisse' | 'Autriche' | 'Espagne et Andorre';
export interface RegionEaws { id: string; nom: string; pays: PaysEaws; lat: number; lon: number; km: number; officiel: string }

const EUREGIO = 'https://avalanche.report/';
const EAWS = 'https://www.avalanches.org/';
/** Régions (un service par région), centre approché et rayon pour trouver celle du centre de la carte. */
export const REGIONS_EAWS: RegionEaws[] = [
  { id: 'IT-21', nom: 'Piémont', pays: 'Italie', lat: 45.1, lon: 7.3, km: 90, officiel: EAWS },
  { id: 'IT-23', nom: "Vallée d'Aoste", pays: 'Italie', lat: 45.75, lon: 7.4, km: 45, officiel: EAWS },
  { id: 'IT-25', nom: 'Lombardie', pays: 'Italie', lat: 46.2, lon: 9.9, km: 70, officiel: EAWS },
  { id: 'IT-32-BZ', nom: 'Haut-Adige', pays: 'Italie', lat: 46.65, lon: 11.4, km: 55, officiel: EUREGIO },
  { id: 'IT-32-TN', nom: 'Trentin', pays: 'Italie', lat: 46.1, lon: 11.1, km: 50, officiel: EUREGIO },
  { id: 'IT-34', nom: 'Vénétie', pays: 'Italie', lat: 46.4, lon: 12.1, km: 50, officiel: EAWS },
  { id: 'IT-36', nom: 'Frioul', pays: 'Italie', lat: 46.4, lon: 13.0, km: 50, officiel: EAWS },
  { id: 'IT-42', nom: 'Ligurie', pays: 'Italie', lat: 44.15, lon: 7.8, km: 40, officiel: EAWS },
  { id: 'IT-57', nom: 'Marches', pays: 'Italie', lat: 42.9, lon: 13.25, km: 40, officiel: EAWS },
  { id: 'CH', nom: 'Suisse', pays: 'Suisse', lat: 46.6, lon: 8.3, km: 130, officiel: 'https://whiterisk.ch/fr/conditions' },
  { id: 'AT-08', nom: 'Vorarlberg', pays: 'Autriche', lat: 47.2, lon: 9.95, km: 40, officiel: EAWS },
  { id: 'AT-07', nom: 'Tyrol', pays: 'Autriche', lat: 47.15, lon: 11.3, km: 80, officiel: EUREGIO },
  { id: 'AT-05', nom: 'Salzbourg', pays: 'Autriche', lat: 47.3, lon: 13.1, km: 60, officiel: EAWS },
  { id: 'AT-02', nom: 'Carinthie', pays: 'Autriche', lat: 46.8, lon: 13.8, km: 60, officiel: EAWS },
  { id: 'AT-06', nom: 'Styrie', pays: 'Autriche', lat: 47.4, lon: 14.7, km: 70, officiel: EAWS },
  { id: 'AT-04', nom: 'Haute-Autriche', pays: 'Autriche', lat: 47.65, lon: 14.0, km: 50, officiel: EAWS },
  { id: 'AT-03', nom: 'Basse-Autriche', pays: 'Autriche', lat: 47.75, lon: 15.6, km: 50, officiel: EAWS },
  { id: 'ES-CT', nom: 'Catalogne', pays: 'Espagne et Andorre', lat: 42.35, lon: 1.7, km: 60, officiel: EAWS },
  { id: 'ES-CT-L', nom: "Val d'Aran", pays: 'Espagne et Andorre', lat: 42.72, lon: 0.82, km: 20, officiel: EAWS },
  { id: 'AD', nom: 'Andorre', pays: 'Espagne et Andorre', lat: 42.55, lon: 1.55, km: 18, officiel: EAWS },
];
export const PAYS_EAWS: PaysEaws[] = ['Italie', 'Suisse', 'Autriche', 'Espagne et Andorre'];

const distKm = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.hypot((b.lon - a.lon) * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180), b.lat - a.lat) * 111.32;

/** Région EAWS du lieu : la plus proche dont le rayon le contient (approché, pour mettre en avant). */
export function regionEaws(lat: number, lon: number): RegionEaws | null {
  let best: RegionEaws | null = null, d = Infinity;
  for (const r of REGIONS_EAWS) {
    const x = distKm({ lat, lon }, r);
    if (x <= r.km && x / r.km < d) { d = x / r.km; best = r; }
  }
  return best;
}

export interface NoteEaws { v: number; bas: string; haut: string }
export interface ProblemeEaws { type: string; bas: string; haut: string; aspects: string[] }
export interface BulletinEaws {
  zones: string[]; debut: string; fin: string; notes: NoteEaws[]; maxi: number | null; problemes: ProblemeEaws[];
  resume: string; texte: string; neige: string; tendance: string; langue: string;
}
export interface RegionDuJour { id: string; jour?: string; maxi?: number | null; bulletins?: BulletinEaws[]; erreur?: string }

export async function chargerEaws(ids: string[]): Promise<RegionDuJour[]> {
  const mdp = IA_MOT_DE_PASSE_INTEGRE || (await Preferences.get({ key: 'iaPassword' })).value || '';
  return (await relayPost<{ regions?: RegionDuJour[] }>('eaws', { regions: ids }, mdp)).regions ?? [];
}

export const NIVEAU_EAWS = ['', 'faible', 'limité', 'marqué', 'fort', 'très fort'];
export const PROBLEMES_EAWS: Record<string, string> = {
  new_snow: 'Neige fraîche', wind_slab: 'Neige ventée', persistent_weak_layers: 'Couches fragiles persistantes',
  wet_snow: 'Neige mouillée', gliding_snow: 'Avalanches de glissement', cornices: 'Corniches',
  no_distinct_avalanche_problem: 'Pas de problème marqué', favourable_situation: 'Situation favorable',
};
const POINTS: Record<string, string> = { N: 'N', NE: 'NE', E: 'E', SE: 'SE', S: 'S', SW: 'SO', W: 'O', NW: 'NO' };

/** « au-dessus de 2 400 m », « en dessous de la limite des forêts », « à toutes les altitudes ». */
export function altitudeEaws(bas: string, haut: string): string {
  const m = (x: string) => (x === 'treeline' ? 'la limite des forêts' : `${Number(x).toLocaleString('fr-FR')} m`);
  if (bas && haut) return `entre ${m(bas)} et ${m(haut)}`;
  if (bas) return `au-dessus de ${m(bas)}`;
  if (haut) return `en dessous de ${m(haut)}`;
  return 'à toutes les altitudes';
}
export const aspectsEaws = (a: string[]) => (a.length === 0 || a.length >= 8 ? 'toutes orientations' : a.map((x) => POINTS[x] ?? x).join(', '));
