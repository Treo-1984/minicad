import { describe, expect, it } from 'vitest';
import { parsePlan, serializePlan } from '../io/planFile.js';
import { createDocument, INFO_MAX, setInfo } from './document.js';
import { parseDocument } from './storage.js';

describe('cartouche du plan', () => {
  it('est vide sur un nouveau plan', () => {
    expect(createDocument().info).toEqual({ project: '', address: '' });
  });

  it('se modifie champ par champ, nettoyé', () => {
    let doc = setInfo(createDocument(), { project: '  Tour A ' });
    doc = setInfo(doc, { address: '123, rue Principale, Québec' });
    expect(doc.info).toEqual({ project: 'Tour A', address: '123, rue Principale, Québec' });
    expect(setInfo(doc, { project: 'x'.repeat(500) }).info.project).toHaveLength(INFO_MAX);
  });

  it('ne crée pas d’étape d’annulation si rien ne change', () => {
    const doc = setInfo(createDocument(), { project: 'Tour A' });
    expect(setInfo(doc, { project: 'Tour A  ' })).toBe(doc);
    expect(setInfo(doc, { inconnu: 'x' })).toBe(doc);
  });

  it('est enregistré dans le fichier et relu', () => {
    const doc = setInfo(createDocument(), { project: 'Tour A', address: '123, rue Principale' });
    expect(parsePlan(serializePlan(doc)).doc.info).toEqual(doc.info);
  });

  it('reste vide pour un plan plus ancien ou endommagé', () => {
    expect(parseDocument({ version: 1, nextId: 1, elements: [] }).info).toEqual({ project: '', address: '' });
    expect(parseDocument({ version: 1, nextId: 1, info: { project: 42 }, elements: [] }).info).toEqual({
      project: '',
      address: '',
    });
  });
});
