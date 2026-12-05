import { useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MlMap } from 'maplibre-gl';
import { BulletinPdf } from './BulletinPdf';
import { noterEcran, useEcranRecu } from './buddies/ecranMontre';
import { DessinNeige } from './BulletinsAvalanche';
import { MeteoIcon, ouvrirDansAppli } from './LiensCourse';
import { chargerDessinBera, chargerZoneBera, type MassifDuJour } from './weather/bera';
import { jourIso, massifBera, MASSIFS_BERA, meteoblueUrl, meteoFranceUrl, nomRegionBera, regionBera, weekEndSuivant } from './weather/liensCourse';
import { DAYS, windColor } from './weather/openMeteo';
import { CroixFermer } from './CroixFermer';
import {
  aLHeure, ALTI_MASSIF, casesMoment, directionBulletin, echeanceBulletin, familleBulletin, JOURS_TENDANCE, libelleBulletin, libelleMeteoFrance, chargerPrevisions, familleTemps, garderChoix, lireChoix, massifsDeSkitour, MOTS_RISQUE, neigeA, nomMassif,
  rose, type ChoixConditions, type Prevision, type Temps,
} from './weather/conditions';

/** Le bouton de l'écran ski qui ouvre « Conditions » : montagne et soleil au trait. */
export const ConditionsIcone = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round"><path d="M2 20l7-12 4 6 3-4 6 10z" /><path d="M15 5.5l1.2 1.2M18 3v1.8M21 5.5l-1.2 1.2" /></svg>
);

/** Icône du temps au trait, en couleur (Seb, 2/12 : style B) : soleil jaune, nuage gris, pluie et neige bleues. */
export function TempsIcone({ t, size = 48 }: { t: Temps; size?: number }) {
  const sol = '#e8a317', nu = '#6b7f8e', eau = '#2f7fd0', flocon = '#5aa7e0';
  const soleil = (cx: number, cy: number, r: number) => (<g stroke={sol}><circle cx={cx} cy={cy} r={r} />
    {[[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]].map(([c, s], i) =>
      <path key={i} d={`M${cx + (r + 1.5) * c} ${cy + (r + 1.5) * s}L${cx + (r + 3) * c} ${cy + (r + 3) * s}`} />)}</g>);
  const nuage = (dy: number) => <path stroke={nu} fill="#fff" d={`M7 ${16 + dy}h10a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.5 1A3 3 0 0 0 7 ${16 + dy}z`} />;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      {t === 'soleil' && soleil(12, 12, 4)}
      {t === 'eclaircies' && <>{soleil(8.5, 8, 2.6)}{nuage(3)}</>}
      {t === 'couvert' && <>{nuage(1)}<path stroke={nu} d="M5 20h12" /></>}
      {t === 'brouillard' && <g stroke={nu}><path d="M4 9h16M3 13h18M5 17h14" /></g>}
      {t === 'pluie' && <>{nuage(-2)}<g stroke={eau}><path d="M9 17l-1 3M13 17l-1 3M17 17l-1 3" /></g></>}
      {t === 'neige' && <>{nuage(-2)}<g stroke={flocon}><path d="M8.5 17v3M7 18.5h3M12.5 17v3M11 18.5h3M16.5 17v3M15 18.5h3" /></g></>}
      {t === 'orage' && <>{nuage(-2)}<path stroke={sol} d="M13 15l-2.5 4h3l-2 4" /></>}
    </svg>
  );
}

