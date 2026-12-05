import { useEffect, useState, type ReactNode } from 'react';
import { choisirFaconPhoto, faconPhoto, type FaconPhoto } from './trails/photosTrace';
import { LigneMaVoiture } from './compte/MaVoiture';
import { choisirFacon, choisirIcones, choisirMain, choisirNouvellesIcones, faconIcones, faconImposee, iconesAGauche, main, nouvellesIcones, FACONS, type Main } from './doigt';
import { aideAOuverture, choisirAideAOuverture } from './Accueil';
import { choisirVolumes, volumesActifs } from './signaler';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import {
  api, changerInfos, changerNomDansGroupes, changerPhoto, changerPseudo, changerTelephoneBuddies, changerWero, chargerConfig, connecte, debutConnexion, deconnecter, finConnexion, HorsLigne, lire,
  initiales, nomAffiche, nomComplet, pseudoLibre, retourWeb, retourWebEnAttente, SCHEMA, suivre, synchroniser, type Etat, type Fournisseur, type Infos,
} from './compte/auth';
import { appliquer, lire as lireBuddies, oublierTout, suivre as suivreBuddies } from './buddies/store';
import { BlockIcon, PersonnesBloquees } from './buddies/Moderation';
import { TrashIcon } from './icones';
import { appelsImposes, choisirFaconAppel, faconAppel, preparerAppelsTelephone, type FaconAppel } from './buddies/appel';
import { reduire, Visage } from './buddies/Buddies';
import { CroixFermer } from './CroixFermer';

/** Pages publiques exigées par le Play Store (dans deploy/site, servies par le VPS). */
const PAGES = 'https://mountainbuddies.silvaplana.cloud/app/';
const ouvrirPage = (page: string) => void Browser.open({ url: PAGES + page });

/**
 * compte.html (page web de suppression, Play Store) renvoie sur …/?compte=supprimer : on s'en souvient le temps de la
 * connexion (qui passe par Logto et recharge la page), puis le profil s'ouvre sur « Supprimer mon compte ».
 */
export function suppressionDemandee(): boolean {
  try {
    const u = new URL(window.location.href);
    if (u.searchParams.get('compte') === 'supprimer') {
      sessionStorage.setItem('supprimer-compte', '1');
      u.searchParams.delete('compte');
      window.history.replaceState(null, '', u.toString());
    }
    return sessionStorage.getItem('supprimer-compte') === '1';
  } catch { return false; }
}
const oublierDemande = () => { try { sessionStorage.removeItem('supprimer-compte'); } catch { /* bloqué */ } };

/** Logos officiels (couleurs imposées par Google et Apple pour leurs boutons). */
const GoogleLogo = () => (
  <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.8 6C12.4 13.6 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4 7.1-10 7.1-17.5z" />
    <path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.3.8-4.7l-7.8-6C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.8-6z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.8 6C6.6 42.6 14.6 48 24 48z" />
  </svg>
);
const AppleLogo = () => (
  <svg width="18" height="20" viewBox="0 0 17 20" aria-hidden="true"><path fill="currentColor" d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2.1-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8s2 .8 3.4.8c1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.7-1-2.7-4.1zM11.6 3c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1 1.2.1 2.3-.6 3.1-1.5z" /></svg>
);

/** Icône 👥 de la seconde barre : rond vert = connecté (même hors ligne), orange = à reconnecter. */
export function useCompte(): Etat {
  const [e, setE] = useState<Etat>(lire);
  useEffect(() => suivre(setE), []);
  return e;
}

/**
 * Retour de la page de connexion Logto (fr.assomoutain.rando://callback) : à brancher une fois au démarrage.
 * Synchronise aussi au démarrage et au retour du réseau, sans jamais bloquer l'appli.
 */
