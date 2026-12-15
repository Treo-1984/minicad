/**
 * Annotations : texte libre, annotation fléchée et bloc de notes.
 *
 * Ce module ne touche pas au DOM : modèle, nettoyage du texte et géométrie
 * seulement (le dessin est dans render.js).
 *
 * Toutes les longueurs sont en millimètres, à l'échelle du plan : un texte
 * de 6" garde la même taille par rapport aux murs, quel que soit le zoom.
 *
 * @typedef {{ x: number, y: number }} Point
 * @typedef {'start' | 'middle' | 'end'} Align
 *
 * @typedef {{
 *   id: number, type: 'text',
 *   at: Point,              // point d'ancrage : haut de la première ligne
 *   text: string,           // peut contenir plusieurs lignes (\n)
 *   size: number,           // hauteur des caractères
 *   align: Align,           // ancrage à gauche, au centre ou à droite
 *   rotation: 0 | 90 | 180 | 270,
 *   bold: boolean,
 * }} TextNote
 * @typedef {{
 *   id: number, type: 'leader',
 *   tip: Point,             // pointe de la flèche (sur l'objet annoté)
 *   at: Point,              // coude : le texte part de là
 *   text: string,
 *   size: number,
 * }} Leader
 * @typedef {{
 *   id: number, type: 'notes',
 *   at: Point,              // coin supérieur gauche du cadre
 *   title: string,          // « NOTES »
 *   text: string,           // une note par ligne, numérotées au dessin
 *   width?: number,         // largeur du cadre ; le texte passe à la ligne
 *   size: number,
 * }} NotesBlock
 * @typedef {{
 *   id: number, type: 'note-ref',
 *   at: Point,              // centre de l'hexagone
 *   notesId: number,        // bloc de notes auquel il renvoie
 *   number: number,         // numéro de la note (1, 2…)
 *   size: number,           // hauteur du chiffre
 * }} NoteRef  repère de note : le numéro d'une note, posé sur le plan
 */

import { projectOnSegment } from '../../core/geometry/segment.js';
import { addElement } from '../../core/model/document.js';
import { isId, isPoint, isPositive } from '../../core/model/validate.js';

export const AnnotType = Object.freeze({
  TEXT: 'text',
  LEADER: 'leader',
  NOTES: 'notes',
  NOTE_REF: 'note-ref',
});

/** Plus grand numéro de note accepté sur un repère. */
export const NOTE_NUMBER_MAX = 999;

export const ALIGNS = {
  start: { label: 'Gauche' },
  middle: { label: 'Centre' },
  end: { label: 'Droite' },
};

export const ROTATIONS = [0, 90, 180, 270];

/** Interligne, en multiple de la hauteur du texte. */
export const LINE_HEIGHT = 1.4;
/** Largeur moyenne d'un caractère, en multiple de la hauteur (estimation). */
export const CHAR_WIDTH = 0.6;

export const TEXT_MAX = 2000;
export const LINES_MAX = 60;
export const TITLE_MAX = 40;
export const DEFAULT_NOTES_TITLE = 'NOTES';

const isAlign = (v) => Object.hasOwn(ALIGNS, v);
const isRotation = (v) => ROTATIONS.includes(v);
const isText = (v) => typeof v === 'string' && v.length > 0 && v.length <= TEXT_MAX;

// --- Texte ------------------------------------------------------------------

/**
 * Nettoie un texte saisi : fins de ligne uniformes, espaces de fin de ligne
 * retirés, lignes vides au début et à la fin retirées, longueur limitée.
 * Retourne '' s'il ne reste rien.
 */
export function cleanText(value) {
  if (typeof value !== 'string') return '';
  const lines = value
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '    ')
    .split('\n')
    .map((line) => line.replace(/\s+$/u, ''))
    .slice(0, LINES_MAX);
  while (lines.length > 0 && lines[0].trim() === '') lines.shift();
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n').slice(0, TEXT_MAX);
}

/** Titre de bloc de notes nettoyé (une seule ligne). */
export const cleanTitle = (value) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX) : '';

export const textLines = (text) => text.split('\n');

/** Lignes d'un bloc de notes, numérotées ; les lignes vides restent vides. */
export function numberedNotes(text) {
  let n = 0;
  return textLines(text).map((line) => {
    if (line.trim() === '') return '';
    n += 1;
    return `${n}. ${line.trim()}`;
  });
}

