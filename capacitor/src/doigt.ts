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

/** Mode apprentissage, case de 👤 Mon compte (Seb, 30/11) : un mot à côté des icônes de la carte et de Buddies, pour les
 * apprendre ; la hauteur des boutons ne change pas, ils s'élargissent seulement. Icônes seules par défaut. Classe
 * `apprentissage` sur la page, voir styles.css. */
export function modeApprentissage(): boolean {
  try { return localStorage.getItem('apprentissage') === '1'; } catch { return false; }
}
export function choisirApprentissage(oui: boolean) {
  try { localStorage.setItem('apprentissage', oui ? '1' : '0'); } catch { /* rien : icônes seules */ }
  appliquerApprentissage();
}
export function appliquerApprentissage() {
  document.documentElement.classList.toggle('apprentissage', modeApprentissage());
}

/** Au bout de 50 appuis sur des boutons à mot (toute la colonne : certains boutons ne servent jamais), l'appli propose une
 * fois de passer aux icônes seules ; « Plus tard » repousse de 50 appuis (Seb, 30/11). Vrai quand il faut proposer. */
export const APPUIS_AVANT_PROPOSITION = 50;
export function compterAppuiApprentissage(): boolean {
  try {
    const n = Number(localStorage.getItem('apprentissageAppuis') ?? '0') + 1;
    localStorage.setItem('apprentissageAppuis', String(n));
    return n >= Number(localStorage.getItem('apprentissageSeuil') ?? APPUIS_AVANT_PROPOSITION);
  } catch { return false; }
}
export function repousserProposition() {
  try {
    const n = Number(localStorage.getItem('apprentissageAppuis') ?? '0');
    localStorage.setItem('apprentissageSeuil', String(n + APPUIS_AVANT_PROPOSITION));
  } catch { /* rien : on reproposera */ }
}
