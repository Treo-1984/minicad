/**
 * Outils de l'onglet Architecture : Mur, Porte, Fenêtre, Ligne.
 *
 * Chaque outil déclare ses options (épaisseur, largeur…) : le noyau les
 * affiche dans la barre d'options quand l'outil est actif.
 */

import { samePoint } from '../../core/geometry/segment.js';
import { STATUS_OPTION } from '../../core/model/status.js';
import { MM_PER_INCH } from '../../core/units/units.js';
import { addDoor, addLine, addWall, addWindow, ArchType, nearestWall } from './elements.js';
import { placeOpening } from './opening.js';

const inches = (n) => n * MM_PER_INCH;

/** Épaisseurs de mur proposées (mm). 4 7/8" = colombage 2x4 + gypse. */
export const WALL_THICKNESSES = [inches(4.875), inches(6), inches(8), inches(10), inches(12)];
export const DOOR_WIDTHS = [24, 28, 30, 32, 34, 36, 42].map(inches);
export const WINDOW_WIDTHS = [24, 30, 36, 48, 60, 72].map(inches);

const CHAIN_HINT = 'Cliquer les points · Maj : orthogonal · Échap ou clic droit : terminer';

/**
 * Outil « suite de segments » : chaque clic ajoute un segment depuis le
 * point précédent. Un second clic au même endroit termine la suite.
 *
 * @param {object} config
 * @param {(a, b, options) => object} config.shape  élément pour l'aperçu
 * @param {(doc, a, b, options) => object} config.add  ajoute l'élément au plan
 */
function chainTool({ shape, add, ...tool }) {
  return {
    ...tool,
    hint: CHAIN_HINT,
    snaps: true,
    anchor: (session) => session.start ?? null,

    click({ doc, input, options, session, commit }) {
      if (!session.start) {
        session.start = input.point;
      } else if (samePoint(session.start, input.point)) {
        session.start = null;
      } else {
        commit(add(doc, session.start, input.point, options));
        session.start = input.point;
      }
    },

    preview({ input, options, session }) {
      if (!session.start || samePoint(session.start, input.point)) return null;
      return {
        elements: [shape(session.start, input.point, options)],
        measure: { a: session.start, b: input.point },
      };
    },
  };
}

/**
 * Outil « ouverture » : un clic sur un mur y place une porte ou une fenêtre
 * de la largeur choisie, centrée sous le curseur.
 *
 * @param {object} config
 * @param {(base: object, placement: object, options: object) => object} config.shape
 * @param {(doc, opening) => object} config.add
 */
function openingTool({ shape, add, ...tool }) {
  /** Ouverture que l'on placerait sous le curseur (ou null). */
  function candidate({ doc, input, tolerance, options }) {
    const wall = nearestWall(doc, input.raw, tolerance);
    if (!wall) return null;
    const placement = placeOpening(wall, input.raw, options.width, input.spacing.minor);
    if (!placement) return null;
    return shape({ wallId: wall.id, offset: placement.offset, width: options.width }, placement, options);
  }

  return {
    ...tool,
    click(ctx) {
      const opening = candidate(ctx);
      if (opening) ctx.commit(add(ctx.doc, opening));
    },
    preview(ctx) {
      const opening = candidate(ctx);
      return opening ? { elements: [opening] } : null;
    },
  };
}

/** @type {import('../../core/tools/registry.js').Tool[]} */
export const architectureTools = [
  chainTool({
    id: 'wall',
    label: 'Mur',
    key: 'KeyM',
    keyLabel: 'M',
    options: [
      { kind: 'length', id: 'thickness', label: 'Épaisseur', values: WALL_THICKNESSES, default: inches(6) },
      STATUS_OPTION,
    ],
    shape: (a, b, o) => ({ type: ArchType.WALL, a, b, thickness: o.thickness, status: o.status }),
    add: (doc, a, b, o) => addWall(doc, a, b, o.thickness, o.status),
  }),

  openingTool({
    id: 'door',
    label: 'Porte',
    key: 'KeyP',
    keyLabel: 'P',
    hint: "Cliquer sur un mur · l'ouverture suit le côté du curseur",
    options: [
      { kind: 'length', id: 'width', label: 'Largeur', values: DOOR_WIDTHS, default: inches(36) },
      {
        kind: 'cycle',
        id: 'hinge',
        label: 'Inverser la charnière',
        values: ['start', 'end'],
        default: 'start',
        key: 'KeyR',
        keyLabel: 'R',
      },
      STATUS_OPTION,
    ],
    shape: (base, placement, o) => ({
      ...base,
      type: ArchType.DOOR,
      swing: placement.swing,
      hinge: o.hinge,
      status: o.status,
    }),
    add: (doc, { type, ...door }) => addDoor(doc, door),
  }),

  openingTool({
    id: 'window',
    label: 'Fenêtre',
    key: 'KeyF',
    keyLabel: 'F',
    hint: 'Cliquer sur un mur',
    options: [
      { kind: 'length', id: 'width', label: 'Largeur', values: WINDOW_WIDTHS, default: inches(36) },
      STATUS_OPTION,
    ],
    shape: (base, placement, o) => ({ ...base, type: ArchType.WINDOW, status: o.status }),
    add: (doc, { type, ...win }) => addWindow(doc, win),
  }),

  chainTool({
    id: 'line',
    label: 'Ligne',
    key: 'KeyL',
    keyLabel: 'L',
    options: [STATUS_OPTION],
    shape: (a, b, o) => ({ type: ArchType.LINE, a, b, status: o.status }),
    add: (doc, a, b, o) => addLine(doc, a, b, o.status),
  }),
];
