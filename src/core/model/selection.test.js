import { describe, expect, it } from 'vitest';
import '../../domains/index.js'; // enregistre les types de tous les domaines
import { addDoor, addLine, addWall } from '../../domains/architecture/elements.js';
import { addNoteRef, addNotes } from '../../domains/annotation/model.js';
import { addDevice } from '../../domains/controle/devices.js';
import { createDocument, getElement } from './document.js';
import { parseDocument } from './storage.js';
import {
  clipCenter,
  commonStatus,
  copyElements,
  moveElements,
  parseClip,
  pasteElements,
  removeElements,
  setSize,
  setStatus,
  sizeChoices,
  commonSize,
} from './selection.js';

function plan() {
  let doc = addWall(createDocument(), { x: 0, y: 0 }, { x: 4000, y: 0 }, 150); // 1
  doc = addDoor(doc, { wallId: 1, offset: 1000, width: 900, swing: 1, hinge: 'start' }); // 2
  doc = addLine(doc, { x: 0, y: 1000 }, { x: 2000, y: 1000 }); // 3
  return doc;
}

describe('déplacer', () => {
  it('décale tous les points d’un élément', () => {
    const doc = moveElements(plan(), [3], { x: 100, y: -50 });
    expect(getElement(doc, 3)).toMatchObject({ a: { x: 100, y: 950 }, b: { x: 2100, y: 950 } });
    expect(getElement(doc, 1).a).toEqual({ x: 0, y: 0 }); // le reste ne bouge pas
  });

  it('fait suivre la porte quand son mur est déplacé', () => {
    const doc = moveElements(plan(), [1, 2], { x: 500, y: 500 });
    expect(getElement(doc, 1).a).toEqual({ x: 500, y: 500 });
    expect(getElement(doc, 2).offset).toBe(1000);
  });

  it('fait glisser une porte seule le long de son mur, sans en sortir', () => {
    let doc = moveElements(plan(), [2], { x: 300, y: 999 });
    expect(getElement(doc, 2).offset).toBe(1300);
    doc = moveElements(doc, [2], { x: 99999, y: 0 });
    expect(getElement(doc, 2).offset).toBe(4000 - 450);
  });

  it('ne change rien pour un déplacement nul', () => {
    const doc = plan();
    expect(moveElements(doc, [1], { x: 0, y: 0 })).toBe(doc);
  });
});

describe('copier-coller', () => {
  it('copie un mur avec sa porte et les colle avec de nouveaux ids', () => {
    const doc = plan();
    const clip = copyElements(doc, [1]);
    expect(clip.elements.map((e) => e.type)).toEqual(['wall', 'door']);

    const { doc: next, ids } = pasteElements(doc, clip, { x: 0, y: 3000 });
    expect(ids).toEqual([4, 5]);
    expect(getElement(next, 4).a).toEqual({ x: 0, y: 3000 });
    expect(getElement(next, 5)).toMatchObject({ wallId: 4, offset: 1000 });
    expect(parseDocument(next).elements).toHaveLength(5); // plan valide
  });

  it('ne colle pas une porte sans son mur', () => {
    const doc = plan();
    const { ids } = pasteElements(doc, copyElements(doc, [2]), { x: 0, y: 0 });
    expect(ids).toEqual([]);
  });

  it('renumérote les étiquettes des blocs de contrôle collés', () => {
    let doc = addDevice(createDocument(), { type: 'thermostat', at: { x: 0, y: 0 } });
    const { doc: next, ids } = pasteElements(doc, copyElements(doc, [1]), { x: 500, y: 0 });
    expect(getElement(next, ids[0]).tag).toBe('TH-2');
  });

  it('garde le bloc de notes d’un repère collé seul', () => {
    let doc = addNotes(createDocument(), { at: { x: 0, y: 0 }, title: 'NOTES', text: 'Un\nDeux', size: 100 });
    doc = addNoteRef(doc, { at: { x: 2000, y: 0 }, notesId: 1, number: 2, size: 100 });
    const { doc: next, ids } = pasteElements(doc, copyElements(doc, [2]), { x: 0, y: 800 });
    expect(getElement(next, ids[0])).toMatchObject({ notesId: 1, number: 2, at: { x: 2000, y: 800 } });
  });

  it('situe une copie par le centre de ses points', () => {
    expect(clipCenter(copyElements(plan(), [3]))).toEqual({ x: 1000, y: 1000 });
  });

  it('relit une copie enregistrée et écarte ce qui est invalide', () => {
    const clip = copyElements(plan(), [1, 3]);
    const text = JSON.stringify({ ...clip, elements: [...clip.elements, { id: 9, type: 'wall' }] });
    expect(parseClip(text).elements).toHaveLength(3);
    expect(parseClip('pas du JSON')).toBeNull();
  });
});

describe('supprimer et statut', () => {
  it('supprime la sélection et ce qui en dépend', () => {
    const doc = removeElements(plan(), [1]);
    expect(doc.elements.map((e) => e.id)).toEqual([3]);
  });

  it('change le statut des éléments qui en portent un', () => {
    const doc = setStatus(plan(), [1, 2, 3], 'existing');
    expect(commonStatus(doc, [1, 2, 3])).toBe('existing');
    expect(commonStatus(setStatus(doc, [3], 'demolished'), [1, 3])).toBe('');
  });

  it('traite un élément sans statut (ancien plan) comme nouveau', () => {
    const old = { version: 1, nextId: 2, elements: [{ id: 1, type: 'wall', a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, thickness: 10 }] };
    const doc = parseDocument(old);
    expect(doc.elements).toHaveLength(1);
    expect(commonStatus(doc, [1])).toBe('new');
  });
});

describe('hauteur', () => {
  it('redimensionne les blocs de notes sélectionnés, pas les autres éléments', () => {
    let doc = addNotes(createDocument(), { at: { x: 0, y: 0 }, title: 'NOTES', text: 'A\nB', size: 6 * 25.4 });
    doc = addDevice(doc, { type: 'thermostat', at: { x: 5000, y: 0 } });
    const [notes, thermostat] = doc.elements;
    const ids = [notes.id, thermostat.id];
    expect(sizeChoices(doc, ids)).toContain(6 * 25.4);
    expect(sizeChoices(doc, [thermostat.id])).toBe(null);
    expect(commonSize(doc, ids)).toBe(6 * 25.4);
    const next = setSize(doc, ids, 12 * 25.4);
    expect(getElement(next, notes.id).size).toBe(12 * 25.4);
    expect(getElement(next, thermostat.id)).toEqual(thermostat);
    expect(setSize(next, ids, 12 * 25.4)).toBe(next);
  });
});
