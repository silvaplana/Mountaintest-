// Profil en coupe et pente le long d'un parcours (même calcul côté Kotlin, Profile.kt).
// Les altitudes viennent du modèle de terrain IGN (RGE ALTI), interrogé au plus tous les 10 m.
// Pente = dénivelé entre 25 m avant et 25 m après le point, divisé par ces 50 m :
// cette fenêtre glissante lisse les petits sauts du modèle et les zigzags du tracé.
import { distanceM } from '../gps/adaptive';
import type { LonLat } from './osmTrails';

export const SLOPE_WINDOW_M = 50;

export interface ProfileData { d: number[]; z: number[]; lon: number[]; lat: number[]; total: number }

export function buildProfile(segments: (LonLat & { ele: number | null })[][]): ProfileData {
  const out: ProfileData = { d: [], z: [], lon: [], lat: [], total: 0 };
  let d = 0;
  segments.forEach((seg) => seg.forEach((p, i) => {
    if (i > 0) d += distanceM(seg[i - 1], p);
    if (p.ele === null) return;
    if (out.d.length && d - out.d[out.d.length - 1] < 0.5) return; // doublons
    out.d.push(d); out.z.push(p.ele); out.lon.push(p.lon); out.lat.push(p.lat);
  }));
  out.total = d;
  return out;
}

/** Indice k tel que d[k] ≤ x < d[k+1]. */
function seek(p: ProfileData, x: number) {
  let lo = 0, hi = p.d.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p.d[m] <= x) lo = m; else hi = m; }
  return lo;
}

/** Altitude et position à la distance x (interpolation linéaire). */
export function pointAt(p: ProfileData, x: number) {
  const n = p.d.length;
  x = Math.max(p.d[0], Math.min(p.d[n - 1], x));
  const k = seek(p, x), k2 = Math.min(k + 1, n - 1);
  const span = p.d[k2] - p.d[k], t = span > 0 ? (x - p.d[k]) / span : 0;
  const lerp = (a: number[]) => a[k] + (a[k2] - a[k]) * t;
  return { d: x, z: lerp(p.z), lon: lerp(p.lon), lat: lerp(p.lat) };
}

/** Pente au point x, en degrés et en %, sur la fenêtre glissante (positive = ça monte dans le sens du tracé). */
export function slopeAt(p: ProfileData, x: number, window = SLOPE_WINDOW_M) {
  const n = p.d.length;
  const a = Math.max(p.d[0], x - window / 2), b = Math.min(p.d[n - 1], x + window / 2);
  if (b - a < 1) return { deg: 0, pct: 0 };
  const dz = pointAt(p, b).z - pointAt(p, a).z;
  return { deg: Math.atan2(dz, b - a) * 180 / Math.PI, pct: dz / (b - a) * 100 };
}

/** Distance le long du parcours du point le plus proche de (lon, lat). */
export function nearestD(p: ProfileData, lon: number, lat: number) {
  let best = 0, bestM = Infinity;
  for (let i = 0; i < p.d.length; i++) {
    const m = distanceM({ lon, lat }, { lon: p.lon[i], lat: p.lat[i] });
    if (m < bestM) { bestM = m; best = p.d[i]; }
  }
  return best;
}

/** Pente « ↗ 12° (21 %) » ; en 🚵 VTT, le % d'abord : « ↗ 21 % (12°) ». */
export function formatSlope(s: { deg: number; pct: number }, pctFirst = false) {
  const sign = s.deg > 0.5 ? '↗ ' : s.deg < -0.5 ? '↘ ' : '';
  const deg = `${Math.round(Math.abs(s.deg))}°`, pct = `${Math.round(Math.abs(s.pct))} %`;
  return pctFirst ? `${sign}${pct} (${deg})` : `${sign}${deg} (${pct})`;
}

export interface SlopeLabel { lon: number; lat: number; deg: number; pct: number; text: string }

/** Pas « rond » entre deux étiquettes de pente, pour en avoir au plus ~maxLabels sur le parcours. */
export function labelStep(total: number, maxLabels = 20) {
  const nice = [100, 200, 250, 500, 1000, 2000, 2500, 5000];
  return nice.find((s) => total / s <= maxLabels) ?? 10000;
}

/**
 * Étiquettes de pente régulières le long du parcours (au milieu de chaque tronçon).
 * window : 50 m sur le relief IGN ; plus large (100 m) sur des altitudes GPS, plus bruitées.
 */
export function slopeLabels(p: ProfileData, window = SLOPE_WINDOW_M, maxLabels = 20, pctFirst = false): SlopeLabel[] {
  if (p.d.length < 2) return [];
  const start = p.d[0], end = p.d[p.d.length - 1];
  const step = labelStep(end - start, maxLabels);
  const out: SlopeLabel[] = [];
  for (let x = start + step / 2; x < end; x += step) {
    const at = pointAt(p, x), s = slopeAt(p, x, window);
    out.push({ lon: at.lon, lat: at.lat, deg: s.deg, pct: s.pct, text: formatSlope(s, pctFirst).replace(' (', ' · ').replace(')', '') });
  }
  return out;
}

