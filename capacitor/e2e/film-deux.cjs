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
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 250); await page.waitForTimeout(300); }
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
