/**
 * « Mont Fallère ailleurs » (Seb, 3/12) : trois boutons qui cherchent le sommet sur skitour, Camptocamp et Gulliver.
 * Simple recherche web limitée à chaque site : rien n'est copié (Gulliver n'a ni API ni licence ouverte).
 */
const SITES: [string, string, string][] = [
  ['skitour', 'skitour.fr', 'sorties, topos'],
  ['Camptocamp', 'camptocamp.org', 'itinéraires'],
  ['Gulliver', 'gulliver.it', 'sorties, conditions'],
];
export const chercherSur = (site: string, nom: string) =>
  `https://www.google.com/search?q=${encodeURIComponent(`site:${site} ${nom}${site === 'gulliver.it' ? ' scialpinismo' : ' ski'}`)}`;

export function Ailleurs({ nom }: { nom: string }) {
  if (!nom.trim()) return null;
  return (
    <div className="ailleurs">
      <h4>{nom} ailleurs</h4>
      <div className="row">
        {SITES.map(([titre, site, quoi]) => (
          <button key={site} onClick={() => window.open(chercherSur(site, nom), '_system')}
            data-help={`Chercher ${nom} sur ${titre}`}><b>{titre}</b><small>{quoi}</small></button>))}
      </div>
    </div>
  );
}
