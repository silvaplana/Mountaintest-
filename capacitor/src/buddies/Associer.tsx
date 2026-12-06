import { useEffect, useState } from 'react';
import { connecte } from '../compte/auth';
import { useCompte } from '../Account';
import { Carre, quandSortie, useBuddies, Visage } from './Buddies';
import { longueur } from './carnet';
import { aDeux, appliquer, aujourdhui, creerSortie, partagerTrace, vue as vueSorties, type Sortie, type TraceBuddy } from './store';
import { listTraces, readPins, traceLengthM, traceLine, updateTrace, type SavedTrace } from '../trails/savedTraces';
import { NouvelleSortie } from '../TriPhotos';
import { envoyerNote } from '../trails/NoterParcours';
import { derniersOuverts, nomLien, parDernierOuvert, type LienBuddy } from './recents';

/**
 * 👥 Associer une trace à une sortie (maquettes/trace-buddy-time) : en haut la sortie ouverte sur la carte,
 * puis les derniers ouverts ; dessous les groupes (derniers ouverts d'abord), chacun avec ses sorties.
 */
export function AssocierPanel({ nom, lien, ouverte, jour, onChoisir, onFermer, onToast }: {
  nom: string; lien: LienBuddy | null;
  /** Jour de la trace (AAAA-MM-JJ) : date proposée pour « Nouvelle sortie » (Seb, 4/12). */
  jour?: string; onToast?: (m: string) => void;
  /** Sortie ouvert sur la carte : proposé en premier, déjà choisi. */
  ouverte: Sortie | null;
  /** null : la trace n'est plus associée. */
  onChoisir: (l: LienBuddy | null) => void; onFermer: () => void;
}) {
  const e = useBuddies();
  const compte = useCompte();
  const { sorties } = vueSorties(e);
  const groupes = parDernierOuvert(appliquer(e).filter((g) => !aDeux(g)), derniersOuverts('groupes'));
  const auj = aujourdhui();
  const [groupeVu, setGroupeVu] = useState<string | null>(null);
  // ＋ Nouvelle sortie depuis la trace (Seb, 4/12) : nom et date pris de la trace, Seul par défaut.
  const [nouvelle, setNouvelle] = useState(false);
  const [choix, setChoix] = useState<LienBuddy | null>(ouverte && ouverte.id !== lien?.sortie ? { groupe: ouverte.groupe, sortie: ouverte.id } : null);
  // Proposés : l'ouvert, les derniers ouverts, puis ceux à venir ou en cours (du plus proche au plus lointain).
  const recents = derniersOuverts('sorties').map((id) => sorties.find((x) => x.id === id)).filter((x): x is Sortie => !!x);
  const avenir = sorties.filter((x) => x.fin >= auj).sort((a, b) => a.debut.localeCompare(b.debut));
  const proposes = [...(ouverte ? [ouverte] : []), ...recents, ...avenir].filter((x, i, l) => l.findIndex((y) => y.id === x.id) === i).slice(0, 8);
  const pareil = (a: LienBuddy | null, b: LienBuddy | null) => !!a && !!b && a.groupe === b.groupe && a.sortie === b.sortie;
  const prendre = (x: Sortie) => setChoix({ groupe: x.groupe, sortie: x.id });
  const choisi = choix && nomLien(choix, sorties, groupes);
  const actuel = lien && nomLien(lien, sorties, groupes);
  const g = groupeVu ? groupes.find((x) => x.id === groupeVu) : undefined;
  const associer = (l: LienBuddy | null) => { onChoisir(l); onFermer(); };

  const bas = <button className="primary bd-grand" disabled={!choix || pareil(choix, lien)} onClick={() => choix && associer(choix)}>
    {choisi ? `Associer à « ${choisi.titre} »` : 'Choisis une sortie'}</button>;

  return <div className="bd-voile" onClick={onFermer}><div className="bd-feuille bd-partage" onClick={(ev) => ev.stopPropagation()}>
    {nouvelle && connecte(compte) ? <div className="tri-form-assoc">
      <NouvelleSortie nom={nom} jour={jour ?? auj} onAnnuler={() => setNouvelle(false)} onCreer={(n) => {
        try { const id = creerSortie({ ...n, photo: null, lieu: '', participants: [] }); associer({ groupe: n.groupe, sortie: id }); }
        catch (err) { onToast?.((err as Error).message); }
      }} />
    </div> : !connecte(compte) ? <>
      <div className="xp-head"><h3>Associer « {nom} »</h3><button onClick={onFermer} aria-label="Fermer">✕</button></div>
      <p className="hint">Connecte-toi (👤) pour associer tes traces à tes sorties.</p>
    </> : g ? <>
      <div className="xp-head"><button onClick={() => setGroupeVu(null)} aria-label="Retour">‹</button>
        <h3>{g.nature === 'me_time' ? 'Seul' : g.nom}</h3><button onClick={onFermer} aria-label="Fermer">✕</button></div>
      <h3 className="bd-section">Ses sorties</h3>
      {(() => {
        const ses = sorties.filter((x) => x.groupe === g.id);
        const l = [...ses.filter((x) => x.fin >= auj).sort((a, b) => a.debut.localeCompare(b.debut)),
          ...ses.filter((x) => x.fin < auj).sort((a, b) => b.debut.localeCompare(a.debut))];
        return l.length ? l.map((x) => <button key={x.id} className={`bd-ligne bd-assoc${choix?.sortie === x.id ? ' oui' : ''}`} onClick={() => prendre(x)}>
          <Carre x={x} taille={56} /><span className="bd-texte"><b>{x.nom}</b><small>{quandSortie(x)} · {x.participants.length} partant{x.participants.length > 1 ? 's' : ''}</small></span>
          {choix?.sortie === x.id && <span className="bd-coche">✓</span>}</button>)
          : <p className="bd-vide">Pas encore de sortie dans ce groupe.</p>;
      })()}
      <button className="bd-grand" disabled={pareil({ groupe: g.id, sortie: null }, lien)} onClick={() => associer({ groupe: g.id, sortie: null })}>Le groupe seulement</button>
      {bas}
    </> : <>
      <div className="xp-head"><h3>Associer « {nom} »</h3><button onClick={onFermer} aria-label="Fermer">✕</button></div>
      {actuel && <div className="bd-ligne petite"><span className="bd-texte"><b>Associée à « {actuel.titre} »</b><small>{actuel.sous}</small></span>
        <button onClick={() => associer(null)}>Enlever</button></div>}
      {proposes.length > 0 && <><h3 className="bd-section">Proposés <small>{ouverte ? 'ouvert, puis derniers ouverts' : 'derniers ouverts'}</small></h3>
        <div className="bd-defile">{proposes.map((x) => <button key={x.id} className={`bd-tuile${choix?.sortie === x.id ? ' oui' : ''}`} onClick={() => prendre(x)}>
          <span className="bd-assoc-carre"><Carre x={x} taille={84} />{x.id === ouverte?.id && <i className="bd-ouvert">ouvert</i>}</span>
          <small>{x.nom}</small></button>)}</div></>}
      {groupes.length > 0 && <h3 className="bd-section">Ou chercher dans un groupe</h3>}
      {groupes.map((x) => {
        const n = sorties.filter((y) => y.groupe === x.id).length;
        return <button key={x.id} className="bd-ligne" onClick={() => setGroupeVu(x.id)}>
          <Visage b={{ id: x.id, nom: x.nature === 'me_time' ? 'Seul' : x.nom, photo: x.photo }} taille={46} />
          <span className="bd-texte"><b>{x.nature === 'me_time' ? 'Seul' : x.nom}</b><small>{n} sortie{n > 1 ? 's' : ''}</small></span>
          <span className="bd-fleche">›</span></button>;
      })}
      {bas}
    </>}
  </div></div>;
}

