// Calque « Hors ligne » (Seb, 30/11, maquette 14) : plus de panneau en bas. En haut, la consigne de l'appui long
// et le compteur « Stockage téléphone », qui ouvre ici la place prise sur le téléphone ; la croix à droite la referme.
import { useEffect, useState } from 'react';
import { formatBytes } from '../Usage';
import { CroixFermer } from '../CroixFermer';
import { useDeplacer } from '../deplacer';
import { cheminsInfo, measurePhoneSpace, serverSpace, type CheminsInfo, type PhoneSpace, type ServerSpace } from './phoneSpace';

const PARTS: { key: 'cartes' | 'photos' | 'donnees'; label: string; color: string }[] = [
  { key: 'cartes', label: 'Cartes', color: '#0f7a45' },
  { key: 'photos', label: 'Photos et vidéos', color: '#3e5368' },
  { key: 'donnees', label: 'Données (traces, groupes…)', color: '#9fb1c2' },
];

const SRV_PARTS: { key: 'photos' | 'fichiers' | 'donnees'; label: string; color: string }[] = [
  { key: 'photos', label: 'Mes photos et films', color: '#3e5368' },
  { key: 'fichiers', label: 'Mes fichiers joints', color: '#7a8ea3' },
  { key: 'donnees', label: 'Mes traces et messages', color: '#9fb1c2' },
];

const HandIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 11V5a2 2 0 0 1 4 0v6M13 10a2 2 0 0 1 4 0v4a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-3l-2-4a1.6 1.6 0 0 1 2.6-1.8L9 14" />
  </svg>
);

/** Compteur à aiguille, au trait (Seb, 30/11) : le stockage du téléphone. */
export const GaugeIcon = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <path d="M3.5 17a8.5 8.5 0 1 1 17 0M12 17l4.5-5.5M6 13l1.3.6M12 8.5v1.4M18 13l-1.3.6" /><circle cx="12" cy="17" r="1.6" />
  </svg>
);

