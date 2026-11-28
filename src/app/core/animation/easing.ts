import { Dice3DRotation } from '../models/animation.models';

/**
 * Pure, clamped motion mathematics and 3D rotation utilities (`P04.2`, `P04.3`, `P04.4`).
 */

export function clamp01(t: number): number {
  if (!Number.isFinite(t)) return 0;
  return t <= 0 ? 0 : t >= 1 ? 1 : t;
}

export function lerp(a: number, b: number, t: number): number {
  const c = clamp01(t);
  return a + (b - a) * c;
}

export function easeInCubic(t: number): number {
  const c = clamp01(t);
  return c * c * c;
}

export function easeOutCubic(t: number): number {
  const c = 1 - clamp01(t);
  return 1 - c * c * c;
}

export function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function easeOutQuint(t: number): number {
  const c = 1 - clamp01(t);
  return 1 - c * c * c * c * c;
}

/**
 * Normalized damped spring overshoot settling to 1.0 at t=1.
 */
export function dampedSpring(t: number, damping = 6, frequency = 12): number {
  const c = clamp01(t);
  if (c === 0) return 0;
  if (c === 1) return 1;
  return 1 - Math.exp(-damping * c) * Math.cos(frequency * c);
}

/**
 * Canonical parabolic hop elevation: height(t) = 4 * hopHeight * t * (1 - t) (`P04.4`).
 * Returns negative cell-size units (upward lift) so 0 at takeoff/landing and -hopHeight at apex (t=0.5).
 */
export function parabolicHop(t: number, hopHeightCells: number): number {
  const c = clamp01(t);
  return -4 * hopHeightCells * c * (1 - c);
}

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Quaternion {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

const DEG_TO_RAD = Math.PI / 180;

/**
 * Converts CSS right-handed `rotateX(x) rotateY(y) rotateZ(z)` Euler angles (degrees)
 * into a unit quaternion matching CSS transform composition order (q = qx * qy * qz).
 */
export function quaternionFromCssEuler(rot: Dice3DRotation): Quaternion {
  const hx = (rot.x * DEG_TO_RAD) * 0.5;
  const hy = (rot.y * DEG_TO_RAD) * 0.5;
  const hz = (rot.z * DEG_TO_RAD) * 0.5;

  const sx = Math.sin(hx);
  const cx = Math.cos(hx);
  const sy = Math.sin(hy);
  const cy = Math.cos(hy);
  const sz = Math.sin(hz);
  const cz = Math.cos(hz);

  // q = qx * qy * qz
  const qx = sx * cy * cz + cx * sy * sz;
  const qy = cx * sy * cz - sx * cy * sz;
  const qz = cx * cy * sz + sx * sy * cz;
  const qw = cx * cy * cz - sx * sy * sz;
  const len = Math.hypot(qx, qy, qz, qw) || 1;
  return { x: qx / len, y: qy / len, z: qz / len, w: qw / len };
}

/**
 * Spherical linear interpolation (SLERP) between two unit quaternions (shortest arc).
 */
export function slerpQuaternion(a: Quaternion, b: Quaternion, t: number): Quaternion {
  const c = clamp01(t);
  let dot = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  let bx = b.x;
  let by = b.y;
  let bz = b.z;
  let bw = b.w;

  if (dot < 0) {
    dot = -dot;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }

  if (dot > 0.9995) {
    const x = a.x + (bx - a.x) * c;
    const y = a.y + (by - a.y) * c;
    const z = a.z + (bz - a.z) * c;
    const w = a.w + (bw - a.w) * c;
    const len = Math.hypot(x, y, z, w) || 1;
    return { x: x / len, y: y / len, z: z / len, w: w / len };
  }

  const theta0 = Math.acos(Math.min(1, Math.max(-1, dot)));
  const sinTheta0 = Math.sin(theta0);
  const theta = theta0 * c;
  const s0 = Math.sin(theta0 - theta) / sinTheta0;
  const s1 = Math.sin(theta) / sinTheta0;
  return {
    x: a.x * s0 + bx * s1,
    y: a.y * s0 + by * s1,
    z: a.z * s0 + bz * s1,
    w: a.w * s0 + bw * s1
  };
}

/**
 * Rotates a 3D vector `v` by unit quaternion `q` (used to verify which die face points to +Z viewer).
 */
export function rotateVec3ByQuaternion(v: Vec3, q: Quaternion): Vec3 {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return {
    x: v.x + q.w * tx + (q.y * tz - q.z * ty),
    y: v.y + q.w * ty + (q.z * tx - q.x * tz),
    z: v.z + q.w * tz + (q.x * ty - q.y * tx)
  };
}

/**
 * Local outward face normals of the 6 cube faces in `Dice3DComponent` before cube rotation.
 */
export const DICE_FACE_LOCAL_NORMALS: Record<number, Vec3> = {
  1: { x: 0, y: 0, z: 1 },   // front  (rotateY(0))
  2: { x: 0, y: 0, z: -1 },  // back   (rotateY(180))
  3: { x: 1, y: 0, z: 0 },   // right  (rotateY(90))
  4: { x: -1, y: 0, z: 0 },  // left   (rotateY(-90))
  5: { x: 0, y: -1, z: 0 },  // top    (rotateX(90) -> CSS +Y is down, so top normal is (0,-1,0) -> +Z after rotateX(-90))
  6: { x: 0, y: 1, z: 0 }    // bottom (rotateX(-90) -> bottom normal is (0,+1,0) -> +Z after rotateX(+90))
};

/**
 * Determines which die face (1..6) is pointing most directly toward the viewer (+Z)
 * for any given CSS 3D Euler rotation, along with angular alignment error in degrees.
 */
export function getFrontFacingDieFace(rot: Dice3DRotation): { face: number; angleErrorDeg: number } {
  const q = quaternionFromCssEuler(rot);
  let bestFace = 1;
  let bestDot = -Infinity;

  for (let face = 1; face <= 6; face++) {
    const worldNormal = rotateVec3ByQuaternion(DICE_FACE_LOCAL_NORMALS[face], q);
    if (worldNormal.z > bestDot) {
      bestDot = worldNormal.z;
      bestFace = face;
    }
  }

  const clampedDot = Math.max(-1, Math.min(1, bestDot));
  const angleErrorDeg = (Math.acos(clampedDot) * 180) / Math.PI;
  return { face: bestFace, angleErrorDeg };
}

/**
 * Presentation-only deterministic PRNG (Mulberry32) used exclusively for visual spin variation.
 * Strictly isolated from authoritative `DiceProbabilityService` RNG (`P04.3`).
 */
export function createPresentationRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
