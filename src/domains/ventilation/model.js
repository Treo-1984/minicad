/**
 * Éléments de ventilation : gaines (rectangulaires ou rondes), unités
 * (UTA, unités de toit…) et légende des statuts.
 *
 * Ce module ne touche pas au DOM : modèle, numérotation et géométrie
 * seulement (le dessin est dans render.js).
 *
 * Toutes les longueurs sont en millimètres.
 *
 * @typedef {{ x: number, y: number }} Point
 * @typedef {'new' | 'existing' | 'demolished'} Status
 * @typedef {'rect' | 'round'} DuctShape
 *
 * @typedef {{
 *   id: number, type: 'duct',
 *   points: Point[],        // axe de la gaine, au moins 2 points
 *   shape: DuctShape,
 *   width: number,          // largeur vue en plan (diamètre si ronde)
 *   height?: number,        // hauteur (rectangulaire seulement)
 *   status: Status,
 * }} Duct
 * @typedef {{
 *   id: number, type: 'air-unit', at: Point, rotation: 0 | 90 | 180 | 270,
 *   length: number,         // côté long (axe local x)
 *   depth: number,          // côté court (axe local y)
 *   name: string,           // texte inscrit dans l'unité (UTA-1, UT-2…)
 *   status: Status,
 * }} AirUnit
 * @typedef {{ id: number, type: 'vent-legend', at: Point }} Legend
 *           at : coin supérieur gauche du cadre
 */

import { projectOnSegment, samePoint } from '../../core/geometry/segment.js';
import { addElement } from '../../core/model/document.js';
import { isPoint, isPositive } from '../../core/model/validate.js';
import { MM_PER_INCH } from '../../core/units/units.js';

export const VentType = Object.freeze({
  DUCT: 'duct',
  UNIT: 'air-unit',
  LEGEND: 'vent-legend',
});

/**
 * Statut d'un élément, montré par le type de trait (voir la légende) :
 * nouveau en trait plein épais, existant en trait plein mince et gris,
 * démantelé en tirets.
 */
export const STATUSES = {
  new: { label: 'Nouveau' },
  existing: { label: 'Existant' },
  demolished: { label: 'Démantelé' },
};

export const DUCT_SHAPES = {
  rect: { label: 'Rectangulaire' },
  round: { label: 'Ronde' },
};

export const ROTATIONS = [0, 90, 180, 270];

/** Nom donné à une unité quand le champ Nom est laissé vide : UTA-1, UTA-2… */
export const UNIT_NAME_PREFIX = 'UTA';
export const UNIT_NAME_MAX = 32;

// --- Statut -----------------------------------------------------------------

export const isStatus = (v) => Object.hasOwn(STATUSES, v);

// --- Gaines -----------------------------------------------------------------

/** Demi-largeur d'une gaine vue en plan. */
export const ductHalf = (e) => e.width / 2;

function unit(a, b) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
}

const dot = (u, v) => u.x * v.x + u.y * v.y;
const cross = (u, v) => u.x * v.y - u.y * v.x;
const normal = (d) => ({ x: -d.y, y: d.x });
const add = (p, v, k = 1) => ({ x: p.x + v.x * k, y: p.y + v.y * k });

/**
 * Nettoie l'axe d'une gaine : retire les points répétés, et les points du
 * milieu d'un alignement (deux segments bout à bout dans le même sens n'en
 * font qu'un).
 */
export function cleanPoints(points) {
  const out = [];
  for (const p of points) {
    if (out.length > 0 && samePoint(out[out.length - 1], p, 0.5)) continue;
    if (out.length >= 2) {
      const a = out[out.length - 2];
      const b = out[out.length - 1];
      const d1 = unit(a, b);
      const d2 = unit(b, p);
      if (Math.abs(cross(d1, d2)) < 1e-9 && dot(d1, d2) > 0) {
        out[out.length - 1] = { ...p };
        continue;
      }
    }
    out.push({ ...p });
  }
  return out;
}

