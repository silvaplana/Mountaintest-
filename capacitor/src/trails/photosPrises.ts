/**
 * 📷 Photos d'une trace (Seb, 4/12 ; spec/buddies.md §7.41). Deux façons, au choix dans le profil :
 * - l'appareil photo de l'appli (Android, AppareilPlugin.java) pendant la trace : on mitraille, les photos arrivent
 *   tout de suite sur la trace ;
 * - celui du téléphone : les photos restent dans la galerie, on choisit celles du jour au moment du tri.
 * Chaque photo est réduite, gardée sur le téléphone et posée sur la trace (son lieu ; sinon son heure sur la trace ;
 * sinon là où on est). Rien ne part au serveur avant le tri du soir. Sur iPhone : l'appareil du téléphone.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { choisirPhotos, garder, lireFichiers, preparer } from '../buddies/album';
import { Photo } from '../buddies/photoPrise';
import { heurePhoto, lireHistorique, ouEtaisJe } from '../track/historique';
import { ajouterPhotos, faconPhoto, type PhotoTrace } from './photosTrace';
import { noter } from '../buddies/journal';

const Appareil = registerPlugin<{ prendre(o: { lon?: number; lat?: number }): Promise<{ chemins: string[] }> }>('Appareil');

/** Réduit, garde et pose des photos sur une trace (null : la trace en cours). Rend leur nombre. */
export async function ajouterFichiers(files: File[], trace: number | null, ici: { lon: number; lat: number } | null = null): Promise<number> {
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
  await ajouterPhotos(l, trace);
  noter('📷', `${files.length} photo(s) reçue(s), ${l.length} gardée(s)`, trace == null ? 'trace en cours' : `trace ${trace}`);
  return l.length;
}

/** Pendant une trace : rend le nombre de photos gardées (0 avec l'appareil du téléphone). */
export async function photosDeLaTrace(ici: { lon: number; lat: number } | null): Promise<number> {
  if (Capacitor.getPlatform() !== 'android' || faconPhoto() === 'telephone') { await Photo.open(); return 0; }
  const { chemins } = await Appareil.prendre(ici ?? {});
  return ajouterFichiers(await lireFichiers(chemins ?? []), null, ici);
}

/** Au tri : choisir des photos du téléphone (celles du jour) pour une trace gardée. */
export async function choisirPourLaTrace(trace: number): Promise<number> {
  return ajouterFichiers(await choisirPhotos(), trace);
}
