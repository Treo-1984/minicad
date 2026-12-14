/**
 * Grille adaptative et accrochage (snap).
 *
 * La grille change de pas selon le zoom pour rester lisible : on choisit le
 * plus petit pas « rond » dans l'unité d'affichage qui donne au moins
 * MIN_MINOR_PX pixels entre deux lignes.
 */

import { MM_PER_FOOT, MM_PER_INCH, UnitSystem } from '../units/units.js';

const MIN_MINOR_PX = 12;

/**
 * Pas candidats, en mm, du plus fin au plus grossier. Chaque entrée donne
 * le pas mineur et le pas majeur (ligne plus foncée).
 */
const GRID_STEPS = {
  [UnitSystem.METRIC]: [
    { minor: 10, major: 100 },
    { minor: 50, major: 500 },
    { minor: 100, major: 1000 },
    { minor: 500, major: 5000 },
    { minor: 1000, major: 10000 },
    { minor: 5000, major: 50000 },
  ],
  [UnitSystem.IMPERIAL]: [
    { minor: 1 * MM_PER_INCH, major: MM_PER_FOOT },
    { minor: 6 * MM_PER_INCH, major: 5 * MM_PER_FOOT },
    { minor: MM_PER_FOOT, major: 10 * MM_PER_FOOT },
    { minor: 5 * MM_PER_FOOT, major: 50 * MM_PER_FOOT },
    { minor: 10 * MM_PER_FOOT, major: 100 * MM_PER_FOOT },
    { minor: 50 * MM_PER_FOOT, major: 500 * MM_PER_FOOT },
  ],
};

/**
 * @param {number} scale px par mm
 * @param {string} system UnitSystem
 * @returns {{ minor: number, major: number }} pas en mm
 */
export function gridSpacing(scale, system) {
  const steps = GRID_STEPS[system];
  return steps.find((s) => s.minor * scale >= MIN_MINOR_PX) ?? steps[steps.length - 1];
}

/** Arrondit une valeur au multiple de `step` le plus proche. */
export function snapValue(value, step) {
  return Math.round(value / step) * step;
}

/** Accroche un point monde à la grille. */
export function snapPoint(point, step) {
  return { x: snapValue(point.x, step), y: snapValue(point.y, step) };
}
