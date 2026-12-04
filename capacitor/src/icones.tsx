/**
 * Poubelle dessinée au trait fin, même style que le micro (Seb, 25/11 : « plus stylisée », plus d'emoji 🗑) :
 * couvercle arrondi avec sa poignée, cuve qui s'affine, deux rayures. Couleur : celle du texte (currentColor).
 */
const TRASH_PATHS = '<path d="M4 6.5h16"/><path d="M9.5 6.5V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v1.5"/>'
  + '<path d="M6 6.5l.9 12.1A2 2 0 0 0 8.9 20.5h6.2a2 2 0 0 0 2-1.9L18 6.5"/><path d="M10.2 10.5v6M13.8 10.5v6"/>';

export function TrashIcon({ size = 24 }: { size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: TRASH_PATHS }} />;
}

/** Même poubelle, en texte SVG pour les éléments posés directement sur la carte (épingles). */
export const TRASH_SVG = `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${TRASH_PATHS}</svg>`;

/** Crayon au même trait que la poubelle : changer un nom. */
export function PencilIcon({ size = 24 }: { size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5z" /><path d="M13.5 7l3 3" /></svg>;
}

/** Insecte au trait : « Un souci » (phase de test, Seb 1/12). */
export function SouciIcon({ size = 24 }: { size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="12" cy="14.5" rx="4.6" ry="5.8" /><path d="M8.6 9.6a3.4 3.4 0 0 1 6.8 0" /><path d="M12 10v10.2" />
    <path d="M10 6.2 8.6 3.8M14 6.2l1.4-2.4" />
    <path d="M7.4 12.2 4.2 10.8M7.2 15.2H3.8M7.6 18.2l-3 1.6M16.6 12.2l3.2-1.4M16.8 15.2h3.4M16.4 18.2l3 1.6" /></svg>;
}

/** Bulle au trait : « Un avis » (phase de test, Seb 1/12). */
export function AvisIcon({ size = 24 }: { size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 5.5h16v10H10l-4.5 3.8V15.5H4z" /><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" strokeWidth="2.6" /></svg>;
}

/** Photo au trait (cadre, soleil, montagne) : « Ajouter une photo » dans Un souci / Un avis (Seb, 2/12). */
export function PhotoIcon({ size = 24 }: { size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3.5" y="5" width="17" height="14" rx="2" /><circle cx="15.5" cy="9.5" r="1.6" /><path d="M4 17l5-5.5 4 4 2.5-2.5L20 17.5" /></svg>;
}
