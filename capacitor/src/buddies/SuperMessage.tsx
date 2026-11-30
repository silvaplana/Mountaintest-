import { useState } from 'react';
import { api } from '../compte/auth';
import { synchroniser } from './store';

/**
 * ✉ Le Super User écrit à tout le monde (`a` vide) ou à une personne (Seb, 30/11) : pas une actu, un message dans la
 * discussion « Mountain Buddies » de chacun, avec la notification habituelle. Chacun peut répondre ; seul le Super
 * User le voit (dans Support).
 */
export function SuperMessage({ a, nom, onToast }: { a?: string; nom?: string; onToast: (m: string) => void }) {
  const [texte, setTexte] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const envoyer = async () => {
    setEnvoi(true);
    try {
      const r = await api<{ envoyes: number }>('POST', '/super/message', { texte, a: a ?? null });
      setTexte('');
      onToast(a ? `Message envoyé à ${nom}` : `Message envoyé à ${r.envoyes} ${r.envoyes > 1 ? 'personnes' : 'personne'}`);
      void synchroniser().catch(() => undefined);
    } catch (e) {
      onToast(e instanceof Error && !e.message.startsWith('Serveur') ? e.message : "Pas de réseau : rien n'est parti");
    } finally { setEnvoi(false); }
  };
  return <div className="su-actus">
    <textarea rows={3} value={texte} onChange={(ev) => setTexte(ev.target.value)} aria-label={a ? `Message à ${nom}` : 'Message à tout le monde'}
      placeholder={a ? `Arrive dans sa discussion « Mountain Buddies »` : 'Arrive dans la discussion « Mountain Buddies » de chacun'} />
    <button className="su-secondaire" disabled={envoi || !texte.trim()} onClick={() => void envoyer()}>{a ? `Écrire à ${nom}` : 'Envoyer à tout le monde'}</button>
  </div>;
}
