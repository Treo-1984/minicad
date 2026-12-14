/**
 * Sauvegarde automatique du plan dans le navigateur (localStorage).
 *
 * Les données relues sont validées : un contenu corrompu ou d'une ancienne
 * version ne doit jamais faire planter l'application. Les éléments invalides
 * sont ignorés.
 */

import { createDocument, DOCUMENT_VERSION, ElementType, isOpening } from './document.js';

export const STORAGE_KEY = 'minicad.document';

const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const isPoint = (p) => p !== null && typeof p === 'object' && isFiniteNumber(p.x) && isFiniteNumber(p.y);
const isId = (v) => Number.isInteger(v) && v > 0;

function isValidElement(e) {
  if (e === null || typeof e !== 'object' || !isId(e.id)) return false;
  switch (e.type) {
    case ElementType.LINE:
      return isPoint(e.a) && isPoint(e.b);
    case ElementType.WALL:
      return isPoint(e.a) && isPoint(e.b) && isFiniteNumber(e.thickness) && e.thickness > 0;
    case ElementType.DOOR:
      return (
        isId(e.wallId) &&
        isFiniteNumber(e.offset) &&
        isFiniteNumber(e.width) &&
        e.width > 0 &&
        (e.swing === 1 || e.swing === -1) &&
        (e.hinge === 'start' || e.hinge === 'end')
      );
    case ElementType.WINDOW:
      return isId(e.wallId) && isFiniteNumber(e.offset) && isFiniteNumber(e.width) && e.width > 0;
    default:
      return false;
  }
}

/** Reconstruit un document valide à partir de données inconnues. */
export function parseDocument(data) {
  if (data === null || typeof data !== 'object' || data.version !== DOCUMENT_VERSION) {
    return createDocument();
  }
  if (!Array.isArray(data.elements)) return createDocument();

  const valid = data.elements.filter(isValidElement);
  const wallIds = new Set(valid.filter((e) => e.type === ElementType.WALL).map((e) => e.id));
  const elements = valid.filter((e) => !isOpening(e) || wallIds.has(e.wallId));
  const maxId = elements.reduce((max, e) => Math.max(max, e.id), 0);
  const nextId = Math.max(isId(data.nextId) ? data.nextId : 1, maxId + 1);

  return { version: DOCUMENT_VERSION, nextId, elements };
}

/** @param {Storage} storage */
export function loadDocument(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return raw ? parseDocument(JSON.parse(raw)) : createDocument();
  } catch {
    return createDocument();
  }
}

/**
 * État de la session, gardé avec la copie de travail : nom du fichier
 * ouvert et présence de modifications non enregistrées.
 */
export const SESSION_KEY = 'minicad.session';

/** @param {Storage} storage @returns {{ fileName: string | null, dirty: boolean }} */
export function loadSession(storage) {
  try {
    const data = JSON.parse(storage.getItem(SESSION_KEY));
    return {
      fileName: typeof data?.fileName === 'string' && data.fileName ? data.fileName : null,
      dirty: data?.dirty === true,
    };
  } catch {
    return { fileName: null, dirty: false };
  }
}

/** @param {Storage} storage @returns {boolean} false si l'écriture a échoué */
export function saveSession(storage, session) {
  try {
    storage.setItem(SESSION_KEY, JSON.stringify({ fileName: session.fileName, dirty: session.dirty }));
    return true;
  } catch {
    return false;
  }
}

/** @param {Storage} storage @returns {boolean} false si l'écriture a échoué */
export function saveDocument(storage, doc) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(doc));
    return true;
  } catch {
    return false; // stockage plein ou désactivé : on continue sans sauvegarde
  }
}
