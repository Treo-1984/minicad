/**
 * Outils de l'onglet Ventilation : Gaine rectangulaire, Gaine ronde, Unité
 * et Légende.
 *
 * Chaque outil a une option Statut (nouveau, existant, démantelé), qui
 * choisit le type de trait ; l'outil Légende pose le tableau qui les
 * explique.
 */

import { samePoint } from '../../core/geometry/segment.js';
import { getElement, addElement, updateElement } from '../../core/model/document.js';
import { MM_PER_FOOT, MM_PER_INCH } from '../../core/units/units.js';
import {
  addDuct,
  addUnit,
  branchPoint,
  cleanName,
  cleanPoints,
  ductEndingAt,
  ductSpec,
  nextUnitName,
  ROTATIONS,
  sameSpec,
  STATUSES,
  UNIT_NAME_MAX,
  unitAt,
  VentType,
} from './model.js';

const inches = (n) => n * MM_PER_INCH;
const feet = (n) => n * MM_PER_FOOT;

/** Largeurs et hauteurs de gaines rectangulaires usuelles (po). */
export const RECT_WIDTHS = [4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 36, 40, 42, 48, 54, 60].map(inches);
export const RECT_HEIGHTS = [4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 36].map(inches);
/** Diamètres de gaines rondes usuels (po). */
export const ROUND_DIAMETERS = [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 36].map(inches);
/** Dimensions d'unités proposées (pi). */
export const UNIT_LENGTHS = [3, 4, 5, 6, 8, 10, 12, 14, 16, 20].map(feet);
export const UNIT_DEPTHS = [2, 3, 4, 5, 6, 8].map(feet);

const STATUS_OPTION = {
  kind: 'choice',
  id: 'status',
  label: 'Statut',
  choices: Object.entries(STATUSES).map(([value, s]) => ({ value, label: s.label })),
  default: 'new',
};

const ROTATION_OPTION = {
  kind: 'cycle',
  id: 'rotation',
  label: 'Pivoter',
  values: ROTATIONS,
  default: 0,
  key: 'KeyR',
  keyLabel: 'R',
};

const DUCT_HINT =
  'Cliquer les points de la gaine · partir ou finir sur une autre gaine : embranchement · Maj : orthogonal · Échap ou clic droit : terminer';

/**
 * Outil « gaine » : chaque clic prolonge la même gaine, dont les
 * changements de direction deviennent des coudes. Un second clic au même
 * endroit termine la gaine.
 *
 * Session : start (dernier point cliqué), ductId (gaine en cours) et end
 * (bout de cette gaine qu'on prolonge : 'start' ou 'end').
 *
 * @param {object} config
 * @param {(options: object) => object} config.spec  forme, taille et statut
 */
function ductTool({ spec: specOf, ...tool }) {
  /** Gaine en cours, si on peut encore la prolonger avec ces options. */
  function current(doc, session, spec) {
    const duct = session.ductId != null ? getElement(doc, session.ductId) : null;
    return duct?.type === VentType.DUCT && sameSpec(duct, spec) ? duct : null;
  }

  /**
   * Ce que donnerait un clic en `point` : la gaine prolongée ou une
   * nouvelle, et si ce clic termine la gaine (raccord sur une autre).
   */
  function plan(doc, session, spec, point) {
    const start = session.start;
    const duct = current(doc, session, spec);
    const endBranch = branchPoint(doc, point, start, duct?.id ?? null);
    const end = endBranch ?? point;

    if (duct) {
      const points =
        session.end === 'start' ? [end, ...duct.points] : [...duct.points, end];
      return { duct, points: cleanPoints(points), finished: endBranch !== null };
    }
    const first = branchPoint(doc, start, point) ?? start;
    return { duct: null, points: cleanPoints([first, end]), finished: endBranch !== null };
  }

  return {
    ...tool,
    hint: DUCT_HINT,
    snaps: true,
    anchor: (session) => session.start ?? null,

    click({ doc, input, options, session, commit }) {
      const spec = specOf(options);
      const point = input.point;

      if (!session.start) {
        session.start = point;
        const ending = ductEndingAt(doc, point, spec);
        session.ductId = ending?.id ?? null;
        session.end = ending?.end ?? 'end';
        return;
      }
      if (samePoint(session.start, point)) {
        session.start = null;
        session.ductId = null;
        return;
      }

      const { duct, points, finished } = plan(doc, session, spec, point);
      if (points.length < 2) return;
      let next;
      if (duct) {
        next = updateElement(doc, duct.id, { points });
      } else {
        next = addDuct(doc, points, spec);
        if (next === doc) return;
        session.ductId = doc.nextId;
        session.end = 'end';
      }
      commit(next);
      session.start = finished ? null : point;
      if (finished) session.ductId = null;
    },

    preview({ doc, input, options, session }) {
      const point = input.point;
      if (!session.start || samePoint(session.start, point)) return null;
      const spec = specOf(options);
      const { points } = plan(doc, session, spec, point);
      if (points.length < 2) return null;
      return {
        elements: [{ type: VentType.DUCT, points, ...ductSpec(spec) }],
        measure: { a: session.start, b: point },
      };
    },
  };
}