const H = 3_600_000;
const minuit = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const heureSuivante = () => { const d = new Date(); d.setMinutes(0, 0, 0); return d.getTime() + H; };
/** Moment par défaut : le samedi qui vient à 9 h s'il est dans les prévisions, sinon demain 9 h (ou l'heure qui vient). */
function momentParDefaut() {
  const [y, m, j] = weekEndSuivant().split('-').map(Number);
  const sam = new Date(y, m - 1, j, 9).getTime();
  const t = sam - minuit(Date.now()) < JOURS_TENDANCE * 24 * H ? sam : minuit(Date.now()) + 24 * H + 9 * H;
  return Math.max(t, heureSuivante());
}
const court = (t: number) => `${new Date(t).toLocaleDateString('fr-FR', { weekday: 'long' })} ${new Date(t).getHours()} h`;
const m = (v: number) => v.toLocaleString('fr-FR');
const dateBulletin = (s?: string) => { const d = s ? new Date(s) : null; return d && !isNaN(d.getTime()) ? `${d.getDate()}/${d.getMonth() + 1}` : ''; };
const PENTES: Record<string, string> = { N: 'N', NE: 'NE', E: 'E', SE: 'SE', S: 'S', SW: 'SO', W: 'O', NW: 'NO' };

type Lieu = { cle: string; nom: string; lat: number; lon: number; massif: { n: number; nom: string } | null; point: boolean; ouvert: boolean };

/**
 * Écran « Conditions » (Seb, 2/12), ouvert par le petit bouton à droite des onglets du ski. On choisit les massifs
 * (ceux de Skitour, ou un autre choix) et des points nommés posés sur la carte, puis le jour et l'heure (± 1).
 * Pour chaque lieu : risque et enneigement du dernier bulletin avalanche, prévisions Météo-France à l'heure choisie, liens.
 */
