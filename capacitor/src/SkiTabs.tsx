import { ConditionsIcone } from './Conditions';

/** Les quatre écrans du ski : sorties (texte), carte des sorties, topos (texte), carte des topos ; plus l'écran « Conditions ». */
export type SkiMode = 'sorties' | 'carte' | 'topos' | 'carteTopos' | 'conditions';
export const SKI_TABS: [SkiMode, string][] = [['sorties', '⛷ Sorties'], ['carte', '🗺 Carte sorties'], ['topos', '📖 Topos'], ['carteTopos', '🗺 Carte topos']];

/** Onglets en haut des écrans ski (et en tête du panneau du bas sur les cartes). */
export function SkiTabs({ mode, onMode, onClose }: { mode: SkiMode; onMode: (m: SkiMode) => void; onClose?: () => void }) {
  return (
    <div className="ski-tabs" role="tablist">
      {SKI_TABS.map(([m, t]) => (
        <button key={m} role="tab" aria-selected={m === mode} className={m === mode ? 'on' : ''} onClick={() => m !== mode && onMode(m)}>{t}</button>))}
      <button className="ski-tabs-cond" onClick={() => onMode('conditions')} aria-label="Conditions : avalanche, neige et météo"
        data-help="Conditions : risque avalanche, neige et météo de tes massifs et de tes points"><ConditionsIcone /></button>
      {onClose && <button className="ski-tabs-close" onClick={onClose} aria-label="Fermer">✕</button>}
    </div>
  );
}
