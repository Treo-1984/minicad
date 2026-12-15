import { describe, expect, it } from 'vitest';
import '../../domains/architecture/index.js'; // enregistre les types d'architecture
import { addDoor, addWall } from '../../domains/architecture/elements.js';
import { createDocument } from '../model/document.js';
import { addPage, projectFromDocument, setProjectInfo } from '../model/project.js';
import { displayName, parsePlan, PlanFileError, serializePlan, withPlanExtension } from './planFile.js';

function samplePlan() {
  let doc = addWall(createDocument(), { x: 0, y: 0 }, { x: 4000, y: 0 }, 152.4);
  return addDoor(doc, { wallId: 1, offset: 1000, width: 914.4, swing: 1, hinge: 'start' });
}

describe('serializePlan / parsePlan', () => {
  it('relit exactement le plan enregistré', () => {
    const doc = samplePlan();
    const read = parsePlan(serializePlan(doc));
    expect(read.doc).toEqual(doc);
    expect(read.skipped).toBe(0);
    expect(read.project.pages).toHaveLength(1);
  });

  it('écrit un JSON identifié par son format', () => {
    expect(JSON.parse(serializePlan(samplePlan())).format).toBe('minicad-plan');
  });

  it('compte les éléments invalides ignorés', () => {
    const data = JSON.parse(serializePlan(samplePlan()));
    data.pages[0].doc.elements.push({ id: 9, type: 'inconnu' });
    const { doc, skipped } = parsePlan(JSON.stringify(data));
    expect(doc.elements).toHaveLength(2);
    expect(skipped).toBe(1);
  });

  it.each([
    ['du texte illisible', '{oups'],
    ['un autre JSON', '{"name": "package"}'],
    ['une version inconnue', '{"format": "minicad-plan", "version": 99, "elements": []}'],
    ['une liste absente', '{"format": "minicad-plan", "version": 1}'],
    ['des pages absentes', '{"format": "minicad-plan", "version": 2}'],
  ])('refuse %s avec un message clair', (_, text) => {
    expect(() => parsePlan(text)).toThrow(PlanFileError);
  });
});

describe('projet à plusieurs pages', () => {
  function twoPages() {
    let project = setProjectInfo(projectFromDocument(samplePlan(), 'Démolition'), { project: 'Bureau 204' });
    ({ project } = addPage(project, { name: 'Construction' }));
    return project;
  }

  it('relit les pages, leur nom, leur plan et le cartouche commun', () => {
    const project = twoPages();
    const read = parsePlan(serializePlan(project));
    expect(read.project).toEqual(project);
    expect(read.project.pages.map((p) => p.name)).toEqual(['Démolition', 'Construction']);
    expect(read.project.pages[1].doc.info.project).toBe('Bureau 204');
  });

  it('écrit le cartouche une seule fois', () => {
    const data = JSON.parse(serializePlan(twoPages()));
    expect(data.version).toBe(2);
    expect(data.info.project).toBe('Bureau 204');
    expect(data.pages[0].doc.info).toBeUndefined();
  });

  it('ouvre un ancien plan (version 1) comme un projet d’une page', () => {
    const doc = samplePlan();
    const old = JSON.stringify({ format: 'minicad-plan', version: 1, nextId: doc.nextId, info: doc.info, elements: doc.elements });
    const { project, skipped } = parsePlan(old);
    expect(skipped).toBe(0);
    expect(project.pages).toHaveLength(1);
    expect(project.pages[0].doc.elements).toEqual(doc.elements);
  });
});

describe('noms de fichier', () => {
  it('ajoute l’extension seulement si elle manque', () => {
    expect(withPlanExtension('Cuisine')).toBe('Cuisine.minicad');
    expect(withPlanExtension('Cuisine.MINICAD')).toBe('Cuisine.MINICAD');
    expect(withPlanExtension('  ')).toBe('Sans titre.minicad');
  });

  it('affiche le nom sans extension', () => {
    expect(displayName('Cuisine.minicad')).toBe('Cuisine');
    expect(displayName(null)).toBe('Sans titre');
  });
});
