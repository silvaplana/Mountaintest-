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
import { CroixFermer } from '../CroixFermer';

const MOTS = ['Rendez-vous', 'Parking', 'Source', 'Attention'];

/** Les petites ondes qui partent vers la droite, en bas à droite : les mêmes que Carte (Seb, 5/12 : « toutes les
 * icônes de Partages pareilles que Carte et Position »). */
const ONDES = <><path d="M17 14a3 3 0 0 1 3 3" /><path d="M17 11a6 6 0 0 1 6 6" /><circle cx="17.5" cy="17.5" r="0.8" /></>;

/** Un petit drapeau piqué dans le sol (Seb, 5/12 : « qu'on voit qui est piqué, avec un petit drapeau »)
 * et les ondes du partage, au trait comme Carte. */
export function EpingleOndesIcon({ size = 26 }: { size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 21V3h8l-2.2 3 2.2 3H6" /><path d="M2.5 21h7" />{ONDES}
  </svg>;
}

/** La voiture au trait avec les ondes du partage, pour Partages › Voiture (même style que Carte). */
export function VoitureOndesIcon({ size = 26 }: { size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 14v-3l1.7-3.8A1.7 1.7 0 0 1 5.3 6h6.4a1.7 1.7 0 0 1 1.6 1.2L15 11v3h-2.4v-1H4.4v1zM3.2 11h10.6" />{ONDES}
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
      <CroixFermer onClick={onClose} />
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
