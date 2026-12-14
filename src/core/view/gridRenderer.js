/**
 * Dessin de la grille dans un groupe SVG.
 *
 * La grille est dessinée en coordonnées écran (pixels) plutôt qu'en
 * coordonnées monde : l'épaisseur des traits reste constante quel que soit
 * le zoom, et les lignes tombent sur des demi-pixels (rendu net).
 * Chaque catégorie de lignes tient dans un seul <path>, ce qui reste léger
 * même avec quelques centaines de lignes.
 */

import { visibleWorldRect, worldToScreen } from './viewport.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function createPath(className) {
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('class', className);
  return path;
}

/** Arrondit au demi-pixel pour des traits de 1 px nets. */
const crisp = (v) => Math.round(v) + 0.5;

/**
 * Prépare le groupe et retourne une fonction de rendu.
 * @param {SVGGElement} group
 */
export function createGridRenderer(group) {
  const minorPath = createPath('grid-minor');
  const majorPath = createPath('grid-major');
  const axisPath = createPath('grid-axis');
  group.append(minorPath, majorPath, axisPath);

  /**
   * @param {import('./viewport.js').Viewport} vp
   * @param {{ minor: number, major: number }} spacing pas en mm
   * @param {number} width largeur écran en px
   * @param {number} height hauteur écran en px
   */
  return function renderGrid(vp, spacing, width, height) {
    const rect = visibleWorldRect(vp, width, height);
    let minor = '';
    let major = '';

    const firstX = Math.ceil(rect.minX / spacing.minor);
    const lastX = Math.floor(rect.maxX / spacing.minor);
    for (let i = firstX; i <= lastX; i++) {
      const sx = crisp(worldToScreen(vp, { x: i * spacing.minor, y: 0 }).x);
      const segment = `M${sx} 0V${height}`;
      if (isMajor(i, spacing)) major += segment;
      else minor += segment;
    }

    const firstY = Math.ceil(rect.minY / spacing.minor);
    const lastY = Math.floor(rect.maxY / spacing.minor);
    for (let j = firstY; j <= lastY; j++) {
      const sy = crisp(worldToScreen(vp, { x: 0, y: j * spacing.minor }).y);
      const segment = `M0 ${sy}H${width}`;
      if (isMajor(j, spacing)) major += segment;
      else minor += segment;
    }

    const origin = worldToScreen(vp, { x: 0, y: 0 });
    const ox = crisp(origin.x);
    const oy = crisp(origin.y);

    minorPath.setAttribute('d', minor);
    majorPath.setAttribute('d', major);
    axisPath.setAttribute('d', `M${ox} 0V${height}M0 ${oy}H${width}`);
  };
}

/** La ligne d'indice i (en pas mineurs) tombe-t-elle sur un pas majeur ? */
function isMajor(i, spacing) {
  const ratio = Math.round(spacing.major / spacing.minor);
  return i % ratio === 0;
}
