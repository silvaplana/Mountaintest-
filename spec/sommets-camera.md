# Sommets dans la caméra (Seb, 5 décembre 2026)

Maquette validée par Seb (« c'est très bien comme ça ») : `/mnt/project-files/maquettes/sommets-camera/` (6 écrans).

## Entrée
- Calques › **Sommets** (dernier du sous-menu), icône au trait : un sommet et un fanion.

## Vue caméra
- Caméra arrière en plein écran (dans l'appli, `getUserMedia`), trois touches seulement : ✕ en haut à gauche,
  « N cachés » en bas à gauche (s'il y en a), cible de recalage en bas à droite. En haut : graduations et cap (« SO 228° »).
- Chaque sommet visible : pilule « nom / altitude · distance » reliée au sommet par un trait et un point.
  Rangées sans chevauchement au-dessus du sommet le plus haut à l'écran (en dessous s'il n'y a pas la place) ;
  les plus hauts d'abord (30 m de moins par km), ceux qui ne trouvent pas de place ne s'affichent pas.
- Sommets cachés par le relief : un appui sur « N cachés » les montre en pointillés sous leur place, avec
  « derrière X » (sommet connu le plus proche de l'obstacle, à moins de 2 km).
- Toucher un nom : fiche (altitude, distance, cap, « N m plus haut/bas que toi », caché ou non) avec
  « Annuler » et « Voir sur la carte ».

## Données
- Sommets à moins de 50 km (Seb, 5/12 : à 30 km ceux du fond manquaient) : OpenStreetMap (`natural=peak`, avec `ele`,
  20 s au plus : Overpass est souvent saturé) et la BD TOPO de l'IGN (sommet, pic, montagne, en 3 × 3 demandes) s'il y a du
  réseau, puis les noms gardés
  sur le téléphone (natures sommet, pic, montagne : BD TOPO + OSM, `places/placeNames.ts`), sans doublons (même nom à
  moins de 300 m). Altitude = celle d'OSM, sinon le point le plus haut du relief à 100 m autour.
- Relief : RGE ALTI de l'IGN (zoom 10, ≈ 100 m, sur 50 km ; zoom 14 pour mon altitude), lu sur le téléphone d'abord
  (zone hors ligne), comme les ombres.
- Journal : d'où viennent les sommets, mon altitude, tuiles de relief manquantes, sommets vus et cachés, boussole, recalage.
  Hors de France, pas de relief : tous les sommets passent pour visibles.
- Visible = aucun point du relief entre moi et le sommet ne monte plus haut dans le ciel (rotondité de la Terre et
  réfraction comprises, marge de 15 m, 250 m d'épaules du sommet ignorés). Yeux à 1,7 m au-dessus du relief.

## Boussole
- Android : orientation absolue (`deviceorientationabsolute`, fusion des capteurs du téléphone). iPhone : boussole
  d'Apple (`webkitCompassHeading`) ; permission demandée, bouton « Autoriser » si rien n'arrive.
- Sans le nord (orientation relative seulement) : on commence par un recalage.
- Recalage d'un doigt (cible) : on fait glisser un nom sur son vrai sommet, tous suivent ; « Annuler » / « C'est bon ».
  Gardé tant que l'appli est ouverte.
- Boussole perdue (précision d'Apple mauvaise, ou recalage de plus de 20°) : « Dessine un grand 8 en l'air ».
- Champ de la caméra supposé : 67° sur le grand côté de l'image (objectif « 26 mm »).

## Plus tard
- Recalage automatique par la ligne de crête calculée posée sur celle filmée.
