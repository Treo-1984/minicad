/**
 * Types d'éléments du domaine Ventilation, déclarés au noyau.
 */

import {
  ductDistance,
  isValidVent,
  legendDistance,
  unitDistance,
  VentType,
} from './model.js';
import { renderDuct, renderLegend, renderUnit } from './render.js';

/**
 * Couches : au-dessus de l'architecture, sous le contrôle (câblage 40,
 * blocs 50) ; la légende par-dessus tout.
 */
const UNIT_LAYER = 33;
const DUCT_LAYER = 35;
const LEGEND_LAYER = 60;

/** @type {import('../../core/model/elementTypes.js').ElementType[]} */
export const ventilationElementTypes = [
  {
    type: VentType.DUCT,
    layer: DUCT_LAYER,
    hitPriority: 1, // une gaine posée sur un mur passe devant lui
    isValid: isValidVent[VentType.DUCT],
    distance: ductDistance,
    snapPoints: (e) => e.points,
    render: renderDuct,
  },
  {
    type: VentType.UNIT,
    layer: UNIT_LAYER,
    hitPriority: 1,
    isValid: isValidVent[VentType.UNIT],
    distance: unitDistance,
    snapPoints: (e) => [e.at],
    render: renderUnit,
  },
  {
    type: VentType.LEGEND,
    layer: LEGEND_LAYER,
    hitPriority: 1,
    isValid: isValidVent[VentType.LEGEND],
    distance: legendDistance,
    render: renderLegend,
  },
];
