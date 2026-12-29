// Run with node tests/hd-foley.cjs. Verify the actual shipped WAV with an
// isolated, offline Web Audio mix. No public rooms, real user data or devices.
const {chromium}=require("playwright-core"),path=require("node:path"),assert=require("node:assert/strict");
async function examine(){
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  const d=DetailAudio;
  const data=await(await fetch("/assets/foley.pack")).blob();
  const view=new DataView(await data.slice(0,4).arrayBuffer()),start=4+view.getUint32(0,true);
  const meta=JSON.parse(await data.slice(4,start).text());
  window.GameAssets={effectsHD:{...meta,audio:data.slice(start,data.size,"audio/wav")}};
  const clips=Object.entries(meta.clips);
  const reads=[],events=[],pans=[],osc=[];
  let now=0,standardClips=0;
  function graph(){
    const ctx=audioCtx=new OfflineAudioContext(2,48000*3,48000);
    Object.defineProperties(ctx,{state:{value:"running"},currentTime:{get:()=>now}});
    const read=ctx.decodeAudioData.bind(ctx);
    ctx.decodeAudioData=(raw,ok,fail)=>{
      reads.push(raw.byteLength);return read(raw,ok,fail);
    };
    const create=ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource=()=>{
      const src=create(),play=src.start.bind(src);
      src.start=(when,offset,length)=>{
        if(Math.abs(src.buffer.duration-meta.duration)<.005){
          const key=clips.find(([,takes])=>takes.some(([t])=>Math.abs(t-offset)<.001))?.[0];
          check(key,"mismatched offset "+offset);
          check(length>0&&offset+length<=src.buffer.duration+.001,"clip bounds");
          events.push({when,key,rate:src.playbackRate.value});
        }else if(length>0&&offset>=0&&offset+length<=src.buffer.duration+.001){
          standardClips++;
        }
        play(when,offset,length);
      };
      return src;
    };
    const stereo=ctx.createStereoPanner.bind(ctx);
    ctx.createStereoPanner=()=>{const pan=stereo();pans.push(pan);return pan};
    const createOsc=ctx.createOscillator.bind(ctx);
    ctx.createOscillator=()=>{const o=createOsc();osc.push(o);return o};
    d.output(ctx,"motion");
    return ctx;
  }
  async function loaded(){
    for(let i=0;i<160;i++){
      if(d.hdReady&&d.cue("step")){d.reset();events.length=0;return}
      await new Promise(r=>setTimeout(r,15));
    }
    throw Error("HD sprite did not decode");
  }
  currentBase="home";
  soundOn=true;G.phase="seekPhase";G.mode="hide";paused=false;
  playerPos.set(0,0,0);MESH_COLLIDERS.length=0;
  camera.matrixWorld.identity();
  Object.assign(prefs,{motionVolume:100,music:75,ambientVolume:100,battleVolume:100,listen:"phone"});
  graph();await loaded();
  for(const id of Object.keys(stationMaps)){
    d.reset();currentBase=id;
    for(let n=1;n<=7;n++){
      now+=.24;
      const begin=events.length;
      d.combat("shot"+n,null,.49,1,0);
      check(events.slice(begin).map(e=>e.key).join(",")==="pump,water",id+" jet "+n);
      d.reset();
    }
  }
  const layers=new Set(events.filter(e=>e.key==="water").map(e=>e.rate.toFixed(2)));
  check(layers.size>=7,"jet variation");
  currentBase="chronocat";
  for(const [z,material] of [[13,"wood"],[-4,"sand"],[-15,"tile"]]){
    // Sand is in the standard sprite. Wood and tile use the HD pack.
    const standard=standardClips,hd=events.length;
    d.reset();playerPos.set(0,0,z);now+=.4;d.cue("step");
    check(d.surface()===material,"chronocat surface "+z);
    if(material==="sand")check(standardClips===standard+1&&events.length===hd,"missing sand footfall");
    else check(events.length===hd+1&&events.at(-1).key===material,"chronocat step "+z);
  }
  MESH_COLLIDERS.push({minX:-1,maxX:1,minZ:-5,maxZ:-3,maxY:1,footing:"stone"});
  check(d.surface({x:0,y:1,z:-4})==="stone","pipe should override sandy ground");
  MESH_COLLIDERS.length=0;playerPos.set(0,0,0);
  const wetMesh={visible:true,geometry:{attributes:{origin:{array:[0,0,0,8]},params:{array:[.12,.16,1,1]}}}};
  d.reset();currentBase="marvelcity";
  d.atmosphere(currentBase,"storm",1,wetMesh,0);
  d.cue("step");
  check(events.at(-1).key==="splash","no wet footfall");
  playerPos.y=2;d.cue("step");
  check(events.at(-1).key==="tile","splash on overhead walkway");
  playerPos.y=0;d.atmosphere(currentBase,"storm",0,wetMesh,0);d.cue("step");
  check(events.at(-1).key==="tile","splash after clearing");
  d.reset();currentBase="home";
  d.atmosphere(currentBase,"pane",1,null,0);now+=.6;
  d.atmosphere(currentBase,"pane",1,null,0);
  check(events.at(-1).key==="splat","rain on window");
  const count=events.length;
  for(let n=0;n<8;n++)d.atmosphere("yangmei","fair",1,null,0);
  check(events.length===count,"rain at market");
  d.quiet();
  // Recorded pose stream only. No network or authoritative state updates.
  const p=new THREE.Vector3(1,1,0);
  mp.myId="a";mp.players=[{id:"a"},{id:"b"}];
  mp.remotes={b:{kid:{group:{visible:true,position:p}},hasState:true}};
  duel={hp:{a:20,b:20},buffs:{b:{3:mpHostNow()+10000}}};
  const walk=()=>{for(let i=0;i<5;i++){now+=.12;p.z+=.19;d.tick()}};
  walk();check(events.length===count,"concealed actor leaked");
  duel.buffs={};walk();
  check(events.length===count+1&&pans.at(-1).pan.value>0,"right overhead");
  const upper=events.at(-1);
  d.reset();p.set(-1,-1,0);walk();
  check(events.at(-1).rate>upper.rate&&pans.at(-1).pan.value<0,"left below");
  const moved=events.length;
  now+=.22;d.tick();now+=.22;d.tick();
  check(events.length===moved,"phantom steps");
  mp.remotes.b.jump=true;walk();check(events.length===moved,"airborne footsteps");
  duel=null;
  d.reset();
  for(let i=0;i<4;i++){now+=.4;d.cue("star",.1*i)}
  check(osc.length===4,"star combo");
  // A running jump can trigger another local step on the very next frame.
  // Treat both contacts as one, including a metal deck on a non-metal map.
  for(const id of ["harbor","marvelspace","home"]){
    d.reset();currentBase=id;now+=.5;events.length=0;
    if(id==="home")MESH_COLLIDERS.push({minX:-1,maxX:1,minZ:-1,maxZ:1,maxY:0,footing:"metal"});
    check(d.cue("land",1)&&events.length===1&&events[0].key==="metal"&&events[0].rate<.8,id+" metal strike");
    now+=.033;
    check(d.cue("step")&&events.length===1,id+" doubled up footfall");
    now+=.16;
    check(d.cue("step")&&events.length===2&&events[1].rate>.95,id+" normal stride");
    MESH_COLLIDERS.length=0;
  }
  d.reset();events.length=0;currentBase="onepiece";
  for(const footing of ["stone","metal"]){
    MESH_COLLIDERS.push({minX:-1,maxX:1,minZ:-1,maxZ:1,maxY:0,footing,softLanding:true});
    check(d.surface()===footing,"platform changed walking material");
    d.cue("land",.81);now+=.03;d.cue("step");
    check(events.length===1&&events[0].key==="wood"&&osc.at(-1).type==="sine","hard or repeated board landing");
    now+=.2;d.cue("step");
    check(events.length===2&&events[1].key===(footing==="stone"?"tile":"metal"),"missing normal step");
    MESH_COLLIDERS.length=0;
    d.reset();events.length=0;
  }
  d.cue("land",1);
  check(events.length===2&&events.every(e=>e.key==="wood"),"wood landing lost its second contact");
  d.reset();currentBase="home";
  prefs.motionVolume=0;d.apply();
  check(!d.cue("step"),"mute failed");
  prefs.motionVolume=100;d.apply();
  now=0;events.length=0;
  const live=graph();await loaded();
  check(reads.filter(n=>n===data.size-start).length===1,"duplicated HD decode");
  // Worst-case nearby mix with bass transient, casing tail, shots and footsteps.
  d.combat("boom",{x:1,y:0,z:0},.8,1,0);
  d.combat("pass",{x:-1,y:0,z:0},.26,1,0);
  d.combat("splash",null,.3,1,0,"metal");
  d.combat("shot7",null,.49,1,0);
  d.combat("shot1",{x:1,y:0,z:0},.35,1,0);
  d.cue("land",1);
  for(let i=0;i<20;i++){now+=.017;d.cue("step")}
  check(events.length<=12&&events.some(e=>e.key==="boom")&&events.some(e=>e.key==="debris"),"mix and cap");
  const out=await live.startRendering(),stats=[];
  for(let i=0;i<2;i++){
    const pcm=out.getChannelData(i);let sum=0,peak=0;
    for(const x of pcm){sum+=x*x;peak=Math.max(peak,Math.abs(x))}
    const rms=Math.sqrt(sum/pcm.length);
    check(peak>.07&&peak<1&&rms>.003,"invalid signal "+peak+"/"+rms);
    stats.push({peak:peak.toFixed(3),rms:rms.toFixed(4)});
  }
  return {maps:Object.keys(stationMaps).length,takes:clips.flatMap(row=>row[1]).length,stats};
}
async function main(){
  const b=await chromium.launch({channel:"msedge",args:["--mute-audio","--disable-background-networking"]});
  try{
    const p=await b.newPage({viewport:{width:320,height:500},isMobile:true,hasTouch:true,serviceWorkers:"block"});
    const html=require("./partial-lobby.cjs")().replaceAll("new THREE.WebGLRenderer(","new window.NoGpu("),errors=[];
    p.on("pageerror",err=>errors.push(err.message));
    await p.addInitScript(()=>{
      window.NoGpu=class{constructor(){this.domElement=document.createElement("canvas");this.shadowMap={}} setPixelRatio(){} setSize(){} render(){}};
      window.WebSocket=class{constructor(){this.readyState=3}close(){}};
      const raf=requestAnimationFrame.bind(window);
      window.requestAnimationFrame=f=>f.name==="animate"?0:raf(f);
    });
    await p.route("**/*",r=>{
      if(r.request().url()==="https://localhost/")return r.fulfill({contentType:"text/html",body:html});
      if(r.request().url()==="https://localhost/assets/foley.pack")return r.fulfill({path:path.resolve(__dirname,"../assets/foley.pack")});
      return r.abort();
    });
    await p.goto("https://localhost/");
    await p.addScriptTag({path:path.resolve(__dirname,"../detail-audio.js")});
    const result=await p.evaluate(examine);
    assert.equal(result.maps,20);assert.equal(result.takes,34);assert.deepEqual(errors,[]);
    console.log("PASS HD foley, all weapons, elevation and cloak, wet footsteps, window, star combo, reuse and stereo peak",JSON.stringify(result));
  }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
