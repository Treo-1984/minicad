/**
 * Éléments d'architecture : lignes, murs, portes et fenêtres.
 *
 * Toutes les longueurs sont en millimètres.
 *
 * @typedef {{ x: number, y: number }} Point
 * @typedef {import('../../core/model/status.js').Status} Status
 * @typedef {{ id: number, type: 'line', a: Point, b: Point, status?: Status }} Line
 * @typedef {{ id: number, type: 'wall', a: Point, b: Point, thickness: number, status?: Status }} Wall
 * @typedef {{
 *   id: number, type: 'door', wallId: number,
 *   offset: number,          // distance du début du mur (a) au centre de la porte
 *   width: number,           // largeur de l'ouverture
 *   swing: 1 | -1,           // côté d'ouverture (voir sideOfSegment)
 *   hinge: 'start' | 'end',  // charnière du côté de a ou de b
 *   status?: Status,
 * }} Door
 * @typedef {{
 *   id: number, type: 'window', wallId: number,
 *   offset: number,          // distance du début du mur (a) au centre de la fenêtre
 *   width: number,
 *   status?: Status,
 * }} Window
 *
 * Le statut (nouveau, existant, démantelé) est absent des plans enregistrés
 * avant son ajout : l'élément est alors nouveau.
 */

import { distance, projectOnSegment, samePoint } from '../../core/geometry/segment.js';
import { addElement, getElement } from '../../core/model/document.js';
import { DEFAULT_STATUS, isOptionalStatus, statusClass } from '../../core/model/status.js';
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
export function addLine(doc, a, b, status = DEFAULT_STATUS) {
  if (samePoint(a, b)) return doc;
  return addElement(doc, { type: ArchType.LINE, a: { ...a }, b: { ...b }, status });
}

/** Ajoute un mur. Un segment de longueur nulle est ignoré. */
export function addWall(doc, a, b, thickness, status = DEFAULT_STATUS) {
  if (samePoint(a, b) || !(thickness > 0)) return doc;
  return addElement(doc, { type: ArchType.WALL, a: { ...a }, b: { ...b }, thickness, status });
}

const isWall = (element) => element?.type === ArchType.WALL;

/** Ajoute une porte dans un mur existant. */
export function addDoor(doc, { wallId, offset, width, swing, hinge, status = DEFAULT_STATUS }) {
  if (!isWall(getElement(doc, wallId))) return doc;
  return addElement(doc, { type: ArchType.DOOR, wallId, offset, width, swing, hinge, status });
}

/** Ajoute une fenêtre dans un mur existant. */
export function addWindow(doc, { wallId, offset, width, status = DEFAULT_STATUS }) {
  if (!isWall(getElement(doc, wallId))) return doc;
  return addElement(doc, { type: ArchType.WINDOW, wallId, offset, width, status });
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
  const group = svgElement('g', { class: `door ${statusClass(door)}` });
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
  const group = svgElement('g', { class: `window ${statusClass(win)}` });
  group.append(
    svgElement('polygon', { class: 'opening', points: svgPoints(g.opening) }),
    ...g.faces.map(([a, b]) => svgLine('window__frame', a, b)),
    ...g.glass.map(([a, b]) => svgLine('window__glass', a, b)),
    svgLine('window__frame', g.opening[0], g.opening[3]),
    svgLine('window__frame', g.opening[1], g.opening[2]),
  );
  return group;
}

/**
 * Mur : un trait de l'épaisseur du mur. Démantelé, seul son contour est
 * dessiné, en tirets.
 */
function renderWall(e) {
  const cls = `wall ${statusClass(e)}`;
  if (e.status !== 'demolished') {
    return svgLine(cls, e.a, e.b, { 'stroke-width': e.thickness, 'vector-effect': 'none' });
  }
  const length = distance(e.a, e.b);
  const h = e.thickness / 2;
  const n = { x: (-(e.b.y - e.a.y) / length) * h, y: ((e.b.x - e.a.x) / length) * h };
  const corners = [
    { x: e.a.x + n.x, y: e.a.y + n.y },
    { x: e.b.x + n.x, y: e.b.y + n.y },
    { x: e.b.x - n.x, y: e.b.y - n.y },
    { x: e.a.x - n.x, y: e.a.y - n.y },
  ];
  return svgElement('polygon', { class: cls, points: svgPoints(corners), ...NON_SCALING });
}

/**
 * Déplace une ouverture seule : elle glisse le long de son mur, de la
 * composante du déplacement parallèle au mur.
 */
function slideOpening(e, d, find) {
  const wall = find(e.wallId);
  if (!wall) return e;
  const length = distance(wall.a, wall.b);
  if (length < e.width) return e;
  const along = (d.x * (wall.b.x - wall.a.x) + d.y * (wall.b.y - wall.a.y)) / length;
  const offset = Math.min(length - e.width / 2, Math.max(e.width / 2, e.offset + along));
  return offset === e.offset ? e : { ...e, offset };
}

// --- Définitions pour le noyau ----------------------------------------------

const segmentEnds = (e) => [e.a, e.b];

/** Une ouverture (porte, fenêtre) : dépend d'un mur, passe devant lui. */
function openingType(type, isValidOwnFields, render) {
  return {
    type,
    layer: 20, // au-dessus des murs : « perce » le mur
    hitPriority: 1,
    hostField: 'wallId',
    hostType: ArchType.WALL,
    statusable: true,
    translate: slideOpening,
    isValid: (e) =>
      isId(e.wallId) &&
      isFiniteNumber(e.offset) &&
      isPositive(e.width) &&
      isOptionalStatus(e.status) &&
      isValidOwnFields(e),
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
    statusable: true,
    isValid: (e) =>
      isPoint(e.a) && isPoint(e.b) && isPositive(e.thickness) && isOptionalStatus(e.status),
    snapPoints: segmentEnds,
    distance: segmentDistance,
    render: renderWall,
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
    statusable: true,
    isValid: (e) => isPoint(e.a) && isPoint(e.b) && isOptionalStatus(e.status),
    snapPoints: segmentEnds,
    distance: segmentDistance,
    render: (e) => svgLine(`plan-line ${statusClass(e)}`, e.a, e.b),
  },
];
