export type Pt = { x: number; y: number; z: number };

export const FINGERS = [
  { id: "thumb", label: "Thumb", tip: 4, pip: 3, mcp: 2 },
  { id: "index", label: "Index", tip: 8, pip: 6, mcp: 5 },
  { id: "middle", label: "Middle", tip: 12, pip: 10, mcp: 9 },
  { id: "ring", label: "Ring", tip: 16, pip: 14, mcp: 13 },
  { id: "pinky", label: "Pinky", tip: 20, pip: 18, mcp: 17 },
] as const;

export type FingerId = (typeof FINGERS)[number]["id"];
export type FingerSpec = (typeof FINGERS)[number];
export type HandName = "Left" | "Right" | "Unknown";

export const HAND_BONES: readonly [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
];

const CHAINS: Record<FingerId, readonly number[]> = {
  thumb: [0, 1, 2, 3, 4],
  index: [0, 5, 6, 7, 8],
  middle: [0, 9, 10, 11, 12],
  ring: [0, 13, 14, 15, 16],
  pinky: [0, 17, 18, 19, 20],
};

export function fingerSpec(id: FingerId): FingerSpec {
  const found = FINGERS.find((finger) => finger.id === id);
  if (!found) return FINGERS[1];
  return found;
}

export function fingerChain(id: FingerId): readonly number[] {
  return CHAINS[id];
}

export function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** A finger counts as extended when the tip is clearly past the middle joint. */
export function isFingerExtended(landmarks: readonly { x: number; y: number }[], finger: FingerSpec): boolean {
  const wrist = landmarks[0];
  const tip = landmarks[finger.tip];
  const pip = landmarks[finger.pip];
  const mcp = landmarks[finger.mcp];
  if (!wrist || !tip || !pip || !mcp) return false;
  const stretched = distance(tip, mcp) > distance(pip, mcp) * 1.18;
  const out = distance(tip, wrist) > distance(pip, wrist) * 1.02;
  return stretched && out;
}

/**
 * The model assumes a mirrored selfie. Browser frames are not mirrored,
 * so the anatomical label is swapped once, regardless of how we display it.
 */
export function actualHand(modelLabel: string): HandName {
  if (modelLabel === "Left") return "Right";
  if (modelLabel === "Right") return "Left";
  return "Unknown";
}

function alpha(dt: number, cutoff: number): number {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

class LowPass {
  private value: number | null = null;

  filter(next: number, factor: number): number {
    this.value = this.value == null ? next : factor * next + (1 - factor) * this.value;
    return this.value;
  }

  last(): number | null {
    return this.value;
  }

  reset(): void {
    this.value = null;
  }
}

/** One Euro filter — smooth when the fingertip is still, quick when it moves. */
export class OneEuroFilter {
  private position = new LowPass();
  private speed = new LowPass();
  private lastTime: number | null = null;
  private minCutoff: number;
  private beta: number;
  private derivativeCutoff: number;

  constructor(minCutoff = 1.2, beta = 6, derivativeCutoff = 1) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.derivativeCutoff = derivativeCutoff;
  }

  filter(value: number, timeSec: number): number {
    if (this.lastTime == null) {
      this.lastTime = timeSec;
      return this.position.filter(value, 1);
    }
    const dt = Math.max(1e-3, timeSec - this.lastTime);
    this.lastTime = timeSec;
    const previous = this.position.last() ?? value;
    const derivative = (value - previous) / dt;
    const smoothedDerivative = this.speed.filter(derivative, alpha(dt, this.derivativeCutoff));
    const cutoff = this.minCutoff + this.beta * Math.abs(smoothedDerivative);
    return this.position.filter(value, alpha(dt, cutoff));
  }

  reset(): void {
    this.position.reset();
    this.speed.reset();
    this.lastTime = null;
  }
}

export type TrackSample = {
  finger: FingerId;
  x: number;
  y: number;
  extended: boolean;
  confidence: number;
  handedness: HandName;
  landmarks: Pt[];
};

export class FingerTrackEngine {
  private filterX = new OneEuroFilter();
  private filterY = new OneEuroFilter();
  finger: FingerId;

  constructor(finger: FingerId = "index") {
    this.finger = finger;
  }

  setFinger(id: FingerId): void {
    if (id === this.finger) return;
    this.finger = id;
    this.reset();
  }

  reset(): void {
    this.filterX.reset();
    this.filterY.reset();
  }

  /**
   * `raw` landmarks use the camera's own frame (x = 0 at the left of the
   * unmirrored image). Returned points are in display space.
   */
  update(
    raw: readonly Pt[],
    modelHand: string,
    confidence: number,
    timeSec: number,
    mirror = true,
  ): TrackSample {
    const finger = fingerSpec(this.finger);
    const landmarks = raw.map((point) => ({
      x: mirror ? 1 - point.x : point.x,
      y: point.y,
      z: point.z,
    }));
    const tip = landmarks[finger.tip] ?? { x: 0.5, y: 0.5, z: 0 };
    return {
      finger: this.finger,
      x: this.filterX.filter(tip.x, timeSec),
      y: this.filterY.filter(tip.y, timeSec),
      extended: isFingerExtended(landmarks, finger),
      confidence,
      handedness: actualHand(modelHand),
      landmarks,
    };
  }
}

export function pickHandIndex(
  hands: readonly { landmarks: readonly Pt[]; score: number }[],
  previous: { x: number; y: number } | null,
  tipIndex: number,
  mirror: boolean,
): number {
  if (hands.length === 0) return -1;
  if (!previous || hands.length === 1) {
    let best = 0;
    for (let index = 1; index < hands.length; index += 1) {
      if (hands[index].score > hands[best].score) best = index;
    }
    return best;
  }
  let best = 0;
  let bestDistance = Infinity;
  for (let index = 0; index < hands.length; index += 1) {
    const tip = hands[index].landmarks[tipIndex];
    if (!tip) continue;
    const x = mirror ? 1 - tip.x : tip.x;
    const gap = (x - previous.x) ** 2 + (tip.y - previous.y) ** 2;
    if (gap < bestDistance) {
      bestDistance = gap;
      best = index;
    }
  }
  return best;
}
