// node tests/server-performance.cjs [--load]
// No external brokers, production credentials, public rooms or player database.
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const {setTimeout:wait}=require('node:timers/promises')
const {hostMetrics}=require('../server/records.cjs')

// Run the actual room receiver with one clock tick for several inputs. The
// second packet might arrive over the other route after a newer position.
function orderingAndHealth(){
  const fs=require('node:fs'),vm=require('node:vm')
  const read=name=>fs.readFileSync(__dirname+'/../server/'+name,'utf8')
  for(const battle of [true,false]){
    const moves=[],mp={players:[{id:'p'}],foundIds:{}}
    const ctx={window:{addEventListener(){}},mp,performance:{now:()=>0},Date:{now:()=>1000},
      G:{multi:true},duel:battle?{}:null,ROOM:{x:16,z:16,h:8},setInterval(){},
      mpUnpackPlay:e=>e,mpHostHandle:m=>moves.push([m.x,m.tick])}
    vm.runInNewContext(read('room.js'),ctx)
    const room=ctx.window.pcRoom('9999',()=>{},()=>{})
    const send=(seq,x,tick)=>room.packet('p',JSON.stringify({from:'p',mid:'p-'+seq,
      msg:{type:'state',x,y:0,z:0,face:0,tick}}))
    send(1,1,1000)
    send(3,3,1000)
    send(2,2,999)
    send(3,3,1000)
    send(4,4,1001)
    assert.deepEqual(moves,[[1,1000],[3,1001],[4,1002]])
  }
  const source=read('controller.js')
  const status={cadence:{hz:40}},room={api:{status:()=>status},pulse:1000}
  const stats=vm.runInNewContext(source.slice(source.indexOf('function stats(){'),source.indexOf('window.pcStatus=stats;'))+';stats',
    {rooms:new Map([['a',room]]),runs:{status:()=>[]},routes:[],links:new Map(),startup:{},spare:null,results:[],Date:{now:()=>5000}})
  assert.equal(stats().rooms[0].cadence,null)
  room.pulse=4500
  assert.equal(stats().rooms[0].cadence.hz,40)
  console.log('PASS both modes reject reordered input, preserve same-ms order and suppress stale room Hz')
}
orderingAndHealth()

async function basics(){
  const fake=new EventEmitter()
  let cpu=0
  fake.newBrowserCDPSession=async()=>({send:async()=>({processInfo:[
    {id:1,type:'browser',cpuTime:cpu/5},{id:2,type:'renderer',cpuTime:cpu}]})})
  const sample=hostMetrics(fake)
  try{
    assert.equal((await sample()).cpu.edgePct,null)
    await wait(50)
    // Deliberately block this test process only. The p95 can miss one long stall.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,80)
    await wait(30)
    cpu=.05
    const {cpu:load,memory,eventLoop}=await sample()
    for(const v of [load.nodePct,load.systemPct,load.busiestCorePct,eventLoop.p95Ms])
      assert(Number.isFinite(v)&&v>=0)
    assert(load.systemPct>=0&&load.busiestCorePct>=load.systemPct&&load.busiestCorePct<=100)
    assert(load.edgePct>load.busiestRendererPct&&load.busiestRendererPct>0)
    assert(memory.nodeRssMiB>0&&memory.totalMiB>=memory.freeMiB)
    assert(eventLoop.maxMs>=45,JSON.stringify(eventLoop))
    console.log('PASS cpu, memory, event loop stall, per-renderer CPU')
  }finally{fake.emit('disconnected')}
}

// Use the headless server's actual game frames, bot AI, packet decoder, collision
// geometry and simulation timer. Two scripted humans per room, no WebRTC cost.
async function start({code,bots}){
  let packets=0,seq=0
  const api=pcRoom(code,()=>packets++,()=>{})
  const humans=['p1','p2']
  for(const id of humans)await api.join(id,id,null,'taipei',true,true,true,{battle:true,locked:true},true)
  for(let i=0;i<bots;i++)mpAddBot(i+2)
  mpSetSeekerIds(mp.players.filter((_,i)=>i%2===0).map(p=>p.id))
  mpHostStart()
  if(!duel||!G.multi||currentBase!=='taipei'||Object.keys(mp.botStates).length!==bots)throw Error('room setup')
  if('cadence' in api.listing(true))throw Error('leaked operator diagnostics')
  window.readRoom=()=>({...api.status(),packets,seq,ready:duel.started})
  setInterval(()=>{
    if(!duelReady())return
    seq++
    for(const id of humans){
      const [x,z]=duel.starts[id]
      const msg={type:'state',at:duel.at,from:id,tick:Date.now(),x:x+.4*Math.sin(seq/5),y:0,z,face:0,run:1}
      api.packet(id,mpEncodePlay({from:id,mid:id+'-'+seq,msg}),true)
    }
  },50)
}

async function load(){
  const {boot}=require('../server/run.cjs')
  const {testKey,namespace}=require('./room-rematch.cjs')
  const {browser,page,errors}=await boot({testKey,namespace,brokers:[]})
  const sample=hostMetrics(browser)
  try{
    await page.waitForFunction(()=>pcStatus().startup.standby==='ready')
    for(const [rooms,bots] of [[1,0],[1,6],[4,0],[4,6]]){
      const frames=[]
      for(let i=0;i<rooms;i++){
        const code=String(9000+i)
        const handle=await page.evaluateHandle(code=>{
          const f=document.createElement('iframe')
          f.className='bench'
          f.src='https://duomaomao-'+code+'.test/'
          document.body.append(f)
          return f
        },code)
        const f=await handle.contentFrame()
        // A cross-origin frame below the fold may never get a rendering callback.
        await f.waitForFunction(()=>window.gameReady,null,{polling:100})
        frames.push(f)
      }
      await Promise.all(frames.map((f,i)=>f.evaluate(start,{code:String(9000+i),bots})))
      await Promise.all(frames.map(f=>f.waitForFunction(()=>readRoom().ready,null,{polling:100})))
      await sample()
      for(let i=0;i<2;i++){
        await wait(3050)
        const {cpu,eventLoop,memory}=await sample()
        const rows=await Promise.all(frames.map(f=>f.evaluate(()=>readRoom())))
        for(const r of rows){
          const c=r.cadence
          assert(r.bots===bots&&r.people===2&&r.seq>0&&r.packets>0&&r.ready)
          assert(c.samples>0&&c.hz>0&&c.targetHz===40&&c.gapP95Ms<=c.gapMaxMs&&c.workP95Ms<=c.workMaxMs)
        }
        console.log(JSON.stringify({rooms,bots,cpu,eventLoop,memory,perRoom:rows.map(r=>r.cadence)}))
      }
      await page.evaluate(()=>document.querySelectorAll('.bench').forEach(f=>f.remove()))
    }
    assert.deepEqual(errors,[])
    console.log('PASS 1/4 rooms, 0/6 AI per room, headless Taipei battle')
  }finally{await browser.close()}
}
basics().then(()=>process.argv.includes('--load')&&load()).catch(e=>{console.error(e);process.exitCode=1})
