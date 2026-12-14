import { describe, expect, it } from 'vitest';
import {
  defaultOptions,
  domainOfTool,
  findTool,
  getDomains,
  registerCommonTool,
  registerDomain,
  toolForKey,
} from './registry.js';

const tool = (id, key, options) => ({
  id,
  label: id,
  key,
  keyLabel: key.replace('Key', ''),
  hint: '',
  click() {},
  options,
});

describe('registre des domaines et outils', () => {
  registerDomain({ id: 'archi', label: 'Archi', tools: [tool('mur', 'KeyM'), tool('porte', 'KeyP')] });
  registerCommonTool(tool('gomme', 'KeyG'));

  it('retrouve un outil par id et par touche', () => {
    expect(findTool('porte').id).toBe('porte');
    expect(toolForKey('KeyM').id).toBe('mur');
    expect(toolForKey('KeyZ')).toBeNull();
  });

  it('connaît le domaine de chaque outil', () => {
    expect(domainOfTool('mur')).toBe('archi');
    expect(domainOfTool('gomme')).toBeNull(); // outil commun
    expect(getDomains().map((d) => d.id)).toEqual(['archi']);
  });

  it('refuse deux outils sur la même touche', () => {
    expect(() => registerDomain({ id: 'ventil', label: 'V', tools: [tool('conduit', 'KeyM')] })).toThrow(
      /Touche M/,
    );
  });

  it('refuse un domaine en double', () => {
    expect(() => registerDomain({ id: 'archi', label: 'Archi', tools: [] })).toThrow();
  });

  it('donne les valeurs par défaut des options', () => {
    const t = tool('x', 'KeyX', [
      { kind: 'length', id: 'width', label: '', values: [1, 2], default: 2 },
      { kind: 'cycle', id: 'side', label: '', values: ['a', 'b'], default: 'a' },
    ]);
    expect(defaultOptions(t)).toEqual({ width: 2, side: 'a' });
    expect(defaultOptions(tool('y', 'KeyY'))).toEqual({});
  });
});
