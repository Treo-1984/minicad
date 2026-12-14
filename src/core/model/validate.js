/**
 * Petites vérifications pour valider les données relues (fichier,
 * navigateur). Les domaines s'en servent dans isValid.
 */

export const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);

export const isPositive = (v) => isFiniteNumber(v) && v > 0;

export const isPoint = (p) =>
  p !== null && typeof p === 'object' && isFiniteNumber(p.x) && isFiniteNumber(p.y);

export const isId = (v) => Number.isInteger(v) && v > 0;
