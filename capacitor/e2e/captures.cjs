// Captures réelles de la carte, lancées par GitHub (qui a Internet, contrairement au cloud de Claude).
// Pour chaque endroit : ouvre l'appli web (vite preview) au format téléphone, attend les tuiles du fournisseur
// du pays, prend une capture. Échoue si un fournisseur n'a renvoyé aucune tuile (carte vide).
// Usage : node e2e/captures.cjs http://localhost:4173/ captures/
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const URL = process.argv[2] || 'http://localhost:4173/';
const DIR = process.argv[3] || 'captures';

/** Endroit, vue (centre, zoom) et serveur de tuiles attendu. */
const ENDROITS = [
  { nom: 'france-ecrins', lon: 6.3576, lat: 44.9232, zoom: 14, serveur: /data\.geopf\.fr/ },
  { nom: 'suisse-zermatt', lon: 7.7491, lat: 46.0207, zoom: 14, serveur: /wmts\.geo\.admin\.ch/ },
  { nom: 'espagne-panticosa', lon: -0.3207, lat: 42.769, zoom: 14, serveur: /ign\.es/ },
  { nom: 'italie-courmayeur', lon: 6.9733, lat: 45.7967, zoom: 14, serveur: /opentopomap\.org/ },
  { nom: 'frontiere-montgenevre', lon: 6.735, lat: 44.935, zoom: 13, serveur: /opentopomap\.org/ },
  { nom: 'baviere-zugspitze', lon: 10.985, lat: 47.421, zoom: 14, serveur: /bayernwolke\.de/ },
  { nom: 'autriche-stubai', lon: 11.18, lat: 47.03, zoom: 14, serveur: /opentopomap\.org/ },
  { nom: 'allemagne-feldberg', lon: 8.0042, lat: 47.8741, zoom: 14, serveur: /opentopomap\.org/ },
  { nom: 'munich', lon: 11.575, lat: 48.137, zoom: 15, serveur: /bayernwolke\.de/ },
  { nom: 'innsbruck', lon: 11.393, lat: 47.269, zoom: 15, serveur: /opentopomap\.org/ },
  { nom: 'innsbruck-z17', lon: 11.393, lat: 47.269, zoom: 17, serveur: /opentopomap\.org/ },
  // En zoomant au-dessus de la Bavière et du Tyrol : jamais blanc entre le Plan IGN et les cartes des pays.
  ...[5.5, 6, 6.5, 7, 8, 10].map((zoom) => ({ nom: `zoom-${zoom}`, lon: 11.4, lat: 47.7, zoom, serveur: /geopf\.fr|bayernwolke\.de|opentopomap\.org/ })),
  { nom: 'vue-de-haut', lon: 4.5, lat: 44.5, zoom: 5.5, serveur: /data\.geopf\.fr/ },
];

async function capture(navigateur, e) {
  const ctx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR' });
  await ctx.addInitScript((v) => localStorage.setItem('derniereVue', JSON.stringify(v)), { lon: e.lon, lat: e.lat, zoom: e.zoom });
  const page = await ctx.newPage();
  let tuiles = 0, erreurs = 0, pages = 0;
  const planIgn = {};
  page.on('requestfailed', (r) => { if (e.serveur.test(r.url()) && erreurs++ < 3) console.log(`${e.nom} : échec ${r.failure()?.errorText} ${r.url()}`); });
  page.on('console', (m) => { if (m.type() === 'error' && (erreurs++ < 3 || e.nom.startsWith('zoom-'))) console.log(`${e.nom} : console ${m.text().slice(0, 200)}`); });
  page.on('response', (r) => {
    const ign = /PLANIGNV2.*TILEMATRIX=(\d+)/.exec(r.url());
    const otm = /opentopomap\.org\/(\d+)\//.exec(r.url());
    if (otm && e.nom.startsWith('zoom-')) planIgn[`OTM z${otm[1]} ${r.status()}`] = (planIgn[`OTM z${otm[1]} ${r.status()}`] || 0) + 1;
    if (ign && e.nom.startsWith('zoom-')) planIgn[`z${ign[1]} ${r.status()}`] = (planIgn[`z${ign[1]} ${r.status()}`] || 0) + 1;
    if (r.status() >= 400 && pages++ < 4) console.log(`${e.nom} : ${r.status()} ${r.url().slice(0, 160)}`);
    if (e.serveur.test(r.url()) && r.status() === 200 && (r.headers()['content-type'] || '').startsWith('image/')) tuiles++;
  });
  await page.goto(URL, { waitUntil: 'load' });
  // Écran « Mon compte » à la première ouverture : « Plus tard ». Panneau d'accueil : caché pour la capture.
  await page.locator('button.acc-plus-tard').click({ timeout: 10_000 }).catch(() => {});
  await page.addStyleTag({ content: '.accueil-voile{display:none!important}' });
  for (let t = 0; t < 30 && tuiles < 6; t++) await page.waitForTimeout(1000);
  await page.waitForTimeout(e.nom.startsWith('zoom-') ? 15000 : 4000); // le reste des tuiles et le fondu
  await page.screenshot({ path: path.join(DIR, `${e.nom}.png`) });
  if (Object.keys(planIgn).length) console.log(`${e.nom} : Plan IGN ${JSON.stringify(planIgn)}`);
  await ctx.close();
  return tuiles;
}

