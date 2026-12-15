/**
 * Dessin des éléments de ventilation (SVG, coordonnées monde en mm).
 *
 * Le statut (nouveau, existant, démantelé) est une classe CSS sur le
 * groupe : c'est la feuille de style qui choisit le type de trait, et la
 * légende réutilise exactement les mêmes classes.
 */

import { NON_SCALING, svgElement, svgLine } from '../../core/view/svg.js';
import { ductOutline, LEGEND, legendSize, STATUSES, unitHalf } from './model.js';

const NAME_SIZE = 200;
const LEGEND_TEXT_SIZE = 160;

const statusClass = (status) => `vent--${STATUSES[status] ? status : 'new'}`;

/** Texte centré en (x, y), tourné de angle degrés autour de ce point. */
function text(className, content, x, y, size, angle = 0) {
  const node = svgElement('text', {
    class: className,
    x,
    y,
    'font-size': size,
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
  });
  if (angle) node.setAttribute('transform', `rotate(${angle} ${x} ${y})`);
  node.textContent = content;
  return node;
}

/** Gaine : deux parois, aubes des coudes, et sa taille inscrite au milieu. */
export function renderDuct(e) {
  const g = svgElement('g', { class: `vent vent-duct ${statusClass(e.status)}` });
  const outline = ductOutline(e);
  for (const d of outline.walls) {
    g.append(svgElement('path', { class: 'vent__wall', d, ...NON_SCALING }));
  }
  for (const d of outline.vanes) {
    g.append(svgElement('path', { class: 'vent__vane', d, ...NON_SCALING }));
  }
  const { at, angle, size, text: content } = outline.label;
  g.append(text('vent__label', content, at.x, at.y, size, angle));
  return g;
}

/** Unité : rectangle avec son nom au centre, toujours à l'endroit. */
export function renderUnit(e) {
  const transform = `translate(${e.at.x} ${e.at.y})${e.rotation ? ` rotate(${e.rotation})` : ''}`;
  const g = svgElement('g', { class: `vent vent-unit ${statusClass(e.status)}`, transform });
  const half = unitHalf(e);
  g.append(
    svgElement('rect', {
      class: 'vent__body',
      x: -half.x,
      y: -half.y,
      width: half.x * 2,
      height: half.y * 2,
      ...NON_SCALING,
    }),
    text('vent__name', e.name, 0, 0, Math.min(NAME_SIZE, half.y * 0.8), -e.rotation),
  );
  return g;
}

/**
 * Légende : un échantillon de gaine (deux traits) par statut, dessiné avec
 * les mêmes classes que les éléments du plan.
 */
export function renderLegend(e) {
  const g = svgElement('g', { class: 'vent-legend', transform: `translate(${e.at.x} ${e.at.y})` });
  const size = legendSize();
  const { padding, titleHeight, rowHeight, sampleLength, sampleGap } = LEGEND;

  g.append(
    svgElement('rect', {
      class: 'vent-legend__frame',
      x: 0,
      y: 0,
      width: size.x,
      height: size.y,
      ...NON_SCALING,
    }),
    text('vent-legend__title', 'Légende', size.x / 2, titleHeight / 2 + padding / 3, LEGEND_TEXT_SIZE * 1.15),
  );

  Object.entries(STATUSES).forEach(([status, { label }], i) => {
    const y = titleHeight + rowHeight * (i + 0.5);
    const row = svgElement('g', { class: `vent ${statusClass(status)}` });
    const x0 = padding;
    const x1 = padding + sampleLength;
    row.append(
      svgLine('vent__wall', { x: x0, y: y - sampleGap / 2 }, { x: x1, y: y - sampleGap / 2 }),
      svgLine('vent__wall', { x: x0, y: y + sampleGap / 2 }, { x: x1, y: y + sampleGap / 2 }),
    );
    const caption = text('vent-legend__text', label, 0, y, LEGEND_TEXT_SIZE);
    caption.setAttribute('x', x1 + padding);
    caption.setAttribute('text-anchor', 'start');
    g.append(row, caption);
  });
  return g;
}
