/**
 * Opérations sur une sélection d'éléments, tous domaines confondus :
 * déplacer, supprimer, copier, coller, changer le statut.
 *
 * Fonctions pures : elles retournent un nouveau document (ou le même si
 * rien ne change), comme le reste du modèle.
 *
 * @typedef {import('./document.js').PlanDocument} PlanDocument
 * @typedef {import('./document.js').Element} Element
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ version: 1, elements: Element[] }} Clip  éléments copiés
 */

import { addElement, elementFinder, removeElement, updateElement } from './document.js';
import { getElementType, hostIdOf } from './elementTypes.js';
import { isStatus, statusOf } from './status.js';
import { isPoint } from './validate.js';

const shift = (p, d) => ({ x: p.x + d.x, y: p.y + d.y });

/**
 * Élément déplacé de d. Par défaut, chaque champ qui est un point (a, b,
 * at, tip…) ou une liste de points (axe d'une gaine) est décalé ; un type
 * peut fournir son propre déplacement (ex. une porte glisse le long de son
 * mur).
 */
export function translateElement(e, d, find = () => null) {
  const type = getElementType(e.type);
  if (type?.translate) return type.translate(e, d, find);
  const out = { ...e };
  for (const [key, value] of Object.entries(e)) {
    if (isPoint(value)) out[key] = shift(value, d);
    else if (Array.isArray(value) && value.length > 0 && value.every(isPoint)) {
      out[key] = value.map((p) => shift(p, d));
    }
  }
  return out;
}

/** Tous les points d'un élément (pour situer une sélection). */
export function pointsOf(e) {
  const out = [];
  for (const value of Object.values(e)) {
    if (isPoint(value)) out.push(value);
    else if (Array.isArray(value) && value.every(isPoint)) out.push(...value);
  }
  return out;
}

/** Ajoute aux ids les éléments qui en dépendent (portes d'un mur…), en cascade. */
export function withDependents(doc, ids) {
  const set = new Set(ids);
  let grew = true;
  while (grew) {
    grew = false;
    for (const e of doc.elements) {
      if (!set.has(e.id) && set.has(hostIdOf(e))) {
        set.add(e.id);
        grew = true;
      }
    }
  }
  return set;
}

/**
 * Déplace les éléments sélectionnés de d. Un élément dont l'hôte est aussi
 * déplacé ne bouge pas lui-même : il suit son hôte.
 */
export function moveElements(doc, ids, d) {
  if (ids.length === 0 || (d.x === 0 && d.y === 0)) return doc;
  const selected = new Set(ids);
  const find = elementFinder(doc.elements);
  let changed = false;
  const elements = doc.elements.map((e) => {
    if (!selected.has(e.id) || selected.has(hostIdOf(e))) return e;
    const moved = translateElement(e, d, find);
    if (moved !== e) changed = true;
    return moved;
  });
  return changed ? { ...doc, elements } : doc;
}

/** Supprime les éléments sélectionnés (et ce qui en dépend). */
export function removeElements(doc, ids) {
  return ids.reduce((next, id) => removeElement(next, id), doc);
}

/**
 * Copie des éléments sélectionnés, avec ce qui en dépend, dans l'ordre du
 * plan (les hôtes avant les éléments qu'ils portent).
 * @returns {Clip | null} null si rien n'est sélectionné
 */
export function copyElements(doc, ids) {
  if (ids.length === 0) return null;
  const set = withDependents(doc, ids);
  const elements = doc.elements.filter((e) => set.has(e.id)).map((e) => structuredClone(e));
  return elements.length > 0 ? { version: 1, elements } : null;
}

/** Centre des points d'une copie (là où le curseur la tiendra au collage). */
export function clipCenter(clip) {
  const points = clip.elements.flatMap(pointsOf);
  if (points.length === 0) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
}

