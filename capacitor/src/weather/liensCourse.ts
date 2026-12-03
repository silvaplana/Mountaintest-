// Liens d'une course (itinéraire Camptocamp, VisuGPX, Geotrek, topo skitour) vers la météo Meteoblue du lieu
// et le bulletin avalanche Météo-France du massif (Seb, 1/12). Simples liens : aucune donnée lue ici.

/** Massifs du bulletin avalanche Météo-France (numéros officiels) et leur centre, approché à quelques km près. */
export const MASSIFS_BERA: { n: number; nom: string; lat: number; lon: number }[] = [
  { n: 1, nom: 'Chablais', lat: 46.25, lon: 6.65 }, { n: 2, nom: 'Aravis', lat: 45.9, lon: 6.45 },
  { n: 3, nom: 'Mont-Blanc', lat: 45.9, lon: 6.9 }, { n: 4, nom: 'Bauges', lat: 45.65, lon: 6.15 },
  { n: 5, nom: 'Beaufortain', lat: 45.7, lon: 6.6 }, { n: 6, nom: 'Haute-Tarentaise', lat: 45.55, lon: 6.95 },
  { n: 7, nom: 'Chartreuse', lat: 45.35, lon: 5.8 }, { n: 8, nom: 'Belledonne', lat: 45.25, lon: 6.05 },
  { n: 9, nom: 'Maurienne', lat: 45.3, lon: 6.4 }, { n: 10, nom: 'Vanoise', lat: 45.4, lon: 6.75 },
  { n: 11, nom: 'Haute-Maurienne', lat: 45.3, lon: 7.0 }, { n: 12, nom: 'Grandes-Rousses', lat: 45.12, lon: 6.15 },
  { n: 13, nom: 'Thabor', lat: 45.08, lon: 6.55 }, { n: 14, nom: 'Vercors', lat: 45.0, lon: 5.5 },
  { n: 15, nom: 'Oisans', lat: 45.0, lon: 6.1 }, { n: 16, nom: 'Pelvoux', lat: 44.9, lon: 6.4 },
  { n: 17, nom: 'Queyras', lat: 44.75, lon: 6.85 }, { n: 18, nom: 'Dévoluy', lat: 44.65, lon: 5.9 },
  { n: 19, nom: 'Champsaur', lat: 44.7, lon: 6.2 }, { n: 20, nom: 'Embrunais-Parpaillon', lat: 44.5, lon: 6.5 },
  { n: 21, nom: 'Ubaye', lat: 44.4, lon: 6.8 }, { n: 22, nom: 'Haut-Var Haut-Verdon', lat: 44.2, lon: 6.55 },
  { n: 23, nom: 'Mercantour', lat: 44.15, lon: 7.1 },
  { n: 40, nom: 'Cinto-Rotondo', lat: 42.3, lon: 8.95 }, { n: 41, nom: 'Renoso-Incudine', lat: 41.95, lon: 9.15 },
  { n: 64, nom: 'Pays basque', lat: 43.05, lon: -1.05 }, { n: 65, nom: 'Aspe-Ossau', lat: 42.9, lon: -0.55 },
  { n: 66, nom: 'Haute-Bigorre', lat: 42.85, lon: 0.05 }, { n: 67, nom: 'Aure-Louron', lat: 42.8, lon: 0.4 },
  { n: 68, nom: 'Luchonnais', lat: 42.75, lon: 0.6 }, { n: 69, nom: 'Couserans', lat: 42.85, lon: 1.05 },
  { n: 70, nom: 'Haute-Ariège', lat: 42.7, lon: 1.55 }, { n: 71, nom: 'Andorre', lat: 42.55, lon: 1.55 },
  { n: 72, nom: 'Orlu St-Barthélemy', lat: 42.8, lon: 1.95 }, { n: 73, nom: 'Capcir-Puymorens', lat: 42.6, lon: 2.0 },
  { n: 74, nom: 'Cerdagne-Canigou', lat: 42.5, lon: 2.35 },
];

const distKm = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const x = (b.lon - a.lon) * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  return Math.hypot(x, b.lat - a.lat) * 111.32;
};

/** Massif du bulletin le plus proche ; aucun au-delà de 35 km (Jura, Vosges, Massif central, étranger…). */
export function massifBera(lat: number, lon: number) {
  let best = MASSIFS_BERA[0], d = Infinity;
  for (const m of MASSIFS_BERA) { const x = distKm({ lat, lon }, m); if (x < d) { d = x; best = m; } }
  return d <= 35 ? best : null;
}

/** AAAA-MM-JJ d'une date (heure du téléphone). */
export const jourIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Jour par défaut : le samedi qui vient ; le jour même un samedi ou un dimanche. */
export function weekEndSuivant(auj = new Date()) {
  const j = auj.getDay(); // 0 dimanche … 6 samedi
  const d = new Date(auj.getFullYear(), auj.getMonth(), auj.getDate() + (j === 0 ? 0 : 6 - j));
  return jourIso(d);
}