/**
 * Barres des ombres et de la météo, bulle du lieu de la loupe (maquettes/panneaux-discrets) : vraies captures aux Écrins,
 * avec le vrai relief et la vraie météo. Ne fait pas échouer le test (seules les cartes vides le font).
 */
async function panneaux(navigateur) {
  const ctx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR' });
  await ctx.addInitScript(() => localStorage.setItem('derniereVue', JSON.stringify({ lon: 6.3576, lat: 44.9232, zoom: 14 })));
  // Relief IGN : sur le téléphone, la requête passe par le natif ; dans un navigateur, l'IGN ne répond pas aux
  // requêtes d'une autre origine (CORS). Playwright la fait lui-même et ajoute l'autorisation.
  let vus = 0;
  await ctx.route(/data\.geopf\.fr\/wms-r/, async (r) => {
    const rep = await r.fetch();
    if (vus++ < 2) console.log(`Relief : ${rep.status()} ${rep.headers()['content-type']} ${(await rep.body()).length} octets`);
    await r.fulfill({ response: rep, headers: { ...rep.headers(), 'access-control-allow-origin': '*' } });
  });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') console.log(`Console : ${m.text().slice(0, 200)}`); });
  const cap = (nom) => page.screenshot({ path: path.join(DIR, `panneaux-${nom}.png`) });
  const appui = async (label, ms = 700) => { await page.click(`button[aria-label="${label}"]`); await page.waitForTimeout(ms); };
  await page.goto(URL, { waitUntil: 'load' });
  await page.locator('button.acc-plus-tard').click({ timeout: 10_000 }).catch(() => {});
  await page.addStyleTag({ content: '.accueil-voile{display:none!important}' });
  await page.waitForTimeout(6000);
  await appui('Toutes les icônes');
  await appui('Calques de la carte');
  await appui('Ombres du relief', 1500);
  await cap('1-ombres-calcul');
  // Fin du calcul : plus de cercle qui tourne autour de ▶.
  await page.waitForSelector('.shade-bar .rond-barre.calcul', { state: 'detached', timeout: 90_000 }).catch(() => {});
  await appui('Ajouter les mots', 400); await appui('Ranger les icônes'); // replie la colonne
  await cap('2-ombres');
  await appui('Toutes les icônes');
  await appui('Météo et météo montagne', 6000);
  await appui('Ajouter les mots', 400); await appui('Ranger les icônes');
  await cap('3-ombres-meteo');
  // Un panneau du bas (comme la messagerie descendue) : les barres montent au-dessus et le suivent.
  await page.evaluate(() => { const d = document.createElement('section'); d.className = 'trace-menu'; d.style.height = '300px'; d.textContent = 'Panneau du bas (essai)'; document.querySelector('.app').appendChild(d); });
  await page.waitForTimeout(800);
  await cap('4-au-dessus-du-panneau');
  await page.evaluate(() => document.querySelector('.trace-menu').remove());
  await appui('Fermer la météo');
  await appui('Fermer les ombres');
  await appui('Toutes les icônes');
  await appui('Rechercher un lieu', 500);
  await page.fill('input[placeholder^="Ville"]', 'Ailefroide');
  await page.getByText('Ailefroide, 05290').first().click({ timeout: 15_000 });
  await page.waitForTimeout(5000);
  await cap('5-lieu-bulle');
  await ctx.close();
}

/**
 * ⛷ Camptocamp en Italie (Seb, 3/12) : vraies réponses de l'API (gardées en JSON pour vérifier la lecture de l'appli),
 * puis captures de la liste des sorties en Vallée d'Aoste, d'une fiche Camptocamp et de la carte des topos.
 * Ne fait pas échouer le test.
 */
