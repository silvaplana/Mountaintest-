// ⛷ Ski de rando en Italie : sorties et itinéraires Camptocamp (API ouverte, sans clé), à côté de skitour qui couvre
// surtout la France (Seb, 3/12). Les numéros sont gardés en négatif (-numéro Camptocamp) pour ne jamais se mélanger
// avec ceux de skitour dans les listes, les fiches gardées et la carte.
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { C2C_API, fromMercator, parseLine, plainText, toMercator } from '../topos/c2c';
import type { OutingRow, OutingSheet, TopoPoint, TopoRow, TopoSheet } from './skitour';

/** Zones italiennes proposées avec les massifs skitour : [nom, [ouest, sud, est, nord]]. */
export const ZONES_ITALIE: [string, [number, number, number, number]][] = [
  ["Vallée d'Aoste", [6.8, 45.46, 7.95, 45.99]],
  ['Piémont ouest (Suse, Lanzo, Orco)', [6.6, 44.85, 7.75, 45.46]],
  ['Piémont sud (Cuneo)', [6.85, 44.05, 7.95, 44.85]],
  ['Ossola - Sesia', [7.75, 45.6, 8.6, 46.45]],
  ['Lombardie', [8.6, 45.8, 10.6, 46.6]],
  ['Trentin - Haut-Adige', [10.4, 45.7, 12.5, 47.1]],
];
export const GROUPE_ITALIE = 'Italie (Camptocamp)';
export const estZoneItalie = (nom: string) => ZONES_ITALIE.some(([n]) => n === nom);
/** Zone italienne d'un point (centre de la carte), sinon null. */
export const zoneDe = (lon: number, lat: number) =>
  ZONES_ITALIE.find(([, b]) => lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3])?.[0] ?? null;

export const estC2c = (id: number) => id < 0;
export const C2C_SORTIE_URL = (n: number) => `https://www.camptocamp.org/outings/${n}/fr`;
export const C2C_ITI_URL = (n: number) => `https://www.camptocamp.org/routes/${n}/fr`;

interface Locale { lang?: string; title?: string; title_prefix?: string; summary?: string | null; description?: string | null;
  conditions?: string | null; remarks?: string | null; gear?: string | null; access_comment?: string | null }
interface Doc {
  document_id: number; type?: string; waypoint_type?: string;
  locales?: Locale[]; geometry?: { geom?: string | null; geom_detail?: string | null } | null;
  date_start?: string; elevation?: number | null; elevation_max?: number | null; elevation_min?: number | null; height_diff_up?: number | null;
  ski_rating?: string | null; ski_exposition?: string | null; labande_global_rating?: string | null; orientations?: string[] | null;
  condition_rating?: string | null; author?: { name?: string } | null;
  areas?: { area_type?: string; locales?: { title?: string }[] }[] | null;
  associations?: { routes?: Doc[]; waypoints?: Doc[]; users?: { name?: string }[] } | null;
}
/** Les cadres débordent en Suisse et en France : on ne garde que ce que Camptocamp classe en Italie. */
export const enItalie = (d: Doc) => {
  const pays = (d.areas ?? []).filter((a) => a.area_type === 'country');
  return !pays.length || pays.some((a) => a.locales?.some((l) => /^ital/i.test(l.title ?? '')));
};
const loc = (d: Doc): Locale => d.locales?.find((l) => l.lang === 'fr') ?? d.locales?.[0] ?? {};
const titre = (d: Doc) => { const l = loc(d); return [l.title_prefix?.trim(), l.title?.trim()].filter(Boolean).join(' : ') || `Camptocamp ${d.document_id}`; };
function point(d: Doc): { lon: number; lat: number } | null {
  try {
    const g = JSON.parse(d.geometry?.geom ?? 'null') as { coordinates?: [number, number] } | null;
    return g?.coordinates ? fromMercator(g.coordinates[0], g.coordinates[1]) : null;
  } catch { return null; }
}
const bboxParam = (b: [number, number, number, number]) => {
  const [x1, y1] = toMercator(b[0], b[1]), [x2, y2] = toMercator(b[2], b[3]);
  return `${Math.round(x1)},${Math.round(y1)},${Math.round(x2)},${Math.round(y2)}`;
};
const jourIso = (d: Date) => d.toISOString().slice(0, 10);
/** Sommet cherché ailleurs : le titre Camptocamp avant « : » (« Mont Fallère : versant S » → « Mont Fallère »). */
export const sommetDuTitre = (t: string) => t.split(' : ')[0].trim();

