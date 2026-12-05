import { useEffect, useRef, useState } from 'react';
import { useSheet } from './useSheet';
import { searchPlaces, type Place } from './search';
import { costLine } from './trails/webHikes';
import { lire } from './compte/auth';
import { addToGroup, loadGroups, money } from './expenses/expenses';
import {
  carRoutes, DEFAULT_CONSO, ENERGIES, euros, routeLine, searchCars, tripCost, unitFor,
  type Car, type CarRoute, type Energy, type TripCost,
} from './travel/travel';

interface Spot { label: string; lon: number; lat: number }

const KEY = 'voyage';
interface Saved { tolls: boolean; car: string; energy: Energy; conso: number }
function load(): Saved {
  let v: Saved = { tolls: true, car: '', energy: 'essence', conso: DEFAULT_CONSO.essence };
  try {
    const l = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    if (l && l.energy in ENERGIES) v = l;
  } catch { /* ignoré */ }
  // Profil › Ma voiture (Seb, 5/12) : modèle, énergie et consommation du profil passent avant ceux d'un voyage d'avant.
  const p = lire().profil;
  if (p?.voiture_energie && p.voiture_energie in ENERGIES && p.voiture_conso) {
    v = { ...v, car: p.voiture_modele ?? '', energy: p.voiture_energie as Energy, conso: p.voiture_conso };
  }
  return v;
}

/** Pourcentage d'usure de Profil › Ma voiture (0 % par défaut), ajouté au coût de l'énergie. */
const usureDuProfil = () => lire().profil?.voiture_usure ?? 0;

