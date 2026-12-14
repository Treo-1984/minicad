import { describe, expect, it } from 'vitest';
import {
  authenticate,
  currentUser,
  endSession,
  normalizeUsername,
  startSession,
  USER_KEY,
  USERS,
} from './session.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

describe('authenticate', () => {
  it('accepte tous les comptes avec le mot de passe 123', () => {
    for (const user of USERS) expect(authenticate(user, '123')).toBe(user);
  });

  it('accepte le compte oper', () => {
    expect(authenticate('oper', '123')).toBe('oper');
    expect(authenticate(' OPER ', '123')).toBe('oper');
  });

  it('tolère majuscules et espaces dans le nom', () => {
    expect(authenticate('  Utilisateur 2 ', '123')).toBe('utilisateur2');
  });

  it('refuse un mauvais mot de passe', () => {
    expect(authenticate('utilisateur1', '1234')).toBeNull();
    expect(authenticate('utilisateur1', ' 123')).toBeNull();
    expect(authenticate('utilisateur1', 'oper')).toBeNull(); // ancien mot de passe
    expect(authenticate('utilisateur1', '')).toBeNull();
  });

  it('refuse un utilisateur inconnu', () => {
    expect(authenticate('utilisateur4', '123')).toBeNull();
    expect(authenticate('', '123')).toBeNull();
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
