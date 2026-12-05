// 📍 Partager une épingle (Seb, 5/12, maquette « Partager une épingle ») : Partages › Épingle. On pique la vraie
// épingle des traces sur la carte, on écrit son texte, on choisit à qui (même liste que la position) et, pendant une
// trace, on peut aussi la mettre sur la trace en cours. Elle part en message « epingle » dans la discussion choisie ;
// chez les buddies, elle reste sur la carte jusqu'à minuit.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MlMap, MapMouseEvent, MapTouchEvent, Point } from 'maplibre-gl';
import { epingleSurCarte, PIN_SVG, rangerEtiquettes } from '../PinLayer';
import { lire as lireCompte } from '../compte/auth';
import type { Dest } from './appel';
import { maPosition } from './Messages';
import { dessinAuto } from './Positions';
import { AppelerQui } from './AppelerQui';
import { useBuddies } from './Buddies';
import { heureCourte } from './positions';
import { appliquer, envoyerMessage, garerVoiture, moiBuddy, synchroniser, vue, type MessageBuddy } from './store';
import { CroixFermer } from '../CroixFermer';

const MOTS = ['Rendez-vous', 'Parking', 'Départ', 'Attention'];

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

/** Le petit panneau du nom (Seb, 5/12, maquette « Partager une épingle ou ma voiture ») : en bas, croix ronde, un seul
 * bouton « Partager » ; « pour Les Écrins » rappelle avec qui. */
function PanneauNom({ titre, pour, placeholder, mots, texte, setTexte, aide, children, onPartager, onClose }: {
  titre: string; pour: string; placeholder: string; mots: string[]; texte: string; setTexte: (t: string) => void; aide: string;
  children?: ReactNode; onPartager: () => void; onClose: () => void;
}) {
  return <div className="ep-panneau" onClick={(ev) => ev.stopPropagation()}>
    <CroixFermer onClick={onClose} />
    <div className="ep-titre"><b>{titre}</b><small>{pour}</small></div>
    <input className="ep-champ" value={texte} maxLength={80} placeholder={placeholder} aria-label="Nom" onChange={(ev) => setTexte(ev.target.value)} />
    <div className="ep-mots">{mots.map((m) => <button key={m} onClick={() => setTexte(m)}>{m}</button>)}</div>
    {children}
    <p className="ep-aide">{aide}</p>
    <button className="primary ep-go" onClick={onPartager}>Partager</button>
  </div>;
}

/** De combien l'épingle se tient au-dessus du doigt pendant qu'on la pose (le doigt ne cache pas l'endroit). */
const AU_DESSUS_PX = 70;

/**
 * Épingle (Seb, 5/12, option A) : d'abord avec qui (la même feuille que la position), puis on pose le doigt sur la
 * carte : l'épingle apparaît au-dessus du doigt et le suit tant qu'on glisse ; doigt levé, elle est piquée et le
 * panneau du nom s'ouvre. Un nouvel appui la repose. À deux doigts, la carte se déplace et zoome comme d'habitude.
 * `traceEnCours` : la case « Aussi sur ma trace en cours » ; `onTrace` y ajoute le point.
 */
