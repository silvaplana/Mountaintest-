import type { GeoJSONSource, LngLat, Map as MlMap } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { TrashIcon } from './icones';
import type { Trail } from './trails/osmTrails';
import type { SavedTrace } from './trails/savedTraces';
import { squareBbox, squaresInBbox } from './tiles/coverage';
import { formatBytes } from './Usage';
import { GaugeIcon } from './offline/PhoneSpacePanel';

/** Calque « Hors ligne » allumé : le rectangle prend aussi les tuiles (carrés) et toutes mes traces (Seb, 26/11). */
export interface OfflineSel {
  saved: SavedTrace[];
  owned: Set<string>;
  squaresBytes: (sq: string[]) => Promise<number>;
  /** Poids moyen d'une tuile gardée, pour estimer celles à télécharger. */
  avg: number;
  onDeleteTraces: (ids: number[]) => () => void;
  onDeleteSquares: (sq: string[]) => () => void;
  onDownload: (sq: string[]) => void;
  /** Ouvre « Stockage téléphone » en haut. */
  onPlace: () => void;
}

const boxPoly = ([w, s, e, n]: number[]) => [[[w, n], [e, n], [e, s], [w, s], [w, n]]];

type Pt = { x: number; y: number };

/** Les 8 flèches de la zone (coins, milieux des côtés) et la croix du milieu : direction en x et en y. */
const POIGNEES: [number, number][] = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [0, 0]];
const MIN_ZONE = 60;

const ArrowIcon = ({ angle }: { angle: number }) => (
  <svg viewBox="0 0 24 24" width="26" height="26" style={{ transform: `rotate(${angle}deg)` }} aria-hidden="true">
    <path d="M4 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const MoveIcon = () => (
  <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
    <path d="M12 3v18M3 12h18M12 3 9 6M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
/** Ce que le rectangle attrape : des traces entières et des épingles (trace, numéro). */
export interface Prise { traces: number[]; pins: { id: number; i: number }[] }

/**
 * ⬚ Rectangle de sélection (Seb, 25/11) : un appui long sur la carte ouvre un rectangle qu'on étire du doigt ;
 * mes traces et les épingles dedans sont prises, puis la poubelle les efface (« ↶ Annuler » pendant quelques secondes).
 * Une trace est prise dès qu'un de ses points est dans le rectangle.
 */
/** Petit trait de trace, de la couleur des traces du calque Hors ligne. */
const TraceLineIcon = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" className="sel-trace-ico" aria-hidden="true">
    <path d="M3 18c3-1 4-8 8-8s4 6 10-4" />
  </svg>
);

