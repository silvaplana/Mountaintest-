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
  #film-texte{font-size:30px!important;left:24px!important;right:24px!important;top:24px!important;padding:16px 20px!important}
  #floup{position:absolute;z-index:10;pointer-events:none;border-radius:18px;background:#fff center/cover no-repeat;
    box-shadow:0 8px 30px #0006;opacity:0}
</style></head><body>
  <div id="scene" style="position:absolute;inset:0;transform-origin:0 0;transition:transform .9s ease-in-out">
  <iframe class="tel" id="tom" src="${URL}/" allow="geolocation; camera; microphone"></iframe>
  <iframe class="tel" id="lea" src="${LEA_URL}/" allow="geolocation; camera; microphone"></iframe>
  <div class="sep"></div>
  <div class="nom" style="left:0">Tom</div><div class="nom" style="left:${TEL.w}px">Léa</div>
  <div id="floup"></div>
  </div>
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
// Seb, 6/12 : on voit d'abord les deux téléphones, puis on peut zoomer sur l'un et passer de l'un à l'autre.
// Un téléphone (390 × 844) agrandi deux fois remplit exactement l'image (780 × 1688).
let zoomActuel = null;
// Un point d'un téléphone (coordonnées du cadre) → coordonnées de la page, avec ou sans gros plan.
const versPage = (qui, p) => (zoomActuel === qui ? { x: 2 * p.x, y: 2 * p.y } : { x: p.x + (qui === 'lea' ? TEL.w : 0), y: p.y + HAUT });
async function zoomSur(page, qui) {
  zoomActuel = qui;
  await page.evaluate(({ qui, haut, w }) => {
    const s = document.getElementById('scene');
    s.style.transform = !qui ? 'none' : `translate(${qui === 'tom' ? 0 : -2 * w}px, ${-2 * haut}px) scale(2)`;
  }, { qui, haut: HAUT, w: TEL.w });
  await page.waitForTimeout(1100);
}
async function mainSur(page, qui) {
  for (const q of ['tom', 'lea']) await cadre(page, q)?.evaluate((on) => window.__film?.main(on), q === qui).catch(() => {});
}


// 💬 Écrire dans la discussion du groupe « Ski de rando » (Buddies › Messages), puis refermer.
async function ecrireMessage(page, X, qui, mot) {
  await ouvrirBuddies(page, X, qui);
  await touche(page, qui, X.locator('button[aria-label="Messagerie"]'), 1200, `Messagerie ${qui}`);
  const fil = X.getByText('Ski de rando').first();
  if (await fil.isVisible().catch(() => false)) await touche(page, qui, fil, 1200, `discussion ${qui}`);
  const zone = X.locator('textarea').first();
  if (await touche(page, qui, zone, 300, `saisie ${qui}`)) {
    await page.keyboard.type(mot, { delay: 40 });
    await page.waitForTimeout(400);
    await touche(page, qui, X.locator('button[aria-label="Envoyer"]'), 1800, `Envoyer ${qui}`);
  }
}

