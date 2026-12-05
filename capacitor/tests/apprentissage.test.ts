// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { choisirFacon, choisirNiveau, faconIcones, faconParDefaut, niveauIcones } from '../src/doigt';
import { zoneDe } from '../src/Joystick';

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
  it('flèche par défaut ; le choix du Super User s’impose ; le profil ne compte que « au choix de chacun »', () => {
    expect(faconIcones()).toBe('fleche');
    faconParDefaut('rose');
    expect(faconIcones()).toBe('rose');
    choisirFacon('joystick');
    expect(faconIcones()).toBe('rose');
    faconParDefaut('n’importe quoi');
    expect(faconIcones()).toBe('rose');
    faconParDefaut('chacun');
    expect(faconIcones()).toBe('joystick');
  });
  it('trouve la zone : haut, bas, gauche, droite, rien au centre', () => {
    expect(zoneDe(0, -20)).toBe('haut');
    expect(zoneDe(-20, -5)).toBe('gauche');
    expect(zoneDe(20, 10)).toBe('droite');
    expect(zoneDe(0, 20)).toBe('bas');
    expect(zoneDe(2, 2)).toBe(null);
  });
});
