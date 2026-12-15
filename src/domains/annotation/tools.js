/**
 * Outils de l'onglet Annotations : Texte, Annotation (fléchée) et Notes.
 *
 * Le texte se tape directement sur le plan, dans un éditeur posé à l'endroit
 * cliqué (ctx.editText) : Entrée valide, Maj+Entrée ajoute une ligne, Échap
 * annule.
 *
 * Avec n'importe lequel de ces outils, cliquer sur une annotation existante
 * permet d'en modifier le texte ; l'effacer en entier supprime l'annotation.
 */

import { getElement, removeElement, updateElement } from '../../core/model/document.js';
import { MM_PER_INCH } from '../../core/units/units.js';
import {
  addLeader,
  addNoteRef,
  addNotes,
  addText,
  ALIGNS,
  annotationAt,
  AnnotType,
  cleanText,
  DEFAULT_NOTES_TITLE,
  isNoteNumber,
  leaderLayout,
  noteNumberAt,
  notesEditAt,
  ROTATIONS,
  TITLE_MAX,
} from './model.js';

const inches = (n) => n * MM_PER_INCH;

/** Hauteurs de texte proposées (à l'échelle du plan). */
export const TEXT_SIZES = [2, 3, 4, 6, 8, 12, 18, 24].map(inches);
const DEFAULT_SIZE = inches(6);

const EDIT_HINT = 'cliquer sur une annotation pour la modifier';

const SIZE_OPTION = { kind: 'length', id: 'size', label: 'Hauteur', values: TEXT_SIZES, default: DEFAULT_SIZE };

const NOTES_PLACEHOLDER = 'Une note par ligne · Entrée : note suivante · Ctrl+Entrée : valider';

/**
 * Ouvre l'éditeur sur le texte d'une annotation existante. Un texte vidé
 * supprime l'annotation. Sert aussi au double-clic de l'outil Sélection.
 */
export function editAnnotation(ctx, element) {
  editExisting(ctx, element);
}

/** Change le numéro d'un repère de note (double-clic, outil Sélection). */
export function editNoteRef(ctx, element) {
  const answer = ctx.ask?.('Numéro de la note', String(element.number));
  if (answer == null) return;
  const number = Number(String(answer).trim());
  if (isNoteNumber(number) && number !== element.number) {
    ctx.commit(updateElement(ctx.doc, element.id, { number }));
  }
}

/**
 * Saisie d'un bloc de notes : le cadre grandit et chaque ligne reçoit son
 * numéro au fur et à mesure ; le texte se tape après la colonne des numéros.
 * @param {{ at: object, title: string, size: number }} block
 */
function notesEditing(block) {
  const withText = (text) => ({ type: AnnotType.NOTES, at: block.at, title: block.title, size: block.size, text });
  return {
    at: (text) => notesEditAt(withText(text)),
    size: block.size,
    align: 'start',
    placeholder: NOTES_PLACEHOLDER,
    list: true,
    preview: (text) => [{ ...withText(text), editing: true }],
  };
}

function editExisting(ctx, element) {
  const request = { value: element.text, size: element.size };
  if (element.type === AnnotType.TEXT) {
    Object.assign(request, { at: element.at, align: element.align, bold: element.bold });
  } else if (element.type === AnnotType.LEADER) {
    const layout = leaderLayout(element);
    Object.assign(request, { at: layout.textAt, align: layout.align });
  } else {
    Object.assign(request, notesEditing(element), { replaces: element.id });
  }
  ctx.editText?.(request, (text, doc) => {
    if (text === null) return null;
    const clean = cleanText(text);
    return clean ? updateElement(doc, element.id, { text: clean }) : removeElement(doc, element.id);
  });
}

/**
 * Si aucune action n'est en cours et que le clic tombe sur une annotation,
 * l'ouvre pour modification. @returns {boolean} le clic a été utilisé
 */
function tryEdit(ctx, busy) {
  if (busy) return false;
  const existing = annotationAt(ctx.doc, ctx.input.raw, ctx.tolerance);
  if (!existing) return false;
  editExisting(ctx, existing);
  return true;
}

/** Annotation que l'on modifierait en cliquant ici (mise en évidence). */
const hovered = ({ doc, input, tolerance }) => annotationAt(doc, input.raw, tolerance)?.id ?? null;

const textTool = {
  id: 'text',
  label: 'Texte',
  key: 'KeyX',
  keyLabel: 'X',
  hint: `Cliquer pour écrire · Entrée : valider · Maj+Entrée : nouvelle ligne · ${EDIT_HINT}`,
  snaps: true,
  options: [
    SIZE_OPTION,
    {
      kind: 'choice',
      id: 'align',
      label: 'Alignement',
      choices: Object.entries(ALIGNS).map(([value, a]) => ({ value, label: a.label })),
      default: 'start',
    },
    {
      kind: 'choice',
      id: 'weight',
      label: 'Style',
      choices: [
        { value: 'normal', label: 'Normal' },
        { value: 'bold', label: 'Gras' },
      ],
      default: 'normal',
    },
    { kind: 'cycle', id: 'rotation', label: 'Pivoter', values: ROTATIONS, default: 0, key: 'KeyR', keyLabel: 'R' },
  ],

  highlight: hovered,

  click(ctx) {
    if (tryEdit(ctx, false)) return;
    const { input, options } = ctx;
    const fields = {
      at: input.point,
      size: options.size,
      align: options.align,
      rotation: options.rotation,
      bold: options.weight === 'bold',
    };
    ctx.editText?.({ ...fields, value: '', placeholder: 'Texte' }, (text, doc) =>
      text === null ? null : addText(doc, { ...fields, text }),
    );
  },

  preview({ doc, input, options, tolerance }) {
    if (annotationAt(doc, input.raw, tolerance)) return null;
    return {
      elements: [
        {
          type: AnnotType.TEXT,
          at: input.point,
          text: 'Texte',
          size: options.size,
          align: options.align,
          rotation: options.rotation,
          bold: options.weight === 'bold',
        },
      ],
    };
  },
};

