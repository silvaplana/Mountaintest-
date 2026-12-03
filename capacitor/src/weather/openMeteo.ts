// Météo posée sur la carte : prévisions des modèles Météo-France (AROME France HD 1,5 km jusqu'à 2 jours,
// puis ARPEGE jusqu'à 4 jours) redistribuées par Open-Meteo (sans clé, gratuit en usage non commercial,
// données CC BY 4.0, 10 000 appels par jour). Même code côté Kotlin (Weather.kt).
import type { Bbox } from '../config';
import { inItaly } from '../italie/osmTopo';
import { inSwitzerland } from '../suisse/swisstopo';
import { inAustria } from '../autriche/osmTopo';

export const OPEN_METEO = 'https://api.open-meteo.com/v1/forecast';
export const ATTRIBUTION = 'Météo-France (AROME, ARPEGE) via Open-Meteo';
export const ATTRIBUTION_TENDANCE = 'modèle européen (ECMWF) via Open-Meteo';
/**
 * Modèle du pays (Seb, 3/12) : le service national, le plus fin en montagne ; ailleurs Météo-France (ARPEGE couvre
 * l'Europe). Au-delà de son échéance, le modèle européen prend le relais comme pour Météo-France.
 */
export interface ModeleMeteo { id: string; attribution: string }
export const MODELES: Record<string, ModeleMeteo> = {
  france: { id: 'meteofrance_seamless', attribution: ATTRIBUTION },
  italie: { id: 'italia_meteo_arpae_icon_2i', attribution: 'ItaliaMeteo (ICON-2I) via Open-Meteo' },
  suisse: { id: 'meteoswiss_icon_seamless', attribution: 'MeteoSwiss (ICON-CH) via Open-Meteo' },
  autriche: { id: 'geosphere_claef_austria', attribution: 'GeoSphere Austria (C-LAEF) via Open-Meteo' },
};
export function modelePays(lat: number, lon: number): keyof typeof MODELES {
  if (inSwitzerland(lon, lat)) return 'suisse';
  if (inItaly(lon, lat)) return 'italie';
  if (inAustria(lon, lat)) return 'autriche';
  return 'france';
}
/** Source des points montrés : « ItaliaMeteo (ICON-2I) via Open-Meteo », ou plusieurs près d'une frontière. */
export function attributionDe(points: { modele?: string }[]): string {
  const noms = [...new Set(points.map((p) => p.modele ?? 'france'))].map((m) => (MODELES[m] ?? MODELES.france).attribution.replace(' via Open-Meteo', ''));
  return `${noms.length ? noms.join(' · ') : MODELES.france.attribution.replace(' via Open-Meteo', '')} via Open-Meteo`;
}
/** Jours de prévision demandés (AROME couvre 2 jours, ARPEGE prend le relais). */
export const DAYS = 4;
/** Jours proposés dans la barre météo de la carte (Seb, 2/12) : Météo-France, puis la tendance du modèle européen. */
export const DAYS_CARTE = 14;
/** Au-delà, on redemande au serveur (les modèles sortent toutes les 3 h). */
export const FRESH_MS = 60 * 60 * 1000;
/** Nombre maximal de points demandés d'un coup (une seule requête, latitudes séparées par des virgules). */
export const MAX_POINTS = 30;

/** Prévision horaire en un point : une case par heure, à partir de `start` (heure locale, minutes à 0). */
export interface PointForecast {
  lat: number; lon: number;
  /** Heure de la première case, en ms. */
  start: number;
  /** Heure à laquelle on a reçu la prévision, en ms. */
  fetched: number;
  code: number[]; temp: number[]; wind: number[]; gust: number[]; dir: number[]; day: boolean[]; rain: number[];
  /** Heures venues du modèle européen ECMWF, au-delà de Météo-France : une tendance. */
  tendance?: boolean[];
  /** Modèle du pays qui a donné les premiers jours (clé de MODELES). */
  modele?: string;
}

/** Pas de la grille (degrés) pour une vue donnée : environ 4 colonnes d'icônes à l'écran, jamais plus fin que 2 km. */
const STEPS = [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 4];
export function gridStep(b: Bbox): number {
  const width = Math.max(b[2] - b[0], (b[3] - b[1]) * 0.75);
  const want = width / 4;
  return STEPS.find((s) => s >= want) ?? STEPS[STEPS.length - 1];
}

