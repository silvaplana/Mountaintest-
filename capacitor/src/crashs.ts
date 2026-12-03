import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { api, connecte, suivre } from './compte/auth';
import { journal } from './buddies/journal';

/**
 * 💥 Rapports de plantage (Seb, 3/12 : « un copain m'a dit que son application a crashé »). Une erreur de l'écran
 * écrit un rapport sur le téléphone (files/crashs/, là où Crashs.java écrit les plantages Android) ; à l'ouverture
 * suivante, dès qu'on est connecté avec du réseau, les rapports partent au serveur, qui prévient le Super User, puis
 * sont effacés. Avec le rapport : les 100 dernières lignes du journal léger (ni messages, ni positions).
 */
const DOSSIER = 'crashs';
let ecrits = 0;
const vus = new Set<string>();

/** Écrit le rapport d'une erreur JavaScript (3 par session au plus, chacune une fois). */
export async function noterCrash(e: unknown, ou: string) {
  const err = e instanceof Error ? e : new Error(String((e as { message?: string })?.message ?? e));
  const resume = `${err.name}: ${err.message}`.slice(0, 190);
  if (vus.has(resume) || ecrits >= 3 || /^Error: (Script error\.?|ResizeObserver loop)/.test(resume)) return;
  vus.add(resume); ecrits++;
  const version = Capacitor.isNativePlatform() ? (await CapApp.getInfo().catch(() => null))?.version ?? '?' : 'web';
  const texte = [`Résumé : ${resume}`, `Quand : ${new Date().toString()}`, `Nature : js (${ou})`,
    `Téléphone : ${navigator.userAgent}`, `Appli : ${version}`, '', err.stack ?? '(pas de pile)',
    '', '--- journal ---', journal().split('\n').slice(-100).join('\n')].join('\n');
  await Filesystem.writeFile({ path: `${DOSSIER}/crash-${Date.now()}-js.txt`, data: texte, directory: Directory.Data,
    encoding: Encoding.UTF8, recursive: true }).catch(() => undefined);
}

/** Envoie au serveur les rapports en attente, puis les efface ; sans réseau, ils attendent la prochaine fois. */
let enCours: Promise<void> | null = null;
export function envoyerCrashs(): Promise<void> {
  enCours ??= envoyer().finally(() => { enCours = null; });
  return enCours;
}

async function envoyer() {
  if (!connecte()) return;
  const { files } = await Filesystem.readdir({ path: DOSSIER, directory: Directory.Data }).catch(() => ({ files: [] }));
  for (const f of files.filter((x) => x.name.endsWith('.txt')).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = `${DOSSIER}/${f.name}`;
    const { data } = await Filesystem.readFile({ path, directory: Directory.Data, encoding: Encoding.UTF8 });
    const texte = String(data);
    const resume = /^Résumé : (.*)$/m.exec(texte)?.[1] ?? '';
    await api('POST', '/crashs', { texte: texte.slice(0, 290_000), resume: resume.slice(0, 190) });
    await Filesystem.deleteFile({ path, directory: Directory.Data }).catch(() => undefined);
  }
}

/** Au démarrage : attraper les erreurs de l'écran, et envoyer ce qui attend (à la connexion, au retour dans l'appli). */
export function suivreCrashs() {
  addEventListener('error', (ev) => { void noterCrash(ev.error ?? ev.message, 'erreur'); });
  const envoyer = () => { void envoyerCrashs().catch(() => undefined); };
  envoyer();
  suivre(() => { if (connecte()) envoyer(); });
  void CapApp.addListener('appStateChange', ({ isActive }) => { if (isActive) envoyer(); });
}