/**
 * L'autre sens (Seb, 25/11) : depuis une sortie, ses traces associées, et « ＋ Associer une de mes traces »
 * qui ouvre 📂 Mes traces (celles enregistrées sur le téléphone).
 */
export function TracesAssociees({ x, traces, onVoir, onToast }: {
  x: Sortie; traces: TraceBuddy[]; onVoir: (t: TraceBuddy) => void; onToast: (m: string) => void;
}) {
  const [choisir, setChoisir] = useState(false);
  return <>
    <div className="bd-section bd-entre"><b>〰 Traces associées</b><small>{traces.length || ''}</small></div>
    {traces.map((t) => <button key={t.id} className="bd-ligne petite" onClick={() => onVoir(t)}>
      <span className="bd-icone">〰</span>
      <span className="bd-texte"><b>{t.nom}</b><small>{(longueur(t.ligne) / 1000).toFixed(1)} km · par {t.par.pseudo}{t.attente ? ' · 🕓' : ''}</small></span>
      <span className="bd-fleche">›</span></button>)}
    <button className="bd-ligne petite" onClick={() => setChoisir(true)}>
      <span className="bd-ajout">＋</span>
      <span className="bd-texte"><b>Associer une de mes traces</b><small>choisir dans 📂 Mes traces</small></span></button>
    {choisir && <ChoisirMaTrace x={x} onFermer={() => setChoisir(false)} onToast={onToast} />}
  </>;
}

