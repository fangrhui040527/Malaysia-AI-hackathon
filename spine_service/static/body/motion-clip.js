// MediaPipe's 3D skeleton is hip-centred. Fit one scale and translation to
// the image so steps and jumps survive while preserving the measured angles.
const landmarks = [0,7,8,11,12,13,14,15,16,19,20,23,24,25,26,27,28,29,30,31,32];
export const captureMs = 4000;
export const groups = {
  head:[0,7,8], torso:[11,12,23,24], arm_L:[11,13,15,19], arm_R:[12,14,16,20],
  leg_L:[23,25,27,29,31], leg_R:[24,26,28,30,32],
};

// Initial highlight is a viewing aid, based only on motion within this replay.
export function initialFocus(clip) {
  let span = .02, focus = "";
  for (const [name, ids] of Object.entries(groups)) {
    for (const id of ids) {
      const samples = clip.frames.map(f => f.image[id]).filter(Boolean);
      if (samples.length < 4) continue;
      for (const axis of [0,1]) {
        const values = samples.map(p => p[axis]).sort((a,b) => a-b);
        const trim = Math.floor(values.length*.1);
        const travel = values.at(-1-trim)-values[trim];
        if (travel > span) { span = travel; focus = name; }
      }
    }
  }
  return focus;
}

function skeletonPoints({ lm, world, aspect = 1 }) {
  const ids = landmarks.filter(i => {
    const p = lm?.[i], q = world?.[i];
    return p && q && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1
      && (p.visibility ?? 1) >= 0.5 && (q.visibility ?? 1) >= 0.5
      && [q.x, q.y, q.z].every(Number.isFinite);
  });
  const mean = (points, axis) => ids.reduce((sum, i) => sum + points[i][axis], 0) / ids.length;
  const x = mean(lm, "x"), y = mean(lm, "y");
  const wx = mean(world, "x"), wy = mean(world, "y");
  let projected = 0, observed = 0;
  for (const i of ids) {
    projected += (world[i].x - wx) ** 2 + (world[i].y - wy) ** 2;
    observed += ((lm[i].x - x) * aspect) ** 2 + (lm[i].y - y) ** 2;
  }
  const scale = projected > 1e-6 && observed > 1e-6 ? Math.sqrt(observed / projected) : 1;
  const points = {}, image = {};
  for (const i of ids) {
    const p = world[i];
    points[i] = [x * aspect + scale * (p.x - wx), -y - scale * (p.y - wy), -scale * p.z];
    image[i] = [lm[i].x * aspect, -lm[i].y];
  }
  return {points,image};
}

// Only take samples inside the four-second capture. Never interpolate across a
// tracking gap. Each selected pose is an actual observation with its timestamp.
export function createMotionClip() {
  let start;
  const frames = [];
  return {
    push(frame) {
      start ??= frame.t;
      const t = frame.t-start;
      if (t >= captureMs || t - (frames.at(-1)?.t ?? -Infinity) < 50) return;
      const sample = skeletonPoints(frame);
      if (Object.keys(sample.points).length) frames.push({t,...sample});
    },
    finish: () => frames.length ? {frames} : null,
  };
}

// Start with a well-observed early pose. Select the two most distinct
// subsequent states by their distance from the closest already-selected pose.
export function keyPoses(clip) {
  const frames = clip?.frames ?? [];
  const count = f => Object.keys(f.points).length;
  const max = Math.max(...frames.map(count));
  const candidates = frames.filter(f => count(f) >= .6*max);
  if (candidates.length < 3) return [];
  function distance(a,b) {
    const time = Math.abs(a.t-b.t);
    if (time < 250) return -1;
    let d = 0;
    for (const id of landmarks) {
      if (!a.points[id] || !b.points[id]) continue;
      const [x,y] = a.image[id], [u,v] = b.image[id];
      // Depth is less reliable. Give it half the weight of projected travel.
      d += Math.min(.4, Math.hypot(x-u,y-v,(a.points[id][2]-b.points[id][2])*.5));
    }
    return d + time / captureMs * .03;
  }
  const selected = [candidates[0]];
  while (selected.length < 3) {
    let best, score = -1;
    for (const f of candidates) {
      const value = Math.min(...selected.map(other => distance(f,other)));
      if (value > score) { best = f; score = value; }
    }
    if (!best) return [];
    selected.push(best);
  }
  return selected.sort((a,b) => a.t-b.t);
}

