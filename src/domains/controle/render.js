/**
 * Dessin des blocs de contrôle (SVG, coordonnées monde en mm).
 *
 * Chaque bloc est dessiné autour de l'origine puis placé par une
 * transformation (translation + rotation). Les textes sont contre-pivotés
 * pour rester lisibles.
 */

import { statusClass } from '../../core/model/status.js';
import { NON_SCALING, svgElement, svgLine } from '../../core/view/svg.js';
import {
  CONTROLLER_HALF,
  damperHalf,
  SENSOR_KINDS,
  SENSOR_RADIUS,
  THERMOSTAT_HALF,
  VAV_INLET_LENGTH,
  vavBodyHalf,
  WIRE_KINDS,
} from './devices.js';

/** Taille des textes (mm à l'échelle du plan). */
const SYMBOL_SIZE = 110;
const TAG_SIZE = 90;

function placed(className, e, rotation = 0) {
  const transform = `translate(${e.at.x} ${e.at.y})${rotation ? ` rotate(${rotation})` : ''}`;
  return svgElement('g', { class: `ctrl ${className} ${statusClass(e)}`, transform });
}

/** Texte centré en (x, y), toujours à l'endroit malgré la rotation du bloc. */
function text(className, content, x, y, size, rotation = 0) {
  const node = svgElement('text', {
    class: className,
    x,
    y,
    'font-size': size,
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
  });
  if (rotation) node.setAttribute('transform', `rotate(${-rotation} ${x} ${y})`);
  node.textContent = content;
  return node;
}

/** Étiquette (T-1, VAV-3…) posée sous le bloc, dans le repère monde. */
function tagLabel(tag, belowLocalY, rotation) {
  // Sous le bloc à l'écran : on place l'étiquette après contre-rotation.
  const r = (-rotation * Math.PI) / 180;
  const x = -Math.sin(r) * belowLocalY;
  const y = Math.cos(r) * belowLocalY;
  return text('ctrl__tag', tag, x, y, TAG_SIZE, rotation);
}

function rect(className, half) {
  return svgElement('rect', {
    class: className,
    x: -half.x,
    y: -half.y,
    width: half.x * 2,
    height: half.y * 2,
    ...NON_SCALING,
  });
}

export function renderSensor(e) {
  const g = placed('ctrl--sensor', e);
  g.append(
    svgElement('circle', { class: 'ctrl__body', r: SENSOR_RADIUS, ...NON_SCALING }),
    text('ctrl__symbol', SENSOR_KINDS[e.kind]?.symbol ?? '?', 0, 0, SYMBOL_SIZE),
    tagLabel(e.tag, SENSOR_RADIUS + TAG_SIZE, 0),
  );
  return g;
}

export function renderThermostat(e) {
  const g = placed('ctrl--thermostat', e);
  const half = { x: THERMOSTAT_HALF, y: THERMOSTAT_HALF };
  g.append(
    rect('ctrl__body', half),
    text('ctrl__symbol', 'TH', 0, 0, SYMBOL_SIZE),
    tagLabel(e.tag, THERMOSTAT_HALF + TAG_SIZE, 0),
  );
  return g;
}

export function renderController(e) {
  const g = placed('ctrl--controller', e);
  g.append(
    rect('ctrl__body ctrl__body--controller', CONTROLLER_HALF),
    text('ctrl__symbol', 'DDC', 0, 0, SYMBOL_SIZE),
    tagLabel(e.tag, CONTROLLER_HALF.y + TAG_SIZE, 0),
  );
  return g;
}

/**
 * VAV : caisson rectangulaire, manchon d'entrée à gauche (repère local),
 * volet interne en diagonale, et serpentin de réchauffage à la sortie.
 */