export function ecouterCompte(onToast: (m: string) => void, onOuvrir: () => void, onConnecte?: () => void) {
  const traiter = async (url: string) => {
    if (!url.startsWith(`${SCHEMA}://callback`)) return;
    void Browser.close().catch(() => undefined);
    onOuvrir();
    try {
      await finConnexion(url);
      onToast(`Connecté : ${nomAffiche()}`);
      onConnecte?.();
    } catch (err) {
      onToast(err instanceof HorsLigne ? 'Pas de réseau pour finir la connexion : réessaie' : String((err as Error).message));
    }
  };
  const subs: Promise<{ remove: () => Promise<void> }>[] = [];
  // Version web (iPhone en PWA) : la page revient de Logto avec ?code=… ; on finit puis on nettoie l'adresse.
  if (!Capacitor.isNativePlatform() && retourWebEnAttente()) {
    const href = location.href;
    history.replaceState(null, '', retourWeb());
    onOuvrir();
    void finConnexion(href)
      .then(() => { onToast(`Connecté : ${nomAffiche()}`); onConnecte?.(); })
      .catch((err) => onToast(err instanceof HorsLigne ? 'Pas de réseau pour finir la connexion : réessaie' : String((err as Error).message)));
  }
  if (Capacitor.isNativePlatform()) {
    subs.push(CapApp.addListener('appUrlOpen', ({ url }) => { void traiter(url); }));
    void CapApp.getLaunchUrl().then((r) => { if (r?.url) void traiter(r.url); }).catch(() => undefined);
  }
  const sync = () => { if (connecte()) void synchroniser().catch(() => undefined); };
  sync();
  window.addEventListener('online', sync);
  return () => { window.removeEventListener('online', sync); subs.forEach((s) => void s.then((x) => x.remove())); };
}

function quand(ms?: number) {
  if (!ms) return 'jamais';
  const d = new Date(ms), auj = new Date();
  const h = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ');
  return d.toDateString() === auj.toDateString() ? `aujourd'hui ${h}` : `le ${d.toLocaleDateString('fr-FR')} ${h}`;
}

/** Écran « Mon compte » (maquettes 2 et 3, /mnt/project-files/maquettes/comptes). Même écran côté Kotlin (AccountPanel.kt). */
/** Main pour tracer (le point se pose au-dessus du doigt, du côté opposé) et côté des icônes : deux choix à part (Seb, 25/11). */
function ChoixMain() {
  const [m, setM] = useState<Main>(main);
  const pose = (v: Main) => { choisirMain(v); setM(v); };
  const [g, setG] = useState(iconesAGauche);
  const icones = (v: boolean) => { choisirIcones(v); setG(v); };
  const [n, setN] = useState(nouvellesIcones);
  const [aide, setAide] = useState(aideAOuverture);
  const [volumes, setVolumes] = useState(volumesActifs);
  const [facon, setFacon] = useState(faconIcones);
  const [appels, setAppels] = useState<FaconAppel>(faconAppel);
  const impose = appelsImposes() !== 'chacun';
  const [appareil, setAppareil] = useState<FaconPhoto>(faconPhoto);
  return (
    <div className="acc-main">
      <p className="acc-main-titre">Main pour tracer</p>
      <div className="acc-main-choix">
        {([['aucun', 'Aucune'], ['gaucher', 'Gauche'], ['droitier', 'Droite']] as [Main, string][]).map(([v, t]) => (
          <button key={v} className={m === v ? 'on' : ''} onClick={() => pose(v)}>{t}</button>))}
      </div>
      <p className="hint">{m === 'aucun' ? 'Pour les traces : le point se pose sous ton doigt.'
        : `Pour les traces : le point se pose un peu au-dessus de ton doigt, ${m === 'gaucher' ? 'à droite' : 'à gauche'}, pour que tu le voies.`}</p>
      <p className="acc-main-titre">Icônes de la carte</p>
      <div className="acc-main-choix">
        <button className={g ? 'on' : ''} onClick={() => icones(true)}>À gauche</button>
        <button className={!g ? 'on' : ''} onClick={() => icones(false)}>À droite</button>
      </div>
      <p className="acc-main-titre">Bouton des icônes</p>
      <div className={`acc-main-choix quatre${faconImposee() ? ' acc-impose' : ''}`}>
        {FACONS.map(([v, t]) => (
          <button key={v} className={facon === v ? 'on' : ''} disabled={!!faconImposee()} onClick={() => { choisirFacon(v); setFacon(v); }}>{t}</button>))}
      </div>
      <p className="hint">{facon === 'fleche' ? 'Chaque appui : rien, puis les icônes, puis les icônes avec leur mot.'
        : facon === 'joystick' ? 'À gauche : plus d’icônes, puis leur mot. À droite : moins. En haut : la croix.'
        : `Sans bouton : glisse sur une icône. Vers le haut : la croix. Vers le bas : Buddies. De côté : plus ou moins d’icônes. ${facon === 'pastille' ? 'Une pastille en haut rappelle les gestes.' : 'Des flèches collées aux icônes rappellent les gestes.'}`}</p>
      {faconImposee() && <p className="acc-bandeau"><CadenasIcon /><span>Choisi pour tout le monde par le Super User.</span></p>}
      {/* Mes appels (Seb, 2/12) : le même 📞, mais par l'appli ou par le vrai téléphone. */}
      <p className="acc-main-titre">Mes appels</p>
      <div className={`acc-main-choix${impose ? ' acc-impose' : ''}`}>
        {([['appli', 'Par l’appli'], ['telephone', 'Par le téléphone']] as [FaconAppel, string][]).map(([v, t]) => (
          <button key={v} className={appels === v ? 'on' : ''} disabled={impose} onClick={() => { choisirFaconAppel(v); setAppels(v); if (v === 'telephone') void preparerAppelsTelephone(); }}>{t}</button>))}
      </div>
      {/* Imposé par le Super User pour les essais (Seb, 5/12, maquette appels-impose) : grisé, avec un cadenas. */}
      {impose && <p className="acc-bandeau"><CadenasIcon /><span>Choisi pour tout le monde pendant les essais.</span></p>}
      <p className="hint">{appels === 'appli' ? 'Appeler passe par Mountain Buddies, à plusieurs si tu veux.'
        : 'Appeler ouvre le téléphone avec le numéro de ton buddy. Pour un groupe, tu choisis qui appeler. Sans numéro, l’appel passe par l’appli.'}</p>
      {/* Appareil photo pendant une trace (Seb, 4/12, §7.41). */}
      <p className="acc-main-titre">Photos pendant une trace</p>
      <div className="acc-main-choix">
        {([['appli', 'Appareil de l’appli'], ['telephone', 'Appareil du téléphone']] as [FaconPhoto, string][]).map(([v, t]) => (
          <button key={v} className={appareil === v ? 'on' : ''} onClick={() => { choisirFaconPhoto(v); setAppareil(v); }}>{t}</button>))}
      </div>
      <p className="hint">{appareil === 'appli' ? 'Les photos se posent sur la trace au fur et à mesure. Le soir, tu tries.'
        : 'Les photos restent dans la galerie. Le soir, tu choisis celles du jour, puis tu tries.'}</p>
      <label className="acc-case acc-interrupteur"><input type="checkbox" checked={n} onChange={(ev) => { choisirNouvellesIcones(ev.target.checked); setN(ev.target.checked); }} />Nouvelles icônes Buddies</label>
      <label className="acc-case acc-interrupteur"><input type="checkbox" checked={aide} onChange={(ev) => { choisirAideAOuverture(ev.target.checked); setAide(ev.target.checked); }} />Aide à l'ouverture</label>
      {/* Seb, 5/12 : une capture d'écran, les deux boutons de volume ensemble ou trois doigts posés ouvrent « Support Seb » avec la capture. */}
      <label className="acc-case acc-interrupteur"><input type="checkbox" checked={volumes} onChange={(ev) => { choisirVolumes(ev.target.checked); setVolumes(ev.target.checked); }} />Une capture d'écran ouvre « Support Seb »</label>
    </div>
  );
}

