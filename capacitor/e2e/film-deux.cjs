// Film de prise en main, scènes à deux téléphones (Seb, 5/12) : Tom et Léa côte à côte, comptes de démo.
// Serveur des comptes local (e2e/demo/serveur_demo.py, SQLite, jamais la prod) et appli construite avec
// VITE_API_URL=http://localhost:8001 servie sur le port 4174. Tom = http://localhost:4174, Léa = http://127.0.0.1:4174 :
// deux origines, donc deux comptes, dans une même page (deux cadres) filmée d'un bloc.
// Usage : node e2e/film-deux.cjs http://localhost:4174/ dossier/ [scène]   (scène : lea, par défaut lea)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const F = require('./film.cjs');

const URL = (process.argv[2] || 'http://localhost:4174/').replace(/\/$/, '');
const DIR = process.argv[3] || 'film/lea';
const SCENE = process.argv[4] || 'lea';
const DEMO = JSON.parse(fs.readFileSync(process.env.FILM_DEMO || 'film/demo/demo.json', 'utf8'));
const PORT = new globalThis.URL(URL).port;
const LEA_URL = `http://127.0.0.1:${PORT}`;
const W = 780, H = 1688, TEL = { w: 390, h: 844 }, HAUT = 330;

// La page des deux téléphones : un titre en haut (le texte du film), les prénoms sous les téléphones.
const SCENE_HTML = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>
  body{margin:0;background:#e9eef3;font:600 22px/1.3 system-ui,sans-serif;color:#16222f;overflow:hidden}
  .tel{position:absolute;top:${HAUT}px;width:${TEL.w}px;height:${TEL.h}px;border:0;background:#fff}
  #tom{left:0}#lea{left:${TEL.w}px}
  .nom{position:absolute;top:${HAUT + TEL.h + 18}px;width:${TEL.w}px;text-align:center;font-size:26px}
  .sep{position:absolute;top:${HAUT}px;left:${TEL.w - 2}px;width:4px;height:${TEL.h}px;background:#16222f}
  #floup{position:absolute;z-index:10;pointer-events:none;border-radius:18px;background:#fff center/cover no-repeat;
    box-shadow:0 8px 30px #0006;opacity:0}
</style></head><body>
  <iframe class="tel" id="tom" src="${URL}/" allow="geolocation; camera; microphone"></iframe>
  <iframe class="tel" id="lea" src="${LEA_URL}/" allow="geolocation; camera; microphone"></iframe>
  <div class="sep"></div>
  <div class="nom" style="left:0">Tom</div><div class="nom" style="left:${TEL.w}px">Léa</div>
  <div id="floup"></div>
</body></html>`;

// « Floup » (Seb, 5/12) : la carte de Tom, en vignette, saute dans le téléphone de Léa.
async function floup(page, img) {
  await page.evaluate(async ({ src, tel, haut }) => {
    const f = document.getElementById('floup');
    f.style.backgroundImage = `url(${src})`;
    const de = { x: tel.w * 0.2, y: haut + tel.h * 0.25, w: tel.w * 0.6, h: tel.h * 0.4 };
    const vers = { x: tel.w + tel.w * 0.35, y: haut + tel.h * 0.35, w: tel.w * 0.3, h: tel.h * 0.2 };
    const pose = (p, o, t) => Object.assign(f.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${p.w}px`, height: `${p.h}px`, opacity: o, transition: t });
    pose(de, '0', 'none'); f.getBoundingClientRect();
    pose(de, '1', 'opacity .2s'); await new Promise((r) => setTimeout(r, 250));
    const haut2 = { ...vers, y: haut - 60 };
    pose({ x: (de.x + vers.x) / 2, y: haut2.y, w: tel.w * 0.45, h: tel.h * 0.3 }, '1', 'all .35s ease-out'); await new Promise((r) => setTimeout(r, 360));
    pose(vers, '0.0', 'all .35s ease-in, opacity .35s ease-in .15s'); await new Promise((r) => setTimeout(r, 520));
  }, { src: img, tel: TEL, haut: HAUT });
}