export function renderVav(e) {
  const g = placed('ctrl--vav', e, e.rotation);
  const body = vavBodyHalf(e.inlet);
  const r = e.inlet / 2;
  const inletStart = -body.x - VAV_INLET_LENGTH;

  g.append(
    rect('ctrl__body', body),
    svgElement('rect', {
      class: 'ctrl__body',
      x: inletStart,
      y: -r,
      width: VAV_INLET_LENGTH,
      height: e.inlet,
      ...NON_SCALING,
    }),
    // Volet interne, au droit de l'entrée.
    svgLine('ctrl__blade', { x: -body.x + 80, y: r * 0.8 }, { x: -body.x + 80 + r * 0.6, y: -r * 0.8 }),
  );

  if (e.reheat !== 'none') {
    // Serpentin : zigzag près de la sortie (côté droit).
    const x0 = body.x - 180;
    const points = [];
    for (let i = 0; i <= 6; i += 1) {
      points.push(`${x0 + (i % 2) * 90},${-body.y + (i * body.y * 2) / 6}`);
    }
    g.append(
      svgElement('polyline', { class: 'ctrl__coil', points: points.join(' '), ...NON_SCALING }),
      text('ctrl__note', e.reheat === 'electric' ? 'É' : 'EC', body.x - 270, 0, TAG_SIZE, e.rotation),
    );
  }

  g.append(
    text('ctrl__symbol', 'VAV', -60, 0, SYMBOL_SIZE, e.rotation),
    tagLabel(e.tag, Math.max(body.x, body.y) + TAG_SIZE, e.rotation),
  );
  return g;
}

/**
 * Volet : cadre en travers du conduit (axe local y), lame en diagonale,
 * puis la marque propre à la sorte de volet.
 */
export function renderDamper(e) {
  const g = placed(`ctrl--damper ctrl--damper-${e.kind}`, e, e.rotation);
  const half = damperHalf(e);
  const top = { x: 0, y: -half.y };

  g.append(
    svgLine('ctrl__frame', { x: -half.x, y: -half.y }, { x: half.x, y: -half.y }),
    svgLine('ctrl__frame', { x: -half.x, y: half.y }, { x: half.x, y: half.y }),
    svgLine('ctrl__blade', { x: -half.x, y: half.y * 0.85 }, { x: half.x, y: -half.y * 0.85 }),
  );

  const outside = { x: 0, y: -half.y - 120 }; // au-delà du conduit
  switch (e.kind) {
    case 'balancing':
      // Poignée de réglage : petite tige terminée par un trait.
      g.append(
        svgLine('ctrl__frame', top, { x: 0, y: -half.y - 80 }),
        svgLine('ctrl__frame', { x: -50, y: -half.y - 80 }, { x: 50, y: -half.y - 80 }),
      );
      break;
    case 'motorized':
      // Actionneur : cercle « M » relié au volet.
      g.append(
        svgLine('ctrl__frame', top, { x: 0, y: outside.y + 70 }),
        svgElement('circle', { class: 'ctrl__body', cx: 0, cy: outside.y, r: 70, ...NON_SCALING }),
        text('ctrl__note', 'M', 0, outside.y, TAG_SIZE, e.rotation),
      );
      break;
    case 'backdraft':
      // Flèche : sens d'écoulement permis.
      g.append(
        svgLine('ctrl__arrow', { x: -half.x - 120, y: 0 }, { x: half.x + 120, y: 0 }),
        svgLine('ctrl__arrow', { x: half.x + 120, y: 0 }, { x: half.x + 60, y: -50 }),
        svgLine('ctrl__arrow', { x: half.x + 120, y: 0 }, { x: half.x + 60, y: 50 }),
      );
      break;
    case 'fire':
      g.append(text('ctrl__note ctrl__note--fire', 'CF', 0, outside.y, TAG_SIZE, e.rotation));
      break;
    default:
      break;
  }

  g.append(tagLabel(e.tag, half.y + 200, e.rotation));
  return g;
}

/** Longueur minimale (mm) d'un segment pour y inscrire 24V ou COM. */
const WIRE_MARK_MIN_LENGTH = 600;

/**
 * Câble : rouge plein pour le 24 V, bleu pointillé pour la communication
 * (lisible aussi imprimé en noir et blanc). Le type est inscrit au milieu
 * des segments assez longs.
 */
export function renderWire(e) {
  const kind = WIRE_KINDS[e.kind] ? e.kind : 'legacy';
  const g = svgElement('g', { class: `ctrl-wire ctrl-wire--${kind} ${statusClass(e)}` });
  g.append(svgLine('ctrl-wire__line', e.a, e.b));

  const mark = WIRE_KINDS[e.kind]?.mark;
  if (mark && Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) >= WIRE_MARK_MIN_LENGTH) {
    const mid = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
    g.append(text('ctrl-wire__mark', mark, mid.x, mid.y, TAG_SIZE));
  }
  return g;
}
