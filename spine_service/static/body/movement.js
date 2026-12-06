import { movementAngles, SIDES } from "./angles.js";
import { captureMs, createMotionClip, maxTrackingGap } from "./motion-clip.js";
import { PAIN_REGIONS } from "./contract.js";
import { compareSwings, swingSample, swingSummary } from "./motion-badminton.js";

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

// Descriptive patterns from uninterrupted raw observations only.
const highArm = 110, bentElbow = 70, bentKnee = 70, minSweep = 45;
// At 60 fps five readings span just 67 ms. Accept a short rise, fall or
// reversal with two corroborating high samples and three intermediate steps.
function briefSwing(q,threshold) {
  if (q.length<5 || q[4].t-q[0].t<50) return;
  const [a,b,c,d,e] = q[0].value>q[4].value ? [...q].reverse() : q;
  const step = (from,to) => to.value-from.value>=4 && to.value-from.value<=55;
  if (!step(a,b) || !step(b,c)) return;
  for (const [p,r,valid] of [[d,e,step(c,d)],[c,d,step(e,d)]]) {
    if (!valid || !p.canPeak || !r.canPeak || Math.abs(p.value-r.value)>45) continue;
    const floor = Math.min(p.value,r.value);
    if (floor<threshold || floor-a.value<minSweep) continue;
    const top = p.value>r.value ? p : r;
    return {floor,angle:Math.round(top.value),t:top.t,brief:true};
  }
}
function excursion(threshold,arm=false) {
  let run, peak, covered = false;
  return {
    push(value,t,canPeak = true) {
      if (!Number.isFinite(value)) { run = null; return; }
      if (!run || t-run.last > maxTrackingGap) {
        run = {start:t, low:Infinity, recent:[], peaks:0, valley:Infinity};
      }
      run.last = t;
      run.recent.push({value,t,canPeak});
      if (run.recent.length > 5) run.recent.shift();
      const fast = arm && briefSwing(run.recent,threshold);
      if (fast && fast.floor>(run.brief?.floor ?? -1)) run.brief = fast;
      const q = run.recent.slice(-3);
      if (q.length < 3) return;
      const [lo,mid,hi] = [...q].sort((a,b) => a.value-b.value);
      run.low = Math.min(run.low,hi.value);
      const raised = q.every(p=>p.canPeak) && lo.value>=threshold;
      if (raised && lo.value > (run.high?.floor ?? -1)) {
        run.high = {floor:lo.value, angle:Math.round(mid.value), t:mid.t};
      }
      // Separate peaks only after three clear lower readings. A held
      // pose, threshold jitter or a tracking gap can't add repetitions.
      if (raised || fast) {
        const top = raised ? lo.value : fast.floor;
        if (!run.peaks || top-run.valley>=minSweep) {
          run.peaks++;
          run.valley = Infinity;
          run.top = top;
        } else run.top = Math.max(run.top,top);
      }
      if (hi.value<threshold && run.top-hi.value>=minSweep) run.valley = Math.min(run.valley,hi.value);
      const long = t-run.start>=1000;
      if (long) covered = true;
      const candidate = long && run.high?.floor-run.low>=minSweep ? run.high : run.brief;
      // Report one continuously observed stretch. Never add counts across
      // dropouts or combine projected and 3D readings of the same motion.
      if (candidate && (!peak || run.peaks>peak.peaks ||
          (run.peaks===peak.peaks && candidate.floor>peak.floor))) {
        peak = {...candidate,peaks:run.peaks};
      }
    },
    get peak() { return peak; },
    get covered() { return covered; },
  };
}

