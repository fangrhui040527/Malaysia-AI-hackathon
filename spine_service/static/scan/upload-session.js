import { STEPS, HOLD_MS, REST_MS, MIN_OK_FRAMES, Steadiness, analyzePose, evaluateStep } from './protocol.js';

// Upload-only movement evidence. Relative leg motion rejects camera translation/zoom;
// torso scale must also grow and shrink to support the requested approach and retreat.
export class WalkingEvidence {
  constructor() { this.rows = []; }
  push(t, a, lm) {
    const visible = i => lm?.[i] && (lm[i].visibility ?? 1) > .5 && lm[i].y > .01 && lm[i].y < .99;
    if (!a.body || a.arms || ![25, 26, 27, 28].every(visible)) { this.rows = []; return false; }
    this.rows.push({ t, scale: a.torso, leg: (lm[27].y - lm[28].y) / a.torso });
    while (this.rows.length && t - this.rows[0].t > 9000) this.rows.shift();
    return true;
  }
  moving() {
    const rows = this.rows.slice(-24);
    if (rows.length < 10 || rows.at(-1).t - rows[0].t < 600) return false;
    const range = key => Math.max(...rows.map(r => r[key])) - Math.min(...rows.map(r => r[key]));
    return range('leg') > .10 && range('scale') / rows[0].scale > .03;
  }
  returned(since) {
    const rows = this.rows.filter(r => r.t >= since);
    if (!rows.length) return false;
    const peak = Math.max(...rows.map(r => r.scale));
    return peak > rows[0].scale * 1.08 && rows.at(-1).scale < peak * .94
      && Math.max(...rows.map(r => r.leg)) - Math.min(...rows.map(r => r.leg)) > .15;
  }
}

function signalsAction(spec, a) {
  if (!a.present) return false;
  switch (spec.id) {
    case 'front_stance': return a.front && !a.arms && Math.abs(a.leanDeg) < 8;
    case 'side_stance': return a.side;
    case 'back_stance': return a.back && Math.abs(a.leanDeg) < 8;
    case 'side_bend_left': return a.back && a.leanLeft;
    case 'side_bend_right': return a.back && a.leanRight;
    case 'shoulder_abduction': return a.front && a.arms;
    default: return false;
  }
}

