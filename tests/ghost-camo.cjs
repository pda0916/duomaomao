// node tests/ghost-camo.cjs — offline solo + two mobile clients.
const assert=require('node:assert/strict'),run=require('./grenade.cjs')
function controls(){
  function fill(set,color,fraction=1){
    resetPaintSet(set)
    for(const p of Object.values(set)){
      clearCamoFill(p)
      p.ctx.fillStyle=color
      p.ctx.fillRect(0,0,PAINT_SIZE*fraction/2,PAINT_SIZE)
      p.tex.needsUpdate=true
    }
  }
  function sample(id){
    const random=Math.random
    try{
      let seen=0
      for(let i=0;i<100;i++){
        Math.random=()=>(i+.5)/100
        if(botNotices({},id))seen++
      }
      return seen
    }finally{Math.random=random}
  }
  return {
    soloChecks(){
      G.multi=false;G.moving=false
      const color='#445566'
      G.hiddenSpot={camo:[color]}
      const rates=[]
      for(const amount of [0,.25,.5,.75,1]){
        fill(paintParts,color,amount)
        updateCamoMatch()
        rates.push([G.camoMatch,sample(player)])
      }
      const near=paintScore(paintParts,['#647586'])
      const wrong=paintScore(paintParts,['#eeffee'])
      const moving=(G.moving=true,sample(player))
      G.moving=false
      const random=Math.random
      let rolls=0
      try{
        const pos=seeker.group.position
        Math.random=()=>{rolls++;return .45}
        for(let t=0;t<4000;t+=16)if(botNotices(pos,player,t))throw Error('Repeated look')
        if(rolls!==1)throw Error('Rolled per frame')
        fill(paintParts,color,.5)
        if(!botNotices(pos,player,4000)||rolls!==1)throw Error('Repaint ignored')
        botNotices(pos,player,13000)
        if(rolls!==2)throw Error('Failed to reassess')
      }finally{Math.random=random}
      resetPaintSet(paintParts)
      const white=['#ffffff','#f4f2ec']
      const blank=paintScore(paintParts,white)
      selectPaintColor('#ffffff',null,true)
      stampPartUV('torso',{x:.5,y:.5})
      const painted=paintScore(paintParts,white)
      resetPaintSet(paintParts)
      G.hiddenSpot=null
      return {rates,near,wrong,moving,blank,painted}
    },
    prepare(){
      mpSetSeekerIds(['c'])
      mp.players.find(p=>p.id==='c').bot=true
      mpReconcilePlayers()
      mp.phase=G.phase='seekPhase';G.moving=false
      MESH_COLLIDERS.length=0;colliders.length=0
      ZONES=[{id:'wood',name:'wood',x:0,z:0,camo:['#445566']},{id:'snow',name:'snow',x:3,z:0,camo:['#ffffff']}]
      mp.botStates.c={x:0,y:0,z:-3,face:0}
      mp.lastStates.b={x:0,y:0,z:0,run:0}
      mp.lastStates.d={x:-3,y:0,z:3,run:0}
      playerPos.set(mp.isHost?3:0,0,0)
      G.hiddenSpot=makeFreeSpot(playerPos.x,0,0)
      resetPaintSet(paintParts)
    },
    sendColor(amount){
      fill(paintParts,'#445566',amount)
      mpPaintAcc=-Infinity
      return updateCamoMatch()
    },
    ready(){return Object.values(mp.remotes.b.paintSet).every(p=>!p.pending)},
    remoteChecks(){
      const atWood=sample('b')
      mp.lastStates.b.x=3
      const atSnow=sample('b')
      mp.lastStates.b.x=0
      return [atWood,atSnow]
    },
    senses(){
      const ghost={x:0,y:0,z:-2,face:0},p=mp.lastStates.b
      const ai={queue:[],mode:'go',spot:makeFreeSpot(-1,0,0)}
      const check=(ok,msg)=>{if(!ok)throw Error(msg)}
      check(!mpMakeGhostQueue('c').some(s=>s.mpTargetId||s.isPlayerPoint||s.seen),'queue leaked')
      const nav=ghostNavigation,make=makeSearchQueue
      try{
        mp.players.push({id:'second',bot:true,role:'seeker'})
        mpSetSeekerIds(['c','second'])
        ghostNavigation=()=>({stairs:[],decks:[{y:2,edge:3}]})
        makeSearchQueue=()=>[clueSpot(1,2,0,'up'),clueSpot(-1,0,0,'down')]
        check(mpMakeGhostQueue('c')[0].name==='down'&&mpMakeGhostQueue('second')[0].name==='up','split')
      }finally{mp.players.pop();mpSetSeekerIds(['c']);ghostNavigation=nav;makeSearchQueue=make}
      check(!ghostVisible(ghost,Math.PI,p),'behind')
      check(ghostVisible(ghost,0,p),'open')
      MESH_COLLIDERS.push({minX:-1,maxX:1,minY:0,maxY:3,minZ:-1.2,maxZ:-.8})
      try{check(!ghostVisible(ghost,0,p),'wall')}finally{MESH_COLLIDERS.pop()}
      const m=searchMind(ghost),targets=[{id:'b',pos:p}]
      check(!listenForSteps(m,ghost,targets),'silent')
      p.run=1
      const cue=listenForSteps(m,ghost,targets)
      check(cue&&Math.hypot(...cue.hide)>1,'sound leaked')
      p.run=0;p.jump=1;m.ears=0
      check(listenForSteps(m,ghost,targets)?.name==='跳躍聲附近','jump')
      p.jump=0
      const old=G.timeLeft,random=Math.random
      try{
        // A full coat still hides a stationary guest, but not one running right past the ghost.
        Math.random=()=>.99
        const close={x:0,y:0,z:-1.4,face:0}
        check(!visibleClue(close,0,targets),'stationary paint')
        p.run=1
        check(visibleClue(close,0,targets)?.seen==='b','visible runner')
        check(!visibleClue(close,Math.PI,targets),'runner behind')
        p.run=0
        check(!visibleClue(close,0,targets),'stopped paint')
        Math.random=()=>.01
        G.timeLeft=180
        check(scanPatrol(ai,ghost,Math.PI,1)==='walk','behind aim')
        const first=m.scan
        G.timeLeft=10
        check(scanPatrol(ai,ghost,0,1)==='aim'&&m.scan<first,'alert')
        prepareBotStrike(ai,ghost)
        p.x=2
        check(!inspectGhostSpot(ai,ghost)&&ai.queue[0].peek[0]===0,'memory')
        ai.spot=ai.queue.shift()
        inspectGhostSpot(ai,ghost)
        check(m.turn>0,'feint')
        ai.mode='go'
        check(scanPatrol(ai,ghost,Math.PI,1.3)==='wait'&&ghost.face===0,'look back')
      }finally{Math.random=random;G.timeLeft=old;p.x=0}
      return true
    },
    fire(){
      const ghost=mp.botStates.c;ghost.z=-2
      const ai={queue:[],mode:'go'}
      const random=Math.random
      try{
        Math.random=()=>.5
        const seen=scanPatrol(ai,ghost,0,.3)==='aim'
        if(seen)
        botShot(ghost,ai,'c')
        return [seen,!!mp.foundIds.b]
      }finally{Math.random=random}
    },
    human(){
      mpFireHideShot('c',mp.botStates.c,new THREE.Vector3(0,0,1))
      return !!mp.foundIds.b
    }
  }
}
async function scenario({a,b,both,send,epoch,pages}){
  const s=await a('soloChecks')
  assert.deepEqual(s.rates,[[0,100],[.25,77],[.5,54],[.75,31],[1,8]])
  assert(s.near>0&&s.near<1&&s.wrong===0&&s.moving===54)
  assert(s.blank===0&&s.painted>0&&s.painted<.02)
  console.log('PASS solo',s)
  const config={epoch,map:'home',hide:true}
  await b('setup',{...config,host:false})
  await a('setup',{...config,host:true})
  await send(a,b);await send(b,a)
  await both('prepare')
  await a('drain');await b('drain')
  for(const fraction of [.5,1]){
    assert.equal(await b('sendColor',fraction),fraction)
    assert((await send(b,a)).some(m=>m.type==='paint'))
    await pages[0].waitForFunction(()=>window.testNet.ready())
    assert.deepEqual(await a('remoteChecks'),[fraction===1?8:54,100])
  }
  assert(await a('senses'))
  assert.deepEqual(await a('fire'),[false,false])
  assert(await a('human'))
  console.log('PASS guest JPEG paint, changing zones, AI recognition, direct water hits')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
