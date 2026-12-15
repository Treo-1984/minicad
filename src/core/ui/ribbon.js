/**
 * Ruban : onglets des domaines, outils de l'onglet actif, outils communs et
 * barre d'options de l'outil actif.
 *
 * Le ruban est reconstruit quand l'onglet, l'outil, une option ou l'unité
 * change (pas à chaque mouvement de souris).
 */

import { formatLength } from '../units/units.js';

function element(tag, attributes = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

/** Libellé avec la lettre du raccourci soulignée (« Mur » → M souligné). */
function labelWithKey(label, keyLabel) {
  if (label[0]?.toUpperCase() !== keyLabel) return [label];
  return [element('u', {}, [label[0]]), label.slice(1)];
}

/**
 * @param {object} parts
 * @param {HTMLElement} parts.tabs
 * @param {HTMLElement} parts.panel   zone des outils (role=tabpanel)
 * @param {HTMLElement} parts.tools
 * @param {HTMLElement} parts.common
 * @param {HTMLElement} parts.options
 * @param {object} handlers
 * @param {(domainId: string) => void} handlers.onSelectDomain
 * @param {(toolId: string) => void} handlers.onSelectTool
 * @param {(optionId: string, value: unknown) => void} handlers.onOptionChange
 */
export function createRibbon(parts, handlers) {
  function toolButton(tool, activeToolId) {
    const button = element(
      'button',
      {
        type: 'button',
        class: 'tool',
        title: `${tool.label} (${tool.keyLabel})`,
        'aria-pressed': String(tool.id === activeToolId),
      },
      labelWithKey(tool.label, tool.keyLabel),
    );
    button.addEventListener('click', () => {
      button.blur(); // Espace et les raccourcis restent au dessin
      handlers.onSelectTool(tool.id);
    });
    return button;
  }

  function renderTabs(domains, activeDomainId) {
    parts.tabs.replaceChildren(
      ...domains.map((domain) => {
        const selected = domain.id === activeDomainId;
        const tab = element(
          'button',
          {
            type: 'button',
            role: 'tab',
            class: 'tab',
            id: `tab-${domain.id}`,
            'aria-selected': String(selected),
            'aria-controls': parts.panel.id,
          },
          [domain.label],
        );
        tab.addEventListener('click', () => {
          tab.blur();
          handlers.onSelectDomain(domain.id);
        });
        return tab;
      }),
    );
    parts.panel.setAttribute('aria-labelledby', `tab-${activeDomainId}`);
  }

  function lengthField(option, value, unitSystem) {
    // Valeur hors liste (sélection aux valeurs différentes, ancien plan) :
    // une première ligne la montre, pour que tout choix déclenche un changement.
    const other = option.values.includes(value)
      ? []
      : [element('option', { value: '', disabled: '' }, [value > 0 ? formatLength(value, unitSystem) : '(différentes)'])];
    other.forEach((opt) => {
      opt.selected = true;
    });
    const select = element(
      'select',
      {},
      other.concat(option.values.map((mm) => {
        const opt = element('option', { value: String(mm) }, [formatLength(mm, unitSystem)]);
        opt.selected = mm === value;
        return opt;
      })),
    );
    select.addEventListener('change', () => {
      select.blur();
      handlers.onOptionChange(option.id, Number(select.value));
    });
    return element('label', { class: 'field' }, [option.label, select]);
  }

  function choiceField(option, value) {
    const select = element(
      'select',
      {},
      option.choices.map((c) => {
        const opt = element('option', { value: c.value }, [c.label]);
        opt.selected = c.value === value;
        return opt;
      }),
    );
    select.addEventListener('change', () => {
      select.blur();
      handlers.onOptionChange(option.id, select.value);
    });
    return element('label', { class: 'field' }, [option.label, select]);
  }

  /** Champ texte : la valeur est prise à la sortie du champ ou avec Entrée. */
  function textField(option, value) {
    const input = element('input', {
      type: 'text',
      class: 'field__text',
      placeholder: option.placeholder ?? '',
      maxlength: String(option.maxLength ?? 64),
      spellcheck: 'false',
    });
    input.value = value ?? '';
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        input.blur(); // déclenche « change »
      } else if (event.key === 'Escape') {
        input.value = value ?? '';
        input.blur();
      }
    });
    input.addEventListener('change', () => handlers.onOptionChange(option.id, input.value));
    return element('label', { class: 'field' }, [option.label, input]);
  }

  function cycleButton(option, value) {
    const shortcut = option.keyLabel ? ` (${option.keyLabel})` : '';
    const button = element('button', { type: 'button', title: `${option.label}${shortcut}` }, [
      `${option.label}${shortcut}`,
    ]);
    button.addEventListener('click', () => {
      button.blur();
      handlers.onOptionChange(option.id, nextValue(option, value));
    });
    return button;
  }

  function renderOptions(tool, values, unitSystem) {
    const fields = (tool.options ?? []).filter((o) => isOptionShown(o, values)).map((option) => {
      if (option.kind === 'length') return lengthField(option, values[option.id], unitSystem);
      if (option.kind === 'choice') return choiceField(option, values[option.id]);
      if (option.kind === 'text') return textField(option, values[option.id]);
      return cycleButton(option, values[option.id]);
    });
    parts.options.replaceChildren(
      element('span', { class: 'ribbon__tool-name' }, [tool.label]),
      ...(fields.length > 0 ? fields : [element('span', { class: 'ribbon__empty' }, ['Aucune option'])]),
    );
  }

  return {
    /**
     * @param {object} view
     * @param {import('../tools/registry.js').Domain[]} view.domains
     * @param {string} view.activeDomainId
     * @param {import('../tools/registry.js').Tool[]} view.commonTools
     * @param {import('../tools/registry.js').Tool} view.tool  outil actif
     * @param {Record<string, unknown>} view.optionValues
     * @param {string} view.unitSystem
     */
    render({ domains, activeDomainId, commonTools, tool, optionValues, unitSystem }) {
      renderTabs(domains, activeDomainId);
      const domain = domains.find((d) => d.id === activeDomainId);
      parts.tools.replaceChildren(...(domain?.tools ?? []).map((t) => toolButton(t, tool.id)));
      parts.common.replaceChildren(...commonTools.map((t) => toolButton(t, tool.id)));
      renderOptions(tool, optionValues, unitSystem);
    },
  };
}

/**
 * Une option s'affiche-t-elle ? Une option peut dépendre des autres
 * (ex. Longueur seulement pour un diffuseur linéaire) avec `shownWhen`.
 */
export const isOptionShown = (option, values) => option.shownWhen?.(values) ?? true;

/** Valeur suivante d'une option « cycle » (revient au début à la fin). */
export function nextValue(option, value) {
  const index = option.values.indexOf(value);
  return option.values[(index + 1) % option.values.length];
}
