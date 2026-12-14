/**
 * Aides pour créer des éléments SVG, partagées par tous les domaines.
 */

export const SVG_NS = 'http://www.w3.org/2000/svg';

/** Crée un élément SVG avec ses attributs. */
export function svgElement(name, attributes = {}) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

/**
 * Attribut pour un trait d'épaisseur constante à l'écran, quel que soit le
 * zoom (le plan est dessiné en mm dans un groupe transformé).
 */
export const NON_SCALING = { 'vector-effect': 'non-scaling-stroke' };

/** Trait fin entre deux points (mm). */
export function svgLine(className, a, b, extra = {}) {
  return svgElement('line', {
    class: className,
    x1: a.x,
    y1: a.y,
    x2: b.x,
    y2: b.y,
    ...NON_SCALING,
    ...extra,
  });
}

/** Liste de points au format de l'attribut SVG points. */
export const svgPoints = (list) => list.map((p) => `${p.x},${p.y}`).join(' ');
