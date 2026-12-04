import { useEffect, useMemo, useRef, useState } from 'react';
import { type Bike, byDistance, C2C_ATTRIBUTION, fetchRoutes, fetchSheet, formatDurations, savedSheet,
  type C2cActivity, type C2cRoute, type C2cSheet } from './topos/c2c';
import { balisage, fetchBalises, komootLink, loadHiddenNiveaux, niveauNom, OSM_ATTRIBUTION, toggleNiveau, type Niveau } from './topos/balises';
import { fetchGeotrek, GEOTREK_ATTRIBUTION } from './topos/geotrek';
import { cleItineraire, NoteListe, NotesFiche, useNotes } from './topos/NotesItineraire';
import { fetchOtherSheet, loadHiddenSources, savedOtherSheet, SOURCES, srcAttribution, srcKey, srcLabel, srcLink,
  toggleSource } from './topos/sources';
import type { LonLat } from './trails/osmTrails';
import { searchPlaces, type Place } from './search';
import { fetchVgpx, VGPX_ATTRIBUTION } from './topos/visugpx';
import { LiensCourse } from './LiensCourse';
import { noterEcran, useEcranRecu } from './buddies/ecranMontre';
import { montre } from './topos/couleurs';

const km = (m: number) => `${(m / 1000).toFixed(1).replace('.', ',')} km`;
const LIST_KEY = (act: C2cActivity) => `c2cListe:${act}`;

/**
 * Une source passant par le relais (VisuGPX, Geotrek) : sa liste, gardée sur le téléphone pour le hors ligne,
 * et un message si elle ne répond pas (les autres sources s'affichent quand même).
 */
function useRelaySource(name: string, storeKey: string, load: () => Promise<C2cRoute[]>, deps: unknown[]) {
  const [list, setList] = useState<C2cRoute[] | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    let live = true;
    setList(null); setMsg('');
    load().then((r) => {
      if (!live) return;
      setList(r);
      try { localStorage.setItem(storeKey, JSON.stringify(r)); } catch { /* plein */ }
    }).catch((e) => {
      if (!live) return;
      try {
        const saved = JSON.parse(localStorage.getItem(storeKey) ?? 'null') as C2cRoute[] | null;
        if (saved) { setList(saved); setMsg(`📴 ${name} : dernière liste chargée.`); return; }
      } catch { /* rien */ }
      setList([]); setMsg(`${name} indisponible : ${(e as Error).message}`);
    });
    return () => { live = false; };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return [list, msg] as const;
}

/**
 * Zone cherchée : l'écran affiché à l'ouverture, pour toutes les sources (Seb, 2/12 : la liste et la carte donnent
 * le même nombre). VisuGPX et Geotrek répondent autour du centre (25 km, carré de 50 km) : on garde les itinéraires
 * qui passent dans l'écran, même pour un bout (départ dedans, ou tracé qui y entre).
 */
export function searchArea(b: [number, number, number, number]) {
  const lat = (b[1] + b[3]) / 2;
  const w = Math.round((b[2] - b[0]) * 111.32 * Math.cos((lat * Math.PI) / 180));
  const h = Math.round((b[3] - b[1]) * 111.32);
  // Limites des services : VisuGPX 1000 demandes / jour (doc de l'API) ; Camptocamp et Geotrek n'en annoncent pas.
  return `l'écran, ${w} × ${h} km (itinéraires qui y passent ; VisuGPX : 25 km autour du centre au plus, 1000 demandes par jour)`;
}

/** Point (départ d'un itinéraire, point d'un tracé) dans le cadre [ouest, sud, est, nord]. */
export const inBox = (r: { lon: number; lat: number }, b: [number, number, number, number]) =>
  r.lon >= b[0] && r.lon <= b[2] && r.lat >= b[1] && r.lat <= b[3];

/** Distance (km) du départ au cadre ; 0 s'il est dedans. */
export function kmToBox(r: { lon: number; lat: number }, b: [number, number, number, number]) {
  const dx = Math.max(b[0] - r.lon, 0, r.lon - b[2]) * 111.32 * Math.cos((r.lat * Math.PI) / 180);
  const dy = Math.max(b[1] - r.lat, 0, r.lat - b[3]) * 111.32;
  return Math.hypot(dx, dy);
}

