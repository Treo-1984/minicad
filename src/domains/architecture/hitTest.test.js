import { describe, expect, it } from 'vitest';
import { createDocument } from '../../core/model/document.js';
import { hitTest } from '../../core/model/hitTest.js';
import { addDoor, addLine, addWall, nearestWall } from './elements.js';
import './index.js'; // enregistre les types d'architecture

let doc = addWall(createDocument(), { x: 0, y: 0 }, { x: 5000, y: 0 }, 200); // id 1
doc = addLine(doc, { x: 0, y: 2000 }, { x: 5000, y: 2000 }); // id 2
doc = addDoor(doc, { wallId: 1, offset: 1000, width: 900, swing: 1, hinge: 'start' }); // id 3

describe('hitTest', () => {
  it('trouve un mur en tenant compte de son épaisseur', () => {
    expect(hitTest(doc, { x: 3000, y: 140 }, 50)).toBe(1); // bord du mur à 100
  });

  it('donne la priorité à la porte sur son mur', () => {
    expect(hitTest(doc, { x: 1000, y: 0 }, 50)).toBe(3);
  });

  it('trouve une ligne', () => {
    expect(hitTest(doc, { x: 2500, y: 2030 }, 50)).toBe(2);
  });

  it('ne trouve rien loin des éléments', () => {
    expect(hitTest(doc, { x: 2500, y: 1000 }, 50)).toBeNull();
  });
});

describe('nearestWall', () => {
  it('ignore les lignes', () => {
    expect(nearestWall(doc, { x: 2500, y: 2000 }, 50)).toBeNull();
    expect(nearestWall(doc, { x: 2500, y: 120 }, 50).id).toBe(1);
  });
});
