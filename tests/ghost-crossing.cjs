// node tests/ghost-crossing.cjs — run through the seeker's view on a clear lane.
const run=require('./grenade.cjs'),assert=require('node:assert/strict')
function controls(){
  return {crossings(multi){
    MESH_COLLIDERS.length=colliders.length=0
    resetPaintSet(paintParts)
    for(const c of companionHiders())c.spot=null
    mpBroadcast=mpDirect=mpOnFound=mpCheckAllFound=()=>{}
    const results=[]
    for(const fps of [20,30,60])for(const test of ['patrol','waiting','near','reverse','behind','wall','escape','lateCover','warp']){
      const dt=1/fps,z=test==='behind'?-1.4:test==='near'?.55:1.4
      const x0=test==='near'?-.55:test==='reverse'?.74:-.74
      const wall={minX:-2,maxX:2,minY:0,maxY:3,minZ:.4,maxZ:.6}
      const pos=multi?{x:0,y:0,z:0,face:0}:seeker.group.position.set(0,0,0)
      searchMinds.delete(pos)
      seeker.group.visible=true;seeker.group.rotation.y=0
      const p=multi?{y:0,run:1}:playerPos
      Object.assign(p,{x:x0,y:0,z})
      const ai={mode:'go',path:[[0,3]],spot:makeFreeSpot(0,3,0),queue:[]}
      Object.assign(G,{phase:'seekPhase',mode:'hide',multi,mpFound:false,hiddenSpot:null,moving:true,
        seekerEnterTimer:0,timeLeft:175,seekerQueue:[],grounded:true,jumpT:0,climb:false,endPending:false})
      if(multi){
        Object.assign(mp,{myId:'host',hostId:'host',isHost:true,phase:'seekPhase',endPending:false,
          players:[{id:'c',bot:true,role:'seeker'},{id:'b',role:'hider'}],
          foundIds:{},lastStates:{b:p},botStates:{c:pos},botGhostAi:{c:ai}})
        mpSetSeekerIds(['c'])
      }else seekerState=ai
      if(test==='waiting'||test==='wall'){
        prepareBotStrike(ai,pos)
        ai.checked=true;ai.elapsed=ai.impact+.05
      }
      const mind=searchMind(pos)
      mind.ears=2
      if(test==='near')mind.scan=.3
      if(test==='wall')MESH_COLLIDERS.push(wall)
      let aim=null,hit=null
      for(let i=0;i<fps*.86;i++){
        // A remote runner can arrive in discrete 100 ms steps.
        if(test==='reverse'){
          if(!multi||i%(fps/10)===0)p.x=x0-2*i*dt
        }else p.x=x0+2.9*i*dt
        if(test==='lateCover'&&aim!==null&&i-aim===fps/5)MESH_COLLIDERS.push(wall)
        if(aim!==null&&test==='warp')p.x=1.05
        if(multi)mpUpdateBotGhosts(dt)
        else updateSeeker(dt)
        if(aim===null&&(multi?ai:seekerState).spot?.ranged){
          aim=i
          if(test==='escape')MESH_COLLIDERS.push(wall)
        }
        if(multi?mp.foundIds.b:G.mpFound){hit=i;break}
      }
      MESH_COLLIDERS.length=0
      results.push({multi,test,fps,aim,hit,ms:hit===null?null:Math.round((hit-aim)*dt*1000)})
    }
    return results
  }}
}
run(controls,async({a,b})=>{
  const all=[...await a('crossings',false),...await b('crossings',true)]
  const intended=all.filter(v=>['patrol','near','waiting','reverse'].includes(v.test))
  const errors=all.filter(v=>intended.includes(v)?v.aim===null||v.ms!==300:
    v.hit!==null||(['wall','behind'].includes(v.test)?v.aim!==null:v.aim===null))
  console.log('aim ms:',[...new Set(intended.map(v=>v.ms))],'shots:',intended.filter(v=>v.hit!==null).length,'/',intended.length,'guard cases:',all.length-intended.length)
  assert.deepEqual(errors,[])
  console.log('PASS solo + multiplayer 20/30/60 FPS, run, idle, close, back, cover, escape, discontinuity')
}).catch(e=>{console.error(e);process.exitCode=1})
