/**
 * Blocs de contrôle : sondes, thermostats, boîtes à volume variable (VAV),
 * volets, contrôleurs, et le câblage qui les relie.
 *
 * Ce module ne touche pas au DOM : modèle, numérotation et géométrie
 * seulement (le dessin est dans render.js).
 *
 * Toutes les longueurs sont en millimètres. Un bloc est posé en `at` (son
 * centre) avec une rotation en degrés (0, 90, 180 ou 270), sens horaire à
 * l'écran (axe Y vers le bas).
 *
 * @typedef {{ x: number, y: number }} Point
 * @typedef {0 | 90 | 180 | 270} Rotation
 *
 * @typedef {{ id: number, type: 'sensor', at: Point, kind: SensorKind, tag: string }} Sensor
 * @typedef {{ id: number, type: 'thermostat', at: Point, tag: string }} Thermostat
 * @typedef {{
 *   id: number, type: 'vav', at: Point, rotation: Rotation,
 *   inlet: number,             // diamètre de l'entrée (mm)
 *   reheat: ReheatKind,        // serpentin de réchauffage
 *   tag: string,
 * }} Vav
 * @typedef {{
 *   id: number, type: 'damper', at: Point, rotation: Rotation,
 *   kind: DamperKind,
 *   width: number,             // largeur du conduit traversé (mm)
 *   tag: string,
 * }} Damper
 * @typedef {{ id: number, type: 'controller', at: Point, tag: string }} Controller
 * @typedef {{ id: number, type: 'control-wire', a: Point, b: Point, kind?: WireKind }} ControlWire
 *           (kind absent : câble tracé avant la distinction 24 V / com)
 */

import { projectOnSegment, samePoint } from '../../core/geometry/segment.js';
import { addElement } from '../../core/model/document.js';
import { DEFAULT_STATUS, isOptionalStatus } from '../../core/model/status.js';
import { isPoint, isPositive } from '../../core/model/validate.js';

export const CtrlType = Object.freeze({
  SENSOR: 'sensor',
  THERMOSTAT: 'thermostat',
  VAV: 'vav',
  DAMPER: 'damper',
  CONTROLLER: 'controller',
  WIRE: 'control-wire',
});

/**
 * Sortes de sondes. `prefix` sert à l'étiquette (T-1, HR-2…), `symbol` est
 * le texte dessiné dans le cercle.
 * @typedef {'temperature' | 'humidity' | 'co2' | 'pressure' | 'occupancy'} SensorKind
 */
export const SENSOR_KINDS = {
  temperature: { label: 'Température', prefix: 'T', symbol: 'T' },
  humidity: { label: 'Humidité', prefix: 'HR', symbol: 'HR' },
  co2: { label: 'CO₂', prefix: 'CO2', symbol: 'CO₂' },
  pressure: { label: 'Pression diff.', prefix: 'PD', symbol: 'ΔP' },
  occupancy: { label: 'Occupation', prefix: 'OCC', symbol: 'OCC' },
};

/** @typedef {'balancing' | 'motorized' | 'backdraft' | 'fire'} DamperKind */
export const DAMPER_KINDS = {
  balancing: { label: 'Balancement', prefix: 'VB' },
  motorized: { label: 'Motorisé', prefix: 'VM' },
  backdraft: { label: 'Antiretour', prefix: 'VAR' },
  fire: { label: 'Coupe-feu', prefix: 'VCF' },
};

/** @typedef {'none' | 'electric' | 'hydronic'} ReheatKind */
export const REHEAT_KINDS = {
  none: { label: 'Aucun' },
  electric: { label: 'Électrique' },
  hydronic: { label: 'Eau chaude' },
};

/**
 * Sortes de câblage. `mark` est le texte inscrit sur le câble au plan.
 * @typedef {'24v' | 'com'} WireKind
 */
