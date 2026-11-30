import { useRef, useState, type ReactNode } from 'react';

export type Zone = 'haut' | 'bas' | 'gauche' | 'droite';

/** Zone d'un écart au centre : quart du haut, du bas, de gauche ou de droite ; trop près du centre, aucune. */
export function zoneDe(dx: number, dy: number, morte = 6): Zone | null {
  if (Math.hypot(dx, dy) < morte) return null;
  if (dy < -Math.abs(dx)) return 'haut';
  if (dy > Math.abs(dx)) return 'bas';
  return dx < 0 ? 'gauche' : 'droite';
}

const R = 18; // course de la boule

/**
 * 🎮 Joystick à la place de ✕ et de la flèche (Seb, 30/11, maquette captures/joystick/v2/) : quatre zones, haut (la
 * croix), bas (sur la carte Buddies, dans Buddies Messages : maquettes captures/joystick/bas-buddies/ et buddies/),
 * gauche et droite. Appui simple sur une zone, ou appui long puis glisser : la boule suit le doigt et on lâche
 * dans une direction. Appui long sans bouger : l'aide. La boule revient au centre en animation.
 */
export function Joystick({ onZone, onAide, help, onFermerAide, bas, nomBas }: {
  onZone: (z: Zone) => void; onAide: () => void; help: boolean; onFermerAide: () => void; bas: ReactNode; nomBas: string;
}) {
  const [boule, setBoule] = useState<[number, number]>([0, 0]);
  const [allumee, setAllumee] = useState<Zone | null>(null);
  const [glisse, setGlisse] = useState(false);
  const p = useRef({ x: 0, y: 0, cx: 0, cy: 0, long: false, bouge: false, t: 0 });
  const relacher = (z: Zone | null) => {
    setGlisse(false);
    setAllumee(z);
    if (z) setBoule(z === 'haut' ? [0, -R] : z === 'bas' ? [0, R] : [z === 'gauche' ? -R : R, 0]);
    window.setTimeout(() => { setBoule([0, 0]); setAllumee(null); }, 180);
  };
  const c = (z: Zone) => (allumee === z ? '#2e7d4f' : 'currentColor');
  const f = (z: Zone) => (allumee === z ? '#2e7d4f33' : 'none');
  return (
    <button className="joystick" aria-label={`Joystick : à gauche plus d'icônes, à droite moins, en haut la croix, en bas ${nomBas}`}
      data-help={`Gauche : plus\nDroite : moins\nHaut : la croix\nBas : ${nomBas}`}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        p.current = { x: e.clientX, y: e.clientY, cx: r.left + r.width / 2, cy: r.top + r.height / 2, long: false, bouge: false,
          t: window.setTimeout(() => { p.current.long = true; }, 550) };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const q = p.current;
        if (!q.t && !q.long) return; // pas d'appui en cours
        const dx = e.clientX - q.x, dy = e.clientY - q.y, d = Math.hypot(dx, dy);
        if (!q.bouge && d < 10) return;
        q.bouge = true;
        const k = Math.min(1, R / d);
        setGlisse(true);
        setBoule([dx * k, dy * k]);
        setAllumee(zoneDe(dx, dy, 10));
      }}
      onPointerUp={(e) => {
        const q = p.current;
        clearTimeout(q.t);
        q.t = 0;
        if (help) { q.long = false; onFermerAide(); relacher(null); return; }
        if (q.bouge) { const z = zoneDe(e.clientX - q.x, e.clientY - q.y, 10); relacher(z); if (z) onZone(z); }
        else if (q.long) { relacher(null); onAide(); }
        else { const z = zoneDe(e.clientX - q.cx, e.clientY - q.cy); relacher(z); if (z) onZone(z); }
        q.long = false;
      }}
      onPointerCancel={() => { clearTimeout(p.current.t); p.current.t = 0; p.current.long = false; relacher(null); }}>
      <svg width="80" height="80" viewBox="0 0 80 80" aria-hidden="true">
        <circle cx="40" cy="40" r="38" className="joy-fond" />
        <path d="M40 40 L13.1 13.1 A38 38 0 0 1 66.9 13.1 Z" fill={f('haut')} />
        <path d="M40 40 L66.9 66.9 A38 38 0 0 1 13.1 66.9 Z" fill={f('bas')} />
        <path d="M40 40 L13.1 66.9 A38 38 0 0 1 13.1 13.1 Z" fill={f('gauche')} />
        <path d="M40 40 L66.9 13.1 A38 38 0 0 1 66.9 66.9 Z" fill={f('droite')} />
        <path d="M13.1 13.1 L66.9 66.9 M66.9 13.1 L13.1 66.9" className="joy-traits" />
        <path d="M34 14 l12 12 m0 -12 l-12 12" stroke={allumee === 'haut' ? '#d2473f' : 'currentColor'} strokeWidth="2.8" strokeLinecap="round" fill="none" />
        <path d="M15 40 h-6 m0 0 l5 -5 m-5 5 l5 5" stroke={c('gauche')} strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M65 40 h6 m0 0 l-5 -5 m5 5 l-5 5" stroke={c('droite')} strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <g className={`joy-boule${glisse ? ' glisse' : ''}`} style={{ transform: `translate(${boule[0]}px, ${boule[1]}px)` }}>
          <circle cx="40" cy="40" r="14" />
          <circle cx="36" cy="36" r="4" className="joy-reflet" />
        </g>
      </svg>
      <span className="joy-bas">{bas}</span>
    </button>
  );
}