/** Points de la grille (alignés sur des multiples du pas, donc stables quand on fait glisser la carte). */
export function gridPoints(b: Bbox, step = gridStep(b)): { lat: number; lon: number }[] {
  const out: { lat: number; lon: number }[] = [];
  const r = (v: number) => Math.round(v * 1e4) / 1e4;
  const lon0 = Math.ceil(b[0] / step) * step, lat0 = Math.ceil(b[1] / step) * step;
  for (let lat = lat0; lat <= b[3] + 1e-9 && out.length < MAX_POINTS * 4; lat += step)
    for (let lon = lon0; lon <= b[2] + 1e-9; lon += step) out.push({ lat: r(lat), lon: r(lon) });
  // Trop de points (vue très large en hauteur) : on garde ceux du centre.
  if (out.length > MAX_POINTS) {
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    out.sort((p, q) => Math.hypot(p.lon - cx, (p.lat - cy) / 0.75) - Math.hypot(q.lon - cx, (q.lat - cy) / 0.75));
    out.length = MAX_POINTS;
  }
  return out;
}

export const pointKey = (p: { lat: number; lon: number }) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`;

interface Hourly { time: string[]; weather_code: number[]; temperature_2m: number[]; wind_speed_10m: number[]; wind_gusts_10m: number[]; wind_direction_10m: number[]; is_day: number[]; precipitation: number[] }
interface Answer { latitude: number; longitude: number; hourly: Hourly; error?: boolean; reason?: string }

/** Lit la réponse d'Open-Meteo (un objet pour un point, un tableau sinon) ; les points sont rendus dans l'ordre demandé. */
export function parseForecast(json: unknown, asked: { lat: number; lon: number }[], now = Date.now()): PointForecast[] {
  const list = (Array.isArray(json) ? json : [json]) as Answer[];
  if (list[0]?.error) throw new Error(list[0].reason ?? 'Open-Meteo : erreur');
  return list.map((a, i) => {
    const h = a.hourly;
    const p = asked[i] ?? { lat: a.latitude, lon: a.longitude };
    return {
      lat: p.lat, lon: p.lon, start: new Date(h.time[0]).getTime(), fetched: now,
      code: h.weather_code, temp: h.temperature_2m, wind: h.wind_speed_10m, gust: h.wind_gusts_10m, dir: h.wind_direction_10m,
      day: h.is_day.map((d) => d === 1), rain: h.precipitation,
    };
  });
}

export function forecastUrl(points: { lat: number; lon: number }[], tendance = false, modele = MODELES.france.id): string {
  const q = new URLSearchParams({
    latitude: points.map((p) => p.lat).join(','), longitude: points.map((p) => p.lon).join(','),
    hourly: 'weather_code,temperature_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,is_day,precipitation',
    models: tendance ? 'ecmwf_ifs025' : modele, forecast_days: String(tendance ? DAYS_CARTE : DAYS), timezone: 'auto',
  });
  return `${OPEN_METEO}?${q}`;
}

/**
 * Prolonge la prévision Météo-France d'un point par la tendance ECMWF (comme Conditions) : Météo-France tant qu'il
 * donne l'heure, puis le modèle européen (pas de 3 h puis 6 h : l'heure donnée la plus proche), marqué « tendance ».
 */
export function prolongerPoint(mf: PointForecast, ec: PointForecast): PointForecast {
  const decal = Math.round((mf.start - ec.start) / 3_600_000);
  const n = Math.max(mf.code.length, ec.code.length - decal);
  const out: PointForecast = { ...mf, code: [], temp: [], wind: [], gust: [], dir: [], day: [], rain: [], tendance: [] };
  for (let i = 0; i < n; i++) {
    const deMf = mf.code[i] != null;
    const j = deMf ? i : [0, -1, 1, -2, 2, -3, 3].map((k) => i + decal + k).find((k) => ec.code[k] != null) ?? i + decal;
    const src = deMf ? mf : ec, k = deMf ? i : j;
    out.code.push(src.code[k]); out.temp.push(src.temp[k]); out.wind.push(src.wind[k]); out.gust.push(src.gust[k] ?? src.wind[k]);
    out.dir.push(src.dir[k]); out.day.push(src.day[k]); out.rain.push(src.rain[k]); out.tendance!.push(!deMf);
  }
  return out;
}

async function lireUrl(url: string, points: { lat: number; lon: number }[], signal?: AbortSignal): Promise<PointForecast[]> {
  const res = await fetch(url, { signal });
  let json: unknown = null;
  try { json = await res.json(); } catch { /* réponse non JSON */ }
  if (!res.ok) throw new Error((json as { reason?: string } | null)?.reason ?? `Open-Meteo : HTTP ${res.status}`);
  return parseForecast(json, points);
}

/** Les premiers jours, par le modèle du pays de chaque point ; si ce modèle ne répond pas, Météo-France. */
async function premiersJours(points: { lat: number; lon: number }[], signal?: AbortSignal): Promise<PointForecast[]> {
  const out: PointForecast[] = new Array(points.length);
  const groupes = new Map<string, number[]>();
  points.forEach((p, i) => { const m = modelePays(p.lat, p.lon); groupes.set(m, [...(groupes.get(m) ?? []), i]); });
  await Promise.all([...groupes].map(async ([m, idx]) => {
    const pts = idx.map((i) => points[i]);
    let l: PointForecast[], pris = m;
    try { l = await lireUrl(forecastUrl(pts, false, MODELES[m].id), pts, signal); } catch (e) {
      if (m === 'france' || (e as Error).name === 'AbortError') throw e;
      l = await lireUrl(forecastUrl(pts), pts, signal); pris = 'france';
    }
    l.forEach((p, k) => { out[idx[k]] = { ...p, modele: pris }; });
  }));
  return out;
}

export async function fetchForecast(points: { lat: number; lon: number }[], signal?: AbortSignal): Promise<PointForecast[]> {
  const [mf, ec] = await Promise.all([premiersJours(points, signal),
    lireUrl(forecastUrl(points, true), points, signal).catch((e) => { if ((e as Error).name === 'AbortError') throw e; return null; })]);
  // Sans tendance (modèle européen injoignable), on note « aucune » pour ne pas redemander avant l'heure.
  return mf.map((p, i) => (ec?.[i] ? prolongerPoint(p, ec[i]) : { ...p, tendance: [] }));
}

// ---------- Cache (mémoire + stockage local, pour afficher la dernière météo sans réseau) ----------

const CACHE_KEY = 'meteoCache';
const CACHE_MAX = 200;
let cache: Map<string, PointForecast> | null = null;

function loadCache(): Map<string, PointForecast> {
  if (cache) return cache;
  cache = new Map();
  try {
    const arr = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '[]') as PointForecast[];
    for (const p of arr) if (Number.isFinite(p.lat) && Array.isArray(p.code)) cache.set(pointKey(p), p);
  } catch { /* stockage indisponible */ }
  return cache;
}

function saveCache() {
  if (!cache) return;
  // On garde les plus récents.
  const arr = [...cache.values()].sort((a, b) => b.fetched - a.fetched).slice(0, CACHE_MAX);
  cache = new Map(arr.map((p) => [pointKey(p), p]));
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(arr)); } catch { /* ignoré */ }
}

export function cached(p: { lat: number; lon: number }): PointForecast | undefined { return loadCache().get(pointKey(p)); }

/**
 * Prévisions des points demandés : celles du cache si récentes, sinon une requête pour les manquants.
 * Sans réseau, renvoie ce qu'on a (même vieux) et l'erreur.
 */
export async function forecastFor(points: { lat: number; lon: number }[], signal?: AbortSignal): Promise<{ list: PointForecast[]; error: string | null }> {
  const c = loadCache();
  const now = Date.now();
  // Une prévision d'avant les 14 jours (sans « tendance ») est redemandée.
  const missing = points.filter((p) => { const x = c.get(pointKey(p)); return !x || !x.tendance || !x.modele || now - x.fetched > FRESH_MS; });
  let error: string | null = null;
  if (missing.length) {
    try {
      for (const p of await fetchForecast(missing, signal)) c.set(pointKey(p), p);
      saveCache();
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      error = (e as Error).message;
    }
  }
  return { list: points.map((p) => c.get(pointKey(p))).filter((p): p is PointForecast => !!p), error };
}

// ---------- Icônes ----------

/** Code temps OMM (weather_code) → icône. La nuit, ciel clair = lune. */
export function weatherIcon(code: number, day = true): string {
  if (code === 0) return day ? '☀️' : '🌙';
  if (code === 1) return day ? '🌤️' : '🌙';
  if (code === 2) return day ? '⛅' : '☁️';
  if (code === 3) return '☁️';
  if (code === 45 || code === 48) return '🌫️';
  if (code >= 51 && code <= 57) return '🌦️';
  if (code >= 61 && code <= 67) return '🌧️';
  if (code >= 71 && code <= 77) return '🌨️';
  if (code === 80 || code === 81) return day ? '🌦️' : '🌧️';
  if (code === 82) return '🌧️';
  if (code === 85 || code === 86) return '🌨️';
  if (code >= 95) return '⛈️';
  return '❓';
}

export function weatherText(code: number): string {
  const t: Record<number, string> = {
    0: 'Ciel dégagé', 1: 'Peu nuageux', 2: 'Partiellement nuageux', 3: 'Couvert', 45: 'Brouillard', 48: 'Brouillard givrant',
    51: 'Bruine faible', 53: 'Bruine', 55: 'Bruine forte', 56: 'Bruine verglaçante', 57: 'Bruine verglaçante forte',
    61: 'Pluie faible', 63: 'Pluie', 65: 'Pluie forte', 66: 'Pluie verglaçante', 67: 'Pluie verglaçante forte',
    71: 'Neige faible', 73: 'Neige', 75: 'Neige forte', 77: 'Grésil', 80: 'Averses faibles', 81: 'Averses', 82: 'Averses violentes',
    85: 'Averses de neige', 86: 'Fortes averses de neige', 95: 'Orage', 96: 'Orage avec grêle', 99: 'Orage avec forte grêle',
  };
  return t[code] ?? `Code ${code}`;
}

/** Flèche d'où vient le vent (direction météo = d'où il souffle) → vers où il va. */
export function windArrow(dirFrom: number): string {
  const arrows = ['↓', '↙', '←', '↖', '↑', '↗', '→', '↘'];
  return arrows[Math.round((((dirFrom % 360) + 360) % 360) / 45) % 8];
}

/** Index de l'heure `t` dans la prévision d'un point (−1 hors plage). */
export function hourIndex(p: PointForecast, t: number): number {
  const i = Math.floor((t - p.start) / 3_600_000);
  return i >= 0 && i < p.code.length ? i : -1;
}

/** Heures proposées par le curseur : de l'heure courante jusqu'à la fin des prévisions. */
export function sliderHours(now = Date.now()): number[] {
  const start = new Date(now); start.setMinutes(0, 0, 0);
  const end = new Date(start); end.setHours(0, 0, 0, 0); end.setDate(end.getDate() + DAYS);
  const out: number[] = [];
  for (let t = start.getTime(); t < end.getTime(); t += 3_600_000) out.push(t);
  return out;
}

export function hourLabel(t: number): string {
  const d = new Date(t);
  const day = d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day} ${d.getHours()} h`;
}