/** Un champ de la fiche, envoyé quand on le quitte (hors ligne : il attend le réseau). */
function Champ({ titre, valeur, cle, type = 'text', onToast, ...autres }: {
  titre: string; valeur: string; cle: keyof Infos; type?: string; onToast: (m: string) => void; placeholder?: string; inputMode?: 'tel' | 'text';
}) {
  const [v, setV] = useState(valeur);
  useEffect(() => { setV(valeur); }, [valeur]);
  return <label className="field">{titre}
    <input type={type} value={v} maxLength={cle === 'iban' ? 42 : 100} {...autres}
      onChange={(ev) => setV(cle === 'iban' ? ev.target.value.toUpperCase() : ev.target.value)}
      onBlur={() => {
        if (v.trim() === valeur.trim()) return;
        changerInfos({ [cle]: v }).catch((err) => { onToast(String((err as Error).message)); setV(valeur); });
      }} />
  </label>;
}

/** Profil › Inviter un ami : prénom et adresse, le serveur envoie le mail avec le lien de téléchargement. */
function InviterAmi({ enLigne, onToast }: { enLigne: boolean; onToast: (m: string) => void }) {
  const [form, setForm] = useState<{ nom: string; email: string } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const envoyer = async () => {
    if (!form) return;
    setOccupe(true);
    try {
      await api('POST', '/inviter-appli', { nom: form.nom.trim(), email: form.email.trim() });
      onToast(`Invitation envoyée à ${form.nom.trim() || form.email.trim()}`);
      setForm(null);
    } catch (err) { onToast(err instanceof HorsLigne ? 'Pas de réseau' : String((err as Error).message)); }
    finally { setOccupe(false); }
  };
  return <>
    <div className="acc-liens">
      <button disabled={!enLigne} onClick={() => setForm({ nom: '', email: '' })}><MailIcon />
        <span className="acc-lien-texte">Inviter un ami{!enLigne && <small>pas de réseau</small>}</span><span aria-hidden="true">›</span></button>
    </div>
    {form && <div className="bd-voile" onClick={() => setForm(null)}><div className="bd-feuille" onClick={(ev) => ev.stopPropagation()}>
      <h3>Inviter un ami</h3>
      <label className="field">Son prénom<input value={form.nom} onChange={(ev) => setForm({ ...form, nom: ev.target.value })} placeholder="Paul" /></label>
      <label className="field">Son adresse e-mail<input type="email" inputMode="email" value={form.email}
        onChange={(ev) => setForm({ ...form, email: ev.target.value })} placeholder="paul@exemple.fr" /></label>
      <p className="hint">Mountain Buddies lui envoie un mail avec le lien pour installer l'appli.</p>
      <button className="primary" disabled={occupe || !form.email.trim()} onClick={() => void envoyer()}>Envoyer l’invitation</button>
      <CroixFermer onClick={() => setForm(null)} />
    </div></div>}
  </>;
}