export const WIRE_KINDS = {
  '24v': { label: '24 V', mark: '24V' },
  com: { label: 'Communication', mark: 'COM' },
};

export const ROTATIONS = [0, 90, 180, 270];

export const TAG_PREFIX = {
  [CtrlType.THERMOSTAT]: 'TH',
  [CtrlType.VAV]: 'VAV',
  [CtrlType.CONTROLLER]: 'CTL',
};

// --- Tailles des symboles (mm, à l'échelle du plan) -------------------------

/** Rayon d'une sonde : un cercle d'environ 12 po. */
export const SENSOR_RADIUS = 150;
/** Demi-côté d'un thermostat (carré). */
export const THERMOSTAT_HALF = 150;
/** Demi-dimensions d'un contrôleur (rectangle). */
export const CONTROLLER_HALF = { x: 300, y: 200 };
/** Longueur du caisson d'une VAV et de son manchon d'entrée. */
export const VAV_BODY_LENGTH = 900;
export const VAV_INLET_LENGTH = 300;

/** Demi-dimensions du caisson d'une VAV, selon le diamètre d'entrée. */
export function vavBodyHalf(inlet) {
  return { x: VAV_BODY_LENGTH / 2, y: Math.max(225, inlet * 0.9) };
}

// --- Étiquettes ------------------------------------------------------------

/** Préfixe d'étiquette d'un bloc (ou d'un bloc à créer). */
export function tagPrefix(element) {
  switch (element.type) {
    case CtrlType.SENSOR:
      return SENSOR_KINDS[element.kind]?.prefix ?? 'S';
    case CtrlType.DAMPER:
      return DAMPER_KINDS[element.kind]?.prefix ?? 'V';
    default:
      return TAG_PREFIX[element.type] ?? null;
  }
}

/**
 * Prochaine étiquette libre pour un préfixe : un de plus que le plus grand
 * numéro existant (les trous laissés par une suppression ne sont pas
 * réutilisés, pour ne pas confondre deux blocs sur des versions du plan).
 */
