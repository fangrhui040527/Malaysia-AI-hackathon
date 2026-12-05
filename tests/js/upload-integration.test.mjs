import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeUpload, mountUpload } from '../../spine_service/static/body/upload.js';
import { playbackGate } from '../../spine_service/static/body/upload-media.js';
import { compare } from '../../spine_service/static/body/share.js';
import { lunges } from './fixtures/body/motions.mjs';

function fixture(frames) {
  let closed = 0, last = -Infinity;
  const source = { video: { duration: (frames.at(-1).t + 50) / 1000, videoWidth: 640, videoHeight: 640 }, seek: async () => {} };
  const tracker = { close() { closed++; }, detectForVideo(video, t) {
    assert.ok(t > last); last = t;
    const f = frames[Math.min(frames.length - 1, Math.round((t - 1) / 50))];
    return { landmarks: [f.lm], worldLandmarks: [f.world] };
  } };
  const capture = { loadTracker: async () => tracker, repScore: () => 0, buildReplay: () => null };
  return { source, capture, closed: () => closed };
}

test('uploaded decoded samples reach the existing detector and release the tracker on success', async () => {
  const f = fixture(lunges(3));
  const result = await analyzeUpload({ source: f.source, gate: playbackGate(), signal: new AbortController().signal,
    ctx: {}, progress() {}, loadCapture: async () => f.capture });
  assert.equal(result.coverage.usable_reps, 3);
  assert.equal(result.coverage.limited, 1);
  assert.equal(f.closed(), 1);
});

test('cancel while tracker is loading closes the eventual tracker and produces no result', async () => {
  const f = fixture(lunges(1)), controller = new AbortController();
  f.capture.loadTracker = async () => { controller.abort(); return { close() { f.didClose = true; } }; };
  await assert.rejects(analyzeUpload({ source: f.source, gate: playbackGate(), signal: controller.signal,
    ctx: {}, progress() {}, loadCapture: async () => f.capture }), { name: 'AbortError' });
  assert.equal(f.didClose, true);
});

test('no usable reps closes the tracker and rejects instead of returning a clean report', async () => {
  const f = fixture(lunges(1).slice(0, 10));
  await assert.rejects(analyzeUpload({ source: f.source, gate: playbackGate(), signal: new AbortController().signal,
    ctx: {}, progress() {}, loadCapture: async () => f.capture }), /No usable/);
  assert.equal(f.closed(), 1);
});

test('limited uploads cannot imply improvement against previous flags', () => {
  const prior = { flags: [{ rule: 'knee', count: 3, outOf: 10 }] };
  const short = { flags: [], coverage: { limited: 1 } };
  assert.deepEqual(compare(prior, short), []);
  assert.deepEqual(compare(short, prior), []);
});

test('UI reset cancels pending work, discards stale results, and permits exactly one retry result', async () => {
  const previousWindow = globalThis.window;
  globalThis.window = new EventTarget();
  class Video extends EventTarget {
    duration = 10; videoWidth = 640; videoHeight = 480; readyState = 2;
    pause() {}
    removeAttribute(key) { delete this[key]; }
    load() { if (this.src) queueMicrotask(() => this.dispatchEvent(new Event('loadeddata'))); }
  }
  const ui = Object.fromEntries(['file', 'start', 'pause', 'reset', 'back', 'status'].map(k => [k, {}]));
  ui.video = new Video();
  ui.overlay = { getContext: () => ({ clearRect() {} }) };
  let pending, firstSignal, released = 0, saved = 0;
  try {
    mountUpload({ ui, context: () => ({}), back() {}, complete: async () => saved++,
      run: ({ signal }) => { firstSignal = signal; return new Promise(resolve => { pending = resolve; }); } });
    const choose = async () => {
      ui.file.files = [Object.assign(new Blob(['video'], { type: 'video/mp4' }), { name: 'test.mp4' })];
      await ui.file.onchange();
    };
    await choose();
    assert.equal(ui.start.disabled, false);
    const first = ui.start.onclick();
    assert.equal(ui.file.disabled, true);
    ui.pause.onclick(); assert.equal(ui.pause.textContent, 'Resume');
    ui.reset.onclick();
    assert.equal(firstSignal.aborted, true);
    assert.equal(ui.video.src, undefined);
    pending({ replay: { close() { released++; } } });
    await first;
    assert.equal(saved, 0); assert.equal(released, 1);
    await choose();
    const second = ui.start.onclick();
    await ui.start.onclick(); // duplicate clicks are ignored
    pending({ replay: null });
    await second;
    assert.equal(saved, 1);
    assert.equal(ui.video.src, undefined);
  } finally { globalThis.window = previousWindow; }
});
