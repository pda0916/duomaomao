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
      const start=-4
      let now=0,last=start,maxStep=0,reversed=0,slow=0,error=0,expected=start,updates=0
      Object.defineProperty(performance,'now',{value:()=>now,configurable:true})
      function move(t,x,run=1){
        const row=['a',x,0,0,0,run,0,0,'U',epoch+t]
        mpDispatch({type:'battleMoves',at:duel.at,rows:[row]},'a')
      }
      try{
        const pending=[]
        for(let i=0;i*spacing<=1200;i++){
          if(i*spacing>=600&&i*spacing<600+miss*spacing)continue
          pending.push({tick:i*spacing,arrival:i*spacing+(i%2?jitter:0)})
        }
        for(let f=0;f<=72;f++){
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
        move(1250,expected,0)
        move(1150,expected-.5)
        if(r.x!==expected||r.motion.vx)throw Error('Stale move displaced a stopped player')
        for(let i=0;i<15;i++){now+=1000/60;mpUpdateRemotes(1/60)}
        if(Math.abs(g.position.x-r.x)>.002)throw Error('Stop did not settle')
        move(1300,expected-.15)
        if(!(r.motion.vx<0))throw Error('Incorrect direction after reversal')
        move(1350,expected-.15)
        if(r.motion.vx)throw Error('Continued moving into wall')
        return {speed,spacing,miss,jitter,updates,reversed,slow,maxStep:+maxStep.toFixed(3),error:+error.toFixed(3),predicted:+predicted.toFixed(2)}
      }finally{delete performance.now}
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
  for(const [speed,spacing,miss,jitter] of [[3.4,50,0],[5.1,75,0],[4.08,100,1],[6.12,100,2],[5.1,75,1,35]]){
    rows.push(await b('sample',{speed,spacing,miss,jitter}))
  }
  console.table(rows)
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
    function push(id,seq,x){
      const msg={type:'state',at:duel.at,from:id,tick:duel.at+100,x,y:0,z:0,face:0,run:1}
      const bytes=mpEncodePlay({from:id,mid:id+'-'+seq,msg})
      if(typeof bytes==='string')throw Error('Missing wire format')
      api.packet(id,bytes)
      xs.push(mp.remotes[id].x)
    }
    push('p1',12,1);push('p1',10,2);push('p2',5,3);push('p1',12,4);push('p1',13,5)
    await api.join('p1','p1',null,'home',true,true)
    push('p1',1,2)
    return xs
  })
  assert.deepEqual(seen,[1,1,3,1,5,2])
  console.log('PASS central room ignores reordered and duplicate moves per player, resets after reconnect')
}
run(setup,scenario).catch(e=>{console.error(e);process.exitCode=1})