/** Champ de lieu avec suggestions (Géoplateforme IGN). */
function PlaceField({ label, value, onChange }: { label: string; value: Spot | null; onChange: (s: Spot | null) => void }) {
  const [text, setText] = useState(value?.label ?? '');
  const [list, setList] = useState<Place[]>([]);
  useEffect(() => { setText(value?.label ?? ''); }, [value]);
  useEffect(() => {
    const t = text.trim();
    if (t.length < 2 || t === value?.label) { setList([]); return; }
    const ctrl = new AbortController();
    const timer = setTimeout(() => { searchPlaces(t, ctrl.signal).then(setList).catch(() => setList([])); }, 300);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [text, value]);
  return (
    <label className="field">{label}
      <input value={text} onChange={(e) => { setText(e.target.value); if (value) onChange(null); }} placeholder="Ville, adresse, lieu…" autoCorrect="off" />
      {list.length > 0 && <ul className="search-results">
        {list.map((p, i) => <li key={i}><button type="button" onClick={() => { onChange({ label: p.label, lon: p.lon, lat: p.lat }); setList([]); }}>
          <b>{p.label}</b><span>{p.detail}</span></button></li>)}
      </ul>}
    </label>
  );
}

export interface TravelProps {
  /** Point de départ proposé : ma position si le GPS l'a déjà (sinon bouton « Ma position »). */
  here: Spot | null;
  password: string;
  routes: CarRoute[]; selected: number;
  onRoutes: (r: CarRoute[], sel: number) => void;
  onClose: () => void;
}

/** Préparer un voyage : départ, arrivée, péages, voiture, énergie, conso → itinéraires sur la carte → coût par Claude. */
export function TravelPanel({ here, password, routes, selected, onRoutes, onClose }: TravelProps) {
  const sheet = useSheet('voyage');
  const [from, setFrom] = useState<Spot | null>(here);
  const [to, setTo] = useState<Spot | null>(null);
  const [s, setS] = useState<Saved>(load);
  const save = (v: Partial<Saved>) => setS((o) => { const n = { ...o, ...v }; try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* ignoré */ } return n; });
  const [cars, setCars] = useState<Car[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [cost, setCost] = useState<TripCost | null>(null);
  // Itinéraires trouvés : le formulaire se replie pour laisser voir la carte (bouton « Modifier »).
  const [editing, setEditing] = useState(false);
  const form = routes.length === 0 || editing;

  async function findCars() {
    if (s.car.trim().length < 2) return;
    setBusy('voiture'); setError(''); setCars([]);
    try {
      const c = await searchCars(s.car.trim(), password);
      setCars(c);
      if (!c.length) setError('Aucun modèle trouvé');
    } catch (e) { setError(`Recherche de la voiture impossible : ${(e as Error).message}`); }
    setBusy('');
  }

  async function findRoutes() {
    if (!from || !to) { setError('Choisis le départ et l’arrivée dans les suggestions'); return; }
    setBusy('routes'); setError(''); setCost(null); onRoutes([], 0);
    try { onRoutes(await carRoutes([from.lon, from.lat], [to.lon, to.lat], s.tolls), 0); setEditing(false); }
    catch (e) { setError(`Itinéraire impossible : ${e instanceof TypeError ? 'pas de réseau' : (e as Error).message}`); }
    setBusy('');
  }

  // Calcul du coût : Claude cherche les prix sur le web (30 s à 2 min) ; on affiche le temps écoulé, abandon à 4 min.
  const [elapsed, setElapsed] = useState(0);
  const bottom = useRef<HTMLDivElement>(null);
  const reveal = () => setTimeout(() => bottom.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }), 50);
  async function computeCost() {
    const r = routes[selected];
    if (!r || !from || !to) { setError('Choisis d’abord un itinéraire'); reveal(); return; }
    if (!(s.conso > 0)) { setError('Indique la consommation (bouton Modifier)'); reveal(); return; }
    setBusy('cout'); setError(''); setCost(null); setElapsed(0); reveal();
    const t0 = Date.now();
    const tick = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    const ctrl = new AbortController();
    const stop = setTimeout(() => ctrl.abort(), 240_000);
    try {
      const c = await tripCost({ depart: from.label, arrivee: to.label, route: r, voiture: s.car, energie: s.energy, conso: s.conso }, password, ctrl.signal);
      const usure = usureDuProfil();
      const plus = Math.round(c.cout_energie * usure) / 100;
      setCost(usure ? { ...c, cout_energie: c.cout_energie + plus, total: Math.round(c.total + plus), usure } : c);
    }
    catch (e) {
      const m = (e as Error).name === 'AbortError' ? 'pas de réponse en 4 minutes' : (e as Error).message || String(e);
      setError(`Calcul impossible : ${m}`);
    }
    clearInterval(tick); clearTimeout(stop);
    setBusy(''); reveal();
  }

  const unit = unitFor(s.energy);
  return (
    <div className={`travel${sheet.classe}`}>
      <div {...sheet.prise}><div className="handle" /><div className="travel-head"><b>🚗 Préparer un voyage</b><button onClick={onClose} aria-label="Fermer">✕</button></div></div>
      {!form && <div className="summary">
        <span>{from?.label} → {to?.label}<br />{s.car ? `${s.car} · ` : ''}{ENERGIES[s.energy]} {String(s.conso).replace('.', ',')} {unit}{s.tolls ? '' : ' · sans péage'}</span>
        <button onClick={() => setEditing(true)}>Modifier</button>
      </div>}
      {form && <>
      <PlaceField label="Départ" value={from} onChange={setFrom} />
      <button className="locate" disabled={busy === 'gps'} onClick={() => {
        setBusy('gps'); setError('');
        navigator.geolocation.getCurrentPosition(
          (p) => { setFrom({ label: 'Ma position', lon: p.coords.longitude, lat: p.coords.latitude }); setBusy(''); },
          () => { setError('Position GPS introuvable : tape le lieu de départ'); setBusy(''); },
          { enableHighAccuracy: false, timeout: 20_000, maximumAge: 300_000 });
      }}>{busy === 'gps' ? 'Recherche de ma position…' : '📍 Partir de ma position'}</button>
      <PlaceField label="Arrivée" value={to} onChange={setTo} />
      <label className="check"><input type="checkbox" checked={s.tolls} onChange={(e) => save({ tolls: e.target.checked })} /> Autoroutes à péage permises</label>
      <label className="field">Voiture (marque, modèle, année…)
        <span className="row">
          <input value={s.car} onChange={(e) => save({ car: e.target.value })} placeholder="ex. Peugeot 308 2019 1.2 PureTech"
            onKeyDown={(e) => { if (e.key === 'Enter') void findCars(); }} />
          <button disabled={!!busy || !password} onClick={() => void findCars()}>{busy === 'voiture' ? '…' : 'Chercher'}</button>
        </span>
      </label>
      {cars.length > 0 && <ul className="search-results">
        {cars.flatMap((c) => c.energies.map((e, j) => (
          <li key={`${c.nom}-${j}`}><button type="button" onClick={() => { save({ car: c.nom, energy: e.energie, conso: e.conso }); setCars([]); }}>
            <b>{c.nom}</b><span>{ENERGIES[e.energie] ?? e.energie} · {String(e.conso).replace('.', ',')} {e.unite}</span></button></li>
        )))}
      </ul>}
      <span className="row">
        <label className="field">Énergie
          <select value={s.energy} onChange={(e) => { const en = e.target.value as Energy; save({ energy: en, conso: DEFAULT_CONSO[en] }); }}>
            {(Object.keys(ENERGIES) as Energy[]).map((k) => <option key={k} value={k}>{ENERGIES[k]}</option>)}
          </select>
        </label>
        <label className="field">Conso ({unit})
          <input type="number" inputMode="decimal" step="0.1" min="0" value={s.conso} onChange={(e) => save({ conso: Number(e.target.value) })} />
        </label>
      </span>
      <button className="primary" disabled={!!busy} onClick={() => void findRoutes()}>{busy === 'routes' ? 'Recherche des itinéraires…' : 'Trouver les itinéraires'}</button>
      </>}
      {routes.length > 0 && <>
        <p className="hint">{routes.length > 1 ? 'Choisis ton itinéraire (touche une ligne ou un trait sur la carte) :' : 'Itinéraire trouvé, vérifie-le sur la carte :'}</p>
        <ul className="routes">
          {routes.map((r, i) => (
            <li key={i}><button className={i === selected ? 'sel' : ''} onClick={() => { onRoutes(routes, i); setCost(null); }}>
              <i style={{ background: r.color }} /><b>{r.name}</b><span>{routeLine(r)}</span></button></li>
          ))}
        </ul>
        <button className="primary" disabled={!!busy || !password} onClick={() => void computeCost()}>
          {busy === 'cout' ? `Je calcule le coût… ${elapsed} s` : 'Calculer le coût'}</button>
        {busy === 'cout' && <p className="hint">Je cherche le prix du carburant et des péages sur le web : 30 s à 2 min.</p>}
      </>}
      {!password && <p className="hint">Mot de passe de recherche manquant (onglet Randos) : la recherche de voiture et le coût sont indisponibles.</p>}
      {error && <p className="error">{error}</p>}
      {cost && <div className="cost">
        <p className="total">{euros(cost.total)}</p>
        <p>⛽ Prix moyen {ENERGIES[s.energy].toLowerCase()} : <b>{cost.prix_unitaire.toFixed(2).replace('.', ',')} {cost.unite_prix}</b></p>
        <p>{routes[selected] ? `${Math.round(routes[selected].km)} km` : ''} · {ENERGIES[s.energy].toLowerCase()}{cost.usure ? ` et usure ${cost.usure} %` : ''} {euros(cost.cout_energie)} · péages {euros(cost.peages)}</p>
        {cost.peages_detail && <p className="hint">{cost.peages_detail}</p>}
        <p className="hint">{cost.explication}</p>
        <p className="hint">{costLine({ cout: cost.cout_usd ?? 0, mois: cost.cumul_mois_usd ?? 0, total: cost.cumul_total_usd ?? 0 }, !!cost.cache).replace('Zone déjà cherchée', 'Déjà calculé')}</p>
        <ToGroup title={`🚗 ${from?.label ?? ''} → ${to?.label ?? ''}`} amount={Math.round(cost.total * 100) / 100} />
      </div>}
      <div ref={bottom} />
    </div>
  );
}

