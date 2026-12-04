#!/usr/bin/env bash
# Compilation sur le VPS (« runner » GitHub auto-hébergé) pour que le dépôt puisse passer en privé
# sans payer de minutes GitHub. Une seule fois, sur le VPS (session srichard) :
#   bash <(curl -fsSL <adresse de ce script>) <jeton d'enregistrement>
# Le jeton (valable 1 heure) se crée dans GitHub > Settings > Actions > Runners > New self-hosted runner.
# Relançable sans risque (les runners déjà enregistrés sont gardés).
#
# Ce que fait le script :
#  1. une image Docker « mb-runner » (Ubuntu 24.04 + runner GitHub), et 1 ou 2 conteneurs mb-runner-N
#     selon la mémoire du VPS ; les compilations tournent dedans, rien n'est installé sur le VPS lui-même ;
#  2. ~/mb-depot/site.git : les branches « site » et « site-beta » y sont poussées par les compilations ;
#  3. maj.sh et maj-beta.sh (toutes les 5 min) vont les chercher là au lieu de GitHub : plus besoin
#     d'accès à GitHub depuis le VPS, donc ni clé ni jeton quand le dépôt sera privé.
set -euo pipefail
trap 'echo "ÉCHEC à la ligne $LINENO : $BASH_COMMAND"' ERR
echo "Installation du runner sur $(hostname)…"
JETON="${1:-}"
[ -d "$HOME/mountainbuddies" ] || { echo "Pas de dossier ~/mountainbuddies ici : ce n'est pas le VPS. Connecte-toi d'abord : ssh srichard@187.124.17.136"; exit 1; }
command -v docker >/dev/null || { echo "Docker n'est pas installé ici : ce n'est pas le VPS ?"; exit 1; }
DEPOT_GITHUB=https://github.com/silvaplana/Mountaintest-
R="$HOME/mb-runner"
D="$HOME/mb-depot/site.git"
mkdir -p "$R/partage"

echo "1/5 Dépôt local ~/mb-depot…"
# 1. Dépôt local des fichiers du site, rempli tout de suite avec ce qui est en ligne aujourd'hui.
[ -d "$D" ] || git init -q --bare "$D"
git config --global --get-all safe.directory 2>/dev/null | grep -qx "$D" || git config --global --add safe.directory "$D"
for b in site site-beta; do
  git --git-dir="$D" fetch -q --depth 1 "$DEPOT_GITHUB.git" "+$b:refs/heads/$b" 2>/dev/null || true
done

# 2. Image du runner.
echo "2/5 Image Docker du runner (quelques minutes la première fois)…"
V=$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest | sed -n 's/.*"tag_name": *"v\([^"]*\)".*/\1/p')
[ -n "$V" ] || { echo "Je n'arrive pas à lire la version du runner sur GitHub : réessaie dans une minute."; exit 1; }
cat > "$R/Dockerfile" <<DOCKER
FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive RUNNER_ALLOW_RUNASROOT=1
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl gh git jq sudo unzip zip xz-utils python3 \\
 && rm -rf /var/lib/apt/lists/* && git config --system --add safe.directory '*'
WORKDIR /runner
RUN curl -fsSL https://github.com/actions/runner/releases/download/v$V/actions-runner-linux-x64-$V.tar.gz | tar xz \\
 && ./bin/installdependencies.sh && rm -rf /var/lib/apt/lists/*
DOCKER
docker build -q -t mb-runner "$R" >/dev/null || { echo "La construction de l'image a échoué (docker build -t mb-runner $R pour voir)."; exit 1; }

# 3. Un seul runner (le 4/12, deux compilations Android en même temps ont saturé la mémoire du VPS),
#    limité à la moitié de la mémoire : le reste du VPS (appli, serveur, appels) garde toujours sa part.
echo "3/5 Lancement du runner…"
MEM=$(awk '/MemTotal/ {print int($2/1048576)}' /proc/meminfo)
N=1
LIMITE=$(awk '/MemTotal/ {print int($2/2048)}' /proc/meminfo)m
docker rm -f mb-runner-2 >/dev/null 2>&1 || true
docker update --memory "$LIMITE" --memory-swap "$LIMITE" mb-runner-1 >/dev/null 2>&1 || true
for i in $(seq 1 $N); do
  docker ps -a --format '{{.Names}}' | grep -qx "mb-runner-$i" && continue
  [ -n "$JETON" ] || { echo "Il manque le jeton d'enregistrement à la fin de la commande."; exit 1; }
  docker run -d --name "mb-runner-$i" --restart unless-stopped --memory "$LIMITE" --memory-swap "$LIMITE" \
    -v "$HOME/mb-depot:/depot" -v "$R/partage:/partage" -e JETON="$JETON" mb-runner \
    sh -c "[ -f .runner ] || ./config.sh --unattended --replace --url $DEPOT_GITHUB --token \"\$JETON\" --name mb-runner-$i --labels vps; exec ./run.sh" >/dev/null
done

echo "4/5 Branchement de maj.sh sur ~/mb-depot…"
# 4. maj.sh / maj-beta.sh : récupérer le site depuis ~/mb-depot au lieu de GitHub (copie de sauvegarde *.avant-prive).
CHANGES=""
for f in $(crontab -l 2>/dev/null | grep -o '/[^ ]*maj[^ ]*\.sh' | sort -u); do
  [ -f "$f" ] || continue
  if grep -qE 'github\.com[:/]silvaplana/[Mm]ountaintest-' "$f"; then
    cp "$f" "$f.avant-prive"
    sed -i -E "s#(git@github\.com:|https://([^@/ ]+@)?github\.com/)silvaplana/[Mm]ountaintest-(\.git)?#$D#g" "$f"
    CHANGES="$CHANGES $f"
  fi
done

# 5. Vérification.
echo "5/5 Vérification…"
sleep 15
echo
echo "=== Mémoire : ${MEM} Go, runner limité à $LIMITE ==="
for i in $(seq 1 $N); do
  if docker logs "mb-runner-$i" 2>&1 | grep -q "Listening for Jobs"; then echo "mb-runner-$i : OK, en attente de compilations"
  else echo "mb-runner-$i : PAS PRÊT. Dernières lignes :"; docker logs --tail 5 "mb-runner-$i" 2>&1; fi
done
echo "Branches dans ~/mb-depot : $(git --git-dir="$D" branch --format='%(refname:short)' | tr '\n' ' ')"
if [ -n "$CHANGES" ]; then echo "Mises à jour du site branchées sur ~/mb-depot :$CHANGES"
else echo "ATTENTION : aucun maj.sh trouvé dans le crontab à rebrancher (crontab -l pour voir)."; fi
for f in $CHANGES; do sh "$f" && echo "$f : OK" || echo "$f : ERREUR (copie d'avant : $f.avant-prive)"; done