export function SelectBox({ map, depart, trails, onFin, onEffacer, offline }: {
  map: MlMap; depart: Pt; trails: Trail[]; onFin: () => void; offline?: OfflineSel;
  /** Efface la prise ; rend de quoi annuler. */
  onEffacer: (p: Prise) => () => void;
}) {
  // Calque Hors ligne (Seb, 30/11) : plus d'étirement du doigt, la zone apparaît déjà posée autour du doigt,
  // avec 8 flèches pour l'agrandir (coins en diagonale, milieux d'un côté) et une croix au milieu pour la déplacer.
  const zoneDepart = (): [Pt, Pt] => {
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    // Petite au départ (Seb, 30/11, maquette 14), centrée sur le doigt : il reste de la place pour bouger la carte.
    const cw = Math.min(150, w - 80) / 2, ch = Math.min(110, h - 80) / 2;
    const cx = Math.max(cw + 30, Math.min(w - cw - 90, depart.x)) /* hors de la colonne d'icônes */, cy = Math.max(ch + 240, Math.min(h - ch - 30, depart.y)); // sous l'encart du haut
    return [{ x: cx - cw, y: cy - ch }, { x: cx + cw, y: cy + ch }];
  };
  const [a, setA] = useState<Pt>(() => offline ? zoneDepart()[0] : depart);
  const [b, setB] = useState<Pt>(() => offline ? zoneDepart()[1] : depart);
  const [tire, setTire] = useState(!offline);
  // La zone est accrochée à la carte (Seb, 30/11) : hors des flèches, on déplace et on zoome la carte, la zone suit.
  const geo = useRef<[LngLat, LngLat] | null>(null);
  const poser = (l: Pt, r: Pt) => { setA(l); setB(r); geo.current = [map.unproject([l.x, l.y]), map.unproject([r.x, r.y])]; };
  useEffect(() => {
    if (!offline) return;
    if (!geo.current) poser(a, b);
    const suivre = () => {
      const g = geo.current;
      if (!g) return;
      const p = map.project(g[0]), q = map.project(g[1]);
      setA({ x: p.x, y: p.y }); setB({ x: q.x, y: q.y });
    };
    map.on('move', suivre);
    return () => { map.off('move', suivre); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);
  const prisePoignee = useRef<{ dx: number; dy: number; x: number; y: number; r: [number, number, number, number] } | null>(null);
  const [annuler, setAnnuler] = useState<(() => void) | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const local = (e: { clientX: number; clientY: number }): Pt => {
    const r = map.getContainer().getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  // Le doigt de l'appui long est encore posé (sur la carte) : on suit ses déplacements sur toute la page.
  useEffect(() => {
    if (!tire) return;
    map.dragPan.disable();
    const move = (e: PointerEvent) => setB(local(e));
    const up = () => setTire(false);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      map.dragPan.enable();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tire, map]);

  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  const dedans = (lon: number, lat: number) => {
    const p = map.project([lon, lat]);
    return p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
  };
  /** Un morceau de la trace passe-t-il dans le rectangle ? (pas seulement un de ses points : le sélectionneur est petit) */
  const coupe = (line: [number, number][]) => {
    const pts = line.map(([lon, lat]) => map.project([lon, lat]));
    return pts.some((a, i) => {
      const b = pts[i + 1] ?? a;
      // Liang-Barsky : le segment a→b coupe-t-il [x0, x1] × [y0, y1] ?
      let t0 = 0, t1 = 1;
      const dx = b.x - a.x, dy = b.y - a.y;
      for (const [p, q] of [[-dx, a.x - x0], [dx, x1 - a.x], [-dy, a.y - y0], [dy, y1 - a.y]]) {
        if (p === 0) { if (q < 0) return false; continue; }
        const r = q / p;
        if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
        if (t0 > t1) return false;
      }
      return true;
    });
  };
  const prise: Prise = { traces: [], pins: [] };
  if (x1 - x0 > 8 && y1 - y0 > 8) for (const t of trails) {
    if (t.segments.some((s) => s.some((p) => dedans(p.lon, p.lat)))) prise.traces.push(t.id);
    else (t.pins ?? []).forEach((p, i) => { if (dedans(p.lon, p.lat)) prise.pins.push({ id: t.id, i }); });
  }
  const rien = !prise.traces.length && !prise.pins.length;

  // Calque « Hors ligne » : tuiles touchées (cadre toujours rectangulaire) et traces gardées touchées.
  const assez = x1 - x0 > 8 && y1 - y0 > 8;
  const sel = (() => {
    if (!offline || !assez) return null;
    const nw = map.unproject([x0, y0]), se = map.unproject([x1, y1]);
    const { squares, frame } = squaresInBbox([nw.lng, se.lat, se.lng, nw.lat]);
    return {
      frame, own: squares.filter((p) => offline.owned.has(p)), miss: squares.filter((p) => !offline.owned.has(p)),
      traces: offline.saved.filter((t) => coupe(t.line)).map((t) => t.id),
    };
  })();
  const [effaceCadre, setEffaceCadre] = useState(false);
  const selKey = sel ? `${sel.own.join()}|${sel.miss.join()}` : '';
  const [ownBytes, setOwnBytes] = useState(0);
  useEffect(() => {
    if (!offline || !sel || effaceCadre) return;
    void offline.squaresBytes(sel.own).then(setOwnBytes);
    const src = map.getSource('offlineSel') as GeoJSONSource | undefined;
    src?.setData({ type: 'FeatureCollection', features: [
      ...sel.own.map((p) => ({ type: 'Feature' as const, properties: { k: 'own' }, geometry: { type: 'Polygon' as const, coordinates: boxPoly(squareBbox(p)) } })),
      ...sel.miss.map((p) => ({ type: 'Feature' as const, properties: { k: 'miss' }, geometry: { type: 'Polygon' as const, coordinates: boxPoly(squareBbox(p)) } })),
      { type: 'Feature', properties: { k: 'frame' }, geometry: { type: 'LineString', coordinates: sel.frame } },
    ] });
  }, [selKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Cadre des tuiles effacé à la fermeture, et dès qu'on a supprimé (pendant « Annuler », il ne veut plus rien dire).
  useEffect(() => {
    const vide = () => { (map.getSource('offlineSel') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: [] }); };
    if (effaceCadre) vide();
    return vide;
  }, [map, effaceCadre]);

  // Les traces prises en surbrillance jaune, pendant qu'on étire.
  useEffect(() => {
    if (!map.getLayer('trails')) return;
    const ids = prise.traces;
    map.setPaintProperty('trails', 'line-width', ids.length ? ['case', ['in', ['get', 'id'], ['literal', ids]], 8, 4] : 4);
    return () => { if (map.getLayer('trails')) map.setPaintProperty('trails', 'line-width', 4); };
  }, [map, prise.traces.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const fin = useRef(onFin);
  fin.current = onFin;
  useEffect(() => {
    if (!annuler) return;
    const t = setTimeout(() => fin.current(), 6000);
    return () => clearTimeout(t);
  }, [annuler]);

  if (annuler) return (
    <div className="sel-barre sel-haut">
      <span>Effacé</span>
      <button className="primary" onClick={() => { annuler(); onFin(); }}>↶ Annuler</button>
    </div>
  );

  return (
    <>
      <div ref={box} className={offline ? 'sel-voile sel-voile-libre' : 'sel-voile'}
        onPointerDown={(e) => { if (offline) return; e.currentTarget.setPointerCapture(e.pointerId); const p = local(e); setA(p); setB(p); }}
        onPointerMove={(e) => { if (!offline && (e.buttons || e.pointerType === 'touch')) setB(local(e)); }}>
        <div className={`sel-rect${offline ? ' sel-zone' : ''}`} style={{ left: x0, top: y0, width: x1 - x0, height: y1 - y0 }} />
      </div>
      {offline && POIGNEES.map(([dx, dy]) => (
        <div key={`${dx}${dy}`} className={`sel-fleche${dx === 0 && dy === 0 ? ' sel-milieu' : ''}`}
          style={{ left: x0 + (x1 - x0) * (dx + 1) / 2, top: y0 + (y1 - y0) * (dy + 1) / 2 }}
          aria-label={dx === 0 && dy === 0 ? 'Déplacer la zone' : 'Agrandir la zone'}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            const p = local(e);
            prisePoignee.current = { dx, dy, x: p.x, y: p.y, r: [x0, y0, x1, y1] };
          }}
          onPointerMove={(e) => {
            const g = prisePoignee.current;
            if (!g) return;
            const p = local(e), mx = p.x - g.x, my = p.y - g.y;
            let [l, t, r, bo] = g.r;
            if (g.dx === 0 && g.dy === 0) { l += mx; r += mx; t += my; bo += my; }
            else {
              if (g.dx < 0) l = Math.min(l + mx, r - MIN_ZONE); else if (g.dx > 0) r = Math.max(r + mx, l + MIN_ZONE);
              if (g.dy < 0) t = Math.min(t + my, bo - MIN_ZONE); else if (g.dy > 0) bo = Math.max(bo + my, t + MIN_ZONE);
            }
            // La zone et ses flèches restent dans l'écran.
            const { clientWidth: w, clientHeight: h } = map.getContainer();
            if (g.dx === 0 && g.dy === 0) {
              const sx = Math.max(24 - l, Math.min(0, w - 24 - r)), sy = Math.max(24 - t, Math.min(0, h - 24 - bo));
              l += sx; r += sx; t += sy; bo += sy;
            } else { l = Math.max(24, l); t = Math.max(24, t); r = Math.min(w - 24, r); bo = Math.min(h - 24, bo); }
            poser({ x: l, y: t }, { x: r, y: bo });
          }}
          onPointerUp={() => { prisePoignee.current = null; }} onPointerCancel={() => { prisePoignee.current = null; }}>
          {dx === 0 && dy === 0 ? <MoveIcon /> : <ArrowIcon angle={Math.atan2(dy, dx) * 180 / Math.PI} />}
        </div>
      ))}
      {/* Calque Hors ligne : petit encart en haut de l'écran, pour ne pas gêner le panneau du bas (Seb, 26/11). */}
      {offline ? (
        <div className="sel-panneau sel-haut">
          <div className="travel-head"><b>{sel ? `${sel.own.length + sel.miss.length} tuile${sel.own.length + sel.miss.length > 1 ? 's' : ''}` : 'Tuiles'}</b>
            <span className="head-btns"><button onClick={offline.onPlace} aria-label="Stockage téléphone" title="Stockage téléphone"><GaugeIcon size={24} /></button>
              <button onClick={onFin} aria-label="Fermer la zone">✕</button></span></div>
          {/* Deux boutons de même taille (maquette 11, Seb 30/11) : ajouter tout ce qui manque, ou supprimer tout ce qui est là. */}
          {sel && <div className="sel-deux">
            <button className="primary" disabled={!sel.miss.length} onClick={() => { offline.onDownload(sel.miss); onFin(); }}>
              {sel.miss.length ? `Ajouter ${sel.miss.length} tuile${sel.miss.length > 1 ? 's' : ''}` : 'Tout est déjà là'}
              {sel.miss.length > 0 && <small>≈ {formatBytes(sel.miss.length * offline.avg)}</small>}</button>
            <button className="sel-supprimer" disabled={!sel.own.length} aria-label="Supprimer ces tuiles"
              onClick={() => { setEffaceCadre(true); setAnnuler(() => offline.onDeleteSquares(sel.own)); }}>
              <TrashIcon size={22} />{sel.own.length ? `Supprimer ${sel.own.length} tuile${sel.own.length > 1 ? 's' : ''}` : 'Aucune à supprimer'}
              {sel.own.length > 0 && <small>libère {formatBytes(ownBytes)}</small>}</button>
          </div>}
          {/* Mes traces touchées par le rectangle, à poubelliser aussi (Seb, 03/12, maquette 17). */}
          {sel && sel.traces.length > 0 && <div className="sel-traces">
            <TraceLineIcon /><span><b>{sel.traces.length} trace{sel.traces.length > 1 ? 's' : ''}</b> de Mes traces</span>
            <button className="sel-effacer" aria-label="Supprimer ces traces"
              onClick={() => setAnnuler(() => offline.onDeleteTraces(sel.traces))}><TrashIcon size={24} /></button>
          </div>}
        </div>
      ) : <div className="sel-barre sel-haut">{/* Tout en haut, loin des traces (Seb, 6/12). */}
        <span>{rien ? 'Étire le rectangle sur des traces ou des 📍'
          : [prise.traces.length && `${prise.traces.length} trace${prise.traces.length > 1 ? 's' : ''}`,
            prise.pins.length && `${prise.pins.length} 📍`].filter(Boolean).join(' · ')}</span>
        <button className="sel-effacer" disabled={rien} aria-label="Effacer la sélection"
          onClick={() => { const u = onEffacer(prise); setAnnuler(() => u); }}><TrashIcon size={28} /></button>
        <button onClick={onFin} aria-label="Fermer la sélection">✕</button>
      </div>}
    </>
  );
}
