// MediaPipe's 3D skeleton is hip-centred. Fit one scale and translation to
// the image so steps and jumps survive while preserving the measured angles.
const landmarks = [0,7,8,11,12,13,14,15,16,19,20,23,24,25,26,27,28,29,30,31,32];
export const captureMs = 4000;

export function skeletonPoints({ lm, world, aspect = 1, readHands, recent, t }) {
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
  const sample = {points,image};
  if (readHands) {
    // A hand detection can corroborate a low-confidence pose wrist. Use
    // the elbow's depth if necessary, never an unconfirmed wrist alone.
    const search = lm?.slice() ?? [], hints = [];
    const wrists = [15,16].map((i,s) => {
      const observed = points[i] && [...image[i],points[i][2]];
      const p = lm?.[i], elbow = points[i-2];
      if (!elbow || (p && (p.x<0 || p.x>1 || p.y<0 || p.y>1))) return observed;
      // A recent forearm direction can guide the crop, never supply a
      // wrist observation. Expire it unless the body confirms the side again.
      const prev = recent?.[s];
      if (prev && t>prev.t && t-prev.t<=120) {
        const [x,y] = image[i-2].map((v,k)=>v+prev.forearm[k]);
        if (x>=0 && x<=aspect && y>=-1 && y<=0) {
          if (!observed) {
            search[i] = {x:x/aspect,y:-y};
            return [x,y,elbow[2]+prev.depth];
          }
          // Cover both positions during a short pose delay. A larger
          // movement follows the live wrist immediately.
          const dx=x-observed[0], dy=y-observed[1];
          if (Math.hypot(dx,dy)<Math.min(.09,.65*Math.hypot(...prev.forearm))) {
            hints[s]=[x,y];
            for (const id of [i,i+4]) {
              const q=search[id];
              if (q) search[id]={...q,x:q.x+dx/(2*aspect),y:q.y-dy/2};
            }
          }
        }
      }
      if (observed) return observed;
      if (p?.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) return [p.x*aspect,-p.y,elbow[2]];
    });
    if (!wrists.some(Boolean)) return sample;
    const confirmed = attachHands(sample,readHands(search) ?? [],aspect,wrists,hints);
    for (const s of confirmed) {
      const i = 15+s;
      if (recent && sample.wristOffsets?.[s] && image[i-2] && handAxes(sample,s)) {
        recent[s] = {t,forearm:image[i].map((v,k)=>v-image[i-2][k]),depth:points[i][2]-points[i-2][2]};
      }
    }
  }
  return sample;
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
export function attachHands(sample,hands,aspect,wrists=[sample.image[15],sample.image[16]],hints=[]) {
  const {points,image} = sample;
  const matches = [[],[]], confirmed = [];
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
    const s = left<right ? 0 : 1, near = Math.min(left,right);
    if (near>.09 || Math.abs(left-right)<size*.35) continue;
    // A fresh hand just outside the usual radius needs a corroborating
    // forearm direction and clear separation from the opposite wrist.
    if (near>size && (near>1.8*size || distance(hints[s])>.65*size
        || Math.max(left,right)<near+.6*size || distance(hints[1-s])<size)) continue;
    matches[s].push({joints,direct:near<=size});
  }
  matches.forEach((candidates,s) => {
    if (candidates.length !== 1) return;
    const {joints,direct} = candidates[0], z = points[15+s]?.[2] ?? wrists[s][2];
    // Only direct matches can renew the 120 ms recovery window.
    if (direct) confirmed.push(s);
    if (image[15+s]) (sample.wristOffsets ??= [])[s] = image[15+s].map((v,k)=>joints[0][k]-v);
    for (const [i,p] of joints.entries()) {
      if (!p) continue;
      const id = handId(s,i);
      image[id] = p.slice(0,2);
      // Hand depth is wrist-relative. Never subtract body and hand model z.
      points[id] = [...image[id],z+p[2]-joints[0][2]];
    }
  });
  return confirmed;
}