function ChoisirMaTrace({ x, onFermer, onToast }: { x: Sortie; onFermer: () => void; onToast: (m: string) => void }) {
  const [l, setL] = useState<SavedTrace[] | null>(null);
  useEffect(() => { void listTraces().then(setL); }, []);
  const associer = (t: SavedTrace) => {
    partagerTrace(t.name, t.line, '', { sorties: [x.id], groupes: [] });
    void updateTrace(t.id, traceLine(t), readPins(t.pins), { groupe: x.groupe, sortie: x.id }).then((st) => { if (st) envoyerNote(st); });
    onToast(navigator.onLine ? `✓ « ${t.name} » est dans « ${x.nom} »` : `« ${t.name} » ira dans « ${x.nom} » au retour du réseau 🕓`);
    onFermer();
  };
  return <div className="bd-voile" onClick={onFermer}><div className="bd-feuille bd-partage" onClick={(ev) => ev.stopPropagation()}>
    <div className="xp-head"><h3>📂 Mes traces</h3><button onClick={onFermer} aria-label="Fermer">✕</button></div>
    <p className="hint">Touche une trace pour l'associer à « {x.nom} ».</p>
    {l && !l.length && <p className="bd-vide">Aucune trace enregistrée. Dessine une trace (✏), touche-la puis « 💾 Sauvegarder ».</p>}
    {l?.map((t) => {
      const deja = t.lien?.sortie === x.id;
      return <button key={t.id} className={`bd-ligne bd-assoc${deja ? ' oui' : ''}`} disabled={deja} onClick={() => associer(t)}>
        <span className="bd-icone">〰</span>
        <span className="bd-texte"><b>{t.name}</b><small>{(traceLengthM(t) / 1000).toFixed(1)} km{deja ? ' · déjà associée' : ''}</small></span>
        {deja && <span className="bd-coche">✓</span>}</button>;
    })}
  </div></div>;
}

export type NomLien = ReturnType<typeof nomLien>;

/** Ligne « 👥 Associer à une sortie » (menu de la trace et panneau « Modifier »), ou la sortie associé. */
export function LigneLien({ lien, onClick }: { lien: NomLien | null; onClick: () => void }) {
  // Trace déjà associée : une simple ligne grise, le grand cadre violet prenait trop de place (Seb, 3/12).
  if (lien) return <button className="trace-lien-discret" onClick={onClick}>
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
    <span>{lien.sortie ? 'Sortie ' : ''}<b>{lien.titre}</b>{lien.sous ? ` · ${lien.sous}` : ''}</span>
    <u>changer</u>
  </button>;
  return <button className="trace-lien" onClick={onClick}>
    <span className="trace-lien-ic">👥</span>
    <span className="bd-texte"><b>Associer à une sortie</b><small>ses photos iront dans le film</small></span>
    <span className="bd-fleche">›</span>
  </button>;
}
