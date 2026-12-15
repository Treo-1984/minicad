/**
 * Dessin des annotations (SVG, coordonnées monde en mm).
 *
 * Chaque ligne est centrée verticalement dans sa « case » d'interligne, ce
 * qui garde le dessin en accord avec le cadre estimé dans model.js (sélection
 * à la gomme, éditeur de texte).
 */

import { NON_SCALING, svgElement, svgLine, svgPoints } from '../../core/view/svg.js';
import { editingNumbers, LINE_HEIGHT, leaderLayout, noteRefHexagon, notesLayout, textLines } from './model.js';

/**
 * Bloc de lignes : la première ligne occupe [top, top + interligne].
 * @param {string[]} lines
 */
function textBlock(className, lines, x, top, size, align, extra = {}) {
  const node = svgElement('text', {
    class: className,
    x,
    'font-size': size,
    'text-anchor': align,
    'dominant-baseline': 'central',
    'stroke-width': size * 0.25, // halo blanc qui coupe les traits sous le texte
    ...extra,
  });
  lines.forEach((line, i) => {
    const tspan = svgElement('tspan', { x, y: top + size * LINE_HEIGHT * (i + 0.5) });
    // Une ligne vide garde sa hauteur grâce à une espace insécable.
    tspan.textContent = line === '' ? ' ' : line;
    node.append(tspan);
  });
  return node;
}

export function renderText(e) {
  const g = svgElement('g', { class: 'annot annot-text' });
  if (e.rotation) g.setAttribute('transform', `rotate(${e.rotation} ${e.at.x} ${e.at.y})`);
  const extra = e.bold ? { 'font-weight': 700 } : {};
  g.append(textBlock('annot__text', textLines(e.text), e.at.x, e.at.y, e.size, e.align, extra));
  return g;
}

export function renderLeader(e) {
  const layout = leaderLayout(e);
  const g = svgElement('g', { class: 'annot annot-leader' });
  g.append(
    svgLine('annot__line', e.tip, e.at),
    svgLine('annot__line', e.at, layout.landingEnd),
    svgElement('polygon', { class: 'annot__arrow', points: svgPoints(layout.arrow) }),
    textBlock('annot__text', textLines(e.text), layout.textAt.x, layout.textAt.y, e.size, layout.align),
  );
  return g;
}

export function renderNotes(e) {
  const { padding, titleHeight, gutter, rows, width, height } = notesLayout(e);
  const g = svgElement('g', { class: 'annot annot-notes', transform: `translate(${e.at.x} ${e.at.y})` });
  g.append(svgElement('rect', { class: 'annot__frame', x: 0, y: 0, width, height, ...NON_SCALING }));
  if (e.title) {
    const titleSize = e.size * 1.25;
    g.append(
      textBlock('annot__text annot__title', [e.title], padding, padding * 0.6, titleSize, 'start', {
        'font-weight': 700,
      }),
    );
  }
  const top = padding * 0.6 + titleHeight;
  // Pendant la saisie (aperçu), seuls les numéros sont dessinés : le texte
  // est dans l'éditeur posé juste à côté.
  if (e.editing) {
    g.append(textBlock('annot__text', editingNumbers(e.text), padding, top, e.size, 'start'));
    return g;
  }
  // Numéros dans leur colonne, texte aligné à droite de celle-ci (une note
  // qui passe à la ligne garde son retrait).
  g.append(
    textBlock('annot__text', rows.map((r) => r.number), padding, top, e.size, 'start'),
    textBlock('annot__text', rows.map((r) => r.text), padding + gutter, top, e.size, 'start'),
  );
  return g;
}

/** Repère de note : hexagone portant le numéro de la note. */
export function renderNoteRef(e) {
  const g = svgElement('g', { class: 'annot annot-note-ref' });
  g.append(
    svgElement('polygon', { class: 'annot__frame', points: svgPoints(noteRefHexagon(e)), ...NON_SCALING }),
    textBlock('annot__text annot__ref-number', [String(e.number)], e.at.x, e.at.y - (e.size * LINE_HEIGHT) / 2, e.size, 'middle', {
      'font-weight': 700,
    }),
  );
  return g;
}
