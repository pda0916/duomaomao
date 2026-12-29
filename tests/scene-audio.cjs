// node tests/scene-audio.cjs — deterministic mixer checks. tests/weather.cjs exercises real decoding.
const fs=require("node:fs"), vm=require("node:vm"), assert=require("node:assert/strict");
const read=name=>fs.readFileSync(require.resolve("../"+name+".js"),"utf8");
const w={},scene=read("scene-audio"),data=read("scene-bank").replaceAll("\r\n","\n");
const env=vm.createContext({window:w,atob});
vm.runInContext(data,env);
vm.runInContext("Math.random=()=>.5",env);
vm.runInContext(scene.replace("window.SceneAudio={","window.SceneAudio={maps,"),env);
const mixer=w.SceneAudio;
assert.equal(Object.keys(mixer.maps).length,20);
assert.deepEqual(Object.keys(mixer.maps).sort(),Object.keys(w.SceneBank).sort());
for(const [id,map] of Object.entries(mixer.maps)){
  assert(data.includes("// "+Object.keys(map).join(", ")+"\n  "+id+":"),id+" sprite order");
}
const voices=[],pending=[];
let decodes=0;
function param(){return {setTargetAtTime(v){assert(Number.isFinite(v));this.value=v}}}
function node(){return {connect(other){this.next=other},disconnect(){this.next=null}}}
const ctx={
  currentTime:0, destination:{},
  decodeAudioData(bytes,done){assert(bytes.byteLength>30000);decodes++;pending.push(done)},
  createGain(){return {...node(),gain:param()}},
  createStereoPanner(){return {...node(),pan:param()}},
  createDelay(){return {...node(),delayTime:{}}},
  createBufferSource(){return {...node(),
    start(t,offset){this.slot=offset/5;this.end=t+4.98;voices.push(this)},
    stop(){this.done=true;this.onended()}
  }}
};
let id="office2";
function tick(t,x=0,z=0,side=1,weather=0,finale=-1){
  ctx.currentTime=t;
  mixer.tick(id,ctx,{x,z,y:1},[side,0,0],weather,finale);
}
tick(0);tick(.5);
assert.equal(decodes,1);
pending.shift()("office");
tick(1);tick(3);
assert.equal(voices.length,1);
const voice=voices[0],gain=voice.next.gain,pan=voice.next.next.pan,normal=gain.value;
assert.equal(voice.slot,0);
assert(pan.value<0);
tick(3.2,0,0,-1,1);
assert(pan.value>0 && gain.value<normal);
tick(3.4,6,0);
assert(gain.value<normal*.6);
mixer.combat(ctx);
assert(mixer.volume(ctx)<.3);
tick(4);assert(mixer.volume(ctx)>.3 && mixer.volume(ctx)<1);
tick(5);assert.equal(mixer.volume(ctx),1);
id="onepiece";tick(6);
assert(voice.done);
id="taipei";tick(7);
pending.pop()("taipei");pending.pop()("stale");
tick(8);tick(10);
assert.equal(voices.at(-1).buffer,"taipei");
assert.notEqual(voices.at(-1).slot,4);
tick(11,0,0,1,0,0);
assert.equal(voices.at(-1).slot,4);
assert.equal(voices.filter(v=>!v.done).length,2);
mixer.stop();
assert(voices.every(v=>v.done));
delete ctx.createStereoPanner;
tick(20);tick(23,0,0,1,0,60);
assert.notEqual(voices.at(-1).slot,4);
assert.equal(decodes,3);
mixer.stop();
console.log("PASS 20 banks, pan, distance, weather, combat recovery, map changes, mute, finale and mono fallback");
// Walk the center of each map for three simulated minutes using seeded choices.
// Even a heavy firefight must leave the mixer bounded and reuse the current bank.
vm.runInContext("let seed=73; Math.random=()=>((seed=seed*16807%2147483647)/2147483647)",env);
let count=0;
for(id of Object.keys(mixer.maps)){
  const first=voices.length;
  tick(0);
  pending.pop()(id);
  for(let i=1;i<1800;i++){
    const t=i/10;
    for(const v of voices.slice(first))if(!v.done&&v.end<=t)v.stop();
    tick(t,Math.sin(t/4),Math.sin(t/8),Math.cos(t/3),Math.sin(t/12)**2,t-120);
    if(i%15===0)mixer.combat(ctx);
    const active=voices.slice(first).filter(v=>!v.done);
    assert(active.length<=2,id+" exceeded budget");
    if(id==="taipei"&&t<120)assert(!active.some(v=>v.slot===4));
  }
  const used=new Set(voices.slice(first).map(v=>v.slot));
  assert.equal(used.size,Object.keys(mixer.maps[id]).length,id+" missing cues "+[...used]);
  count+=used.size;
  mixer.stop();
}
assert.equal(count,64);
assert.equal(decodes,23);
console.log("PASS 20 simulated three-minute rounds, all 64 cues, at most two new sources at once");

