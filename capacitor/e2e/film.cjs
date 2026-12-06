// Film de prise en main (Seb, 5/12) : une sortie au Col Claire racontée sur l'appli réelle.
// Une main virtuelle suit les vrais gestes (souris de Playwright), un texte explique en haut. Les images sont
// prises par le protocole du navigateur (screencast), puis assemblées en MP4 par ffmpeg (sans son : la musique
// est ajoutée ensuite). Lancé par GitHub (le cloud de Claude n'a pas les tuiles IGN).
// Usage : node e2e/film.cjs http://localhost:4173/ dossier/
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const URL = process.argv[2] || 'http://localhost:4173/';
const DIR = process.argv[3] || 'film';
// Actes à filmer (Seb, 5/12 : « commencer l'acte 2 ») : FILM_ACTES=1,2 ; par défaut l'acte 2 pendant qu'on le met au point.
const ACTES = (process.env.FILM_ACTES || '2').split(',');
const R = 6378137;
const lonLat = (x, y) => ({ lon: (x / R) * 180 / Math.PI, lat: (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180 / Math.PI });
// Col Claire, versant Nord (camptocamp 46685), comme l'animation de la page publique.
// Zoom 13.2 (Seb, 6/12 : la carte paraissait délavée) : entre 12 et 13, le SCAN 25 se fond dans le Plan IGN ; au-delà de 13, SCAN 25 seul, éclatant.
const CLAIRE = { ...lonLat(707050, 5623800), zoom: 13.2 };


// Vraies sorties Skitour au Col Claire (Seb, 5/12 : caler la date du scénario sur la dernière en bonne condition).
// Le relais est interrogé une fois sur 4 ans, depuis le navigateur du tournage ; on note seulement date, skiabilité, lien.
async function chercherClaire(ctx) {
  let fait = false;
  await ctx.route(/\/skitour-tout$/, async (route) => {
    if (!fait) {
      fait = true;
      try {
        const corps = JSON.parse(route.request().postData() || '{}');
        const r = await route.fetch({ postData: JSON.stringify({ ...corps, jours: 1460 }) });
        const l = ((await r.json()).sorties || []).filter((o) => /claire/i.test(`${o.sommet} ${o.titre}`));
        l.sort((x, y) => y.date - x.date);
        note(`Col Claire sur Skitour (4 ans) : ${l.length} sorties`);
        for (const o of l.slice(0, 25)) note(`  ${new Date(o.date * 1000).toISOString().slice(0, 10)} · ${o.titre} · ${o.sommet} · skiabilité ${o.skiabilite ?? '?'} · ${o.url}`);
      } catch (e) { note(`Col Claire : ${e.message}`); }
    }
    return route.continue();
  });
}

const log = [];
const note = (s) => { console.log(s); log.push(s); };

// La main (au trait, comme les icônes de l'appli), l'anneau de l'appui long, les ronds du toucher et le texte.
function decor() {
  const css = `
  #film-main{position:fixed;left:0;top:0;width:58px;height:72px;margin:-3px 0 0 -19px;z-index:2147483647;pointer-events:none;
    transition:opacity .25s;filter:drop-shadow(0 3px 5px #0006)}
  #film-anneau{position:fixed;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;z-index:2147483646;pointer-events:none;
    border:4px solid #3a9a63;opacity:0;transform:scale(.4)}
  #film-anneau.on{opacity:1;transform:scale(1);transition:transform .55s linear,opacity .1s}
  .film-rond{position:fixed;width:50px;height:50px;margin:-25px 0 0 -25px;border-radius:50%;z-index:2147483646;pointer-events:none;
    background:#ffffff90;border:2px solid #16222f80;animation:film-rond .45s ease-out forwards}
  @keyframes film-rond{from{transform:scale(.3);opacity:1}to{transform:scale(1.3);opacity:0}}
  #film-texte{position:fixed;left:12px;right:78px;top:12px;z-index:2147483645;pointer-events:none;background:#16222fe8;color:#fff;
    font:600 19px/1.3 system-ui,sans-serif;padding:12px 14px;border-radius:16px;box-shadow:0 4px 14px #0005;
    transition:opacity .35s, transform .35s}
  #film-texte.cache{opacity:0;transform:translateY(-8px)}
  #film-texte.bas{top:auto;bottom:120px}
  #film-image{position:fixed;inset:0;z-index:2147483640;background:#fff center/cover no-repeat;opacity:0;transition:opacity .4s;pointer-events:none}
  #film-image.on{opacity:1}`;
  const main = '<svg viewBox="0 0 58 72" width="58" height="72"><path fill="#fff" stroke="#16222f" stroke-width="2.6" stroke-linejoin="round" d="M19 3c3.3 0 6 2.7 6 6v20c1-2.5 3.5-3.6 6-2.8 2.4.8 3.6 2.6 3.6 5 1-1.8 3.3-2.6 5.4-1.8 2.4.9 3.4 2.8 3.4 5.2 1.8-1 4.3-.8 5.6 1 1.4 1.8 1.5 3.6 1.5 6.2v10.5c0 9.5-6.4 16.7-16.5 16.7h-5.2c-7 0-10.6-3.4-14-8.6L5.6 46.6c-1.7-2.7-1-5.4.9-6.6 2.6-1.6 5.3-.8 7 1.6L17 46V9c0-3.3 0-6 2-6z"/></svg>';
  const go = () => {
    if (document.getElementById('film-main')) return;
    const st = document.createElement('style'); st.textContent = css; document.head.append(st);
    const m = document.createElement('div'); m.id = 'film-main'; m.innerHTML = main; m.style.opacity = '0'; document.body.append(m);
    const a = document.createElement('div'); a.id = 'film-anneau'; document.body.append(a);
    const t = document.createElement('div'); t.id = 'film-texte'; t.className = 'cache'; document.body.append(t);
    const im = document.createElement('div'); im.id = 'film-image'; document.body.append(im);
    const place = (e) => { m.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; a.style.left = e.clientX + 'px'; a.style.top = e.clientY + 'px'; };
    addEventListener('pointermove', place, true);
    addEventListener('pointerdown', (e) => {
      if (window.__filmSilence) return;
      place(e);
      const r = document.createElement('div'); r.className = 'film-rond'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
      document.body.append(r); setTimeout(() => r.remove(), 500);
      a.classList.add('on');
    }, true);
    addEventListener('pointerup', () => a.classList.remove('on'), true);
    window.__film = {
      bas: (on) => t.classList.toggle('bas', on),
      texte: (s) => { t.classList.add('cache'); setTimeout(() => { t.textContent = s; if (s) t.classList.remove('cache'); }, s && t.textContent ? 350 : 0); },
      main: (on) => { m.style.opacity = on ? '1' : '0'; },
      image: (src) => { if (src) im.style.backgroundImage = `url(${src})`; im.classList.toggle('on', !!src); },
    };
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
}

// Images au fil de l'eau : le navigateur n'envoie une image que quand l'écran change, avec son heure.
async function camera(page, dir) {
  const cdp = await page.context().newCDPSession(page);
  const images = [];
  cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    const f = path.join(dir, `i${String(images.length).padStart(5, '0')}.jpg`);
    fs.writeFileSync(f, Buffer.from(data, 'base64'));
    images.push({ f, t: metadata.timestamp });
    await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1 });
  return {
    async stop() { await cdp.send('Page.stopScreencast').catch(() => {}); },
    images,
  };
}

