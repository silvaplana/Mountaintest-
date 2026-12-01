// Altitudes des points en Suisse, où le service de l'IGN n'a pas de données : Open-Meteo (déjà utilisé pour
// la météo), modèle Copernicus à 90 m, sans clé, 100 points par requête. En France, rien ne change.
import type { LonLat } from '../trails/osmTrails';

const URL_OPEN_METEO = 'https://api.open-meteo.com/v1/elevation';

export async function swissElevations(pts: LonLat[], signal?: AbortSignal): Promise<(number | null)[]> {
  const q = new URLSearchParams({
    latitude: pts.map((p) => p.lat.toFixed(5)).join(','),
    longitude: pts.map((p) => p.lon.toFixed(5)).join(','),
  });
  const res = await fetch(`${URL_OPEN_METEO}?${q}`, { signal });
  if (!res.ok) throw new Error(`altitudes HTTP ${res.status}`);
  const z = ((await res.json()) as { elevation?: unknown[] }).elevation ?? [];
  return pts.map((_, i) => (typeof z[i] === 'number' && Number.isFinite(z[i]) ? (z[i] as number) : null));
}
