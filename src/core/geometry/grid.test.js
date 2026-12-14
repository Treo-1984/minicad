import { describe, expect, it } from 'vitest';
import { MM_PER_INCH, UnitSystem } from '../units/units.js';
import { gridSpacing, snapPoint, snapValue } from './grid.js';

describe('gridSpacing', () => {
  it('choisit un pas fin quand on est très zoomé', () => {
    expect(gridSpacing(2, UnitSystem.METRIC).minor).toBe(10); // 10 mm = 20 px
  });

  it('choisit un pas plus grossier quand on dézoome', () => {
    expect(gridSpacing(0.05, UnitSystem.METRIC).minor).toBe(500); // 500 mm = 25 px
  });

  it('utilise des pas impériaux ronds', () => {
    expect(gridSpacing(1, UnitSystem.IMPERIAL).minor).toBeCloseTo(MM_PER_INCH);
  });

  it('retourne le plus grand pas si aucun ne suffit', () => {
    expect(gridSpacing(1e-6, UnitSystem.METRIC).minor).toBe(5000);
  });
});

describe('snap', () => {
  it('arrondit au multiple le plus proche', () => {
    expect(snapValue(149, 100)).toBe(100);
    expect(snapValue(151, 100)).toBe(200);
    expect(snapValue(-151, 100)).toBe(-200);
  });

  it('accroche un point', () => {
    expect(snapPoint({ x: 1234, y: 987 }, 100)).toEqual({ x: 1200, y: 1000 });
  });
});
