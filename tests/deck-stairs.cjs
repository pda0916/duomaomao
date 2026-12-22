// Offline multiplayer test. Run node tests/deck-stairs.cjs from the project directory.
const assert=require('node:assert/strict'),run=require('./grenade.cjs')

function controls(){
  return {
    search(){
      if(currentBase!=='onepiece'||duel||!G.multi)throw Error('Expected the multiplayer deck')
      mpSetPhase('seekPhase',160)
      prefs.autoFire=false
      fitCamera()
      return G.mpRole
    },
    place(x){
      if(G.hiddenSpot)unhide()
      playerPos.set(x,0,4.38)
      playerFace=player.group.rotation.y=0
      camYaw=camYawSm=Math.PI
      moveVel.x=moveVel.z=0
      Object.assign(G,{grounded:true,climb:false,pose:0,vy:0,jumpT:0})
      updatePrompt()
      updateCamera(.016)
    },
    walk({fps,up}){
      const heights=[]
      for(let i=0;i<fps*2;i++){
        updatePlayer(1/fps)
        const {x,y,z}=playerPos
        if(G.climb||G.jumpT>0||!G.grounded)throw Error('Lost footing at '+[x,y,z])
        const cm=Math.round(y*100)
        if(cm!==heights.at(-1))heights.push(cm)
        if(up?z>=7.12:z<=4.5)return heights
      }
      throw Error('Stuck at '+playerPos.toArray()+' on '+G.mpRole+' '+fps+'fps, heights '+heights)
    }
  }
}

async function scenario({a,b,send,epoch,pages}){
  const game={map:'onepiece',hide:true,epoch}
  await b('setup',{...game,host:false})
  await a('setup',{...game,host:true})
  await send(a,b);await send(b,a)
  const steps=[0,22,44,66,88,110,132,154,176,187]
  for(const [i,f] of [a,b].entries()){
    const p=pages[i],width=i?320:390,height=i?544:668
    await p.setViewportSize({width,height})
    const role=await f('search')
    assert.equal(role,i?'seeker':'hider')
    const session=await p.context().newCDPSession(p)
    const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
    const pad={x:70,y:height-100,id:1}
    for(const x of [-3.89,-3.5,-3.2,-3.1,3.1,3.2,3.5,3.89]){
      await f('place',x)
      await touch('touchStart',pad)
      await touch('touchMove',{...pad,y:pad.y-65})
      assert.deepEqual(await f('walk',{fps:60,up:true}),steps)
      await touch('touchMove',{...pad,y:pad.y+65})
      assert.deepEqual(await f('walk',{fps:60,up:false}),steps.slice().reverse())
      await touch('touchEnd')
    }
    for(const fps of [20,30,120]){
      await f('place',i?3.5:-3.5)
      await p.keyboard.down('w')
      assert.deepEqual(await f('walk',{fps,up:true}),steps)
      await p.keyboard.up('w')
      await p.keyboard.down('s')
      assert.deepEqual(await f('walk',{fps,up:false}),steps.slice().reverse())
      await p.keyboard.up('s')
    }
    console.log('PASS',width,height,role,'deck to roof and back, both staircases, touch and keyboard')
  }
}

run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
