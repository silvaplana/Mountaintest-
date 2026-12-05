import { describe, expect, it, vi } from 'vitest';

// pdf.js comme sur le téléphone : ouvrir un PDF pendant qu'un autre se ferme lève une erreur (plantage du 3/12).
let fermeEnCours = false;
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: {},
  getDocument: () => {
    if (fermeEnCours) throw new Error('PDFWorker.fromPort - the worker is being destroyed.');
    return {
      promise: Promise.resolve({}),
      destroy: () => { fermeEnCours = true; return new Promise<void>((r) => setTimeout(() => { fermeEnCours = false; r(); }, 20)); },
    };
  },
}));
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?worker', () => ({ default: class {} }));
vi.mock('./weather/bera', () => ({ chargerPdfBera: vi.fn(), pdfBeraGarde: vi.fn() }));

describe('bulletin PDF', () => {
  it('le bulletin frais qui remplace aussitôt le bulletin gardé ne plante pas', async () => {
    const { ouvrirPdf, fermerPdf } = await import('./BulletinPdf');
    const garde = await ouvrirPdf(new ArrayBuffer(1), () => false);
    fermerPdf(garde);
    const frais = await ouvrirPdf(new ArrayBuffer(1), () => false);
    expect(frais).not.toBeNull();
  });
  it('rien n’est ouvert si la fenêtre s’est fermée entre-temps', async () => {
    const { ouvrirPdf } = await import('./BulletinPdf');
    expect(await ouvrirPdf(new ArrayBuffer(1), () => true)).toBeNull();
  });
});