/**
 * Pseudo unique et obligatoire (Seb, 1/12) : pendant qu'on tape, le serveur dit s'il est libre (sans tenir compte des
 * majuscules). `etat` : libre, pris, verif (on demande), reseau (pas de réseau : on ne peut pas vérifier).
 */
type EtatPseudo = 'libre' | 'pris' | 'verif' | 'reseau';
function usePseudo(depart: string) {
  const [v, setV] = useState(depart);
  const [etat, setEtat] = useState<EtatPseudo>('verif');
  useEffect(() => { setV(depart); }, [depart]);
  useEffect(() => {
    setEtat('verif');
    let fini = false;
    const t = setTimeout(() => {
      pseudoLibre(v).then((ok) => { if (!fini) setEtat(ok ? 'libre' : 'pris'); })
        .catch(() => { if (!fini) setEtat('reseau'); });
    }, 400);
    return () => { fini = true; clearTimeout(t); };
  }, [v]);
  return { v, setV, etat };
}

const OkIcon = () => icone('M5 12l5 5 9-10');
const NonIcon = () => icone('M18 6L6 18M6 6l12 12');
const LoupeIcon = () => icone('M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5');

/** Sous le champ du pseudo : vert s'il est libre (ou déjà le mien), rouge s'il est pris. */
function AvisPseudo({ v, etat, mien }: { v: string; etat: EtatPseudo; mien: string }) {
  const p = v.replace(/\s+/g, ' ').trim();
  if (!p) return <p className="acc-pseudo-avis pris"><NonIcon />Le pseudo est obligatoire</p>;
  if (etat === 'pris') return <p className="acc-pseudo-avis pris"><NonIcon />« {p} » est déjà pris, essaie un autre</p>;
  if (etat === 'libre') return <p className="acc-pseudo-avis libre"><OkIcon />{p.toLowerCase() === mien.toLowerCase() ? 'Ce pseudo est à toi' : 'Libre'}</p>;
  if (etat === 'reseau') return <p className="acc-pseudo-avis">Il faut du réseau pour vérifier le pseudo</p>;
  return <p className="acc-pseudo-avis">&nbsp;</p>;
}

/** Les deux mentions (Seb, 1/12), dans Mes infos et dans la fenêtre « Choisis ton pseudo ». */
function MentionsPseudo() {
  return <>
    <p className="acc-mention"><CadenasIcon />Ton prénom et ton nom ne sont jamais montrés en dehors de tes groupes.</p>
    <p className="acc-mention"><LoupeIcon />Ton pseudo est visible par tout le monde dans la recherche de la messagerie.</p>
  </>;
}

/**
 * « Choisis ton pseudo » (Seb, 1/12) : à l'ouverture de l'appli, tant que le compte n'a pas choisi son pseudo (comptes
 * d'avant, nouveaux comptes au pseudo repris de Google ou de l'e-mail). Pas d'Annuler : le pseudo est obligatoire.
 * Proposé : le pseudo actuel, qu'il suffit de valider s'il est libre.
 */