/** Après le calcul : « Ajouter au partage des frais ? » → quel groupe → qui a payé. Partagé entre tous les participants. */
function ToGroup({ title, amount }: { title: string; amount: number }) {
  const groups = loadGroups();
  const [open, setOpen] = useState(false);
  const [gid, setGid] = useState(groups[0]?.id ?? '');
  const g = groups.find((x) => x.id === gid);
  const [by, setBy] = useState('');
  const [done, setDone] = useState('');
  if (done) return <p className="hint">✓ {done}</p>;
  if (!open) return <button onClick={() => setOpen(true)}>💰 Ajouter au partage des frais</button>;
  if (!groups.length) return <p className="hint">Aucun groupe de dépenses : crée-en un avec l’icône partage des frais du menu Voyage.</p>;
  const payer = by && g?.members.some((m) => m.id === by) ? by : g?.me ?? '';
  return (
    <div className="to-group">
      <label className="field">Dans quel groupe<select value={gid} onChange={(e) => setGid(e.target.value)}>
        {groups.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label className="field">Qui a payé<select value={payer} onChange={(e) => setBy(e.target.value)}>
        {g?.members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.id === g.me ? ' (moi)' : ''}</option>)}</select></label>
      <button className="primary" onClick={() => { addToGroup(gid, title, amount, payer); setDone(`${money(amount)} ajoutés à « ${g?.name} », partagés entre tous`); }}>
        Ajouter {money(amount)}</button>
    </div>
  );
}
