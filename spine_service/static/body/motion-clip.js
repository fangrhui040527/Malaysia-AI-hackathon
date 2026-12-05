// MediaPipe's 3D skeleton is hip-centred. Fit one scale and translation to
// the image so steps and jumps survive while preserving the measured angles.
const landmarks = [0,7,8,11,12,13,14,15,16,19,20,23,24,25,26,27,28,29,30,31,32];
export const captureMs = 4000;

export function skeletonPoints({ lm, world, aspect = 1, readHands }) {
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
  if (readHands) {
    // A hand detection can corroborate a low-confidence pose wrist. Use
    // the elbow's depth if necessary, never an unconfirmed wrist alone.
    const wrists = [15,16].map(i => {
      if (points[i]) return [...image[i],points[i][2]];
      const p = lm?.[i], elbow = points[i-2];
      if (elbow && p?.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) return [p.x*aspect,-p.y,elbow[2]];
    });
    if (wrists.some(Boolean)) attachHands({points,image},readHands() ?? [],aspect,wrists);
  }
  return {points,image};
}

// Keep the original body IDs for the wrist and shared knuckles.
const shared = {0:15,2:21,5:19,17:17};
export const handId = (s,i) => shared[i] ? shared[i]+s : 33+s*21+i;
export const handEdges = [0,1].flatMap(s => {
  const pairs = [[0,1],[0,5],[5,9],[9,13],[13,17],[0,17]];
  for (const base of [1,5,9,13,17]) {
    for (let i=base;i<base+3;i++) pairs.push([i,i+1]);
  }
  return pairs.map(pair => pair.map(i => handId(s,i)));
});

// Match in the original camera coordinates. A selfie handedness label can
// reverse the two arms. Reject ambiguous matches (e.g. crossed wrists).
export function attachHands({points,image},hands,aspect,wrists=[image[15],image[16]]) {
  const matches = [[],[]];
  for (const lm of hands) {
    const joints = Array.from({length:21},(_,i) => {
      const p = lm[i];
      return p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && Number.isFinite(p.z)
        ? [p.x*aspect,-p.y,-p.z*aspect] : null;
    });
    const w = joints[0], index = joints[5], pinky = joints[17];
    if (!w || !index || !pinky) continue;
    const distance = p => p ? Math.hypot(w[0]-p[0],w[1]-p[1]) : Infinity;
    const size = Math.max(distance(index),distance(pinky));
    if (size < .012) continue;
    const left = distance(wrists[0]), right = distance(wrists[1]);
    if (Math.min(left,right) > Math.min(.09,size) || Math.abs(left-right) < size*.35) continue;
    matches[left < right ? 0 : 1].push(joints);
  }
  matches.forEach((candidates,s) => {
    if (candidates.length !== 1) return;
    const joints = candidates[0], z = points[15+s]?.[2] ?? wrists[s][2];
    for (const [i,p] of joints.entries()) {
      if (!p) continue;
      const id = handId(s,i);
      image[id] = p.slice(0,2);
      // Hand depth is wrist-relative. Never subtract body and hand model z.
      points[id] = [...image[id],z+p[2]-joints[0][2]];
    }
  });
}

// The radial axis points toward the thumb. Its cross product with the
// finger axis changes sign between hands, before the display is mirrored.
export function handAxes(frame,s) {
  const a = viewDirection(frame,15+s,19+s), b = viewDirection(frame,15+s,17+s);
  if (!a || !b) return null;
  const forward = a.map((v,i) => (v+b[i])/2), radial = a.map((v,i) => v-b[i]);
  const [x,y,z] = forward, [u,v,w] = radial;
  const cross = [y*w-z*v,z*u-x*w,x*v-y*u];
  const area = Math.hypot(...cross);
  if (Math.hypot(...radial) < .008 || area < .0001
      || area < .35*Math.hypot(...forward)*Math.hypot(...radial)) return null;
  return {forward,radial,facing:(s ? -1 : 1)*cross[2]/area};
}

export function handSide(facing) {
  if (!Number.isFinite(facing)) return "Unclear";
  return facing > .35 ? "Palm" : facing < -.35 ? "Back" : "Edge-on";
}

export function handCoverage({frames,handsUnavailable}) {
  if (handsUnavailable) return "Hand tracker unavailable. Body replay is still available. Reload to retry.";
  const counts = [0,1].map(s => frames.filter(f => handAxes(f,s)).length);
  const summary = `Hand orientation across ${frames.length} replay frames · Left ${counts[0]} · Right ${counts[1]}`;
  if (Math.min(...counts) >= frames.length*.75) return summary;
  const s = counts[0] < counts[1] ? 0 : 1;
  const wrists = frames.filter(f => f.image[15+s]).length;
  return summary + (wrists < frames.length*.75
    ? ". Keep your wrists and elbows in frame throughout the swing."
    : ". Keep your knuckles visible and well lit. Hands that overlap or look small are harder to track.");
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
      const sample = frame.sample ?? skeletonPoints(frame);
      if (Object.keys(sample.points).length) frames.push({t,...sample});
    },
    finish: () => frames.length ? {frames} : null,
  };
}

