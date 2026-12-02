// Écran « Conditions » du ski (Seb, 2/12) : pour des massifs et des points choisis, le risque et l'enneigement du
// dernier bulletin avalanche, puis les prévisions Météo-France (via Open-Meteo) au jour et à l'heure choisis.
import { DAYS, OPEN_METEO } from './openMeteo';
import type { EcheanceBulletin, MeteoBulletin } from './bera';
import { MASSIFS_BERA } from './liensCourse';

/** Altitude des prévisions d'un massif (un point nommé garde la sienne). */
export const ALTI_MASSIF = 2000;

/**
 * Massifs de skitour.fr → massifs du bulletin Météo-France (numéros officiels). Les découpages ne sont pas les mêmes :
 * un massif skitour peut toucher deux massifs du bulletin, et certains n'en ont aucun (Jura, Vosges, Préalpes…).
 */
const SKITOUR_BERA: Record<string, number[]> = {
  'bornes - aravis': [2], 'chablais - faucigny': [1], 'haut giffre - aiguilles rouges': [1, 3], 'mont blanc': [3],
  'alpes grees n': [6], 'alpes grees s': [11], 'bauges': [4], 'beaufortain': [5], 'lauziere - cheval noir': [9], 'vanoise': [10],
  'belledonne': [8], 'chartreuse': [7], 'grandes rousses - arves': [12], 'taillefer - matheysine': [15], 'vercors': [14],
  'cerces - thabor - mont cenis': [13], 'devoluy': [18], 'ecrins': [16, 15], 'queyras - alpes cozie n': [17],
  'corse': [40, 41], 'mercantour - alpes maritimes italiennes': [23], 'prealpes de digne': [22],
  'ubaye - parpaillon - alpes cozie s': [21, 20],
  'andorre - ariege': [70, 71], 'canigo - catalogne est': [74], 'cerdagne - capcir - conflent': [73, 74],
  'couserans - catalogne ouest': [69], 'luchon - posets - maladeta': [68], 'mont-perdu - gavarnie - bigorre': [66, 67],
  'navarre - bearn': [64, 65],
};
const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Massifs du bulletin couverts par des massifs skitour (dans l'ordre, sans doublon). */
export function massifsDeSkitour(noms: string[]): number[] {
  const out: number[] = [];
  for (const n of noms) for (const b of SKITOUR_BERA[sansAccents(n)] ?? []) if (!out.includes(b)) out.push(b);
  return out;
}

export const nomMassif = (n: number) => MASSIFS_BERA.find((m) => m.n === n)?.nom ?? `Massif ${n}`;

export const MOTS_RISQUE = ['', 'Risque faible', 'Risque limité', 'Risque marqué', 'Risque fort', 'Risque très fort'];

/** Point nommé posé sur la carte (skieurs experts). */
export interface PointNomme { nom: string; lat: number; lon: number; on: boolean }
/** Choix retenu sur le téléphone : massifs skitour ou autre choix, et les points. */
export interface ChoixConditions { mode: 'skitour' | 'autre'; autres: number[]; points: PointNomme[]; replies?: number[] }
const CLE = 'conditionsChoix';
export function lireChoix(): ChoixConditions {
  try {
    const c = JSON.parse(localStorage.getItem(CLE) ?? 'null') as ChoixConditions | null;
    if (c && Array.isArray(c.autres) && Array.isArray(c.points)) return c;
  } catch { /* rien de gardé */ }
  return { mode: 'skitour', autres: [], points: [] };
}
export function garderChoix(c: ChoixConditions) { try { localStorage.setItem(CLE, JSON.stringify(c)); } catch { /* ignoré */ } }

/** Prévision horaire d'un lieu. `alti` : altitude des prévisions (celle demandée, ou celle du relief au point). */
export interface Prevision {
  start: number; alti: number | null;
  code: (number | null)[]; temp: (number | null)[]; iso0: (number | null)[]; neige: (number | null)[]; vent: (number | null)[]; dir: (number | null)[];
  /** Heures venues du modèle européen (au-delà des modèles Météo-France) : une tendance, comme sur le site Météo-France. */
  tendance?: boolean[];
}

/** Jours de tendance (Seb, 2/12 : « Météo-France propose la météo à 14 j ») : modèle européen ECMWF après Météo-France. */
export const JOURS_TENDANCE = 14;

/**
 * Adresse Open-Meteo pour des lieux. Avec `altitude`, les températures sont ramenées à cette altitude ; sans,
 * Open-Meteo prend le relief à 90 m du point (et le renvoie dans « elevation »).
 */
export function urlPrevisions(lieux: { lat: number; lon: number }[], altitude?: number, tendance = false): string {
  const q = new URLSearchParams({
    latitude: lieux.map((p) => p.lat.toFixed(4)).join(','), longitude: lieux.map((p) => p.lon.toFixed(4)).join(','),
    hourly: 'weather_code,temperature_2m,freezing_level_height,snowfall,wind_speed_10m,wind_direction_10m',
    models: tendance ? 'ecmwf_ifs025' : 'meteofrance_seamless', forecast_days: String(tendance ? JOURS_TENDANCE : DAYS), timezone: 'auto',
  });
  if (altitude != null) q.set('elevation', lieux.map(() => String(altitude)).join(','));
  return `${OPEN_METEO}?${q}`;
}

interface Reponse {
  elevation?: number; error?: boolean; reason?: string;
  hourly: { time: string[]; weather_code: (number | null)[]; temperature_2m: (number | null)[]; freezing_level_height?: (number | null)[];
    snowfall?: (number | null)[]; wind_speed_10m: (number | null)[]; wind_direction_10m: (number | null)[] };
}
export function lirePrevisions(json: unknown): Prevision[] {
  const l = (Array.isArray(json) ? json : [json]) as Reponse[];
  if (l[0]?.error) throw new Error(l[0].reason ?? 'Open-Meteo : erreur');
  return l.map((a) => {
    const h = a.hourly, vide = h.time.map(() => null);
    return {
      start: new Date(h.time[0]).getTime(), alti: typeof a.elevation === 'number' ? a.elevation : null,
      code: h.weather_code, temp: h.temperature_2m, iso0: h.freezing_level_height ?? vide, neige: h.snowfall ?? vide,
      vent: h.wind_speed_10m, dir: h.wind_direction_10m,
    };
  });
}

async function charger(url: string): Promise<Prevision[]> {
  const r = await fetch(url);
  let json: unknown = null;
  try { json = await r.json(); } catch { /* pas JSON */ }
  if (!r.ok) throw new Error((json as { reason?: string } | null)?.reason ?? `Open-Meteo : HTTP ${r.status}`);
  return lirePrevisions(json);
}

/**
 * Prolonge une prévision Météo-France par la tendance ECMWF : mêmes heures que Météo-France tant qu'il en donne,
 * puis celles du modèle européen, marquées « tendance ».
 */
export function prolonger(mf: Prevision, ec: Prevision): Prevision {
  const decal = Math.round((mf.start - ec.start) / 3_600_000);
  const n = Math.max(mf.code.length, ec.code.length - decal);
  const out: Prevision = { start: mf.start, alti: mf.alti, code: [], temp: [], iso0: [], neige: [], vent: [], dir: [], tendance: [] };
  const champs = ['code', 'temp', 'iso0', 'neige', 'vent', 'dir'] as const;
  for (let i = 0; i < n; i++) {
    const deMf = mf.code[i] != null;
    // Le modèle européen est moins fin dans le temps (pas de 3 h puis 6 h) : on prend l'heure donnée la plus proche.
    const j = deMf ? i : [0, -1, 1, -2, 2, -3, 3].map((k) => i + decal + k).find((k) => ec.code[k] != null) ?? i + decal;
    for (const c of champs) out[c].push(deMf ? mf[c][i] ?? null : ec[c][j] ?? null);
    out.tendance!.push(!deMf);
  }
  return out;
}

export async function chargerPrevisions(lieux: { lat: number; lon: number }[], altitude?: number): Promise<Prevision[]> {
  if (!lieux.length) return [];
  const [mf, ec] = await Promise.all([charger(urlPrevisions(lieux, altitude)), charger(urlPrevisions(lieux, altitude, true)).catch(() => null)]);
  return ec ? mf.map((p, i) => (ec[i] ? prolonger(p, ec[i]) : p)) : mf;
}

/** Ce qu'on montre à l'heure `t` : temps, température, isotherme 0 °C, neige tombée sur les 24 h d'avant, vent. */
export function aLHeure(p: Prevision, t: number) {
  const i = Math.floor((t - p.start) / 3_600_000);
  if (i < 0 || i >= p.code.length || p.code[i] == null) return null;
  let neige24: number | null = null;
  for (let k = Math.max(0, i - 23); k <= i; k++) if (p.neige[k] != null) neige24 = (neige24 ?? 0) + (p.neige[k] as number);
  return { code: p.code[i] as number, temp: p.temp[i], iso0: p.iso0[i], neige24, vent: p.vent[i], dir: p.dir[i], tendance: !!p.tendance?.[i] };
}

/** D'où vient le vent, en lettres (« N », « SO »). */
export function rose(dir: number) {
  return ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][Math.round((((dir % 360) + 360) % 360) / 45) % 8];
}

