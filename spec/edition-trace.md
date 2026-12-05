# Modifier une trace et piquer des points

Maquette validée par Seb le 25/11/2026 : `maquettes/edition-trace/` (fichiers du projet).

## Accès
Dans le menu d'une de mes traces, à droite de 🎥 : **✏ crayon** (écran « Modifier ») puis **📍 épingle**.
Ce sont deux choses séparées (demande de Seb).

## 📍 Épingle : pas d'écran à part
- Toucher 📍 l'allume (anneau vert). Chaque appui sur la carte pique un point sur cette trace.
- Le mot du point s'écrit dans une ligne du menu de la trace (🗑 l'enlève, ✓ ferme la ligne).
- Sur un point, un appui sur la tête ou sur le mot le choisit (Seb, 25/11) : la tête devient verte et le menu de
  sa trace s'ouvre, même si la trace n'était pas choisie, avec le mot prêt à changer (🗑 l'enlève, ✓ garde). Le mot
  ne se cache plus d'un appui.
  appui long (0,45 s) : on le fait glisser ; très long (1,4 s) : une 🗑 rouge apparaît au-dessus, la toucher l'enlève.
- Les points suivent la trace : traces affichées (`tracesAffichees`) et 📂 Mes traces (`pins`).

## ✏ Écran « Modifier »
Même place que le menu, ← pour y revenir, bouton « ↶ Annuler » pour revenir en arrière (pas de Refaire, Seb 25/11). Ligne km avec l'écart à la trace d'avant.
- **Recoller** : on touche le début ▶ puis la fin ■ du morceau sur la trace (bornes à faire glisser),
  ou « Toute la trace » / « Jusqu'au bout ». Les chemins OSM à moins de 40 m sont cherchés (Overpass) :
  chaque point proche est posé sur le chemin, le reste garde le tracé (« par morceaux », pas de chemin partout).
  Sur un morceau de chemin, le calcul d'itinéraire IGN suit le vrai tracé (lacets). Aperçu vert / orange avant ✓ Recoller. Les « houppettes » et culs-de-sac (aller-retour jusqu’à 3 km, sur tout le morceau) sont enlevés, sauf si le dessin fait lui-même l’aller-retour.
  Demande du réseau.
- **Prolonger** : seulement à la fin (Seb) ; toucher la carte allonge la trace, 📏 tout droit ou 🥾 par les chemins (IGN).
- **Souple** : ronds sur la trace, espacés à l'écran (choix « Ronds : ○ · ○○ · ○○○ » = 110, 70 ou 45 px) et replacés après chaque zoom ; pendant le glissé, l'ancien tracé est caché ; on en fait glisser un, la trace change en courbe douce
  entre ses deux voisins seulement.
- **⇄ Inverser** (4ᵉ outil, Seb 25/11, maquette « Sens de la trace » B + 2) : retourne la trace d'un coup (le départ passe à l'autre bout) ; « ↶ Annuler » revient.
- **Nom de la trace** (Seb 3/12, maquette « renommer-trace » A) : champ du nom sous « Modifier », au-dessus des outils ; ✕ et ✓ apparaissent dès qu'il change. Une trace enregistrée garde son nouveau nom dans 📂 Mes traces (et son fichier GPX).
- **Sortie associée** (Seb 3/12) : simple ligne grise « 📅 Sortie *nom* · groupe — changer », plus le grand cadre violet ; « Associer à une sortie » garde son cadre pointillé.
- Chaque changement est gardé tout de suite ; une trace enregistrée dans 📂 Mes traces est mise à jour (et son fichier GPX).

## Sens de la trace (Seb, 25/11)
Sur la carte, chaque trace à moi montre son départ (rond vert ▶) et son arrivée (rond à damier), et de petites
flèches blanches le long du trait (tous les 70 px) donnent le sens. Prolonger n'a plus son 🏁 à part : c'est le rond d'arrivée.

