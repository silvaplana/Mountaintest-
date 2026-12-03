import { useEffect, useState } from 'react';
import { repondreParDessus, suivreDemandeParDessus } from './appel';

/**
 * Avant le premier appel par le téléphone sur Android (Seb, 3/12) : on prévient qu'on va ouvrir les réglages, pour que
 * l'appli reste devant pendant l'appel.
 */
export function AvantAppel() {
  const [n, setN] = useState<string | null>(null);
  useEffect(() => suivreDemandeParDessus(setN), []);
  if (!n) return null;
  return <div className="bd-voile" onClick={() => repondreParDessus(false)}><div className="bd-feuille" onClick={(ev) => ev.stopPropagation()}>
    <h3>Garder l’appli devant pendant l’appel</h3>
    <p>Pour que Mountain Buddies reste devant pendant l’appel, active « Afficher par-dessus les autres applis » pour Mountain Buddies, puis reviens et rappelle.</p>
    <button className="primary" data-help="Ouvrir le réglage du téléphone" onClick={() => repondreParDessus(true)}>Ouvrir les réglages</button>
    <button onClick={() => repondreParDessus(false)}>Appeler sans</button>
  </div></div>;
}
