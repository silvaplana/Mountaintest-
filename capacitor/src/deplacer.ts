import { useEffect, useRef, useState, type PointerEvent } from 'react';

/**
 * Légende qu'on déplace en la glissant du doigt n'importe où dessus (Seb, 5/12), sauf sur ses boutons et ses champs.
 * Le décalage vaut tant qu'elle est ouverte ; il repart de zéro quand `cle` change (autre légende dans la même bulle).
 * Une bulle assez longue pour défiler se déplace par son titre (`> b`), le reste du doigt la fait défiler.
 */
export function useDeplacer(cle?: unknown) {
  const [d, setD] = useState({ x: 0, y: 0 });
  const g = useRef<{ x0: number; y0: number; dx: number; dy: number; bouge: boolean; r: DOMRect } | null>(null);
  useEffect(() => { setD({ x: 0, y: 0 }); }, [cle]);
  return {
    style: d.x || d.y ? { translate: `${d.x}px ${d.y}px` } : undefined,
    props: {
      // Sans rien à faire défiler, tout le doigt sert à déplacer (sinon le navigateur garde le geste pour lui).
      ref: (el: HTMLElement | null) => { if (el) el.style.touchAction = el.scrollHeight > el.clientHeight + 1 ? '' : 'none'; },
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        const t = e.target as HTMLElement, el = e.currentTarget;
        if (t.closest('button, input, select, textarea, label, a')) return;
        if (el.scrollHeight > el.clientHeight + 1 && !t.closest(':scope > b')) return;
        g.current = { x0: e.clientX, y0: e.clientY, dx: d.x, dy: d.y, bouge: false, r: el.getBoundingClientRect() };
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        const p = g.current;
        if (!p) return;
        if (!p.bouge && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 6) return;
        p.bouge = true;
        // Toujours entière à l'écran.
        const mx = Math.max(4 - p.r.left, Math.min(e.clientX - p.x0, window.innerWidth - 4 - p.r.right));
        const my = Math.max(4 - p.r.top, Math.min(e.clientY - p.y0, window.innerHeight - 4 - p.r.bottom));
        setD({ x: p.dx + mx, y: p.dy + my });
      },
      onPointerUp: () => { g.current = null; },
      onPointerCancel: () => { g.current = null; },
    },
  };
}
