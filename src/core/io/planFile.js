/**
 * Format des fichiers de plan (.minicad) : du JSON lisible.
 *
 *   { "format": "minicad-plan", "version": 2,
 *     "info": { "project": "…", "address": "…" }, "nextPageId": 3,
 *     "pages": [{ "id": 1, "name": "Démolition", "doc": { "nextId": 7, "elements": [...] } }, …] }
 *
 * Version 1 (plan à une seule page, toujours lue) :
 *   { "format": "minicad-plan", "version": 1, "nextId": 7, "info": {…}, "elements": [...] }
 *
 * info (le cartouche) est facultatif : un plan plus ancien se lit avec un
 * cartouche vide.
 *
 * Fonctions pures : la lecture et l'écriture sur le disque sont dans
 * fileAccess.js.
 */

import { DOCUMENT_VERSION } from '../model/document.js';
import { parseProject, projectData, projectFromDocument } from '../model/project.js';
import { parseDocument } from '../model/storage.js';

export const PLAN_FILE_FORMAT = 'minicad-plan';
export const PLAN_FILE_EXTENSION = '.minicad';
export const UNTITLED = 'Sans titre';

/** Version du format : 2 = projet à plusieurs pages. */
export const PLAN_FILE_VERSION = 2;

/** Erreur de lecture d'un fichier, avec un message à montrer tel quel. */
export class PlanFileError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PlanFileError';
  }
}

/**
 * @param {import('../model/project.js').Project | import('../model/document.js').PlanDocument} plan
 *        un projet, ou un plan seul (enregistré comme une page)
 */
export function serializePlan(plan) {
  const project = Array.isArray(plan.pages) ? plan : projectFromDocument(plan);
  const data = { format: PLAN_FILE_FORMAT, version: PLAN_FILE_VERSION, ...projectData(project) };
  return `${JSON.stringify(data, null, 2)}\n`;
}

const elementCount = (pages) => pages.reduce((n, p) => n + (Array.isArray(p?.doc?.elements) ? p.doc.elements.length : 0), 0);

/**
 * Lit le contenu d'un fichier de plan (version 1 : une page ; version 2 :
 * plusieurs pages).
 * @param {string} text
 * @returns {{ project: import('../model/project.js').Project, doc: object, skipped: number }}
 *   doc : plan de la première page ; skipped : nombre d'éléments invalides ignorés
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
  if (data.version !== DOCUMENT_VERSION && data.version !== PLAN_FILE_VERSION) {
    throw new PlanFileError(
      `Ce plan utilise la version ${data.version} du format, qui n'est pas prise en charge.`,
    );
  }
  const pages = data.version === PLAN_FILE_VERSION ? data.pages : null;
  if (data.version === PLAN_FILE_VERSION ? !Array.isArray(pages) : !Array.isArray(data.elements)) {
    throw new PlanFileError('Ce plan est endommagé : la liste des éléments est absente.');
  }

  const project = parseProject(pages ? data : { ...data, version: DOCUMENT_VERSION }, parseDocument);
  const read = pages ? elementCount(pages) : data.elements.length;
  const kept = project.pages.reduce((n, p) => n + p.doc.elements.length, 0);
  return { project, doc: project.pages[0].doc, skipped: Math.max(0, read - kept) };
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
