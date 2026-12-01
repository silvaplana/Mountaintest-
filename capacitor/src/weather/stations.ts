// Stations de montagne Météo-France (1 000 m et plus) : dernières mesures horaires, lues par le relais du VPS
// (API Paquet Observations, clé gardée sur le serveur). La dernière réponse est gardée pour le hors ligne.
import { Preferences } from '@capacitor/preferences';
import { relayPost } from '../travel/travel';
import { IA_MOT_DE_PASSE_INTEGRE } from '../trails/webHikes';
import { windArrow } from './openMeteo';

export interface Mesure {
  heure: string; t: number | null; tn: number | null; tx: number | null;
  vent: number | null; dir: number | null; rafale: number | null; neige: number | null; pluie: number | null; hum: number | null;
}
export interface Station { id: string; nom: string; lat: number; lon: number; alti: number; mesure: Mesure }

const GARDE = 'stationsMeteo';

export async function chargerStations(b: [number, number, number, number], signal?: AbortSignal): Promise<Station[]> {
  const mdp = IA_MOT_DE_PASSE_INTEGRE || (await Preferences.get({ key: 'iaPassword' })).value || '';
  const { stations } = await relayPost<{ stations: Station[] }>('stations-meteo', { o: b[0], s: b[1], e: b[2], n: b[3] }, mdp, signal);
  try {
    const vieilles = stationsGardees().filter((x) => !stations.some((y) => y.id === x.id));
    localStorage.setItem(GARDE, JSON.stringify([...stations, ...vieilles].slice(0, 300)));
  } catch { /* plein */ }
  return stations;
}

export function stationsGardees(): Station[] {
  try { return JSON.parse(localStorage.getItem(GARDE) ?? '[]') as Station[]; } catch { return []; }
}

const deg = (v: number) => `${Math.round(v)}°`;

/** Étiquette courte sur la carte : « −5° · 85 cm ». */
export function etiquette(s: Station): string {
  const m = s.mesure;
  return [m.t != null ? deg(m.t) : '', m.neige != null ? `${m.neige} cm` : ''].filter(Boolean).join(' · ') || `${s.alti} m`;
}

/** « 21 h » (heure de France) depuis l'heure UTC de la mesure. */
export function heureMesure(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.toLocaleTimeString('fr-FR', { hour: 'numeric', timeZone: 'Europe/Paris' }).replace(/\s*h.*$/, '')} h`;
}

/** Fiche au toucher : nom, altitude, heure, puis les mesures disponibles. */
export function fiche(s: Station): string {
  const m = s.mesure;
  const l = [`${s.nom} (${s.alti} m), mesuré à ${heureMesure(m.heure)}`];
  if (m.t != null) l.push(`${deg(m.t)}${m.tn != null && m.tx != null ? ` (mini ${deg(m.tn)}, maxi ${deg(m.tx)})` : ''}`);
  if (m.neige != null) l.push(`neige ${m.neige} cm`);
  if (m.vent != null) l.push(`vent ${m.vent} km/h${m.dir != null ? ` ${windArrow(m.dir)}` : ''}${m.rafale != null ? ` (rafales ${m.rafale})` : ''}`);
  if (m.pluie) l.push(`${String(m.pluie).replace('.', ',')} mm en 1 h`);
  return l.join(' · ');
}