// ✂ Seb, 6/12 : couper au montage les attentes (calculs, chargements). Entre couper(true) et couper(false), les images
// ne sont pas gardées ; l'image d'avant la coupe enchaîne directement sur celle d'après.
const coupes = [];
function couper(debut) {
  const t = Date.now() / 1000;
  if (debut) coupes.push([t, Infinity]); else if (coupes.length && coupes.at(-1)[1] === Infinity) coupes.at(-1)[1] = t;
}
function monter(images, dir, sortie) {
  const avant = images.length;
  images = images.filter((im) => !coupes.some(([a, b]) => im.t > a && im.t < b));
  if (avant !== images.length) note(`montage : ${coupes.length} coupe(s), ${avant - images.length} images retirées`);
  // ffmpeg concat : chaque image dure jusqu'à la suivante ; la dernière 1 s.
  const lignes = [];
  images.forEach((im, i) => {
    // Une coupe entre deux images retire aussi son temps : sans ça, l'image d'avant restait à l'écran pendant la coupe.
    const coupe = (a0, b0) => coupes.reduce((s, [a, b]) => s + Math.max(0, Math.min(b, b0) - Math.max(a, a0)), 0);
    const d = i + 1 < images.length ? Math.max(0.001, images[i + 1].t - im.t - coupe(im.t, images[i + 1].t)) : 1;
    lignes.push(`file '${path.basename(im.f)}'`, `duration ${d.toFixed(3)}`);
  });
  lignes.push(`file '${path.basename(images[images.length - 1].f)}'`);
  fs.writeFileSync(path.join(dir, 'liste.txt'), lignes.join('\n'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'liste.txt',
    '-vf', 'fps=30,scale=780:1688:force_original_aspect_ratio=decrease,pad=780:1688:(ow-iw)/2:(oh-ih)/2,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-movflags', '+faststart', path.resolve(sortie)], { cwd: dir });
}

// L'itinéraire du topo (tirets verts #2e9d4f) relevé sur une capture de l'écran : une suite de points (pixels CSS),
// du bout le plus bas au plus haut, pour que la main le suive en dessinant.
async function itineraireAEcran(page) {
  const png = (await page.screenshot({ type: 'png' })).toString('base64');
  return page.evaluate(async (b64) => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const k = img.width / innerWidth, c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data, pts = [];
    for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) {
      const i = (y * c.width + x) * 4;
      if (Math.abs(d[i] - 46) < 30 && Math.abs(d[i + 1] - 157) < 30 && Math.abs(d[i + 2] - 79) < 30) {
        const px = x / k, py = y / k;
        if (px < innerWidth - 70 && py > 100 && py < innerHeight - 190) pts.push([px, py]);
      }
    }
    if (pts.length < 20) return [];
    // Essai PC 5/12 (Seb : « ta trace fait des zigzags étonnants ») : les points étaient rangés le long d'un seul axe,
    // ce qui mélange les lacets. On regroupe en cases de 8 px puis on enchaîne de proche en proche depuis le bas.
    const cases = new Map();
    for (const [x, y] of pts) { const c = `${Math.round(x / 8)},${Math.round(y / 8)}`; const v = cases.get(c) || [0, 0, 0]; v[0] += x; v[1] += y; v[2]++; cases.set(c, v); }
    let reste = [...cases.values()].map((v) => ({ x: v[0] / v[2], y: v[1] / v[2] }));
    // Départ : le point le plus bas de l'écran, comme avant.
    reste.sort((a, b) => b.y - a.y);
    const ch = [reste.shift()];
    while (reste.length) {
      const d = ch[ch.length - 1];
      let k = 0, m = Infinity;
      reste.forEach((q, i) => { const e = (q.x - d.x) ** 2 + (q.y - d.y) ** 2; if (e < m) { m = e; k = i; } });
      if (m > 60 * 60) break; // trou trop grand : la suite est un autre morceau (texte, légende)
      ch.push(reste.splice(k, 1)[0]);
    }
    // Lissage léger, puis un point tous les ~12 px.
    const lisse = ch.map((q, i) => { const w = ch.slice(Math.max(0, i - 2), i + 3); return { x: w.reduce((a, r) => a + r.x, 0) / w.length, y: w.reduce((a, r) => a + r.y, 0) / w.length }; });
    const out = [lisse[0]];
    for (const q of lisse) { const d = out[out.length - 1]; if (Math.hypot(q.x - d.x, q.y - d.y) >= 12) out.push(q); }
    return out;
  }, png);
}

