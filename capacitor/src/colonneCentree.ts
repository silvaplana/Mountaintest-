import { useEffect, type RefObject } from 'react';

/**
 * Colonne d'icônes centrée à mi-hauteur de l'écran (Seb, 5/12 : « je passe de plus en plus vers un mode de glissage »,
 * le pouce tombe au milieu du bord), sur la carte comme dans Buddies. Les deux colonnes partent de la même hauteur
 * (`--colonne-haut`, lue par styles.css) : le joystick ne bouge pas quand on passe de l'une à l'autre. On centre sur la
 * colonne la plus longue vue jusque-là, pour que les icônes ne sautent pas à chaque marche.
 */
let plusLongue = 0;

function centrer() {
  const carte = document.querySelector<HTMLElement>('.quick:not(.help)');
  const buddies = document.querySelector<HTMLElement>('.bd-colonne');
  let h = carte?.offsetHeight ?? 0;
  // Dans Buddies le bloc des icônes est étiré jusqu'en bas : on mesure jusqu'à sa dernière icône.
  const premier = buddies?.firstElementChild, bloc = buddies?.lastElementChild, dernier = bloc?.lastElementChild ?? bloc;
  if (premier && dernier) h = Math.max(h, dernier.getBoundingClientRect().bottom - premier.getBoundingClientRect().top);
  if (!h) return;
  plusLongue = Math.max(plusLongue, h);
  document.documentElement.style.setProperty('--colonne-haut', `${Math.max(0, Math.round((window.innerHeight - plusLongue) / 2))}px`);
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
    const ecran = () => { plusLongue = 0; centrer(); };
    window.addEventListener('resize', ecran);
    return () => { taille.disconnect(); contenu.disconnect(); window.removeEventListener('resize', ecran); };
  }, [ref]);
}
