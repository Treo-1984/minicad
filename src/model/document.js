/**
 * Modèle du plan : une liste d'éléments (lignes, murs, portes).
 *
 * Le document est immuable : chaque modification retourne un nouveau
 * document. C'est ce qui rend l'annulation (Ctrl+Z) triviale : il suffit de
 * garder les versions précédentes.
 *
 * Toutes les longueurs sont en millimètres.
 *
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ id: number, type: 'line', a: Point, b: Point }} Line
 * @typedef {{ id: number, type: 'wall', a: Point, b: Point, thickness: number }} Wall
 * @typedef {{
 *   id: number, type: 'door', wallId: number,
 *   offset: number,          // distance du début du mur (a) au centre de la porte
 *   width: number,           // largeur de l'ouverture
 *   swing: 1 | -1,           // côté d'ouverture (voir sideOfSegment)
 *   hinge: 'start' | 'end',  // charnière du côté de a ou de b
 * }} Door
 * @typedef {{
 *   id: number, type: 'window', wallId: number,
 *   offset: number,          // distance du début du mur (a) au centre de la fenêtre
 *   width: number,
 * }} Window
 * @typedef {Line | Wall | Door | Window} Element
 * @typedef {{ version: 1, nextId: number, elements: Element[] }} PlanDocument
 */

import { samePoint } from '../geometry/segment.js';

export const ElementType = Object.freeze({
  LINE: 'line',
  WALL: 'wall',
  DOOR: 'door',
  WINDOW: 'window',
});

/** Une porte ou une fenêtre : un élément qui vit dans un mur. */
export function isOpening(element) {
  return element.type === ElementType.DOOR || element.type === ElementType.WINDOW;
}

export const DOCUMENT_VERSION = 1;

/** @returns {PlanDocument} */
export function createDocument() {
  return { version: DOCUMENT_VERSION, nextId: 1, elements: [] };
}

function withElement(doc, element) {
  return {
    ...doc,
    nextId: doc.nextId + 1,
    elements: [...doc.elements, { ...element, id: doc.nextId }],
  };
}

export function getElement(doc, id) {
  return doc.elements.find((e) => e.id === id) ?? null;
}

/** Ajoute une ligne. Un segment de longueur nulle est ignoré. */
export function addLine(doc, a, b) {
  if (samePoint(a, b)) return doc;
  return withElement(doc, { type: ElementType.LINE, a: { ...a }, b: { ...b } });
}

/** Ajoute un mur. Un segment de longueur nulle est ignoré. */
export function addWall(doc, a, b, thickness) {
  if (samePoint(a, b) || !(thickness > 0)) return doc;
  return withElement(doc, { type: ElementType.WALL, a: { ...a }, b: { ...b }, thickness });
}

const isWall = (element) => element?.type === ElementType.WALL;

/** Ajoute une porte dans un mur existant. */
export function addDoor(doc, { wallId, offset, width, swing, hinge }) {
  if (!isWall(getElement(doc, wallId))) return doc;
  return withElement(doc, { type: ElementType.DOOR, wallId, offset, width, swing, hinge });
}

/** Ajoute une fenêtre dans un mur existant. */
export function addWindow(doc, { wallId, offset, width }) {
  if (!isWall(getElement(doc, wallId))) return doc;
  return withElement(doc, { type: ElementType.WINDOW, wallId, offset, width });
}

/** Supprime un élément ; supprimer un mur supprime aussi ses ouvertures. */
export function removeElement(doc, id) {
  const elements = doc.elements.filter((e) => e.id !== id && !(isOpening(e) && e.wallId === id));
  return elements.length === doc.elements.length ? doc : { ...doc, elements };
}

/** Extrémités des lignes et des murs, pour l'accrochage. */
export function endpoints(doc) {
  return doc.elements.flatMap((e) =>
    e.type === ElementType.LINE || e.type === ElementType.WALL ? [e.a, e.b] : [],
  );
}
