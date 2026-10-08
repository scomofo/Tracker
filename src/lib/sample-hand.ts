import type { FingerId, Pt } from "./finger-track";

type V = readonly [number, number];

const WRIST: V = [0.06, 0.02];

const POSES: Record<FingerId, { ext: readonly [V, V, V, V]; curl: readonly [V, V, V, V] }> = {
  thumb: {
    ext: [
      [-0.16, 0.2],
      [-0.36, 0.36],
      [-0.5, 0.55],
      [-0.62, 0.74],
    ],
    curl: [
      [-0.16, 0.2],
      [-0.3, 0.26],
      [-0.34, 0.14],
      [-0.24, 0.06],
    ],
  },
  index: {
    ext: [
      [-0.2, 0.58],
      [-0.2, 0.94],
      [-0.2, 1.2],
      [-0.2, 1.44],
    ],
    curl: [
      [-0.2, 0.58],
      [-0.18, 0.82],
      [-0.1, 0.7],
      [-0.04, 0.56],
    ],
  },
  middle: {
    ext: [
      [0.02, 0.6],
      [0.02, 0.98],
      [0.02, 1.26],
      [0.02, 1.5],
    ],
    curl: [
      [0.02, 0.6],
      [0.04, 0.84],
      [0.1, 0.72],
      [0.14, 0.58],
    ],
  },
  ring: {
    ext: [
      [0.22, 0.54],
      [0.24, 0.88],
      [0.25, 1.12],
      [0.26, 1.32],
    ],
    curl: [
      [0.22, 0.54],
      [0.24, 0.76],
      [0.3, 0.64],
      [0.32, 0.5],
    ],
  },
  pinky: {
    ext: [
      [0.4, 0.44],
      [0.44, 0.7],
      [0.46, 0.88],
      [0.48, 1.04],
    ],
    curl: [
      [0.4, 0.44],
      [0.42, 0.62],
      [0.46, 0.52],
      [0.44, 0.4],
    ],
  },
};

const ORDER: readonly FingerId[] = ["thumb", "index", "middle", "ring", "pinky"];

/** A moving schematic hand, in the same normalized space as a camera frame. */
export function sampleHand(timeSec: number, extended: FingerId): Pt[] {
  const local: V[] = [WRIST];
  for (const id of ORDER) {
    const pose = id === extended ? POSES[id].ext : POSES[id].curl;
    local.push(...pose);
  }
  const cx = 0.52 + 0.2 * Math.sin(timeSec * 0.65);
  const cy = 0.5 + 0.14 * Math.sin(timeSec * 1.05 + 0.6);
  const rot = 0.28 * Math.sin(timeSec * 0.4);
  const scale = 0.15;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  return local.map(([lx, ly]) => {
    const x = lx;
    const y = -ly;
    return {
      x: cx + (x * cos - y * sin) * scale,
      y: cy + (x * sin + y * cos) * scale,
      z: 0,
    };
  });
}
