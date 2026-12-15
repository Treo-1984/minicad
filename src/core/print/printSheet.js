/**
 * Feuille d'impression : un SVG de 17 × 11 po, en millimètres de papier,
 * avec le cadre, le plan à l'échelle et le cartouche (projet, adresse,
 * échelle, date). Elle n'est visible qu'à l'impression (voir styles.css).
 */

import { elementFinder } from '../model/document.js';
import { buildPlanNodes } from '../view/planRenderer.js';
import { NON_SCALING, svgElement, svgLine } from '../view/svg.js';
import { planPlacement, SHEET } from './sheet.js';

const LABEL_SIZE = 2.4;
const VALUE_SIZE = 3.8;

/** Texte de cellule, resserré s'il dépasse la largeur disponible. */
function cellText(className, content, x, y, size, maxWidth) {
  const node = svgElement('text', {
    class: className,
    x,
    y,
    'font-size': size,
    'dominant-baseline': 'central',
  });
  node.textContent = content;
  if (content.length * size * 0.55 > maxWidth) {
    node.setAttribute('textLength', maxWidth);
    node.setAttribute('lengthAdjust', 'spacingAndGlyphs');
  }
  return node;
}

/**
 * Cartouche en bas à droite du cadre :
 *   Projet  | nom du projet      | Date    | 2026-12-15
 *   Adresse | adresse            | Échelle | 1/4" = 1'-0"
 */
function titleBlock(info, scaleLabel, date) {
  const { width, height, margin, titleHeight, titleWidth } = SHEET;
  const x0 = width - margin - titleWidth;
  const y0 = height - margin - titleHeight;
  const row = titleHeight / 2;
  const labelW = 18;
  const rightW = 62; // colonnes Date / Échelle
  const valueW = titleWidth - 2 * labelW - rightW;
  const xValue = x0 + labelW;
  const xRightLabel = x0 + labelW + valueW;
  const xRightValue = xRightLabel + labelW;

  const g = svgElement('g', { class: 'sheet__title' });
  g.append(
    svgElement('rect', { class: 'sheet__title-frame', x: x0, y: y0, width: titleWidth, height: titleHeight, ...NON_SCALING }),
    svgLine('sheet__rule', { x: x0, y: y0 + row }, { x: x0 + titleWidth, y: y0 + row }),
    ...[xValue, xRightLabel, xRightValue].map((x) =>
      svgLine('sheet__rule', { x, y: y0 }, { x, y: y0 + titleHeight }),
    ),
  );

  const rows = [
    ['Projet', info.project, 'Date', date, 'sheet__value sheet__value--project'],
    ['Adresse', info.address, 'Échelle', scaleLabel, 'sheet__value'],
  ];
  rows.forEach(([label, value, rightLabel, rightValue, valueClass], i) => {
    const y = y0 + row * (i + 0.5);
    g.append(
      cellText('sheet__label', label, x0 + 2.5, y, LABEL_SIZE, labelW - 4),
      cellText(valueClass, value || '—', xValue + 3, y, VALUE_SIZE, valueW - 6),
      cellText('sheet__label', rightLabel, xRightLabel + 2.5, y, LABEL_SIZE, labelW - 4),
      cellText('sheet__value', rightValue, xRightValue + 3, y, VALUE_SIZE, rightW - labelW - 6),
    );
  });
  return g;
}

/** Nom du projet suivi de la page imprimée (« Bureau 204 — Démolition »). */
const withPage = (info, page) =>
  page ? { ...info, project: info.project ? `${info.project} — ${page}` : page } : info;

/**
 * Construit la feuille dans container (remplace son contenu).
 * @param {HTMLElement} container
 * @param {object} sheet
 * @param {import('../model/document.js').PlanDocument} sheet.doc
 * @param {{ x: number, y: number, width: number, height: number }} sheet.bounds  étendue du plan (mm réels)
 * @param {{ label: string, ratio: number }} sheet.scale
 * @param {string} [sheet.page]  nom de la page, ajouté au nom du projet
 * @param {string} sheet.date
 */
export function renderPrintSheet(container, { doc, bounds, scale, date, page = '' }) {
  const { width, height, margin } = SHEET;
  const svg = svgElement('svg', {
    class: 'sheet',
    width: '17in',
    height: '11in',
    viewBox: `0 0 ${width} ${height}`,
  });

  // Le plan est découpé au cadre : rien ne déborde sur la marge.
  const clip = svgElement('clipPath', { id: 'sheet-clip' });
  clip.append(svgElement('rect', { x: margin, y: margin, width: width - 2 * margin, height: height - 2 * margin }));
  const defs = svgElement('defs');
  defs.append(clip);

  const { k, tx, ty } = planPlacement(bounds, scale.ratio);
  const plan = svgElement('g', { class: 'sheet__plan', transform: `matrix(${k} 0 0 ${k} ${tx} ${ty})` });
  plan.append(buildPlanNodes(doc.elements, elementFinder(doc.elements)));
  const clipped = svgElement('g', { 'clip-path': 'url(#sheet-clip)' });
  clipped.append(plan);

  svg.append(
    defs,
    clipped,
    svgElement('rect', {
      class: 'sheet__frame',
      x: margin,
      y: margin,
      width: width - 2 * margin,
      height: height - 2 * margin,
      ...NON_SCALING,
    }),
    titleBlock(withPage(doc.info ?? { project: '', address: '' }, page), scale.label, date),
  );
  container.replaceChildren(svg);
}
