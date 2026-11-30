// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { APPUIS_AVANT_PROPOSITION, choisirApprentissage, compterAppuiApprentissage, modeApprentissage, repousserProposition } from '../src/doigt';

describe('Mode apprentissage', () => {
  it('se coche et met la classe sur la page', () => {
    expect(modeApprentissage()).toBe(false);
    choisirApprentissage(true);
    expect(document.documentElement.classList.contains('apprentissage')).toBe(true);
    choisirApprentissage(false);
    expect(document.documentElement.classList.contains('apprentissage')).toBe(false);
  });
  it('propose les icônes seules au bout de 50 appuis, puis 50 de plus après « Plus tard »', () => {
    const appuis = (n: number) => Array.from({ length: n }, () => compterAppuiApprentissage());
    expect(appuis(APPUIS_AVANT_PROPOSITION - 1).some(Boolean)).toBe(false);
    expect(compterAppuiApprentissage()).toBe(true);
    repousserProposition();
    expect(appuis(APPUIS_AVANT_PROPOSITION - 1).some(Boolean)).toBe(false);
    expect(compterAppuiApprentissage()).toBe(true);
  });
});
