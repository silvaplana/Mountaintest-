import { useEffect, useState, type ReactNode } from 'react';
import { api } from '../compte/auth';
import { faconParDefaut, type Facon } from '../doigt';
import { RELAIS_URL } from '../trails/webHikes';
import { choisirTransportCarte, retenirAppelsImposes, transportCarte, type AppelsImposes } from './appel';

type Modele = 'sonnet' | 'opus' | 'haiku';
type Reglages = { facon_icones: Facon; avis_testeurs: boolean; appels: AppelsImposes; bud_modele?: Modele };
type BudMois = { questions: number; cout_usd: number };

const usd = (n: number) => `${n.toFixed(2).replace('.', ',')} $`;
const MODELES: [Modele, string, string, string][] = [
  ['sonnet', 'Sonnet', 'Bon et rapide', '0,05 $'],
  ['opus', 'Opus', 'Le plus fin, plus cher', '0,09 $'],
  ['haiku', 'Haiku', 'Le moins cher', '< 0,01 $'],
];
const APPELS: [AppelsImposes, string][] = [
  ['chacun', 'Chacun choisit'], ['appli', 'Tout le monde par l’appli'], ['telephone', 'Tout le monde par le téléphone']];

const Chevron = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>;

/** Une partie dépliable (Seb, 5/12) : chevron et titre, repliée par défaut, son choix actuel en gris à droite. */
function Partie({ titre, resume, aide, children }: { titre: string; resume: string; aide: string; children: ReactNode }) {
  const [ouvert, setOuvert] = useState(false);
  return <>
    <button className={`su-partie${ouvert ? ' ouvert' : ''}`} aria-expanded={ouvert} data-help={aide} onClick={() => setOuvert(!ouvert)}>
      <Chevron /><span>{titre}</span>{!ouvert && resume && <small>{resume}</small>}
    </button>
    {ouvert && <div className="su-partie-corps">{children}</div>}
  </>;
}

/**
 * Onglet Réglages de l'espace Super User (Seb, 5/12, maquette appels-impose v2) : tout ce qui vaut pour tout le monde,
 * au même endroit, en parties dépliables : Bud, Appels, Bouton des icônes, Phase de test, Montrer ma carte.
 */
