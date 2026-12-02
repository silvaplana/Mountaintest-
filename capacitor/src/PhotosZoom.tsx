import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import PhotoSwipe from 'photoswipe';
import 'photoswipe/style.css';
import { storedPhoto } from './ski/photoStore';

export type PhotoFiche = { url: string; legende?: string; auteur: string };

/** Adresse de la photo (copie gardée sur le téléphone, sinon le site) et sa taille réelle. */
async function charger(p: PhotoFiche) {
  const src = (await storedPhoto(p.url)) ?? p.url;
  const t = await new Promise<{ w: number; h: number }>((ok) => {
    const im = new Image();
    im.onload = () => ok({ w: im.naturalWidth || 1200, h: im.naturalHeight || 1600 });
    im.onerror = () => ok({ w: 1200, h: 1600 });
    im.src = src;
  });
  return { src, ...t };
}

/**
 * Photos d'une fiche skitour en plein écran, zoomables (Seb, 2/12) : deux doigts ou double toucher pour zoomer,
 * glisser pour changer de photo, tirer vers le bas pour fermer. Mêmes gestes (PhotoSwipe) que l'album des buddies.
 */
export function PhotosZoom({ photos, i, onClose }: { photos: PhotoFiche[]; i: number; onClose: () => void }) {
  const [n, setN] = useState(i);
  const [plein, setPlein] = useState(false);
  const fermer = useRef(onClose);
  fermer.current = onClose;
  const ids = photos.map((p) => p.url).join();
  useEffect(() => {
    let vivant = true, pswp: PhotoSwipe | null = null;
    const locales: string[] = [];
    void Promise.all(photos.map(charger)).then((l) => {
      l.forEach((x) => { if (x.src.startsWith('blob:')) locales.push(x.src); });
      if (!vivant) return;
      const basculer = () => setPlein((v) => !v);
      pswp = new PhotoSwipe({
        // Plus grand côté ramené à 2560 px : la photo s'ouvre entière, on zoome jusqu'à ses vrais points.
        dataSource: l.map((x) => ({ src: x.src, width: Math.round((x.w / Math.max(x.w, x.h)) * 2560), height: Math.round((x.h / Math.max(x.w, x.h)) * 2560) })),
        index: Math.min(i, l.length - 1),
        bgOpacity: 1, showHideAnimationType: 'fade', arrowPrev: false, arrowNext: false, zoom: false, close: false, counter: false,
        initialZoomLevel: 'fit', secondaryZoomLevel: 2.5, maxZoomLevel: 6,
        tapAction: basculer, imageClickAction: basculer, bgClickAction: basculer, doubleTapAction: 'zoom', escKey: true,
      });
      const hote = pswp;
      hote.on('change', () => setN(hote.currIndex));
      hote.on('destroy', () => { if (vivant) fermer.current(); });
      hote.init();
    });
    return () => { vivant = false; pswp?.destroy(); locales.forEach((u) => URL.revokeObjectURL(u)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);
  const p = photos[n] ?? photos[0];
  return createPortal(<div className={`bd-vis-barres${plein ? ' plein' : ''}`}>
    <div className="bd-vis-haut">
      <span className="bd-texte"><b>{n + 1} / {photos.length}</b></span>
      <button aria-label="Fermer la photo" onClick={onClose}>✕</button>
    </div>
    <div className="bd-vis-bas">{p.legende}{p.legende ? ' · ' : ''}© {p.auteur} · skitour.fr</div>
  </div>, document.body);
}