export function ChoisirPseudo({ onToast }: { onToast: (m: string) => void }) {
  const e = useCompte();
  const mien = e.profil?.pseudo ?? '';
  const { v, setV, etat } = usePseudo(mien);
  const [occupe, setOccupe] = useState(false);
  if (!connecte(e) || e.profil?.pseudo_choisi !== false) return null;
  const valider = async () => {
    setOccupe(true);
    try { await changerPseudo(v); onToast('Pseudo enregistré'); }
    catch (err) { onToast(err instanceof HorsLigne ? 'Pas de réseau : réessaie' : String((err as Error).message)); }
    finally { setOccupe(false); }
  };
  return <div className="bd-voile acc-choisir-voile"><div className="bd-feuille acc-choisir-pseudo">
    <h3>Choisis ton pseudo</h3>
    <p>C’est le nom sous lequel les autres te trouvent. Il est unique et obligatoire.</p>
    <label className="field">Pseudo
      <input className={etat === 'pris' ? 'acc-pris' : ''} value={v} maxLength={40} onChange={(ev) => setV(ev.target.value)} />
    </label>
    <AvisPseudo v={v} etat={etat} mien={mien} />
    <MentionsPseudo />
    <button className="primary" disabled={occupe || etat !== 'libre'} onClick={() => void valider()}>Valider</button>
  </div></div>;
}

/** Mes infos › Pseudo : enregistré quand on quitte le champ, s'il est libre. */
function ChampPseudo({ e, onToast }: { e: Etat; onToast: (m: string) => void }) {
  const mien = e.profil?.pseudo ?? '';
  const { v, setV, etat } = usePseudo(mien);
  return <>
    <label className="field">Pseudo (obligatoire, unique)
      <input className={etat === 'pris' ? 'acc-pris' : ''} value={v} maxLength={40} onChange={(ev) => setV(ev.target.value)}
        onBlur={() => {
          const p = v.replace(/\s+/g, ' ').trim();
          if (!p || p === mien) { setV(mien); return; }
          changerPseudo(p).then(() => onToast('Pseudo enregistré'))
            .catch((err) => { onToast(err instanceof HorsLigne ? 'Pas de réseau : ton pseudo n’a pas changé' : String((err as Error).message)); setV(mien); });
        }} />
    </label>
    <AvisPseudo v={v} etat={etat} mien={mien} />
  </>;
}

const icone = (d: string) => <svg viewBox="0 0 24 24" width={24} height={24} aria-hidden="true" fill="none" stroke="currentColor"
  strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
const DocIcon = () => icone('M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5');
const CadenasIcon = () => icone('M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 11V8a4 4 0 0 1 8 0v3');
const MailIcon = () => icone('M3 6h18v12H3zM3 7l9 6 9-6');
const AideIcon = () => icone('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7M12 17h.01');
const SynchroIcon = () => icone('M20 11a8 8 0 0 0-14-4.5L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4.5l2-2.5M20 20v-5h-5');
const SortirIcon = () => icone('M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10');
const Chevron = () => icone('M9 6l6 6-6 6');

/**
 * Un thème du profil (Seb, 1/12, maquette profil-themes v6) : chevron et titre en capitales sur le fond, replié par
 * défaut ; replié, un résumé en gris à droite. On ne déplie que ce qui intéresse.
 */
function Theme({ titre, resume, children }: { titre: string; resume?: () => string; children: ReactNode }) {
  const [ouvert, setOuvert] = useState(false);
  const r = !ouvert && resume ? resume() : '';
  return <>
    <button className={`acc-theme${ouvert ? ' ouvert' : ''}`} aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>
      <Chevron /><span>{titre}</span>{r && <small>{r}</small>}
    </button>
    {ouvert && <div className="acc-theme-corps">{children}</div>}
  </>;
}

/**
 * Supprimer mon compte (exigé par le Play Store ; maquette validée par Seb le 27/11) : ce qui est effacé, ce qui
 * reste pour les buddies, un seul bouton rouge. Le serveur efface (DELETE /moi), puis le téléphone oublie le compte.
 */