const cadre = (page, qui) => page.frames().find((f) => (qui === 'tom' ? f.url().startsWith(URL) && !f.url().includes('__deux') : f.url().startsWith(LEA_URL)));
// La main visible seulement dans le téléphone touché.
async function mainSur(page, qui) {
  for (const q of ['tom', 'lea']) await cadre(page, q)?.evaluate((on) => window.__film?.main(on), q === qui).catch(() => {});
}

async function scèneLea(page, T, L, vignette) {
  const t = (s, ms) => F.texte(page, s, ms);
  await t('Le soir, Tom prépare la sortie avec Léa : il lui montre sa carte.', 2500);
  await mainSur(page, 'tom');
  await F.toucher(page, await F.centre(page, T.locator('button[aria-label="Partager ma position ou ma carte"]')), 900);
  await t('Partages › Montrer ma carte, puis Léa.', 600);
  await F.toucher(page, await F.centre(page, T.locator('button[aria-label="Montrer ma carte"]')), 1200);
  const vers = T.locator('button[aria-label="Montrer ma carte à Léa"]');
  await F.toucher(page, await F.centre(page, vers), 300);
  await floup(page, `data:image/jpeg;base64,${vignette}`);
  await page.waitForTimeout(800);

  // Chez Léa, la proposition arrive comme la notification du téléphone (le navigateur n'en a pas : le film la pose).
  const r = await fetch(`${DEMO.adresse}/buddies/sync`, { method: 'POST', headers: { Authorization: `Bearer ${DEMO.comptes.lea.jeton}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ops: [], depuis: null }) });
  const m = (await r.json()).messages.filter((x) => x.nature === 'carte').at(-1);
  if (!m) throw new Error('pas de message « carte » chez Léa');
  await cadre(page, 'lea').evaluate((x) => window.__demoCarte?.({ type: 'carte', message: x.id, groupe: x.groupe ?? undefined, sortie: x.sortie ?? undefined, de: 'Tom', titre: 'Col Claire' }), m);
  await t('Chez Léa : « Tom montre sa carte ». Suivre.', 900);
  await mainSur(page, 'lea');
  await F.toucher(page, await F.centre(page, L.getByRole('button', { name: 'Suivre' })), 2500);

  // Tom va au Col Claire : la carte de Léa suit.
  await t('Tout ce que Tom fait sur sa carte, Léa le voit.', 600);
  await mainSur(page, 'tom');
  await F.toucher(page, await F.centre(page, T.locator('button[aria-label="Rechercher un lieu"]')), 600);
  await page.keyboard.type('col claire', { delay: 90 });
  await page.waitForTimeout(3500);
  const lieu = T.locator('li, button').filter({ hasText: /col claire/i }).filter({ hasNotText: /topo ·|sortie ·/ }).first();
  await F.toucher(page, await F.centre(page, lieu), 4000);
  // Un glissé et un zoom, suivis chez Léa.
  await F.va(page, { x: 200, y: HAUT + 450 }, 400);
  await page.mouse.down(); await page.mouse.move(150, HAUT + 380, { steps: 25 }); await page.mouse.up();
  await page.waitForTimeout(1500);
  // Après la loupe, la carte est très près : on recule un peu pour voir le vallon et le col.
  for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, 220); await page.waitForTimeout(400); }
  await page.waitForTimeout(3500);

  // À la fin : Léa garde la zone hors ligne (Calques › Hors ligne, puis la zone, puis Ajouter).
  await t('Là-haut, pas de réseau : Léa garde la zone sur son téléphone. Calques › Hors ligne.', 900);
  await mainSur(page, 'lea');
  // Léa arrête de suivre pour pouvoir toucher sa carte.
  const arreter = L.locator('button[aria-label^="Arrêter de suivre la carte"]');
  if (await arreter.isVisible().catch(() => false)) await F.toucher(page, await F.centre(page, arreter), 1200);
  await F.toucher(page, await F.centre(page, L.locator('button[aria-label="Calques de la carte"]')), 1000);
  await F.toucher(page, await F.centre(page, L.locator('button[aria-label="Hors ligne : ce qui est gardé sur le téléphone"]')), 2000);
  await t('Un toucher sur la carte : la zone à garder.', 500);
  await F.toucher(page, { x: TEL.w + 170, y: HAUT + 420 }, 2500);
  const ajouter = L.getByRole('button', { name: /^Ajouter/ }).first();
  if (await ajouter.isVisible().catch(() => false)) {
    await t('Ajouter : les cartes de la zone sont téléchargées.', 500);
    await F.toucher(page, await F.centre(page, ajouter), 8000);
  } else F.note('hors ligne : pas de bouton Ajouter');
  await t('', 1000);
}

// 🚗 Acte 2, sur la route (Seb, 5/12) : la voiture de Tom avance sur la carte de Léa, puis Tom la gare au parking.
// La voiture « en route » vient d'une vitesse soutenue sur plusieurs minutes : le film envoie lui-même ces positions
// au serveur de démo, au nom de Tom, le long de la vraie route du Freney au Pont d'Arsine (itinéraire OSRM,
// © les contributeurs d'OpenStreetMap, e2e/demo/route-freney-arsine.json).
const ROUTE = JSON.parse(fs.readFileSync(path.join(__dirname, 'demo', 'route-freney-arsine.json'), 'utf8'));
async function opsTom(ops) {
  const r = await fetch(`${DEMO.adresse}/buddies/sync`, { method: 'POST', headers: { Authorization: `Bearer ${DEMO.comptes.tom.jeton}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ops, depuis: null }) });
  if (!r.ok) F.note(`sync Tom : ${r.status} ${(await r.text()).slice(0, 160)}`);
}
const uid = () => globalThis.crypto.randomUUID();