/** Annotation fléchée : pointe de la flèche, puis emplacement du texte. */
const leaderTool = {
  id: 'leader',
  label: 'Annotation',
  key: 'KeyN',
  keyLabel: 'N',
  hint: `Cliquer l'objet à pointer, puis l'emplacement du texte · Maj : orthogonal · ${EDIT_HINT}`,
  snaps: true,
  options: [SIZE_OPTION],
  anchor: (session) => session.tip ?? null,

  highlight: (ctx) => (ctx.session.tip ? null : hovered(ctx)),

  click(ctx) {
    const { input, options, session } = ctx;
    if (tryEdit(ctx, Boolean(session.tip))) return;
    if (!session.tip) {
      session.tip = input.point;
      return;
    }
    const fields = { tip: session.tip, at: input.point, size: options.size };
    session.tip = null;
    const layout = leaderLayout({ ...fields, text: ' ' });
    ctx.editText?.(
      {
        at: layout.textAt,
        size: options.size,
        align: layout.align,
        value: '',
        placeholder: 'Annotation',
        preview: [{ type: AnnotType.LEADER, ...fields, text: ' ' }],
      },
      (text, doc) => (text === null ? null : addLeader(doc, { ...fields, text })),
    );
  },

  preview({ input, options, session }) {
    if (!session.tip) return null;
    return {
      elements: [{ type: AnnotType.LEADER, tip: session.tip, at: input.point, text: '…', size: options.size }],
    };
  },
};

/** Bloc de notes générales : cadre, titre et notes numérotées. */
const notesTool = {
  id: 'notes',
  label: 'Notes',
  key: 'KeyQ',
  keyLabel: 'Q',
  hint: 'Cliquer le coin du bloc · Entrée : note suivante · Ctrl+Entrée ou clic ailleurs : valider · cliquer sur un bloc pour modifier ses notes ou en ajouter',
  snaps: true,
  options: [
    SIZE_OPTION,
    {
      kind: 'text',
      id: 'title',
      label: 'Titre',
      default: DEFAULT_NOTES_TITLE,
      placeholder: DEFAULT_NOTES_TITLE,
      maxLength: TITLE_MAX,
    },
  ],

  highlight: hovered,

  click(ctx) {
    if (tryEdit(ctx, false)) return;
    const { input, options } = ctx;
    const fields = { at: input.point, title: options.title ?? '', size: options.size };
    ctx.editText?.({ ...notesEditing(fields), value: '' }, (text, doc) =>
      text === null ? null : addNotes(doc, { ...fields, text }),
    );
  },

  preview({ doc, input, options, tolerance }) {
    if (annotationAt(doc, input.raw, tolerance)) return null;
    return {
      elements: [
        { type: AnnotType.NOTES, at: input.point, title: options.title ?? '', text: '…', size: options.size },
      ],
    };
  },
};

/** Bloc de notes sous le point p (ou null). */
function notesBlockAt(doc, p, tolerance) {
  const e = annotationAt(doc, p, tolerance);
  return e?.type === AnnotType.NOTES ? e : null;
}

/**
 * Repère de note : un clic sur une note d'un bloc la choisit, puis chaque
 * clic sur le plan pose un hexagone portant son numéro, autant de fois que
 * voulu. Un clic sur une autre note change de numéro.
 *
 * Session : ref = { notesId, number } (note choisie).
 */
const noteRefTool = {
  id: 'note-ref',
  label: 'Repère de note',
  key: 'KeyH',
  keyLabel: 'H',
  hint: 'Cliquer une note dans un bloc de notes, puis cliquer chaque endroit où poser son numéro · Échap : terminer',
  snaps: true,
  options: [SIZE_OPTION],

  highlight: ({ doc, input, tolerance }) => notesBlockAt(doc, input.raw, tolerance)?.id ?? null,

  click({ doc, input, options, tolerance, session, commit }) {
    const block = notesBlockAt(doc, input.raw, tolerance);
    if (block) {
      const number = noteNumberAt(block, input.raw);
      session.ref = number === null ? null : { notesId: block.id, number };
      return;
    }
    const ref = session.ref;
    if (!ref) return;
    if (getElement(doc, ref.notesId)?.type !== AnnotType.NOTES) {
      session.ref = null; // le bloc a été supprimé
      return;
    }
    commit(addNoteRef(doc, { at: input.point, ...ref, size: options.size }));
  },

  preview({ doc, input, options, tolerance, session }) {
    if (notesBlockAt(doc, input.raw, tolerance)) return null;
    const ref = session.ref;
    if (!ref) return null;
    return {
      elements: [{ type: AnnotType.NOTE_REF, at: input.point, ...ref, size: options.size }],
    };
  },
};

/** @type {import('../../core/tools/registry.js').Tool[]} */
export const annotationTools = [textTool, leaderTool, notesTool, noteRefTool];
