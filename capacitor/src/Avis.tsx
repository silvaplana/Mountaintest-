import { useEffect, useRef, useState } from 'react';
import { choisirFacon, faconIcones, type Facon } from './doigt';
import { AvisIcon, PhotoIcon, SouciIcon } from './icones';
import { MicIcon, useDictee } from './buddies/Dictee';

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
  return <div className="maj-voile" onClick={onClose}>
    <div className="maj-fenetre avis-fenetre" role="dialog" aria-label={souci ? 'Un souci' : 'Un avis'} onClick={(e) => e.stopPropagation()}>
      <b className="avis-titre">{souci ? <SouciIcon size={28} /> : <AvisIcon size={28} />}{souci ? 'Un souci' : 'Un avis'}</b>
      <div className="avis-choix">{([['souci', 'Un souci'], ['avis', 'Un avis']] as [NatureAvis, string][]).map(([v, t]) => (
        <button key={v} className={choix === v ? 'on' : ''} onClick={() => setChoix(v)}>{v === 'souci' ? <SouciIcon size={22} /> : <AvisIcon size={22} />}{t}</button>))}
      </div>
      {reponses > 0 && <button className="avis-reponse" onClick={onLire}>L'équipe t'a répondu · Lire</button>}
      <p>{souci ? "Dis-nous ce qui s'est passé." : 'Une idée, ce que tu aimes ou pas.'}</p>
      <div className="avis-texte">
        <textarea value={dictee.partiel ? `${texte} ${dictee.partiel}`.trim() : texte} onChange={(e) => setTexte(e.target.value)} rows={3} maxLength={1900}
          placeholder={souci ? 'Écris ou dis le problème…' : "Ex. : j'aimerais voir les refuges…"} />
        <button className={`avis-micro${dictee.ecoute ? ' on' : ''}`} aria-label="Dicter" onClick={() => void dictee.basculer()}><MicIcon size={28} /></button>
      </div>
      {dictee.ecoute && <small>J'écoute… touche le micro pour finir</small>}
      {vues.length > 0 && <div className="avis-photos">{vues.map((u, i) => <span key={u}><img src={u} alt="" />
        <button aria-label="Enlever la photo" onClick={() => setPhotos(photos.filter((_, j) => j !== i))}>✕</button></span>)}</div>}
      {photos.length < MAX_PHOTOS && <button className="avis-photo" onClick={() => galerie.current?.click()}><PhotoIcon />Ajouter une photo</button>}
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
        <button onClick={onClose}>Annuler</button>
        <button className="primary" disabled={!texte.trim() && !photos.length} onClick={() => onEnvoyer(choix, texte, photos)}>Envoyer</button>
      </div>
    </div>
  </div>;
}
