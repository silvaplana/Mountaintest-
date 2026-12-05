import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import PhotoSwipe from 'photoswipe';
import 'photoswipe/style.css';
import * as maplibregl from 'maplibre-gl';
import type { Map as MlMap } from 'maplibre-gl';
import { adresse, choisirPhotos, choixNatif, garder, preparer } from './album';
import { heurePhoto, lireHistorique, ouEtaisJe, type Passage } from '../track/historique';
import { annulerChoix, budChoisit, COMBIEN, COMBIEN_MAX } from './budPhotos';
import { aujourdhui, deposerPhotos, lire, mettreEtoile, vue, vue as vue_, parJour, peutRetirer, placerPhoto, retirerPhoto, uuid, type PhotoBuddy, type Sortie } from './store';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { dates, Natif, Visage } from './Buddies';
import { BoutonPartageAlbum, PartageAlbum } from './PartageAlbum';
import { longueur, tracesDuCarnet } from './carnet';
import { CroixFermer } from '../CroixFermer';

/**
 * Album d'une sortie (spec/buddies.md §5.8, écrans 7 et 11) : chacun dépose ses photos, rangées par jour avec
 * le visage de l'auteur ; vues Toutes, Sur la carte, ⭐ Carnet. Mêmes écrans côté Kotlin (BuddiesPanel.kt, Album.kt).
 */

const JOURS = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const jourLong = (j: string) => JOURS.format(new Date(`${j}T12:00:00`));

/** Choisir des photos du téléphone, les réduire, les garder et les annoncer (elles partent au retour du réseau). */
/** ici : position à donner aux photos qui n'en ont pas (photos qu'on vient de prendre) ; muet : sans bandeau.
 * Sans lieu dans la photo, elle est posée d'après son heure sur la trace enregistrée sur ce téléphone (Seb, 3/12). */
export async function deposer(x: Sortie, files: FileList | File[], onToast: (m: string) => void, ici?: { lon: number; lat: number } | null, muet = false): Promise<string[]> {
  const l: { photo: string; prise_le: string; lon: number | null; lat: number | null; par_heure?: boolean }[] = [];
  const h = await lireHistorique();
  let parLieu = 0, parHeure = 0;
  for (const f of [...files]) {
    if (!f.type.startsWith('image/')) continue;
    try {
      const p = await preparer(f);
      const photo = uuid();
      await garder(photo, 'petite', p.petite); await garder(photo, 'grande', p.grande);
      const q = p.lon == null || p.lat == null ? ouEtaisJe(h, heurePhoto(p.prise_le)) : null;
      if (p.lon != null && p.lat != null) parLieu++; else if (q) parHeure++;
      l.push(q ? { photo, prise_le: p.prise_le, lon: q.lon, lat: q.lat, par_heure: true }
        : { photo, prise_le: p.prise_le, lon: p.lon ?? ici?.lon ?? null, lat: p.lat ?? ici?.lat ?? null });
    } catch { onToast(`Photo illisible : ${f.name}`); }
  }
  deposerPhotos(x.id, l);
  if (l.length && !muet) {
    const n = (k: number, mot: string) => `${k} ${mot}${k > 1 ? 's' : ''}`;
    const reste = l.filter((y) => y.lon == null).length;
    const ou = [parLieu && `${parLieu} par leur lieu`, parHeure && `${parHeure} par l'heure de ta trace`, reste > 0 && `${reste} à placer`].filter(Boolean).join(', ');
    onToast(`${n(l.length, 'photo')} déposée${l.length > 1 ? 's' : ''}${parLieu + parHeure ? ` : ${ou}` : ''}${navigator.onLine ? '' : ' 🕓 elles partiront au retour du réseau'}`);
  }
  return l.map((y) => y.photo);
}

/** Bouton « 📷 … » qui ouvre le choix de photos du téléphone. */
export function BoutonDeposer({ x, onToast, texte, className = 'primary bd-grand' }: { x: Sortie; onToast: (m: string) => void; texte: string; className?: string }) {
  const fichier = useRef<HTMLInputElement>(null);
  const [occupe, setOccupe] = useState(false);
  return <>
    <button className={className} disabled={occupe} onClick={() => {
      if (!choixNatif()) { fichier.current?.click(); return; }
      // 📍 Android : le choix de l'appli, qui garde le lieu des photos (le choix de la page l'efface).
      setOccupe(true);
      void choisirPhotos().then((f) => (f.length ? deposer(x, f, onToast) : undefined), () => fichier.current?.click()).finally(() => setOccupe(false));
    }}>{occupe ? '🕓 Préparation…' : texte}</button>
    <input ref={fichier} type="file" accept="image/*" multiple hidden onChange={(ev) => {
      const f = ev.target.files; if (!f?.length) return;
      setOccupe(true);
      void deposer(x, f, onToast).finally(() => { setOccupe(false); ev.target.value = ''; });
    }} />
  </>;
}