const edges = [[11,12],[23,24],[0,7],[0,8],[7,8]];
for (const s of [0,1]) {
  for (const [a,b] of [[11,23],[11,13],[13,15],[15,19],[23,25],[25,27],[27,29],[27,31],[29,31]]) {
    edges.push([a+s,b+s]);
  }
}

// A common scale keeps the camera points comparable across the three stills.
export function drawPoints(ctx, poses, i, width, height, focus) {
  const all = poses.flatMap(f => Object.values(f.image));
  const [x,y] = [0,1].map(axis => {
    const values = all.map(p => p[axis]);
    const min = Math.min(...values), max = Math.max(...values);
    return {center:(min+max)/2, span:Math.max(.12,max-min)};
  });
  const scale = Math.min((width-46)/x.span, (height-54)/y.span);
  const points = poses[i].image, highlighted = groups[focus] ?? [];
  const xy = id => [width/2+(x.center-points[id][0])*scale, height/2+(y.center-points[id][1])*scale];
  ctx.fillStyle = "#0b1425";
  ctx.fillRect(0,0,width,height);
  ctx.lineCap = "round";
  for (const [a,b] of edges) {
    if (!points[a] || !points[b]) continue;
    const hit = highlighted.includes(a) && highlighted.includes(b);
    ctx.strokeStyle = hit ? "#ffd275" : "#83b1c9";
    ctx.lineWidth = hit ? 7 : 4;
    ctx.beginPath();
    ctx.moveTo(...xy(a));
    ctx.lineTo(...xy(b));
    ctx.stroke();
  }
  for (const id of Object.keys(points)) {
    const hit = highlighted.includes(+id);
    ctx.fillStyle = hit ? "#ffd275" : "#d8f3ff";
    ctx.beginPath();
    ctx.arc(...xy(id),hit ? 6 : 4,0,2*Math.PI);
    ctx.fill();
  }
}

// Use the visible direction in the image plane. Only depth comes from the
// fitted world estimate. Both the diagram and the rig mirror this at display.
export function viewDirection({image,points}, a, b) {
  if (!points[a] || !points[b]) return null;
  const d = [image[b][0]-image[a][0], image[b][1]-image[a][1], points[b][2]-points[a][2]];
  return Math.hypot(...d) > .002 ? d : null;
}

export const maxTrackingGap = 150; // milliseconds

export function frameAt(frames,t) {
  let nearest = null, distance = maxTrackingGap;
  for (const frame of frames) {
    const d = Math.abs(frame.t-t);
    if (d <= distance) { nearest = frame; distance = d; }
  }
  return nearest;
}

// Playback is offline, so centre the filter on t to avoid trailing the motion.
// Taper the weights to zero so entering or leaving the window never causes a step.
// Return successive lerp/slerp fractions; the first sample replaces the last draw.
export function poseBlends(frames,i,t) {
  const radius = 170;
  let lo = i, hi = i, total = 0;
  while (lo && t-frames[lo-1].t < radius && frames[lo].t-frames[lo-1].t <= maxTrackingGap) lo--;
  while (hi+1 < frames.length && frames[hi+1].t-t < radius && frames[hi+1].t-frames[hi].t <= maxTrackingGap) hi++;
  const blends = [];
  for (let j=lo;j<=hi;j++) {
    const weight = 1 + Math.cos(Math.PI*(frames[j].t-t)/radius);
    if (!weight) continue;
    total += weight;
    blends.push([j,weight/total]);
  }
  return blends;
}

// Do not colour a resting joint when its supporting segments are missing.
export function visibleAreas(areas,frame,view) {
  if (!frame) return [];
  return areas.filter(({part,side}) => {
    const s = side === "L" ? 0 : 1;
    return part === "shoulder"
      ? viewDirection(frame,11,12) && viewDirection(frame,11+s,13+s)
      : view === "full" && viewDirection(frame,23+s,25+s) && viewDirection(frame,25+s,27+s);
  });
}