export function PoserEpingle({ map, onClose, onToast, traceEnCours, onTrace }: {
  map: MlMap | null; onClose: () => void; onToast: (m: string) => void;
  traceEnCours: boolean; onTrace: (p: { lon: number; lat: number; txt: string }) => void;
}) {
  const [dest, setDest] = useState<{ d: Dest; n: string } | null>(null);
  // La feuille « avec qui » se ferme aussi quand on choisit (juste avant `choix`) : on ne ferme tout que sans choix.
  const choisi = useRef(false);
  const fermerQui = () => queueMicrotask(() => { if (!choisi.current) onClose(); });
  const [point, setPoint] = useState<{ lon: number; lat: number } | null>(null);
  const [glisse, setGlisse] = useState(false);
  const [texte, setTexte] = useState('');
  const [surTrace, setSurTrace] = useState(traceEnCours);
  useEffect(() => {
    if (!map || !dest) return;
    let flotte: maplibregl.Marker | null = null, haut = 0;
    const ou = (p: Point) => map.unproject([p.x, p.y - haut]);
    const debut = (ev: MapMouseEvent | MapTouchEvent, toucher: boolean) => {
      if ('points' in ev && ev.points.length !== 1) { fin(); return; }  // deux doigts : la carte
      ev.preventDefault();
      haut = toucher ? AU_DESSUS_PX : 0;
      const el = document.createElement('div');
      el.className = 'ep-flotte';
      el.innerHTML = PIN_SVG;
      const fil = document.createElement('span');
      fil.style.height = `${haut}px`;
      el.append(fil);
      flotte?.remove();
      flotte = new maplibregl.Marker({ element: el, anchor: 'bottom-left', offset: [-2, 2] }).setLngLat(map.unproject(ev.point)).addTo(map);
      setGlisse(true);
      navigator.vibrate?.(10);
    };
    const bouge = (ev: MapMouseEvent | MapTouchEvent) => { if (flotte) flotte.setLngLat(map.unproject(ev.point)); };
    const fin = (ev?: MapMouseEvent | MapTouchEvent) => {
      if (!flotte) return;
      const p = ev ? ou(ev.point) : null;
      flotte.remove(); flotte = null;
      setGlisse(false);
      if (p) setPoint({ lon: p.lng, lat: p.lat });
    };
    const souris = (ev: MapMouseEvent) => debut(ev, false), doigt = (ev: MapTouchEvent) => debut(ev, true);
    map.on('mousedown', souris); map.on('touchstart', doigt);
    map.on('mousemove', bouge); map.on('touchmove', bouge);
    map.on('mouseup', fin); map.on('touchend', fin);
    return () => {
      flotte?.remove();
      map.off('mousedown', souris); map.off('touchstart', doigt);
      map.off('mousemove', bouge); map.off('touchmove', bouge);
      map.off('mouseup', fin); map.off('touchend', fin);
    };
  }, [map, dest]);
  useEffect(() => {
    if (!map || !point || glisse) return;
    const mk = epingleSurCarte(map, point.lon, point.lat, texte.trim() || 'Épingle');
    rangerEtiquettes(map);
    return () => { mk.remove(); };
  }, [map, point, texte, glisse]);
  const nom = texte.replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!dest) return <AppelerQui titre="Partager l'épingle avec qui ?" verbe="Partager l'épingle avec" memoire="positions-recentes"
    icone={<EpingleOndesIcon size={28} />} choix={(d, n) => { choisi.current = true; setDest({ d, n }); }} onClose={fermerQui} onToast={onToast} />;
  if (!point || glisse) return !glisse ? <div className="ep-bandeau" onClick={(ev) => ev.stopPropagation()}>
    <span>Pose ton doigt où tu veux l'épingle</span><CroixFermer onClick={onClose} /></div> : null;
  return <PanneauNom titre="Épingle" pour={`pour ${dest.n}`} placeholder="Nom (facultatif)" mots={MOTS} texte={texte} setTexte={setTexte}
    aide="Pose ton doigt ailleurs pour la déplacer." onClose={onClose}
    onPartager={() => {
      envoyerMessage(dest.d, { nature: 'epingle', texte: nom || 'Épingle', lon: point.lon, lat: point.lat });
      if (traceEnCours && surTrace) onTrace({ ...point, txt: nom });
      void synchroniser().catch(() => undefined);
      onToast(`Épingle partagée avec ${dest.n}`);
      onClose();
    }}>
    {traceEnCours && <label className="ep-trace"><input type="checkbox" checked={surTrace} onChange={(ev) => setSurTrace(ev.target.checked)} />
      <span><b>Aussi sur ma trace en cours</b><small>elle devient un point de la trace</small></span></label>}
  </PanneauNom>;
}

const MOTS_VOITURE = ['Parking du haut', 'Clés sous la roue', 'Au départ'];

/**
 * Ma voiture (Seb, 5/12, option C) : d'abord avec qui, puis elle est déjà garée à ma position, avec le panneau ; si
 * ce n'est pas là, on la glisse du doigt. Seuls ceux choisis la voient, jusqu'à minuit.
 */
export function GarerVoiture({ map, onClose, onToast }: { map: MlMap | null; onClose: () => void; onToast: (m: string) => void }) {
  const [dest, setDest] = useState<{ d: Dest; n: string } | null>(null);
  // La feuille « avec qui » se ferme aussi quand on choisit (juste avant `choix`) : on ne ferme tout que sans choix.
  const choisi = useRef(false);
  const fermerQui = () => queueMicrotask(() => { if (!choisi.current) onClose(); });
  const [point, setPoint] = useState<{ lon: number; lat: number } | null>(null);
  const [texte, setTexte] = useState('');
  useEffect(() => {
    if (!dest) return;
    maPosition().then(({ lon, lat }) => {
      setPoint({ lon, lat });
      map?.easeTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 15), duration: 500 });
    }).catch(() => { onToast('Position introuvable : autorise la localisation et réessaie'); onClose(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dest]);
  const pose = point != null;
  useEffect(() => {
    if (!map || !point) return;
    const p = lireCompte().profil;
    const el = document.createElement('div');
    el.className = 'bd-voiture-carte ep-auto';
    const { auto } = dessinAuto({ forme: p?.voiture_forme, couleur: p?.voiture_couleur }, null);
    const pointe = document.createElement('span');
    pointe.className = 'bd-pointe';
    el.append(auto, pointe);
    const mk = new maplibregl.Marker({ element: el, anchor: 'bottom', draggable: true }).setLngLat([point.lon, point.lat]).addTo(map);
    mk.on('dragend', () => { const l = mk.getLngLat(); setPoint({ lon: l.lng, lat: l.lat }); });
    return () => { mk.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, pose]);
  if (!dest) return <AppelerQui titre="Partager ma voiture avec qui ?" verbe="Partager ma voiture avec" memoire="positions-recentes"
    icone={<VoitureOndesIcon size={28} />} choix={(d, n) => { choisi.current = true; setDest({ d, n }); }} onClose={fermerQui} onToast={onToast} />;
  if (!point) return null;
  return <PanneauNom titre="Ma voiture garée ici" pour={`pour ${dest.n} · jusqu'à minuit`} placeholder="Un mot (facultatif)" mots={MOTS_VOITURE}
    texte={texte} setTexte={setTexte} aide="Glisse la voiture si elle n'est pas au bon endroit." onClose={onClose}
    onPartager={() => {
      garerVoiture(point, undefined, dest.d, texte.replace(/\s+/g, ' ').trim().slice(0, 80));
      void synchroniser().catch(() => undefined);
      onToast(`Ta voiture est garée ici. ${dest.n} la voit jusqu'à minuit.`);
      onClose();
    }} />;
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
