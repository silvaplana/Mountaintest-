import * as maplibregl from 'maplibre-gl';
import type { Map as MlMap } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { noterEcran, useEcranRecu } from './buddies/ecranMontre';
import { CroixIcone } from './ShadeFilm';
import { AvalancheIcon, MeteoIcon, ouvrirDansAppli } from './LiensCourse';
import { jourIso, massifBera, meteoblueUrl, meteoFranceUrl, troisBMeteoUrl } from './weather/liensCourse';
import { inItaly } from './italie/osmTopo';
import { BulletinsAvalanche } from './BulletinsAvalanche';
import { StationIcone, StationsMeteo } from './weather/StationsMeteo';
import type { Bbox } from './config';
import { CITIES, CITY_MIN_ZOOM } from './weather/cities';
import { CroixFermer } from './CroixFermer';
import { useDeplacer } from './deplacer';
import {
  ATTRIBUTION_TENDANCE, DAYS_CARTE, attributionDe, MOMENTS, dayLabel, forecastFor, gridPoints, hourIndex, hourLabel, momentAvailable, momentTime, pointKey, weatherIcon, weatherText, windArrow, windColor, windRotation,
  type PointForecast,
} from './weather/openMeteo';

function viewBbox(m: MlMap): Bbox {
  const b = m.getBounds();
  return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
}

const FlecheIcone = ({ sens }: { sens: 1 | -1 }) => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={sens > 0 ? 'm9 5 7 7-7 7' : 'm15 5-7 7 7 7'} /></svg>;
const TempsIcone = () => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="9" r="3.5" /><path d="M9 2.5v1.5M2.5 9H4M4.4 4.4l1 1M13.6 4.4l-1 1" /><path d="M9 20h8a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.3 1.6A2.8 2.8 0 0 0 9 20z" /></svg>;
const VentIcone = () => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3" /></svg>;

const fmtTime = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** Ce que montrent les icônes : le temps (soleil, pluie…) ou le vent (flèche colorée, vitesse et rafales). */
type Mode = 'temps' | 'vent';
const MODE_KEY = 'meteoMode';
const SIMPLE_KEY = 'meteoCarteSimple';
const STATIONS_KEY = 'meteoStations';
/** Voile clair posé sur le fond de carte quand la carte simplifiée est demandée. */
const VEIL = 'wx-veil';
const WORLD: GeoJSON.Feature = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]] } };

/**
 * Météo posée sur la carte : une grille d'icônes (temps ou vent, température) par-dessus la carte,
 * et un bandeau jour par jour sur 14 jours : Météo-France (AROME, ARPEGE) via Open-Meteo, puis la tendance ECMWF.
 * Carte simplifiée (fond pâle, quelques villes) tant que la météo est affichée, si la case est cochée.
 */
