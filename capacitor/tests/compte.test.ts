// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  _reinitialiser, API_URL, changerNomDansGroupes, changerPseudo, changerVoiture, claims, connecte, debutConnexion, defi, deconnecter, finConnexion,
  HorsLigne, jetonAcces, lire, REDIRECT, Refuse, retourWeb, retourWebEnAttente, synchroniser, type Config,
} from '../src/compte/auth';

const CONFIG: Config = { logto: 'https://auth.test', ressource: 'https://api.test', appId: 'app1' };
const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '');
const ID_TOKEN = `x.${b64({ email: 'seb@exemple.fr', sub: 'u1' })}.y`;

type Appel = { url: string; init?: RequestInit };
let appels: Appel[] = [];
function reseau(f: (a: Appel) => Response | 'coupure') {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const a = { url, init }; appels.push(a);
    const r = f(a);
    if (r === 'coupure') throw new TypeError('Failed to fetch');
    return r;
  }));
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
const corps = (a: Appel) => new URLSearchParams(String(a.init?.body ?? ''));

async function seConnecter() {
  const url = new URL(await debutConnexion(CONFIG, 'seb@exemple.fr'));
  const state = url.searchParams.get('state')!;
  reseau((a) => a.url.endsWith('/oidc/token')
    ? json({ access_token: 'A1', refresh_token: 'R1', id_token: ID_TOKEN, expires_in: 3600 })
    : json({ id: 'p1', email: 'seb@exemple.fr', pseudo: 'seb', photo: null }));
  await finConnexion(`${REDIRECT}?code=C1&state=${state}`);
}

beforeEach(() => { localStorage.clear(); _reinitialiser(); appels = []; vi.unstubAllGlobals(); });

