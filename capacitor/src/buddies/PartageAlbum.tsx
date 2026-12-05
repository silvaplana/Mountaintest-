import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { api, API_URL, nomAffiche } from '../compte/auth';
import { appliquer, envoyerAttente, envoyerMessage, lire, ouvrirDuo, synchroniser, vue, type Buddy, type PhotoBuddy, type Sortie } from './store';
import { Defile, Image } from './Album';
import { dates, Natif, PartagerIcon, useBuddies, Visage } from './Buddies';
import { usePseudo } from './Messages';
import { CroixFermer } from '../CroixFermer';

/**
 * 🔗 Partager l'album d'une sortie (Seb, 3/12, maquette maquettes/partage-album/, spec §7.38). Une feuille : dans
 * Mountain Buddies, un groupe entier, une personne de mes groupes ou n'importe qui par son pseudo (plusieurs à la fois) ;
 * en dessous, un lien pour l'extérieur (WhatsApp, mail…). Le lien ouvre la page de l'album, sans compte ; le message
 * « album » de la messagerie porte le même lien. Un buddy de la sortie peut arrêter les liens de l'album.
 */
export function PartageAlbum({ x, nPhotos, onFermer, onToast, onInviter, onTexte, sortie, photo }: {
  x: Sortie; nPhotos: number; onFermer: () => void; onToast: (m: string) => void;
  /** Depuis l'appui long sur une sortie : « Inviter à rejoindre la sortie » (le partage d'avant). */
  onInviter?: () => void;
  /** Depuis le carnet : « Envoyer le récit en texte » (le partage d'avant). */
  onTexte?: () => void;
  /** Partager la sortie elle-même (appui long sur une sortie) : son résumé et son lien, en message ou ailleurs. */
  sortie?: { lien: () => string; ailleurs: () => Promise<void> };
  /** Une seule photo de l'album (Partager de la vue en grand) : une carte « Photo », ou le fichier ailleurs. */
  photo?: { id: string; ailleurs: () => Promise<void> };
}) {
  const e = useBuddies();
  const moi = e.moi ?? 'moi';
  const [q, setQ] = useState('');
  const [choix, setChoix] = useState<string[]>([]);
  const [trouves, setTrouves] = useState<Buddy[]>([]);
  const [envoi, setEnvoi] = useState(false);
  const pseudos = usePseudo(q);
  const groupes = appliquer(e).filter((g) => g.nature === 'bande');
  const personnes = [...new Map(groupes.flatMap((g) => g.membres).filter((b) => b.id !== moi && b.id !== 'moi').map((b) => [b.id, b])).values()]
    .sort((a, b) => a.pseudo.localeCompare(b.pseudo));
  const t = q.trim().toLowerCase();
  const gs = t ? groupes.filter((g) => g.nom.toLowerCase().includes(t)) : groupes;
  // En cherchant : mes buddies dont le nom contient ce qui est tapé, puis les pseudos trouvés par le serveur.
  const ps = t ? [...personnes.filter((b) => b.pseudo.toLowerCase().includes(t)), ...pseudos.filter((b) => b.id !== moi && !personnes.some((p) => p.id === b.id))] : personnes;
  const basculer = (id: string, b?: Buddy) => {
    setChoix((c) => (c.includes(id) ? c.filter((y) => y !== id) : [...c, id]));
    if (b && !personnes.some((p) => p.id === b.id)) setTrouves((l) => (l.some((y) => y.id === b.id) ? l : [...l, b]));
  };
  const envoyer = async () => {
    setEnvoi(true);
    try {
      let message: { nature: 'album' | 'sortie'; texte: string };
      if (sortie) {
        // Le lien d'invitation doit être connu du serveur avant de partir.
        await Promise.race([envoyerAttente(), new Promise((r) => setTimeout(r, 4000))]);
        message = { nature: 'sortie', texte: JSON.stringify({ s: x.id, n: x.nom, d: dates(x), l: sortie.lien() }) };
      } else message = { nature: 'album', texte: await lienAlbum(x) + (photo ? `/${photo.id}` : '') };
      for (const id of choix) {
        const g = groupes.find((y) => y.id === id);
        const b = g ? undefined : [...personnes, ...trouves].find((y) => y.id === id);
        const dest = g ? { groupe: g.id } : b ? { groupe: await ouvrirDuo(b) } : null;
        if (dest) envoyerMessage(dest, message);
      }
      void synchroniser().catch(() => undefined);
      const quoi = sortie ? 'Sortie envoyée' : photo ? 'Photo envoyée' : 'Album envoyé';
      onToast(choix.length > 1 ? `${quoi} à ${choix.length} conversations` : quoi);
      onFermer();
    } catch (err) { onToast((err as Error).message); } finally { setEnvoi(false); }
  };
  const ailleurs = async () => {
    if (sortie || photo) { await (sortie ?? photo)!.ailleurs(); return; }
    try {
      const code = await lienAlbum(x);
      const texte = `${nomAffiche()} te montre l'album « ${x.nom} » (${nPhotos} photo${nPhotos > 1 ? 's' : ''}) sur Mountain Buddies : ${lienPublic(code)}`;
      if (Capacitor.isNativePlatform()) await Natif.partager({ titre: x.nom, texte });
      else if (navigator.share) await navigator.share({ title: x.nom, text: texte });
      else { await navigator.clipboard.writeText(texte); onToast('Lien copié : colle-le dans un message'); }
    } catch (err) { if ((err as Error)?.name !== 'AbortError') onToast((err as Error).message); }
  };
  const arreter = async () => {
    try {
      await api('DELETE', `/buddies/sorties/${x.id}/lien-album`);
      onToast('Les liens de cet album ne marchent plus. Un nouveau partage en crée un autre.');
      onFermer();
    } catch (err) { onToast((err as Error).message); }
  };
  const ligne = (id: string, v: React.ReactNode, nom: string, sous?: string, b?: Buddy) => (
    <label key={id} className="pa-ligne">{v}<span className="pa-nom">{nom}{sous && <small>{sous}</small>}</span>
      <input type="checkbox" checked={choix.includes(id)} onChange={() => basculer(id, b)} /></label>);
  return <div className="bd-voile" onClick={onFermer}><div className="bd-feuille pa-feuille" onClick={(ev) => ev.stopPropagation()}>
    <CroixFermer onClick={onFermer} />
    <h3>{sortie ? 'Partager la sortie' : photo ? 'Partager la photo' : 'Partager l\'album'}</h3>
    <small className="pa-sous">{x.nom} · {sortie || photo ? dates(x) : `${nPhotos} photo${nPhotos > 1 ? 's' : ''}`}</small>
    <input type="search" className="pa-chercher" value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Pseudo d'un buddy…" />
    <div className="pa-liste">
      {gs.length > 0 && <h4 className="bd-section">Groupes</h4>}
      {gs.map((g) => ligne(g.id, <Visage b={{ id: g.id, nom: g.nom, photo: g.photo }} taille={44} />, g.nom, `Tout le groupe · ${g.membres.length} buddies`))}
      {ps.length > 0 && <h4 className="bd-section">Une personne</h4>}
      {ps.map((b) => ligne(b.id, <Visage b={b} taille={44} />, b.pseudo, undefined, b))}
      {t.length >= 2 && !gs.length && !ps.length && <p className="hint">Personne avec ce pseudo.</p>}
    </div>
    <button className="primary bd-grand" disabled={!choix.length || envoi} onClick={() => void envoyer()}>
      {envoi ? 'Envoi…' : choix.length ? `Envoyer à ${choix.length}` : 'Choisis à qui envoyer'}</button>
    <button className="pa-ailleurs" onClick={() => void ailleurs()}><LienIcone />Envoyer un lien ailleurs (WhatsApp, mail…)</button>
    {onTexte && <button className="bd-lien pa-arreter" onClick={onTexte}>Envoyer le récit en texte</button>}
    {onInviter && <button className="bd-lien pa-arreter" onClick={onInviter}>Inviter à rejoindre la sortie</button>}
    {!sortie && !photo && <button className="bd-lien pa-arreter" onClick={() => void arreter()}>Arrêter les liens de cet album</button>}
  </div></div>;
}

