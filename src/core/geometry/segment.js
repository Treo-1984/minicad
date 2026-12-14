/**
 * Géométrie des segments, en coordonnées monde (mm). Fonctions pures.
 */

/** @typedef {{ x: number, y: number }} Point */

/** Distance entre deux points. */
export function distance(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Deux points sont-ils confondus (à une tolérance près) ? */
export function samePoint(a, b, tolerance = 1e-6) {
  return distance(a, b) <= tolerance;
}

/**
 * Projette un point sur le segment [a, b].
 * @returns {{ t: number, point: Point, distance: number }}
 *   t : position sur le segment, de 0 (en a) à 1 (en b)
 *   point : le point projeté
 *   distance : distance entre p et le segment
 */
export function projectOnSegment(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return { t: 0, point: { ...a }, distance: distance(p, a) };

  const raw = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq;
  const t = Math.min(1, Math.max(0, raw));
  const point = { x: a.x + t * dx, y: a.y + t * dy };
  return { t, point, distance: distance(p, point) };
}

/**
 * Côté du segment orienté a → b où se trouve p : 1 du côté de la normale
 * (-uy, ux), -1 de l'autre. Avec l'axe Y vers le bas, la normale d'un
 * segment dirigé vers la droite pointe vers le bas.
 */
export function sideOfSegment(p, a, b) {
  const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  return cross >= 0 ? 1 : -1;
}

/** Force p à l'horizontale ou à la verticale de origin (mode orthogonal). */
export function constrainOrtho(origin, p) {
  return Math.abs(p.x - origin.x) >= Math.abs(p.y - origin.y)
    ? { x: p.x, y: origin.y }
    : { x: origin.x, y: p.y };
}

/** Point le plus proche de p parmi points, s'il est à moins de tolerance. */
export function nearestPoint(points, p, tolerance) {
  let best = null;
  let bestDistance = tolerance;
  for (const candidate of points) {
    const d = distance(candidate, p);
    if (d <= bestDistance) {
      best = candidate;
      bestDistance = d;
    }
  }
  return best ? { ...best } : null;
}
