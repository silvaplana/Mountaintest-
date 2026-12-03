import { useEffect, useMemo, useRef, useState } from 'react';
import type { LonLat } from './trails/osmTrails';
import { buildProfile, formatSlope, kmTick, pointAt, profileZoom, PROFILE_EXAG, slopeAt, SLOPE_WINDOW_M, windowRange } from './trails/profile';
import { GR_COLOR, isWide, sharePct, WAY_COLOR, WAY_TYPES, wayTotals, type WayRun } from './trails/wayTypes';

const km = (m: number) => `${(m / 1000).toFixed(1).replace('.', ',')} km`;

/** Pentes de repère dessinées en haut à droite, à la même échelle que le profil. */
const GAUGE = [5, 10, 20];

/** Boutons d'échelle : largeur montrée en km ; « Tout » = toute la trace. */
type Zoom = 'tout' | 2 | 5;
const ZOOM_KEY = 'profilZoom';
const savedZoom = (): Zoom => { try { const v = localStorage.getItem(ZOOM_KEY); return v === '2' ? 2 : v === '5' ? 5 : 'tout'; } catch { return 'tout'; } };

/**
 * Profil en coupe : altitude en fonction de la distance parcourue.
 * Angle constant (profileZoom) : une même pente a toujours le même angle, quelle que soit la trace et
 * le zoom. Boutons « 2 km · 5 km · Tout » (choix gardé) et pincement à deux doigts, comme un graphique
 * boursier ; « Tout » montre la trace entière d'un coup (Seb, 3/12). Zoomé, la trace défile de côté en
 * glissant le doigt, et un aperçu de toute la trace montre (cadre bleu) la portion visible : toucher
 * ou glisser l'aperçu s'y déplace. Toucher le profil place un curseur : distance, altitude et pente à
 * cet endroit, et le point sur la carte (quand tout tient à l'écran, glisser déplace le curseur).
 * 🚵 runs : type de chemin par portion (mode VTT), en bande sous le profil, avec sa légende.
 */
