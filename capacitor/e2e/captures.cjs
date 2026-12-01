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
  { nom: 'vue-de-haut', lon: 4.5, lat: 44.5, zoom: 5.5, serveur: /data\.geopf\.fr/ },
];

async function capture(navigateur, e) {
  const ctx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR' });
  await ctx.addInitScript((v) => localStorage.setItem('derniereVue', JSON.stringify(v)), { lon: e.lon, lat: e.lat, zoom: e.zoom });
  const page = await ctx.newPage();
  let tuiles = 0;
  page.on('response', (r) => {
    if (e.serveur.test(r.url()) && r.status() === 200 && (r.headers()['content-type'] || '').startsWith('image/')) tuiles++;
  });
  await page.goto(URL, { waitUntil: 'load' });
  // Écran « Mon compte » à la première ouverture : « Plus tard ». Panneau d'accueil : caché pour la capture.
  await page.locator('button.acc-plus-tard').click({ timeout: 10_000 }).catch(() => {});
  await page.addStyleTag({ content: '.accueil-voile{display:none!important}' });
  for (let t = 0; t < 30 && tuiles < 6; t++) await page.waitForTimeout(1000);
  await page.waitForTimeout(4000); // le reste des tuiles et le fondu
  await page.screenshot({ path: path.join(DIR, `${e.nom}.png`) });
  await ctx.close();
  return tuiles;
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
  await navigateur.close();
  if (vides.length) {
    console.error(`Carte vide : ${vides.join(', ')}`);
    process.exit(1);
  }
})();
