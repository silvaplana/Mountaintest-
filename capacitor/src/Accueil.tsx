import { useState } from 'react';
import { iconesAGauche } from './doigt';
import { ACCUEIL_ORIGINE, actusAMontrer, estMasquee, idAccueil, masquer, type Actu } from './actus';

const CLE = 'accueilVu';
const TOUJOURS = 'accueilToujours';
// Avant le 30/11, le panneau ne venait qu'une fois ; qui avait décoché la case de Mon compte ne le revoit pas.
try { if (localStorage.getItem(TOUJOURS) === '0') { masquer(ACCUEIL_ORIGINE); localStorage.removeItem(TOUJOURS); } } catch { /* ignoré */ }

/** Case du profil « Afficher l'aide à l'ouverture » : le contraire de « Ne plus me la montrer » (Seb, 30/11). */
export const aideAOuverture = () => !estMasquee(idAccueil());
export const choisirAideAOuverture = (oui: boolean) => masquer(idAccueil(), !oui);

/**
 * Panneau d'accueil (Seb, 26/11) : le but en deux phrases (texte de Seb, ou celui publié par le Super User depuis le
 * 30/11), puis comment avoir l'aide : appui long sur la flèche, sur la carte comme dans l'écran des « buddies ».
 * Il revient à chaque ouverture tant qu'on n'a pas touché « Ne plus me la montrer » (Seb, 30/11).
 */
/** Texte de Seb (26/11), tant que le Super User n'en a pas publié d'autre. */
export const TEXTE_ACCUEIL = "Mountain Buddies, c'est la carte magique dans ta poche, même sans réseau, pour préparer, vivre et revivre tes sorties outdoor.\n"
  + "Et c'est collaboratif : traces, topos, photos, vidéos, vidéos 3D, dépenses communes, positions et messagerie, partagées avec ta bande.";

/** Le panneau va s'ouvrir à cette ouverture. */
export const accueilAOuvrir = aideAOuverture;

export default function Accueil({ texte, onPremiereFois, onFerme }: { texte?: string; onPremiereFois?: () => void; onFerme?: () => void }) {
  const [vu, setVu] = useState(() => !accueilAOuvrir());
  if (vu) return null;
  const fermer = (plusJamais = false) => {
    if (plusJamais) masquer(idAccueil());
    let premiere = false;
    try { premiere = localStorage.getItem(CLE) !== '1'; localStorage.setItem(CLE, '1'); } catch { /* ignoré */ }
    setVu(true);
    onFerme?.();
    if (premiere) onPremiereFois?.();
  };
  const cote = iconesAGauche() ? 'gauche' : 'droite';
  return <div className="accueil-voile">
    <div className="accueil" role="dialog" aria-label="Bienvenue">
      <img src="logo.svg" alt="" />
      <h2>Bienvenue !</h2>
      {(texte || TEXTE_ACCUEIL).split(/\n+/).filter((l) => l.trim()).map((l, i) => <p key={i}>{l}</p>)}
      <div className="accueil-aide">
        <span className="accueil-fleche">{iconesAGauche() ? '▶' : '◀'}</span>
        <span><b>Besoin d'aide ?</b><br />Appuie longtemps sur la flèche en haut à {cote}, sur la carte comme dans le second écran (👥), celui de tes «&nbsp;buddies&nbsp;»&nbsp;: chaque bouton dit ce qu'il fait.</span>
      </div>
      <button className="primary" onClick={() => fermer()}>C'est parti</button>
      <button className="accueil-plus" onClick={() => fermer(true)}>Ne plus me la montrer</button>
    </div>
  </div>;
}

const jour = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

/**
 * 📰 Les actus du Super User (Seb, 30/11), une fenêtre à la fois, à chaque ouverture de l'appli jusqu'à leur date de
 * fin : « OK » la ferme pour cette fois, « Ne plus me la montrer » pour toujours.
 */
export function FenetreActus({ actus }: { actus: Actu[] }) {
  const [vues, setVues] = useState<string[]>([]);
  const a = actus.find((x) => !vues.includes(x.id) && actusAMontrer().some((y) => y.id === x.id));
  if (!a) return null;
  const fermer = (plusJamais: boolean) => { if (plusJamais) masquer(a.id); setVues((v) => [...v, a.id]); };
  return <div className="accueil-voile">
    <div className="accueil actu" role="dialog" aria-label="Actu">
      <small className="actu-date">{jour(a.publiee_le)}</small>
      {a.texte.split(/\n+/).filter((l) => l.trim()).map((l, i) => <p key={i}>{l}</p>)}
      <button className="primary" onClick={() => fermer(false)}>OK</button>
      <button className="accueil-plus" onClick={() => fermer(true)}>Ne plus me la montrer</button>
    </div>
  </div>;
}
