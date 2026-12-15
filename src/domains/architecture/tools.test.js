import { describe, expect, it } from 'vitest';
import { createDocument } from '../../core/model/document.js';
import { defaultOptions } from '../../core/tools/registry.js';
import { addWall } from './elements.js';
import { architectureTools } from './tools.js';

const toolById = (id) => architectureTools.find((t) => t.id === id);

/** Simule l'application : un plan, un outil, des clics. */
function harness(toolId, doc = createDocument()) {
  const tool = toolById(toolId);
  const h = {
    doc,
    session: {},
    options: defaultOptions(tool),
    ctx(point) {
      return {
        doc: h.doc,
        input: { raw: point, point, onEndpoint: false, spacing: { minor: 1, major: 10 } },
        tolerance: 50,
        options: h.options,
        session: h.session,
        commit: (next) => {
          h.doc = next;
        },
      };
    },
    click(x, y) {
      tool.click(h.ctx({ x, y }));
    },
    preview(x, y) {
      return tool.preview(h.ctx({ x, y }));
    },
  };
  return h;
}

describe('outil Mur', () => {
  it('enchaîne les murs d’un point au suivant', () => {
    const h = harness('wall');
    h.click(0, 0);
    h.click(3000, 0);
    h.click(3000, 2000);
    expect(h.doc.elements).toHaveLength(2);
    expect(h.doc.elements[1].a).toEqual({ x: 3000, y: 0 });
    expect(h.doc.elements[0].thickness).toBeCloseTo(152.4);
  });

  it('termine la suite par un second clic au même point', () => {
    const h = harness('wall');
    h.click(0, 0);
    h.click(1000, 0);
    h.click(1000, 0);
    expect(h.session.start).toBeNull();
    h.click(5000, 5000); // nouveau départ, pas de mur
    expect(h.doc.elements).toHaveLength(1);
  });

  it('montre un aperçu et sa cote', () => {
    const h = harness('wall');
    expect(h.preview(100, 0)).toBeNull(); // pas encore de point de départ
    h.click(0, 0);
    const preview = h.preview(1500, 0);
    expect(preview.elements[0].type).toBe('wall');
    expect(preview.measure).toEqual({ a: { x: 0, y: 0 }, b: { x: 1500, y: 0 } });
  });

  it('utilise l’épaisseur choisie', () => {
    const h = harness('wall');
    h.options.thickness = 203.2;
    h.click(0, 0);
    h.click(1000, 0);
    expect(h.doc.elements[0].thickness).toBe(203.2);
  });
});

describe('outils Porte et Fenêtre', () => {
  const room = addWall(createDocument(), { x: 0, y: 0 }, { x: 4000, y: 0 }, 152.4);

  it('pose une porte dans le mur cliqué, avec la charnière choisie', () => {
    const h = harness('door', room);
    h.options.hinge = 'end';
    h.click(2000, 30);
    const door = h.doc.elements[1];
    expect(door).toMatchObject({ type: 'door', wallId: 1, offset: 2000, swing: 1, hinge: 'end' });
    expect(door.width).toBeCloseTo(914.4);
  });

  it('pose une fenêtre', () => {
    const h = harness('window', room);
    h.click(1000, -20);
    expect(h.doc.elements[1]).toMatchObject({ type: 'window', wallId: 1, offset: 1000 });
  });

  it('ne fait rien loin d’un mur', () => {
    const h = harness('door', room);
    h.click(2000, 3000);
    expect(h.doc).toBe(room);
    expect(h.preview(2000, 3000)).toBeNull();
  });
});

describe('déclaration des outils', () => {
  it('a des identifiants et des touches uniques', () => {
    const ids = architectureTools.map((t) => t.id);
    const keys = architectureTools.map((t) => t.key);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('propose une valeur par défaut présente dans chaque liste', () => {
    for (const tool of architectureTools) {
      for (const option of tool.options ?? []) {
        const values = option.values ?? option.choices.map((c) => c.value);
        expect(values).toContain(option.default);
      }
    }
  });
});
