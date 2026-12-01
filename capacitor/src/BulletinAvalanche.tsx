import { useEffect, useState } from 'react';
import { beraGarde, chargerBera, NIVEAUX, quand, type Bera } from './weather/bera';
import { bulletinUrl } from './weather/liensCourse';
import { BulletinPdf } from './BulletinPdf';

/** Couleurs de l'échelle européenne du risque d'avalanche (1 à 5). */
const COULEURS = ['#ddd', '#ccff66', '#ffff00', '#ff9900', '#ff0000', '#9c0000'];

function Niveau({ n }: { n: number | null }) {
  if (n == null) return null;
  return <span className="bera-niveau" style={{ background: COULEURS[n], color: n >= 5 ? '#fff' : '#1d2421' }}>{n}</span>;
}

/** Rose des pentes : les orientations les plus dangereuses en noir, les autres en gris (comme le bulletin). */
function Rose({ pentes }: { pentes: string[] }) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const noms: Record<string, string> = { SW: 'SO', W: 'O', NW: 'NO' };
  const pt = (a: number, r: number) => `${(60 + r * Math.sin(a)).toFixed(1)},${(60 - r * Math.cos(a)).toFixed(1)}`;
  return (
    <svg viewBox="0 0 120 120" width="150" height="150" aria-label={`Pentes les plus dangereuses : ${pentes.join(', ') || 'aucune'}`}>
      {dirs.map((d, i) => {
        const a1 = ((i - 0.5) * Math.PI) / 4, a2 = ((i + 0.5) * Math.PI) / 4;
        return <path key={d} d={`M60,60 L${pt(a1, 44)} A44,44 0 0 1 ${pt(a2, 44)} Z`}
          fill={pentes.includes(d) ? '#1d2421' : '#d5dbe1'} stroke="#fff" strokeWidth="1.5" />;
      })}
      {dirs.map((d, i) => <text key={d} x={pt((i * Math.PI) / 4, 54).split(',')[0]} y={pt((i * Math.PI) / 4, 54).split(',')[1]}
        fontSize="10" textAnchor="middle" dominantBaseline="middle" fill="currentColor">{noms[d] ?? d}</text>)}
    </svg>
  );
}

/**
 * Bulletin avalanche Météo-France d'un massif, lu dans l'appli (par-dessus la carte, ✕ pour revenir). En bas, la page
 * de la région sur meteofrance.com. Le dernier bulletin vu reste lisible sans réseau.
 */
export function BulletinAvalanche({ massif, onClose, ouvrir }: {
  massif: { n: number; nom: string }; onClose: () => void; ouvrir: (url: string) => void;
}) {
  const [b, setB] = useState<Bera | null>(() => beraGarde(massif.n));
  const [msg, setMsg] = useState('');
  const [voirPdf, setVoirPdf] = useState(false);
  useEffect(() => {
    let live = true;
    setMsg(beraGarde(massif.n) ? '' : 'Chargement du bulletin…');
    chargerBera(massif.n).then((x) => { if (live) { setB(x); setMsg(''); } })
      .catch((e) => {
        if (!live) return;
        const t = e instanceof TypeError ? 'pas de réseau' : (e as Error).message;
        setMsg(beraGarde(massif.n) ? `Dernier bulletin gardé sur le téléphone (${t}).` : `Bulletin indisponible : ${t}.`);
      });
    return () => { live = false; };
  }, [massif.n]);
  const r = b?.risque;
  const texte = (titre: string, v?: string) => (v ? <><h3>{titre}</h3><p className="ski-text">{v}</p></> : null);
  return (
    <div className="ski-page bera">
      <div className="travel-head"><b className="ski-head-title">Avalanche · {massif.nom}</b>
        <button className="close" onClick={onClose} aria-label="Fermer">✕</button></div>
      {msg && <p className="hint">{msg}</p>}
      {b && r && <>
        {b.avis && <p className="error">{b.avis}</p>}
        <div className="bera-risque">
          {r.r2 != null && r.altitude != null ? <>
            <p><Niveau n={r.r2} /> <b>{NIVEAUX[r.r2]}</b> au-dessus de {r.altitude} m</p>
            <p><Niveau n={r.r1} /> <b>{NIVEAUX[r.r1 ?? 0]}</b> en dessous</p>
          </> : r.r2 != null ? <>
            <p><Niveau n={r.r1} /> <b>{NIVEAUX[r.r1 ?? 0]}</b> {r.loc1}</p>
            <p><Niveau n={r.r2} /> <b>{NIVEAUX[r.r2]}</b> {r.loc2}</p>
          </> : <p><Niveau n={r.r1} /> <b>Risque {NIVEAUX[r.r1 ?? 0]?.toLowerCase()}</b></p>}
        </div>
        {r.commentaire && <p className="ski-text">{r.commentaire}</p>}
        <div className="bera-rose"><Rose pentes={b.pentes} />{b.pentes_commentaire && <p className="ski-text">{b.pentes_commentaire}</p>}</div>
        {texte('En résumé', b.resume)}
        {!b.resume && texte('Départs provoqués', b.accidentel)}
        {!b.resume && texte('Départs spontanés', b.naturel)}
        {texte('Stabilité du manteau neigeux', b.stabilite)}
        {texte('Qualité de la neige', b.qualite)}
        {(b.enneigement.sud != null || b.enneigement.niveaux.length > 0) && <><h3>Enneigement</h3>
          {b.enneigement.sud != null && <p className="ski-text">Neige continue dès {b.enneigement.nord} m au nord, {b.enneigement.sud} m au sud.</p>}
          {b.enneigement.niveaux.length > 0 && <table className="ski-table bera-neige"><tbody>
            <tr><th>Altitude</th><th>Nord</th><th>Sud</th></tr>
            {b.enneigement.niveaux.map((x) => <tr key={x.alti}><td>{x.alti} m</td><td>{x.n} cm</td><td>{x.s} cm</td></tr>)}
          </tbody></table>}</>}
        {texte('Météo', b.meteo)}
        {(b.j2 || r.maxi_j2 != null) && <><h3>Tendance le lendemain</h3>
          <p className="ski-text">{r.maxi_j2 != null && <><Niveau n={r.maxi_j2} /> </>}{b.j2}</p></>}
        <p className="hint">Bulletin Météo-France du {quand(b.date)}, valable jusqu'au {quand(b.validite)}{b.amendement ? ' (modifié)' : ''}.</p>
      </>}
      <button className="primary" onClick={() => setVoirPdf(true)}>Voir le PDF officiel</button>
      <button onClick={() => ouvrir(bulletinUrl(massif))}>Toute la région sur meteofrance.com</button>
      {voirPdf && <BulletinPdf massif={massif} onClose={() => setVoirPdf(false)} />}
    </div>
  );
}
