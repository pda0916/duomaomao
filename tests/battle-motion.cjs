// Two offline mobile clients. Run node tests/battle-motion.cjs [index.html].
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const run=require('./grenade.cjs')

function setup({at}){
  return {
    battle(){mp.battle=true},
    sample({speed,spacing,miss,jitter=0}){
      at(3000)
      const r=mp.remotes.a,g=r.kid.group,epoch=duel.at+3000
      r.motion=null;r.hasState=false;r.climb=false;r.found=false
      const start=-4,obstacles=MESH_COLLIDERS
      // A straight, unobstructed sprint for the timing cases.
      MESH_COLLIDERS=[]
      let now=0,last=start,maxStep=0,reversed=0,slow=0,error=0,expected=start,updates=0
      Object.defineProperty(performance,'now',{value:()=>now,configurable:true})
      function move(t,x,run=1){
        const row=['a',x,0,0,0,run,0,0,'U',epoch+t]
        mpDispatch({type:'battleMoves',at:duel.at,rows:[row]},'a')
      }
      try{
        const pending=[]
        for(let i=0;i*spacing<=2100;i++){
          if(i*spacing>=400&&i*spacing<400+miss*spacing)continue
          pending.push({tick:i*spacing,arrival:i*spacing+(i%2?jitter:0)})
        }
        for(let f=0;f<=126;f++){
          now=f*1000/60
          while(pending.length&&pending[0].arrival<=now+.001){
            const {tick}=pending.shift()
            expected=start+speed*tick/1000
            move(tick,expected);updates++
          }
          mpUpdateRemotes(1/60)
          if(Math.abs(r.x-expected)>1e-6||duelPos('a').x!==r.x)throw Error('Changed game coordinates')
          const step=g.position.x-last
          if(f>=15){
            if(step<-.001)reversed++
            if(step<speed/600)slow++
            maxStep=Math.max(maxStep,step)
            error=Math.max(error,Math.abs(g.position.x-start-speed*now/1000))
          }
          last=g.position.x
        }
        const predicted=r.motion.vx
        move(2150,expected,0)
        move(2050,expected-.5)
        if(r.x!==expected||r.motion.vx)throw Error('Stale move displaced a stopped player')
        for(let i=0;i<15;i++){now+=1000/60;mpUpdateRemotes(1/60)}
        if(Math.abs(g.position.x-r.x)>.002)throw Error('Stop did not settle')
        move(2200,expected-.15)
        if(!(r.motion.vx<0))throw Error('Incorrect direction after reversal')
        move(2250,expected-.15)
        if(r.motion.vx)throw Error('Continued moving into wall')
        return {speed,spacing,miss,jitter,updates,reversed,slow,maxStep:+maxStep.toFixed(3),error:+error.toFixed(3),predicted:+predicted.toFixed(2)}
      }finally{delete performance.now;MESH_COLLIDERS=obstacles}
    },
    wall(){
      const saved=MESH_COLLIDERS
      const edge=1+.10*SIZE_RATIO
      try{
        MESH_COLLIDERS=[{minX:-1,maxX:1,minZ:-1,maxZ:1,minY:0,maxY:.8}]
        for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
          const pos={x:(edge+.3)*dx,z:(edge+.3)*dz,y:0}
          const velocity={vx:-dx*3,vz:-dz*3}
          if(Math.abs(battleLeadLimit(pos,velocity)-.1)>1e-6)return false
          if(battleLeadLimit(pos,{vx:dx*3,vz:dz*3})!==.18)return false
          if(battleLeadLimit({...pos,y:.8},velocity)!==.18)return false
        }
        return true
      }finally{MESH_COLLIDERS=saved}
    },
    respawn(){
      duelRevive('a')
      const r=mp.remotes.a,g=r.kid.group
      return !r.motion&&g.position.x===r.x&&g.position.z===r.z
    }
  }
}

async function scenario({a,b,both,send,epoch,pages}){
  await both('battle')
  const cfg={epoch,map:'market'}
  await b('setup',{...cfg,host:false})
  await a('setup',{...cfg,host:true})
  assert.equal((await send(a,b)).find(m=>m.type==='start').base,cfg.map)
  await send(b,a)
  const rows=[]
  for(const [speed,spacing,miss,jitter] of [[3.4,50,0],[5.1,75,0],[4.08,100,1],[6.12,100,2],[5.1,75,1,35],[5.1,75,7],[5.1,100,7],[6.12,100,7]]){
    rows.push(await b('sample',{speed,spacing,miss,jitter}))
  }
  console.table(rows)
  assert(await b('wall'))
  assert(await b('respawn'))
  for(const row of rows){
    assert.equal(row.reversed,0)
    assert(row.maxStep<=.201)
    if(!row.miss)assert.equal(row.slow,0)
    if(!row.jitter)assert(Math.abs(row.predicted-row.speed)<.01)
  }
  console.log('PASS battle smoothing, dropped updates, stale batches, stop, turn and respawn')
  // Inject the real room handler into a fresh isolated page and deliver binary packets out of order.
  const p=pages[0]
  await p.reload()
  await p.addScriptTag({content:fs.readFileSync(path.join(__dirname,'../server/room.js'),'utf8')})
  const seen=await p.evaluate(async()=>{
    const api=pcRoom('1234',()=>{},()=>{})
    for(const id of ['p1','p2'])await api.join(id,id,null,'home',true,true)
    duelChoice(true);selectMap('market');mpHostStart()
    if(!duel||!G.multi)throw Error('Room did not start')
    const xs=[]
    let now=duel.at+3000
    Date.now=()=>now
    function push(id,seq,x,tick=duel.at+100){
      const msg={type:'state',at:duel.at,from:id,tick,x,y:0,z:0,face:0,run:1}
      const bytes=mpEncodePlay({from:id,mid:id+'-'+seq,msg})
      if(typeof bytes==='string')throw Error('Missing wire format')
      api.packet(id,bytes)
      xs.push(mp.remotes[id].x)
    }
    push('p1',12,1);push('p1',10,2);push('p2',5,3);push('p1',12,4);push('p1',13,5)
    await api.join('p1','p1',null,'home',true,true)
    push('p1',1,2)
    const ticks=[]
    const t=now+8000
    for(const [i,delay] of [0,200,201,225].entries()){
      now=duel.at+4000+delay
      push('p1',2+i,2+i*.255,t+75*i)
      ticks.push(mp.remotes.p1.motion.tick)
    }
    push('p1',6,3,t+300000)
    push('p1',7,3.2,t-300000)
    if(Math.abs(mp.remotes.p1.motion.tick-now)>250||mp.remotes.p1.x!==3.2)throw Error('Unbounded motion clock')
    return {xs,ticks:ticks.map(v=>v-ticks[0])}
  })
  assert.deepEqual(seen.ticks,[0,75,150,225])
  assert.deepEqual(seen.xs,[1,1,3,1,5,2,2,2.255,2.51,2.765,3,3.2])
  console.log('PASS central room ignores reordered and duplicate moves per player, resets after reconnect and preserves burst timing')
}
run(setup,scenario).catch(e=>{console.error(e);process.exitCode=1})
