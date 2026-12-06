import { useEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions, type PDFDocumentLoadingTask } from 'pdfjs-dist';
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker';
import { chargerPdfBera, pdfBeraGarde } from './weather/bera';

// Travailleur pdf.js bundlé par Vite en fichier .js (un .mjs pourrait être refusé par la WebView Android).
let travailleur: Worker | null = null;
const preparer = () => { if (!travailleur) { travailleur = new PdfWorker(); GlobalWorkerOptions.workerPort = travailleur; } };
const ZOOM_MAX = 4;

// pdf.js refuse d'ouvrir un PDF tant que le précédent se ferme (« PDFWorker.fromPort - the worker is being destroyed »,
// écran de plantage vu le 3/12 quand le bulletin gardé est aussitôt remplacé par le bulletin frais) : on attend la fin
// des fermetures en cours avant d'ouvrir.
let fermetures: Promise<unknown> = Promise.resolve();
export async function ouvrirPdf(data: ArrayBuffer, stop: () => boolean): Promise<PDFDocumentLoadingTask | null> {
  await fermetures;
  return stop() ? null : getDocument({ data });
}
export function fermerPdf(tache: PDFDocumentLoadingTask | null) {
  if (tache) fermetures = Promise.all([fermetures, tache.destroy()]).catch(() => undefined);
}

/**
 * Bulletin avalanche Météo-France d'un massif : le PDF officiel, dessiné dans l'appli (pdf.js), zoomable à deux doigts
 * (double appui : zoom ou retour à la largeur de l'écran). Le dernier PDF de chaque massif reste lisible sans réseau.
 */
export function BulletinPdf({ massif, onClose }: { massif: { n: number; nom: string }; onClose: () => void }) {
  const cadre = useRef<HTMLDivElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<ArrayBuffer | null>(null);
  const [msg, setMsg] = useState('Chargement du bulletin…');

  useEffect(() => {
    let live = true, frais = false;
    void pdfBeraGarde(massif.n).then((g) => {
      if (live && g && !frais) { setPdf(g.pdf); setMsg(`Bulletin gardé sur le téléphone (${g.quand}).`); }
    });
    chargerPdfBera(massif.n).then((b) => { if (live) { frais = true; setPdf(b); setMsg(''); } })
      .catch((e) => {
        if (!live) return;
        const t = e instanceof TypeError ? 'pas de réseau' : (e as Error).message;
        setMsg((m) => (m.startsWith('Bulletin gardé') ? `${m.slice(0, -1)} : ${t}.` : `Bulletin indisponible : ${t}.`));
      });
    return () => { live = false; };
  }, [massif.n]);

  // Pages dessinées une fois en haute définition ; le zoom ne fait que changer leur largeur à l'écran.
  useEffect(() => {
    const el = pages.current, c = cadre.current;
    if (!pdf || !el || !c) return;
    let stop = false, tache: PDFDocumentLoadingTask | null = null;
    preparer();
    void ouvrirPdf(pdf.slice(0), () => stop).then((t) => { tache = t; return t?.promise; }).then(async (doc) => {
      if (!doc) return;
      el.replaceChildren();
      const px = Math.min(c.clientWidth * 3 * Math.min(window.devicePixelRatio || 1, 2), 3200);
      for (let i = 1; i <= doc.numPages && !stop; i++) {
        const page = await doc.getPage(i);
        const vue = page.getViewport({ scale: px / page.getViewport({ scale: 1 }).width });
        const cv = document.createElement('canvas');
        cv.width = vue.width; cv.height = vue.height;
        el.appendChild(cv);
        await page.render({ canvasContext: cv.getContext('2d')!, viewport: vue }).promise;
      }
    }).catch((e) => setMsg(`Bulletin illisible : ${(e as Error).message}`));
    return () => { stop = true; fermerPdf(tache); };
  }, [pdf]);

  // Pincer pour zoomer : le point sous les doigts reste en place. Double appui : ×2,5 ou retour à 1.
  useEffect(() => {
    const c = cadre.current, el = pages.current;
    if (!c || !el) return;
    let z = 1, debut: { d: number; z: number; x: number; y: number; mx: number; my: number } | null = null, dernierAppui = 0;
    const regler = (nz: number, mx: number, my: number, x: number, y: number) => {
      z = Math.min(ZOOM_MAX, Math.max(1, nz));
      el.style.width = `${z * 100}%`;
      c.scrollLeft = x * z - mx; c.scrollTop = y * z - my;
    };
    const ecart = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const relatif = (cx: number, cy: number) => { const r = c.getBoundingClientRect(); return { mx: cx - r.left, my: cy - r.top }; };
    const start = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const { mx, my } = relatif((e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
        debut = { d: ecart(e.touches), z, mx, my, x: (c.scrollLeft + mx) / z, y: (c.scrollTop + my) / z };
      } else if (e.touches.length === 1) {
        const t = Date.now();
        if (t - dernierAppui < 300) {
          const { mx, my } = relatif(e.touches[0].clientX, e.touches[0].clientY);
          regler(z > 1.2 ? 1 : 2.5, mx, my, (c.scrollLeft + mx) / z, (c.scrollTop + my) / z);
          e.preventDefault();
        }
        dernierAppui = t;
      }
    };
    const move = (e: TouchEvent) => {
      if (!debut || e.touches.length !== 2) return;
      e.preventDefault();
      regler(debut.z * (ecart(e.touches) / debut.d), debut.mx, debut.my, debut.x, debut.y);
    };
    const end = (e: TouchEvent) => { if (e.touches.length < 2) debut = null; };
    c.addEventListener('touchstart', start, { passive: false });
    c.addEventListener('touchmove', move, { passive: false });
    c.addEventListener('touchend', end);
    return () => { c.removeEventListener('touchstart', start); c.removeEventListener('touchmove', move); c.removeEventListener('touchend', end); };
  }, []);

  return (
    <div className="bera-pdf">
      <div className="travel-head"><b className="ski-head-title">Avalanche · {massif.nom}</b>
        <button className="close" onClick={onClose} aria-label="Fermer">✕</button></div>
      {msg && <p className="hint">{msg}</p>}
      <div className="bera-cadre" ref={cadre}><div className="bera-pages" ref={pages} /></div>
    </div>
  );
}
