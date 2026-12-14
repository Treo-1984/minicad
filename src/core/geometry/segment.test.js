import { describe, expect, it } from 'vitest';
import { constrainOrtho, nearestPoint, projectOnSegment, sideOfSegment } from './segment.js';

describe('projectOnSegment', () => {
  const a = { x: 0, y: 0 };
  const b = { x: 1000, y: 0 };

  it('projette au milieu du segment', () => {
    const r = projectOnSegment({ x: 250, y: 40 }, a, b);
    expect(r.t).toBeCloseTo(0.25);
    expect(r.point).toEqual({ x: 250, y: 0 });
    expect(r.distance).toBeCloseTo(40);
  });

  it('borne la projection aux extrémités', () => {
    const r = projectOnSegment({ x: -300, y: 400 }, a, b);
    expect(r.t).toBe(0);
    expect(r.distance).toBeCloseTo(500);
  });

  it('gère un segment de longueur nulle', () => {
    expect(projectOnSegment({ x: 3, y: 4 }, a, a).distance).toBeCloseTo(5);
  });
});

describe('sideOfSegment', () => {
  it('distingue les deux côtés (axe Y vers le bas)', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 100, y: 0 };
    expect(sideOfSegment({ x: 50, y: 10 }, a, b)).toBe(1); // en dessous
    expect(sideOfSegment({ x: 50, y: -10 }, a, b)).toBe(-1); // au-dessus
  });
});

describe('constrainOrtho', () => {
  it("garde l'axe dominant", () => {
    expect(constrainOrtho({ x: 0, y: 0 }, { x: 500, y: 30 })).toEqual({ x: 500, y: 0 });
    expect(constrainOrtho({ x: 0, y: 0 }, { x: 20, y: -400 })).toEqual({ x: 0, y: -400 });
  });
});

describe('nearestPoint', () => {
  const points = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ];

  it('retourne le point le plus proche dans la tolérance', () => {
    expect(nearestPoint(points, { x: 95, y: 3 }, 10)).toEqual({ x: 100, y: 0 });
  });

  it('retourne null hors tolérance', () => {
    expect(nearestPoint(points, { x: 50, y: 50 }, 10)).toBeNull();
  });
});