## Gaucher / droitier (Seb, 25/11)
Dans 👤 Mon compte (avec ou sans connexion) : « Point décalé du doigt : Non / Gaucher / Droitier », NON par défaut (Seb : « perturbant » ; sans décalage ni viseur),
gardé sur le téléphone. Le point tracé ou glissé se pose 1 cm au-dessus du doigt et un peu de côté, à l'opposé
de la main (en haut à gauche pour un droitier, en haut à droite pour un gaucher).
Réglage à part (Seb : la colonne à gauche d'office « fait bizarre ») : « Icônes de la carte : À gauche / À droite »,
à droite par défaut. À gauche : bulles d'aide et variantes à sa droite, l'échelle et les bandeaux du haut à droite.

## Recoller : réseau d'abord (Seb, 25/11)
Recoller demande le réseau (chemins OSM via Overpass, puis calcul d'itinéraire IGN). Un serveur qui ne répond pas en 25 s
laisse la place au suivant ; les morceaux sur chemin sont coupés en bouts de 1,5 km, trois calculs à la fois, 15 s chacun
au plus (sinon le tracé reste posé sur le chemin). Avancement affiché, « ↻ Réessayer » si le réseau ne répond pas.
Sans réseau : à faire (garder la forme des chemins avec les cartes hors ligne), règle de Seb : en ligne d'abord, le local
seulement sans réseau ou si le réseau échoue.

## Rectangle de sélection (Seb, 25/11)
L'appui long sur la carte ne pose plus de « Point choisi » (gros repère rouge supprimé) : il ouvre un rectangle qu'on
étire du doigt. Mes traces (dès qu'un point est dedans) et les épingles dedans sont prises, la trace prise grossit.
Barre en bas : « 2 traces · 3 📍 », poubelle dessinée (même trait que le micro), ✕. La poubelle efface : les traces
quittent la carte (celles enregistrées restent dans 📂 Mes traces), les épingles sont enlevées ; « ↶ Annuler » 6 s.
Pendant un appel, l'appui long montre toujours l'endroit aux autres. Trace choisie : halo jaune sous un liseré blanc.

## Tracé au doigt ✏ (Seb, 25/11)
Le parcours enregistré au GPS (▶ Commencer une trace puis ⏹ Terminer, ou ▶ Commencer la trace d'une trace) devient
une trace comme une autre (violette, sélectionnable, 🗑) : le trait orange de l'enregistrement est effacé à ⏹, et un
parcours resté en mémoire (appli fermée pendant l'enregistrement) est rangé au lancement dans 📂 Mes traces sous le nom
« Parcours du … » (Seb, 4/12).
« recaler sur sentiers » est toujours décoché quand on ouvre ✏ ; le dernier choix n'est pas retenu.
Si le doigt finit (ou commence) un peu au-delà du bout d'un chemin, la trace recalée s'arrête au bout du chemin :
on coupe la fin de l'itinéraire qui s'écarte du dessin (plus de 25 m) au lieu de faire un aller-retour par un autre
chemin (Seb, 26/11). Les aller-retours en pointe sont aussi enlevés, comme pour Recoller.
Petits bouts en trop aux carrefours (Seb, 4/12) : tout aller-retour en pointe d'au moins 4 m (retour par le même chemin,
à moins de 6 m de l'aller) est enlevé ; seul un aller-retour de plus de 40 m que le doigt fait lui-même est gardé.
Avec ✏ ouvert, la carte se déplace et se zoome normalement ; un APPUI LONG d'un doigt (0,45 s, une vibration) démarre
le trait, on glisse sans lever ; un appui TRÈS LONG sans bouger (1,4 s, deux vibrations) ouvre le rectangle de sélection.

## Renommer une trace (Seb, 25/11)
Dans 📂 Charger des traces, chaque ligne de « Mes traces » a un crayon au trait avant le partage et la poubelle.
Il ouvre le nom dans un champ avec ✕ (garder l'ancien) et ✓. Le nouveau nom va dans la trace enregistrée, sur la carte
si elle y est affichée, et dans le fichier GPX : l'ancien fichier est enlevé et un nouveau est écrit. Un nom long est
coupé avec « … », et les boutons restent dans l'écran.

## Dossiers de Mes traces (Seb, 4/12, maquettes/dossiers-traces)
Un seul niveau de dossiers. Dans 📂 Mes traces : les dossiers en haut (nombre de traces), puis les traces hors dossier ;
bouton « Dossier » pour en créer un. Toucher un dossier l'ouvre, « ‹ Mes traces » revient. Appui long sur une trace :
« Ranger dans… » (dossiers, Nouveau dossier…, Hors dossier). Appui long sur un dossier : Renommer, Supprimer (aucune trace
effacée, elles reviennent hors dossier). Le dossier est un champ de la trace (`dossier`), donc sauvegardé avec elle sur le
serveur (mes_traces) ; un dossier vide reste seulement sur le téléphone.

## Double tap pendant une trace (Seb, 5/12)
Pendant une trace suivie ou commencée (Android), un double tap sur la carte éteint vraiment l'écran (verrouillage, pour la
batterie) ; un double tap écran éteint le rallume sur l'appli. Le double tap ne zoome donc plus pendant une trace (le
pincement zoome toujours). La première fois, Android demande d'autoriser Mountain Buddies à « verrouiller l'écran »
(administrateur de l'appareil, ce seul droit) : c'est la seule façon pour une appli d'éteindre l'écran.
