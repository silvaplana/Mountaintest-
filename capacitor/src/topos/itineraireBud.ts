// 🐻 Itinéraires choisis par Bud (Seb, 4/12) : chacun arrive dans la conversation comme un endroit montré par Bud, son
// texte sur trois lignes (nom ; km, D+ et pourquoi ; clé de l'itinéraire). Le toucher montre le départ et pose la trace
// sur la carte (App écoute l'événement « mb-itineraire »).
import type { C2cRoute } from './c2c';
import { vgpxNum } from './visugpx';

export type ItineraireBud = { cle: string; nom: string; km: number; d_plus: number | null; lat: number; lon: number; pourquoi: string };

const CLE = /^(c2c|visugpx|geotrek|osm):[A-Za-z0-9:_.-]{1,90}$/;

/** Texte du message : « nom », « 12,5 km · D+ 850 m · pourquoi », « osm:123 ». */
export function texteItineraire(i: ItineraireBud) {
  const detail = [`${String(Math.round(i.km * 10) / 10).replace('.', ',')} km`, i.d_plus != null ? `D+ ${Math.round(i.d_plus)} m` : '', i.pourquoi.trim()]
    .filter(Boolean).join(' · ');
  // « 80 % » ne se coupe pas en fin de ligne.
  return `${i.nom.trim().slice(0, 120)}\n${detail.slice(0, 200).replace(/ %/g, '\u00a0%')}\n${i.cle}`;
}

/** Le message d'un itinéraire de Bud, ou null pour un endroit ordinaire. */
export function lireItineraire(texte: string | null | undefined): { nom: string; detail: string; cle: string } | null {
  const l = (texte ?? '').split('\n');
  if (l.length !== 3 || !CLE.test(l[2])) return null;
  return { nom: l[0], detail: l[1], cle: l[2] };
}

/** Itinéraire minimal d'après sa clé : assez pour lire sa fiche et sa trace (fetchSheet / fetchOtherSheet). */
export function routeDeCle(cle: string, nom: string, lon: number, lat: number): C2cRoute {
  const [src, ...reste] = cle.split(':');
  const vid = reste.join(':');
  const base = { title: nom, summary: '', lon, lat, rating: '', heightUpM: null, elevMaxM: null, lengthM: null, durations: [] };
  if (src === 'c2c') return { ...base, id: Number(vid) };
  return { ...base, id: vgpxNum(src === 'visugpx' ? vid : cle), src: src as 'visugpx' | 'geotrek' | 'osm', vid,
    srcName: src === 'osm' ? 'Balisé' : src === 'geotrek' ? 'Geotrek' : 'VisuGPX' };
}

export const EVENEMENT_ITINERAIRE = 'mb-itineraire';
/** Demande à la carte de poser la trace de cet itinéraire. */
export function montrerItineraire(r: C2cRoute) {
  window.dispatchEvent(new CustomEvent<C2cRoute>(EVENEMENT_ITINERAIRE, { detail: r }));
}