/** Couleur d'une flèche de vent selon la vitesse (km/h) : vert, orange, rouge, violet. */
export function windColor(kmh: number): string {
  return kmh >= 60 ? '#7b3fe4' : kmh >= 40 ? '#e4572e' : kmh >= 20 ? '#e0a100' : '#2f9e44';
}

/** Rotation CSS (degrés) d'une flèche « ➤ » (qui pointe vers l'est) pour montrer où va le vent. */
export function windRotation(dirFrom: number): number {
  return (((dirFrom + 180 - 90) % 360) + 360) % 360;
}

/** Moments de la journée proposés (façon appli Météo-France) : heure locale de chaque moment. La nuit est celle qui suit (2 h le lendemain). */
export const MOMENTS: { key: string; label: string; hour: number }[] = [
  { key: 'matin', label: 'Matin', hour: 9 }, { key: 'apresmidi', label: 'Après-midi', hour: 15 },
  { key: 'soir', label: 'Soir', hour: 20 }, { key: 'nuit', label: 'Nuit', hour: 26 },
];

/** Heure (ms) du moment `m` du jour `dayOffset` (0 = aujourd'hui). */
export function momentTime(dayOffset: number, hour: number, now = Date.now()): number {
  const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + dayOffset);
  return d.getTime() + hour * 3_600_000;
}

/** Un moment est proposable s'il n'est pas passé (plus d'une heure) et s'il est encore dans la prévision. */
export function momentAvailable(dayOffset: number, hour: number, now = Date.now()): boolean {
  const t = momentTime(dayOffset, hour, now);
  const end = momentTime(DAYS_CARTE, 0, now);
  return t >= now - 3_600_000 && t < end;
}

export function dayLabel(dayOffset: number, now = Date.now()): string {
  const d = new Date(momentTime(dayOffset, 0, now));
  const s = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
