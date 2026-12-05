/**
 * Croix ronde en haut à droite qui ferme un panneau ou une feuille (Seb, 5/12 : « plus de bouton Annuler, toujours une
 * croix en haut à droite »). Elle se place en haut à droite de son parent (position absolue, voir .croix-fermer).
 */
export function CroixFermer({ onClick, label = 'Fermer' }: { onClick: () => void; label?: string }) {
  return <button className="croix-fermer" aria-label={label} onClick={onClick}>✕</button>;
}