/** Famille d'icône pour un code temps OMM. */
export type Temps = 'soleil' | 'eclaircies' | 'couvert' | 'brouillard' | 'pluie' | 'neige' | 'orage';
export function familleTemps(code: number): Temps {
  if (code === 0) return 'soleil';
  if (code === 1 || code === 2) return 'eclaircies';
  if (code === 45 || code === 48) return 'brouillard';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'neige';
  if (code >= 95) return 'orage';
  if (code >= 51) return 'pluie';
  return 'couvert';
}

/**
 * Hauteur de neige estimée à une altitude, d'après les niveaux du bulletin (moyenne nord/sud, interpolée entre deux
 * niveaux) ; null sous le plus bas niveau donné ou si le bulletin ne donne rien d'utile.
 */
export function neigeA(alti: number, niveaux: { alti: number | null; n: number | null; s: number | null }[]): number | null {
  const pts = niveaux
    .map((x) => ({ a: x.alti, h: x.n != null && x.s != null ? (x.n + x.s) / 2 : x.n ?? x.s }))
    .filter((x): x is { a: number; h: number } => x.a != null && x.h != null)
    .sort((a, b) => a.a - b.a);
  if (!pts.length) return null;
  if (alti < pts[0].a) return null;
  for (let k = 1; k < pts.length; k++)
    if (alti <= pts[k].a) return Math.round(pts[k - 1].h + (alti - pts[k - 1].a) * (pts[k].h - pts[k - 1].h) / (pts[k].a - pts[k - 1].a));
  return pts[pts.length - 1].h;
}

