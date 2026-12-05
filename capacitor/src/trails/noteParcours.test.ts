import { describe, expect, it } from 'vitest';
import { lireNoteDictee, noteClose } from './noteParcours';

describe('note du parcours à la voix', () => {
  it('lit le nombre d’étoiles puis le mot', () => {
    expect(lireNoteDictee('quatre étoiles, belle neige')).toEqual({ etoiles: 4, mot: 'Belle neige' });
    expect(lireNoteDictee('Cinq étoiles')).toEqual({ etoiles: 5, mot: '' });
    expect(lireNoteDictee('3 sur 5 croûte en bas')).toEqual({ etoiles: 3, mot: 'Croûte en bas' });
    expect(lireNoteDictee('une étoile. Trop de monde')).toEqual({ etoiles: 1, mot: 'Trop de monde' });
    expect(lireNoteDictee('je mets deux étoiles, cailloux')).toEqual({ etoiles: 2, mot: 'Cailloux' });
  });
  it('sans note au début, tout est le mot', () => {
    expect(lireNoteDictee('un peu de vent au col')).toEqual({ etoiles: null, mot: 'Un peu de vent au col' });
    expect(lireNoteDictee('belle neige')).toEqual({ etoiles: null, mot: 'Belle neige' });
  });
  it('close 7 jours après la fin', () => {
    expect(noteClose('2026-12-06', '2026-12-13')).toBe(false);
    expect(noteClose('2026-12-06', '2026-12-14')).toBe(true);
  });
});
