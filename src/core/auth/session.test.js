import { describe, expect, it } from 'vitest';
import {
  authenticate,
  currentUser,
  endSession,
  isLoginConfigured,
  normalizeUsername,
  startSession,
  USER_KEY,
  USERS,
} from './session.js';

// Mot de passe de test : le vrai n'est jamais dans le code (voir .env.local).
const PASSWORD = 'test-motdepasse';
const login = (user, password) => authenticate(user, password, PASSWORD);

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

describe('authenticate', () => {
  it('accepte tous les comptes avec le mot de passe configuré', () => {
    for (const user of USERS) expect(login(user, PASSWORD)).toBe(user);
  });

  it('accepte le compte oper', () => {
    expect(login('oper', PASSWORD)).toBe('oper');
    expect(login(' OPER ', PASSWORD)).toBe('oper');
  });

  it('tolère majuscules et espaces dans le nom', () => {
    expect(login('  Utilisateur 2 ', PASSWORD)).toBe('utilisateur2');
  });

  it('refuse un mauvais mot de passe', () => {
    expect(login('utilisateur1', `${PASSWORD}x`)).toBeNull();
    expect(login('utilisateur1', ` ${PASSWORD}`)).toBeNull();
    expect(login('utilisateur1', '')).toBeNull();
  });

  it('refuse un utilisateur inconnu', () => {
    expect(login('utilisateur4', PASSWORD)).toBeNull();
    expect(login('', PASSWORD)).toBeNull();
  });

  it('refuse tout le monde si aucun mot de passe n’est configuré', () => {
    expect(isLoginConfigured('')).toBe(false);
    expect(authenticate('oper', '', '')).toBeNull();
    expect(authenticate('oper', 'nimportequoi', '')).toBeNull();
  });
});

describe('session', () => {
  it('mémorise puis oublie l’utilisateur connecté', () => {
    const storage = memoryStorage();
    expect(currentUser(storage)).toBeNull();
    startSession('utilisateur3', storage);
    expect(currentUser(storage)).toBe('utilisateur3');
    endSession(storage);
    expect(currentUser(storage)).toBeNull();
  });

  it('ignore une valeur stockée qui n’est pas un utilisateur connu', () => {
    const storage = memoryStorage();
    storage.setItem(USER_KEY, 'pirate');
    expect(currentUser(storage)).toBeNull();
  });

  it('normalise les noms', () => {
    expect(normalizeUsername(' UTILISATEUR 1 ')).toBe('utilisateur1');
  });
});
