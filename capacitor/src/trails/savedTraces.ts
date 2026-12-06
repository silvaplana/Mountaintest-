// Traces dessinées au doigt, enregistrées sur le téléphone (hors ligne, sans compte).
// Même format côté Kotlin (SavedTraces.kt) : une liste JSON dans les préférences.
import { Preferences } from '@capacitor/preferences';
import type { Pin } from './edit';
import type { LonLat } from './osmTrails';
import { lineLengthM } from './route';

export interface SavedTrace {
  /** Horodatage de l'enregistrement, sert d'identifiant. */
  id: number;
  name: string;
  onPaths: boolean;
  /** Coordonnées [lon, lat] arrondies au mètre près. */
  line: [number, number][];
  /** 📍 Points piqués avec leur petit mot. */
  pins?: Pin[];
  /** 👥 Groupe et sortie associés. */
  lien?: { groupe: string; sortie: string | null } | null;
  /** 📥 Reprise d'un fichier : son GPX est déjà dans Téléchargements, on ne le réécrit pas (sinon un doublon « (1) »). */
  fichier?: boolean;
  /** 📁 Dossier de Mes traces où elle est rangée (un seul niveau ; Seb, 4/12). Sauvegardé avec la trace sur le serveur. */
  dossier?: string | null;
  /** ⭐ Ma note du parcours (Seb, 5/12) : 1 à 5 étoiles et un petit mot. Privée (copiée sur le serveur avec la trace). */
  note?: { etoiles: number; mot: string } | null;
}

const KEY = 'tracesEnregistrees';

export async function listTraces(): Promise<SavedTrace[]> {
  try {
    const v = (await Preferences.get({ key: KEY })).value;
    const arr = v ? JSON.parse(v) : [];
    return Array.isArray(arr) ? arr.filter((t) => Array.isArray(t?.line) && t.line.length >= 2) : [];
  } catch { return []; }
}

/** Prévenu à chaque changement de Mes traces (le calque « Hors ligne » se redessine). */
export const TRACES_CHANGED = 'traces-changed';

async function write(all: SavedTrace[]) {
  await Preferences.set({ key: KEY, value: JSON.stringify(all) });
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(TRACES_CHANGED));
}

const round = (line: LonLat[]) => line.map((p) => [+p.lon.toFixed(5), +p.lat.toFixed(5)] as [number, number]);

export async function saveTrace(name: string, line: LonLat[], onPaths: boolean, pins: Pin[] = [], lien: SavedTrace['lien'] = null): Promise<SavedTrace> {
  const t: SavedTrace = { id: Date.now(), name, onPaths, line: round(line), pins, lien };
  await write([t, ...(await listTraces())]);
  return t;
}

/**
 * 📥 Traces lues dans des fichiers : ajoutées à Mes traces (Seb, 27/11 : après une réinstallation, on reprend les
 * GPX de Téléchargements/Mountain Buddies). Une trace déjà là (même nom, même forme) n'est pas ajoutée deux fois.
 */
export function addImported(all: SavedTrace[], files: { name: string; line: LonLat[] }[], now = Date.now()) {
  const out = [...all];
  const added: SavedTrace[] = [];
  let id = Math.max(now, ...all.map((t) => t.id + 1));
  for (const f of files) {
    const line = round(f.line);
    const same = out.find((t) => t.name === f.name && JSON.stringify(t.line) === JSON.stringify(line));
    if (same) { added.push(same); continue; }
    const t: SavedTrace = { id: id++, name: f.name, onPaths: false, line, pins: [], lien: null, fichier: true };
    out.unshift(t);
    added.push(t);
  }
  return { all: out, added, fresh: out.length - all.length };
}

export async function importTraces(files: { name: string; line: LonLat[] }[]) {
  const r = addImported(await listTraces(), files);
  if (r.fresh) await write(r.all);
  return r;
}

/** ✏ / 📍 Trace enregistrée modifiée : on garde la nouvelle forme et ses points (même identifiant). */
/** ⭐ Noter le parcours d'une trace (ou changer sa note). */
export async function noterTrace(id: number, note: SavedTrace['note']): Promise<SavedTrace | null> {
  const all = await listTraces();
  const t = all.find((x) => x.id === id);
  if (!t) return null;
  t.note = note;
  await write(all);
  return t;
}

export async function updateTrace(id: number, line: LonLat[], pins: Pin[], lien: SavedTrace['lien'] = null): Promise<SavedTrace | null> {
  const all = await listTraces();
  const t = all.find((x) => x.id === id);
  if (!t) return null;
  t.line = round(line); t.pins = pins; t.lien = lien;
  await write(all);
  return t;
}

/** ✏ Nouveau nom d'une trace enregistrée (Seb, 25/11). */
export async function renameTrace(id: number, name: string): Promise<SavedTrace | null> {
  const all = await listTraces();
  const t = all.find((x) => x.id === id);
  if (!t) return null;
  t.name = name;
  await write(all);
  return t;
}

// ---------------------------------------------------------------- 📁 Dossiers de Mes traces (Seb, 4/12)

const KEY_DOSSIERS = 'dossiersTraces';