export function Conditions({ map, onClose, onSkitour, onStations }: {
  map: MlMap; onClose: () => void; onSkitour: () => void; onStations: (lat: number, lon: number) => void;
}) {
  const [choix, setChoixState] = useState<ChoixConditions>(lireChoix);
  const setChoix = (c: ChoixConditions) => { setChoixState(c); garderChoix(c); };
  const [t, setT] = useState(momentParDefaut);
  const [ajout, setAjout] = useState(false);
  const [listeMassifs, setListeMassifs] = useState(false);
  const [bulletins, setBulletins] = useState<Record<number, MassifDuJour>>({});
  const [prev, setPrev] = useState<Record<string, Prevision>>({});
  const [msg, setMsg] = useState('');
  const [pdf, setPdf] = useState<{ n: number; nom: string } | null>(null);

  const mesSkitour = useMemo(() => { try { return JSON.parse(localStorage.getItem('skitourMassifs') ?? '[]') as string[]; } catch { return []; } }, []);
  // 🗺 Montrer ma carte (Seb, 2/12) : mes massifs, mes points et le moment partent chez ceux qui suivent ; je suis :
  // je vois les siens, sans les garder (mon choix revient quand je ne suis plus).
  const recu = useEcranRecu()?.cond;
  useEffect(() => { noterEcran({ cond: { choix, t, skitour: mesSkitour } }); }, [choix, t, mesSkitour]);
  useEffect(() => () => noterEcran({ cond: null }), []);
  const choixRecu = recu ? JSON.stringify(recu.choix) : '';
  useEffect(() => { setChoixState(recu?.choix ?? lireChoix()); }, [choixRecu]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (recu) setT(recu.t); }, [recu?.t]);
  const skitour = recu?.skitour ?? mesSkitour;
  const centre = useMemo(() => { const c = map.getCenter(); return massifBera(c.lat, c.lng); }, [map]);
  const ids = choix.mode === 'skitour' ? massifsDeSkitour(skitour) : choix.autres;
  const massifs = ids.length || choix.mode === 'autre' ? ids : centre ? [centre.n] : [];
  // Massifs repliés (Seb, 2/12) : décochés en haut ou refermés sur leur carte.
  const replies = choix.replies ?? [];
  const plier = (n: number) => setChoix({ ...choix, replies: replies.includes(n) ? replies.filter((x) => x !== n) : [...replies, n] });
  const plierPoint = (i: number) => setChoix({ ...choix, points: choix.points.map((x, k) => (k === i ? { ...x, on: !x.on } : x)) });
  const lieux: Lieu[] = [
    ...choix.points.map((p) => ({ cle: `p${p.lat},${p.lon}`, nom: p.nom, lat: p.lat, lon: p.lon, massif: massifBera(p.lat, p.lon), point: true, ouvert: p.on })),
    ...massifs.map((n) => { const x = MASSIFS_BERA.find((b) => b.n === n)!; return { cle: `m${n}`, nom: x.nom, lat: x.lat, lon: x.lon, massif: x, point: false, ouvert: !replies.includes(n) }; }),
  ];
  const cleLieux = lieux.map((l) => l.cle).join('|');

  // Bulletins (risque, enneigement) des massifs et des massifs des points ; prévisions des lieux (cache 1 h dans l'écran).
  useEffect(() => {
    let live = true;
    const aLire = [...new Set(lieux.map((l) => l.massif?.n).filter((n): n is number => n != null))].filter((n) => !bulletins[n]);
    if (aLire.length) chargerZoneBera(aLire).then((l) => { if (live) setBulletins((b) => ({ ...b, ...Object.fromEntries(l.map((x) => [x.id, x])) })); })
      .catch((e) => { if (live) setMsg(`Bulletins indisponibles : ${e instanceof TypeError ? 'pas de réseau' : (e as Error).message}.`); });
    const pts = lieux.filter((l) => l.point && !prev[l.cle]), ms = lieux.filter((l) => !l.point && !prev[l.cle]);
    Promise.all([chargerPrevisions(pts), chargerPrevisions(ms, ALTI_MASSIF)])
      .then(([a, b]) => { if (live) setPrev((p) => ({ ...p, ...Object.fromEntries([...pts.map((l, i) => [l.cle, a[i]]), ...ms.map((l, i) => [l.cle, b[i]])]) })); })
      .catch((e) => { if (live) setMsg(`Prévisions indisponibles : ${e instanceof TypeError ? 'pas de réseau' : (e as Error).message}.`); });
    return () => { live = false; };
  }, [cleLieux]); // eslint-disable-line react-hooks/exhaustive-deps

  if (ajout) return <AjoutPoint onAnnuler={() => setAjout(false)} onAjouter={(nom) => {
    const c = map.getCenter();
    setChoix({ ...choix, points: [...choix.points, { nom, lat: +c.lat.toFixed(5), lon: +c.lng.toFixed(5), on: true }] });
    setAjout(false);
  }} />;

  const debut = minuit(Date.now()), fin = debut + JOURS_TENDANCE * 24 * H;
  const bouger = (d: number) => setT((x) => Math.min(fin - H, Math.max(debut, x + d)));
  const basculer = (n: number) => setChoix({ ...choix, autres: choix.autres.includes(n) ? choix.autres.filter((x) => x !== n) : [...choix.autres, n] });
  return (
    <div className="bera-liste cond">
      <div className="travel-head"><b className="ski-head-title"><ConditionsIcone /> Conditions</b>
        <button className="close" onClick={onClose} aria-label="Fermer">✕</button></div>
      <Selecteur t={t} setT={setT} bouger={bouger} />
      <div className="cond-bloc">
        <small>Massifs</small>
        <div className="cond-puces">
          <button className={choix.mode === 'skitour' ? 'on' : ''} onClick={() => setChoix({ ...choix, mode: 'skitour' })}>Mes massifs Skitour</button>
          <button className={choix.mode === 'autre' ? 'on' : ''} onClick={() => setChoix({ ...choix, mode: 'autre' })}>Autre choix</button>
        </div>
        <div className="cond-puces">
          {massifs.map((n) => <button key={n} className={replies.includes(n) ? '' : 'on'} onClick={() => plier(n)} aria-pressed={!replies.includes(n)}
            aria-label={`${nomMassif(n)} : ${replies.includes(n) ? 'déplier' : 'replier'}`}>{nomMassif(n)}</button>)}
          {choix.mode === 'autre' && <button className="ajout" onClick={() => setListeMassifs(true)} aria-label="Ajouter des massifs">+</button>}
        </div>
        {choix.mode === 'skitour' && !ids.length && <p className="hint">{skitour.length ? 'Tes massifs Skitour n\'ont pas de bulletin avalanche.' : 'Aucun massif choisi dans Skitour.'}
          {centre ? ` Massif au centre de la carte : ${centre.nom}.` : ''}</p>}
        <small>Mes points</small>
        <div className="cond-puces">
          {choix.points.map((p, i) => (
            <span key={i} className={`cond-point${p.on ? ' on' : ''}`}>
              <button onClick={() => plierPoint(i)} aria-pressed={p.on}><Epingle />{p.nom}</button>
              <button className="suppr" aria-label={`Supprimer ${p.nom}`} onClick={() => setChoix({ ...choix, points: choix.points.filter((_, k) => k !== i) })}>✕</button>
            </span>))}
          <button className="ajout" onClick={() => setAjout(true)}><Epingle />Ajouter sur la carte</button>
        </div>
      </div>
      {msg && <p className="hint">{msg}</p>}
      {!lieux.length && <p className="hint">Choisis un massif ou un point.</p>}
      {lieux.map((l) => <Carte key={l.cle} l={l} t={t} b={l.massif ? bulletins[l.massif.n] : undefined} p={prev[l.cle]}
        onPlier={() => (l.point ? plierPoint(choix.points.findIndex((x) => `p${x.lat},${x.lon}` === l.cle)) : plier(l.massif!.n))} onPdf={setPdf} onSkitour={onSkitour} onStations={onStations} />)}
      {listeMassifs && <ChoixMassifs choisis={choix.autres} basculer={basculer} onClose={() => setListeMassifs(false)} />}
      {pdf && <BulletinPdf massif={pdf} onClose={() => setPdf(null)} />}
    </div>
  );
}