async function preparerVoiture(page, T, L, ctx) {
  // Léa regarde la vallée de la Romanche ; Tom est au Freney, prêt à partir.
  await L.locator('button[aria-label="Rechercher un lieu"]').click();
  await page.keyboard.type('La Grave', { delay: 30 });
  await page.waitForTimeout(3000);
  await L.locator('li, button').filter({ hasText: /^La Grave/ }).first().click().catch(() => F.note('voiture : La Grave introuvable'));
  await page.waitForTimeout(2500);
  await page.mouse.move(TEL.w + 180, HAUT + 420);
  for (let i = 0; i < 7; i++) { await page.mouse.wheel(0, 250); await page.waitForTimeout(300); }
  // La Grave un peu à droite : toute la route depuis Le Freney tient dans l'écran.
  await page.mouse.down(); await page.mouse.move(TEL.w + 260, HAUT + 420, { steps: 10 }); await page.mouse.up();
  await page.waitForTimeout(1500);
  await page.mouse.move(180, HAUT + 420);
  await ctx.grantPermissions(['geolocation']);
  await ctx.setGeolocation({ longitude: ROUTE[0][0], latitude: ROUTE[0][1], accuracy: 8 });
  // Tom : sa propre position au Freney (la recherche « Le Freney » tombait sur un lac).
  await T.locator('button[aria-label="Me localiser"]').click().catch(() => F.note('voiture : pas de Me localiser'));
  await page.waitForTimeout(3000);
}

// Un anneau orange autour de la voiture de Tom sur l'écran de Léa : elle est petite à cette échelle.
async function anneau(page, L) {
  const b = await L.locator('.bd-voiture-carte').last().boundingBox().catch(() => null);
  await page.evaluate((b) => {
    let a = document.getElementById('anneau');
    if (!a) {
      a = document.createElement('div'); a.id = 'anneau';
      a.style.cssText = 'position:absolute;width:64px;height:64px;border:5px solid #ff8c1a;border-radius:50%;pointer-events:none;z-index:50;transition:left .35s linear,top .35s linear;box-shadow:0 0 12px #ff8c1a';
      document.body.append(a);
    }
    a.style.display = b ? 'block' : 'none';
    if (b) { a.style.left = `${b.x + b.width / 2 - 37}px`; a.style.top = `${b.y + b.height / 2 - 37}px`; }
  }, b && b.width ? b : null);
  return b;
}

