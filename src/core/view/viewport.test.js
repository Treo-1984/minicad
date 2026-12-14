import { describe, expect, it } from 'vitest';
import {
  centerOn,
  createViewport,
  MAX_SCALE,
  pan,
  screenToWorld,
  worldToScreen,
  zoomAt,
} from './viewport.js';

describe('viewport', () => {
  const vp = createViewport({ scale: 0.5, offsetX: 100, offsetY: 50 });

  it('worldToScreen et screenToWorld sont réciproques', () => {
    const world = { x: 1234, y: -567 };
    const back = screenToWorld(vp, worldToScreen(vp, world));
    expect(back.x).toBeCloseTo(world.x);
    expect(back.y).toBeCloseTo(world.y);
  });

  it('pan ne modifie pas le viewport original', () => {
    const moved = pan(vp, 10, -20);
    expect(moved).toEqual({ scale: 0.5, offsetX: 110, offsetY: 30 });
    expect(vp.offsetX).toBe(100);
  });

  it('zoomAt garde le point du monde sous le curseur', () => {
    const cursor = { x: 400, y: 300 };
    const before = screenToWorld(vp, cursor);
    const after = screenToWorld(zoomAt(vp, cursor, 2), cursor);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('zoomAt borne l’échelle', () => {
    expect(zoomAt(vp, { x: 0, y: 0 }, 1e6).scale).toBe(MAX_SCALE);
  });

  it('centerOn place le point au centre de l’écran', () => {
    const centered = centerOn(vp, { x: 2000, y: 1000 }, 800, 600);
    expect(worldToScreen(centered, { x: 2000, y: 1000 })).toEqual({ x: 400, y: 300 });
  });
});