// Seb, 6/12 (scène Tom et Léa) : Tom appelle Léa ; Montrer ma carte, floup ; Tom pose le doigt sur la pente raide
// sous le col (le doigt apparaît chez Léa) et écrit ; Léa allume les ombres, lit l'heure du soleil et répond ;
// Tom télécharge la zone (Calques › Hors ligne).
async function scèneLea(page, T, L, vignette) {
  const t = (s, ms) => F.texte(page, s, ms);
  await t('Le soir, Tom et Léa préparent samedi, chacun chez soi.', 2200);
  await t('Tom appelle Léa : Buddies › 📞.', 300);
  await ouvrirBuddies(page, T, 'tom');
  await touche(page, 'tom', T.locator('button[aria-label="Appel"]'), 2500, 'Appel');
  await photo(page, 'appel');
  F.note(`appel, boutons chez Tom : ${await labels(page, 'tom')}`);
  // Pas de serveur d'appel ici : on montre l'écran d'appel du groupe, sans lancer l'appel (sinon « pas encore installés »).
  await page.waitForTimeout(1500);
  await fermerTout(page, T, 'tom');

  await t('Partages › Montrer ma carte, puis Léa.', 600);
  await mainSur(page, 'tom');
  await F.toucher(page, await F.centre(page, T.locator('button[aria-label="Partager ma position ou ma carte"]')), 900);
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

  // Tom va au Col Claire et allume les pentes : la carte de Léa suit.
  await t('Tom va au Col Claire ; la carte de Léa suit.', 600);
  await mainSur(page, 'tom');
  await F.toucher(page, await F.centre(page, T.locator('button[aria-label="Rechercher un lieu"]')), 600);
  await page.keyboard.type('col claire', { delay: 90 });
  await page.waitForTimeout(3500);
  const lieu = T.locator('li, button').filter({ hasText: /col claire/i }).filter({ hasNotText: /topo ·|sortie ·/ }).first();
  await F.toucher(page, await F.centre(page, lieu), 4000);
  // Après la loupe, la carte est très près : on recule un peu pour voir le vallon et le col.
  await F.va(page, { x: 200, y: HAUT + 450 }, 400);
  for (let i = 0; i < 2; i++) { await page.mouse.wheel(0, 220); await page.waitForTimeout(400); }
  await page.waitForTimeout(1500);
  // Un glissé lent de Tom : la carte de Léa bouge avec.
  await t('Tom bouge sa carte : celle de Léa bouge aussi.', 300);
  await page.mouse.down(); await page.mouse.move(250, HAUT + 520, { steps: 40 }); await page.mouse.up();
  await page.waitForTimeout(1800);
  await page.mouse.move(250, HAUT + 520); await page.mouse.down(); await page.mouse.move(200, HAUT + 450, { steps: 40 }); await page.mouse.up();
  await page.waitForTimeout(2000);
  await t('Calques › Pentes.', 300);
  await touche(page, 'tom', T.locator('button[aria-label="Calques de la carte"]'), 900, 'Calques');
  await touche(page, 'tom', T.locator('button[aria-label="Pentes"]'), 2500, 'Pentes');
  await fermerTout(page, T, 'tom');

  // Le doigt de Tom sur la pente raide sous le col ; chez Léa, le repère « Tom montre » arrive.
  // (Pendant un vrai appel, ça passe par le serveur d'appel, absent ici : le film pose le repère des deux côtés.)
  await t('Tom pose le doigt sur la pente sous le col : chez Léa, « Tom montre ».', 600);
  const pente = [[6.3410, 45.0025], [6.3410, 45.0005]];
  const ecran = await F.projeter(cadre(page, 'tom'), pente);
  if (ecran.length === pente.length) {
    await mainSur(page, 'tom');
    for (let k = 0; k < pente.length; k++) {
      await F.va(page, { x: ecran[k].x, y: ecran[k].y + HAUT }, k ? 900 : 600);
      if (!k) { await page.mouse.down(); await page.waitForTimeout(120); await page.mouse.up(); }
      for (const [qui, moi] of [['tom', true], ['lea', false]]) {
        await cadre(page, qui).evaluate(({ pos, id, moi }) => window.__demoDoigt?.({ id, qui: 'Tom', pos, moi }), { pos: pente[k], id: DEMO.comptes.tom.id, moi });
      }
      await page.waitForTimeout(1500);
    }
  } else F.note('doigt : pente hors écran');
  await photo(page, 'doigt');

  await t('Tom écrit à Léa.', 300);
  await zoomSur(page, 'tom');
  await ecrireMessage(page, T, 'tom', 'Là, sous le col, c\'est violet : plus de 40°.');
  await fermerTout(page, T, 'tom');

  // Seb, 6/12 : c'est Léa qui allume les ombres et lance le film de la journée, puis lit l'heure du soleil sous le col.
  // Les calques vont de celui qui montre vers ceux qui suivent : pour que Léa allume les ombres et que Tom les voie,
  // Léa montre à son tour sa carte à Tom.
  await zoomSur(page, null);
  await t('À Léa de montrer sa carte : Partages › Montrer ma carte, puis Tom.', 600);
  const arreterL = L.locator('button[aria-label^="Arrêter de suivre la carte"]');
  if (await arreterL.isVisible().catch(() => false)) await touche(page, 'lea', arreterL, 900, 'Arrêter de suivre Léa');
  await touche(page, 'lea', L.locator('button[aria-label="Partager ma position ou ma carte"]'), 900, 'Partager Léa');
  await touche(page, 'lea', L.locator('button[aria-label="Montrer ma carte"]'), 1200, 'Montrer ma carte Léa');
  await touche(page, 'lea', L.locator('button[aria-label="Montrer ma carte à Tom"]'), 1500, 'à Tom');
  try {
    const r2 = await fetch(`${DEMO.adresse}/buddies/sync`, { method: 'POST', headers: { Authorization: `Bearer ${DEMO.comptes.tom.jeton}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ops: [], depuis: null }) });
    const m2 = (await r2.json()).messages.filter((x) => x.nature === "carte" && x.par !== DEMO.comptes.tom.id).at(-1);
    if (m2) {
      await cadre(page, 'tom').evaluate((x) => window.__demoCarte?.({ type: 'carte', message: x.id, groupe: x.groupe ?? undefined, sortie: x.sortie ?? undefined, de: 'Léa', titre: 'Col Claire' }), m2);
      await t('Chez Tom : « Léa montre sa carte ». Suivre.', 900);
      await touche(page, 'tom', T.getByRole('button', { name: 'Suivre' }), 2500, 'Suivre Tom');
    } else F.note('pas de message « carte » de Léa chez Tom');
  } catch (e) { F.note(`carte de Léa : ${e.message}`); }
  await photo(page, 'lea-montre');
  await t('Léa : Calques › Ombres du relief, puis le film de la journée.', 400);
  await zoomSur(page, 'lea');
  await touche(page, 'lea', L.locator('button[aria-label="Calques de la carte"]'), 900, 'Calques Léa');
  await photo(page, 'calques-lea');
  const ombresL = L.locator('button[aria-label="Ombres du relief"]');
  F.note(`Ombres chez Léa : visible ${await ombresL.isVisible().catch(() => false)}`);
  await touche(page, 'lea', ombresL, 600, 'Ombres Léa');
  await photo(page, 'ombres-lea-0');
  // Le premier calcul des ombres est coupé au montage (Seb, 6/12) : on reprend quand le film est prêt.
  F.couper(true);
  const lire = L.locator('button[aria-label="Lire le film"]');
  for (let i = 0; i < 90; i++) {
    const pret = await lire.evaluate((b) => !b.disabled && !b.classList.contains('calcul'), null, { timeout: 800 }).catch(() => false);
    if (pret) break;
    await page.waitForTimeout(1000);
  }
  F.note(`ombres prêtes : ${await lire.isVisible().catch(() => false)}`);
  await page.waitForTimeout(500);
  F.couper(false);
  await t('', 200);
  await touche(page, 'lea', lire, 9000, 'Lire le film');
  const pause = L.locator('button[aria-label="Pause"]');
  if (await pause.isVisible().catch(() => false)) await touche(page, 'lea', pause, 800, 'Pause');
  await photo(page, 'ombres-lea');
  // Un toucher sous le col : « Ici le … : soleil de … à … ».
  let heure = null, info = '';
  const [sous] = await F.projeter(cadre(page, 'lea'), [[6.3410, 45.0005]]);
  if (sous) {
    await t('Un toucher sous le col : l\'heure du soleil dans la pente.', 1800);
    // La légende cache la barre des ombres (en haut) : on l'enlève le temps de lire la réponse.
    await t('', 200);
    await F.toucher(page, versPage('lea', sous), 4500);
    info = await L.locator('.soleil-info').first().innerText().catch(() => '');
    F.note(`ombres, sous le col : ${info.replace(/\s+/g, ' ')}`);
    const m = info.match(/soleil de (.+?) à /);
    if (m) heure = m[1].trim();
  }
  await photo(page, 'soleil-sous-col');
  // Le message dit ce que l'écran a dit (Seb, 6/12 : l'heure lue à l'écran ; en décembre, cette pente nord peut rester à l'ombre).
  const motLea = heure ? `Le soleil arrive dans la pente vers ${heure}. On part à 7 h ?`
    : /pas de soleil/i.test(info) ? 'Pas de soleil dans la pente ce jour-là : neige dure, prends les couteaux. On part à 7 h ?'
      : 'On part à 7 h ?';
  F.note(`message de Léa : ${motLea}`);
  await t('Léa répond à Tom.', 300);
  await ecrireMessage(page, L, 'lea', motLea);
  await page.waitForTimeout(2000);
  await photo(page, 'messages');
  await fermerTout(page, L, 'lea');
  await zoomSur(page, 'tom');
  await t('Tom répond.', 300);
  await ecrireMessage(page, T, 'tom', 'Ok, je télécharge la zone.');
  await page.waitForTimeout(1500);
  await fermerTout(page, T, 'tom');
  await fermerTout(page, L, 'lea');

  // Tom garde la zone sur son téléphone (Calques › Hors ligne, puis la zone, puis Ajouter).
  const arreterT = T.locator('button[aria-label^="Arrêter de suivre la carte"]');
  if (await arreterT.isVisible().catch(() => false)) await touche(page, 'tom', arreterT, 900, 'Arrêter de suivre Tom');
  await t('Calques › Hors ligne : la zone reste sur le téléphone.', 900);
  await touche(page, 'tom', T.locator('button[aria-label="Calques de la carte"]'), 1000, 'Calques');
  await touche(page, 'tom', T.locator('button[aria-label="Hors ligne : ce qui est gardé sur le téléphone"]'), 2000, 'Hors ligne');
  await t('Un toucher sur la carte : la zone à garder.', 500);
  await F.toucher(page, versPage('tom', { x: 170, y: 420 }), 2500);
  const ajouter = T.getByRole('button', { name: /^Ajouter/ }).first();
  if (await ajouter.isVisible().catch(() => false)) {
    await t('Ajouter : les cartes de la zone sont téléchargées.', 500);
    await F.toucher(page, await F.centre(page, ajouter), 8000);
  } else F.note('hors ligne : pas de bouton Ajouter');
  await photo(page, 'hors-ligne');
  await zoomSur(page, null);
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
  await touche(page, 'tom', T.locator('button[aria-label="Filmer"]'), 4000, 'Filmer');
  F.couper(true); // la fabrication du film est coupée au montage
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(3000);
    if (await T.locator('button[aria-label="Revoir le film"], button[aria-label="Plein écran"]').first().isVisible().catch(() => false)) { F.note(`acte 3 : film 3D prêt en ${3 * (i + 1)} s`); break; }
    if (i === 3) await photo(page, 'survol-en-cours');
  }
  F.couper(false);
  await photo(page, 'survol-fini');
  const revoir = T.locator('button[aria-label="Revoir le film"]').first();
  if (await revoir.isVisible().catch(() => false)) {
    await zoomSur(page, 'tom');
    await t('Le film de la journée, avec les photos posées sur la trace.', 300);
    await touche(page, 'tom', revoir, 12000, 'Revoir le film');
    await photo(page, 'survol-lecture');
    await zoomSur(page, null);
  }
  const ranger = T.getByText(/Album « Col Claire »|Ranger dans un album/).first();
  if (await ranger.isVisible().catch(() => false)) { await t('Le film rejoint l\'album de la sortie.', 300); await touche(page, 'tom', ranger, 2000, 'Ranger'); }
  await fermerTout(page, T, 'tom');

  // 3. Les dépenses : Buddy count de la sortie.
  await t('Les dépenses : Buddies › Dépenses. Tom a payé l\'essence.', 600);
  await ouvrirBuddies(page, T, 'tom');
  await touche(page, 'tom', T.locator('button[aria-label="Buddy count"]'), 1500, 'Buddy count');
  await photo(page, 'count');
  // « ＋ Buddy count de sortie », puis la sortie (Col Claire).
  const deSortie = T.locator('button').filter({ hasText: /de sortie/ }).filter({ hasText: /Buddy count/ }).first();
  if (await deSortie.isVisible().catch(() => false)) {
    await touche(page, 'tom', deSortie, 1500, 'Buddy count de sortie');
    await touche(page, 'tom', T.locator('button, li').filter({ hasText: /Col Claire/ }).last(), 1800, 'sortie Col Claire');
  } else {
    const ligne = T.locator('button, li').filter({ hasText: /Col Claire/ }).first();
    if (await ligne.isVisible().catch(() => false)) await touche(page, 'tom', ligne, 1800, 'count Col Claire');
  }
  await photo(page, 'count-2');
  await touche(page, 'tom', T.getByText(/＋ Dépense/).first(), 1200, 'Dépense');
  await photo(page, 'depense');
  const quoi = T.locator('input[placeholder^="Gîte, essence"]');
  if (await quoi.isVisible().catch(() => false)) { await touche(page, 'tom', quoi, 300, 'Quoi'); await page.keyboard.type('Essence et péage', { delay: 50 }); }
  const combien = T.locator('input.bd-montant').first();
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
  await t('Et la prochaine sortie ? Pour dormir : Buddies › Hébergement (Airbnb, Booking, Gîtes de France, gîtes de groupe, refuges).', 900);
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
  await t('Les idées sont sur la carte ; ☰ Liste pour les voir toutes.', 2500);
  await touche(page, 'tom', T.getByText('☰ Liste').first(), 2500, 'Liste');
  await photo(page, 'heberg-liste');
  const lauzet = T.locator('li').filter({ hasText: 'Refuge du Lauzet' }).first();
  if (await lauzet.isVisible().catch(() => false)) {
    await lauzet.scrollIntoViewIfNeeded().catch(() => {});
    await t('Le refuge du Lauzet : Proposer à mes buddies.', 600);
    await touche(page, 'tom', lauzet.getByText('👥 Proposer à mes buddies'), 2500, 'Proposer');
    await photo(page, 'proposer');
    // La feuille « Partager » : cocher la sortie, puis Partager.
    await touche(page, 'tom', T.locator('label.pa-ligne').filter({ hasText: 'Col Claire' }).first(), 900, 'cocher Col Claire');
    F.note(`acte 3 : sortie cochée ${await T.locator('label.pa-ligne input').first().isChecked().catch(() => '?')}`);
    await touche(page, 'tom', T.getByRole('button', { name: 'Partager', exact: true }).first(), 2500, 'Partager');
    await photo(page, 'partage');
  } else F.note(`acte 3 : pas de Lauzet dans la liste ; boutons : ${await labels(page, 'tom')}`);
  await fermerTout(page, T, 'tom');
  // Chez Léa : l'idée arrive dans Buddies › Hébergement ; elle met un ♥.
  await t('Chez Léa : l\'idée arrive, elle met un ♥.', 300);
  await ouvrirBuddies(page, L, 'lea');
  // L'idée est dans la sortie : Buddies › Col Claire › « Où on dort ? ».
  await touche(page, 'lea', L.locator('button, li').filter({ hasText: /^\s*DÉC?\s*\d*\s*Col Claire|Col Claire/ }).last(), 2000, 'sortie Col Claire Léa');
  await touche(page, 'lea', L.locator('button').filter({ hasText: /Où on dort|idée/ }).first(), 2500, 'Où on dort Léa');
  const coeur = L.locator('button[aria-label="Mettre un ♥"]').first();
  if (await coeur.isVisible().catch(() => false)) await touche(page, 'lea', coeur, 2000, '♥ Léa');
  else F.note(`acte 3 : pas de ♥ chez Léa ; boutons : ${await labels(page, 'lea')}`);
  await photo(page, 'heberg-lea');
  await t('Rendez-vous au refuge du Lauzet !', 3500);
  await t('', 500);
}

async function fermerTout(page, X, qui) {
  for (let i = 0; i < 4; i++) {
    let croix = X.locator('button[aria-label="Fermer"], button[aria-label^="Fermer"]').last();
    if (!(await croix.isVisible().catch(() => false))) croix = X.locator('button:visible').filter({ hasText: /^\s*[✕×]\s*$/ }).last();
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
  const media = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
  const nav = await chromium.launch({ args: process.env.FILM_GPU ? [...media, '--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu'] : media });
  const ctx = await nav.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Europe/Paris', colorScheme: process.env.FILM_CLAIR ? 'light' : 'dark' });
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
    localStorage.setItem('meteoCarteSimple', '0');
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
  // Les deux cartes sur les Écrins avant de filmer (sinon l'appli s'ouvre loin, sur la France entière).
  if (SCENE !== 'voiture') {
    for (const [X, lieu] of [[T, 'Villar-d\'Arêne'], [L, SCENE === 'acte3' ? 'Villar-d\'Arêne' : 'La Grave']]) {
      await X.locator('button[aria-label="Rechercher un lieu"]').click().catch(() => F.note('départ : pas de loupe'));
      await page.keyboard.type(lieu, { delay: 20 });
      await page.waitForTimeout(3000);
      await X.locator('li, button').filter({ hasText: new RegExp(`^${lieu.slice(0, 6)}`) }).first().click({ timeout: 5000 }).catch(() => F.note(`départ : ${lieu} introuvable`));
      await page.waitForTimeout(2500);
    }
  }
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