const Epingle = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11z" /><circle cx="12" cy="10" r="2" /></svg>
);

function Carte({ l, t, b, p, onPlier, onPdf, onSkitour, onStations }: {
  l: Lieu; t: number; b?: MassifDuJour; p?: Prevision; onPlier: () => void; onPdf: (m: { n: number; nom: string }) => void; onSkitour: () => void; onStations: (lat: number, lon: number) => void;
}) {
  const alti = l.point ? p?.alti ?? null : ALTI_MASSIF;
  const h = p ? aLHeure(p, t) : null;
  // Aujourd'hui et demain, un massif prend la météo du bulletin (prévisionnistes, tout le massif) ; sinon le modèle.
  const eb = !l.point ? echeanceBulletin(b?.meteo_prevue, t) : null;
  const mb = b?.meteo_prevue;
  const demain = b?.maxi_j2 && b.date_j2 && jourIso(new Date(b.date_j2)) === jourIso(new Date(t));
  const r = demain ? b!.maxi_j2 : b?.maxi;
  const e = b?.enneigement;
  const neigePoint = l.point && alti != null && e ? neigeA(alti, e.niveaux) : null;
  const niveaux = (e?.niveaux ?? []).filter((x) => x.alti != null && (x.n != null || x.s != null));
  // Hauteurs nord et sud au plus haut niveau donné par le bulletin.
  const haut = [...niveaux].sort((x, y) => y.alti! - x.alti!)[0];
  return (
    <div className={`cond-carte${l.ouvert ? '' : ' replie'}`}>
      <button className="cond-titre" onClick={onPlier} aria-expanded={l.ouvert}>
        <span className="chev">{l.ouvert ? '▾' : '▸'}</span>{l.point && <Epingle />}<b className="cond-nom">{l.nom}</b>
        {l.ouvert ? l.point && <small>{alti != null ? `${m(Math.round(alti))} m` : ''}{l.massif ? ` · ${l.massif.nom}` : ''}</small>
          : <>{b && !b.erreur && <span className={`bera-r r${r ?? 0}`}>{r ?? '·'}</span>}{eb ? <><TempsIcone t={familleBulletin(eb.temps!)} size={32} />{eb.ff1 != null && <Vent v={eb.ff1} dir={degres(eb.dd1)} court />}</>
            : <>{h && <span className={h.tendance ? 'cond-tendance' : ''}><TempsIcone t={familleTemps(h.code)} size={32} /></span>}{h?.vent != null && <Vent v={h.vent} dir={h.dir} court />}</>}</>}
      
        <span className="cond-ns-bloc">{/* Limite de la neige nord et sud du bulletin, toujours visible (Seb, 2/12). */}
          {e && (e.nord != null || e.sud != null) && <small className="cond-ns">Neige dès N {e.nord != null ? `${m(e.nord)} m` : '?'} · S {e.sud != null ? `${m(e.sud)} m` : '?'}</small>}
          {haut && <small className="cond-ns">À {m(haut.alti!)} m : N {haut.n ?? '?'} cm · S {haut.s ?? '?'} cm</small>}</span>
      </button>
      {l.ouvert && <>
      {l.massif ? <>
        <p className="cond-part">{b?.erreur ? 'Bulletin indisponible' : b ? `Bulletin du ${dateBulletin(b.date)}${demain ? ', risque prévu pour ce jour' : ''}` : 'Bulletin…'}</p>
        {b && !b.erreur && <div className="cond-risque">
          <span className={`bera-r r${r ?? 0}`}>{r ?? '·'}</span>
          <div>
            {!demain && b.r1 && b.r2 && b.altitude && b.r1 !== b.r2
              ? `${MOTS_RISQUE[b.r1]} sous ${m(b.altitude)} m, ${MOTS_RISQUE[b.r2].replace('Risque ', '')} au-dessus`
              : r ? MOTS_RISQUE[r] : 'Risque inconnu'}
            {!demain && b.pentes?.length ? <><br />Pentes {b.pentes.map((x) => PENTES[x] ?? x).join(', ')}</> : null}
            {l.point ? (neigePoint != null && <><br />Neige : environ {neigePoint} cm à cette altitude</>)
              : niveaux.length > 0 && <><br />Neige : {niveaux.map((x) => `${(x.n != null && x.s != null ? Math.round((x.n + x.s) / 2) : x.n ?? x.s)} cm à ${m(x.alti!)} m`).join(', ')}</>}
          </div>
        </div>}
      </> : <p className="cond-part">Pas de bulletin avalanche Météo-France ici</p>}
      {l.massif && b && !b.erreur && <EnneigementImage massif={l.massif} b={b} onPdf={onPdf} />}
      {b?.neige_fraiche && b.neige_fraiche.length > 0 && <NeigeFraiche jours={b.neige_fraiche} />}
      <p className="cond-part">{h?.tendance && !eb ? 'Tendance' : 'Prévu'} {court(t)}{!eb && alti != null ? `, à ${m(Math.round(alti))} m` : ''}
        {/* D'où vient la météo (Seb, 2/12) : bulletin des prévisionnistes, modèle Météo-France ou modèle européen. */}
        <span className={`cond-source${eb ? ' bulletin' : h?.tendance ? ' europe' : ''}`}>{eb ? 'Bulletin Météo-France' : h?.tendance ? 'Modèle européen' : 'Modèle Météo-France'}</span></p>
      {eb ? <>
        <button className="cond-temps" onClick={() => ouvrirDansAppli(meteoblueUrl(l.lat, l.lon, alti, jourIso(new Date(t))))} aria-label="Ouvrir Meteoblue">
          <TempsIcone t={familleBulletin(eb.temps!)} /><span>{libelleBulletin(eb.temps!)}</span></button>
        <div className="cond-grille">
          {eb.ff1 != null && <span>Vent {mb?.alt_vent1 ? `${m(mb.alt_vent1)} m` : 'bas'} : <Vent v={eb.ff1} dir={degres(eb.dd1)} lettres={directionBulletin(eb.dd1)} /></span>}
          {eb.ff2 != null && <span>Vent {mb?.alt_vent2 ? `${m(mb.alt_vent2)} m` : 'haut'} : <Vent v={eb.ff2} dir={degres(eb.dd2)} lettres={directionBulletin(eb.dd2)} /></span>}
          {eb.iso0 != null && <span>0° vers {m(eb.iso0)} m</span>}
          {eb.pluie_neige != null && <span>Pluie-neige vers {m(eb.pluie_neige)} m</span>}
          {eb.mer_nuages != null && eb.mer_nuages > 0 && <span>Mer de nuages vers {m(eb.mer_nuages)} m</span>}
          {h?.temp != null && <span>{Math.round(h.temp)}° à {m(ALTI_MASSIF)} m (modèle)</span>}
        </div>
        <p className="cond-ou">Prévision des prévisionnistes pour tout le massif, échéance de {new Date(eb.date).getHours()} h.</p>
      </> : h ? <>
        <button className={`cond-temps${h.tendance ? ' cond-tendance' : ''}`} onClick={() => ouvrirDansAppli(meteoblueUrl(l.lat, l.lon, alti, jourIso(new Date(t))))} aria-label="Ouvrir Meteoblue">
          <TempsIcone t={familleTemps(h.code)} /><span>{libelleMeteoFrance(h.code)}</span>{h.vent != null && <Vent v={h.vent} dir={h.dir} />}</button>
        <div className="cond-grille">
          {h.temp != null && <span>{Math.round(h.temp)}°</span>}
          {h.iso0 != null && <span>0° vers {m(Math.round(h.iso0 / 100) * 100)} m</span>}
          <span>{h.neige24 ? `Neige sur 24 h : ${Math.round(h.neige24)} cm` : 'Pas de neige sur 24 h'}</span>
        </div>
        <p className="cond-ou">{l.point ? `Prise à ce point${alti != null ? `, à ${m(Math.round(alti))} m` : ''}.` : `Prise au centre du massif, ramenée à ${m(ALTI_MASSIF)} m.`}</p>
      </> : <p className="hint">{p ? `Prévisions disponibles ${JOURS_TENDANCE} jours à l'avance.` : 'Prévisions…'}</p>}
      <div className="cond-liens">
        {l.massif && <button onClick={() => onPdf(l.massif!)}>Bulletin (PDF)</button>}
        <button onClick={() => ouvrirDansAppli(meteoblueUrl(l.lat, l.lon, alti, jourIso(new Date(t))))}><MeteoIcon /> Meteoblue</button>
        <button onClick={() => void meteoFranceUrl(l.lat, l.lon).then(ouvrirDansAppli)}>Météo-France</button>
        <button onClick={onSkitour}>Sorties Skitour</button>
        <button onClick={() => onStations(l.lat, l.lon)}>Stations</button>
      </div>
      </>}
    </div>
  );
}

