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

/** Maquettes de l'étiquette de lieu (Seb, 2/12) : croix, étiquette à côté du point reliée par un trait, zooms. */
async function maquetteEtiquette(navigateur) {
  const ctx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR' });
  await ctx.addInitScript(() => localStorage.setItem('derniereVue', JSON.stringify({ lon: 3.52, lat: 43.97, zoom: 13 })));
  const page = await ctx.newPage();
  await page.goto(URL, { waitUntil: 'load' });
  await page.locator('button.acc-plus-tard').click({ timeout: 10_000 }).catch(() => {});
  await page.addStyleTag({ content: '.accueil-voile{display:none!important}' });
  await page.waitForTimeout(5000);
  await page.screenshot({ path: path.join(DIR, 'etiquette-debut.png') });
  await page.waitForTimeout(3000);
  await page.click('button[aria-label="Toutes les icônes"]');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(DIR, 'etiquette-debut2.png') });
  await page.click('button[aria-label="Rechercher un lieu"]', { timeout: 10_000 });
  await page.waitForTimeout(500);
  await page.fill('input[placeholder^="Ville"]', 'Arre');
  await page.waitForTimeout(3000);
  console.log('Résultats : ' + (await page.locator('body').innerText()).split('\n').filter((l) => /Arre/.test(l)).slice(0, 6).join(' | '));
  await page.getByText(/^Arre, 30/).first().click({ timeout: 15_000 });
  await page.waitForTimeout(6000);
  await page.screenshot({ path: path.join(DIR, 'etiquette-0-aujourdhui.png') });
  const CSS = `
    .lieu-bulle{visibility:hidden!important}
    #maq{position:absolute;inset:0;pointer-events:none;z-index:1;font-family:inherit}
    #maq .pt{position:absolute;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:var(--accent);border:3px solid #fff;box-shadow:0 1px 4px #0006;box-sizing:border-box}
    #maq svg.trait{position:absolute;left:0;top:0;overflow:visible}
    #maq .pill{position:absolute;display:flex;align-items:center;gap:4px;padding:4px;background:var(--bg);color:var(--fg);border-radius:28px;box-shadow:0 2px 8px #0005;font-size:17px;font-weight:600;white-space:nowrap}
    #maq .pill.pointe::after{content:'';position:absolute;left:50%;bottom:-8px;margin-left:-8px;border:8px solid transparent;border-bottom:0;border-top-color:var(--bg)}
    #maq .x{width:40px;height:48px;display:grid;place-items:center;color:var(--fg);opacity:.75}
    #maq .nom{padding-right:6px}
    #maq .go{height:48px;border-radius:24px;background:var(--accent);color:var(--on-accent);display:flex;align-items:center;gap:6px;padding:0 16px 0 12px;font-weight:700}
    #maq .mini{position:absolute;width:40px;height:40px;margin:-48px 0 0 -20px;border-radius:50%;background:var(--accent);color:var(--on-accent);display:grid;place-items:center;box-shadow:0 2px 6px #0006}
    #maq .mini::after{content:'';position:absolute;left:50%;bottom:-6px;margin-left:-6px;border:6px solid transparent;border-bottom:0;border-top-color:var(--accent)}`;
  await page.addStyleTag({ content: CSS });
  const pointLieu = () => page.evaluate(() => {
    const r = document.querySelector('.lieu-bulle').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.bottom + 9 };
  });
  const dessiner = (mode) => page.evaluate((mode) => {
    document.getElementById('maq')?.remove();
    const r = document.querySelector('.lieu-bulle').getBoundingClientRect();
    const px = r.left + r.width / 2, py = r.bottom + 9;
    const carte = document.querySelector('.maplibregl-map');
    const c = carte.getBoundingClientRect();
    const x = px - c.left, y = py - c.top;
    const d = document.createElement('div'); d.id = 'maq';
    const losange = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.5 21.5 12 12 21.5 2.5 12z"/><path d="M9 15v-3.5h6M12.5 9 15 11.5 12.5 14"/></svg>';
    const croix = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    const pill = `<div class="x">${croix}</div><span class="nom">Arre</span><div class="go">${losange}Y aller</div>`;
    if (mode === 'surpoint') {
      d.innerHTML = `<div class="pill pointe">${pill}</div>`;
      document.body.appendChild(d); carte.appendChild(d);
      const p = d.firstChild; p.style.left = (x - p.offsetWidth / 2) + 'px'; p.style.top = (y - 9 - p.offsetHeight) + 'px';
    } else if (mode === 'replie') {
      d.innerHTML = `<div class="mini" style="left:${x}px;top:${y}px">${losange}</div><div class="pt" style="left:${x}px;top:${y}px"></div>`;
      carte.appendChild(d);
    } else {
      d.innerHTML = `<svg class="trait" width="1" height="1"><line stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round"/></svg><div class="pill">${pill}</div><div class="pt" style="left:${x}px;top:${y}px"></div>`;
      carte.appendChild(d);
      const p = d.querySelector('.pill'); const w = p.offsetWidth, h = p.offsetHeight;
      // Côté libre : au-dessus à droite, sinon à gauche (colonne d'icônes à droite), sinon en dessous.
      // Au-dessus du point, décalée sur le côté libre, jamais sous la colonne d'icônes ni hors de l'écran.
      const droite = c.width - 72; let bx = x + 16, by = y - 52 - h;
      if (bx + w > droite) bx = x - 16 - w;
      bx = Math.max(8, Math.min(bx, droite - w));
      if (by < 70) by = y + 52;
      p.style.left = bx + 'px'; p.style.top = by + 'px';
      const ax = Math.max(bx + 28, Math.min(x, bx + w - 28)), ay = by > y ? by : by + h;
      const l = d.querySelector('line'); l.setAttribute('x1', x); l.setAttribute('y1', y); l.setAttribute('x2', ax); l.setAttribute('y2', ay);
    }
  }, mode);
  const cap = async (nom, mode) => { console.log('Échelle ' + nom + ' : ' + (await page.locator('.maplibregl-ctrl-scale').innerText().catch(() => '?'))); await dessiner(mode); await page.waitForTimeout(300); await page.screenshot({ path: path.join(DIR, `etiquette-${nom}.png`) }); };
  const zoomer = async (crans) => {
    const p = await pointLieu();
    await page.mouse.move(p.x, p.y);
    for (let i = 0; i < Math.abs(crans); i++) { await page.mouse.wheel(0, crans > 0 ? -300 : 300); await page.waitForTimeout(500); }
    await page.waitForTimeout(6000);
  };
  await cap('1-sur-le-point', 'surpoint');
  await cap('2-a-cote', 'acote');
  await zoomer(4);
  await cap('3-a-cote-zoom-pres', 'acote');
  await zoomer(-9);
  await cap('4-a-cote-zoom-loin', 'acote');
  await cap('5-replie-zoom-loin', 'replie');
  await zoomer(-5);
  await cap('6-replie-tres-loin', 'replie');
  await ctx.close();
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
  await maquetteEtiquette(navigateur).catch((e) => console.log(`Maquette : ${e.message.split('\n')[0]}`));
  await panneaux(navigateur).catch((e) => console.log(`Panneaux : ${e.message.split('\n')[0]}`));
  await navigateur.close();
  if (vides.length) {
    console.error(`Carte vide : ${vides.join(', ')}`);
    process.exit(1);
  }
})();