// The radial axis points toward the thumb. Its cross product with the
// finger axis changes sign between hands, before the display is mirrored.
export function handAxes(frame,s) {
  const a = viewDirection(frame,15+s,19+s), b = viewDirection(frame,15+s,17+s);
  if (!a || !b) return null;
  const forward = a.map((v,i) => (v+b[i])/2), radial = a.map((v,i) => v-b[i]);
  // Fit the palm to the whole row of knuckles when available. Fingertips
  // can curl around a racket without changing the palm orientation.
  const m = viewDirection(frame,15+s,handId(s,9)), r = viewDirection(frame,15+s,handId(s,13));
  if (m && r) for (let k=0;k<3;k++) {
    forward[k] = (a[k]+m[k]+r[k]+b[k])/4;
    radial[k] = .9*radial[k]+.3*(m[k]-r[k]);
  }
  const [x,y,z] = forward, [u,v,w] = radial;
  const cross = [y*w-z*v,z*u-x*w,x*v-y*u];
  const area = Math.hypot(...cross);
  if (Math.hypot(...radial) < .008 || area < .0001
      || area < .35*Math.hypot(...forward)*Math.hypot(...radial)) return null;
  return {forward,radial,facing:(s ? -1 : 1)*cross[2]/area};
}

// Display only. Keep the hand detector's wrist offset and grip attached
// to the CURRENT pose wrist on a scheduled skip. Replay has two anchors.
// Do not create 3D knuckle observations or bridge an actual tracking loss.
export function displayHands(f,a,b=a) {
  if (!f.handSkipped || !a || !b || f.t<=a.t || f.t-a.t>80
      || (a!==b && (b.t<=f.t || b.t-a.t>100))) return f;
  const image = {...f.image}, points = {...f.points};
  const u = a===b ? 0 : (f.t-a.t)/(b.t-a.t);
  const mix = (x,y)=>x+(y-x)*u;
  for (const s of [0,1]) {
    const w=15+s, other=f.image[16-s], wrist=f.image[w];
    if (!wrist || !a.wristOffsets?.[s] || !b.wristOffsets?.[s] || !handAxes(a,s) || !handAxes(b,s)) continue;
    const palm=Math.hypot(...viewDirection(a,w,19+s));
    if (other && Math.hypot(other[0]-wrist[0],other[1]-wrist[1])<palm) continue;
    const offset=a.wristOffsets[s].map((v,k)=>mix(v,b.wristOffsets[s][k]));
    image[w]=wrist.map((v,k)=>v+offset[k]);
    points[w]=[...image[w],points[w][2]];
    for (let i=1;i<=20;i++) {
      const id=handId(s,i);
      if (a.image[id] && b.image[id]) image[id]=image[w].map((v,k)=>v+
        mix(a.image[id][k]-a.image[w][k],b.image[id][k]-b.image[w][k]));
    }
  }
  return {...f,image,points};
}

export function handSide(facing) {
  if (!Number.isFinite(facing)) return "Unclear";
  return facing > .35 ? "Palm" : facing < -.35 ? "Back" : "Edge-on";
}

export function handCoverage({frames,handsUnavailable}) {
  if (handsUnavailable) return "Hand tracker unavailable. Body replay is still available. Reload to retry.";
  const observed = frames.filter(f=>!f.handSkipped).length;
  const counts = [0,1].map(s => frames.filter(f => handAxes(f,s)).length);
  const summary = `Hand orientation across ${observed} replay frames · Left ${counts[0]} · Right ${counts[1]}`
    + (observed<frames.length ? ". Finger tracking ran less often to keep up with your arms. Dim fingers between readings are estimates" : "");
  if (Math.min(...counts) >= observed*.75) return summary;
  const s = counts[0] < counts[1] ? 0 : 1;
  const wrists = frames.filter(f => f.image[15+s]).length;
  return summary + (wrists < frames.length*.75
    ? ". Keep your wrists and elbows in frame throughout the swing."
    : ". Keep your knuckles visible and well lit. Hands that overlap or look small are harder to track.");
}

