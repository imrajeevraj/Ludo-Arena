import { describe, expect, it } from 'vitest';
import {
  clamp01,
  createPresentationRng,
  dampedSpring,
  easeInCubic,
  easeInOutCubic,
  easeOutCubic,
  easeOutQuint,
  getFrontFacingDieFace,
  lerp,
  parabolicHop,
  quaternionFromCssEuler,
  slerpQuaternion
} from './easing';

describe('P04.2 — Motion Mathematics, Easing & Quaternion Orientation Utilities', () => {
  it('clamps invalid inputs safely and evaluates easing, damped spring, and parabolic hop curves', () => {
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(2)).toBe(1);
    expect(clamp01(Number.NaN)).toBe(0);
    expect(clamp01(0.4)).toBe(0.4);

    expect(lerp(10, 20, 0.25)).toBe(12.5);
    expect(easeInCubic(0.5)).toBeCloseTo(0.125, 5);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 5);
    expect(easeInOutCubic(0.25)).toBeCloseTo(0.0625, 5);
    expect(easeInOutCubic(0.75)).toBeCloseTo(0.9375, 5);
    expect(easeOutQuint(1)).toBe(1);

    expect(dampedSpring(0)).toBe(0);
    expect(dampedSpring(1)).toBe(1);
    expect(dampedSpring(0.5)).toBeGreaterThan(0.5);

    // Parabolic hop: 0 at ends, -height at apex (t=0.5)
    expect(parabolicHop(0, 0.4)).toBeCloseTo(0, 6);
    expect(parabolicHop(0.5, 0.4)).toBeCloseTo(-0.4, 6);
    expect(parabolicHop(1, 0.4)).toBeCloseTo(0, 6);
  });

  it('performs unit-quaternion SLERP across normal, near-identical, and antipodal pairs and deterministic presentation RNG', () => {
    const q1 = quaternionFromCssEuler({ x: 0, y: 0, z: 0 });
    const q2 = quaternionFromCssEuler({ x: 0, y: 90, z: 0 });
    const mid = slerpQuaternion(q1, q2, 0.5);
    expect(Math.hypot(mid.x, mid.y, mid.z, mid.w)).toBeCloseTo(1, 5);

    // Near-identical shortcut branch (dot > 0.9995)
    const almostSame = slerpQuaternion(q1, q1, 0.5);
    expect(almostSame.w).toBeCloseTo(1, 5);

    // Antipodal negative-dot shortest-arc flip branch
    const negQ2 = { x: -q2.x, y: -q2.y, z: -q2.z, w: -q2.w };
    const antiMid = slerpQuaternion(q1, negQ2, 0.5);
    expect(Math.hypot(antiMid.x, antiMid.y, antiMid.z, antiMid.w)).toBeCloseTo(1, 5);

    expect(getFrontFacingDieFace({ x: 90, y: 0, z: 0 }).face).toBe(6);

    const rngA = createPresentationRng(12345);
    const rngB = createPresentationRng(12345);
    expect([rngA(), rngA(), rngA()]).toEqual([rngB(), rngB(), rngB()]);
  });
});
