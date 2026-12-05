/**
 * Le point qu'on trace ou qu'on fait glisser se pose environ 1 cm au-dessus du doigt, pour qu'on le voie
 * (Seb, 25/11 : « le doigt est gros »). 1 cm ≈ 38 px CSS.
 */
export const DOIGT_PX = 40;
/** Et un peu de côté, à l'opposé de la main : en haut à gauche pour un droitier, à droite pour un gaucher. */
export const COTE_PX = 24;

export type Main = 'aucun' | 'droitier' | 'gaucher';

/** Décalage choisi dans 👤 Mon compte, gardé sur le téléphone ; aucun par défaut (Seb, 25/11 : « perturbant »). */
export function main(): Main {
  try { const v = localStorage.getItem('main'); return v === 'gaucher' || v === 'droitier' ? v : 'aucun'; } catch { return 'aucun'; }
}
export function choisirMain(m: Main) {
  try { localStorage.setItem('main', m); } catch { /* rien : pas de décalage */ }
}

/** Colonne d'icônes à droite (par défaut) ou à gauche : réglage à part de la main (Seb, 25/11). */
export function iconesAGauche(): boolean {
  try { return localStorage.getItem('icones') === 'gauche'; } catch { return false; }
}
export function choisirIcones(gauche: boolean) {
  try { localStorage.setItem('icones', gauche ? 'gauche' : 'droite'); } catch { /* rien : à droite */ }
  appliquerIcones();
}
/** Icônes à gauche : la colonne passe à gauche et le reste à droite (classe `icones-gauche` sur la page, voir styles.css). */
export function appliquerIcones() {
  document.documentElement.classList.toggle('icones-gauche', iconesAGauche());
}

/** Décalage [x, y] en px du point par rapport au doigt. */
export function decalage(): [number, number] {
  const m = main();
  return m === 'aucun' ? [0, 0] : [m === 'gaucher' ? COTE_PX : -COTE_PX, -DOIGT_PX];
}

/** Icônes de la colonne Buddies : nouvelles (au trait) ou anciennes (émojis en couleur), case de 👤 Mon compte ;
 * anciennes par défaut (Seb, 26/11). Buddy count, hébergement et Ma position restent les mêmes. */
export function nouvellesIcones(): boolean {
  try { return localStorage.getItem('nouvellesIcones') === '1'; } catch { return false; }
}
export function choisirNouvellesIcones(oui: boolean) {
  try { localStorage.setItem('nouvellesIcones', oui ? '1' : '0'); } catch { /* rien : anciennes */ }
  window.dispatchEvent(new Event('nouvellesIcones'));
}

/** Icônes de la carte en trois marches (Seb, 30/11) : 0 tout rangé, 1 icônes seules, 2 icônes + mot à côté (pastille de
 * même hauteur, la colonne s'élargit). Gardé sur le téléphone ; classe `apprentissage` sur la page à la marche 2. */
export type Niveau = 0 | 1 | 2;
export function niveauIcones(): Niveau {
  try {
    const v = localStorage.getItem('iconesNiveau');
    if (v === '0' || v === '1' || v === '2') return Number(v) as Niveau;
    // Avant les trois marches : flèche ouverte ou pas, et la case « Mode apprentissage ».
    if (localStorage.getItem('iconesEtendu') !== '1') return 0;
    return localStorage.getItem('apprentissage') === '1' ? 2 : 1;
  } catch { return 0; }
}
export function choisirNiveau(n: Niveau) {
  try { localStorage.setItem('iconesNiveau', String(n)); } catch { /* rien : rangé au prochain lancement */ }
  appliquerNiveau();
  window.dispatchEvent(new Event('iconesNiveau'));
}
export function appliquerNiveau() {
  document.documentElement.classList.toggle('apprentissage', niveauIcones() === 2);
}

/** Bouton des icônes : flèche (un appui = marche suivante, rien → icônes → icônes + mots → rien) ou joystick (gauche :
 * une marche de plus, droite : une de moins, haut : la croix). Choix du profil, sinon celui du Super User pour tout le
 * monde (Seb, 30/11), gardé ici pour démarrer sans réseau ; flèche par défaut. */
// Seb, 5/12 : deux façons sans bouton, tout au glissé sur les icônes (haut : la croix, bas : Buddies, côtés : les
// marches). « pastille » rappelle les gestes dans une pastille en haut de la colonne ; « rose » les éparpille en
// languettes soudées aux icônes.
export type Facon = 'fleche' | 'joystick' | 'pastille' | 'rose';
export const FACONS: [Facon, string][] = [['fleche', 'Flèche'], ['joystick', 'Joystick'], ['pastille', 'Pastille'], ['rose', 'Rose']];
const estFacon = (v: string | null): v is Facon => FACONS.some(([f]) => f === v);
/** Seb, 5/12 : ce que le Super User choisit s'impose à tout le monde ; le choix du profil ne compte que s'il a
 * réglé « Au choix de chacun ». Gardé sur le téléphone (GET /reglages) pour démarrer sans réseau. */
export function faconImposee(): Facon | null {
  try { const d = localStorage.getItem('faconIconesDefaut'); return estFacon(d) ? d : null; } catch { return null; }
}
export function faconIcones(): Facon {
  const imposee = faconImposee();
  if (imposee) return imposee;
  try { const v = localStorage.getItem('faconIcones'); return estFacon(v) ? v : 'fleche'; } catch { return 'fleche'; }
}
export function choisirFacon(f: Facon) {
  try { localStorage.setItem('faconIcones', f); } catch { /* rien : celle du Super User */ }
  window.dispatchEvent(new Event('faconIcones'));
}
/** La façon imposée par le Super User (GET /reglages), ou « chacun » : chacun choisit dans son profil. */
export function faconParDefaut(f: string) {
  try { if (estFacon(f)) localStorage.setItem('faconIconesDefaut', f); else if (f === 'chacun') localStorage.removeItem('faconIconesDefaut'); else return; } catch { /* rien */ }
  window.dispatchEvent(new Event('faconIcones'));
}