async function scèneVoiture(page, T, L, ctx) {
  const t = (s, ms) => F.texte(page, s, ms);
  await t('Samedi matin, Tom prend la route. Il partage sa position avec la bande.', 1500);
  await mainSur(page, 'tom');
  await F.toucher(page, await F.centre(page, T.locator('button[aria-label="Partager ma position ou ma carte"]')), 900);
  await F.toucher(page, await F.centre(page, T.locator('button[aria-label="Partager ma position"]')), 1200);
  await F.toucher(page, await F.centre(page, T.locator('button[aria-label="Partager ma position avec Ski de rando"]')), 1500);
  await t('Sur la carte de Léa, la voiture de Tom avance : elle sait quand il arrive.', 300);
  await mainSur(page, 'lea');
  await F.main(page, false);
  for (const q of ['tom', 'lea']) await cadre(page, q)?.evaluate(() => window.__film?.main(false)).catch(() => {});
  for (let i = 0; i < ROUTE.length; i += 2) {
    const [lon, lat] = ROUTE[i];
    await opsTom([{ id: uid(), type: 'position', groupe: DEMO.groupe, lat, lon, alt: null, prise_le: Date.now(), en_voiture: true, t: Date.now() }]);
    await ctx.setGeolocation({ longitude: lon, latitude: lat, accuracy: 8 });
    await page.waitForTimeout(420);
    await anneau(page, L);
  }
  const [lon, lat] = ROUTE.at(-1);
  await opsTom([{ id: uid(), type: 'position', groupe: DEMO.groupe, lat, lon, alt: null, prise_le: Date.now(), en_voiture: true, t: Date.now() }]);
  await page.waitForTimeout(2500);
  // Au parking : Tom gare sa voiture, Léa la voit garée.
  await ctx.setGeolocation({ longitude: lon, latitude: lat, accuracy: 8 });
  await t('Au parking du Pont d\'Arsine : Partages › Garer ma voiture ici.', 900);
  await mainSur(page, 'tom');
  await F.toucher(page, await F.centre(page, T.locator('button[aria-label="Me localiser"]')), 2500);
  // Position partagée : le bouton s'appelle « Partager (en cours) ».
  await F.toucher(page, await F.centre(page, T.locator('button[aria-label="Partager (en cours)"], button[aria-label="Partager ma position ou ma carte"]')), 900);
  await F.toucher(page, await F.centre(page, T.locator('button[aria-label="Garer ma voiture ici"]')), 1500);
  const avec = T.locator('button[aria-label="Partager ma voiture avec Ski de rando"]');
  if (await avec.isVisible().catch(() => false)) await F.toucher(page, await F.centre(page, avec), 1500);
  else F.note(`voiture : boutons ${(await cadre(page, 'tom').evaluate(() => [...document.querySelectorAll('button[aria-label]')].filter((b) => b.offsetParent).map((b) => b.getAttribute('aria-label')).join(' | ')))}`);
  const nom = T.locator('input[aria-label="Nom"]');
  if (await nom.isVisible().catch(() => false)) {
    await F.toucher(page, await F.centre(page, nom), 300);
    await page.keyboard.type('Parking du Pont d\'Arsine', { delay: 60 });
  }
  const partager = T.getByRole('button', { name: 'Partager', exact: true });
  if (await partager.isVisible().catch(() => false)) await F.toucher(page, await F.centre(page, partager), 3000);
  else F.note('voiture : pas de bouton Partager');
  await t('Chez Léa : la voiture de Tom, garée au parking, jusqu\'à ce soir.', 300);
  await page.evaluate(() => document.getElementById('anneau')?.remove());
  const garee = await L.locator('.bd-voiture-carte').last().boundingBox().catch(() => null);
  if (garee) {
    await page.mouse.move(garee.x + garee.width / 2, garee.y + garee.height / 2);
    for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -250); await page.waitForTimeout(450); }
  } else F.note('voiture : pas de voiture garée chez Léa');
  await page.waitForTimeout(1500);
  await anneau(page, L);
  await page.waitForTimeout(3500);
  await page.evaluate(() => document.getElementById('anneau')?.remove());
  await t('', 800);
}


