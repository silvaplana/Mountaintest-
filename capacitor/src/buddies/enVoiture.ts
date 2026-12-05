import { distanceM } from '../gps/adaptive';

/**
 * 🚗 Je roule ? (Seb, 5/12 : « il faut être vraiment sûr », « il faut lisser ») Les positions partent toutes les
 * 5 minutes ; on regarde les deux derniers trajets entre elles, en ligne droite : chacun doit durer de 2 à 15 minutes
 * et dépasser 50 km/h de moyenne. Soit au moins 10 minutes à plus de 50 km/h : ni un ski, ni une remontée, ni un saut
 * du GPS n'y arrivent. Dans le doute : non, on garde l'épingle.
 */
export type Fix = { lat: number; lon: number; t: number };

export const VITESSE_VOITURE_KMH = 50;

export function enVoiture(fixes: Fix[]): boolean {
  if (fixes.length < 3) return false;
  const [a, b, c] = fixes.slice(-3);
  return [[a, b], [b, c]].every(([x, y]) => {
    const dt = y.t - x.t;
    return dt >= 2 * 60_000 && dt <= 15 * 60_000 && distanceM(x, y) / (dt / 3_600_000) / 1000 >= VITESSE_VOITURE_KMH;
  });
}
