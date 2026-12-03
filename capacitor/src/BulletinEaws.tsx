import { useState } from 'react';
import { ouvrirDansAppli } from './LiensCourse';
import { altitudeEaws, aspectsEaws, NIVEAU_EAWS, PROBLEMES_EAWS, type BulletinEaws, type RegionDuJour, type RegionEaws } from './weather/eaws';

const COULEURS = ['#d5dbe2', '#ccf266', '#ffe94a', '#f7952d', '#e0312a', '#8a1a14'];

/** Montagne coupée à l'altitude du changement de risque : risque du haut en haut, du bas en bas (comme la maquette). */
function MontagneRisque({ b }: { b: BulletinEaws }) {
  const haut = b.notes.find((n) => n.bas) ?? b.notes[0], bas = b.notes.find((n) => n.haut) ?? haut;
  const coupe = haut !== bas;
  return (
    <svg viewBox="0 0 120 90" aria-hidden="true">
      <path d="M0 88 L60 6 L120 88Z" fill={COULEURS[bas?.v ?? 0]} />
      {coupe && <path d="M27 43 L60 6 L93 43Z" fill={COULEURS[haut?.v ?? 0]} />}
      {coupe && <line x1="20" x2="100" y1="43" y2="43" stroke="#1d2b3a" strokeDasharray="3 3" />}
      <path d="M0 88 L60 6 L120 88Z" fill="none" stroke="#5a4a3a" strokeWidth="1.5" />
    </svg>
  );
}

/** Pictogramme au trait d'un problème d'avalanche (simple, pas les dessins officiels). */
function Picto({ type }: { type: string }) {
  const d: Record<string, string> = {
    new_snow: 'M15 22h14M22 15v14M17 17l10 10M27 17 17 27', wind_slab: 'M10 20h16a3 3 0 1 0-3-3M10 26h20a3 3 0 1 1-3 3',
    persistent_weak_layers: 'M8 18h28M8 24h28M8 30h28', wet_snow: 'M22 12c5 7 7 10 7 14a7 7 0 0 1-14 0c0-4 2-7 7-14z',
    gliding_snow: 'M8 32 36 14M14 34l4-6M24 28l4-6', cornices: 'M8 30h14c8 0 14-6 14-14',
  };
  return (
    <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 40 22 6l18 34z" opacity=".35" /><path d={d[type] ?? 'M16 22h12'} />
    </svg>
  );
}

const jourFr = (iso: string) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) : '');

/**
 * Bulletin avalanche d'une région hors de France (Seb, 3/12) : pas de PDF commun comme Météo-France, alors on montre
 * les données du service (EAWS) : risque selon l'altitude, problèmes et orientations, texte du service dans sa langue.
 */
export function BulletinEawsVue({ region, jour, onClose }: { region: RegionEaws; jour?: RegionDuJour; onClose: () => void }) {
  const tous = jour?.bulletins ?? [];
  // Plusieurs bulletins (la Suisse en publie plus de 100, un par groupe de zones) : d'abord la liste des zones.
  const [choisi, setChoisi] = useState<number | null>(null);
  const liste = tous.length > 1 && choisi == null;
  const bulletins = liste ? [] : tous.length > 1 ? [tous[choisi!]] : tous;
  return (
    <div className="bera-liste eaws">
      <div className="travel-head"><b className="ski-head-title">Avalanche · {region.nom}</b>
        <button className="close" onClick={() => (choisi != null ? setChoisi(null) : onClose())} aria-label={choisi != null ? 'Retour aux zones' : 'Fermer'}>✕</button></div>
      {liste && <p className="hint">Choisis ta zone.</p>}
      {liste && tous.map((b, i) => (
        <button key={i} className="bera-m eaws-zone" onClick={() => setChoisi(i)}>
          <span className={`bera-r r${b.maxi ?? 0}`}>{b.maxi ?? '·'}</span>
          <span className="nom">{b.zones.slice(0, 3).join(', ')}{b.zones.length > 3 ? ` et ${b.zones.length - 3} autre${b.zones.length > 4 ? 's' : ''}` : ''}</span>
        </button>
      ))}
      {!jour && <p className="hint">Chargement du bulletin…</p>}
      {jour?.erreur && <p className="hint">Bulletin indisponible : {jour.erreur}.</p>}
      {jour && !jour.erreur && !tous.length && <p className="hint">Pas de bulletin aujourd'hui pour cette région.</p>}
      {bulletins.map((b, i) => (
        <div key={i} className="eaws-bulletin">
          <p className="hint">Valable {jourFr(b.fin)}{tous.length > 1 ? ` · ${b.zones.join(', ')}` : ''}</p>
          <div className="eaws-carte"><h3>Risque selon l'altitude</h3>
            <div className="eaws-alt"><MontagneRisque b={b} />
              <div>{b.notes.map((n, k) => <p key={k}><b>{n.v} · {NIVEAU_EAWS[n.v]}</b> {altitudeEaws(n.bas, n.haut)}</p>)}</div></div></div>
          {b.problemes.length > 0 && <div className="eaws-carte"><h3>Problèmes</h3>
            <div className="eaws-prob">{b.problemes.map((p, k) => (
              <div key={k}><Picto type={p.type} /><b>{PROBLEMES_EAWS[p.type] ?? p.type}</b>
                <small>{aspectsEaws(p.aspects)} · {altitudeEaws(p.bas, p.haut)}</small></div>))}</div></div>}
          {(b.resume || b.texte || b.neige || b.tendance) && <div className="eaws-carte">
            <h3>Texte du service{b.langue && b.langue !== 'fr' ? ` (${b.langue === 'it' ? 'en italien' : b.langue === 'de' ? 'en allemand' : b.langue === 'es' ? 'en espagnol' : b.langue === 'ca' ? 'en catalan' : b.langue === 'en' ? 'en anglais' : b.langue})` : ''}</h3>
            {[b.resume, b.texte, b.neige, b.tendance].filter(Boolean).map((t, k) => <p key={k} className="eaws-texte">{t}</p>)}</div>}
        </div>
      ))}
      <button className="eaws-officiel" onClick={() => ouvrirDansAppli(region.officiel)}>Bulletin officiel</button>
      <p className="hint">Données ouvertes des services européens d'avalanche (EAWS).</p>
    </div>
  );
}