async function skiItalie(navigateur) {
  const d = path.join(DIR, 'c2c-ski');
  fs.mkdirSync(d, { recursive: true });
  const R = 6378137;
  const merc = (lon, lat) => [R * lon * Math.PI / 180, R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))];
  const bbox = (b) => [...merc(b[0], b[1]), ...merc(b[2], b[3])].map(Math.round).join(',');
  const aoste = [6.8, 45.46, 7.95, 45.99];
  const jour = (t) => new Date(t).toISOString().slice(0, 10);
  const lire = async (nom, url) => {
    const r = await fetch(url);
    const j = await r.json();
    fs.writeFileSync(path.join(d, `${nom}.json`), JSON.stringify(j, null, 1));
    console.log(`Camptocamp ${nom} : ${r.status}, ${j.documents ? `${j.documents.length} sur ${j.total}` : 'fiche'} ${url}`);
    return j;
  };
  const so = await lire('sorties-aoste', `https://api.camptocamp.org/outings?act=skitouring&bbox=${bbox(aoste)}&date=${jour(Date.now() - 30 * 86400_000)},${jour(Date.now())}&pl=fr&limit=100`);
  const it = await lire('itis-aoste', `https://api.camptocamp.org/routes?act=skitouring&bbox=${bbox(aoste)}&pl=fr&limit=100&offset=0`);
  if (so.documents?.[0]) await lire('sortie', `https://api.camptocamp.org/outings/${so.documents[0].document_id}?l=fr`);
  if (it.documents?.[0]) await lire('iti', `https://api.camptocamp.org/routes/${it.documents[0].document_id}?l=fr`);

  const ctx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR' });
  await ctx.addInitScript(() => {
    localStorage.setItem('derniereVue', JSON.stringify({ lon: 7.2, lat: 45.75, zoom: 11 }));
    localStorage.setItem('skitourMassifs', JSON.stringify(["Vallée d'Aoste"]));
    localStorage.setItem('skitourTexteJours', '30');
  });
  // Le navigateur sans écran de Playwright est refusé par Camptocamp (403) : la page reçoit les vraies réponses
  // lues juste au-dessus (sorties et itinéraires de la Vallée d'Aoste, une fiche de chaque).
  const reponses = { sorties: so, sortie: so.documents?.[0] ? JSON.parse(fs.readFileSync(path.join(d, 'sortie.json'), 'utf8')) : null,
    itis: it, iti: it.documents?.[0] ? JSON.parse(fs.readFileSync(path.join(d, 'iti.json'), 'utf8')) : null };
  await ctx.route(/api\.camptocamp\.org/, (r) => {
    const p = new globalThis.URL(r.request().url()).pathname;
    const body = /^\/outings\/\d+/.test(p) ? reponses.sortie : p === '/outings' ? reponses.sorties
      : /^\/routes\/\d+/.test(p) ? reponses.iti : p === '/routes' ? reponses.itis : null;
    return body ? r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) })
      : r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' });
  });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') console.log(`Ski Italie, console : ${m.text().slice(0, 200)}`); });
  const cap = (nom) => page.screenshot({ path: path.join(DIR, `ski-italie-${nom}.png`) });
  await page.goto(URL, { waitUntil: 'load' });
  await page.locator('button.acc-plus-tard').click({ timeout: 10_000 }).catch(() => {});
  await page.addStyleTag({ content: '.accueil-voile{display:none!important}' });
  await page.waitForTimeout(4000);
  await page.click('button[aria-label="Toutes les icônes"]').catch(() => {});
  await page.waitForTimeout(700);
  await page.click('button[aria-label^="Sorties ski"]');
  await page.waitForSelector('.ski-src', { timeout: 30_000 }).catch(() => console.log('Ski Italie : aucune sortie Camptocamp dans la liste'));
  await page.waitForTimeout(1500);
  await cap('1-liste');
  await page.locator('tr', { has: page.locator('.ski-src') }).first().click();
  await page.waitForTimeout(5000);
  await cap('2-fiche');
  await page.locator('.ailleurs').scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(500);
  await cap('3-ailleurs');
  await page.click('text=← Liste').catch(() => {});
  await page.getByRole('tab', { name: /Carte topos/ }).click();
  await page.waitForTimeout(12000);
  await cap('4-carte-topos');
  await ctx.close();
}

/**
 * Relief 3D hors de France (Seb, 5/12) : vue 3D aux Écrins (IGN, référence), à Zermatt (swissALTI3D), au Stubai
 * (relief mondial), à la frontière franco-italienne ; puis les ombres à Zermatt. Compte les tuiles de relief reçues
 * de chaque source. Ne fait pas échouer le test.
 */
