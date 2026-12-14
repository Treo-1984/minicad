/**
 * Recherche de l'élément sous le curseur. Les tolérances sont en mm : le
 * code appelant convertit les pixels en mm selon le zoom.
 */

import { distance, projectOnSegment } from '../geometry/segment.js';
import { ElementType, getElement, isOpening } from './document.js';

/** Distance entre p et le bord d'un mur ou d'une ligne (0 à l'intérieur). */
function distanceToSegmentElement(element, p) {
  const d = projectOnSegment(p, element.a, element.b).distance;
  const half = element.type === ElementType.WALL ? element.thickness / 2 : 0;
  return Math.max(0, d - half);
}

/** Distance entre p et le rectangle d'une ouverture (0 à l'intérieur). */
function distanceToOpening(wall, opening, p) {
  const length = distance(wall.a, wall.b);
  const ux = (wall.b.x - wall.a.x) / length;
  const uy = (wall.b.y - wall.a.y) / length;
  const s = opening.offset - opening.width / 2;
  const e = opening.offset + opening.width / 2;
  const start = { x: wall.a.x + ux * s, y: wall.a.y + uy * s };
  const end = { x: wall.a.x + ux * e, y: wall.a.y + uy * e };
  return Math.max(0, projectOnSegment(p, start, end).distance - wall.thickness / 2);
}

/**
 * Élément le plus proche de p, à moins de tolerance. Les portes et fenêtres
 * ont la priorité sur le mur qui les contient.
 * @returns {number | null} id de l'élément
 */
export function hitTest(doc, p, tolerance) {
  let bestOpening = null;
  let bestOpeningDistance = Infinity;
  let best = null;
  let bestDistance = Infinity;

  for (const element of doc.elements) {
    if (isOpening(element)) {
      const wall = getElement(doc, element.wallId);
      if (!wall) continue;
      const d = distanceToOpening(wall, element, p);
      if (d <= tolerance && d < bestOpeningDistance) {
        bestOpening = element.id;
        bestOpeningDistance = d;
      }
    } else {
      const d = distanceToSegmentElement(element, p);
      if (d <= tolerance && d < bestDistance) {
        best = element.id;
        bestDistance = d;
      }
    }
  }
  return bestOpening ?? best;
}

/** Mur le plus proche de p, à moins de tolerance (ou null). */
export function nearestWall(doc, p, tolerance) {
  let best = null;
  let bestDistance = Infinity;
  for (const element of doc.elements) {
    if (element.type !== ElementType.WALL) continue;
    const d = distanceToSegmentElement(element, p);
    if (d <= tolerance && d < bestDistance) {
      best = element;
      bestDistance = d;
    }
  }
  return best;
}