/** Écart en jours entre aujourd'hui et un jour AAAA-MM-JJ. */
export function joursDici(jour: string, auj = new Date()) {
  const [y, m, d] = jour.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(auj.getFullYear(), auj.getMonth(), auj.getDate())) / 86400000);
}

/**
 * Page Meteoblue du lieu, à son altitude (« 44.9N6.4E3000_Europe/Paris »). Dans la semaine, la page « semaine »
 * ouverte sur le jour choisi (day=1 aujourd'hui) ; plus loin, la page « 14 jours ».
 */
export function meteoblueUrl(lat: number, lon: number, altitude: number | null | undefined, jour: string, auj = new Date()) {
  const lieu = `${lat.toFixed(3)}N${lon.toFixed(3)}E${altitude != null ? Math.round(altitude) : ''}_Europe%2FParis`;
  const n = joursDici(jour, auj);
  return n >= 0 && n <= 6 ? `https://www.meteoblue.com/fr/meteo/semaine/${lieu}?day=${n + 1}`
    : `https://www.meteoblue.com/fr/meteo/14-jours/${lieu}`;
}

/**
 * Page Météo-France des bulletins avalanche de la région du massif (Seb : « …/meteo-montagne/alpes-du-sud/risques-avalanche »),
 * où l'on touche le massif sur la carte. Alpes du Sud : Thabor (13) et 16 à 23 ; Alpes du Nord : les autres jusqu'à 15.
 */
export const regionBera = (m: { n: number }) =>
  (m.n === 13 || (m.n >= 16 && m.n <= 23) ? 'alpes-du-sud' : m.n <= 15 ? 'alpes-du-nord' : m.n <= 41 ? 'corse' : 'pyrenees');
/** Nom de la région à l'écran (« Alpes du Sud »). */
export const nomRegionBera = (m: { n: number }) =>
  ({ 'alpes-du-sud': 'Alpes du Sud', 'alpes-du-nord': 'Alpes du Nord', corse: 'Corse', pyrenees: 'Pyrénées' })[regionBera(m)];
export function bulletinUrl(m: { n: number }) {
  const region = regionBera(m);
  return `https://meteofrance.com/meteo-montagne/${region}/risques-avalanche`;
}

// Jour de la sortie (Buddy Time) ouverte sur la carte : les fiches de course le prennent sans le demander.
let jourSortie: { jour: string; nom: string } | null = null;
export const setJourSortie = (x: { jour: string; nom: string } | null) => { jourSortie = x; };
export const lireJourSortie = () => jourSortie;

/** « Cortina d'Ampezzo » → « cortina+d%27ampezzo » (chemin des pages 3bmeteo.com, Haut-Adige : le nom italien). */
export const slug3b = (commune: string) =>
  commune.split(/ - |\//)[0].trim().toLowerCase().split(/\s+/).map(encodeURIComponent).join('+');

/**
 * Page 3BMeteo de la commune la plus proche du lieu (Seb, 3/12 : en Italie, à côté de Meteoblue). 3BMeteo ne prend
 * pas de coordonnées, seulement un nom : géocodage inverse OpenStreetMap (Nominatim), en italien. Sans réponse : l'accueil.
 */
export async function troisBMeteoUrl(lat: number, lon: number): Promise<string> {
  try {
    const q = new URLSearchParams({ lat: String(lat), lon: String(lon), format: 'jsonv2', zoom: '10', 'accept-language': 'it' });
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?${q}`);
    const a = ((await r.json()) as { address?: Record<string, string> }).address;
    const c = a?.city ?? a?.town ?? a?.village ?? a?.municipality;
    if (c) return `https://www.3bmeteo.com/meteo/${slug3b(c)}`;
  } catch { /* hors réseau */ }
  return 'https://www.3bmeteo.com/';
}

/** « Vallouise-Pelvoux » → « vallouise-pelvoux » (chemin des pages meteofrance.com). */
export const slugMeteoFrance = (ville: string) =>
  ville.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Page Météo-France de la commune la plus proche du lieu (géocodage inverse de la Géoplateforme IGN, sans clé) :
 * meteofrance.com/previsions-meteo-france/{commune}/{code postal}. Sans réponse : l'accueil montagne.
 */
export async function meteoFranceUrl(lat: number, lon: number): Promise<string> {
  try {
    const q = new URLSearchParams({ lon: String(lon), lat: String(lat), index: 'address', limit: '1' });
    const r = await fetch(`https://data.geopf.fr/geocodage/reverse?${q}`);
    const p = ((await r.json()) as { features?: { properties?: { city?: string; postcode?: string } }[] }).features?.[0]?.properties;
    if (p?.city && p.postcode) return `https://meteofrance.com/previsions-meteo-france/${slugMeteoFrance(p.city)}/${p.postcode}`;
  } catch { /* hors réseau */ }
  return 'https://meteofrance.com/meteo-montagne';
}
