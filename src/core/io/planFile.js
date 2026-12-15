/**
 * Format des fichiers de plan (.minicad) : du JSON lisible.
 *
 *   { "format": "minicad-plan", "version": 1, "nextId": 7,
 *     "info": { "project": "…", "address": "…" }, "elements": [...] }
 *
 * info (le cartouche) est facultatif : un plan plus ancien se lit avec un
 * cartouche vide.
 *
 * Fonctions pures : la lecture et l'écriture sur le disque sont dans
 * fileAccess.js.
 */

import { DOCUMENT_VERSION } from '../model/document.js';
import { parseDocument } from '../model/storage.js';

export const PLAN_FILE_FORMAT = 'minicad-plan';
export const PLAN_FILE_EXTENSION = '.minicad';
export const UNTITLED = 'Sans titre';

/** Erreur de lecture d'un fichier, avec un message à montrer tel quel. */
export class PlanFileError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PlanFileError';
  }
}

/** @param {import('../model/document.js').PlanDocument} doc */
export function serializePlan(doc) {
  const data = {
    format: PLAN_FILE_FORMAT,
    version: doc.version,
    nextId: doc.nextId,
    info: doc.info,
    elements: doc.elements,
  };
  return `${JSON.stringify(data, null, 2)}\n`;
}

/**
 * Lit le contenu d'un fichier de plan.
 * @param {string} text
 * @returns {{ doc: import('../model/document.js').PlanDocument, skipped: number }}
 *   skipped : nombre d'éléments invalides ignorés
 * @throws {PlanFileError} si le fichier n'est pas un plan lisible
 */
export function parsePlan(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new PlanFileError("Ce fichier n'est pas un plan minicad : son contenu est illisible.");
  }
  if (data === null || typeof data !== 'object' || data.format !== PLAN_FILE_FORMAT) {
    throw new PlanFileError("Ce fichier n'est pas un plan minicad.");
  }
  if (data.version !== DOCUMENT_VERSION) {
    throw new PlanFileError(
      `Ce plan utilise la version ${data.version} du format, qui n'est pas prise en charge.`,
    );
  }
  if (!Array.isArray(data.elements)) {
    throw new PlanFileError('Ce plan est endommagé : la liste des éléments est absente.');
  }

  const doc = parseDocument(data);
  return { doc, skipped: data.elements.length - doc.elements.length };
}

/** Ajoute l'extension .minicad si elle manque. */
export function withPlanExtension(name) {
  const trimmed = name.trim() || UNTITLED;
  return trimmed.toLowerCase().endsWith(PLAN_FILE_EXTENSION) ? trimmed : `${trimmed}${PLAN_FILE_EXTENSION}`;
}

/** Nom affiché d'un plan : le nom du fichier sans son extension. */
export function displayName(fileName) {
  if (!fileName) return UNTITLED;
  return fileName.toLowerCase().endsWith(PLAN_FILE_EXTENSION)
    ? fileName.slice(0, -PLAN_FILE_EXTENSION.length)
    : fileName;
}
