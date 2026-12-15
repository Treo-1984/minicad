import { describe, expect, it } from 'vitest';
import { UnitSystem } from '../units/units.js';
import { chooseScale, drawingArea, fits, formatDate, planPlacement, SCALES, SHEET } from './sheet.js';

const FT = 304.8;
const box = (wFt, hFt) => ({ x: 0, y: 0, width: wFt * FT, height: hFt * FT });

describe('impression 11×17', () => {
  it('garde le cartouche hors de la zone de dessin', () => {
    const area = drawingArea();
    expect(area.y + area.height).toBeLessThanOrEqual(SHEET.height - SHEET.margin - SHEET.titleHeight);
    expect(area.x + area.width).toBeLessThanOrEqual(SHEET.width - SHEET.margin);
  });

  it('prend la plus grande échelle où tout le plan tient', () => {
    // Zone de dessin ≈ 15,7" × 9,2" : 60' × 30' tient au 1/4" (15" × 7,5").
    expect(chooseScale(box(60, 30), UnitSystem.IMPERIAL)).toMatchObject({ label: '1/4" = 1\'-0"', fits: true });
    expect(chooseScale(box(100, 60), UnitSystem.IMPERIAL).label).toBe('1/8" = 1\'-0"');
    expect(chooseScale(box(10, 5), UnitSystem.IMPERIAL).label).toBe('1" = 1\'-0"');
  });

  it('propose des échelles métriques en affichage métrique', () => {
    expect(chooseScale(box(60, 30), UnitSystem.METRIC).label).toBe('1:50');
  });

  it('signale un plan trop grand pour la feuille', () => {
    const huge = box(10000, 10000);
    expect(chooseScale(huge, UnitSystem.IMPERIAL)).toMatchObject({ label: '1/32" = 1\'-0"', fits: false });
    expect(fits(huge, 384)).toBe(false);
  });

  it('centre le plan dans la zone de dessin', () => {
    const bounds = { x: 1000, y: -500, width: 4800, height: 2400 };
    const { k, tx, ty } = planPlacement(bounds, 48);
    const area = drawingArea();
    expect(k).toBeCloseTo(1 / 48);
    expect((bounds.x + bounds.width / 2) * k + tx).toBeCloseTo(area.x + area.width / 2);
    expect((bounds.y + bounds.height / 2) * k + ty).toBeCloseTo(area.y + area.height / 2);
  });

  it('date au format AAAA-MM-JJ', () => {
    expect(formatDate(new Date(2026, 11, 5))).toBe('2026-12-05');
  });
});

describe('échelles au choix', () => {
  it('propose les échelles de détail et d’ingénieur, triées', () => {
    const labels = SCALES[UnitSystem.IMPERIAL].map((s) => s.label);
    expect(labels).toEqual(expect.arrayContaining(['3" = 1\'-0"', '1 1/2" = 1\'-0"', '1/64" = 1\'-0"', '1" = 20\'-0"']));
    const ratios = SCALES[UnitSystem.IMPERIAL].map((s) => s.ratio);
    expect(ratios).toEqual([...ratios].sort((a, b) => a - b));
    expect(SCALES[UnitSystem.METRIC].map((s) => s.label)).toEqual(expect.arrayContaining(['1:10', '1:150']));
  });

  it('le choix automatique ne prend pas les nouvelles échelles', () => {
    const tiny = { x: 0, y: 0, width: 100, height: 100 };
    expect(chooseScale(tiny, UnitSystem.IMPERIAL).label).toBe('1" = 1\'-0"');
  });
});
