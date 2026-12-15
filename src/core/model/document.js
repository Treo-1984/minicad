/**
 * Modèle du plan : une liste d'éléments, tous domaines confondus.
 *
 * Le document est immuable : chaque modification retourne un nouveau
 * document. C'est ce qui rend l'annulation (Ctrl+Z) triviale : il suffit de
 * garder les versions précédentes.
 *
 * Toutes les longueurs sont en millimètres. Les types d'éléments sont
 * définis par les domaines (voir elementTypes.js).
 *
 * Le plan porte aussi les renseignements de son cartouche (nom du projet,
 * adresse).
 *
 * @typedef {{ id: number, type: string } & Record<string, unknown>} Element
 * @typedef {{ project: string, address: string }} PlanInfo
 * @typedef {{ version: 1, nextId: number, info: PlanInfo, elements: Element[] }} PlanDocument
 */

import { getElementType, hostIdOf } from './elementTypes.js';

export const DOCUMENT_VERSION = 1;

/** Longueur maximale d'un renseignement du cartouche. */
export const INFO_MAX = 120;

export const emptyInfo = () => ({ project: '', address: '' });

/** Texte de cartouche nettoyé (espaces en trop, longueur maximale). */
export const cleanInfoText = (v) => (typeof v === 'string' ? v.trim().slice(0, INFO_MAX) : '');

/** @returns {PlanDocument} */
export function createDocument() {
  return { version: DOCUMENT_VERSION, nextId: 1, info: emptyInfo(), elements: [] };
}

/**
 * Modifie les renseignements du cartouche. Retourne le même document si
 * rien ne change (pas d'étape d'annulation inutile).
 * @param {PlanDocument} doc
 * @param {Partial<PlanInfo>} fields
 */
export function setInfo(doc, fields) {
  const current = doc.info ?? emptyInfo();
  const next = { ...current };
  for (const key of Object.keys(emptyInfo())) {
    if (key in fields) next[key] = cleanInfoText(fields[key]);
  }
  const changed = Object.keys(next).some((k) => next[k] !== current[k]);
  return changed ? { ...doc, info: next } : doc;
}

/**
 * Ajoute un élément ; le document lui attribue son id.
 * @param {PlanDocument} doc
 * @param {{ type: string } & Record<string, unknown>} fields
 */
export function addElement(doc, fields) {
  return {
    ...doc,
    nextId: doc.nextId + 1,
    elements: [...doc.elements, { ...fields, id: doc.nextId }],
  };
}

/**
 * Remplace des champs d'un élément (l'id et le type ne changent pas).
 * Retourne le même document si l'élément n'existe pas.
 */
export function updateElement(doc, id, fields) {
  const index = doc.elements.findIndex((e) => e.id === id);
  if (index < 0) return doc;
  const elements = [...doc.elements];
  const current = elements[index];
  elements[index] = { ...current, ...fields, id: current.id, type: current.type };
  return { ...doc, elements };
}

export function getElement(doc, id) {
  return doc.elements.find((e) => e.id === id) ?? null;
}

/** Fonction de recherche par id, rapide sur un grand plan. */
export function elementFinder(elements) {
  const byId = new Map(elements.map((e) => [e.id, e]));
  return (id) => byId.get(id) ?? null;
}

/**
 * Supprime un élément et tout ce qui en dépend (une porte dépend de son
 * mur), en cascade.
 */
export function removeElement(doc, id) {
  const removed = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const e of doc.elements) {
      if (!removed.has(e.id) && removed.has(hostIdOf(e))) {
        removed.add(e.id);
        grew = true;
      }
    }
  }
  const elements = doc.elements.filter((e) => !removed.has(e.id));
  return elements.length === doc.elements.length ? doc : { ...doc, elements };
}

/** Points d'accrochage de tous les éléments (extrémités…). */
export function snapPoints(doc) {
  return doc.elements.flatMap((e) => getElementType(e.type)?.snapPoints?.(e) ?? []);
}
