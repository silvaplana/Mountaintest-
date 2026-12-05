// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/preferences', () => ({ Preferences: { get: async () => ({ value: null }), set: async () => undefined } }));
const envoyes: unknown[] = [];
vi.mock('../src/buddies/store', async (orig) => ({
  ...(await orig<typeof import('../src/buddies/store')>()),
  envoyerMessage: (_d: unknown, m: unknown) => { envoyes.push(m); return 'm1'; },
  synchroniser: async () => [],
}));
vi.mock('../src/buddies/fichiers', async (orig) => ({
  ...(await orig<typeof import('../src/buddies/fichiers')>()),
  preparer: async (f: File) => ({ id: 'f1', nom: f.name, mime: f.type, taille: f.size }),
}));
import { Conversation } from '../src/buddies/Messages';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('capture prête dans « Support Seb » (Seb, 5/12)', () => {
  beforeEach(() => {
    envoyes.length = 0;
    URL.createObjectURL = () => 'blob:capture';
    URL.revokeObjectURL = () => undefined;
    Element.prototype.scrollIntoView = () => undefined;
    document.body.innerHTML = '<div id="r"></div>';
  });
  const monter = async (joint?: File[]) => {
    const racine = createRoot(document.getElementById('r')!);
    await act(async () => { racine.render(<Conversation dest={{ groupe: 'support' }} membres={[]} onToast={() => undefined} onPoint={() => undefined} onTrace={() => undefined} joint={joint} />); });
    return racine;
  };
  const bouton = (nom: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${nom}"]`);

  it('la capture attend au-dessus de la saisie : on peut dicter, envoyer ou l’enlever, et rien ne part tout seul', async () => {
    await monter([new File(['x'], 'capture.jpg', { type: 'image/jpeg' })]);
    expect(document.body.textContent).toContain('Image prête');
    expect(bouton('Dicter')).not.toBeNull();
    expect(bouton('Envoyer')).not.toBeNull();
    expect(envoyes).toEqual([]);
    await act(async () => { bouton('Enlever')!.click(); });
    expect(document.body.textContent).not.toContain('Image prête');
    expect(bouton('Envoyer')).toBeNull();
  });

  it('Envoyer fait partir la capture avec le texte, en un seul message', async () => {
    await monter([new File(['x'], 'capture.jpg', { type: 'image/jpeg' })]);
    const zone = document.querySelector('textarea')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(zone, 'La carte devient blanche');
      zone.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { bouton('Envoyer')!.click(); });
    expect(envoyes).toEqual([expect.objectContaining({ nature: 'fichier', texte: 'La carte devient blanche', fichier: expect.objectContaining({ nom: 'capture.jpg' }) })]);
    expect(document.body.textContent).not.toContain('Image prête');
  });

  it('plusieurs images partagées depuis la galerie : le texte part avec la première', async () => {
    await monter([new File(['a'], 'a.jpg', { type: 'image/jpeg' }), new File(['b'], 'b.jpg', { type: 'image/jpeg' })]);
    expect(document.body.textContent).toContain('2 images prêtes');
    const zone = document.querySelector('textarea')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(zone, 'Regarde');
      zone.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { bouton('Envoyer')!.click(); });
    expect(envoyes).toEqual([expect.objectContaining({ nature: 'fichier', texte: 'Regarde' }), expect.objectContaining({ nature: 'fichier', texte: '' })]);
  });

  it('sans capture, la saisie est comme avant', async () => {
    await monter();
    expect(document.body.textContent).not.toContain('Image prête');
    expect(bouton('Envoyer')).toBeNull();
    expect(bouton('Joindre')).not.toBeNull();
  });
});