/**
 * Numéros d'un bloc pendant la saisie, ligne par ligne : comme au dessin,
 * mais la dernière ligne, même vide, porte déjà son numéro (la note que
 * l'on commence après Entrée).
 */
export function editingNumbers(text) {
  const lines = textLines(text);
  let n = 0;
  return lines.map((line, i) => {
    if (line.trim() === '' && i < lines.length - 1) return '';
    n += 1;
    return `${n}.`;
  });
}

/** Taille estimée d'un bloc de lignes (sans le DOM). */
export function blockSize(lines, size) {
  const longest = Math.max(1, ...lines.map((l) => [...l].length));
  return { x: longest * size * CHAR_WIDTH, y: lines.length * size * LINE_HEIGHT };
}

// --- Création -----------------------------------------------------------------

/** Ajoute un texte libre ; un texte vide est ignoré. */
export function addText(doc, { at, text, size, align = 'start', rotation = 0, bold = false }) {
  const clean = cleanText(text);
  if (!clean || !(size > 0)) return doc;
  return addElement(doc, {
    type: AnnotType.TEXT,
    at: { ...at },
    text: clean,
    size,
    align: isAlign(align) ? align : 'start',
    rotation: isRotation(rotation) ? rotation : 0,
    bold: bold === true,
  });
}

/** Ajoute une annotation fléchée ; un texte vide est ignoré. */
export function addLeader(doc, { tip, at, text, size }) {
  const clean = cleanText(text);
  if (!clean || !(size > 0)) return doc;
  return addElement(doc, { type: AnnotType.LEADER, tip: { ...tip }, at: { ...at }, text: clean, size });
}

/** Ajoute un bloc de notes ; un bloc sans note est ignoré. */
export function addNotes(doc, { at, title, text, size }) {
  const clean = cleanText(text);
  if (!clean || !(size > 0)) return doc;
  return addElement(doc, {
    type: AnnotType.NOTES,
    at: { ...at },
    title: cleanTitle(title),
    text: clean,
    size,
  });
}

/**
 * Ajoute un repère de note (hexagone portant le numéro d'une note). Le bloc
 * de notes doit exister.
 */
export function addNoteRef(doc, { at, notesId, number, size }) {
  const notes = doc.elements.find((e) => e.id === notesId);
  if (notes?.type !== AnnotType.NOTES || !isNoteNumber(number) || !(size > 0)) return doc;
  return addElement(doc, { type: AnnotType.NOTE_REF, at: { ...at }, notesId, number, size });
}

export const isNoteNumber = (v) => Number.isInteger(v) && v >= 1 && v <= NOTE_NUMBER_MAX;

// --- Validation (fichiers relus) ----------------------------------------------

export const isValidAnnotation = {
  [AnnotType.TEXT]: (e) =>
    isPoint(e.at) &&
    isText(e.text) &&
    isPositive(e.size) &&
    isAlign(e.align) &&
    isRotation(e.rotation) &&
    typeof e.bold === 'boolean',
  [AnnotType.LEADER]: (e) => isPoint(e.tip) && isPoint(e.at) && isText(e.text) && isPositive(e.size),
  [AnnotType.NOTES]: (e) =>
    isPoint(e.at) &&
    isText(e.text) &&
    isPositive(e.size) &&
    typeof e.title === 'string' &&
    e.title.length <= TITLE_MAX &&
    (e.width === undefined || isPositive(e.width)),
  [AnnotType.NOTE_REF]: (e) =>
    isPoint(e.at) && isId(e.notesId) && isNoteNumber(e.number) && isPositive(e.size),
};

// --- Géométrie ------------------------------------------------------------------

/** Distance de p à un rectangle {x0, y0, x1, y1} (0 à l'intérieur). */
function boxDistance(p, box) {
  const dx = Math.max(box.x0 - p.x, 0, p.x - box.x1);
  const dy = Math.max(box.y0 - p.y, 0, p.y - box.y1);
  return Math.hypot(dx, dy);
}

/** Exprime p dans le repère d'un texte (origine at, sans rotation). */
function toLocal(p, at, rotation) {
  const rad = (-rotation * Math.PI) / 180;
  const dx = p.x - at.x;
  const dy = p.y - at.y;
  return { x: dx * Math.cos(rad) - dy * Math.sin(rad), y: dx * Math.sin(rad) + dy * Math.cos(rad) };
}

/** Décalage horizontal du bord gauche d'un bloc selon son alignement. */
const alignShift = (align, width) => (align === 'middle' ? -width / 2 : align === 'end' ? -width : 0);

