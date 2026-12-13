import { useEffect, useRef, useState } from "react";
import { clsx } from "clsx";
import { Camera, Square, SwitchCamera } from "lucide-react";
import { paintTracker, type DrawTokens, type FrameRect } from "@/lib/finger-draw";
import {
  FINGERS,
  FingerTrackEngine,
  fingerSpec,
  pickHandIndex,
  type FingerId,
  type Pt,
  type TrackSample,
} from "@/lib/finger-track";
import { sampleHand } from "@/lib/sample-hand";
import { openTrackingCamera } from "@/lib/tracking-camera";

type Mode = "idle" | "starting" | "live" | "demo" | "error";
type Lock = "searching" | "locked" | "curled";
type Facing = "user" | "environment";

type Readout = {
  x: string;
  y: string;
  speed: string;
  pose: string;
};

type Landmarker = {
  detectForVideo: (
    video: HTMLVideoElement,
    timestamp: number,
  ) => {
    landmarks: { x: number; y: number; z: number; visibility?: number }[][];
    handedness: { categoryName?: string; score?: number }[][];
  };
  close: () => void;
};

const EMPTY: Readout = { x: "—", y: "—", speed: "—", pose: "—" };
const WASM_PATH = "/mediapipe/wasm";
const MODEL_PATH = "/models/hand_landmarker.task";
const TRAIL_LIMIT = 42;

const FALLBACK_TOKENS: DrawTokens = {
  bg: "#101418",
  primary: "#e8a04a",
  muted: "#8b9aa3",
  fg: "#e8efe9",
  border: "#2e3a44",
};

function readTokens(): DrawTokens {
  const style = getComputedStyle(document.documentElement);
  const value = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    bg: value("--color-bg", FALLBACK_TOKENS.bg),
    primary: value("--color-primary", FALLBACK_TOKENS.primary),
    muted: value("--color-muted", FALLBACK_TOKENS.muted),
    fg: value("--color-fg", FALLBACK_TOKENS.fg),
    border: value("--color-border", FALLBACK_TOKENS.border),
  };
}

function cameraBlockedByPolicy(): boolean {
  const policy = (
    document as Document & { permissionsPolicy?: { allowsFeature: (feature: string) => boolean } }
  ).permissionsPolicy;
  return Boolean(policy && !policy.allowsFeature("camera"));
}

function cameraMessage(error: unknown): string {
  if (error instanceof Error && error.message === "blocked") {
    return "This window blocked the camera. Open Pointlock in its own window, then allow camera access.";
  }
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Camera permission was blocked. Allow the camera in your browser, then try again.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera was found. Connect one and try again.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "The camera is busy in another app. Close it and try again.";
  }
  if (typeof window !== "undefined" && !window.isSecureContext) {
    return "The camera needs a secure page. Open Pointlock in its own window and try again.";
  }
  if (error instanceof Error && /wasm|model|fetch|network|Failed to fetch/i.test(error.message)) {
    return "The hand model didn't load. Check your connection and try again.";
  }
  return "Tracking could not start. Try again in a moment.";
}

async function createLandmarker(): Promise<Landmarker> {
  const vision = await import("@mediapipe/tasks-vision");
  const fileset = await vision.FilesetResolver.forVisionTasks(WASM_PATH);
  const options = {
    runningMode: "VIDEO" as const,
    numHands: 2,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  };
  try {
    return await vision.HandLandmarker.createFromOptions(fileset, {
      ...options,
      baseOptions: { modelAssetPath: MODEL_PATH, delegate: "GPU" },
    });
  } catch {
    return vision.HandLandmarker.createFromOptions(fileset, {
      ...options,
      baseOptions: { modelAssetPath: MODEL_PATH, delegate: "CPU" },
    });
  }
}

function pushTrail(trail: { x: number; y: number }[], x: number, y: number): void {
  const last = trail[trail.length - 1];
  if (last && Math.hypot(x - last.x, y - last.y) < 0.004) return;
  trail.push({ x, y });
  if (trail.length > TRAIL_LIMIT) trail.shift();
}

