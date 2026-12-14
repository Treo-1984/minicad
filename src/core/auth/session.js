/**
 * Connexion à l'application.
 *
 * ATTENTION : version provisoire. Les comptes et le mot de passe sont
 * écrits dans le code et la vérification se fait dans le navigateur.
 * Ça sert à identifier qui travaille, pas à protéger quoi que ce soit :
 * n'importe qui peut lire ce fichier. Une vraie authentification devra
 * passer par un serveur.
 */

const SHARED_PASSWORD = '123';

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
 * @returns {string|null} le nom d'utilisateur canonique, ou null si refusé.
 */
export function authenticate(username, password) {
  const name = normalizeUsername(username);
  if (!USERS.includes(name)) return null;
  if (password !== SHARED_PASSWORD) return null;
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
