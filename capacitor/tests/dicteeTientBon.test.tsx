// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

// Bug n° 3 « Bouton inutilisable » (Seb, 5/12) : le micro de la messagerie coupe tout seul sur le téléphone.
const natif = vi.hoisted(() => ({ ecouter: vi.fn(async () => undefined), arreterEcoute: vi.fn(async () => undefined) }));
vi.mock('@capacitor/core', async (orig) => ({
  ...(await orig<typeof import('@capacitor/core')>()),
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
}));
vi.mock('../src/buddies/Buddies', () => ({
  Natif: { ...natif, addListener: async () => ({ remove: async () => undefined }) },
}));
import { useDictee } from '../src/buddies/Dictee';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let dictee: ReturnType<typeof useDictee>;
function Essai() { dictee = useDictee(() => undefined, (m) => void m); return null; }

describe('dictée sur le téléphone', () => {
  it('ne s’arrête pas quand l’écran se redessine (nouvelle fonction de message à chaque fois)', async () => {
    document.body.innerHTML = '<div id="r"></div>';
    const racine = createRoot(document.getElementById('r')!);
    await act(async () => { racine.render(<Essai />); });
    await act(async () => { await dictee.basculer(); });
    expect(natif.ecouter).toHaveBeenCalledTimes(1);
    natif.arreterEcoute.mockClear();
    // L'appli se redessine (GPS, messages…) : `onToast` est une nouvelle fonction à chaque fois.
    await act(async () => { racine.render(<Essai />); });
    await act(async () => { racine.render(<Essai />); });
    expect(natif.arreterEcoute).not.toHaveBeenCalled();
    expect(dictee.ecoute).toBe(true);
    await act(async () => { racine.unmount(); });
  });
});

describe('dictée continue de la messagerie (comme Claude, 5/12)', () => {
  it('demande au téléphone de ne pas s’arrêter sur les silences', async () => {
    natif.ecouter.mockClear();
    let d!: ReturnType<typeof useDictee>;
    function Continu() { d = useDictee(() => undefined, () => undefined, true); return null; }
    document.body.innerHTML = '<div id="r"></div>';
    const racine = createRoot(document.getElementById('r')!);
    await act(async () => { racine.render(<Continu />); });
    await act(async () => { await d.basculer(); });
    expect(natif.ecouter).toHaveBeenCalledWith({ continu: true });
    await act(async () => { racine.unmount(); });
  });
});
