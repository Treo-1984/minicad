import { describe, expect, it } from 'vitest';
import { parsePlan, serializePlan } from '../../core/io/planFile.js';
import { createDocument } from '../../core/model/document.js';
import { hitTest } from '../../core/model/hitTest.js';
import { defaultOptions, domainOfTool, findTool, getDomains } from '../../core/tools/registry.js';
import '../index.js';
import { isOptionShown } from '../../core/ui/ribbon.js';
import {
  addDiffuser,
  addDuct,
  addUnit,
  branchPoint,
  cleanPoints,
  diffuserLabel,
  diffuserMarks,
  ductEndingAt,
  ductLabel,
  ductOutline,
  legendRows,
  nextUnitName,
  parseCfm,
  VentType,
} from './model.js';

const p = (x, y) => ({ x, y });
const IN = 25.4;
const rect = { shape: 'rect', width: 24 * IN, height: 12 * IN, status: 'new' };
const round = { shape: 'round', width: 10 * IN, status: 'existing' };

/** Contexte d'outil minimal ; `doc` suit les modifications enregistrées. */
function driver(toolId, options = {}) {
  const tool = findTool(toolId);
  const state = { doc: createDocument(), session: {}, answers: [] };
  const ctx = (point) => ({
    doc: state.doc,
    input: { raw: point, point, onEndpoint: false, spacing: { minor: 100, major: 1000 } },
    tolerance: 20,
    options: { ...defaultOptions(tool), ...options },
    session: state.session,
    commit: (next) => {
      state.doc = next;
    },
    ask: () => state.answers.shift() ?? null,
  });
  return {
    state,
    tool,
    click: (point) => tool.click(ctx(point)),
    preview: (point) => tool.preview(ctx(point)),
  };
}

describe('onglet Ventilation', () => {
  it('s’insère entre Architecture et Contrôle', () => {
    expect(getDomains().map((d) => d.id)).toEqual(['architecture', 'ventilation', 'controle', 'annotation']);
    expect(domainOfTool('duct-rect')).toBe('ventilation');
  });

  it('propose le statut Nouveau par défaut sur chaque outil qui dessine', () => {
    for (const id of ['duct-rect', 'duct-round', 'air-unit', 'diffuser']) {
      expect(defaultOptions(findTool(id)).status).toBe('new');
    }
  });
});

