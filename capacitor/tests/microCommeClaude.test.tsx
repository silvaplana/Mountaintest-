// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Micro de la messagerie « exactement comme Claude » (Seb, 5/12) : un toucher lance la dictée, elle continue,
// la flèche finit et envoie, phrase en cours comprise. Ici, la reconnaissance vocale du navigateur est simulée.
type Res = { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] };
const reco = vi.hoisted(() => {
  const r = { courante: null as null | { onresult: ((ev: Res) => void) | null; onend: (() => void) | null; arrete: boolean } };
  class Fausse {
    lang = ''; continuous = false; interimResults = false; arrete = false;
    onresult: ((ev: Res) => void) | null = null; onend: (() => void) | null = null; onerror = null;
    start() { r.courante = this; }
    stop() { this.arrete = true; }
  }
  (window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = Fausse;
  return r;
});
vi.mock('@capacitor/preferences', () => ({ Preferences: { get: async () => ({ value: null }), set: async () => undefined } }));
const envoyes: { texte?: string }[] = [];
vi.mock('../src/buddies/store', async (orig) => ({
  ...(await orig<typeof import('../src/buddies/store')>()),
  envoyerMessage: (_d: unknown, m: { texte?: string }) => { envoyes.push(m); return 'm1'; },
  synchroniser: async () => [],
}));
import { Conversation } from '../src/buddies/Messages';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const bouton = (nom: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${nom}"]`);
const dire = (phrases: [string, boolean][]) => act(async () => {
  reco.courante!.onresult!({ resultIndex: 0, results: phrases.map(([t, f]) => ({ isFinal: f, 0: { transcript: t } })) });
});

describe('micro de la messagerie comme Claude', () => {
  beforeEach(() => {
    envoyes.length = 0;
    Element.prototype.scrollIntoView = () => undefined;
    document.body.innerHTML = '<div id="r"></div>';
  });

  it('un toucher lance la dictée ; la flèche l’arrête et envoie tout, phrase en cours comprise', async () => {
    const racine = createRoot(document.getElementById('r')!);
    await act(async () => { racine.render(<Conversation dest={{ groupe: 'g1' }} membres={[]} onToast={() => undefined} onPoint={() => undefined} onTrace={() => undefined} />); });
    await act(async () => { bouton('Dicter')!.click(); });
    // La flèche est là dès le début de la dictée.
    expect(bouton('Envoyer')).not.toBeNull();
    // « On clique, on parle ; on arrête, ça arrête » : le même micro, allumé, arrête (plus de ■).
    expect(bouton('Arrêter la dictée')!.textContent).not.toContain('■');
    expect(bouton('Arrêter la dictée')!.className).toContain('bd-micro-actif');
    await dire([['on part à 8 h', true]]);
    await dire([['au parking', false]]);
    await act(async () => { bouton('Envoyer')!.click(); });
    expect(envoyes.map((m) => m.texte)).toEqual(['on part à 8 h au parking']);
    expect(reco.courante!.arrete).toBe(true);
    // La reconnaissance rend encore la phrase en s'arrêtant : elle est déjà partie, elle ne revient pas dans la saisie.
    await dire([['au parking', true]]);
    await act(async () => { reco.courante!.onend!(); });
    expect(document.querySelector('textarea')!.value).toBe('');
    expect(bouton('Dicter')).not.toBeNull();
    await act(async () => { racine.unmount(); });
  });
});
