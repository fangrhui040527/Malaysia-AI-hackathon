import { movementAngles, SIDES } from "./angles.js";
import { captureMs, createMotionClip, maxTrackingGap } from "./motion-clip.js";
import { PAIN_REGIONS } from "./contract.js";

const joints = {
  shoulder_elev: "Arm lift",
  elbow_flex: "Elbow bend",
  hip_flex: "Hip bend",
  knee_flex: "Knee bend",
};

// Keep three readings per measurement to reject isolated spikes. Only adjacent
// visible samples contribute tracking time.
function measurements() {
  const readings = new Map();
  const ranges = {};
  function update(raw, dt) {
    const current = {};
    for (const [key, reading] of readings) {
      if (dt > 400 || !(key in raw)) reading.recent.length = 0;
    }
    for (const [key, value] of Object.entries(raw)) {
      if (!readings.has(key)) {
        readings.set(key, { recent: [], range: { min: Infinity, max: -Infinity, ms: 0 } });
      }
      const { recent, range } = readings.get(key);
      if (recent.length === 3) {
        recent.shift();
        range.ms += dt;
      }
      recent.push(value);
      if (recent.length < 3) continue;
      const median = Math.round([...recent].sort((a, b) => a - b)[1]);
      current[key] = median;
      range.min = Math.min(range.min, median);
      range.max = Math.max(range.max, median);
      if (range.ms >= 1000) ranges[key] = range;
    }
    return current;
  }
  return { update, ranges };
}

const parts = { 0:"nose", 7:"ear", 11:"shoulder", 13:"elbow", 15:"wrist", 19:"hand",
  23:"hip", 25:"knee", 27:"ankle", 29:"heel", 31:"foot" };

// Descriptive movement patterns, not clinical thresholds. Both extremes need
// three consecutive observations in the SAME uninterrupted run. Never use
// smoothed, held or resting rig positions as evidence.
const highArm = 110, bentKnee = 70, minSweep = 45;
function excursion(threshold) {
  let run, peak, covered = false;
  return {
    push(value,t,canPeak = true) {
      if (!Number.isFinite(value)) { run = null; return; }
      if (!run || t-run.last > maxTrackingGap) run = {start:t, low:Infinity, recent:[]};
      run.last = t;
      const q = run.recent;
      q.push({value,t,canPeak});
      if (q.length > 3) q.shift();
      if (q.length < 3) return;
      const [lo,mid,hi] = [...q].sort((a,b) => a.value-b.value);
      run.low = Math.min(run.low,hi.value);
      if (q.every(p => p.canPeak) && lo.value >= threshold && lo.value > (run.high?.floor ?? -1)) {
        run.high = {floor:lo.value, angle:Math.round(mid.value), t:mid.t};
      }
      if (t-run.start < 1000) return;
      covered = true;
      if (run.high && run.high.floor-run.low >= minSweep && run.high.floor > (peak?.floor ?? -1)) peak = run.high;
    },
    get peak() { return peak; },
    get covered() { return covered; },
  };
}

function areaReview() {
  const sides = Object.keys(SIDES).map(side => ({
    side, lift:excursion(highArm), imageLift:excursion(highArm), bend:excursion(bentKnee),
  }));
  return {
    push(angles,plane,lm,world,t) {
      const clear = i => plane?.[i] && (lm[i].visibility ?? 1) >= .65
        && world?.[i] && (world[i].visibility ?? 1) >= .65
        && [world[i].x,world[i].y,world[i].z].every(Number.isFinite);
      for (const {side,lift,imageLift,bend} of sides) {
        const {sh,el,hip,knee,ank} = SIDES[side];
        const arm = clear(sh) && clear(el);
        const dx = arm ? plane[el].x-plane[sh].x : 0;
        const dy = arm ? plane[el].y-plane[sh].y : 0;
        const raised = dy < -.02;
        lift.push(arm && clear(hip) ? angles["shoulder_elev_"+side] : undefined,t,raised);
        // For an upper-body crop, report only what is visible on camera.
        // Require a clear, roughly level shoulder line and a visible upper arm.
        const across = clear(11) && clear(12) && Math.abs(plane[11].x-plane[12].x);
        const front = across > .06 && Math.abs(plane[11].y-plane[12].y) < across*.5;
        const projected = arm && front && Math.hypot(dx,dy) > across*.3;
        imageLift.push(projected ? Math.atan2(Math.abs(dx),dy)*180/Math.PI : undefined,t,raised && !clear(hip));
        bend.push([hip,knee,ank].every(clear) ? angles["knee_flex_"+side] : undefined,t);
      }
    },
    result() {
      const areas = [], limited = [];
      for (const {side,lift,imageLift,bend} of sides) {
        for (const [part,tracks] of [["shoulder",[lift,imageLift]],["knee",[bend]]]) {
          const id = part+"_"+side, label = PAIN_REGIONS[id].label;
          const match = tracks.find(track => track.peak);
          if (match) {
            const {angle,t} = match.peak;
            areas.push({id,label,part,side,angle,t,projected:match === imageLift});
          } else if (!tracks.some(track => track.covered)) limited.push(label);
        }
      }
      return {areas,limited};
    },
  };
}