describe('gaines', () => {
  it('fusionne les points alignés et retire les doublons', () => {
    expect(cleanPoints([p(0, 0), p(0, 0), p(1000, 0), p(2000, 0), p(2000, 500)])).toEqual([
      p(0, 0),
      p(2000, 0),
      p(2000, 500),
    ]);
  });

  it('inscrit la taille en pouces', () => {
    expect(ductLabel(rect)).toBe('24×12');
    expect(ductLabel(round)).toBe('Ø10');
  });

  it('dessine un coude rectangulaire en onglet, avec des aubes', () => {
    const doc = addDuct(createDocument(), [p(0, 0), p(2000, 0), p(2000, 2000)], rect);
    const outline = ductOutline(doc.elements[0]);
    // Demi-largeur 304,8 mm. Paroi intérieure (côté du virage) : coin en (2000 - h, h).
    expect(outline.walls[0]).toBe('M0 304.8L1695.2 304.8L1695.2 2000');
    expect(outline.walls[1]).toBe('M0 -304.8L2304.8 -304.8L2304.8 2000');
    expect(outline.vanes).toHaveLength(3);
  });

  it('dessine un coude rond à rayon, sans aubes', () => {
    const doc = addDuct(createDocument(), [p(0, 0), p(3000, 0), p(3000, 3000)], round);
    const outline = ductOutline(doc.elements[0]);
    expect(outline.walls[0]).toContain('Q');
    expect(outline.vanes).toHaveLength(0);
  });

  it('garde l’inscription lisible (jamais à l’envers)', () => {
    const doc = addDuct(createDocument(), [p(2000, 0), p(0, 0)], rect);
    expect(ductOutline(doc.elements[0]).label.angle).toBe(0);
  });

  it('raccorde une branche sur la paroi de la gaine principale', () => {
    const doc = addDuct(createDocument(), [p(0, 0), p(4000, 0)], rect);
    expect(branchPoint(doc, p(2000, 0), p(2000, 2000))).toEqual(p(2000, 12 * IN));
    // Dans l'axe, ou au bout de la gaine : pas d'embranchement.
    expect(branchPoint(doc, p(2000, 0), p(3000, 0))).toBeNull();
    expect(branchPoint(doc, p(4000, 0), p(4000, 2000))).toBeNull();
  });

  it('trace une seule gaine qui tourne, clic après clic', () => {
    const d = driver('duct-rect');
    d.click(p(0, 0));
    d.click(p(2000, 0));
    d.click(p(2000, 2000));
    d.click(p(2000, 2000)); // même point : termine
    expect(d.state.doc.elements).toHaveLength(1);
    expect(d.state.doc.elements[0]).toMatchObject({
      type: VentType.DUCT,
      points: [p(0, 0), p(2000, 0), p(2000, 2000)],
      shape: 'rect',
      status: 'new',
    });
    expect(d.state.session.start).toBeNull();
  });

  it('commence une nouvelle gaine si la taille change en cours de route', () => {
    const d = driver('duct-round');
    d.click(p(0, 0));
    d.click(p(2000, 0));
    const tool = d.tool;
    tool.click({
      ...{ doc: d.state.doc, session: d.state.session, tolerance: 20 },
      input: { raw: p(4000, 0), point: p(4000, 0), onEndpoint: false, spacing: { minor: 100 } },
      options: { ...defaultOptions(tool), width: 6 * IN },
      commit: (next) => {
        d.state.doc = next;
      },
    });
    expect(d.state.doc.elements.map((e) => e.width)).toEqual([10 * IN, 6 * IN]);
  });

  it('prolonge une gaine existante quand on repart de son bout', () => {
    const d = driver('duct-rect');
    d.state.doc = addDuct(createDocument(), [p(0, 0), p(2000, 0)], rect);
    expect(ductEndingAt(d.state.doc, p(2000, 0), rect)).toEqual({ id: 1, end: 'end' });
    d.click(p(2000, 0));
    d.click(p(2000, 1500));
    expect(d.state.doc.elements).toHaveLength(1);
    expect(d.state.doc.elements[0].points).toEqual([p(0, 0), p(2000, 0), p(2000, 1500)]);
  });

  it('termine la branche en arrivant sur une autre gaine', () => {
    const d = driver('duct-round', { status: 'new' });
    d.state.doc = addDuct(createDocument(), [p(0, 0), p(4000, 0)], rect);
    d.click(p(2000, 2000));
    d.click(p(2000, 0));
    const branch = d.state.doc.elements[1];
    expect(branch.points).toEqual([p(2000, 2000), p(2000, 12 * IN)]);
    expect(d.state.session.start).toBeNull();
  });

  it('se sélectionne par sa paroi, et passe devant un mur', () => {
    const doc = addDuct(createDocument(), [p(0, 0), p(4000, 0)], rect);
    expect(hitTest(doc, p(1000, 12 * IN + 5), 10)).toBe(1);
    expect(hitTest(doc, p(1000, 12 * IN + 50), 10)).toBeNull();
  });
});

describe('unités', () => {
  it('se numérotent automatiquement sans nom', () => {
    let doc = createDocument();
    doc = addUnit(doc, { at: p(0, 0), rotation: 0, length: 1800, depth: 1200, name: '', status: 'new' });
    doc = addUnit(doc, { at: p(0, 0), rotation: 0, length: 1800, depth: 1200, name: '  ', status: 'new' });
    expect(doc.elements.map((e) => e.name)).toEqual(['UTA-1', 'UTA-2']);
    expect(nextUnitName(doc)).toBe('UTA-3');
  });

  it('prend le nom saisi dans le ruban', () => {
    const d = driver('air-unit', { name: ' UT-Toit ' });
    d.click(p(0, 0));
    expect(d.state.doc.elements[0]).toMatchObject({ name: 'UT-Toit', status: 'new' });
  });

  it('se renomme d’un clic dessus', () => {
    const d = driver('air-unit', { status: 'existing' });
    d.click(p(0, 0));
    d.state.answers.push('UTA-Cuisine');
    d.click(p(100, 100)); // à l'intérieur de l'unité
    expect(d.state.doc.elements).toHaveLength(1);
    expect(d.state.doc.elements[0]).toMatchObject({ name: 'UTA-Cuisine', status: 'existing' });

    // Annuler ou laisser vide ne change rien.
    const before = d.state.doc;
    d.click(p(100, 100));
    d.state.answers.push('   ');
    d.click(p(100, 100));
    expect(d.state.doc).toBe(before);
  });
});

