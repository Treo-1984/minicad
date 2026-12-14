import { describe, expect, it } from 'vitest';
import { doorGeometry, placeOpening, windowGeometry } from './opening.js';

const wall = { id: 1, type: 'wall', a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, thickness: 200 };

describe('placeOpening', () => {
  it('centre l’ouverture sous le curseur et choisit le côté', () => {
    expect(placeOpening(wall, { x: 1500, y: 300 }, 900)).toEqual({ offset: 1500, swing: 1 });
    expect(placeOpening(wall, { x: 1500, y: -300 }, 900).swing).toBe(-1);
  });

  it('garde l’ouverture entièrement dans le mur', () => {
    expect(placeOpening(wall, { x: 100, y: 0 }, 900).offset).toBe(450);
    expect(placeOpening(wall, { x: 3990, y: 0 }, 900).offset).toBe(3550);
  });

  it('accroche la position au pas donné', () => {
    expect(placeOpening(wall, { x: 1530, y: 0 }, 900, 100).offset).toBe(1500);
  });

  it('refuse un mur trop court', () => {
    const short = { ...wall, b: { x: 800, y: 0 } };
    expect(placeOpening(short, { x: 400, y: 0 }, 900)).toBeNull();
  });
});

describe('doorGeometry', () => {
  const door = { offset: 2000, width: 900, swing: 1, hinge: 'start' };

  it('place la charnière sur la face du mur, du côté d’ouverture', () => {
    const g = doorGeometry(wall, door);
    expect(g.hinge).toEqual({ x: 1550, y: 100 });
    expect(g.leafEnd).toEqual({ x: 1550, y: 1000 }); // feuille perpendiculaire, ouverte
    expect(g.arcEnd).toEqual({ x: 2450, y: 100 });
    expect(g.radius).toBe(900);
  });

  it('inverse la charnière et le côté', () => {
    const g = doorGeometry(wall, { ...door, swing: -1, hinge: 'end' });
    expect(g.hinge).toEqual({ x: 2450, y: -100 });
    expect(g.leafEnd).toEqual({ x: 2450, y: -1000 });
    expect(g.arcEnd).toEqual({ x: 1550, y: -100 });
  });

  it('donne un sens d’arc différent selon le côté', () => {
    const a = doorGeometry(wall, door).sweep;
    const b = doorGeometry(wall, { ...door, swing: -1 }).sweep;
    expect(a).not.toBe(b);
  });
});

describe('windowGeometry', () => {
  it('dessine les faces du mur et la vitre sur la largeur de la fenêtre', () => {
    const g = windowGeometry(wall, { offset: 1000, width: 600 });
    expect(g.faces[0]).toEqual([
      { x: 700, y: -100 },
      { x: 1300, y: -100 },
    ]);
    expect(g.glass).toHaveLength(2);
    expect(g.jambs).toEqual([
      { x: 700, y: 0 },
      { x: 1300, y: 0 },
    ]);
  });
});
