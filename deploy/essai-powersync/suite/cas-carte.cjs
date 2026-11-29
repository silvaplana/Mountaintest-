/**
 * 🗺 « Montrer ma carte » hors appel par le serveur (REST + SSE, Seb 29/11). Seb montre sa carte au groupe, Julie
 * suit. On regarde ce que Julie REÇOIT (appel.ts, suivreCartes), pas ce que sa carte affiche : le banc n'a pas de
 * carte à l'écran. Le chemin LiveKit (pendant un appel) n'est pas joué ici : il faudrait un serveur LiveKit.
 */
const B = require('./banc.cjs');
const { js, jusqua, groupe, couper, retablir, lent, instable, perdreReponse, attendre } = B;

/** Le module des appels, celui que l'appli a chargé, et ce que ce téléphone reçoit. */
const brancher = async (a) => {
  // Le panneau d'accueil cache la carte au premier lancement.
  const ok = a.page.getByText("C'est parti", { exact: true });
  if (await ok.count()) await ok.first().click();
  await js(a, async () => {
  const vus = performance.getEntriesByType('resource').map((r) => r.name);
  window.A = await import(vus.find((n) => n.includes('/src/buddies/appel.ts')) ?? '/src/buddies/appel.ts');
  window.J = await import(vus.find((n) => n.includes('/src/buddies/journal.ts')) ?? '/src/buddies/journal.ts');
  window.J._diagnostic(Date.now() / 1000 + 3600); window.J._viderJournal();
  window.recu = []; window.reperes = [];
  window.A.suivreCartes((m, de) => window.recu.push({ ...m, de: de.id }), () => undefined);
  window.A.suivreDoigts((d) => window.reperes.push(d));
  localStorage.removeItem('carte-transport');
  });
};
/** Seb montre sa carte au groupe, Julie accepte. Rend l'identifiant de la carte. */
async function montrer(seb, julie, g) {
  await brancher(seb); await brancher(julie);
  const carte = await js(seb, async (g) => {
    let id;
    await window.A.proposerMaCarte({ groupe: g }, 'Essai', async () => { id = window.S.envoyerMessage({ groupe: g }, { nature: 'carte', texte: 'sse' }); await window.S.synchroniser(); return id; });
    return id;
  }, g);
  await js(julie, ([c, g]) => window.A.suivreUneCarte(c, { groupe: g }, 'Seb'), [carte, g]);
  return carte;
}
/** Seb bouge VRAIMENT sa carte (molette et glisser sur la carte de l'appli), `n` gestes, un toutes les `ms`. */
async function bouger(seb, n, ms) {
  const c = await seb.page.locator('canvas.maplibregl-canvas').first().boundingBox();
  if (!c) throw new Error('pas de carte à l\'écran chez Seb');
  const x = c.x + c.width / 2, y = c.y + c.height / 2;
  for (let i = 0; i < n; i++) {
    await seb.page.mouse.move(x, y);
    if (i % 2) await seb.page.mouse.wheel(0, i % 4 === 1 ? -120 : 100);
    else { await seb.page.mouse.down(); await seb.page.mouse.move(x + 40, y + 25, { steps: 4 }); await seb.page.mouse.up(); }
    await attendre(ms);
  }
}
/** Ce que le serveur garde de la carte de Seb (lu comme Seb : il ne devient pas « suiveur »). */
const auServeur = async (seb, carte) => (await (await fetch(`${B.API}/cartes/${carte}/etat`, { headers: { Authorization: `Bearer ${seb.jeton}` } })).json()).messages;
const derniere = (julie, k) => js(julie, (k) => { const m = [...window.recu].reverse().find((x) => k in x); return m ? m[k] : null; }, k);
const cle = (v) => v && JSON.stringify([v.c, v.z, v.b, v.p]);
/** Julie finit avec la vue que le serveur tient de Seb, et le serveur a la vraie vue de la carte de Seb. */
async function memeVue(seb, julie, carte, delai = 15_000) {
  let s, j;
  const t = await jusqua(`même vue chez ${julie.sub} qu'au serveur`, async () => {
    s = (await auServeur(seb, carte)).find((m) => 'carte' in m)?.carte; j = await derniere(julie, 'carte');
    return s && cle(s) === cle(j);
  }, delai).catch(async (e) => { throw new Error(`${e.message} : serveur ${cle(s)}, Julie ${cle(j)}\n${await journaux(seb, julie)}`); });
  const vraie = await js(seb, () => { const el = document.querySelector('.maplibregl-map'); return el ? null : 'pas de carte'; });
  if (vraie) throw new Error(vraie);
  return t;
}
/** Aucun morceau ne recule chez Julie : les numéros (époque, n) croissent pour chaque nature. */
const sansRecul = (julie) => js(julie, () => {
  const der = {};
  for (const m of window.recu) {
    const k = Object.keys(m).find((x) => !['s', 'n', 'de'].includes(x));
    if (m.n == null) continue;
    const v = [m.s ?? 0, m.n];
    if (der[k] && (v[0] < der[k][0] || (v[0] === der[k][0] && v[1] < der[k][1]))) return `${k} recule : ${der[k]} puis ${v}`;
    der[k] = v;
  }
  return null;
});
/** La fin des journaux des deux téléphones, pour comprendre un échec. */
const journaux = async (...tel) => (await Promise.all(tel.map(async (a) => `--- journal de ${a.sub}\n` + (await js(a, () => window.J.journal()).catch(() => '?')).split('\n').slice(-25).join('\n')))).join('\n');
const finir = async (seb, julie) => {
  await js(seb, () => window.A.montrerMaCarte(false));
  await jusqua(`fin chez ${julie.sub}`, () => js(julie, () => window.A.appelEnCours() === null), 15_000)
    .catch(async (e) => { throw new Error(`${e.message}\n${await journaux(seb, julie)}`); });
  await jusqua(`fin chez ${seb.sub}`, () => js(seb, () => window.A.appelEnCours() === null), 15_000);
};

