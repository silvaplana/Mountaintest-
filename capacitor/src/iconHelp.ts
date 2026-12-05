/**
 * Aide en ligne des icônes de la carte : un appui long sur une icône affiche sa bulle.
 */
export type IconKey =
  | 'close' | 'locate' | 'search' | 'photo' | 'layer' | 'avion' | 'poche' | 'carrefours' | 'vibre' | 'doubletap' | 'draw'
  | 'slopes' | 'view3d' | 'compass' | 'shade' | 'soleil' | 'forests' | 'ski' | 'skiText' | 'weatherMountain' | 'travel' | 'lodging' | 'expenses' | 'groups' | 'moi' | 'drones' | 'layers' | 'offline' | 'carte' | 'voiture' | 'epingle' | 'partage' | 'batterie' | 'souci' | 'avis' | 'sommets' | 'position' | 'activite';

export const ICON_HELP: Record<IconKey, { title: string; text: string }> = {
  close: { title: '✕ Quitter', text: 'Ferme l\'appli.' },
  locate: { title: 'Me localiser', text: 'Centre la carte sur toi. Encore : coupe le GPS.' },
  search: { title: '🔍 Chercher un lieu', text: 'Cherche une ville, un sommet, un col… Tape ou dis le nom avec 🎤.' },
  batterie: { title: 'Batterie', text: 'Fait sortir à gauche le mode avion, le mode poche et les réglages du suivi. Allumée : mode avion ou mode poche en marche.' },
  partage: { title: 'Partages', text: 'Fait sortir Position et Carte à gauche. Allumée : tu partages ta position ou ta carte.' },
  activite: { title: 'Ton activité', text: 'Un appui ouvre les sorties et les itinéraires de ton activité. Pour en changer, glisse le doigt sur le bouton : ski, VTT, vélo de route, gravel et rando sortent à côté, touches-en une.' },
  position: { title: 'Signaler ma position à mes buddies', text: 'Un appui demande avec qui la partager. Elle part toutes les 5 minutes, jusqu’à 19 h ; sans réseau, elle part au retour. Allumée : un appui arrête.' },
  epingle: { title: 'Partager une épingle', text: 'Pique une épingle sur la carte, écris son texte et choisis à qui la montrer. Tes buddies la voient sur la carte jusqu’à minuit et dans la discussion. Pendant une trace, elle peut aussi aller sur la trace en cours.' },
  voiture: { title: 'Ma voiture', text: 'Un appui la gare là où tu es, un autre l’enlève. Tes buddies la voient sur la carte, en photo si tu l’as prise dans ton profil, jusqu’à minuit.' },
  carte: { title: 'Montrer interactivement ma carte à mes buddies', text: 'Tes buddies voient ta carte bouger en direct, tes traces et ce que tu dessines. Verte : tu la montres ; un appui arrête.' },
  photo: { title: '📷 Appareil photo', text: 'Ouvre l’appareil photo.' },
  layer: { title: '🗺 Fond de carte', text: 'SCAN 25, Plan IGN ou auto. Un appui passe au fond suivant.' },
  avion: { title: '✈ Mode avion', text: 'Ouvre le réglage. Le GPS marche toujours.' },
  poche: { title: '👖 Mode poche', text: 'Vertical 3 s = écran noir.' },
  carrefours: { title: '⑂ Écran aux carrefours', text: 'Écran rallumé avant les carrefours et hors trace, pendant le suivi.' },
  vibre: { title: 'Vibration hors trace', text: 'Vibre si tu t’éloignes de 50 m de la trace suivie.' },
  doubletap: { title: 'Double tap', text: 'Allumé : pendant une trace, un double tap sur la carte éteint l’écran, et un double tap le rallume (réglage du téléphone).' },
  draw: { title: '✏ Tracer au doigt', text: 'Dessine un parcours : km et dénivelé.' },
  sommets: { title: 'Sommets', text: 'Ouvre l’appareil photo et nomme les sommets que tu vois : altitude, distance. Les noms se recalent d’un doigt.' },
  layers: { title: 'Calques', text: 'Ouvre la ligne des calques : pentes, 3D, ombres, soleil, forêts, drones, hors ligne, fond de carte, sommets. Chacun s’allume à part, on peut les mélanger.' },
  slopes: { title: 'Pentes', text: 'Carte IGN des pentes :' },
  view3d: { title: 'Vue 3D', text: 'Incline la carte sur le relief. Aussi : deux doigts vers le haut. Inclinée, elle tourne à deux doigts.' },
  compass: { title: '🧭 À plat', text: 'Remet la carte à plat, nord en haut.' },
  soleil: { title: 'Ensoleillement', text: 'Carte du soleil reçu par jour, mois par mois, ombres du relief comprises : bleu = face qui reste à l’ombre, orange = face très ensoleillée. Énergie : ce que le soleil chauffe (un soleil rasant compte peu) ; Durée : le temps au soleil. Touche un point : ce qu’il reçoit et à quelles heures le soleil y passe.' },
  shade: { title: 'Ombres', text: 'Ombres du soleil heure par heure. Touche un point : à quelle heure le soleil y arrive et repart ce jour-là, et ce que ça vaut en plein soleil.' },
  forests: { title: '🌲 Forêts', text: 'Forêts par essence de la zone affichée (carte forestière IGN). Encore : les efface.' },
  ski: { title: '⛷🗺 Sorties ski', text: 'Sorties skitour.fr sur la carte.' },
  skiText: { title: '⛷ Sorties ski', text: 'Sorties skitour.fr ; 🗺 : sur la carte.' },
  weatherMountain: { title: '🏔 Météo montagne', text: 'Météo-France montagne.' },
  travel: { title: '🚗 Voyage en voiture', text: 'Km, coût, péages.' },
  lodging: { title: '🏨 Hébergement', text: 'Les meilleurs prix.' },
  expenses: { title: 'Partage des frais', text: 'Qui doit combien à qui.' },
  groups: { title: '👥 Buddies', text: 'Mes groupes et mes sorties entre copains.' },
  souci: { title: 'Un souci', text: 'Pendant la phase de test : dis-nous ce qui ne marche pas. La version, le téléphone et le journal partent avec.' },
  avis: { title: 'Un avis', text: 'Pendant la phase de test : une idée, ce que tu aimes ou pas. Tu peux aussi essayer la flèche ou le joystick.' },
  moi: { title: '👤 Moi', text: 'Mon compte, mon profil. Rond vert : connecté.' },
  drones: { title: 'Drones', text: 'Carte officielle des zones pour drone de loisir :' },
  offline: { title: 'Hors ligne', text: 'Ce qui marche sans réseau : le reste de la carte est voilé, les traces gardées en vert. En bas, la place prise sur le téléphone.' },
};