// 📸 Acte 3, le soir (Seb, 5/12) : l'album et le film 3D, les dépenses, puis l'hébergement, jusqu'au refuge du Lauzet.
// Photos libres de Wikimedia Commons (jamais celles de Seb), trace GPX de la montée du topo, hébergements d'exemple
// (le relais IA est remplacé par une réponse fixe : aucun appel réel).
const ACTE3 = process.env.FILM_ACTE3 || '/home/srichard/DEV/mountaintest-demo';
const PHOTOS = ['1-photo4.jpg', '2-photo2.jpg', '3-photo1.jpg', '4-photo3.jpg'].map((f) => path.join(ACTE3, 'album', 'exif', f));
const GPX = path.join(ACTE3, 'trace', 'col-claire.gpx');
const LIEUX = { "Villar-d'Arêne": [6.3367, 45.0429], 'La Grave': [6.3063, 45.0459], 'le Lauzet': [6.46367, 45.01494], 'Le Chazelet': [6.2905, 45.0545] };
const HEBERGEMENTS = [
  { nom: 'Chalet 6 places (Airbnb)', type: 'chalet', prix_nuit: 165, adresse: 'Le Chazelet', url: 'https://www.airbnb.fr/', resume: 'Exemple de location entière, cuisine, poêle à bois.' },
  { nom: 'Hôtel face à la Meije (Booking)', type: 'hôtel', prix_nuit: 98, adresse: 'La Grave', url: 'https://www.booking.com/', resume: 'Exemple de chambre double, petit déjeuner.' },
  { nom: 'Gîte Gîtes de France', type: 'gîte', prix_nuit: 120, adresse: "Villar-d'Arêne", url: 'https://www.gites-de-france.com/', resume: 'Exemple de gîte pour 4, linge fourni.' },
  { nom: 'Gîte de groupe, dortoirs', type: 'gîte de groupe', prix_nuit: 26, adresse: 'La Grave', url: 'https://www.gites-refuges.com/', resume: 'Exemple : dortoirs de 6 à 10 places, demi-pension possible.' },
  { nom: 'Refuge du Lauzet', type: 'refuge', prix_nuit: null, adresse: 'le Lauzet', url: 'https://www.gites-refuges.com/', resume: 'Au Lauzet, près du col du Lautaret : dortoirs.' },
];
async function routesActe3(ctx) {
  // Le bouton « Chercher » attend un mot de passe du relais : un faux suffit, la réponse est fixe (route ci-dessous).
  await ctx.addInitScript(() => { try { if (!localStorage.getItem('CapacitorStorage.iaPassword')) localStorage.setItem('CapacitorStorage.iaPassword', 'demo-film'); } catch { /* */ } });
  await ctx.route(/\/ia\/hebergement$/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ hebergements: HEBERGEMENTS, conseil: 'Exemples pour le film.' }) }));
  await ctx.route(/data\.geopf\.fr\/geocodage\/completion/, (r) => {
    const q = new globalThis.URL(r.request().url()).searchParams.get('text') || '';
    const k = Object.keys(LIEUX).find((n) => q.toLowerCase().includes(n.toLowerCase()));
    const res = k ? [{ x: LIEUX[k][0] + (q.length % 7) * 0.0012, y: LIEUX[k][1] + (q.length % 5) * 0.0009, fulltext: k, kind: 'lieu-dit habité', names: [k] }] : [];
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: 'OK', results: res }) });
  });
}

let etape = 0;
async function photo(page, nom) {
  etape++;
  await page.screenshot({ path: path.join(DIR, `etape${String(etape).padStart(2, '0')}-${nom}.png`) }).catch(() => {});
}
async function labels(page, qui) {
  return (await cadre(page, qui).evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent)
    .map((b) => b.getAttribute('aria-label') || b.textContent.trim().slice(0, 30)).filter(Boolean).join(' | '))).slice(0, 1500);
}
// Un toucher dans un téléphone ; si le bouton manque, le journal dit ce qu'il y avait à l'écran.
async function touche(page, qui, loc, attente = 1000, nom = '') {
  await mainSur(page, qui);
  try {
    await F.toucher(page, await F.centre(page, loc), attente);
    return true;
  } catch (e) {
    F.note(`acte 3 : ${nom} introuvable chez ${qui} ; boutons : ${await labels(page, qui)}`);
    await photo(page, `manque-${nom}`);
    return false;
  }
}
async function ouvrirBuddies(page, X, qui) {
  if (!(await X.locator('button[aria-label="Album photo"]').isVisible().catch(() => false))) {
    await touche(page, qui, X.locator('button[aria-label="Buddies"]'), 1200, 'Buddies');
    const plus = X.locator('button[aria-label="Montrer les icônes"]');
    if (await plus.isVisible().catch(() => false)) await touche(page, qui, plus, 900, 'Montrer les icônes');
  }
}

