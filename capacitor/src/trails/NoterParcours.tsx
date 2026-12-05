import { useState } from 'react';
import { CroixFermer } from '../CroixFermer';
import { MicIcon, Onde, useDictee } from '../buddies/Dictee';
import { noterParcours } from '../buddies/store';
import { jourDeTrace, lireNoteDictee } from './noteParcours';
import { noterTrace, type SavedTrace } from './savedTraces';

/**
 * ⭐ « Note le parcours » (Seb, 5/12, maquette captures/noter-sortie/maquette-v3) : 5 étoiles au trait, un petit mot
 * facultatif, et le micro pour tout dire d'un coup (« quatre étoiles, belle neige »). La croix = plus tard.
 */
export function NoterParcours({ nom, sousTitre, avant, onGarder, onFermer, onToast }: {
  nom: string; sousTitre?: string; avant?: { etoiles: number; mot: string } | null;
  onGarder: (etoiles: number, mot: string) => void; onFermer: () => void; onToast: (m: string) => void;
}) {
  const [etoiles, setEtoiles] = useState(avant?.etoiles ?? 0);
  const [mot, setMot] = useState(avant?.mot ?? '');
  const dictee = useDictee((t) => {
    const r = lireNoteDictee(t);
    if (r.etoiles) { setEtoiles(r.etoiles); setMot(r.mot); } else if (r.mot) setMot((m) => (m.trim() ? `${m.trim()} ${r.mot.toLowerCase()}` : r.mot));
  }, onToast);
  const garder = () => {
    if (!etoiles) { onToast('Touche une étoile, ou dis « quatre étoiles »'); return; }
    if (dictee.ecoute) void dictee.basculer();
    onGarder(etoiles, mot.trim().slice(0, 500));
  };
  return <div className="np-voile" onClick={onFermer}>
    <div className="np-panneau" role="dialog" aria-label="Note le parcours" onClick={(e) => e.stopPropagation()}>
      <CroixFermer onClick={onFermer} label="Plus tard" />
      <h2>Note le parcours</h2>
      <p className="np-sous">{nom}{sousTitre ? ` · ${sousTitre}` : ''}</p>
      {dictee.ecoute && <Onde niveau={dictee.niveau} partiel={dictee.partiel} />}
      <div className="np-etoiles" role="radiogroup" aria-label="Étoiles">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} role="radio" aria-checked={etoiles === n} aria-label={`${n} étoile${n > 1 ? 's' : ''}`}
          className={n <= etoiles ? 'on' : ''} onClick={() => setEtoiles(n)}><Etoile pleine={n <= etoiles} size={46} /></button>)}
      </div>
      <textarea className="np-mot" rows={2} maxLength={500} value={mot} onChange={(e) => setMot(e.target.value)} placeholder="Un petit mot (facultatif)" />
      <div className="np-bas">
        <button className="primary np-garder" onClick={garder}>Garder</button>
        <button className={`np-micro${dictee.ecoute ? ' ecoute' : ''}`} onClick={() => void dictee.basculer()}
          aria-label={dictee.ecoute ? 'Arrêter la dictée' : 'Dire la note'}><MicIcon size={26} /></button>
      </div>
      <p className="np-aide">{dictee.ecoute ? 'Je dis le nombre d’étoiles puis mon mot' : 'Touche une étoile, ou le micro pour tout dire'}</p>
    </div>
  </div>;
}

/** Ma note gardée sur la trace ; si la trace va dans une sortie, elle part aussi dans son carnet. */
export async function garderNote(id: number, etoiles: number, mot: string) {
  const t = await noterTrace(id, { etoiles, mot });
  if (t) envoyerNote(t);
  return t;
}

/** Trace notée et associée à une sortie (à la note, ou plus tard en l'associant) : la note va dans le carnet de la sortie. */
export function envoyerNote(t: SavedTrace) {
  if (t.note && t.lien?.sortie) noterParcours(t.lien.sortie, jourDeTrace(t.id), t.note.etoiles, t.note.mot);
}

/** Étoile au trait ; dorée quand elle est pleine. */
export function Etoile({ pleine, size = 20 }: { pleine: boolean; size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
    <path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z" fill={pleine ? '#e9a81a' : 'none'}
      stroke={pleine ? '#b47c00' : 'currentColor'} strokeWidth="1.6" strokeLinejoin="round" />
  </svg>;
}

/** ★★★★☆ en petit. */
export function Etoiles({ n, size = 18 }: { n: number; size?: number }) {
  return <span className="np-petites" aria-label={`${n} étoile${n > 1 ? 's' : ''} sur 5`}>
    {[1, 2, 3, 4, 5].map((i) => <Etoile key={i} pleine={i <= n} size={size} />)}</span>;
}