async function getJson(url: string) {
  if (Capacitor.isNativePlatform()) {
    const r = await CapacitorHttp.get({ url, headers: { Accept: 'application/json' } });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

export function sortieDe(d: Doc, zone: string): OutingRow | null {
  const p = point(d);
  const t = d.date_start ? Date.parse(`${d.date_start}T12:00:00`) : NaN;
  if (!Number.isFinite(t)) return null;
  return {
    id: -d.document_id, titre: titre(d), date: Math.round(t / 1000), massif: zone, sommet: sommetDuTitre(titre(d)),
    altitude: d.elevation_max ?? null, lat: p?.lat ?? null, lon: p?.lon ?? null, denivele: d.height_diff_up ?? null,
    dif_ski: d.ski_rating ?? null, orientation: '', auteurs: d.author?.name ?? '', url: C2C_SORTIE_URL(d.document_id),
  };
}

/** Sorties de ski de rando des zones choisies, des `jours` derniers jours (les 100 plus récentes par zone). */
export async function fetchSortiesItalie(jours: number, zones: string[]): Promise<OutingRow[]> {
  const fin = new Date(), debut = new Date(Date.now() - jours * 86400_000);
  const lots = await Promise.all(ZONES_ITALIE.filter(([n]) => zones.includes(n)).map(async ([n, b]) => {
    const j = await getJson(`${C2C_API}/outings?act=skitouring&bbox=${bboxParam(b)}&date=${jourIso(debut)},${jourIso(fin)}&pl=fr&limit=100`) as { documents?: Doc[] };
    return (j.documents ?? []).filter(enItalie).map((d) => sortieDe(d, n)).filter((o): o is OutingRow => o != null);
  }));
  const vus = new Set<number>();
  return lots.flat().filter((o) => !vus.has(o.id) && vus.add(o.id)).sort((a, b) => b.date - a.date);
}

const SORTIES_KEY = 'c2cSkiSorties';
const lireFiches = <T extends { id: number }>(k: string): T[] => { try { const v = JSON.parse(localStorage.getItem(k) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const garder = <T extends { id: number }>(k: string, x: T) => {
  try { localStorage.setItem(k, JSON.stringify([x, ...lireFiches<T>(k).filter((y) => y.id !== x.id)].slice(0, 50))); } catch { /* plein */ }
};
export const savedSortieC2c = (id: number) => lireFiches<OutingSheet>(SORTIES_KEY).find((f) => f.id === id) ?? null;

export function ficheSortieDe(d: Doc, row: OutingRow): OutingSheet {
  const l = loc(d);
  const routes = d.associations?.routes ?? [];
  return {
    ...row, auteurs: d.associations?.users?.map((u) => u.name).filter(Boolean).join(', ') || row.auteurs,
    sommets: [], depart: '', topos: routes.map(titre), conditions: plainText(l.conditions), neige: [],
    recit: plainText(l.description), photos: [],
  };
}
/** Fiche d'une sortie Camptocamp ; les 50 dernières ouvertes sont gardées pour le hors ligne. */
export async function fetchSortieC2c(row: OutingRow): Promise<OutingSheet> {
  const f = ficheSortieDe(await getJson(`${C2C_API}/outings/${-row.id}?l=fr`) as Doc, row);
  garder(SORTIES_KEY, f);
  return f;
}

export function itiDe(d: Doc, massif = ''): TopoRow | null {
  const p = point(d);
  if (!p) return null;
  return {
    id: -d.document_id, nom: titre(d), url: C2C_ITI_URL(d.document_id), massif, orientation: (d.orientations ?? []).join(', '),
    denivele: d.height_diff_up ?? null, dif_ski: d.ski_rating ?? '', difficulte: d.labande_global_rating ?? '',
    expo: d.ski_exposition ?? '', gpx: false, depart: { nom: '', altitude: null, lat: p.lat, lon: p.lon },
  };
}
/** Itinéraires de ski de rando d'un cadre [ouest, sud, est, nord] (au plus `max`, par lots de 100). */
export async function fetchItisC2c(b: [number, number, number, number], massif = '', max = 100): Promise<TopoRow[]> {
  const out: TopoRow[] = [];
  for (let offset = 0; offset < max; offset += 100) {
    const j = await getJson(`${C2C_API}/routes?act=skitouring&bbox=${bboxParam(b)}&pl=fr&limit=100&offset=${offset}`) as { documents?: Doc[]; total?: number };
    for (const d of (j.documents ?? []).filter(enItalie)) { const t = itiDe(d, massif); if (t) out.push(t); }
    if (!j.documents?.length || offset + 100 >= (j.total ?? 0)) break;
  }
  return out;
}
/** Itinéraires des zones italiennes choisies (onglet Topos), 200 au plus par zone. */
export async function fetchItisItalie(zones: string[]): Promise<TopoRow[]> {
  const lots = await Promise.all(ZONES_ITALIE.filter(([n]) => zones.includes(n)).map(([n, b]) => fetchItisC2c(b, n, 200)));
  return lots.flat();
}

const ITIS_KEY = 'c2cSkiItis';
export const savedItiC2c = (id: number) => lireFiches<TopoSheet>(ITIS_KEY).find((t) => t.id === id) ?? null;
export function ficheItiDe(d: Doc): TopoSheet {
  const l = loc(d);
  const pt = (w: Doc): TopoPoint => { const p = point(w); return { nom: titre(w), altitude: w.elevation ?? w.elevation_max ?? null, lat: p?.lat ?? null, lon: p?.lon ?? null }; };
  const wps = d.associations?.waypoints ?? [];
  // Départ : le point d'accès (parking), sinon le refuge ou la cabane d'où part la course.
  const acces = wps.find((w) => w.waypoint_type === 'access') ?? wps.find((w) => w.waypoint_type === 'hut');
  const p = point(d);
  return {
    id: -d.document_id, nom: titre(d), url: C2C_ITI_URL(d.document_id), massif: '', orientation: (d.orientations ?? []).join(', '),
    denivele: d.height_diff_up ?? null, dif_ski: d.ski_rating ?? '', difficulte: d.labande_global_rating ?? '', expo: d.ski_exposition ?? '',
    depart: acces ? pt(acces) : p ? { nom: 'Point de l’itinéraire', altitude: d.elevation_min ?? null, lat: p.lat, lon: p.lon } : null,
    sommets: wps.filter((w) => w.waypoint_type === 'summit').map(pt),
    presentation: plainText(l.summary), itineraire: plainText(l.description), variantes: '', remarques: plainText(l.remarks),
    materiel: plainText(l.gear), auteur: 'contributeurs Camptocamp', gpx: '',
    trace: parseLine(d.geometry?.geom_detail).map((q) => [q.lon, q.lat] as [number, number]),
  };
}
/** Fiche d'un itinéraire Camptocamp (numéro négatif) ; les 50 derniers ouverts sont gardés. */
export async function fetchItiC2c(id: number): Promise<TopoSheet> {
  const t = ficheItiDe(await getJson(`${C2C_API}/routes/${-id}?l=fr`) as Doc);
  garder(ITIS_KEY, t);
  return t;
}

// 🗺 Carte topos en Italie : itinéraires Camptocamp par cases de 0,1° autour du centre (cadre de 0,3°), gardées 7 jours.
const CASES_KEY = 'c2cSkiCases';
const caseDe = (lat: number, lon: number) => `${(Math.round(lat * 10) / 10).toFixed(1)},${(Math.round(lon * 10) / 10).toFixed(1)}`;
function lireCases(): Record<string, { t: number; itis: TopoRow[] }> {
  try { const v = JSON.parse(localStorage.getItem(CASES_KEY) ?? '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
export const itisDejaLus = (lat: number, lon: number) => {
  const c = lireCases()[caseDe(lat, lon)];
  return !!c && Date.now() - c.t < 7 * 86400_000;
};
const enCours = new Set<string>();
export async function fetchItisAutour(lat: number, lon: number): Promise<void> {
  const k = caseDe(lat, lon);
  if (enCours.has(k)) return;
  const [la, lo] = k.split(',').map(Number);
  enCours.add(k);
  let itis: TopoRow[];
  try { itis = await fetchItisC2c([lo - 0.15, la - 0.15, lo + 0.15, la + 0.15], zoneDe(lo, la) ?? ''); } finally { enCours.delete(k); }
  const all = lireCases();
  delete all[k];
  all[k] = { t: Date.now(), itis };
  const keys = Object.keys(all).slice(-40);
  try { localStorage.setItem(CASES_KEY, JSON.stringify(Object.fromEntries(keys.map((x) => [x, all[x]])))); } catch { /* plein */ }
}
/** Tous les itinéraires des cases gardées (sans doublon). */
export function tousItisGardes(): TopoRow[] {
  const vus = new Set<number>();
  return Object.values(lireCases()).flatMap((c) => c.itis).filter((t) => !vus.has(t.id) && vus.add(t.id));
}
