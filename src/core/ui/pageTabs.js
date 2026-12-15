/**
 * Onglets des pages du projet, en bas du dessin (comme les feuilles d'Excel).
 *
 * - clic : afficher la page ; double-clic : la renommer ;
 * - clic droit (ou bouton ⋯ de l'onglet actif) : renommer, dupliquer,
 *   déplacer, supprimer ;
 * - bouton + : nouvelle page.
 *
 * Le module ne modifie rien lui-même : il appelle les actions reçues.
 */

/**
 * @param {HTMLElement} container
 * @param {{
 *   onSelect: (id: number) => void,
 *   onAdd: () => void,
 *   onRename: (id: number) => void,
 *   onDuplicate: (id: number) => void,
 *   onMove: (id: number, step: number) => void,
 *   onDelete: (id: number) => void,
 * }} actions
 */
export function createPageTabs(container, actions) {
  const list = document.createElement('div');
  list.className = 'page-tabs__list';
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-label', 'Pages du projet');

  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'page-tabs__add';
  add.title = 'Nouvelle page';
  add.setAttribute('aria-label', 'Nouvelle page');
  add.textContent = '+';
  add.addEventListener('click', () => {
    add.blur();
    actions.onAdd();
  });

  const menu = document.createElement('div');
  menu.className = 'page-tabs__menu';
  menu.setAttribute('role', 'menu');
  menu.hidden = true;

  container.append(list, add, menu);

  let pages = [];
  let menuPageId = null;

  function closeMenu() {
    menu.hidden = true;
    menuPageId = null;
  }

  function menuItem(label, run, disabled = false) {
    const item = document.createElement('button');
    item.type = 'button';
    item.setAttribute('role', 'menuitem');
    item.textContent = label;
    item.disabled = disabled;
    item.addEventListener('click', () => {
      const id = menuPageId;
      closeMenu();
      if (id !== null) run(id);
    });
    return item;
  }

  function openMenu(pageId, anchor) {
    const index = pages.findIndex((p) => p.id === pageId);
    menuPageId = pageId;
    menu.replaceChildren(
      menuItem('Renommer…', actions.onRename),
      menuItem('Dupliquer', actions.onDuplicate),
      menuItem('Déplacer à gauche', (id) => actions.onMove(id, -1), index <= 0),
      menuItem('Déplacer à droite', (id) => actions.onMove(id, 1), index >= pages.length - 1),
      menuItem('Supprimer…', actions.onDelete, pages.length <= 1),
    );
    menu.hidden = false;
    const box = anchor.getBoundingClientRect();
    const parent = container.getBoundingClientRect();
    menu.style.left = `${box.left - parent.left}px`;
    menu.style.bottom = `${parent.bottom - box.top + 4}px`;
    menu.querySelector('button:not(:disabled)')?.focus();
  }

  document.addEventListener('pointerdown', (event) => {
    if (!menu.hidden && !menu.contains(event.target)) closeMenu();
  });
  menu.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') closeMenu();
  });

  return {
    /**
     * @param {{ id: number, name: string }[]} nextPages
     * @param {number} activeId
     */
    update(nextPages, activeId) {
      pages = nextPages;
      list.replaceChildren(
        ...pages.map((page) => {
          const tab = document.createElement('button');
          tab.type = 'button';
          tab.className = 'page-tabs__tab';
          tab.setAttribute('role', 'tab');
          const active = page.id === activeId;
          tab.setAttribute('aria-selected', String(active));
          tab.classList.toggle('is-active', active);
          tab.textContent = page.name;
          tab.title = `${page.name} · double-clic : renommer · clic droit : autres actions`;
          tab.addEventListener('click', () => {
            tab.blur();
            actions.onSelect(page.id);
          });
          tab.addEventListener('dblclick', () => actions.onRename(page.id));
          tab.addEventListener('contextmenu', (event) => {
            event.preventDefault();
            actions.onSelect(page.id); // peut reconstruire les onglets
            const fresh = [...list.children].find((t) => t.textContent === page.name && t.classList.contains('is-active'));
            openMenu(page.id, fresh ?? tab);
          });
          return tab;
        }),
      );
      list.querySelector('.is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    },
  };
}
