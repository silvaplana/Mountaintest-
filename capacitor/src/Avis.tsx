import { useState } from 'react';
import { choisirFacon, faconIcones, type Facon } from './doigt';
import { AvisIcon, SouciIcon } from './icones';

export type NatureAvis = 'souci' | 'avis';

/**
 * « Un souci » / « Un avis » (Seb, 1/12, phase de test) : une petite fenêtre, puis le message part dans la discussion
 * avec le support (le Super User répond dans la messagerie). Le souci emporte aussi le journal ; l'avis laisse
 * essayer l'autre façon d'ouvrir les icônes (flèche ou joystick).
 */
export function Avis({ nature, reponses, onLire, onEnvoyer, onClose }: {
  nature: NatureAvis; reponses: number; onLire: () => void; onEnvoyer: (texte: string) => void; onClose: () => void;
}) {
  const [texte, setTexte] = useState('');
  const [facon, setFacon] = useState<Facon>(faconIcones);
  const souci = nature === 'souci';
  return <div className="maj-voile" onClick={onClose}>
    <div className="maj-fenetre avis-fenetre" role="dialog" aria-label={souci ? 'Un souci' : 'Un avis'} onClick={(e) => e.stopPropagation()}>
      <b className="avis-titre">{souci ? <SouciIcon size={28} /> : <AvisIcon size={28} />}{souci ? 'Un souci' : 'Un avis'}</b>
      {reponses > 0 && <button className="avis-reponse" onClick={onLire}>L'équipe t'a répondu · Lire</button>}
      <p>{souci ? "Dis-nous ce qui s'est passé." : 'Une idée, ce que tu aimes ou pas.'}</p>
      <textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={3} maxLength={1900}
        placeholder={souci ? 'Ex. : la carte reste blanche quand je zoome…' : "Ex. : j'aimerais voir les refuges…"} />
      {!souci && <div className="avis-mode"><span>Mode :</span>
        {([['joystick', 'Joystick'], ['fleche', 'Classique']] as [Facon, string][]).map(([v, t]) => (
          <button key={v} className={facon === v ? 'on' : ''} onClick={() => { choisirFacon(v); setFacon(v); }}>{t}</button>))}
      </div>}
      <small>Joints tout seuls : {souci ? 'version, téléphone et journal' : 'version et téléphone'}</small>
      <div className="avis-boutons">
        <button onClick={onClose}>Annuler</button>
        <button className="primary" disabled={!texte.trim()} onClick={() => onEnvoyer(texte)}>Envoyer</button>
      </div>
    </div>
  </div>;
}
