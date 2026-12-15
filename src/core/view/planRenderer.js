/**
 * Dessin du plan dans un groupe SVG, tous domaines confondus.
 *
 * Contrairement à la grille, le plan est dessiné en coordonnées monde (mm) :
 * le groupe reçoit une transformation (zoom + déplacement). Ainsi, un simple
 * déplacement de vue ne change qu'un attribut, sans reconstruire le dessin.
 *
 * Chaque type d'élément fournit son propre dessin (voir elementTypes.js) et
 * sa couche : les couches basses sont dessinées en premier.
 */

import { elementFinder } from '../model/document.js';
import { getElementType } from '../model/elementTypes.js';

/**
 * Construit les nœuds SVG d'une liste d'éléments.
 * @param {import('../model/document.js').Element[]} elements
 * @param {import('../model/elementTypes.js').FindElement} find recherche des hôtes
 * @returns {DocumentFragment}
 */
export function buildPlanNodes(elements, find) {
  const drawable = [];
  elements.forEach((element, index) => {
    const type = getElementType(element.type);
    if (type) drawable.push({ element, type, index });
  });
  // Tri stable par couche : à couche égale, l'ordre de création est gardé.
  drawable.sort((a, b) => a.type.layer - b.type.layer || a.index - b.index);

  const fragment = document.createDocumentFragment();
  for (const { element, type } of drawable) {
    const node = type.render(element, find);
    if (!node) continue;
    if (element.id !== undefined) node.dataset.id = String(element.id);
    fragment.append(node);
  }
  return fragment;
}

/** Transformation SVG d'un viewport (monde → écran). */
export function viewportTransform(vp) {
  return `matrix(${vp.scale} 0 0 ${vp.scale} ${vp.offsetX} ${vp.offsetY})`;
}

/** @param {SVGGElement} group */
export function createPlanRenderer(group) {
  let highlighted = null;
  let hidden = null;

  return {
    setViewport(vp) {
      group.setAttribute('transform', viewportTransform(vp));
    },

    /** Reconstruit tout le dessin (appelé seulement quand le plan change). */
    render(doc) {
      group.replaceChildren(buildPlanNodes(doc.elements, elementFinder(doc.elements)));
      highlighted = null;
      hidden = null;
    },

    /** Masque un élément (ex. pendant que l'éditeur de texte le remplace), ou aucun. */
    hide(id) {
      const node = id == null ? null : group.querySelector(`[data-id="${id}"]`);
      if (node === hidden) return;
      hidden?.removeAttribute('visibility');
      node?.setAttribute('visibility', 'hidden');
      hidden = node;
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