/**
 * Libellé du temps avec les mots de Météo-France (Seb, 2/12 : « Averses », « Pluie faible »…), d'après le code
 * temps OMM des modèles AROME/ARPEGE.
 */
export function libelleMeteoFrance(code: number): string {
  const t: Record<number, string> = {
    0: 'Ensoleillé', 1: 'Éclaircies', 2: 'Éclaircies', 3: 'Très nuageux', 45: 'Brouillard', 48: 'Brouillard givrant',
    51: 'Bruine', 53: 'Bruine', 55: 'Bruine', 56: 'Bruine verglaçante', 57: 'Bruine verglaçante',
    61: 'Pluie faible', 63: 'Pluie modérée', 65: 'Pluie forte', 66: 'Pluie verglaçante', 67: 'Pluie verglaçante',
    71: 'Neige faible', 73: 'Neige modérée', 75: 'Neige forte', 77: 'Grésil',
    80: 'Averses', 81: 'Averses de pluie', 82: 'Averses de pluie forte', 85: 'Averses de neige', 86: 'Averses de neige forte',
    95: 'Orages', 96: 'Orages avec grêle', 99: 'Orages avec grêle',
  };
  return t[code] ?? 'Temps inconnu';
}

/**
 * Échéance du bulletin avalanche qui couvre le moment `t` (Seb, 2/12 : « le plus exact possible ») : chaque échéance
 * (6 h, 12 h, 18 h, minuit) vaut pour les 3 h avant et les 3 h après. null hors des échéances données.
 */