// Experimental replay cues. Check joint angles relative to adjacent limbs
// so translating the whole body or camera doesn't count as a fast swing.
const minSpeed = 300, minChange = 35, speedWindowMs = 180;
function speedTrack(side, part, metric, ids) {
  const id = part+"_"+side, key = metric+"_"+side;
  const recent = [], events = [];
  let event;
  return {
    events,
    push(t,clear,angles,imageAngles,plane) {
      const angle = angles[key], image = imageAngles[key];
      const visible = ids.every(clear) && [ids[0],ids[2]].every(i =>
        Math.hypot(plane[i].x-plane[ids[1]].x,plane[i].y-plane[ids[1]].y) >= .03);
      if (!visible || !Number.isFinite(angle) || !Number.isFinite(image)) {
        recent.length = 0;
        event = null;
        return;
      }
      if (recent.length && t-recent.at(-1).t > 95) {
        recent.length = 0;
        event = null;
      }
      while (recent.length && t-recent[0].t > speedWindowMs) recent.shift();
      const end = {t,angle,image};
      recent.push(end);
      for (let i=0; i<recent.length-2; i++) {
        const first = recent[i], ms = t-first.t;
        if (ms < 50) break;
        const change = angle-first.angle;
        const speed = Math.round(Math.abs(change)*1000/ms);
        if (Math.abs(change) < minChange || speed < minSpeed) continue;
        const middle = recent[Math.floor((i+recent.length-1)/2)];
        // Both halves must show progress in the same direction in the
        // camera image and 3D estimate. One bad frame is insufficient.
        const supported = (a,b) => {
          const delta = (b.angle-a.angle)*Math.sign(change);
          return delta >= Math.max(10, .75*minSpeed*(b.t-a.t)/1000)
            && (b.image-a.image)*Math.sign(change) >= .5*delta;
        };
        if (!supported(first,middle) || !supported(middle,end)) continue;
        if (!event || first.t > event.end) {
          event = {id,part,side,label:PAIN_REGIONS[id].label,fast:true,start:first.t,speed:0};
          events.push(event);
        }
        event.end = t;
        if (speed > event.speed) {
          event.speed = speed;
          event.t = middle.t;
        }
      }
    },
  };
}

