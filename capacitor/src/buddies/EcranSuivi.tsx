import { useEffect } from 'react';
import { appelEnCours, envoyerCarte, suivreCartes } from './appel';
import { useAppel } from './Appel';
import { monEcran, poserEcranRecu, siEcranChange, type EcranMontre } from './ecranMontre';

/** La page d'activité qui défile, la plus haute à l'écran (Conditions passe par-dessus les écrans du ski). */
function pageOuverte(): HTMLElement | null {
  const l = document.querySelectorAll<HTMLElement>('.ski-page:not(.low), .bera-liste');
  return l.length ? l[l.length - 1] : null;
}
function defilement(): number {
  const p = pageOuverte();
  const max = p ? p.scrollHeight - p.clientHeight : 0;
  return p && max > 0 ? +(p.scrollTop / max).toFixed(3) : 0;
}
function defiler(d: number) {
  const p = pageOuverte();
  if (p) p.scrollTop = d * Math.max(0, p.scrollHeight - p.clientHeight);
}

/**
 * 🗺 L'écran d'activité suit « Montrer ma carte » (ecranMontre.ts). Je montre : mon écran part à chaque changement
 * et quand je fais défiler la page (4 fois par seconde au plus), quand un buddy arrive, et toutes les 4 s pour
 * rattraper un message perdu. Je suis : son écran est posé pour les écrans de l'appli, et la page défile avec la sienne.
 */
export function EcranSuivi() {
  const e = useAppel();
  const jeMontre = !!e?.jeMontre;
  const suit = e?.suit?.id ?? null;

  useEffect(() => {
    if (!jeMontre) return;
    let t = 0, fin: ReturnType<typeof setTimeout> | undefined;
    const envoi = () => { t = Date.now(); envoyerCarte({ ecran: { ...monEcran(), defil: defilement() } }); };
    const bientot = () => {
      clearTimeout(fin);
      if (Date.now() - t > 250) envoi(); else fin = setTimeout(envoi, 250);
    };
    // Le défilement d'une page d'activité (capture : l'événement ne remonte pas).
    const page = (ev: Event) => { const c = ev.target as HTMLElement; if (c?.matches?.('.ski-page, .bera-liste')) bientot(); };
    envoi();
    const stop1 = siEcranChange(bientot), stop2 = suivreCartes(() => undefined, envoi);
    document.addEventListener('scroll', page, true);
    const rattrape = setInterval(envoi, 4000);
    return () => { stop1(); stop2(); clearTimeout(fin); clearInterval(rattrape); document.removeEventListener('scroll', page, true); };
  }, [jeMontre]);

  // J'écoute tout le temps : le premier message qui me fait suivre quelqu'un arrive avant que l'écran le sache.
  useEffect(() => {
    const minuteurs: ReturnType<typeof setTimeout>[] = [];
    const stop = suivreCartes((m, de) => {
      if (!('ecran' in m) || appelEnCours()?.suit?.id !== de.id) return;
      const k: EcranMontre = m.ecran;
      poserEcranRecu({ ...k, defil: undefined });
      // L'écran s'ouvre et sa liste arrive un instant après : la page défile une fois dessinée, puis encore un peu après.
      const d = k.defil ?? 0;
      minuteurs.forEach(clearTimeout); minuteurs.length = 0;
      for (const ms of [50, 600, 1500]) minuteurs.push(setTimeout(() => defiler(d), ms));
    }, () => undefined);
    return () => { stop(); minuteurs.forEach(clearTimeout); };
  }, []);
  useEffect(() => { if (!suit) poserEcranRecu(null); }, [suit]);
  return null;
}
