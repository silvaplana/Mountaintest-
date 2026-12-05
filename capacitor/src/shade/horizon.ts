// Soleil en un point (Seb, 5/12) : on touche la carte pendant les Ombres et on lit à quelle heure le soleil
// arrive et repart, et ce que ça vaut en énergie. Calcul sur le téléphone avec le relief déjà chargé :
// horizon du point (hauteur du relief dans chaque direction), puis course du soleil minute par minute.
import { sunPosition } from './sun';
import { cellMeters, TILE, type DemGrid } from './dem';

/** Pas de la course du soleil, en minutes. */
export const SUN_STEP_MIN = 2;
/** Transparence de l'air par masse d'air : le soleil bas, qui traverse plus d'air, chauffe moins. */
const TAU = 0.75;
/** Rayon terrestre × 1/0,87 (réfraction comprise) : un relief lointain paraît plus bas. */
const R_EFF = 6_371_000 / 0.87;
/** Le relief compte jusqu'à 25 km (au-delà, il ne cache plus le soleil de façon notable). */
const MAX_DIST_M = 25_000;

/** Position (en mailles) d'un point dans la grille, ou null s'il en sort. */
export function gridPixel(g: DemGrid, lon: number, lat: number): { px: number; py: number } | null {
  const n = 2 ** g.spec.z;
  const px = (((lon + 180) / 360) * n - g.spec.x0) * TILE;
  const py = (((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n - g.spec.y0) * TILE;
  return px >= 1 && py >= 1 && px < g.w - 2 && py < g.h - 2 ? { px, py } : null;
}

/** Altitude interpolée en (px, py). */
function altAt(g: DemGrid, px: number, py: number): number {
  const x0 = Math.floor(px), y0 = Math.floor(py), tx = px - x0, ty = py - y0;
  const k = y0 * g.w + x0;
  const d = g.dem;
  return (d[k] * (1 - tx) + d[k + 1] * tx) * (1 - ty) + (d[k + g.w] * (1 - tx) + d[k + g.w + 1] * tx) * ty;
}

/** Hauteur de l'horizon (degrés) vue du point, pour chaque degré d'azimut (0 = nord, 90 = est). */
export function horizon(g: DemGrid, px: number, py: number): Float32Array {
  const cell = cellMeters(g.spec);
  const z0 = altAt(g, px, py);
  const out = new Float32Array(360);
  for (let a = 0; a < 360; a++) {
    const dx = Math.sin((a * Math.PI) / 180), dy = -Math.cos((a * Math.PI) / 180);
    let best = -90;
    // On part à 2 mailles (la pente du point lui-même est comptée à part) ; pas élargi au loin.
    for (let d = 2 * cell; d <= MAX_DIST_M; d += Math.max(cell, d / 80)) {
      const x = px + (dx * d) / cell, y = py + (dy * d) / cell;
      if (x < 0 || y < 0 || x >= g.w - 1 || y >= g.h - 1) break;
      const h = altAt(g, x, y) - z0 - (d * d) / (2 * R_EFF);
      const ang = (Math.atan2(h, d) * 180) / Math.PI;
      if (ang > best) best = ang;
    }
    out[a] = best;
  }
  return out;
}

export interface SunAtPoint {
  /** Plages de soleil direct, dans l'ordre. */
  windows: [Date, Date][];
  /** Minutes de soleil direct. */
  minutes: number;
  /** Énergie reçue, en minutes de « plein soleil » (soleil haut, reçu de face). */
  fullMinutes: number;
}

/** Soleil direct au point pour une journée (date locale « AAAA-MM-JJ »). */
export function sunAtPoint(g: DemGrid, lon: number, lat: number, day: string): SunAtPoint | null {
  const p = gridPixel(g, lon, lat);
  if (!p) return null;
  const hor = horizon(g, p.px, p.py);
  // Normale du sol (est, nord, haut) sur ± 1 maille.
  const cell = cellMeters(g.spec);
  const dzdx = (altAt(g, p.px + 1, p.py) - altAt(g, p.px - 1, p.py)) / (2 * cell);
  const dzdn = (altAt(g, p.px, p.py - 1) - altAt(g, p.px, p.py + 1)) / (2 * cell);
  const l = Math.hypot(dzdx, dzdn, 1);
  const nx = -dzdx / l, ny = -dzdn / l, nz = 1 / l;

  const [y, m, d] = day.split('-').map(Number);
  const windows: [Date, Date][] = [];
  let minutes = 0, full = 0;
  let start: Date | null = null;
  for (let min = 0; min <= 1440; min += SUN_STEP_MIN) {
    const t = new Date(y, m - 1, d, 0, min);
    const s = sunPosition(new Date(t.getTime() + (SUN_STEP_MIN / 2) * 60_000), lat, lon);
    let lit = false;
    if (min < 1440 && s.altitude > 0) {
      const az = (s.azimuth * Math.PI) / 180, al = (s.altitude * Math.PI) / 180;
      // Horizon interpolé entre les deux degrés voisins.
      const a0 = Math.floor(s.azimuth) % 360, f = s.azimuth - Math.floor(s.azimuth);
      const h = hor[a0] * (1 - f) + hor[(a0 + 1) % 360] * f;
      const cosInc = nx * Math.sin(az) * Math.cos(al) + ny * Math.cos(az) * Math.cos(al) + nz * Math.sin(al);
      if (s.altitude > h && cosInc > 0) {
        lit = true;
        minutes += SUN_STEP_MIN;
        const am = 1 / (Math.sin(al) + 0.50572 * (s.altitude + 6.07995) ** -1.6364);
        full += SUN_STEP_MIN * cosInc * TAU ** (am - 1);
      }
    }
    if (lit && !start) start = t;
    if (!lit && start) { windows.push([start, t]); start = null; }
  }
  // Les éclaircies de moins de 6 min (bruit du relief) ne font pas une plage.
  return { windows: windows.filter(([a, b]) => b.getTime() - a.getTime() >= 6 * 60_000), minutes, fullMinutes: Math.round(full) };
}

/** « 9 h 40 » */
export const heure = (t: Date) => `${t.getHours()} h ${String(t.getMinutes()).padStart(2, '0')}`;
/** « 2 h 10 », « 40 min » */
export function duree(min: number): string {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** Texte de la bulle : plages de soleil, puis ce que ça vaut en plein soleil. */
export function sunText(r: SunAtPoint): { lines: string[] } {
  if (!r.windows.length) return { lines: ['pas de soleil direct ce jour-là'] };
  const plages = r.windows.map(([a, b]) => `${heure(a)} à ${heure(b)}`);
  return {
    lines: [
      `soleil de ${plages.join(', puis de ')}`,
      `${duree(r.minutes)} de soleil`,
      `vaut ${duree(r.fullMinutes)} de plein soleil`,
    ],
  };
}
