// Offline multiplayer test. Run node tests/mugen.cjs from the project directory.
const assert=require('node:assert/strict'),run=require('./grenade.cjs')

function controls({at}){
  return {
    journey(side){
      const W=activeStation,root=W.root,view=root.getObjectByName('trainJourney')
      const count=W.motion.length,solids=MESH_COLLIDERS.length
      if(!view?.userData.noCollider)throw Error('Missing visual layer')
      const target=new THREE.WebGLRenderTarget(128,96)
      const prev=renderer.getRenderTarget()
      const eye=new THREE.PerspectiveCamera(36,128/96,.02,45)
      const z=side>0?-.93:-6.67
      eye.position.set(0,1.336,z)
      eye.lookAt(side,1.336,z)
      const snap=t=>{
        W.motion.forEach(move=>move(t))
        const rgba=new Uint8Array(128*96*4)
        renderer.setRenderTarget(target)
        renderer.render(scene,eye)
        renderer.readRenderTargetPixels(target,0,0,128,96,rgba)
        return rgba
      }
      const delta=(a,b)=>a.reduce((sum,x,i)=>sum+Math.abs(x-b[i]),0)/a.length
      const checkMotion=()=>{
        const still=snap(8.5),moving=snap(9.5)
        const seam=delta(snap(8.9999),snap(9.0001))
        const motion=delta(still,moving)
        if(motion<1||seam>=motion*.3)throw Error(JSON.stringify({side,motion,seam}))
      }
      try{
        checkMotion()
        applyMap('home',null)
        if(root.parent||W.root||W.motion)throw Error('Train leaked into another map')
        const home=activeStation.root
        applyMap('mugen',null)
        if(home.parent||W!==activeStation||W.root===root)throw Error('Train did not rebuild')
        const rebuilt=W.root.getObjectByName('trainJourney')
        if(!rebuilt?.userData.noCollider||rebuilt===view)throw Error('Missing replacement backdrop')
        checkMotion()
        return count===W.motion.length&&W.root.children.filter(m=>m.name==='trainJourney').length===1&&
          MESH_COLLIDERS.length===solids
      }finally{
        renderer.setRenderTarget(prev);target.dispose()
      }
    },
    traverse(){
      function leg(x,y,z,dx,dz){
        playerPos.set(x,y,z)
        Object.assign(G,{grounded:true,climb:false,pose:0,vy:0,jumpT:0})
        const n=Math.ceil(Math.hypot(dx,dz)/.05)
        for(let j=0;j<n;j++)movePlayerBy(dx/n,dz/n)
        if(playerPos.distanceTo(new THREE.Vector3(x+dx,y,z+dz))>.055)
          throw Error('Obstructed '+[x,y,z,dx,dz]+' at '+playerPos.toArray())
      }
      for(const z of [1.8,-3.8,-9.42])leg(-2.2,0,z,4.4,0)
      leg(0,0,-11.4,0,13.46)
      leg(-5,2.34,-6.9,10,0)
      leg(0,2.34,-10,0,12)
      leg(0,2.34,2,2.53,0)
      return MAP_ITEMS.mugen.map(t=>t.id)
    },
    search(){
      if(currentBase!=='mugen'||duel||!G.multi)throw Error([currentBase,!!duel,G.multi].join('/'))
      mpSetPhase('seekPhase',160)
      prefs.autoFire=false
      fitCamera()
      return currentBase
    },
    place(x){
      if(G.hiddenSpot)unhide()
      playerPos.set(x,0,Math.abs(x)<4?6.61:-2.03)
      playerFace=player.group.rotation.y=0
      camYaw=camYawSm=0
      moveVel.x=moveVel.z=0
      Object.assign(G,{grounded:true,climb:false,pose:0,vy:0,jumpT:0})
      updatePrompt()
      updateCamera(.016)
    },
    pitch(){return eyeTilt},
    walk({fps,up}){
      const heights=[]
      for(let i=0;i<fps*2;i++){
        updatePlayer(1/fps)
        const {x,y,z}=playerPos
        if(G.climb||G.jumpT>0||!G.grounded)throw Error('Lost footing at '+[x,y,z])
        const cm=Math.round(y*100)
        if(cm!==heights.at(-1))heights.push(cm)
        if(up?z<=(Math.abs(x)<4?2.39:-6.26):z>=(Math.abs(x)<4?6.58:-2.06))return heights
      }
      throw Error('Stuck at '+playerPos.toArray()+' on '+G.mpRole+' '+fps+'fps, heights '+heights)
    }
  }
}

async function scenario({a,b,send,epoch,pages}){
  const game={map:'mugen',hide:true,epoch}
  await b('setup',{...game,host:false})
  await a('setup',{...game,host:true})
  await send(a,b);await send(b,a)
  const steps=[0,18,36,54,72,90,108,126,144,162,180,198,216,234]
  for(const [i,f] of [a,b].entries()){
    const p=pages[i],width=i?320:390,height=i?544:668
    await p.setViewportSize({width,height})
    const role=await f('search')
    assert.equal(role,'mugen')
    const session=await p.context().newCDPSession(p)
    const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
    const pad={x:70,y:height-100,id:1}
    for(const x of [-5.44,-5,5,5.44,2.5,2.96]){
      await f('place',x)
      await touch('touchStart',pad)
      await touch('touchMove',{...pad,y:pad.y-65})
      const stick={...pad,y:pad.y-65},look={x:width-85,y:height*.44,id:2}
      await touch('touchStart',stick,look)
      const pitch=await f('pitch')
      await touch('touchMove',stick,{...look,y:look.y-51})
      assert((await f('pitch'))>pitch,'right-hand upward aim')
      assert.deepEqual(await f('walk',{fps:60,up:true}),steps)
      await touch('touchMove',stick,{...look,y:look.y+18})
      assert((await f('pitch'))<pitch,'right-hand downward aim')
      await touch('touchMove',{...pad,y:pad.y+65},{...look,y:look.y+18})
      assert.deepEqual(await f('walk',{fps:60,up:false}),steps.slice().reverse())
      await touch('touchEnd')
    }
    for(const fps of [20,30,120]){
      await f('place',i?2.5:-5)
      await p.keyboard.down('w')
      assert.deepEqual(await f('walk',{fps,up:true}),steps)
      await p.keyboard.up('w')
      await p.keyboard.down('s')
      assert.deepEqual(await f('walk',{fps,up:false}),steps.slice().reverse())
      await p.keyboard.up('s')
    }
    const items=await f('traverse')
    for(const key of ['tanjiro','nezuko','rengoku','inosuke','zenitsu','akaza','enmu'])assert(items.includes(key))
    assert(await f('journey',i?-1:1),'one moving backdrop after map switch')
    console.log('PASS',width,height,role,'deck to roof and back, three staircases, car doors, bridge, roof, touch, keyboard, moving windows and wrap')
  }
}

run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
