/**
 * ⭐ Note du parcours (Seb, 5/12) : à l'arrêt de la trace ou plus tard au débriefing, 1 à 5 étoiles et un petit mot,
 * à la voix si on veut (« quatre étoiles, belle neige »). Close 7 jours après la sortie (ou après la trace, sans sortie).
 */

export const CLOSE_APRES_JOURS = 7;

const CHIFFRES: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5 };

/** « quatre étoiles, belle neige » → 4 et « Belle neige ». Sans nombre d'étoiles reconnu au début : tout est le mot. */
export function lireNoteDictee(texte: string): { etoiles: number | null; mot: string } {
  const t = texte.trim();
  const m = /^(?:je (?:mets|donne)\s+)?(un|une|deux|trois|quatre|cinq|[1-5])(?:\s*(?:étoiles?|etoiles?|sur\s*5|sur\s*cinq))?\b[\s,.;:!-]*/i.exec(t);
  // « un » seul au début (« un peu de vent ») n'est pas une note : il faut le mot « étoile » ou « sur 5 » après.
  if (!m || (/^(un|une)$/i.test(m[1]) && !/(étoile|etoile|sur)/i.test(m[0]))) return { etoiles: null, mot: majuscule(t) };
  return { etoiles: CHIFFRES[m[1].toLowerCase()], mot: majuscule(t.slice(m[0].length).trim()) };
}

const majuscule = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);

const jourLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Jour d'une trace de Mes traces (son identifiant est l'heure de sa sauvegarde). */
export const jourDeTrace = (id: number) => jourLocal(new Date(id));
export const aujourdhui = (maintenant = new Date()) => jourLocal(maintenant);

/** Plus de note après le 7e jour qui suit `fin` (AAAA-MM-JJ). */
export function noteClose(fin: string, auj = aujourdhui()): boolean {
  const d = new Date(`${fin}T12:00:00`);
  d.setDate(d.getDate() + CLOSE_APRES_JOURS);
  return auj > jourLocal(d);
}
