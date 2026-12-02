// Banc « types de chemin » (lancé par GitHub, le cloud de Claude n'a pas accès à Overpass) :
// compare l'ancienne recherche (around le long de la trace, morceaux de 300 points) et la nouvelle
// (une requête, cases de ~330 m le long de la trace). Usage : npx tsx e2e/bench-chemins.ts
import { readFileSync } from 'node:fs';
import { corridorQuery, junctionQueries, parseJunctions } from '../src/trails/junctions';
import { wayRuns, wayTotals } from '../src/trails/wayTypes';
import type { LonLat } from '../src/trails/osmTrails';

const URL_OP = process.env.OVERPASS ?? 'https://overpass-api.de/api/interpreter';
const STATUS = URL_OP.replace('interpreter', 'status');
const UA = { 'User-Agent': 'MountainBuddies-bench/1.0 (+https://github.com/silvaplana/Mountaintest-)' };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function status() {
  try { return (await (await fetch(STATUS, { headers: UA, signal: AbortSignal.timeout(15_000) })).text()).split('\n').slice(2, 6).join(' | '); } catch (e) { return `${e} ${(e as Error).cause ?? ''}`; }
}
async function waitSlots() {
  for (let i = 0; i < 12; i++) {
    const s = await status();
    if (/2 slots available now/.test(s) || !/slot/.test(s)) return;
    await sleep(5000);
  }
}

async function post(q: string) {
  const t = Date.now();
  const res = await fetch(URL_OP, { method: 'POST', headers: UA, body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(120_000) });
  const txt = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${txt.slice(0, 200)}`);
  return { ms: Date.now() - t, bytes: txt.length, json: JSON.parse(txt) };
}

async function ancien(line: LonLat[]) {
  const qs = junctionQueries(line);
  const t = Date.now(); const els: unknown[] = []; let bytes = 0; const each: number[] = [];
  let next = 0;
  const worker = async () => { while (next < qs.length) { const r = await post(qs[next++]); each.push(r.ms); bytes += r.bytes; els.push(...(r.json.elements ?? [])); } };
  await Promise.all([worker(), worker()]);
  return { ms: Date.now() - t, n: qs.length, each, bytes, elements: els, qlen: qs.reduce((a, q) => a + q.length, 0) };
}
async function nouveau(line: LonLat[]) {
  const q = corridorQuery(line);
  const r = await post(q);
  return { ms: r.ms, n: 1, each: [r.ms], bytes: r.bytes, elements: r.json.elements ?? [], qlen: q.length };
}

function resume(name: string, line: LonLat[], r: Awaited<ReturnType<typeof ancien>>) {
  const t = Date.now();
  const runs = wayRuns({ elements: r.elements as never }, line);
  const j = parseJunctions({ elements: r.elements as never }, line);
  const calc = Date.now() - t;
  const tot = wayTotals(runs);
  const parts = Object.entries(tot.byType).filter(([, m]) => m > 0).map(([k, m]) => `${k} ${(m / 1000).toFixed(2)}`).join(', ');
  console.log(`  ${name}: ${(r.ms / 1000).toFixed(1)} s réseau (${r.n} requête(s) : ${r.each.map((x) => (x / 1000).toFixed(1)).join(' / ')} s), `
    + `${(r.bytes / 1e6).toFixed(2)} Mo, requête ${r.qlen} car., ${r.elements.length} éléments, calcul ${calc} ms`);
  console.log(`     ${runs.length} morceaux, ${j.length} carrefours, GR ${(tot.gr / 1000).toFixed(2)} km ; km : ${parts}`);
  return { runs, j };
}

function gpx(path: string): LonLat[] {
  return [...readFileSync(path, 'utf8').matchAll(/<trkpt lat="([\d.-]+)" lon="([\d.-]+)"/g)].map((m) => ({ lat: +m[1], lon: +m[2] }));
}
async function brouter(pts: [number, number][]): Promise<LonLat[]> {
  const res = await fetch(`https://brouter.de/brouter?lonlats=${pts.map(([lat, lon]) => `${lon},${lat}`).join('|')}&profile=trekking&alternativeidx=0&format=geojson`, { headers: UA });
  const g = await res.json();
  return g.features[0].geometry.coordinates.map(([lon, lat]: number[]) => ({ lon, lat }));
}

// Boucle VTT ~40 km autour du Castellet (comme la capture de Seb), densifiée à ~1 point / 3 m (GPS 1 Hz).
function dense(line: LonLat[], stepM = 3): LonLat[] {
  const out: LonLat[] = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const d = Math.hypot((b.lon - a.lon) * 111_320 * Math.cos((a.lat * Math.PI) / 180), (b.lat - a.lat) * 111_320);
    const n = Math.max(1, Math.round(d / stepM));
    for (let k = 1; k <= n; k++) out.push({ lon: a.lon + ((b.lon - a.lon) * k) / n, lat: a.lat + ((b.lat - a.lat) * k) / n });
  }
  return out;
}

const traces: [string, () => Promise<LonLat[]>][] = [
  ['La Ciotat (rando synthétique du dépôt)', async () => gpx('public/la-ciotat-rando.gpx')],
  ['Le Castellet, boucle VTT', async () => dense(await brouter([[43.215, 5.76], [43.245, 5.745], [43.268, 5.77], [43.29, 5.79], [43.298, 5.815], [43.278, 5.81], [43.262, 5.775], [43.255, 5.8], [43.23, 5.79], [43.215, 5.76]]))],
];

for (const [name, get] of traces) {
  const line = await get();
  let km = 0; for (let i = 1; i < line.length; i++) km += Math.hypot((line[i].lon - line[i - 1].lon) * 81_000, (line[i].lat - line[i - 1].lat) * 111_320) / 1000;
  console.log(`\n=== ${name} : ${km.toFixed(1)} km, ${line.length} points`);
  for (let tour = 1; tour <= 2; tour++) {
    for (const [label, f] of [['nouveau', nouveau], ['ancien ', ancien]] as const) {
      await waitSlots();
      try { resume(`${label} (tour ${tour})`, line, await f(line)); } catch (e) { console.log(`  ${label} (tour ${tour}) : ÉCHEC ${e} ${(e as Error).cause ?? ''}`); }
    }
  }
}
console.log('\nÉtat Overpass :', await status());
