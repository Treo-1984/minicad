/**
 * Menu déroulant accessible (bouton + liste d'actions).
 *
 * - clic sur le bouton, Entrée ou Flèche bas : ouvre et place le focus sur
 *   le premier élément ;
 * - Flèches haut/bas : parcourent les éléments ; Échap : ferme ;
 * - clic ailleurs ou choix d'un élément : ferme.
 *
 * @param {HTMLButtonElement} button
 * @param {HTMLElement} list élément role="menu" contenant des [role=menuitem]
 * @param {(action: string) => void} onAction reçoit data-action de l'élément
 */
export function createDropdownMenu(button, list, onAction) {
  const items = () => [...list.querySelectorAll('[role="menuitem"]')];
  const isOpen = () => !list.hidden;

  function open() {
    list.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    items()[0]?.focus();
  }

  function close({ restoreFocus = false } = {}) {
    if (!isOpen()) return;
    list.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (restoreFocus) button.focus();
    else button.blur(); // rend les raccourcis clavier au dessin
  }

  button.addEventListener('click', () => (isOpen() ? close() : open()));

  button.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      open();
    }
  });

  list.addEventListener('click', (event) => {
    const item = event.target.closest('[role="menuitem"]');
    if (!item) return;
    close();
    onAction(item.dataset.action);
  });

  list.addEventListener('keydown', (event) => {
    const all = items();
    const index = all.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      all[(index + step + all.length) % all.length]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation(); // Échap ferme le menu sans toucher au dessin
      close({ restoreFocus: true });
    } else if (event.key === 'Tab') {
      close();
    }
  });

  document.addEventListener('pointerdown', (event) => {
    if (!button.contains(event.target) && !list.contains(event.target)) close();
  });

  return { close, isOpen };
}