export function WeatherLayer({ map, hidden, onToast, onClose }: { map: MlMap; hidden?: boolean; onToast: (m: string) => void; onClose: () => void }) {
  // Moment choisi : jour (0 = aujourd'hui) et moment de la journée, comme dans l'appli Météo-France.
  const firstMoment = (d: number) => MOMENTS.findIndex((m) => momentAvailable(d, m.hour));
  // Page « Bulletins avalanche » ouverte, avec le massif du centre de la carte (null : aucun massif au centre).
  const [bulletins, setBulletins] = useState<{ ici: { n: number; nom: string } | null; centre: { lat: number; lon: number } } | null>(null);
  const [day, setDay] = useState(() => (firstMoment(0) < 0 ? 1 : 0));
  const [moment, setMoment] = useState(() => firstMoment(firstMoment(0) < 0 ? 1 : 0));
  const [points, setPoints] = useState<PointForecast[]>([]);
  const [msg, setMsg] = useState('Météo…');
  const [loading, setLoading] = useState(false);
  const [mode, setModeState] = useState<Mode>(() => { try { return localStorage.getItem(MODE_KEY) === 'vent' ? 'vent' : 'temps'; } catch { return 'temps'; } });
  const setMode = (m: Mode) => { setModeState(m); try { localStorage.setItem(MODE_KEY, m); } catch { /* ignoré */ } };
  const [simple, setSimpleState] = useState(() => { try { return localStorage.getItem(SIMPLE_KEY) === '1'; } catch { return false; } });
  const setSimple = (v: boolean) => { setSimpleState(v); try { localStorage.setItem(SIMPLE_KEY, v ? '1' : '0'); } catch { /* ignoré */ } };
  // Stations de montagne Météo-France (mesures réelles), allumées ou non, retenu sur le téléphone.
  const [stations, setStationsState] = useState(() => { try { return localStorage.getItem(STATIONS_KEY) === '1'; } catch { return false; } });
  const setStations = (v: boolean) => { setStationsState(v); try { localStorage.setItem(STATIONS_KEY, v ? '1' : '0'); } catch { /* ignoré */ } };
  const [msgStations, setMsgStations] = useState('');
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const cityMarkers = useRef<{ m: maplibregl.Marker; minZoom: number }[]>([]);
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  // Points de la vue : rechargés à l'ouverture et 600 ms après chaque déplacement de la carte (cache 1 h).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let ctl: AbortController | null = null;
    const refresh = async () => {
      ctl?.abort();
      const my = new AbortController();
      ctl = my;
      setLoading(true);
      try {
        const { list, error } = await forecastFor(gridPoints(viewBbox(map)), my.signal);
        if (my.signal.aborted) return;
        setPoints(list);
        const newest = list.reduce((m, p) => Math.max(m, p.fetched), 0);
        if (error) setMsg(list.length ? `Sans réseau : météo reçue à ${fmtTime(newest)}` : `Météo indisponible : ${error}`);
        else setMsg(list.length ? `Prévision reçue à ${fmtTime(newest)} · ${attributionDe(list)}` : 'Aucune prévision ici (modèles Météo-France : France et Europe proche)');
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setMsg(`Météo indisponible : ${(e as Error).message}`);
      } finally {
        if (!my.signal.aborted) setLoading(false);
      }
    };
    const onMove = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => void refresh(), 600); };
    map.on('moveend', onMove);
    void refresh();
    return () => { map.off('moveend', onMove); if (timer) clearTimeout(timer); ctl?.abort(); };
  }, [map]);

  // Carte simplifiée : voile clair sur le fond (sous les forêts et les tracés) et quelques villes (marqueurs HTML).
  useEffect(() => {
    if (!simple) return;
    if (!map.getSource(VEIL)) map.addSource(VEIL, { type: 'geojson', data: WORLD });
    if (!map.getLayer(VEIL)) map.addLayer({ id: VEIL, type: 'fill', source: VEIL, paint: { 'fill-color': '#f6f4ee', 'fill-opacity': 0.8 } },
      map.getLayer('forests') ? 'forests' : undefined);
    const list = CITIES.map(([name, lat, lon, rank]) => {
      const el = document.createElement('div');
      el.className = `wx-city wx-city-${rank}`;
      el.innerHTML = `<span class="wx-dot"></span><span class="wx-name">${name}</span>`;
      return { m: new maplibregl.Marker({ element: el, anchor: 'left' }).setLngLat([lon, lat]).addTo(map), minZoom: CITY_MIN_ZOOM[rank] };
    });
    cityMarkers.current = list;
    const apply = () => {
      const z = map.getZoom();
      for (const c of list) c.m.getElement().style.display = hidden || z < c.minZoom ? 'none' : '';
    };
    apply();
    map.on('zoomend', apply);
    return () => {
      map.off('zoomend', apply);
      list.forEach((c) => c.m.remove());
      cityMarkers.current = [];
      if (map.getLayer(VEIL)) map.removeLayer(VEIL);
      if (map.getSource(VEIL)) map.removeSource(VEIL);
    };
  }, [map, simple, hidden]);

  const t = momentTime(day, MOMENTS[Math.max(0, moment)]?.hour ?? 9);
  // Au-delà de Météo-France (environ 4 jours), les icônes viennent du modèle européen : une tendance, plus pâle.
  const tendance = points.some((p) => { const i = hourIndex(p, t); return i >= 0 && !!p.tendance?.[i]; });
  // Un marqueur HTML par point (les emoji ne passent pas par les glyphes MapLibre) : créé une fois, mis à jour à chaque moment.
  useEffect(() => {
    const keep = new Set<string>();
    for (const p of points) {
      const i = hourIndex(p, t);
      if (i < 0) continue;
      const k = pointKey(p);
      keep.add(k);
      let m = markers.current.get(k);
      if (!m) {
        const el = document.createElement('div');
        el.className = 'wx';
        el.innerHTML = '<span class="wx-ico"></span><span class="wx-txt"></span>';
        m = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([p.lon, p.lat]).addTo(map);
        markers.current.set(k, m);
      }
      const el = m.getElement();
      const cur = (el as HTMLElement & { _wx?: { p: PointForecast; i: number } });
      cur._wx = { p, i };
      el.onclick = (ev) => {
        ev.stopPropagation();
        const { p: q, i: j } = cur._wx!;
        const rain = q.rain[j] >= 0.1 ? ` · ${q.rain[j].toFixed(1).replace('.', ',')} mm/h` : '';
        onToastRef.current(`${hourLabel(t)} : ${weatherText(q.code[j])}, ${Math.round(q.temp[j])} °C, vent ${Math.round(q.wind[j])} km/h ${windArrow(q.dir[j])} (rafales ${Math.round(q.gust[j])})${rain}`);
      };
      const ico = el.querySelector('.wx-ico') as HTMLElement;
      const txt = el.querySelector('.wx-txt') as HTMLElement;
      if (mode === 'vent') {
        ico.textContent = '➤';
        ico.style.transform = `rotate(${windRotation(p.dir[i])}deg)`;
        ico.style.color = windColor(p.wind[i]);
        txt.textContent = `${Math.round(p.wind[i])} (${Math.round(p.gust[i])}) km/h`;
      } else {
        ico.textContent = weatherIcon(p.code[i], p.day[i]);
        ico.style.transform = '';
        ico.style.color = '';
        txt.textContent = `${Math.round(p.temp[i])} °C`;
      }
      el.classList.toggle('wx-wind', mode === 'vent');
      el.classList.toggle('wx-tendance', !!p.tendance?.[i]);
      el.classList.toggle('wx-strong', p.gust[i] >= 60);
      el.style.display = hidden ? 'none' : '';
    }
    for (const [k, m] of markers.current) if (!keep.has(k)) { m.remove(); markers.current.delete(k); }
  }, [points, t, map, hidden, mode]);

  useEffect(() => () => { markers.current.forEach((m) => m.remove()); markers.current.clear(); }, []);

  // Mire au centre de la carte, barre ouverte : c'est l'endroit dont Meteoblue, Météo-France et le bulletin parlent (Seb, 1/12).
  useEffect(() => {
    if (hidden) return;
    const m = document.createElement('div');
    m.className = 'wx-mire';
    m.innerHTML = '<svg viewBox="0 0 40 40" width="40" height="40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="20" cy="20" r="9"/><path d="M20 2v10M20 28v10M2 20h10M28 20h10"/></svg>';
    map.getContainer().appendChild(m);
    return () => m.remove();
  }, [map, hidden]);

  const goDay = (d: number) => {
    setDay(d);
    // Si le moment choisi n'existe pas ce jour-là (déjà passé, ou au-delà de la prévision), on prend le premier possible.
    if (!momentAvailable(d, MOMENTS[moment]?.hour ?? 9)) setMoment(firstMoment(d));
  };
  // Bascule Temps / Vent : un appui bascule ; un appui long ouvre « Carte simple » et la légende du vent.
  const [plus, setPlus] = useState(false);
  const deplacePlus = useDeplacer(plus);
  // Tout le panneau se glisse du doigt, comme les légendes (Seb, 6/12).
  const deplace = useDeplacer();
  // Centre de la carte en Italie (relu à chaque rendu : les points se rechargent après chaque déplacement).
  const italie = (() => { const c = map.getCenter(); return inItaly(c.lng, c.lat); })();
  const long = useRef<{ t: ReturnType<typeof setTimeout> | null; fait: boolean }>({ t: null, fait: false });
  const appuiDebut = () => { long.current.fait = false; long.current.t = setTimeout(() => { long.current.fait = true; setPlus((v) => !v); }, 500); };
  const MireIcone = () => (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="5" /><path d="M12 2v5M12 17v5M2 12h5M17 12h5" /></svg>
  );
  const appuiFin = () => { if (long.current.t) clearTimeout(long.current.t); long.current.t = null; };
  // Les ennuis (sans réseau, rien ici) restent toujours affichés ; la source, seulement avec l'appui long.
  // 🗺 Montrer ma carte : mes choix partent chez ceux qui suivent ; chez eux, ce sont les miens qui s'affichent
  // (sans toucher leurs réglages gardés sur le téléphone).
  const recu = useEcranRecu()?.meteo ?? null;
  useEffect(() => { noterEcran({ meteo: { day, moment, mode, simple, stations, plus, bulletins } }); }, [day, moment, mode, simple, stations, plus, bulletins]);
  useEffect(() => () => noterEcran({ meteo: null }), []);
  useEffect(() => {
    if (!recu) return;
    setDay(recu.day); setMoment(recu.moment); setModeState(recu.mode); setSimpleState(recu.simple); setStationsState(recu.stations);
    setPlus(recu.plus); setBulletins(recu.bulletins);
  }, [JSON.stringify(recu)]); // eslint-disable-line react-hooks/exhaustive-deps
  const alerte = !!msg && msg !== 'Météo…' && !msg.startsWith('Prévision');
  const alerteStations = stations && /indisponibles|mesures de|rapproche/.test(msgStations);
  // Deux lignes en bas (Seb, 1/12, maquettes/panneaux-discrets) : le jour, la bascule et ✕, puis les moments.
  return (
    <div className="shade-bar wx-bar" hidden={hidden} {...deplace.props} style={deplace.style}>
      {stations && <StationsMeteo map={map} hidden={hidden} onToast={onToast} onMessage={setMsgStations} />}
      {plus && <div className="wx-plus" {...deplacePlus.props} style={deplacePlus.style}>
        <CroixFermer onClick={() => setPlus(false)} />
        <label className="wx-simple"><input type="checkbox" checked={simple} onChange={(e) => setSimple(e.target.checked)} /> Carte simple</label>
        {mode === 'vent' && <p className="hint">Flèche : où va le vent · vent moyen (rafales) en km/h · vert &lt; 20, orange, rouge ≥ 40, violet ≥ 60</p>}
        {msg && !alerte && <p className="hint">{msg}</p>}
        {stations && msgStations && !alerteStations && <p className="hint">{msgStations}</p>}
      </div>}
      {alerte && <p className="hint">{msg}</p>}
      {alerteStations && <p className="hint">{msgStations}</p>}
      <div className="barre-ligne">
        <button className="rond-barre" disabled={day <= 0} aria-label="Jour précédent" onClick={() => goDay(day - 1)}><FlecheIcone sens={-1} /></button>
        <button className="rond-barre" disabled={day >= DAYS_CARTE - 1} aria-label="Jour suivant" onClick={() => goDay(day + 1)}><FlecheIcone sens={1} /></button>
        <button className={`rond-barre plein${loading ? ' calcul' : ''}`} data-help="Temps ou vent · appui long : carte simple, légende"
          aria-label={mode === 'vent' ? 'Vent : passer au temps' : 'Temps : passer au vent'}
          onPointerDown={appuiDebut} onPointerUp={appuiFin} onPointerLeave={appuiFin} onPointerCancel={appuiFin}
          onContextMenu={(e) => e.preventDefault()}
          onClick={() => { if (long.current.fait) return; setMode(mode === 'vent' ? 'temps' : 'vent'); }}>
          {mode === 'vent' ? <VentIcone /> : <TempsIcone />}</button>
        <button className={`rond-barre${stations ? ' plein' : ''}`} data-help="Stations de montagne Météo-France : neige, vent, température mesurés"
          aria-label={stations ? 'Cacher les stations de montagne' : 'Montrer les stations de montagne'} onClick={() => setStations(!stations)}><StationIcone /></button>
        <button className="rond-barre" onClick={onClose} aria-label="Fermer la météo"><CroixIcone /></button>
      </div>
      {/* Le jour en entier et d'où vient la prévision (Seb, 2/12 : « on ne marque pas le jour », « dire la source »). */}
      <p className="wx-jour"><b>{dayLabel(day)}</b><span>{tendance ? `Tendance : ${ATTRIBUTION_TENDANCE}` : attributionDe(points)}</span></p>
      <div className="row wx-days">
        {MOMENTS.map((m, i) => (
          <button key={m.key} className={moment === i ? 'on' : ''} disabled={!momentAvailable(day, m.hour)} onClick={() => setMoment(i)}>{m.label}</button>
        ))}
      </div>
      {bulletins && <BulletinsAvalanche ici={bulletins.ici} centre={bulletins.centre} onClose={() => setBulletins(null)} />}
      {/* En petit devant Meteoblue (Seb, 2/12) : les liens parlent du centre de la carte, là où est la mire. */}
      <div className="row wx-liens">
        <span className="wx-centre"><MireIcone /><small>Centre de la carte</small></span>
          <button aria-label="Meteoblue au centre de la carte, ce jour-là" data-help="Meteoblue au centre de la carte"
          onClick={() => { const c = map.getCenter(), a = new Date(); ouvrirDansAppli(meteoblueUrl(c.lat, c.lng, null, jourIso(new Date(a.getFullYear(), a.getMonth(), a.getDate() + day)))); }}><MeteoIcon /> Meteoblue</button>
          {/* En Italie, 3BMeteo à la place de Météo-France, qui n'y a pas de pages (Seb, 3/12). */}
          {italie ? <button aria-label="3BMeteo de la commune au centre de la carte" data-help="3BMeteo de la commune la plus proche"
            onClick={() => { const c = map.getCenter(); void troisBMeteoUrl(c.lat, c.lng).then(ouvrirDansAppli); }}><MeteoIcon /> 3BMeteo</button>
          : <button aria-label="Météo-France de la commune au centre de la carte" data-help="Météo-France de la commune la plus proche"
            onClick={() => { const c = map.getCenter(); void meteoFranceUrl(c.lat, c.lng).then(ouvrirDansAppli); }}>Météo-France</button>}
          <button aria-label="Bulletins avalanche, massif au centre de la carte en premier" data-help="Bulletins avalanche Météo-France par zone et par massif"
          onClick={() => { const c = map.getCenter(); setBulletins({ ici: massifBera(c.lat, c.lng), centre: { lat: c.lat, lon: c.lng } }); }}><AvalancheIcon /> Avalanche</button>
      </div>
    </div>
  );
}
