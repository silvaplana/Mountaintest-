import * as maplibregl from 'maplibre-gl';
import type { ImageSource, Map as MlMap, MapMouseEvent } from 'maplibre-gl';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Bbox } from './config';
import { gridBbox, gridFor, loadGrid, type DemGrid, type GridSpec } from './shade/dem';
import { computeFrame, filmTimes, framePixels, hhmm, startIndex, todayIso } from './shade/film';
import { sunAtPoint, sunText } from './shade/horizon';
import { NIGHT } from './shade/shadow';
import type { SunPos } from './shade/sun';
import { useDeplacer } from './deplacer';

/** Une image du film prête à l'affichage. */
interface Frame { time: Date; sun: SunPos; ratio: number; url: string }

const SRC = 'shade';
/** Durée d'une image pendant la lecture. */
const FRAME_MS = 900;

function viewBbox(m: MlMap): Bbox {
  const b = m.getBounds();
  return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
}

/** La grille déjà calculée couvre-t-elle encore la vue (même zoom de relief) ? */
function covers(cur: GridSpec, need: GridSpec, margin = 1): boolean {
  return cur.z === need.z
    && need.x0 + margin >= cur.x0 && need.y0 + margin >= cur.y0
    && need.x0 + need.nx - margin <= cur.x0 + cur.nx && need.y0 + need.ny - margin <= cur.y0 + cur.ny;
}

