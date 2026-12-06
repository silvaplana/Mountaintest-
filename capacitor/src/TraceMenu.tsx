import { useEffect, useRef, useState } from 'react';
import { Etoile, Etoiles } from './trails/NoterParcours';
import { jourDeTrace, noteClose } from './trails/noteParcours';
import { CameraIcon as AppareilPhoto } from './TriPhotos';
import { Profile, WayLegend } from './Profile';
import type { ElevatedTrail } from './trails/elevation';
import type { Trail } from './trails/osmTrails';
import { bikeHours, walkingHours } from './trails/route';
import type { WayRun } from './trails/wayTypes';
import { creerDossier, listDossiers, rangerTrace, renommerDossier, supprimerDossier, traceLengthM, type SavedTrace } from './trails/savedTraces';
import { TRACE_FOLDER } from './trails/traceShare';
import { canPickFolder } from './trails/pickFile';
import { formatKm } from './track/stats';
import { CameraIcon } from './Survol';
import { PinIcon } from './PinLayer';
import { PencilIcon } from './TraceEdit';
import type { Pin } from './trails/edit';
import { useSheet } from './useSheet';
import { TrashIcon } from './icones';
import { LigneLien, type NomLien } from './buddies/Associer';
import { CroixFermer } from './CroixFermer';

