// Étude (pas pour main) : planches de tuiles brutes de fournisseurs allemands et autrichiens, 3×3 tuiles.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const DIR = process.argv[2] || 'captures';
const lon2x = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat, z) => { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z); };
const SOURCES = {
  'topplusopen': (z, x, y) => `https://sgx.geodatenzentrum.de/wmts_topplus_open/tile/1.0.0/web/default/WEBMERCATOR/${z}/${y}/${x}.png`,
  'basemapde': (z, x, y) => `https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_farben/default/GLOBAL_WEBMERCATOR/${z}/${y}/${x}.png`,
  'baviere-dtk': (z, x, y) => `https://wmtsod1.bayernwolke.de/wmts/by_amtl_karte/smerc/${z}/${x}/${y}`,
  'baviere-webkarte': (z, x, y) => `https://wmtsod1.bayernwolke.de/wmts/by_webkarte/smerc/${z}/${x}/${y}`,
  'basemapat': (z, x, y) => `https://mapsneu.wien.gv.at/basemap/geolandbasemap/normal/google3857/${z}/${y}/${x}.png`,
  'basemapat-gelaende': (z, x, y) => `https://mapsneu.wien.gv.at/basemap/bmapgelaende/grau/google3857/${z}/${y}/${x}.jpeg`,
  'opentopomap': (z, x, y) => `https://a.tile.opentopomap.org/${z}/${x}/${y}.png`,
};
const PLANCHES = [
  ['zugspitze', 10.985, 47.421, 15, ['baviere-dtk', 'topplusopen', 'basemapde', 'baviere-webkarte', 'opentopomap']],
  ['zugspitze-z13', 10.985, 47.421, 13, ['baviere-dtk', 'topplusopen']],
  ['stubai', 11.18, 47.03, 15, ['basemapat', 'basemapat-gelaende', 'topplusopen', 'opentopomap']],
];
(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 768, height: 768 }, deviceScaleFactor: 1 });
  for (const [lieu, lon, lat, z, srcs] of PLANCHES) for (const s of srcs) {
    const x0 = lon2x(lon, z) - 1, y0 = lat2y(lat, z) - 1;
    let html = '<body style="margin:0;display:grid;grid-template-columns:repeat(3,256px);background:#ccc">';
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) html += `<img width=256 height=256 src="${SOURCES[s](z, x0 + i, y0 + j)}">`;
    html += `</body><div style="position:fixed;left:6px;top:6px;background:#fff;font:14px sans-serif;padding:2px 6px">${s} z${z}</div>`;
    let ok = 0;
    const on = (r) => { if (r.status() === 200 && (r.headers()['content-type'] || '').startsWith('image/')) ok++; };
    p.on('response', on);
    await p.setContent(html, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
    await p.waitForTimeout(1000);
    p.off('response', on);
    console.log(`${lieu} ${s} z${z} : ${ok}/9 tuiles`);
    await p.screenshot({ path: path.join(DIR, `etude-${lieu}-${s}.png`) });
  }
  await b.close();
})();
