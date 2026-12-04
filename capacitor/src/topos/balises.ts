// Itinéraires balisés d'OpenStreetMap (Seb, 4/12) : GR, GR de Pays, petites randos, VTT, vélo, ski de rando, pour toute
// la France, par le relais du VPS (/balises-liste, /balises-trace) qui les lit dans sa base refaite chaque lundi.
// Ils s'ajoutent à la même liste que Camptocamp, VisuGPX et Geotrek, marqués « Balisé ».
import { relayPost } from '../travel/travel';
import type { LonLat } from '../trails/osmTrails';
import type { Bike, C2cRoute, C2cSheet } from './c2c';
import { vgpxNum } from './visugpx';

export const OSM_ATTRIBUTION = 'Itinéraires balisés © contributeurs OpenStreetMap (ODbL)';

/** Niveau du réseau : 1 = GR ou grand itinéraire, 2 = GR de Pays ou régional, 3 = petite rando, boucle ou local. */
export type Niveau = 1 | 2 | 3;
export type BaliseAct = 'rando' | 'velo' | 'ski';

interface Row { id: number; act: 'rando' | 'vtt' | 'velo' | 'ski'; niveau: Niveau; nom: string; ref: string; reseau: string;
  symbole: string; couleur: string; description: string; site: string; boucle: boolean; distance_m: number; lat: number; lon: number }

/** Nom d'un niveau, au singulier (ligne de la liste) ou au pluriel (pastilles). */
export function niveauNom(n: Niveau, act: BaliseAct, pluriel = false) {
  if (act === 'ski') return 'Ski de rando';
  if (act === 'rando') return n === 1 ? 'GR' : n === 2 ? 'GR de Pays' : pluriel ? 'Petites randos' : 'Petite rando';
  return n === 1 ? (pluriel ? 'Grands itinéraires' : 'Grand itinéraire') : n === 2 ? (pluriel ? 'Régionaux' : 'Régional') : pluriel ? 'Locaux' : 'Local';
}

/** Couleurs du balisage en France (petit drapeau de la liste) : GR blanc et rouge, GR de Pays jaune et rouge, PR jaune. */
export function balisage(n: Niveau): [string, string] {
  return n === 1 ? ['#ffffff', '#d32f2f'] : n === 2 ? ['#f2d21b', '#d32f2f'] : ['#f2d21b', '#f2d21b'];
}

/** « GR 54 · Tour de l'Oisans », sans répéter le numéro s'il est déjà dans le nom. */
export function titreBalise(nom: string, ref: string) {
  if (!nom) return ref || 'Itinéraire balisé';
  if (!ref || nom.toLowerCase().includes(ref.toLowerCase())) return nom;
  return `${ref} · ${nom}`;
}

export function baliseRoute(x: Row): C2cRoute {
  const act: BaliseAct = x.act === 'rando' ? 'rando' : x.act === 'ski' ? 'ski' : 'velo';
  const bike: Bike | undefined = x.act === 'vtt' ? 'vtt' : x.act === 'velo' ? 'route' : undefined;
  return {
    // Numéro négatif (comme VisuGPX et Geotrek), préfixé pour ne croiser personne.
    id: vgpxNum(`osm:${x.id}`), src: 'osm', vid: String(x.id), title: titreBalise(x.nom, x.ref), summary: '',
    lon: x.lon, lat: x.lat, rating: niveauNom(x.niveau, act) + (x.boucle ? ' · boucle' : ''),
    heightUpM: null, elevMaxM: null, lengthM: x.distance_m || null, durations: [], vdesc: x.description,
    bike, srcName: 'Balisé', link: x.site || undefined, niveau: x.niveau,
  };
}

/** Itinéraires balisés dont un bout passe dans l'écran [ouest, sud, est, nord], du plus proche au plus loin du centre. */
export async function fetchBalises(bbox: [number, number, number, number], center: LonLat, act: BaliseAct, password: string): Promise<C2cRoute[]> {
  const r = await relayPost<{ itineraires?: Row[] }>('balises-liste', { cadre: bbox, centre: [center.lon, center.lat], activite: act }, password);
  return (r.itineraires ?? []).map(baliseRoute);
}

/** Page OpenStreetMap de l'itinéraire (relation ; voie seule, numéro négatif, pour certains itinéraires de ski). */
export function osmLink(vid: string) {
  const n = Number(vid);
  return n < 0 ? `https://www.openstreetmap.org/way/${-n}` : `https://www.openstreetmap.org/relation/${n}`;
}

/** Komoot ouvert à cet endroit de la carte (l'appli Komoot si elle est installée, sinon le site). */
export function komootLink(lat: number, lon: number, zoom: number) {
  return `https://www.komoot.com/plan/@${lat.toFixed(5)},${lon.toFixed(5)},${Math.round(Math.min(Math.max(zoom, 5), 18))}z`;
}

const key = (vid: string) => `osm:${vid}`;
export function savedBaliseSheet(r: C2cRoute): C2cSheet | null {
  try { return JSON.parse(localStorage.getItem(key(r.vid ?? '')) ?? 'null') as C2cSheet | null; } catch { return null; }
}

/**
 * Fiche : la description et le tracé principal (le plus long morceau continu, sans les variantes), gardée sur le téléphone.
 */
export async function fetchBaliseSheet(r: C2cRoute, password: string): Promise<C2cSheet> {
  const saved = savedBaliseSheet(r);
  if (saved) return saved;
  const t = await relayPost<{ morceaux?: [number, number][][] }>('balises-trace', { id: Number(r.vid) }, password);
  const line: LonLat[] = (t.morceaux?.[0] ?? []).map(([lon, lat]) => ({ lon, lat }));
  const s: C2cSheet = { ...r, description: r.vdesc ?? '', line };
  try { localStorage.setItem(key(r.vid ?? ''), JSON.stringify(s)); } catch { /* plein */ }
  return s;
}

/** Niveaux masqués par les pastilles GR / GR de Pays / Petites randos (choix gardé, tous modes). */
const NIVEAUX_KEY = 'niveauxMasques';
export function loadHiddenNiveaux(): Niveau[] {
  try { return JSON.parse(localStorage.getItem(NIVEAUX_KEY) ?? '[]') as Niveau[]; } catch { return []; }
}
export function toggleNiveau(hidden: Niveau[], n: Niveau): Niveau[] {
  const next = hidden.includes(n) ? hidden.filter((x) => x !== n) : [...hidden, n];
  try { localStorage.setItem(NIVEAUX_KEY, JSON.stringify(next)); } catch { /* plein */ }
  return next;
}
