/**
 * Mise en page d'impression : feuille 11×17 (tabloïd) en paysage, échelles
 * normalisées et placement du plan. Fonctions pures, testées ; le dessin
 * de la feuille est dans printSheet.js.
 *
 * Sur la feuille, les longueurs sont en millimètres de papier ; sur le
 * plan, en millimètres réels. Une échelle est un rapport réel / papier
 * (1/4" = 1'-0" → 48).
 */

import { UnitSystem } from '../units/units.js';

const IN = 25.4;

/** Feuille 11×17 en paysage et ses zones (mm de papier). */
export const SHEET = Object.freeze({
  width: 17 * IN,
  height: 11 * IN,
  margin: 10, //       bord de la feuille → cadre
  padding: 8, //       cadre → dessin
  titleHeight: 26, //  hauteur du cartouche, en bas du cadre
  titleWidth: 200,
});

/** Échelle d'ingénieur (1" = 10'-0"…) : au choix seulement, jamais automatique. */
const engineering = (feet) => ({ label: `1" = ${feet}'-0"`, ratio: feet * 12, auto: false });

/** Échelles métriques ; celles hors de « auto » ne sont qu'au choix. */
const metric = (ratios, auto) => ratios.map((ratio) => ({ label: `1:${ratio}`, ratio, auto }));

const byRatio = (a, b) => a.ratio - b.ratio;

/**
 * Échelles proposées, de la plus grande à la plus petite. Le choix
 * automatique ne retient que les échelles d'architecture usuelles
 * (auto ≠ false) ; les autres (détails, ingénieur…) se choisissent à la main.
 */
export const SCALES = {
  [UnitSystem.IMPERIAL]: [
    { label: '3" = 1\'-0"', ratio: 4, auto: false },
    { label: '1 1/2" = 1\'-0"', ratio: 8, auto: false },
    { label: '1" = 1\'-0"', ratio: 12 },
    { label: '3/4" = 1\'-0"', ratio: 16 },
    { label: '1/2" = 1\'-0"', ratio: 24 },
    { label: '3/8" = 1\'-0"', ratio: 32 },
    { label: '1/4" = 1\'-0"', ratio: 48 },
    { label: '3/16" = 1\'-0"', ratio: 64 },
    { label: '1/8" = 1\'-0"', ratio: 96 },
    { label: '3/32" = 1\'-0"', ratio: 128 },
    { label: '1/16" = 1\'-0"', ratio: 192 },
    { label: '1/32" = 1\'-0"', ratio: 384 },
    { label: '1/64" = 1\'-0"', ratio: 768, auto: false },
    ...[10, 20, 30, 40, 50, 60, 100].map(engineering),
  ].sort(byRatio),
  [UnitSystem.METRIC]: [
    ...metric([20, 25, 50, 75, 100, 125, 200, 250, 500, 1000], true),
    ...metric([1, 2, 5, 10, 15, 30, 40, 150, 300, 400, 750, 1500, 2000], false),
  ].sort(byRatio),
};

/** Zone où le plan est dessiné : le cadre, moins le cartouche et une marge. */
export function drawingArea() {
  const { width, height, margin, padding, titleHeight } = SHEET;
  return {
    x: margin + padding,
    y: margin + padding,
    width: width - 2 * (margin + padding),
    height: height - 2 * (margin + padding) - titleHeight,
  };
}

/** Le plan (rectangle en mm réels) tient-il dans la zone de dessin à cette échelle ? */
export function fits(bounds, ratio, area = drawingArea()) {
  return bounds.width / ratio <= area.width && bounds.height / ratio <= area.height;
}

/**
 * Plus grande échelle normalisée à laquelle tout le plan tient sur la
 * feuille ; la plus petite échelle si aucune ne convient.
 * @returns {{ label: string, ratio: number, fits: boolean }}
 */
export function chooseScale(bounds, unitSystem, area = drawingArea()) {
  const scales = (SCALES[unitSystem] ?? SCALES[UnitSystem.IMPERIAL]).filter((s) => s.auto !== false);
  const found = scales.find((s) => fits(bounds, s.ratio, area));
  return found ? { ...found, fits: true } : { ...scales[scales.length - 1], fits: false };
}

/**
 * Transformation qui place le plan, centré, dans la zone de dessin.
 * @returns {{ k: number, tx: number, ty: number }}  papier = réel × k + t
 */
export function planPlacement(bounds, ratio, area = drawingArea()) {
  const k = 1 / ratio;
  return {
    k,
    tx: area.x + area.width / 2 - (bounds.x + bounds.width / 2) * k,
    ty: area.y + area.height / 2 - (bounds.y + bounds.height / 2) * k,
  };
}

/** Date du jour au format AAAA-MM-JJ. */
export function formatDate(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