export function nextTag(doc, prefix) {
  const pattern = new RegExp(`^${prefix}-(\\d+)$`);
  let max = 0;
  for (const e of doc.elements) {
    const match = typeof e.tag === 'string' ? pattern.exec(e.tag) : null;
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `${prefix}-${max + 1}`;
}

// --- Création --------------------------------------------------------------

/**
 * Ajoute un bloc de contrôle ; son étiquette est numérotée automatiquement
 * si elle n'est pas fournie.
 * @param {object} doc
 * @param {{ type: string } & Record<string, unknown>} fields
 */
export function addDevice(doc, fields) {
  const tag = fields.tag ?? nextTag(doc, tagPrefix(fields));
  return addElement(doc, { ...fields, at: { ...fields.at }, tag });
}

/** Ajoute un segment de câblage. Un segment de longueur nulle est ignoré. */
export function addWire(doc, a, b, kind = '24v', status = DEFAULT_STATUS) {
  if (samePoint(a, b)) return doc;
  return addElement(doc, { type: CtrlType.WIRE, a: { ...a }, b: { ...b }, kind, status });
}

// --- Géométrie -------------------------------------------------------------

/** Point p exprimé dans le repère local d'un bloc (centre à l'origine). */
export function toLocal(p, at, rotation = 0) {
  const dx = p.x - at.x;
  const dy = p.y - at.y;
  const r = (-rotation * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
}

/** Point local d'un bloc exprimé en coordonnées monde. */
export function toWorld(local, at, rotation = 0) {
  const r = (rotation * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return { x: at.x + local.x * cos - local.y * sin, y: at.y + local.x * sin + local.y * cos };
}

/** Distance d'un point local à un rectangle centré (0 à l'intérieur). */
export function rectDistance(local, half) {
  const dx = Math.max(0, Math.abs(local.x) - half.x);
  const dy = Math.max(0, Math.abs(local.y) - half.y);
  return Math.hypot(dx, dy);
}

/** Distance de p à un bloc (0 à l'intérieur), pour la sélection. */
export function deviceDistance(e, p) {
  switch (e.type) {
    case CtrlType.SENSOR:
      return Math.max(0, Math.hypot(p.x - e.at.x, p.y - e.at.y) - SENSOR_RADIUS);
    case CtrlType.THERMOSTAT:
      return rectDistance(toLocal(p, e.at), { x: THERMOSTAT_HALF, y: THERMOSTAT_HALF });
    case CtrlType.CONTROLLER:
      return rectDistance(toLocal(p, e.at), CONTROLLER_HALF);
    case CtrlType.VAV: {
      const local = toLocal(p, e.at, e.rotation);
      const body = vavBodyHalf(e.inlet);
      // Le manchon d'entrée dépasse à gauche du caisson.
      const inlet = { x: local.x + body.x + VAV_INLET_LENGTH / 2, y: local.y };
      return Math.min(
        rectDistance(local, body),
        rectDistance(inlet, { x: VAV_INLET_LENGTH / 2, y: e.inlet / 2 }),
      );
    }
    case CtrlType.DAMPER:
      return rectDistance(toLocal(p, e.at, e.rotation), damperHalf(e));
    default:
      return Infinity;
  }
}

/** Demi-dimensions d'un volet : la largeur du conduit sur l'axe local y. */
export function damperHalf(e) {
  return { x: 60, y: e.width / 2 };
}

/** Distance de p à un segment de câblage. */
export const wireDistance = (e, p) => projectOnSegment(p, e.a, e.b).distance;

/** Points d'accrochage : le centre du bloc (pour y brancher le câblage). */
export const deviceSnapPoints = (e) => [e.at];

/**
 * Point d'accrochage de l'entrée d'une VAV (bout du manchon) : pour y
 * raccorder un conduit plus tard.
 */
export function vavInletPoint(e) {
  const body = vavBodyHalf(e.inlet);
  return toWorld({ x: -body.x - VAV_INLET_LENGTH, y: 0 }, e.at, e.rotation);
}

// --- Validation (données relues d'un fichier) --------------------------------

const isTag = (v) => typeof v === 'string' && v.length > 0 && v.length <= 32;
const isRotation = (v) => ROTATIONS.includes(v);

/** Champs propres à chaque type, sans le statut (facultatif, voir plus bas). */
const isValidOwnFields = {
  [CtrlType.SENSOR]: (e) => isPoint(e.at) && isTag(e.tag) && Object.hasOwn(SENSOR_KINDS, e.kind),
  [CtrlType.THERMOSTAT]: (e) => isPoint(e.at) && isTag(e.tag),
  [CtrlType.CONTROLLER]: (e) => isPoint(e.at) && isTag(e.tag),
  [CtrlType.VAV]: (e) =>
    isPoint(e.at) && isTag(e.tag) && isRotation(e.rotation) && isPositive(e.inlet) && Object.hasOwn(REHEAT_KINDS, e.reheat),
  [CtrlType.DAMPER]: (e) =>
    isPoint(e.at) && isTag(e.tag) && isRotation(e.rotation) && isPositive(e.width) && Object.hasOwn(DAMPER_KINDS, e.kind),
  [CtrlType.WIRE]: (e) =>
    isPoint(e.a) &&
    isPoint(e.b) &&
    !samePoint(e.a, e.b) &&
    (e.kind === undefined || Object.hasOwn(WIRE_KINDS, e.kind)),
};

/**
 * Validation des blocs et du câblage. Le statut (nouveau, existant,
 * démantelé) est absent des plans enregistrés avant son ajout.
 */
export const isValidDevice = Object.fromEntries(
  Object.entries(isValidOwnFields).map(([type, isValid]) => [
    type,
    (e) => isValid(e) && isOptionalStatus(e.status),
  ]),
);