export function echeanceBulletin(m: MeteoBulletin | null | undefined, t: number): EcheanceBulletin | null {
  let best: EcheanceBulletin | null = null, d = Infinity;
  for (const e of m?.echeances ?? []) {
    const x = Math.abs(new Date(e.date).getTime() - t);
    if (e.temps != null && x < d) { d = x; best = e; }
  }
  return d < 3 * 3_600_000 ? best : null;
}

/** Temps sensible du bulletin (codes de la notice Météo-France) : libellé et famille d'icône. */
const TEMPS_BULLETIN: Record<number, [string, Temps]> = {
  0: ['Clair', 'soleil'], 1: ['Peu nuageux', 'eclaircies'], 2: ['Nuageux', 'eclaircies'], 3: ['Très nuageux', 'couvert'],
  4: ['Couvert', 'couvert'], 6: ['Voilé', 'eclaircies'], 7: ['Mer de nuages', 'brouillard'], 32: ['Brouillard', 'brouillard'],
  38: ['Brouillard givrant', 'brouillard'], 51: ['Pluie faible', 'pluie'], 53: ['Pluie forte', 'pluie'], 58: ['Pluie et neige mêlées', 'neige'],
  59: ['Pluie verglaçante', 'pluie'], 61: ['Neige faible', 'neige'], 63: ['Neige forte', 'neige'], 70: ['Averses', 'pluie'],
  71: ['Rares averses', 'pluie'], 77: ['Averses de pluie et neige mêlées', 'neige'], 80: ['Averses de neige', 'neige'],
  85: ['Averses de grêle', 'orage'], 90: ['Orages', 'orage'], 99: ['Orages violents', 'orage'],
};
export const libelleBulletin = (c: number) => TEMPS_BULLETIN[c]?.[0] ?? 'Temps inconnu';
export const familleBulletin = (c: number): Temps => TEMPS_BULLETIN[c]?.[1] ?? 'couvert';
/** Direction du bulletin (« SO », « Vrb », « _ ») en mots de l'écran. */
export const directionBulletin = (d: string | null) => (!d || d === '_' || d.toLowerCase() === 'vrb' ? 'variable' : d.replace(/W/g, 'O'));

/**
 * Cases du sélecteur (Seb, 2/12) : aujourd'hui (dès l'heure en cours) et demain heure par heure, puis 4 quarts par
 * jour (nuit 3 h, matin 9 h, après-midi 15 h, soir 21 h) jusqu'à `jours` jours.
 */
export interface CaseMoment { t: number; jour: number; libelle: string; heure: string }
export const QUARTS: [string, number][] = [['Nuit', 3], ['Matin', 9], ['Aprèm', 15], ['Soir', 21]];
export function casesMoment(maintenant: number, jours: number): CaseMoment[] {
  const j0 = new Date(maintenant); j0.setHours(0, 0, 0, 0);
  const h0 = new Date(maintenant); h0.setMinutes(0, 0, 0);
  const out: CaseMoment[] = [];
  for (let j = 0; j < jours; j++) {
    const d = new Date(j0); d.setDate(d.getDate() + j);
    if (j < 2) {
      for (let h = 0; h < 24; h++) { const x = new Date(d); x.setHours(h); if (x.getTime() >= h0.getTime()) out.push({ t: x.getTime(), jour: j, libelle: `${h} h`, heure: '' }); }
    } else {
      for (const [nom, h] of QUARTS) { const x = new Date(d); x.setHours(h); out.push({ t: x.getTime(), jour: j, libelle: nom, heure: `${h} h` }); }
    }
  }
  return out;
}
