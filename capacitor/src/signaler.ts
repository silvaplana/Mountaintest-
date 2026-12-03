import { Capacitor, registerPlugin } from '@capacitor/core';
import { noter } from './buddies/journal';

/**
 * Signaler un souci pendant la phase de test (Seb, 3/12) : appuyer en même temps sur les deux boutons de volume, ou
 * laisser trois doigts posés sur l'écran, ouvre « Un souci » avec la capture de l'écran. La secousse d'abord essayée
 * était « super fatigante ».
 */
const Capture = registerPlugin<{
  prendre(): Promise<{ chemin: string }>;
  addListener(e: 'deuxVolumes', f: () => void): Promise<{ remove: () => Promise<void> }>;
}>('CaptureEcran');

/** Case du profil, allumée par défaut. */
export function volumesActifs(): boolean {
  try { return localStorage.getItem('volumesSouci') !== '0'; } catch { return true; }
}
export function choisirVolumes(oui: boolean) {
  try { localStorage.setItem('volumesSouci', oui ? '1' : '0'); } catch { /* rien */ }
}

/** Les deux boutons de volume pressés ensemble (Android, MainActivity) ; rend de quoi arrêter. */
export function ecouterVolumes(cb: () => void): () => void {
  if (Capacitor.getPlatform() !== 'android') return () => {};
  const h = Capture.addListener('deuxVolumes', () => {
    noter('signaler : volume + et −', volumesActifs() ? '' : '(coupé dans le profil)');
    if (volumesActifs()) { navigator.vibrate?.(60); cb(); }
  });
  return () => { void h.then((x) => x.remove()); };
}

/** Trois doigts posés 0,8 s sans bouger (la carte n'utilise que deux doigts) ; rend de quoi arrêter. */
export function ecouterTroisDoigts(cb: () => void): () => void {
  let t: ReturnType<typeof setTimeout> | undefined;
  let x0 = 0, y0 = 0;
  const centre = (e: TouchEvent) => [...e.touches].reduce((a, p) => [a[0] + p.clientX / e.touches.length, a[1] + p.clientY / e.touches.length], [0, 0]);
  const fin = () => { clearTimeout(t); t = undefined; };
  const debut = (e: TouchEvent) => {
    fin();
    if (e.touches.length !== 3 || !volumesActifs()) return;
    [x0, y0] = centre(e);
    t = setTimeout(() => { t = undefined; navigator.vibrate?.(60); cb(); }, 800);
  };
  const bouge = (e: TouchEvent) => {
    if (!t) return;
    const [x, y] = centre(e);
    if (e.touches.length !== 3 || Math.hypot(x - x0, y - y0) > 30) fin();
  };
  const o = { capture: true, passive: true };
  const ev = [['touchstart', debut], ['touchmove', bouge], ['touchend', fin], ['touchcancel', fin]] as const;
  ev.forEach(([n, f]) => window.addEventListener(n, f as EventListener, o));
  return () => { fin(); ev.forEach(([n, f]) => window.removeEventListener(n, f as EventListener, o)); };
}

/** Au plus `ms` d'attente : passé ce délai, `secours` (Seb, 3/12 : une capture qui ne revenait jamais bloquait la
 * fenêtre du souci, le bouton ne faisait plus rien). */
export function auPlus<T>(p: Promise<T>, ms: number, secours: T): Promise<T> {
  return Promise.race([p, new Promise<T>((ok) => setTimeout(() => ok(secours), ms))]);
}

/** La capture de l'écran, carte comprise (Android) ; rien ailleurs, ni au bout de 2,5 s. */
export async function captureEcran(): Promise<File | null> {
  if (Capacitor.getPlatform() !== 'android') return null;
  const f = await auPlus<File | null | 'trop long'>(prendre(), 2500, 'trop long');
  if (f === 'trop long') noter('signaler : capture trop longue, abandonnée');
  return f instanceof File ? f : null;
}

async function prendre(): Promise<File | null> {
  try {
    const { chemin } = await Capture.prendre();
    const b = await fetch(Capacitor.convertFileSrc(chemin)).then((r) => (r.ok ? r.blob() : null));
    return b ? new File([b], 'capture.jpg', { type: 'image/jpeg', lastModified: Date.now() }) : null;
  } catch (e) {
    noter('signaler : capture impossible', String(e));
    return null;
  }
}
