/**
 * Registre des types d'éléments.
 *
 * Le noyau ne connaît aucun élément en particulier : chaque domaine
 * (architecture, ventilation…) déclare ici ses types. Le noyau s'en sert pour
 * valider, dessiner, sélectionner et accrocher, sans savoir ce qu'est un mur
 * ou un conduit.
 *
 * @typedef {import('./document.js').Element} Element
 * @typedef {{ x: number, y: number }} Point
 * @typedef {(id: number) => Element | null} FindElement
 *
 * @typedef {object} ElementType
 * @property {string} type           identifiant enregistré dans les fichiers
 * @property {number} layer          ordre de dessin (plus grand = au-dessus)
 * @property {(e: object) => boolean} isValid  champs propres au type (hors id)
 * @property {(e: Element, find: FindElement) => SVGElement | null} render
 *           nœud SVG en coordonnées monde (mm)
 * @property {(e: Element, p: Point, find: FindElement) => number} distance
 *           distance de p à l'élément (0 à l'intérieur), pour la sélection
 * @property {number} [hitPriority]  priorité de sélection (défaut 0) ; une
 *           porte (1) passe devant le mur qui la contient (0)
 * @property {(e: Element) => Point[]} [snapPoints]  points d'accrochage
 * @property {(e: Element) => number | null} [hostId]  élément hôte : si
 *           l'hôte est supprimé, cet élément l'est aussi
 * @property {string} [hostType]     type exigé pour l'hôte (ex. 'wall')
 */

const registry = new Map();

/** @param {ElementType} definition */
export function registerElementType(definition) {
  if (registry.has(definition.type)) {
    throw new Error(`Type d'élément déjà enregistré : ${definition.type}`);
  }
  registry.set(definition.type, { hitPriority: 0, ...definition });
}

/** @returns {ElementType | null} */
export function getElementType(type) {
  return registry.get(type) ?? null;
}

/** Hôte d'un élément (ou null). */
export function hostIdOf(element) {
  return getElementType(element.type)?.hostId?.(element) ?? null;
}