/** Champs de taille et de statut d'une gaine (sans son axe). */
export function ductSpec({ shape, width, height, status }) {
  return shape === 'rect' ? { shape, width, height, status } : { shape, width, status };
}

/** Deux gaines de mêmes forme, taille et statut (peuvent être prolongées l'une par l'autre). */
export const sameSpec = (a, b) =>
  a.shape === b.shape && a.width === b.width && a.status === b.status &&
  (a.shape !== 'rect' || a.height === b.height);

/** Ajoute une gaine. Retourne le même document si l'axe a moins de 2 points. */
export function addDuct(doc, points, spec) {
  const clean = cleanPoints(points);
  if (clean.length < 2) return doc;
  return addElement(doc, { type: VentType.DUCT, points: clean, ...ductSpec(spec) });
}

/** Distance de p à une gaine (0 à l'intérieur). */
export function ductDistance(e, p) {
  let best = Infinity;
  for (let i = 0; i < e.points.length - 1; i += 1) {
    best = Math.min(best, projectOnSegment(p, e.points[i], e.points[i + 1]).distance);
  }
  return Math.max(0, best - ductHalf(e));
}

/**
 * Embranchement : si `point` tombe sur l'axe d'une autre gaine, ailleurs
 * qu'à ses extrémités, et que la nouvelle gaine part en travers, le point
 * est reculé jusqu'à la paroi de cette gaine (la branche s'y raccorde au
 * lieu de la traverser).
 *
 * @param {object} doc
 * @param {Point} point  extrémité de la nouvelle gaine
 * @param {Point} toward point voisin sur la nouvelle gaine
 * @param {number | null} [excludeId] gaine à ignorer (celle qu'on trace)
 * @returns {Point | null} le point reculé, ou null s'il n'y a pas de raccord
 */
export function branchPoint(doc, point, toward, excludeId = null) {
  if (samePoint(point, toward)) return null;
  const dir = unit(point, toward);
  for (const host of doc.elements) {
    if (host.type !== VentType.DUCT || host.id === excludeId) continue;
    const ends = [host.points[0], host.points[host.points.length - 1]];
    if (ends.some((end) => samePoint(end, point, 1))) continue;
    for (let i = 0; i < host.points.length - 1; i += 1) {
      const a = host.points[i];
      const b = host.points[i + 1];
      if (projectOnSegment(point, a, b).distance > 1) continue;
      // Une gaine qui part dans l'axe de l'hôte n'est pas une branche.
      if (Math.abs(cross(unit(a, b), dir)) < 0.5) continue;
      return add(point, dir, ductHalf(host));
    }
  }
  return null;
}

/**
 * Gaine du plan qui se termine en `point` avec la même forme, la même
 * taille et le même statut : on la prolonge au lieu d'en créer une autre.
 * @returns {{ id: number, end: 'start' | 'end' } | null}
 */
export function ductEndingAt(doc, point, spec) {
  for (const e of doc.elements) {
    if (e.type !== VentType.DUCT || !sameSpec(e, spec)) continue;
    if (samePoint(e.points[e.points.length - 1], point, 0.5)) return { id: e.id, end: 'end' };
    if (samePoint(e.points[0], point, 0.5)) return { id: e.id, end: 'start' };
  }
  return null;
}

/** Inscription d'une gaine : 24×12 ou Ø10 (pouces, usuel en ventilation). */
export function ductLabel(e) {
  const inches = (mm) => {
    const v = Math.round((mm / MM_PER_INCH) * 2) / 2;
    return String(v);
  };
  return e.shape === 'rect' ? `${inches(e.width)}×${inches(e.height)}` : `Ø${inches(e.width)}`;
}

/** Rayon d'axe d'un coude rond, en diamètres (coude à grand rayon : 1,5 D). */
const ROUND_ELBOW_RADIUS = 1.5;

/**
 * Contour d'une gaine vue en plan : les deux parois (tracés SVG), les aubes
 * directrices des coudes rectangulaires à 90°, et où placer l'inscription.
 *
 * Les parois sont l'axe décalé d'une demi-largeur de chaque côté, en
 * onglet aux changements de direction (coude rectangulaire) ou en courbe
 * (coude rond à grand rayon).
 *
 * @param {Duct} e
 * @returns {{ walls: string[], vanes: string[], label: { at: Point, angle: number, size: number, text: string } }}
 */