const lienPublic = (code: string) => `${API_URL}/a/${code}`;

/** Mon lien vers l'album (le serveur doit d'abord connaître la sortie : ce qui attend part avant). */
async function lienAlbum(x: Sortie): Promise<string> {
  await Promise.race([envoyerAttente(), new Promise((r) => setTimeout(r, 4000))]);
  try {
    return (await api<{ code: string }>('POST', `/buddies/sorties/${x.id}/lien-album`)).code;
  } catch (err) {
    throw new Error(err instanceof TypeError ? 'Pas de réseau : le partage de l\'album demande le réseau' : (err as Error).message);
  }
}

function LienIcone() {
  return <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>;
}

/** Bouton Partager de l'album (en haut, à côté de ✕). */
export function BoutonPartageAlbum({ onClick }: { onClick: () => void }) {
  return <button onClick={onClick} aria-label="Partager l'album" data-help="Partager l'album : à un groupe, à un buddy, ou un lien vers WhatsApp, mail…"><PartagerIcon /></button>;
}

type InfosAlbum = { code: string; sortie: string; nom: string; dates: string; par: string; photos: string[] };
const infosCache = new Map<string, Promise<InfosAlbum | null>>();
function lireInfos(code: string): Promise<InfosAlbum | null> {
  let p = infosCache.get(code);
  if (!p) {
    p = fetch(`${API_URL}/a/${encodeURIComponent(code)}/infos`).then((r) => (r.ok ? r.json() as Promise<InfosAlbum> : null)).catch(() => { infosCache.delete(code); return null; });
    infosCache.set(code, p);
  }
  return p;
}

