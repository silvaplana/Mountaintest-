import { useState } from 'react';
import { Browser } from '@capacitor/browser';
import { BulletinPdf } from './BulletinPdf';
import { BulletinsAvalanche } from './BulletinsAvalanche';
import { regionEaws } from './weather/eaws';
import { jourIso, meteoFranceUrl, nomRegionBera, joursDici, lireJourSortie, massifBera, meteoblueUrl, weekEndSuivant } from './weather/liensCourse';

/** Nuage et soleil au trait : la météo Meteoblue. */
export const MeteoIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 4.5V3M4.2 6.2 3.2 5.2M14 6l1-1M3 10.5H1.6" /><path d="M5.6 11.6a3.6 3.6 0 0 1 6.6-3" />
    <path d="M7.5 19.5h9.8a3.4 3.4 0 0 0 .3-6.8 4.6 4.6 0 0 0-8.8-.6 3.7 3.7 0 0 0-1.3 7.4z" /></svg>
);
/** Montagne et pente qui glisse au trait : le bulletin avalanche. */
export const AvalancheIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 20 10 6l4 7 2-3 6 10z" /><path d="M10 6l-1.6 4.6M12.2 10l-2.6 3.4M14.6 14.4l-3.4 2.2" /></svg>
);

/** Les pages s'ouvrent par-dessus l'appli (onglet intégré, ✕ pour revenir à la carte), pas dans Chrome (Seb, 1/12). */
export const ouvrirDansAppli = (url: string) => void Browser.open({ url, toolbarColor: '#3e5368' }).catch(() => window.open(url, '_blank'));

const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const court = (jour: string) => {
  const [y, m, d] = jour.split('-').map(Number);
  return `${JOURS[new Date(y, m - 1, d).getDay()]} ${d}/${m}`;
};

/**
 * Sur la fiche d'une course : la météo Meteoblue du lieu (au jour choisi) et le bulletin avalanche Météo-France du
 * massif. Le jour est celui du Buddy Time ouvert sur la carte, sinon le week-end qui vient ; on peut le changer.
 */
export function LiensCourse({ lat, lon, altitude }: { lat: number; lon: number; altitude?: number | null }) {
  const sortie = lireJourSortie();
  const avecSortie = sortie && joursDici(sortie.jour) >= 0 ? sortie : null;
  const [jour, setJour] = useState(avecSortie?.jour ?? weekEndSuivant());
  const [choisir, setChoisir] = useState(false);
  const [bulletin, setBulletin] = useState(false);
  const [zone, setZone] = useState(false);
  const massif = massifBera(lat, lon);
  // Hors de France : le bulletin de la région (Italie, Suisse, Autriche, Espagne, Andorre), dans la page avalanche.
  const ailleurs = massif ? null : regionEaws(lat, lon);
  const go = ouvrirDansAppli;
  const auj = new Date();
  const semaine = Array.from({ length: 7 }, (_, i) => jourIso(new Date(auj.getFullYear(), auj.getMonth(), auj.getDate() + i)));
  return (
    <div className="liens-course">
      <div className="row">
        <button className="liens-jour" onClick={() => setChoisir(!choisir)} aria-expanded={choisir}>
          {court(jour)}{avecSortie && jour === avecSortie.jour ? ` · ${avecSortie.nom}` : ''} ▾</button>
        <button onClick={() => go(meteoblueUrl(lat, lon, altitude, jour))}><MeteoIcon /> Meteoblue</button>
        <button onClick={() => void meteoFranceUrl(lat, lon).then(go)}><MeteoIcon /> Météo-France</button>
        {massif && <button onClick={() => setBulletin(true)}><AvalancheIcon /> Avalanche · {massif.nom}</button>}
        {massif && <button onClick={() => setZone(true)}>{nomRegionBera(massif)}</button>}
        {ailleurs && <button onClick={() => setZone(true)}><AvalancheIcon /> Avalanche · {ailleurs.nom}</button>}
      </div>
      {choisir && <div className="row liens-jours">
        {semaine.map((j) => <button key={j} className={j === jour ? 'on' : ''} onClick={() => { setJour(j); setChoisir(false); }}>{court(j)}</button>)}
      </div>}
      {bulletin && massif && <BulletinPdf massif={massif} onClose={() => setBulletin(false)} />}
      {zone && <BulletinsAvalanche ici={massif} centre={{ lat, lon }} onClose={() => setZone(false)} />}
    </div>
  );
}