async function scèneActe3(page, T, L) {
  const t = (s, ms) => F.texte(page, s, ms);
  // 1. L'album : Tom dépose ses photos, Léa les voit.
  await t('Le soir, l\'album de la sortie : chacun dépose ses photos.', 1500);
  await ouvrirBuddies(page, T, 'tom');
  await touche(page, 'tom', T.locator('button[aria-label="Album photo"]'), 1500, 'Album photo');
  await photo(page, 'albums');
  await touche(page, 'tom', T.getByText('Col Claire').first(), 1500, 'album Col Claire');
  await photo(page, 'album');
  const choix = page.waitForEvent('filechooser', { timeout: 8000 }).catch(() => null);
  await touche(page, 'tom', T.getByText(/Déposer mes photos/).first(), 300, 'Déposer');
  const fc = await choix;
  if (fc) await fc.setFiles(PHOTOS); else F.note('acte 3 : pas de choix de fichiers pour les photos');
  await page.waitForTimeout(6000);
  await photo(page, 'album-photos');
  await t('Chez Léa, les photos arrivent dans le même album.', 300);
  await ouvrirBuddies(page, L, 'lea');
  await touche(page, 'lea', L.locator('button[aria-label="Album photo"]'), 1500, 'Album photo Léa');
  await touche(page, 'lea', L.getByText('Col Claire').first(), 3500, 'album Col Claire Léa');
  await photo(page, 'album-lea');
  F.note(`acte 3, Tom après album : ${await labels(page, 'tom')}`);
  await fermerTout(page, T, 'tom'); await fermerTout(page, L, 'lea');

  // 2. Le film 3D : la trace de la journée (GPX), puis « Filmer un survol 3D de la trace ».
  await t('La trace de la journée en film 3D : Calques › Traces › Charger des traces.', 600);
  await touche(page, 'tom', T.locator('button[aria-label="Calques de la carte"]'), 900, 'Calques');
  await touche(page, 'tom', T.locator('button[aria-label="Tracer un parcours au doigt"]'), 1200, 'Traces');
  await touche(page, 'tom', T.getByText('📂 Charger des traces').first(), 1200, 'Charger des traces');
  const choixGpx = page.waitForEvent('filechooser', { timeout: 8000 }).catch(() => null);
  await touche(page, 'tom', T.getByText(/Ouvrir des fichiers/).first(), 300, 'Ouvrir des fichiers');
  const fg = await choixGpx;
  if (fg) await fg.setFiles(GPX); else F.note('acte 3 : pas de choix de fichier GPX');
  await page.waitForTimeout(4000);
  await photo(page, 'trace');
  const filmer3d = T.locator('button[aria-label="Filmer un survol 3D de la trace"]');
  if (!(await filmer3d.isVisible().catch(() => false))) F.note(`acte 3 : menu de trace absent ; boutons : ${await labels(page, 'tom')}`);
  await t('Filmer un survol 3D de la trace : les photos de la sortie y sont posées.', 400);
  await touche(page, 'tom', filmer3d, 2500, 'Filmer un survol');
  await photo(page, 'survol');
  await touche(page, 'tom', T.locator('button[aria-label="Filmer"]'), 1000, 'Filmer');
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(3000);
    if (await T.locator('button[aria-label="Revoir le film"], button[aria-label="Plein écran"]').first().isVisible().catch(() => false)) { F.note(`acte 3 : film 3D prêt en ${3 * (i + 1)} s`); break; }
    if (i === 3) await photo(page, 'survol-en-cours');
  }
  await photo(page, 'survol-fini');
  const ranger = T.getByText(/Album « Col Claire »|Ranger dans un album/).first();
  if (await ranger.isVisible().catch(() => false)) { await t('Le film rejoint l\'album de la sortie.', 300); await touche(page, 'tom', ranger, 2000, 'Ranger'); }
  await fermerTout(page, T, 'tom');

  // 3. Les dépenses : Buddy count de la sortie.
  await t('Les dépenses : Buddies › Dépenses. Tom a payé l\'essence.', 600);
  await ouvrirBuddies(page, T, 'tom');
  await touche(page, 'tom', T.locator('button[aria-label="Buddy count"]'), 1500, 'Buddy count');
  await photo(page, 'count');
  for (const nom of [/Buddy count de sortie/, /^＋ Buddy count/]) {
    const b = T.getByText(nom).first();
    if (await b.isVisible().catch(() => false)) { await touche(page, 'tom', b, 1500, 'nouveau count'); break; }
  }
  await photo(page, 'count-2');
  await touche(page, 'tom', T.getByText(/＋ Dépense/).first(), 1200, 'Dépense');
  await photo(page, 'depense');
  const quoi = T.locator('input[placeholder^="Gîte, essence"]');
  if (await quoi.isVisible().catch(() => false)) { await touche(page, 'tom', quoi, 300, 'Quoi'); await page.keyboard.type('Essence et péage', { delay: 50 }); }
  const combien = T.getByLabel(/Combien/).first();
  if (await combien.isVisible().catch(() => false)) { await touche(page, 'tom', combien, 300, 'Combien'); await page.keyboard.type('46', { delay: 80 }); }
  await photo(page, 'depense-remplie');
  await touche(page, 'tom', T.getByRole('button', { name: 'Enregistrer' }).first(), 1500, 'Enregistrer');
  const equ = T.getByText('Équilibres').first();
  if (await equ.isVisible().catch(() => false)) await touche(page, 'tom', equ, 2500, 'Équilibres');
  await photo(page, 'equilibres');
  await t('Chez Léa aussi : elle sait ce qu\'elle doit à Tom.', 300);
  await ouvrirBuddies(page, L, 'lea');
  await touche(page, 'lea', L.locator('button[aria-label="Buddy count"]'), 2500, 'Buddy count Léa');
  await photo(page, 'count-lea');
  await fermerTout(page, T, 'tom'); await fermerTout(page, L, 'lea');

  // 4. L'hébergement : Airbnb, Booking, Gîtes de France, gîtes de groupe, refuges… jusqu'au refuge du Lauzet.
  await t('Et pour dormir ? Buddies › Logement : Airbnb, Booking, Gîtes de France, gîtes de groupe, refuges.', 900);
  await ouvrirBuddies(page, T, 'tom');
  await touche(page, 'tom', T.locator('button[aria-label="Hébergement"]'), 1500, 'Hébergement');
  await photo(page, 'heberg');
  const chercher1 = T.getByText(/Chercher un hébergement/).first();
  if (await chercher1.isVisible().catch(() => false)) await touche(page, 'tom', chercher1, 1500, 'Chercher un hébergement');
  const ville = T.locator('input[placeholder="ex. Chamonix"]');
  if (await ville.isVisible().catch(() => false)) {
    await touche(page, 'tom', ville, 300, 'Ville');
    await page.keyboard.press('Control+A'); await page.keyboard.type("Villar-d'Arêne", { delay: 50 });
    await cadre(page, 'tom').evaluate(() => {
      const champ = (txt) => [...document.querySelectorAll('label.field')].find((l) => l.textContent.startsWith(txt))?.querySelector('input,select');
      const pose = (el, v) => { if (!el) return; const d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value'); d.set.call(el, v); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
      pose(champ('Personnes'), '2'); pose(champ('Prix maxi'), '200'); pose(champ('Distance'), '20');
    });
  }
  await photo(page, 'heberg-form');
  await touche(page, 'tom', T.getByRole('button', { name: /🔍 Chercher$/ }).first(), 4000, 'Chercher');
  await photo(page, 'heberg-carte');
  const lauzet = T.locator('button[aria-label="Refuge du Lauzet"]');
  if (await lauzet.isVisible().catch(() => false)) {
    await t('Le refuge du Lauzet : Proposer à mes buddies.', 300);
    await touche(page, 'tom', lauzet, 1500, 'Lauzet');
    await touche(page, 'tom', T.getByText('👥 Proposer à mes buddies').first(), 1500, 'Proposer');
    await photo(page, 'proposer');
  } else F.note(`acte 3 : pas de marqueur Lauzet ; boutons : ${await labels(page, 'tom')}`);
}

