import { describe, expect, it, vi } from 'vitest';
vi.mock('@capacitor/preferences', () => ({ Preferences: { get: async () => ({ value: null }) } }));
import { contexte } from '../src/buddies/bud';
import type { Sortie } from '../src/buddies/store';

describe('conversation perso avec Bud', () => {
  it('Bud sait qu’on lui parle seul à seul, et voit mes sorties à venir', () => {
    const moi = { id: 'u1', pseudo: 'Seb', photo: null } as never;
    const sortie = (nom: string, debut: string, fin: string) => ({ id: nom, nom, debut, fin, lieu: 'Queyras', groupe: 'g', participants: [], invitations: [] }) as unknown as Sortie;
    const t = contexte({ groupe: 'seul' }, { nom: '', membres: [moi], moi: 'u1', traces: [], hebergements: [], depenses: [], plannings: [], messages: [],
      sorties: [sortie('Ceillac', '2099-01-10', '2099-01-11'), sortie('Vieille', '2000-01-01', '2000-01-02')], perso: true });
    expect(t).toContain('Conversation perso de Seb (celui qui te parle) avec toi');
    expect(t).toContain('« Ceillac » du 2099-01-10 au 2099-01-11 (Queyras)');
    expect(t).not.toContain('Vieille');
    expect(t).not.toContain('Groupe « »');
  });
});
