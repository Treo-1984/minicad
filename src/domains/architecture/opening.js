/**
 * Géométrie des ouvertures (portes et fenêtres). Une ouverture n'a pas de
 * coordonnées propres : elle est définie par sa position le long d'un mur.
 * Si on déplace le mur, l'ouverture suit.
 */

import { snapValue } from '../../core/geometry/grid.js';
import { distance, projectOnSegment, sideOfSegment } from '../../core/geometry/segment.js';

/**
 * Calcule la position d'une ouverture de largeur width dans wall, à
 * l'endroit le plus proche de point. Le côté (swing) est celui du mur où se
 * trouve point : c'est le sens d'ouverture d'une porte.
 *
 * @param {import('./document.js').Wall} wall
 * @param {{ x: number, y: number }} point position du curseur (mm)
 * @param {number} width largeur de l'ouverture (mm)
 * @param {number} [step] pas d'accrochage le long du mur (mm)
 * @returns {{ offset: number, swing: 1 | -1 } | null} null si le mur est trop court
 */
export function placeOpening(wall, point, width, step = 0) {
  const length = distance(wall.a, wall.b);
  if (length < width) return null;

  let offset = projectOnSegment(point, wall.a, wall.b).t * length;
  if (step > 0) offset = snapValue(offset, step);
  offset = Math.min(length - width / 2, Math.max(width / 2, offset));

  return { offset, swing: sideOfSegment(point, wall.a, wall.b) };
}

/** Repère local d'une ouverture : fonction along(distance, côté) en mm. */
function frame(wall, opening) {
  const length = distance(wall.a, wall.b);
  const u = { x: (wall.b.x - wall.a.x) / length, y: (wall.b.y - wall.a.y) / length };
  const swing = opening.swing ?? 1;
  const n = { x: -u.y * swing, y: u.x * swing };
  const along = (d, side) => ({
    x: wall.a.x + u.x * d + n.x * side,
    y: wall.a.y + u.y * d + n.y * side,
  });
  return {
    n,
    along,
    half: wall.thickness / 2,
    startD: opening.offset - opening.width / 2,
    endD: opening.offset + opening.width / 2,
  };
}

/**
 * Distance entre p et le rectangle d'une ouverture (0 à l'intérieur), pour
 * la sélection.
 */
export function openingDistance(wall, opening, p) {
  const f = frame(wall, opening);
  const s = f.along(f.startD, 0);
  const e = f.along(f.endD, 0);
  return Math.max(0, projectOnSegment(p, s, e).distance - f.half);
}

/** Rectangle qui « perce » le mur et axe de l'ouverture. */
function cut({ along, half, startD, endD }) {
  // 1 mm de plus de chaque côté : couvre l'anticrénelage du bord du mur.
  const side = half + 1;
  return {
    /** Axe de l'ouverture, d'un jambage à l'autre (centre du mur). */
    jambs: [along(startD, 0), along(endD, 0)],
    opening: [along(startD, -side), along(endD, -side), along(endD, side), along(startD, side)],
  };
}

/**
 * Points nécessaires pour dessiner une porte (en mm) : feuille et arc
 * d'ouverture.
 */
export function doorGeometry(wall, door) {
  const f = frame(wall, door);
  const [hingeD, freeD] = door.hinge === 'start' ? [f.startD, f.endD] : [f.endD, f.startD];

  const hinge = f.along(hingeD, f.half);
  const leafEnd = { x: hinge.x + f.n.x * door.width, y: hinge.y + f.n.y * door.width };
  const arcEnd = f.along(freeD, f.half);

  // Sens de l'arc pour SVG (axe Y vers le bas) : 1 si l'on tourne de la
  // feuille vers le jambage dans le sens des angles positifs.
  const cross =
    (leafEnd.x - hinge.x) * (arcEnd.y - hinge.y) - (leafEnd.y - hinge.y) * (arcEnd.x - hinge.x);

  return {
    ...cut(f),
    hinge,
    leafEnd,
    arcEnd,
    radius: door.width,
    sweep: cross > 0 ? 1 : 0,
  };
}

/**
 * Points nécessaires pour dessiner une fenêtre (en mm) : le cadre (les deux
 * faces du mur) et la vitre (deux traits rapprochés au centre).
 */
export function windowGeometry(wall, win) {
  const f = frame(wall, win);
  const glass = Math.min(f.half / 3, 25); // demi-écart entre les traits de vitre
  const segment = (side) => [f.along(f.startD, side), f.along(f.endD, side)];
  return {
    ...cut(f),
    faces: [segment(-f.half), segment(f.half)],
    glass: [segment(-glass), segment(glass)],
  };
}
