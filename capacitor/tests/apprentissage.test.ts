// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { choisirFacon, choisirNiveau, faconIcones, faconParDefaut, niveauIcones } from '../src/doigt';
import { triangleDe, zoneDe } from '../src/Joystick';

beforeEach(() => localStorage.clear());

describe('Icônes en trois marches', () => {
  it('reprend l’ancien réglage (flèche ouverte, mode apprentissage)', () => {
    expect(niveauIcones()).toBe(0);
    localStorage.setItem('iconesEtendu', '1');
    expect(niveauIcones()).toBe(1);
    localStorage.setItem('apprentissage', '1');
    expect(niveauIcones()).toBe(2);
  });
  it('met les mots à la marche 2 seulement', () => {
    choisirNiveau(2);
    expect(document.documentElement.classList.contains('apprentissage')).toBe(true);
    choisirNiveau(1);
    expect(niveauIcones()).toBe(1);
    expect(document.documentElement.classList.contains('apprentissage')).toBe(false);
  });
});

describe('Flèche ou joystick', () => {
  it('flèche par défaut, puis celle du Super User, puis celle du profil', () => {
    expect(faconIcones()).toBe('fleche');
    faconParDefaut('joystick');
    expect(faconIcones()).toBe('joystick');
    choisirFacon('fleche');
    expect(faconIcones()).toBe('fleche');
    faconParDefaut('n’importe quoi');
    expect(faconIcones()).toBe('fleche');
  });
  it('trouve la zone : haut, bas, gauche, droite, rien au centre', () => {
    expect(zoneDe(0, -20)).toBe('haut');
    expect(zoneDe(-20, -5)).toBe('gauche');
    expect(zoneDe(20, 10)).toBe('droite');
    expect(zoneDe(0, 20)).toBe('bas');
    expect(zoneDe(2, 2)).toBe(null);
  });
  it('ouvre le triangle vers la zone, plus grand quand la boule va plus loin', () => {
    expect(triangleDe('haut', 1)).toBe('40,40 61.0,10.0 19.0,10.0');
    expect(triangleDe('droite', 1)).toBe('40,40 70.0,61.0 70.0,19.0');
    expect(triangleDe('bas', 0)).toBe('40,40 35.5,58.0 44.5,58.0');
  });
});
