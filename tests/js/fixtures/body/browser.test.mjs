import assert from "node:assert/strict";
import test from "node:test";

import { analyzePose } from "../../../../spine_service/static/scan/protocol.js";

const body = "../../../../spine_service/static/body/";
const video = { videoWidth: 640, videoHeight: 360, readyState: 2 };

function frontPose() {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.65, visibility: 1 }));
  for (const [i, x, y] of [
    [0, 0.5, 0.12], [7, 0.51, 0.12], [8, 0.49, 0.12],
    [11, 0.58, 0.27], [12, 0.42, 0.27], [23, 0.55, 0.51], [24, 0.45, 0.51],
    [27, 0.55, 0.89], [28, 0.45, 0.89], [29, 0.55, 0.93], [30, 0.45, 0.93],
  ]) Object.assign(lm[i], { x, y });
  return lm;
}

test("setup reuses raw view analysis and requires both heels and ankles for a lunge", async () => {
  const { checkSetup } = await import(body + "camera.js");
  const lm = frontPose();
  const analysis = analyzePose(lm);
  assert.ok(checkSetup(analysis, lm, "lunge").ok);
  assert.deepEqual(checkSetup(analysis, lm, "hold_side").issues, ["turn_side"]);
  lm[29].y = 1.015;
  assert.deepEqual(checkSetup(analysis, lm, "lunge").issues, ["feet_out"]);
  assert.ok(checkSetup(analysis, lm, "overhead_reach").ok);
  lm[29].y = 0.93;
  lm[28].visibility = 0.3;
  assert.deepEqual(checkSetup(analysis, lm, "lunge").issues, ["feet_out"]);
  assert.deepEqual(checkSetup({ present: false }, null, "lunge").issues, ["not_visible"]);
});

test("speech cancels stale cues and suppresses repeats even after an intervening cue", async (t) => {
  const { say, setMuted } = await import(body + "voice.js");
  const calls = [];
  const originalSpeech = globalThis.speechSynthesis;
  const originalUtterance = globalThis.SpeechSynthesisUtterance;
  t.after(() => {
    globalThis.speechSynthesis = originalSpeech;
    globalThis.SpeechSynthesisUtterance = originalUtterance;
  });
  globalThis.speechSynthesis = {
    getVoices: () => [{ localService: true, lang: "en-GB" }],
    cancel: () => calls.push("cancel"),
    speak: (message) => calls.push([message.text, message.lang, message.rate]),
  };
  globalThis.SpeechSynthesisUtterance = class {
    constructor(text) { this.text = text; }
  };
  say("Face the camera");
  say("Step back", { lang: "ms-MY", rate: 1 });
  say("Face the camera");
  setMuted(true);
  say("Go");
  assert.deepEqual(calls, [
    "cancel", ["Face the camera", "en-GB", 0.95],
    "cancel", ["Step back", "ms-MY", 1],
    "cancel",
  ]);
});

test("recorder rate-limits snapshots, closes evictions, and releases transferred video on dismissal", async (t) => {
  const { createRecorder } = await import(body + "replay.js");
  const closed = [];
  const original = globalThis.createImageBitmap;
  t.after(() => { globalThis.createImageBitmap = original; });
  let captured = 0;
  globalThis.createImageBitmap = async (_, options) => {
    const id = captured++;
    assert.equal(options.resizeWidth, 480);
    assert.equal(options.resizeHeight, 270);
    return { width: 480, height: 270, close: () => closed.push(id) };
  };
  const recorder = createRecorder({ fps: 2, seconds: 1, width: 600 });
  await recorder.add(0, video, frontPose());
  await recorder.add(100, video, frontPose());
  await recorder.add(500, video, frontPose());
  recorder.keep(0, 0);
  await recorder.add(1000, video, frontPose());
  assert.equal(captured, 3);
  assert.deepEqual(closed, [1]);
  assert.deepEqual(recorder.clip(0, 1000).frames.map(({ t }) => t), [0, 1000]);
  const clip = recorder.clip(0, 0, { take: true });
  recorder.clear();
  assert.deepEqual(closed, [1, 2]);
  clip.close();
  clip.close();
  assert.deepEqual(closed, [1, 2, 0]);
});

