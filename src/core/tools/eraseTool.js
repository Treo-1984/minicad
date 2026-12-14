/**
 * Gomme : supprime l'élément sous le curseur, quel que soit son domaine.
 */

import { removeElement } from '../model/document.js';
import { hitTest } from '../model/hitTest.js';

/** @type {import('./registry.js').Tool} */
export const eraseTool = {
  id: 'erase',
  label: 'Gomme',
  key: 'KeyG',
  keyLabel: 'G',
  hint: 'Cliquer sur un élément pour le supprimer',

  highlight: ({ doc, input, tolerance }) => hitTest(doc, input.raw, tolerance),

  click({ doc, input, tolerance, commit }) {
    const id = hitTest(doc, input.raw, tolerance);
    if (id !== null) commit(removeElement(doc, id));
  },
};