export function armCoverage({frames,cameraFps}) {
  // Count observed arm chains in the full capture window, including time
  // lost to tracking gaps. Rendered/interpolated poses never contribute.
  const rates = [0,1].map(s=>frames.filter(f=>
    viewDirection(f,11+s,13+s) && viewDirection(f,13+s,15+s)).length*1000/captureMs);
  const gap = frames.reduce((ms,f,i)=>i ? Math.max(ms,f.t-frames[i-1].t) : ms,0);
  const source = cameraFps ? `Camera setting ${Math.round(cameraFps)} fps · ` : "";
  return source + `Shoulder to wrist tracked · Left ${Math.round(rates[0])} / Right ${Math.round(rates[1])} frames per second.`
    + (gap>=100 ? ` Tracking paused for up to ${Math.round(gap)} ms. Quick hand movements can be missed.` : "")
    + (Math.min(...rates)<24 ? " Fast swings may be missed. Add light and keep your elbow and wrist clear of your torso." : "");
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
      if (t >= captureMs || t <= (frames.at(-1)?.t ?? -Infinity)) return;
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
    ctx.strokeStyle = hand(b) ? (poses[i].handSkipped ? "#78bdb7" : "#79e6d3") : "#83b1c9";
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

// Replay only. Use the observations on both sides to damp noise without
// delaying a swing. Move every knuckle with the wrist to preserve the grip.
export function stabilizePositions(frames,scale) {
  return frames.map((f,i) => {
    const a = frames[i-1], b = frames[i+1];
    if (!a || !b || f.t-a.t > maxTrackingGap || b.t-f.t > maxTrackingGap) return f;
    const u = (f.t-a.t)/(b.t-a.t), image = {...f.image}, points = {...f.points}, rejected = new Set();
    const shift = (id,d) => {
      if (!points[id]) return;
      image[id] = f.image[id].map((n,k) => n+d[k]);
      points[id] = f.points[id].map((n,k) => n+d[k]);
    };
    for (const id of landmarks) {
      if (id===19 || id===20 || !points[id] || !a.points[id] || !b.points[id]) continue;
      const speed = Math.max(...[a,b].map(p =>
        scale*Math.hypot(p.image[id][0]-f.image[id][0],p.image[id][1]-f.image[id][1])/Math.abs(p.t-f.t)));
      const delta = [0,1,2].map(k => {
        const v = frame => k===2 ? frame.points[id][2] : frame.image[id][k];
        const travel = v(b)-v(a), error = v(a)+u*travel-v(f);
        // Reject a large one-frame reversal only when the neighbours agree.
        // Allow more travel at low frame rates and during coherent movement.
        if (Math.abs(error)*scale > Math.max(.22,.0025*(b.t-a.t)) && Math.abs(travel)<.35*Math.abs(error)) {
          rejected.add(id);
          return error;
        }
        const range = Math.max(Math.abs(travel),Math.abs(error))*scale;
        return error*.5/(1+(range/(k===2 ? .12 : .045))**2+(speed/.001)**2);
      });
      shift(id,delta);
      if (id===15 || id===16) {
        for (let k=1;k<=20;k++) shift(handId(id-15,k),delta);
      }
    }
    return {...f,points,image,rejected};
  });
}

export function neighbour(frames,i,t) {
  const delta = t-frames[i].t, j = i+Math.sign(delta);
  const gap = Math.abs(frames[j]?.t-frames[i].t);
  return gap && gap <= maxTrackingGap ? [j,Math.min(1,Math.abs(delta)/gap)] : [i,0];
}

// Cubic Hermite through the fitted observations. A shared velocity on both
// sides of each sample avoids a hitch at every camera tick. The harmonic
// mean limits overshoot, with zero velocity at turns and tracking gaps.
export function motionCurve(frames,values) {
  const slope = (i,k) => {
    const dt = frames[i+1]?.t-frames[i]?.t;
    return dt>0 && dt<=maxTrackingGap ? (values[i+1][k]-values[i][k])/dt : 0;
  };
  const velocity = values.map((v,i) => v.map((_,k) => {
    const a = slope(i-1,k), b = slope(i,k);
    return a*b>0 ? 2*a*b/(a+b) : 0;
  }));
  return (i,j,w) => {
    const dt = frames[j].t-frames[i].t;
    if (!w || !dt || Math.abs(dt)>maxTrackingGap) return values[i];
    const blend = w*w*(3-2*w);
    return values[i].map((v,k) => v + blend*(values[j][k]-v)
      + dt*w*(1-w)*((1-w)*velocity[i][k]-w*velocity[j][k]));
  };
}

export function frameAt(frames,t) {
  let nearest = null, distance = maxTrackingGap;
  for (const [i,frame] of frames.entries()) {
    const next = frames[i+1];
    if (next && next.t-frame.t>maxTrackingGap && t>frame.t+50 && t<next.t) return null;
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

export function activeAt(area,t) {
  if (area.fast) return t>=area.start && t<=area.end;
  return !area.comparison || Math.abs(area.t-t)<=160;
}

// Do not colour a resting joint when its supporting segments are missing.
export function visibleAreas(areas,frame,view) {
  if (!frame) return [];
  return areas.filter(area => {
    if (!activeAt(area,frame.t)) return false;
    const {part,side,projected,comparison,fast} = area;
    const s = side === "L" ? 0 : 1;
    const segment = (a,b) => !frame.rejected?.has(a) && !frame.rejected?.has(b) && viewDirection(frame,a,b);
    if (comparison) return segment(23+s,11+s)
      && segment(11+s,13+s) && segment(13+s,15+s);
    if (fast && part==="shoulder") return segment(23+s,11+s) && segment(11+s,13+s);
    if (part==="hip") return view==="full" && segment(11+s,23+s) && segment(23+s,25+s);
    // A side-on stroke can hide the opposite shoulder. A visible torso
    // on the lifting side still supports a 3D lift, unlike a projected one.
    if (part==="shoulder") return segment(11+s,13+s)
      && (segment(11,12) || (!projected && segment(11+s,23+s)));
    if (part==="elbow") return segment(11+s,13+s) && segment(13+s,15+s);
    return part==="knee" && view==="full" && segment(23+s,25+s) && segment(25+s,27+s);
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
  view.value = "full";
  const controller = new AbortController(), signal = controller.signal;
  const end = frames.at(-1).t, start = frames[0].t;
  scrub.min = start;
  scrub.max = end;
  scrub.value = start;
  let player, raf, lastFrame, showMuscles = false;
  const toggle = document.createElement("label");
  toggle.className = "switch";
  toggle.innerHTML = '<input id="showMuscles" type="checkbox" disabled><span class="track" aria-hidden="true"></span>Show muscles';
  $("motionControls").append(toggle);
  const muscles = $("showMuscles");
  const notes = document.createElement("div"), moments = [];
  const badminton = Boolean(review.swings);
  const fast = review.fast ?? [], highlights = [...review.areas,...fast];
  $("areasHeading").textContent = highlights.length ? "Highlighted moments" : "Movement summary";
  notes.innerHTML = `
    <h3 class="replay-options">${badminton ? "Overhead swing · Badminton comparison" : fast.length ? "Fast movement" : "General movement · No stroke comparison"}</h3>
    <div class="replay-options" id="reviewAreas"></div>
    <p class="replay-options meta">${badminton
      ? "The angle comparison uses your highest reach. Other swings can match and contact timing is unknown."
      : "Arm height or repetition alone won’t trigger a highlight."}
      The camera can’t predict pain. <a href="#areaNotes">${badminton ? "See your angles and the study" : "Movement details"}</a></p>`;
  scrub.parentElement.after(notes);
  const details = $("areaNotes").querySelector("details");
  if (details) notes.querySelector("a").onclick = () => { details.open = true; };
  const legend = preview.querySelector(".mr-legend, .motion-legend");
  legend.className = "meta motion-legend";
  legend.innerHTML = `<span class="area-key">Red</span> marks fast joint movement or an angle difference during a badminton-like swing.
    Limited tracking means the pose is estimated or held.
    Muscles show approximate anatomy, without measuring muscle activity. Your GIF includes the visible highlights.
    Shapes adapted from <a href="https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/README_e.html">BodyParts3D</a>,
    © The Database Center for Life Science licensed under <a href="https://creativecommons.org/licenses/by/4.0/">CC Attribution 4.0 International</a>.`;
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
    player?.draw($("motionCanvas"),frame,view.value,t,{muscles:showMuscles});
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
  function resume(hold=0) {
    play.textContent = "Pause";
    const from = performance.now()+hold, offset = +scrub.value - start;
    function step(now) {
      if (now>=from) seek(start + (now-from+offset) % (end-start+1));
      raf = requestAnimationFrame(step);
    }
    raf = requestAnimationFrame(step);
  }
  // Keep a picture of each flagged moment visible while the replay moves on.
  function drawMoments() {
    for (const {canvas,area} of moments) {
      const main = $("motionCanvas");
      player.draw(main,frameAt(frames,area.t),["hip","knee"].includes(area.part) ? "full" : "upper",area.t,{muscles:showMuscles});
      canvas.getContext("2d").drawImage(main,0,46,600,580,0,0,canvas.width,canvas.height);
    }
    seek(+scrub.value);
  }
  status.textContent = "Loading the skeleton for this check…";
  import("./motion-gif.js").then(async ({mountReplay,saveGif}) => {
    signal.throwIfAborted();
    player = await mountReplay(frames,demo,signal,highlights,partial);
    seek(highlights[0]?.t ?? start);
    preview.hidden = false;
    if (!demo) {
      const coverage = document.createElement("p");
      coverage.className = "replay-options meta";
      coverage.textContent = armCoverage(clip);
      notes.append(coverage);
    }
    $("handCoverage").textContent = handCoverage(clip);
    status.textContent = "";
    muscles.disabled = false;
    muscles.onchange = async () => {
      if (muscles.checked) {
        muscles.disabled = download.disabled = true;
        status.textContent = "Loading muscle shapes…";
        try {
          await player.loadMuscles();
          if (signal.aborted) return;
          status.textContent = "";
        } catch (err) {
          if (signal.aborted) return;
          muscles.checked = false;
          status.textContent = "Couldn’t load muscle shapes. The skeleton replay is still available.";
        }
        muscles.disabled = download.disabled = false;
      }
      showMuscles = muscles.checked;
      drawMoments();
    };
    for (const {button} of thumbnails) button.disabled = false;
    const summary = $("reviewAreas");
    if (badminton && !review.areas.length) summary.textContent = review.swings.some(s=>s.readings.some(a=>a.angle==null))
      ? "Comparison limited. The 2D and 3D estimates disagree for at least one joint."
      : "No clear difference at the shoulder or elbow. This does not rate your technique or safety.";
    for (const area of [...highlights,...(review.observations ?? [])]) {
      const attr = area.fast ? "data-fast" : "data-area";
      const button = $("areaNotes").querySelector(`[${attr}="${area.id}"]`+((area.fast || area.comparison) ? `[data-time="${area.t}"]` : ""));
      if (!visibleAreas([area],frameAt(frames,area.t),"full").length) continue;
      // All speed events have a seek button. Thumbnail only the first per joint.
      if (area.comparison || (area.fast && !moments.some(m=>m.area.id===area.id))) {
        const chip = document.createElement("button");
        chip.className = "small area-key";
        const time = (area.t/1000).toFixed(2)+" s";
        const canvas = document.createElement("canvas");
        canvas.width = 300;
        canvas.height = 290;
        canvas.style.cssText = "display:block;width:150px;margin:auto;border-radius:8px";
        const reason = area.fast ? "Fast movement" : area.title;
        chip.setAttribute("aria-label",`${area.label} · ${reason} · ${time}`);
        chip.append(canvas,area.label+" · "+reason+" · "+time);
        chip.onclick = () => button.click();
        summary.append(chip);
        moments.push({canvas,area});
      }
      button.hidden = false;
      button.addEventListener("click",() => {
        pause();
        if (area.part === "knee" || area.part === "hip") view.value = "full";
        seek(area.t);
        $("motionCanvas").scrollIntoView({block:"center"});
      },{signal});
    }
    if (moments.length) drawMoments();
    play.disabled = scrub.disabled = end === start;
    view.onchange = () => seek(+scrub.value);
    scrub.oninput = () => { pause(); seek(+scrub.value); };
    play.onclick = () => raf ? pause() : resume();
    download.disabled = false;
    download.onclick = async () => {
      muscles.disabled = download.disabled = true;
      status.textContent = "Preparing your three-second GIF…";
      try {
        await saveGif(player,frames,view.value,signal,{muscles:showMuscles});
        if (!signal.aborted) status.textContent = "";
      } catch (err) {
        if (!signal.aborted) status.textContent = "Couldn’t create the GIF. " + err.message;
      } finally {
        if (!signal.aborted) muscles.disabled = download.disabled = false;
      }
    };
    if (end > start && !matchMedia("(prefers-reduced-motion: reduce)").matches) resume(moments.length ? 1400 : 0);
    else pause();
  }).catch(err => {
    if (!signal.aborted) status.textContent = "Couldn’t load the 3D replay. " + err.message;
  });
  return () => {
    controller.abort();
    pause();
    player?.dispose();
    toggle.remove();
    notes.remove();
    play.onclick = download.onclick = scrub.oninput = view.onchange = null;
    preview.hidden = true;
    const canvas = $("motionCanvas");
    canvas.getContext("2d").clearRect(0,0,canvas.width,canvas.height);
    cards.replaceChildren();
  };
}
