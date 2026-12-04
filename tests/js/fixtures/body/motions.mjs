// Deterministic synthetic MediaPipe frames. Geometry encodes the expected angles;
// these fixtures are movement logic tests, not evidence of human accuracy.
const rad=d=>d*Math.PI/180;
export function frame(t,{view="front",flexL=0,flexR=0,valgusL=5,valgusR=5,extension=0,
  reachL=0,reachR=0,wristL=.55,wristR=.55,rise=0,ankleL=0,ankleR=0}={}){
  const lm=Array.from({length:33},()=>({x:.5,y:.5,z:0,visibility:1}));
  for(const [i,x,y] of [[0,.5,.1],[7,.53,.13],[8,.47,.13],[11,.65,.25],[12,.35,.25],
    [13,.65,.4],[14,.35,.4],[15,.65,wristL],[16,.35,wristR],[23,.6,.5],[24,.4,.5],
    [25,.6,.7],[26,.4,.7],[27,.6,.9-ankleL],[28,.4,.9-ankleR],
    [29,.6,.91-ankleL],[30,.4,.91-ankleR],[31,.62,.93-ankleL],[32,.38,.93-ankleR]])
    Object.assign(lm[i],{x,y:y-rise});
  lm[25].x-=.2*Math.tan(rad(valgusL/2));lm[26].x+=.2*Math.tan(rad(valgusR/2));
  if(view==="side"){
    for(const i of [11,23])lm[i].x=.505;
    for(const i of [12,24])lm[i].x=.495;
    lm[7].x=lm[8].x=.51;lm[0].x=.56;
    for(const i of [11,12])lm[i].x-=.25*Math.tan(rad(extension));
  }
  const world=lm.map(p=>({...p}));
  for(const [hip,knee,ankle,flex] of [[23,25,27,flexL],[24,26,28,flexR]]){
    world[hip]={x:hip===23?.1:-.1,y:0,z:0};
    world[knee]={x:world[hip].x,y:.2,z:0};
    world[ankle]={x:world[hip].x,y:.2+.2*Math.cos(rad(flex)),z:.2*Math.sin(rad(flex))};
  }
  for(const [sh,el,wr,hip,reach,sign] of [[11,13,15,23,reachL,1],[12,14,16,24,reachR,-1]]){
    world[sh]={x:world[hip].x,y:-.25,z:0};
    world[el]={x:world[sh].x+sign*.18*Math.sin(rad(reach)),y:-.25+.18*Math.cos(rad(reach)),z:0};
    world[wr]={x:world[sh].x+sign*.36*Math.sin(rad(reach)),y:-.25+.36*Math.cos(rad(reach)),z:0};
  }
  return {t,lm,world,aspect:1};
}
function blocks(count,motion){
  const out=[];let t=0;
  const add=(n,fn)=>{for(let i=0;i<n;i++){out.push(frame(t,fn(i,n)));t+=50;}};
  add(12,()=>motion(0,-1));
  for(let r=0;r<count;r++){
    add(10,(i,n)=>motion(i/(n-1),r));add(5,()=>motion(1,r));
    add(10,(i,n)=>motion(1-i/(n-1),r));add(10,()=>motion(0,r));
  }
  return out;
}
export const lunges=(n=10,{fatigue=false}={})=>blocks(n,(v,r)=>{
  const side=Math.max(0,r)%2?"R":"L",val= !fatigue?side==="R"?15:5:5+10*Math.max(0,r)/(n-1);
  return {[side==="L"?"flexL":"flexR"]:80*v,valgusL:side==="L"?val:0,valgusR:side==="R"?val:0};
});
export const serves=(n=12)=>blocks(n,v=>({view:"side",extension:25*v,wristR:.6-.58*v}));
export const reaches=(n=8)=>blocks(n,v=>({reachL:170*v,reachR:150*v,wristL:.55-.5*v,wristR:.55-.5*v}));
export function jumps(n=8){
  const out=[];let t=0;
  const add=(count,fn)=>{for(let i=0;i<count;i++){out.push(frame(t,fn(i,count)));t+=50;}};
  add(12,()=>({}));
  for(let r=0;r<n;r++){
    add(8,(i,n)=>({rise:.08*Math.sin((i+1)/n*Math.PI)}));
    add(5,(i,n)=>({flexL:65*(i+1)/n,flexR:65*(i+1)/n}));
    add(5,()=>({flexL:65,flexR:65}));
    add(8,(i,n)=>({flexL:65*(1-(i+1)/n),flexR:65*(1-(i+1)/n)}));add(10,()=>({}));
  }
  return out;
}
export function gait(seconds=30,spm=170){
  const out=[],period=120000/spm;
  for(let t=0;t<=seconds*1000;t+=1000/60){
    out.push(frame(t,{view:"side",ankleL:.04*(1-Math.cos(2*Math.PI*t/period)),
      ankleR:.04*(1-Math.cos(2*Math.PI*t/period+Math.PI))}));
    out.at(-1).lm[29].x=.55;out.at(-1).lm[30].x=.55;
  }
  return out;
}
export function balances(){
  const out=[];let t=0;
  for(const side of ["L","R"]){
    for(let i=0;i<10;i++,t+=50)out.push(frame(t));
    for(let i=0;i<75;i++,t+=50)out.push(frame(t,{[side==="L"?"ankleR":"ankleL"]:.06}));
  }
  for(let i=0;i<10;i++,t+=50)out.push(frame(t));
  return out;
}
export function hold(view="front"){return Array.from({length:125},(_,i)=>frame(i*50,{view}));}

