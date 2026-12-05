// Frais de ma voiture aux 100 km (Seb, 5/12) : consommation × prix moyen de l'énergie en France, plus un pourcentage
// d'usure (0 % par défaut). Les prix des carburants viennent des données publiques « Prix des carburants en France »
// (moyenne de toutes les stations), gardés une journée ; sans réseau, les derniers connus, sinon des prix fixes.
import { type Energy } from './travel';

const PRIX_CARBURANTS = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records'
  + '?select=avg(gazole_prix)%20as%20gazole,avg(e10_prix)%20as%20e10,avg(gplc_prix)%20as%20gpl&limit=1';
const CLE = 'prixEnergie';
const JOUR = 24 * 3600_000;

/** Prix en euros par litre (ou par kWh pour l'électrique). */
export type Prix = Record<Energy, number>;
/** Prix de secours (décembre 2026, ordre de grandeur) ; l'électricité : recharge à la maison surtout, un peu de borne. */
export const PRIX_DEFAUT: Prix = { essence: 1.75, hybride: 1.75, diesel: 1.65, gpl: 1.0, electrique: 0.25 };

interface Garde { le: number; prix: Prix }

function garde(): Garde | null {
  try { return JSON.parse(localStorage.getItem(CLE) ?? 'null') as Garde | null; } catch { return null; }
}

/** Les prix du jour : de la mémoire du téléphone s'ils ont moins d'un jour, sinon cherchés ; en cas d'échec, les derniers connus. */
export async function prixEnergie(maintenant = Date.now(), chercher: typeof fetch = fetch): Promise<Prix> {
  const g = garde();
  if (g && maintenant - g.le < JOUR) return g.prix;
  try {
    const r = await chercher(PRIX_CARBURANTS);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const m = ((await r.json()) as { results?: { gazole?: number; e10?: number; gpl?: number }[] }).results?.[0] ?? {};
    const ok = (v: number | undefined, d: number) => (typeof v === 'number' && v > 0.3 && v < 5 ? Math.round(v * 100) / 100 : d);
    const essence = ok(m.e10, PRIX_DEFAUT.essence);
    const prix: Prix = { essence, hybride: essence, diesel: ok(m.gazole, PRIX_DEFAUT.diesel), gpl: ok(m.gpl, PRIX_DEFAUT.gpl), electrique: PRIX_DEFAUT.electrique };
    try { localStorage.setItem(CLE, JSON.stringify({ le: maintenant, prix })); } catch { /* ignoré */ }
    return prix;
  } catch {
    return g?.prix ?? PRIX_DEFAUT;
  }
}

/** Euros aux 100 km : conso × prix, augmentés du pourcentage d'usure. */
export const frais100 = (conso: number, prix: number, usure = 0) => Math.round(conso * prix * (1 + usure / 100) * 100) / 100;

export const enEuros = (v: number) => `${v.toFixed(2).replace('.', ',')} €`;
