import { useEffect, useState } from 'react';
import { BulletinPdf } from './BulletinPdf';
import { MASSIFS_BERA, nomRegionBera, regionBera } from './weather/liensCourse';
import { chargerDessinBera, chargerZoneBera, type Enneigement, type MassifDuJour } from './weather/bera';
import { BulletinEawsVue } from './BulletinEaws';
import { chargerEaws, PAYS_EAWS, REGIONS_EAWS, regionEaws, type RegionDuJour, type RegionEaws } from './weather/eaws';

type Massif = { n: number; nom: string };
const ZONES = ['alpes-du-nord', 'alpes-du-sud', 'pyrenees', 'corse'].map((z) => {
  const massifs = MASSIFS_BERA.filter((m) => regionBera(m) === z);
  return { z, nom: nomRegionBera(massifs[0]), massifs };
});

/** Pastille du risque du jour (échelle européenne 1 à 5, couleurs Météo-France). */
const Risque = ({ r }: { r?: number | null }) =>
  <span className={`bera-r r${r ?? 0}`} aria-label={r ? `risque ${r}` : 'risque inconnu'}>{r ?? '·'}</span>;

/**
 * Bouton « Avalanche » de la barre météo (Seb, 2/12) : les grandes zones dépliables, puis leurs massifs avec le risque
 * du jour ; toucher un massif ouvre son PDF. « Comparer » montre l'enneigement de tous les massifs d'une zone.
 */
export function BulletinsAvalanche({ ici, centre, onClose }: {
  ici: Massif | null; onClose: () => void;
  /** Lieu regardé (centre de la carte, ou la course) : met en avant sa région hors de France. */
  centre?: { lat: number; lon: number };
}) {
  const ailleurs = !ici && centre ? regionEaws(centre.lat, centre.lon) : null;
  const [ouverte, setOuverte] = useState<string | null>(ici ? regionBera(ici) : ailleurs ? ailleurs.pays : null);
  // Hors de France (Seb, 3/12) : Italie, Suisse, Autriche, Espagne et Andorre, par les données ouvertes EAWS.
  const [eaws, setEaws] = useState<Record<string, RegionDuJour>>({});
  const [regionOuverte, setRegionOuverte] = useState<RegionEaws | null>(null);
  const [jour, setJour] = useState<Record<number, MassifDuJour>>({});
  const [msg, setMsg] = useState('');
  const [pdf, setPdf] = useState<Massif | null>(null);
  const [comparer, setComparer] = useState<string | null>(null);

  useEffect(() => {
    const ids = REGIONS_EAWS.filter((r) => r.pays === ouverte && !eaws[r.id]).map((r) => r.id);
    if (!ids.length) return;
    let live = true;
    setMsg('');
    chargerEaws(ids)
      .then((l) => { if (live) setEaws((j) => ({ ...j, ...Object.fromEntries(l.map((x) => [x.id, x])) })); })
      .catch((e) => {
        if (!live) return;
        // L'erreur va aussi dans chaque région : la fenêtre du bulletin la montre au lieu de « Chargement… » sans fin.
        const erreur = e instanceof TypeError ? 'pas de réseau' : (e as Error).message;
        setMsg(`Bulletins indisponibles : ${erreur}.`);
        setEaws((j) => ({ ...j, ...Object.fromEntries(ids.map((id) => [id, { id, erreur }])) }));
      });
    return () => { live = false; };
  }, [ouverte]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const zone = ZONES.find((x) => x.z === ouverte);
    if (!zone || zone.massifs.every((m) => jour[m.n])) return;
    let live = true;
    setMsg('');
    chargerZoneBera(zone.massifs.map((m) => m.n))
      .then((l) => { if (live) setJour((j) => ({ ...j, ...Object.fromEntries(l.map((x) => [x.id, x])) })); })
      .catch((e) => { if (live) setMsg(`Risques du jour indisponibles : ${e instanceof TypeError ? 'pas de réseau' : (e as Error).message}.`); });
    return () => { live = false; };
  }, [ouverte]); // eslint-disable-line react-hooks/exhaustive-deps

  const zc = ZONES.find((x) => x.z === comparer);
  return (
    <div className="bera-liste">
      <div className="travel-head"><b className="ski-head-title">Bulletins avalanche</b>
        <button className="close" onClick={onClose} aria-label="Fermer">✕</button></div>
      {msg && <p className="hint">{msg}</p>}
      <div className="bera-zones">
        {ZONES.map((zone) => {
          const ouv = ouverte === zone.z;
          return (
            <div key={zone.z} className="bera-zone">
              <div className="bera-zt">
                <button className="bera-plier" aria-expanded={ouv} onClick={() => setOuverte(ouv ? null : zone.z)}>
                  <span className="chev">{ouv ? '▾' : '▸'}</span>{zone.nom}</button>
                {ouv && <button className="bera-comparer" onClick={() => setComparer(zone.z)}>Comparer</button>}
              </div>
              {ouv && zone.massifs.map((m) => (
                <button key={m.n} className={`bera-m${ici?.n === m.n ? ' ici' : ''}`} onClick={() => setPdf(m)}>
                  <Risque r={jour[m.n]?.maxi} /><span className="nom">{m.nom}</span>
                  {ici?.n === m.n && <span className="tag">centre de la carte</span>}
                </button>
              ))}
            </div>
          );
        })}
        {PAYS_EAWS.map((pays) => {
          const ouv = ouverte === pays;
          return (
            <div key={pays} className="bera-zone">
              <div className="bera-zt">
                <button className="bera-plier" aria-expanded={ouv} onClick={() => setOuverte(ouv ? null : pays)}>
                  <span className="chev">{ouv ? '▾' : '▸'}</span>{pays}</button>
              </div>
              {ouv && REGIONS_EAWS.filter((r) => r.pays === pays).map((r) => (
                <button key={r.id} className={`bera-m${ailleurs?.id === r.id ? ' ici' : ''}`} onClick={() => setRegionOuverte(r)}>
                  <Risque r={eaws[r.id]?.maxi} /><span className="nom">{r.nom}</span>
                  {ailleurs?.id === r.id && <span className="tag">centre de la carte</span>}
                </button>
              ))}
            </div>
          );
        })}
      </div>
      {regionOuverte && <BulletinEawsVue region={regionOuverte} jour={eaws[regionOuverte.id]} onClose={() => setRegionOuverte(null)} />}
      {zc && <Comparer zone={zc} ici={ici} jour={jour} ouvrir={setPdf} onClose={() => setComparer(null)} />}
      {pdf && <BulletinPdf massif={pdf} onClose={() => setPdf(null)} />}
    </div>
  );
}

