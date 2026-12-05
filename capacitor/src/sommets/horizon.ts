// Calculs de la vue « Sommets » (spec/sommets-camera.md) : où tombe chaque sommet sur l'écran de la caméra,
// et s'il est caché par le relief. Fonctions pures, sans écran ni capteur, testées à part.

export interface Peak { name: string; lon: number; lat: number; ele: number }
export interface Viewer { lon: number; lat: number; alt: number }

const R_EARTH = 6_371_000;
/** Réfraction de l'air : la lumière se courbe un peu et fait voir un peu plus loin (coefficient usuel 0,13). */
const K_REFRACTION = 0.13;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Distance (m) et cap (°, depuis le nord, sens des aiguilles) d'un point vu depuis un autre. */
export function distAz(fromLon: number, fromLat: number, lon: number, lat: number): { d: number; az: number } {
  const kx = 111_320 * Math.cos(rad((fromLat + lat) / 2));
  const dx = (lon - fromLon) * kx, dy = (lat - fromLat) * 110_540;
  return { d: Math.hypot(dx, dy), az: (deg(Math.atan2(dx, dy)) + 360) % 360 };
}

/** Angle au-dessus de l'horizon (°) d'un point à d mètres et h mètres d'altitude, rotondité de la Terre comprise. */
export function elevation(viewerAlt: number, d: number, h: number): number {
  const drop = (d * d * (1 - K_REFRACTION)) / (2 * R_EARTH);
  return deg(Math.atan2(h - viewerAlt - drop, d));
}

/** Altitude du relief en un point, ou null si on ne la connaît pas. */
export type Sampler = (lon: number, lat: number) => number | null;

export interface Sight { visible: boolean; obstacle?: { lon: number; lat: number } }

/**
 * Le sommet est-il visible ? On avance de l'observateur vers le sommet et on regarde si un point du relief
 * monte plus haut dans le ciel que le sommet lui-même. Les derniers 250 m (les épaules du sommet) ne comptent pas,
 * et on laisse une marge de 15 m : le relief est lissé à la maille près.
 */
export function lineOfSight(sample: Sampler, v: Viewer, p: Peak, stepM: number): Sight {
  const { d } = distAz(v.lon, v.lat, p.lon, p.lat);
  const target = elevation(v.alt, d, p.ele);
  let worst = -Infinity, at: { lon: number; lat: number } | undefined;
  for (let s = Math.max(stepM, 60); s < d - 250; s += stepM) {
    const t = s / d;
    const lon = v.lon + (p.lon - v.lon) * t, lat = v.lat + (p.lat - v.lat) * t;
    const h = sample(lon, lat);
    if (h == null) continue;
    const a = elevation(v.alt, s, h - 15);
    if (a > worst) { worst = a; at = { lon, lat }; }
  }
  return worst > target ? { visible: false, obstacle: at } : { visible: true };
}

/**
 * Orientation du téléphone (événement « deviceorientation », angles alpha, beta, gamma en degrés) en matrice :
 * colonnes = axes du téléphone (x vers la droite, y vers le haut de l'écran, z vers moi) exprimés en est, nord, haut.
 */
export function orientationMatrix(alpha: number, beta: number, gamma: number): number[][] {
  const cA = Math.cos(rad(alpha)), sA = Math.sin(rad(alpha));
  const cB = Math.cos(rad(beta)), sB = Math.sin(rad(beta));
  const cG = Math.cos(rad(gamma)), sG = Math.sin(rad(gamma));
  // R = Rz(alpha) · Rx(beta) · Ry(gamma) (convention W3C).
  return [
    [cA * cG - sA * sB * sG, -sA * cB, cA * sG + sA * sB * cG],
    [sA * cG + cA * sB * sG, cA * cB, sA * sG - cA * sB * cG],
    [-cB * sG, sB, cB * cG],
  ];
}

/** Cap (°) et inclinaison (°, positive vers le haut) de l'axe de la caméra arrière (−z du téléphone). */
export function cameraAim(m: number[][]): { heading: number; pitch: number } {
  const x = -m[0][2], y = -m[1][2], z = -m[2][2];
  return { heading: (deg(Math.atan2(x, y)) + 360) % 360, pitch: deg(Math.asin(Math.max(-1, Math.min(1, z)))) };
}

/**
 * Où tombe sur l'écran une direction (cap az, hauteur el, en degrés) : pixels depuis le centre (x vers la droite,
 * y vers le bas), ou null si elle est derrière le téléphone. f = focale en pixels d'écran.
 */
export function project(m: number[][], az: number, el: number, f: number): { x: number; y: number } | null {
  const e = Math.sin(rad(az)) * Math.cos(rad(el)), n = Math.cos(rad(az)) * Math.cos(rad(el)), u = Math.sin(rad(el));
  const dx = m[0][0] * e + m[1][0] * n + m[2][0] * u;
  const dy = m[0][1] * e + m[1][1] * n + m[2][1] * u;
  const dz = m[0][2] * e + m[1][2] * n + m[2][2] * u;
  if (-dz < 0.05) return null;
  return { x: (f * dx) / -dz, y: (-f * dy) / -dz };
}

/** Lisse les mouvements de la main : moyenne glissante des axes x et z, puis on refait une matrice propre. */
export function smooth(prev: number[][] | null, next: number[][], k: number): number[][] {
  if (!prev) return next;
  const col = (m: number[][], j: number) => [m[0][j], m[1][j], m[2][j]];
  const mix = (a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * k);
  const norm = (a: number[]) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return a.map((v) => v / l); };
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const z = norm(mix(col(prev, 2), col(next, 2)));
  let x = mix(col(prev, 0), col(next, 0));
  const dot = x[0] * z[0] + x[1] * z[1] + x[2] * z[2];
  x = norm(x.map((v, i) => v - dot * z[i]));
  const y = cross(z, x);
  return [0, 1, 2].map((i) => [x[i], y[i], z[i]]);
}

/** Cap en mots : N, NE, E… */
export function capMot(az: number): string {
  return ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(az / 45) % 8];
}

export interface Placed { key: string; x: number; y: number; row: number; w: number; /** Centre de la pilule, rentrée dans l'écran. */ xc: number }

/**
 * Range les étiquettes sans qu'elles se chevauchent : les plus importantes d'abord (déjà triées), chacune dans
 * la première rangée où elle a la place ; celles qui ne trouvent pas de place ne s'affichent pas.
 * Au bord de l'écran (largeur ecran), la pilule rentre dedans ; le trait, lui, reste sur le sommet.
 */
export function layout(items: { key: string; x: number; y: number; w: number }[], rows: number, ecran = Infinity, gap = 8): Placed[] {
  const used: { a: number; b: number }[][] = Array.from({ length: rows }, () => []);
  const out: Placed[] = [];
  for (const it of items) {
    const xc = Math.min(Math.max(it.x, it.w / 2 + 8), ecran - it.w / 2 - 8);
    const a = xc - it.w / 2 - gap, b = xc + it.w / 2 + gap;
    const row = used.findIndex((r) => r.every((s) => b <= s.a || a >= s.b));
    if (row < 0) continue;
    used[row].push({ a, b });
    out.push({ ...it, row, xc });
  }
  return out;
}
