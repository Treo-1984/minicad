import { describe, expect, it } from 'vitest';
import '../../domains/index.js'; // enregistre les types de tous les domaines
import { addWall } from '../../domains/architecture/elements.js';
import { createDocument } from './document.js';
import {
  addPage,
  createProject,
  duplicatePage,
  movePage,
  neighbourPageId,
  pageDoc,
  parseProject,
  removePage,
  renamePage,
  setPageDoc,
  setProjectInfo,
} from './project.js';
import { loadProject, parseDocument, saveProject, STORAGE_KEY } from './storage.js';

const withWall = (doc) => addWall(doc, { x: 0, y: 0 }, { x: 4000, y: 0 }, 150);

describe('pages', () => {
  it('ajoute des pages nommées Page 2, Page 3…, après la page voulue', () => {
    let project = createProject();
    let id2;
    ({ project, pageId: id2 } = addPage(project));
    ({ project } = addPage(project, { afterId: 1, name: '  Démolition ' }));
    expect(project.pages.map((p) => p.name)).toEqual(['Page 1', 'Démolition', 'Page 2']);
    expect(project.pages[2].id).toBe(id2);
  });

  it('chaque page a son propre plan', () => {
    let project = createProject();
    ({ project } = addPage(project));
    project = setPageDoc(project, 1, withWall(pageDoc(project, 1)));
    expect(pageDoc(project, 1).elements).toHaveLength(1);
    expect(pageDoc(project, 2).elements).toHaveLength(0);
    expect(setPageDoc(project, 1, pageDoc(project, 1))).toBe(project);
  });

  it('duplique une page avec son dessin, juste après elle', () => {
    let project = setPageDoc(createProject(), 1, withWall(createDocument()));
    ({ project } = addPage(project, { name: 'Autre' }));
    const { project: next, pageId } = duplicatePage(project, 1);
    expect(next.pages.map((p) => p.name)).toEqual(['Page 1', 'Page 1 (copie)', 'Autre']);
    expect(pageDoc(next, pageId).elements).toEqual(pageDoc(next, 1).elements);
  });

  it('renomme, déplace et supprime, sans jamais retirer la dernière page', () => {
    let project = createProject();
    ({ project } = addPage(project));
    project = renamePage(project, 2, 'Construction');
    expect(renamePage(project, 2, '   ')).toBe(project);
    project = movePage(project, 2, -1);
    expect(project.pages.map((p) => p.name)).toEqual(['Construction', 'Page 1']);
    expect(movePage(project, 2, -1)).toBe(project);
    expect(neighbourPageId(project, 1)).toBe(2);
    project = removePage(project, 2);
    expect(project.pages).toHaveLength(1);
    expect(removePage(project, 1)).toBe(project);
  });

  it('le cartouche est commun à toutes les pages, même aux nouvelles', () => {
    let project = createProject();
    ({ project } = addPage(project));
    project = setProjectInfo(project, { project: 'Bureau 204' });
    ({ project } = addPage(project));
    expect(project.pages.map((p) => p.doc.info.project)).toEqual(['Bureau 204', 'Bureau 204', 'Bureau 204']);
  });
});

describe('sauvegarde dans le navigateur', () => {
  const memory = () => {
    const data = new Map();
    return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  };

  it('garde toutes les pages', () => {
    const storage = memory();
    let project = setPageDoc(createProject(), 1, withWall(createDocument()));
    ({ project } = addPage(project, { name: 'Construction' }));
    saveProject(storage, project);
    expect(loadProject(storage)).toEqual(project);
  });

  it('reprend une ancienne copie de travail à une seule page', () => {
    const storage = memory();
    storage.setItem(STORAGE_KEY, JSON.stringify(withWall(createDocument())));
    const project = loadProject(storage);
    expect(project.pages).toHaveLength(1);
    expect(project.pages[0].doc.elements).toHaveLength(1);
  });

  it('répare des pages abîmées (ids en double, nom vide)', () => {
    const project = parseProject(
      { pages: [{ id: 3, name: '', doc: { elements: [] } }, { id: 3, name: 'B', doc: {} }, null] },
      parseDocument,
    );
    expect(project.pages.map((p) => p.name)).toEqual(['Page 1', 'B']);
    expect(new Set(project.pages.map((p) => p.id)).size).toBe(2);
    expect(project.nextPageId).toBeGreaterThan(3);
  });
});
