import { describe, expect, it } from 'vitest';
import '../../domains/architecture/index.js'; // enregistre les types d'architecture
import { addDoor, addWall } from '../../domains/architecture/elements.js';
import { createDocument } from './document.js';
import {
  loadDocument,
  loadSession,
  parseDocument,
  saveDocument,
  saveSession,
  SESSION_KEY,
  STORAGE_KEY,
} from './storage.js';

/** Imitation minimale de localStorage. */
function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = String(value);
    },
  };
}

describe('storage', () => {
  it('sauvegarde et relit un plan', () => {
    let doc = addWall(createDocument(), { x: 0, y: 0 }, { x: 3000, y: 0 }, 152.4);
    doc = addDoor(doc, { wallId: 1, offset: 1000, width: 900, swing: -1, hinge: 'end' });
    const storage = memoryStorage();
    expect(saveDocument(storage, doc)).toBe(true);
    expect(loadDocument(storage)).toEqual(doc);
  });

  it('retourne un plan vide si rien n’est sauvegardé ou si le JSON est corrompu', () => {
    expect(loadDocument(memoryStorage())).toEqual(createDocument());
    expect(loadDocument(memoryStorage({ [STORAGE_KEY]: '{oups' }))).toEqual(createDocument());
  });

  it('ignore les éléments invalides et les ouvertures orphelines', () => {
    const doc = parseDocument({
      version: 1,
      nextId: 1,
      elements: [
        { id: 1, type: 'wall', a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, thickness: 100 },
        { id: 2, type: 'wall', a: { x: 0, y: 0 }, b: 'n/a', thickness: 100 },
        { id: 3, type: 'window', wallId: 1, offset: 5, width: 4 },
        { id: 4, type: 'window', wallId: 2, offset: 5, width: 4 },
        { id: 5, type: 'inconnu' },
      ],
    });
    expect(doc.elements.map((e) => e.id)).toEqual([1, 3]);
    expect(doc.nextId).toBe(4); // jamais un id déjà utilisé
  });

  it('refuse une autre version du format', () => {
    expect(parseDocument({ version: 99, elements: [] })).toEqual(createDocument());
  });

  it('sauvegarde et relit la session', () => {
    const storage = memoryStorage();
    expect(loadSession(storage)).toEqual({ fileName: null, dirty: false });
    saveSession(storage, { fileName: 'Cuisine.minicad', dirty: true });
    expect(loadSession(storage)).toEqual({ fileName: 'Cuisine.minicad', dirty: true });
    expect(loadSession(memoryStorage({ [SESSION_KEY]: '[1, 2' }))).toEqual({ fileName: null, dirty: false });
  });

  it('signale un stockage plein sans planter', () => {
    const full = {
      setItem() {
        throw new Error('QuotaExceededError');
      },
    };
    expect(saveDocument(full, createDocument())).toBe(false);
  });
});