export function ductOutline(e) {
  const pts = e.points;
  const h = ductHalf(e);
  const dirs = [];
  for (let i = 0; i < pts.length - 1; i += 1) dirs.push(unit(pts[i], pts[i + 1]));
  const lengths = dirs.map((_, i) => Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y));

  /** Coin en onglet au point k, sur la paroi de côté s (±1). */
  function miter(k, s) {
    const n1 = normal(dirs[k - 1]);
    const n2 = normal(dirs[k]);
    const denom = 1 + dot(n1, n2);
    if (denom < 0.05) return add(pts[k], n2, s * h); // demi-tour : pas d'onglet
    return add(pts[k], { x: n1.x + n2.x, y: n1.y + n2.y }, (s * h) / denom);
  }

  const fmt = (p) => `${round(p.x)} ${round(p.y)}`;

  function wall(s) {
    const first = add(pts[0], normal(dirs[0]), s * h);
    let d = `M${fmt(first)}`;
    for (let k = 1; k < pts.length - 1; k += 1) {
      const din = dirs[k - 1];
      const dout = dirs[k];
      const corner = miter(k, s);
      const turn = Math.acos(Math.max(-1, Math.min(1, dot(din, dout))));
      if (e.shape === 'round' && turn > 0.05 && 1 + dot(normal(din), normal(dout)) >= 0.05) {
        // Coude à rayon : on quitte l'axe avant le coin et on y revient après.
        const want = ROUND_ELBOW_RADIUS * e.width * Math.tan(turn / 2);
        const t = Math.min(want, lengths[k - 1] / 2, lengths[k] / 2);
        const a = add(add(pts[k], din, -t), normal(din), s * h);
        const b = add(add(pts[k], dout, t), normal(dout), s * h);
        d += `L${fmt(a)}Q${fmt(corner)} ${fmt(b)}`;
      } else {
        d += `L${fmt(corner)}`;
      }
    }
    const last = add(pts[pts.length - 1], normal(dirs[dirs.length - 1]), s * h);
    return `${d}L${fmt(last)}`;
  }

  const vanes = [];
  if (e.shape === 'rect') {
    for (let k = 1; k < pts.length - 1; k += 1) {
      const din = dirs[k - 1];
      const dout = dirs[k];
      if (Math.abs(dot(din, dout)) > 0.1) continue; // aubes aux coudes à 90° seulement
      const side = Math.sign(cross(din, dout)); // côté intérieur du coude
      const inner = miter(k, side);
      const outer = miter(k, -side);
      const r = h * 0.35;
      const sweep = side > 0 ? 1 : 0;
      for (const f of [0.3, 0.55, 0.8]) {
        const c = add(inner, { x: outer.x - inner.x, y: outer.y - inner.y }, f);
        const from = add(c, din, -r);
        const to = add(c, dout, r);
        vanes.push(`M${fmt(from)}A${round(r)} ${round(r)} 0 0 ${sweep} ${fmt(to)}`);
      }
    }
  }

  // Inscription au milieu du plus long segment, toujours lisible.
  let longest = 0;
  lengths.forEach((l, i) => {
    if (l > lengths[longest]) longest = i;
  });
  const a = pts[longest];
  const b = pts[longest + 1];
  let angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  if (angle <= -90) angle += 180;
  const label = {
    at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    angle: round(angle),
    size: Math.min(150, Math.max(50, e.width * 0.45)),
    text: ductLabel(e),
  };

  return { walls: [wall(1), wall(-1)], vanes, label };
}

const round = (v) => Math.round(v * 100) / 100;

// --- Unités -----------------------------------------------------------------

/**
 * Prochain nom libre pour un préfixe : un de plus que le plus grand numéro
 * existant (UTA-1, UTA-2…).
 */
