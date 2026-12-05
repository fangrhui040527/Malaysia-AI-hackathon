import test from 'node:test';
import assert from 'node:assert/strict';
import { createVideoSource, playbackGate, sampleVideo } from '../../spine_service/static/body/upload-media.js';

class Video extends EventTarget {
  constructor() { super(); this.readyState = 0; this.duration = 30; this.videoWidth = 640; this.videoHeight = 480; this.time = 0; }
  pause() { this.paused = true; }
  removeAttribute(name) { delete this[name]; }
  load() { if (this.src) { this.readyState = 2; queueMicrotask(() => this.dispatchEvent(new Event('loadeddata'))); } }
  get currentTime() { return this.time; }
  set currentTime(t) { this.time = t; queueMicrotask(() => this.dispatchEvent(new Event('seeked'))); }
}
const file = { name: 'clip.mp4', size: 50, type: 'video/mp4' };

test('source validates decoded metadata and releases its blob URL on close', async () => {
  const released = [], video = new Video();
  const source = createVideoSource(video, { createObjectURL: () => 'blob:local', revokeObjectURL: u => released.push(u) });
  await source.load(file);
  await source.seek(1);
  assert.equal(video.currentTime, 1);
  source.close(); source.close();
  assert.deepEqual(released, ['blob:local']);
  assert.equal(video.src, undefined);
});

test('invalid duration revokes the source instead of leaving a usable preview', async () => {
  const video = new Video(), released = [];
  video.duration = 121;
  const source = createVideoSource(video, { createObjectURL: () => 'blob:bad', revokeObjectURL: u => released.push(u) });
  await assert.rejects(source.load(file), /2 minutes/);
  assert.deepEqual(released, ['blob:bad']);
});

test('close cancels a pending decode and does not leak URL or listeners', async () => {
  const video = new Video(), released = [];
  video.load = () => {};
  const source = createVideoSource(video, { createObjectURL: () => 'blob:pending', revokeObjectURL: u => released.push(u) });
  const pending = source.load(file);
  source.close();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.deepEqual(released, ['blob:pending']);
});

test('sampling uses ordered media time and pause blocks subsequent samples', async () => {
  const gate = playbackGate(), abort = new AbortController(), times = [];
  const source = { video: { duration: .2 }, seek: async t => { times.push(t); } };
  gate.pause();
  const run = sampleVideo({ source, gate, signal: abort.signal, fps: 30, onFrame: async () => false });
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(times, []);
  gate.resume();
  await run;
  assert.equal(times.length, 6);
  assert.equal(times[0], 0);
  assert.ok(times.every((t, i) => i === 0 || t > times[i - 1]));
});

test('cancel interrupts a paused run, and stop does not sample extra frames', async () => {
  const gate = playbackGate(), abort = new AbortController();
  gate.pause();
  const pending = sampleVideo({ source: { video: { duration: 30 }, seek: async () => {} }, gate, signal: abort.signal, onFrame: () => false });
  abort.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  const times = [];
  await sampleVideo({ source: { video: { duration: 30 }, seek: async t => times.push(t) }, gate: playbackGate(),
    signal: new AbortController().signal, onFrame: () => true });
  assert.deepEqual(times, [0]);
});
