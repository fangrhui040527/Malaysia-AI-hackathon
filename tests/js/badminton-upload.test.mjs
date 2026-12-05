import test from 'node:test';
import assert from 'node:assert/strict';
import { lunges, frame } from './fixtures/body/motions.mjs';
import { validateFile, validateMetadata, createLungeUpload, coverageFor, coverageText } from '../../spine_service/static/body/upload-session.js';

test('video limits accept their boundaries and reject oversized, empty or unsupported files', () => {
  assert.doesNotThrow(() => validateFile({ name: 'clip.MP4', type: '', size: 500000000 }));
  assert.doesNotThrow(() => validateFile({ name: 'clip.webm', type: 'video/webm', size: 50 }));
  for (const file of [
    { name: 'a.mp4', size: 500000001 }, { name: 'a.mp4', size: 0 },
    { name: 'a.mov', type: 'video/quicktime', size: 50 },
    { name: 'a.mp4', type: 'audio/mp4', size: 50 },
  ]) assert.throws(() => validateFile(file));
  assert.doesNotThrow(() => validateMetadata({ duration: 120, videoWidth: 1920, videoHeight: 1080 }));
  assert.doesNotThrow(() => validateMetadata({ duration: 10, videoWidth: 640, videoHeight: 480 }));
  for (const duration of [0, NaN, Infinity, 120.001])
    assert.throws(() => validateMetadata({ duration, videoWidth: 640, videoHeight: 480 }));
  assert.throws(() => validateMetadata({ duration: 30, videoWidth: 0, videoHeight: 0 }));
});

const run = (frames) => {
  const s = createLungeUpload();
  for (const f of frames) s.push(f);
  return s;
};

test('uses the real detector and stops at ten detected reps, ignoring the eleventh', () => {
  const s = run(lunges(11));
  assert.equal(s.done, true);
  const result = s.end();
  assert.equal(result.blocks[0].reps.length, 10);
  assert.equal(result.coverage.usable_reps, 10);
  assert.equal(result.coverage.limited, 0);
  assert.equal(result.coverage.stop_reason, 'target');
  assert.deepEqual(s.end(), result);
});

test('short clips produce limited coverage and unfinished or absent reps do not produce success', () => {
  const result = run(lunges(3)).end();
  assert.equal(result.coverage.detected_reps, 3);
  assert.equal(result.coverage.usable_reps, 3);
  assert.equal(result.coverage.limited, 1);
  assert.equal(result.coverage.fatigue_samples, 3);
  assert.match(coverageText(result.coverage), /Limited/);
  assert.throws(() => run(lunges(1).slice(0, 25)).end(), /usable/);
  assert.throws(() => run([frame(0), frame(50)]).end(), /usable/);
});

test('wrong-view reps count toward the same live limit but do not count as usable', () => {
  const frames = lunges(11);
  // Valid setup first; then a side view during every lunge, without changing world flexion.
  for (const f of frames.filter(f => f.t >= 600)) {
    for (const i of [11, 23]) f.lm[i].x = .505;
    for (const i of [12, 24]) f.lm[i].x = .495;
  }
  const s = run(frames);
  assert.equal(s.done, true);
  assert.equal(s.progress.detected_reps, 10);
  assert.equal(s.progress.usable_reps, 0);
  assert.throws(() => s.end(), /usable/);
});

test('uses media time, ignores duplicate samples and stops at the 90-second active limit', () => {
  const s = run(lunges(1));
  const t = lunges(1).at(-1).t;
  for (let i = 0; i < 10; i++) s.push(frame(t));
  assert.equal(s.progress.detected_reps, 1);
  s.push(frame(90000));
  assert.equal(s.done, true);
  assert.equal(s.end().coverage.stop_reason, 'time_limit');
});

test('coverage requires quality, lead-side metrics and evidence from both sides for symmetry', () => {
  const rep = { quality: { ok: true }, side: 'L', events: { bottom: { metrics: { knee_valgus_L: 5 } } } };
  const c = coverageFor([rep, { ...rep, quality: { ok: false } }, { ...rep, events: {} }]);
  assert.equal(c.detected_reps, 3);
  assert.equal(c.usable_reps, 1);
  assert.equal(c.measured_sides, 1);
  assert.equal(c.fatigue_samples, 1);
});