export function nextUnitName(doc, prefix = UNIT_NAME_PREFIX) {
  const pattern = new RegExp(`^${prefix}-(\\d+)$`);
  let max = 0;
  for (const e of doc.elements) {
    const match = e.type === VentType.UNIT ? pattern.exec(e.name) : null;
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `${prefix}-${max + 1}`;
}

/** Nom nettoyé (espaces en trop, longueur maximale) ; '' si vide. */
export const cleanName = (name) => String(name ?? '').trim().slice(0, UNIT_NAME_MAX);

/** Ajoute une unité ; sans nom, elle est numérotée automatiquement. */
export function addUnit(doc, fields) {
  const name = cleanName(fields.name) || nextUnitName(doc);
  return addElement(doc, { ...fields, type: VentType.UNIT, at: { ...fields.at }, name });
}

/** Demi-dimensions d'une unité dans son repère local. */
export const unitHalf = (e) => ({ x: e.length / 2, y: e.depth / 2 });

/** Point p exprimé dans le repère local d'un bloc (centre à l'origine). */
export function toLocal(p, at, rotation = 0) {
  const dx = p.x - at.x;
  const dy = p.y - at.y;
  const r = (-rotation * Math.PI) / 180;
  return { x: dx * Math.cos(r) - dy * Math.sin(r), y: dx * Math.sin(r) + dy * Math.cos(r) };
}

/** Distance d'un point local à un rectangle centré (0 à l'intérieur). */
export function rectDistance(local, half) {
  const dx = Math.max(0, Math.abs(local.x) - half.x);
  const dy = Math.max(0, Math.abs(local.y) - half.y);
  return Math.hypot(dx, dy);
}

export const unitDistance = (e, p) => rectDistance(toLocal(p, e.at, e.rotation), unitHalf(e));

/** Unité sous le point p, à moins de tolerance (ou null). */
export function unitAt(doc, p, tolerance) {
  let best = null;
  let bestDistance = Infinity;
  for (const e of doc.elements) {
    if (e.type !== VentType.UNIT) continue;
    const d = unitDistance(e, p);
    if (d <= tolerance && d < bestDistance) {
      best = e;
      bestDistance = d;
    }
  }
  return best;
}

// --- Légende ----------------------------------------------------------------

/** Dimensions de la légende (mm, à l'échelle du plan). */
export const LEGEND = Object.freeze({
  width: 2700,
  titleHeight: 450,
  rowHeight: 400,
  padding: 150,
  sampleLength: 900,
  sampleGap: 120, // écart entre les deux traits de l'échantillon de gaine
});

export function legendSize() {
  const rows = Object.keys(STATUSES).length;
  return { x: LEGEND.width, y: LEGEND.titleHeight + rows * LEGEND.rowHeight + LEGEND.padding };
}

export function legendDistance(e, p) {
  const size = legendSize();
  const center = { x: e.at.x + size.x / 2, y: e.at.y + size.y / 2 };
  return rectDistance({ x: p.x - center.x, y: p.y - center.y }, { x: size.x / 2, y: size.y / 2 });
}

// --- Validation (données relues d'un fichier) --------------------------------

const isRotation = (v) => ROTATIONS.includes(v);
const isName = (v) => typeof v === 'string' && v.length > 0 && v.length <= UNIT_NAME_MAX;

function isDuctAxis(points) {
  if (!Array.isArray(points) || points.length < 2 || !points.every(isPoint)) return false;
  return points.every((p, i) => i === 0 || !samePoint(points[i - 1], p));
}

export const isValidVent = {
  [VentType.DUCT]: (e) =>
    isDuctAxis(e.points) &&
    Object.hasOwn(DUCT_SHAPES, e.shape) &&
    isPositive(e.width) &&
    (e.shape !== 'rect' || isPositive(e.height)) &&
    isStatus(e.status),
  [VentType.UNIT]: (e) =>
    isPoint(e.at) &&
    isRotation(e.rotation) &&
    isPositive(e.length) &&
    isPositive(e.depth) &&
    isName(e.name) &&
    isStatus(e.status),
  [VentType.LEGEND]: (e) => isPoint(e.at),
};
