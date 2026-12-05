import { useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { SLOPE_LEGEND } from './iconHelp';

/**
 * Légende des pentes, à l'écran tant que le calque Pentes est allumé (Seb, 5/12) : petite pastille aux 4 plages,
 * croix en haut à droite pour la masquer (elle revient au prochain allumage de Pentes), et on la glisse du doigt
 * pour la poser n'importe où (place gardée). Par défaut : milieu du bord opposé à la colonne d'icônes (CSS).
 */
const CLE = 'pentes:legende';

type Pos = { x: number; y: number };

/** Garde la pastille entière dans l'écran. */
export function dansEcran(p: Pos, w: number, h: number, ecranW: number, ecranH: number): Pos {
  return { x: Math.max(4, Math.min(p.x, ecranW - w - 4)), y: Math.max(4, Math.min(p.y, ecranH - h - 4)) };
}

function lirePos(cle: string): Pos | null {
  try {
    const v = JSON.parse(localStorage.getItem(cle) || 'null');
    return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: v.x, y: v.y } : null;
  } catch { return null; }
}

/** Pastille qu'on glisse du doigt (place gardée sous `cle`) : à étaler sur l'élément. */
export function useGlisser(cle: string) {
  const [pos, setPos] = useState<Pos | null>(() => lirePos(cle));
  const el = useRef<HTMLDivElement>(null);
  const glisse = useRef<{ dx: number; dy: number; x0: number; y0: number; bouge: boolean; fin?: Pos } | null>(null);

  const placer = (x: number, y: number): Pos => {
    const r = el.current!.getBoundingClientRect();
    return dansEcran({ x, y }, r.width, r.height, window.innerWidth, window.innerHeight);
  };

  // La place gardée peut sortir de l'écran (téléphone tourné, autre taille) : on la ramène dedans à l'affichage.
  const style = pos && el.current ? placer(pos.x, pos.y) : pos;

  return {
    placee: !!pos,
    props: {
      ref: el,
      style: style ? { left: style.x, top: style.y } : undefined,
      onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
        if ((e.target as HTMLElement).closest('button')) return;
        const r = e.currentTarget.getBoundingClientRect();
        glisse.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, bouge: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
        const g = glisse.current;
        if (!g) return;
        if (!g.bouge && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 6) return;
        g.bouge = true;
        g.fin = placer(e.clientX - g.dx, e.clientY - g.dy);
        setPos(g.fin);
      },
      onPointerUp: () => {
        const fin = glisse.current?.fin;
        if (fin) { try { localStorage.setItem(cle, JSON.stringify(fin)); } catch { /* ignoré */ } }
        glisse.current = null;
      },
      onPointerCancel: () => { glisse.current = null; },
      onContextMenu: (e: MouseEvent) => e.preventDefault(),
    },
  };
}

export function SlopeLegend({ onClose }: { onClose: () => void }) {
  const g = useGlisser(CLE);
  return (
    <div className={`pentes-legende${g.placee ? ' placee' : ''}`} role="group" aria-label="Légende des pentes (glisser pour la déplacer)" {...g.props}>
      <ul>
        {SLOPE_LEGEND.map((l) => <li key={l.court}><i style={{ background: l.color }} />{l.court}</li>)}
      </ul>
      <CroixPastille label="Masquer la légende des pentes" onClose={onClose} />
    </div>
  );
}

/** Croix en haut à droite d'une pastille : 22 px à l'œil, 40 px sous le doigt. */
export function CroixPastille({ label, onClose }: { label: string; onClose: () => void }) {
  return (
    <button className="pentes-legende-x" aria-label={label} onClick={onClose}>
      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );
}
