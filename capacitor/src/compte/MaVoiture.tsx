import { useEffect, useRef, useState } from 'react';
import { Capacitor, registerPlugin, type PermissionState } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { apiFichier, changerVoiture, enleverPhotoVoiture, essayerPhotoVoiture, validerPhotoVoiture, type Profil } from './auth';
import { DEFAULT_CONSO, ENERGIES, searchCars, unitFor, type Energy } from '../travel/travel';
import { enEuros, frais100, PRIX_DEFAUT, prixEnergie, type Prix } from '../travel/frais';
import { IA_MOT_DE_PASSE_INTEGRE } from '../trails/webHikes';
import { chercherModeles, COULEURS, dessinVoiture, FORMES, formeDuModele, nomForme, type Couleur, type Forme } from '../buddies/voitureDessin';
import { CroixFermer } from '../CroixFermer';

/** Juste pour la permission de l'appareil photo (AppareilPlugin.java la déclare, alias `camera`). */
const Appareil = registerPlugin<{
  checkPermissions(): Promise<{ camera: PermissionState }>;
  requestPermissions(o: { permissions: string[] }): Promise<{ camera: PermissionState }>;
}>('Appareil');

/** Une voiture dessinée, en ligne dans un écran React. */
export function DessinVoiture({ forme, couleur, largeur, contour = false }: { forme: Forme; couleur: Couleur; largeur: number; contour?: boolean }) {
  return <span className="mv-dessin" dangerouslySetInnerHTML={{ __html: dessinVoiture(forme, couleur, largeur, contour) }} />;
}

/** Réduit une photo du téléphone (souvent 4000 px, 5 Mo) à 1600 px en JPEG avant l'envoi. */
async function reduire(f: Blob): Promise<Blob> {
  try {
    const img = await createImageBitmap(f, { imageOrientation: 'from-image' });
    const r = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('image'))), 'image/jpeg', 0.9));
  } catch { return f; }
}

/** La photo détourée validée de ma voiture, lue au serveur (adresse locale de l'image), ou null. */
export function usePhotoVoiture(version: number | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!version) { setUrl(null); return; }
    let u = '';
    let fini = false;
    apiFichier('GET', '/moi/voiture/photo').then((b) => { if (!fini) setUrl(u = URL.createObjectURL(b)); }).catch(() => setUrl(null));
    return () => { fini = true; if (u) URL.revokeObjectURL(u); };
  }, [version]);
  return url;
}

/** Profil › Ma voiture : la ligne du profil (aperçu, marque et modèle) qui ouvre la feuille. */
export function LigneMaVoiture({ p }: { p: Profil | null | undefined }) {
  const [ouvert, setOuvert] = useState(false);
  const forme = FORMES.includes(p?.voiture_forme as Forme) ? p!.voiture_forme as Forme : null;
  const photo = usePhotoVoiture(p?.voiture_photo);
  return <>
    <button className="acc-support mv-ligne" onClick={() => setOuvert(true)}>
      {photo ? <img className="mv-photo-mini" src={photo} alt="" /> : forme ? <DessinVoiture forme={forme} couleur={(p?.voiture_couleur ?? 'rouge') as Couleur} largeur={64} /> : <span className="mv-vide">🚗</span>}
      <span><b>{p?.voiture_modele || (forme ? nomForme(forme) : 'Ma voiture')}</b><small>{forme || photo ? 'vue par mes buddies quand je la gare' : 'marque, modèle et couleur, pour que tes buddies la reconnaissent'}</small></span>
      <span aria-hidden="true">›</span>
    </button>
    {ouvert && <FeuilleMaVoiture p={p} onFermer={() => setOuvert(false)} />}
  </>;
}

/** La feuille « Ma voiture » (Seb, 27/11, maquette voiture-modele) : marque et modèle avec la liste des modèles connus,
 * la silhouette proposée d'après le modèle (modifiable), la couleur, l'aperçu, Enregistrer. */
