// Captures pour l'animation « Préparer ta sortie à plusieurs » (version longue, Seb 1/12) :
// deux couloirs (Davin, Col Claire), le 23 avril. Lancé par GitHub (le cloud de Claude n'a pas les tuiles IGN).
// Pour chaque couloir : écrans entiers (loupe → topo → carte) puis la carte seule (fond, pentes,
// ombres de 9 h à 13 h, 3D, parking). Usage : node e2e/vitrine-couloirs.cjs http://localhost:4173/ dossier/
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const URL = process.argv[2] || 'http://localhost:4173/';
const DIR = process.argv[3] || 'vitrine';
const JOUR = '2027-04-23';
const R = 6378137;
const lonLat = (x, y) => ({ lon: (x / R) * 180 / Math.PI, lat: (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180 / Math.PI });

// Coordonnées Web Mercator (camptocamp, itinéraires 46855 et 46685).
const COULOIRS = [
  { nom: 'davin', cherche: 'davin', topo: /davin/i, depart: 'Col des Prés les Fonts, Couloir Davin', vue: { ...lonLat(718850, 5616550), zoom: 12.8 }, detail: { ...lonLat(717550, 5615650), zoom: 13.6 }, parking: { ...lonLat(720700, 5619250), zoom: 14.6 } },
  { nom: 'claire', cherche: 'col claire', topo: /claire/i, depart: 'Col Claire, versant Nord', vue: { ...lonLat(707050, 5623800), zoom: 12.6 }, detail: { ...lonLat(705850, 5622050), zoom: 13.8 }, parking: { ...lonLat(708400, 5626300), zoom: 14.6 } },
];

const log = [];
const note = (s) => { console.log(s); log.push(s); };
const CARTE_SEULE = 'body *{visibility:hidden!important} .maplibregl-canvas{visibility:visible!important}';

async function ouvrir(nav, vue, w, h) {
  const ctx = await nav.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  // Icônes visibles (marche 1 : icônes seules), sinon tout est rangé derrière la flèche.
  await ctx.addInitScript((v) => { localStorage.setItem('derniereVue', JSON.stringify(v)); localStorage.setItem('iconesNiveau', '1'); }, vue);
  const page = await ctx.newPage();
  // Relief IGN (ombres, 3D) : on note les réponses qui ne sont pas 200, pour comprendre un « relief indisponible ».
  page.on('response', (r) => { if (/wms-r/.test(r.url()) && r.status() !== 200) note(`relief HTTP ${r.status()} ${r.url().slice(0, 160)}`); });
  page.on('requestfailed', (r) => { if (/wms-r/.test(r.url())) note(`relief échec ${r.failure()?.errorText} ${r.url().slice(0, 160)}`); });
  await page.goto(URL, { waitUntil: 'load' });
  await page.locator('button.acc-plus-tard').click({ timeout: 10_000 }).catch(() => {});
  await page.addStyleTag({ content: '.accueil-voile{display:none!important}' });
  await page.waitForTimeout(8000);
  return { ctx, page };
}

async function boutons(page) {
  return page.$$eval('button', (bs) => bs.filter((b) => b.offsetParent).map((b) => (b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 40)).join(' | '));
}

async function ecrans(nav, c, dir) {
  // Téléphone entier : la loupe, le topo, puis la carte.
  const { ctx, page } = await ouvrir(nav, c.vue, 390, 844);
  const shot = (n) => page.screenshot({ path: path.join(dir, `ecran-${n}.png`) });
  try {
    await shot('1-carte');
    note(`[${c.nom}] boutons : ${await boutons(page)}`);
    await page.locator('button[aria-label="Rechercher un lieu"]').click({ timeout: 10_000 });
    await page.waitForTimeout(800);
    await page.keyboard.type(c.cherche, { delay: 120 });
    await page.waitForTimeout(6000);
    await shot('2-loupe');
    const lignes = await page.$$eval('li, button', (els) => els.filter((e) => e.offsetParent).map((e) => e.textContent.trim().replace(/\s+/g, ' ').slice(0, 80)));
    note(`[${c.nom}] résultats : ${lignes.filter((l) => /topo|claire|davin/i.test(l)).join(' || ')}`);
    // Les courses Skitour arrivent par le relais, un peu après les lieux : on attend leur compteur, puis on ouvre ce filtre.
    const courses = page.locator('button[aria-label="Courses skitour"]');
    for (let i = 0; i < 20 && !(await courses.locator('small').count()); i++) await page.waitForTimeout(1000);
    await courses.click();
    await page.waitForTimeout(1500);
    await shot('2b-loupe-courses');
    // Le topo lui-même (pas une sortie qui le cite : récits et photos des sorties restent à leurs auteurs).
    const topo = page.locator('li, button').filter({ hasText: c.depart }).filter({ hasText: /topo ·/ }).filter({ hasNotText: /sortie ·/ }).last();
    await topo.click({ timeout: 10_000 });
    await page.waitForTimeout(8000);
    // Parfois c'est la dernière sortie qui s'ouvre : on passe par son lien « Topo associé ».
    if (await page.getByText('Sortie du').count()) {
      note(`[${c.nom}] une sortie s'est ouverte : lien vers le topo`);
      await page.getByText(c.depart, { exact: true }).last().click({ timeout: 10_000 });
      await page.waitForTimeout(8000);
    }
    await shot('3-topo');
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(1500);
    await shot('4-topo-bas');
    note(`[${c.nom}] boutons topo : ${await boutons(page)}`);
    const surCarte = page.locator('button').filter({ hasText: /sur la carte/i }).first();
    await surCarte.click({ timeout: 10_000 });
    await page.waitForTimeout(8000);
    await shot('5-sur-la-carte');
  } catch (e) {
    note(`[${c.nom}] écrans : arrêt (${e.message.split('\n')[0]})`);
    await shot('x-erreur').catch(() => {});
  }
  await ctx.close();
}

async function calques(page, nom) {
  // Ouvre « Calques » si le bouton voulu n'est pas visible.
  const b = page.locator(`button[aria-label="${nom}"]`);
  if (!(await b.isVisible().catch(() => false))) await page.locator('.pair.calques > button').first().click();
  await page.waitForTimeout(400);
  // La barre des ombres peut recouvrir le bouton : clic direct sur l'élément.
  await b.click({ timeout: 10_000 }).catch(() => b.evaluate((el) => el.click()));
}

async function carte(nav, c, dir) {
  // La carte seule, au format de l'écran dessiné de la vitrine (326 × 464).
  // Avec une vue « détail » (Col Claire : l'ascension finale), la course entière n'a que son fond.
  if (c.detail) {
    const g = await ouvrir(nav, c.vue, 390, 555);
    await g.page.addStyleTag({ content: CARTE_SEULE });
    await g.page.screenshot({ path: path.join(dir, 'carte-fond.png') });
    await g.ctx.close();
  }
  const { ctx, page } = await ouvrir(nav, c.detail || c.vue, 390, 555);
  const shot = async (n) => {
    await page.addStyleTag({ content: CARTE_SEULE });
    await page.screenshot({ path: path.join(dir, `carte-${n}.png`) });
    await page.evaluate(() => document.querySelectorAll('style').forEach((s) => { if (s.textContent.startsWith('body *{visibility:hidden')) s.remove(); }));
  };
  try {
    await shot(c.detail ? 'fond-detail' : 'fond');
    await calques(page, 'Pentes');
    await page.waitForTimeout(8000);
    await shot('pentes');
    await calques(page, 'Pentes');
    await calques(page, 'Ombres du relief');
    await page.locator('.shade-bar input[type=date]').fill(JOUR);
    const t0 = Date.now();
    // Le relief IGN répond parfois « indisponible » : on referme et rouvre les ombres (3 essais).
    for (let essai = 1; ; essai++) {
      const fin = page.locator('.shade-bar .hint, .shade-bar .shade-sun').filter({ hasText: /Calculé|manquante|indisponible/ });
      await fin.first().waitFor({ timeout: 240_000 });
      if (!/indisponible/.test(await fin.first().textContent()) || essai === 3) break;
      note(`[${c.nom}] relief indisponible, essai ${essai}`);
      await page.waitForTimeout(15000);
      await page.locator('button[aria-label="Fermer les ombres"]').click();
      await calques(page, 'Ombres du relief');
      await page.locator('.shade-bar input[type=date]').fill(JOUR);
    }
    note(`[${c.nom}] ombres : ${await page.locator('.shade-bar .hint').textContent()} (${Math.round((Date.now() - t0) / 1000)} s ici)`);
    // L'image affichée au départ est 8 h (jour qui n'est pas aujourd'hui) ; + avance de 30 min.
    for (let i = 0; i < 10; i++) {
      await page.locator('.shade-bar button.step').last().click();
      await page.waitForTimeout(700);
      const h = (await page.locator('.shade-time').textContent()).replace(':', 'h');
      if (h >= '09h00') await shot(`ombres-${h}`);
    }
    // 3D face au couloir (orienté nord) : on regarde vers le sud, ombres à la bascule puis avant.
    await calques(page, 'Vue 3D du relief');
    await page.waitForTimeout(4000);
    // Clic droit glissé : 0,8° par pixel, 225 px = demi-tour (regard vers le sud).
    await page.mouse.move(80, 300);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(305, 300, { steps: 25 });
    await page.mouse.up({ button: 'right' });
    // Puis plus incliné (glissé vers le haut), pour que le relief se voie.
    await page.mouse.move(195, 420);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(195, 330, { steps: 15 });
    await page.mouse.up({ button: 'right' });
    // La 3D recalcule les ombres et remet l'heure au début : on attend, puis on va à chaque heure.
    await page.waitForTimeout(3000);
    await page.locator('.shade-bar .hint').filter({ hasText: /Calculé/ }).first().waitFor({ timeout: 240_000 }).catch(() => {});
    await page.waitForTimeout(3000);
    const heure = async () => (await page.locator('.shade-time').textContent()).replace(':', 'h');
    for (const cible of ['09h00', '10h00', '10h30', '11h00', '11h30', '12h00']) {
      for (let i = 0; i < 48 && (await heure()) !== cible; i++) {
        await page.locator('.shade-bar button.step').nth((await heure()) < cible ? -1 : 0).click();
        await page.waitForTimeout(300);
      }
      await page.waitForTimeout(2500);
      note(`[${c.nom}] 3d ${await heure()}`);
      await shot(`3d-ombres-${await heure()}`);
    }
  } catch (e) {
    note(`[${c.nom}] carte : arrêt (${e.message.split('\n')[0]})`);
    await page.screenshot({ path: path.join(dir, 'carte-x-erreur.png') }).catch(() => {});
  }
  await ctx.close();
  await horsLigne(nav, c, dir);
  // Le parking, de près.
  const p = await ouvrir(nav, c.parking, 390, 555);
  await p.page.addStyleTag({ content: CARTE_SEULE });
  await p.page.screenshot({ path: path.join(dir, 'carte-parking.png') });
  await p.ctx.close();
}

async function horsLigne(nav, c, dir) {
  // Calque « Hors ligne » : appui long au centre (sélectionneur de tuiles), « Ajouter », puis les tuiles en vert.
  const { ctx, page } = await ouvrir(nav, c.vue, 390, 844);
  const shot = (n) => page.screenshot({ path: path.join(dir, `ecran-hl-${n}.png`) });
  try {
    await calques(page, 'Hors ligne : ce qui est gardé sur le téléphone');
    await page.waitForTimeout(3000);
    await shot('1-calque');
    // L'appui long de la carte = événement contextmenu de MapLibre : clic droit, sinon événement envoyé au canevas.
    await page.locator('.maplibregl-canvas').click({ button: 'right', position: { x: 195, y: 420 } });
    await page.waitForTimeout(1000);
    if (!(await page.locator('button').filter({ hasText: /Ajouter|déjà là/ }).count())) {
      await page.evaluate(() => {
        const c = document.querySelector('.maplibregl-canvas');
        const o = { bubbles: true, cancelable: true, clientX: 195, clientY: 420, button: 2 };
        c.dispatchEvent(new MouseEvent('mousedown', o)); c.dispatchEvent(new MouseEvent('mouseup', o)); c.dispatchEvent(new MouseEvent('contextmenu', o));
      });
    }
    await page.waitForTimeout(1500);
    await shot('2-selection');
    // Agrandit le sélectionneur : coin haut-gauche et coin bas-droit tirés vers l'extérieur.
    const tire = async (x, y, dx, dy) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(600); };
    await tire(270, 475, 90, 170);
    await tire(120, 365, -90, -110);
    await shot('2b-grand');
    note(`[${c.nom}] hors ligne, boutons : ${await boutons(page)}`);
    await page.locator('button').filter({ hasText: /Ajouter \d/ }).first().click({ timeout: 10_000 });
    await page.waitForTimeout(30000);
    await shot('3-ajoute');
    await page.mouse.click(195, 300);
    await page.waitForTimeout(2000);
    await shot('4-fini');
  } catch (e) {
    note(`[${c.nom}] hors ligne : arrêt (${e.message.split('\n')[0]})`);
    await shot('x-erreur').catch(() => {});
  }
  await ctx.close();
}

