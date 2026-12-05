import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Un élément du menu posé sur la carte, « solide » (Seb, 5/12, pour « Rechercher des itinéraires ») : il ne recouvre
 * jamais une icône. On mesure les icônes à l'écran (colonne et sous-menu ouvert) et on le glisse à la place libre la
 * plus proche de sa place voulue. Recalculé quand la colonne change ; le déplacement est animé.
 * Avec `cle`, on le déplace au doigt : un doigt qui bouge de moins de 10 px reste un appui, au-delà l'élément suit le
 * doigt ; lâché, il se pose à la place libre la plus proche, gardée sur le téléphone sous cette clé.
 */
export function HorsIcones({ className, cle, children }: { className: string; cle?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    /** Place voulue par la personne (coin haut gauche, en px de l'écran), sinon la place normale du CSS. */
    let voulue: { x: number; y: number } | null = null;
    try { const v = cle && localStorage.getItem(`place:${cle}`); if (v) voulue = JSON.parse(v); } catch { /* place normale */ }
    /** Place normale (celle du CSS : centré par translateX(-50 %)), sans le décalage déjà posé. */
    const normale = () => {
      const parent = (el.offsetParent as HTMLElement | null)?.getBoundingClientRect();
      return { x: (parent?.left ?? 0) + el.offsetLeft - el.offsetWidth / 2, y: (parent?.top ?? 0) + el.offsetTop };
    };
    const placer = () => {
      const w = el.offsetWidth, h = el.offsetHeight, n = normale();
      const haut = 8, bas = window.innerHeight - h - 120;
      const x0 = voulue?.x ?? n.x, y0 = Math.max(haut, Math.min(voulue?.y ?? n.y, bas));
      // La barre des ombres en haut compte aussi : elle grandit quand on touche un point (soleil ici).
      const icones = [...document.querySelectorAll<HTMLElement>('.quick button, .barre-haut .shade-bar')]
        .filter((b) => !b.closest('.quick-reste:not(.ouverte)')).map((b) => b.getBoundingClientRect()).filter((r) => r.width > 0);
      let x = x0, y = y0;
      // On s'éloigne peu à peu de la hauteur voulue : dessous, dessus, dessous…
      for (let pas = 0; pas <= window.innerHeight; pas += 8) {
        let trouve = false;
        for (const yy of pas ? [y0 + pas, y0 - pas] : [y0]) {
          if (yy < haut || yy > bas) continue;
          // Les bandes prises par les icônes à cette hauteur, puis les trous assez larges entre elles.
          const prises = icones.filter((r) => r.bottom > yy - 8 && r.top < yy + h + 8).map((r) => [r.left - 8, r.right + 8]).sort((a, b) => a[0] - b[0]);
          let debut = 8, mieux: number | null = null;
          for (const [g, d] of [...prises, [window.innerWidth - 8, Infinity]]) {
            if (g - debut >= w) {
              const xx = Math.max(debut, Math.min(x0, g - w));
              if (mieux == null || Math.abs(xx - x0) < Math.abs(mieux - x0)) mieux = xx;
            }
            debut = Math.max(debut, d);
          }
          if (mieux != null) { x = mieux; y = yy; trouve = true; break; }
        }
        if (trouve) break;
      }
      el.style.translate = `${Math.round(x - n.x)}px ${Math.round(y - n.y)}px`;
    };
    let apres: ReturnType<typeof setTimeout> | undefined;
    // Tout de suite, puis une fois les animations de la colonne finies (mots qui s'ouvrent, sous-menu qui sort).
    const revoir = () => { requestAnimationFrame(placer); clearTimeout(apres); apres = setTimeout(placer, 450); };
    revoir();
    // Toute la page, pas seulement la colonne : elle peut arriver après l'élément, et les mots s'ouvrent par une classe
    // posée plus haut. Le calcul est regroupé par image, il ne coûte rien tant que rien ne change.
    const obs = new MutationObserver(revoir);
    obs.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', revoir);

    // Déplacement au doigt.
    let doigt: { id: number; x: number; y: number; dx: number; dy: number; glisse: boolean } | null = null;
    const pose = (e: PointerEvent) => {
      if (!cle) return;
      const r = el.getBoundingClientRect();
      doigt = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, glisse: false };
    };
    const bouge = (e: PointerEvent) => {
      if (!doigt || e.pointerId !== doigt.id) return;
      if (!doigt.glisse) {
        if (Math.hypot(e.clientX - doigt.x, e.clientY - doigt.y) < 10) return;
        doigt.glisse = true;
        el.classList.add('glisse');
      }
      const n = normale();
      el.style.translate = `${Math.round(e.clientX - doigt.dx - n.x)}px ${Math.round(e.clientY - doigt.dy - n.y)}px`;
    };
    const leve = (e: PointerEvent) => {
      if (!doigt || e.pointerId !== doigt.id) return;
      const glisse = doigt.glisse;
      doigt = null;
      if (!glisse) return;
      el.classList.remove('glisse');
      const r = el.getBoundingClientRect();
      voulue = { x: r.left, y: r.top };
      placer();
      // On garde la place où elle s'est posée, pas celle du lâcher.
      const p = normale(), t = el.style.translate.split(' ').map((v) => parseFloat(v) || 0);
      voulue = { x: p.x + t[0], y: p.y + (t[1] ?? 0) };
      try { localStorage.setItem(`place:${cle}`, JSON.stringify(voulue)); } catch { /* place gardée jusqu'à la fermeture */ }
      // Le lâcher d'un glissé n'est pas un appui sur le bouton.
      const stop = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault(); };
      el.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => el.removeEventListener('click', stop, { capture: true }), 50);
    };
    el.addEventListener('pointerdown', pose);
    // Sur la fenêtre : le doigt peut sortir de l'élément avant qu'il le rattrape (capturer le doigt détournerait l'appui du bouton).
    window.addEventListener('pointermove', bouge);
    window.addEventListener('pointerup', leve);
    window.addEventListener('pointercancel', leve);
    return () => {
      obs.disconnect(); window.removeEventListener('resize', revoir); clearTimeout(apres);
      el.removeEventListener('pointerdown', pose); window.removeEventListener('pointermove', bouge);
      window.removeEventListener('pointerup', leve); window.removeEventListener('pointercancel', leve);
    };
  }, [cle]);
  return <div ref={ref} className={className}>{children}</div>;
}
