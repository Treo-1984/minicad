import { describe, expect, it } from 'vitest';
import { canRedo, canUndo, commit, createHistory, redo, undo } from './history.js';

describe('history', () => {
  it('annule puis rétablit', () => {
    let h = commit(commit(createHistory('A'), 'B'), 'C');
    h = undo(h);
    expect(h.present).toBe('B');
    h = undo(h);
    expect(h.present).toBe('A');
    expect(canUndo(h)).toBe(false);
    h = redo(h);
    expect(h.present).toBe('B');
    expect(canRedo(h)).toBe(true);
  });

  it('une nouvelle modification efface ce qui pouvait être rétabli', () => {
    const h = commit(undo(commit(createHistory('A'), 'B')), 'C');
    expect(h.present).toBe('C');
    expect(canRedo(h)).toBe(false);
  });

  it('ignore un commit sans changement', () => {
    const h = createHistory('A');
    expect(commit(h, 'A')).toBe(h);
  });

  it('ne fait rien sans historique', () => {
    const h = createHistory('A');
    expect(undo(h)).toBe(h);
    expect(redo(h)).toBe(h);
  });
});
