import * as maplibregl from 'maplibre-gl';
import type { Map as MlMap } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { adresse, choixNatif } from './buddies/album';
import { ajouterFichiers, choisirPourLaTrace } from './trails/photosPrises';
import { appliquer, courseDuJour, creerSortie, deposerPhotos, lire, partagerTrace, vue, type Sortie } from './buddies/store';
import { dates } from './buddies/Buddies';
import {
  basculer, dansLOrdre, deLaTrace, finirTri, jourDeLaTrace, lirePhotos, PHOTOS_TRACE_CHANGED, sortiesDuJour, type PhotoTrace,
} from './trails/photosTrace';
import { updateTrace, type SavedTrace } from './trails/savedTraces';
import { CroixFermer } from './CroixFermer';
import { envoyerNote } from './trails/NoterParcours';

/**
 * Tri des photos d'une trace, le soir (Seb, 4/12 ; spec/buddies.md §7.41, maquette captures/tri-photos-soir/).
 * Toutes sont gardées d'office, un toucher en enlève une, un appui long l'ouvre en grand ; la photo touchée s'allume
 * sur la carte. Puis « Où les mettre ? » : la sortie de ce jour-là (un week-end compris), une autre, une nouvelle
 * (Seul par défaut), ou seulement sur le téléphone. Seules les gardées partent au serveur, avec la trace.
 */

export function CameraIcon({ size = 26 }: { size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
    <path d="M4 8h3l2-2.5h6L17 8h3v11H4z" /><circle cx="12" cy="13.2" r="3.4" />
  </svg>;
}
const Icone = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor"
  strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
const DRAPEAU = 'M6 21V4M6 4h11l-2 4 2 4H6', LISTE = 'M5 7h14M5 12h14M5 17h9', PLUS = 'M12 5v14M5 12h14',
  TELEPHONE = 'M9 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 18h2';

/** Points des photos sur la carte : ronds blancs sur la trace, celui qu'on regarde en orange. */
export function PointsPhotos({ map, photos, choisie }: { map: MlMap; photos: PhotoTrace[]; choisie?: string | null }) {
  useEffect(() => {
    const ms = photos.filter((p) => p.lon != null && p.lat != null && !p.enlevee).map((p) => {
      const el = document.createElement('div');
      el.className = `point-photo${p.id === choisie ? ' choisie' : ''}`;
      return new maplibregl.Marker({ element: el }).setLngLat([p.lon!, p.lat!]).addTo(map);
    });
    return () => ms.forEach((m) => m.remove());
  }, [map, photos, choisie]);
  return null;
}

function Vignette({ p, choisie, onClick, onLong }: { p: PhotoTrace; choisie: boolean; onClick: () => void; onLong: () => void }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { let vivant = true; void adresse(p.id, 'petite', false).then((u) => { if (vivant) setSrc(u); }); return () => { vivant = false; }; }, [p.id]);
  let minuteur: number | undefined;
  return <button className={`tri-vignette${p.enlevee ? ' enlevee' : ''}${choisie ? ' choisie' : ''}`} aria-label={p.enlevee ? 'Remettre la photo' : 'Enlever la photo'}
    onPointerDown={() => { minuteur = window.setTimeout(() => { minuteur = undefined; navigator.vibrate?.(20); onLong(); }, 550); }}
    onPointerUp={() => { if (minuteur != null) { clearTimeout(minuteur); onClick(); } }}
    onPointerLeave={() => clearTimeout(minuteur)} onContextMenu={(ev) => ev.preventDefault()}>
    {src ? <img src={src} alt="" /> : <span>…</span>}
  </button>;
}

function EnGrand({ p, onFermer }: { p: PhotoTrace; onFermer: () => void }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { void adresse(p.id, 'grande', false).then(setSrc); }, [p.id]);
  return <div className="tri-grand" onClick={onFermer}>{src && <img src={src} alt="" />}</div>;
}

type Ecran = { e: 'tri' } | { e: 'ou' } | { e: 'autre' } | { e: 'nouvelle' };