export function Profile({ segments, cursor, onCursor, pctFirst = false, runs }: {
  segments: (LonLat & { ele: number | null })[][];
  cursor: number | null;
  onCursor: (d: number | null) => void;
  /** 🚵 Pente d'abord en %. */
  pctFirst?: boolean;
  runs?: WayRun[] | null;
}) {
  const prof = useMemo(() => buildProfile(segments), [segments]);
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(320);
  const [offset, setOffset] = useState(0);
  const [zoom, setZoomState] = useState<Zoom | null>(savedZoom);
  /** px par mètre choisi au pincement (zoom = null). */
  const [pinchS, setPinchS] = useState<number | null>(null);
  const drag = useRef<{ x: number; off: number; moved: boolean } | null>(null);
  const pointers = useRef(new Map<number, number>());
  const pinch = useRef<{ dist: number; s0: number; atM: number; atPx: number } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(200, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const ok = prof.d.length >= 2 && prof.total > 0;
  const d = ok ? prof.d[prof.d.length - 1] : 1;
  const L = 34, R = 6, T = 6, B = 16;
  const band = runs?.length ? 8 : 0;
  const plotW = W - L - R;
  const wantS = zoom === 'tout' ? null : zoom ? plotW / (zoom * 1000) : pinchS;
  const sc = useMemo(() => ok ? profileZoom(prof, plotW, wantS) : null, [prof, plotW, wantS, ok]);
  const s0 = sc?.s ?? 1;
  const maxOff = sc ? Math.max(0, sc.contentW - plotW) : 0;
  const off = Math.min(offset, maxOff);
  // Curseur placé depuis la carte : on fait défiler pour le montrer.
  useEffect(() => {
    if (cursor == null || maxOff <= 0) return;
    const px = cursor * s0;
    if (px < off + 20 || px > off + plotW - 20) setOffset(Math.max(0, Math.min(maxOff, px - plotW / 2)));
  }, [cursor, s0]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ok || !sc) return null;

  const setZoom = (z: Zoom) => {
    // Garde au milieu de l'écran le même endroit de la trace.
    const mid = (off + plotW / 2) / sc.s;
    const n = profileZoom(prof, plotW, z === 'tout' ? null : plotW / (z * 1000));
    setOffset(Math.max(0, mid * n.s - plotW / 2));
    setZoomState(z); setPinchS(null);
    try { localStorage.setItem(ZOOM_KEY, String(z)); } catch { /* sans stockage */ }
  };
  // Vertical : la portion visible est centrée dans la boîte (décalage seulement, l'échelle ne bouge pas).
  const from = off / sc.s, to = (off + plotW) / sc.s;
  const wr = windowRange(prof, from, to);
  const zMax = (wr.min + wr.max) / 2 + sc.plotH / 2 / sc.vPxPerM;
  const G = 22; // rangée des pentes de repère, sous les km
  const H = T + sc.plotH + band + B + G;
  const x = (v: number) => L + v * sc.s - off;
  const y = (z: number) => T + (zMax - z) * sc.vPxPerM;

  const line = prof.d.map((a, i) => `${i ? 'L' : 'M'}${x(a).toFixed(1)},${y(prof.z[i]).toFixed(1)}`).join('');
  const base = T + sc.plotH;
  const area = `${line}L${x(d).toFixed(1)},${base}L${x(0).toFixed(1)},${base}Z`;
  const tick = kmTick(sc.s);
  const ticks: number[] = [];
  for (let k = tick; k < d / 1000; k += tick) ticks.push(+k.toFixed(1));
  // Les runs sont mesurés sur la ligne de la trace : ramenés à la longueur du profil.
  const runScale = runs?.length ? d / (runs[runs.length - 1].to || d) : 1;
  const yTop = Math.max(T + 8, y(wr.max) + 4), yBot = Math.min(base, y(wr.min) + 4);

  const atX = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    return Math.max(0, Math.min(d, (clientX - r.left - L + off) / sc.s));
  };
  const c = cursor != null ? pointAt(prof, cursor) : null;
  const s = cursor != null ? slopeAt(prof, cursor) : null;
  // Boutons utiles seulement s'ils changent quelque chose (trace assez longue, et pas trop raide pour ce zoom).
  const zooms = ([2, 5] as const).filter((k) => d > k * 1200 && !profileZoom(prof, plotW, plotW / (k * 1000)).all);
  const active = sc.all ? 'tout' : zoom;
  // Aperçu : toute la trace à plat (pas à l'échelle), cadre = portion visible.
  const OV = 36;
  const zs = prof.z, zLo = Math.min(...zs), zHi = Math.max(...zs) + 1e-6;
  const ovX = (m: number) => L + (m / d) * plotW;
  const ovLine = prof.d.map((a, i) => `${i ? 'L' : 'M'}${ovX(a).toFixed(1)},${(3 + (zHi - zs[i]) / (zHi - zLo) * (OV - 6)).toFixed(1)}`).join('');
  const ovGo = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    const m = Math.max(0, Math.min(d, (clientX - r.left - L) / plotW * d));
    setOffset(Math.max(0, Math.min(maxOff, m * sc.s - plotW / 2)));
  };
  const dist = () => { const v = [...pointers.current.values()]; return Math.abs(v[0] - v[1]); };

  return (
    <div className="profile-box">
      <div className="profile-head">
        <p className="profile-info">{c && s
          ? <><b>{formatSlope(s, pctFirst)}</b> · {(c.d / 1000).toFixed(2).replace('.', ',')} km · {Math.round(c.z)} m</>
          : <>Touche le profil (ou le tracé) : pente moyenne sur {SLOPE_WINDOW_M} m.{maxOff > 0 ? ' Glisse pour le faire défiler.' : ''}</>}</p>
        {zooms.length > 0 && <div className="profile-zoom" role="group" aria-label="Échelle du profil">
          {zooms.map((k) => <button key={k} className={active === k ? 'on' : ''} onClick={() => setZoom(k)}
            data-help={`Montrer ${k} km de trace (on glisse pour avancer)`}>{k} km</button>)}
          <button className={active === 'tout' ? 'on' : ''} onClick={() => setZoom('tout')} data-help="Toute la trace d'un coup">Tout</button>
        </div>}
      </div>
      <div ref={box} className="profile-scroll">
        {maxOff > 0 && <svg className="profile-overview" width={W} height={OV} viewBox={`0 0 ${W} ${OV}`} role="img" aria-label="Toute la trace"
          onPointerDown={(e) => { (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId); ovGo(e.clientX); }}
          onPointerMove={(e) => { if (e.buttons) ovGo(e.clientX); }}>
          <rect x={L} y={0} width={plotW} height={OV} rx={6} className="ov-bg" />
          <path d={`${ovLine}L${ovX(d)},${OV}L${ovX(0)},${OV}Z`} className="ov-area" />
          <path d={ovLine} className="ov-line" />
          <rect x={ovX(from)} y={1.5} width={Math.max(8, ovX(to) - ovX(from))} height={OV - 3} rx={5} className="ov-frame" />
        </svg>}
        <svg className="profile" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Profil en coupe"
          onPointerDown={(e) => {
            (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
            pointers.current.set(e.pointerId, e.clientX);
            if (pointers.current.size === 2) {
              // Deux doigts : pincement autour du milieu des doigts.
              const v = [...pointers.current.values()], mid = (v[0] + v[1]) / 2;
              const r = box.current!.getBoundingClientRect();
              pinch.current = { dist: Math.max(20, dist()), s0: sc.s, atM: atX(mid), atPx: mid - r.left - L };
              drag.current = null;
              return;
            }
            drag.current = { x: e.clientX, off, moved: false };
            onCursor(atX(e.clientX));
          }}
          onPointerMove={(e) => {
            if (!pointers.current.has(e.pointerId)) return;
            pointers.current.set(e.pointerId, e.clientX);
            const p = pinch.current;
            if (p && pointers.current.size === 2) {
              const n = profileZoom(prof, plotW, p.s0 * Math.max(20, dist()) / p.dist);
              setZoomState(n.all ? 'tout' : null); setPinchS(n.all ? null : n.s);
              setOffset(Math.max(0, Math.min(n.contentW - plotW, p.atM * n.s - p.atPx)));
              return;
            }
            const g = drag.current;
            if (!g || !e.buttons) return;
            if (maxOff <= 0) { onCursor(atX(e.clientX)); return; }
            if (!g.moved && Math.abs(e.clientX - g.x) < 8) return;
            g.moved = true;
            setOffset(Math.max(0, Math.min(maxOff, g.off - (e.clientX - g.x))));
          }}
          onPointerUp={(e) => { pointers.current.delete(e.pointerId); if (pointers.current.size < 2) pinch.current = null; drag.current = null; }}
          onPointerCancel={(e) => { pointers.current.delete(e.pointerId); pinch.current = null; drag.current = null; }}>
          <defs><clipPath id="profile-clip"><rect x={L} y={0} width={plotW} height={H} /></clipPath></defs>
          <g clipPath="url(#profile-clip)">
            <path d={area} className="profile-area" />
            <path d={line} className="profile-line" />
            {runs?.map((r, i) => <rect key={i} x={x(r.from * runScale)} y={isWide(r.type) ? base + 2 : base + 3.5} width={Math.max(1, (r.to - r.from) * runScale * sc.s)}
              height={isWide(r.type) ? band - 3 : 3} fill={WAY_COLOR[r.type]} />)}
            {runs?.filter((r) => r.gr).map((r, i) => <line key={`gr${i}`} x1={x(r.from * runScale)} x2={x(r.to * runScale)} y1={base + 1} y2={base + 1}
              stroke={GR_COLOR} strokeWidth={2} strokeDasharray="4 3" />)}
            {ticks.map((k) => <text key={k} x={x(k * 1000)} y={H - G - 3} textAnchor="middle">{String(k).replace('.', ',')}</text>)}
            {c && <>
              <line x1={x(c.d)} x2={x(c.d)} y1={T} y2={base} className="profile-cursor" />
              <circle cx={x(c.d)} cy={y(c.z)} r={3.5} className="profile-dot" />
            </>}
          </g>
          <text x={L - 4} y={yTop} textAnchor="end">{Math.round(wr.max)}</text>
          {yBot - yTop >= 12 && <text x={L - 4} y={yBot} textAnchor="end">{Math.round(wr.min)}</text>}
          <text x={L - 4} y={H - G - 3} textAnchor="end">km</text>
          {/* Pentes de repère à la même échelle (5 %, 10 %, 20 %) : même angle sur toutes les traces. */}
          <g className="profile-gauge">
            <text x={L - 4} y={H - 5} textAnchor="end">pente</text>
            {GAUGE.map((p, i) => {
              const gw = 18, x0 = L + 6 + i * 62, y0 = H - 4;
              return <g key={p}>
                <line x1={x0} y1={y0} x2={x0 + gw} y2={y0 - gw * p / 100 * PROFILE_EXAG} />
                <text x={x0 + gw + 4} y={y0 - 1}>{p} %</text>
              </g>;
            })}
          </g>
        </svg>
      </div>
    </div>
  );
}

/** 🚵 Bilan des types de chemin, sous le profil : part de chacun en % et en km, puis la part sur GR. */
export function WayLegend({ runs }: { runs: WayRun[] }) {
  const t = wayTotals(runs);
  // Toujours le même ordre, des plus grandes voies aux plus petites, sans les types absents (demande de Seb) ; GR à la fin s'il y en a.
  const rows = WAY_TYPES.filter((w) => t.byType[w.key] > 0);
  return (
    <ul className="way-legend">
      {rows.map((w) => { const m = t.byType[w.key]; return (
        <li key={w.key}>
          <i style={{ background: w.color, height: isWide(w.key) ? 8 : 4 }} /><span>{w.label}</span>
          <small><b>{sharePct(m, t.total)}</b> · {km(m)}</small>
        </li>); })}
      {t.gr > 0 && <li>
        <i className="gr" /><span>Sur GR (balisage rouge et blanc)</span>
        <small><b>{sharePct(t.gr, t.total)}</b> · {km(t.gr)}</small>
      </li>}
    </ul>
  );
}
