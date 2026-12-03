import { useEffect, useRef, useState } from 'react';
import { choisirFacon, faconIcones, type Facon } from './doigt';
import { AvisIcon, PhotoIcon, SouciIcon } from './icones';

export type NatureAvis = 'souci' | 'avis';

/**
 * « Un souci » / « Un avis » (Seb, 1/12, phase de test) : une petite fenêtre, puis le message part dans la discussion
 * avec le support (le Super User répond dans la messagerie). Le souci emporte aussi le journal ; l'avis laisse
 * essayer l'autre façon d'ouvrir les icônes (flèche ou joystick).
 */
/** Au plus 4 photos par message (Seb, 2/12 : une photo de la galerie, ou partagée depuis la galerie). */
const MAX_PHOTOS = 4;

export function Avis({ nature, reponses, photosDepart, onLire, onEnvoyer, onClose }: {
  nature: NatureAvis; reponses: number; photosDepart?: File[]; onLire: () => void; onEnvoyer: (texte: string, photos: File[]) => void; onClose: () => void;
}) {
  const [texte, setTexte] = useState('');
  const [photos, setPhotos] = useState<File[]>(() => (photosDepart ?? []).slice(0, MAX_PHOTOS));
  const galerie = useRef<HTMLInputElement>(null);
  const [vues, setVues] = useState<string[]>([]);
  useEffect(() => {
    const u = photos.map((f) => URL.createObjectURL(f));
    setVues(u);
    return () => u.forEach((x) => URL.revokeObjectURL(x));
  }, [photos]);
  const [facon, setFacon] = useState<Facon>(faconIcones);
  const souci = nature === 'souci';
  return <div className="maj-voile" onClick={onClose}>
    <div className="maj-fenetre avis-fenetre" role="dialog" aria-label={souci ? 'Un souci' : 'Un avis'} onClick={(e) => e.stopPropagation()}>
      <b className="avis-titre">{souci ? <SouciIcon size={28} /> : <AvisIcon size={28} />}{souci ? 'Un souci' : 'Un avis'}</b>
      {reponses > 0 && <button className="avis-reponse" onClick={onLire}>L'équipe t'a répondu · Lire</button>}
      <p>{souci ? "Dis-nous ce qui s'est passé." : 'Une idée, ce que tu aimes ou pas.'}</p>
      <textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={3} maxLength={1900}
        placeholder={souci ? 'Ex. : la carte reste blanche quand je zoome…' : "Ex. : j'aimerais voir les refuges…"} />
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
        <button className="primary" disabled={!texte.trim() && !photos.length} onClick={() => onEnvoyer(texte, photos)}>Envoyer</button>
      </div>
    </div>
  </div>;
}