function hours(h: number) {
  const m = Math.round(h * 60);
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

/**
 * Menu du bas de la trace violette (tracée au doigt ou chargée) : on y coche la pente et le profil,
 * on l'enregistre sur le téléphone ou on l'efface de la carte. Même menu côté Kotlin.
 */
export function TraceMenu({ trail, onFilm, onEdit, lien, onAssocier, pique, onPique, pin, onPinText, onPinDone, onPinDelete, elevated, slopes, onSlopes, showProfile, onShowProfile, cursor, onCursor, savedId, onSave, onDelete, onShare, onClose, navigating, onNavigate, onStopNav, paused, onPause, onResume, offline, onOffline, onGo, onTopo, vtt, ways, wayTypes, onWayTypes, runs, vu }: {
  trail: Trail; elevated: ElevatedTrail | 'loading' | 'error' | null;
  /** 🎥 Survol 3D le long de la trace (grisé tant que la trace n'a pas deux points). */
  onFilm: () => void;
  /** ✏ Écran « Modifier » de la trace. */
  onEdit: () => void;
  /** 👥 Sortie (ou groupe) associé, et ouvrir le choix (Seb, 25/11). */
  lien: NomLien | null; onAssocier: () => void;
  /** 📍 allumé : toucher la carte pique un point (pas d'écran à part, demande de Seb). */
  pique: boolean; onPique: () => void;
  /** Point dont on écrit le mot (après l'avoir piqué ou touché). */
  pin: Pin | null; onPinText: (t: string) => void; onPinDone: () => void; onPinDelete: () => void;
  slopes: boolean; onSlopes: (v: boolean) => void;
  showProfile: boolean; onShowProfile: (v: boolean) => void;
  cursor: number | null; onCursor: (d: number | null) => void;
  savedId: number | null; onSave: () => void; onDelete: () => void; onClose: () => void;
  /** Partager le fichier GPX de la trace (mail, WhatsApp…). */
  onShare: () => void;
  navigating: boolean; onNavigate: () => void; onStopNav: () => void;
  /** ⏸ Pause de la trace commencée (GPS coupé), ▶ reprise : seulement ici, pas sur la carte (demande de Seb). */
  paused: boolean; onPause: () => void; onResume: () => void;
  /** 📶 Cartes autour de la trace : état du téléchargement (null : pas fait). */
  offline: string | null; onOffline: () => void;
  /** 🚗 Y aller : Google Maps en voiture jusqu'au départ de la trace. */
  onGo: () => void;
  /** Topo de l'itinéraire trouvé d'où vient la trace : à gauche de la caméra, grisé s'il n'y en a pas (Seb, 2/12). */
  onTopo?: () => void;
  /** 🚵 Mode VTT : durée à vélo, pente en %, et case « type de chemin » (carte + bande sous le profil + légende). */
  vtt: boolean; /** Coche « Type de chemin » : en 🚵 et 🥾, pas en ⛷. */ ways: boolean; wayTypes: boolean; onWayTypes: (v: boolean) => void;
  runs: WayRun[] | 'loading' | 'error' | null;
  /** 🗺 Chez celui qui suit une carte montrée : le menu de la trace de celui qui montre, en lecture seule (Seb, 5/12). */
  vu?: boolean;
}) {
  const el = elevated && typeof elevated === 'object' ? elevated : null;
  const wait = elevated === 'loading' ? '…' : '—';
  const sheet = useSheet('trace');
  return (
    <section className={`trace-menu${sheet.classe}${vu ? ' vu' : ''}`} inert={vu || undefined}>
      <div {...sheet.prise}><div className="handle" />
      <div className="head">
        {/* Pas de titre (Seb 25/11) : l'onglet de saisie au-dessus suffit. */}
        <b />
        <button className="close" onClick={onTopo} disabled={!onTopo} aria-label="Topo de l'itinéraire"><TopoIcon /></button>
        <button className="close" onClick={onFilm} disabled={trail.segments.flat().length < 2} aria-label="Filmer un survol 3D de la trace"><CameraIcon /></button>
        <button className="close" onClick={onEdit} disabled={trail.segments.flat().length < 2} aria-label="Modifier la trace"><PencilIcon /></button>
        <button className={`close${pique ? ' on' : ''}`} onClick={onPique} aria-pressed={pique} aria-label="Piquer des points sur la carte"><PinIcon /></button>
        <button className="close" onClick={onShare} aria-label={`Partager ${trail.name}`}><ShareTraceIcon /></button>
        <button className="close" onClick={onClose} aria-label="Fermer le menu de la trace">✕</button>
      </div></div>
      {pin ? (
        <div className="pin-mot-ligne">
          <input value={pin.txt} maxLength={40} autoFocus placeholder="Petit mot : source, passage délicat…" onChange={(e) => onPinText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') onPinDone(); }} aria-label="Mot du point" />
          <button className="close" onClick={onPinDelete} aria-label="Enlever ce point"><TrashIcon size={22} /></button>
          <button className="primary" onClick={onPinDone} aria-label="Valider le mot">✓</button>
        </div>
      ) : pique && <span className="hint">📍 Touche la carte pour piquer un point. Sur un point : un appui pour changer son mot, appui long pour le déplacer, très long pour l’enlever.</span>}
      <span className="hint">{formatKm(trail.distanceM)} · D+ {el ? `${Math.round(el.gainM)} m` : wait} · D− {el ? `${Math.round(el.lossM)} m` : wait}
        {el && (vtt ? ` · ${hours(bikeHours(trail.distanceM, el.gainM))} à VTT` : ` · ${hours(walkingHours(trail.distanceM, el.gainM, el.lossM))} de marche`)}</span>
      <div className="checks">
        <label><input type="checkbox" checked={slopes} onChange={(e) => onSlopes(e.target.checked)} /> Afficher la pente</label>
        <label><input type="checkbox" checked={showProfile} onChange={(e) => onShowProfile(e.target.checked)} /> Afficher le profil</label>
        {ways && <label><input type="checkbox" checked={wayTypes} onChange={(e) => onWayTypes(e.target.checked)} /> Type de chemin</label>}
      </div>
      {(slopes || showProfile) && elevated === 'error' && <p className="hint">Altitudes indisponibles (pas de réseau ?) : pente et profil ne peuvent pas être calculés.</p>}
      {showProfile && el && <Profile segments={el.segments} cursor={cursor} onCursor={onCursor} pctFirst={vtt}
        runs={ways && wayTypes && Array.isArray(runs) ? runs : null} />}
      {ways && wayTypes && (runs === 'loading' ? <p className="hint">Recherche des types de chemin…</p>
        : runs === 'error' ? <p className="hint">Types de chemin introuvables sans réseau. Fais 📶 Hors ligne avant de partir.</p>
        : runs && <WayLegend runs={runs} />)}
      <div className="row">
        <button className="primary" onClick={onGo}>🚗 Y aller</button>
        {navigating ? <>
            {paused ? <button onClick={onResume}>▶ Reprendre</button> : <button onClick={onPause}>⏸ Pause</button>}
            <button className="stop" onClick={onStopNav}>⏹ Arrêter</button>
          </> : <button onClick={onNavigate}>▶ Commencer la trace</button>}
      </div>
      {offline && <p className="hint">{offline}</p>}
      <div className="row">
        <button onClick={onOffline}>📶 Hors ligne</button>
        <button onClick={onSave} disabled={savedId != null}>{savedId != null ? '✓ Enregistrée' : '💾 Sauvegarder'}</button>
        <button className="danger" onClick={onDelete}><TrashIcon size={20} /> Supprimer</button>
      </div>
      {/* 👥 Tout en bas du menu (Seb, 25/11). */}
      <LigneLien lien={lien} onClick={onAssocier} />
    </section>
  );
}

/** 📂 Charger des traces : 📥 un fichier du téléphone, ou une de Mes traces (toucher pour l'afficher, 🗑 pour l'effacer). */
export function TraceList({ traces, onPick, onDelete, onShare, onRename, onClose, onFile, onFolder, onChanged, aTrier, onTrier, recentes, onNoter }: {
  traces: SavedTrace[];
  /** Photos à trier par trace (§7.41) : pastille appareil photo + nombre, qui ouvre le tri. */
  aTrier?: Map<number | null, number>; onTrier?: (t: SavedTrace) => void;
  /** Appareil du téléphone : l'appareil photo aussi sur les traces des deux derniers jours, pour y choisir les photos. */
  recentes?: boolean; onPick: (t: SavedTrace) => void; onDelete: (t: SavedTrace) => void; onClose: () => void;
  /** ✏ Renommer la trace (Seb, 25/11). */
  onRename: (t: SavedTrace, name: string) => void;
  /** 📤 Partager le fichier GPX (mail, WhatsApp…). */
  onShare: (t: SavedTrace) => void;
  /** 📥 Ouvrir un ou plusieurs fichiers GPX, KML ou GeoJSON du téléphone (rangés dans Mes traces). */
  onFile: () => void;
  /** 📁 Reprendre tout le dossier Mountain Buddies (Android). */
  onFolder: () => void;
  /** 📁 Dossiers changés (trace rangée, dossier créé, renommé, supprimé) : relire Mes traces. */
  onChanged: () => void;
  /** ⭐ Noter le parcours (appui long ; Seb, 5/12), tant que ce n'est pas clos. */
  onNoter?: (t: SavedTrace) => void;
}) {
  // 📁 Dossiers (Seb, 4/12, maquettes/dossiers-traces) : un seul niveau ; appui long sur une trace = « Ranger dans… »,
  // sur un dossier = Renommer / Supprimer (ses traces reviennent hors dossier).
  const [dossiers, setDossiers] = useState<string[]>([]);
  const [rev, setRev] = useState(0);
  useEffect(() => { void listDossiers(traces).then(setDossiers); }, [traces, rev]);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [choix, setChoix] = useState<{ trace: SavedTrace } | { dossier: string } | null>(null);
  const changer = (p: Promise<unknown>) => void p.then(() => { setChoix(null); setRev((r) => r + 1); onChanged(); });
  const demanderNom = (titre: string, avant = '') => {
    const n = window.prompt(titre, avant)?.trim();
    return n ? n.slice(0, 60) : null;
  };
  const appui = useRef<{ t?: ReturnType<typeof setTimeout>; long: boolean }>({ long: false });
  const lacher = () => { if (appui.current.t) clearTimeout(appui.current.t); appui.current.t = undefined; };
  const long = (f: () => void) => ({
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onPointerDown: () => { lacher(); appui.current.long = false; appui.current.t = setTimeout(() => { appui.current.long = true; try { navigator.vibrate?.(20); } catch { /* sans vibreur */ } f(); }, 550); },
    onPointerUp: lacher, onPointerLeave: lacher, onPointerCancel: lacher,
  });
  /** Un appui long ne doit pas aussi ouvrir la trace ou le dossier. */
  const touche = (f: () => void) => () => { if (appui.current.long) { appui.current.long = false; return; } f(); };
  const ici = ouvert && !dossiers.includes(ouvert) ? null : ouvert;
  const visibles = traces.filter((t) => (ici ? t.dossier === ici : !t.dossier || !dossiers.includes(t.dossier)));
  const [showFolder, setShowFolder] = useState(false);
  /** Trace dont on change le nom, et le nom en cours de frappe. */
  const [nommer, setNommer] = useState<{ id: number; nom: string } | null>(null);
  const valider = (t: SavedTrace) => {
    const nom = nommer?.nom.trim();
    if (nom && nom !== t.name) onRename(t, nom);
    setNommer(null);
  };
  const press = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sheet = useSheet('traces');
  return (
    <section className={`trace-menu${sheet.classe}`}>
      <div {...sheet.prise}><div className="handle" />
      <div className="head">
        <b>📂 Charger des traces</b>
        <button className="close" onClick={onClose} aria-label="Fermer la liste des traces">✕</button>
      </div></div>
      <div className="row"><button onClick={onFile}>📥 Ouvrir des fichiers (GPX, KML, GeoJSON)</button></div>
      {/* Appui long sur « Mes traces » : le dossier des fichiers GPX (demande de Seb : pas affiché en permanence). */}
      {ici ? <div className="dossier-fil">
        <button onClick={() => setOuvert(null)}><RetourIcon />Mes traces</button>
        <DossierIcon size={26} /><b>{ici}</b>
      </div> : <div className="dossier-titre"><b className="list-title" onContextMenu={(e) => e.preventDefault()}
        onPointerDown={() => { if (press.current) clearTimeout(press.current); press.current = setTimeout(() => setShowFolder((v) => !v), 550); }}
        onPointerUp={() => { if (press.current) clearTimeout(press.current); }}
        onPointerLeave={() => { if (press.current) clearTimeout(press.current); }}>Mes traces</b>
        <button className="dossier-nouveau" onClick={() => { const n = demanderNom('Nom du nouveau dossier'); if (n) changer(creerDossier(n)); }}>
          <DossierIcon plus size={24} />Dossier</button></div>}
      {showFolder && <p className="hint">📁 Fichiers GPX dans {TRACE_FOLDER} (appli Fichiers du téléphone)</p>}
      {/* Reprendre tout le dossier : caché derrière le même appui long (Seb, 27/11 : bouton jugé laid, rarement utile). */}
      {showFolder && canPickFolder() && <div className="row"><button onClick={onFolder}>📁 Reprendre tout le dossier</button></div>}
      {!traces.length && !ici && <p className="hint">Aucune trace enregistrée. Dessine une trace, touche-la puis « Sauvegarder ».</p>}
      <ul className="trail-list">
        {!ici && dossiers.map((d) => (
          <li key={`d-${d}`} className="dossier">
            <button {...long(() => setChoix({ dossier: d }))} onClick={touche(() => setOuvert(d))}>
              <span className="dossier-ic"><DossierIcon size={30} /></span>
              <span><b>{d}</b><small>{nbTraces(traces.filter((t) => t.dossier === d).length)}</small></span>
              <span className="dossier-chev"><ChevronIcon /></span>
            </button>
          </li>
        ))}
        {ici && !visibles.length && <p className="hint">Dossier vide. Appui long sur une trace de Mes traces pour l'y ranger.</p>}
        {visibles.map((t) => (
          nommer?.id === t.id ? (
          <li key={t.id} className="trace-nommer">
            <input autoFocus value={nommer.nom} aria-label="Nom de la trace" enterKeyHint="done"
              onChange={(e) => setNommer({ id: t.id, nom: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') valider(t); if (e.key === 'Escape') setNommer(null); }} />
            <button className="del" onClick={() => setNommer(null)} aria-label="Annuler le nouveau nom">✕</button>
            <button className="primary" onClick={() => valider(t)} aria-label="Garder ce nom">✓</button>
          </li>
          ) : (
          <li key={t.id}>
            <button {...long(() => setChoix({ trace: t }))} onClick={touche(() => onPick(t))}>
              <i style={{ background: '#7b3fe4' }} />
              <span><b>{t.name}</b><small>{formatKm(traceLengthM(t))}{t.onPaths ? ' · recalée sur les chemins' : ''}{t.note ? <> · <Etoiles n={t.note.etoiles} size={15} /></> : ''}</small>
                {t.note?.mot && <small className="np-mot-liste">« {t.note.mot} »</small>}</span>
            </button>
            {(!!aTrier?.get(t.id) || (recentes && Date.now() - t.id < 48 * 3600e3)) && onTrier && <button className="del photos-a-trier" onClick={() => onTrier(t)} aria-label={`Trier les photos de ${t.name}`}>
              <AppareilPhoto size={24} />{!!aTrier?.get(t.id) && <span className="photo-compte">{aTrier.get(t.id)}</span>}</button>}
            <button className="del crayon" onClick={() => setNommer({ id: t.id, nom: t.name })} aria-label={`Renommer ${t.name}`}><PencilIcon size={24} /></button>
            <button className="del" onClick={() => onShare(t)} aria-label={`Partager ${t.name}`}><ShareTraceIcon /></button>
            <button className="del" onClick={() => onDelete(t)} aria-label={`Effacer ${t.name}`}><TrashIcon /></button>
          </li>
          )))}
      </ul>
      {choix && <div className="dossier-voile" onClick={() => setChoix(null)}>
        <div className="dossier-choix" onClick={(e) => e.stopPropagation()}>
          {'trace' in choix ? <>
            {onNoter && !noteClose(jourDeTrace(choix.trace.id)) && <button onClick={() => { const t = choix.trace; setChoix(null); onNoter(t); }}>
              <Etoile pleine={!!choix.trace.note} size={28} />{choix.trace.note ? 'Changer ma note du parcours' : 'Noter le parcours'}</button>}
            <h3>Ranger « {choix.trace.name} » dans…</h3>
            {dossiers.map((d) => (
              <button key={d} className={choix.trace.dossier === d ? 'sel' : ''} onClick={() => changer(rangerTrace(choix.trace.id, d))}>
                <DossierIcon size={28} />{d}</button>
            ))}
            <button onClick={() => { const n = demanderNom('Nom du nouveau dossier'); if (n) changer(rangerTrace(choix.trace.id, n)); }}>
              <DossierIcon plus size={28} />Nouveau dossier…</button>
            {choix.trace.dossier && <button onClick={() => changer(rangerTrace(choix.trace.id, null))}><DossierIcon sortir size={28} />Hors dossier</button>}
          </> : <>
            <h3>Dossier « {choix.dossier} »</h3>
            <button onClick={() => { const n = demanderNom('Nouveau nom du dossier', choix.dossier); if (n && n !== choix.dossier) { if (ouvert === choix.dossier) setOuvert(n); changer(renommerDossier(choix.dossier, n)); } }}>
              <PencilIcon size={26} />Renommer</button>
            <button className="rouge" onClick={() => { if (ouvert === choix.dossier) setOuvert(null); changer(supprimerDossier(choix.dossier)); }}>
              <TrashIcon />Supprimer le dossier</button>
            <p className="hint">Les traces du dossier ne sont pas effacées : elles reviennent dans Mes traces.</p>
          </>}
          <CroixFermer onClick={() => setChoix(null)} />
        </div>
      </div>}
    </section>
  );
}

const nbTraces = (n: number) => (n === 0 ? 'vide' : n === 1 ? '1 trace' : `${n} traces`);

/** 📁 Dossier au trait ; `plus` : nouveau dossier ; `sortir` : flèche qui sort du dossier. */
function DossierIcon({ size = 26, plus, sortir }: { size?: number; plus?: boolean; sortir?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.2l2 2h8.8A1.5 1.5 0 0 1 21 8.5v9A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z" />
      {plus && <path d="M12 10v6M9 13h6" />}
      {sortir && <path d="M8.5 13h7m-3-3l3 3-3 3" />}
    </svg>
  );
}
function ChevronIcon() {
  return <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>;
}
function RetourIcon() {
  return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>;
}

/** Partager : 3 ronds reliés par 2 traits (même dessin que ic_share_trace côté Kotlin). */
function ShareTraceIcon() {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
      <path d="M8 12L17 6M8 12L17 18" stroke="#1565c0" strokeWidth="2.2" fill="none" />
      <circle cx="18" cy="5" r="3" fill="#1565c0" /><circle cx="6" cy="12" r="3" fill="#1565c0" /><circle cx="18" cy="19" r="3" fill="#1565c0" />
    </svg>
  );
}


/** Topo : livre ouvert au trait. */
function TopoIcon({ size = 26 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M12 6.5C10 5 7 4.5 3 5v13c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5V5c-4-.5-7 0-9 1.5z" /><path d="M12 6.5v13" />
    </svg>
  );
}
