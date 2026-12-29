// Replay identical paths through the shipped receive and render code, without
// a GPU or network. Compare with: node tests/remote-playout.cjs --compare f608791
const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm')
const {execFileSync}=require('node:child_process')
const cwd=__dirname+'/..'
const source=fs.readFileSync(cwd+'/index.html','utf8')
function section(src,a,b){
  const start=src.indexOf(a),end=src.indexOf(b,start+1)
  assert(start>=0&&end>start,a)
  return src.slice(start,end)
}
function client(src,hide=false){
  const noop=()=>{},p={x:0,y:0,z:0,set(x,y,z){Object.assign(this,{x,y,z})}}
  const r={x:0,y:0,z:0,hasState:false,climb:false,role:'hider',
    kid:{group:{position:p,rotation:{y:0,set:noop},scale:{x:1,setScalar:noop}}},label:{},walk:0}
  const mp={lastStart:{round:3},myId:'b',remotes:{a:r},players:[{id:'a'},{id:'b'}],
    transport:'central',phase:'seekPhase',foundIds:{},lastStates:{},stateAcc:0}
  let now=0
  const ctx={mp,performance:{now:()=>now},G:{phase:'seekPhase',multi:true},playerPos:p,POSES:[0],
    duel:hide?null:{hp:{a:20},revive:{}},currentBase:'market',mpIsSeekerId:()=>false,mpEnsureRemote:()=>r,
    mpWatchRoute:noop,faceTowards:noop,animateKid:noop,mapSpeedMul:()=>1.7,battleOnly:()=>true,
    clamp:(v,l,h)=>Math.max(l,Math.min(h,v)),MESH_COLLIDERS:[],SIZE_RATIO:1,HIDDEN_SCALE:1,
    CLING_GAP:.1,mpAdoptSeekers:noop,pcSession:null}
  const code=section(src,'function battleMotionLead(','// 專用伺服器沒有自身角色')+'}\n'+
    section(src,'function mpMotionSample(','/* ---- 收到訊息（客人')+
    '\n;({mpApplyState,mpUpdateRemotes,stats:typeof mpNetworkStats==="function"?mpNetworkStats:null,'+
    'observe:typeof mpObserveMove==="function"?mpObserveMove:null})'
  const api=vm.runInNewContext(code,ctx)
  return {p,r,mp,ctx,api,frame(t,dt){now=t;api.mpUpdateRemotes(dt)},
    send(t,tick,x,run=1,extras={}){
      now=t;return api.mpApplyState('a',{x,y:0,z:0,face:0,run,tick:100000+tick,...extras})
    }}
}
// Synthetic one-way delay to the viewer, independent of route or radio type.
// Each trace has the same 3.4 m/s sprint. No change in the source packet rate.
const cases=[
  ['steady',50,10,2],['variable',50,45,27],['bursty',50,70,60],
  ['relay',75,145,68],['reorder',50,35,8],['pause',50,35,12],['bots',100,55,18],
  ['highRTT',75,298,2],['pathChange',50,25,5]
]
function replay(src,[name,period,base,jitter],fps=60){
  const c=client(src),packets=[]
  let seed=777
  for(let t=0;t<=16000;t+=period){
    const n=Math.imul(1664525,seed)+1013904223
    seed=n>>>0
    let d=base+jitter*(seed/2147483648-1)
    if(name==='bursty'&&t%1550<160)d+=130
    if(name==='pause'&&t>=6500&&t<7200)continue
    if(name==='reorder'&&t%550===0)d+=185
    if(name==='relay'&&t%1200===0)d+=240
    if(name==='pathChange'&&t>=4500&&t<10000)d+=180
    packets.push({t,arrival:t+d})
  }
  packets.sort((a,b)=>a.arrival-b.arrival)
  const steps=[],lags=[],errors=[],speed=3.4
  let last=0,back=0,stalled=0,spikes=0,latest=-1
  for(let i=0;i<=fps*16;i++){
    const now=i*1000/fps
    while(packets.length&&packets[0].arrival<=now){
      const {t,arrival}=packets.shift()
      c.send(arrival,t,t*speed/1000)
      latest=Math.max(t,latest)
      assert.equal(c.r.x,latest*speed/1000,'raw coordinate after reordered delivery')
    }
    c.frame(now,1/fps)
    const step=c.p.x-last
    if(i>fps){
      assert.equal(c.r.x,latest*speed/1000,'display changed raw coordinate')
      if(step<-.001)back++
      if(step<speed/fps*.1)stalled++
      if(step>speed/fps*1.75)spikes++
      steps.push(Math.abs(step)*100)
      errors.push(Math.abs(step-speed/fps)*100)
      lags.push(now-c.p.x/speed*1000)
    }
    last=c.p.x
  }
  function pct(a,n){return +a.sort((a,b)=>a-b)[Math.floor((a.length-1)*n)].toFixed(2)}
  const stats=c.api.stats?.()
  return {name,fps,lagMs:pct(lags,.5),p95ms:pct(lags,.95),stepErr95cm:pct(errors,.95),
    maxCm:pct(steps,1),spikes,stalled,back,bufferMs:stats?.bufferMs??'-'}
}
const compare=process.argv.indexOf('--compare')
const old=compare<0?null:execFileSync('git',['show',process.argv[compare+1]+':index.html'],{cwd,encoding:'utf8',maxBuffer:8e6})
const results=cases.map(profile=>replay(source,profile))
if(old){
  console.log('Previous code');console.table(cases.map(profile=>replay(old,profile)))
  const fixed=source.replace(/q\.buffer=clamp\(.+/,'q.buffer=100;')
  assert.notEqual(fixed,source)
  console.log('Fixed 100 ms');console.table(cases.map(profile=>replay(fixed,profile)))
}
console.log('Adaptive')
console.table(results)
if(process.argv.includes('--baseline'))process.exit(0)
for(const fps of [30,60,120]){
  for(const profile of cases){
    const r=replay(source,profile,fps)
    assert.equal(r.back,0,JSON.stringify(r))
    assert(r.maxCm<=1200/fps+.01,JSON.stringify(r))
    if(profile[0]==='steady')assert(r.lagMs<=75&&!r.stalled&&!r.spikes,JSON.stringify(r))
    if(['bursty','relay'].includes(r.name))assert(r.maxCm<=550/fps&&r.stalled<=3,JSON.stringify(r))
  }
}
// No UI state can replace the referee's raw position. A player holding still
// during an outage should stop advancing, then converge at a bounded speed.
for(const hide of [false,true]){
  const c=client(source,hide)
  c.send(0,0,0)
  c.send(50,50,.15)
  for(let f=3;f<=60;f++)c.frame(f*1000/60,1/60)
  const held=c.p.x
  assert(held>=.15&&held<=.15+3*.17+.001)
  c.frame(1550,1/60)
  assert(Math.abs(c.p.x-held)<.001)
  c.send(1700,25,.075)
  assert.equal(c.r.x,.15,'delayed sample after a long pause')
  c.send(1750,1750,5.25,0)
  c.frame(1751,1/60)
  assert(c.p.x-held<.15&&c.r.x===5.25)
  for(let f=1;f<=90;f++)c.frame(1751+f*1000/60,1/60)
  assert(Math.abs(c.p.x-5.25)<.001)
  c.send(3300,3300,5.35,1,{teleport:true,y:1})
  assert.equal(c.p.x,5.35);assert.equal(c.p.y,1)
  c.send(3350,3350,-14)
  assert.equal(c.p.x,-14);assert.equal(c.r.playout.samples.length,1)
  c.send(3390,3390,-13.9,1,{teleport:true})
  c.frame(3600,1/60)
  assert.equal(c.p.x,-13.9,'no prediction through even a small teleport')
  c.r.reviveTick=103400;c.r.motion=c.r.playout=null
  assert.equal(c.send(3610,3375,1),false)
  assert.equal(c.r.playout,null)
  c.send(3611,3401,-14)
  assert.equal(c.r.playout.samples.length,1)
  assert.equal(c.api.stats().gaps,null)
  c.api.observe('~pc-300')
  assert.equal(c.api.stats().gaps,null)
  const packet=(slot,n)=>c.api.observe('~pc-'+(0xe0000000+slot*0x1000000+n))
  packet(15,10);packet(0,5);packet(15,13);packet(0,6)
  assert.equal(c.api.stats().gaps,2)
  packet(15,12);packet(15,12)
  assert.equal(c.api.stats().gaps,1)
  packet(15,11)
  assert.equal(c.api.stats().gaps,0)
  packet(1,0xffffff);packet(1,1);packet(1,0)
  assert.equal(c.api.stats().gaps,0)
}
const host=client(source)
host.mp.isHost=true
host.send(0,0,0);host.send(50,50,.16)
assert.equal(host.r.x,.16);assert.equal(host.r.playout,undefined)
console.log('PASS raw server coordinates, stop, 30/60/120 Hz, bounded recovery, warp, stale moves and sequence gap repairs')
