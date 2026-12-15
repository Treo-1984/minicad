/**
 * Projet : plusieurs pages (comme les feuilles d'un classeur Excel), par
 * exemple « Démolition » et « Construction ».
 *
 * Chaque page porte un plan ordinaire (PlanDocument) : tout le reste de
 * l'application (outils, sélection, dessin) travaille sur la page affichée
 * sans savoir qu'il y en a d'autres. Le cartouche (projet, adresse) est
 * commun : il est recopié dans chaque page.
 *
 * Le projet est immuable, comme le plan : l'historique d'annulation garde
 * des projets entiers, donc ajouter, renommer ou supprimer une page
 * s'annule aussi.
 *
 * @typedef {import('./document.js').PlanDocument} PlanDocument
 * @typedef {import('./document.js').PlanInfo} PlanInfo
 * @typedef {{ id: number, name: string, doc: PlanDocument }} Page
 * @typedef {{ nextPageId: number, pages: Page[] }} Project
 */

import { createDocument, DOCUMENT_VERSION, setInfo } from './document.js';
import { isId } from './validate.js';

export const PAGE_NAME_MAX = 40;
export const PAGES_MAX = 50;

/** Nom de page nettoyé (une ligne, longueur maximale) ; '' si vide. */
export const cleanPageName = (name) =>
  typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, PAGE_NAME_MAX) : '';

/** Premier nom libre « Page N ». */
export function nextPageName(project) {
  const names = new Set(project.pages.map((p) => p.name));
  let n = project.pages.length + 1;
  while (names.has(`Page ${n}`)) n += 1;
  return `Page ${n}`;
}

/** Projet d'une page qui contient ce plan (ancien plan à une seule page). */
export function projectFromDocument(doc = createDocument(), name = 'Page 1') {
  return { nextPageId: 2, pages: [{ id: 1, name: cleanPageName(name) || 'Page 1', doc }] };
}

export const createProject = () => projectFromDocument();

export const getPage = (project, pageId) => project.pages.find((p) => p.id === pageId) ?? null;

/** Plan d'une page (celui de la première page si l'id n'existe pas). */
export const pageDoc = (project, pageId) => (getPage(project, pageId) ?? project.pages[0]).doc;

/** Renseignements du cartouche, communs à toutes les pages. */
export const projectInfo = (project) => project.pages[0].doc.info;

function mapPage(project, pageId, change) {
  const index = project.pages.findIndex((p) => p.id === pageId);
  if (index < 0) return project;
  const page = project.pages[index];
  const next = change(page);
  if (next === page) return project;
  const pages = [...project.pages];
  pages[index] = next;
  return { ...project, pages };
}

/** Remplace le plan d'une page ; même projet si le plan n'a pas changé. */
export const setPageDoc = (project, pageId, doc) =>
  mapPage(project, pageId, (page) => (page.doc === doc ? page : { ...page, doc }));

/** Change le cartouche de toutes les pages. */
export function setProjectInfo(project, fields) {
  let next = project;
  for (const page of project.pages) {
    next = setPageDoc(next, page.id, setInfo(page.doc, fields));
  }
  return next;
}

/**
 * Ajoute une page après `afterId` (à la fin par défaut) : vide, ou copie du
 * plan `doc` (dupliquer). @returns {{ project: Project, pageId: number | null }}
 */
export function addPage(project, { name, afterId, doc } = {}) {
  if (project.pages.length >= PAGES_MAX) return { project, pageId: null };
  const id = project.nextPageId;
  const base = doc ?? createDocument();
  const page = {
    id,
    name: cleanPageName(name) || nextPageName(project),
    doc: setInfo(base, projectInfo(project)),
  };
  const at = project.pages.findIndex((p) => p.id === afterId);
  const pages = [...project.pages];
  pages.splice(at < 0 ? pages.length : at + 1, 0, page);
  return { project: { ...project, nextPageId: id + 1, pages }, pageId: id };
}

/** Copie d'une page, placée juste après elle. */
export function duplicatePage(project, pageId) {
  const page = getPage(project, pageId);
  if (!page) return { project, pageId: null };
  const name = `${page.name} (copie)`.slice(0, PAGE_NAME_MAX);
  return addPage(project, { name, afterId: pageId, doc: page.doc });
}

export function renamePage(project, pageId, name) {
  const clean = cleanPageName(name);
  if (!clean) return project;
  return mapPage(project, pageId, (page) => (page.name === clean ? page : { ...page, name: clean }));
}

/** Supprime une page ; la dernière page restante ne peut pas l'être. */
export function removePage(project, pageId) {
  if (project.pages.length <= 1 || !getPage(project, pageId)) return project;
  return { ...project, pages: project.pages.filter((p) => p.id !== pageId) };
}

/** Déplace une page d'un cran (-1 : vers la gauche, 1 : vers la droite). */
export function movePage(project, pageId, step) {
  const from = project.pages.findIndex((p) => p.id === pageId);
  const to = from + step;
  if (from < 0 || to < 0 || to >= project.pages.length) return project;
  const pages = [...project.pages];
  [pages[from], pages[to]] = [pages[to], pages[from]];
  return { ...project, pages };
}

/**
 * Page voisine à afficher quand `pageId` disparaît : celle de droite, ou
 * celle de gauche si c'était la dernière.
 */
export function neighbourPageId(project, pageId) {
  const index = project.pages.findIndex((p) => p.id === pageId);
  const next = project.pages[index + 1] ?? project.pages[index - 1];
  return next?.id ?? null;
}

/**
 * Reconstruit un projet valide à partir de données relues ; chaque plan
 * est validé par parseDoc. Accepte aussi un ancien plan à une seule page.
 * @param {unknown} data
 * @param {(data: unknown) => PlanDocument} parseDoc
 */
export function parseProject(data, parseDoc) {
  if (data === null || typeof data !== 'object' || !Array.isArray(data.pages)) {
    return projectFromDocument(parseDoc(data));
  }
  const info = data.info ?? {};
  const used = new Set();
  const pages = [];
  for (const raw of data.pages.slice(0, PAGES_MAX)) {
    if (raw === null || typeof raw !== 'object') continue;
    let id = isId(raw.id) && !used.has(raw.id) ? raw.id : 0;
    if (!id) {
      id = 1;
      while (used.has(id)) id += 1;
    }
    used.add(id);
    const doc = parseDoc({ ...raw.doc, version: DOCUMENT_VERSION, info });
    pages.push({ id, name: cleanPageName(raw.name) || `Page ${pages.length + 1}`, doc });
  }
  if (pages.length === 0) return projectFromDocument(parseDoc({ version: DOCUMENT_VERSION, elements: [], info }));
  const maxId = Math.max(...used);
  const nextPageId = Math.max(isId(data.nextPageId) ? data.nextPageId : 1, maxId + 1);
  return { nextPageId, pages };
}

/** Données à enregistrer (fichier ou navigateur) : le cartouche une seule fois. */
export function projectData(project) {
  return {
    info: projectInfo(project),
    nextPageId: project.nextPageId,
    pages: project.pages.map((p) => ({
      id: p.id,
      name: p.name,
      doc: { nextId: p.doc.nextId, elements: p.doc.elements },
    })),
  };
}
