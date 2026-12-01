// Bulletin avalanche Météo-France d'un massif : le PDF officiel, lu par le relais du VPS (API officielle, clé gardée
// sur le serveur). Le dernier PDF de chaque massif est gardé sur le téléphone pour le lire sans réseau.
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { relay } from '../travel/travel';
import { IA_MOT_DE_PASSE_INTEGRE } from '../trails/webHikes';

const fichier = (n: number) => `bera/${n}.pdf`;
const DATES = 'beraDates';

function versBase64(b: ArrayBuffer) {
  const o = new Uint8Array(b);
  let s = '';
  for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Dernier PDF gardé pour ce massif, et quand il a été pris (« 1/12 à 22 h »). */
export async function pdfBeraGarde(n: number): Promise<{ pdf: ArrayBuffer; quand: string } | null> {
  try {
    const r = await Filesystem.readFile({ path: fichier(n), directory: Directory.Data });
    const b64 = typeof r.data === 'string' ? r.data : await new Promise<string>((ok) => {
      const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1] ?? ''); f.readAsDataURL(r.data as Blob);
    });
    const bin = atob(b64), o = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i);
    const t = (JSON.parse(localStorage.getItem(DATES) ?? '{}') as Record<string, number>)[n];
    const d = t ? new Date(t) : null;
    return { pdf: o.buffer, quand: d ? `${d.getDate()}/${d.getMonth() + 1} à ${d.getHours()} h` : 'date inconnue' };
  } catch { return null; }
}

async function garder(n: number, b: ArrayBuffer) {
  try {
    await Filesystem.writeFile({ path: fichier(n), directory: Directory.Data, data: versBase64(b), recursive: true });
    const d = JSON.parse(localStorage.getItem(DATES) ?? '{}') as Record<string, number>;
    localStorage.setItem(DATES, JSON.stringify({ ...d, [n]: Date.now() }));
  } catch { /* stockage plein : tant pis pour le hors ligne */ }
}

/** PDF officiel complet du bulletin (même source, par le relais). */
export async function chargerPdfBera(n: number): Promise<ArrayBuffer> {
  const mdp = IA_MOT_DE_PASSE_INTEGRE || (await Preferences.get({ key: 'iaPassword' })).value || '';
  let res: Response | null = null;
  for (const p of mdp.split('\n').filter(Boolean)) {
    res = await fetch(relay('bera-pdf'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Mot-De-Passe': p }, body: JSON.stringify({ massif: n }) });
    if (res.status !== 401) break;
  }
  if (!res) throw new Error('mot de passe du serveur absent');
  if (!res.ok) {
    let e = `serveur HTTP ${res.status}`;
    try { e = ((await res.json()) as { erreur?: string }).erreur ?? e; } catch { /* pas JSON */ }
    throw new Error(e);
  }
  const b = await res.arrayBuffer();
  void garder(n, b);
  return b;
}