// Le relais ne cherche les topos Skitour que dans les listes qu'il a déjà : on lui fait charger celles du coin.
async function chaufferTopos(c) {
  const mdp = process.env.IA_MOT_DE_PASSE || '';
  try {
    const r = await fetch('https://mountainbuddies.silvaplana.cloud/ia/skitour-topos', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Mot-De-Passe': mdp }, body: JSON.stringify({ lat: c.vue.lat, lon: c.vue.lon }),
    });
    const j = await r.json().catch(() => ({}));
    // Le parking = le départ du topo (Skitour), vu d'un peu plus haut.
    const t = (j.topos || []).find((x) => (x.nom || '').replace(/\s+/g, ' ').trim() === c.depart) || (j.topos || []).find((x) => c.topo.test(x.nom || '') && x.depart?.lat != null);
    if (t?.depart?.lat != null) { c.parking = { lon: t.depart.lon, lat: t.depart.lat, zoom: 14.3 }; note(`[${c.nom}] départ : ${t.depart.nom} ${t.depart.lat}, ${t.depart.lon}`); }
    note(`[${c.nom}] topos du coin : HTTP ${r.status}, ${(j.topos || []).length} topos (${(j.topos || []).filter((t) => c.topo.test(t.nom || '')).map((t) => t.nom).join(', ')})`);
  } catch (e) { note(`[${c.nom}] topos du coin : ${e.message}`); }
}

(async () => {
  for (const c of COULOIRS) await chaufferTopos(c);
  const nav = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const c of COULOIRS) {
    const dir = path.join(DIR, c.nom);
    fs.mkdirSync(dir, { recursive: true });
    await ecrans(nav, c, dir);
    await carte(nav, c, dir);
  }
  await nav.close();
  fs.writeFileSync(path.join(DIR, 'journal.txt'), log.join('\n') + '\n');
})();
