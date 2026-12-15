/**
 * Types d'éléments du domaine Contrôle, déclarés au noyau.
 */

import {
  CtrlType,
  deviceDistance,
  deviceSnapPoints,
  isValidDevice,
  nextTag,
  tagPrefix,
  vavInletPoint,
  wireDistance,
} from './devices.js';
import {
  renderController,
  renderDamper,
  renderSensor,
  renderThermostat,
  renderVav,
  renderWire,
} from './render.js';
import { renameEdit } from '../../core/tools/rename.js';

/** Couches : le câblage sous les blocs, tout le domaine au-dessus de l'architecture. */
const WIRE_LAYER = 40;
const DEVICE_LAYER = 50;

function deviceType(type, render, extra = {}) {
  return {
    type,
    layer: DEVICE_LAYER,
    hitPriority: 1, // un bloc posé sur un mur passe devant lui
    statusable: true,
    isValid: isValidDevice[type],
    // Une copie reçoit la prochaine étiquette libre (T-1 → T-4…).
    pasteFields: (e, doc) => ({ tag: nextTag(doc, tagPrefix(e)) }),
    distance: deviceDistance,
    snapPoints: deviceSnapPoints,
    render,
    // Double-clic (Sélection) : renuméroter (TH-3…), doublons permis.
    edit: renameEdit('tag', 'Étiquette'),
    ...extra,
  };
}

/** @type {import('../../core/model/elementTypes.js').ElementType[]} */
export const controlElementTypes = [
  {
    type: CtrlType.WIRE,
    layer: WIRE_LAYER,
    statusable: true,
    isValid: isValidDevice[CtrlType.WIRE],
    distance: wireDistance,
    snapPoints: (e) => [e.a, e.b],
    render: renderWire,
  },
  deviceType(CtrlType.SENSOR, renderSensor),
  deviceType(CtrlType.THERMOSTAT, renderThermostat, { edit: renameEdit('tag', 'Numéro du thermostat') }),
  deviceType(CtrlType.CONTROLLER, renderController),
  deviceType(CtrlType.VAV, renderVav, { snapPoints: (e) => [e.at, vavInletPoint(e)] }),
  deviceType(CtrlType.DAMPER, renderDamper),
];
