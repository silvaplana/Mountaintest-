import { useEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker';
import { chargerPdfBera } from './weather/bera';

// Travailleur pdf.js bundlé par Vite en fichier .js (un .mjs pourrait être refusé par la WebView Android).
let travailleur: Worker | null = null;
const preparer = () => { if (!travailleur) { travailleur = new PdfWorker(); GlobalWorkerOptions.workerPort = travailleur; } };
const ZOOMS = [1, 1.5, 2, 3];

/** PDF officiel du bulletin avalanche, dessiné dans l'appli (pdf.js), avec − et + pour zoomer. */
export function BulletinPdf({ massif, onClose }: { massif: { n: number; nom: string }; onClose: () => void }) {
  const boite = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<ArrayBuffer | null>(null);
  const [msg, setMsg] = useState('Chargement du PDF…');
  const [z, setZ] = useState(0);
  useEffect(() => {
    let live = true;
    chargerPdfBera(massif.n).then((b) => { if (live) { setPdf(b); setMsg(''); } })
      .catch((e) => { if (live) setMsg(`PDF indisponible : ${e instanceof TypeError ? 'pas de réseau' : (e as Error).message}.`); });
    return () => { live = false; };
  }, [massif.n]);
  useEffect(() => {
    const el = boite.current;
    if (!pdf || !el) return;
    let stop = false;
    preparer();
    const tache = getDocument({ data: pdf.slice(0) });
    void tache.promise.then(async (doc) => {
      el.replaceChildren();
      const largeur = (el.clientWidth || window.innerWidth) * ZOOMS[z];
      for (let i = 1; i <= doc.numPages && !stop; i++) {
        const page = await doc.getPage(i);
        const v1 = page.getViewport({ scale: 1 });
        const scale = (largeur / v1.width) * Math.min(window.devicePixelRatio || 1, 2);
        const vue = page.getViewport({ scale });
        const c = document.createElement('canvas');
        c.width = vue.width; c.height = vue.height;
        c.style.width = `${largeur}px`;
        el.appendChild(c);
        await page.render({ canvasContext: c.getContext('2d')!, viewport: vue }).promise;
      }
    }).catch((e) => setMsg(`PDF illisible : ${(e as Error).message}`));
    return () => { stop = true; void tache.destroy(); };
  }, [pdf, z]);
  return (
    <div className="ski-page bera bera-pdf">
      <div className="travel-head"><b className="ski-head-title">Bulletin {massif.nom}</b>
        <span className="head-btns">
          <button disabled={z === 0} onClick={() => setZ(z - 1)} aria-label="Dézoomer">−</button>
          <button disabled={z === ZOOMS.length - 1} onClick={() => setZ(z + 1)} aria-label="Zoomer">+</button>
          <button className="close" onClick={onClose} aria-label="Fermer">✕</button></span></div>
      {msg && <p className="hint">{msg}</p>}
      <div className="bera-pages" ref={boite} />
    </div>
  );
}
