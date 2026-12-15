/**
 * Connexion à l'application.
 *
 * Le mot de passe partagé n'est PAS dans le code (ni sur GitHub) : il vient
 * de la variable VITE_LOGIN_PASSWORD, définie dans le fichier .env.local,
 * propre à chaque poste et ignoré par Git (modèle : .env.example). Sans
 * cette variable, personne ne peut se connecter.
 *
 * ATTENTION : version provisoire. La vérification se fait dans le
 * navigateur, et Vite copie le mot de passe dans le JavaScript compilé :
 * quiconque ouvre l'application peut le retrouver. Ça sert à identifier
 * qui travaille, pas à protéger quoi que ce soit. Une vraie
 * authentification devra passer par un serveur.
 */

/** Mot de passe partagé configuré pour ce poste ('' s'il n'est pas défini). */
export function configuredPassword() {
  const value = import.meta.env?.VITE_LOGIN_PASSWORD;
  return typeof value === 'string' ? value : '';
}

/** La connexion est-elle possible (un mot de passe est-il configuré) ? */
export const isLoginConfigured = (expected = configuredPassword()) => expected.length > 0;

export const USERS = Object.freeze(['oper', 'utilisateur1', 'utilisateur2', 'utilisateur3']);

/** Clé de l'utilisateur connecté (sessionStorage : propre à l'onglet). */
export const USER_KEY = 'minicad.user';

/** Ramène un nom saisi à sa forme canonique (espaces et casse ignorés). */
export function normalizeUsername(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

/**
 * Vérifie un couple utilisateur / mot de passe.
 * Refuse tout si aucun mot de passe n'est configuré.
 * @param {string} [expected] mot de passe attendu (par défaut : celui du poste)
 * @returns {string|null} le nom d'utilisateur canonique, ou null si refusé.
 */
export function authenticate(username, password, expected = configuredPassword()) {
  const name = normalizeUsername(username);
  if (!USERS.includes(name)) return null;
  if (!isLoginConfigured(expected) || password !== expected) return null;
  return name;
}

/** Utilisateur connecté pour cet onglet, ou null. */
export function currentUser(storage = globalThis.sessionStorage) {
  try {
    const name = storage?.getItem(USER_KEY);
    return name && USERS.includes(name) ? name : null;
  } catch {
    return null;
  }
}

export function startSession(username, storage = globalThis.sessionStorage) {
  storage?.setItem(USER_KEY, username);
}

export function endSession(storage = globalThis.sessionStorage) {
  storage?.removeItem(USER_KEY);
}