async function fermerTout(page, X, qui) {
  for (let i = 0; i < 4; i++) {
    const croix = X.locator('button[aria-label="Fermer"], button[aria-label^="Fermer"]').last();
    if (!(await croix.isVisible().catch(() => false))) break;
    await croix.click({ timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(500);
  }
}

async function tourner() {
  fs.mkdirSync(DIR, { recursive: true });
  const brut = path.join(DIR, 'images');
  fs.rmSync(brut, { recursive: true, force: true });
  fs.mkdirSync(brut, { recursive: true });
  const nav = await chromium.launch(process.env.FILM_GPU ? { args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu'] } : {});
  const ctx = await nav.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  // Chaque téléphone a son compte (Tom ou Léa), connecté d'avance, sur le Col Claire.
  await ctx.addInitScript(({ d, claire, port }) => {
    if (location.pathname.includes('__deux') || location.port !== port) return;
    const qui = location.hostname === 'localhost' ? 'tom' : 'lea';
    const c = d.comptes[qui];
    localStorage.setItem('compte', JSON.stringify({ config: { logto: 'https://auth.demo.test', ressource: 'https://silvaplana.cloud/mountaintest-api', appId: 'demo' },
      refresh: 'demo', access: c.jeton, accessExp: Date.now() + 6 * 864e5, profil: c.profil }));
    if (!localStorage.getItem('derniereVue')) localStorage.setItem('derniereVue', JSON.stringify(qui === 'tom' ? { ...claire, zoom: 11.5 } : { lon: 5.93, lat: 45.19, zoom: 11 }));
    localStorage.setItem('iconesNiveau', '1');
    localStorage.setItem('activite', 'rando');
  }, { d: DEMO, claire: F.CLAIRE, port: PORT });
  await ctx.addInitScript(F.decor);
  // Rien ne part vers la prod des comptes (les adresses restées en dur dans l'appli).
  await ctx.route(/mountainbuddies\.silvaplana\.cloud\/(api|a\/)/, (r) => r.abort());
  await ctx.route(`${URL}/__deux.html`, (r) => r.fulfill({ contentType: 'text/html', body: SCENE_HTML }));
  if (SCENE === 'acte3') await routesActe3(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => F.note(`erreur page : ${e.message}`));
  await page.goto(`${URL}/__deux.html`);
  await page.waitForTimeout(6000);
  const T = page.frameLocator('#tom'), L = page.frameLocator('#lea');
  for (const f of [T, L]) {
    await f.getByRole('button', { name: "C'est parti" }).click({ timeout: 4000 }).catch(() => {});
    await f.locator('button.acc-plus-tard').click({ timeout: 1500 }).catch(() => {});
  }
  // « Tes affaires sont revenues » (première synchro) : refermé avant de filmer.
  for (const f of [T, L]) await f.getByText('Toucher pour fermer').click({ timeout: 2500 }).catch(() => {});
  await page.waitForTimeout(1500);
  await page.mouse.move(200, HAUT + 400);
  if (SCENE === 'voiture') await preparerVoiture(page, T, L, ctx);
  // La vignette du « floup » : prise avant de filmer (une capture découpée passerait dans le film).
  const vignette = (await page.screenshot({ type: 'jpeg', quality: 80, clip: { x: 0, y: HAUT, width: TEL.w, height: TEL.h } })).toString('base64');
  const cam = await F.camera(page, brut);
  try {
    if (SCENE === 'lea') await scèneLea(page, T, L, vignette);
    if (SCENE === 'voiture') await scèneVoiture(page, T, L, ctx);
    if (SCENE === 'acte3') await scèneActe3(page, T, L, ctx);
  } catch (e) {
    F.note(`ÉCHEC : ${e.message}`);
    await page.screenshot({ path: path.join(DIR, 'echec.png') }).catch(() => {});
  }
  await cam.stop();
  await nav.close();
  F.note(`${cam.images.length} images`);
  if (cam.images.length > 1) F.monter(cam.images, brut, path.join(DIR, 'pilote.mp4'));
  fs.rmSync(brut, { recursive: true, force: true });
  fs.writeFileSync(path.join(DIR, 'journal.txt'), F.log.join('\n') + '\n');
}

tourner().catch((e) => { console.error(e); process.exit(1); });
