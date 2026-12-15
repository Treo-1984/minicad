/**
 * Types d'éléments du domaine Ventilation, déclarés au noyau.
 */

import {
  diffuserDistance,
  ductDistance,
  isValidVent,
  legendDistance,
  nextUnitName,
  UNIT_NAME_MAX,
  unitDistance,
  VentType,
} from './model.js';
import { renameEdit } from '../../core/tools/rename.js';
import { renderDiffuser, renderDuct, renderLegend, renderUnit } from './render.js';

/**
 * Couches : au-dessus de l'architecture, sous le contrôle (câblage 40,
 * blocs 50) ; les diffuseurs sur les gaines ; la légende par-dessus tout.
 */
const UNIT_LAYER = 33;
const DUCT_LAYER = 35;
const DIFFUSER_LAYER = 37;
const LEGEND_LAYER = 60;

/** @type {import('../../core/model/elementTypes.js').ElementType[]} */
export const ventilationElementTypes = [
  {
    type: VentType.DUCT,
    layer: DUCT_LAYER,
    hitPriority: 1, // une gaine posée sur un mur passe devant lui
    isValid: isValidVent[VentType.DUCT],
    statusable: true,
    distance: ductDistance,
    snapPoints: (e) => e.points,
    render: renderDuct,
  },
  {
    type: VentType.UNIT,
    layer: UNIT_LAYER,
    hitPriority: 1,
    isValid: isValidVent[VentType.UNIT],
    statusable: true,
    distance: unitDistance,
    // Une copie d'UTA-1 devient la prochaine unité libre (UTA-3…).
    pasteFields: (e, doc) => {
      const match = /^([A-Za-z0-9]+)-\d+$/.exec(e.name);
      return match ? { name: nextUnitName(doc, match[1]) } : {};
    },
    // Double-clic (Sélection) : renuméroter l'unité (UTA-2…).
    edit: renameEdit('name', 'Nom de l’unité', UNIT_NAME_MAX),
    snapPoints: (e) => [e.at],
    render: renderUnit,
  },
  {
    type: VentType.DIFFUSER,
    layer: DIFFUSER_LAYER,
    hitPriority: 2, // un diffuseur posé sur une gaine passe devant elle
    isValid: isValidVent[VentType.DIFFUSER],
    statusable: true,
    distance: diffuserDistance,
    snapPoints: (e) => [e.at],
    render: renderDiffuser,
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