async function relief3d(navigateur) {
  const lieux = [
    { nom: 'ecrins', lon: 6.3576, lat: 44.9232, zoom: 13 },
    { nom: 'zermatt', lon: 7.70, lat: 46.0, zoom: 13 },
    { nom: 'stubai', lon: 11.18, lat: 47.03, zoom: 13 },
    { nom: 'montgenevre', lon: 6.735, lat: 44.935, zoom: 12.5 },
  ];
  for (const l of lieux) await relief3dLieu(navigateur, l).catch((e) => console.log(`Relief 3D ${l.nom} : ${e.message.split('\n')[0]}`));
}

async function relief3dLieu(navigateur, l) {
  {
    const ctx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR' });
    await ctx.addInitScript((v) => localStorage.setItem('derniereVue', JSON.stringify(v)), { lon: l.lon, lat: l.lat, zoom: l.zoom });
    // Relief IGN : dans un navigateur, l'IGN refuse les requêtes d'une autre origine (CORS), comme dans panneaux().
    await ctx.route(/data\.geopf\.fr\/wms-r/, async (r) => {
      const rep = await r.fetch().catch(() => null);
      if (!rep) return r.abort();
      await r.fulfill({ response: rep, headers: { ...rep.headers(), 'access-control-allow-origin': '*' } });
    });
    const recu = {};
    const page = await ctx.newPage();
    page.on('response', (r) => {
      const u = r.url();
      const src = /data\.geopf\.fr\/wms-r/.test(u) ? 'IGN' : /3d\.geo\.admin\.ch/.test(u) ? 'swisstopo' : /elevation-tiles-prod/.test(u) ? 'mondial' : null;
      if (src) recu[`${src} ${r.status()}`] = (recu[`${src} ${r.status()}`] || 0) + 1;
    });
    page.on('requestfailed', (r) => { if (/3d\.geo\.admin\.ch|elevation-tiles-prod/.test(r.url())) recu[`échec ${r.failure()?.errorText}`] = (recu[`échec ${r.failure()?.errorText}`] || 0) + 1; });
    page.on('console', (m) => { if (m.type() === 'error') console.log(`Relief 3D ${l.nom}, console : ${m.text().slice(0, 200)}`); });
    const appui = async (label, ms = 700) => { await page.click(`button[aria-label="${label}"]`); await page.waitForTimeout(ms); };
    await page.goto(URL, { waitUntil: 'load' });
    await page.locator('button.acc-plus-tard').click({ timeout: 10_000 }).catch(() => {});
    await page.addStyleTag({ content: '.accueil-voile{display:none!important}' });
    await page.waitForTimeout(5000);
    await appui('Toutes les icônes');
    await appui('Calques de la carte');
    await appui('Vue 3D du relief', 12000);
    await page.screenshot({ path: path.join(DIR, `relief3d-${l.nom}.png`) });
    if (l.nom === 'zermatt') {
      // À plat, puis les ombres calculées sur le relief suisse.
      await appui('Vue 3D du relief', 1500);
      await page.locator('button[aria-label="Ombres du relief"]').evaluate((el) => el.click());
      await page.waitForTimeout(1500);
      await page.waitForSelector('.shade-bar .rond-barre.calcul', { state: 'detached', timeout: 90_000 }).catch(() => {});
      await page.waitForTimeout(2000);
      await page.screenshot({ path: path.join(DIR, 'relief3d-zermatt-ombres.png') });
    }
    console.log(`Relief 3D ${l.nom} : ${JSON.stringify(recu)}`);
    await ctx.close();
  }
}

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  const navigateur = await chromium.launch();
  const vides = [];
  for (const e of ENDROITS) {
    const n = await capture(navigateur, e);
    console.log(`${e.nom} : ${n} tuiles de ${e.serveur.source}`);
    if (n === 0) vides.push(e.nom);
  }
  await panneaux(navigateur).catch((e) => console.log(`Panneaux : ${e.message.split('\n')[0]}`));
  await skiItalie(navigateur).catch((e) => console.log(`Ski Italie : ${e.message.split('\n')[0]}`));
  await relief3d(navigateur).catch((e) => console.log(`Relief 3D : ${e.message.split('\n')[0]}`));
  await navigateur.close();
  if (vides.length) {
    console.error(`Carte vide : ${vides.join(', ')}`);
    process.exit(1);
  }
})();
