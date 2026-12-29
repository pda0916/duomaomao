// node tests/acoustics.cjs — deterministic Web Audio routing and timing, no network.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const nodes=[],voices=[];
function param(value=0){
  return {value,cancelScheduledValues(){},setTargetAtTime(n){assert(Number.isFinite(n));this.value=n}};
}
function node(kind,params={}){
  const item={kind,out:[],connect(n){this.out.push(n)},disconnect(){this.out.length=0},...params};
  nodes.push(item);return item;
}
const ctx={
  state:"running",currentTime:0,destination:node("master"),
  createDynamicsCompressor:()=>node("compressor",{threshold:{},knee:{},ratio:{},attack:{},release:{}}),
  createGain:()=>node("gain",{gain:param(1)}),
  createBiquadFilter:()=>node("filter",{frequency:param(),gain:param(),Q:{},detune:param()}),
  createStereoPanner:()=>node("pan",{pan:param()}),
  createDelay:()=>node("delay",{delayTime:param()}),
  createBufferSource:()=>node("source",{playbackRate:param(1),detune:param(),
    start(at){this.at=at;voices.push(this)},stop(){this.onended()}}),
  decodeAudioData(raw,done){done({duration:raw.byteLength>1?14.124:25})}
};
const game={window:{SceneBank:{}},atob,audioCtx:ctx,soundOn:true,paused:false,document:{hidden:false},
  prefs:{},currentBase:"home",playerPos:{x:0,y:1,z:0},MESH_COLLIDERS:[],
  camera:{matrixWorld:{elements:[1,0,0]}}};
const env=vm.createContext(game);
vm.runInContext('Math.random=()=>.5',env);
for(const f of ["scene-audio","detail-audio"]){
  vm.runInContext(fs.readFileSync(require.resolve("../"+f+".js"),"utf8"),env);
}
const {SceneAudio:s,DetailAudio:d}=game.window;
const tick=(t,p=game.playerPos,side=1)=>{
  ctx.currentTime=t;s.tick(game.currentBase,ctx,p,[side,0,0],0,-1);
};
const names="home office2 park canyon yangmei market taipei harbor bunker chronocat marvelhq marvelcity marvelspace vale onepiece budokai sanctuary hunter mugen infinity".split(" ");
const routes=new Set(),ambient=d.output(ctx,"ambient");
for(const id of names){
  game.currentBase=id;
  game.window.SceneBank[id]="AA==";
  const active=nodes.length;
  tick(0);tick(1.2);
  const taps=nodes.slice(active).filter(n=>n.kind==="delay");
  assert.equal(taps.length,2,id);
  const a=taps[0].delayTime.value,b=taps[1].delayTime.value;
  assert(a>0&&a<b&&b<.25);
  routes.add(a);
  for(const [i,tap] of taps.entries()){
    const wet=tap.out[0],pan=wet.out[0];
    assert(wet.gain.value>0&&wet.gain.value<=.2);
    assert.equal(Math.sign(pan.pan.value),i?1:-1);
    assert.equal(pan.out[0].out[0],ambient,"must respect scene ducking and volume");
  }
  const filter=voices.at(-1).out[0],gain=filter.out[0],send=gain.out[0];
  assert(filter.detune.value<=0&&send.gain.value>0);
  if(id==="office2"){
    const near=filter.detune.value,wet=send.gain.value;
    tick(1.4,{x:0,y:1,z:4});
    assert(filter.detune.value<near&&send.gain.value>wet,"distant perspective");
    const front=filter.detune.value;
    tick(1.6,{x:0,y:1,z:4},-1);
    assert(filter.detune.value<front,"head shadow");
  }
  if(id==="marvelcity")assert(voices.at(-1).detune.value>0,"approaching siren");
  s.stop();
  assert(nodes.slice(active).every(n=>n.out.length===0),id+" graph leaked");
}
assert.equal(routes.size,20);
for(let i=1;i<=7;i++){
  d.reset();
  const key="shot"+i,n=voices.length;
  for(let j=0;j<15;j++)d.combat(key,{x:3,z:0},.24,1,0);
  assert.equal(voices.length,n+1,"remote burst cooldown");
  const near=voices.at(-1);
  assert(near.out[0].out[0].out[0].pan.value>0);
  d.combat(key,null,.49,1,0);
  assert.equal(voices.length,n+2,"local shot blocked by remote");
  ctx.currentTime+=.2;
  d.combat(key,{x:-10,z:0},.12,1,.8);
  const far=voices.at(-1);
  assert(far.out[0].frequency.value<near.out[0].frequency.value&&far.out[0].out[0].out[0].pan.value<0);
  assert(far.at-near.at>.2);
}
d.reset();
const n=voices.length;
for(let i=0;i<15;i++){ctx.currentTime+=.25;d.combat("shot3",{x:2,z:0},.24,1,0)}
assert.equal(voices.length,n+7,"preserve local sound slots");
d.reset();
game.prefs.battleVolume=0;
d.apply();
assert.equal(d.output(ctx,"battle").gain.value,0);
d.combat("shot4",null,.49,1,0);
assert.equal(voices.length,n+7);
game.prefs.battleVolume=40;
d.apply();
assert.equal(d.output(ctx,"battle").gain.value,.4);
console.log("PASS 20 distinct stereo returns, ambience duck path, distance, head shadow, Doppler, cleanup, 7 local and remote pumps, combat caps and mute");
