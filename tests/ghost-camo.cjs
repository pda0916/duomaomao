// node tests/ghost-camo.cjs — offline solo + two mobile clients.
const assert=require('node:assert/strict'),run=require('./grenade.cjs')
function controls(){
  function fill(set,color,fraction=1){
    resetPaintSet(set)
    for(const p of Object.values(set)){
      clearCamoFill(p)
      p.ctx.fillStyle=color
      p.ctx.fillRect(0,0,PAINT_SIZE*fraction,PAINT_SIZE)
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
      ZONES=[{id:'wood',x:0,z:0,camo:['#445566']},{id:'snow',x:3,z:0,camo:['#ffffff']}]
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
    fire(){
      const ghost=mp.botStates.c
      const ai={spot:{mpTargetId:'b',peek:[0,0,0]}}
      const random=Math.random
      try{
        Math.random=()=>.5
        const seen=botSeeShot(ai,ghost,0,.3)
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
  assert.deepEqual(await a('fire'),[false,false])
  assert(await a('human'))
  console.log('PASS guest JPEG paint, changing zones, AI recognition, direct water hits')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