// Seb, 5/12 : le doigt dessine en suivant les points de la trace GPX du topo, depuis le parking (son premier point),
// au lieu de relire la ligne verte à l'écran. Carte à plat, nord en haut : la vue (centre, zoom) que l'appli garde dans
// localStorage « derniereVue » à chaque fin de mouvement suffit pour placer chaque point (Web Mercator, tuiles de 512 px).
// La montée seulement : la trace du topo est un aller-retour (Seb, essai PC 5/12 : un aller et un retour superposés
// faisaient une trace bizarre, et le GPS simulé sortait de la trace dessinée : « Hors trace » à la fin de l'acte 2).
// On coupe au point le plus haut s'il y a l'altitude, sinon au plus loin du départ.
function montee(trace) {
  if (!Array.isArray(trace) || trace.length < 2) return [];
  const [l0, b0] = trace[0];
  let k = 0, m = -Infinity;
  trace.forEach((p, i) => {
    const v = p.length > 2 && Number.isFinite(p[2]) ? p[2] : (p[0] - l0) ** 2 * Math.cos((b0 * Math.PI) / 180) ** 2 + (p[1] - b0) ** 2;
    if (v > m) { m = v; k = i; }
  });
  return trace.slice(0, k + 1);
}
// Chaque point GPX placé à l'écran : carte à plat, nord en haut, vue (centre, zoom) gardée par l'appli dans « derniereVue ».
function projeter(page, trace) {
  return page.evaluate((tr) => {
    const v = JSON.parse(localStorage.getItem('derniereVue') || 'null');
    const cv = document.querySelector('.maplibregl-canvas');
    if (!v || !cv) return [];
    const r = cv.getBoundingClientRect(), ws = 512 * 2 ** v.zoom;
    const mx = (lon) => ((lon + 180) / 360) * ws;
    const my = (lat) => { const f = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(f) + 1 / Math.cos(f)) / Math.PI) / 2) * ws; };
    const cx = mx(v.lon), cy = my(v.lat);
    return tr.map(([lon, lat]) => ({ x: r.left + r.width / 2 + mx(lon) - cx, y: r.top + r.height / 2 + my(lat) - cy }));
  }, trace);
}