/**
 * Colle une copie, décalée de d. Les éléments reçoivent de nouveaux ids ;
 * un élément porté (porte) suit son hôte copié. Sans son hôte, il garde le
 * même hôte si son type le permet (repère de note) et s'il existe encore,
 * sinon il n'est pas collé.
 *
 * @param {PlanDocument} doc
 * @param {Clip} clip
 * @param {Point} d
 * @returns {{ doc: PlanDocument, ids: number[] }}
 */
export function pasteElements(doc, clip, d) {
  const newIds = new Map();
  const ids = [];
  let next = doc;
  for (const original of clip.elements) {
    const type = getElementType(original.type);
    if (!type) continue;
    let e = original;
    const hostId = hostIdOf(e);
    if (hostId !== null) {
      if (newIds.has(hostId)) {
        e = { ...e, [type.hostField]: newIds.get(hostId) };
      } else {
        const host = next.elements.find((h) => h.id === hostId);
        const hostOk = host && (!type.hostType || host.type === type.hostType);
        if (!type.pasteKeepsHost || !hostOk) continue;
      }
    }
    // Un élément porté par un hôte copié suit son hôte : pas de décalage.
    const find = elementFinder(next.elements);
    const placed = hostId !== null && newIds.has(hostId) ? e : translateElement(e, d, find);
    const { id, ...fields } = placed;
    const extra = type.pasteFields?.(fields, next) ?? {};
    next = addElement(next, { ...fields, ...extra });
    newIds.set(id, next.nextId - 1);
    ids.push(next.nextId - 1);
  }
  return { doc: next, ids };
}

/** Copie relue (presse-papiers enregistré) : null si elle est invalide. */
export function parseClip(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || data.version !== 1 || !Array.isArray(data.elements)) return null;
  const elements = data.elements.filter((e) => {
    const type = e && getElementType(e.type);
    return Boolean(type) && Number.isInteger(e.id) && type.isValid(e);
  });
  return elements.length > 0 ? { version: 1, elements } : null;
}

// --- Statut ---------------------------------------------------------------------

const isStatusable = (e) => getElementType(e.type)?.statusable === true;

/**
 * Statut commun des éléments sélectionnés qui en portent un : 'new',
 * 'existing', 'demolished', ou '' s'ils diffèrent ou si aucun n'en porte.
 */
export function commonStatus(doc, ids) {
  const set = new Set(ids);
  const statuses = new Set(
    doc.elements.filter((e) => set.has(e.id) && isStatusable(e)).map(statusOf),
  );
  return statuses.size === 1 ? [...statuses][0] : '';
}

/** Donne un statut aux éléments sélectionnés qui en portent un. */
export function setStatus(doc, ids, status) {
  if (!isStatus(status)) return doc;
  const set = new Set(ids);
  return doc.elements.reduce(
    (next, e) =>
      set.has(e.id) && isStatusable(e) && statusOf(e) !== status
        ? updateElement(next, e.id, { status })
        : next,
    doc,
  );
}

// --- Hauteur (textes, notes, annotations) --------------------------------------

const sizesOf = (e) => getElementType(e.type)?.sizes ?? null;

/**
 * Hauteurs proposées pour la sélection : celles du premier élément
 * sélectionné dont la hauteur se règle (texte, bloc de notes…), ou null.
 */
export function sizeChoices(doc, ids) {
  const set = new Set(ids);
  const first = doc.elements.find((e) => set.has(e.id) && sizesOf(e));
  return first ? sizesOf(first) : null;
}

/** Hauteur commune des éléments sélectionnés qui en ont une ; null s'ils diffèrent. */
export function commonSize(doc, ids) {
  const set = new Set(ids);
  const sizes = new Set(doc.elements.filter((e) => set.has(e.id) && sizesOf(e)).map((e) => e.size));
  return sizes.size === 1 ? [...sizes][0] : null;
}

/** Donne une hauteur aux éléments sélectionnés dont la hauteur se règle. */
export function setSize(doc, ids, size) {
  if (!(size > 0)) return doc;
  const set = new Set(ids);
  return doc.elements.reduce(
    (next, e) => (set.has(e.id) && sizesOf(e) && e.size !== size ? updateElement(next, e.id, { size }) : next),
    doc,
  );
}