/**
 * Dessin officiel d'enneigement du bulletin (hauteurs de neige nord et sud selon l'altitude, Seb 2/12) ; sinon le
 * nôtre, fait depuis les chiffres du bulletin. Toucher ouvre le bulletin complet.
 */
function EnneigementImage({ massif, b, onPdf }: { massif: { n: number; nom: string }; b: MassifDuJour; onPdf: (m: { n: number; nom: string }) => void }) {
  const [url, setUrl] = useState<string | false | null>(null);
  useEffect(() => {
    let live = true, u = '';
    chargerDessinBera(massif.n).then((x) => { if (live) { u = x; setUrl(x); } else URL.revokeObjectURL(x); }).catch(() => { if (live) setUrl(false); });
    return () => { live = false; if (u) URL.revokeObjectURL(u); };
  }, [massif.n]);
  if (url === false && !b.enneigement) return null;
  return (
    <button className="cond-neige" onClick={() => onPdf(massif)} aria-label={`Enneigement ${massif.nom}, ouvrir le bulletin`}>
      {url ? <img src={url} alt={`Enneigement nord et sud, ${massif.nom}`} /> : url === false ? <DessinNeige e={b.enneigement!} /> : <span className="bera-vide">…</span>}
    </button>
  );
}

/** Neige fraîche des derniers jours d'après le bulletin (mini–maxi du massif, en cm) : une barre par jour. */
function NeigeFraiche({ jours }: { jours: { date: string; mini: number | null; maxi: number | null }[] }) {
  const l = jours.slice(-6);
  const haut = Math.max(10, ...l.map((j) => j.maxi ?? 0));
  const total = l.reduce((s, j) => s + (j.maxi ?? 0), 0);
  return (
    <div className="cond-fraiche">
      <p className="cond-part">Neige fraîche, {l.length} derniers jours{total ? ` · jusqu'à ${total} cm` : ''}</p>
      <div className="cond-barres">
        {l.map((j) => {
          const d = new Date(j.date);
          return (
            <div key={j.date} className="cond-barre">
              <small>{j.maxi ? (j.mini != null && j.mini !== j.maxi ? `${j.mini}-${j.maxi} cm` : `${j.maxi} cm`) : '0 cm'}</small>
              <span style={{ height: `${Math.round(((j.maxi ?? 0) / haut) * 64)}px` }} />
              <small>{isNaN(d.getTime()) ? '' : d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')}</small>
            </div>);
        })}
      </div>
    </div>
  );
}

/** Vent à côté du temps (Seb, 2/12) : flèche vers où va le vent, couleur selon la force, vitesse et provenance. */
function Vent({ v, dir, court: c, lettres }: { v: number; dir: number | null; court?: boolean; lettres?: string }) {
  const col = windColor(v);
  return (
    <span className="cond-vent" style={{ color: col }} aria-label={`Vent ${Math.round(v)} km/h${dir != null ? ` de ${rose(dir)}` : ''}`}>
      {dir != null && <svg viewBox="0 0 24 24" width={c ? 22 : 26} height={c ? 22 : 26} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2"
        strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${dir + 180}deg)` }}><path d="M12 4v16M6 10l6-6 6 6" /></svg>}
      <b>{Math.round(v)}</b>{c ? <small> km/h</small> : ' km/h'}{!c && (lettres ? ` ${lettres}` : dir != null ? ` ${rose(dir)}` : '')}
    </span>
  );
}

/** Ajouter un point : la carte réapparaît avec une mire au centre ; on la place, on donne un nom, « Ajouter ici ». */
function AjoutPoint({ onAnnuler, onAjouter }: { onAnnuler: () => void; onAjouter: (nom: string) => void }) {
  const [nom, setNom] = useState('');
  // Les écrans ski en texte (plein écran) s'effacent le temps de placer le point, pour voir la carte.
  useEffect(() => { document.body.classList.add('cond-ajout-on'); return () => document.body.classList.remove('cond-ajout-on'); }, []);
  return (<>
    <div className="cond-mire" aria-hidden="true" />
    <div className="cond-ajout">
      <p>Place le point au centre de la carte, puis donne-lui un nom.</p>
      <input value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Nom du point (ex. Col du Lautaret)" />
      <div className="cond-ajout-btns"><CroixFermer onClick={onAnnuler} />
        <button className="primary" disabled={!nom.trim()} onClick={() => onAjouter(nom.trim())}>Ajouter ici</button></div>
    </div>
  </>);
}

/** Tous les massifs du bulletin, par grande zone, à cocher. */
function ChoixMassifs({ choisis, basculer, onClose }: { choisis: number[]; basculer: (n: number) => void; onClose: () => void }) {
  const zones = ['alpes-du-nord', 'alpes-du-sud', 'pyrenees', 'corse'].map((z) => MASSIFS_BERA.filter((x) => regionBera(x) === z));
  return (
    <div className="bera-liste cond-liste">
      <div className="travel-head"><b className="ski-head-title">Massifs</b><button className="primary" onClick={onClose}>OK</button></div>
      {zones.map((ms) => (
        <div key={ms[0].n} className="bera-zone cond-zone"><b>{nomRegionBera(ms[0])}</b>
          {ms.map((x) => <label key={x.n} className="check"><input type="checkbox" checked={choisis.includes(x.n)} onChange={() => basculer(x.n)} /> {x.nom}</label>)}
        </div>))}
    </div>
  );
}

/** Direction en lettres du bulletin → degrés (d'où vient le vent) ; null si variable. */
const DEG: Record<string, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SO: 225, SW: 225, O: 270, W: 270, NO: 315, NW: 315 };
const degres = (d: string | null) => (d ? DEG[d.toUpperCase()] ?? null : null);

/**
 * Sélecteur du moment, toujours visible en haut (Seb, 2/12) : flèches du jour et de l'heure, puis une ligne qui défile
 * au doigt : aujourd'hui et demain heure par heure, ensuite 4 quarts par jour ; au-delà de Météo-France, en pointillé.
 */
function Selecteur({ t, setT, bouger }: { t: number; setT: (t: number) => void; bouger: (d: number) => void }) {
  const cases = useMemo(() => casesMoment(Date.now(), JOURS_TENDANCE), []);
  const ligne = useRef<HTMLDivElement>(null);
  const finMf = minuit(Date.now()) + DAYS * 24 * H;
  // Case choisie : l'heure exacte, ou le quart de journée qui contient le moment.
  const choisie = cases.reduce((best, c) => (Math.abs(c.t - t) < Math.abs(best.t - t) ? c : best), cases[0]);
  useEffect(() => { ligne.current?.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [choisie?.t]);
  const jours: { j: number; cs: typeof cases }[] = [];
  for (const c of cases) { const d = jours[jours.length - 1]; if (d?.j === c.jour) d.cs.push(c); else jours.push({ j: c.jour, cs: [c] }); }
  const nomJour = (j: number, t0: number) => (j === 0 ? 'Aujourd\'hui' : j === 1 ? `Demain ${new Date(t0).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })}`
    : (s => s[0].toUpperCase() + s.slice(1))(new Date(t0).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })));
  const jourT = Math.round((minuit(t) - minuit(Date.now())) / (24 * H));
  return (
    <div className="cond-sel">
      <div className="cond-pas">
        <button onClick={() => bouger(-24 * H)} aria-label="Jour d'avant">‹</button>
        <b>{jourT === 0 ? 'Aujourd\'hui' : jourT === 1 ? 'Demain' : new Date(t).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })}</b>
        <button onClick={() => bouger(24 * H)} aria-label="Jour d'après">›</button>
        <button onClick={() => bouger(-H)} aria-label="Heure d'avant">‹</button><b>{new Date(t).getHours()} h</b><button onClick={() => bouger(H)} aria-label="Heure d'après">›</button>
      </div>
      <div className="cond-ligne" ref={ligne}>
        {jours.map(({ j, cs }) => (
          <div key={j} className="cond-jour">
            <small className={cs[0].t >= finMf ? 'tend' : ''}>{nomJour(j, cs[0].t)}{cs[0].t >= finMf ? ' · tendance' : ''}</small>
            <div>{cs.map((c) => (
              <button key={c.t} className={`${c === choisie ? 'on' : ''}${c.t >= finMf ? ' tend' : ''}`} onClick={() => setT(c.t)}
                aria-label={`${nomJour(j, c.t)} ${c.heure || c.libelle}`}>{c.libelle}{c.heure && <i>{c.heure}</i>}</button>))}</div>
          </div>))}
      </div>
    </div>
  );
}