export function TriPhotos({ trace, map, onFermer, onToast }: {
  trace: SavedTrace; map: MlMap | null; onFermer: () => void; onToast: (m: string) => void;
}) {
  const [photos, setPhotos] = useState<PhotoTrace[]>([]);
  const [choisie, setChoisie] = useState<string | null>(null);
  const [grand, setGrand] = useState<PhotoTrace | null>(null);
  const [ecran, setEcran] = useState<Ecran>({ e: 'tri' });
  useEffect(() => {
    const lireTout = () => void lirePhotos().then((l) => setPhotos(dansLOrdre(deLaTrace(l, trace.id).filter((p) => !p.ici), trace.line)));
    lireTout();
    window.addEventListener(PHOTOS_TRACE_CHANGED, lireTout);
    return () => window.removeEventListener(PHOTOS_TRACE_CHANGED, lireTout);
  }, [trace.id, trace.line]);
  const gardees = photos.filter((p) => !p.enlevee);
  // Appareil du téléphone (réglage du profil) : on choisit ici les photos du jour (Android : le choix qui garde le lieu).
  const fichier = useRef<HTMLInputElement>(null);
  const [occupe, setOccupe] = useState(false);
  const ajouter = () => {
    if (!choixNatif()) { fichier.current?.click(); return; }
    setOccupe(true);
    void choisirPourLaTrace(trace.id).catch((err: Error) => onToast(err.message)).finally(() => setOccupe(false));
  };
  const jour = jourDeLaTrace(photos, trace.id);
  const e = lire();
  const sorties = vue(e).sorties;
  const duJour = sortiesDuJour(sorties, jour);

  /**
   * Les gardées partent dans la sortie, chacune à sa place (calculée sur MA trace avant l'envoi). Une trace par course :
   * si un copain a déjà mis la sienne pour cette course, mes photos s'y rattachent et ma trace n'est pas ajoutée.
   */
  async function mettre(x: { id: string; groupe: string }, nom: string) {
    const deja = courseDuJour(lire(), x.id, jour, { nom: trace.name, ligne: trace.line });
    const course = deja?.id ?? partagerTrace(trace.name, trace.line, '', { sorties: [x.id], groupes: [] })[x.id];
    deposerPhotos(x.id, gardees.map((p) => ({ photo: p.id, prise_le: p.prise_le, lon: p.lon, lat: p.lat,
      ...(p.par_heure ? { par_heure: true } : {}), ...(course ? { trace: course } : {}) })));
    const st = await updateTrace(trace.id, trace.line.map(([lon, lat]) => ({ lon, lat })), trace.pins ?? [], { groupe: x.groupe, sortie: x.id });
    if (st) envoyerNote(st);
    await finirTri(trace.id, 'envoyees');
    onToast(`${gardees.length} photo${gardees.length > 1 ? 's' : ''}${deja ? ` sur la course « ${deja.nom} »` : ' et la trace'} dans « ${nom} »${navigator.onLine ? '' : ' : elles partiront au retour du réseau'}`);
    onFermer();
  }
  async function ici() {
    await finirTri(trace.id, 'ici');
    onToast(`${gardees.length} photo${gardees.length > 1 ? 's' : ''} gardée${gardees.length > 1 ? 's' : ''} sur ton téléphone seulement`);
    onFermer();
  }

  const ligneSortie = (x: Sortie, icone: string) => <button key={x.id} className="bd-ligne tri-option" onClick={() => void mettre(x, x.nom)}>
    <i className="tri-rond"><Icone d={icone} /></i>
    <span className="bd-texte"><b>{x.nom}</b><small>{dates(x)}{nomGroupe(x.groupe) ? ` · ${nomGroupe(x.groupe)}` : ''}{courses(x.id)}</small></span>
  </button>;

  return <div className="tri-photos" role="dialog" aria-label="Trier les photos">
    {map && <PointsPhotos map={map} photos={photos} choisie={choisie} />}
    {ecran.e === 'tri' && <>
      {photos.length > 0 ? <div className="tri-tete"><b>{gardees.length} gardée{gardees.length > 1 ? 's' : ''} sur {photos.length}</b><small>Toucher = enlever</small></div>
        : <div className="tri-tete"><b>Photos de la trace</b></div>}
      {!photos.length && <p className="tri-aide">Choisis dans ton téléphone les photos prises pendant « {trace.name} ». Elles se posent seules sur la trace.</p>}
      <button className={photos.length ? 'bd-lien tri-ajouter' : 'primary bd-grand'} disabled={occupe} onClick={ajouter}>
        {occupe ? 'Préparation…' : photos.length ? '＋ Ajouter des photos du téléphone' : 'Choisir les photos'}</button>
      <input ref={fichier} type="file" accept="image/*" multiple hidden onChange={(ev) => {
        const f = ev.target.files; if (!f?.length) return;
        setOccupe(true);
        void ajouterFichiers([...f], trace.id).finally(() => { setOccupe(false); ev.target.value = ''; });
      }} />
      <div className="tri-grille">
        {photos.map((p) => <Vignette key={p.id} p={p} choisie={p.id === choisie} onClick={() => { setChoisie(p.id); void basculer(p.id); }} onLong={() => { setChoisie(p.id); setGrand(p); }} />)}
      </div>
      <div className="tri-bas">
        <button className="bd-lien" onClick={onFermer}>Plus tard</button>
        <button className="primary bd-grand" disabled={!gardees.length} onClick={() => setEcran({ e: 'ou' })}>
          Mettre {gardees.length > 1 ? `les ${gardees.length} photos` : 'la photo'}…</button>
      </div>
    </>}
    {ecran.e === 'ou' && <>
      <div className="tri-tete"><b>Mettre {gardees.length} photo{gardees.length > 1 ? 's' : ''} et la trace</b><CroixFermer onClick={() => setEcran({ e: 'tri' })} /></div>
      <div className="tri-liste">
        {duJour.map((x) => ligneSortie(x, DRAPEAU))}
        <button className="bd-ligne tri-option" onClick={() => setEcran({ e: 'autre' })}><i className="tri-rond"><Icone d={LISTE} /></i>
          <span className="bd-texte">Une autre sortie</span></button>
        <button className="bd-ligne tri-option" onClick={() => setEcran({ e: 'nouvelle' })}><i className="tri-rond"><Icone d={PLUS} /></i>
          <span className="bd-texte">Nouvelle sortie<small>{duJour.length ? 'il y a déjà une sortie ce jour-là, au-dessus' : 'nom et date pris de la trace'}</small></span></button>
        <button className="bd-ligne tri-option" onClick={() => void ici()}><i className="tri-rond"><Icone d={TELEPHONE} /></i>
          <span className="bd-texte">Seulement sur mon téléphone<small>rien n’est envoyé</small></span></button>
      </div>
    </>}
    {ecran.e === 'autre' && <>
      <div className="tri-tete"><b>Dans quelle sortie ?</b><CroixFermer onClick={() => setEcran({ e: 'ou' })} /></div>
      <div className="tri-liste">
        {[...sorties].sort((a, b) => b.debut.localeCompare(a.debut)).map((x) => ligneSortie(x, DRAPEAU))}
        {!sorties.length && <p className="bd-vide">Pas encore de sortie.</p>}
      </div>
    </>}
    {ecran.e === 'nouvelle' && <NouvelleSortie nom={trace.name} jour={jour} onAnnuler={() => setEcran({ e: 'ou' })}
      onCreer={(n) => {
        try { const id = creerSortie({ ...n, photo: null, lieu: '', participants: [] }); void mettre({ id, groupe: n.groupe }, n.nom); }
        catch (err) { onToast((err as Error).message); }
      }} />}
    {grand && <EnGrand p={grand} onFermer={() => setGrand(null)} />}
  </div>;
}