/** Unité : un clic la pose ; un clic sur une unité existante la renomme. */
const unitTool = {
  id: 'air-unit',
  label: 'Unité',
  key: 'KeyU',
  keyLabel: 'U',
  hint: 'Cliquer pour poser l’unité · cliquer sur une unité pour la renommer · R : pivoter',
  snaps: true,
  options: [
    {
      kind: 'text',
      id: 'name',
      label: 'Nom',
      default: '',
      placeholder: 'Auto (UTA-1…)',
      maxLength: UNIT_NAME_MAX,
    },
    { kind: 'length', id: 'length', label: 'Longueur', values: UNIT_LENGTHS, default: feet(6) },
    { kind: 'length', id: 'depth', label: 'Largeur', values: UNIT_DEPTHS, default: feet(4) },
    STATUS_OPTION,
    ROTATION_OPTION,
  ],

  click({ doc, input, options, tolerance, commit, ask }) {
    const existing = unitAt(doc, input.raw, tolerance);
    if (existing) {
      const answer = ask?.('Nom de l’unité', existing.name);
      const name = cleanName(answer);
      if (name && name !== existing.name) commit(updateElement(doc, existing.id, { name }));
      return;
    }
    commit(addUnit(doc, unitFields(input.point, options)));
  },

  preview({ doc, input, options, tolerance }) {
    if (unitAt(doc, input.raw, tolerance)) return null;
    const fields = unitFields(input.point, options);
    return {
      elements: [
        { ...fields, type: VentType.UNIT, name: cleanName(fields.name) || nextUnitName(doc) },
      ],
    };
  },

  highlight: ({ doc, input, tolerance }) => unitAt(doc, input.raw, tolerance)?.id ?? null,
};

function unitFields(at, o) {
  return {
    at,
    rotation: o.rotation,
    length: o.length,
    depth: o.depth,
    name: o.name,
    status: o.status,
  };
}

/** Légende : un clic pose le tableau (son coin supérieur gauche). */
const legendTool = {
  id: 'vent-legend',
  label: 'Légende',
  key: 'KeyE',
  keyLabel: 'E',
  hint: 'Cliquer pour poser la légende (coin supérieur gauche)',
  snaps: true,
  options: [],
  click({ doc, input, commit }) {
    commit(addElement(doc, { type: VentType.LEGEND, at: { ...input.point } }));
  },
  preview: ({ input }) => ({ elements: [{ type: VentType.LEGEND, at: input.point }] }),
};

/** @type {import('../../core/tools/registry.js').Tool[]} */
export const ventilationTools = [
  ductTool({
    id: 'duct-rect',
    label: 'Gaine rect.',
    key: 'KeyA',
    keyLabel: 'A',
    options: [
      { kind: 'length', id: 'width', label: 'Largeur', values: RECT_WIDTHS, default: inches(24) },
      { kind: 'length', id: 'height', label: 'Hauteur', values: RECT_HEIGHTS, default: inches(12) },
      STATUS_OPTION,
    ],
    spec: (o) => ({ shape: 'rect', width: o.width, height: o.height, status: o.status }),
  }),

  ductTool({
    id: 'duct-round',
    label: 'Gaine ronde',
    key: 'KeyO',
    keyLabel: 'O',
    options: [
      { kind: 'length', id: 'width', label: 'Diamètre', values: ROUND_DIAMETERS, default: inches(10) },
      STATUS_OPTION,
    ],
    spec: (o) => ({ shape: 'round', width: o.width, status: o.status }),
  }),

  unitTool,
  legendTool,
];