/** Légende de la carte DGAC « Restrictions UAS catégorie Ouverte et aéromodélisme ». */
export const DRONE_LEGEND: { color: string; label: string }[] = [
  { color: '#E3170A', label: 'Interdit' },
  { color: '#FF9900', label: 'Hauteur limitée : 30 à 100 m selon la zone' },
  { color: 'transparent', label: 'Sans couleur : jusqu’à 120 m' },
];
export const DRONE_HELP = 'Ne montre pas les interdictions du jour (préfet, mairie, parcs). Toujours loin des gens.';

/** Légende de la couche IGN « Carte des pentes » (GEOGRAPHICALGRIDSYSTEMS.SLOPES.MOUNTAIN). */
export const SLOPE_LEGEND: { color: string; label: string; court: string }[] = [
  { color: '#FFE600', label: '30° à 35°', court: '30 à 35°' },
  { color: '#FF9900', label: '35° à 40°', court: '35 à 40°' },
  { color: '#E3170A', label: '40° à 45°', court: '40 à 45°' },
  { color: '#9B30D9', label: 'plus de 45°', court: '+ de 45°' },
];

/** Étiquettes de pente le long d'un tracé (mêmes seuils que MapView et MainActivity). */
export const SLOPE_TAGS_HELP = 'Tracés : orange dès 9°, rouge dès 17°.';