// Exercise the full Web Audio path separately, including the compact local
// buffers, central ambience bus, low-pass filters and moving sound sources.
const output={},events=[],samples=[];
let obstruction=0,probes=0;
w.DetailAudio={
  output(context,name){assert.equal(context,ctx);assert.equal(name,"ambient");return output},
  occlusion(x,y,z){
    assert([x,y,z].every(Number.isFinite));probes++;
    return obstruction;
  }
};
ctx.createStereoPanner=()=>({...node(),pan:param()});
ctx.createBiquadFilter=()=>({...node(),frequency:param(),Q:{}});
ctx.createBuffer=(channels,n,hz)=>{
  assert.equal(channels,1);
  const data=new Float32Array(n);
  samples.push(data);
  return {duration:n/hz,getChannelData(){return data}};
};
ctx.createBufferSource=()=>({...node(),playbackRate:{value:1},
  start(now,offset,length){
    this.end=this.loop?Infinity:now+(length||this.buffer.duration/this.playbackRate.value);
    this.kind=this.loop?"bed":length?"clip":"accent";
    this.slot=offset/5;
    events.push(this);
    let dest=this;
    while(dest.next)dest=dest.next;
    assert.equal(dest,output,"scene audio bypassed ambience bus");
  },
  stop(){assert(!this.done);this.done=true;this.onended()}
});
let accents=0,beds=0;
for(id of Object.keys(mixer.maps)){
  events.length=samples.length=probes=0;
  tick(0);
  pending.shift()(id);
  const buffers=samples.length;
  const hasBed=!["yangmei","mugen","onepiece"].includes(id);
  assert.equal(buffers,hasBed?2:1,id+" duplicated a base loop");
  for(const data of samples){
    assert(data.every(v=>Number.isFinite(v)&&Math.abs(v)<1),id+" clipping");
    assert(data.some(v=>Math.abs(v)>.1),id+" silence");
  }
  for(let i=1;i<1800;i++){
    const t=i/10;
    for(const v of events)if(!v.done&&v.end<=t)v.stop();
    obstruction=i%25<13?0:1;
    tick(t,0,0,Math.cos(t),Math.sin(t/12)**2,t-120);
    assert.equal(samples.length,buffers,"unexpected mid-game synthesis");
    const playing=events.filter(v=>!v.done);
    assert(playing.filter(v=>!v.loop).length<=2,id+" event voice budget");
    for(const v of playing){
      if(v.loop)continue;
      assert([16000,1200].includes(v.next.frequency.value),id+" wall filter");
      if(id==="taipei"&&t<120)assert.notEqual(v.slot,4);
    }
  }
  const foley=events.filter(v=>v.kind==="accent");
  assert(foley.length>=2,id+" accent starvation");
  assert(new Set(foley.map(v=>v.playbackRate.value)).size>1,id+" variation");
  assert(probes>0&&probes<1000,id+" occlusion sampling rate");
  assert.equal(events.filter(v=>v.kind==="bed").length,+hasBed);
  assert.equal(new Set(events.filter(v=>v.kind==="clip").map(v=>v.slot)).size,
    Object.keys(mixer.maps[id]).length,id+" details masked existing cues");
  accents+=foley.length;
  beds+=+hasBed;
  mixer.stop();
  assert(events.every(v=>v.done&&!v.next),id+" leaked voice");
}
assert.equal(beds,17);
console.log("PASS",beds,"local beds,",accents,"incidents, preserved speech and finale, wall filters, variation and cleanup");
