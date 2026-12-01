import { useEffect, useState } from 'react';
import { api } from '../compte/auth';
import { chargerActus, type Actu } from '../actus';
import { TEXTE_ACCUEIL as ACCUEIL_ORIGINE } from '../Accueil';
import { faconParDefaut, type Facon } from '../doigt';

const dansUneSemaine = () => { const d = new Date(); d.setDate(d.getDate() + 7); return d.toLocaleDateString('sv-SE'); };
const jour = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const enCours = (a: Actu) => (a.jusqu_au ?? '') >= new Date().toLocaleDateString('sv-SE');

/**
 * Onglet Actus de l'espace Super User (Seb, 30/11), deux parties séparées : le texte d'accueil (panneau de la
 * première ouverture) et les actus de temps à autre, montrées à chaque ouverture jusqu'à leur date de fin.
 */
export function SuperActus({ onToast }: { onToast: (t: string) => void }) {
  const [liste, setListe] = useState<Actu[] | null | 'erreur'>(null);
  const [accueil, setAccueil] = useState<string | null>(null);
  const [texte, setTexte] = useState('');
  const [fin, setFin] = useState(dansUneSemaine);
  const [envoi, setEnvoi] = useState(false);
  const relire = () => api<Actu[]>('GET', '/super/actus').then((l) => {
    setListe(l);
    setAccueil((a) => a ?? l.find((x) => x.accueil)?.texte ?? ACCUEIL_ORIGINE);
    void chargerActus(); // ce téléphone voit tout de suite ce qui vient d'être publié
  }).catch(() => setListe('erreur'));
  useEffect(() => { void relire(); }, []);
  if (liste === 'erreur') return <p className="bd-vide">Pas de réseau : les actus reviennent avec la connexion.</p>;
  if (!liste || accueil === null) return <p className="bd-vide">Chargement…</p>;

  const publier = async (corps: { texte: string; accueil: boolean; jusqu_au?: string }, ok: string) => {
    setEnvoi(true);
    try { await api('POST', '/super/actus', corps); onToast(ok); await relire(); return true; }
    catch { onToast("Pas de réseau : rien n'est publié"); return false; }
    finally { setEnvoi(false); }
  };
  const retirer = async (a: Actu) => {
    try { await api('DELETE', `/super/actus/${a.id}`); onToast(a.accueil ? 'Accueil précédent remis' : 'Actu retirée'); await relire(); }
    catch { onToast("Pas de réseau : rien n'est retiré"); }
  };
  const accueilPublie = liste.find((x) => x.accueil);
  const actus = liste.filter((x) => !x.accueil);

  return <div className="su-actus">
    <h3 className="bd-section">Accueil, à l'ouverture de l'appli</h3>
    <p className="su-aide">Revient à chaque ouverture, jusqu'à ce que la personne touche « Ne plus me la montrer ». Un nouveau texte revient chez tout le monde.</p>
    <textarea rows={6} value={accueil} onChange={(ev) => setAccueil(ev.target.value)} aria-label="Texte d'accueil" />
    <button className="su-secondaire" disabled={envoi || !accueil.trim() || accueil.trim() === (accueilPublie?.texte ?? ACCUEIL_ORIGINE)}
      onClick={() => void publier({ texte: accueil, accueil: true }, 'Accueil publié')}>Publier l'accueil</button>
    {accueilPublie && <button className="su-lien" onClick={() => { setAccueil(null); void retirer(accueilPublie); }}>Remettre l'accueil précédent</button>}

    <h3 className="bd-section">Nouvelle actu</h3>
    <textarea rows={4} value={texte} placeholder="Ce que tout le monde verra à l'ouverture de l'appli" onChange={(ev) => setTexte(ev.target.value)} aria-label="Texte de l'actu" />
    <label className="su-fin">Montrée jusqu'au <input type="date" value={fin} min={new Date().toLocaleDateString('sv-SE')} onChange={(ev) => setFin(ev.target.value)} /></label>
    <button className="primary" disabled={envoi || !texte.trim() || !fin}
      onClick={() => void publier({ texte, accueil: false, jusqu_au: fin }, 'Actu publiée').then((ok) => { if (ok) setTexte(''); })}>Publier l'actu</button>

    <h3 className="bd-section">Actus publiées</h3>
    {actus.length ? actus.map((a) => <div key={a.id} className={`su-actu${enCours(a) ? '' : ' finie'}`}>
      <span className="bd-texte"><b>{a.texte}</b>
        <small>{jour(a.publiee_le)} · {enCours(a) ? `jusqu'au ${jour(a.jusqu_au!)}` : 'terminée'}</small></span>
      <button className="su-lien" onClick={() => void retirer(a)}>Retirer</button>
    </div>) : <p className="bd-vide">Pas encore d'actu</p>}

    <FaconPourTous onToast={onToast} />
    <AvisPourTous onToast={onToast} />
  </div>;
}

/** ⚙ Bouton des icônes pour tout le monde (Seb, 30/11) : flèche ou joystick ; chacun peut changer dans son profil. */
function FaconPourTous({ onToast }: { onToast: (t: string) => void }) {
  const [f, setF] = useState<Facon | null>(null);
  useEffect(() => { void api<{ facon_icones: Facon }>('GET', '/reglages').then((r) => setF(r.facon_icones)).catch(() => undefined); }, []);
  const choisir = async (v: Facon) => {
    try { await api('PUT', '/super/reglages', { facon_icones: v }); setF(v); faconParDefaut(v); onToast(v === 'joystick' ? 'Joystick pour tout le monde' : 'Flèche pour tout le monde'); }
    catch { onToast("Pas de réseau : rien n'est changé"); }
  };
  return <>
    <h3 className="bd-section">Bouton des icônes, pour tout le monde</h3>
    <p className="su-aide">Chacun peut ensuite changer dans son profil.</p>
    <div className="acc-main-choix">
      {([['fleche', 'Flèche'], ['joystick', 'Joystick']] as [Facon, string][]).map(([v, t]) => (
        <button key={v} className={f === v ? 'on' : ''} disabled={f === null} onClick={() => void choisir(v)}>{t}</button>))}
    </div>
  </>;
}

/** « Un souci » / « Un avis » (Seb, 1/12) : montrés pendant la phase de test ; décocher les cache pour tout le monde. */
function AvisPourTous({ onToast }: { onToast: (t: string) => void }) {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => { void api<{ avis_testeurs: boolean }>('GET', '/reglages').then((r) => setOn(r.avis_testeurs)).catch(() => undefined); }, []);
  const changer = async (v: boolean) => {
    try { await api('PUT', '/super/reglages', { avis_testeurs: v }); setOn(v); onToast(v ? 'Un souci et Un avis : montrés' : 'Un souci et Un avis : cachés'); }
    catch { onToast("Pas de réseau : rien n'est changé"); }
  };
  return <>
    <h3 className="bd-section">Phase de test</h3>
    <label className="bd-coche"><input type="checkbox" checked={!!on} disabled={on === null} onChange={(e) => void changer(e.target.checked)} />
      Montrer « Un souci » et « Un avis » à tout le monde</label>
    <p className="su-aide">Ils apparaissent avec les mots, sous la météo. Les messages arrivent dans le support.</p>
  </>;
}
