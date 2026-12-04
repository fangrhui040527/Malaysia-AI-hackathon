import test from "node:test";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { createSession } from "../../spine_service/static/body/session.js";
import { lunges, jumps, serves, gait, reaches, balances, hold, frame } from "./fixtures/body/motions.mjs";
import "./fixtures/body/browser.test.mjs";
const run=(drill,frames,options={})=>{const s=createSession({mode:"test",drill,aspect:1,...options});for(const f of frames)s.push(f);return s;};
test("ten lunges: alternating lead legs, correct bottom and live confirmation",()=>{
  const events=[],s=run("lunge",lunges(),{evaluate:()=>[{cue:"Knee in!",level:"check",bones:["patella_R"]}],
    onEvent:(name,rep,cues)=>events.push({name,t:rep.events[name].t,cues})});
  assert.equal(s.reps.length,10);assert.deepEqual(s.reps.map(r=>r.side),Array.from({length:10},(_,i)=>i%2?"R":"L"));
  for(const r of s.reps){assert.ok(Math.abs(r.events.bottom.metrics["knee_flex_"+r.side]-80)<2);assert.ok(r.quality.ok);}
  assert.equal(events.length,10);assert.equal(events[0].cues[0].cue,"Knee in!");
  assert.ok(events[0].t<s.reps[0].tEnd);
  assert.equal(s.symmetry().knee_valgus.level,"check");
});
test("eight jumps include contact, deepest and absorption duration",()=>{
  const s=run("jump_land",jumps());assert.equal(s.reps.length,8);
  for(const r of s.reps){assert.ok(r.events.contact.t<=r.events.deepest.t);
    assert.ok(Math.abs(r.events.deepest.metrics.knee_flex_L-65)<2);
    assert.equal(r.events.deepest.metrics.absorb_ms,r.events.deepest.t-r.events.contact.t);}
});
test("twelve serves capture trophy and contact for the hitting arm",()=>{
  const s=run("serve",serves());assert.equal(s.reps.length,12);
  for(const r of s.reps){assert.equal(r.side,"R");assert.ok(Math.abs(r.events.trophy.metrics.trunk_ext-25)<2);assert.ok(r.events.contact);}
});
test("thirty seconds of alternating gait at 170 steps/min",()=>{
  const s=run("gait",gait());assert.ok(Math.abs(s.reps.length-85)<=1,s.reps.length);
  for(let i=1;i<s.reps.length;i++)assert.notEqual(s.reps[i].side,s.reps[i-1].side);
  assert.ok(Math.abs(s.reps.at(-1).events.strike.metrics.cadence-170)<5);
  assert.ok(Number.isFinite(s.reps.at(-1).events.strike.metrics.overstride));
});
test("eight reaches preserve 20-degree deficit and bilateral symmetry",()=>{
  const s=run("overhead_reach",reaches());assert.equal(s.reps.length,8);
  for(const r of s.reps){const m=r.events.top.metrics;assert.ok(Math.abs(m.shoulder_elev_L-m.shoulder_elev_R-20)<2);}
  assert.ok(s.symmetry().shoulder_elev.diffPct>10);
});
test("one balance per standing leg and one five-second posture hold",()=>{
  const s=run("balance",balances());assert.deepEqual(s.reps.map(r=>r.side),["L","R"]);
  for(const r of s.reps){assert.ok(r.tEnd-r.tStart>=3000);assert.ok(Number.isFinite(r.events.hold.metrics.sway));}
  assert.equal(run("hold_front",hold()).reps.length,1);
  assert.equal(run("hold_side",hold("side")).reps.length,1);
});
test("fatigue fires only after six reps, with signed drift in the bad direction",()=>{
  assert.equal(run("lunge",lunges(5,{fatigue:true})).fatigue(),null);
  const f=run("lunge",lunges(10,{fatigue:true})).fatigue();
  assert.ok(f && f.lastAvg>f.firstAvg && f.drift>=.5);assert.equal(f.level,"check");
});
test("wrong-view reps are retained as unscored and cannot trigger cues",()=>{
  let calls=0;
  const frames=lunges(1).map(f=>{f.lm[11].x=.505;f.lm[12].x=.495;f.lm[23].x=.505;f.lm[24].x=.495;return f;});
  const s=run("lunge",frames,{evaluate:()=>{calls++;return [];}});
  assert.equal(s.reps.length,1);assert.equal(s.reps[0].quality.ok,false);assert.equal(calls,0);
});
test("tracking gaps, duplicate timestamps and end do not manufacture reps",()=>{
  const s=createSession({mode:"test",drill:"lunge",aspect:1});
  for(const f of lunges(1).slice(0,30))s.push(f);
  s.push({t:5000,lm:[],world:null});s.push(frame(5100));s.push(frame(5100));
  assert.equal(s.reps.length,0);
  const result=s.end();assert.equal(s.status,"done");s.push(frame(5200,{flexL:80}));
  assert.deepEqual(s.end(),result);assert.equal(s.reps.length,0);
});
test("core engine stays below 2ms per frame on deterministic motions",()=>{
  const frames=gait(),start=performance.now();run("gait",frames);
  assert.ok((performance.now()-start)/frames.length<2);
});


test("serve preparation without a wrist above the head is not scored",()=>{
  let calls=0;
  const frames=serves(1).map(f=>{f.lm[16].y=Math.max(.18,f.lm[16].y);return f;});
  const s=run("serve",frames,{evaluate:()=>{calls++;return [];}});
  assert.equal(s.reps.length,0);assert.equal(calls,0);
});
test("jump peak includes take-off height and partial events are immutable",()=>{
  const events=[],s=run("jump_land",jumps(1),{onEvent:(name,rep)=>events.push(rep)});
  assert.ok(s.reps[0].peak.hip_height>.15,s.reps[0].peak.hip_height);
  assert.equal(Object.keys(events[0].events).length,1);
});
test("standing still never manufactures gait strikes",()=>{
  const s=run("gait",hold("side"));assert.equal(s.reps.length,0);
});

