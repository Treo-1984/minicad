/**
 * Éléments d'architecture : lignes, murs, portes et fenêtres.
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
 */

import { projectOnSegment, samePoint } from '../../core/geometry/segment.js';
import { addElement, getElement } from '../../core/model/document.js';
import { isFiniteNumber, isId, isPoint, isPositive } from '../../core/model/validate.js';
import { NON_SCALING, svgElement, svgLine, svgPoints } from '../../core/view/svg.js';
import { doorGeometry, openingDistance, windowGeometry } from './opening.js';

export const ArchType = Object.freeze({
  LINE: 'line',
  WALL: 'wall',
  DOOR: 'door',
  WINDOW: 'window',
});

// --- Création --------------------------------------------------------------

/** Ajoute une ligne. Un segment de longueur nulle est ignoré. */
export function addLine(doc, a, b) {
  if (samePoint(a, b)) return doc;
  return addElement(doc, { type: ArchType.LINE, a: { ...a }, b: { ...b } });
}

/** Ajoute un mur. Un segment de longueur nulle est ignoré. */
export function addWall(doc, a, b, thickness) {
  if (samePoint(a, b) || !(thickness > 0)) return doc;
  return addElement(doc, { type: ArchType.WALL, a: { ...a }, b: { ...b }, thickness });
}

const isWall = (element) => element?.type === ArchType.WALL;

/** Ajoute une porte dans un mur existant. */
export function addDoor(doc, { wallId, offset, width, swing, hinge }) {
  if (!isWall(getElement(doc, wallId))) return doc;
  return addElement(doc, { type: ArchType.DOOR, wallId, offset, width, swing, hinge });
}

/** Ajoute une fenêtre dans un mur existant. */
export function addWindow(doc, { wallId, offset, width }) {
  if (!isWall(getElement(doc, wallId))) return doc;
  return addElement(doc, { type: ArchType.WINDOW, wallId, offset, width });
}

// --- Recherche -------------------------------------------------------------

/** Distance entre p et le bord d'un mur ou d'une ligne (0 à l'intérieur). */
function segmentDistance(element, p) {
  const d = projectOnSegment(p, element.a, element.b).distance;
  const half = element.type === ArchType.WALL ? element.thickness / 2 : 0;
  return Math.max(0, d - half);
}

/** Mur le plus proche de p, à moins de tolerance (ou null). */
export function nearestWall(doc, p, tolerance) {
  let best = null;
  let bestDistance = Infinity;
  for (const element of doc.elements) {
    if (!isWall(element)) continue;
    const d = segmentDistance(element, p);
    if (d <= tolerance && d < bestDistance) {
      best = element;
      bestDistance = d;
    }
  }
  return best;
}

// --- Dessin ----------------------------------------------------------------

function renderDoor(wall, door) {
  const g = doorGeometry(wall, door);
  const group = svgElement('g', { class: 'door' });
  group.append(
    svgElement('polygon', { class: 'opening', points: svgPoints(g.opening) }),
    svgLine('door__leaf', g.hinge, g.leafEnd),
    svgElement('path', {
      class: 'door__swing',
      d: `M${g.leafEnd.x} ${g.leafEnd.y}A${g.radius} ${g.radius} 0 0 ${g.sweep} ${g.arcEnd.x} ${g.arcEnd.y}`,
      ...NON_SCALING,
    }),
  );
  return group;
}

function renderWindow(wall, win) {
  const g = windowGeometry(wall, win);
  const group = svgElement('g', { class: 'window' });
  group.append(
    svgElement('polygon', { class: 'opening', points: svgPoints(g.opening) }),
    ...g.faces.map(([a, b]) => svgLine('window__frame', a, b)),
    ...g.glass.map(([a, b]) => svgLine('window__glass', a, b)),
    svgLine('window__frame', g.opening[0], g.opening[3]),
    svgLine('window__frame', g.opening[1], g.opening[2]),
  );
  return group;
}

// --- Définitions pour le noyau ----------------------------------------------

const segmentEnds = (e) => [e.a, e.b];

/** Une ouverture (porte, fenêtre) : dépend d'un mur, passe devant lui. */
function openingType(type, isValidOwnFields, render) {
  return {
    type,
    layer: 20, // au-dessus des murs : « perce » le mur
    hitPriority: 1,
    hostId: (e) => e.wallId,
    hostType: ArchType.WALL,
    isValid: (e) =>
      isId(e.wallId) && isFiniteNumber(e.offset) && isPositive(e.width) && isValidOwnFields(e),
    distance: (e, p, find) => {
      const wall = find(e.wallId);
      return wall ? openingDistance(wall, e, p) : Infinity;
    },
    render: (e, find) => {
      const wall = find(e.wallId);
      return wall ? render(wall, e) : null;
    },
  };
}

/** @type {import('../../core/model/elementTypes.js').ElementType[]} */
export const architectureElementTypes = [
  {
    type: ArchType.WALL,
    layer: 10,
    isValid: (e) => isPoint(e.a) && isPoint(e.b) && isPositive(e.thickness),
    snapPoints: segmentEnds,
    distance: segmentDistance,
    render: (e) => svgLine('wall', e.a, e.b, { 'stroke-width': e.thickness, 'vector-effect': 'none' }),
  },
  openingType(
    ArchType.DOOR,
    (e) => (e.swing === 1 || e.swing === -1) && (e.hinge === 'start' || e.hinge === 'end'),
    renderDoor,
  ),
  openingType(ArchType.WINDOW, () => true, renderWindow),
  {
    type: ArchType.LINE,
    layer: 30, // traits fins par-dessus tout le reste
    isValid: (e) => isPoint(e.a) && isPoint(e.b),
    snapPoints: segmentEnds,
    distance: segmentDistance,
    render: (e) => svgLine('plan-line', e.a, e.b),
  },
];
