// Pure event detectors. All thresholds here segment movements, not injury risk.
import { DRILLS } from "./contract.js";
import { Steadiness } from "../scan/protocol.js";
const finite=Number.isFinite, mean=(a,b)=>(a+b)/2;
const visible=(p)=>p && finite(p.x)&&finite(p.y)&&(p.visibility??1)>=.5;
const midpoint=(lm,a,b)=>visible(lm[a])&&visible(lm[b])?{x:mean(lm[a].x,lm[b].x),y:mean(lm[a].y,lm[b].y)}:null;
const knee=s=>Math.max(s.metrics.knee_flex_L??-Infinity,s.metrics.knee_flex_R??-Infinity);
const reach=s=>mean(s.metrics.shoulder_elev_L,s.metrics.shoulder_elev_R);
function geometry(s){
  const hip=midpoint(s.lm,23,24),ank=midpoint(s.lm,27,28),sh=midpoint(s.lm,11,12);
  return {hip,ank,torso:hip&&sh?Math.hypot((hip.x-sh.x)*s.aspect,hip.y-sh.y):0,
    leg:hip&&ank?Math.hypot((hip.x-ank.x)*s.aspect,hip.y-ank.y):0};
}
export function createDrillTracker(drill){
  if(!DRILLS[drill])throw Error("Unknown drill: "+drill);
  let cycle=null,baseline=null,previous=null,history=[],lastStrike=null,strikes=[],latched=false;
  let steady=new Steadiness(600,.02);
  function reset(){cycle=null;baseline=null;previous=null;history=[];lastStrike=null;strikes=[];latched=false;steady=new Steadiness(600,.02);}
  function push(s){
    const actions=[],m=s.metrics,g=geometry(s);
    const start=(side=null)=>{cycle={side,start:s,peak:s,emitted:new Set()};actions.push({type:"start",sample:s,side});};
    const event=(name,sample,emit=true)=>{actions.push({type:"event",name,sample,emit});if(emit)cycle?.emitted.add(name);};
    const finish=()=>{actions.push({type:"finish",sample:s});cycle=null;};
    const updatePeak=(value,metric)=>{if(finite(value)&&(!finite(metric(cycle.peak))||value>metric(cycle.peak)))cycle.peak=s;};
    if(drill==="lunge"){
      const side=(m.knee_flex_L??-Infinity)>=(m.knee_flex_R??-Infinity)?"L":"R";
      if(!cycle&&knee(s)>45)start(side);
      if(cycle){
        const key="knee_flex_"+cycle.side,v=m[key];updatePeak(v,p=>p.metrics[key]);
        if(!cycle.emitted.has("bottom")&&v<cycle.peak.metrics[key]-2)event("bottom",cycle.peak);
        if(v<20){event("bottom",cycle.peak,!cycle.emitted.has("bottom"));finish();}
      }
    }else if(drill==="jump_land"){
      if(g.hip&&g.ank&&g.leg>.01){
        if(!baseline)baseline={hip:g.hip.y,ank:g.ank.y,leg:g.leg};
        m.hip_height=(baseline.hip-g.hip.y)/baseline.leg;
        if(!cycle&&m.hip_height>.08){start();cycle.airborne=g.ank.y<baseline.ank-.04*baseline.leg;}
        if(cycle){
          cycle.airborne ||= g.ank.y<baseline.ank-.04*baseline.leg;
          if(!cycle.contact&&cycle.airborne&&g.ank.y>=baseline.ank-.03*baseline.leg){
            cycle.contact=s;cycle.peak=s;event("contact",s);
          }
          if(cycle.contact){
            updatePeak(knee(s),knee);
            const deep={...cycle.peak,metrics:{...cycle.peak.metrics,absorb_ms:cycle.peak.t-cycle.contact.t}};
            if(!cycle.emitted.has("deepest")&&knee(s)<knee(cycle.peak)-2)event("deepest",deep);
            if(knee(s)<20&&s.t-cycle.contact.t>200){
              event("deepest",deep,!cycle.emitted.has("deepest"));finish();
            }
          }
        }else if(Math.abs(m.hip_height)<.03){
          baseline.hip=baseline.hip*.95+g.hip.y*.05;baseline.ank=baseline.ank*.95+g.ank.y*.05;
        }
      }
    }else if(drill==="serve"){
      const head=[0,7,8].filter(i=>visible(s.lm[i])).map(i=>s.lm[i].y);
      const candidates=["L","R"].filter(side=>finite(m["wrist_height_"+side])&&m["wrist_height_"+side]>0);
      if(!cycle&&candidates.length){const side=candidates.sort((a,b)=>m["wrist_height_"+b]-m["wrist_height_"+a])[0];start(side);cycle.contact=s;cycle.aboveHead=false;}
      if(cycle){
        const index=cycle.side==="L"?15:16,w=s.lm[index],hip=s.lm[cycle.side==="L"?23:24];
        if(visible(w)){
          cycle.aboveHead ||= !!head.length && w.y<Math.min(...head);
          if(m["wrist_height_"+cycle.side]>0)updatePeak(m.trunk_ext,p=>p.metrics.trunk_ext);
          if(w.y<cycle.contact.lm[index].y)cycle.contact=s;
          if(cycle.aboveHead&&!cycle.emitted.has("trophy")&&m.trunk_ext<cycle.peak.metrics.trunk_ext-2)event("trophy",cycle.peak);
          if(cycle.aboveHead&&!cycle.emitted.has("contact")&&w.y>cycle.contact.lm[index].y+.01)event("contact",cycle.contact);
          if(visible(hip)&&w.y>hip.y){
            if(cycle.aboveHead){event("trophy",cycle.peak,!cycle.emitted.has("trophy"));event("contact",cycle.contact,!cycle.emitted.has("contact"));finish();}
            else{actions.push({type:"abort"});cycle=null;}
          }
        }
      }
    }else if(drill==="overhead_reach"){
      const head=[0,7,8].filter(i=>visible(s.lm[i])).map(i=>s.lm[i].y);
      const above=head.length&&[15,16].every(i=>visible(s.lm[i])&&s.lm[i].y<Math.min(...head));
      if(!cycle&&above&&finite(reach(s)))start();
      if(cycle){
        updatePeak(reach(s),reach);
        if(!cycle.emitted.has("top")&&reach(s)<reach(cycle.peak)-2)event("top",cycle.peak);
        if([15,16].every((i,j)=>visible(s.lm[i])&&s.lm[i].y>s.lm[11+j].y)){
          event("top",cycle.peak,!cycle.emitted.has("top"));finish();
        }
      }
    }else if(drill==="gait"){
      history.push(s);if(history.length>3)history.shift();
      if(history.length===3){
        const [a,b,c]=history;
        for(const [side,i] of [["L",27],["R",28]]){
          if(![a,b,c].every(f=>visible(f.lm[i])))continue;
          const localMax=b.lm[i].y>a.lm[i].y&&b.lm[i].y>=c.lm[i].y;
          const change=Math.abs(b.lm[i].y-a.lm[i].y)+Math.abs(c.lm[i].y-b.lm[i].y);
          if(!localMax||change<.00005||lastStrike?.side===side||(lastStrike&&b.t-lastStrike.t<180))continue;
          strikes.push(b.t);if(strikes.length>12)strikes.shift();
          const metrics={...b.metrics},gg=geometry(b),heel=b.lm[side==="L"?29:30],hip=b.lm[side==="L"?23:24];
          if(strikes.length>1)metrics.cadence=60000*(strikes.length-1)/(strikes.at(-1)-strikes[0]);
          // "Ahead" uses head facing; do not turn backward steps into positive overstride.
          const ears=[7,8].filter(i=>visible(b.lm[i])).sort((x,y)=>(b.lm[y].visibility??1)-(b.lm[x].visibility??1));
          if(gg.leg>.01&&visible(heel)&&visible(hip)&&visible(b.lm[0])&&ears.length){
            const sign=Math.sign(b.lm[0].x-b.lm[ears[0]].x);
            if(sign)metrics.overstride=sign*(heel.x-hip.x)*b.aspect/gg.leg;
          }
          const strike={...b,metrics};
          actions.push({type:"start",sample:strike,side},{type:"event",name:"strike",sample:strike,emit:true},{type:"finish",sample:strike});
          lastStrike={side,t:b.t};
        }
      }
    }else if(drill==="balance"){
      const a=s.lm[27],b=s.lm[28],side=visible(a)&&visible(b)&&g.leg>.01&&Math.abs(a.y-b.y)>.05*g.leg?(a.y>b.y?"L":"R"):null;
      if(cycle&&side!==cycle.side){
        if(s.t-cycle.start.t>=3000){event("hold",previous??s);finish();}
        else{actions.push({type:"abort"});cycle=null;}
      }
      if(!cycle&&side)start(side);
    }else{
      steady.push(s.t,s.analysis);
      const still=steady.isStill(s.t),valid=s.viewOK&&still;
      if(!valid){latched=false;if(cycle){actions.push({type:"abort"});cycle=null;}}
      if(valid&&!cycle&&!latched)start();
      if(cycle&&s.t-cycle.start.t>=5000){event("hold",s);finish();latched=true;}
    }
    previous=s;
    return actions;
  }
  // End may complete a sufficiently long balance hold. Other partial movements are discarded.
  function end(s){
    if(drill==="balance"&&cycle&&s&&s.t-cycle.start.t>=3000){
      const actions=[{type:"event",name:"hold",sample:s,emit:true},{type:"finish",sample:s}];cycle=null;return actions;
    }
    cycle=null;return [{type:"abort"}];
  }
  return {push,reset,end};
}

