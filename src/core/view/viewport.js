/**
 * Transformation de vue : conversion entre coordonnées « monde » (mm, celles
 * du modèle) et coordonnées « écran » (pixels CSS dans le SVG).
 *
 *   écran.x = monde.x * scale + offsetX
 *   écran.y = monde.y * scale + offsetY
 *
 * Convention : l'axe Y pointe vers le bas, comme en SVG. Un export DXF futur
 * (Y vers le haut) n'aura qu'à inverser le signe de Y.
 *
 * Toutes les fonctions sont pures : elles retournent un nouveau viewport au
 * lieu de modifier celui reçu. C'est ce qui les rend faciles à tester.
 */

export const MIN_SCALE = 0.005; // px par mm (≈ 200 m visibles sur 1000 px)
export const MAX_SCALE = 20; //   px par mm (≈ 50 mm visibles sur 1000 px)

/**
 * @typedef {{ scale: number, offsetX: number, offsetY: number }} Viewport
 * @typedef {{ x: number, y: number }} Point
 */

/** @returns {Viewport} */
export function createViewport({ scale = 0.1, offsetX = 0, offsetY = 0 } = {}) {
  return { scale, offsetX, offsetY };
}

/** @param {Viewport} vp @param {Point} p point monde (mm) @returns {Point} */
export function worldToScreen(vp, p) {
  return { x: p.x * vp.scale + vp.offsetX, y: p.y * vp.scale + vp.offsetY };
}

/** @param {Viewport} vp @param {Point} p point écran (px) @returns {Point} */
export function screenToWorld(vp, p) {
  return { x: (p.x - vp.offsetX) / vp.scale, y: (p.y - vp.offsetY) / vp.scale };
}

/** Déplace la vue d'un certain nombre de pixels. */
export function pan(vp, dx, dy) {
  return { ...vp, offsetX: vp.offsetX + dx, offsetY: vp.offsetY + dy };
}

/**
 * Zoome autour d'un point écran (typiquement le curseur) : le point du monde
 * sous ce pixel reste sous ce même pixel après le zoom.
 *
 * @param {Viewport} vp
 * @param {Point} screenPoint pixel qui doit rester fixe
 * @param {number} factor > 1 pour zoomer, < 1 pour dézoomer
 */
export function zoomAt(vp, screenPoint, factor) {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, vp.scale * factor));
  const anchor = screenToWorld(vp, screenPoint);
  return {
    scale,
    offsetX: screenPoint.x - anchor.x * scale,
    offsetY: screenPoint.y - anchor.y * scale,
  };
}

/** Centre la vue sur un point monde, pour un écran de taille donnée. */
export function centerOn(vp, worldPoint, width, height) {
  return {
    ...vp,
    offsetX: width / 2 - worldPoint.x * vp.scale,
    offsetY: height / 2 - worldPoint.y * vp.scale,
  };
}

/** Rectangle du monde actuellement visible. */
export function visibleWorldRect(vp, width, height) {
  const min = screenToWorld(vp, { x: 0, y: 0 });
  const max = screenToWorld(vp, { x: width, y: height });
  return { minX: min.x, minY: min.y, maxX: max.x, maxY: max.y };
}
