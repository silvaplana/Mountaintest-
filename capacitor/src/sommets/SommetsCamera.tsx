// Vue « Sommets » (Seb, 5/12, maquettes/sommets-camera, spec/sommets-camera.md) : la caméra en plein écran et le
// nom, l'altitude et la distance des sommets visibles ; les sommets cachés par le relief en pointillés ; recalage
// d'un doigt quand la boussole se trompe ; un 8 à dessiner quand elle est perdue.
import { useEffect, useRef, useState } from 'react';
import type { GpsFix } from '../gps/types';
import { cameraAim, capMot, distAz, elevation, layout, lineOfSight, orientationMatrix, project, smooth, type Peak, type Viewer } from './horizon';
import { avecAltitude, monAltitude, reliefAutour, sampler, sommetsAutour } from './sources';
import { cellMeters } from '../shade/dem';
import { noter } from '../buddies/journal';

/** Champ de la caméra arrière sur le grand côté de l'image (objectif « 26 mm » de la plupart des téléphones). */
const CHAMP_LONG_DEG = 67;
/** Hauteur des yeux au-dessus du sol. */
const YEUX_M = 1.7;
/** Hauteur des rangées d'étiquettes, et haut de l'écran gardé pour le cap. */
const ROW_H = 64, HAUT_LIBRE = 120;
/** Recalage gardé tant que l'appli est ouverte : la boussole se trompe souvent du même écart. */
let recalageGarde = { az: 0, el: 0 };

interface Sommet extends Peak { d: number; az: number; el: number; cache: boolean; derriere?: string }

type Etat = { etape: 'position' } | { etape: 'relief'; fait: number; total: number } | { etape: 'pret' } | { etape: 'erreur'; texte: string };

const Croix = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
);
const Cible = () => (
  <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
    <circle cx="12" cy="12" r="7" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /><circle cx="12" cy="12" r="1.5" />
  </svg>
);
const Oeil = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 12c3-6 17-6 20 0-3 6-17 6-20 0Z" /><circle cx="12" cy="12" r="3" />
  </svg>
);
const Huit = () => (
  <svg viewBox="0 0 24 24" width="110" height="110" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
    <path d="M12 12c4-6 9-4 7 0s-5 2-7 0-5-4-7 0 3 6 7 0" />
  </svg>
);

const km = (d: number) => (d < 10_000 ? (d / 1000).toFixed(1).replace('.', ',') : String(Math.round(d / 1000))) + ' km';
const metres = (h: number) => `${Math.round(h).toLocaleString('fr-FR')} m`;

