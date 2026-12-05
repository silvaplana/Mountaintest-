import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Un élément posé sur la carte qui ne recouvre jamais une icône (Seb, 5/12, pour « Rechercher des itinéraires ») :
 * on mesure les icônes à l'écran (colonne et sous-menu ouvert) et on le glisse à la place libre la plus proche de sa
 * place normale, d'abord sur sa ligne, sinon plus bas. Recalculé quand la colonne change ; le déplacement est animé.
 */
export function HorsIcones({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const placer = () => {
      const parent = (el.offsetParent as HTMLElement | null)?.getBoundingClientRect();
      const w = el.offsetWidth, h = el.offsetHeight;
      // Place normale (celle du CSS : centré par translateX(-50 %)), sans le décalage déjà posé.
      const x0 = (parent?.left ?? 0) + el.offsetLeft - w / 2, y0 = (parent?.top ?? 0) + el.offsetTop;
      const icones = [...document.querySelectorAll<HTMLElement>('.quick button')]
        .filter((b) => !b.closest('.quick-reste:not(.ouverte)')).map((b) => b.getBoundingClientRect()).filter((r) => r.width > 0);
      let dx = 0, dy = 0;
      for (let y = y0; y <= window.innerHeight - h - 120; y += 8) {
        // Les bandes prises par les icônes à cette hauteur, puis les trous assez larges entre elles.
        const prises = icones.filter((r) => r.bottom > y - 8 && r.top < y + h + 8).map((r) => [r.left - 8, r.right + 8]).sort((a, b) => a[0] - b[0]);
        let debut = 8, mieux: number | null = null;
        for (const [g, d] of [...prises, [window.innerWidth - 8, Infinity]]) {
          if (g - debut >= w) {
            const x = Math.max(debut, Math.min(x0, g - w));
            if (mieux == null || Math.abs(x - x0) < Math.abs(mieux - x0)) mieux = x;
          }
          debut = Math.max(debut, d);
        }
        if (mieux != null) { dx = mieux - x0; dy = y - y0; break; }
      }
      el.style.translate = `${Math.round(dx)}px ${Math.round(dy)}px`;
    };
    let apres: ReturnType<typeof setTimeout> | undefined;
    // Tout de suite, puis une fois les animations de la colonne finies (mots qui s'ouvrent, sous-menu qui sort).
    const revoir = () => { requestAnimationFrame(placer); clearTimeout(apres); apres = setTimeout(placer, 450); };
    revoir();
    const colonne = document.querySelector('.quick');
    const obs = new MutationObserver(revoir);
    if (colonne) obs.observe(colonne, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', revoir);
    return () => { obs.disconnect(); window.removeEventListener('resize', revoir); clearTimeout(apres); };
  }, []);
  return <div ref={ref} className={className}>{children}</div>;
}
