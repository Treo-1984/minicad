import { describe, expect, it } from 'vitest';
import { parsePlan, serializePlan } from '../../core/io/planFile.js';
import { createDocument } from '../../core/model/document.js';
import { defaultOptions, domainOfTool, findTool, getCommonTools } from '../../core/tools/registry.js';
import '../index.js';
import { addTitleBlock, blockSize, editTitleBlock, LAYOUT } from './cartouche.js';

const p = (x, y) => ({ x, y });

function driver(options = {}) {
  const tool = findTool('title-block');
  const state = { doc: createDocument(), answers: [] };
  const click = (point) =>
    tool.click({
      doc: state.doc,
      input: { raw: point, point, onEndpoint: false, spacing: { minor: 100, major: 1000 } },
      tolerance: 20,
      options: { ...defaultOptions(tool), ...options },
      session: {},
      commit: (next) => {
        state.doc = next;
      },
      ask: () => (state.answers.length ? state.answers.shift() : null),
    });
  return { state, click };
}

describe('cartouche', () => {
  it('est un outil commun, visible dans tous les onglets', () => {
    expect(domainOfTool('title-block')).toBeNull();
    expect(getCommonTools().map((t) => t.id)).toContain('title-block');
  });

  it('se pose avec le nom du projet et l’adresse saisis dans le ruban', () => {
    const d = driver({ project: ' Tour A ', address: '123, rue Principale, Québec' });
    d.click(p(0, 0));
    expect(d.state.doc.elements[0]).toMatchObject({
      type: 'title-block',
      at: p(0, 0),
      project: 'Tour A',
      address: '123, rue Principale, Québec',
    });
  });

  it('s’élargit pour une longue adresse', () => {
    const short = { project: 'A', address: 'B' };
    const long = { project: 'A', address: 'x'.repeat(80) };
    expect(blockSize(short).x).toBe(LAYOUT.minWidth);
    expect(blockSize(long).x).toBeGreaterThan(LAYOUT.minWidth);
  });

  it('se modifie d’un clic dessus ; annuler une question garde la ligne', () => {
    const d = driver({ project: 'Tour A', address: 'Vieille adresse' });
    d.click(p(0, 0));
    d.state.answers.push(null, 'Nouvelle adresse'); // projet : annulé
    d.click(p(500, 300));
    expect(d.state.doc.elements).toHaveLength(1);
    expect(d.state.doc.elements[0]).toMatchObject({ project: 'Tour A', address: 'Nouvelle adresse' });

    const before = d.state.doc;
    expect(editTitleBlock(before, before.elements[0], () => null)).toBe(before);
  });

  it('est relu depuis un fichier', () => {
    const doc = addTitleBlock(createDocument(), { at: p(10, 20), project: 'Tour A', address: '' });
    const reread = parsePlan(serializePlan(doc));
    expect(reread.skipped).toBe(0);
    expect(reread.doc.elements).toEqual(doc.elements);
  });
});