export function SuperReglages({ onToast }: { onToast: (t: string) => void }) {
  const [r, setR] = useState<Reglages | null | 'erreur'>(null);
  const [mois, setMois] = useState<BudMois | null>(null);
  const [transport, setTransport] = useState(transportCarte);
  useEffect(() => {
    void api<Reglages>('GET', '/reglages').then(setR).catch(() => setR('erreur'));
    // La ligne du mois vient du relais, qui compte les questions de Bud (fil « coût de Bud »).
    void fetch(RELAIS_URL.replace(/randos$/, ''), { cache: 'no-store' }).then((x) => (x.ok ? x.json() : null))
      .then((u) => { if (u?.bud_mois) setMois(u.bud_mois); }).catch(() => undefined);
  }, []);
  if (r === 'erreur') return <p className="bd-vide">Pas de réseau : les réglages reviennent avec la connexion.</p>;
  if (!r) return <p className="bd-vide">Chargement…</p>;

  const changer = async (corps: Partial<Reglages>, ok: string) => {
    try {
      const n = await api<Reglages>('PUT', '/super/reglages', corps);
      // Un serveur pas encore à jour ignore la clé : on ne fait pas croire que c'est changé.
      if (Object.entries(corps).some(([k, v]) => n[k as keyof Reglages] !== v)) { onToast('Pas encore possible : le serveur n’est pas à jour'); return; }
      setR(n);
      if (corps.facon_icones) faconParDefaut(corps.facon_icones);
      if (corps.appels) retenirAppelsImposes(corps.appels);
      onToast(ok);
    } catch { onToast("Pas de réseau : rien n'est changé"); }
  };
  const modele = r.bud_modele ?? 'sonnet';
  const nomModele = MODELES.find((m) => m[0] === modele)![1];

  return <div className="su-reglages">
    <Partie titre="Bud" resume={nomModele} aide="Le modèle qui répond aux questions posées à Bud">
      {MODELES.map(([v, nom, dit, prix]) => (
        <button key={v} className={`su-modele${modele === v ? ' on' : ''}`} aria-pressed={modele === v}
          data-help={`Bud répond avec ${nom}`} onClick={() => void changer({ bud_modele: v }, `Bud répond avec ${nom}`)}>
          <span className="su-rond" /><span className="bd-texte"><b>{nom}</b><small>{dit}</small></span>
          <span className="su-prix"><b>{prix}</b><small>la question</small></span>
        </button>))}
      {mois && <p className="su-aide">Ce mois-ci : {mois.questions} questions, {usd(mois.cout_usd)}
        {mois.questions > 0 && ` (${usd(mois.cout_usd / mois.questions)} la question)`}.</p>}
    </Partie>

    <Partie titre="Appels" resume={({ chacun: 'Chacun choisit', appli: 'Par l’appli', telephone: 'Par le téléphone' } as const)[r.appels]} aide="Imposer les appels par l’appli ou par le téléphone, pour les essais">
      <div className="su-choix-col">
        {APPELS.map(([v, t]) => (
          <button key={v} className={r.appels === v ? 'on' : ''} data-help={t}
            onClick={() => void changer({ appels: v }, t)}>{t}</button>))}
      </div>
      <p className="su-aide">Imposé, le choix est grisé dans le profil de chacun, avec un cadenas.</p>
    </Partie>

    <Partie titre="Bouton des icônes" resume={r.facon_icones === 'joystick' ? 'Joystick' : 'Flèche'} aide="Flèche ou joystick par défaut pour tout le monde">
      <div className="acc-main-choix">
        {([['fleche', 'Flèche'], ['joystick', 'Joystick']] as [Facon, string][]).map(([v, t]) => (
          <button key={v} className={r.facon_icones === v ? 'on' : ''} data-help={`${t} pour tout le monde`}
            onClick={() => void changer({ facon_icones: v }, `${t} pour tout le monde`)}>{t}</button>))}
      </div>
      <p className="su-aide">Par défaut pour tout le monde ; chacun peut changer dans son profil.</p>
    </Partie>

    <Partie titre="Phase de test" resume={r.avis_testeurs ? 'Avis montrés' : 'Avis cachés'} aide="Montrer ou cacher Un souci et Un avis">
      <label className="bd-coche"><input type="checkbox" checked={r.avis_testeurs}
        onChange={(e) => void changer({ avis_testeurs: e.target.checked }, e.target.checked ? 'Un souci et Un avis : montrés' : 'Un souci et Un avis : cachés')} />
        Montrer « Un souci » et « Un avis » à tout le monde</label>
      <p className="su-aide">Ils apparaissent avec les mots, sous la météo. Les messages arrivent dans le support.</p>
    </Partie>

    {/* 🗺 Choix provisoire (Seb, 29/11), venu de « Journaux pour Claude » : vaut pour les cartes que ce téléphone montre. */}
    <Partie titre="Montrer ma carte" resume={transport === 'sse' ? 'Par le serveur' : 'Par la salle des appels'} aide="Par où passe la carte que je montre">
      <div className="su-choix-col">
        {([['sse', 'Par le serveur'], ['livekit', 'Par la salle des appels']] as const).map(([v, t]) => (
          <button key={v} className={transport === v ? 'on' : ''} data-help={`Montrer ma carte ${t.toLowerCase()}`}
            onClick={() => { choisirTransportCarte(v); setTransport(v); }}>{t}</button>))}
      </div>
      <p className="su-aide">Provisoire, pour comparer. Vaut pour les cartes que tu montres ensuite, depuis ce téléphone.</p>
    </Partie>
  </div>;
}