export function reviewPoses({clip,demo}) {
  const $ = id => document.getElementById(id);
  const poses = keyPoses(clip), frames = clip?.frames ?? [];
  const status = $("motionStatus"), cards = $("motionCards"), focus = $("motionFocus"), view = $("motionView");
  const preview = $("motionPreview"), play = $("motionPlay"), scrub = $("motionFrame"), download = $("motionDownload");
  preview.hidden = true;
  cards.replaceChildren();
  $("keyFrames").hidden = !poses.length;
  $("motionControls").hidden = !frames.length;
  if (!frames.length) {
    status.textContent = "No visible joints for a replay. Keep the moving body parts in view and try again.";
    return;
  }
  focus.value = initialFocus(clip);
  view.value = frames.some(f => [25,26,27,28].some(i => f.points[i])) ? "full" : "upper";
  const controller = new AbortController(), signal = controller.signal;
  const end = frames.at(-1).t, start = frames[0].t;
  scrub.min = start;
  scrub.max = end;
  scrub.value = start;
  let player, raf, lastFrame;
  const thumbnails = poses.map((pose,i) => {
    const button = document.createElement("button"), canvas = document.createElement("canvas");
    button.disabled = true;
    canvas.width = 360;
    canvas.height = 400;
    button.append(`Pose ${i+1} · ${(pose.t/1000).toFixed(1)} s`,canvas);
    cards.append(button);
    button.onclick = () => {
      pause();
      seek(pose.t);
      preview.scrollIntoView({block:"center"});
    };
    return {canvas,button,pose};
  });
  function seek(t) {
    scrub.value = t;
    const frame = frameAt(frames,t);
    player?.draw($("motionCanvas"),frame,focus.value,view.value,t);
    if (frame !== lastFrame) {
      lastFrame = frame;
      scrub.setAttribute("aria-valuetext", `${(t/1000).toFixed(2)} seconds`);
      for (const {button,pose} of thumbnails) button.setAttribute("aria-pressed",String(frame === pose));
    }
  }
  function pause() {
    cancelAnimationFrame(raf);
    raf = null;
    play.textContent = "Play";
  }
  function resume() {
    play.textContent = "Pause";
    const from = performance.now(), offset = +scrub.value - start;
    function step(now) {
      seek(start + (now-from+offset) % (end-start+1));
      raf = requestAnimationFrame(step);
    }
    raf = requestAnimationFrame(step);
  }
  focus.onchange = () => {
    thumbnails.forEach(({canvas},i) => drawPoints(canvas.getContext("2d"),poses,i,360,400,focus.value));
    if (focus.value.startsWith("leg")) view.value = "full";
    seek(+scrub.value);
  };
  focus.onchange();
  status.textContent = "Loading the skeleton for this check…";
  import("./motion-gif.js").then(async ({mountReplay,saveGif}) => {
    signal.throwIfAborted();
    player = await mountReplay(frames,demo,signal);
    seek(start);
    preview.hidden = false;
    status.textContent = "";
    for (const {button} of thumbnails) button.disabled = false;
    play.disabled = scrub.disabled = end === start;
    view.onchange = () => seek(+scrub.value);
    scrub.oninput = () => { pause(); seek(+scrub.value); };
    play.onclick = () => raf ? pause() : resume();
    download.disabled = false;
    download.onclick = async () => {
      download.disabled = true;
      status.textContent = "Preparing your three-second GIF…";
      try {
        await saveGif(player,frames,focus.value,view.value,signal);
        if (!signal.aborted) status.textContent = "";
      } catch (err) {
        if (!signal.aborted) status.textContent = "Couldn’t create the GIF. " + err.message;
      } finally {
        if (!signal.aborted) download.disabled = false;
      }
    };
    if (end > start && !matchMedia("(prefers-reduced-motion: reduce)").matches) resume();
    else pause();
  }).catch(err => {
    if (!signal.aborted) status.textContent = "Couldn’t load the 3D replay. " + err.message;
  });
  return () => {
    controller.abort();
    pause();
    player?.dispose();
    play.onclick = download.onclick = scrub.oninput = focus.onchange = view.onchange = null;
    preview.hidden = true;
    const canvas = $("motionCanvas");
    canvas.getContext("2d").clearRect(0,0,canvas.width,canvas.height);
    cards.replaceChildren();
  };
}
