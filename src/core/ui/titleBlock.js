/**
 * Cartouche : toujours affiché dans le coin inférieur droit du plan, avec
 * le nom du projet et l'adresse, modifiables directement dedans.
 *
 * Une valeur est prise à la sortie du champ ou avec Entrée ; Échap remet
 * la valeur précédente.
 */

/**
 * @param {HTMLElement} root  conteneur qui porte des champs [data-field]
 * @param {(fields: Partial<import('../model/document.js').PlanInfo>) => void} onChange
 */
export function createTitleBlock(root, onChange) {
  const inputs = [...root.querySelectorAll('input[data-field]')];
  let current = { project: '', address: '' };

  for (const input of inputs) {
    const field = input.dataset.field;
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        input.blur(); // déclenche « change »
      } else if (event.key === 'Escape') {
        input.value = current[field] ?? '';
        input.blur();
      }
    });
    input.addEventListener('change', () => onChange({ [field]: input.value }));
  }

  return {
    /** Affiche les renseignements du plan (sans toucher au champ en cours de saisie). */
    update(info) {
      current = info;
      for (const input of inputs) {
        if (document.activeElement !== input) input.value = info[input.dataset.field] ?? '';
      }
    },
  };
}
