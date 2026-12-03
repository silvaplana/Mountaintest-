import { useEffect, useMemo, useState } from 'react';
import { fetchList, fetchMassifs, linkText, fetchSheet, filterRows, groupMassifs, readList, readMassifs, sheetPhotos, savedSheet, shortDate, topoId,
  type Massif, type Outing, type OutingRow, type SkiPhoto, type OutingSheet, type SavedList, type TopoSheet } from './ski/skitour';

import { LIMITS, MASSIF_GROUPS } from './ski/massifs';
import { PhotosZoom } from './PhotosZoom';
import { storedPhoto } from './ski/photoStore';
import { App as CapApp } from '@capacitor/app';
import { TopoView } from './TopoView';
import { LiensCourse } from './LiensCourse';
import { BbText } from './ski/bbcode';
import { SkiTabs, type SkiMode } from './SkiTabs';
import { noterEcran, useEcranRecu } from './buddies/ecranMontre';
import { estC2c, estZoneItalie, fetchSortieC2c, fetchSortiesItalie, GROUPE_ITALIE, savedSortieC2c, sommetDuTitre, ZONES_ITALIE } from './ski/c2cSki';
import { Ailleurs } from './Ailleurs';

/** Une photo : la copie gardée sur le téléphone si elle existe, sinon celle de skitour.fr. */
function Photo({ p, onOpen }: { p: SkiPhoto; onOpen?: () => void }) {
  const [src, setSrc] = useState(p.url);
  useEffect(() => {
    let url: string | null = null, live = true;
    void storedPhoto(p.url).then((u) => { url = u; if (live && u) setSrc(u); });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [p.url]);
  return <img src={src} alt={p.legende || `Photo de ${p.auteur}`} loading="lazy" onClick={onOpen} />;
}

/**
 * ⛷💬 : sorties skitour.fr en texte, comme sur le site : tableau date / titre / auteurs, puis la fiche
 * (massif, départ, sommet, orientation, dénivelé, ski, conditions, neige, récit). Liste et fiches gardées hors ligne.
 */
export function SkiTextPanel({ password, start, onShowOnMap, onOpenMap, onMode, onClose, onTopoOnMap }: {
  /** « 🗺 Sur la carte » d'un topo ouvert depuis la fiche. */
  onTopoOnMap?: (t: TopoSheet) => void;
  /** Onglets en haut (Sorties, Carte sorties, Topos, Carte topos). */
  onMode?: (m: SkiMode) => void;
  password: string;
  /** Fiche à ouvrir tout de suite (sortie choisie sur la carte) ; « ← » ferme alors le panneau. */
  start?: OutingRow;
  /** Montre la sortie sur la carte de l'appli, centrée sur un point (départ ou sommet) s'il est donné. */
  onShowOnMap: (o: Outing, at?: [number, number]) => void; onClose: () => void;
  /** 🗺 à droite du titre : recherche des sorties sur la carte (écran affiché). */
  onOpenMap?: () => void;
}) {
  const [jours, setJours] = useState(() => { try { return Number(localStorage.getItem('skitourTexteJours')) || 14; } catch { return 14; } });
  const [list, setList] = useState<SavedList | null>(readList);
  const [offline, setOffline] = useState(false);
  const [low, setLow] = useState(false); // fiche réduite à une barre en bas
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState<OutingSheet | null>(null);
  const [sheetRow, setSheetRow] = useState<OutingRow | null>(null);
  const [sheetMsg, setSheetMsg] = useState('');
  const [big, setBig] = useState<number | null>(null);
  // Topo ouvert depuis une fiche (lu dans l'appli, gardé hors ligne).
  const [topoOpen, setTopoOpen] = useState<{ id: number; nom: string; url: string } | null>(null);
  const openTopo = (l: { nom: string; url: string }) => {
    const id = topoId(l.url);
    if (id == null) window.open(l.url, '_system'); else setTopoOpen({ id, nom: l.nom, url: l.url });
  };
  // Photo en grand : le bouton retour d'Android la ferme (sans quitter l'appli).
  useEffect(() => {
    if (big == null) return;
    let sub: { remove: () => void } | null = null, live = true;
    void CapApp.addListener('backButton', () => setBig(null)).then((h) => { if (live) sub = h; else void h.remove(); }).catch(() => { /* web */ });
    return () => { live = false; sub?.remove(); };
  }, [big]);
  // Massifs choisis (vide = tous), retenus d'une fois sur l'autre, comme la disquette du site.
  const [massifs, setMassifs] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('skitourMassifs') ?? '[]'); } catch { return []; } });
  const [picking, setPicking] = useState(false);
  // Liste des massifs de skitour (relais), sinon celle gardée, sinon celle du site recopiée dans massifs.ts.
  const [allMassifs, setAllMassifs] = useState<Massif[]>(readMassifs);
  useEffect(() => { fetchMassifs(password).then((m) => { if (m.length) setAllMassifs(m); }).catch(() => { /* hors ligne */ }); }, [password]);
  // Zones italiennes (Camptocamp) en dernier groupe, après les massifs skitour.
  const groups: [string, string[]][] = [...(allMassifs.length ? groupMassifs(allMassifs) : MASSIF_GROUPS), [GROUPE_ITALIE, ZONES_ITALIE.map(([n]) => n)]];
  const frMassifs = massifs.filter((n) => !estZoneItalie(n));
  const ids = frMassifs.map((n) => allMassifs.find((m) => m.nom === n)?.id).filter((i): i is number => i != null);
  // Un massif sans identifiant connu : on demande tout et on filtre ici par nom.
  const idsKey = ids.length === frMassifs.length ? ids.join(',') : '';
  // Rien à demander à skitour quand on n'a choisi que des zones italiennes.
  const sansSkitour = massifs.length > 0 && frMassifs.length === 0;
  // Sorties Camptocamp des zones italiennes choisies (toutes si « Tous »), gardées pour le hors ligne.
  const zones = massifs.length ? massifs.filter(estZoneItalie) : ZONES_ITALIE.map(([n]) => n);
  const zonesKey = zones.join('|');
  const [c2c, setC2c] = useState<OutingRow[]>([]);
  useEffect(() => {
    let live = true;
    if (!zonesKey) { setC2c([]); return; }
    const k = `${jours}:${zonesKey}`;
    fetchSortiesItalie(jours, zonesKey.split('|'))
      .then((l) => { if (!live) return; setC2c(l); try { localStorage.setItem('c2cSkiListe', JSON.stringify({ k, l })); } catch { /* plein */ } })
      .catch(() => {
        if (!live) return;
        try { const v = JSON.parse(localStorage.getItem('c2cSkiListe') ?? 'null'); setC2c(v?.k === k ? v.l : []); } catch { setC2c([]); }
      });
    return () => { live = false; };
  }, [jours, zonesKey]);
  const toggleMassif = (m: string) => setMassifs((l) => {
    const n = l.includes(m) ? l.filter((x) => x !== m) : [...l, m];
    try { localStorage.setItem('skitourMassifs', JSON.stringify(n)); } catch { /* ignoré */ }
    return n;
  });

  useEffect(() => {
    let live = true;
    if (sansSkitour) { setList({ jours, t: Date.now(), sorties: [] }); setBusy(false); setError(''); setOffline(false); return; }
    setBusy(true); setError(''); setOffline(false);
    fetchList(jours, idsKey ? idsKey.split(',').map(Number) : [], password)
      .then((l) => { if (live) setList(l); })
      .catch((e) => {
        if (!live) return;
        const saved = readList();
        if (saved) { setList(saved); setOffline(true); } else setError(`Liste impossible : ${e instanceof TypeError ? 'pas de réseau' : (e as Error).message}`);
      })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [jours, password, idsKey, sansSkitour]);

  useEffect(() => { if (start) open(start); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Heure de la liste reçue (date si ce n'est pas aujourd'hui) : on voit tout de suite si elle est à jour.
  const listTime = (t: number) => new Date(t).toDateString() === new Date().toDateString()
    ? new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const rows = useMemo(() => filterRows([...(list?.sorties ?? []), ...c2c].sort((a, b) => b.date - a.date).filter((o) => !massifs.length || massifs.includes(o.massif)), q), [list, c2c, q, massifs]);

  const open = (o: OutingRow) => {
    setSheetRow(o); setSheetMsg(''); setTopoOpen(null);
    const c = estC2c(o.id);
    const saved = c ? savedSortieC2c(o.id) : savedSheet(o.id);
    setSheet(saved);
    if (!saved) setSheetMsg('Chargement de la sortie…');
    (c ? fetchSortieC2c(o) : fetchSheet(o.id, password))
      .then((f) => { setSheet(f); setSheetMsg(''); })
      .catch((e) => setSheetMsg(saved ? '📴 Hors ligne : fiche gardée sur le téléphone.'
        : `Fiche impossible : ${e instanceof TypeError ? 'pas de réseau' : (e as Error).message}`));
  };

  // 🗺 Montrer ma carte (Seb, 2/12) : ma fiche et mes filtres partent chez ceux qui suivent ; je suis : les siens.
  useEffect(() => { noterEcran({ sortie: sheetRow, massifs, jours }); }, [sheetRow, massifs, jours]);
  useEffect(() => () => noterEcran({ sortie: null }), []);
  const recu = useEcranRecu();
  const filtresRecus = recu ? JSON.stringify([recu.massifs, recu.jours]) : '';
  useEffect(() => {
    // Ses filtres, sans les garder ; quand je ne suis plus, je retrouve les miens.
    try {
      setMassifs(recu?.massifs ?? JSON.parse(localStorage.getItem('skitourMassifs') ?? '[]'));
      setJours(recu?.jours ?? (Number(localStorage.getItem('skitourTexteJours')) || 14));
    } catch { /* ignoré */ }
  }, [filtresRecus]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!recu || start) return;
    const s = recu.sortie ?? null;
    if ((s?.id ?? null) === (sheetRow?.id ?? null)) return;
    if (s) open(s); else { setSheetRow(null); setSheet(null); setBig(null); setTopoOpen(null); }
  }, [recu?.sortie?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (sheetRow) {
    const f = sheet;
    // Point de la sortie : celui de la fiche, sinon celui de la carte (la fiche n'en a pas toujours, sommets sans coordonnées).
    const o = f ? { ...f, lat: f.lat ?? sheetRow.lat, lon: f.lon ?? sheetRow.lon, parking: f.parking ?? sheetRow.parking } : sheetRow;
    const go = (url: string) => { if (url) window.open(url, '_system'); };
    const onMap = (at?: [number, number]) => {
      if (o.lat != null && o.lon != null) onShowOnMap({ ...o, lat: o.lat, lon: o.lon, auteur: o.auteurs, conditions: f?.conditions ?? '' }, at);
    };
    const L = f?.liens;
    // Nom : lien vers la page skitour.fr (comme sur le site). Départ et sommet ont aussi « 🗺 Carte » : la carte de l'appli,
    // centrée sur leur point.
    const link = (l: { nom: string; url: string; altitude?: number | null; lat?: number | null; lon?: number | null }, onAppMap: boolean, k?: number, near?: { lat: number; lon: number } | null) => {
      // Sans coordonnées propres : le parking pour le départ, le point de la sortie pour un sommet.
      const isTopo = !onAppMap && topoId(l.url) != null;
      const at: [number, number] | undefined = l.lat != null && l.lon != null ? [l.lon, l.lat] : near ? [near.lon, near.lat] : undefined;
      return (<span key={k ?? l.url} className="ski-link">
        {l.url ? <a href={l.url} onClick={(e) => { e.preventDefault(); if (isTopo) openTopo(l); else go(l.url); }}>{linkText(l)}</a> : linkText(l)}
        {onAppMap && o.lat != null && <button className="ski-pin" onClick={() => onMap(at)} aria-label={`${l.nom} sur la carte`}>🗺 Carte</button>}
      </span>);
    };
    // Départ : lien Google Maps (itinéraire jusqu'au parking), à la place de « 🗺 Carte ».
    const gmaps = (l: { nom: string; lat?: number | null; lon?: number | null }, near?: { lat: number; lon: number } | null) => {
      const p = l.lat != null && l.lon != null ? { lat: l.lat, lon: l.lon } : near;
      return p ? `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${l.nom} ${o.massif}`)}`;
    };
    const depart = (l: { nom: string; url: string; altitude?: number | null; lat?: number | null; lon?: number | null }) => (<span className="ski-link">
      {l.url ? <a href={l.url} onClick={(e) => { e.preventDefault(); go(l.url); }}>{linkText(l)}</a> : linkText(l)}
      <button className="ski-pin" onClick={() => go(gmaps(l, o.parking))} aria-label={`${l.nom} dans Google Maps`}>🚗 Google Maps</button>
    </span>);
    const info: [string, React.ReactNode][] = [
      ['Massif', o.massif],
      ['Départ', L?.depart ? depart(L.depart) : f?.depart ?? ''],
      [L?.topos_trouves ? `Topo${L.topos.length > 1 ? 's' : ''} du sommet` : `Topo${(L?.topos.length ?? 0) > 1 ? 's' : ''} associé${(L?.topos.length ?? 0) > 1 ? 's' : ''}`, L?.topos.length ? L.topos.map((t, k) => link(t, false, k)) : f?.topos.join(', ') ?? ''],
      [`Sommet${(L?.sommets.length ?? 0) > 1 ? 's' : ''} associé${(L?.sommets.length ?? 0) > 1 ? 's' : ''}`,
        L?.sommets.length ? L.sommets.map((t, k) => link(t, true, k)) : f?.sommets.length ? f.sommets.join(', ') : o.sommet + (o.altitude ? ` (${o.altitude} m)` : '')],
      ['Orientation', o.orientation], ['Dénivelé', o.denivele ? `${o.denivele} m` : ''], ['Ski', o.dif_ski ? String(o.dif_ski) : ''],
      ['Exposition', f?.exposition ?? ''], ['Skiabilité', f?.skiabilite ?? ''],
    ];
    const photos = sheetPhotos(f);
    if (topoOpen) return <TopoView topo={topoOpen} password={password} backLabel="Sortie" onBack={() => setTopoOpen(null)} onClose={onClose} onMap={onTopoOnMap} />;
    return (
      <div className={`ski-page${low ? ' low' : ''}`}>
        {/* ▾ réduit la fiche à une barre en bas (titre, ▴, ✕) pour revoir la carte ; ▴ la remet ; ✕ la ferme. */}
        <div className="travel-head">{low || start ? <b className="ski-low-title">{low ? o.titre : ''}</b>
          : <button onClick={() => { setSheetRow(null); setSheet(null); setBig(null); setTopoOpen(null); }}>← Liste</button>}
          <span className="head-btns">
            <button onClick={() => setLow(!low)} aria-label={low ? 'Agrandir la fiche' : 'Réduire la fiche'}>{low ? '▴' : '▾'}</button>
            <button onClick={onClose} aria-label="Fermer">✕</button></span></div>
        {!low && <>
        {/* En-tête façon skitour.fr : titre et étoiles dans un cadre, puis date et auteurs. */}
        <div className="ski-title"><h2>{o.titre}</h2>{o.etoiles ? <div className="ski-stars">{'★'.repeat(o.etoiles)}</div> : null}</div>
        <p className="ski-meta">📅 <b>Sortie du</b> {new Date(o.date * 1000).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        <p className="ski-meta">👤 {o.auteurs}</p>
        {sheetMsg && <p className="hint">{sheetMsg}</p>}
        <dl className="ski-info">{info.filter(([, v]) => v && (!Array.isArray(v) || v.length)).map(([k, v]) => <div key={k}><dt>{k} :</dt><dd>{v}</dd></div>)}</dl>
        {f?.conditions && <><h3>❄ Conditions nivologiques, accès et météo</h3><p className="ski-text"><BbText text={f.conditions} onLink={(url, nom) => openTopo({ nom, url })} /></p></>}
        {f && f.neige.length > 0 && <><h3>Neige observée</h3><ul className="ski-text">{f.neige.map((n, i) => <li key={i}>{n}</li>)}</ul></>}
        {f?.recit && <><h3>Récit</h3><p className="ski-text"><BbText text={f.recit} onLink={(url, nom) => openTopo({ nom, url })} /></p></>}
        {photos.length > 0 && <><h3>Photos</h3>
          <div className="ski-photos">{photos.map((p, i) => <figure key={p.url}><Photo p={p} onOpen={() => setBig(i)} /><figcaption>© {p.auteur}</figcaption></figure>)}</div></>}
        {big != null && photos[big] && <PhotosZoom photos={photos} i={big} onClose={() => setBig(null)} />}
        <div className="row">
          <button className="primary" onClick={() => window.open(o.url, '_system')}>{estC2c(o.id) ? 'Voir sur Camptocamp' : 'Voir sur skitour.fr'}</button>
          {o.lat != null && o.lon != null && <button onClick={() => onMap()}>Sur la carte</button>}
          {o.gpx && <button className="ski-gpx-btn" onClick={() => window.open(o.gpx, '_system')}>GPX</button>}
        </div>
        <Ailleurs nom={estC2c(o.id) ? sommetDuTitre(o.titre) : o.sommet || o.titre} />
        {o.lat != null && o.lon != null && <LiensCourse lat={o.lat} lon={o.lon} altitude={o.altitude} />}
        <p className="hint">Texte de {o.auteurs} sur {estC2c(o.id) ? 'camptocamp.org' : 'skitour.fr'} (CC BY-NC-ND), non modifié.</p>
        </>}
      </div>
    );
  }

  return (
    <div className="ski-page">
      {onMode ? <SkiTabs mode="sorties" onMode={onMode} onClose={onClose} />
        : <div className="travel-head"><b className="ski-head-title">⛷ Sorties ski{onOpenMap && <button className="ski-map-btn" onClick={onOpenMap} aria-label="Sorties ski sur la carte">🗺</button>}</b>
          <button onClick={onClose} aria-label="Fermer">✕</button></div>}
      <span className="row ski-filters">
        <button className="ski-massifs" onClick={() => setPicking(true)}>
          <small>Massifs</small> {massifs.length === 0 ? 'Tous' : massifs.length === 1 ? massifs[0] : `${massifs.length} massifs`} ▾</button>
        <label className="ski-limit"><small>Limiter à</small>
          <select value={jours} onChange={(e) => { setJours(Number(e.target.value)); try { localStorage.setItem('skitourTexteJours', e.target.value); } catch { /* ignoré */ } }}>
            {LIMITS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </span>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrer : sommet, auteur…" />
      {picking && <div className="ski-picker">
        <div className="travel-head"><b>Massifs</b><span>
          <button onClick={() => { setMassifs([]); try { localStorage.setItem('skitourMassifs', '[]'); } catch { /* ignoré */ } }}>Tous</button>
          <button className="primary" onClick={() => setPicking(false)}>OK</button></span></div>
        {groups.map(([g, ms]) => (
          <section key={g}><h3>{g}</h3>
            {ms.map((m) => <label key={m} className="check"><input type="checkbox" checked={massifs.includes(m)} onChange={() => toggleMassif(m)} /> {m}</label>)}
          </section>
        ))}
      </div>}
      {busy && <p className="hint">Chargement des sorties skitour.fr…</p>}
      {error && <p className="error">{error}</p>}
      {offline && list && <p className="hint">📴 Hors ligne : liste du {new Date(list.t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} ({list.jours} jours).</p>}
      {list && !busy && <p className="hint">{rows.length} sortie{rows.length > 1 ? 's' : ''}{!offline && ` · à jour : ${listTime(list.t)}`}</p>}
      <table className="ski-table">
        <thead><tr><th>Date</th><th>Titre</th><th>Auteurs</th></tr></thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.id} onClick={() => open(o)}>
              <td>{shortDate(o.date)}</td>
              <td><b>{o.titre}</b>{o.etoiles ? <span className="ski-stars"> {'★'.repeat(o.etoiles)}</span> : null}{o.dif_ski ? <span className="ski-dif"> ski {o.dif_ski}</span> : null}{o.gpx ? <span className="ski-gpx" title="Trace GPX">GPX</span> : null}{estC2c(o.id) ? <span className="ski-src">Camptocamp</span> : null}<br /><small>{o.massif}{o.skiabilite ? ` · skiabilité ${o.skiabilite}` : ''}</small></td>
              <td>{o.auteurs}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">Données skitour.fr et camptocamp.org (CC BY-NC-ND pour les récits).</p>
    </div>
  );
}