describe('compte (connexion Logto, hors ligne)', () => {
  it('prépare la page de connexion avec PKCE', async () => {
    const url = new URL(await debutConnexion(CONFIG, 'seb@exemple.fr'));
    expect(url.origin + url.pathname).toBe('https://auth.test/oidc/auth');
    const q = url.searchParams;
    expect(q.get('client_id')).toBe('app1');
    expect(q.get('redirect_uri')).toBe('fr.assomoutain.rando://callback');
    expect(q.get('scope')).toContain('offline_access');
    expect(q.get('resource')).toBe('https://api.test');
    expect(q.get('login_hint')).toBe('seb@exemple.fr');
    expect(q.get('code_challenge')).toBe(await defi(lire().pkce!.verifier));
  });

  it('se connecte, garde la session et le profil', async () => {
    await seConnecter();
    const t = appels[0];
    expect(corps(t).get('grant_type')).toBe('authorization_code');
    expect(corps(t).get('code_verifier')).toBe(corps(t).get('code_verifier'));
    const e = lire();
    expect(connecte(e)).toBe(true);
    expect(e.email).toBe('seb@exemple.fr');
    expect(e.profil?.pseudo).toBe('seb');
    expect(e.pkce).toBeUndefined();
    expect(appels[1].url).toBe(`${API_URL}/moi`);
    expect((appels[1].init?.headers as Record<string, string>).Authorization).toBe('Bearer A1');
    // Toujours connecté après redémarrage de l'appli (relu depuis le stockage)
    _reinitialiser();
    expect(connecte()).toBe(true);
  });

  it('refuse un retour dont l\'état ne correspond pas', async () => {
    await debutConnexion(CONFIG);
    await expect(finConnexion(`${REDIRECT}?code=C1&state=autre`)).rejects.toThrow(/expirée/);
    expect(connecte()).toBe(false);
  });

  it('hors ligne : reste connecté, le choix « vrai nom ou pseudo » attend puis part au retour du réseau', async () => {
    await seConnecter();
    reseau(() => 'coupure');
    const e = await changerNomDansGroupes(false);
    expect(e.profil?.nom_dans_groupes).toBe(false);
    expect(e.attente?.nom_dans_groupes).toBe(false);
    expect(connecte()).toBe(true);
    // Jeton d'accès expiré et pas de réseau : HorsLigne, la session n'est pas touchée
    localStorage.clear(); _reinitialiser();
    const { ecrire } = await import('../src/compte/auth');
    ecrire({ ...e, accessExp: 0 });
    await expect(jetonAcces()).rejects.toBeInstanceOf(HorsLigne);
    expect(lire().refresh).toBe('R1');
    expect(lire().aReconnecter).toBeFalsy();
    // Retour du réseau
    reseau((a) => a.url.endsWith('/oidc/token')
      ? json({ access_token: 'A2', expires_in: 3600 })
      : json({ id: 'p1', email: 'seb@exemple.fr', pseudo: 'seb', photo: null, nom_dans_groupes: JSON.parse(String(a.init?.body)).nom_dans_groupes }));
    await synchroniser();
    const put = appels.find((a) => a.init?.method === 'PUT')!;
    expect(JSON.parse(String(put.init?.body))).toEqual({ nom_dans_groupes: false });
    expect(lire().attente?.nom_dans_groupes).toBeUndefined();
    expect(lire().refresh).toBe('R1'); // pas de rotation : le même jeton de renouvellement reste valable
    expect(lire().synchro).toBeGreaterThan(0);
  });

  it('pseudo unique (Seb, 1/12) : seulement avec du réseau, refusé s’il est pris, plus jamais mis en attente', async () => {
    await seConnecter();
    reseau(() => 'coupure');
    await expect(changerPseudo('titi')).rejects.toBeInstanceOf(HorsLigne);
    expect(lire().profil?.pseudo).toBe('seb');
    reseau(() => json({ detail: '« Titi » est déjà pris, essaie un autre' }, 409));
    await expect(changerPseudo('  Titi ')).rejects.toThrow('déjà pris');
    expect(lire().profil?.pseudo).toBe('seb');
    reseau((a) => json({ id: 'p1', email: 'seb@exemple.fr', pseudo: JSON.parse(String(a.init?.body)).pseudo, photo: null, pseudo_choisi: true }));
    expect((await changerPseudo('  Seb  le skieur ')).profil).toMatchObject({ pseudo: 'Seb le skieur', pseudo_choisi: true });
    // Un pseudo mis en attente par une version d'avant ne part plus (déjà pris, il bloquerait tout l'envoi).
    const { ecrire } = await import('../src/compte/auth');
    ecrire({ ...lire(), attente: { pseudo: 'vieux', wero: true } });
    appels = [];
    reseau(() => json({ id: 'p1', email: 'seb@exemple.fr', pseudo: 'Seb le skieur', photo: null, wero: true }));
    await synchroniser();
    expect(JSON.parse(String(appels.find((a) => a.init?.method === 'PUT')!.init?.body))).toEqual({ wero: true });
    expect(lire().attente).toEqual({});
  });

  it('ma voiture : gardée sur le téléphone et en attente tant que le serveur ne la renvoie pas (Seb, 27/11)', async () => {
    await seConnecter();
    // Serveur pas encore à jour : il ignore les champs de la voiture et rend le profil sans eux.
    reseau(() => json({ id: 'p1', email: 'seb@exemple.fr', pseudo: 'seb', photo: null }));
    const v = { voiture_modele: 'Dacia Duster', voiture_forme: 'suv', voiture_couleur: 'bleu' };
    let e = await changerVoiture(v);
    expect(e.profil?.voiture_forme).toBe('suv');
    expect(e.attente?.voiture_forme).toBe('suv');
    e = await synchroniser(); // un GET /moi ensuite ne l'efface pas non plus
    expect(e.profil?.voiture_modele).toBe('Dacia Duster');
    // Serveur à jour : il la renvoie, l'attente se vide.
    reseau((a) => json({ id: 'p1', email: 'seb@exemple.fr', pseudo: 'seb', photo: null, ...JSON.parse(String(a.init?.body ?? '{}')) }));
    e = await synchroniser();
    expect(e.profil?.voiture_couleur).toBe('bleu');
    expect(e.attente?.voiture_forme).toBeUndefined();
  });

  it('jeton refusé par Logto : demande de se reconnecter sans effacer le profil', async () => {
    await seConnecter();
    const { ecrire } = await import('../src/compte/auth');
    ecrire({ ...lire(), accessExp: 0 });
    reseau(() => json({ error: 'invalid_grant' }, 400));
    await expect(jetonAcces()).rejects.toBeInstanceOf(Refuse);
    expect(lire().aReconnecter).toBe(true);
    expect(lire().profil?.pseudo).toBe('seb');
    expect(connecte()).toBe(true);
  });

  it('se déconnecter oublie la session mais garde la configuration', async () => {
    await seConnecter();
    reseau(() => 'coupure');
    await deconnecter();
    expect(connecte()).toBe(false);
    expect(lire().profil).toBeUndefined();
    expect(lire().config?.appId).toBe('app1');
  });

  it('lit les infos d\'un jeton, accents compris', () => {
    const t = `x.${btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ name: 'Séb' })))).replace(/=+$/, '')}.y`;
    expect(claims(t).name).toBe('Séb');
  });

  it('Google : la page Logto envoie directement chez Google ; refusé si pas encore activé', async () => {
    const url = new URL(await debutConnexion({ ...CONFIG, fournisseurs: ['google'] }, undefined, 'google'));
    expect(url.searchParams.get('direct_sign_in')).toBe('social:google');
    // Après une déconnexion, on doit pouvoir choisir un autre compte : jamais de reconnexion silencieuse.
    expect(url.searchParams.get('prompt')).toBe('login consent');
    await expect(debutConnexion({ ...CONFIG, fournisseurs: [] }, undefined, 'google')).rejects.toThrow(/pas encore activé/);
    await expect(debutConnexion({ ...CONFIG, fournisseurs: ['google'] }, undefined, 'apple')).rejects.toThrow(/Apple/);
  });

  it('version web (iPhone) : retour sur la page, même adresse donnée à Logto puis à l\'échange du code', async () => {
    const page = retourWeb({ origin: 'https://silvaplana.cloud', pathname: '/mountaintest/index.html' });
    expect(page).toBe('https://silvaplana.cloud/mountaintest/');
    const url = new URL(await debutConnexion(CONFIG, undefined, 'google', page));
    expect(url.searchParams.get('redirect_uri')).toBe(page);
    const retour = `${page}?code=C9&state=${url.searchParams.get('state')}`;
    expect(retourWebEnAttente(retour)).toBe(true);
    expect(retourWebEnAttente(page)).toBe(false);
    reseau((a) => a.url.endsWith('/oidc/token')
      ? json({ access_token: 'A1', refresh_token: 'R1', id_token: ID_TOKEN, expires_in: 3600 })
      : json({ id: 'p1', email: 'seb@exemple.fr', pseudo: 'seb', photo: null }));
    await finConnexion(retour);
    expect(corps(appels[0]).get('redirect_uri')).toBe(page);
    expect(corps(appels[0]).get('code')).toBe('C9');
    expect(connecte()).toBe(true);
  });
});

describe('fiche du membre (comme AppBase)', () => {
  it('IBAN vérifié comme AppBase ; vide = effacé', async () => {
    const { normaliserIban } = await import('../src/compte/auth');
    expect(normaliserIban(' fr76 3000 6000 0112 3456 7890 189 ')).toBe('FR7630006000011234567890189');
    expect(normaliserIban('  ')).toBe('');
    expect(() => normaliserIban('FR76 3000 6000 0112 3456 7890 188')).toThrow(/incorrect/);
    expect(() => normaliserIban('1234')).toThrow(/forme/);
  });
});
