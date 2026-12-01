import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Panneaux du bas sur la carte : les barres se posent au-dessus d'eux. */
const PANNEAUX_BAS = '.sheet:not([hidden]), .trace-menu, .travel, .bd-carte-bas, .buddies.coulisse, .lodging-sheet, .ski-page.low';

/**
 * Barres des ombres et de la météo, en bas de la carte (Seb, 1/12, maquettes/panneaux-discrets).
 * Les écrans ne se recouvrent jamais : elles montent au-dessus du panneau du bas ouvert (messagerie qui coulisse,
 * trace…) et le suivent, et se rangent à côté de la colonne d'icônes quand elles montent à sa hauteur.
 */
export function BarresBas({ children }: { children: ReactNode }) {
  const moi = useRef<HTMLDivElement>(null);
  const [bas, setBas] = useState(0);
  const [aCote, setACote] = useState(false);

  useEffect(() => {
    const el = moi.current;
    const app = el?.closest('.app');
    if (!el || !app) return;
    let image = 0;
    const mesurer = () => {
      image = 0;
      const fond = app.getBoundingClientRect().bottom;
      let pris = 0;
      app.querySelectorAll<HTMLElement>(PANNEAUX_BAS).forEach((p) => {
        const r = p.getBoundingClientRect();
        if (r.height > 0) pris = Math.max(pris, fond - r.top);
      });
      setBas(pris);
      // Haut de la barre (posée à 12 px du panneau) contre le bas des icônes de la colonne.
      let colonne = 0;
      app.querySelectorAll<HTMLElement>('.quick button').forEach((b) => {
        const r = b.getBoundingClientRect();
        if (r.height > 0) colonne = Math.max(colonne, r.bottom);
      });
      setACote(fond - pris - 12 - el.offsetHeight < colonne + 8);
    };
    const plusTard = () => { if (!image) image = requestAnimationFrame(mesurer); };
    // Les marqueurs de la carte bougent sans cesse : on ne regarde que ce qui change hors de la carte.
    const obs = new MutationObserver((ms) => { if (ms.some((m) => !(m.target as Element).closest?.('.map'))) plusTard(); });
    obs.observe(app, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    const taille = new ResizeObserver(plusTard);
    taille.observe(el);
    app.addEventListener('transitionend', plusTard);
    window.addEventListener('resize', plusTard);
    mesurer();
    return () => {
      obs.disconnect(); taille.disconnect();
      app.removeEventListener('transitionend', plusTard);
      window.removeEventListener('resize', plusTard);
      if (image) cancelAnimationFrame(image);
    };
  }, []);

  return <div ref={moi} className={`barres-bas${aCote ? ' a-cote' : ''}`} style={bas ? { bottom: `${bas + 12}px` } : undefined}>{children}</div>;
}
