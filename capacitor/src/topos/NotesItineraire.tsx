// ⭐ Étoiles et avis des itinéraires (Seb, 4/12) : « Tu la referais ? », de 1 à 5, et un avis écrit facultatif.
// On note l'itinéraire, pas la sortie (la météo du jour reste dans la sortie). La moyenne compte tout Mountain Buddies ;
// dans la liste, seuls mes buddies sont nommés. Serveur des comptes : PUT /notes/{cle}, POST /notes {cles}.
import { useEffect, useState } from 'react';
import { api } from '../compte/auth';
import type { C2cRoute } from './c2c';

export interface AvisEcrit { nom: string; buddy: boolean; note: number; texte: string; le: string }
export interface NoteIti { moyenne: number; nombre: number; mienne: number | null; mon_avis: string;
  buddies: { nom: string; note: number }[]; avis?: AvisEcrit[] }

/** Clé d'un itinéraire, la même pour tous : source et identifiant (« osm:123 », « c2c:456 »…). */
export function cleItineraire(r: Pick<C2cRoute, 'id' | 'src' | 'vid'>) {
  return r.src ? `${r.src}:${r.vid ?? ''}` : `c2c:${r.id}`;
}

export const lireNotes = (cles: string[]) => api<Record<string, NoteIti>>('POST', '/notes', { cles });
export const noterItineraire = (cle: string, note: number, avis: string) =>
  api<{ ok: boolean }>('PUT', `/notes/${encodeURIComponent(cle)}`, { note, avis });

/** « 4,0 » */
export const moyenneTexte = (m: number) => m.toFixed(1).replace('.', ',');

/** Notes des itinéraires d'une liste (300 premiers) ; rien si pas de compte ou pas de réseau. */
export function useNotes(routes: C2cRoute[]) {
  const [notes, setNotes] = useState<Record<string, NoteIti>>({});
  const cles = routes.slice(0, 300).map(cleItineraire);
  const k = cles.join('|');
  useEffect(() => {
    if (!cles.length) return;
    let live = true;
    lireNotes(cles).then((n) => { if (live) setNotes(n); }).catch(() => {});
    return () => { live = false; };
  }, [k]); // eslint-disable-line react-hooks/exhaustive-deps
  return notes;
}

export function Etoile({ pleine, taille = 15 }: { pleine: boolean; taille?: number }) {
  return (
    <svg className={`etoile${pleine ? ' pleine' : ''}`} viewBox="0 0 24 24" width={taille} height={taille} aria-hidden="true">
      <path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z" />
    </svg>
  );
}

/** Ligne de la liste : ★ 4,0 (3 notes, dont Julie). Rien sans note. */
export function NoteListe({ n }: { n?: NoteIti }) {
  if (!n) return null;
  const amis = n.buddies.map((b) => b.nom.split(' ')[0]);
  return (
    <span className="note-liste"><Etoile pleine /><b>{moyenneTexte(n.moyenne)}</b>
      <small> ({n.nombre} note{n.nombre > 1 ? 's' : ''}{amis.length ? `, dont ${amis.join(', ')}` : ''})</small></span>
  );
}

/** Cinq étoiles à toucher : un appui choisit la note. */
export function ChoixEtoiles({ note, onNote, taille = 44 }: { note: number; onNote: (n: number) => void; taille?: number }) {
  return (
    <div className="choix-etoiles" role="radiogroup" aria-label="Note de 1 à 5 étoiles">
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} role="radio" aria-checked={note === i} aria-label={`${i} étoile${i > 1 ? 's' : ''}`} onClick={() => onNote(i)}>
          <Etoile pleine={i <= note} taille={taille} />
        </button>
      ))}
    </div>
  );
}

/**
 * Dans la fiche d'un itinéraire : ma note (un appui sur une étoile l'enregistre), mon avis écrit,
 * puis la moyenne et les avis des autres (mes buddies sous leur nom, les autres sous leur pseudo).
 */
export function NotesFiche({ route }: { route: C2cRoute }) {
  const cle = cleItineraire(route);
  const [n, setN] = useState<NoteIti | null>(null);
  const [note, setNote] = useState(0);
  const [avis, setAvis] = useState('');
  const [msg, setMsg] = useState('');
  const charger = () => lireNotes([cle]).then((r) => {
    const x = r[cle] ?? null;
    setN(x); setNote(x?.mienne ?? 0); setAvis(x?.mon_avis ?? '');
  }).catch(() => setMsg('Notes indisponibles (pas de réseau ou pas de compte).'));
  useEffect(() => { void charger(); }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps
  const enregistrer = (k: number, texte: string) => {
    setNote(k); setMsg('');
    noterItineraire(cle, k, texte).then(() => { setMsg(texte !== (n?.mon_avis ?? '') ? 'Avis enregistré.' : ''); return charger(); })
      .catch((e) => setMsg((e as Error).message));
  };
  const autres = n?.avis ?? [];
  return (
    <div className="notes-fiche">
      <div className="bloc-note"><b>Tu la referais ?</b>
        <ChoixEtoiles note={note} onNote={(k) => enregistrer(k, avis)} taille={36} />
        <textarea placeholder="Ton avis (facultatif) : passages, vue, monde…" value={avis} maxLength={1000} rows={2}
          onChange={(e) => setAvis(e.target.value)} />
        {avis !== (n?.mon_avis ?? '') && <button disabled={!note} onClick={() => enregistrer(note, avis)}>
          {note ? 'Enregistrer mon avis' : 'Choisis d’abord tes étoiles'}</button>}
        {msg && <p className="hint">{msg}</p>}
      </div>
      {n && <div className="bloc-note"><b>{moyenneTexte(n.moyenne)} sur 5 · {n.nombre} note{n.nombre > 1 ? 's' : ''}</b>
        {autres.map((a, i) => (
          <div key={i} className="avis"><span className="avis-qui">{a.nom} · {'★'.repeat(a.note)}</span><p>{a.texte}</p></div>
        ))}
      </div>}
    </div>
  );
}

/** Fin d'une sortie faite sur un itinéraire : « Tu la referais, cette rando ? ». Une étoile enregistre et ferme. */
export function FenetreNote({ route, onClose }: { route: C2cRoute; onClose: () => void }) {
  const [note, setNote] = useState(0);
  const [avis, setAvis] = useState('');
  const [msg, setMsg] = useState('');
  const envoyer = (k: number) => {
    noterItineraire(cleItineraire(route), k, avis).then(onClose).catch((e) => setMsg((e as Error).message));
  };
  return (
    <div className="voile-note" onClick={onClose}>
      <div className="fenetre-note" onClick={(e) => e.stopPropagation()}>
        <h3>{route.title}</h3>
        <p>Tu la referais, cette rando ?</p>
        <ChoixEtoiles note={note} onNote={(k) => { setNote(k); if (!avis.trim()) envoyer(k); }} />
        <textarea placeholder="Un mot pour les autres (facultatif)" value={avis} maxLength={1000} rows={2} onChange={(e) => setAvis(e.target.value)} />
        {avis.trim() && <button className="primary" disabled={!note} onClick={() => envoyer(note)}>{note ? 'Envoyer' : 'Choisis tes étoiles'}</button>}
        {msg && <p className="hint">{msg}</p>}
        <button onClick={onClose}>Plus tard</button>
      </div>
    </div>
  );
}
