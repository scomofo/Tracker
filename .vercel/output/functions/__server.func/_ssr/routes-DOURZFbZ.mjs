import { i as __toESM } from "../_runtime.mjs";
import { K as require_react, b as require_jsx_runtime } from "../_libs/@tanstack/react-router+[...].mjs";
import { i as Camera, n as SwitchCamera, r as Square } from "../_libs/lucide-react.mjs";
import { t as clsx } from "../_libs/clsx.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/routes-DOURZFbZ.js
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var FINGERS = [
	{
		id: "thumb",
		label: "Thumb",
		tip: 4,
		pip: 3,
		mcp: 2
	},
	{
		id: "index",
		label: "Index",
		tip: 8,
		pip: 6,
		mcp: 5
	},
	{
		id: "middle",
		label: "Middle",
		tip: 12,
		pip: 10,
		mcp: 9
	},
	{
		id: "ring",
		label: "Ring",
		tip: 16,
		pip: 14,
		mcp: 13
	},
	{
		id: "pinky",
		label: "Pinky",
		tip: 20,
		pip: 18,
		mcp: 17
	}
];
var HAND_BONES = [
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
	[19, 20]
];
var CHAINS = {
	thumb: [
		0,
		1,
		2,
		3,
		4
	],
	index: [
		0,
		5,
		6,
		7,
		8
	],
	middle: [
		0,
		9,
		10,
		11,
		12
	],
	ring: [
		0,
		13,
		14,
		15,
		16
	],
	pinky: [
		0,
		17,
		18,
		19,
		20
	]
};
function fingerSpec(id) {
	const found = FINGERS.find((finger) => finger.id === id);
	if (!found) return FINGERS[1];
	return found;
}
function fingerChain(id) {
	return CHAINS[id];
}
function distance(a, b) {
	return Math.hypot(a.x - b.x, a.y - b.y);
}
/** A finger counts as extended when the tip is clearly past the middle joint. */
function isFingerExtended(landmarks, finger) {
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
function actualHand(modelLabel) {
	if (modelLabel === "Left") return "Right";
	if (modelLabel === "Right") return "Left";
	return "Unknown";
}
function alpha(dt, cutoff) {
	return 1 / (1 + 1 / (2 * Math.PI * cutoff) / dt);
}
var LowPass = class {
	value = null;
	filter(next, factor) {
		this.value = this.value == null ? next : factor * next + (1 - factor) * this.value;
		return this.value;
	}
	last() {
		return this.value;
	}
	reset() {
		this.value = null;
	}
};
/** One Euro filter — smooth when the fingertip is still, quick when it moves. */
var OneEuroFilter = class {
	position = new LowPass();
	speed = new LowPass();
	lastTime = null;
	minCutoff;
	beta;
	derivativeCutoff;
	constructor(minCutoff = 1.2, beta = 6, derivativeCutoff = 1) {
		this.minCutoff = minCutoff;
		this.beta = beta;
		this.derivativeCutoff = derivativeCutoff;
	}
	filter(value, timeSec) {
		if (this.lastTime == null) {
			this.lastTime = timeSec;
			return this.position.filter(value, 1);
		}
		const dt = Math.max(.001, timeSec - this.lastTime);
		this.lastTime = timeSec;
		const derivative = (value - (this.position.last() ?? value)) / dt;
		const smoothedDerivative = this.speed.filter(derivative, alpha(dt, this.derivativeCutoff));
		const cutoff = this.minCutoff + this.beta * Math.abs(smoothedDerivative);
		return this.position.filter(value, alpha(dt, cutoff));
	}
	reset() {
		this.position.reset();
		this.speed.reset();
		this.lastTime = null;
	}
};
var FingerTrackEngine = class {
	filterX = new OneEuroFilter();
	filterY = new OneEuroFilter();
	finger;
	constructor(finger = "index") {
		this.finger = finger;
	}
	setFinger(id) {
		if (id === this.finger) return;
		this.finger = id;
		this.reset();
	}
	reset() {
		this.filterX.reset();
		this.filterY.reset();
	}
	/**
	* `raw` landmarks use the camera's own frame (x = 0 at the left of the
	* unmirrored image). Returned points are in display space.
	*/
	update(raw, modelHand, confidence, timeSec, mirror = true) {
		const finger = fingerSpec(this.finger);
		const landmarks = raw.map((point) => ({
			x: mirror ? 1 - point.x : point.x,
			y: point.y,
			z: point.z
		}));
		const tip = landmarks[finger.tip] ?? {
			x: .5,
			y: .5,
			z: 0
		};
		return {
			finger: this.finger,
			x: this.filterX.filter(tip.x, timeSec),
			y: this.filterY.filter(tip.y, timeSec),
			extended: isFingerExtended(landmarks, finger),
			confidence,
			handedness: actualHand(modelHand),
			landmarks
		};
	}
};
function pickHandIndex(hands, previous, tipIndex, mirror) {
	if (hands.length === 0) return -1;
	if (!previous || hands.length === 1) {
		let best = 0;
		for (let index = 1; index < hands.length; index += 1) if (hands[index].score > hands[best].score) best = index;
		return best;
	}
	let best = 0;
	let bestDistance = Infinity;
	for (let index = 0; index < hands.length; index += 1) {
		const tip = hands[index].landmarks[tipIndex];
		if (!tip) continue;
		const gap = ((mirror ? 1 - tip.x : tip.x) - previous.x) ** 2 + (tip.y - previous.y) ** 2;
		if (gap < bestDistance) {
			bestDistance = gap;
			best = index;
		}
	}
	return best;
}
function containRect(srcW, srcH, dstW, dstH) {
	const scale = Math.min(dstW / srcW, dstH / srcH);
	const w = srcW * scale;
	const h = srcH * scale;
	return {
		x: (dstW - w) / 2,
		y: (dstH - h) / 2,
		w,
		h
	};
}
function frameRect(video, width, height) {
	if (video && video.videoWidth > 0 && video.videoHeight > 0) return containRect(video.videoWidth, video.videoHeight, width, height);
	return {
		x: 0,
		y: 0,
		w: width,
		h: height
	};
}
function mapPoint(nx, ny, rect) {
	return {
		x: rect.x + nx * rect.w,
		y: rect.y + ny * rect.h
	};
}
function boneActive(a, b, chain) {
	for (let index = 1; index < chain.length; index += 1) {
		const left = chain[index - 1];
		const right = chain[index];
		if (left === a && right === b || left === b && right === a) return true;
	}
	return false;
}
function paintTracker(frame) {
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
		ctx.globalAlpha = .55;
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
		ctx.strokeRect(rect.x + .5, rect.y + .5, rect.w - 1, rect.h - 1);
	}
	const project = (nx, ny) => mapPoint(nx, ny, rect);
	const accent = frame.extended ? tokens.primary : tokens.muted;
	if (frame.showTrail && frame.trail.length > 1) {
		ctx.lineCap = "round";
		for (let index = 1; index < frame.trail.length; index += 1) {
			const from = project(frame.trail[index - 1].x, frame.trail[index - 1].y);
			const to = project(frame.trail[index].x, frame.trail[index].y);
			const fade = index / frame.trail.length;
			ctx.strokeStyle = accent;
			ctx.globalAlpha = fade * fade * .85;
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
			ctx.globalAlpha = active ? .95 : .45;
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
		if (frame.extended) drawLabel(ctx, FINGERS.find((item) => item.id === frame.finger)?.label ?? "Finger", at.x, at.y, width, height, tokens.primary);
	}
	return rect;
}
function drawReticle(ctx, x, y, extended, color, core) {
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
function drawLabel(ctx, label, x, y, width, height, color) {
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
var WRIST = [.06, .02];
var POSES = {
	thumb: {
		ext: [
			[-.16, .2],
			[-.36, .36],
			[-.5, .55],
			[-.62, .74]
		],
		curl: [
			[-.16, .2],
			[-.3, .26],
			[-.34, .14],
			[-.24, .06]
		]
	},
	index: {
		ext: [
			[-.2, .58],
			[-.2, .94],
			[-.2, 1.2],
			[-.2, 1.44]
		],
		curl: [
			[-.2, .58],
			[-.18, .82],
			[-.1, .7],
			[-.04, .56]
		]
	},
	middle: {
		ext: [
			[.02, .6],
			[.02, .98],
			[.02, 1.26],
			[.02, 1.5]
		],
		curl: [
			[.02, .6],
			[.04, .84],
			[.1, .72],
			[.14, .58]
		]
	},
	ring: {
		ext: [
			[.22, .54],
			[.24, .88],
			[.25, 1.12],
			[.26, 1.32]
		],
		curl: [
			[.22, .54],
			[.24, .76],
			[.3, .64],
			[.32, .5]
		]
	},
	pinky: {
		ext: [
			[.4, .44],
			[.44, .7],
			[.46, .88],
			[.48, 1.04]
		],
		curl: [
			[.4, .44],
			[.42, .62],
			[.46, .52],
			[.44, .4]
		]
	}
};
var ORDER = [
	"thumb",
	"index",
	"middle",
	"ring",
	"pinky"
];
/** A moving schematic hand, in the same normalized space as a camera frame. */
function sampleHand(timeSec, extended) {
	const local = [WRIST];
	for (const id of ORDER) {
		const pose = id === extended ? POSES[id].ext : POSES[id].curl;
		local.push(...pose);
	}
	const cx = .52 + .2 * Math.sin(timeSec * .65);
	const cy = .5 + .14 * Math.sin(timeSec * 1.05 + .6);
	const rot = .28 * Math.sin(timeSec * .4);
	const scale = .15;
	const cos = Math.cos(rot);
	const sin = Math.sin(rot);
	return local.map(([lx, ly]) => {
		const x = lx;
		const y = -ly;
		return {
			x: cx + (x * cos - y * sin) * scale,
			y: cy + (x * sin + y * cos) * scale,
			z: 0
		};
	});
}
var EMPTY = {
	x: "—",
	y: "—",
	speed: "—",
	pose: "—"
};
var WASM_PATH = "/mediapipe/wasm";
var MODEL_PATH = "/models/hand_landmarker.task";
var TRAIL_LIMIT = 42;
var FALLBACK_TOKENS = {
	bg: "#101418",
	primary: "#e8a04a",
	muted: "#8b9aa3",
	fg: "#e8efe9",
	border: "#2e3a44"
};
function readTokens() {
	const style = getComputedStyle(document.documentElement);
	const value = (name, fallback) => style.getPropertyValue(name).trim() || fallback;
	return {
		bg: value("--color-bg", FALLBACK_TOKENS.bg),
		primary: value("--color-primary", FALLBACK_TOKENS.primary),
		muted: value("--color-muted", FALLBACK_TOKENS.muted),
		fg: value("--color-fg", FALLBACK_TOKENS.fg),
		border: value("--color-border", FALLBACK_TOKENS.border)
	};
}
function cameraBlockedByPolicy() {
	const policy = document.permissionsPolicy;
	return Boolean(policy && !policy.allowsFeature("camera"));
}
function cameraMessage(error) {
	if (error instanceof Error && error.message === "blocked") return "This window blocked the camera. Open Pointlock in its own window, then allow camera access.";
	const name = error instanceof DOMException ? error.name : "";
	if (name === "NotAllowedError" || name === "PermissionDeniedError") return "Camera permission was blocked. Allow the camera in your browser, then try again.";
	if (name === "NotFoundError" || name === "DevicesNotFoundError") return "No camera was found. Connect one and try again.";
	if (name === "NotReadableError" || name === "TrackStartError") return "The camera is busy in another app. Close it and try again.";
	if (typeof window !== "undefined" && !window.isSecureContext) return "The camera needs a secure page. Open Pointlock in its own window and try again.";
	if (error instanceof Error && /wasm|model|fetch|network|Failed to fetch/i.test(error.message)) return "The hand model didn't load. Check your connection and try again.";
	return "Tracking could not start. Try again in a moment.";
}
async function createLandmarker() {
	const vision = await import("../_libs/mediapipe__tasks-vision.mjs").then((n) => n.t);
	const fileset = await vision.FilesetResolver.forVisionTasks(WASM_PATH);
	const options = {
		runningMode: "VIDEO",
		numHands: 2,
		minHandDetectionConfidence: .5,
		minHandPresenceConfidence: .5,
		minTrackingConfidence: .5
	};
	try {
		return await vision.HandLandmarker.createFromOptions(fileset, {
			...options,
			baseOptions: {
				modelAssetPath: MODEL_PATH,
				delegate: "GPU"
			}
		});
	} catch {
		return vision.HandLandmarker.createFromOptions(fileset, {
			...options,
			baseOptions: {
				modelAssetPath: MODEL_PATH,
				delegate: "CPU"
			}
		});
	}
}
function pushTrail(trail, x, y) {
	const last = trail[trail.length - 1];
	if (last && Math.hypot(x - last.x, y - last.y) < .004) return;
	trail.push({
		x,
		y
	});
	if (trail.length > TRAIL_LIMIT) trail.shift();
}
function FingerTracker() {
	const stageRef = (0, import_react.useRef)(null);
	const canvasRef = (0, import_react.useRef)(null);
	const videoRef = (0, import_react.useRef)(null);
	const engineRef = (0, import_react.useRef)(new FingerTrackEngine("index"));
	const landmarkerRef = (0, import_react.useRef)(null);
	const loadingRef = (0, import_react.useRef)(null);
	const streamRef = (0, import_react.useRef)(null);
	const rafRef = (0, import_react.useRef)(0);
	const sessionRef = (0, import_react.useRef)(0);
	const modeRef = (0, import_react.useRef)("idle");
	const fingerRef = (0, import_react.useRef)("index");
	const trailRef = (0, import_react.useRef)([]);
	const showTrailRef = (0, import_react.useRef)(true);
	const showSkeletonRef = (0, import_react.useRef)(true);
	const mirrorRef = (0, import_react.useRef)(true);
	const facingRef = (0, import_react.useRef)("user");
	const tokensRef = (0, import_react.useRef)(FALLBACK_TOKENS);
	const sizeRef = (0, import_react.useRef)({
		w: 0,
		h: 0,
		dpr: 1
	});
	const sampleRef = (0, import_react.useRef)(null);
	const speedRef = (0, import_react.useRef)(0);
	const prevTipRef = (0, import_react.useRef)(null);
	const uiAtRef = (0, import_react.useRef)(0);
	const [mode, setMode] = (0, import_react.useState)("idle");
	const [finger, setFinger] = (0, import_react.useState)("index");
	const [lock, setLock] = (0, import_react.useState)("searching");
	const [message, setMessage] = (0, import_react.useState)("Point one finger at the camera. The ring follows that tip.");
	const [showTrail, setShowTrail] = (0, import_react.useState)(true);
	const [showSkeleton, setShowSkeleton] = (0, import_react.useState)(true);
	const [readout, setReadout] = (0, import_react.useState)(EMPTY);
	const [handLabel, setHandLabel] = (0, import_react.useState)("—");
	function syncSize() {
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
		sizeRef.current = {
			w,
			h,
			dpr
		};
		return true;
	}
	function draw(video, sample) {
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
			tip: sample ? {
				x: sample.x,
				y: sample.y
			} : null,
			trail: trailRef.current,
			extended: sample?.extended ?? false,
			finger: fingerRef.current,
			showSkeleton: showSkeletonRef.current,
			showTrail: showTrailRef.current,
			tokens: tokensRef.current
		});
	}
	function publish(sample, rect, timeSec, force = false) {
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
			const dt = Math.max(.001, timeSec - previous.t);
			const dx = (sample.x - previous.x) * rect.w;
			const dy = (sample.y - previous.y) * rect.h;
			px = Math.hypot(dx, dy) / dt;
		}
		prevTipRef.current = {
			x: sample.x,
			y: sample.y,
			t: timeSec
		};
		speedRef.current = speedRef.current * .72 + px * .28;
		setLock(sample.extended ? "locked" : "curled");
		setHandLabel(modeRef.current === "demo" ? "Sample" : `${sample.handedness} hand`);
		setReadout({
			x: sample.x.toFixed(3),
			y: sample.y.toFixed(3),
			speed: String(Math.round(speedRef.current)),
			pose: sample.extended ? "Extended" : "Folded"
		});
	}
	function releaseStream() {
		const stream = streamRef.current;
		if (stream) for (const track of stream.getTracks()) track.stop();
		streamRef.current = null;
		if (videoRef.current) videoRef.current.srcObject = null;
	}
	function stopEverything() {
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
	async function ensureModel() {
		if (landmarkerRef.current) return landmarkerRef.current;
		if (!loadingRef.current) loadingRef.current = createLandmarker().catch((error) => {
			loadingRef.current = null;
			throw error;
		});
		const landmarker = await loadingRef.current;
		landmarkerRef.current = landmarker;
		return landmarker;
	}
	function runDemo() {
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
	async function startCamera() {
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
			const streamPromise = navigator.mediaDevices.getUserMedia({
				audio: false,
				video: {
					facingMode: facing,
					width: { ideal: 1280 },
					height: { ideal: 720 }
				}
			});
			const [stream] = await Promise.all([streamPromise, ensureModel()]);
			if (sessionRef.current !== session) {
				for (const track of stream.getTracks()) track.stop();
				return;
			}
			const video = videoRef.current;
			if (!video) throw new Error("missing video");
			streamRef.current = stream;
			video.srcObject = stream;
			await video.play();
			if (sessionRef.current !== session) {
				releaseStream();
				return;
			}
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
	async function flipCamera() {
		if (modeRef.current !== "live") return;
		facingRef.current = facingRef.current === "user" ? "environment" : "user";
		await startCamera();
	}
	(0, import_react.useEffect)(() => {
		tokensRef.current = readTokens();
		return () => {
			sessionRef.current += 1;
			cancelAnimationFrame(rafRef.current);
			const stream = streamRef.current;
			if (stream) for (const track of stream.getTracks()) track.stop();
			landmarkerRef.current?.close();
			landmarkerRef.current = null;
		};
	}, []);
	(0, import_react.useEffect)(() => {
		if (mode !== "demo" && mode !== "live") return;
		const session = sessionRef.current;
		if (mode === "demo") {
			const started = performance.now();
			const tick = (now) => {
				if (modeRef.current !== "demo") return;
				const timeSec = (now - started) / 1e3;
				const raw = sampleHand(timeSec, fingerRef.current).map((point) => ({
					...point,
					x: 1 - point.x
				}));
				const sample = engineRef.current.update(raw, "Left", .98, timeSec, true);
				sampleRef.current = sample;
				pushTrail(trailRef.current, sample.x, sample.y);
				publish(sample, draw(null, sample), timeSec);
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
					landmarks: landmarks.map((point) => ({
						x: point.x,
						y: point.y,
						z: point.z
					})),
					score: result.handedness[index]?.[0]?.score ?? 0,
					label: result.handedness[index]?.[0]?.categoryName ?? "Unknown"
				}));
				const tipIndex = fingerSpec(fingerRef.current).tip;
				const previous = sampleRef.current;
				const chosen = pickHandIndex(hands, previous ? {
					x: previous.x,
					y: previous.y
				} : null, tipIndex, mirrorRef.current);
				if (chosen < 0) {
					misses += 1;
					if (misses > 8) {
						engineRef.current.reset();
						trailRef.current = [];
						sampleRef.current = null;
						publish(null, draw(current, null), timestamp / 1e3, true);
					} else draw(current, sampleRef.current);
				} else {
					misses = 0;
					const hand = hands[chosen];
					const timeSec = timestamp / 1e3;
					const sample = engineRef.current.update(hand.landmarks, hand.label, hand.score, timeSec, mirrorRef.current);
					sampleRef.current = sample;
					pushTrail(trailRef.current, sample.x, sample.y);
					publish(sample, draw(current, sample), timeSec);
				}
			} else draw(current, sampleRef.current);
			rafRef.current = requestAnimationFrame(tick);
		};
		rafRef.current = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(rafRef.current);
	}, [mode]);
	const fingerLabel = fingerSpec(finger).label;
	const needsWindow = message.includes("own window");
	const running = mode === "live" || mode === "demo";
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-4 py-5 lg:px-8",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("header", {
			className: "flex items-start justify-between gap-4",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "font-mono text-xs tracking-widest text-primary",
					children: "POINTLOCK"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "mt-1 text-2xl font-medium tracking-tight text-balance lg:text-3xl",
					children: "Fingertip lock"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-2 max-w-xl text-sm leading-relaxed text-pretty text-muted",
					children: "Hold your hand in frame and point with one finger. Pointlock recognizes that fingertip and tracks it."
				})
			] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "shrink-0 pt-1 font-mono text-xs text-muted",
				children: mode === "live" ? "LIVE" : mode === "demo" ? "SAMPLE" : mode === "starting" ? "OPENING" : "STANDBY"
			})]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("main", {
			className: "mt-5 flex min-h-0 flex-1 flex-col gap-4 lg:flex-row",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				ref: stageRef,
				className: "viewfinder relative min-h-96 flex-1 overflow-hidden rounded-2xl border border-border",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("video", {
						ref: videoRef,
						className: "pointer-events-none absolute inset-0 -z-10 h-full w-full opacity-0",
						playsInline: true,
						muted: true,
						autoPlay: true,
						"aria-hidden": true
					}),
					running ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("canvas", {
						ref: canvasRef,
						className: "absolute inset-0 h-full w-full",
						"aria-hidden": true
					}) : null,
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "pointer-events-none absolute inset-3 z-10",
						"aria-hidden": true,
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "absolute top-0 left-0 size-5 border-t-2 border-l-2 border-primary" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "absolute top-0 right-0 size-5 border-t-2 border-r-2 border-primary" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "absolute bottom-0 left-0 size-5 border-b-2 border-l-2 border-primary" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "absolute right-0 bottom-0 size-5 border-r-2 border-b-2 border-primary" })
						]
					}),
					!running ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "absolute inset-0 z-20 flex items-center justify-center px-6",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex max-w-md flex-col items-center text-center",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ReticleMark, {}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "mt-4 font-mono text-xs tracking-widest text-primary",
									children: mode === "error" ? "CAMERA" : mode === "starting" ? "OPENING" : "READY"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "mt-2 text-sm leading-relaxed text-pretty text-fg",
									children: message
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "mt-5 flex w-full flex-col gap-2 sm:w-auto sm:flex-row",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
										type: "button",
										className: "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-fg disabled:opacity-50",
										onClick: () => void startCamera(),
										disabled: mode === "starting",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Camera, {
											className: "size-4",
											"aria-hidden": true
										}), mode === "error" ? "Try again" : "Start camera"]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										className: "inline-flex min-h-11 items-center justify-center rounded-full border border-border bg-surface px-5 text-sm font-medium text-fg disabled:opacity-50",
										onClick: runDemo,
										disabled: mode === "starting",
										children: "Sample track"
									})]
								}),
								needsWindow ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									className: "mt-3 inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm text-primary",
									onClick: () => window.open(window.location.href, "_blank", "noopener,noreferrer"),
									children: "Open in a window"
								}) : null
							]
						})
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "absolute inset-x-8 top-8 z-20 flex items-start justify-between gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: clsx("min-w-0 truncate rounded-full border px-3 py-1.5 font-mono text-xs", lock === "locked" ? "border-primary bg-primary text-primary-fg" : "border-border bg-surface text-fg"),
							children: [lock === "locked" ? `${fingerLabel} locked` : lock === "curled" ? `${fingerLabel} folded` : "Searching", lock !== "searching" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "ml-2 hidden opacity-80 sm:inline",
								children: handLabel
							}) : null]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							className: "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-border bg-surface px-4 text-sm text-fg",
							onClick: stopEverything,
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Square, {
								className: "size-3.5 fill-current",
								"aria-hidden": true
							}), "Stop"]
						})]
					})
				]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("aside", {
				className: "flex w-full shrink-0 flex-col gap-4 rounded-2xl border border-border bg-surface p-4 lg:w-72",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "font-mono text-xs tracking-widest text-muted",
						children: "READOUT"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dl", {
						className: "mt-3 grid grid-cols-4 gap-2 lg:grid-cols-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ReadoutCell, {
								label: "X",
								value: readout.x
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ReadoutCell, {
								label: "Y",
								value: readout.y
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ReadoutCell, {
								label: "SPEED",
								value: readout.speed,
								unit: readout.speed === "—" ? void 0 : "px/s"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ReadoutCell, {
								label: "POSE",
								value: readout.pose
							})
						]
					})] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "h-px bg-border" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "font-mono text-xs tracking-widest text-muted",
							children: "FINGER"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "mt-3 grid grid-cols-5 gap-2",
							role: "group",
							"aria-label": "Finger to track",
							children: FINGERS.map((item) => {
								const selected = finger === item.id;
								return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									"aria-pressed": selected,
									className: clsx("min-h-11 rounded-full px-1 text-xs font-medium", selected ? "bg-primary text-primary-fg" : "bg-bg text-muted"),
									onClick: () => {
										fingerRef.current = item.id;
										setFinger(item.id);
										engineRef.current.setFinger(item.id);
										trailRef.current = [];
									},
									children: item.label
								}, item.id);
							})
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "mt-3 text-sm leading-relaxed text-pretty text-muted",
							children: [
								"The ring sticks to the ",
								fingerLabel.toLowerCase(),
								" tip. Fold it and the lock opens."
							]
						})
					] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid grid-cols-2 gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							"aria-pressed": showTrail,
							className: clsx("min-h-11 rounded-full border text-sm", showTrail ? "border-primary text-primary" : "border-border text-muted"),
							onClick: () => {
								showTrailRef.current = !showTrailRef.current;
								setShowTrail(showTrailRef.current);
							},
							children: "Trail"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							"aria-pressed": showSkeleton,
							className: clsx("min-h-11 rounded-full border text-sm", showSkeleton ? "border-primary text-primary" : "border-border text-muted"),
							onClick: () => {
								showSkeletonRef.current = !showSkeletonRef.current;
								setShowSkeleton(showSkeletonRef.current);
							},
							children: "Skeleton"
						})]
					}),
					mode === "live" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						className: "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border text-sm text-fg",
						onClick: () => void flipCamera(),
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SwitchCamera, {
							className: "size-4",
							"aria-hidden": true
						}), "Flip camera"]
					}) : null,
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "sr-only",
						"aria-live": "polite",
						children: mode === "live" || mode === "demo" ? lock === "locked" ? `${fingerLabel} fingertip locked` : lock === "curled" ? `${fingerLabel} is folded` : "Searching for a hand" : message
					})
				]
			})]
		})]
	});
}
function ReadoutCell({ label, value, unit }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-w-0",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
			className: "font-mono text-xs text-muted",
			children: label
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dd", {
			className: "mt-1 truncate font-mono text-lg tabular-nums text-fg",
			children: [value, unit ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
				className: "ml-1 text-xs text-muted",
				children: unit
			}) : null]
		})]
	});
}
function ReticleMark() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "relative size-16",
		"aria-hidden": true,
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "absolute inset-0 rounded-full border-2 border-primary" }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "absolute top-1/2 left-0 h-px w-2 -translate-y-1/2 bg-primary" }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "absolute top-1/2 right-0 h-px w-2 -translate-y-1/2 bg-primary" }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "absolute top-0 left-1/2 h-2 w-px -translate-x-1/2 bg-primary" }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "absolute bottom-0 left-1/2 h-2 w-px -translate-x-1/2 bg-primary" }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "absolute top-1/2 left-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary" })
		]
	});
}
function Home() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FingerTracker, {});
}
//#endregion
export { Home as component };