export function createMovementCheck(preview = false) {
  const angles = measurements(), positions = measurements(), projected = measurements();
  const clip = preview ? createMotionClip() : null;
  const review = areaReview();
  let lastTime = -Infinity, start;
  function push(frame) {
    const { t, lm, world, aspect = 1 } = frame;
    if (!Number.isFinite(t) || t <= lastTime) return {};
    const dt = t - lastTime;
    lastTime = t;
    start ??= t;
    const raw = movementAngles(lm, world);
    const current = angles.update(raw, dt);
    // Track translation independently of joint bends, including partial views.
    const xy = {};
    const plane = lm?.map((p,i) => {
      if (!p || !(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && (p.visibility ?? 1) >= .5)) return null;
      if (parts[i] || (i > 1 && parts[i-1])) {
        xy[i+"x"] = p.x * aspect * 100;
        xy[i+"y"] = p.y * 100;
      }
      return { x:p.x * aspect, y:p.y, z:0 };
    });
    positions.update(xy, dt);
    if (!preview || t-start < captureMs) review.push(raw,plane,lm,world,t-start);
    if (clip) {
      projected.update(movementAngles(lm, plane), dt);
      clip.push(frame);
    }
    return current;
  }
  function result(demo = false) {
    return { mode:"general", demo, ranges:angles.ranges, positions:positions.ranges,
      projected:projected.ranges, review:review.result(), clip:clip?.finish() };
  }
  return { push, ranges:angles.ranges, positions:positions.ranges, result };
}

export function positionHighlight(ranges) {
  let key, span = 0;
  for (const [id, {min,max}] of Object.entries(ranges)) {
    if (max-min > span) { key = id; span = max-min; }
  }
  if (!key) return "";
  const i = parseInt(key,10);
  const name = !i ? parts[i] : i % 2 ? "left " + parts[i] : "right " + parts[i-1];
  const axis = key.endsWith("x") ? "side to side" : "up and down";
  return `Your ${name} covered the widest span on camera, ${span}% of the frame height ${axis}. Camera motion and tracking noise can affect this estimate.`;
}

const patterns = {
  shoulder: {
    title:"High arm lift",
    cue:"If this was an overhead stroke, pay attention to any shoulder ache during or after repeated shots.",
    evidence:`In a <a href="https://www.mdpi.com/2076-3417/12/2/880" target="_blank" rel="noreferrer">lab study of badminton jump smashes</a>, faster racket speeds were associated with greater turning force at the racket-side shoulder. In a separate <a href="https://pubmed.ncbi.nlm.nih.gov/16643194/" target="_blank" rel="noreferrer">survey of elite players</a>, shoulder pain was common on the dominant side. Neither study predicts pain from an arm angle.`,
  },
  knee: {
    title:"Knee bend",
    cue:"If you were squatting, notice any discomfort around the kneecap as you bend and straighten.",
    evidence:`In a <a href="https://pubmed.ncbi.nlm.nih.gov/11949662/" target="_blank" rel="noreferrer">lab study of squats</a>, force between the kneecap and thigh bone increased as participants bent deeper. The camera cannot tell how much weight this leg took.`,
  },
};

export function areaSummary({areas,limited}) {
  const rows = [];
  for (const [part,pattern] of Object.entries(patterns)) {
    const hits = areas.filter(a => a.part === part);
    if (!hits.length) continue;
    const readings = hits.map(a => {
      const time = (a.t/1000).toFixed(2);
      const reading = a.projected ? "Elbow above shoulder height in the camera view. Torso angle unavailable."
        : part === "shoulder" ? `Upper arm reached about ${a.angle}° from the torso.`
        : `Knee bent to about ${a.angle}° from straight.`;
      return `<li><strong>${a.label}</strong> · ${time} s · ${reading}
        <button hidden class="linkbtn" data-area="${a.id}" aria-label="Replay ${a.label.toLowerCase()} at ${time} seconds">Show moment</button></li>`;
    });
    rows.push(`<article><h3>${pattern.title}</h3><ul>${readings.join("")}</ul><p>${pattern.cue}</p>
      <details><summary>Why this joint?</summary><p>${pattern.evidence}</p></details></article>`);
  }
  if (!areas.length) rows.push("<p>No clear high arm lift or large knee bend to highlight. Other movements can still cause discomfort.</p>");
  if (limited.length) rows.push(`<p class="meta">Too little continuous tracking for ${limited.join(", ").toLowerCase()}. Keep those joints and their neighbours in view.</p>`);
  rows.push(`<details><summary>How the app chooses an area</summary>
    <p>Each side needs one second of continuous tracking and a change of at least ${minSweep}°. Three consecutive samples must support each end of the movement. For the shoulder, the upper arm reaches ${highArm}° or more and the elbow appears above the shoulder. With the hip out of view, the app uses an approximate angle from vertical on screen. For the knee, the bend reaches ${bentKnee}° or more.</p>
    <p>These settings select movements to review. They have no established link to when pain starts. The app cannot identify a racket strike or tell which joint took the most force.</p></details>`);
  return rows.join("");
}

