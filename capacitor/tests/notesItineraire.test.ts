import { describe, expect, it } from 'vitest';
import { cleItineraire, moyenneTexte } from '../src/topos/NotesItineraire';

describe('étoiles des itinéraires', () => {
  it('donne à chaque itinéraire une clé stable, la même pour tous', () => {
    expect(cleItineraire({ id: 456, src: undefined, vid: undefined })).toBe('c2c:456');
    expect(cleItineraire({ id: -3, src: 'osm', vid: '123' })).toBe('osm:123');
    expect(cleItineraire({ id: -4, src: 'geotrek', vid: 'ecrins:5' })).toBe('geotrek:ecrins:5');
  });
  it('écrit la moyenne à la française', () => {
    expect(moyenneTexte(4)).toBe('4,0');
    expect(moyenneTexte(3.33)).toBe('3,3');
  });
});