function areaReview() {
  const tracks = Object.entries(SIDES).flatMap(([side,{sh,el,wr,hip,knee,ank}]) => [
    speedTrack(side,"shoulder","shoulder_elev",[hip,sh,el]),
    speedTrack(side,"elbow","elbow_flex",[sh,el,wr]),
    speedTrack(side,"hip","hip_flex",[sh,hip,knee]),
    speedTrack(side,"knee","knee_flex",[hip,knee,ank]),
  ]);
  const sides = Object.keys(SIDES).map(side => ({
    side, samples:[], lift:excursion(highArm,true), imageLift:excursion(highArm,true), elbow:excursion(bentElbow,true), bend:excursion(bentKnee),
  }));
  return {
    push(angles,plane,lm,world,t,imageAngles) {
      const clear = i => plane?.[i] && (lm[i].visibility ?? 1) >= .65
        && world?.[i] && (world[i].visibility ?? 1) >= .65
        && [world[i].x,world[i].y,world[i].z].every(Number.isFinite);
      if (imageAngles) for (const track of tracks) track.push(t,clear,angles,imageAngles,plane);
      for (const {side,samples,lift,imageLift,elbow,bend} of sides) {
        if (imageAngles) samples.push(swingSample(side,t,clear,plane,angles,imageAngles));
        const {sh,el,wr,hip,knee,ank} = SIDES[side];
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
        const forearm = arm && clear(wr);
        elbow.push(forearm ? angles["elbow_flex_"+side] : undefined,t,
          forearm && raised && plane[wr].y<plane[sh].y-.02);
        bend.push([hip,knee,ank].every(clear) ? angles["knee_flex_"+side] : undefined,t);
      }
    },
    result() {
      // A high arm is expected in a smash. Never combine a technique
      // comparison with the generic high-arm or bent-elbow flags.
      const comparison = compareSwings(sides);
      const fast = tracks.flatMap(track=>track.events).sort((a,b)=>a.t-b.t);
      if (comparison) return {...comparison,fast};
      const observations = [], limited = [];
      for (const {side,lift,imageLift,elbow,bend} of sides) {
        for (const [part,tracks] of [["shoulder",[lift,imageLift]],["elbow",[elbow]],["knee",[bend]]]) {
          const id = part+"_"+side, label = PAIN_REGIONS[id].label;
          const match = tracks.find(track => track.peak);
          if (match) {
            const {angle,t,brief=false,peaks} = match.peak;
            const title = brief && part==="shoulder" ? "Brief arm lift" : patterns[part];
            observations.push({id,label,part,side,angle,t,brief,peaks,title,projected:match === imageLift});
          } else if (!tracks.some(track => track.covered)) limited.push(label);
        }
      }
      return {areas:[],observations,limited,fast};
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
    const imageAngles = clip && movementAngles(lm, plane);
    if (!preview || t-start < captureMs) review.push(raw,plane,lm,world,t-start,imageAngles);
    if (clip) {
      projected.update(imageAngles, dt);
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

const patterns = {shoulder:"High arm lift",elbow:"Raised-arm elbow bend",knee:"Knee bend"};

export function areaSummary({observations,limited,swings,fast=[]}) {
  const speedNotes = fast.length ? `<article><h3>Fast movement</h3><ul>${fast.map(a =>
    `<li><b>${a.label}</b> · ${(a.t/1000).toFixed(2)} s · about ${a.speed}°/s
      <button hidden class="linkbtn" data-fast="${a.id}" data-time="${a.t}"
        aria-label="Replay fast movement of ${a.label.toLowerCase()} at ${(a.t/1000).toFixed(2)} seconds">Show moment</button></li>`
  ).join("")}</ul><p>Red marks a rapid angle change. Speed alone cannot tell where you hurt or predict injury.</p></article>`
    : "<p>No clear fast movement detected. Keep the moving joints in view.</p>";
  if (swings) return speedNotes + `<section>${swingSummary(swings)}</section>`;
  const rows = [];
  for (const [part,title] of Object.entries(patterns)) {
    const hits = observations.filter(a => a.part === part);
    if (!hits.length) continue;
    const readings = hits.map(a => {
      const time = (a.t/1000).toFixed(2);
      const reading = a.projected ? "Elbow above shoulder height in the camera view. Torso angle unavailable."
        : part === "shoulder" ? `Upper arm reached about ${a.angle}° from the torso.`
        : part === "elbow" ? `Elbow bent about ${a.angle}° with the elbow and wrist above the shoulder.`
        : `Knee bent to about ${a.angle}° from straight.`;
      const count = a.peaks>1 ? `${a.peaks} distinct peaks in view.` : a.peaks===1 ? "One clear peak in view." : "";
      return `<li><b>${a.label}</b> · ${time} s · ${a.brief ? "Brief swing. " : ""}${reading} ${count}
        <button hidden class="linkbtn" data-area="${a.id}" aria-label="Replay ${a.label.toLowerCase()} at ${time} seconds">Show moment</button></li>`;
    });
    rows.push(`<h3>${title}</h3><ul>${readings.join("")}</ul>`);
  }
  if (limited.length) rows.push(`<p class="meta">Too little continuous tracking for ${limited.join(", ").toLowerCase()}. Keep those joints and their neighbours in view.</p>`);
  return speedNotes + "<p>No overhead stroke to compare. Arm height or repetition alone won’t trigger a highlight.</p>"
    + (rows.length ? `<section><details><summary>Movement readings</summary>${rows.join("")}</details></section>` : "");
}

// Synthetic demos go through the same comparison. Neither supplies a flag.
export function demoMovement(preview = false, smash = preview && new URLSearchParams(globalThis.location?.search).get("example")==="smash") {
  const check = createMovementCheck(preview);
  for (let t = 0; t <= 3100; t += smash ? 20 : 50) {
    const lift = (1 - Math.cos((t - 100) * Math.PI / 1500)) / 2;
    const world = Array(33), hands = [];
    world[0] = {x:0,y:-.71,z:-.10};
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
      let arm = .17 + (side ? .08 : 2.32) * lift;
      let forearm = arm + (side ? 0 : .48) * lift;
      if (smash && !side) {
        const ease = (a,b) => .5-.5*Math.cos(Math.PI*Math.max(0,Math.min(1,(t-a)/(b-a))));
        const prep = ease(660,1300), reach = ease(1300,1500), drop = ease(1500,1900);
        arm = .17+1.23*prep+1.62*reach+(2*Math.PI-2.85)*drop;
        forearm = arm+1.86*prep-1.58*reach-.28*drop;
      }
      let depth = 0;
      for (const [i, length, angle, z] of [[13,.28,arm,0], [15,.235,forearm,-.045], [19,.12,forearm,-.07]]) {
        // Let the hitting arm follow through in front of the chest.
        const dx = length * Math.sin(angle);
        x += dx<0 ? .6*dx : dx;
        if (dx<0) depth += .8*dx;
        y += length * Math.cos(angle);
        put(i, x, y, depth+z);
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
