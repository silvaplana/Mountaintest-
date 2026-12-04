# Relais IA (randos trouvées sur le web par Claude)

L'onglet **Randos** des deux applis a un bouton « Chercher avec Claude ». L'appli envoie la zone
encadrée à **https://silvaplana.cloud/mb-ia/randos** ; ce relais (`relais.py`, sur le VPS)
appelle l'API Claude avec la recherche web et renvoie, pour chaque rando trouvée, un point de départ
et le lien de la page. L'appli affiche un point par rando ; le toucher ouvre la page.

```
appli ─▶ gateway Caddy /mb-ia/* ─▶ conteneur mb-ia (python:3.12-slim + SDK anthropic)
                                                └─▶ API Claude (recherche web) ─▶ liste de randos
```

- La clé API Anthropic reste sur le VPS (`~/mountainbuddies/ia.env`, lisible par toi seul), jamais dans l'APK.
- Mot de passe IA : demandé par le relais, saisi une fois dans l'appli (onglet Randos).
- Limite : 40 recherches par jour (`RELAIS_MAX_PAR_JOUR` dans `ia.env`), et une même zone est
  réutilisée pendant 7 jours sans nouvel appel payant (`~/mountainbuddies/ia-data/cache.json`).
- Garde-fou : seuls les liens réellement renvoyés par la recherche web sont gardés, et les points hors de la zone sont écartés.
- `relais.py` arrive sur le VPS avec le site (branche « site », dossier `ia/`) ; le relais redémarre tout seul quand il change.

## Installation (une fois)

1. Créer une clé API sur https://console.anthropic.com (Settings › API keys), et y fixer une limite de dépense mensuelle (Settings › Limits).
2. Terminal du VPS : taper (ou coller) cette ligne, Entrée :
   `bash <(curl -fsSL https://mountainbuddies.silvaplana.cloud/app/ia/installer-ia.sh)`
   Il propose de réutiliser une clé Anthropic déjà présente sur le VPS (fichiers `.env` des autres applis),
   sinon la demande (invisible à la frappe), puis demande un mot de passe pour l'appli, lance le conteneur
   et ajoute la route au gateway.
3. Dans l'appli : onglet Randos › « Mot de passe IA ».

Coûts : chaque recherche payante est notée dans `~/mountainbuddies/ia-data/couts.jsonl` ; l'appli affiche le coût
de la recherche et les cumuls (mois, total), visibles aussi sur https://silvaplana.cloud/mb-ia/.

Changer la clé ou le mot de passe : `rm ~/mountainbuddies/ia.env` puis relancer le script.

## Sorties skitour.fr (bouton ⛷ des applis)

Le relais interroge l'API officielle de skitour.fr avec une clé gardée dans `ia.env` (`SKITOUR_CLE`) :
se connecter sur skitour.fr, ouvrir son profil, cliquer sur le crayon « modifier », puis « récupérer
ma clé API » (elle arrive par mail). Limite : 1000 requêtes par 24 h ; le relais garde chaque zone
en cache une heure. Pour l'ajouter après coup : `echo 'SKITOUR_CLE=<clé>' >> ~/mountainbuddies/ia.env`
puis relancer le script (un `docker restart` ne relit pas `ia.env`).

## Circuits VisuGPX (🚵 / 🥾 : liste des itinéraires)

Le relais interroge l'API officielle de VisuGPX avec la clé personnelle gardée dans `ia.env` (`VISUGPX_CLE`),
à prendre dans son profil sur visugpx.com. Limite : 1000 demandes par jour ; liste gardée une heure par zone,
tracés gardés sur le serveur. Pour l'ajouter : `echo 'VISUGPX_CLE=<clé>' >> ~/mountainbuddies/ia.env` puis relancer
le script. `GET /mb-ia/` montre `visugpx: true` quand la clé est lue, et les champs vus dans les réponses.

## Itinéraires Geotrek (parcs nationaux, parcs régionaux, départements)

Sans clé : API publique v2 de chaque serveur Geotrek-admin. Portails tirés de la
[liste des Geotrek connus](https://github.com/GeotrekCE/Geotrek-website/wiki/Liste-des-Geotrek-connus)
(`GEOTREK_PORTAILS` dans `relais.py`, avec un cadre approximatif : seuls les portails proches de l'écran sont
interrogés). L'adresse de l'API n'étant pas publiée, le relais la cherche au démarrage (page du portail, puis
noms habituels) et la garde 7 jours. `GET /mb-ia/` montre `geotrek` : l'API trouvée ou « introuvable »
pour chaque portail. Pour en imposer une : `echo 'GEOTREK_API_VANOISE=https://…/api/v2' >> ~/mountainbuddies/ia.env`.
Liste gardée un jour par zone, tracés gardés sur le serveur.

## Tout retirer