function toBlobUrl(codes: Uint8Array, w: number, h: number): Promise<string> {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.putImageData(new ImageData(framePixels(codes) as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  return new Promise((ok, ko) => c.toBlob((b) => (b ? ok(URL.createObjectURL(b)) : ko(new Error('image'))), 'image/png'));
}

const pause = () => new Promise((r) => setTimeout(r, 0));

/** Ce qu'on touche déjà sur la carte (traces, sorties, zones…) : le toucher garde son effet. */
const TOUCHABLES = ['trails-hit', 'travel-hit', 'c2c', 'c2c-lines-hit', 'web-hikes', 'ski', 'ski-park', 'topos', 'drone-zones'];

/** Point touché : un rond blanc cerclé de rouge ; le texte va sous la barre des ombres (rien ne cache les icônes). */
function pointSoleil(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'soleil-point';
  return el;
}

/** Date du film gardée d'une ouverture à l'autre (Seb, 1/12 : « quand on la met, elle reste »). */
const JOUR_CLE = 'ombres:jour';
function jourGarde(): string {
  // Une date passée revient à aujourd'hui ; une date à venir reste.
  const today = todayIso();
  try { const v = localStorage.getItem(JOUR_CLE); if (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= today) return v; } catch { /* ignoré */ }
  return today;
}
/** « 1/12 » : la date courte de la barre. */
const jourCourt = (day: string) => { const [, m, d] = day.split('-').map(Number); return `${d}/${m}`; };

const LectureIcone = () => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M8 5v14l11-7z" /></svg>;
const PauseIcone = () => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 5v14M15 5v14" /></svg>;
export const CroixIcone = () => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>;

/**
 * Film des ombres du relief, de 8 h à midi toutes les 30 min : calculé sur le téléphone
 * (relief IGN gardé sur le disque), affiché par-dessus la carte avec l'heure en gros.
 */
export function ShadeFilm({ map, hidden, onClose }: { map: MlMap; hidden?: boolean; onClose: () => void }) {
  const [day, setDayBrut] = useState(jourGarde);
  const setDay = (d: string) => { setDayBrut(d); try { localStorage.setItem(JOUR_CLE, d); } catch { /* ignoré */ } };
  // Le panneau se glisse du doigt, comme les légendes (Seb, 6/12).
  const deplace = useDeplacer();
  // Calcul en cours (relief qui arrive, puis images) : un cercle tourne autour de ▶ et la piste se remplit.
  const [relief, setRelief] = useState(true);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [msg, setMsg] = useState('');
  const grid = useRef<DemGrid | null>(null);
  const run = useRef(0);
  const [gridVersion, setGridVersion] = useState(0);

  // Relief de la vue : chargé à l'ouverture, puis seulement si la carte sort de la zone calculée.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const abort = { ctl: null as AbortController | null };
    const refresh = async () => {
      const need = gridFor(viewBbox(map), map.getZoom());
      if (grid.current && covers(grid.current.spec, need)) return;
      abort.ctl?.abort();
      const ctl = new AbortController();
      abort.ctl = ctl;
      setMsg('');
      setRelief(true);
      try {
        const g = await loadGrid(need, ctl.signal);
        if (ctl.signal.aborted) return;
        setRelief(false);
        if (g.missing === need.nx * need.ny) { setMsg('Relief indisponible ici (hors ligne ? télécharge la zone d\'abord).'); return; }
        grid.current = g;
        setGridVersion((v) => v + 1);
      } catch { /* annulé */ }
    };
    const onMove = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => void refresh(), 700); };
    void refresh();
    map.on('moveend', onMove);
    return () => { map.off('moveend', onMove); if (timer) clearTimeout(timer); abort.ctl?.abort(); };
  }, [map]);

  // Images du film (24 h) : recalculées quand le relief ou la date changent. Elles arrivent une à une :
  // le film se regarde pendant le calcul. Les images de nuit partagent une seule image.
  const owned = useRef<string[]>([]);
  useEffect(() => {
    const g = grid.current;
    if (!g) return;
    const my = ++run.current;
    owned.current.forEach((u) => URL.revokeObjectURL(u));
    owned.current = [];
    const made: Frame[] = [];
    setFrames([]);
    setIdx(startIndex(day));
    (async () => {
      const times = filmTimes(day);
      let nightUrl: string | null = null;
      for (let i = 0; i < times.length; i++) {
        await pause();
        if (run.current !== my) return;
        const f = computeFrame(g, times[i]);
        let url: string;
        if (f.codes) url = await toBlobUrl(f.codes, g.w, g.h);
        else url = nightUrl ??= await toBlobUrl(new Uint8Array(g.w * g.h).fill(NIGHT), g.w, g.h);
        if (run.current !== my) { URL.revokeObjectURL(url); return; }
        if (!owned.current.includes(url)) owned.current.push(url);
        made.push({ time: f.time, sun: f.sun, ratio: f.ratio, url });
        setFrames([...made]);
      }
      setMsg(g.missing ? `${g.missing} tuile(s) de relief manquante(s) : ombres incomplètes.` : '');
    })();
  }, [gridVersion, day]);

  // Affichage de l'image courante sur la carte (la dernière calculée si elle n'est pas encore prête).
  useEffect(() => {
    const f = frames[idx] ?? frames[frames.length - 1];
    const g = grid.current;
    if (!f || !g) return;
    const [w, s, e, n] = gridBbox(g.spec);
    const coordinates: [[number, number], [number, number], [number, number], [number, number]] = [[w, n], [e, n], [e, s], [w, s]];
    const src = map.getSource(SRC) as ImageSource | undefined;
    if (src) src.updateImage({ url: f.url, coordinates });
    else {
      map.addSource(SRC, { type: 'image', url: f.url, coordinates });
      // Sous les forêts et les tracés, au-dessus du fond de carte.
      map.addLayer({ id: SRC, type: 'raster', source: SRC, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' } },
        map.getLayer('forests') ? 'forests' : undefined);
    }
  }, [frames, idx, map]);

  useEffect(() => () => {
    if (map.getLayer(SRC)) map.removeLayer(SRC);
    if (map.getSource(SRC)) map.removeSource(SRC);
  }, [map]);
  useEffect(() => () => owned.current.forEach((u) => URL.revokeObjectURL(u)), []);

  // Toucher un point pendant les Ombres (Seb, 5/12) : à quelle heure le soleil y arrive et repart ce jour-là,
  // et ce que ça vaut en plein soleil. Pastille d'info : elle part au toucher suivant de la carte.
  const [point, setPoint] = useState<[number, number] | null>(null);
  useEffect(() => {
    const onTap = (e: MapMouseEvent) => {
      if ((e.originalEvent?.target as Element | null)?.closest?.('.maplibregl-marker, .pin, .edit-rond')) return;
      if (hidden || document.querySelector('.trace-edit, .draw-banner')) return;
      if (map.queryRenderedFeatures(e.point, { layers: TOUCHABLES.filter((l) => map.getLayer(l)) }).length) return;
      setPoint((p) => (p ? null : [e.lngLat.lng, e.lngLat.lat]));
    };
    map.on('click', onTap);
    return () => { map.off('click', onTap); };
  }, [map, hidden]);
  useEffect(() => {
    if (!point || hidden) return;
    const mk = new maplibregl.Marker({ element: pointSoleil() }).setLngLat(point).addTo(map);
    return () => { mk.remove(); };
  }, [point, hidden, map]);
  const soleil = useMemo(() => {
    if (!point) return null;
    const r = grid.current ? sunAtPoint(grid.current, point[0], point[1], day) : null;
    return r ? sunText(r).lines : ['relief pas encore chargé ici'];
    // gridVersion : le relief vient d'arriver ou a changé.
  }, [point, day, gridVersion]);

  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % frames.length), FRAME_MS);
    return () => clearInterval(t);
  }, [playing, frames.length]);

  const total = filmTimes(day).length;
  const n = frames.length;
  const calcul = relief || (n > 0 && n < total) || (n === 0 && !msg);
  const cur = Math.min(idx, Math.max(0, n - 1));
  const f = frames[cur];
  // Une seule ligne en bas (Seb, 1/12, maquettes/panneaux-discrets) : ▶, curseur avec l'heure au-dessus, date courte, ✕.
  return (
    <div className="shade-bar" hidden={hidden} {...deplace.props} style={deplace.style}>
      {msg && <p className="hint">{msg}</p>}
      <div className="barre-ligne">
        <button className={`rond-barre plein${calcul ? ' calcul' : ''}`} disabled={n < 2} onClick={() => setPlaying(!playing)}
          aria-label={playing ? 'Pause' : 'Lire le film'}>{playing ? <PauseIcone /> : <LectureIcone />}</button>
        <div className="shade-curseur" style={{ '--fait': `${Math.round((n / total) * 100)}%` } as CSSProperties}>
          <input type="range" min={0} max={Math.max(0, total - 1)} value={cur} disabled={!n} aria-label="Heure"
            onChange={(e) => { setPlaying(false); setIdx(Math.min(Number(e.target.value), n - 1)); }} />
          {/* Le rond du curseur fait 32 px : l'heure se pose au-dessus de lui, où qu'il soit. */}
          {f && <b className="shade-heure" style={{ left: `calc(${cur / Math.max(1, total - 1)} * (100% - 32px) + 16px)` }}>{hhmm(f.time)}</b>}
        </div>
        <label className="shade-jour" aria-label="Changer la date">{jourCourt(day)}
          <input type="date" value={day} onChange={(e) => { if (e.target.value) setDay(e.target.value); }} />
        </label>
        <button className="rond-barre" onClick={onClose} aria-label="Fermer les ombres"><CroixIcone /></button>
      </div>
      {/* Point touché sur la carte (Seb, 5/12) : sous la barre, pour ne rien cacher. */}
      {soleil && <p className="soleil-info"><b>Ici le {jourCourt(day)}</b> : {soleil[0]}{soleil.length > 1 && <><br />{soleil.slice(1).join(', ')}</>}</p>}
    </div>
  );
}