// Start with a well-observed early pose. Select the two most distinct
// subsequent states by their distance from the closest already-selected pose.
export function keyPoses(clip) {
  const frames = clip?.frames ?? [];
  const count = f => landmarks.filter(i => f.points[i]).length;
  const max = Math.max(...frames.map(count));
  const candidates = frames.filter(f => count(f) >= .6*max);
  if (candidates.length < 3) return [];
  function distance(a,b) {
    const time = Math.abs(a.t-b.t);
    if (time < 250) return -1;
    let d = 0;
    for (const id of Object.keys(a.image)) {
      if (!a.points[id] || !b.points[id]) continue;
      const [x,y] = a.image[id], [u,v] = b.image[id];
      // Depth is less reliable. Give it half the weight of projected travel.
      d += (id >= 33 ? .06 : 1)*Math.min(.4, Math.hypot(x-u,y-v,(a.points[id][2]-b.points[id][2])*.5));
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

const edges = [[11,12],[23,24],[0,7],[0,8],[7,8],...handEdges];
for (const s of [0,1]) {
  for (const [a,b] of [[11,23],[11,13],[13,15],[23,25],[25,27],[27,29],[27,31],[29,31]]) {
    edges.push([a+s,b+s]);
  }
}

// A common scale keeps the camera points comparable across the three stills.
export function drawPoints(ctx, poses, i, width, height, next=i, blend=0) {
  const all = poses.flatMap(f => Object.values(f.image));
  const [x,y] = [0,1].map(axis => {
    const values = all.map(p => p[axis]);
    const min = Math.min(...values), max = Math.max(...values);
    return {center:(min+max)/2, span:Math.max(.12,max-min)};
  });
  const scale = Math.min((width-46)/x.span, (height-54)/y.span);
  const points = poses[i].image;
  const xy = id => {
    const p = points[id], q = poses[next].image[id] ?? p;
    return [width/2+(x.center-p[0]-(q[0]-p[0])*blend)*scale, height/2+(y.center-p[1]-(q[1]-p[1])*blend)*scale];
  };
  ctx.fillStyle = "#0b1425";
  ctx.fillRect(0,0,width,height);
  ctx.lineCap = "round";
  const hand = i => i>=33 || (i>=17 && i<=22);
  for (const [a,b] of edges) {
    if (!points[a] || !points[b]) continue;
    ctx.lineWidth = hand(b) ? 1.5 : 4;
    ctx.strokeStyle = hand(b) ? "#79e6d3" : "#83b1c9";
    ctx.beginPath();
    ctx.moveTo(...xy(a));
    ctx.lineTo(...xy(b));
    ctx.stroke();
  }
  ctx.fillStyle = "#d8f3ff";
  for (const id of Object.keys(points)) {
    ctx.beginPath();
    ctx.arc(...xy(id),hand(id) ? 1.25 : 3.5,0,2*Math.PI);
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

// Orthographic projection. Keep the observed XY span whenever the bone can
// reach it. Depth determines which way it tilts, but a large depth error
// shouldn't make a clearly outstretched limb look short.
export function fitDepth(x,y,z,length) {
  const room = Math.sqrt(Math.max(0,length*length-x*x-y*y));
  return Math.sign(z)*Math.min(room,Math.abs(z)*1.25);
}

export const maxTrackingGap = 150; // milliseconds

export function neighbour(frames,i,t) {
  const delta = t-frames[i].t, j = i+Math.sign(delta);
  const gap = Math.abs(frames[j]?.t-frames[i].t);
  return gap && gap <= maxTrackingGap ? [j,Math.min(1,Math.abs(delta)/gap)] : [i,0];
}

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

export function reviewPoses({clip,demo,review,partial}) {
  const $ = id => document.getElementById(id);
  const poses = keyPoses(clip), frames = clip?.frames ?? [];
  const status = $("motionStatus"), cards = $("motionCards"), view = $("motionView");
  const preview = $("motionPreview"), play = $("motionPlay"), scrub = $("motionFrame"), download = $("motionDownload");
  preview.hidden = true;
  cards.replaceChildren();
  $("keyFrames").hidden = !poses.length;
  $("motionControls").hidden = !frames.length;
  if (!frames.length) {
    status.textContent = "No visible joints for a replay. Keep the moving body parts in view and try again.";
    return;
  }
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
    drawPoints(canvas.getContext("2d"),poses,i,360,400);
    button.append(`Pose ${i+1} · ${(pose.t/1000).toFixed(1)} s`,canvas);
    cards.append(button);
    button.onclick = () => {
      pause();
      seek(pose.t);
      preview.scrollIntoView({block:"center"});
    };
    return {button,pose};
  });
  function seek(t) {
    scrub.value = t;
    const frame = frameAt(frames,t);
    player?.draw($("motionCanvas"),frame,view.value,t);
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
  status.textContent = "Loading the skeleton for this check…";
  import("./motion-gif.js").then(async ({mountReplay,saveGif}) => {
    signal.throwIfAborted();
    player = await mountReplay(frames,demo,signal,review.areas,partial);
    seek(start);
    preview.hidden = false;
    $("handCoverage").textContent = handCoverage(clip);
    status.textContent = "";
    for (const {button} of thumbnails) button.disabled = false;
    for (const area of review.areas) {
      const button = $("areaNotes").querySelector(`[data-area="${area.id}"]`);
      if (!visibleAreas([area],frameAt(frames,area.t),"full").length) continue;
      button.hidden = false;
      button.addEventListener("click",() => {
        pause();
        view.value = area.part === "shoulder" ? "upper" : "full";
        seek(area.t);
        preview.scrollIntoView({block:"center"});
      },{signal});
    }
    play.disabled = scrub.disabled = end === start;
    view.onchange = () => seek(+scrub.value);
    scrub.oninput = () => { pause(); seek(+scrub.value); };
    play.onclick = () => raf ? pause() : resume();
    download.disabled = false;
    download.onclick = async () => {
      download.disabled = true;
      status.textContent = "Preparing your three-second GIF…";
      try {
        await saveGif(player,frames,view.value,signal);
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
    play.onclick = download.onclick = scrub.oninput = view.onchange = null;
    preview.hidden = true;
    const canvas = $("motionCanvas");
    canvas.getContext("2d").clearRect(0,0,canvas.width,canvas.height);
    cards.replaceChildren();
  };
}
