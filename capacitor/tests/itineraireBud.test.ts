import { describe, expect, it } from 'vitest';
import { lireItineraire, routeDeCle, texteItineraire } from '../src/topos/itineraireBud';
import { cleItineraire } from '../src/topos/NotesItineraire';

describe('itinéraires choisis par Bud', () => {
  const i = { cle: 'osm:123', nom: 'PR 4 · Tour du lac', km: 12.46, d_plus: 851.4, lat: 44.9, lon: 6.6, pourquoi: 'sentier à 80 %, 4,5 étoiles' };

  it('texte du message, relu', () => {
    const t = texteItineraire(i);
    expect(t).toBe('PR 4 · Tour du lac\n12,5 km · D+ 851 m · sentier à 80\u00a0%, 4,5 étoiles\nosm:123');
    expect(lireItineraire(t)).toEqual({ nom: 'PR 4 · Tour du lac', detail: '12,5 km · D+ 851 m · sentier à 80\u00a0%, 4,5 étoiles', cle: 'osm:123' });
    expect(texteItineraire({ ...i, d_plus: null, pourquoi: '' }).split('\n')[1]).toBe('12,5 km');
  });

  it('un endroit ordinaire de Bud n’est pas un itinéraire', () => {
    expect(lireItineraire('Col de la Croix')).toBeNull();
    expect(lireItineraire('a\nb\npas une clé')).toBeNull();
    expect(lireItineraire(null)).toBeNull();
  });

  it('itinéraire refait d’après sa clé : même clé pour les étoiles', () => {
    for (const cle of ['osm:123', 'c2c:456', 'visugpx:ab12C', 'geotrek:ecrins:789']) {
      const r = routeDeCle(cle, 'X', 6.6, 44.9);
      expect(cleItineraire(r)).toBe(cle);
    }
    expect(routeDeCle('c2c:456', 'X', 6.6, 44.9).id).toBe(456);
    expect(routeDeCle('geotrek:ecrins:789', 'X', 6.6, 44.9).vid).toBe('ecrins:789');
  });
});