/** Départ hors de l'écran mais assez près pour que le tracé y entre : à moins de la moitié de la longueur (10 km si inconnue). */
export const mayCross = (r: { lon: number; lat: number; lengthM: number | null }, b: [number, number, number, number]) =>
  !inBox(r, b) && kmToBox(r, b) <= (r.lengthM != null ? r.lengthM / 2000 : 10);

/** Tracés vérifiés par recherche (départ hors de l'écran) : les plus proches de l'écran, pour ménager VisuGPX (1000 / jour). */
export const CROSS_CHECKS = 100;

type Box = [number, number, number, number];
/**
 * « 🔍 Rechercher ici » (façon Komoot) : la carte montre-t-elle encore la zone déjà cherchée ?
 * Non dès que le centre sort du rectangle cherché, ou qu'on a assez dézoomé pour voir plus du double de sa surface.
 */
export function isCovered(searched: Box, view: Box) {
  const cx = (view[0] + view[2]) / 2, cy = (view[1] + view[3]) / 2;
  const area = (b: Box) => (b[2] - b[0]) * (b[3] - b[1]);
  return cx >= searched[0] && cx <= searched[2] && cy >= searched[1] && cy <= searched[3] && area(view) <= 2 * area(searched);
}

/** Ligne d'infos d'un itinéraire : cotation, dénivelé, longueur, altitude max. */
export function routeInfo(r: C2cRoute) {
  return [r.rating, r.heightUpM != null ? `D+ ${r.heightUpM} m` : '', r.lengthM ? km(r.lengthM) : '',
    r.elevMaxM != null ? `${r.elevMaxM} m max` : '', formatDurations(r.durations)].filter(Boolean).join(' · ');
}

/**
 * 🥾 / 🚵 Itinéraires Camptocamp de l'écran affiché, sur le modèle des sorties skitour : liste puis fiche.
 * Pas de filtre de date (en rando et en VTT on veut tous les topos) : du plus proche au plus loin du centre
 * de l'écran. La dernière liste et les fiches ouvertes sont gardées sur le téléphone (hors ligne).
 * « 🗺 Sur la carte » ajoute le tracé à Mes traces (profil, type de chemin, ▶ Commencer, 📶 Hors ligne).
 * Les circuits VisuGPX (par le relais du VPS, qui garde la clé) et les itinéraires Geotrek (parcs, départements)
 * s'ajoutent à la même liste, présentés pareil et marqués de leur source (« VisuGPX », « Geotrek · Écrins »).
 */