/** Une photo (petite ou grande) : gardée sur le téléphone, sinon lue sur le serveur ; 🕓 tant qu'elle n'est pas arrivée. */
export function Image({ p, taille = 'petite', className }: { p: PhotoBuddy; taille?: 'petite' | 'grande'; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let vivant = true;
    void adresse(p.id, taille, p.envoyee).then((u) => { if (vivant) setSrc(u); });
    return () => { vivant = false; };
  }, [p.id, p.envoyee, taille]);
  return src ? <img className={className} src={src} alt="" /> : <span className={`${className ?? ''} bd-img-vide`}>🕓</span>;
}

/** Partager, au trait fin (comme les autres icônes de la vue en grand). */
const ShareIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
    <path d="M8.2 10.9l7.6-4.3M8.2 13.1l7.6 4.3" /><circle cx="18" cy="5.5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="18.5" r="2.5" />
  </svg>
);

/** Partage une photo (ou un film) de l'album avec l'appli choisie : WhatsApp, mail… (Seb, 25/11). */
/** La photo ou le film en fichier : sa grande image (ou le film), son type et un nom lisible. */
async function fichierPhoto(p: PhotoBuddy) {
  const u = await adresse(p.id, p.video ? 'video' : 'grande', p.envoyee);
  if (!u) throw new Error('pas encore arrivée');
  const b = await (await fetch(u)).blob(), mime = b.type || (p.video ? 'video/mp4' : 'image/jpeg');
  const nom = `mountain-buddies-${p.prise_le.slice(0, 10)}-${p.id.slice(0, 6)}.${p.video ? (mime.includes('webm') ? 'webm' : 'mp4') : 'jpg'}`;
  return { u, b, mime, nom };
}
/** Copie du fichier dans le cache de l'appli, pour la feuille de partage ou la galerie. */
async function dansLeCache(b: Blob, nom: string) {
  const data = await new Promise<string>((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] ?? ''); fr.readAsDataURL(b); });
  await Filesystem.writeFile({ path: `partage/${nom}`, data, directory: Directory.Cache, recursive: true });
  return `partage/${nom}`;
}
/** ⬇ Enregistrer sur le téléphone (Seb, 5/12) : dans la galerie, album « Mountain Buddies ». */
export async function enregistrerPhoto(p: PhotoBuddy, onToast?: (m: string) => void) {
  try {
    onToast?.(p.video ? 'Film en cours d\'enregistrement…' : 'Photo en cours d\'enregistrement…');
    const { u, b, mime, nom } = await fichierPhoto(p);
    if (Capacitor.isNativePlatform()) {
      const { dossier } = await Natif.enregistrerFilm({ chemin: await dansLeCache(b, nom), nom, mime });
      onToast?.(`${p.video ? 'Film enregistré' : 'Photo enregistrée'} : ${dossier}`);
    } else { const a = document.createElement('a'); a.href = u; a.download = nom; a.click(); }
  } catch (e) {
    onToast?.(`Enregistrement impossible : ${(e as Error).message}`);
  }
}
/** Partager vers l'extérieur (WhatsApp, mail…) : le fichier lui-même, par la feuille de partage du téléphone. */
export async function partagerPhoto(p: PhotoBuddy, onToast?: (m: string) => void) {
  try {
    const { u, b, mime, nom } = await fichierPhoto(p);
    if (Capacitor.isNativePlatform()) {
      await Natif.partagerFichier({ chemin: await dansLeCache(b, nom), mime, titre: 'Partager' });
    } else {
      const f = new File([b], nom, { type: mime });
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] });
      else { const a = document.createElement('a'); a.href = u; a.download = nom; a.click(); }
    }
  } catch (e) {
    if ((e as Error).name !== 'AbortError') onToast?.(`Partage impossible : ${(e as Error).message}`);
  }
}

function Vignette({ p, onClick, onLong, pale = false }: { p: PhotoBuddy; onClick: () => void; onLong?: () => void; pale?: boolean }) {
  // Appui long : le menu de la photo (partager…) ; le toucher qui suit ne l'ouvre pas en grand.
  const appui = useRef<{ t: number; long: boolean }>({ t: 0, long: false });
  const lacher = () => window.clearTimeout(appui.current.t);
  return <button className={`bd-vignette${p.attente ? ' attente' : ''}${pale ? ' pale' : ''}`} onClick={() => { if (!appui.current.long) onClick(); }}
    onContextMenu={(ev) => ev.preventDefault()} onPointerUp={lacher} onPointerLeave={lacher} onPointerCancel={lacher}
    onPointerDown={() => { appui.current.long = false; lacher(); if (onLong) appui.current.t = window.setTimeout(() => { appui.current.long = true; onLong(); }, 500); }}>
    <Image p={p} />
    {p.video && <span className="bd-film">▶</span>}
    {p.etoile && <span className="bd-etoile">⭐</span>}
    {p.attente && <span className="bd-montre">🕓</span>}
    <span className="bd-auteur"><Visage b={p.par} taille={24} /></span>
  </button>;
}