describe('diffuseurs', () => {
  const base = { at: p(0, 0), rotation: 0, size: 12 * IN, status: 'new', cfm: '' };

  it('lit le débit saisi', () => {
    expect(parseCfm('150')).toBe(150);
    expect(parseCfm(' 1 200 pcm ')).toBe(1200);
    expect(parseCfm('150 CFM')).toBe(150);
    for (const bad of ['', '  ', 'abc', '0', '-5', '12.5', '100000']) expect(parseCfm(bad)).toBeNull();
  });

  it('inscrit la fonction et le débit', () => {
    expect(diffuserLabel({ flow: 'supply', cfm: 200 })).toBe('200 PCM');
    expect(diffuserLabel({ flow: 'return', cfm: 150 })).toBe('R · 150 PCM');
    expect(diffuserLabel({ flow: 'exhaust', cfm: null })).toBe('E');
    expect(diffuserLabel({ flow: 'supply', cfm: null })).toBe('');
  });

  it('dessine un X pour le soufflage et des hachures pour le retour et l’extraction', () => {
    const half = 152.4; // 6 po, arrondi au centième comme le dessin
    expect(diffuserMarks({ ...base, shape: 'square', flow: 'supply' })).toEqual([
      [p(-half, -half), p(half, half)],
      [p(-half, half), p(half, -half)],
    ]);
    const ret = diffuserMarks({ ...base, shape: 'square', flow: 'return' });
    const ext = diffuserMarks({ ...base, shape: 'square', flow: 'exhaust' });
    expect(ret.length).toBeGreaterThan(2);
    // Retour « / » (y diminue quand x augmente), extraction « \ ».
    expect(ret.every(([a, b]) => (b.y - a.y) / (b.x - a.x) < 0)).toBe(true);
    expect(ext.every(([a, b]) => (b.y - a.y) / (b.x - a.x) > 0)).toBe(true);
  });

  it('arrête les lignes d’un diffuseur rond sur son cercle', () => {
    const r = 6 * IN;
    for (const flow of ['supply', 'return']) {
      for (const [a, b] of diffuserMarks({ ...base, shape: 'round', flow })) {
        expect(Math.hypot(a.x, a.y)).toBeCloseTo(r, 1);
        expect(Math.hypot(b.x, b.y)).toBeCloseTo(r, 1);
      }
    }
  });

  it('dessine une ligne par fente sur un linéaire', () => {
    const marks = diffuserMarks({ ...base, shape: 'linear', flow: 'supply', length: 48 * IN, slots: 3 });
    expect(marks).toHaveLength(3);
  });

  it('se pose avec les options du ruban, sans garder celles d’une autre forme', () => {
    const d = driver('diffuser', { flow: 'return', cfm: '150' });
    d.click(p(1000, 1000));
    expect(d.state.doc.elements[0]).toEqual({
      id: 1,
      type: VentType.DIFFUSER,
      at: p(1000, 1000),
      shape: 'square',
      flow: 'return',
      size: 12 * IN,
      cfm: 150,
      rotation: 0,
      status: 'new',
    });

    const lin = driver('diffuser', { shape: 'linear', slots: '2', rotation: 90 });
    lin.click(p(0, 0));
    expect(lin.state.doc.elements[0]).toMatchObject({ shape: 'linear', length: 48 * IN, slots: 2, rotation: 90 });

    const rnd = driver('diffuser', { shape: 'round' });
    rnd.click(p(0, 0));
    expect(rnd.state.doc.elements[0]).toMatchObject({ shape: 'round', size: 8 * IN, cfm: null });
  });

  it('n’affiche que les options de la forme choisie', () => {
    const tool = findTool('diffuser');
    const shown = (shape) =>
      tool.options.filter((o) => isOptionShown(o, { ...defaultOptions(tool), shape })).map((o) => o.id);
    expect(shown('square')).toEqual(['flow', 'shape', 'size', 'cfm', 'status']);
    expect(shown('round')).toEqual(['flow', 'shape', 'diameter', 'cfm', 'status']);
    expect(shown('linear')).toEqual(['flow', 'shape', 'length', 'slots', 'cfm', 'status', 'rotation']);
  });

  it('change de débit d’un clic dessus, et passe devant la gaine', () => {
    const d = driver('diffuser', { cfm: '100' });
    d.state.doc = addDuct(createDocument(), [p(-2000, 0), p(2000, 0)], rect);
    d.click(p(0, 0));
    expect(hitTest(d.state.doc, p(0, 0), 10)).toBe(2);

    d.state.answers.push('250');
    d.click(p(10, 10));
    expect(d.state.doc.elements).toHaveLength(2);
    expect(d.state.doc.elements[1].cfm).toBe(250);

    // Annulé ou invalide : rien ne change ; vide : le débit est effacé.
    const before = d.state.doc;
    d.click(p(10, 10));
    d.state.answers.push('beaucoup');
    d.click(p(10, 10));
    expect(d.state.doc).toBe(before);
    d.state.answers.push('');
    d.click(p(10, 10));
    expect(d.state.doc.elements[1].cfm).toBeNull();
  });

  it('figurent dans la légende, une rangée par fonction', () => {
    expect(legendRows().filter((r) => r.kind === 'diffuser').map((r) => r.flow)).toEqual([
      'supply',
      'return',
      'exhaust',
    ]);
  });
});

