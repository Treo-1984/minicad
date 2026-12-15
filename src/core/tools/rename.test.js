import { describe, expect, it } from 'vitest';
import { addElement, createDocument } from '../model/document.js';
import { renameElement, renameEdit } from './rename.js';

function twoThermostats() {
  let doc = createDocument();
  doc = addElement(doc, { type: 'thermostat', at: { x: 0, y: 0 }, tag: 'TH-1' });
  doc = addElement(doc, { type: 'thermostat', at: { x: 10, y: 0 }, tag: 'TH-2' });
  return doc;
}

describe('renameElement', () => {
  it('donne le nouveau numéro, même s’il est déjà pris (doublon permis)', () => {
    const doc = twoThermostats();
    const [a, b] = doc.elements;
    const next = renameElement(doc, b.id, { field: 'tag', value: ' TH-1 ' });
    expect(next.elements.map((e) => e.tag)).toEqual(['TH-1', 'TH-1']);
    expect(next.elements[0].id).toBe(a.id);
  });

  it('ignore un nom vide, trop long ou identique', () => {
    const doc = twoThermostats();
    const id = doc.elements[0].id;
    expect(renameElement(doc, id, { field: 'tag', value: '  ' })).toBe(doc);
    expect(renameElement(doc, id, { field: 'tag', value: 'X'.repeat(33) })).toBe(doc);
    expect(renameElement(doc, id, { field: 'tag', value: 'TH-1' })).toBe(doc);
  });
});

describe('renameEdit', () => {
  it('demande le nom et applique la réponse ; Annuler ne change rien', () => {
    const doc = twoThermostats();
    const element = doc.elements[0];
    let committed = null;
    const ctx = (answer) => ({ doc, ask: () => answer, commit: (d) => (committed = d) });
    renameEdit('tag', 'Numéro')(ctx(null), element);
    expect(committed).toBe(null);
    renameEdit('tag', 'Numéro')(ctx('TH-7'), element);
    expect(committed.elements[0].tag).toBe('TH-7');
  });
});
