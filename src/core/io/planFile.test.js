import { describe, expect, it } from 'vitest';
import '../../domains/architecture/index.js'; // enregistre les types d'architecture
import { addDoor, addWall } from '../../domains/architecture/elements.js';
import { createDocument } from '../model/document.js';
import { displayName, parsePlan, PlanFileError, serializePlan, withPlanExtension } from './planFile.js';

function samplePlan() {
  let doc = addWall(createDocument(), { x: 0, y: 0 }, { x: 4000, y: 0 }, 152.4);
  return addDoor(doc, { wallId: 1, offset: 1000, width: 914.4, swing: 1, hinge: 'start' });
}

describe('serializePlan / parsePlan', () => {
  it('relit exactement le plan enregistré', () => {
    const doc = samplePlan();
    expect(parsePlan(serializePlan(doc))).toEqual({ doc, skipped: 0 });
  });

  it('écrit un JSON identifié par son format', () => {
    expect(JSON.parse(serializePlan(samplePlan())).format).toBe('minicad-plan');
  });

  it('compte les éléments invalides ignorés', () => {
    const data = JSON.parse(serializePlan(samplePlan()));
    data.elements.push({ id: 9, type: 'inconnu' });
    const { doc, skipped } = parsePlan(JSON.stringify(data));
    expect(doc.elements).toHaveLength(2);
    expect(skipped).toBe(1);
  });

  it.each([
    ['du texte illisible', '{oups'],
    ['un autre JSON', '{"name": "package"}'],
    ['une version inconnue', '{"format": "minicad-plan", "version": 99, "elements": []}'],
    ['une liste absente', '{"format": "minicad-plan", "version": 1}'],
  ])('refuse %s avec un message clair', (_, text) => {
    expect(() => parsePlan(text)).toThrow(PlanFileError);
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