/** Cadre d'un texte libre dans son repère local (origine at). */
export function textBox(e) {
  const size = blockSize(textLines(e.text), e.size);
  const x0 = alignShift(e.align, size.x);
  return { x0, y0: 0, x1: x0 + size.x, y1: size.y };
}

export const textDistance = (e, p) => boxDistance(toLocal(p, e.at, e.rotation), textBox(e));

/**
 * Disposition d'une annotation fléchée : le texte part du coude, du côté
 * opposé à la flèche, centré verticalement sur le palier horizontal.
 */
export function leaderLayout(e) {
  const toRight = e.at.x >= e.tip.x;
  const landing = e.size * 1.2;
  const gap = e.size * 0.4;
  const end = { x: e.at.x + (toRight ? landing : -landing), y: e.at.y };
  const lines = textLines(e.text);
  const size = blockSize(lines, e.size);
  const textX = end.x + (toRight ? gap : -gap);
  const top = e.at.y - size.y / 2;
  const x0 = toRight ? textX : textX - size.x;
  return {
    landingEnd: end,
    align: toRight ? 'start' : 'end',
    textAt: { x: textX, y: top },
    box: { x0, y0: top, x1: x0 + size.x, y1: top + size.y },
    arrow: arrowHead(e.tip, e.at, e.size),
  };
}

/** Pointe de flèche pleine en tip, orientée depuis from. */
export function arrowHead(tip, from, size) {
  const length = size * 1.1;
  const half = size * 0.35;
  const d = Math.hypot(tip.x - from.x, tip.y - from.y) || 1;
  const u = { x: (tip.x - from.x) / d, y: (tip.y - from.y) / d };
  const base = { x: tip.x - u.x * length, y: tip.y - u.y * length };
  return [
    tip,
    { x: base.x - u.y * half, y: base.y + u.x * half },
    { x: base.x + u.y * half, y: base.y - u.x * half },
  ];
}

export function leaderDistance(e, p) {
  const layout = leaderLayout(e);
  return Math.min(
    projectOnSegment(p, e.tip, e.at).distance,
    projectOnSegment(p, e.at, layout.landingEnd).distance,
    boxDistance(p, layout.box),
  );
}

/** Nombre minimal de caractères par ligne d'un bloc de notes rétréci. */
export const NOTE_MIN_CHARS = 8;

/**
 * Coupe une note en lignes d'au plus maxChars caractères, entre les mots ;
 * un mot trop long est coupé lui-même.
 */
export function wrapLine(text, maxChars) {
  const length = (s) => [...s].length;
  if (!(maxChars >= 1) || length(text) <= maxChars) return [text];
  const rows = [];
  let row = '';
  for (let word of text.split(/\s+/)) {
    while (length(word) > maxChars) {
      if (row) rows.push(row);
      row = '';
      const chars = [...word];
      rows.push(chars.slice(0, maxChars).join(''));
      word = chars.slice(maxChars).join('');
    }
    if (!word) continue;
    if (!row) row = word;
    else if (length(row) + 1 + length(word) <= maxChars) row += ` ${word}`;
    else {
      rows.push(row);
      row = word;
    }
  }
  if (row) rows.push(row);
  return rows;
}

/**
 * Dimensions d'un bloc de notes (cadre, titre, marges) et ses rangées :
 * { number: '1.' | '', text, note: 1 | null }. Le numéro est dans une
 * colonne (gutter) ; le texte part à droite, aligné d'une rangée à l'autre.
 *
 * Avec une largeur (e.width), chaque note passe à la ligne pour tenir dans
 * le cadre : le bloc s'allonge vers le bas. Sans largeur, le cadre suit la
 * plus longue note.
 */
