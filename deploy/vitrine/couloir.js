// Animation « Préparer ta sortie à plusieurs » (version longue, Seb 1/12) : Tom expose un couloir à Léa.
// Deux téléphones dessinés ; les cartes sont de vraies captures de l'appli (fond, pentes, ombres du 23 avril
// heure par heure, parking, tuiles hors ligne), précalculées par le test GitHub. Tout le reste est en HTML.
document.querySelectorAll('[data-couloir]').forEach(function (racine) {
  const C = window.COULOIRS[racine.dataset.couloir];
  const tels = { tom: racine.querySelector('[data-qui=tom]'), lea: racine.querySelector('[data-qui=lea]') };
  const NOMS = { tom: 'Tom', lea: 'Léa' };
  const lent = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Construit l'écran d'un téléphone.
  function ecran(qui) {
    const d = C.dossier;
    const ombres = C.ombres.map((h) => `<img class="x ombre" data-h="${h}" src="${d}/carte-ombres-${h}.jpg" alt="">`).join('');
    const D = C.detail;
    const dessin = (tr, del) => `<svg viewBox="0 0 390 555"><polyline class="trait halo" points="${tr.map((p) => p.join(',')).join(' ')}"/><polyline class="trait" points="${tr.map((p) => p.join(',')).join(' ')}"/>${del ? `
          <g class="x repere" transform="translate(${del.join(' ')})"><circle r="16" class="cercle"/>
            <rect x="20" y="-17" width="${C.delicatTexte.length * 9 + 22}" height="34" rx="17"/><text x="31" y="7">${C.delicatTexte}</text></g>` : ''}</svg>`;
    const calques = `<img class="x pentes" src="${d}/carte-pentes.jpg" alt="">${ombres}`;
    // Col Claire : la course entière, puis un zoom sur l'ascension finale où vivent pentes, ombres et point délicat.
    const origine = D ? `transform-origin:${(D.zoom[0] / 3.9).toFixed(1)}% ${(D.zoom[1] / 5.55).toFixed(1)}%;--echelle:${D.echelle}` : '';
    return `
      <div class="monde vue" style="${origine}"><img src="${d}/carte-fond.jpg" alt="">${D ? '' : calques}${dessin(C.trace, D ? null : C.delicat)}</div>
      ${D ? `<div class="monde x detail"><img src="${d}/carte-fond-detail.jpg" alt="">${calques}${dessin(D.trace, D.delicat)}</div>` : ''}
      <div class="x badge3d">3D</div>
      <div class="x legende"><i style="background:#FFE600"></i>30°<i style="background:#FF9900"></i>35°<i style="background:#E3170A"></i>40°<i style="background:#9B30D9"></i>45°</div>
      <img class="x plein parking" src="${d}/carte-parking.jpg" alt="">
      <img class="x plein hl" src="${d}/ecran-hors-ligne.jpg" alt="">
      <img class="x plein loupe" src="${d}/ecran-loupe.jpg" alt="">
      <img class="x plein topo" src="${d}/ecran-topo.jpg" alt="">
      <div class="x bandeau"><svg><use href="#icCarte"/></svg>${qui === 'tom' ? 'Tu montres ta carte' : 'Tom te montre sa carte'}</div>
      <div class="x profil"><svg viewBox="0 0 300 92" preserveAspectRatio="none"><path class="aire" d="${C.profil} L300,92 L0,92 Z"/><path class="ligne" d="${C.profil}"/></svg><span>${C.profilTexte}</span></div>
      ${(C.vues3d || []).map((h) => `<img class="x plein trois-d" data-h="${h}" src="${d}/carte-3d-ombres-${h}.jpg" alt="">`).join('')}
      <div class="x heure"><b>9:00</b><span>23 avril</span><i class="piste"><i class="bouton"></i></i></div>
      ${qui === 'tom' ? '<svg class="x doigt" viewBox="0 0 48 60"><use href="#icDoigt"/></svg>' : ''}
      <div class="chat"><div class="poignee"></div><div class="titre">${C.titre}</div><div class="fil"></div>
        <div class="saisie">Message<span class="tape"></span></div></div>`;
  }
  for (const q of ['tom', 'lea']) tels[q].querySelector('.ecran').innerHTML = ecran(q);

  const tous = (sel) => [...racine.querySelectorAll(sel)];
  const montre = (sel, on = true, qui) => (qui ? [...tels[qui].querySelectorAll(sel)] : tous(sel)).forEach((e) => e.classList.toggle('on', on));

  // Un message : bulle à droite chez celui qui écrit, à gauche avec son nom chez l'autre. 3 bulles au plus.
  function message(de, texte, lien) {
    for (const q of ['tom', 'lea']) {
      const fil = tels[q].querySelector('.fil');
      const b = document.createElement('div');
      b.className = `bulle${q === de ? ' moi' : ''}${lien ? ' lien' : ''}`;
      b.innerHTML = (q === de ? '' : `<span class="qui">${NOMS[de]}</span>`) + texte;
      fil.appendChild(b);
      while (fil.children.length > 3) fil.firstChild.remove();
    }
  }
  // Le texte qui se tape dans la saisie de celui qui écrit, puis part.
  function tape(de, texte, ms) {
    const t = tels[de].querySelector('.tape');
    t.textContent = texte;
    t.style.transition = 'none'; t.style.clipPath = 'inset(0 100% 0 0)';
    requestAnimationFrame(() => requestAnimationFrame(() => { t.style.transition = `clip-path ${ms}ms steps(${Math.min(30, texte.length)})`; t.style.clipPath = 'inset(0 0 0 0)'; }));
  }
  const efface = (de) => { const t = tels[de].querySelector('.tape'); t.style.transition = 'none'; t.style.clipPath = 'inset(0 100% 0 0)'; };
  // Écrit puis envoie : durée de frappe ms, puis bulle.
  const dit = (de, texte, ms = 900, lien) => [[0, () => tape(de, texte, ms)], [ms + 250, () => { efface(de); message(de, texte, lien); }]];

  const doigt = tels.tom.querySelector('.doigt');
  const pose = (x, y, ms = 700) => { doigt.style.transition = `left ${ms}ms ease-in-out, top ${ms}ms ease-in-out, opacity .3s`; doigt.style.left = `${x}%`; doigt.style.top = `${y}%`; };

  // Le curseur des ombres : le doigt le fait glisser, la carte suit heure par heure, pause sur la bascule.
  function curseur(i) {
    const n = C.ombres.length;
    tous('.ombre').forEach((e) => e.classList.toggle('on', e.dataset.h === C.ombres[i]));
    tous('.heure b').forEach((e) => { e.textContent = C.ombres[i].replace('h', ':'); });
    tous('.heure .bouton').forEach((e) => { e.style.left = `${(i / (n - 1)) * 100}%`; });
    pose(14 + (i / (n - 1)) * 70, 17, 450);
  }
  const ombres = () => {
    const pas = [];
    let t = 0;
    C.ombres.forEach((h, i) => { pas.push([t, () => curseur(i)]); t += h === C.bascule ? 2200 : 550; });
    return pas;
  };

  // Le scénario de Seb, scène par scène : [délai depuis la scène précédente (ms), actions...].
  const S = [];
  let t = 0;
  const scene = (attente, actions) => { t += attente; for (const [d, f] of actions) S.push([t + d, f]); };
  const une = (f) => [[0, f]];

  scene(600, dit('tom', `Salut Léa ! Demain, ${C.nom} ?`, 1100));
  scene(2200, dit('lea', 'Grave ! Montre-moi', 700));
  // Tom cherche dans la loupe puis ouvre le topo Skitour ; il l'envoie à Léa, qui l'ouvre dans l'appli.
  scene(1700, une(() => { montre('.loupe', true, 'tom'); doigt.classList.add('on'); pose(50, 24, 1); }));
  scene(2000, une(() => { montre('.topo', true, 'tom'); doigt.classList.remove('on'); }));
  scene(1200, dit('tom', `Le topo Skitour : ${C.topo}`, 900, true));
  scene(1500, une(() => montre('.topo', true, 'lea')));
  // Sur la carte : Tom montre sa carte, la trace se dessine chez les deux.
  scene(2200, une(() => { montre('.loupe', false); montre('.topo', false); montre('.bandeau'); }));
  scene(600, une(() => racine.classList.add('trace')));
  scene(300, dit('tom', 'Voici la trace que je propose', 900));
  scene(1600, une(() => montre('.profil')));
  scene(600, dit('lea', 'Belle montée !', 600));
  scene(1800, une(() => montre('.profil', false)));
  if (C.detail) {
    scene(200, dit('tom', C.detailMessage, 1100));
    scene(1700, une(() => racine.classList.add('zoom')));
    scene(900, une(() => montre('.detail')));
    scene(900, une(() => {}));
  }
  scene(2200, une(() => { doigt.classList.add('on'); pose((C.detail || C).delicat[0] / 3.9, ((C.detail || C).delicat[1] - 0.14 * 555) / 555 * 71.2, 1); }));
  scene(200, une(() => montre('.repere')));
  scene(200, dit('tom', C.delicatMessage, 1000));
  scene(2000, une(() => doigt.classList.remove('on')));
  scene(200, dit('lea', 'Tu peux montrer les pentes ?', 900));
  scene(1800, une(() => { montre('.pentes'); montre('.legende'); }));
  scene(1400, dit('lea', C.pentesReponse, 800));
  // Les ombres du 23 avril : Tom fait glisser l'heure, le couloir passe de l'ombre au soleil.
  scene(2200, une(() => { montre('.pentes', false); montre('.legende', false); montre('.repere', false); montre('.heure'); curseur(0); doigt.classList.add('on'); }));
  scene(600, ombres());
  scene(C.ombres.length * 550 + 1700, une(() => doigt.classList.remove('on')));
  scene(0, dit('tom', C.soleilMessage, 1300));
  // En 3D face au couloir : le soleil y arrive.
  if (C.vues3d) {
    const v = C.vues3d;
    scene(2400, une(() => { racine.classList.add('en3d'); montre('.badge3d'); }));
    const vue3d = (h) => {
      const n = C.ombres.length, i = Math.max(0, C.ombres.indexOf(h));
      tous('.trois-d').forEach((e) => e.classList.toggle('on', e.dataset.h === h));
      tous('.heure b').forEach((e) => { e.textContent = h.replace('h', ':'); });
      tous('.heure .bouton').forEach((e) => { e.style.left = `${(i / (n - 1)) * 100}%`; });
    };
    scene(700, une(() => { vue3d(v[0]); racine.classList.add('photo3d'); }));
    scene(1200, une(() => {}));
    v.slice(1).forEach((h) => scene(h === C.bascule ? 1800 : 1000, une(() => vue3d(h))));
    scene(2200, une(() => {}));
  }
  scene(2600, dit('lea', 'Validé, on fait ça demain ! Montre-moi le parking', 1200));
  scene(2000, une(() => { montre('.heure', false); montre('.ombre', false); montre('.trois-d', false); montre('.badge3d', false); racine.classList.remove('en3d', 'photo3d'); montre('.parking'); }));
  scene(600, dit('tom', C.parkingMessage, 900));
  // Et la carte hors ligne pour demain : les tuiles téléchargées en vert.
  scene(2400, dit('lea', 'Je prends la carte hors ligne', 900));
  scene(1300, une(() => { montre('.hl', true, 'lea'); montre('.bandeau', false, 'lea'); }));
  scene(2600, dit('lea', 'Tuiles téléchargées, à demain !', 1000));
  scene(3200, une(() => {}));
  const DUREE = t;

  function remise() {
    tous('.on').forEach((e) => e.classList.remove('on'));
    racine.classList.remove('trace', 'zoom', 'en3d', 'photo3d');
    tous('.fil').forEach((f) => { f.innerHTML = ''; });
    efface('tom'); efface('lea');
  }
  if (lent) {
    // Sans animation : la scène des pentes, figée.
    montre('.bandeau'); montre('.pentes'); montre('.repere'); racine.classList.add('trace');
    message('tom', 'Voici la trace que je propose'); message('lea', 'Tu peux montrer les pentes ?');
    return;
  }
  let minuteurs = [];
  function joue() {
    remise();
    minuteurs = S.map(([d, f]) => setTimeout(f, d));
    minuteurs.push(setTimeout(joue, DUREE));
  }
  // Ne joue que si la carte est à l'écran (et reprend du début quand on y revient).
  new IntersectionObserver(([e]) => {
    minuteurs.forEach(clearTimeout); minuteurs = [];
    if (e.isIntersecting) joue();
  }, { threshold: 0.3 }).observe(racine);
});
