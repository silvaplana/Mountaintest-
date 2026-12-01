import * as maplibregl from 'maplibre-gl';
import type { Map as MlMap } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { chargerStations, etiquette, fiche, heureMesure, stationsGardees, type Station } from './stations';

/** Mât de station : un pied et un anémomètre, au trait. */
export const StationIcone = () => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 8v13M8 21h8M6 5h12" /><circle cx="6" cy="7" r="2" /><circle cx="18" cy="7" r="2" /><circle cx="12" cy="5" r="1" /></svg>;

/** À partir de ce zoom seulement (assez près pour un massif), pour ne pas charger tout le pays. */
const ZOOM_MINI = 8;

/**
 * Stations de montagne Météo-France posées sur la carte : un point et « −5° · 85 cm » ;
 * un toucher donne la fiche (heure, températures, neige, vent). Rechargées 600 ms après chaque déplacement.
 */
export function StationsMeteo({ map, hidden, onToast, onMessage }: {
  map: MlMap; hidden?: boolean; onToast: (m: string) => void; onMessage: (m: string) => void;
}) {
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const cb = useRef({ onToast, onMessage });
  cb.current = { onToast, onMessage };
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;

  useEffect(() => {
    const poser = (list: Station[]) => {
      const keep = new Set<string>();
      for (const s of list) {
        keep.add(s.id);
        let m = markers.current.get(s.id);
        if (!m) {
          const el = document.createElement('div');
          el.className = 'wx-station';
          el.innerHTML = '<span class="wx-station-dot"></span><span class="wx-station-txt"></span>';
          m = new maplibregl.Marker({ element: el, anchor: 'left' }).setLngLat([s.lon, s.lat]).addTo(map);
          markers.current.set(s.id, m);
        }
        const el = m.getElement();
        (el.querySelector('.wx-station-txt') as HTMLElement).textContent = etiquette(s);
        el.onclick = (ev) => { ev.stopPropagation(); cb.current.onToast(fiche(s)); };
        el.style.display = hiddenRef.current ? 'none' : '';
      }
      for (const [k, m] of markers.current) if (!keep.has(k)) { m.remove(); markers.current.delete(k); }
    };
    let timer: ReturnType<typeof setTimeout> | null = null;
    let ctl: AbortController | null = null;
    const refresh = async () => {
      ctl?.abort();
      if (map.getZoom() < ZOOM_MINI) { poser([]); cb.current.onMessage('Stations de montagne : rapproche-toi d’un massif'); return; }
      const my = new AbortController();
      ctl = my;
      const b = map.getBounds();
      const bbox: [number, number, number, number] = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
      try {
        const list = await chargerStations(bbox, my.signal);
        if (my.signal.aborted) return;
        poser(list);
        cb.current.onMessage(list.length ? `Stations Météo-France : ${list.length} ici` : 'Aucune station de montagne Météo-France ici');
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
        const dedans = stationsGardees().filter((s) => s.lon >= bbox[0] && s.lon <= bbox[2] && s.lat >= bbox[1] && s.lat <= bbox[3]);
        poser(dedans);
        const h = dedans.reduce((m, s) => (s.mesure.heure > m ? s.mesure.heure : m), '');
        cb.current.onMessage(dedans.length ? `Stations : mesures de ${heureMesure(h)} (${(e as Error).message})` : `Stations indisponibles : ${(e as Error).message}`);
      }
    };
    const onMove = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => void refresh(), 600); };
    map.on('moveend', onMove);
    void refresh();
    const all = markers.current;
    return () => { map.off('moveend', onMove); if (timer) clearTimeout(timer); ctl?.abort(); all.forEach((m) => m.remove()); all.clear(); };
  }, [map]);

  useEffect(() => { markers.current.forEach((m) => { m.getElement().style.display = hidden ? 'none' : ''; }); }, [hidden]);
  return null;
}
