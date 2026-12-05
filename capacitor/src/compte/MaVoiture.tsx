import { useEffect, useRef, useState } from 'react';
import { Preferences } from '@capacitor/preferences';
import { changerVoiture, type Profil } from './auth';
import { DEFAULT_CONSO, ENERGIES, searchCars, unitFor, type Energy } from '../travel/travel';
import { enEuros, frais100, PRIX_DEFAUT, prixEnergie, type Prix } from '../travel/frais';
import { IA_MOT_DE_PASSE_INTEGRE } from '../trails/webHikes';
import { chercherModeles, COULEURS, dessinVoiture, FORMES, formeDuModele, nomForme, type Couleur, type Forme } from '../buddies/voitureDessin';

/** Une voiture dessinée, en ligne dans un écran React. */
export function DessinVoiture({ forme, couleur, largeur, contour = false }: { forme: Forme; couleur: Couleur; largeur: number; contour?: boolean }) {
  return <span className="mv-dessin" dangerouslySetInnerHTML={{ __html: dessinVoiture(forme, couleur, largeur, contour) }} />;
}

/** Profil › Ma voiture : la ligne du profil (aperçu, marque et modèle) qui ouvre la feuille. */
export function LigneMaVoiture({ p }: { p: Profil | null | undefined }) {
  const [ouvert, setOuvert] = useState(false);
  const forme = FORMES.includes(p?.voiture_forme as Forme) ? p!.voiture_forme as Forme : null;
  return <>
    <button className="acc-support mv-ligne" onClick={() => setOuvert(true)}>
      {forme ? <DessinVoiture forme={forme} couleur={(p?.voiture_couleur ?? 'rouge') as Couleur} largeur={64} /> : <span className="mv-vide">🚗</span>}
      <span><b>{p?.voiture_modele || (forme ? nomForme(forme) : 'Ma voiture')}</b><small>{forme ? 'vue par mes buddies quand je la gare' : 'marque, modèle et couleur, pour que tes buddies la reconnaissent'}</small></span>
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
  const enregistrer = () => {
    void changerVoiture({ voiture_modele: modele, voiture_forme: forme ?? '', voiture_couleur: forme ? couleur : '',
      voiture_energie: energie ?? '', voiture_conso: energie ? conso : 0, voiture_usure: usure });
    onFermer();
  };
  return <div className="bd-voile" onClick={onFermer}><div className="bd-feuille mv-feuille" onClick={(ev) => ev.stopPropagation()}>
    <h3>Ma voiture</h3>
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
    <button onClick={onFermer}>Annuler</button>
  </div></div>;
}
