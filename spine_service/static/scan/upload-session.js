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
    return {
      ...action, repeats: totalRepeats - completedBefore, completedBefore, totalRepeats,
      completed: completedBefore, start: null, restUntil: 0, staged: [], lastCandidate: null,
    };
  });
  if (!actions.length) throw new Error('At least one scan action is required.');
  let last = -Infinity, accepted = [], displayIndex = 0;
  let still = new Steadiness(), walk = new WalkingEvidence();
  let hint = `Looking for “${actions[0].title}”.`;
  const resetAction = (action) => {
    action.start = null;
    action.staged = [];
    action.lastCandidate = null;
  };
  const firstIncomplete = () => actions.findIndex((action) => action.completed < action.totalRepeats);
  return {
    get done() { return actions.every((action) => action.completed >= action.totalRepeats); },
    get progress() {
      const step = firstIncomplete();
      const shown = actions[this.done ? -1 : (displayIndex < actions.length ? displayIndex : step)];
      return {
        step: step < 0 ? actions.length : step,
        rep: shown ? shown.completed - shown.completedBefore : 0,
        title: shown?.title ?? 'Complete', repeats: shown?.repeats ?? 0,
        hint,
        missing: actions.filter((action) => action.completed < action.totalRepeats).map((action) => action.title),
      };
    },
    prepare(t, lm, aspect) {
      if (this.done || !Number.isFinite(t) || t <= last) return null;
      if (t - last > 150) {
        actions.forEach(resetAction);
        still = new Steadiness();
        walk = new WalkingEvidence();
      }
      last = t;
      const a = analyzePose(lm, aspect);
      still.push(t, a);
      const steady = still.isStill(t);
      const walking = walk.push(t, a, lm);
      const moving = walking && walk.moving();
      const active = [], detected = [], resting = [];
      for (const [index, action] of actions.entries()) {
        action.lastCandidate = null;
        if (action.completed >= action.totalRepeats) continue;

        const signal = action.id === 'walking'
          ? walking && (action.start !== null || moving)
          : signalsAction(action, a);
        if (!signal) {
          resetAction(action);
          continue;
        }

        const evaluation = evaluateStep(action, a, steady);
        let ok = evaluation.ok;
        if (action.id === 'front_stance') ok &&= !a.arms && Math.abs(a.leanDeg) < 8;
        if (action.id === 'back_stance') ok &&= Math.abs(a.leanDeg) < 8;
        if (action.id === 'walking') ok = walking && (action.start !== null || moving);
        displayIndex = index;

        if (!ok) {
          resetAction(action);
          if (evaluation.message) detected.push({ index, message: evaluation.message });
          continue;
        }
        if (t < action.restUntil) {
          resetAction(action);
          resting.push(action);
          continue;
        }

        action.start ??= t;
        active.push({ action, index, evaluation });
      }

      if (active.length > 1) {
        active.forEach(({ action }) => resetAction(action));
        hint = 'Keep one movement in view at a time so each can be checked clearly.';
        return null;
      }
      if (active.length === 1) {
        const { action, index } = active[0];
        if (t - action.start < 600) {
          hint = action.id === 'walking'
            ? 'Walk toward the camera, then return, with both feet visible.'
            : `Hold “${action.title}” steady.`;
          return null;
        }
        action.lastCandidate = { step: action.id, index, rep: action.completed, t };
        hint = `Collecting quality checks for “${action.title}”: ${action.staged.length}/${MIN_OK_FRAMES}.`;
        return action.lastCandidate;
      }
      if (detected.length) {
        const item = detected[0];
        displayIndex = item.index;
        hint = item.message;
      } else if (resting.length) {
        const action = resting[0];
        displayIndex = actions.indexOf(action);
        hint = `Relax before the next “${action.title}” hold.`;
      } else {
        const step = firstIncomplete();
        displayIndex = step;
        const action = actions[step];
        const evaluation = evaluateStep(action, a, steady);
        hint = evaluation.message || `Hold “${action.title}” steady for all ${action.repeats} required repeats.`;
      }
      return null;
    },
    accept(candidate, data) {
      const action = candidate && actions[candidate.index];
      if (!action || action.lastCandidate !== candidate || candidate.rep !== action.completed) return;
      action.lastCandidate = null;
      if (data?.quality?.ok) action.staged.push(data);
      hint = `Collecting quality checks for “${action.title}”: ${action.staged.length}/${MIN_OK_FRAMES}.`;
      if (candidate.t - action.start < (action.timedMs ?? HOLD_MS) || action.staged.length < MIN_OK_FRAMES) return;
      if (action.id === 'walking' && !walk.returned(action.start)) return;
      accepted.push(...action.staged);
      action.completed++;
      action.restUntil = candidate.t + REST_MS;
      resetAction(action);
      hint = `Recorded “${action.title}” hold ${action.completed - action.completedBefore} of ${action.repeats}.`;
      if (this.done) hint = 'All requested actions passed.';
    },
    end() {
      return {
        frames: accepted,
        missing: actions.filter((action) => action.completed < action.totalRepeats).map((action) => ({
          id: action.id,
          title: action.title,
          completed: action.completed,
          required: action.totalRepeats,
        })),
      };
    },
  };
}