/**
 * 📷 Un message « album » dans le fil : trois photos (« +20 »), le nom et les dates. Toucher : l'album dans l'appli si
 * je suis de la sortie, sinon sa page (lecture seule).
 */
export function BulleAlbum({ code: texte, onAlbum }: { code: string; onAlbum?: (sortie: string, code: string) => void }) {
  // « code » : l'album ; « code/photo » : une seule photo de l'album (Seb, 3/12).
  const [code, pid] = texte.split('/');
  const [a, setA] = useState<InfosAlbum | null | undefined>(undefined);
  const [regarder, setRegarder] = useState<{ titre: string; l: PhotoBuddy[]; i: number } | null>(null);
  useEffect(() => { let vivant = true; void lireInfos(code).then((x) => { if (vivant) setA(x); }); return () => { vivant = false; }; }, [code]);
  const quoi = pid ? 'Photo' : 'Album';
  if (a === null) return <span className="bd-msg">📷 {quoi} · ce lien ne marche plus</span>;
  if (!a) return <span className="bd-msg">📷 {quoi}…</span>;
  // Je suis de la sortie : ses photos s'ouvrent en grand, à la suite (sur la photo partagée), pour les regarder
  // (Seb, 3/12 : « la vue sympa ») ; une photo touchée passe en plein écran. Sinon : la page de l'album.
  const ouvrir = () => {
    const v = vue(lire()), x = v.sorties.find((s) => s.id === a.sortie);
    const l = v.photos.filter((p) => p.sortie === a.sortie).sort((p, q) => p.prise_le.localeCompare(q.prise_le));
    if (x && l.length) setRegarder({ titre: x.nom, l, i: Math.max(0, l.findIndex((p) => p.id === pid)) });
    else if (x && onAlbum && !pid) onAlbum(a.sortie, a.code);
    else window.open(lienPublic(a.code) + (pid ? `#p=${pid}` : ''), '_system');
  };
  const n = a.photos.length, vignette = pid ?? a.photos[0];
  return <><Carte quoi={quoi} nom={a.nom} sous={pid ? a.dates : `${a.dates} · ${n} photo${n > 1 ? 's' : ''}`} onClick={ouvrir}>
    {vignette && <img src={`${API_URL}/a/${a.code}/photos/${vignette}/petite`} alt="" loading="lazy" />}</Carte>
  {/* Au-dessus de la messagerie qui coulisse : hors du fil, sur toute la page. */}
  {regarder && createPortal(<div className="pa-regarder"><Defile titre={regarder.titre} l={regarder.l} i={regarder.i} onFermer={() => setRegarder(null)} /></div>, document.body)}</>;
}

/** Une carte sobre dans le fil (Seb, 3/12 : « rester assez sobre ») : vignette à gauche, nature, nom, dates. */
function Carte({ quoi, nom, sous, onClick, children }: { quoi: string; nom: string; sous: string; onClick: () => void; children?: React.ReactNode }) {
  return <button className="pa-bulle" onClick={onClick}>
    <span className="pa-vign">{children}</span>
    <span className="pa-txt"><small className="pa-nat">{quoi}</small><b className="pa-t">{nom}</b><small className="pa-s">{sous}</small></span>
  </button>;
}

/**
 * 🗓 Une sortie partagée dans le fil, en carte (Seb, 3/12 : « le lien de la sortie est totalement pourri ») : sa photo,
 * son nom, ses dates. Toucher : la sortie dans l'appli si j'en suis, sinon son lien pour la rejoindre.
 */
export function BulleSortie({ texte, onSortie }: { texte: string; onSortie?: (sortie: string) => void }) {
  let c: { s: string; n: string; d: string; l: string };
  try { c = JSON.parse(texte); } catch { return <span className="bd-msg">{texte}</span>; }
  const v = vue(lire()), x = v.sorties.find((s) => s.id === c.s);
  const photo = x && !x.photo ? v.photos.find((p) => p.sortie === x.id && !p.video) : undefined;
  const ouvrir = () => { if (x && onSortie) onSortie(x.id); else if (c.l) window.open(c.l, '_system'); };
  return <Carte quoi="Sortie" nom={x?.nom ?? c.n} sous={x ? dates(x) : `${c.d} · toucher pour la rejoindre`} onClick={ouvrir}>
    {x?.photo ? <img src={x.photo} alt="" /> : photo ? <Image p={photo} /> : <SortieIcone />}</Carte>;
}

function SortieIcone() {
  return <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M3 19l6-10 4 6 2-3 6 7z" /></svg>;
}