module.exports = [
  { nom: 'Julie suit : Seb bouge sa carte 30 fois en 6 s, Julie finit sur la même vue, rien ne recule', f: async ({ seb, julie }) => {
    const g = await groupe(seb, [julie]);
    const carte = await montrer(seb, julie, g);
    await jusqua('Julie suit Seb', () => js(julie, () => window.A.appelEnCours()?.suit?.id != null), 10_000);
    await attendre(1000);
    const avant = cle((await auServeur(seb, carte)).find((m) => 'carte' in m)?.carte);
    await bouger(seb, 30, 150);
    const t = await memeVue(seb, julie, carte);
    const apres = cle((await auServeur(seb, carte)).find((m) => 'carte' in m)?.carte);
    if (avant === apres) throw new Error(`la carte de Seb n'a pas bougé (${avant})`);
    const r = await sansRecul(julie); if (r) throw new Error(r);
    const n = await js(julie, () => window.recu.filter((m) => 'carte' in m).length);
    await finir(seb, julie);
    return `${n} vues reçues, même vue ${t} ms après le dernier geste`;
  } },

  { nom: 'Flux de Julie coupé pendant que Seb bouge, puis rétabli : elle rattrape la vue', f: async ({ seb, julie }) => {
    const g = await groupe(seb, [julie]);
    const carte = await montrer(seb, julie, g);
    await bouger(seb, 4, 150);
    await memeVue(seb, julie, carte);
    couper(julie, 'flux');
    const avant = await js(julie, () => window.recu.length);
    await bouger(seb, 10, 150);
    await attendre(500);
    if ((await js(julie, () => window.recu.length)) !== avant) throw new Error('Julie a reçu des morceaux alors que son flux était coupé');
    await retablir(julie);
    const t = await memeVue(seb, julie, carte, 30_000);
    await finir(seb, julie);
    return `vue rattrapée ${t} ms après le retour du réseau`;
  } },

  { nom: 'Réseau de Seb lent (400 ms), instable, réponses perdues : Julie finit sur la même vue', f: async ({ seb, julie }) => {
    const g = await groupe(seb, [julie]);
    const carte = await montrer(seb, julie, g);
    lent(seb, 400); instable(seb, 0.3);
    perdreReponse(seb, /POST \/cartes\/.*\/etat/, 3);
    await bouger(seb, 20, 120);
    await retablir(seb);
    const t = await memeVue(seb, julie, carte, 30_000);
    const r = await sansRecul(julie); if (r) throw new Error(r);
    await finir(seb, julie);
    return `même vue ${t} ms après le retour à un réseau normal`;
  } },

  { nom: 'Julie arrive après le début : elle lit la vue déjà là', f: async ({ seb, julie }) => {
    const g = await groupe(seb, [julie]);
    await brancher(seb); await brancher(julie);
    const carte = await js(seb, async (g) => {
      let id;
      await window.A.proposerMaCarte({ groupe: g }, 'Essai', async () => { id = window.S.envoyerMessage({ groupe: g }, { nature: 'carte', texte: 'sse' }); await window.S.synchroniser(); return id; });
      return id;
    }, g);
    await bouger(seb, 6, 100);
    await attendre(1000);
    await js(julie, ([c, g]) => window.A.suivreUneCarte(c, { groupe: g }, 'Seb'), [carte, g]);
    await memeVue(seb, julie, carte, 10_000);
    await finir(seb, julie);
  } },
  { nom: 'Montrer du doigt : le repère de Julie arrive chez Seb, puis disparaît', f: async ({ seb, julie }) => {
    const g = await groupe(seb, [julie]);
    await montrer(seb, julie, g);
    await bouger(seb, 2, 100);
    await js(julie, () => window.A.montrer(6.2, 45.2));
    await jusqua('repère chez Seb', () => js(seb, () => window.reperes.some((d) => !d.moi && d.pos?.[0] === 6.2)), 15_000);
    await js(julie, () => window.A.effacerDoigt());
    await jusqua('repère enlevé chez Seb', () => js(seb, () => window.reperes.filter((d) => !d.moi).at(-1)?.pos == null), 15_000);
    await finir(seb, julie);
  } },
];
