import { FINGERS, HAND_BONES, fingerChain, type FingerId, type Pt } from "@/lib/finger-track";

export type FrameRect = { x: number; y: number; w: number; h: number };

export type DrawTokens = {
  bg: string;
  primary: string;
  muted: string;
  fg: string;
  border: string;
};

export type TrackerFrame = {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  dpr: number;
  video: HTMLVideoElement | null;
  mirror: boolean;
  landmarks: Pt[] | null;
  tip: { x: number; y: number } | null;
  trail: readonly { x: number; y: number }[];
  extended: boolean;
  finger: FingerId;
  showSkeleton: boolean;
  showTrail: boolean;
  tokens: DrawTokens;
};

export function containRect(srcW: number, srcH: number, dstW: number, dstH: number): FrameRect {
  const scale = Math.min(dstW / srcW, dstH / srcH);
  const w = srcW * scale;
  const h = srcH * scale;
  return { x: (dstW - w) / 2, y: (dstH - h) / 2, w, h };
}

export function frameRect(video: HTMLVideoElement | null, width: number, height: number): FrameRect {
  if (video && video.videoWidth > 0 && video.videoHeight > 0) {
    return containRect(video.videoWidth, video.videoHeight, width, height);
  }
  return { x: 0, y: 0, w: width, h: height };
}

function mapPoint(nx: number, ny: number, rect: FrameRect): { x: number; y: number } {
  return { x: rect.x + nx * rect.w, y: rect.y + ny * rect.h };
}

function boneActive(a: number, b: number, chain: readonly number[]): boolean {
  for (let index = 1; index < chain.length; index += 1) {
    const left = chain[index - 1];
    const right = chain[index];
    if ((left === a && right === b) || (left === b && right === a)) return true;
  }
  return false;
}

export function paintTracker(frame: TrackerFrame): FrameRect {
  const { ctx, width, height, dpr, tokens } = frame;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = tokens.bg;
  ctx.fillRect(0, 0, width, height);

  const rect = frameRect(frame.video, width, height);
  const video = frame.video;

  if (!video || video.videoWidth === 0) {
    ctx.save();
    ctx.strokeStyle = tokens.border;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1;
    const step = 40;
    for (let x = step; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = step; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.restore();
  } else {
    ctx.save();
    if (frame.mirror) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, rect.x, rect.y, rect.w, rect.h);
    ctx.restore();
    ctx.strokeStyle = tokens.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
  }

  const project = (nx: number, ny: number) => mapPoint(nx, ny, rect);
  const accent = frame.extended ? tokens.primary : tokens.muted;

  if (frame.showTrail && frame.trail.length > 1) {
    ctx.lineCap = "round";
    for (let index = 1; index < frame.trail.length; index += 1) {
      const from = project(frame.trail[index - 1].x, frame.trail[index - 1].y);
      const to = project(frame.trail[index].x, frame.trail[index].y);
      const fade = index / frame.trail.length;
      ctx.strokeStyle = accent;
      ctx.globalAlpha = fade * fade * 0.85;
      ctx.lineWidth = 1 + fade * 3;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  const landmarks = frame.landmarks;
  if (frame.showSkeleton && landmarks && landmarks.length >= 21) {
    const chain = fingerChain(frame.finger);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const [start, end] of HAND_BONES) {
      const a = landmarks[start];
      const b = landmarks[end];
      if (!a || !b) continue;
      const from = project(a.x, a.y);
      const to = project(b.x, b.y);
      const active = boneActive(start, end, chain);
      ctx.strokeStyle = active ? tokens.primary : tokens.muted;
      ctx.globalAlpha = active ? 0.95 : 0.45;
      ctx.lineWidth = active ? 3 : 1.5;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const activeTip = FINGERS.find((item) => item.id === frame.finger)?.tip;
    for (const item of FINGERS) {
      if (item.tip === activeTip) continue;
      const point = landmarks[item.tip];
      if (!point) continue;
      const at = project(point.x, point.y);
      ctx.fillStyle = tokens.muted;
      ctx.beginPath();
      ctx.arc(at.x, at.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (frame.tip) {
    const at = project(frame.tip.x, frame.tip.y);
    drawReticle(ctx, at.x, at.y, frame.extended, accent, tokens.fg);
    if (frame.extended) {
      const spec = FINGERS.find((item) => item.id === frame.finger);
      drawLabel(ctx, spec?.label ?? "Finger", at.x, at.y, width, height, tokens.primary);
    }
  }

  return rect;
}

function drawReticle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  extended: boolean,
  color: string,
  core: string,
): void {
  const radius = extended ? 22 : 16;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.fillStyle = extended ? color : core;
  ctx.lineWidth = extended ? 2.5 : 1.5;
  ctx.setLineDash(extended ? [] : [4, 4]);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  const gap = 5;
  const tick = 8;
  ctx.beginPath();
  ctx.moveTo(radius + gap, 0);
  ctx.lineTo(radius + gap + tick, 0);
  ctx.moveTo(-(radius + gap), 0);
  ctx.lineTo(-(radius + gap + tick), 0);
  ctx.moveTo(0, radius + gap);
  ctx.lineTo(0, radius + gap + tick);
  ctx.moveTo(0, -(radius + gap));
  ctx.lineTo(0, -(radius + gap + tick));
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, extended ? 3.5 : 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
): void {
  ctx.save();
  ctx.font = "500 11px 'IBM Plex Mono', ui-monospace, monospace";
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  const text = label.toUpperCase();
  const textWidth = ctx.measureText(text).width;
  let left = x + 34;
  let top = y - 28;
  if (left + textWidth > width - 12) left = x - textWidth - 34;
  if (top < 14) top = y + 28;
  if (top > height - 14) top = height - 14;
  ctx.fillText(text, left, top);
  ctx.restore();
}