// Échelle du profil : la même pente a toujours le même angle à l'écran, quelle que soit la longueur de la
// trace (demande de Seb : 6 % ou 10 % doivent se reconnaître d'un coup d'œil). Les hauteurs sont
// exagérées PROFILE_EXAG fois par rapport aux distances ; une trace longue et plate défile de côté.
export const PROFILE_EXAG = 5;
/** Hauteur du dessin (px) : au moins pour une trace plate, au plus pour une trace très raide. */
export const PROFILE_H_MIN = 70;
export const PROFILE_H_MAX = 190;
/** Étirement maximal : 1 km = 300 px (au-delà, une trace plate resterait plate de toute façon). */
export const PROFILE_PX_PER_M_MAX = 0.3;

/** Échelle du dessin : px par mètre en distance (s), hauteur du dessin et largeur totale (défile si > plotW). */
export function profileScale(totalM: number, dzM: number, plotW: number) {
  const k = PROFILE_EXAG, dz = Math.max(dzM, 1);
  let s = plotW / totalM;
  if (dz * k * s > PROFILE_H_MAX) s = PROFILE_H_MAX / (dz * k); // très raide : plus étroit que l'écran
  else if (dz * k * s < PROFILE_H_MIN) s = Math.max(s, Math.min(PROFILE_H_MIN / (dz * k), PROFILE_PX_PER_M_MAX));
  const plotH = Math.min(PROFILE_H_MAX, Math.max(PROFILE_H_MIN, dz * k * s));
  return { s, plotH, contentW: totalM * s, vPxPerM: k * s };
}

/** Hauteur minimale de la boîte quand toute une trace plate tient à l'écran (elle y est centrée). */
export const PROFILE_H_FLAT = 24;

/** Plus grand écart d'altitude sur une fenêtre de spanM mètres glissée le long du profil. */
export function maxRiseOver(p: ProfileData, spanM: number): number {
  const qMax: number[] = [], qMin: number[] = [];
  let best = 0, j = 0;
  for (let i = 0; i < p.d.length; i++) {
    while (qMax.length && p.z[qMax[qMax.length - 1]] <= p.z[i]) qMax.pop();
    while (qMin.length && p.z[qMin[qMin.length - 1]] >= p.z[i]) qMin.pop();
    qMax.push(i); qMin.push(i);
    while (p.d[i] - p.d[j] > spanM) { j++; if (qMax[0] < j) qMax.shift(); if (qMin[0] < j) qMin.shift(); }
    best = Math.max(best, p.z[qMax[0]] - p.z[qMin[0]]);
  }
  return best;
}

/** Altitudes mini et maxi entre deux distances. */
export function windowRange(p: ProfileData, from: number, to: number) {
  let min = Infinity, max = -Infinity;
  p.d.forEach((d, i) => { if (d >= from && d <= to) { min = Math.min(min, p.z[i]); max = Math.max(max, p.z[i]); } });
  if (min > max) { const a = pointAt(p, (from + to) / 2).z; min = max = a; }
  return { min, max };
}

/**
 * Zoom du profil, comme un graphique boursier mais sans fausser les pentes (Seb, 3/12) : largeur et
 * hauteur changent ensemble (hauteurs toujours ×PROFILE_EXAG), donc une pente garde son angle.
 * wantS = px par mètre voulu (boutons 2 km / 5 km, pincement) ; null = « Tout » : toute la trace
 * d'un coup (plate → basse, raide → étroite). Le zoom est borné pour que la portion visible tienne
 * en hauteur (PROFILE_H_MAX) et pour ne pas zoomer au-delà de PROFILE_PX_PER_M_MAX.
 */
export function profileZoom(p: ProfileData, plotW: number, wantS: number | null) {
  const k = PROFILE_EXAG, total = Math.max(1, p.d[p.d.length - 1] - p.d[0]);
  const dzAll = Math.max(1, Math.max(...p.z) - Math.min(...p.z));
  const sAll = Math.min(plotW / total, PROFILE_H_MAX / (dzAll * k));
  let s = wantS == null ? sAll : Math.max(sAll, Math.min(wantS, PROFILE_PX_PER_M_MAX));
  for (let i = 0; i < 12 && s > sAll; i++) {
    const r = maxRiseOver(p, plotW / s);
    if (r * k * s <= PROFILE_H_MAX + 0.5) break;
    s = Math.max(sAll, PROFILE_H_MAX / (r * k));
  }
  const rise = s <= sAll ? dzAll : maxRiseOver(p, plotW / s);
  const plotH = Math.min(PROFILE_H_MAX, Math.max(PROFILE_H_FLAT, rise * k * s));
  return { s, plotH, contentW: total * s, vPxPerM: k * s, all: s <= sAll };
}

/** Pas des graduations en km : au moins ~45 px entre deux. */
export function kmTick(pxPerM: number) {
  return [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50].find((k) => k * 1000 * pxPerM >= 45) ?? 100;
}