// La croix la plus basse (panneau des topos en bas de l'écran) : il prend la moitié de la carte et la molette.
function croixDuBas(page) {
  return page.evaluate(() => {
    const r = [...document.querySelectorAll('button[aria-label="Fermer"], button[aria-label^="Fermer"]')].map((b) => b.getBoundingClientRect())
      .filter((x) => x.width > 0 && x.top > innerHeight - 260 && x.bottom <= innerHeight).sort((a, b) => b.top - a.top)[0];
    return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
  });
}
// Seb, 6/12 (sa capture) : la 3D vue du nord, assez près (échelle ≈ 200 m), le col en haut au milieu et la trace qui
// monte du bas. Carte encore à plat : un point du vallon final, sous le col, amené au centre, puis zoom jusqu'à Z.
// Ensuite la vue 3D (inclinée autour du centre) et le demi-tour mettent le sud, donc le col, en haut.
const VALLON = { lon: 6.3418, lat: 45.0022 }; // dans le vallon final (glacier supérieur du Lautaret), au nord du col (44.9983, 6.3410)
async function cadrer3D(page, cible = VALLON, z = 14.0) {
  const centreCarte = () => page.evaluate(() => { const r = document.querySelector('.maplibregl-canvas').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const c = await centreCarte();
  for (let i = 0; i < 3; i++) {
    const [q] = await projeter(page, [[cible.lon, cible.lat]]);
    if (!q || Math.hypot(q.x - c.x, q.y - c.y) < 12) break;
    await page.mouse.move(q.x, q.y); await page.mouse.down();
    await page.mouse.move(c.x, c.y, { steps: 20 }); await page.mouse.up();
    ici = c; await page.waitForTimeout(900);
  }
  // Zoom au clavier de MapLibre (« + » : un cran de zoom, centré) : la molette se perdait sous les panneaux.
  await page.locator('.maplibregl-canvas').first().focus().catch(() => {});
  for (let i = 0; i < 6; i++) {
    const v = await page.evaluate(() => JSON.parse(localStorage.getItem('derniereVue') || 'null'));
    if (!v || v.zoom >= z - 0.4) break;
    await page.keyboard.press('Equal');
    await page.waitForTimeout(1200);
  }
  const v = await page.evaluate(() => JSON.parse(localStorage.getItem('derniereVue') || 'null'));
  note(`3D cadrée : ${JSON.stringify(v)}`);
}
// Zone où le doigt peut dessiner sans toucher les boutons.
const ZONE = { x0: 14, x1: 314, y0: 110, y1: 640 };
// Seb, 5/12 : le doigt dessine en suivant les points de la trace GPX du topo, depuis le parking (son premier point).
// Avant, la carte est recentrée (glissé) puis dézoomée (molette) pour que toute la montée tienne dans la zone.
async function cheminDuTopo(page, trace) {
  const tr = montee(trace);
  if (tr.length < 2) { note('trace GPX du topo absente : relevé de la ligne verte'); return itineraireAEcran(page); }
  for (let essai = 0; essai < 5; essai++) {
    const p = await projeter(page, tr);
    if (!p.length) break;
    const xs = p.map((q) => q.x), ys = p.map((q) => q.y);
    const b = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    if (b.x0 >= ZONE.x0 && b.x1 <= ZONE.x1 && b.y0 >= ZONE.y0 && b.y1 <= ZONE.y1) break;
    const zc = { x: (ZONE.x0 + ZONE.x1) / 2, y: (ZONE.y0 + ZONE.y1) / 2 };
    const dx = zc.x - (b.x0 + b.x1) / 2, dy = zc.y - (b.y0 + b.y1) / 2;
    if (Math.hypot(dx, dy) > 20) {
      await page.mouse.move(zc.x - dx, zc.y - dy); await page.mouse.down();
      await page.mouse.move(zc.x, zc.y, { steps: 20 }); await page.mouse.up();
      ici = zc; await page.waitForTimeout(1200);
    }
    if (b.x1 - b.x0 > (ZONE.x1 - ZONE.x0) * 0.95 || b.y1 - b.y0 > (ZONE.y1 - ZONE.y0) * 0.95) {
      await page.mouse.move(zc.x, zc.y); await page.mouse.wheel(0, 200); await page.waitForTimeout(1500);
    }
  }
  const p = (await projeter(page, tr)).filter((q) => q.x >= ZONE.x0 - 6 && q.x <= ZONE.x1 + 6 && q.y >= ZONE.y0 - 6 && q.y <= ZONE.y1 + 6);
  const out = p.length ? [p[0]] : [];
  for (const q of p) { const d = out[out.length - 1]; if (Math.hypot(q.x - d.x, q.y - d.y) >= 10) out.push(q); }
  note(`trace GPX du topo : ${trace.length} points, montée ${tr.length}, ${out.length} dessinés`);
  return out.length >= 4 ? out : itineraireAEcran(page);
}

// Acte 2 « Vivre » (Seb, 5/12) : le jour J on suit la trace (GPS simulé le long du topo), puis la batterie et le mode poche.
// Sans données de démo pour l'instant : pas encore de voiture qui roule ni de voiture garée (il faut deux comptes).
async function acte2(page, ctx, trace, t0) {
  // Préparation sans texte (coupée au montage) : la trace du Col Claire dessinée comme à l'acte 1.
  await texte(page, '', 0);
  await toucher(page, 'button[aria-label="Rechercher un lieu"]', 500);
  await page.keyboard.type('col claire', { delay: 60 });
  await page.waitForTimeout(5000);
  const topos = page.locator('li:not(.search-cat) > button').filter({ hasText: /col claire/i }).filter({ hasText: /topo ·/ });
  const nord = topos.filter({ hasText: /versant nord/i });
  await toucher(page, (await nord.count()) ? nord.first() : topos.first(), 5000);
  await toucher(page, page.getByRole('button', { name: /Sur la carte/ }).first(), 5000);
  const chemin = await cheminDuTopo(page, trace());
  note(`acte 2 : itinéraire ${chemin.length} points écran, trace GPX ${trace().length} points`);
  const bas = await page.evaluate(() => {
    const r = [...document.querySelectorAll('button[aria-label^="Fermer"]')].map((b) => b.getBoundingClientRect())
      .filter((x) => x.width > 0 && x.top > innerHeight - 260 && x.bottom <= innerHeight).sort((a, b) => b.top - a.top)[0];
    return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
  });
  if (bas) await toucher(page, bas, 1000);
  await toucher(page, 'button[aria-label="Calques de la carte"]', 800);
  await toucher(page, 'button[aria-label="Tracer un parcours au doigt"]', 1000);
  await va(page, chemin[0], 300);
  await page.mouse.down(); await page.waitForTimeout(700);
  for (const q of chemin.slice(1)) await page.mouse.move(q.x, q.y, { steps: 2 });
  await page.mouse.up(); ici = chemin[chemin.length - 1];
  await page.waitForTimeout(2500);
  note(`acte 2 : début du film à ${Math.round((Date.now() - t0) / 1000)} s`);

  // Scène 9 : le jour J, au parking, on commence la trace et on la suit.
  const pts = montee(trace());
  if (pts.length < 2) throw new Error('acte 2 : pas de trace GPX du topo pour simuler le GPS');
  await ctx.grantPermissions(['geolocation']);
  await ctx.setGeolocation({ longitude: pts[0][0], latitude: pts[0][1], accuracy: 8 });
  await texte(page, 'Le jour J, au parking du Pont d\'Arsine : Commencer la trace.', 900);
  await toucher(page, page.getByRole('button', { name: /Commencer la trace/ }).first(), 3000);
  await texte(page, 'On suit sa trace : on voit où on est, et ce qui reste à monter.', 300);
  await main(page, false);
  const pas = Math.max(1, Math.floor(pts.length / 45));
  for (let i = 0; i < pts.length; i += pas) {
    await ctx.setGeolocation({ longitude: pts[i][0], latitude: pts[i][1], accuracy: 8 });
    await page.waitForTimeout(450);
  }
  await page.waitForTimeout(1500);
  await main(page, true);

  // Scène 11 : économiser la batterie.
  await texte(page, 'Pour tenir toute la journée : Batterie, puis Mode poche.', 600);
  await toucher(page, 'button[aria-label^="Batterie"]', 2500);
  // Le mode poche est grisé dans le navigateur (téléphone seulement) : la main le montre sans le toucher,
  // la légende dit le reste (Seb, 5/12 : « on n'est pas obligé de le démontrer »).
  const poche = page.locator('button[aria-label^="Mode poche"]');
  if (await poche.isVisible().catch(() => false)) await va(page, await centre(page, poche), 2500);
  else note('acte 2 : bouton Mode poche absent');
  await texte(page, 'Téléphone dans la poche : l\'écran s\'éteint, la trace continue. On le ressort : il se rallume.', 600);
  await page.waitForTimeout(3500);
  await toucher(page, 'button[aria-label^="Batterie"]', 1200);
  await texte(page, '', 800);
}

async function centre(page, sel) {
  const loc = typeof sel === 'string' ? page.locator(sel).first() : sel;
  await loc.waitFor({ state: 'visible', timeout: 10_000 });
  // Un bouton plus bas dans une page qui défile (ex. « Sur la carte » au bout du topo) : on l'amène à l'écran.
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(300);
  const b = await loc.boundingBox();
  if (!b) throw new Error(`introuvable : ${sel}`);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

// La main va doucement d'un point à l'autre (la souris de Playwright, en petits pas).
let ici = { x: 200, y: 700 };
async function va(page, p, ms = 700) {
  const pas = Math.max(8, Math.round(ms / 16));
  await page.mouse.move(p.x, p.y, { steps: pas });
  ici = p;
}
async function toucher(page, sel, attente = 900) {
  const p = typeof sel === 'object' && 'x' in sel ? sel : await centre(page, sel);
  await va(page, p);
  await page.waitForTimeout(250);
  await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up();
  await page.waitForTimeout(attente);
}
async function appuiLong(page, sel, ms = 900, attente = 1200) {
  const p = typeof sel === 'object' && 'x' in sel ? sel : await centre(page, sel);
  await va(page, p);
  await page.waitForTimeout(250);
  await page.mouse.down(); await page.waitForTimeout(ms); await page.mouse.up();
  await page.waitForTimeout(attente);
}
async function glisser(page, sel, dx, dy = 0, attente = 1200) {
  const p = typeof sel === 'object' && 'x' in sel ? sel : await centre(page, sel);
  await va(page, p);
  await page.waitForTimeout(200);
  await page.mouse.down();
  await page.mouse.move(p.x + dx, p.y + dy, { steps: 8 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  ici = { x: p.x + dx, y: p.y + dy };
  await page.waitForTimeout(attente);
}
const texte = (page, s, attente = 0) => page.evaluate((x) => window.__film.texte(x), s).then(() => page.waitForTimeout(attente));
const main = (page, on) => page.evaluate((x) => window.__film.main(x), on);

async function film() {
  fs.mkdirSync(DIR, { recursive: true });
  const brut = path.join(DIR, 'images');
  fs.rmSync(brut, { recursive: true, force: true });
  fs.mkdirSync(brut, { recursive: true });
  // FILM_GPU=1 (PC de Seb sous WSL, avec GALLIUM_DRIVER=d3d12 et LD_LIBRARY_PATH=/usr/lib/wsl/lib) :
  // le navigateur dessine avec la vraie carte graphique au lieu de SwiftShader. Sans la variable, rien ne change.
  const nav = await chromium.launch(process.env.FILM_GPU
    ? { args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu'] } : {});
  const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR', timezoneId: 'Europe/Paris', colorScheme: process.env.FILM_CLAIR ? 'light' : 'dark', hasTouch: false });
  await ctx.addInitScript((v) => {
    localStorage.setItem('derniereVue', JSON.stringify(v));
    localStorage.setItem('iconesNiveau', '1');
    localStorage.setItem('activite', 'rando');
    // Seb, 6/12 : la météo sans le voile clair de la « Carte simple ».
    localStorage.setItem('meteoCarteSimple', '0');
  }, CLAIRE);
  await ctx.addInitScript(decor);
  await chercherClaire(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => note(`erreur page : ${e.message}`));
  await page.goto(URL, { waitUntil: 'load' });
  await page.locator('button.acc-plus-tard').click({ timeout: 10_000 }).catch(() => {});
  await page.addStyleTag({ content: '.accueil-voile{display:none!important}' });
  await page.waitForTimeout(9000); // tuiles IGN
  await page.mouse.move(ici.x, ici.y);

  const cam = await camera(page, brut);
  const t0 = Date.now();
  // Topo ouvert : sa trace GPX [[lon, lat], …] sert de chemin au GPS simulé de l'acte 2.
  let traceTopo = [];
  page.on('response', async (r) => {
    if (!/skitour-topo$/.test(new globalThis.URL(r.url()).pathname)) return;
    try { const j = await r.json(); if (Array.isArray(j.trace) && j.trace.length > traceTopo.length) traceTopo = j.trace; } catch { /* pas du JSON */ }
  });
  try {
    await page.waitForTimeout(600);
    if (ACTES.includes('1')) {
    // Scène 0 : la beauté de la carte (Seb, 5/12 : « montrer la beauté de la cartographie »).
    // Seb, 5/12 : dire d'abord ce que montre le film.
    await texte(page, 'Une sortie de ski de randonnée au Col Claire, dans les Écrins, pour montrer quelques-unes des fonctionnalités de l\'application.', 5000);
    await texte(page, 'Samedi, ski de rando avec Léa. La carte IGN, nette jusqu\'au moindre couloir.', 600);
    await va(page, { x: 200, y: 450 }, 200);
    // Seb, 6/12 : zoomer vraiment près, la carte IGN y est encore plus belle.
    for (let i = 0; i < 9; i++) { await page.mouse.wheel(0, -150); await page.waitForTimeout(350); }
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.mouse.down(); await page.mouse.move(120, 380, { steps: 60 }); await page.mouse.up();
    await page.waitForTimeout(3000);
    // La 3D est trop lente et capricieuse sur le VPS (5/12) : la carte à plat seulement.
    for (let i = 0; i < 9; i++) { await page.mouse.wheel(0, 150); await page.waitForTimeout(220); }
    await page.waitForTimeout(1200);

    // Scène 0 bis : naviguer dans les icônes. Pouce vers le milieu = les mots ; vers le bord = icônes seules.
    await main(page, true);
    await texte(page, 'Les icônes : glisse le pouce vers le milieu, chacune dit son nom.', 400);
    await glisser(page, 'button[aria-label="Calques de la carte"]', -70, 0, 2800);
    await texte(page, 'Vers le bord : retour aux icônes seules, la carte reprend sa place.', 400);
    await glisser(page, 'button[aria-label="Calques de la carte"]', 70, 0, 1500);

    // Scène 1 : l'activité. Appui long = l'icône s'explique ; glisser = changer d'activité.
    await texte(page, 'Un doute sur une icône ? Appui long : elle s\'explique.', 600);
    await appuiLong(page, 'button[aria-label*="changer d\'activité"]', 900, 3500);
    await texte(page, 'Un toucher sur la carte referme l\'explication.', 600);
    await toucher(page, { x: 150, y: 470 }, 900);
    await texte(page, 'Pour changer d\'activité : glisser le doigt sur le bouton. On touche le ski.', 900);
    // Le VPS filme lentement : si le glissé n'a pas ouvert le choix (appui long compté à la place), on referme et on recommence.
    const ski = page.getByRole('button', { name: 'Sorties ski', exact: true }).first();
    for (let essai = 0; essai < 3; essai++) {
      await glisser(page, 'button[aria-label*="changer d\'activité"]', -60, 0, 1200);
      if (await ski.isVisible().catch(() => false)) break;
      console.log(`glissé de l'activité sans effet (essai ${essai + 1})`);
      await toucher(page, { x: 150, y: 470 }, 600);
    }
    await toucher(page, ski, 1500);
    await page.keyboard.press('Escape').catch(() => {});

    // Scène 2 : la météo en plan large, jusqu'à la tendance.
    await texte(page, 'La météo : un toucher sur Météo. Ici, demain après-midi.', 1200);
    // Filmé le soir : la météo s'ouvre sur la nuit, avec des lunes (Seb : « horrible », 5/12 : « ni lunes ni Nuit »).
    // L'écran est figé sur le doigt qui touche Météo pendant qu'on passe à demain après-midi, puis il s'efface.
    const btMeteo = 'button[aria-label="Météo et météo montagne"], button[aria-label="Météo sur la carte"]';
    await va(page, await centre(page, btMeteo));
    await page.waitForTimeout(300);
    const figeM = (await page.screenshot({ type: 'jpeg', quality: 90 })).toString('base64');
    await page.evaluate((x) => window.__film.image(`data:image/jpeg;base64,${x}`), figeM);
    await page.waitForTimeout(450);
    await toucher(page, btMeteo, 1500);
    await main(page, false);
    await page.locator('button[aria-label="Jour suivant"]').first().click({ timeout: 5000 }).catch(() => note('météo : pas de Jour suivant'));
    await page.waitForTimeout(500);
    const am = page.getByRole('button', { name: 'Après-midi', exact: true }).first();
    if (await am.isEnabled().catch(() => false)) await am.click().catch(() => {}); else note('météo : Après-midi indisponible');
    await page.waitForTimeout(2500);
    await main(page, true);
    await page.evaluate(() => window.__film.image(null));
    await page.waitForTimeout(1200);
    await texte(page, 'On prend du recul : toutes les Alpes du Sud.', 600);
    await main(page, false);
    await va(page, { x: 170, y: 420 }, 300);
    for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(160); }
    // Le VPS charge lentement les tuiles : on attend une carte pleine.
    await page.waitForTimeout(6000);
    await main(page, true);
    await texte(page, 'Les jours suivants : Météo-France pour 4 jours, puis la tendance jusqu\'à 14 jours.', 800);
    for (let i = 0; i < 4; i++) await toucher(page, 'button[aria-label="Jour suivant"]', 350);
    await page.waitForTimeout(1200);

    // Scène 3 : la loupe trouve le Col Claire, puis Meteoblue pour cet endroit (Seb, 5/12).
    await texte(page, 'Pour aller au Col Claire : la loupe.', 600);
    await toucher(page, 'button[aria-label="Rechercher un lieu"]', 600);
    await page.keyboard.type('col claire', { delay: 110 });
    await page.waitForTimeout(3500);
    await texte(page, 'On touche le bon résultat : la carte y va.', 500);
    const lieu = page.locator('li, button').filter({ hasText: /col claire/i }).filter({ hasNotText: /topo ·|sortie ·/ }).first();
    await toucher(page, lieu, 3000);
    await texte(page, 'Le Col Claire est sous la mire : Meteoblue donne sa météo détaillée.', 900);
    const popup = ctx.waitForEvent('page', { timeout: 15_000 }).catch(() => null);
    await toucher(page, 'button[aria-label="Meteoblue au centre de la carte, ce jour-là"]', 300);
    const mb = await popup;
    if (mb) {
      await mb.waitForLoadState('load', { timeout: 20_000 }).catch(() => {});
      // Le bandeau de consentement de Meteoblue : on accepte, comme le ferait quelqu'un.
      await mb.getByRole('button', { name: /^(OK|Accepter|J'accepte)/ }).first().click({ timeout: 8000 }).catch(() => note('Meteoblue : pas de bandeau'));
      await mb.waitForTimeout(3000);
      const img = await mb.screenshot({ type: 'jpeg', quality: 85 });
      note(`Meteoblue : ${mb.url().slice(0, 120)}`);
      await mb.close();
      await main(page, false);
      await page.evaluate((s) => window.__film.image(s), `data:image/jpeg;base64,${img.toString('base64')}`);
      await page.waitForTimeout(3500);
      await page.evaluate(() => window.__film.image(null));
    } else note('Meteoblue : pas de fenêtre ouverte');
    await page.keyboard.press('Escape').catch(() => {});
    // Scène 4 : les sorties Skitour récentes, puis les conditions du massif.
    await texte(page, 'Est-ce que ça passe ? Un toucher sur Ski : les dernières sorties Skitour.', 900);
    await toucher(page, 'button[aria-label*="changer d\'activité"]', 4500);
    await texte(page, 'Et les conditions : avalanche, neige, météo du massif.', 700);
    await toucher(page, 'button[aria-label="Conditions : avalanche, neige et météo"]', 6000);
    await page.mouse.wheel(0, 500); await page.waitForTimeout(2500);
    // Défilées, la barre des heures (collante) passe sur la croix : on remonte d'abord.
    await page.mouse.wheel(0, -800); await page.waitForTimeout(900);
    // Les conditions s'ouvrent dans leur propre fenêtre, sur la liste Ski : on touche la croix « Fermer »
    // la plus haute de l'écran tant qu'il en reste une (au plus 3).
    for (let i = 0; i < 3; i++) {
      const p = await page.evaluate(() => {
        const bs = [...document.querySelectorAll('button[aria-label="Fermer"]')].map((b) => b.getBoundingClientRect())
          .filter((r) => r.width > 0 && r.top >= 0 && r.top < 140).sort((x, y) => x.top - y.top);
        const tous = [...document.querySelectorAll('button[aria-label="Fermer"]')].map((b) => { const r = b.getBoundingClientRect(); return `${b.className}@${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)}`; });
        const c = bs[0] ? { x: bs[0].x + bs[0].width / 2, y: bs[0].y + bs[0].height / 2 } : null;
        const sous = c ? document.elementFromPoint(c.x, c.y) : null;
        return { c, info: `${tous.join(' ')} | sous le doigt : ${sous ? sous.tagName + '.' + sous.className : '-'}` };
      }).then((r) => { note(`croix ${i} : ${r.info}`); return r.c; });
      if (!p) break;
      await toucher(page, p, 900);
    }

    // Scène 5 : le topo du Col Claire, par la loupe.
    await texte(page, 'Le topo : la loupe encore. La dernière sortie Skitour au Col Claire y est aussi, avec sa date.', 700);
    await toucher(page, 'button[aria-label="Rechercher un lieu"]', 600);
    await page.keyboard.type('col claire', { delay: 110 });
    await page.waitForTimeout(5000);
    // La ligne elle-même (li > button), pas la catégorie entière qui contient tout.
    const topos = page.locator('li:not(.search-cat) > button').filter({ hasText: /col claire/i }).filter({ hasText: /^topo ·|topo ·/ });
    await topos.first().waitFor({ timeout: 10000 });
    note(`topos Col Claire : ${(await topos.allInnerTexts()).map((x) => x.replace(/\s+/g, ' ')).join(' | ')}`);
    const nord = topos.filter({ hasText: /versant nord/i });
    const topo = (await nord.count()) ? nord.first() : topos.first();
    await toucher(page, topo, 6000);
    await page.mouse.wheel(0, 600); await page.waitForTimeout(2000);
    await texte(page, 'Sur la carte : le départ et l\'itinéraire.', 500);
    await toucher(page, page.getByRole('button', { name: /Sur la carte/ }).first(), 5000);

    // La météo (allumée depuis la scène 2) cache la carte et le sous-menu Calques : on la ferme.
    const meteoX = page.locator('button[aria-label="Fermer la météo"]');
    if (await meteoX.isVisible().catch(() => false)) await toucher(page, meteoX, 900);

    // Le col en relief, après la météo fermée : son panneau couvrait « Vue 3D » (essai PC 5/12). (Seb, 5/12 : « montrer la 3D pour bien voir le col »).
    // Essai PC 5/12 (Seb) : la 3D « pourrie au début » le temps que le relief se charge, et vue du mauvais côté pour un
    // col nord. L'écran est figé (capture posée par-dessus) pendant que le relief se charge et que la carte tourne vers
    // le sud (on arrive du parking, au nord) ; puis la capture s'efface sur la 3D prête.
    try {
      await texte(page, 'On s\'approche du col par le vallon, au nord.', 300);
      // Le panneau des topos reste ouvert : il garde l'itinéraire vert du topo sur la carte (zoom au clavier).
      // L'étiquette « Col Claire » de la recherche, en 3D, ferait un voile gris sur le col : on l'enlève.
      const etiquette = page.locator('button[aria-label="Enlever l\'étiquette"]').first();
      if (await etiquette.isVisible().catch(() => false)) await toucher(page, etiquette, 800);
      await cadrer3D(page);
      await page.waitForTimeout(1500);
      await texte(page, 'En relief : Calques › Vue 3D, pour voir le col tel qu\'il est.', 400);
      await toucher(page, 'button[aria-label="Calques de la carte"]', 900);
      await va(page, await centre(page, 'button[aria-label="Vue 3D du relief"]'));
      await page.waitForTimeout(300);
      const fige = (await page.screenshot({ type: 'jpeg', quality: 90 })).toString('base64');
      await page.evaluate((s) => window.__film.image(`data:image/jpeg;base64,${s}`), fige);
      await page.waitForTimeout(450);
      await toucher(page, 'button[aria-label="Vue 3D du relief"]', 600);
      couper(true); // écran figé : la mise en relief et le demi-tour se font dessous, coupés au montage
      // Clic droit glissé (rotation de MapLibre, ≈ 0,8° par pixel) : 225 px vers la droite ≈ un demi-tour.
      const cx = 160, cy = 470;
      await main(page, false);
      await page.evaluate(() => { window.__filmSilence = true; });
      await page.mouse.move(cx, cy); await page.mouse.down({ button: 'right' });
      for (let i = 1; i <= 15; i++) { await page.mouse.move(cx + i * 15, cy, { steps: 2 }); await page.waitForTimeout(30); }
      await page.mouse.up({ button: 'right' }); ici = { x: cx + 225, y: cy };
      // Seb, 6/12 : attendre que le relief soit chargé ; l'attente (écran figé) est coupée au montage.
      await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => note('3D : relief encore en chargement après 15 s'));
      await page.waitForTimeout(2500);
      couper(false);
      await page.mouse.move(380, 250); ici = { x: 380, y: 250 };
      await page.evaluate(() => { window.__filmSilence = false; });
      await main(page, true);
      await page.evaluate(() => window.__film.image(null));
      await page.waitForTimeout(2500);
      await texte(page, '', 5500); // la légende cachait le col, en haut
      await page.screenshot({ path: path.join(DIR, '3d.png') }).catch(() => {});
      await toucher(page, 'button[aria-label="Calques de la carte"]', 900);
      await toucher(page, 'button[aria-label="Vue 3D du relief"]', 2500);
    } catch (e) { note(`3D : ${e.message.split('\n')[0]}`); }

    // Scène 6 : on dessine soi-même sa trace sur l'itinéraire du topo, puis le profil (Seb, 5/12).
    try {
      const chemin = await cheminDuTopo(page, traceTopo);
      note(`itinéraire du topo : ${chemin.length} points`);
      // Le panneau des topos (en bas) prendrait le doigt : on le ferme par sa croix la plus basse.
      const bas = await croixDuBas(page);
      note(`croix du bas : ${JSON.stringify(bas)}`);
      if (bas) await toucher(page, bas, 1200);
      if (chemin.length >= 4) {
        await texte(page, 'Sa propre trace : Calques › Traces, puis appui long et on glisse le doigt sur l\'itinéraire.', 600);
        await toucher(page, 'button[aria-label="Calques de la carte"]', 900);
        await toucher(page, 'button[aria-label="Tracer un parcours au doigt"]', 1200);
        if (!(await page.locator('.draw-banner').isVisible().catch(() => false))) throw new Error('mode tracé pas ouvert');
        await va(page, chemin[0], 500);
        await page.mouse.down(); await page.waitForTimeout(700);
        for (const q of chemin.slice(1)) await page.mouse.move(q.x, q.y, { steps: 2 });
        await page.mouse.up(); ici = chemin[chemin.length - 1];
        await page.waitForTimeout(2500);
        await texte(page, 'Le profil : dénivelé, et la pente à chaque pas.', 500);
        const prof = page.getByLabel('Afficher le profil');
        if (await prof.isVisible().catch(() => false)) await toucher(page, prof, 5000);
        else note('profil : case introuvable');
        // Le menu de la trace cache le sous-menu Calques : on le referme (la trace reste sur la carte).
        const fm = page.locator('button[aria-label="Fermer le menu de la trace"]');
        if (await fm.isVisible().catch(() => false)) await toucher(page, fm, 1200);
      }
    } catch (e) { note(`trace : ${e.message.split('\n')[0]}`); }

    // Scène 7 (Seb, 6/12) : dans l'acte 1, l'ensoleillement seul ; les pentes et les ombres passent dans la scène Tom et Léa.
    await page.evaluate(() => window.__film.bas(true));
    await texte(page, 'Calques › Soleil : au soleil la neige transforme, à l\'ombre elle reste froide.', 500);
    const soleil = page.locator('button[aria-label^="Carte Soleil"], button[aria-label^="Ensoleillement"]').first();
    for (let i = 0; i < 2 && !(await soleil.isVisible().catch(() => false)); i++) {
      await toucher(page, 'button[aria-label="Calques de la carte"]', 1200);
      note(`Calques ouvert : ${(await page.locator('.sous button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')))).join(' | ')}`);
    }
    await toucher(page, soleil, 8000);
    await page.evaluate(() => window.__film.bas(false));
    await texte(page, '', 1200);
    }

    if (ACTES.includes('2')) await acte2(page, ctx, () => traceTopo, t0);
  } catch (e) {
    note(`ÉCHEC : ${e.message}`);
    await page.screenshot({ path: path.join(DIR, 'echec.png') }).catch(() => {});
  }
  await cam.stop();
  await nav.close();
  note(`${cam.images.length} images`);
  if (cam.images.length > 1) monter(cam.images, brut, path.join(DIR, 'pilote.mp4'));
  fs.rmSync(brut, { recursive: true, force: true });
  fs.writeFileSync(path.join(DIR, 'journal.txt'), log.join('\n') + '\n');
}

// Lancé directement : le film. Requis (e2e/film-deux.cjs) : les outils de tournage seulement.
if (require.main === module) film().catch((e) => { console.error(e); process.exit(1); });
module.exports = { couper, cadrer3D, projeter, decor, camera, monter, va, toucher, appuiLong, glisser, centre, texte, main, note, log, CLAIRE };
