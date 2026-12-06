import { useEffect, useRef, useState, type PointerEvent } from 'react';

/**
 * Légende ou panneau sombre (météo, ombres) qu'on déplace en la glissant du doigt n'importe où dessus (Seb, 5/12),
 * boutons compris (un simple toucher reste un toucher), sauf sur ses champs.
 * Le décalage vaut tant qu'elle est ouverte ; il repart de zéro quand `cle` change (autre légende dans la même bulle).
 * Une bulle assez longue pour défiler se déplace par son titre (`> b`), le reste du doigt la fait défiler.
 */
/** Bulle qui défile vraiment (pas un panneau dont un bout dépasse, comme l'heure sous le curseur des ombres). */
const defile = (el: HTMLElement) => el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY);

export function useDeplacer(cle?: unknown) {
  const [d, setD] = useState({ x: 0, y: 0 });
  const g = useRef<{ x0: number; y0: number; dx: number; dy: number; bouge: boolean; r: DOMRect } | null>(null);
  useEffect(() => { setD({ x: 0, y: 0 }); }, [cle]);
  return {
    style: d.x || d.y ? { translate: `${d.x}px ${d.y}px` } : undefined,
    props: {
      // Sans rien à faire défiler, tout le doigt sert à déplacer (sinon le navigateur garde le geste pour lui).
      ref: (el: HTMLElement | null) => { if (el) el.style.touchAction = defile(el) ? '' : 'none'; },
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        const t = e.target as HTMLElement, el = e.currentTarget;
        // Un panneau déplaçable dans un autre (« Carte simple » dans la météo) : seul le plus proche bouge.
        const n = e.nativeEvent as globalThis.PointerEvent & { deplace?: boolean };
        if (n.deplace) return;
        n.deplace = true;
        // Les champs (curseur, cases à remplir) gardent le doigt. Un bouton aussi, sauf si le doigt glisse :
        // un panneau couvert de boutons (ombres, météo) se prend alors par n'importe quel bouton (Seb, 6/12).
        if (t.closest('input, select, textarea')) return;
        if (defile(el) && !t.closest(':scope > b')) return;
        g.current = { x0: e.clientX, y0: e.clientY, dx: d.x, dy: d.y, bouge: false, r: el.getBoundingClientRect() };
        if (!t.closest('button, label, a')) el.setPointerCapture(e.pointerId);
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        const p = g.current;
        if (!p) return;
        if (!p.bouge && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 6) return;
        if (!p.bouge && !e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
        p.bouge = true;
        // Toujours entière à l'écran.
        const mx = Math.max(4 - p.r.left, Math.min(e.clientX - p.x0, window.innerWidth - 4 - p.r.right));
        const my = Math.max(4 - p.r.top, Math.min(e.clientY - p.y0, window.innerHeight - 4 - p.r.bottom));
        setD({ x: p.dx + mx, y: p.dy + my });
      },
      onPointerUp: () => {
        // Après un glissé, le bouton de départ ne doit pas croire qu'on l'a touché.
        if (g.current?.bouge) {
          const avale = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); };
          window.addEventListener('click', avale, { capture: true, once: true });
          setTimeout(() => window.removeEventListener('click', avale, { capture: true }), 0);
        }
        g.current = null;
      },
      onPointerCancel: () => { g.current = null; },
    },
  };
}
