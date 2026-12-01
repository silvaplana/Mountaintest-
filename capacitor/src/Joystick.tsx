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
 * Triangle qui s'ouvre du centre vers la zone choisie (Seb, 1/12), comme un faisceau : pointe sous la boule, il
 * s'allonge et s'élargit à mesure que la boule est poussée (o de 0 à 1). Points SVG du carré 80 × 80, dans le rond.
 */
export function triangleDe(z: Zone, o: number): string {
  const k = Math.min(1, Math.max(0, o)), l = 18 + 12 * k, w = l * (0.25 + 0.45 * k);
  const [ux, uy] = z === 'haut' ? [0, -1] : z === 'bas' ? [0, 1] : z === 'gauche' ? [-1, 0] : [1, 0];
  const pt = (a: number, b: number) => `${(40 + a).toFixed(1)},${(40 + b).toFixed(1)}`;
  return `40,40 ${pt(ux * l - uy * w, uy * l + ux * w)} ${pt(ux * l + uy * w, uy * l - ux * w)}`;
}

/** Un « tac » très léger quand une direction est choisie (Seb, 1/12). */
const tac = () => { try { navigator.vibrate?.(10); } catch { /* ignoré */ } };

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
    if (z && z !== allumee) tac();
    setGlisse(false);
    setAllumee(z);
    if (z) setBoule(z === 'haut' ? [0, -R] : z === 'bas' ? [0, R] : [z === 'gauche' ? -R : R, 0]);
    window.setTimeout(() => { setBoule([0, 0]); setAllumee(null); }, 180);
  };
  // La flèche choisie passe en gras (Seb, 1/12).
  const w = (z: Zone) => (allumee === z ? 4 : 2.4);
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
        const z = zoneDe(dx, dy, 10);
        if (z && z !== allumee) tac();
        setAllumee(z);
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
        {allumee && <polygon className="joy-triangle" points={triangleDe(allumee, Math.hypot(boule[0], boule[1]) / R)} />}
        <path d="M35 15 l10 10 m0 -10 l-10 10" stroke="currentColor" strokeWidth={w('haut')} strokeLinecap="round" fill="none" />
        <path d="M18 33 l-7 7 l7 7" stroke="currentColor" strokeWidth={w('gauche')} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M62 33 l7 7 l-7 7" stroke="currentColor" strokeWidth={w('droite')} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <g className={`joy-boule${glisse ? ' glisse' : ''}`} style={{ transform: `translate(${boule[0]}px, ${boule[1]}px)` }}>
          <circle cx="40" cy="40" r="10" />
        </g>
      </svg>
      <span className={`joy-bas${allumee === 'bas' ? ' gras' : ''}`}>{bas}</span>
    </button>
  );
}
