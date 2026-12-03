// Pastille hors ligne au départ de la trace choisie (Seb, 03/12, maquette 15) : pleine = la carte est là tout le long,
// à moitié = en partie, absente = rien. Un appui montre l'emprise téléchargée 3 s (les tuiles qui manquent en
// pointillés rouges), avec « Ajouter » s'il en manque.
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { squareBbox, traceCoverage } from '../tiles/coverage';
import type { Trail } from '../trails/osmTrails';

const MONTRE_MS = 3000;

const CLOUD = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  + '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z"/><path d="M12 10v5M9.5 12.5 12 15l2.5-2.5"/></svg>';

const poly = ([w, s, e, n]: [number, number, number, number]) => [[[w, s], [e, s], [e, n], [w, n], [w, s]]];

/** have : clés « z/x/y » des tuiles téléchargées ; owned : carrés du zoom 14 téléchargés. */
export function TraceOfflineBadge({ map, trail, have, owned, onAdd }: {
  map: MlMap; trail: Trail; have: Set<string>; owned: Set<string>; onAdd: () => void;
}) {
  const cov = useMemo(() => traceCoverage(trail.segments.flat(), have), [trail, have]);
  const [montre, setMontre] = useState(false);
  const montrer = useRef(() => {});
  montrer.current = () => setMontre(true);

  // La pastille : un marqueur collé au drapeau de départ.
  useEffect(() => {
    const d = trail.segments.flat()[0];
    if (!d || cov.etat === 'rien') return;
    const el = document.createElement('button');
    el.className = `hl-pastille hl-${cov.etat}`;
    el.setAttribute('aria-label', cov.etat === 'complete' ? 'Carte hors ligne complète' : 'Carte hors ligne en partie');
    el.innerHTML = CLOUD;
    el.onclick = (e) => { e.stopPropagation(); montrer.current(); };
    const mk = new maplibregl.Marker({ element: el, anchor: 'bottom-left', offset: [6, -6] }).setLngLat([d.lon, d.lat]).addTo(map);
    return () => { mk.remove(); };
  }, [map, trail, cov.etat]);

  // L'emprise, 3 s puis elle s'efface.
  useEffect(() => {
    if (!montre) return;
    const src = map.getSource('offlineSel') as GeoJSONSource | undefined;
    const manque = new Set(cov.missing);
    const own = new Set(cov.squares.filter((p) => owned.has(p) && !manque.has(p)));
    // Les carrés téléchargés voisins de la trace font aussi partie de l'emprise.
    for (const p of cov.squares) {
      const [x, y] = p.split('/').map(Number);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const q = `${x + i}/${y + j}`; if (owned.has(q) && !manque.has(q)) own.add(q); }
    }
    src?.setData({ type: 'FeatureCollection', features: [
      ...[...own].map((p) => ({ type: 'Feature' as const, properties: { k: 'own' }, geometry: { type: 'Polygon' as const, coordinates: poly(squareBbox(p)) } })),
      ...cov.missing.map((p) => ({ type: 'Feature' as const, properties: { k: 'manque' }, geometry: { type: 'Polygon' as const, coordinates: poly(squareBbox(p)) } })),
    ] });
    const t = setTimeout(() => setMontre(false), MONTRE_MS);
    return () => { clearTimeout(t); src?.setData({ type: 'FeatureCollection', features: [] }); };
  }, [montre]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!montre) return null;
  const n = cov.missing.length;
  return (
    <div className="hl-trace-info" role="status">
      {cov.etat === 'complete' ? <span>Carte hors ligne complète</span> : <>
        <span>Il manque {n} tuile{n > 1 ? 's' : ''}</span>
        <button onClick={() => { setMontre(false); onAdd(); }}>Ajouter</button>
      </>}
    </div>
  );
}
