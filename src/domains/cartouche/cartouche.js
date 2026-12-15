/**
 * Cartouche : petit tableau d'identification du plan (nom du projet et
 * adresse). Il n'appartient à aucun domaine : son outil est visible dans
 * tous les onglets, comme la gomme.
 *
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{
 *   id: number, type: 'title-block',
 *   at: Point,          // coin supérieur gauche du cadre
 *   project: string,    // nom du projet
 *   address: string,
 * }} TitleBlock
 */

import { addElement, updateElement } from '../../core/model/document.js';
import { isPoint } from '../../core/model/validate.js';
import { NON_SCALING, svgElement, svgLine } from '../../core/view/svg.js';

export const TITLE_BLOCK = 'title-block';
export const FIELD_MAX = 120;

/** Dimensions du cadre (mm, à l'échelle du plan). */
export const LAYOUT = Object.freeze({
  minWidth: 4500,
  labelWidth: 1200, // colonne des intitulés
  rowHeight: 550,
  padding: 150,
  labelSize: 130,
  valueSize: 200,
});

/** Lignes du cartouche, dans l'ordre d'affichage. */
export const FIELDS = [
  { id: 'project', label: 'Projet' },
  { id: 'address', label: 'Adresse' },
];

/** Texte nettoyé (espaces en trop, longueur maximale). */
export const cleanText = (v) => String(v ?? '').trim().slice(0, FIELD_MAX);

/** Largeur approximative d'un texte (mm) : ~0,6 × taille par caractère. */
const textWidth = (text, size) => text.length * size * 0.6;

/** Taille du cadre : s'élargit pour qu'un long nom ou une longue adresse y tienne. */
export function blockSize(e) {
  const longest = Math.max(...FIELDS.map((f) => textWidth(e[f.id] ?? '', LAYOUT.valueSize)));
  return {
    x: Math.max(LAYOUT.minWidth, LAYOUT.labelWidth + longest + 2 * LAYOUT.padding),
    y: FIELDS.length * LAYOUT.rowHeight,
  };
}

export function addTitleBlock(doc, { at, project, address }) {
  return addElement(doc, {
    type: TITLE_BLOCK,
    at: { ...at },
    project: cleanText(project),
    address: cleanText(address),
  });
}

/** Distance de p au cadre (0 à l'intérieur). */
export function blockDistance(e, p) {
  const size = blockSize(e);
  const dx = Math.max(0, e.at.x - p.x, p.x - (e.at.x + size.x));
  const dy = Math.max(0, e.at.y - p.y, p.y - (e.at.y + size.y));
  return Math.hypot(dx, dy);
}

/** Cartouche sous le point p, à moins de tolerance (ou null). */
export function blockAt(doc, p, tolerance) {
  return (
    doc.elements.find((e) => e.type === TITLE_BLOCK && blockDistance(e, p) <= tolerance) ?? null
  );
}

/**
 * Modifie un cartouche en posant une question par ligne. Annuler une
 * question laisse la ligne telle quelle.
 */
export function editTitleBlock(doc, block, ask) {
  const fields = {};
  for (const { id, label } of FIELDS) {
    const answer = ask(label, block[id]);
    if (answer !== null && answer !== undefined) fields[id] = cleanText(answer);
  }
  const changed = Object.keys(fields).some((k) => fields[k] !== block[k]);
  return changed ? updateElement(doc, block.id, fields) : doc;
}

const isText = (v) => typeof v === 'string' && v.length <= FIELD_MAX;

// --- Dessin -----------------------------------------------------------------

function text(className, content, x, y, size) {
  const node = svgElement('text', { class: className, x, y, 'font-size': size, 'dominant-baseline': 'central' });
  node.textContent = content;
  return node;
}

export function renderTitleBlock(e) {
  const g = svgElement('g', { class: 'title-block', transform: `translate(${e.at.x} ${e.at.y})` });
  const size = blockSize(e);
  const { labelWidth, rowHeight, padding, labelSize, valueSize } = LAYOUT;

  g.append(
    svgElement('rect', { class: 'title-block__frame', x: 0, y: 0, width: size.x, height: size.y, ...NON_SCALING }),
    svgLine('title-block__rule', { x: labelWidth, y: 0 }, { x: labelWidth, y: size.y }),
  );
  FIELDS.forEach(({ id, label }, i) => {
    const y = rowHeight * (i + 0.5);
    if (i > 0) g.append(svgLine('title-block__rule', { x: 0, y: rowHeight * i }, { x: size.x, y: rowHeight * i }));
    g.append(
      text('title-block__label', label, padding, y, labelSize),
      text(`title-block__value title-block__value--${id}`, e[id] || '—', labelWidth + padding, y, valueSize),
    );
  });
  return g;
}

// --- Définition pour le noyau ------------------------------------------------

/** @type {import('../../core/model/elementTypes.js').ElementType} */
export const titleBlockType = {
  type: TITLE_BLOCK,
  layer: 70, // par-dessus tout le plan
  hitPriority: 2,
  isValid: (e) => isPoint(e.at) && isText(e.project) && isText(e.address),
  distance: blockDistance,
  render: renderTitleBlock,
};

/**
 * Outil Cartouche : un clic pose le cadre avec le nom et l'adresse saisis
 * dans le ruban ; un clic sur un cartouche existant le modifie.
 * @type {import('../../core/tools/registry.js').Tool}
 */
export const titleBlockTool = {
  id: 'title-block',
  label: 'Cartouche',
  key: 'KeyH',
  keyLabel: 'H',
  hint: 'Cliquer pour poser le cartouche (coin supérieur gauche) · cliquer sur un cartouche pour le modifier',
  snaps: true,
  options: [
    { kind: 'text', id: 'project', label: 'Projet', default: '', placeholder: 'Nom du projet', maxLength: FIELD_MAX },
    { kind: 'text', id: 'address', label: 'Adresse', default: '', placeholder: 'Adresse', maxLength: FIELD_MAX },
  ],

  click({ doc, input, options, tolerance, commit, ask }) {
    const existing = blockAt(doc, input.raw, tolerance);
    if (existing) {
      if (ask) commit(editTitleBlock(doc, existing, ask));
      return;
    }
    commit(addTitleBlock(doc, { at: input.point, project: options.project, address: options.address }));
  },

  preview({ doc, input, options, tolerance }) {
    if (blockAt(doc, input.raw, tolerance)) return null;
    return {
      elements: [
        {
          type: TITLE_BLOCK,
          at: input.point,
          project: cleanText(options.project),
          address: cleanText(options.address),
        },
      ],
    };
  },

  highlight: ({ doc, input, tolerance }) => blockAt(doc, input.raw, tolerance)?.id ?? null,
};