// Feed one synthetic arm lift through the same analysis and replay as the camera.
export function demoMovement(preview = false) {
  const check = createMovementCheck(preview);
  for (let t = 0; t <= 3100; t += 50) {
    const lift = (1 - Math.cos((t - 100) * Math.PI / 1500)) / 2;
    const world = Array(33), hands = [];
    for (const side of [0, 1]) {
      const s = side ? -1 : 1;
      const put = (i, x, y, z) => world[i + side] = { x: s * x, y, z };
      put(7, .073, -.71, 0);
      put(23, .103, 0, 0);
      put(25, .105, .46, -.018);
      put(27, .112, .83, 0);
      put(31, .15, .89, -.16);
      let x = .17, y = -.512;
      put(11, x, y, 0);
      const arm = .17 + (side ? .08 : 2.32) * lift;
      const forearm = arm + (side ? 0 : .48) * lift;
      for (const [i, length, angle, z] of [[13,.28,arm,0], [15,.235,forearm,-.045], [19,.12,forearm,-.07]]) {
        x += length * Math.sin(angle);
        y += length * Math.cos(angle);
        put(i, x, y, z);
      }
      // Turn the lifting palm away from the camera and back again.
      const roll = side ? 0 : Math.PI*lift, wrist = world[15+side];
      const knuckle = (along,across,curl=0) => {
        const radial = across*Math.cos(roll)+curl*Math.sin(roll);
        return {
          x:.5+.4*(wrist.x+s*(along*Math.sin(forearm)+radial*Math.cos(forearm))),
          y:.53+.4*(wrist.y+along*Math.cos(forearm)-radial*Math.sin(forearm)),
          z:.4*(across*Math.sin(roll)-curl*Math.cos(roll)),
        };
      };
      const hand = [knuckle(0,0),knuckle(.02,.03),knuckle(.05,.05),knuckle(.078,.064),knuckle(.10,.073)];
      for (let digit=0;digit<4;digit++) {
        let along = .095, curl = 0;
        const across = .03-digit*.02;
        hand.push(knuckle(along,across));
        for (const [j,len] of [.039,.024,.017].entries()) {
          const bend = side ? 0 : lift*(j+1)*.96;
          along += Math.cos(bend)*len;
          curl += Math.sin(bend)*len;
          hand.push(knuckle(along,across,curl));
        }
      }
      hands.push(hand);
    }
    const lm = world.map(({ x, y }) => ({ x: .5 + .4 * x, y: .53 + .4 * y }));
    check.push({ t, lm, world, readHands:() => hands });
  }
  return check.result(true);
}

export function movementTable(values, summary = false) {
  function cell(key) {
    const value = values[key];
    if (value == null) return summary ? '<span class="muted">Too little data</span>' : "—";
    if (!summary) return `${value}°`;
    const { min, max, ms } = value;
    return `<strong>${min}° to ${max}°</strong>
      <span class="angle-bar" aria-hidden="true"><i style="left:${min / 1.8}%;right:${100 - max / 1.8}%"></i></span>
      <small>${max - min}° change<br>${(ms / 1000).toFixed(1)} s tracked</small>`;
  }
  const rows = Object.entries(joints).map(([key, label]) =>
    `<tr><th scope="row">${label}</th><td>${cell(key + "_L")}</td><td>${cell(key + "_R")}</td></tr>`);
  return `<table class="angle-table">
    <thead><tr><th>Angle</th><th>Your left</th><th>Your right</th></tr></thead>
    <tbody>${rows.join("")}<tr><th scope="row">Torso lean</th><td colspan="2">${cell("torso_lean")}</td></tr></tbody>
  </table>`;
}

export function movementHighlight(ranges) {
  if (!Object.keys(ranges).length) return "Some body points were visible, but there was too little data for a 3D angle.";
  const changes = Object.entries(ranges).map(([key, { min, max }]) => {
    const side = key.endsWith("_L") ? "left" : "right";
    const name = key === "torso_lean" ? "torso lean" : `${side} ${joints[key.slice(0, -2)].toLowerCase()}`;
    return { name, change: max - min };
  });
  const largest = Math.max(...changes.map(row => row.change));
  if (!largest) return "Tracked angles stayed steady to the nearest degree.";
  const names = changes.filter(row => row.change === largest).map(row => row.name);
  return `The largest observed range was ${largest}° for ${names.join(", ")}.`;
}