function nomGroupe(id: string) {
  const g = appliquer(lire()).find((x) => x.id === id);
  return !g ? '' : g.nature === 'me_time' ? 'Seul' : g.nom;
}
function courses(sortie: string) {
  const n = vue(lire()).traces.filter((t) => t.sortie === sortie).length;
  return n ? ` · déjà ${n} course${n > 1 ? 's' : ''}` : '';
}

/** Nouvelle sortie : nom et date pris de la trace, dates allongeables (un week-end), Seul par défaut. */
export function NouvelleSortie({ nom, jour, onCreer, onAnnuler }: {
  nom: string; jour: string; onAnnuler: () => void;
  onCreer: (n: { groupe: string; nom: string; debut: string; fin: string }) => void;
}) {
  const groupes = appliquer(lire()).filter((g) => g.nature === 'bande');
  const seul = appliquer(lire()).find((g) => g.nature === 'me_time')?.id ?? 'seul';
  const [n, setN] = useState({ nom, debut: jour, fin: jour, groupe: seul });
  return <>
    <div className="tri-tete"><b>Nouvelle sortie</b><CroixFermer onClick={onAnnuler} /></div>
    <div className="tri-liste tri-form">
      <label>Nom<input value={n.nom} onChange={(ev) => setN({ ...n, nom: ev.target.value })} /></label>
      <div className="tri-dates">
        <label>Du<input type="date" value={n.debut} onChange={(ev) => setN({ ...n, debut: ev.target.value, fin: n.fin < ev.target.value ? ev.target.value : n.fin })} /></label>
        <label>Au<input type="date" value={n.fin} min={n.debut} onChange={(ev) => setN({ ...n, fin: ev.target.value })} /></label>
      </div>
      <label>Groupe<select value={n.groupe} onChange={(ev) => setN({ ...n, groupe: ev.target.value })}>
        <option value={seul}>Seul (mes sorties à moi)</option>
        {groupes.map((g) => <option key={g.id} value={g.id}>{g.nom}</option>)}
      </select></label>
    </div>
    <div className="tri-bas">
      <button className="primary bd-grand" disabled={!n.nom.trim()} onClick={() => onCreer(n)}>Créer et y mettre les photos</button>
    </div>
  </>;
}

/** Bandeau du soir, après « Terminer » : « 23 photos à trier » (Trier / Plus tard) ; avec l'appareil du téléphone, « Choisir ». */
export function BandeauATrier({ n, nom, onTrier, onPlusTard }: { n: number; nom: string; onTrier: () => void; onPlusTard: () => void }) {
  return <div className="tri-bandeau" role="status">
    <CameraIcon size={30} />
    <span><b>{n ? `${n} photo${n > 1 ? 's' : ''} à trier` : 'Les photos de ta trace ?'}</b><small>{nom}</small></span>
    <button className="primary" onClick={onTrier}>{n ? 'Trier' : 'Choisir'}</button>
    <button className="bd-lien" onClick={onPlusTard} aria-label="Plus tard">Plus tard</button>
  </div>;
}
