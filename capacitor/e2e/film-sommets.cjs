// Film de prise en main, scène « Sommets dans la caméra » (Seb, 5/12) : un téléphone au col du Lautaret, la caméra
// arrière remplacée par une vraie photo libre (fausse caméra de Chromium), la boussole simulée vers la Meije.
// Photo : « Col du Lautaret en direction de la Meije (septembre 2024) », Florian Pépellin, CC BY-SA 4.0,
// Wikimedia Commons. La vidéo (.y4m) est fabriquée à part (cadrée pour le champ de 67° de l'appli), donnée par FILM_CAMERA.
// Usage : FILM_CAMERA=chemin.y4m node e2e/film-sommets.cjs http://localhost:4174/ dossier/
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const F = require('./film.cjs');

const URL = process.argv[2] || 'http://localhost:4174/';
const DIR = process.argv[3] || 'film/sommets';
const VIDEO = process.env.FILM_CAMERA;
// Où la photo a été prise (EXIF de Commons) et vers où elle regarde (la Meije, ≈ 245°).
const ICI = { latitude: 45.041607, longitude: 6.421342, accuracy: 6 };
const CAP = 245;
const log = [];
const note = (s) => { console.log(s); log.push(s); };

async function tourner() {
  if (!VIDEO || !fs.existsSync(VIDEO)) throw new Error('FILM_CAMERA : vidéo .y4m introuvable');
  fs.mkdirSync(DIR, { recursive: true });
  const brut = path.join(DIR, 'images');
  fs.rmSync(brut, { recursive: true, force: true });
  fs.mkdirSync(brut, { recursive: true });
  const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${VIDEO}`];
  if (process.env.FILM_GPU) args.push('--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu');
  const nav = await chromium.launch({ args });
  const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR', timezoneId: 'Europe/Paris', colorScheme: process.env.FILM_CLAIR ? 'light' : 'dark',
    permissions: ['geolocation', 'camera'], geolocation: ICI });
  await ctx.addInitScript((v) => {
    localStorage.setItem('derniereVue', JSON.stringify(v));
    localStorage.setItem('iconesNiveau', '1');
    localStorage.setItem('activite', 'rando');
  }, { lon: ICI.longitude, lat: ICI.latitude, zoom: 13.5 });
  await ctx.addInitScript(F.decor);
  // Boussole : le téléphone tenu debout (beta 90°), la caméra vers CAP (alpha = 360 − cap).
  await ctx.addInitScript((cap) => {
    setInterval(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientationabsolute',
      { alpha: (360 - cap) % 360, beta: 90, gamma: 0, absolute: true })), 100);
  }, CAP);
  await ctx.route(/mountainbuddies\.silvaplana\.cloud\/(api|a\/)/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => note(`erreur page : ${e.message}`));
  await page.goto(URL, { waitUntil: 'load' });
  await page.locator('button.acc-plus-tard').click({ timeout: 8000 }).catch(() => {});
  await page.getByRole('button', { name: "C'est parti" }).click({ timeout: 3000 }).catch(() => {});
  await page.addStyleTag({ content: '.accueil-voile{display:none!important}' });
  await page.waitForTimeout(5000);
  // Une première ouverture, hors film : le relief à 50 km à la ronde est lu une fois (gardé ensuite).
  const ouvrir = async () => {
    await page.locator('button[aria-label="Calques de la carte"]').click();
    await page.waitForTimeout(800);
    await page.locator('button[aria-label="Nommer les sommets dans la caméra"]').click();
  };
  const pret = async (s) => {
    const t0 = Date.now();
    while (Date.now() - t0 < s * 1000) {
      if (await page.locator('.sommets-pilule').first().isVisible().catch(() => false)) return (Date.now() - t0) / 1000;
      await page.waitForTimeout(500);
    }
    return null;
  };
  await ouvrir();
  note(`première lecture du relief : ${await pret(240)} s`);
  await page.locator('button[aria-label="Fermer"]').first().click().catch(() => note('sommets : pas de croix'));
  await page.waitForTimeout(3000);
  // L'appli s'ouvre parfois sur la France entière : on se place au col (Me localiser), hors film.
  await page.locator('button[aria-label="Me localiser"]').click().catch(() => note('pas de bouton Me localiser'));
  await page.waitForTimeout(6000);
  await page.mouse.move(200, 600);

  const cam = await F.camera(page, brut);
  try {
    await page.waitForTimeout(500);
    await F.texte(page, 'Au retour, au col du Lautaret : quel est ce sommet ?', 2200);
    await F.texte(page, 'Calques › Sommets dans la caméra.', 300);
    await F.main(page, true);
    await F.toucher(page, 'button[aria-label="Calques de la carte"]', 900);
    await F.toucher(page, 'button[aria-label="Nommer les sommets dans la caméra"]', 300);
    await F.main(page, false);
    F.couper(true); // « Je lis le relief autour de toi » : coupé au montage (Seb, 6/12)
    note(`deuxième ouverture : noms en ${await pret(60)} s`);
    await page.waitForTimeout(800);
    F.couper(false);
    await F.texte(page, 'La caméra montre les sommets avec leur nom, leur altitude et leur distance.', 5500);
    const meije = page.locator('.sommets-pilule').filter({ hasText: /Meije|Doigt de Dieu/ }).first();
    if (await meije.isVisible().catch(() => false)) {
      await F.texte(page, 'Un toucher sur un nom : sa fiche.', 300);
      await F.main(page, true);
      await F.toucher(page, meije, 3500);
      const voir = page.getByRole('button', { name: 'Voir sur la carte' });
      if (await voir.isVisible().catch(() => false)) {
        await F.texte(page, 'Voir sur la carte : le sommet sur la carte.', 300);
        await F.toucher(page, voir, 4000);
      }
    } else note(`sommets : pas de Meije, noms : ${(await page.locator('.sommets-pilule').allInnerTexts()).join(' | ')}`);
    await F.texte(page, 'Photo : Florian Pépellin, CC BY-SA 4.0 (Wikimedia Commons).', 2500);
    await F.texte(page, '', 600);
  } catch (e) {
    note(`sommets : ${e.message.split('\n')[0]}`);
    await page.screenshot({ path: path.join(DIR, 'echec.png') }).catch(() => {});
  }
  await cam.stop();
  await nav.close();
  console.log(`${cam.images.length} images`);
  if (cam.images.length > 1) F.monter(cam.images, brut, path.join(DIR, 'pilote.mp4'));
  fs.writeFileSync(path.join(DIR, 'journal.txt'), log.join('\n') + '\n');
}

tourner().catch((e) => { console.error(e); process.exit(1); });
