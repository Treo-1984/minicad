/**
 * Éditeur de texte posé sur le plan : une zone de saisie placée à l'endroit
 * cliqué, à la taille du texte final, qui suit le zoom et le déplacement de
 * vue.
 *
 * Entrée valide, Maj+Entrée ajoute une ligne, Échap annule. Quitter la zone
 * (clic ailleurs) valide aussi. En mode « liste » (bloc de notes), Entrée
 * ajoute une ligne et Ctrl+Entrée valide.
 *
 * Le noyau ne sait pas ce que devient le texte : l'outil qui ouvre l'éditeur
 * fournit la suite (onDone).
 */

import { worldToScreen } from '../view/viewport.js';

/** Plus petite taille d'affichage pendant la saisie, pour rester lisible (px). */
const MIN_FONT_PX = 12;
const LINE_HEIGHT = 1.4; // même interligne que le dessin des annotations

/**
 * @typedef {object} TextEditRequest
 * @property {{ x: number, y: number } | ((text: string) => { x: number, y: number })} at
 *           ancrage : haut de la première ligne (mm), fixe ou selon le texte tapé
 * @property {number} size                  hauteur du texte (mm)
 * @property {'start' | 'middle' | 'end'} [align]
 * @property {boolean} [bold]
 * @property {string} [value]               texte de départ
 * @property {string} [placeholder]
 * @property {object[] | ((text: string) => object[])} [preview]  éléments
 *           affichés en aperçu pendant la saisie (ex. la flèche d'une
 *           annotation), fixes ou selon le texte tapé
 * @property {number} [replaces]           id de l'élément modifié, masqué tant
 *           que l'aperçu le remplace
 * @property {boolean} [list]               une ligne par entrée : Entrée ajoute
 *           une ligne, Ctrl+Entrée valide
 */

/**
 * @param {HTMLElement} container  conteneur positionné (zone de dessin)
 * @param {{ onInput?: () => void }} [hooks]  onInput : le texte a changé
 *        (pour redessiner un aperçu qui en dépend)
 */
export function createTextEditor(container, { onInput } = {}) {
  const area = document.createElement('textarea');
  area.className = 'text-editor';
  area.spellcheck = true;
  area.lang = 'fr-CA';
  area.rows = 1;
  area.hidden = true;
  area.setAttribute('aria-label', 'Texte de l’annotation');
  container.append(area);

  /** @type {{ request: TextEditRequest, onDone: (text: string | null) => void } | null} */
  let current = null;
  let viewport = null;

  function fit() {
    const lines = area.value.split('\n');
    const longest = Math.max(area.placeholder.length, ...lines.map((l) => [...l].length), 1);
    area.rows = Math.max(1, lines.length);
    area.style.width = `${longest + 2}ch`;
  }

  function place() {
    if (!current || !viewport) return;
    const { at, size, align = 'start' } = current.request;
    const p = worldToScreen(viewport, typeof at === 'function' ? at(area.value) : at);
    const fontPx = Math.max(MIN_FONT_PX, size * viewport.scale);
    area.style.left = `${p.x}px`;
    area.style.top = `${p.y}px`;
    area.style.fontSize = `${fontPx}px`;
    area.style.lineHeight = String(LINE_HEIGHT);
    area.style.textAlign = align === 'middle' ? 'center' : align === 'end' ? 'right' : 'left';
    const shift = align === 'middle' ? '-50%' : align === 'end' ? '-100%' : '0';
    area.style.transform = `translateX(${shift})`;
  }

  /** @param {boolean} accept */
  function close(accept) {
    if (!current) return;
    const { onDone } = current;
    current = null; // avant blur() : évite une seconde fermeture
    const text = accept ? area.value : null;
    area.hidden = true;
    area.blur();
    onDone(text);
  }

  area.addEventListener('keydown', (event) => {
    event.stopPropagation(); // les raccourcis du dessin ne s'appliquent pas ici
    if (event.key !== 'Enter' || event.isComposing) {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(false);
      }
      return;
    }
    const validate = current?.request.list
      ? event.ctrlKey || event.metaKey
      : !event.shiftKey;
    if (validate) {
      event.preventDefault();
      close(true);
    }
  });
  area.addEventListener('input', () => {
    fit();
    place();
    onInput?.();
  });
  area.addEventListener('blur', () => close(true));

  return {
    /**
     * Ouvre l'éditeur ; une saisie déjà ouverte est d'abord validée.
     * @param {TextEditRequest} request
     * @param {(text: string | null) => void} onDone  appelé à la fermeture :
     *        le texte validé, ou null si la saisie est annulée
     */
    open(request, onDone) {
      close(true);
      current = { request, onDone };
      area.value = request.value ?? '';
      area.placeholder = request.placeholder ?? '';
      area.style.fontWeight = request.bold ? '700' : '400';
      area.hidden = false;
      fit();
      place();
      // Le code appelant empêche le clic en cours de reprendre le focus.
      area.focus({ preventScroll: true });
      area.setSelectionRange(area.value.length, area.value.length);
    },

    isOpen: () => current !== null,

    /** Élément du plan que l'aperçu remplace pendant la saisie (masqué), ou null. */
    replaces: () => current?.request.replaces ?? null,

    /** Éléments à montrer en aperçu pendant la saisie. */
    preview() {
      const preview = current?.request.preview ?? [];
      return typeof preview === 'function' ? preview(area.value) : preview;
    },

    /** Valide la saisie en cours (ex. clic ailleurs sur le plan). */
    commit: () => close(true),

    /** Suit le zoom et le déplacement de vue. */
    setViewport(vp) {
      viewport = vp;
      place();
    },
  };
}