/** Dossiers créés (même vides), dans l'ordre de création. */
async function dossiersCrees(): Promise<string[]> {
  try {
    const v = JSON.parse((await Preferences.get({ key: KEY_DOSSIERS })).value ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : [];
  } catch { return []; }
}
async function garderDossiers(l: string[]) { await Preferences.set({ key: KEY_DOSSIERS, value: JSON.stringify([...new Set(l)]) }); }

/** Tous les dossiers : ceux créés ici, plus ceux des traces (revenues du serveur), triés par nom. */
export function dossiersDe(traces: SavedTrace[], crees: string[]): string[] {
  return [...new Set([...crees, ...traces.map((t) => t.dossier).filter((d): d is string => !!d)])]
    .sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));
}
export async function listDossiers(traces?: SavedTrace[]) { return dossiersDe(traces ?? (await listTraces()), await dossiersCrees()); }

export async function creerDossier(nom: string) { await garderDossiers([...(await dossiersCrees()), nom]); }

/** Range une trace dans un dossier (null : hors dossier). */
export async function rangerTrace(id: number, dossier: string | null) {
  const all = await listTraces();
  const t = all.find((x) => x.id === id);
  if (!t) return;
  t.dossier = dossier;
  if (dossier) await garderDossiers([...(await dossiersCrees()), dossier]);
  await write(all);
}

export async function renommerDossier(ancien: string, nouveau: string) {
  const all = await listTraces();
  for (const t of all) if (t.dossier === ancien) t.dossier = nouveau;
  await garderDossiers((await dossiersCrees()).map((d) => (d === ancien ? nouveau : d)).concat(nouveau));
  await write(all);
}

/** Supprimer un dossier n'efface aucune trace : elles reviennent hors dossier. */
export async function supprimerDossier(nom: string) {
  const all = await listTraces();
  for (const t of all) if (t.dossier === nom) t.dossier = null;
  await garderDossiers((await dossiersCrees()).filter((d) => d !== nom));
  await write(all);
}

/** Points lus d'un JSON (préférences) : on ne garde que ceux qui ont une position. */
export function readPins(v: unknown): Pin[] {
  if (!Array.isArray(v)) return [];
  return v.filter((p) => Number.isFinite(p?.lon) && Number.isFinite(p?.lat))
    .map((p) => ({ lon: Number(p.lon), lat: Number(p.lat), txt: String(p.txt ?? ''), vu: p.vu !== false }));
}

/** Lien 👥 lu d'un JSON : un groupe, et peut-être une sortie. */
export function readLien(v: unknown): SavedTrace['lien'] {
  const o = v as { groupe?: unknown; sortie?: unknown } | null;
  return o && typeof o.groupe === 'string' ? { groupe: o.groupe, sortie: typeof o.sortie === 'string' ? o.sortie : null } : null;
}

export async function deleteTrace(id: number) {
  await write((await listTraces()).filter((t) => t.id !== id));
  // 💾 À effacer aussi de la sauvegarde du serveur (trails/traceBackup.ts), au prochain réseau.
  await Preferences.set({ key: KEY_EFFACEES, value: JSON.stringify([...new Set([...(await deletedIds()), id])]) });
}

const KEY_EFFACEES = 'tracesEffacees';

/** Traces effacées ici, pas encore effacées de la sauvegarde du serveur. */
export async function deletedIds(): Promise<number[]> {
  try {
    const v = JSON.parse((await Preferences.get({ key: KEY_EFFACEES })).value ?? '[]');
    return Array.isArray(v) ? v.filter((x) => Number.isInteger(x)) : [];
  } catch { return []; }
}

/** Effacements bien reçus par le serveur. */
export async function forgetDeleted(ids: number[]) {
  const reste = (await deletedIds()).filter((x) => !ids.includes(x));
  await Preferences.set({ key: KEY_EFFACEES, value: JSON.stringify(reste) });
}

/**
 * 💾 Traces de la sauvegarde du serveur qui manquent ici (appli réinstallée, autre téléphone) : ajoutées,
 * sauf celles effacées ici. Leur GPX est sans doute déjà dans Téléchargements (`fichier`).
 */
export function addRestored(all: SavedTrace[], server: unknown[], effacees: number[]) {
  const ici = new Set([...all.map((t) => t.id), ...effacees]);
  const neuves = server.filter((t): t is SavedTrace => {
    const x = t as SavedTrace | null;
    return !!x && Number.isInteger(x.id) && typeof x.name === 'string' && Array.isArray(x.line) && x.line.length >= 2 && !ici.has(x.id);
  }).map((t) => ({ ...t, fichier: true }));
  return [...all, ...neuves].sort((a, b) => b.id - a.id);
}

export async function restoreTraces(server: unknown[]) {
  const all = await listTraces();
  const r = addRestored(all, server, await deletedIds());
  if (r.length > all.length) await write(r);
  return r.length - all.length;
}

export const traceLine = (t: SavedTrace): LonLat[] => t.line.map(([lon, lat]) => ({ lon, lat }));
export const traceLengthM = (t: SavedTrace) => lineLengthM(traceLine(t));

/** Nom proposé : « Tracé du 5/11 à 14h32 ». */
export function defaultTraceName(d = new Date()) {
  return `Tracé du ${d.getDate()}/${d.getMonth() + 1} à ${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`;
}
