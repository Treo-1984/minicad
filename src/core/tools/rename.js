/**
 * Renuméroter un élément (unité, thermostat, sonde…) : double-clic avec
 * l'outil Sélection, puis saisie du nouveau nom.
 *
 * Un même numéro peut être donné à plusieurs éléments (ex. deux
 * thermostats TH-1) : rien n'est vérifié ni échangé.
 */

import { updateElement } from '../model/document.js';

/**
 * Plan où l'élément `id` reçoit `value` dans `field`. Retourne doc inchangé
 * si le nom est vide, trop long ou identique.
 * @param {object} doc
 * @param {number} id
 * @param {{ field: string, value: string, max?: number }} change
 */
export function renameElement(doc, id, { field, value, max = 32 }) {
  const element = doc.elements.find((e) => e.id === id);
  const name = String(value ?? '').trim();
  if (!element || !name || name.length > max || name === element[field]) return doc;
  return updateElement(doc, id, { [field]: name });
}

/**
 * Crée l'action « modifier » (double-clic) qui demande un nouveau nom.
 * @param {string} field     champ du nom (ex. 'tag', 'name')
 * @param {string} question  ex. « Numéro du thermostat »
 */
export const renameEdit = (field, question, max = 32) => (ctx, element) => {
  const answer = ctx.ask?.(question, element[field]);
  if (answer == null) return;
  const next = renameElement(ctx.doc, element.id, { field, value: answer, max });
  if (next !== ctx.doc) ctx.commit(next);
};
