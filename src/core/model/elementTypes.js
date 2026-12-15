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
 * @property {string} [hostField]    champ qui porte l'id de l'hôte (ex.
 *           'wallId') : sert à recopier l'élément avec son hôte
 * @property {boolean} [pasteKeepsHost]  collé sans son hôte, l'élément garde
 *           le même hôte (ex. repère de note) ; sinon il n'est pas collé
 * @property {(e: Element, d: Point, find: FindElement) => Element} [translate]
 *           élément déplacé de d ; par défaut, tous ses points sont décalés
 * @property {boolean} [statusable]  porte un statut (nouveau, existant…)
 * @property {(e: Element, doc: object) => Record<string, unknown>} [pasteFields]
 *           champs à changer sur une copie collée (ex. nouvelle étiquette)
 * @property {number[]} [sizes]    hauteurs proposées (texte, notes…) : la
 *           hauteur (champ size) se règle avec l'outil Sélection
 * @property {(e: Element) => Point} [resizeHandle]  poignée de redimension-
 *           nement, montrée quand l'élément est seul sélectionné
 * @property {(e: Element, p: Point) => Record<string, unknown>} [resize]
 *           champs changés quand la poignée est amenée en p
 * @property {(ctx: object, e: Element) => void} [edit]  modifie l'élément
 *           (double-clic avec l'outil Sélection)
 */

const registry = new Map();

/** @param {ElementType} definition */
export function registerElementType(definition) {
  if (registry.has(definition.type)) {
    throw new Error(`Type d'élément déjà enregistré : ${definition.type}`);
  }
  const hostId =
    definition.hostId ??
    (definition.hostField ? (e) => e[definition.hostField] ?? null : undefined);
  registry.set(definition.type, { hitPriority: 0, ...definition, hostId });
}

/** @returns {ElementType | null} */
export function getElementType(type) {
  return registry.get(type) ?? null;
}

/** Hôte d'un élément (ou null). */
export function hostIdOf(element) {
  return getElementType(element.type)?.hostId?.(element) ?? null;
}
