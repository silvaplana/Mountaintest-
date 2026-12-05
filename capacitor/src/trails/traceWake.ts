import { Capacitor, registerPlugin } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import type { LonLat } from './osmTrails';
import { noter } from '../buddies/journal';

/**
 * ⑂ Écran rallumé avant les carrefours (plugin natif TraceWakePlugin.java, service TraceWake.java partagé
 * avec l'appli Kotlin) : pendant le suivi, GPS actif écran éteint, écran rallumé ~20 s avant chaque carrefour
 * et quand on quitte la trace (bouton ⑂ ; sinon GPS écran éteint et vibration hors trace seulement).
 * GPS toutes les 2 s, 5 s écran éteint loin des carrefours. Android seulement : un iPhone ne laisse pas une appli rallumer l'écran.
 */
interface TraceWakePlugin {
  start(o: { line: number[]; junctions: number[]; wake: boolean; vibrate: boolean }): Promise<void>;
  stop(): Promise<void>;
  journal(): Promise<{ lignes: string[] }>;
  eteindre(): Promise<{ eteint?: boolean; demande?: boolean }>;
}
const Native = registerPlugin<TraceWakePlugin>('TraceWake');

export const traceWakeAvailable = () => Capacitor.getPlatform() === 'android';
const flat = (pts: LonLat[]) => pts.flatMap((p) => [p.lon, p.lat]);

/** wake : bouton ⑂ activé (sinon : GPS écran éteint et vibration hors trace seulement). */
export async function startTraceWake(line: LonLat[], junctions: LonLat[], wake: boolean, vibrate: boolean) {
  if (traceWakeAvailable()) await Native.start({ line: flat(line), junctions: flat(junctions), wake, vibrate });
}
/** ⑂ Rallumages de l'écran notés par le service (heure, raison, précision du GPS) recopiés dans le journal (Seb, 4/12). */
export async function journalTraceWake() {
  if (!traceWakeAvailable()) return;
  try { for (const l of (await Native.journal()).lignes) noter('⑂', l); } catch { /* appli ancienne */ }
}
/** ⑂ Double tap sur la carte pendant une trace : éteint vraiment l'écran (Seb, 5/12). La 1re fois, Android demande le droit. */
export async function eteindreEcran(): Promise<{ eteint?: boolean; demande?: boolean }> {
  return traceWakeAvailable() ? Native.eteindre() : {};
}
/** Réglage du bouton « Double tap » (activé par défaut) : pendant une trace, double tap sur la carte = écran éteint. */
const DT_KEY = 'doubleTapEcran';
export const DOUBLE_TAP_CHANGE = 'double-tap-ecran';
export function doubleTapEnabled() { try { return localStorage.getItem(DT_KEY) !== 'non'; } catch { return true; } }
export function setDoubleTapEnabled(on: boolean) {
  try { localStorage.setItem(DT_KEY, on ? 'oui' : 'non'); } catch { /* stockage indisponible */ }
  window.dispatchEvent(new Event(DOUBLE_TAP_CHANGE));
}
export async function stopTraceWake() {
  if (traceWakeAvailable()) await Native.stop();
}

const KEY = 'ecranCarrefours';
/** Réglage du bouton ⑂ (activé par défaut). */
export async function traceWakeEnabled() {
  try { return (await Preferences.get({ key: KEY })).value !== 'non'; } catch { return true; }
}
export async function setTraceWakeEnabled(on: boolean) {
  await Preferences.set({ key: KEY, value: on ? 'oui' : 'non' });
}

const VIB_KEY = 'vibreHorsTrace';
/** Réglage du bouton vibration hors trace (activé par défaut). */
export async function offTrackVibrateEnabled() {
  try { return (await Preferences.get({ key: VIB_KEY })).value !== 'non'; } catch { return true; }
}
export async function setOffTrackVibrateEnabled(on: boolean) {
  await Preferences.set({ key: VIB_KEY, value: on ? 'oui' : 'non' });
}
