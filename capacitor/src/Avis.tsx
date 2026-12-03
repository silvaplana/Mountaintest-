import { useEffect, useRef, useState } from 'react';
import { choisirFacon, faconIcones, type Facon } from './doigt';
import { AvisIcon, PhotoIcon, SouciIcon } from './icones';
import { MicIcon, useDictee } from './buddies/Dictee';
import { captureEcran } from './signaler';
import { useSheet } from './useSheet';

export type NatureAvis = 'souci' | 'avis';

/**
 * « Un souci » / « Un avis » (Seb, 1/12, phase de test) : une petite fenêtre, puis le message part dans la discussion
 * avec le support (le Super User répond dans la messagerie). Le souci emporte aussi le journal ; l'avis laisse
 * essayer l'autre façon d'ouvrir les icônes (flèche ou joystick).
 */
/** Au plus 4 photos par message (Seb, 2/12 : une photo de la galerie, ou partagée depuis la galerie). */
const MAX_PHOTOS = 4;

export function Avis({ nature, reponses, photosDepart, onLire, onEnvoyer, onToast, onClose }: {
  nature: NatureAvis; reponses: number; photosDepart?: File[]; onLire: () => void;
  onEnvoyer: (nature: NatureAvis, texte: string, photos: File[]) => void; onToast: (m: string) => void; onClose: () => void;
}) {
  // Seb, 3/12 (secouer le téléphone) : on choisit souci ou avis dans la fenêtre, et on peut dicter.
  const [choix, setChoix] = useState<NatureAvis>(nature);
  const [texte, setTexte] = useState('');
  const dictee = useDictee((t) => setTexte((v) => (v.trim() ? `${v.trim()} ${t}` : t)), onToast);
  const [photos, setPhotos] = useState<File[]>(() => (photosDepart ?? []).slice(0, MAX_PHOTOS));
  const galerie = useRef<HTMLInputElement>(null);
  const [vues, setVues] = useState<string[]>([]);
  useEffect(() => {
    const u = photos.map((f) => URL.createObjectURL(f));
    setVues(u);
    return () => u.forEach((x) => URL.revokeObjectURL(x));
  }, [photos]);
  const [facon, setFacon] = useState<Facon>(faconIcones);
  const souci = choix === 'souci';
  // Seb, 3/12 : un panneau du bas qu'on descend (poignée, ou toucher le titre) pour voir l'écran et refaire la capture.
  const sheet = useSheet('avis', { depart: 2, defaut: 2 });
  const [cache, setCache] = useState(false);
  const recapturer = async () => {
    setCache(true);
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    try {
      const f = await captureEcran();
      if (f) setPhotos((p) => [f, ...p].slice(0, MAX_PHOTOS));
    } finally { setCache(false); }
  };
  return <div className="avis-bas" style={cache ? { visibility: 'hidden' } : undefined}>
    <section className={`sheet avis-fenetre${sheet.classe}`} role="dialog" aria-label={souci ? 'Un souci' : 'Un avis'}>
      <div {...sheet.prise}><div className="handle" />
        {/* Pas de titre (Seb, 3/12) : le choix Un souci | Un avis en tient lieu, avec ✕ pour fermer. */}
        <div className="avis-titre"><div className="avis-choix">{([['souci', 'Un souci'], ['avis', 'Un avis']] as [NatureAvis, string][]).map(([v, t]) => (
          <button key={v} className={choix === v ? 'on' : ''} onClick={() => setChoix(v)}>{v === 'souci' ? <SouciIcon size={22} /> : <AvisIcon size={22} />}{t}</button>))}
        </div>
          <button className="avis-fermer" aria-label="Fermer" onClick={onClose}>✕</button></div>
      </div>
      {reponses > 0 && <button className="avis-reponse" onClick={onLire}>L'équipe t'a répondu · Lire</button>}
      <p>{souci ? "Dis-nous ce qui s'est passé." : 'Une idée, ce que tu aimes ou pas.'}</p>
      <div className="avis-texte">
        <textarea value={dictee.partiel ? `${texte} ${dictee.partiel}`.trim() : texte} onChange={(e) => setTexte(e.target.value)} rows={3} maxLength={1900}
          placeholder={souci ? 'Écris ou dis le problème…' : "Ex. : j'aimerais voir les refuges…"} />
        {/* Pendant l'écoute, le micro devient une flèche rouge : on la touche quand on a fini (Seb, 3/12). */}
        <button className={`avis-micro${dictee.ecoute ? ' on' : ''}`} aria-label={dictee.ecoute ? "J'ai fini" : 'Dicter'} onClick={() => void dictee.basculer()}>
          {dictee.ecoute ? <FlecheFini /> : <MicIcon size={28} />}</button>
      </div>
      {dictee.ecoute && <small className="avis-ecoute">J'écoute… touche la flèche rouge quand tu as fini</small>}
      {vues.length > 0 && <div className="avis-photos">{vues.map((u, i) => <span key={u}><img src={u} alt="" />
        <button aria-label="Enlever la photo" onClick={() => setPhotos(photos.filter((_, j) => j !== i))}>✕</button></span>)}</div>}
      {photos.length < MAX_PHOTOS && <div className="avis-ajouts">
        <button className="avis-photo" onClick={() => void recapturer()}><CaptureIcon />Capturer l'écran</button>
        <button className="avis-photo" onClick={() => galerie.current?.click()}><PhotoIcon />Une photo</button>
      </div>}
      <input ref={galerie} type="file" accept="image/*" multiple hidden onChange={(e) => {
        const l = Array.from(e.target.files ?? []); e.target.value = '';
        setPhotos((p) => [...p, ...l].slice(0, MAX_PHOTOS));
      }} />
      {!souci && <div className="avis-mode"><span>Mode :</span>
        {([['joystick', 'Joystick'], ['fleche', 'Classique']] as [Facon, string][]).map(([v, t]) => (
          <button key={v} className={facon === v ? 'on' : ''} onClick={() => { choisirFacon(v); setFacon(v); }}>{t}</button>))}
      </div>}
      <small>Joints tout seuls : {souci ? 'version, téléphone et journal' : 'version et téléphone'}</small>
      <div className="avis-boutons">
        <button className="primary" disabled={!texte.trim() && !photos.length} onClick={() => onEnvoyer(choix, texte, photos)}>Envoyer</button>
      </div>
    </section>
  </div>;
}

/** Flèche « j'ai fini » de la dictée, au trait. */
function FlecheFini() {
  return <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 19V5M5 12l7-7 7 7" /></svg>;
}

/** Capture de l'écran : un cadre aux coins marqués, au trait. */
function CaptureIcon() {
  return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><circle cx="12" cy="12" r="3" /></svg>;
}