test("clearing during bitmap creation closes the late image and leaves the ring empty", async (t) => {
  const { createRecorder } = await import(body + "replay.js");
  const original = globalThis.createImageBitmap;
  t.after(() => { globalThis.createImageBitmap = original; });
  let resolve, closed = 0;
  globalThis.createImageBitmap = () => new Promise((done) => { resolve = done; });
  const recorder = createRecorder();
  const capture = recorder.add(0, video, frontPose());
  recorder.clear();
  resolve({ close: () => closed++ });
  await capture;
  assert.equal(closed, 1);
  assert.deepEqual(recorder.clip(0, 100).frames, []);
});

test("worst rep is the one with the highest finite score", async () => {
  const { worstRep } = await import(body + "replay.js");
  const reps = [{ value: NaN }, { value: 2 }, { value: 5 }, { value: 3 }];
  assert.equal(worstRep(reps, (rep) => rep.value), reps[2]);
  assert.equal(worstRep([], (rep) => rep.value), undefined);
});


test("countdown speaks one number per second and can stop if the pose moves", async (t) => {
  const { countdown } = await import(body + "camera.js");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const cue = [];
  const counting = countdown((number) => {
    if (number === "1") return false;
    cue.push(number);
  });
  assert.deepEqual(cue, ["3"]);
  t.mock.timers.tick(999);
  assert.deepEqual(cue, ["3"]);
  t.mock.timers.tick(1);
  await Promise.resolve();
  assert.deepEqual(cue, ["3", "2"]);
  t.mock.timers.tick(1000);
  await counting;
  assert.deepEqual(cue, ["3", "2"]);
});

test("capture callers can wait for the pending bitmap when another frame arrives", async (t) => {
  const { createRecorder } = await import(body + "replay.js");
  const original = globalThis.createImageBitmap;
  t.after(() => { globalThis.createImageBitmap = original; });
  let resolve;
  globalThis.createImageBitmap = () => new Promise((done) => { resolve = done; });
  const recorder = createRecorder();
  const first = recorder.add(0, video, frontPose());
  assert.equal(recorder.add(33, video, frontPose()), first);
  resolve({ close() {} });
  await first;
  assert.deepEqual(recorder.clip(0, 100).frames.map(({ t }) => t), [0]);
  recorder.clear();
});

test("slow playback freezes on the frame nearest the event and draws the corrected pose only there", async (t) => {
  const { playReplay } = await import(body + "replay.js");
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;
  t.after(() => {
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancel;
  });
  let next, cancelled = false;
  globalThis.requestAnimationFrame = (callback) => { next = callback; return 17; };
  globalThis.cancelAnimationFrame = (request) => { cancelled = request === 17; };

  const images = [], dashed = [];
  const context = {
    clearRect() {}, save() {}, restore() {}, translate() {}, scale() {}, beginPath() {},
    moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() {},
    setLineDash(pattern) { if (pattern.length) dashed.push(pattern); },
    drawImage(image) { images.push(image.id); },
  };
  const canvas = { getContext: () => context };
  const frames = [100, 200, 300].map((t) => ({ t, bitmap: { id: t, width: 480, height: 270 }, lm: frontPose() }));
  const replay = playReplay(canvas, { frames }, { freezeAt: 215, freezeMs: 500, ghost: (lm) => lm, highlight: [26] });

  next(0);
  assert.deepEqual(images, [100]);
  assert.equal(dashed.length, 0);
  next(400);
  next(800);
  assert.deepEqual(images, [100, 200]);
  assert.equal(dashed.length, 1);
  next(1300);
  assert.deepEqual(images, [100, 200, 300]);
  assert.equal(dashed.length, 1);
  replay.stop();
  assert.ok(cancelled);
});
