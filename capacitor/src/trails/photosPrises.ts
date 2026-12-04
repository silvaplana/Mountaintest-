/**
 * 📷 Photos prises pendant une trace (Seb, 4/12 ; spec/buddies.md §7.41). Sur Android, l'appareil photo de l'appli
 * (AppareilPlugin.java) : on mitraille, puis chaque photo est réduite, gardée sur le téléphone et posée sur la trace
 * (son lieu, que l'appareil y a mis ; sinon son heure sur la trace ; sinon là où on est). Rien ne part au serveur
 * avant le tri du soir. Ailleurs (iPhone, page web) : l'appareil photo du téléphone, comme avant.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { garder, lireFichiers, preparer } from '../buddies/album';
import { Photo } from '../buddies/photoPrise';
import { heurePhoto, lireHistorique, ouEtaisJe } from '../track/historique';
import { ajouterPhotos, type PhotoTrace } from './photosTrace';

const Appareil = registerPlugin<{ prendre(o: { lon?: number; lat?: number }): Promise<{ chemins: string[] }> }>('Appareil');

/** Rend le nombre de photos gardées pour la trace en cours. */
export async function photosDeLaTrace(ici: { lon: number; lat: number } | null): Promise<number> {
  if (Capacitor.getPlatform() !== 'android') { await Photo.open(); return 0; }
  const { chemins } = await Appareil.prendre(ici ?? {});
  const files = await lireFichiers(chemins ?? []);
  const h = await lireHistorique();
  const l: Omit<PhotoTrace, 'trace'>[] = [];
  for (const f of files) {
    try {
      const p = await preparer(f);
      const id = crypto.randomUUID();
      await garder(id, 'petite', p.petite); await garder(id, 'grande', p.grande);
      const q = p.lon == null || p.lat == null ? ouEtaisJe(h, heurePhoto(p.prise_le)) : null;
      l.push(p.lon != null && p.lat != null ? { id, prise_le: p.prise_le, lon: p.lon, lat: p.lat }
        : q ? { id, prise_le: p.prise_le, lon: q.lon, lat: q.lat, par_heure: true }
          : { id, prise_le: p.prise_le, lon: ici?.lon ?? null, lat: ici?.lat ?? null });
    } catch { /* photo illisible : on passe */ }
  }
  await ajouterPhotos(l);
  return l.length;
}
