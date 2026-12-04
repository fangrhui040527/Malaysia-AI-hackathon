// Stateless input frames -> bounded detector state and derived Rep records. No images are retained.
import { DRILLS } from "./contract.js";
import { computeMetrics } from "./angles.js";
import { createDrillTracker } from "./drills.js";
import { analyzePose } from "../scan/protocol.js";
const finite=Number.isFinite, mean=v=>v.reduce((a,b)=>a+b,0)/v.length;
const clone=x=>JSON.parse(JSON.stringify(x));
const visible=p=>p&&finite(p.x)&&finite(p.y)&&(p.visibility??1)>=.5;
const level=diff=>diff>=25?"check":diff>=15?"watch":"ok";

export function createSession({mode,drill,evaluate=()=>[],onEvent=()=>{},onRep=()=>{},onStatus=()=>{},aspect=4/3}={}){
  if(!DRILLS[drill])throw Error("Unknown drill: "+drill);
  const detector=createDrillTracker(drill),reps=[],smooth=new Map(),pairs=new Map();
  let status="setup",active=null,lastT=null,firstT=null,lastSample=null,result=null,restUntil=0;
  const state=v=>{if(status!==v){status=v;onStatus(v);}};
  function quality(rep){
    return {view:DRILLS[drill].view,visibility:rep.n?rep.visibility/rep.n:0,
      ok:rep.n>0&&rep.viewGood/rep.n>=.8&&rep.visibility/rep.n>=.5};
  }
  function record(rep,s){
    rep.n++;rep.visibility+=s.visibility;rep.viewGood+=Number(s.viewOK);
    for(const [key,value] of Object.entries(s.metrics)){
      if(!finite(value))continue;
      if(!(key in rep.peak)||Math.abs(value)>Math.abs(rep.peak[key]))rep.peak[key]=value;
      const row=rep.sums[key]??={sum:0,n:0};row.sum+=value;row.n++;
    }
    if(s.analysis.hipMid&&s.analysis.torso>.01){
      const x=s.analysis.hipMid.x/s.analysis.torso,y=s.analysis.hipMid.y/s.analysis.torso;
      rep.centres.n++;rep.centres.x+=x;rep.centres.y+=y;rep.centres.xx+=x*x;rep.centres.yy+=y*y;
    }
  }
  function partial(){
    return {drill,index:reps.length+1,side:active.side,tStart:active.tStart,tEnd:lastT,
      events:clone(active.events),peak:{...active.peak},quality:quality(active)};
  }
  function process(actions,s){
    for(const a of actions){
      if(a.type==="abort"){active=null;state("setup");continue;}
      if(a.type==="start"){
        active={side:a.side,tStart:a.sample.t,events:{},peak:{},sums:{},n:0,visibility:0,viewGood:0,
          centres:{n:0,x:0,y:0,xx:0,yy:0}};
        record(active,a.sample);state("active");continue;
      }
      if(!active)continue;
      if(a.type==="event"){
        let metrics={...a.sample.metrics};
        if(a.name==="hold"){
          metrics=Object.fromEntries(Object.entries(active.sums).map(([key,row])=>[key,row.sum/row.n]));
          if(drill==="balance"){
            const c=active.centres;
            metrics.sway=c.n?Math.sqrt(Math.max(0,(c.xx+c.yy)/c.n-(c.x/c.n)**2-(c.y/c.n)**2)):0;
          }
        }
        active.events[a.name]={t:a.sample.t,metrics};
        for(const [key,value] of Object.entries(metrics))if(finite(value)&&(!(key in active.peak)||Math.abs(value)>Math.abs(active.peak[key])))active.peak[key]=value;
        if(a.emit){
          const rep=partial();
          // A correct overall view fraction cannot rescue an occluded event itself.
          const cues=rep.quality.ok&&a.sample.viewOK?evaluate(rep,a.name)??[]:[];
          onEvent(a.name,rep,Array.isArray(cues)?cues:[]);
        }
      }else if(a.type==="finish"){
        const rep=partial();rep.tEnd=a.sample.t;
        reps.push(rep);active=null;restUntil=s.t+250;state("rest");onRep(clone(rep));
      }
    }
  }
  function push(frame){
    if(result||!frame||!finite(frame.t)||(lastT!==null&&frame.t<=lastT))return;
    if(firstT===null)firstT=frame.t;
    const gap=lastT!==null&&frame.t-lastT>400;
    lastT=frame.t;
    const lm=frame.lm,ratio=finite(frame.aspect)&&frame.aspect>0?frame.aspect:aspect;
    const safe=Array.isArray(lm)&&lm.length>=33&&[11,12,23,24].every(i=>visible(lm[i]));
    if(!safe||gap){detector.reset();active=null;smooth.clear();state("setup");if(!safe)return;}
    const analysis=analyzePose(lm,ratio),raw=computeMetrics(lm,frame.world,ratio),metrics={};
    for(const key of smooth.keys())if(!(key in raw))smooth.delete(key);
    for(const [key,value] of Object.entries(raw)){
      const history=smooth.get(key)??[];history.push(value);if(history.length>3)history.shift();
      smooth.set(key,history);metrics[key]=mean(history);
    }
    const feet=!DRILLS[drill].feet||[27,28,29,30].every(i=>visible(lm[i])&&lm[i].x>0&&lm[i].x<1&&lm[i].y>0&&lm[i].y<1);
    const required=DRILLS[drill].view;
    const viewOK=Boolean(analysis[required]&&analysis.present&&feet);
    const visibility=mean(lm.map(p=>visible(p)?Math.min(1,p.visibility??1):0));
    const s={t:frame.t,lm,metrics,analysis,visibility,viewOK,aspect:ratio};lastSample=s;
    const actions=detector.push(s);
    if(active)record(active,s);
    if(viewOK&&!active&&s.t>=restUntil)state("ready");
    if(!viewOK&&!active)state("setup");
    if(viewOK&&(drill==="overhead_reach"||drill==="hold_front")){
      for(const [key,L] of Object.entries(metrics)){
        if(!key.endsWith("_L"))continue;const base=key.slice(0,-2),R=metrics[base+"_R"];
        if(!finite(R))continue;
        const p=pairs.get(base)??{L:0,R:0,n:0};p.L+=L;p.R+=R;p.n++;pairs.set(base,p);
      }
    }
    process(actions,s);
  }
  function symmetry(){
    const values=new Map();
    if(DRILLS[drill].side||drill==="gait"||drill==="serve"){
      for(const rep of reps.filter(r=>r.quality.ok&&r.side)){
        for(const event of Object.values(rep.events)){
          for(const [key,value] of Object.entries(event.metrics)){
            const suffix=key.match(/_(L|R)$/);
            if(suffix&&suffix[1]!==rep.side)continue;
            const base=suffix?key.slice(0,-2):key;
            const row=values.get(base)??{L:[],R:[]};row[rep.side].push(value);values.set(base,row);
          }
        }
      }
    }else for(const [key,p] of pairs)values.set(key,{L:[p.L/p.n],R:[p.R/p.n]});
    const out={};
    for(const [key,row] of values){
      if(!row.L.length||!row.R.length)continue;
      const L=mean(row.L),R=mean(row.R),den=Math.max(Math.abs(L),Math.abs(R),1e-6),diffPct=100*Math.abs(L-R)/den;
      out[key]={L,R,diffPct,level:level(diffPct)};
    }
    return out;
  }
  function fatigue(){
    const keys={lunge:["bottom","knee_valgus"],jump_land:["deepest","knee_valgus"],serve:["trophy","trunk_ext"],
      gait:["strike","overstride"],overhead_reach:["top","shoulder_elev"]};
    const spec=keys[drill];if(!spec)return null;
    const [event,metric]=spec,values=[];
    for(const rep of reps.filter(r=>r.quality.ok)){
      const m=rep.events[event]?.metrics??{};let value;
      if(drill==="overhead_reach")value=Math.abs(m.shoulder_elev_L-m.shoulder_elev_R);
      else if(drill==="jump_land")value=Math.max(m.knee_valgus_L,m.knee_valgus_R);
      else value=m[metric+(rep.side&&metric==="knee_valgus"?"_"+rep.side:"")];
      if(finite(value))values.push({value:Math.max(0,value),index:rep.index});
    }
    if(values.length<6)return null;
    const firstAvg=mean(values.slice(0,3).map(v=>v.value)),lastAvg=mean(values.slice(-3).map(v=>v.value));
    // A zero baseline uses a small unit-aware floor, rather than an infinite percentage.
    const drift=(lastAvg-firstAvg)/Math.max(Math.abs(firstAvg),metric==="overstride"?.01:1);
    if(drift<.3)return null;
    return {metric,firstAvg,lastAvg,drift,repIndex:values.at(-1).index,level:drift>=.5?"check":"watch"};
  }
  function end(){
    if(result)return clone(result);
    if(lastSample)process(detector.end(lastSample),lastSample);
    state("done");active=null;smooth.clear();
    result={mode,drill,reps:clone(reps),symmetry:symmetry(),fatigue:fatigue(),durationMs:firstT===null?0:Math.max(0,lastT-firstT)};
    return clone(result);
  }
  return {push,get reps(){return reps;},symmetry,fatigue,get status(){return status;},end};
}

