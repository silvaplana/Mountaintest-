import { useEffect, type RefObject } from 'react';

/**
 * Colonne d'icônes centrée à mi-hauteur de l'écran (Seb, 5/12 : « je passe de plus en plus vers un mode de glissage »,
 * le pouce tombe au milieu du bord), sur la carte comme dans Buddies. Les deux colonnes partent de la même hauteur
 * (`--colonne-haut`, lue par styles.css) : le joystick ne bouge pas quand on passe de l'une à l'autre.
 * Seb, 5/12 (capture de son téléphone, colonne trop basse) : on centre ce qui est réellement affiché, du haut du
 * premier bouton visible (le joystick) au bas du dernier (la météo), mesurés à l'écran, dans la hauteur réelle de la page.
 */
/** Hauteur prise en haut et en bas par les barres du téléphone quand la page passe dessous. */
let sonde: HTMLElement | null = null;
function barres() {
  if (!sonde) {
    sonde = document.createElement('div');
    sonde.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
    document.body.appendChild(sonde);
  }
  const s = getComputedStyle(sonde);
  return { haut: parseFloat(s.paddingTop) || 0, bas: parseFloat(s.paddingBottom) || 0 };
}

function centrer() {
  const carte = document.querySelector<HTMLElement>('.quick:not(.help)');
  const el = carte ?? document.querySelector<HTMLElement>('.bd-colonne');
  const page = el?.offsetParent;
  if (!el || !page) return;
  // Icônes rangées : il ne reste que le joystick, qui garde sa place (il ne saute pas au milieu).
  if (carte && document.documentElement.style.getPropertyValue('--colonne-haut') && carte.querySelector('.quick-reste:not(.ouverte)')) return;
  // Les sous-menus dépassent de la colonne sans en faire partie ; un bouton rangé est sorti de l'écran par le côté.
  const boutons = [...el.querySelectorAll<HTMLElement>('button')].filter((b) => !b.closest('.sous'))
    .map((b) => b.getBoundingClientRect()).filter((r) => r.height > 0 && r.right > 0 && r.left < window.innerWidth);
  if (!boutons.length) return;
  const haut = Math.min(...boutons.map((r) => r.top)), bas = Math.max(...boutons.map((r) => r.bottom));
  const cadre = page.getBoundingClientRect();
  // Le premier bouton peut ne pas être tout en haut de la colonne : on garde son décalage, qui ne dépend pas de `top`.
  const decalage = haut - el.getBoundingClientRect().top;
  // Le milieu est celui de ce qu'on voit : entre la barre d'état et la barre du bas du téléphone.
  const b = barres();
  const top = Math.max(0, Math.round(b.haut + (cadre.height - b.haut - b.bas - (bas - haut)) / 2 - decalage));
  document.documentElement.style.setProperty('--colonne-haut', `${top}px`);
}

/** À poser sur la colonne (carte ou Buddies) : recalcule quand elle change de taille ou de contenu, ou que l'écran tourne. */
export function useColonneCentree(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    centrer();
    const taille = new ResizeObserver(centrer);
    taille.observe(el);
    const contenu = new MutationObserver(centrer);
    contenu.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    // Un bouton qui arrive en animation n'est pas encore à sa place : on remesure quand il y est.
    el.addEventListener('animationend', centrer);
    el.addEventListener('transitionend', centrer);
    window.addEventListener('resize', centrer);
    window.visualViewport?.addEventListener('resize', centrer);
    return () => { taille.disconnect(); contenu.disconnect(); el.removeEventListener('animationend', centrer); el.removeEventListener('transitionend', centrer); window.removeEventListener('resize', centrer); window.visualViewport?.removeEventListener('resize', centrer); };
  }, [ref]);
}