export function notesLayout(e) {
  const padding = e.size * 0.8;
  const titleHeight = e.title ? e.size * 1.25 * LINE_HEIGHT + padding * 0.5 : 0;
  const charWidth = e.size * CHAR_WIDTH;
  const gutter = (String(Math.max(1, noteCount(e))).length + 2) * charWidth;
  const titleWidth = e.title ? blockSize([e.title], e.size * 1.25).x : 0;
  const minWidth = Math.max(2 * padding + gutter + NOTE_MIN_CHARS * charWidth, titleWidth + 2 * padding);
  const fixed = e.width > 0 ? Math.max(e.width, minWidth) : null;
  const maxChars = fixed ? Math.floor((fixed - 2 * padding - gutter) / charWidth) : Infinity;

  const rows = [];
  let n = 0;
  for (const line of textLines(e.text)) {
    if (line.trim() === '') {
      rows.push({ number: '', text: '', note: null });
      continue;
    }
    n += 1;
    const note = n;
    wrapLine(line.trim(), maxChars).forEach((text, i) =>
      rows.push({ number: i === 0 ? `${note}.` : '', text, note }),
    );
  }

  const longest = Math.max(0, ...rows.map((r) => [...r.text].length));
  const width = fixed ?? Math.max(2 * padding + gutter + longest * charWidth, titleWidth + 2 * padding);
  const height = padding + titleHeight + rows.length * e.size * LINE_HEIGHT + padding * 0.6;
  return { padding, titleHeight, gutter, rows, width, height, minWidth };
}

/**
 * Haut-gauche du texte d'un bloc en cours de saisie : après la colonne des
 * numéros (« 1. », « 12. »…), là où le texte des notes est dessiné.
 */
export function notesEditAt(e) {
  const { padding, titleHeight } = notesLayout(e);
  const gutter = Math.max(...editingNumbers(e.text).map((s) => s.length)) + 1;
  return {
    x: e.at.x + padding + gutter * e.size * CHAR_WIDTH,
    y: e.at.y + padding * 0.6 + titleHeight,
  };
}

export function notesDistance(e, p) {
  const { width, height } = notesLayout(e);
  return boxDistance(p, { x0: e.at.x, y0: e.at.y, x1: e.at.x + width, y1: e.at.y + height });
}

/** Poignée de largeur d'un bloc de notes : milieu du bord droit. */
export function notesResizeHandle(e) {
  const { width, height } = notesLayout(e);
  return { x: e.at.x + width, y: e.at.y + height / 2 };
}

/** Nouvelle largeur d'un bloc dont le bord droit est amené en p. */
export function notesResize(e, p) {
  const { minWidth } = notesLayout(e);
  return { width: Math.round(Math.max(minWidth, p.x - e.at.x) * 100) / 100 };
}

/** Nombre de notes (lignes non vides) d'un bloc. */
export const noteCount = (e) => textLines(e.text).filter((l) => l.trim() !== '').length;

/**
 * Numéro de la note sous le point p dans un bloc de notes : celle de la
 * rangée visée, ou la note la plus proche si p tombe sur le titre, une
 * ligne vide ou la marge. null si le bloc n'a aucune note.
 */
export function noteNumberAt(e, p) {
  const { padding, titleHeight, rows } = notesLayout(e);
  const top = e.at.y + padding * 0.6 + titleHeight;
  const row = Math.floor((p.y - top) / (e.size * LINE_HEIGHT));
  const index = Math.min(rows.length - 1, Math.max(0, row));
  for (let k = 0; k < rows.length; k += 1) {
    const below = rows[index + k]?.note;
    if (below != null) return below;
    const above = rows[index - k]?.note;
    if (above != null) return above;
  }
  return null;
}

/** Rayon (centre au sommet) de l'hexagone d'un repère de note. */
export const noteRefRadius = (e) => e.size * (String(e.number).length > 1 ? 1.15 : 0.95);

/** Sommets de l'hexagone d'un repère (pointes à gauche et à droite). */
export function noteRefHexagon(e) {
  const r = noteRefRadius(e);
  return Array.from({ length: 6 }, (_, i) => {
    const a = (i * Math.PI) / 3;
    return { x: e.at.x + r * Math.cos(a), y: e.at.y + r * Math.sin(a) };
  });
}

export const noteRefDistance = (e, p) =>
  Math.max(0, Math.hypot(p.x - e.at.x, p.y - e.at.y) - noteRefRadius(e));

const DISTANCES = {
  [AnnotType.TEXT]: textDistance,
  [AnnotType.LEADER]: leaderDistance,
  [AnnotType.NOTES]: notesDistance,
};

export const isAnnotation = (e) => Object.hasOwn(DISTANCES, e?.type);

/** Annotation (de n'importe quel type) sous le point p, ou null. */
export function annotationAt(doc, p, tolerance) {
  let best = null;
  let bestDistance = Infinity;
  for (const e of doc.elements) {
    if (!isAnnotation(e)) continue;
    const d = DISTANCES[e.type](e, p);
    if (d <= tolerance && d < bestDistance) {
      best = e;
      bestDistance = d;
    }
  }
  return best;
}