/** Les albums : un par sortie (le plus récent en haut). */
export function Albums({ sorties, photos, onOuvrir, onRetour, onClose, appui, choisi, barre }: {
  sorties: Sortie[]; photos: PhotoBuddy[]; onOuvrir: (x: Sortie) => void; onRetour: () => void; onClose: () => void;
  /** Appui long sur un album : la barre Modifier / Partager / Supprimer, comme sur les sorties (Seb, 3/12). */
  appui?: (x: Sortie) => object; choisi?: (x: Sortie) => boolean; barre?: React.ReactNode;
}) {
  const l = [...sorties].filter((x) => x.debut <= aujourdhui()).sort((a, b) => b.debut.localeCompare(a.debut));
  return <div className="bd-corps">
    <div className="xp-head">
      <button onClick={onRetour} aria-label="Retour">‹</button><h2>Albums</h2>
      <button onClick={onClose} aria-label="Fermer">✕</button>
    </div>
    {l.map((x) => {
      const ph = photos.filter((p) => p.sortie === x.id);
      return <button key={x.id} className={`bd-ligne${choisi?.(x) ? ' choisi' : ''}`} onClick={() => onOuvrir(x)} {...appui?.(x)}>
        {ph[0] ? <span className="bd-album-mini"><Image p={ph[0]} /></span> : <span className="bd-album-mini">📸</span>}
        <span className="bd-texte"><b>{x.nom}</b><b className="bd-periode">{dates(x)}</b><small>{ph.length ? `${ph.length} photo${ph.length > 1 ? 's' : ''}` : 'pas encore de photo'}</small></span>
      </button>;
    })}
    {!l.length && <p className="bd-vide">L’album d’une sortie s’ouvre le jour du départ : chacun y dépose ses photos.</p>}
    {barre}
  </div>;
}