export function FingerTracker() {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const engineRef = useRef(new FingerTrackEngine("index"));
  const landmarkerRef = useRef<Landmarker | null>(null);
  const loadingRef = useRef<Promise<Landmarker> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef(0);
  const sessionRef = useRef(0);
  const modeRef = useRef<Mode>("idle");
  const fingerRef = useRef<FingerId>("index");
  const trailRef = useRef<{ x: number; y: number }[]>([]);
  const showTrailRef = useRef(true);
  const showSkeletonRef = useRef(true);
  const mirrorRef = useRef(true);
  const facingRef = useRef<Facing>("user");
  const tokensRef = useRef<DrawTokens>(FALLBACK_TOKENS);
  const sizeRef = useRef({ w: 0, h: 0, dpr: 1 });
  const sampleRef = useRef<TrackSample | null>(null);
  const speedRef = useRef(0);
  const prevTipRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const uiAtRef = useRef(0);

  const [mode, setMode] = useState<Mode>("idle");
  const [finger, setFinger] = useState<FingerId>("index");
  const [lock, setLock] = useState<Lock>("searching");
  const [message, setMessage] = useState("Point one finger at the camera. The ring follows that tip.");
  const [showTrail, setShowTrail] = useState(true);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [readout, setReadout] = useState<Readout>(EMPTY);
  const [handLabel, setHandLabel] = useState("—");

  function syncSize(): boolean {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (w < 2 || h < 2) return false;
    const bufferW = Math.round(w * dpr);
    const bufferH = Math.round(h * dpr);
    if (canvas.width !== bufferW || canvas.height !== bufferH) {
      canvas.width = bufferW;
      canvas.height = bufferH;
    }
    sizeRef.current = { w, h, dpr };
    return true;
  }

  function draw(video: HTMLVideoElement | null, sample: TrackSample | null): FrameRect | null {
    const canvas = canvasRef.current;
    if (!canvas || !syncSize()) return null;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const { w, h, dpr } = sizeRef.current;
    return paintTracker({
      ctx,
      width: w,
      height: h,
      dpr,
      video,
      mirror: mirrorRef.current && video != null,
      landmarks: sample?.landmarks ?? null,
      tip: sample ? { x: sample.x, y: sample.y } : null,
      trail: trailRef.current,
      extended: sample?.extended ?? false,
      finger: fingerRef.current,
      showSkeleton: showSkeletonRef.current,
      showTrail: showTrailRef.current,
      tokens: tokensRef.current,
    });
  }

  function publish(sample: TrackSample | null, rect: FrameRect | null, timeSec: number, force = false): void {
    const now = performance.now();
    if (!force && now - uiAtRef.current < 100) return;
    uiAtRef.current = now;
    if (!sample || !rect) {
      speedRef.current = 0;
      prevTipRef.current = null;
      setReadout(EMPTY);
      setHandLabel("—");
      setLock("searching");
      return;
    }
    let px = 0;
    const previous = prevTipRef.current;
    if (previous) {
      const dt = Math.max(1e-3, timeSec - previous.t);
      const dx = (sample.x - previous.x) * rect.w;
      const dy = (sample.y - previous.y) * rect.h;
      px = Math.hypot(dx, dy) / dt;
    }
    prevTipRef.current = { x: sample.x, y: sample.y, t: timeSec };
    speedRef.current = speedRef.current * 0.72 + px * 0.28;
    setLock(sample.extended ? "locked" : "curled");
    setHandLabel(modeRef.current === "demo" ? "Sample" : `${sample.handedness} hand`);
    setReadout({
      x: sample.x.toFixed(3),
      y: sample.y.toFixed(3),
      speed: String(Math.round(speedRef.current)),
      pose: sample.extended ? "Extended" : "Folded",
    });
  }

  function releaseStream(): void {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }

  function stopEverything(): void {
    sessionRef.current += 1;
    modeRef.current = "idle";
    cancelAnimationFrame(rafRef.current);
    releaseStream();
    engineRef.current.reset();
    trailRef.current = [];
    sampleRef.current = null;
    speedRef.current = 0;
    prevTipRef.current = null;
    setMode("idle");
    setLock("searching");
    setReadout(EMPTY);
    setHandLabel("—");
    setMessage("Point one finger at the camera. The ring follows that tip.");
  }

  async function ensureModel(): Promise<Landmarker> {
    if (landmarkerRef.current) return landmarkerRef.current;
    if (!loadingRef.current) {
      const pending: Promise<Landmarker> = createLandmarker().then((landmarker) => {
        if (loadingRef.current !== pending) {
          landmarker.close();
          throw new Error("Tracking was cancelled.");
        }
        landmarkerRef.current = landmarker;
        return landmarker;
      }).catch((error: unknown) => {
        if (loadingRef.current === pending) loadingRef.current = null;
        throw error;
      });
      loadingRef.current = pending;
    }
    return loadingRef.current;
  }

  function runDemo(): void {
    sessionRef.current += 1;
    releaseStream();
    cancelAnimationFrame(rafRef.current);
    modeRef.current = "demo";
    mirrorRef.current = true;
    engineRef.current.reset();
    trailRef.current = [];
    sampleRef.current = null;
    speedRef.current = 0;
    prevTipRef.current = null;
    setMode("demo");
    setMessage("Sample path. This is not your camera.");
  }

  async function startCamera(): Promise<void> {
    const session = sessionRef.current + 1;
    sessionRef.current = session;
    cancelAnimationFrame(rafRef.current);
    releaseStream();
    modeRef.current = "starting";
    setMode("starting");
    setMessage("Allow the camera. Tracking starts as soon as it opens.");
    setReadout(EMPTY);
    try {
      if (cameraBlockedByPolicy()) throw new Error("blocked");
      const facing = facingRef.current;
      mirrorRef.current = facing === "user";
      const stream = await openTrackingCamera(ensureModel, () => sessionRef.current === session, () => navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: facing,
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      }));
      if (!stream) return;
      // A newer attempt may start between the helper resolving and this continuation.
      if (sessionRef.current !== session) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) throw new Error("missing video");
      video.srcObject = stream;
      await video.play();
      if (sessionRef.current !== session) return;
      engineRef.current.reset();
      trailRef.current = [];
      sampleRef.current = null;
      speedRef.current = 0;
      prevTipRef.current = null;
      modeRef.current = "live";
      setMode("live");
      setLock("searching");
      setMessage("Show your hand, then extend the selected finger.");
    } catch (error) {
      if (sessionRef.current !== session) return;
      releaseStream();
      modeRef.current = "error";
      setMode("error");
      setMessage(cameraMessage(error));
    }
  }

  async function flipCamera(): Promise<void> {
    if (modeRef.current !== "live") return;
    facingRef.current = facingRef.current === "user" ? "environment" : "user";
    await startCamera();
  }

  useEffect(() => {
    tokensRef.current = readTokens();
    return () => {
      sessionRef.current += 1;
      cancelAnimationFrame(rafRef.current);
      const stream = streamRef.current;
      if (stream) {
        for (const track of stream.getTracks()) track.stop();
      }
      loadingRef.current = null;
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (mode !== "demo" && mode !== "live") return;
    const session = sessionRef.current;

    if (mode === "demo") {
      const started = performance.now();
      const tick = (now: number) => {
        if (modeRef.current !== "demo") return;
        const timeSec = (now - started) / 1000;
        const pose = sampleHand(timeSec, fingerRef.current);
        const raw = pose.map((point) => ({ ...point, x: 1 - point.x }));
        const sample = engineRef.current.update(raw, "Left", 0.98, timeSec, true);
        sampleRef.current = sample;
        pushTrail(trailRef.current, sample.x, sample.y);
        const rect = draw(null, sample);
        publish(sample, rect, timeSec);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafRef.current);
    }

    let lastVideoTime = -1;
    let lastTimestamp = 0;
    let misses = 0;
    const tick = () => {
      if (modeRef.current !== "live" || sessionRef.current !== session) return;
      const current = videoRef.current;
      const landmarker = landmarkerRef.current;
      if (!current || !landmarker || current.readyState < 2) {
        draw(current, sampleRef.current);
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      if (current.currentTime !== lastVideoTime) {
        lastVideoTime = current.currentTime;
        let timestamp = Math.round(performance.now());
        if (timestamp <= lastTimestamp) timestamp = lastTimestamp + 1;
        lastTimestamp = timestamp;
        const result = landmarker.detectForVideo(current, timestamp);
        const hands = result.landmarks.map((landmarks, index) => ({
          landmarks: landmarks.map(
            (point): Pt => ({
              x: point.x,
              y: point.y,
              z: point.z,
            }),
          ),
          score: result.handedness[index]?.[0]?.score ?? 0,
          label: result.handedness[index]?.[0]?.categoryName ?? "Unknown",
        }));
        const tipIndex = fingerSpec(fingerRef.current).tip;
        const previous = sampleRef.current;
        const chosen = pickHandIndex(
          hands,
          previous ? { x: previous.x, y: previous.y } : null,
          tipIndex,
          mirrorRef.current,
        );
        if (chosen < 0) {
          misses += 1;
          if (misses > 8) {
            engineRef.current.reset();
            trailRef.current = [];
            sampleRef.current = null;
            const rect = draw(current, null);
            publish(null, rect, timestamp / 1000, true);
          } else {
            draw(current, sampleRef.current);
          }
        } else {
          misses = 0;
          const hand = hands[chosen];
          const timeSec = timestamp / 1000;
          const sample = engineRef.current.update(
            hand.landmarks,
            hand.label,
            hand.score,
            timeSec,
            mirrorRef.current,
          );
          sampleRef.current = sample;
          pushTrail(trailRef.current, sample.x, sample.y);
          const rect = draw(current, sample);
          publish(sample, rect, timeSec);
        }
      } else {
        draw(current, sampleRef.current);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
    // Restart only when the mode changes. The frame loop reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const fingerLabel = fingerSpec(finger).label;
  const needsWindow = message.includes("own window");
  const running = mode === "live" || mode === "demo";

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-4 py-5 lg:px-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="font-mono text-xs tracking-widest text-primary">POINTLOCK</p>
          <h1 className="mt-1 text-2xl font-medium tracking-tight text-balance lg:text-3xl">Fingertip lock</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-pretty text-muted">
            Hold your hand in frame and point with one finger. Pointlock recognizes that fingertip and tracks it.
          </p>
        </div>
        <p className="shrink-0 pt-1 font-mono text-xs text-muted">
          {mode === "live" ? "LIVE" : mode === "demo" ? "SAMPLE" : mode === "starting" ? "OPENING" : "STANDBY"}
        </p>
      </header>

      <main className="mt-5 flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
        <section ref={stageRef} className="viewfinder relative min-h-96 flex-1 overflow-hidden rounded-2xl border border-border">
          <video
            ref={videoRef}
            className="pointer-events-none absolute inset-0 -z-10 h-full w-full opacity-0"
            playsInline
            muted
            autoPlay
            aria-hidden
          />
          {running ? <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden /> : null}
          <div className="pointer-events-none absolute inset-3 z-10" aria-hidden>
            <span className="absolute top-0 left-0 size-5 border-t-2 border-l-2 border-primary" />
            <span className="absolute top-0 right-0 size-5 border-t-2 border-r-2 border-primary" />
            <span className="absolute bottom-0 left-0 size-5 border-b-2 border-l-2 border-primary" />
            <span className="absolute right-0 bottom-0 size-5 border-r-2 border-b-2 border-primary" />
          </div>

          {!running ? (
            <div className="absolute inset-0 z-20 flex items-center justify-center px-6">
              <div className="flex max-w-md flex-col items-center text-center">
                <ReticleMark />
                <p className="mt-4 font-mono text-xs tracking-widest text-primary">
                  {mode === "error" ? "CAMERA" : mode === "starting" ? "OPENING" : "READY"}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-pretty text-fg">{message}</p>
                <div className="mt-5 flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-fg disabled:opacity-50"
                    onClick={() => void startCamera()}
                    disabled={mode === "starting"}
                  >
                    <Camera className="size-4" aria-hidden />
                    {mode === "error" ? "Try again" : "Start camera"}
                  </button>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center justify-center rounded-full border border-border bg-surface px-5 text-sm font-medium text-fg disabled:opacity-50"
                    onClick={runDemo}
                    disabled={mode === "starting"}
                  >
                    Sample track
                  </button>
                </div>
                {needsWindow ? (
                  <button
                    type="button"
                    className="mt-3 inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm text-primary"
                    onClick={() => window.open(window.location.href, "_blank", "noopener,noreferrer")}
                  >
                    Open in a window
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="absolute inset-x-8 top-8 z-20 flex items-start justify-between gap-2">
              <div
                className={clsx(
                  "min-w-0 truncate rounded-full border px-3 py-1.5 font-mono text-xs",
                  lock === "locked" ? "border-primary bg-primary text-primary-fg" : "border-border bg-surface text-fg",
                )}
              >
                {lock === "locked" ? `${fingerLabel} locked` : lock === "curled" ? `${fingerLabel} folded` : "Searching"}
                {lock !== "searching" ? (
                  <span className="ml-2 hidden opacity-80 sm:inline">{handLabel}</span>
                ) : null}
              </div>
              <button
                type="button"
                className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-border bg-surface px-4 text-sm text-fg"
                onClick={stopEverything}
              >
                <Square className="size-3.5 fill-current" aria-hidden />
                Stop
              </button>
            </div>
          )}
        </section>

        <aside className="flex w-full shrink-0 flex-col gap-4 rounded-2xl border border-border bg-surface p-4 lg:w-72">
          <div>
            <p className="font-mono text-xs tracking-widest text-muted">READOUT</p>
            <dl className="mt-3 grid grid-cols-4 gap-2 lg:grid-cols-2">
              <ReadoutCell label="X" value={readout.x} />
              <ReadoutCell label="Y" value={readout.y} />
              <ReadoutCell label="SPEED" value={readout.speed} unit={readout.speed === "—" ? undefined : "px/s"} />
              <ReadoutCell label="POSE" value={readout.pose} />
            </dl>
          </div>
          <div className="h-px bg-border" />
          <div>
            <p className="font-mono text-xs tracking-widest text-muted">FINGER</p>
            <div className="mt-3 grid grid-cols-5 gap-2" role="group" aria-label="Finger to track">
              {FINGERS.map((item) => {
                const selected = finger === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={selected}
                    className={clsx(
                      "min-h-11 rounded-full px-1 text-xs font-medium",
                      selected ? "bg-primary text-primary-fg" : "bg-bg text-muted",
                    )}
                    onClick={() => {
                      fingerRef.current = item.id;
                      setFinger(item.id);
                      engineRef.current.setFinger(item.id);
                      trailRef.current = [];
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-sm leading-relaxed text-pretty text-muted">
              The ring sticks to the {fingerLabel.toLowerCase()} tip. Fold it and the lock opens.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={showTrail}
              className={clsx(
                "min-h-11 rounded-full border text-sm",
                showTrail ? "border-primary text-primary" : "border-border text-muted",
              )}
              onClick={() => {
                showTrailRef.current = !showTrailRef.current;
                setShowTrail(showTrailRef.current);
              }}
            >
              Trail
            </button>
            <button
              type="button"
              aria-pressed={showSkeleton}
              className={clsx(
                "min-h-11 rounded-full border text-sm",
                showSkeleton ? "border-primary text-primary" : "border-border text-muted",
              )}
              onClick={() => {
                showSkeletonRef.current = !showSkeletonRef.current;
                setShowSkeleton(showSkeletonRef.current);
              }}
            >
              Skeleton
            </button>
          </div>
          {mode === "live" ? (
            <button
              type="button"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border text-sm text-fg"
              onClick={() => void flipCamera()}
            >
              <SwitchCamera className="size-4" aria-hidden />
              Flip camera
            </button>
          ) : null}
          <p className="sr-only" aria-live="polite">
            {mode === "live" || mode === "demo"
              ? lock === "locked"
                ? `${fingerLabel} fingertip locked`
                : lock === "curled"
                  ? `${fingerLabel} is folded`
                  : "Searching for a hand"
              : message}
          </p>
        </aside>
      </main>
    </div>
  );
}

function ReadoutCell({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="min-w-0">
      <dt className="font-mono text-xs text-muted">{label}</dt>
      <dd className="mt-1 truncate font-mono text-lg tabular-nums text-fg">
        {value}
        {unit ? <span className="ml-1 text-xs text-muted">{unit}</span> : null}
      </dd>
    </div>
  );
}

function ReticleMark() {
  return (
    <div className="relative size-16" aria-hidden>
      <span className="absolute inset-0 rounded-full border-2 border-primary" />
      <span className="absolute top-1/2 left-0 h-px w-2 -translate-y-1/2 bg-primary" />
      <span className="absolute top-1/2 right-0 h-px w-2 -translate-y-1/2 bg-primary" />
      <span className="absolute top-0 left-1/2 h-2 w-px -translate-x-1/2 bg-primary" />
      <span className="absolute bottom-0 left-1/2 h-2 w-px -translate-x-1/2 bg-primary" />
      <span className="absolute top-1/2 left-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary" />
    </div>
  );
}