export function createScanUpload(requirements = STEPS.map((item) => ({ id: item.id }))) {
  const actions = requirements.map((requirement) => {
    const id = typeof requirement === 'string' ? requirement : requirement.id;
    const action = STEPS.find((item) => item.id === id);
    if (!action) throw new Error(`Unknown scan action: ${id}`);
    const completedBefore = typeof requirement === 'string' ? 0 : requirement.completed ?? 0;
    const totalRepeats = typeof requirement === 'string' ? action.repeats : requirement.required ?? action.repeats;
    if (!Number.isInteger(completedBefore) || !Number.isInteger(totalRepeats)
      || completedBefore < 0 || totalRepeats <= completedBefore || totalRepeats > action.repeats) {
      throw new Error(`Invalid repeat coverage for scan action: ${id}`);
    }
    return { ...action, repeats: totalRepeats - completedBefore, completedBefore, totalRepeats };
  });
  if (!actions.length) throw new Error('At least one scan action is required.');
  let step = 0, rep = 0, start = null, restUntil = 0, last = -Infinity, staged = [], accepted = [];
  let still = new Steadiness(), walk = new WalkingEvidence(), lastCandidate = null, mismatch = null, missing = [];
  let hint = 'Looking for a front-facing stance.';
  const reset = () => { start = null; staged = []; lastCandidate = null; };
  return {
    get done() { return step === actions.length; },
    get progress() {
      return {
        step, rep, title: actions[step]?.title ?? 'Complete', repeats: actions[step]?.repeats ?? 0,
        hint, missing: missing.map((item) => item.title),
      };
    },
    prepare(t, lm, aspect) {
      if (step === actions.length || !Number.isFinite(t) || t <= last) return null;
      if (t - last > 150) { reset(); still = new Steadiness(); walk = new WalkingEvidence(); mismatch = null; }
      last = t;
      const a = analyzePose(lm, aspect), spec = actions[step];
      still.push(t, a);
      const steady = still.isStill(t);
      const evaluation = evaluateStep(spec, a, steady);
      let ok = evaluation.ok;
      if (spec.id === 'front_stance') ok &&= !a.arms && Math.abs(a.leanDeg) < 8;
      if (spec.id === 'back_stance') ok &&= Math.abs(a.leanDeg) < 8;
      const walking = walk.push(t, a, lm);
      if (spec.id === 'walking') {
        ok = walking;
        if (start === null && !walk.moving()) { hint = 'Walk toward the camera, then return, with both feet visible.'; return null; }
      }
      if (!ok || t < restUntil) {
        reset();
        const later = actions.find((candidate, index) => (
          index > step &&
          signalsAction(candidate, a)
        )) ?? (walk.moving() ? actions.find((candidate, index) => index > step && candidate.id === 'walking') : null);
        if (later) {
          if (mismatch?.id !== later.id) mismatch = { id: later.id, since: t };
          hint = `Now detecting “${later.title}”. The unfinished action will be listed at the end.`;
          if (t - mismatch.since >= 1000) {
            const laterIndex = actions.indexOf(later);
            for (const skipped of actions.slice(step, laterIndex)) {
              missing.push({
                id: skipped.id,
                title: skipped.title,
                completed: skipped.completedBefore + (skipped.id === spec.id ? rep : 0),
                required: skipped.totalRepeats,
              });
            }
            step = laterIndex;
            rep = 0;
            restUntil = 0;
            reset();
            still = new Steadiness();
            walk = new WalkingEvidence();
            mismatch = null;
            hint = `Continuing with “${later.title}”. Missing actions will be listed when the clip ends.`;
          }
        } else {
          mismatch = null;
          hint = evaluation.message || `Hold “${spec.title}” steady for all ${spec.repeats} required repeats.`;
        }
        return null;
      }
      mismatch = null;
      start ??= t;
      if (t - start < 600) { hint = `Hold “${spec.title}” steady.`; return null; }
      hint = `Collecting quality checks: ${staged.length}/${MIN_OK_FRAMES}. Keep holding still.`;
      lastCandidate = { step: spec.id, index: step, rep, t };
      return lastCandidate;
    },
    accept(candidate, data) {
      if (!candidate || candidate !== lastCandidate || candidate.index !== step || candidate.rep !== rep) return;
      lastCandidate = null;
      if (data?.quality?.ok) staged.push(data);
      const spec = actions[step];
      hint = `Collecting quality checks: ${staged.length}/${MIN_OK_FRAMES}. Keep holding still.`;
      if (candidate.t - start < (spec.timedMs ?? HOLD_MS) || staged.length < MIN_OK_FRAMES) return;
      if (spec.id === 'walking' && !walk.returned(start)) return;
      accepted.push(...staged); rep++;
      restUntil = candidate.t + REST_MS;
      reset();
      hint = `Hold “${spec.title}” for repeat ${Math.min(rep + 1, spec.repeats)} of ${spec.repeats}.`;
      if (rep === spec.repeats) {
        step++; rep = 0; restUntil = 0; still = new Steadiness(); walk = new WalkingEvidence();
        hint = step < actions.length ? `Get ready: ${actions[step].title}.` : 'All requested actions passed.';
      }
    },
    end() {
      const missingById = new Map(missing.map((item) => [item.id, item]));
      for (const [index, unfinished] of actions.slice(step).entries()) {
        if (!missingById.has(unfinished.id)) {
          missingById.set(unfinished.id, {
            id: unfinished.id,
            title: unfinished.title,
            completed: unfinished.completedBefore + (index === 0 ? rep : 0),
            required: unfinished.totalRepeats,
          });
        }
      }
      return { frames: accepted, missing: [...missingById.values()] };
    },
  };
}
