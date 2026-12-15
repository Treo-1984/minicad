/**
 * Outils de l'onglet Contrôle : Sonde, Thermostat, Boîte VAV, Volet,
 * Contrôleur et Câblage.
 *
 * Les blocs se posent d'un clic, sur le point accroché (grille, extrémité).
 * Leur étiquette (T-1, VAV-2…) est numérotée automatiquement.
 */

import { samePoint } from '../../core/geometry/segment.js';
import { STATUS_OPTION } from '../../core/model/status.js';
import { MM_PER_INCH } from '../../core/units/units.js';
import {
  addDevice,
  addWire,
  CtrlType,
  DAMPER_KINDS,
  nextTag,
  REHEAT_KINDS,
  ROTATIONS,
  SENSOR_KINDS,
  tagPrefix,
  WIRE_KINDS,
} from './devices.js';

const inches = (n) => n * MM_PER_INCH;

/** Diamètres d'entrée de VAV usuels (po). */
export const VAV_INLETS = [4, 5, 6, 7, 8, 9, 10, 12, 14, 16].map(inches);
/** Largeurs de conduit pour les volets (po). */
export const DAMPER_WIDTHS = [6, 8, 10, 12, 14, 16, 18, 20, 24, 30, 36].map(inches);

/** Option « liste de choix » à partir d'un dictionnaire { valeur: { label } }. */
function choice(id, label, kinds, defaultValue) {
  return {
    kind: 'choice',
    id,
    label,
    choices: Object.entries(kinds).map(([value, k]) => ({ value, label: k.label })),
    default: defaultValue,
  };
}

const ROTATION_OPTION = {
  kind: 'cycle',
  id: 'rotation',
  label: 'Pivoter',
  values: ROTATIONS,
  default: 0,
  key: 'KeyR',
  keyLabel: 'R',
};

/**
 * Outil « poser un bloc » : un clic pose le bloc décrit par shape.
 * @param {object} config
 * @param {(point, options) => object} config.shape  champs du bloc (sans étiquette)
 */
function placeTool({ shape: shapeOf, ...tool }) {
  const shape = (at, o) => ({ ...shapeOf(at, o), status: o.status });
  return {
    ...tool,
    options: [...tool.options, STATUS_OPTION],
    snaps: true,

    click({ doc, input, options, commit }) {
      commit(addDevice(doc, shape(input.point, options)));
    },

    preview({ doc, input, options }) {
      const fields = shape(input.point, options);
      return { elements: [{ ...fields, tag: nextTag(doc, tagPrefix(fields)) }] };
    },
  };
}

/** Câblage : suite de segments, comme le mur (un clic par point). */
const wireTool = {
  id: 'control-wire',
  label: 'Câblage',
  key: 'KeyK',
  keyLabel: 'K',
  hint: 'Cliquer de bloc en bloc · Maj : orthogonal · Échap ou clic droit : terminer',
  snaps: true,
  options: [choice('kind', 'Type', WIRE_KINDS, '24v'), STATUS_OPTION],
  anchor: (session) => session.start ?? null,

  click({ doc, input, options, session, commit }) {
    if (!session.start) {
      session.start = input.point;
    } else if (samePoint(session.start, input.point)) {
      session.start = null;
    } else {
      commit(addWire(doc, session.start, input.point, options.kind, options.status));
      session.start = input.point;
    }
  },

  preview({ input, options, session }) {
    if (!session.start || samePoint(session.start, input.point)) return null;
    return {
      elements: [
        { type: CtrlType.WIRE, a: session.start, b: input.point, kind: options.kind, status: options.status },
      ],
      measure: { a: session.start, b: input.point },
    };
  },
};

/** @type {import('../../core/tools/registry.js').Tool[]} */
export const controlTools = [
  placeTool({
    id: 'sensor',
    label: 'Sonde',
    key: 'KeyS',
    keyLabel: 'S',
    hint: 'Cliquer pour poser la sonde',
    options: [choice('kind', 'Mesure', SENSOR_KINDS, 'temperature')],
    shape: (at, o) => ({ type: CtrlType.SENSOR, at, kind: o.kind }),
  }),

  placeTool({
    id: 'thermostat',
    label: 'Thermostat',
    key: 'KeyT',
    keyLabel: 'T',
    hint: 'Cliquer pour poser le thermostat',
    options: [],
    shape: (at) => ({ type: CtrlType.THERMOSTAT, at }),
  }),

  placeTool({
    id: 'vav',
    label: 'Boîte VAV',
    key: 'KeyB',
    keyLabel: 'B',
    hint: 'Cliquer pour poser la boîte · R : pivoter',
    options: [
      { kind: 'length', id: 'inlet', label: 'Entrée', values: VAV_INLETS, default: inches(8) },
      choice('reheat', 'Réchauffage', REHEAT_KINDS, 'none'),
      ROTATION_OPTION,
    ],
    shape: (at, o) => ({
      type: CtrlType.VAV,
      at,
      rotation: o.rotation,
      inlet: o.inlet,
      reheat: o.reheat,
    }),
  }),

  placeTool({
    id: 'damper',
    label: 'Volet',
    key: 'KeyV',
    keyLabel: 'V',
    hint: 'Cliquer sur le conduit · R : pivoter',
    options: [
      choice('kind', 'Sorte', DAMPER_KINDS, 'balancing'),
      { kind: 'length', id: 'width', label: 'Conduit', values: DAMPER_WIDTHS, default: inches(12) },
      ROTATION_OPTION,
    ],
    shape: (at, o) => ({
      type: CtrlType.DAMPER,
      at,
      rotation: o.rotation,
      kind: o.kind,
      width: o.width,
    }),
  }),

  placeTool({
    id: 'controller',
    label: 'Contrôleur',
    key: 'KeyC',
    keyLabel: 'C',
    hint: 'Cliquer pour poser le contrôleur',
    options: [],
    shape: (at) => ({ type: CtrlType.CONTROLLER, at }),
  }),

  wireTool,
];
