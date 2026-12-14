import { describe, expect, it } from 'vitest';
import { formatLength, MM_PER_FOOT, MM_PER_INCH, UnitSystem } from './units.js';

const { METRIC, IMPERIAL } = UnitSystem;

describe('formatLength — métrique', () => {
  it('arrondit au millimètre', () => {
    expect(formatLength(1250.4, METRIC)).toBe('1250 mm');
  });

  it("n'affiche jamais « -0 mm »", () => {
    expect(formatLength(-0.2, METRIC)).toBe('0 mm');
  });
});

describe('formatLength — impérial', () => {
  it('affiche les pieds et pouces', () => {
    expect(formatLength(12 * MM_PER_FOOT + 6 * MM_PER_INCH, IMPERIAL)).toBe(`12'-6"`);
  });

  it('affiche 0" pour un nombre exact de pieds', () => {
    expect(formatLength(3 * MM_PER_FOOT, IMPERIAL)).toBe(`3'-0"`);
  });

  it('affiche seulement les pouces sous 1 pied', () => {
    expect(formatLength(8 * MM_PER_INCH, IMPERIAL)).toBe('8"');
  });

  it('réduit les fractions (4/8 → 1/2)', () => {
    expect(formatLength(6.5 * MM_PER_INCH, IMPERIAL)).toBe('6 1/2"');
  });

  it('arrondit au 1/8 po le plus proche', () => {
    expect(formatLength(1 * MM_PER_INCH + 3.2, IMPERIAL)).toBe('1 1/8"');
  });

  it('reporte 11 15/16" arrondi vers le pied suivant', () => {
    expect(formatLength(MM_PER_FOOT - 0.05 * MM_PER_INCH, IMPERIAL)).toBe(`1'-0"`);
  });

  it('gère les valeurs négatives sans « -0" »', () => {
    expect(formatLength(-2 * MM_PER_FOOT, IMPERIAL)).toBe(`-2'-0"`);
    expect(formatLength(-0.1, IMPERIAL)).toBe('0"');
  });
});