/** Un album (écran 11) : Toutes, Sur la carte, ⭐ Carnet ; « Déposer mes photos ». */
export function UnAlbum({ x, photos, carnet = false, onCarte, onRetour, onClose, onToast }: {
  x: Sortie; photos: PhotoBuddy[]; carnet?: boolean; onCarte: () => void; onRetour: () => void; onClose: () => void; onToast: (m: string) => void;
}) {
  const [vue, setVue] = useState<'toutes' | 'carnet'>(carnet ? 'carnet' : 'toutes');
  const [ouverte, setOuverte] = useState<number | null>(null);
  const [menu, setMenuEtat] = useState<PhotoBuddy | null>(null);
  // Le doigt qui se lève après l'appui long ne doit pas refermer le menu tout juste ouvert : seul un nouveau toucher
  // sur le fond le ferme (-1 = touché depuis l'ouverture).
  const menuLe = useRef(0);
  const setMenu = (p: PhotoBuddy | null) => { menuLe.current = Date.now(); setMenuEtat(p); };
  const l = vue === 'carnet' ? photos.filter((p) => p.etoile) : photos;
  // Course par course (§7.41) : chaque trace de la sortie avec sa couleur, comme sur la carte du carnet.
  const traces = vue_(lire()).traces.filter((t) => t.sortie === x.id);
  const couleurs = new Map(tracesDuCarnet(traces, []).map((c) => [c.t.id, c.couleur]));
  const auteurs = new Set(photos.map((p) => p.par.id)).size;
  const miennes = photos.filter((p) => p.attente).length;
  // 🐻 Bud choisit les photos du carnet : 'travail' pendant qu'il regarde, puis ce qu'il a changé (pour Annuler).
  const [bud, setBud] = useState<'travail' | { n: number; faits: { id: string; etoile: boolean }[] } | null>(null);
  const nPhotos = photos.filter((p) => !p.video).length;
  // − et ＋ règlent le nombre (8 par défaut, toujours moins que le nombre de photos).
  const maxi = Math.min(COMBIEN_MAX, nPhotos - 1);
  const [combien, setCombien] = useState(COMBIEN);
  const n = Math.max(1, Math.min(combien, maxi));
  // Après le choix on reste sur « Toutes » : les photos sans ⭐ restent visibles, en plus pâle (Seb, 26/11).
  const choisir = () => {
    setBud('travail');
    budChoisit(photos, n).then((r) => { setBud(r); setVue('toutes'); }, (e: Error) => { setBud(null); onToast(e.message); });
  };
  const apresBud = !!bud && bud !== 'travail' && vue === 'toutes';
  const [partage, setPartage] = useState(false);
  // Appui long sur le titre de l'album : Partager (Seb, 3/12).
  const minuteur = useRef<number | undefined>(undefined);
  const lacher = () => clearTimeout(minuteur.current);
  const appuiTitre = { onPointerDown: () => { lacher(); minuteur.current = window.setTimeout(() => { navigator.vibrate?.(20); setPartage(true); }, 550); },
    onPointerUp: lacher, onPointerLeave: lacher, onPointerCancel: lacher, onContextMenu: (ev: React.MouseEvent) => ev.preventDefault() };
  return <div className="bd-corps">
    <div className="xp-head">
      <button onClick={onRetour} aria-label="Retour">‹</button>
      <span className="bd-titre" {...appuiTitre}><b>{x.nom}</b><small><b>{dates(x)}</b> · 📸 {photos.length} photo{photos.length > 1 ? 's' : ''}{auteurs ? ` · ${auteurs} ${auteurs > 1 ? 'buddies' : 'buddy'}` : ''}</small></span>
      {photos.length > 0 && <BoutonPartageAlbum onClick={() => setPartage(true)} />}
      <button onClick={onClose} aria-label="Fermer">✕</button>
    </div>
    {partage && <PartageAlbum x={x} nPhotos={photos.filter((p) => !p.video).length} onFermer={() => setPartage(false)} onToast={onToast} />}
    <div className="bd-segment">
      <button className={vue === 'toutes' ? 'oui' : ''} onClick={() => setVue('toutes')}>Toutes</button>
      <button onClick={onCarte}>Sur la carte</button>
      <button className={vue === 'carnet' ? 'oui' : ''} onClick={() => setVue('carnet')}>⭐ Carnet</button>
    </div>
    {parJour(l, x, traces).map((j) => <div key={j.cle} className="bd-jour-album">
      <h3 className="bd-section">{j.trace ? <span className="bd-course"><i style={{ background: couleurs.get(j.trace.id) }} />{jourLong(j.jour)} · {j.trace.nom}<small>{(longueur(j.trace.ligne) / 1000).toFixed(1).replace('.', ',')} km · {j.photos.length} photo{j.photos.length > 1 ? 's' : ''}</small></span>
        : j.jour ? <>{j.n >= 1 ? `Jour ${j.n} · ` : ''}{jourLong(j.jour)}<small>{j.photos.length} photo{j.photos.length > 1 ? 's' : ''}</small></>
        : <>Film{j.photos.length > 1 ? 's' : ''}<small>{j.photos.length} film{j.photos.length > 1 ? 's' : ''}</small></>}</h3>
      <div className="bd-grille-photos">{j.photos.map((p) => <Vignette key={p.id} p={p} pale={apresBud && !p.etoile && !p.video} onClick={() => setOuverte(l.indexOf(p))} onLong={() => setMenu(p)} />)}</div>
    </div>)}
    {traces.length > 0 && vue === 'toutes' && joursAVenir(x, l).map((j) => <h3 key={j} className="bd-section bd-course-a-venir">
      <span className="bd-course"><i />{jourLong(j)} · Pas encore faite<small>la course s’ajoutera le soir</small></span></h3>)}
    {!l.length && <p className="bd-vide">{vue === 'carnet' ? 'Touche ⭐ sur une photo pour la garder pour le carnet.' : 'Pas encore de photo : dépose les tiennes, chacun ajoute les siennes.'}</p>}
    {miennes > 0 && <p className="hint">🕓 {miennes} photo{miennes > 1 ? 's' : ''} à toi {miennes > 1 ? 'partiront' : 'partira'} au retour du réseau.</p>}
    <span style={{ flex: 1 }} />
    {bud && bud !== 'travail' && <p className="bd-bud-choix"><span>🐻 Bud a gardé {bud.n} photo{bud.n > 1 ? 's' : ''} ⭐ pour le carnet de la sortie.
      Les autres restent dans l’album, mais ne seront pas dans le carnet de la sortie. Tu peux changer avec ⭐.</span>
      <button className="bd-lien" onClick={() => { annulerChoix(bud.faits); setBud(null); }}>Annuler</button></p>}
    {nPhotos > 2 && <div className="bd-bud-nombre">
      <button aria-label="Moins de photos" disabled={bud === 'travail' || n <= 1} onClick={() => setCombien(n - 1)}>−</button>
      <button className="bd-grand" disabled={bud === 'travail'} onClick={choisir}>
        {bud === 'travail' ? '🐻 Bud regarde les photos…' : `🐻 Bud choisit les ${n} meilleures`}</button>
      <button aria-label="Plus de photos" disabled={bud === 'travail' || n >= maxi} onClick={() => setCombien(n + 1)}>＋</button>
    </div>}
    <BoutonDeposer x={x} onToast={onToast} texte="📷 Déposer mes photos" />
    {ouverte != null && l[ouverte] && <Visionneuse l={l} i={ouverte} onI={setOuverte} onFermer={() => setOuverte(null)} />}
    {menu && <div className="bd-recues-fond" onPointerDown={() => { menuLe.current = -1; }} onClick={() => { if (menuLe.current === -1) setMenu(null); }}>
      <div className="bd-recues" onClick={(ev) => ev.stopPropagation()}>
        <button onClick={() => { void partagerPhoto(menu, onToast); setMenu(null); }}>Partager (WhatsApp, mail…)</button>
        <button onClick={() => { void enregistrerPhoto(menu, onToast); setMenu(null); }}>Enregistrer sur le téléphone</button>
        <button onClick={() => { mettreEtoile(menu.id, !menu.etoile); setMenu(null); }}>{menu.etoile ? 'Retirer du carnet' : '⭐ Garder pour le carnet'}</button>
        {peutRetirer(menu.par.id, menu.sortie) && <button onClick={() => { retirerPhoto(menu.id); setMenu(null); }}>Retirer de l'album</button>}
        <CroixFermer onClick={() => setMenu(null)} />
      </div>
    </div>}
  </div>;
}

/** Jours de la sortie, aujourd'hui ou après, sans photo encore : les courses à venir d'un week-end (Seb, 4/12). */
function joursAVenir(x: Sortie, photos: PhotoBuddy[]): string[] {
  const out: string[] = [], auj = aujourdhui();
  for (let t = Date.parse(`${x.debut}T12:00:00Z`); t <= Date.parse(`${x.fin || x.debut}T12:00:00Z`) && out.length < 14; t += 86400e3) {
    const j = new Date(t).toISOString().slice(0, 10);
    if (j >= auj && !photos.some((p) => p.prise_le.startsWith(j))) out.push(j);
  }
  return out;
}

/** Largeur et hauteur d'une photo, lues une fois sur sa petite image (le plein écran en a besoin pour la cadrer). */
const tailles = new Map<string, { w: number; h: number }>();
async function mesurer(p: PhotoBuddy): Promise<{ w: number; h: number }> {
  const deja = tailles.get(p.id);
  if (deja) return deja;
  const u = await adresse(p.id, 'petite', p.envoyee).catch(() => null);
  const t = await new Promise<{ w: number; h: number }>((ok) => {
    if (!u) { ok({ w: 3, h: 4 }); return; }
    const im = new window.Image();
    im.onload = () => ok({ w: im.naturalWidth || 3, h: im.naturalHeight || 4 });
    im.onerror = () => ok({ w: 3, h: 4 });
    im.src = u;
  });
  if (u) tailles.set(p.id, t);
  return t;
}

const heure = (p: PhotoBuddy) => p.prise_le.slice(11, 16).replace(':', ' h ');

/**
 * Une photo en plein écran, comme dans WhatsApp (Seb, 25/11 : « exactement comme ils font ») : la photo entière, on
 * glisse à gauche ou à droite pour changer, deux doigts ou deux touchers pour zoomer, on la tire vers le bas pour
 * fermer. Les gestes sont ceux de PhotoSwipe (bibliothèque éprouvée) ; nos barres (auteur, Partager, ⭐, Retirer)
 * sont posées dessus, un toucher les cache ou les ramène.
 */
export function Visionneuse({ l, i, onI, onFermer, onPlacer }: { l: PhotoBuddy[]; i: number; onI: (i: number) => void; onFermer: () => void; onPlacer?: (p: PhotoBuddy) => void }) {
  const p = l[i];
  const moi = peutRetirer(p.par.id, p.sortie);
  const [plein, setPlein] = useState(false);
  const [partage, setPartage] = useState<Sortie | null>(null);
  const [mot, setMot] = useState('');
  useEffect(() => { if (!mot) return; const t = setTimeout(() => setMot(''), 2500); return () => clearTimeout(t); }, [mot]);
  const etat = useRef({ l, i, onI, onFermer });
  etat.current = { l, i, onI, onFermer };
  const ids = l.map((x) => x.id).join();
  useEffect(() => {
    let vivant = true, pswp: PhotoSwipe | null = null;
    void Promise.all(etat.current.l.map(mesurer)).then((t) => {
      if (!vivant) return;
      const photos = etat.current.l, enCours = new WeakSet<object>();
      const basculer = () => setPlein((v) => !v);
      pswp = new PhotoSwipe({
        // Hauteur et largeur à l'échelle de la grande image (2560 px au plus) : la photo s'ouvre entière, on zoome jusqu'à ses vrais points.
        dataSource: photos.map((x, k) => (x.video ? { html: `<div class="bd-pswp-film" data-k="${k}"></div>` }
          : { src: `photo:${k}`, width: Math.round((t[k].w / Math.max(t[k].w, t[k].h)) * 2560), height: Math.round((t[k].h / Math.max(t[k].w, t[k].h)) * 2560) })),
        index: Math.min(etat.current.i, photos.length - 1),
        bgOpacity: 1, showHideAnimationType: 'fade', arrowPrev: false, arrowNext: false, zoom: false, close: false, counter: false,
        initialZoomLevel: 'fit', secondaryZoomLevel: 2.5, maxZoomLevel: 6,
        tapAction: basculer, imageClickAction: basculer, bgClickAction: basculer, doubleTapAction: 'zoom', escKey: true,
      });
      const hote = pswp;
      // La grande image est lue sur le téléphone (ou sur le serveur la première fois) au moment où on arrive dessus.
      hote.on('contentLoadImage', (ev) => {
        ev.preventDefault();
        const c = ev.content, im = c.element as HTMLImageElement | undefined, x = photos[c.index];
        if (!im || !x || enCours.has(c)) return;
        enCours.add(c);
        c.state = 'loading';
        void adresse(x.id, 'grande', x.envoyee).then((u) => u ?? adresse(x.id, 'petite', x.envoyee)).then((u) => {
          if (!u) { c.onError(); return; }
          im.onload = () => c.onLoaded();
          im.onerror = () => c.onError();
          im.src = u;
        });
      });
      // 🎥 Un film : son lecteur se pose quand on arrive dessus, et se met en pause quand on le quitte.
      hote.on('contentActivate', ({ content: c }) => {
        const el = c.element?.querySelector<HTMLElement>('.bd-pswp-film'), x = photos[c.index];
        if (!el || !x || el.firstChild) return;
        // La couverture du film sert d'image d'attente : sans elle Android montre son dessin gris « lecture » (Seb, 26/11).
        void Promise.all([adresse(x.id, 'video', x.envoyee), adresse(x.id, 'grande', x.envoyee).catch(() => null)]).then(([u, couverture]) => {
          if (!u || el.firstChild) { if (!u) el.textContent = '🕓'; return; }
          const v = document.createElement('video');
          if (couverture) v.poster = couverture;
          v.src = u; v.controls = true; v.playsInline = true; v.preload = 'metadata';
          el.appendChild(v);
        });
      });
      hote.on('contentDeactivate', ({ content: c }) => c.element?.querySelector('video')?.pause());
      hote.on('change', () => { if (hote.currIndex !== etat.current.i) etat.current.onI(hote.currIndex); });
      hote.on('destroy', () => { if (vivant) etat.current.onFermer(); });
      hote.init();
    });
    return () => { vivant = false; pswp?.destroy(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);
  // Les barres sortent de l'écran des buddies pour passer au-dessus de la photo.
  return createPortal(<div className={`bd-vis-barres${plein ? ' plein' : ''}`}>
    <div className="bd-vis-haut">
      <Visage b={p.par} taille={36} />
      <span className="bd-texte"><b>{p.par.pseudo}</b><small>{jourLong(p.prise_le.slice(0, 10))} · {heure(p)}{l.length > 1 ? ` · ${i + 1}/${l.length}` : ''}</small></span>
      <button aria-label="Fermer" onClick={onFermer}>✕</button>
    </div>
    <div className="bd-vis-bas">
      {/* Partager : la photo en carte dans Mountain Buddies, ou son fichier ailleurs (Seb, 3/12). */}
      <button aria-label="Partager" className="bd-vis-icone" onClick={() => { const so = vue(lire()).sorties.find((y) => y.id === p.sortie); if (so && !p.video) setPartage(so); else void partagerPhoto(p); }}><ShareIcon /></button>
      <button className={p.etoile ? 'oui' : ''} onClick={() => mettreEtoile(p.id, !p.etoile)}>{p.etoile ? '⭐ Dans le carnet' : '☆ Pour le carnet'}</button>
      <button aria-label="Enregistrer sur le téléphone" className="bd-vis-icone" onClick={() => void enregistrerPhoto(p, setMot)}><EnregistrerIcon /></button>
      {onPlacer && !p.video && <button onClick={() => onPlacer(p)}>📍 Déplacer</button>}
      {moi && <button onClick={() => { retirerPhoto(p.id); onFermer(); }}>Retirer</button>}
    </div>
    {partage && <div className="pa-sur-photo"><PartageAlbum x={partage} nPhotos={1} onFermer={() => setPartage(null)} onToast={setMot}
      photo={{ id: p.id, ailleurs: () => partagerPhoto(p, setMot) }} /></div>}
    {mot && <div className="pa-mot">{mot}</div>}
  </div>, document.body);
}

/** ⬇ au trait : enregistrer sur le téléphone. */
function EnregistrerIcon() {
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" /></svg>;
}

/** Une photo de la liste : sa petite image tout de suite, la grande quand elle approche de l'écran. */
function PhotoDefile({ p, onClick, onLong }: { p: PhotoBuddy; onClick: () => void; onLong: () => void }) {
  const el = useRef<HTMLButtonElement>(null);
  // Appui long : Partager / Enregistrer (Seb, 5/12) ; le doigt qui bouge (défilement) l'annule.
  const appui = useRef<{ t: number; long: boolean; y: number }>({ t: 0, long: false, y: 0 });
  const lacher = () => window.clearTimeout(appui.current.t);
  const [proche, setProche] = useState(false);
  const [t, setT] = useState(tailles.get(p.id) ?? null);
  useEffect(() => { let vivant = true; if (!t) void mesurer(p).then((x) => { if (vivant) setT(x); }); return () => { vivant = false; }; }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!el.current || typeof IntersectionObserver === 'undefined') { setProche(true); return; }
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setProche(true); o.disconnect(); } }, { rootMargin: '800px 0px' });
    o.observe(el.current);
    return () => o.disconnect();
  }, []);
  // Deux doigts posés sur la photo : elle s'ouvre en plein écran, où l'on zoome (Seb, 3/12 : « avec les doigts, on peut pas zoomer »).
  return <button ref={el} className="bd-defile-photo" style={{ aspectRatio: t ? `${t.w} / ${t.h}` : '3 / 4' }} onClick={() => { if (!appui.current.long) onClick(); }}
    onContextMenu={(ev) => ev.preventDefault()} onPointerUp={lacher} onPointerLeave={lacher} onPointerCancel={lacher}
    onPointerMove={(ev) => { if (Math.abs(ev.clientY - appui.current.y) > 10) lacher(); }}
    onPointerDown={(ev) => { appui.current.long = false; appui.current.y = ev.clientY; lacher(); appui.current.t = window.setTimeout(() => { appui.current.long = true; navigator.vibrate?.(20); onLong(); }, 550); }}
    onTouchStart={(ev) => { if (ev.touches.length >= 2) { ev.preventDefault(); lacher(); onClick(); } }}>
    <Image p={p} taille={proche && !p.video ? 'grande' : 'petite'} />
    {p.video && <i className="bd-film">▶</i>}
    <small>{heure(p)}</small>
  </button>;
}