function SupprimerCompte({ enLigne, onAnnuler, onToast }: { enLigne: boolean; onAnnuler: () => void; onToast: (m: string) => void }) {
  const [occupe, setOccupe] = useState(false);
  const effacer = async () => {
    setOccupe(true);
    try {
      await api('DELETE', '/moi');
      oublierTout();
      await deconnecter();
      onToast('Ton compte est supprimé');
      onAnnuler();
    } catch (err) {
      onToast(err instanceof HorsLigne ? 'Pas de réseau : réessaie plus tard' : String((err as Error).message));
    } finally { setOccupe(false); }
  };
  return <div className="bd-voile" onClick={onAnnuler}><div className="bd-feuille" onClick={(ev) => ev.stopPropagation()}>
    <h3>Supprimer mon compte</h3>
    <b>Ton compte et tes données seront effacés du serveur.</b>
    <h3 className="acc-rubrique">Effacé</h3>
    <ul className="acc-efface"><li>ton profil, ta photo, ton e-mail</li><li>tes photos partagées et tes positions</li><li>ta place dans tes groupes et sorties</li></ul>
    <h3 className="acc-rubrique">Gardé pour tes buddies</h3>
    <ul className="acc-efface"><li>tes messages, signés « Ancien buddy »</li><li>les dépenses des Buddy counts, pour que les comptes restent justes</li></ul>
    <h3 className="acc-rubrique">Sur ce téléphone</h3>
    <p className="hint">Tes traces et tes cartes hors ligne restent sur le téléphone.</p>
    <CroixFermer onClick={onAnnuler} />
    <button className="md-rouge" disabled={occupe || !enLigne} onClick={() => void effacer()}>{enLigne ? 'Supprimer définitivement' : 'Pas de réseau'}</button>
  </div></div>;
}