describe('fichier', () => {
  it('relit gaines, unités, diffuseurs et légende, et rejette un statut inconnu', () => {
    let doc = addDuct(createDocument(), [p(0, 0), p(2000, 0), p(2000, 900)], rect);
    doc = addDuct(doc, [p(0, 3000), p(2000, 3000)], round);
    doc = addUnit(doc, { at: p(5000, 0), rotation: 90, length: 1800, depth: 1200, name: 'UTA-1', status: 'demolished' });
    doc = addDiffuser(doc, { at: p(1000, 0), shape: 'square', flow: 'supply', size: 12 * IN, cfm: '200', status: 'new' });
    doc = addDiffuser(doc, {
      at: p(3000, 0), shape: 'linear', flow: 'exhaust', size: 12 * IN, length: 48 * IN, slots: 2, rotation: 90, cfm: '', status: 'existing',
    });
    const legend = driver('vent-legend');
    legend.state.doc = doc;
    legend.click(p(-3000, 0));
    doc = legend.state.doc;

    const reread = parsePlan(serializePlan(doc));
    expect(reread.skipped).toBe(0);
    expect(reread.doc.elements).toEqual(doc.elements);

    const broken = JSON.parse(serializePlan(doc));
    broken.pages[0].doc.elements[0].status = 'peut-être';
    expect(parsePlan(JSON.stringify(broken)).skipped).toBe(1);
  });
});

describe('gaine en trait simple', () => {
  it('se trace point à point en une seule gaine, sans largeur ni dimension', () => {
    const d = driver('duct-line');
    d.click(p(0, 0));
    d.click(p(3000, 0));
    d.click(p(3000, 2000));
    const ducts = d.state.doc.elements.filter((e) => e.type === VentType.DUCT);
    expect(ducts).toHaveLength(1);
    expect(ducts[0]).toMatchObject({ shape: 'line', status: 'new', points: [p(0, 0), p(3000, 0), p(3000, 2000)] });
    expect(ducts[0].width).toBeUndefined();

    const outline = ductOutline(ducts[0]);
    expect(outline.walls).toEqual(['M0 0L3000 0L3000 2000']);
    expect(outline.label).toBeNull();
  });

  it('se sélectionne sur son trait et se relit d’un fichier', () => {
    const doc = addDuct(createDocument(), [p(0, 0), p(2000, 0)], { shape: 'line', status: 'existing' });
    expect(hitTest(doc, p(1000, 15), 20)).toBe(1);
    expect(parsePlan(serializePlan(doc)).doc.elements).toEqual(doc.elements);
  });
});
