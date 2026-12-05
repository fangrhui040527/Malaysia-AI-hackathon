import test from 'node:test';
import assert from 'node:assert/strict';
import { createScanUpload, WalkingEvidence } from '../../spine_service/static/scan/upload-session.js';
import { analyzePose } from '../../spine_service/static/scan/protocol.js';

function pose(kind, phase = 0) {
  const lm = Array.from({ length: 33 }, () => ({ x: .5, y: .55, visibility: 1 }));
  for (const [i, x, y] of [[0,.5,.12],[7,.53,.11],[8,.47,.11],[11,.58,.25],[12,.42,.25],
    [15,.6,.5],[16,.4,.5],[23,.55,.5],[24,.45,.5],[25,.55,.7],[26,.45,.7],[27,.55,.85],[28,.45,.85]]) lm[i] = { x,y,visibility:1 };
  if (kind === 'side') {
    for (const i of [11,23]) lm[i].x = .51;
    for (const i of [12,24]) lm[i].x = .49;
    lm[7].x = .505; lm[8].x = .495;
  }
  if (['back','left','right'].includes(kind)) for (const p of lm) p.x = 1 - p.x;
  if (['left','right'].includes(kind)) for (let i=0;i<=16;i++) lm[i].x += kind === 'left' ? -.08 : .08;
  if (kind === 'arms') { lm[15].x=.9;lm[16].x=.1;lm[15].y=lm[16].y=.26; }
  if (kind === 'walk' || kind === 'zoom') {
    const scale = 1 + .25 * Math.sin(Math.PI * Math.min(1, phase / 8));
    for (const p of lm) { p.x = .5+(p.x-.5)*scale; p.y=.5+(p.y-.5)*scale; }
    if (kind === 'walk') { lm[27].y -= .04*Math.sin(phase*8); lm[28].y += .04*Math.sin(phase*8); }
  }
  return lm;
}
function sequence({ quality = true, omit = null } = {}) {
  const engine = createScanUpload(); let t = 0;
  for (const [kind, seconds] of [['front',11],['side',11],['back',11],['left',8],['right',8],['arms',11],['walk',9]]) {
    if (kind === omit) continue;
    for (let n=0;n<seconds*15;n++,t+=1000/15) {
      const candidate = engine.prepare(t,pose(kind,n/15),1);
      if (candidate) engine.accept(candidate, {step:candidate.step,timestamp_ms:Math.round(t),quality:{ok:quality}});
    }
  }
  return engine;
}
test('all seven ordered actions preserve repeats, holds and quality before success', () => {
  const e = sequence();
  assert.equal(e.done,true);
  const { frames, missing } = e.end();
  assert.deepEqual(missing, []);
  assert.equal(new Set(frames.map(f=>f.step)).size,7);
  assert.ok(frames.every(f=>f.quality.ok));
});
test('missing action and failed inference quality never create a successful report', () => {
  const omitted = sequence({omit:'left'}).end();
  assert.deepEqual(omitted.missing.map(item => item.title), ['Bend to your left']);
  const noQuality = sequence({quality:false}).end();
  assert.ok(noQuality.missing.some(item => item.title === 'Face the camera'));
});
test('continues through later actions and lists an incomplete earlier action at the end', () => {
  const e = createScanUpload(); let t = 0;
  for (; t < 8000; t += 1000 / 15) {
    const candidate = e.prepare(t, pose('front'), 1);
    if (candidate) e.accept(candidate, { quality: { ok: true } });
  }
  assert.equal(e.progress.rep, 2);
  assert.match(e.progress.hint, /Face the camera/);
  for (let n = 0; n < 30; n++, t += 1000 / 15) {
    const candidate = e.prepare(t, pose('side'), 1);
    if (candidate) e.accept(candidate, { quality: { ok: true } });
  }
  assert.equal(e.progress.step, 1);
  assert.deepEqual(e.progress.missing, ['Face the camera']);
  const incomplete = e.end();
  assert.equal(incomplete.missing[0].completed, 2);
  const repair = createScanUpload([incomplete.missing[0]]);
  assert.equal(repair.progress.repeats, 1);
  for (let t = 0; t < 4000; t += 1000 / 15) {
    const candidate = repair.prepare(t, pose('front'), 1);
    if (candidate) repair.accept(candidate, { quality: { ok: true } });
  }
  assert.deepEqual(repair.end().missing, []);
});
test('recognizes a later pose even when it fails the stricter measurement distance check', () => {
  const e = createScanUpload(); let t = 0;
  for (; t < 8000; t += 1000 / 15) {
    const candidate = e.prepare(t, pose('front'), 1);
    if (candidate) e.accept(candidate, { quality: { ok: true } });
  }
  for (let n = 0; n < 30; n++, t += 1000 / 15) {
    const tooFarSidePose = pose('side');
    for (const point of tooFarSidePose) point.y = .5 + (point.y - .5) * .4;
    if (n === 0) assert.equal(analyzePose(tooFarSidePose, 1).distance, 'far');
    const candidate = e.prepare(t, tooFarSidePose, 1);
    if (candidate) e.accept(candidate, { quality: { ok: true } });
  }
  assert.equal(e.progress.step, 1);
  assert.deepEqual(e.progress.missing, ['Face the camera']);
});
test('raised arms cannot satisfy the initial neutral stance and missing earlier actions are retained', () => {
  const e = createScanUpload();
  for (let t = 0; t < 3000; t += 1000 / 15) e.prepare(t, pose('arms'), 1);
  assert.equal(e.progress.step, 5);
  assert.ok(e.progress.missing.includes('Face the camera'));
  assert.ok(e.progress.missing.includes('Turn sideways'));
  const fresh = createScanUpload();
  let c = null;
  for (let t = 0; t <= 1400; t += 70) c = fresh.prepare(t, pose('front'), 1) ?? c;
  assert.ok(c);
  assert.equal(fresh.prepare(c.t, pose('front'), 1), null);
  fresh.accept(c, { quality: { ok: true } });
  assert.ok(fresh.end().missing.some(item => item.title === 'Face the camera'));
});
test('a follow-up clip can analyze only the missing action and complete the combined coverage', () => {
  const first = sequence({ omit: 'left' }).end();
  const retake = createScanUpload(first.missing);
  for (let t = 0; t < 8000; t += 1000 / 15) {
    const candidate = retake.prepare(t, pose('left', t / 1000), 1);
    if (candidate) retake.accept(candidate, { quality: { ok: true } });
  }
  const second = retake.end();
  assert.deepEqual(second.missing, []);
  const combined = [...first.frames, ...second.frames];
  assert.equal(new Set(combined.map(frame => frame.step)).size, 7);
});
test('stationary person and camera zoom do not count as walking, real relative steps plus approach/return do', () => {
  for(const kind of ['front','zoom','walk']) {
    const w = new WalkingEvidence(); let moving=false;
    for(let i=0;i<120;i++) { const lm=pose(kind,i/15);w.push(i*1000/15,analyzePose(lm,1),lm);moving ||= w.moving(); }
    assert.equal(moving,kind==='walk');
    assert.equal(w.returned(0),kind==='walk');
  }
});
