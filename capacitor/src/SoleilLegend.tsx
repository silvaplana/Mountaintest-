import * as maplibregl from 'maplibre-gl';
import type { Map as MlMap, MapMouseEvent } from 'maplibre-gl';
import { useEffect, useMemo, useState } from 'react';
import { CroixPastille, useGlisser } from './SlopeLegend';
import { gridFor, loadGrid } from './shade/dem';
import { duree, heure, sunAtPoint } from './shade/horizon';
import { MOIS, plages, soleilAuPoint, type Mesure } from './shade/soleil';

/** Ce qu'on touche déjà sur la carte (traces, sorties, zones…) : le toucher garde son effet. */
const TOUCHABLES = ['trails-hit', 'travel-hit', 'c2c', 'c2c-lines-hit', 'web-hikes', 'ski', 'ski-park', 'topos', 'drone-zones'];
/** Relief chargé autour du point touché, pour l'horizon (≈ 5 km de chaque côté, plus une tuile de marge : zoom 13). */
const RAYON_DEG = 0.065;

interface Ici { valeur: number | null; heures: string | null }

/**
 * Carte Soleil (Seb, 5/12) : légende à l'écran tant que le calque est allumé, comme celle des pentes (croix, glisser),
 * avec le mois (‹ décembre ›) et Énergie / Durée. Toucher la carte pose un point : ce qu'il reçoit ce mois-là, et à
 * quelles heures le soleil y passe le 15. Un 2e toucher l'enlève (pastille d'info).
 */
export function SoleilLegend({ map, mois, onMois, mesure, onMesure, onClose }: {
  map: MlMap; mois: number; onMois: (m: number) => void; mesure: Mesure; onMesure: (m: Mesure) => void; onClose: () => void;
}) {
  const g = useGlisser('soleil:legende');
  const [point, setPoint] = useState<[number, number] | null>(null);
  const [ici, setIci] = useState<Ici | null>(null);
  const liste = useMemo(() => [...plages(mesure, mois)].reverse(), [mesure, mois]);

  useEffect(() => {
    const onTap = (e: MapMouseEvent) => {
      if ((e.originalEvent?.target as Element | null)?.closest?.('.maplibregl-marker, .pin, .edit-rond')) return;
      // Les Ombres ouvertes répondent déjà au toucher (heures du jour du film).
      if (document.querySelector('.trace-edit, .draw-banner, .barre-haut .shade-bar:not([hidden])')) return;
      if (map.queryRenderedFeatures(e.point, { layers: TOUCHABLES.filter((l) => map.getLayer(l)) }).length) return;
      setPoint((p) => (p ? null : [e.lngLat.lng, e.lngLat.lat]));
    };
    map.on('click', onTap);
    return () => { map.off('click', onTap); };
  }, [map]);

  useEffect(() => {
    if (!point) return;
    const el = document.createElement('div');
    el.className = 'soleil-point';
    const mk = new maplibregl.Marker({ element: el }).setLngLat(point).addTo(map);
    return () => { mk.remove(); };
  }, [point, map]);

  useEffect(() => {
    if (!point) { setIci(null); return; }
    const ctl = new AbortController();
    setIci({ valeur: null, heures: null });
    (async () => {
      const [lon, lat] = point;
      const valeur = await soleilAuPoint(lon, lat, mesure, mois).catch(() => null);
      if (ctl.signal.aborted) return;
      setIci({ valeur, heures: null });
      const spec = gridFor([lon - RAYON_DEG, lat - RAYON_DEG * 0.7, lon + RAYON_DEG, lat + RAYON_DEG * 0.7], 14);
      const grid = await loadGrid(spec, ctl.signal).catch(() => null);
      if (!grid || ctl.signal.aborted || grid.missing === spec.nx * spec.ny) return;
      const an = new Date().getFullYear();
      const r = sunAtPoint(grid, lon, lat, `${an}-${String(mois).padStart(2, '0')}-15`);
      const heures = !r || !r.windows.length ? 'pas de soleil direct' : `soleil de ${r.windows.map(([a, b]) => `${heure(a)} à ${heure(b)}`).join(', puis de ')}`;
      setIci({ valeur, heures });
    })();
    return () => { ctl.abort(); };
  }, [point, mesure, mois]);

  const valeur = (v: number) => (!v ? 'pas de soleil' : mesure === 'energie' ? `vaut ${duree(v)} de plein soleil` : `${duree(v)} de soleil`);
  return (
    <div className={`pentes-legende soleil-legende${g.placee ? ' placee' : ''}`} role="group" aria-label="Légende du soleil (glisser pour la déplacer)" {...g.props}>
      <div className="soleil-mois">
        <button aria-label="Mois d'avant" onClick={() => onMois(mois === 1 ? 12 : mois - 1)}>‹</button>
        <b>{MOIS[mois - 1]}</b>
        <button aria-label="Mois d'après" onClick={() => onMois(mois === 12 ? 1 : mois + 1)}>›</button>
      </div>
      <div className="soleil-mesures">
        <button className={mesure === 'energie' ? 'on' : ''} onClick={() => onMesure('energie')}>Énergie</button>
        <button className={mesure === 'duree' ? 'on' : ''} onClick={() => onMesure('duree')}>Durée</button>
      </div>
      <div className="soleil-titre">{mesure === 'energie' ? 'en heures de plein soleil par jour' : 'en heures de soleil par jour'}</div>
      <ul>
        {liste.map((l) => <li key={l.court}><i style={{ background: l.color }} />{l.court}</li>)}
      </ul>
      {ici && <div className="soleil-ici">
        <b>Ici :</b> {ici.valeur == null ? 'pas encore calculé' : valeur(ici.valeur)}
        <div className={ici.heures ? '' : 'soleil-calcul'}>{ici.heures ? `le 15 : ${ici.heures}` : 'heures du soleil…'}</div>
      </div>}
      <CroixPastille label="Enlever l’ensoleillement" onClose={onClose} />
    </div>
  );
}
