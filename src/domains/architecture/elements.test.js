import { describe, expect, it } from 'vitest';
import { createDocument, removeElement, snapPoints } from '../../core/model/document.js';
import { addDoor, addLine, addWall, addWindow } from './elements.js';
import './index.js'; // enregistre les types d'architecture

const p = (x, y) => ({ x, y });

describe('éléments d’architecture', () => {
  it('ajoute des éléments avec des id croissants sans modifier l’original', () => {
    const empty = createDocument();
    const doc = addWall(addLine(empty, p(0, 0), p(100, 0)), p(0, 0), p(0, 3000), 152.4);
    expect(empty.elements).toHaveLength(0);
    expect(doc.elements.map((e) => [e.id, e.type])).toEqual([
      [1, 'line'],
      [2, 'wall'],
    ]);
    expect(doc.nextId).toBe(3);
  });

  it('ignore les segments de longueur nulle', () => {
    const doc = createDocument();
    expect(addLine(doc, p(5, 5), p(5, 5))).toBe(doc);
    expect(addWall(doc, p(5, 5), p(5, 5), 100)).toBe(doc);
  });

  it('refuse une ouverture hors d’un mur', () => {
    const doc = addLine(createDocument(), p(0, 0), p(3000, 0));
    expect(addDoor(doc, { wallId: 1, offset: 500, width: 900, swing: 1, hinge: 'start' })).toBe(doc);
    expect(addWindow(doc, { wallId: 99, offset: 500, width: 900 })).toBe(doc);
  });

  it('supprimer un mur supprime ses portes et fenêtres', () => {
    let doc = addWall(createDocument(), p(0, 0), p(5000, 0), 152.4); // id 1
    doc = addWall(doc, p(0, 0), p(0, 5000), 152.4); // id 2
    doc = addDoor(doc, { wallId: 1, offset: 1000, width: 900, swing: 1, hinge: 'start' });
    doc = addWindow(doc, { wallId: 1, offset: 3000, width: 900 });
    doc = addWindow(doc, { wallId: 2, offset: 3000, width: 900 });
    const after = removeElement(doc, 1);
    expect(after.elements.map((e) => e.id)).toEqual([2, 5]);
  });

  it('donne les extrémités des lignes et des murs comme points d’accrochage', () => {
    let doc = addLine(createDocument(), p(0, 0), p(10, 20));
    doc = addWall(doc, p(0, 100), p(500, 100), 100);
    doc = addWindow(doc, { wallId: 2, offset: 250, width: 200 });
    expect(snapPoints(doc)).toEqual([p(0, 0), p(10, 20), p(0, 100), p(500, 100)]);
  });
});