export function C2cPanel({ act, bike, ski, bbox, center, onRoutes, onLoading, onPlace, pick, onShowLine, onMap, hidden, onClose, password, seuils, caches = [] }: {
  /** Couleurs de longueur cachées dans la légende de la carte (Seb, 4/12) : cachées aussi dans la liste. */
  seuils?: [number, number, number]; caches?: number[];
  /** Recherche en cours (toutes sources) : le bouton « Rechercher ici » de la carte clignote. */
  onLoading?: (loading: boolean) => void;
  /** Lieu choisi sous le champ de recherche (comme la loupe 🔍) : la recherche des itinéraires s'y déplace. */
  onPlace?: (p: Place) => void;
  /** Mot de passe du relais (VisuGPX, Geotrek). */
  password: string;
  /** Mode vélo : 🚵 VTT (Camptocamp, VisuGPX, Geotrek), 🚴 route ou 🚲 gravel (VisuGPX, Geotrek). */
  bike?: Bike;
  act: C2cActivity;
  /** ⛷ Ski de rando : seulement les itinéraires balisés d'OpenStreetMap (les sorties Skitour restent à part). */
  ski?: boolean;
  /** Cadre de l'écran affiché quand le panneau s'ouvre, et son centre (tri par distance). */
  bbox: [number, number, number, number]; center: LonLat;
  /** Itinéraires trouvés : un point chacun sur la carte. */
  onRoutes: (r: C2cRoute[]) => void;
  /** Itinéraire touché sur la carte : sa fiche s'ouvre. */
  pick: { id: number } | null;
  onShowLine: (s: C2cSheet) => void; onClose: () => void;
  /** 🗺 à droite du titre : les itinéraires tracés sur la carte (le panneau se cache). */
  onMap: () => void; hidden: boolean;
}) {
  const icon = ski ? '⛷' : act === 'hiking' ? '🥾' : bike === 'route' ? '🚴' : bike === 'gravel' ? '🚲' : '🚵';
  const what = ski ? 'Ski de rando' : act === 'hiking' ? 'Randos' : bike === 'route' ? 'Vélo de route' : bike === 'gravel' ? 'Gravel' : 'Itinéraires VTT';
  /** Camptocamp n'a pas de vélo de route ni de gravel : pastille masquée dans ces modes. */
  const withC2c = !ski && (!bike || bike === 'vtt');
  const [routes, setRoutes] = useState<C2cRoute[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState<C2cSheet | C2cRoute | null>(null);
  const [sheetMsg, setSheetMsg] = useState('');

  useEffect(() => {
    let live = true;
    setBusy(true); setError(''); setOffline(false);
    if (!withC2c) { setRoutes(null); setBusy(false); return; }
    fetchRoutes(bbox, act).then((r) => {
      if (!live) return;
      setRoutes(r);
      try { localStorage.setItem(LIST_KEY(act), JSON.stringify(r)); } catch { /* plein */ }
    }).catch((e) => {
      if (!live) return;
      try {
        const saved = JSON.parse(localStorage.getItem(LIST_KEY(act)) ?? 'null') as C2cRoute[] | null;
        if (saved) { setRoutes(saved); setOffline(true); return; }
      } catch { /* rien */ }
      setError(`Camptocamp injoignable (pas de réseau ?) : ${(e as Error).message}`);
    }).finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [bbox, act]); // eslint-disable-line react-hooks/exhaustive-deps
  const velo = act === 'mountain_biking';
  const [vgpx, vgpxMsg] = useRelaySource('VisuGPX', `vgpxListe:${act}`, () => (ski ? Promise.resolve([]) : fetchVgpx(center, velo, password)), [bbox, act, ski]);
  const [geotrek, geotrekMsg] = useRelaySource('Geotrek', `geotrekListe:${act}`, () => (ski ? Promise.resolve([]) : fetchGeotrek(center, velo, password)), [bbox, act, ski]);
  // Itinéraires balisés OSM (Seb, 4/12) : le serveur ne renvoie que ceux qui passent dans l'écran.
  const [balises, balisesMsg] = useRelaySource('Itinéraires balisés', `balisesListe:${ski ? 'ski' : act}`,
    () => (bike === 'gravel' ? Promise.resolve([]) : fetchBalises(bbox, center, ski ? 'ski' : velo ? 'velo' : 'rando', password)), [bbox, act, ski, bike]);
  const all = useMemo(() => (routes || vgpx || geotrek || balises ? [...(routes ?? []), ...(vgpx ?? []), ...(geotrek ?? []), ...(balises ?? [])] : null),
    [routes, vgpx, geotrek, balises]);

  const [hiddenSrc, setHiddenSrc] = useState(loadHiddenSources);
  const [hiddenNiv, setHiddenNiv] = useState(loadHiddenNiveaux);
  // Le champ cherche aussi les lieux (même service que la loupe 🔍) : un lieu touché déplace la recherche.
  const [places, setPlaces] = useState<Place[]>([]);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 3 || !onPlace) { setPlaces([]); return; }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      searchPlaces(t, ctrl.signal).then((r) => setPlaces(r.slice(0, 5))).catch(() => setPlaces([]));
    }, 400);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  // Itinéraires VisuGPX / Geotrek partis hors de l'écran : on télécharge le tracé (gardé sur le téléphone) et on garde
  // ceux qui entrent dans l'écran, même pour un bout (Seb, 2/12). Camptocamp cherche déjà dans l'écran.
  const cross = useRef({ bbox, done: new Set<number>() });
  const [crossIds, setCrossIds] = useState<number[]>([]);
  const [crossBusy, setCrossBusy] = useState(0);
  useEffect(() => { cross.current = { bbox, done: new Set() }; setCrossIds([]); setCrossBusy(0); }, [bbox]);
  useEffect(() => {
    const c = cross.current;
    const todo = (all ?? []).filter((r) => r.src && r.src !== 'osm' && !c.done.has(r.id) && (!bike || r.bike === bike) && mayCross(r, bbox))
      .sort((x, y) => kmToBox(x, bbox) - kmToBox(y, bbox)).slice(0, Math.max(0, CROSS_CHECKS - c.done.size));
    if (!todo.length) return;
    todo.forEach((r) => c.done.add(r.id));
    setCrossBusy((n) => n + 1);
    const next = async (): Promise<void> => {
      const r = todo.shift();
      if (!r || cross.current !== c) return;
      const s = await fetchOtherSheet(r, password).catch(() => null);
      if (s && cross.current === c && s.line.some((p) => inBox(p, bbox))) setCrossIds((x) => [...x, r.id]);
      return next();
    };
    void Promise.all([next(), next(), next(), next()]).finally(() => { if (cross.current === c) setCrossBusy((n) => n - 1); });
  }, [all, bbox]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Itinéraires du mode (🚵 VTT, 🚴 route, 🚲 gravel) qui passent dans l'écran, toutes sources : comptés sur les pastilles. */
  const ofMode = useMemo(() => (all ?? []).filter((r) => (!bike || (r.src ? r.bike : 'vtt') === bike)
    && (!r.src || r.src === 'osm' || inBox(r, bbox) || crossIds.includes(r.id))), [all, bike, bbox, crossIds]);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return byDistance(ofMode.filter((r) => (!t || r.title.toLowerCase().includes(t)) && !hiddenSrc.includes(srcKey(r))
      && !(r.niveau && hiddenNiv.includes(r.niveau))), center);
  }, [ofMode, q, center, hiddenSrc, hiddenNiv]);
  const loading = busy || vgpx == null || geotrek == null || balises == null || crossBusy > 0;
  const baliseAct = ski ? 'ski' : velo ? 'velo' : 'rando';
  useEffect(() => onLoading?.(loading), [loading]); // eslint-disable-line react-hooks/exhaustive-deps
  // Sur la carte, seulement ceux du mode (🚵 VTT, 🚴 route, 🚲 gravel).
  useEffect(() => onRoutes(rows.map((x) => x.r)), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  // ⭐ Étoiles des itinéraires de la liste (Seb, 4/12).
  const notes = useNotes(useMemo(() => rows.map((x) => x.r), [rows]));
  const liste = useMemo(() => (seuils ? rows.filter((x) => montre(x.r.lengthM, seuils, caches)) : rows), [rows, seuils, caches]);

  const open = (r: C2cRoute) => {
    setSheetMsg('');
    if (r.src) {
      setSheet(savedOtherSheet(r) ?? { ...r, summary: '' });
      fetchOtherSheet(r, password).then(setSheet).catch((e) => setSheetMsg(`Tracé indisponible : ${(e as Error).message}`));
      return;
    }
    setSheet(savedSheet(r.id) ?? r);
    fetchSheet(r.id).then(setSheet).catch((e) => setSheetMsg(`Fiche complète indisponible (pas de réseau ?) : ${(e as Error).message}`));
  };
  useEffect(() => {
    const r = pick ? all?.find((x) => x.id === pick.id) : null;
    if (r) open(r);
  }, [pick]); // eslint-disable-line react-hooks/exhaustive-deps
  // 🗺 Montrer ma carte (Seb, 2/12) : ma fiche ouverte part chez ceux qui suivent ; je suis : la sienne s'ouvre.
  useEffect(() => { noterEcran({ ficheIti: sheet?.id ?? null }); }, [sheet?.id]);
  useEffect(() => () => noterEcran({ ficheIti: null }), []);
  const recu = useEcranRecu();
  useEffect(() => {
    if (!recu) return;
    const id = recu.ficheIti ?? null;
    if (id === (sheet?.id ?? null)) return;
    if (id == null) { setSheet(null); return; }
    const r = all?.find((x) => x.id === id);
    if (r) open(r);
  }, [recu?.ficheIti, all]); // eslint-disable-line react-hooks/exhaustive-deps

  if (hidden) return null;
  if (sheet) {
    const full = 'line' in sheet ? sheet : null;
    const desc = full?.description || (sheet.src ? sheet.vdesc : '');
    return (
      <div className="ski-page">
        <div className="travel-head"><button onClick={() => setSheet(null)}>← Liste</button>
          <button className="close" onClick={onClose} aria-label="Fermer">✕</button></div>
        <div className="ski-title"><h2>{sheet.title}</h2></div>
        <p className="ski-meta">{sheet.src === 'osm' && sheet.niveau && baliseAct === 'rando' && <Drapeau n={sheet.niveau} />}{routeInfo(sheet)}</p>
        {sheetMsg && <p className="hint">{sheetMsg}</p>}
        {sheet.summary && <p className="ski-text"><b>{sheet.summary}</b></p>}
        {desc && <><h3>Description</h3><p className="ski-text">{desc}</p></>}
        <div className="row">
          <button className="primary" disabled={!full?.line.length} onClick={() => full && onShowLine(full)}>🗺 Sur la carte</button>
          {srcLink(sheet).url && <button onClick={() => window.open(srcLink(sheet).url, '_system')}>{srcLink(sheet).label}</button>}
          <button onClick={() => window.open(komootLink(sheet.lat, sheet.lon, 13), '_system')}><IconeLien /> Voir sur Komoot</button>
        </div>
        {full && !full.line.length && <p className="hint">Pas de tracé pour cet itinéraire.</p>}
        <NotesFiche route={sheet} />
        <LiensCourse lat={sheet.lat} lon={sheet.lon} altitude={sheet.elevMaxM} />
        <p className="hint">{srcAttribution(sheet)}</p>
      </div>
    );
  }

  return (
    <div className="ski-page">
      <div className="travel-head"><b className="ski-head-title">{icon} {what}
        <button className="ski-map-btn" onClick={onMap} aria-label="Itinéraires tracés sur la carte">🗺</button></b>
        <button className="close" onClick={onClose} aria-label="Fermer">✕</button></div>
      <input type="search" placeholder="Chercher un nom ou un lieu" value={q} onChange={(e) => setQ(e.target.value)} />
      {places.length > 0 && (
        <ul className="search-results">
          {places.map((p, i) => (
            <li key={i}><button onClick={() => { setQ(''); setPlaces([]); onPlace?.(p); }}>
              <b>📍 {p.label}</b><span>{p.detail} · chercher les itinéraires ici</span></button></li>
          ))}
        </ul>
      )}
      <div className="src-chips">
        {SOURCES.filter((x) => (x.key !== 'c2c' || withC2c) && (!ski || x.key === 'osm') && (x.key !== 'osm' || bike !== 'gravel')).map((x) => (
          <button key={x.key} className={hiddenSrc.includes(x.key) ? '' : 'on'} aria-pressed={!hiddenSrc.includes(x.key)}
            onClick={() => setHiddenSrc((h) => toggleSource(h, x.key))}>
            {hiddenSrc.includes(x.key) ? '○' : '✓'} {x.name} {ofMode.filter((r) => srcKey(r) === x.key).length}
          </button>
        ))}
      </div>
      {!ski && !hiddenSrc.includes('osm') && ofMode.some((r) => r.src === 'osm') && <div className="src-chips niveaux">
        {([1, 2, 3] as Niveau[]).map((n) => (
          <button key={n} className={hiddenNiv.includes(n) ? '' : 'on'} aria-pressed={!hiddenNiv.includes(n)}
            onClick={() => setHiddenNiv((h) => toggleNiveau(h, n))}>
            {hiddenNiv.includes(n) ? '○' : '✓'} {niveauNom(n, baliseAct, true)} {ofMode.filter((r) => r.src === 'osm' && r.niveau === n).length}
          </button>
        ))}
      </div>}
      {busy && <p className="hint">Recherche des itinéraires de l'écran…</p>}
      {error && <p className="error">{error}</p>}
      {offline && <p className="hint">📴 Hors ligne : dernière liste chargée.</p>}
      {(vgpx == null || geotrek == null) && <p className="hint">Recherche des circuits VisuGPX et Geotrek…</p>}
      {vgpxMsg && <p className="hint">{vgpxMsg}</p>}
      {geotrekMsg && <p className="hint">{geotrekMsg}</p>}
      {balises == null && <p className="hint">Recherche des itinéraires balisés…</p>}
      {balisesMsg && <p className="hint">{balisesMsg}</p>}
      {all && !busy && <p className="hint">{liste.length} itinéraire{liste.length > 1 ? 's' : ''}{liste.length < rows.length ? ` sur ${rows.length}` : ''}, toutes dates, du plus proche au plus loin du centre de l'écran.</p>}
      <p className="hint">Zone cherchée : {searchArea(bbox)}.</p>
      <table className="ski-table">
        <tbody>
          {liste.map(({ r, d }) => (
            <tr key={r.id} onClick={() => open(r)}>
              <td>{km(d)}</td>
              <td><b>{r.title}</b><br /><small>{r.src === 'osm' && r.niveau && baliseAct === 'rando' && <Drapeau n={r.niveau} />}
                {[srcLabel(r), routeInfo(r)].filter(Boolean).join(' · ')}</small>
                {notes[cleItineraire(r)] && <><br /><NoteListe n={notes[cleItineraire(r)]} /></>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">Données {ski ? '' : `${C2C_ATTRIBUTION}. ${VGPX_ATTRIBUTION}. ${GEOTREK_ATTRIBUTION}. `}{OSM_ATTRIBUTION}.</p>
    </div>
  );
}

/** Petit drapeau aux couleurs du balisage (GR blanc et rouge, GR de Pays jaune et rouge, PR jaune). */
function Drapeau({ n }: { n: Niveau }) {
  const [haut, bas] = balisage(n);
  return <span className="drapeau" style={{ background: `linear-gradient(${haut} 0 50%, ${bas} 50%)` }} aria-hidden="true" />;
}

/** Icône au trait « ouvrir ailleurs » (flèche qui sort d'un cadre). */
export function IconeLien() {
  return <svg className="icone-lien" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>;
}

/**
 * Topo d'une trace venue d'un itinéraire trouvé (Seb, 2/12) : « 📖 Topo » du menu de la trace.
 * Même fiche que dans la liste, sans « Sur la carte » (la trace y est déjà) ; gardée sur le téléphone.
 */
export function C2cTopo({ route, password, onClose }: { route: C2cRoute; password: string; onClose: () => void }) {
  const [sheet, setSheet] = useState<C2cSheet | C2cRoute>(() => (route.src ? savedOtherSheet(route) : savedSheet(route.id)) ?? route);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    (route.src ? fetchOtherSheet(route, password) : fetchSheet(route.id)).then(setSheet)
      .catch((e) => setMsg(`Fiche complète indisponible (pas de réseau ?) : ${(e as Error).message}`));
  }, [route.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const desc = ('line' in sheet ? sheet.description : '') || (sheet.src ? sheet.vdesc : '');
  return (
    <div className="ski-page">
      <div className="travel-head"><b className="ski-head-title">📖 Topo</b>
        <button className="close" onClick={onClose} aria-label="Fermer le topo">✕</button></div>
      <div className="ski-title"><h2>{sheet.title}</h2></div>
      <p className="ski-meta">{routeInfo(sheet)}</p>
      {msg && <p className="hint">{msg}</p>}
      {sheet.summary && <p className="ski-text"><b>{sheet.summary}</b></p>}
      {desc && <><h3>Description</h3><p className="ski-text">{desc}</p></>}
      {srcLink(sheet).url && <div className="row"><button onClick={() => window.open(srcLink(sheet).url, '_system')}>{srcLink(sheet).label}</button></div>}
      <NotesFiche route={sheet} />
      <LiensCourse lat={sheet.lat} lon={sheet.lon} altitude={sheet.elevMaxM} />
      <p className="hint">{srcAttribution(sheet)}</p>
    </div>
  );
}