/**
 * Les photos à la suite, en pleine largeur, qu'on fait défiler de bas en haut comme dans WhatsApp (Seb, 25/11) ;
 * une photo touchée s'ouvre en plein écran. `i` : celle sur laquelle la liste s'ouvre.
 */
export function Defile({ titre, l, i, onFermer }: { titre: string; l: PhotoBuddy[]; i: number; onFermer: () => void }) {
  const [ouverte, setOuverte] = useState<number | null>(null);
  const [menu, setMenuEtat] = useState<PhotoBuddy | null>(null);
  // Le doigt qui se lève après l'appui long ne doit pas refermer le menu tout juste ouvert : seul un nouveau toucher
  // sur le fond le ferme (-1 = touché depuis l'ouverture).
  const menuLe = useRef(0);
  const setMenu = (p: PhotoBuddy | null) => { menuLe.current = Date.now(); setMenuEtat(p); };
  const [mot, setMot] = useState('');
  useEffect(() => { if (!mot) return; const t = setTimeout(() => setMot(''), 3000); return () => clearTimeout(t); }, [mot]);
  const liste = useRef<HTMLDivElement>(null);
  // La liste s'ouvre sur la photo touchée, une fois les hauteurs connues (sinon elle glisserait pendant le chargement).
  useEffect(() => {
    let vivant = true;
    void Promise.all(l.map(mesurer)).then(() => requestAnimationFrame(() => { if (vivant) liste.current?.children[i]?.scrollIntoView({ block: 'start' }); }));
    return () => { vivant = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const nPhotos = l.filter((p) => !p.video).length, nFilms = l.length - nPhotos;
  const jours = [...new Set(l.filter((p) => !p.video).map((p) => p.prise_le.slice(0, 10)))].sort();
  return <div className="bd-defile-ecran">
    <div className="bd-defile-haut">
      <button aria-label="Retour" onClick={onFermer}>‹</button>
      <span className="bd-texte"><b>{titre}</b>
        <small>{nPhotos} photo{nPhotos > 1 ? 's' : ''}{nFilms ? ` · ${nFilms} film${nFilms > 1 ? 's' : ''}` : ''}{jours.length ? ` · ${jourLong(jours[0])}` : ''}</small></span>
    </div>
    <div className="bd-defile-liste" ref={liste}>
      {l.map((p, k) => <PhotoDefile key={p.id} p={p} onClick={() => setOuverte(k)} onLong={() => setMenu(p)} />)}
    </div>
    {ouverte != null && l[ouverte] && <Visionneuse l={l} i={ouverte} onI={setOuverte} onFermer={() => setOuverte(null)} />}
    {menu && <div className="bd-recues-fond" onPointerDown={() => { menuLe.current = -1; }} onClick={() => { if (menuLe.current === -1) setMenu(null); }}>
      <div className="bd-recues" onClick={(ev) => ev.stopPropagation()}>
        <button onClick={() => { void partagerPhoto(menu, setMot); setMenu(null); }}>Partager (WhatsApp, mail…)</button>
        <button onClick={() => { void enregistrerPhoto(menu, setMot); setMenu(null); }}>Enregistrer sur le téléphone</button>
        <CroixFermer onClick={() => setMenu(null)} />
      </div>
    </div>}
    {mot && <div className="pa-mot bd-defile-mot">{mot}</div>}
  </div>;
}

/** Petite horloge au trait sur une photo placée d'après son heure : son lieu est estimé. */
const HORLOGE = '<span class="bd-photo-heure" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">'
  + '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span>';

/** Sur la carte (écran 7) : chaque photo là où elle a été prise. Un toucher l'ouvre en grand. */
export function PhotosSurCarte({ map, photos }: { map: MlMap | null; photos: PhotoBuddy[] }) {
  const [ouverte, setOuverte] = useState<number | null>(null);
  // 📍 Photos sans position (vieilles photos, position retirée par le téléphone) : on en choisit une, puis on touche la carte.
  const [liste, setListe] = useState(false);
  const [aPlacer, setAPlacer] = useState<PhotoBuddy | null>(null);
  // La photo choisie s'ouvre d'abord en grand, pour voir ce que c'est ; un toucher la réduit, puis on touche la carte.
  const [grande, setGrande] = useState(false);
  const placees = photos.filter((p) => p.lon != null && p.lat != null);
  const sansPlace = photos.filter((p) => !p.video && (p.lon == null || p.lat == null));
  // 🕓 Mes photos sans lieu qui tombent sur une trace enregistrée sur ce téléphone : « Placer par l'heure » (Seb, 3/12).
  const [historique, setHistorique] = useState<Passage[]>([]);
  useEffect(() => { if (liste) void lireHistorique().then(setHistorique); }, [liste]);
  const moi = lire().moi ?? 'moi';
  const parHeure = sansPlace.flatMap((p) => {
    const q = p.par.id === moi ? ouEtaisJe(historique, heurePhoto(p.prise_le)) : null;
    return q ? [{ p, q }] : [];
  });
  useEffect(() => {
    if (!map || !aPlacer || grande) return;
    const poser = (ev: maplibregl.MapMouseEvent) => { placerPhoto(aPlacer.id, ev.lngLat.lng, ev.lngLat.lat); setAPlacer(null); };
    map.once('click', poser);
    return () => { map.off('click', poser); };
  }, [map, aPlacer, grande]);
  const cle = placees.map((p) => `${p.id}${p.envoyee}${p.lon}${p.par_heure}`).join();
  useEffect(() => {
    if (!map || !placees.length) return;
    const ms = placees.map((p, i) => {
      const el = document.createElement('button');
      el.className = 'bd-photo-carte';
      el.onclick = () => setOuverte(i);
      if (p.par_heure) { el.innerHTML = HORLOGE; el.title = "Placée d'après l'heure de la photo"; }
      void adresse(p.id, 'petite', p.envoyee).then((u) => { if (u) el.style.backgroundImage = `url("${u}")`; else el.textContent = '🕓'; });
      return new maplibregl.Marker({ element: el }).setLngLat([p.lon!, p.lat!]).addTo(map);
    });
    return () => ms.forEach((m) => m.remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, cle]);
  return <>
    {aPlacer ? <div className="bd-placer">
      <button className="bd-placer-vignette" aria-label="Agrandir la photo" onClick={() => setGrande(true)}><Image p={aPlacer} /></button>
      <b>Touche la carte là où la photo a été prise</b>
      <CroixFermer onClick={() => setAPlacer(null)} />
    </div> : sansPlace.length > 0 && <div className="bd-placer">
      {liste ? <><div className="bd-placer-photos">{sansPlace.map((p) => <button key={p.id} aria-label="Placer cette photo" onClick={() => { setAPlacer(p); setGrande(true); }}><Image p={p} /></button>)}</div>
        {parHeure.length > 0 && <button className="primary bd-placer-heure" onClick={() => { parHeure.forEach(({ p, q }) => placerPhoto(p.id, q.lon, q.lat, true)); setListe(false); }}>
          Placer par l'heure ({parHeure.length})</button>}
        <button onClick={() => setListe(false)}>Fermer</button></>
        : <button className="bd-placer-ouvrir" onClick={() => setListe(true)}>📍 {sansPlace.length} photo{sansPlace.length > 1 ? 's' : ''} à placer</button>}
    </div>}
    {aPlacer && grande && <button className="bd-placer-grande" aria-label="Réduire la photo" onClick={() => setGrande(false)}>
      <Image p={aPlacer} taille="grande" /><b>Touche la photo pour la réduire, puis la carte pour la placer</b>
    </button>}
    {ouverte != null && placees[ouverte] && <Visionneuse l={placees} i={ouverte} onI={setOuverte} onFermer={() => setOuverte(null)}
      onPlacer={(p) => { setOuverte(null); setAPlacer(p); }} />}
  </>;
}
