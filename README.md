# Tracker (Pointlock)

Pointlock is a webcam finger-tracking app. It watches your hand through the
camera with MediaPipe's HandLandmarker, follows one chosen finger in real
time, and draws the motion on screen — position, trail, speed, and whether
the finger is extended or curled.

That makes it a fit for movement checks that are hard to judge by eye:
strum direction and timing, "hand keeps moving" checks, and coarse
chord-shape formation. It is a coarse motion tool, not a note-recognition
system — it reports what the finger did, not what you played.

Everything runs in the browser. The hand model is served from this repo
(`public/models/hand_landmarker.task` with the MediaPipe WASM runtime in
`public/mediapipe`), and camera frames are processed locally by the
landmarker; no video is uploaded for tracking.

## Run it

```sh
npm ci
npm run dev   # http://localhost:8080
```

Other scripts:

```sh
npm run build        # vite build, then database migrations
npm run typecheck    # tsc --noEmit
npm run lint         # eslint
npm run test         # node --test over scripts/** plus selected src suites
npm run check:auth   # auth invariant check
```

Camera access needs a browser that allows it for the page's origin —
localhost works. If the camera is blocked or unavailable, the tracker falls
back to a **demo mode** driven by built-in sample hand data
(`src/lib/sample-hand.ts`), so the display and readouts still work with no
camera at all.

## How it works

- **Landmarks in** — `src/components/finger-tracker.tsx` loads the
  HandLandmarker in VIDEO mode, runs it against the camera stream, and
  hands each frame's 21 hand landmarks to the tracking engine. It also owns
  the camera lifecycle (idle / starting / live / demo / error), the canvas
  overlay, and plain-language messages for the common camera failures
  (permission denied, no device, policy blocked).
- **Geometry** — `src/lib/finger-track.ts` defines the hand: per-finger
  landmark indices (tip / PIP / MCP for thumb through pinky), the bone
  connections used for drawing, and the extension test — a finger counts as
  extended when its tip is clearly past its middle joint. Because the model
  assumes a mirrored selfie and browser frames are not mirrored, the
  anatomical left/right label is swapped once, in one place.
- **Smoothing** — the `FingerTrackEngine` runs the chosen fingertip through
  One Euro filters on x and y, so the trace is stable without lagging fast
  moves. Each update returns a sample with the display-space point, speed,
  and the finger's pose (extended or curled).
- **Drawing** — `src/lib/finger-draw.ts` renders the skeleton, fingertip,
  and a fading motion trail (the last 42 points) onto the canvas, using
  colours read from the page's CSS theme tokens so the overlay matches the
  UI in either theme.

You pick which finger to track; switching fingers resets the filters so one
finger's trail never bleeds into another's.

## Stack

- **TanStack Start** (React 19, TanStack Router) on Vite 8, TypeScript
- **MediaPipe Tasks Vision** (`@mediapipe/tasks-vision`) for hand landmarks
- **Tailwind CSS 4** and Radix UI components
- **better-auth** for sign-in, with Kysely over Postgres / PGlite and SQL
  migrations in `migrations/`
- The tracker itself is a single route (`src/routes/index.tsx`); auth,
  app-data connectors, and the rest of the platform live alongside it in
  `src/lib`

## Files

- `src/components/finger-tracker.tsx` — camera, landmarker loop, canvas,
  readouts, camera-error states
- `src/lib/finger-track.ts` — hand geometry, extension test, smoothing
  engine
- `src/lib/finger-draw.ts` — canvas rendering of skeleton and trail
- `src/lib/sample-hand.ts` — synthetic hand poses that drive demo mode
- `src/routes/` — TanStack file routes (the tracker is the index route)
- `src/lib/auth/` — better-auth wiring, sign-in gate, session handling
- `src/lib/app-data/` — connector data access and readiness checks
- `server/` — server middleware
- `scripts/` — dev/preview helpers, migration runner, smoke and invariant
  checks (several with their own `*.test.mjs` suites)
- `public/mediapipe/`, `public/models/` — MediaPipe WASM runtime and the
  hand landmarker model, served statically
- `migrations/` — SQL migrations (auth schema)
- `vercel.json` / `startup.sh` — deploy install command and preview startup

## Checks

```sh
npm run test         # script suites + app-data, readiness, and auth-gate tests in src
npm run typecheck
npm run lint
npm run check:auth   # verifies the auth invariant the sign-in gate depends on
```

`scripts/` also contains a browser smoke check (`browser-smoke.mjs`) used
to verdict preview builds.

## Notes

- Exported from a Grok App Builder project; `AGENTS.md` in this repo is
  that builder's sandbox contract, kept for provenance — the code above is
  the source of truth for what the app does.
- `npm run build` runs the database migrations after the Vite build; a
  plain static export will not include them.
