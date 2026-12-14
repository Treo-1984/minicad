/**
 * Dessin du plan (murs, ouvertures, lignes) dans un groupe SVG.
 *
 * Contrairement à la grille, le plan est dessiné en coordonnées monde (mm) :
 * le groupe reçoit une transformation (zoom + déplacement). Ainsi, un simple
 * déplacement de vue ne change qu'un attribut, sans reconstruire le dessin.
 * Les traits fins utilisent vector-effect="non-scaling-stroke" pour garder la
 * même épaisseur à l'écran quel que soit le zoom ; les murs, eux, ont leur
 * épaisseur réelle.
 *
 * Ordre de dessin : murs, puis ouvertures (qui « percent » les murs), puis
 * lignes par-dessus.
 */

import { ElementType } from '../model/document.js';
import { doorGeometry, windowGeometry } from '../model/opening.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgElement(name, attributes) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

const thin = { 'vector-effect': 'non-scaling-stroke' };

function lineNode(className, a, b, extra = {}) {
  return svgElement('line', { class: className, x1: a.x, y1: a.y, x2: b.x, y2: b.y, ...thin, ...extra });
}

const points = (list) => list.map((p) => `${p.x},${p.y}`).join(' ');

function wallNode(wall) {
  return lineNode('wall', wall.a, wall.b, { 'stroke-width': wall.thickness, 'vector-effect': 'none' });
}

function doorNode(wall, door) {
  const g = doorGeometry(wall, door);
  const group = svgElement('g', { class: 'door' });
  group.append(
    svgElement('polygon', { class: 'opening', points: points(g.opening) }),
    lineNode('door__leaf', g.hinge, g.leafEnd),
    svgElement('path', {
      class: 'door__swing',
      d: `M${g.leafEnd.x} ${g.leafEnd.y}A${g.radius} ${g.radius} 0 0 ${g.sweep} ${g.arcEnd.x} ${g.arcEnd.y}`,
      ...thin,
    }),
  );
  return group;
}

function windowNode(wall, win) {
  const g = windowGeometry(wall, win);
  const group = svgElement('g', { class: 'window' });
  group.append(
    svgElement('polygon', { class: 'opening', points: points(g.opening) }),
    ...g.faces.map(([a, b]) => lineNode('window__frame', a, b)),
    ...g.glass.map(([a, b]) => lineNode('window__glass', a, b)),
    lineNode('window__frame', g.opening[0], g.opening[3]),
    lineNode('window__frame', g.opening[1], g.opening[2]),
  );
  return group;
}

/**
 * Construit les nœuds SVG d'une liste d'éléments.
 * @param {import('../model/document.js').Element[]} elements
 * @param {(id: number) => import('../model/document.js').Wall | null} findWall
 * @returns {DocumentFragment}
 */
export function buildPlanNodes(elements, findWall) {
  const walls = [];
  const openings = [];
  const lines = [];

  for (const element of elements) {
    let node = null;
    if (element.type === ElementType.WALL) {
      node = wallNode(element);
      walls.push(node);
    } else if (element.type === ElementType.LINE) {
      node = lineNode('plan-line', element.a, element.b);
      lines.push(node);
    } else {
      const wall = findWall(element.wallId);
      if (!wall) continue;
      node = element.type === ElementType.DOOR ? doorNode(wall, element) : windowNode(wall, element);
      openings.push(node);
    }
    if (element.id !== undefined) node.dataset.id = String(element.id);
  }

  const fragment = document.createDocumentFragment();
  fragment.append(...walls, ...openings, ...lines);
  return fragment;
}

/** Transformation SVG d'un viewport (monde → écran). */
export function viewportTransform(vp) {
  return `matrix(${vp.scale} 0 0 ${vp.scale} ${vp.offsetX} ${vp.offsetY})`;
}

/** @param {SVGGElement} group */
export function createPlanRenderer(group) {
  let highlighted = null;

  return {
    setViewport(vp) {
      group.setAttribute('transform', viewportTransform(vp));
    },

    /** Reconstruit tout le dessin (appelé seulement quand le plan change). */
    render(doc) {
      const byId = new Map(doc.elements.map((e) => [e.id, e]));
      group.replaceChildren(buildPlanNodes(doc.elements, (id) => byId.get(id) ?? null));
      highlighted = null;
    },

    /** Met un élément en évidence (gomme), ou aucun si id est null. */
    highlight(id) {
      const node = id === null ? null : group.querySelector(`[data-id="${id}"]`);
      if (node === highlighted) return;
      highlighted?.classList.remove('is-hovered');
      node?.classList.add('is-hovered');
      highlighted = node;
    },
  };
}
