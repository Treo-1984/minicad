/**
 * Recherche de l'élément sous le curseur, tous domaines confondus. Les
 * tolérances sont en mm : le code appelant convertit les pixels en mm selon
 * le zoom.
 */

import { elementFinder } from './document.js';
import { getElementType } from './elementTypes.js';

/**
 * Élément le plus proche de p, à moins de tolerance. À distance égale ou
 * non, un élément de priorité plus haute l'emporte (une porte sur son mur).
 * @returns {number | null} id de l'élément
 */
export function hitTest(doc, p, tolerance) {
  const find = elementFinder(doc.elements);
  let best = null;
  let bestPriority = -Infinity;
  let bestDistance = Infinity;

  for (const element of doc.elements) {
    const type = getElementType(element.type);
    if (!type) continue;
    const d = type.distance(element, p, find);
    if (!(d <= tolerance)) continue;
    const better =
      type.hitPriority > bestPriority || (type.hitPriority === bestPriority && d < bestDistance);
    if (better) {
      best = element.id;
      bestPriority = type.hitPriority;
      bestDistance = d;
    }
  }
  return best;
}
