/**
 * Sauvegarde automatique du plan dans le navigateur (localStorage).
 *
 * Les données relues sont validées : un contenu corrompu ou d'une ancienne
 * version ne doit jamais faire planter l'application. Les éléments invalides
 * sont ignorés.
 */

import { cleanInfoText, createDocument, DOCUMENT_VERSION } from './document.js';
import { getElementType } from './elementTypes.js';
import { createProject, parseProject, projectData } from './project.js';
import { isId } from './validate.js';

export const STORAGE_KEY = 'minicad.document';

/** Élément d'un type connu, avec un id et des champs valides. */
function isValidElement(e) {
  if (e === null || typeof e !== 'object' || !isId(e.id)) return false;
  const type = getElementType(e.type);
  return type !== null && type.isValid(e);
}

/**
 * Retire les éléments dont l'hôte manque ou n'a pas le bon type (une porte
 * sans mur), en cascade.
 */
function withoutOrphans(elements) {
  let current = elements;
  for (;;) {
    const byId = new Map(current.map((e) => [e.id, e]));
    const kept = current.filter((e) => {
      const type = getElementType(e.type);
      const hostId = type.hostId?.(e) ?? null;
      if (hostId === null) return true;
      const host = byId.get(hostId);
      return host !== undefined && (!type.hostType || host.type === type.hostType);
    });
    if (kept.length === current.length) return kept;
    current = kept;
  }
}

/**
 * Reconstruit un document valide à partir de données inconnues. Les éléments
 * invalides, d'un type inconnu ou en double sont ignorés.
 */
export function parseDocument(data) {
  if (data === null || typeof data !== 'object' || data.version !== DOCUMENT_VERSION) {
    return createDocument();
  }
  if (!Array.isArray(data.elements)) return createDocument();

  const seen = new Set();
  const unique = data.elements.filter((e) => {
    if (!isValidElement(e) || seen.has(e.id)) return false;
    seen.add(e.id);
    return true;
  });
  const elements = withoutOrphans(unique);
  const maxId = elements.reduce((max, e) => Math.max(max, e.id), 0);
  const nextId = Math.max(isId(data.nextId) ? data.nextId : 1, maxId + 1);

  const info = {
    project: cleanInfoText(data.info?.project),
    address: cleanInfoText(data.info?.address),
  };

  return { version: DOCUMENT_VERSION, nextId, info, elements };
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

// --- Projet à plusieurs pages ---------------------------------------------------

/** @param {Storage} storage @returns {import('./project.js').Project} */
export function loadProject(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return raw ? parseProject(JSON.parse(raw), parseDocument) : createProject();
  } catch {
    return createProject();
  }
}

/** @param {Storage} storage @returns {boolean} false si l'écriture a échoué */
export function saveProject(storage, project) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: DOCUMENT_VERSION, ...projectData(project) }));
    return true;
  } catch {
    return false; // stockage plein ou désactivé : on continue sans sauvegarde
  }
}