/** squares : tuiles téléchargées ; squaresBytes : leur poids, pour la moyenne. */
export function PhoneSpacePanel({ cartes, squares, squaresBytes, ouvert, onOuvrir, onFermer, zoneOuverte }: {
  cartes: number; squares: number; squaresBytes: number; ouvert: boolean; onOuvrir: () => void; onFermer: () => void; zoneOuverte: boolean;
}) {
  const [space, setSpace] = useState<PhoneSpace | null>(null);
  const [srv, setSrv] = useState<ServerSpace | null>(null);
  const [chemins, setChemins] = useState<CheminsInfo | null>(null);
  useEffect(() => {
    void measurePhoneSpace(cartes).then((sp) => { setSpace(sp); return serverSpace(sp.total).then(setSrv); }).catch(() => {});
  }, [cartes]);
  // Super User (Seb, 2/12) : la base des chemins OSM du serveur compte aussi dans la place prise.
  useEffect(() => { if (srv?.tous) void cheminsInfo().then(setChemins); }, [srv?.tous]);
  const total = (x: { photos: number; fichiers: number; donnees: number }) => x.photos + x.fichiers + x.donnees;
  // Légende : croix ronde pour la masquer (elle revient au prochain allumage du calque) et glisser pour la déplacer (Seb, 5/12).
  const [cachee, setCachee] = useState(false);
  const deplace = useDeplacer();

  // Fermé : la consigne et le compteur, tant que le sélectionneur n'est pas ouvert (il a son propre compteur).
  if (!ouvert) return zoneOuverte || cachee ? null : (
    // Une légende sur deux lignes (Seb, 30/11) : l'icône de chaque geste, puis ce qu'il fait.
    <div className="hl-consigne" {...deplace.props} style={deplace.style}>
      <CroixFermer onClick={() => setCachee(true)} />
      <div className="hl-ligne"><HandIcon /><span>Appui court sur la carte pour faire apparaître le sélectionneur de tuiles</span></div>
      <button className="hl-ligne" onClick={onOuvrir}><GaugeIcon /><span>Stockage téléphone</span></button>
      {/* Ce que sont les traits de couleur (Seb, 03/12) : mes traces enregistrées. */}
      <div className="hl-ligne"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" className="hl-trace-ico" aria-hidden="true"><path d="M3 18c3-1 4-8 8-8s4 6 10-4" /></svg><span>Mes traces enregistrées</span></div>
    </div>
  );

  return (
    <div className="sel-panneau sel-haut phone-space hl-place">
      <div className="travel-head"><span className="hl-titre"><GaugeIcon size={24} /><span>Stockage téléphone<br /><b>{space ? formatBytes(space.total) : '…'}</b></span></span>
        <span className="head-btns"><button onClick={onFermer} aria-label="Fermer">✕</button></span></div>
      {space && <>
        <div className="phone-space-bar">
          {PARTS.map((p) => space[p.key] > 0 && (
            <div key={p.key} style={{ flexGrow: Math.max(space[p.key], space.total * 0.02), background: p.color }} />
          ))}
        </div>
        {PARTS.map((p) => (
          <div key={p.key} className="phone-space-row">
            <span className="phone-space-dot" style={{ background: p.color }} />
            <span>{p.label}</span><b>{formatBytes(space[p.key])}</b>
          </div>
        ))}
        <p className="phone-space-tiles"><b>{squares} tuile{squares > 1 ? 's' : ''} téléchargée{squares > 1 ? 's' : ''}</b>
          {squares > 0 && <> · <b>≈ {formatBytes(squaresBytes / squares)}</b> par tuile en moyenne</>}</p>
        <p className="phone-space-legend"><span className="leg vert" /> SCAN 25 (tout) <span className="leg bleu" /> Plan IGN seul</p>
        {space.libre != null && <p className="phone-space-free">Encore {formatBytes(space.libre)} libres sur le téléphone.</p>}
        {/* Sur le serveur (Seb, 26/11) : chacun voit la sienne ; le Super User voit celle de tout le monde. */}
        {srv && <>
          <p className="phone-space-tiles"><b>{formatBytes(total(srv.moi))}</b> à moi sur le serveur</p>
          {SRV_PARTS.map((p) => (
            <div key={p.key} className="phone-space-row">
              <span className="phone-space-dot" style={{ background: p.color }} />
              <span>{p.label}</span><b>{formatBytes(srv.moi[p.key])}</b>
            </div>
          ))}
        </>}
        {srv?.tous && <>
          <p className="phone-space-tiles"><b>Tout le monde</b> · serveur / téléphone</p>
          {srv.tous.map((x, i) => (
            <div key={i} className="phone-space-row">
              <span style={{ flex: 1 }}>{x.pseudo || '—'}</span>
              <b style={{ whiteSpace: 'nowrap' }}>{formatBytes(total(x))}</b>
              <b className="phone-space-tel">{x.telephone != null ? formatBytes(x.telephone) : '—'}</b>
            </div>
          ))}
          <p className="phone-space-free">Total sur le serveur : {formatBytes(srv.tous.reduce((n, x) => n + total(x), 0))}.
            Téléphone : envoyé par chaque appli une fois par jour.</p>
          {chemins && (
            <div className="phone-space-row">
              <span style={{ flex: 1 }}>Carte des chemins (types de chemin)</span>
              <b style={{ whiteSpace: 'nowrap' }}>{chemins.octets ? formatBytes(chemins.octets + (chemins.cache ?? 0)) : formatBytes(chemins.cache ?? 0)}</b>
            </div>
          )}
          {chemins && <p className="phone-space-free">{chemins.regions.length
            ? `OpenStreetMap du ${new Date(chemins.regions[0].date).toLocaleDateString('fr-FR')}, mise à jour chaque lundi.`
            : 'Pas encore de base des chemins sur le serveur : recherche par le serveur public, gardée 30 jours.'}</p>}
        </>}
      </>}
    </div>
  );
}
