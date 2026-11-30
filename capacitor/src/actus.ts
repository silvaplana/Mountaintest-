import { API_URL } from './compte/auth';

/**
 * 📰 Actus du Super User (Seb, 30/11, spec/buddies.md §7.31). Deux choses séparées :
 * - l'accueil : le panneau de la première ouverture, dont le Super User peut changer le texte ; il revient à chaque
 *   ouverture tant qu'on n'a pas touché « Ne plus me la montrer » (case aussi dans Mon compte) ;
 * - des actus de temps à autre, montrées à chaque ouverture jusqu'à leur date de fin, sauf « Ne plus me la montrer ».
 * Lues sans connexion (GET /actus), gardées sur le téléphone pour l'ouverture suivante, même sans réseau.
 */
export type Actu = { id: string; texte: string; accueil: boolean; publiee_le: string; jusqu_au: string | null };
type Actus = { accueil: Actu | null; actus: Actu[] };

const CLE = 'actus';
const MASQUEES = 'actusMasquees';
/** L'accueil d'origine (texte écrit dans l'appli) n'a pas d'identifiant serveur. */
export const ACCUEIL_ORIGINE = 'origine';

const lireJson = <T,>(cle: string, defaut: T): T => { try { return JSON.parse(localStorage.getItem(cle) ?? '') as T; } catch { return defaut; } };
const ecrireJson = (cle: string, v: unknown) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch { /* ignoré */ } };

export const actusGardees = (): Actus => lireJson<Actus>(CLE, { accueil: null, actus: [] });
const masquees = () => new Set(lireJson<string[]>(MASQUEES, []));

/** Identifiant de l'accueil en vigueur : un nouveau texte publié revient même chez qui avait masqué l'ancien. */
export const idAccueil = () => actusGardees().accueil?.id ?? ACCUEIL_ORIGINE;
export const estMasquee = (id: string) => masquees().has(id);
/** « Ne plus me la montrer » (ou, pour l'accueil, la case de Mon compte qu'on décoche / recoche). */
export function masquer(id: string, oui = true) {
  const m = masquees();
  if (oui) m.add(id); else m.delete(id);
  ecrireJson(MASQUEES, [...m]);
}

const aujourdhui = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-JJ, heure du téléphone
/** Les actus à montrer à cette ouverture : en cours et pas masquées. */
export const actusAMontrer = () => actusGardees().actus.filter((a) => !estMasquee(a.id) && (a.jusqu_au ?? '') >= aujourdhui());

/** Va chercher les actus (sans connexion) et les garde ; sans réseau, on garde les dernières connues. */
export async function chargerActus(): Promise<Actus> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const r = await fetch(`${API_URL}/actus`, { signal: ctrl.signal });
    if (!r.ok) return actusGardees();
    const a = await r.json() as Actus;
    ecrireJson(CLE, a);
    return a;
  } catch {
    return actusGardees();
  } finally {
    clearTimeout(t);
  }
}
