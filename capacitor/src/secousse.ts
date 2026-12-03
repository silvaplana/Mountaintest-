import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Secouer le téléphone pour signaler un souci (Seb, 3/12, phase de test) : trois secousses franches en moins de deux
 * secondes, appli ouverte à l'écran. Une seule secousse arrive trop souvent (sac, vélo, téléphone posé) ; le mode
 * poche, lui, se réveille avec deux secousses à 19 m/s² : ici il en faut trois, plus fortes.
 */
export const SEUIL = 22; // m/s², gravité comprise (≈ 2,2 g)
const ECART = 250, FENETRE = 2000, NOMBRE = 3, REPOS = 10_000;

export type Pics = { pics: number[]; dernier: number; declenche: number };
export const pics0 = (): Pics => ({ pics: [], dernier: -Infinity, declenche: -Infinity });

/** Une mesure : vrai quand c'est la 3e secousse franche en moins de 2 s (puis 10 s de repos). */
export function mesure(p: Pics, g: number, t: number): boolean {
  if (g < SEUIL || t - p.dernier < ECART) return false;
  p.dernier = t;
  p.pics = [...p.pics.filter((x) => t - x < FENETRE), t];
  if (p.pics.length < NOMBRE || t - p.declenche < REPOS) return false;
  p.pics = [];
  p.declenche = t;
  return true;
}

/** Case du profil, allumée par défaut. */
export function secousseActive(): boolean {
  try { return localStorage.getItem('secousseSouci') !== '0'; } catch { return true; }
}
export function choisirSecousse(oui: boolean) {
  try { localStorage.setItem('secousseSouci', oui ? '1' : '0'); } catch { /* rien */ }
}

/** Écoute les secousses tant que l'appli est à l'écran ; rend de quoi arrêter. */
export function ecouterSecousses(cb: () => void): () => void {
  const p = pics0();
  const f = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null || document.visibilityState !== 'visible' || !secousseActive()) return;
    if (mesure(p, Math.hypot(a.x, a.y ?? 0, a.z ?? 0), Date.now())) { navigator.vibrate?.(60); cb(); }
  };
  window.addEventListener('devicemotion', f);
  return () => window.removeEventListener('devicemotion', f);
}

const Capture = registerPlugin<{ prendre(): Promise<{ chemin: string }> }>('CaptureEcran');
/** La capture de l'écran, carte comprise (Android) ; rien ailleurs. */
export async function captureEcran(): Promise<File | null> {
  if (Capacitor.getPlatform() !== 'android') return null;
  try {
    const { chemin } = await Capture.prendre();
    const b = await fetch(Capacitor.convertFileSrc(chemin)).then((r) => (r.ok ? r.blob() : null));
    return b ? new File([b], 'capture.jpg', { type: 'image/jpeg', lastModified: Date.now() }) : null;
  } catch { return null; }
}