export function SommetsCamera({ position, onClose, onShowOnMap }: {
  position: GpsFix | null;
  onClose: () => void;
  onShowOnMap: (lon: number, lat: number) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [etat, setEtat] = useState<Etat>({ etape: 'position' });
  const [sommets, setSommets] = useState<Sommet[]>([]);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [cameraKo, setCameraKo] = useState(false);
  const [voirCaches, setVoirCaches] = useState(false);
  const [fiche, setFiche] = useState<Sommet | null>(null);
  const [recale, setRecale] = useState(recalageGarde);
  /** Recalage en cours : on garde l'ancien pour « Annuler ». */
  const [recalage, setRecalage] = useState<{ avant: typeof recalageGarde } | null>(null);
  const [huit, setHuit] = useState(false);
  const [boussole, setBoussole] = useState<'attente' | 'nord' | 'sans-nord' | 'aucune'>('attente');
  const matrice = useRef<number[][] | null>(null);
  /** iPhone : écart entre la boussole d'Apple et l'angle alpha, qui ne part pas du nord. */
  const ecartIos = useRef<number | null>(null);
  const [, setImage] = useState(0);
  const permission = (window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined)?.requestPermission;
  const [taille, setTaille] = useState({ w: window.innerWidth, h: window.innerHeight });

  // Caméra arrière dans l'écran (pas d'appli à part : les noms se posent par-dessus).
  useEffect(() => {
    let stream: MediaStream | null = null, fini = false;
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false })
      .then((s) => {
        if (fini) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
        if (video.current) { video.current.srcObject = s; void video.current.play().catch(() => {}); }
      })
      .catch(() => setCameraKo(true));
    if (!navigator.mediaDevices) setCameraKo(true);
    return () => { fini = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, []);

  // Boussole : orientation « absolue » (par rapport au nord) sur Android, boussole d'Apple sur iPhone ;
  // sinon orientation relative, qu'on recale d'un doigt.
  useEffect(() => {
    let absolu = false;
    const prendre = (e: DeviceOrientationEvent, nord: boolean) => {
      if (e.alpha == null || e.beta == null || e.gamma == null) return;
      const ios = (e as DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number });
      let m = orientationMatrix(e.alpha, e.beta, e.gamma);
      if (ios.webkitCompassHeading != null) {
        // Téléphone tenu à peu près debout : la boussole d'Apple donne le cap de la caméra.
        if (Math.abs(e.beta - 90) < 35) ecartIos.current = ((ios.webkitCompassHeading - cameraAim(m).heading + 540) % 360) - 180;
        if (ios.webkitCompassAccuracy != null && (ios.webkitCompassAccuracy < 0 || ios.webkitCompassAccuracy > 20)) setHuit(true);
        nord = ecartIos.current != null;
      }
      m = smooth(matrice.current, m, 0.25);
      matrice.current = m;
      setBoussole((b) => (nord ? 'nord' : b === 'nord' ? b : 'sans-nord'));
    };
    const surAbsolu = (e: Event) => { absolu = true; prendre(e as DeviceOrientationEvent, true); };
    const surRelatif = (e: Event) => {
      const o = e as DeviceOrientationEvent;
      if (absolu) return;
      // Chrome donne d'abord l'orientation absolue à part ; on attend un peu avant de se contenter de la relative.
      if (o.absolute || (o as { webkitCompassHeading?: number }).webkitCompassHeading != null) prendre(o, o.absolute);
      else if (performance.now() - debut > 1500) prendre(o, false);
    };
    const debut = performance.now();
    const ecouter = () => {
      window.addEventListener('deviceorientationabsolute', surAbsolu);
      window.addEventListener('deviceorientation', surRelatif);
    };
    // iPhone (et certains Chrome récents) demandent une permission, accordée seulement après un appui :
    // on écoute de toute façon, et le bandeau propose « Autoriser » si rien n'arrive.
    ecouter();
    const D = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
    D?.requestPermission?.().catch(() => {});
    const rien = window.setTimeout(() => setBoussole((b) => (b === 'attente' ? 'aucune' : b)), 4000);
    return () => {
      window.clearTimeout(rien);
      window.removeEventListener('deviceorientationabsolute', surAbsolu);
      window.removeEventListener('deviceorientation', surRelatif);
    };
  }, []);

  useEffect(() => { if (boussole !== 'attente') noter('Sommets : boussole', boussole); }, [boussole]);

  // Sans le nord, on commence par un recalage d'un doigt.
  useEffect(() => { if (boussole === 'sans-nord' && etat.etape === 'pret' && !recalage && recale.az === 0) setRecalage({ avant: recale }); }, [boussole, etat.etape]);

  // Une image par rafraîchissement de l'écran, pour suivre la main.
  useEffect(() => {
    let id = 0;
    const tour = () => { setImage((n) => (n + 1) % 1e6); id = requestAnimationFrame(tour); };
    id = requestAnimationFrame(tour);
    const r = () => setTaille({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', r);
    return () => { cancelAnimationFrame(id); window.removeEventListener('resize', r); };
  }, []);

  // Ma position, les sommets autour et le relief pour savoir lesquels se voient.
  useEffect(() => {
    const ctl = new AbortController();
    (async () => {
      const ici = position && Date.now() - position.time < 120_000 ? position : await new Promise<GpsFix | null>((ok) => {
        if (!navigator.geolocation) { ok(null); return; }
        navigator.geolocation.getCurrentPosition(
          (p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude, alt: p.coords.altitude, accuracy: p.coords.accuracy, speed: null, time: p.timestamp }),
          () => ok(position), { enableHighAccuracy: true, timeout: 20_000, maximumAge: 60_000 });
      });
      if (ctl.signal.aborted) return;
      if (!ici) { setEtat({ etape: 'erreur', texte: 'Je ne trouve pas ta position.' }); return; }
      setEtat({ etape: 'relief', fait: 0, total: 1 });
      const [cands, grille, solFin] = await Promise.all([
        sommetsAutour(ici.lon, ici.lat, ctl.signal),
        reliefAutour(ici.lon, ici.lat, ctl.signal, (fait, total) => setEtat({ etape: 'relief', fait, total })),
        monAltitude(ici.lon, ici.lat, ctl.signal).catch(() => null),
      ]);
      if (ctl.signal.aborted) return;
      const s = sampler(grille);
      const sol = solFin ?? s(ici.lon, ici.lat);
      const v: Viewer = { lon: ici.lon, lat: ici.lat, alt: (sol ?? ici.alt ?? 0) + YEUX_M };
      const pics = avecAltitude(cands, s);
      const pas = cellMeters(grille.spec) / 1.5;
      const calc: Sommet[] = [];
      for (const p of pics) {
        const { d, az } = distAz(v.lon, v.lat, p.lon, p.lat);
        if (d < 150) continue;
        const el = elevation(v.alt, d, p.ele);
        const vu = lineOfSight(s, v, p, pas);
        let derriere: string | undefined;
        if (!vu.visible && vu.obstacle) {
          // Le nom du sommet le plus proche de l'obstacle, s'il y en a un à moins de 2 km.
          let best = 2000;
          for (const q of pics) {
            if (q === p) continue;
            const dd = distAz(q.lon, q.lat, vu.obstacle.lon, vu.obstacle.lat).d;
            if (dd < best) { best = dd; derriere = q.name; }
          }
        }
        calc.push({ ...p, d, az, el, cache: !vu.visible, derriere });
      }
      noter('Sommets : moi', `${ici.lat.toFixed(4)},${ici.lon.toFixed(4)}`, `±${Math.round(ici.accuracy)} m`, `alt ${Math.round(v.alt)} m`,
        `relief z${grille.spec.z} ${grille.missing} tuiles manquantes / ${grille.spec.nx * grille.spec.ny}`);
      noter('Sommets : vus', calc.filter((c) => !c.cache).length, 'cachés', calc.filter((c) => c.cache).length,
        calc.filter((c) => !c.cache).sort((a, b) => a.d - b.d).slice(0, 8).map((c) => `${c.name} ${Math.round(c.az)}° ${(c.d / 1000).toFixed(0)} km`).join(' ; '));
      setViewer(v);
      setSommets(calc);
      setEtat(calc.length ? { etape: 'pret' } : { etape: 'erreur', texte: 'Aucun sommet connu autour de toi. Avec du réseau, ou la zone gardée hors ligne, ils apparaîtront.' });
    })().catch((e) => { if (!ctl.signal.aborted) setEtat({ etape: 'erreur', texte: `Relief indisponible (${String((e as Error).message ?? e)}).` }); });
    return () => ctl.abort();
  }, []);

  // Focale en pixels d'écran : la vidéo remplit l'écran (« cover »), son grand côté couvre CHAMP_LONG_DEG.
  const { w: W, h: H } = taille;
  const vw = video.current?.videoWidth || 3, vh = video.current?.videoHeight || 4;
  const echelle = Math.max(W / vw, H / vh);
  const f = ((Math.max(vw, vh) * echelle) / 2) / Math.tan(((CHAMP_LONG_DEG / 2) * Math.PI) / 180);
  const angle = ((screen.orientation?.angle ?? 0) * Math.PI) / 180;

  const m = matrice.current;
  const corrAz = recale.az + (ecartIos.current ?? 0);
  const aim = m ? cameraAim(m) : null;
  const cap = aim ? (aim.heading + corrAz + 360) % 360 : null;

  // Recalculé à chaque image : la main bouge sans cesse.
  const places = (() => {
    if (!m) return { visibles: [], caches: [], nbCaches: 0 };
    const ecran = (s: Sommet) => {
      const p = project(m, s.az - corrAz, s.el - recale.el, f);
      if (!p) return null;
      const x = p.x * Math.cos(angle) + p.y * Math.sin(angle), y = -p.x * Math.sin(angle) + p.y * Math.cos(angle);
      return { x: W / 2 + x, y: H / 2 + y };
    };
    const vis = sommets.filter((s) => !s.cache)
      // Les plus hauts d'abord, les plus proches à hauteur égale (30 m par km).
      .sort((a, b) => (b.ele - b.d * 0.03) - (a.ele - a.d * 0.03))
      .map((s) => ({ s, p: ecran(s) }))
      .filter((o): o is { s: Sommet; p: { x: number; y: number } } => !!o.p && o.p.x > -40 && o.p.x < W + 40 && o.p.y > -80 && o.p.y < H);
    const largeur = (s: Sommet) => Math.max(s.name.length * 10.5, (metres(s.ele) + ' · ' + km(s.d)).length * 8.6) + 26;
    // Les étiquettes en rangées au-dessus du sommet le plus haut à l'écran, entre lui et le cap ;
    // s'il n'y a pas la place (on regarde un sommet de tout près), en dessous des sommets.
    const ys = vis.map((o) => o.p.y);
    const base = Math.min(...ys) - 66;
    const dessus = base >= HAUT_LIBRE;
    const nRangs = dessus ? Math.min(4, Math.floor((base - HAUT_LIBRE) / ROW_H) + 1) : 3;
    const baseBas = Math.max(...ys) + 24;
    const rangs = layout(vis.map((o) => ({ key: o.s.name + o.s.lon, x: o.p.x, y: o.p.y, w: largeur(o.s) })), nRangs, W);
    const visibles = rangs.map((r) => ({ ...r, s: vis.find((o) => o.s.name + o.s.lon === r.key)!.s,
      dessus, haut: dessus ? base - r.row * ROW_H : baseBas + r.row * ROW_H,
      decal: r.xc - r.x }));
    // Les cachés : pilule en pointillés sous le sommet, en rangées elles aussi.
    const cach = sommets.filter((s) => s.cache).map((s) => ({ s, p: ecran(s) }))
      .filter((o): o is { s: Sommet; p: { x: number; y: number } } => !!o.p && o.p.x > 0 && o.p.x < W && o.p.y > 0 && o.p.y < H);
    const texteCache = (s: Sommet) => `${metres(s.ele)} · ${km(s.d)}${s.derriere ? ` · derrière ${s.derriere}` : ''}`;
    const caches = layout(cach.map((o) => ({ key: o.s.name + o.s.lon, x: o.p.x, y: o.p.y,
      w: Math.max(o.s.name.length * 10.5, texteCache(o.s).length * 8.6) + 26 })), 3, W)
      .map((r) => ({ ...r, s: cach.find((o) => o.s.name + o.s.lon === r.key)!.s, texte: texteCache(cach.find((o) => o.s.name + o.s.lon === r.key)!.s) }));
    return { visibles, caches, nbCaches: cach.length };
  })();

  // Recalage : tous les noms suivent le doigt.
  const doigt = useRef<{ x: number; y: number } | null>(null);
  const bouge = (e: React.PointerEvent) => {
    if (!recalage || !doigt.current) return;
    const dx = e.clientX - doigt.current.x, dy = e.clientY - doigt.current.y;
    doigt.current = { x: e.clientX, y: e.clientY };
    const deg = 180 / Math.PI;
    setRecale((r) => ({ az: r.az - (dx / f) * deg, el: r.el + (dy / f) * deg }));
  };
  const finRecalage = (garder: boolean) => {
    if (!recalage) return;
    if (garder) {
      recalageGarde = recale;
      noter('Sommets : recalé', `cap ${recale.az.toFixed(1)}°`, `hauteur ${recale.el.toFixed(1)}°`, `boussole ${boussole}`);
      // Plus de 20° d'écart : la boussole est sans doute perdue (Seb, maquette 6).
      if (boussole === 'nord' && Math.abs(recale.az - recalage.avant.az) > 20) setHuit(true);
    } else setRecale(recalage.avant);
    setRecalage(null);
  };

  return (
    <div className={`sommets${recalage ? ' recalage' : ''}`}
      onPointerDown={(e) => { if (recalage) doigt.current = { x: e.clientX, y: e.clientY }; }}
      onPointerMove={bouge} onPointerUp={() => { doigt.current = null; }} onPointerCancel={() => { doigt.current = null; }}>
      <video ref={video} className="sommets-video" playsInline muted autoPlay />
      {cameraKo && <div className="sommets-sans-camera">L'appareil photo n'est pas accessible.</div>}

      {etat.etape === 'pret' && m && <>
        {!recalage && voirCaches && places.caches.map((o) => (
          <div key={'c' + o.key} className="sommets-cache" style={{ left: o.x, top: o.y }}>
            <div className="sommets-pointilles" style={{ height: 44 + o.row * ROW_H }} />
            <button className="sommets-pilule" style={{ transform: `translateX(${o.xc - o.x}px)` }} onClick={() => setFiche(o.s)}>{o.s.name}<small>{o.texte}</small></button>
          </div>
        ))}
        {places.visibles.map((o) => (o.dessus
          ? <div key={o.key} className="sommets-etiquette" style={{ left: o.x, top: o.haut }}>
              <button className="sommets-pilule" style={{ transform: `translateX(${o.decal}px)` }} onClick={() => !recalage && setFiche(o.s)}>{o.s.name}<small>{metres(o.s.ele)} · {km(o.s.d)}</small></button>
              <div className="sommets-trait" style={{ height: Math.max(0, o.y - o.haut - 56) }} />
              <div className="sommets-point" />
            </div>
          : <div key={o.key} className="sommets-etiquette" style={{ left: o.x, top: o.y - 6 }}>
              <div className="sommets-point" />
              <div className="sommets-trait" style={{ height: Math.max(0, o.haut - o.y - 6) }} />
              <button className="sommets-pilule" style={{ transform: `translateX(${o.decal}px)` }} onClick={() => !recalage && setFiche(o.s)}>{o.s.name}<small>{metres(o.s.ele)} · {km(o.s.d)}</small></button>
            </div>
        ))}
      </>}

      {!recalage && <button className="sommets-rond sommets-fermer" aria-label="Fermer" onClick={onClose}><Croix /></button>}
      {cap != null && etat.etape === 'pret' && <>
        <svg className="sommets-graduations" width={W} height="20" aria-hidden="true">
          {Array.from({ length: 31 }, (_, i) => {
            const d = Math.round(cap / 5) * 5 + (i - 15) * 5;
            const x = W / 2 + Math.tan(((d - cap) * Math.PI) / 180) * f;
            return <line key={i} x1={x} x2={x} y1="0" y2={d % 15 === 0 ? 16 : 9} />;
          })}
        </svg>
        <div className="sommets-cap">{boussole === 'sans-nord' && recale.az === 0 ? '?' : `${capMot(cap)} ${Math.round(cap)}°`}</div>
      </>}

      {etat.etape === 'position' && <div className="sommets-bandeau">Je cherche ta position…</div>}
      {etat.etape === 'relief' && <div className="sommets-bandeau">Je lis le relief autour de toi…<div className="sommets-barre"><div style={{ width: `${(100 * etat.fait) / etat.total}%` }} /></div></div>}
      {etat.etape === 'erreur' && <div className="sommets-bandeau">{etat.texte}</div>}
      {etat.etape === 'pret' && boussole === 'aucune' && !recalage && <div className="sommets-bandeau">
        {permission ? 'Les noms suivent le téléphone si tu le permets.' : 'Ce téléphone ne donne pas son orientation : les noms ne peuvent pas suivre.'}
        {permission && <div className="sommets-boutons dans"><button className="sommets-btn principal" onClick={() => {
          permission.call(window.DeviceOrientationEvent).then((r) => { if (r === 'granted') setBoussole('attente'); }).catch(() => {});
        }}>Autoriser</button></div>}
      </div>}

      {etat.etape === 'pret' && !recalage && !fiche && <>
        {places.nbCaches > 0 && <button className={`sommets-caches-bouton${voirCaches ? ' on' : ''}`} onClick={() => setVoirCaches(!voirCaches)}>
          <Oeil /> {places.nbCaches} {places.nbCaches > 1 ? 'cachés' : 'caché'}</button>}
        <button className="sommets-rond sommets-cible" aria-label="Recaler les noms d'un doigt" onClick={() => setRecalage({ avant: recale })}><Cible /></button>
      </>}

      {recalage && <>
        <div className="sommets-bandeau bas">Fais glisser un nom sur son vrai sommet.<small>Tous les noms suivent ton doigt.</small></div>
        <div className="sommets-boutons">
          <button className="sommets-btn" onClick={() => finRecalage(false)}>Annuler</button>
          <button className="sommets-btn principal" onClick={() => finRecalage(true)}>C'est bon</button>
        </div>
      </>}

      {huit && !recalage && <div className="sommets-bandeau bas centre">
        <Huit /><b>La boussole est perdue</b>Dessine un grand 8 en l'air avec le téléphone, puis recale d'un doigt si besoin.
        <div className="sommets-boutons dans"><button className="sommets-btn" onClick={() => setHuit(false)}>C'est fait</button></div>
      </div>}

      {fiche && viewer && <div className="sommets-fiche" onClick={(e) => e.stopPropagation()}>
        <div className="sommets-poignee" onClick={() => setFiche(null)} />
        <div className="sommets-fiche-nom">{fiche.name}</div>
        <div className="sommets-fiche-detail">
          {metres(fiche.ele)} · {km(fiche.d)} · {capMot(fiche.az)} ({Math.round(fiche.az)}°)<br />
          {Math.abs(fiche.ele - viewer.alt) < 20 ? 'À ta hauteur' : `${metres(Math.abs(fiche.ele - viewer.alt))} plus ${fiche.ele > viewer.alt ? 'haut' : 'bas'} que toi`}
          {fiche.cache && <><br />Caché {fiche.derriere ? `derrière ${fiche.derriere}` : 'par le relief'}</>}
        </div>
        <div className="sommets-boutons dans">
          <button className="sommets-btn" onClick={() => setFiche(null)}>Annuler</button>
          <button className="sommets-btn principal" onClick={() => onShowOnMap(fiche.lon, fiche.lat)}>Voir sur la carte</button>
        </div>
      </div>}
    </div>
  );
}
