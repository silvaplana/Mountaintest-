// 📍 Partager une épingle (Seb, 5/12, maquette « Partager une épingle ») : Partages › Épingle. On pique la vraie
// épingle des traces sur la carte, on écrit son texte, on choisit à qui (même liste que la position) et, pendant une
// trace, on peut aussi la mettre sur la trace en cours. Elle part en message « epingle » dans la discussion choisie ;
// chez les buddies, elle reste sur la carte jusqu'à minuit.
import { useEffect, useState } from 'react';
import type { Map as MlMap, MapMouseEvent } from 'maplibre-gl';
import { epingleSurCarte, rangerEtiquettes } from '../PinLayer';
import { AppelerQui } from './AppelerQui';
import { useBuddies } from './Buddies';
import { heureCourte } from './positions';
import { appliquer, envoyerMessage, moiBuddy, synchroniser, vue, type MessageBuddy } from './store';

const MOTS = ['Rendez-vous', 'Parking', 'Source', 'Attention'];

/** L'épingle des traces (aiguille et tête ronde) avec les petites ondes du partage, au trait. */
export function EpingleOndesIcon({ size = 30 }: { size?: number }) {
  return <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d="M24 26 13 37" stroke="currentColor" strokeWidth="2.6" />
    <circle cx="28" cy="20" r="7.5" stroke="currentColor" strokeWidth="2.6" />
    <path d="M10 13a17 17 0 0 0 0 20M38 6a17 17 0 0 1 3 20" stroke="#8a97a5" strokeWidth="2.6" />
  </svg>;
}

/**
 * La pose : un appui sur la carte pique l'épingle (un autre la déplace), son texte en bas, puis « Partager avec… ».
 * `traceEnCours` : la case « Aussi sur ma trace en cours » ; `onTrace` y ajoute le point.
 */
export function PoserEpingle({ map, onClose, onToast, traceEnCours, onTrace }: {
  map: MlMap | null; onClose: () => void; onToast: (m: string) => void;
  traceEnCours: boolean; onTrace: (p: { lon: number; lat: number; txt: string }) => void;
}) {
  const [point, setPoint] = useState<{ lon: number; lat: number } | null>(null);
  const [texte, setTexte] = useState('');
  const [qui, setQui] = useState(false);
  const [surTrace, setSurTrace] = useState(traceEnCours);
  useEffect(() => {
    if (!map) return;
    const pique = (ev: MapMouseEvent) => setPoint({ lon: ev.lngLat.lng, lat: ev.lngLat.lat });
    map.on('click', pique);
    return () => { map.off('click', pique); };
  }, [map]);
  useEffect(() => {
    if (!map || !point) return;
    const mk = epingleSurCarte(map, point.lon, point.lat, texte.trim() || 'Épingle');
    rangerEtiquettes(map);
    return () => { mk.remove(); };
  }, [map, point, texte]);
  const nom = texte.replace(/\s+/g, ' ').trim().slice(0, 80);
  return <>
    {!qui && <div className="ep-feuille" onClick={(ev) => ev.stopPropagation()}>
      <div className="ep-tete"><EpingleOndesIcon /><b>Partager une épingle</b></div>
      {!point && <p className="ep-aide">Touche la carte pour piquer l'épingle.</p>}
      {point && <>
        <label className="field">Texte de l'épingle
          <input value={texte} maxLength={80} placeholder="ex. Parking du Pré" onChange={(ev) => setTexte(ev.target.value)} />
        </label>
        <div className="ep-mots">{MOTS.map((m) => <button key={m} onClick={() => setTexte(m)}>{m}</button>)}</div>
        <p className="ep-aide">Touche ailleurs sur la carte pour la déplacer.</p>
      </>}
      <button className="primary" disabled={!point} onClick={() => setQui(true)}>Partager avec…</button>
      <button onClick={onClose}>Annuler</button>
    </div>}
    {qui && point && <AppelerQui titre="Partager l'épingle avec qui ?" verbe="Partager l'épingle avec" memoire="positions-recentes"
      icone={<EpingleOndesIcon size={28} />}
      pied={traceEnCours ? <label className="ep-trace"><input type="checkbox" checked={surTrace} onChange={(ev) => setSurTrace(ev.target.checked)} />
        <span><b>Aussi sur ma trace en cours</b><small>elle devient un point de la trace</small></span></label> : undefined}
      choix={(dest, n) => {
        envoyerMessage(dest, { nature: 'epingle', texte: nom || 'Épingle', lon: point.lon, lat: point.lat });
        if (traceEnCours && surTrace) onTrace({ ...point, txt: nom });
        void synchroniser().catch(() => undefined);
        onToast(`Épingle partagée avec ${n}`);
        onClose();
      }}
      onClose={() => setQui(false)} onToast={onToast} />}
  </>;
}

/** Aujourd'hui (heure du téléphone) : une épingle partagée reste sur la carte jusqu'à minuit. */
const duJour = (m: MessageBuddy, maintenant = new Date()) => new Date(m.cree_le).toDateString() === maintenant.toDateString();

/** Les épingles partagées du jour, sur la carte principale : la vraie épingle, « texte · pseudo heure ». */
export function EpinglesPartageesSurCarte({ map }: { map: MlMap | null }) {
  const e = useBuddies();
  const gens = new Map([...appliquer(e).flatMap((g) => g.membres), ...vue(e).sorties.flatMap((x) => x.participants)].map((b) => [b.id, b]));
  const moi = moiBuddy(e);
  const ep = vue(e).messages.filter((m) => m.nature === 'epingle' && !m.supprime && m.lon != null && m.lat != null && duJour(m));
  const cle = ep.map((m) => `${m.id}${m.texte}`).join();
  useEffect(() => {
    if (!map || !ep.length) return;
    const ms = ep.map((m) => {
      const qui = m.par === moi.id ? 'moi' : gens.get(m.par)?.pseudo ?? '?';
      return epingleSurCarte(map, m.lon!, m.lat!, `${m.texte} · ${qui} ${heureCourte(Date.parse(m.cree_le))}`);
    });
    rangerEtiquettes(map);
    return () => { ms.forEach((x) => x.remove()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, cle]);
  return null;
}