function FeuilleMaVoiture({ p, onFermer }: { p: Profil | null | undefined; onFermer: () => void }) {
  const [modele, setModele] = useState(p?.voiture_modele ?? '');
  const [forme, setForme] = useState<Forme | null>(FORMES.includes(p?.voiture_forme as Forme) ? p!.voiture_forme as Forme : null);
  const [couleur, setCouleur] = useState<Couleur>((p?.voiture_couleur as Couleur) || 'rouge');
  const [liste, setListe] = useState(false);
  // Frais aux 100 km (Seb, 5/12) : je propose la conso du modèle et le prix du jour, la personne corrige la conso
  // (« elle consomme plus ») ou ajoute un pourcentage d'usure, 0 % par défaut.
  const [energie, setEnergie] = useState<Energy | null>(p?.voiture_energie && p.voiture_energie in ENERGIES ? p.voiture_energie as Energy : null);
  const [conso, setConso] = useState<number>(p?.voiture_conso ?? 0);
  const [consoProposee, setConsoProposee] = useState<'modele' | 'moyenne' | ''>('');
  const [usure, setUsure] = useState<number>(p?.voiture_usure ?? 0);
  const [prix, setPrix] = useState<Prix>(PRIX_DEFAUT);
  useEffect(() => { void prixEnergie().then(setPrix); }, []);
  const demande = useRef(0);
  const proposerConso = async (m: string, en: Energy) => {
    const n = ++demande.current;
    setConso(DEFAULT_CONSO[en]); setConsoProposee('moyenne');
    if (m.trim().length < 2) return;
    try {
      const mdp = IA_MOT_DE_PASSE_INTEGRE || (await Preferences.get({ key: 'iaPassword' })).value || '';
      if (!mdp) return;
      const e = (await searchCars(m.trim(), mdp)).flatMap((c) => c.energies).find((x) => x.energie === en);
      if (e && e.conso > 0 && n === demande.current) { setConso(e.conso); setConsoProposee('modele'); }
    } catch { /* pas de réseau : la moyenne reste */ }
  };
  const choisirEnergie = (en: Energy) => { setEnergie(en); void proposerConso(modele, en); };
  const proposes = liste ? chercherModeles(modele) : [];
  const taper = (t: string) => {
    setModele(t);
    setListe(true);
    const f = formeDuModele(t);
    if (f) setForme(f);
  };
  // Photo de ma voiture (Seb, 5/12, maquette) : prise ou importée, détourée et plaque floutée par le serveur, validée.
  const photo = usePhotoVoiture(p?.voiture_photo);
  const [etape, setEtape] = useState<'' | 'detourage' | 'valider'>('');
  const [essai, setEssai] = useState<string | null>(null);
  const [erreurPhoto, setErreurPhoto] = useState('');
  const prise = useRef<HTMLInputElement>(null);
  const galerie = useRef<HTMLInputElement>(null);
  const tour = useRef(0);
  const envoyer = async (f: File) => {
    const n = ++tour.current;
    setErreurPhoto(''); setEtape('detourage');
    try {
      const png = await essayerPhotoVoiture(await reduire(f));
      if (n !== tour.current) return;
      setEssai((v) => { if (v) URL.revokeObjectURL(v); return URL.createObjectURL(png); });
      setEtape('valider');
    } catch (e) {
      if (n !== tour.current) return;
      setEtape('');
      setErreurPhoto(e instanceof TypeError ? 'Pas de réseau : réessaie plus tard' : (e as Error).message);
    }
  };
  const annulerDetourage = () => { tour.current++; setEtape(''); };
  // Sans la permission de l'appareil photo, la WebView ne rend rien et rien ne se passe (Seb, 5/12 : chez un copain,
  // « prendre » ne marchait pas, « importer » si) : on la demande d'abord et on dit quoi faire si elle est refusée.
  const prendre = async () => {
    if (Capacitor.isNativePlatform()) {
      const p = await Appareil.checkPermissions().catch(() => null);
      if (p && p.camera !== 'granted') {
        const r = await Appareil.requestPermissions({ permissions: ['camera'] }).catch(() => null);
        if (r?.camera !== 'granted') {
          setErreurPhoto("L'appareil photo est refusé à Mountain Buddies. Autorise-le dans les réglages du téléphone (Applis › Mountain Buddies › Autorisations), ou importe une photo.");
          return;
        }
      }
    }
    setErreurPhoto('');
    prise.current?.click();
  };
  const validerPhoto = async () => {
    try { await validerPhotoVoiture(); setEtape(''); } catch (e) { setErreurPhoto((e as Error).message); setEtape(''); }
  };
  const garderLeDessin = async () => {
    setEtape('');
    try { await enleverPhotoVoiture(); } catch { /* sans réseau : la photo reste, rien de cassé */ }
  };
  const enregistrer = () => {
    void changerVoiture({ voiture_modele: modele, voiture_forme: forme ?? '', voiture_couleur: forme ? couleur : '',
      voiture_energie: energie ?? '', voiture_conso: energie ? conso : 0, voiture_usure: usure });
    onFermer();
  };
  return <div className="bd-voile" onClick={onFermer}><div className="bd-feuille mv-feuille" onClick={(ev) => ev.stopPropagation()}>
    <h3>Ma voiture</h3>
    <input ref={prise} type="file" accept="image/*" capture="environment" hidden onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void envoyer(f); }} />
    <input ref={galerie} type="file" accept="image/*" hidden onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void envoyer(f); }} />
    {etape === 'detourage' && <div className="mv-etape">
      <div className="mv-attente" aria-hidden="true" />
      <b>J'enlève le fond et je floute la plaque…</b>
      <small>Ça prend quelques secondes, sur le serveur de Mountain Buddies. La photo ne part nulle part ailleurs.</small>
      <button onClick={annulerDetourage}>Arrêter</button>
    </div>}
    {etape === 'valider' && essai && <div className="mv-etape">
      <b>C'est bien ta voiture ?</b>
      <div className="mv-damier"><img src={essai} alt="Ta voiture détourée" /><span>Plaque floutée</span></div>
      <small>Vue par tes buddies sur la carte quand tu la gares.</small>
      <button className="primary" onClick={() => void validerPhoto()}>Valider</button>
      <span className="mv-deux">
        <button onClick={() => void prendre()}>Reprendre la photo</button>
        <button onClick={() => void garderLeDessin()}>Garder le dessin</button>
      </span>
    </div>}
    {!etape && <>
    <div className="mv-titre">Photo de ma voiture</div>
    {photo
      ? <div className="mv-damier"><img src={photo} alt="Ma voiture" /></div>
      : <p className="mv-conseil">Ta vraie voiture, détourée : tes buddies la reconnaissent quand tu la gares. Prends-la de côté, en entier ; la plaque est floutée.</p>}
    <span className="mv-deux">
      <button className="primary" onClick={() => void prendre()}>{svgAppareil}{photo ? 'Reprendre' : 'Prendre une photo'}</button>
      <button onClick={() => galerie.current?.click()}>{svgImage}Importer</button>
    </span>
    {photo && <button className="mv-lien" onClick={() => void garderLeDessin()}>Enlever la photo, garder le dessin</button>}
    {erreurPhoto && <p className="error">{erreurPhoto}</p>}
    <label className="field">Marque et modèle
      <input value={modele} maxLength={60} placeholder="ex. Dacia Duster" onChange={(ev) => taper(ev.target.value)} onBlur={() => setTimeout(() => setListe(false), 200)} />
    </label>
    {proposes.length > 0 && <div className="mv-liste">
      {proposes.map((m) => <button key={m.nom} onClick={() => { setModele(m.nom); setForme(m.forme); setListe(false); if (energie) void proposerConso(m.nom, energie); }}>
        <DessinVoiture forme={m.forme} couleur="gris" largeur={54} /><b>{m.nom}</b><small>{nomForme(m.forme)}</small>
      </button>)}
    </div>}
    <div className="mv-titre">Énergie</div>
    <div className="mv-energies">
      {(Object.keys(ENERGIES) as Energy[]).map((en) => <button key={en} className={en === energie ? 'on' : ''} aria-pressed={en === energie}
        onClick={() => choisirEnergie(en)}>{ENERGIES[en]}</button>)}
    </div>
    {energie && <div className="mv-frais">
      <span>Frais proposés pour les voyages</span>
      <b>{enEuros(frais100(conso, prix[energie], usure))} <small>aux 100 km</small></b>
      <div className="mv-frais-champs">
        <label>Conso ({unitFor(energie)})
          <input type="number" inputMode="decimal" step="0.1" min="0" max="100" value={conso || ''}
            onChange={(ev) => { setConso(Math.max(0, Number(ev.target.value.replace(',', '.')) || 0)); setConsoProposee(''); }} />
        </label>
        <label>Usure (%)
          <input type="number" inputMode="numeric" step="1" min="0" max="200" value={usure}
            onChange={(ev) => setUsure(Math.min(200, Math.max(0, Math.round(Number(ev.target.value) || 0))))} />
        </label>
      </div>
      <small>{consoProposee === 'modele' ? `Consommation de la ${modele}` : consoProposee === 'moyenne' ? 'Consommation moyenne' : 'Ta consommation'}
        {' '}× {enEuros(prix[energie])} {energie === 'electrique' ? 'le kWh' : 'le litre'}{usure ? `, + ${usure} % d'usure` : ''}</small>
    </div>}
    <div className="mv-titre">Silhouette{forme && formeDuModele(modele) === forme ? <small> · proposée d'après le modèle</small> : null}</div>
    <div className="mv-formes">
      {FORMES.map((f) => <button key={f} className={f === forme ? 'on' : ''} onClick={() => setForme(f)} aria-pressed={f === forme}>
        <DessinVoiture forme={f} couleur={f === forme ? couleur : 'gris'} largeur={56} />{nomForme(f)}
      </button>)}
    </div>
    <div className="mv-titre">Couleur</div>
    <div className="mv-couleurs">
      {(Object.keys(COULEURS) as Couleur[]).map((c) => <button key={c} className={c === couleur ? 'on' : ''} style={{ background: COULEURS[c] }}
        aria-label={c} aria-pressed={c === couleur} onClick={() => setCouleur(c)} />)}
    </div>
    {forme && <div className="mv-apercu"><DessinVoiture forme={forme} couleur={couleur} largeur={120} contour />
      <span><b>{modele || nomForme(forme)}</b><small>vue par mes buddies</small></span></div>}
    <button className="primary" onClick={enregistrer}>Enregistrer</button>
    <CroixFermer onClick={onFermer} />
    </>}
  </div></div>;
}

const svgAppareil = <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>;
const svgImage = <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="M4 18l6-5 4 3 3-2 4 3" /></svg>;
