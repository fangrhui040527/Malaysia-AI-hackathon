import { SIDES } from "./angles.js";
import { PAIN_REGIONS } from "./contract.js";

// Ramasamy et al., Table 3. Observed extrema at contact across 19 players'
// fastest forehand jump smashes. Elbow opening is 180° when straight.
const ranges = {shoulder:[111.4,138.2], elbow:[155.6,173.4]};
const margin = 15; // App tolerance, not a measured error bound.

// Work on raw observations only. Height relative to the shoulder excludes
// camera translation and jumps. A missing joint splits the sequence.
export function swingSample(side,t,clear,plane,angles,projected) {
  const {sh,el,wr,hip} = SIDES[side];
  if (![sh,el,wr,hip].every(clear)) return null;
  const distance = (a,b) => Math.hypot(plane[a].x-plane[b].x,plane[a].y-plane[b].y);
  const torso = distance(sh,hip);
  if (torso<.08 || Math.min(distance(sh,el),distance(el,wr))<.15*torso) return null;
  const reading = values => ({shoulder:values["shoulder_elev_"+side],elbow:180-values["elbow_flex_"+side]});
  const other = SIDES[side==="L" ? "R" : "L"];
  return {t,height:(plane[sh].y-plane[wr].y)/torso,
    x:(plane[wr].x-plane[sh].x)/torso,
    across:clear(other.sh) ? (plane[other.sh].x-plane[sh].x)/torso : 0,
    leads:clear(other.wr) && plane[other.wr].y-plane[wr].y>.25*torso,
    world:reading(angles),image:reading(projected)};
}

// Find a single leading arm reaching up from a bent elbow and returning.
// Require two supporting readings before and after. No stroke label or
// handedness is assumed. Other overhead actions can look similar.
function wristPath(samples,i,dir) {
  const peak = samples[i];
  const level = peak.height-.28;
  let count = 0, x;
  for (let j=i+dir;samples[j];j+=dir) {
    const p = samples[j], prev = samples[j-dir];
    if (Math.abs(p.t-peak.t)>500 || Math.abs(p.t-prev.t)>55
        || p.height>peak.height+.02) break;
    // Compare paths at equal height, even if the hand descends faster.
    if (x===undefined && p.height<=level)
      x = prev.x+(p.x-prev.x)*(prev.height-level)/(prev.height-p.height);
    const bent = peak.world.elbow-p.world.elbow>=30 && peak.image.elbow-p.image.elbow>=30;
    // Don't classify elbow bends with a stationary upper arm as swings.
    const lift = peak.image.shoulder-p.image.shoulder>=12;
    count = lift && peak.height-p.height>.28 && (dir>0 || bent) ? count+1 : 0;
    if (count===2) return x;
  }
  return NaN;
}

function compare(part,side,window) {
  const id = part+"_"+side, label = PAIN_REGIONS[id].label;
  const [lo,hi] = ranges[part];
  const values = window.flatMap(p=>[p.world[part],p.image[part]]);
  const clear = window.every(p=>Math.abs(p.world[part]-p.image[part])<=20);
  const below = clear && Math.max(...values)<lo-margin;
  const above = clear && Math.min(...values)>hi+margin;
  const title = part==="elbow" ? "Elbow more bent" : below ? "Upper arm lower" : "Upper arm higher";
  const angle = clear ? Math.round(window[1].world[part]) : null;
  return {part,side,id,label,angle,t:window[1].t,title,comparison:true,flagged:below || above};
}

export function compareSwings(sides) {
  const swings = [];
  for (const {side,samples} of sides) {
    for (let i=1;i<samples.length-1;i++) {
      const p = samples[i];
      if (!p || !(p.height>=.5 && p.image.shoulder>=70)
          || !(p.height>samples[i-1]?.height && p.height>=samples[i+1]?.height)) continue;
      const window = samples.slice(i-1,i+2);
      if (!window.every(q=>q.leads && q.height>=p.height-.2)) continue;
      // A lift that returns along the same path is too ambiguous to report.
      const inward = Math.sign(p.across)*(wristPath(samples,i,1)-wristPath(samples,i,-1));
      if (Math.abs(p.across)<.1 || !(inward>=.25)) continue;
      const last = swings.at(-1);
      if (last?.side===side && p.t-last.t<350) {
        if (p.height<=last.height) continue;
        swings.pop();
      }
      swings.push({side,t:p.t,height:p.height,readings:Object.keys(ranges).map(part=>compare(part,side,window))});
    }
  }
  if (!swings.length) return null;
  swings.sort((a,b)=>a.t-b.t);
  return {swings,areas:swings.flatMap(s=>s.readings.filter(a=>a.flagged)),limited:[]};
}

export function swingSummary(swings) {
  const rows = swings.map(({side,t,readings})=>{
    const time = (t/1000).toFixed(2);
    return `<section><h3>${side==="R" ? "Right" : "Left"} overhead reach · ${time} s</h3>
      <ul>${readings.map(a=>{
        const range = ranges[a.part].join("–");
        const name = a.part==="shoulder" ? "Upper arm angle from torso" : "Elbow opening (180° is straight)";
        const reading = a.angle==null ? "The camera's two estimates of this angle disagree, so it isn't compared." :
          `About ${a.angle}° at your highest reach. Study at contact, ${range}°. `+
          (a.flagged ? `<strong class="area-key">${a.title}.</strong>
          <button hidden class="linkbtn" data-area="${a.id}" data-time="${t}">Show moment</button>` : "No clear difference found.");
        return `<li><b>${name}</b> · ${reading}</li>`;
      }).join("")}</ul></section>`;
  });
  return `<details><summary>Badminton comparison and sources</summary>
    <p>If this was a forehand smash, compare your reach with the study below. Other strokes can look similar.
    The camera can’t see shuttle contact. Ask a coach to check the view and timing before changing your swing.</p>
    ${rows.join("")}
    <h3>Where players report pain</h3>
    <p>In a <a href="https://pubmed.ncbi.nlm.nih.gov/16643194/" target="_blank" rel="noreferrer">survey of 188 international badminton players</a>,
    52% reported past or current pain in their dominant shoulder. That survey did not link pain to these angles.
    An angle comparison cannot identify a painful bone or muscle.</p>
    <h3>How the badminton comparison works</h3>
    <p><a href="https://doi.org/10.1080/14763141.2021.1877336" target="_blank" rel="noreferrer">Ramasamy and colleagues, Table 3</a>
    measured each of 19 right-handed elite Malaysian men at contact during his fastest forehand jump smash.
    The ranges are the lowest and highest readings in that group. We use the same ranges for either arm.
    They may not apply to other players, standing swings or other shots.</p>
    <p>CueLab looks for one elbow opening as the hand reaches overhead, then a return toward the opposite shoulder.
    At the same height, the returning wrist must be at least a quarter of a torso length farther inward on screen. The camera angle can hide this.
    We measure how high the upper arm is raised and how far the elbow opens at the moment the wrist is highest above the shoulder.
    This can be before or after contact. A difference is shown only when three readings in a row are more than ${margin}° beyond the same end of the study range, in both the camera image and the 3D estimate.
    We skip a joint if the estimates differ by more than 20°. These experimental settings have no validated link to skill, safety or injury.</p></details>`;
}