export function Account({ onClose, onToast, onSupport, onGroupe }: {
  onClose: () => void; onToast: (m: string) => void; onSupport?: () => void; onGroupe?: (id: string) => void;
}) {
  const e = useCompte();
  const [email, setEmail] = useState(e.email ?? '');
  const [occupe, setOccupe] = useState(false);
  const [bloques, setBloques] = useState(false);
  const [supprimer, setSupprimer] = useState(suppressionDemandee);
  const [buddies, setBuddies] = useState(lireBuddies);
  useEffect(() => suivreBuddies(setBuddies), []);
  const [enLigne, setEnLigne] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setEnLigne(true), off = () => setEnLigne(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  const seConnecter = async (fournisseur?: Fournisseur) => {
    setOccupe(true);
    try {
      if (Capacitor.isNativePlatform()) {
        const url = await debutConnexion(await chargerConfig('capacitor'), email.trim() || undefined, fournisseur);
        await Browser.open({ url, toolbarColor: '#3e5368' });
      } else {
        // Version web (iPhone) : toute la page part chez Logto puis revient ici (ecouterCompte finit la connexion).
        location.assign(await debutConnexion(await chargerConfig('web'), email.trim() || undefined, fournisseur, retourWeb()));
      }
    } catch (err) {
      onToast(err instanceof HorsLigne ? 'Il faut du réseau pour la première connexion' : String((err as Error).message));
    } finally { setOccupe(false); }
  };

  if (!connecte(e)) {
    return (
      <div className="expenses account">
        <div className="xp-head"><h2>Mon compte</h2><button onClick={onClose} aria-label="Fermer">✕</button></div>
        <img className="acc-logo" src="logo.svg" alt="" />
        <p className="acc-titre">Mountain Buddies</p>
        <p className="hint acc-centre">Connecte-toi pour retrouver tes Buddies, partager traces et sorties. Le reste de l'appli marche sans compte.</p>
        <button className="acc-social" disabled={occupe} onClick={() => void seConnecter('google')}><GoogleLogo />Continuer avec Google</button>
        <button className="acc-social apple" disabled title="Bientôt" onClick={() => void seConnecter('apple')}><AppleLogo />Continuer avec Apple <small>(bientôt)</small></button>
        <div className="acc-ou">ou par e-mail</div>
        <label className="field">Adresse e-mail
          <input type="email" inputMode="email" autoComplete="email" placeholder="toi@exemple.fr" value={email} onChange={(ev) => setEmail(ev.target.value)} />
        </label>
        <button className="primary" disabled={occupe} onClick={() => void seConnecter()}>{occupe ? 'Ouverture…' : 'Recevoir un code'}</button>
        <p className="hint acc-centre">Une seule fois : ensuite tu restes connecté, même des semaines sans réseau.</p>
        <ChoixMain />
        <button className="acc-plus-tard" onClick={onClose}>Plus tard</button>
      </div>
    );
  }

  const attente = Object.keys(e.attente ?? {}).length > 0;
  const p = e.profil;
  const mesGroupes = appliquer(buddies).filter((g) => g.nature === 'bande');
  // Profil rangé par thèmes (Seb, 1/12, maquette profil-themes v6) : pastille, nom, e-mail et rôle, puis trois thèmes
  // repliés (Mes infos, Gestion du compte, Réglages de l'appli), Inviter un ami, Écrire au support, et un gros
  // « Se déconnecter » toujours visible en bas.
  return (
    <div className="expenses account">
      <div className="xp-head"><h2>Profil</h2><button onClick={onClose} aria-label="Fermer">✕</button></div>
      {/* Ma photo (Seb, 27/11) : un appui sur le rond pour en prendre une ou la choisir ; elle prime sur celle de Google. */}
      <label className="acc-avatar acc-grand acc-photo" aria-label={p?.photo ? 'Changer ma photo' : 'Choisir ma photo'}>
        {p?.photo ? <img src={p.photo} alt="" referrerPolicy="no-referrer" /> : initiales(e)}
        <input type="file" accept="image/*" hidden onChange={(ev) => {
          const f = ev.target.files?.[0];
          ev.target.value = '';
          if (f) reduire(f).then(changerPhoto).catch(() => onToast('Cette image ne s’ouvre pas'));
        }} />
        {/* Plus de point vert « connecté » : on le sait (Seb, 26/11) ; l'orange reste quand il faut se reconnecter. */}
        {e.aReconnecter && <span className="acc-pastille orange" />}</label>
      {p?.photo ? <button className="acc-retirer-photo" onClick={() => { void changerPhoto(''); }}>Retirer ma photo</button>
        : <p className="hint acc-centre">Touche le rond pour mettre ta photo.</p>}
      {/* « Sébastien Richard, aka titi » (Seb, 1/12) ; sans prénom ni nom, le pseudo seul. */}
      <p className="acc-nom">{nomComplet(e)}{nomComplet(e) !== nomAffiche(e) && <><span className="acc-aka">, aka </span>{nomAffiche(e)}</>}</p>
      <p className="acc-mail">{p?.email ?? e.email ?? ''} · {p?.super_user ? 'Super User' : 'Membre'}</p>
      {/* Mes groupes (Seb, 1/12) : un appui ouvre le groupe. */}
      {mesGroupes.length > 0 && <div className="acc-groupes">
        <p className="acc-groupes-titre">Mes groupes</p>
        <div className="acc-groupes-liste">{mesGroupes.map((g) => <button key={g.id} onClick={() => onGroupe?.(g.id)}>
          <Visage b={{ id: g.id, nom: g.nom, photo: g.photo }} taille={28} />{g.nom}</button>)}</div>
      </div>}
      {/* Ce qu'il ne faut pas rater reste visible au-dessus des thèmes repliés. */}
      {e.aReconnecter
        ? <div className="acc-bandeau orange"><span>⚠</span><span><b>Session expirée.</b> Tes données restent sur le téléphone ; reconnecte-toi quand tu as du réseau pour les synchroniser.</span></div>
        : !enLigne
          ? <div className="acc-bandeau orange"><span>📵</span><span><b>Hors ligne, toujours connecté.</b>{attente ? ' Tes changements partiront au retour du réseau.' : ''}</span></div>
          : attente
            ? <div className="acc-bandeau orange"><span>🕓</span><span>Tes changements attendent d'être envoyés.</span></div>
            : null}
      {e.aReconnecter && <button className="primary" disabled={occupe} onClick={() => void seConnecter()}>Me reconnecter</button>}
      <div className="acc-themes">
        <Theme titre="Mes infos" resume={() => [nomAffiche(e), p?.voiture_modele].filter(Boolean).join(' · ')}>
          <Champ titre="Prénom" valeur={p?.prenom ?? ''} cle="prenom" onToast={onToast} />
          <Champ titre="Nom" valeur={p?.nom ?? ''} cle="nom" onToast={onToast} />
          <ChampPseudo e={e} onToast={onToast} />
          {/* Dans mes groupes : mon vrai nom ou mon pseudo (Seb, 1/12). */}
          <p className="acc-main-titre">Dans mes groupes, on me voit sous</p>
          <div className="acc-main-choix">
            <button className={p?.nom_dans_groupes !== false ? 'on' : ''} onClick={() => { void changerNomDansGroupes(true); }}>Mon vrai nom</button>
            <button className={p?.nom_dans_groupes === false ? 'on' : ''} onClick={() => { void changerNomDansGroupes(false); }}>Mon pseudo</button>
          </div>
          <MentionsPseudo />
          <Champ titre="Téléphone (facultatif)" valeur={p?.telephone ?? ''} cle="telephone" type="tel" inputMode="tel" placeholder="06 12 34 56 78" onToast={onToast} />
          {/* Pour le 📞 par le téléphone (Seb, 2/12 et 3/12) : on encourage à mettre son numéro ; vu par défaut des
              buddies de mes groupes, jamais en dehors. */}
          <p className="hint">{p?.telephone ? 'Ton numéro n’est jamais visible en dehors de tes groupes.'
            : 'Mets ton numéro : tes buddies pourront t’appeler par le téléphone. Il n’est jamais visible en dehors de tes groupes.'}</p>
          {p?.telephone && <label className="acc-case acc-interrupteur"><input type="checkbox" checked={!!p?.telephone_buddies}
            onChange={(ev) => { void changerTelephoneBuddies(ev.target.checked); }} />Mes buddies voient mon numéro, pour m'appeler</label>}
          {/* 🚗 Ma voiture (Seb, 27/11) : chacun sa voiture sur la carte. */}
          <LigneMaVoiture p={p} />
          <Champ titre="Mon IBAN (facultatif, pour être remboursé)" valeur={p?.iban ?? ''} cle="iban" placeholder="FR76 …" onToast={onToast} />
          {/* Wero (Seb 26/11) : par défaut le portable ci-dessus ; un autre numéro ou un mail seulement s'il diffère. */}
          <label className="acc-case acc-interrupteur"><input type="checkbox" checked={!!p?.wero} onChange={(ev) => { void changerWero(ev.target.checked); }} />J'ai Wero</label>
          {p?.wero && <Champ titre="Numéro Wero, si différent" valeur={p?.wero_numero ?? ''} cle="wero_numero" inputMode="tel" placeholder={p?.telephone || '06 12 34 56 78 ou mail'} onToast={onToast} />}
          <p className="hint">Seuls les buddies d'une sortie qui te doivent de l'argent voient ton IBAN et ton Wero, pour te rembourser.</p>
        </Theme>
        <Theme titre="Gestion du compte">
          <div className="acc-liens">
            <button disabled={occupe || !enLigne} onClick={async () => {
              setOccupe(true);
              try { await synchroniser(); onToast('Synchronisé'); } catch (err) { onToast(err instanceof HorsLigne ? 'Pas de réseau' : String((err as Error).message)); }
              finally { setOccupe(false); }
            }}><SynchroIcon /><span className="acc-lien-texte">Synchroniser<small>dernière : {quand(e.synchro)}</small></span><span aria-hidden="true">›</span></button>
            <button onClick={() => ouvrirPage('conditions.html')}><DocIcon />Conditions d'utilisation<span>›</span></button>
            <button onClick={() => ouvrirPage('confidentialite.html')}><CadenasIcon />Confidentialité<span>›</span></button>
            <button onClick={() => setBloques(true)}><BlockIcon />Personnes bloquées<span>{(buddies.bloques ?? []).length || ''} ›</span></button>
            <button className="acc-rouge" onClick={() => setSupprimer(true)}><TrashIcon />Supprimer mon compte</button>
          </div>
        </Theme>
        <Theme titre="Réglages de l’appli" resume={() => ({ gaucher: 'Gaucher', droitier: 'Droitier', aucun: '' } as Record<Main, string>)[main()]}>
          <ChoixMain />
        </Theme>
      </div>
      {/* Inviter un ami à installer l'appli, sans groupe (Seb, 26/11) : mail envoyé par le serveur (Brevo). */}
      <InviterAmi enLigne={enLigne} onToast={onToast} />
      {/* Écrire au support (Seb, 26/11) : une discussion à deux avec le Super User. */}
      {onSupport && !p?.super_user && <div className="acc-liens">
        <button onClick={onSupport}><AideIcon /><span className="acc-lien-texte">Écrire au support</span><span aria-hidden="true">›</span></button>
      </div>}
      {/* Se déconnecter : un gros bouton toujours visible en bas, « c'est toujours utile » (Seb, 1/12). */}
      <button className="acc-deco" onClick={() => { if (confirm('Se déconnecter ? Tes traces restent sur le téléphone.')) { void deconnecter(); onToast('Déconnecté'); } }}><SortirIcon />Se déconnecter</button>
      {bloques && <PersonnesBloquees e={buddies} onFermer={() => setBloques(false)} />}
      {supprimer && <SupprimerCompte enLigne={enLigne} onAnnuler={() => { oublierDemande(); setSupprimer(false); }} onToast={onToast} />}
    </div>
  );
}