/** L'enneigement de chaque massif d'une zone sur un même écran : le dessin du bulletin Météo-France, sinon le nôtre. */
function Comparer({ zone, ici, jour, ouvrir, onClose }: {
  zone: (typeof ZONES)[number]; ici: Massif | null; jour: Record<number, MassifDuJour>; ouvrir: (m: Massif) => void; onClose: () => void;
}) {
  const [dessins, setDessins] = useState<Record<number, string | { erreur: string }>>({});
  useEffect(() => {
    const urls: string[] = [];
    let live = true;
    for (const m of zone.massifs) {
      chargerDessinBera(m.n)
        .then((u) => { if (!live) return URL.revokeObjectURL(u); urls.push(u); setDessins((d) => ({ ...d, [m.n]: u })); })
        .catch((e) => { if (live) setDessins((d) => ({ ...d, [m.n]: { erreur: e instanceof TypeError ? 'pas de réseau' : (e as Error).message } })); });
    }
    return () => { live = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [zone]);
  return (
    <div className="bera-liste bera-cmp">
      <div className="travel-head"><b className="ski-head-title">{zone.nom} · enneigement</b>
        <button className="close" onClick={onClose} aria-label="Fermer">✕</button></div>
      <p className="hint">Toucher un massif ouvre son bulletin.</p>
      <div className="bera-grille">
        {zone.massifs.map((m) => {
          const d = dessins[m.n], e = jour[m.n]?.enneigement;
          return (
            <button key={m.n} className={`bera-case${ici?.n === m.n ? ' ici' : ''}`} onClick={() => ouvrir(m)}>
              {typeof d === 'string' ? <img src={d} alt={`Enneigement ${m.nom}`} />
                : d && e && (e.nord != null || e.sud != null || e.niveaux.length) ? <DessinNeige e={e} />
                  : <span className="bera-vide">{d ? `Pas de dessin : ${jour[m.n]?.erreur ?? (e ? 'pas d’enneigement dans le bulletin' : d.erreur)}` : '…'}</span>}
              <span>{m.nom}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Notre dessin si Météo-France ne donne pas le sien : montagne, versant nord à gauche, sud à droite, neige au-dessus de la limite. */
export function DessinNeige({ e }: { e: Enneigement }) {
  const y = (alt: number | null) => (alt == null ? 120 : Math.max(10, Math.min(120, 120 - ((alt - 500) / 3800) * 110)));
  const yn = y(e.nord), ys = y(e.sud);
  const haut = e.niveaux.filter((x) => x.alti != null).sort((a, b) => (b.alti ?? 0) - (a.alti ?? 0))[0];
  const montagne = 'M0 120 L50 30 L70 50 L95 12 L160 120Z';
  return (
    <svg viewBox="0 0 160 125" aria-hidden="true">
      <defs><clipPath id="bera-mt"><path d={montagne} /></clipPath></defs>
      <path d={montagne} fill="#b9a68f" />
      <g clipPath="url(#bera-mt)"><rect x="0" y="0" width="95" height={yn} fill="#fff" /><rect x="95" y="0" width="65" height={ys} fill="#fff" /></g>
      <path d={montagne} fill="none" stroke="#5a4a3a" strokeWidth="1.5" />
      {e.nord != null && <text x="3" y={yn - 4} fontSize="12" fill="#2a5fae">N {e.nord} m</text>}
      {e.sud != null && <text x="157" y={ys - 4} fontSize="12" fill="#2a5fae" textAnchor="end">S {e.sud} m</text>}
      {haut && <text x="80" y="118" fontSize="12" fill="#1d2b3a" textAnchor="middle">{haut.alti} m : N {haut.n ?? '?'} · S {haut.s ?? '?'} cm</text>}
    </svg>
  );
}
