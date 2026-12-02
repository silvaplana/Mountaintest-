// Bulletin avalanche Météo-France d'un massif : le PDF officiel, lu par le relais du VPS (API officielle, clé gardée
// sur le serveur). Le dernier PDF de chaque massif est gardé sur le téléphone pour le lire sans réseau.
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { relay, relayPost } from '../travel/travel';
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

async function motDePasse() {
  return IA_MOT_DE_PASSE_INTEGRE || (await Preferences.get({ key: 'iaPassword' })).value || '';
}

/** Réponse binaire du relais (PDF, image) ; l'erreur du relais en message. */
async function posterBinaire(route: string, corps: unknown): Promise<Response> {
  let res: Response | null = null;
  for (const p of (await motDePasse()).split('\n').filter(Boolean)) {
    res = await fetch(relay(route), { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Mot-De-Passe': p }, body: JSON.stringify(corps) });
    if (res.status !== 401) break;
  }
  if (!res) throw new Error('mot de passe du serveur absent');
  if (!res.ok) {
    let e = `serveur HTTP ${res.status}`;
    try { e = ((await res.json()) as { erreur?: string }).erreur ?? e; } catch { /* pas JSON */ }
    throw new Error(e);
  }
  return res;
}

/** PDF officiel complet du bulletin d'un massif ; gardé sur le téléphone pour le lire sans réseau. */
export async function chargerPdfBera(n: number): Promise<ArrayBuffer> {
  const b = await (await posterBinaire('bera-pdf', { massif: n })).arrayBuffer();
  void garder(n, b);
  return b;
}

export interface Enneigement { sud: number | null; nord: number | null; niveaux: { alti: number | null; n: number | null; s: number | null }[] }
export interface MassifDuJour {
  id: number; maxi?: number | null; date?: string; enneigement?: Enneigement; erreur?: string;
  // Écran « Conditions » : risque bas (r1) et haut (r2) séparés à `altitude`, pentes, risque de demain.
  r1?: number | null; r2?: number | null; altitude?: number | null; pentes?: string[]; maxi_j2?: number | null; date_j2?: string;
  /** Neige fraîche des derniers jours (cm, mini et maxi du massif). */
  neige_fraiche?: { date: string; mini: number | null; maxi: number | null }[];
  /** Aperçu météo des prévisionnistes (bloc METEO du bulletin) : 4 échéances, 6 h, 12 h, 18 h et minuit. */
  meteo_prevue?: MeteoBulletin | null;
}
export interface EcheanceBulletin {
  date: string; temps: number | null; ff1: number | null; dd1: string | null; ff2: number | null; dd2: string | null;
  iso0: number | null; pluie_neige: number | null; mer_nuages: number | null;
}
export interface MeteoBulletin { alt_vent1: number | null; alt_vent2: number | null; echeances: EcheanceBulletin[] }

/** Risque du jour et enneigement de plusieurs massifs (une zone), gardés 30 min sur le serveur. */
export async function chargerZoneBera(ids: number[]): Promise<MassifDuJour[]> {
  return (await relayPost<{ massifs?: MassifDuJour[] }>('bera-zone', { massifs: ids }, await motDePasse())).massifs ?? [];
}

/** Dessin d'enneigement officiel du bulletin (image Météo-France), en adresse locale pour <img>. */
export async function chargerDessinBera(n: number): Promise<string> {
  return URL.createObjectURL(await (await posterBinaire('bera-image', { massif: n, image: 'montagne-enneigement' })).blob());
}
