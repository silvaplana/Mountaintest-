// 📸 Photos qui arrivent dans l'appli sans passer par « Déposer » (Seb, 25/11) :
// « partagées » depuis WhatsApp, la galerie… (PhotosRecuesPlugin.java) : on demande dans quel album les ranger.
// (Les photos prises avec 📷 ne sont plus rangées seules au retour, Seb 27/11 : elles restent dans la galerie.)
// Une photo sans lieu reçoit la position du téléphone.
import { useEffect, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { deposer } from './Album';
import { exif, lireFichiers } from './album';
import type { NatureAvis } from '../Avis';
import { AvisIcon, SouciIcon } from '../icones';
import { aujourdhui, lire, retirerPhoto, type Sortie } from './store';
import { listTraces, type SavedTrace } from '../trails/savedTraces';
import { ajouterFichiers } from '../trails/photosPrises';
import { traceAuMoment } from '../trails/photosTrace';
import { heurePhoto, lireHistorique, ouEtaisJe } from '../track/historique';
import { CroixFermer } from '../CroixFermer';

const Recues = registerPlugin<{ addListener(e: 'recues', cb: (r: { chemins: string[] }) => void): Promise<{ remove: () => void }> }>('PhotosRecues');
type Ici = { lon: number; lat: number } | null;

/** `onAvis` : pendant la phase de test, les photos peuvent aussi partir dans « Un souci » ou « Un avis » (Seb, 2/12). */
/** `onTrace` : les photos partagées vont sur une de mes traces récentes, à trier comme celles de l'appareil (§7.41). */
export function PhotosRecues({ ici, onToast, onAlbum, onAvis, onTrace }: { ici: Ici; onToast: (m: string) => void; onAlbum: (x: Sortie) => void;
  onAvis?: (n: NatureAvis, photos: File[]) => void; onTrace?: (t: SavedTrace) => void }) {
  const [lot, setLot] = useState<{ chemins: string[]; prises: boolean } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [fait, setFait] = useState<{ x: Sortie; ids: string[] } | null>(null);
  const position = useRef<Ici>(ici);
  position.current = ici;

  const ranger = async (x: Sortie, l: { chemins: string[]; prises: boolean }) => {
    setOccupe(true);
    try {
      const files = await lireFichiers(l.chemins);
      // Sans position connue de l'appli (GPS pas encore lancé), on la demande au téléphone, 4 secondes au plus.
      let ou = l.prises ? position.current : null;
      if (l.prises && !ou) ou = await new Promise<Ici>((ok) => navigator.geolocation.getCurrentPosition(
        (g) => ok({ lon: g.coords.longitude, lat: g.coords.latitude }), () => ok(null), { timeout: 4000, maximumAge: 120_000 }));
      const ids = await deposer(x, files, onToast, ou, l.prises);
      if (!ids.length) onToast('Photos illisibles');
      else if (l.prises) setFait({ x, ids });
      else onAlbum(x);
    } finally { setOccupe(false); setLot(null); }
  };
  const versAvis = async (n: NatureAvis, l: { chemins: string[] }) => {
    setOccupe(true);
    try {
      const files = await lireFichiers(l.chemins);
      if (files.length) onAvis?.(n, files); else onToast('Photos illisibles');
    } finally { setOccupe(false); setLot(null); }
  };
  // Mes traces des 7 derniers jours (la plus récente d'abord) : « Sur ma trace, à trier ».
  // La trace enregistrée au moment des photos (lu dans leur heure) est mise en avant : on n'a qu'à confirmer (Seb, 4/12).
  const [traces, setTraces] = useState<SavedTrace[]>([]);
  const [auMoment, setAuMoment] = useState<SavedTrace | null>(null);
  useEffect(() => {
    if (!lot) { setAuMoment(null); return; }
    void (async () => {
      const toutes = await listTraces();
      const heures = await Promise.all((await lireFichiers(lot.chemins))
        .map(async (f) => { const x = exif(await f.slice(0, 256 * 1024).arrayBuffer()); return x.prise_le ? heurePhoto(x.prise_le) : NaN; }));
      const h = await lireHistorique();
      const id = traceAuMoment(toutes, heures, (t) => ouEtaisJe(h, t));
      const trouvee = toutes.find((t) => t.id === id) ?? null;
      setAuMoment(trouvee);
      setTraces(toutes.filter((t) => t.id !== id && Date.now() - t.id < 7 * 86400e3).slice(0, 3));
    })();
  }, [lot]);
  const surTrace = async (t: SavedTrace, l: { chemins: string[] }) => {
    setOccupe(true);
    try {
      // Sans lieu (WhatsApp, certaines galeries l'effacent), la photo est posée par son heure sur la trace.
      const k = await ajouterFichiers(await lireFichiers(l.chemins), t.id);
      if (!k) onToast('Photos illisibles'); else onTrace?.(t);
    } finally { setOccupe(false); setLot(null); }
  };
  const rangerRef = useRef(ranger);
  rangerRef.current = ranger;

  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return;
    const h = Recues.addListener('recues', (r) => { if (r.chemins?.length) setLot({ chemins: r.chemins, prises: false }); });
    return () => { void h.then((x) => x.remove()); };
  }, []);
  // Le bandeau « Annuler » reste 8 secondes.
  useEffect(() => { if (!fait) return; const t = window.setTimeout(() => setFait(null), 8000); return () => window.clearTimeout(t); }, [fait]);

  const n = (k: number) => `${k} photo${k > 1 ? 's' : ''}`;
  if (fait && !lot) return <div className="bd-prises">
    <button onClick={() => { onAlbum(fait.x); setFait(null); }}>📸 {n(fait.ids.length)} dans « {fait.x.nom} »</button>
    <button onClick={() => { fait.ids.forEach(retirerPhoto); setFait(null); }}>Annuler</button>
  </div>;
  if (!lot) return null;
  const j = aujourdhui();
  const albums = [...lire().sorties].sort((a, b) => Number(b.debut <= j && j <= b.fin) - Number(a.debut <= j && j <= a.fin) || b.debut.localeCompare(a.debut));
  return <div className="bd-recues-fond">
    <div className="bd-recues">
      {!occupe && onTrace && !lot.prises && auMoment && <>
        <b>{n(lot.chemins.length)} prise{lot.chemins.length > 1 ? 's' : ''} pendant « {auMoment.name} »</b>
        <button className="primary bd-grand" onClick={() => void surTrace(auMoment, lot)}>Les mettre sur cette trace, à trier</button>
      </>}
      {!occupe && onTrace && !lot.prises && traces.length > 0 && <>
        <b>{auMoment ? 'Ou sur une autre trace :' : `${n(lot.chemins.length)} : sur ma trace, à trier ?`}</b>
        <div className="bd-recues-liste">{traces.map((t) => <button key={t.id} onClick={() => void surTrace(t, lot)}>{t.name}</button>)}</div>
      </>}
      <b>{(traces.length || auMoment) && onTrace && !lot.prises ? 'Ou dans quel album ?' : `${n(lot.chemins.length)} : dans quel album ?`}</b>
      {occupe ? <p>🕓 Préparation…</p> : albums.length
        ? <div className="bd-recues-liste">{albums.map((x) => <button key={x.id} onClick={() => void ranger(x, lot)}>📸 {x.nom}</button>)}</div>
        : <p>Crée d'abord une sortie : son album recevra les photos.</p>}
      {!occupe && onAvis && !lot.prises && <div className="bd-recues-avis"><span>Ou pour l'équipe :</span>
        <button onClick={() => void versAvis('souci', lot)}><SouciIcon />Un souci</button>
        <button onClick={() => void versAvis('avis', lot)}><AvisIcon />Un avis</button></div>}
      {!occupe && (lot.prises ? <button onClick={() => setLot(null)}>Ne pas ranger</button> : <CroixFermer onClick={() => setLot(null)} />)}
    </div>
  </div>;
}