```bash
crontab -l | grep -v mountainbuddies/maj-ia.sh | crontab -
docker rm -f mb-ia
cat ~/gateway/Caddyfile.avant-ia > ~/gateway/Caddyfile && (cd ~/gateway && docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile)
rm -rf ~/mountainbuddies/ia.env ~/mountainbuddies/ia-data
```

## Bulletin avalanche Météo-France (écran « Avalanche · massif »)

Le relais lit le bulletin d'un massif sur l'API officielle de Météo-France (`POST /bera {"massif": 16}`, gardé 30 min).
1. Crée un compte gratuit sur https://portail-api.meteofrance.fr, puis abonne-toi à l'API « Bulletin de risque d'avalanche »
   (DonneesPubliquesBRA).
2. Dans « Mes API », génère une clé d'API (« API Key », la durée la plus longue), puis :
   `echo 'METEOFRANCE_CLE=<clé>' >> ~/mountainbuddies/ia.env`
   (ou, à la place, l'identifiant d'application : `METEOFRANCE_APPLICATION_ID=<identifiant en base64>`).
3. Relance `bash ~/mountainbuddies/www/ia/installer-ia.sh` (un simple redémarrage ne relit pas ia.env).
   `https://mountainbuddies.silvaplana.cloud/ia/` montre alors `"meteofrance": true`.

## Stations de montagne Météo-France (bouton « station » de la météo)

Le relais donne les dernières mesures horaires des stations de 1 000 m et plus dans la vue
(`POST /stations-meteo {"o","s","e","n"}` ; liste des stations gardée 1 jour, mesures 20 min).
Même clé que le bulletin avalanche, mais il faut aussi s'abonner, sur https://portail-api.meteofrance.fr,
à l'API « Paquet Observations » (DonneesPubliquesPaquetObservation). Rien à relancer après l'abonnement.

## Types de chemin et carrefours (base des chemins OSM)

L'appli demande les chemins autour d'une trace au relais (`POST /chemins {"boites", "cadre", "gr"}`).
Le relais répond depuis sa base des chemins si la trace est dans une région téléchargée, sinon il interroge
Overpass (avec un User-Agent identifié) et garde la réponse 30 jours dans `ia-data/chemins/`.

Base des chemins (une fois) : `bash ~/mountainbuddies/www/ia/installer-chemins.sh`. Elle télécharge chez
Geofabrik les extraits PACA et Rhône-Alpes, n'en garde que les voies et les GR (`osmium tags-filter`), les range
dans `ia-data/osm/chemins.sqlite` (index spatial R*Tree), puis recommence chaque lundi à 4 h (journal :
`ia-data/osm/journal.txt`). Autres régions : liste `REGIONS` de `chemins_osm.py` (chemins Geofabrik, ex.
`europe/switzerland`). Place et date des données : `POST /chemins-info`, visibles par le Super User
dans « Stockage téléphone ». Données © contributeurs OpenStreetMap (ODbL).

## Itinéraires balisés (GR, GR de Pays, PR, VTT, vélo, ski de rando)

« Rechercher des itinéraires » ajoute une source « Balisés » : `POST /balises-liste {"cadre": [o, s, e, n], "centre": [lon, lat],
"activite": "rando"|"velo"|"ski"}` (ceux dont une voie passe dans l'écran, 300 au plus) et `POST /balises-trace {"id"}`
(voies mises bout à bout, le morceau le plus long d'abord). Base (une fois) : `bash ~/mountainbuddies/www/ia/installer-balises.sh`.
Elle télécharge l'extrait France de Geofabrik, n'en garde que les itinéraires (`route=hiking|foot|mtb|bicycle`, ski de rando
`piste:type=skitour`) et leurs voies, les range dans `ia-data/osm/balises.sqlite`, puis recommence chaque lundi à 5 h
(journal : `ia-data/osm/journal-balises.txt`). Autres pays : variable `BALISES_REGIONS`. Données © contributeurs OpenStreetMap (ODbL).

## Bud propose des itinéraires (outil `chercher_itineraires`)

Dans `POST /bud`, Bud peut appeler l'outil `chercher_itineraires` (lieu, coordonnées, activité, longueur, étoiles minimum) :
les itinéraires de Camptocamp, VisuGPX, Geotrek et des balisés OSM à ~25 km, filtrés, puis pour les 12 plus proches la trace
(gardée sur le disque), la longueur et le D+ mesurés (altimétrie IGN `data.geopf.fr`, gratuite et sans clé), la part de
chaque type de chemin (base des chemins ci-dessus ; rien hors de ses régions) et les étoiles. Les étoiles viennent du
serveur des comptes (`POST /notes`), avec le jeton de celui qui parle à Bud envoyé par l'appli (`"jeton"` dans `/bud`) ;
adresse : variable `COMPTES_URL` (par défaut `https://mountainbuddies.silvaplana.cloud/api`). Aucune clé de plus.
