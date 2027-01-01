/*
 * Offline regression for the hide-and-seek bots. Run with Node 24,
 * playwright-core and Edge: node tests/stairs.cjs [index.html]
 * Optional: STAIRS_HTML, STAIRS_MAPS=infinity,marvelhq, STAIRS_FPS=40,60,
 * STAIRS_MODES=multi,solo, STAIRS_TRACE=1
 */
'use strict'
const {chromium}=require('playwright-core')
const fs=require('node:fs'), path=require('node:path')
const file=process.env.STAIRS_HTML || process.argv[2] ||
  path.join(__dirname,'..','index.html')

function install(){
  window.stairsQA=({maps,fps,modes,trace})=>{
    // Exercise the game's search queues, motion, swing and hit tests, including
    // host validation. Suppress network and multiplayer round-end UI only.
    mpBroadcast=mpDirect=mpOnFound=mpCheckAllFound=()=>{}
    let seed=0x12345678
    Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
    const round=x=>Math.round(x*100)/100
    const point=([x,y,z])=>({x,y,z})
    const pos=({x,y,z})=>[x,y,z].map(round)
    // Each point is [x, feet Y, z]. Each floor transition can use one or
    // more staircases, specified as [x, bottom Z, top Z, half width].
    const cases={
      infinity:{
        points:[[-2.2,0,6.4],[-.8,1.9,-2.4],[1,3.8,-5.6]],
        pairs:[[0,1],[1,2],[0,2],[2,1],[1,0],[2,0]],
        stairs:[[[ -3,2.32,-1.01,.85],[ 9.85,3.10,-.86,.675]],
                [[3.5,-1.78,-4.66,.85],[-9.85,-1.72,-4.42,.675]]]
      },
      mugen:{
        points:[[-5,0,1.1],[0,2.34,-1.4]],
        pairs:[[0,1],[1,0]],
        stairs:[[[-5,-2.6,-5.72,.9],[5,-2.6,-5.72,.9],[2.5,6.05,2.93,.9]]]
      },
      hunter:{
        // Begin in the aisle beside the display figure, outside its footprint.
        points:[[-6.45,0,5.2],[0,2.52,-5]],
        pairs:[[0,1],[1,0]],
        stairs:[[[-5,1.05,-2.85,1.22],[5,1.05,-2.85,1.22]]]
      },
      sanctuary:{
        points:[[-4.9,0,6.3],[0,1.6,-6.02]],
        pairs:[[0,1],[1,0]],
        stairs:[[[-4.9,-3.14,-5.48,.9],[4.9,-3.14,-5.48,.9]]]
      },
      marvelhq:{
        points:[[-9.7,0,7.2],[0,1.6,-6.8]],
        pairs:[[0,1],[1,0]],
        stairs:[[[-8.6,-3.14,-5.48,.7],[8.6,-3.14,-5.48,.7]]]
      },
      home:{
        points:[[-2,0,0],[4.71,1.977,3.8]],
        pairs:[[0,1],[1,0]],
        stairs:[[[4.71,-.154,3.689,.675]]]
      },
      onepiece:{
        points:[[-3,0,1],[1,2.05,6.35]],
        pairs:[[0,1],[1,0]],
        stairs:[[[-3.45,5,6.75,.425],[3.45,5,6.75,.425]]]
      }
    }
    // Script a prior sighting for pursuit. Unprompted patrols still use the map queue.
    function checkpoint(queue,goal,patrol){
      if(!patrol)return clueSpot(goal.x,goal.y,goal.z,'test')
      return queue.find(s=>s.free&&s.high&&!s.aiKind&&s.peek&&Math.abs(s.peek[1]-goal.y)<.22&&
          Math.hypot(s.check[0]-goal.x,s.check[1]-goal.z)<1.2)
    }
    function multiBot(start,goal,dt,patrol,groundStop){
      const st=point(start)
      Object.assign(mp,{myId:"host",hostId:"host",isHost:true,phase:"seekPhase",
        players:[{id:"bot",bot:true,role:"seeker"}],
        foundIds:{},lastStates:{human:goal},remotes:{},botStates:{bot:st},botGhostAi:{}})
      if(!patrol)mp.players.push({id:"human",role:"hider"})
      mpSetSeekerIds(["bot"])
      mpUpdateBotGhosts(dt)
      const ai=mp.botGhostAi.bot
      const spot=groundStop||checkpoint(mpMakeGhostQueue(),goal,patrol)
      if(!spot)return null
      ai.queue=[spot]
      mpBotGhostNext("bot",ai,st)
      return {
        st,spot,path:ai.path,
        tick:()=>mpUpdateBotGhosts(dt),
        feet:()=>ai.mode==="check"?ai.baseY:st.y,
        caught:()=>!!mp.foundIds.human,
        done:()=>patrol?ai.mode==="check":ai.checked||(ai.spot!==spot&&ai.mode==="go")
      }
    }
    function soloBot(start,goal,dt,patrol,groundStop){
      if(!patrol){
        playerPos.set(goal.x,goal.y,goal.z)
        G.hiddenSpot=makeFreeSpot(goal.x,goal.z,0)
        G.hiddenSpot.peek=[goal.x,goal.y,goal.z]
        if(groundStop){
          // Keep the hider conspicuous, so camouflage cannot mask a bad hit.
          G.hiddenSpot.camo=["#ff00ff"]
          updateCamoMatch()
        }
      }
      seeker.group.visible=true
      const st=seeker.group.position
      st.set(...start)
      const spot=groundStop||checkpoint(makeSearchQueue(),goal,patrol)
      if(!spot)return null
      G.seekerQueue=[spot]
      if(groundStop)G.seekerQueue.push(makeFreeSpot(start[0],start[2],0))
      seekerNextSpot()
      let baseY=st.y
      return {
        st,spot,path:seekerState.path,
        tick(){
          tickTasks(dt)
          if(G.mpFound||G.seekerChecks)return
          updateTweens(dt)
          const swinging=seekerState.mode==="check"
          updateSeeker(dt)
          if(!swinging)baseY=st.y
        },
        feet:()=>baseY,
        caught:()=>!!G.mpFound,
        done:()=>patrol?seekerState.mode==="check":G.seekerChecks>0
      }
    }
    function reset(mode){
      gameTasks.length=tweens.length=0
      Object.assign(G,{multi:mode==="multi",mode:"hide",phase:"seekPhase",mpFound:false,
        seekerChecks:0,seekerEnterTimer:0,hiddenSpot:null,camoMatch:1,timeLeft:30})
    }
    function downstairsSwing(mode,rate,goal){
      // Walk to a ground-level patrol point just behind the top step. The
      // normal swing radius reaches the hider, but the stairs block the hit.
      reset(mode)
      const groundStop=makeFreeSpot(goal.x,4.6,0)
      const bot=(G.multi?multiBot:soloBot)([goal.x,0,5.6],goal,1/rate,false,groundStop)
      let swung=false
      for(let i=0;i<rate*5&&!bot.caught()&&!bot.done();i++){
        bot.tick()
        const state=G.multi?mp.botGhostAi.bot:seekerState
        if(state.mode==="check"&&state.spot===groundStop)swung=true
      }
      const {st}=bot, distance=Math.hypot(st.x-goal.x,st.z-goal.z)
      const issues=[]
      if(!swung||!bot.done()&&!bot.caught())issues.push("swing did not complete")
      if(st.y!==0||distance>1||distance>GHOST_HIT_H||!ghostHitVerticalOk(goal.y,st.y)||
         (!G.multi&&!bot.caught()&&distance>=visionRange))issues.push("outside normal swing range")
      if(bot.caught())issues.push("caught through stairs")
      return {map:"home",mode,rate,trip:"downstairs swing",feet:pos(st),
        distance:round(distance),swung,caught:bot.caught(),issues}
    }
    const output=[]
    for(const map of maps.length?maps:Object.keys(cases)){
      applyMap(map,null)
      if(currentBase!==map||!cases[map]) throw Error("Map unavailable: "+map)
      if(map==='hunter'){
        const original=inputVector
        for(const x of [-5,5])for(const mode of ['hide','seek']){
          Object.assign(G,{multi:false,mode,phase:'seekPhase',grounded:true,jumpT:0,hiddenSpot:null,mpFound:false,climb:false,vy:0})
          playerPos.set(x,0,2);moveVel.x=moveVel.z=camYaw=0
          inputVector=()=>({mag:1,x:0,y:1})
          for(let frame=0;frame<180&&playerPos.z>-4;frame++)updatePlayer(.025)
          if(playerPos.y<2.49||playerPos.z>-4)throw Error(mode+' stairs '+pos(playerPos))
        }
        inputVector=original
      }
      const {points,pairs,stairs}=cases[map]
      const floors=points.map(([x,y,z])=>{
        Object.assign(G,{grounded:true,jumpT:0})
        playerPos.set(x,y,z)
        collide(playerPos,WALK_RADIUS,y)
        if(Math.hypot(playerPos.x-x,playerPos.y-y,playerPos.z-z)>.02)
          throw Error("Obstructed fixture on "+map+" at "+[x,y,z])
        return round(supportHeight(x,z,y+.06,true))
      })
      const trips=[...pairs,[0,points.length-1,true]]
      if(map==="home")for(const mode of modes)for(const rate of fps)
        output.push(downstairsSwing(mode,rate,point(points[1])))
      for(const mode of modes)for(const rate of fps)for(const [from,to,patrol=false] of trips){
        const dt=1/rate, goal=point(points[to])
        const trip=(from+1)+"->"+(to+1)+(patrol?" patrol":"")
        reset(mode)
        const bot=(G.multi?multiBot:soloBot)(points[from],goal,dt,patrol)
        if(!bot){
          output.push({map,mode,rate,trip,issues:["missing checkpoint"]})
          continue
        }
        const {st,spot}=bot
        const lastNode=bot.path.at(-1)
        const route=trace?bot.path.map(p=>p.slice(0,3).map(round)):null, samples=[]
        const progress=stairs.map(() => new Set())
        let sec=0, lastY=st.y, maxStep=0
        for(let frame=1;frame<=rate*40;frame++){
          bot.tick()
          sec=frame*dt
          const feet=bot.feet() // Exclude the swing jump when measuring stairs.
          maxStep=Math.max(maxStep,Math.abs(feet-lastY))
          lastY=feet
          for(let i=0;i<stairs.length;i++){
            const low=points[i][1], high=points[i+1][1]
            if(feet<=low+.08||feet>=high-.08)continue
            for(const [x,z1,z2,width] of stairs[i]){
              const t=(st.z-z1)/(z2-z1)
              if(Math.abs(st.x-x)<width+.05&&t>=-.12&&t<=1.12){
                progress[i].add(Math.round(t*8))
              }
            }
          }
          if(trace&&frame%Math.ceil(rate/4)===0)samples.push(pos(st))
          if(bot.caught()||bot.done())break
        }
        const bins=progress.map(s=>s.size).slice(Math.min(from,to),Math.max(from,to))
        const issues=[]
        if([from,to].some(k=>Math.abs(points[k][1]-floors[k])>.07))issues.push("invalid fixture")
        if(!bins.every(n=>n>=5))issues.push("missed stairs")
        if(!Number.isFinite(maxStep)||maxStep>.31)issues.push("vertical discontinuity")
        if(Math.abs(lastY-goal.y)>.22)issues.push("wrong floor")
        if(patrol){
          // The floor grid may end at the closest walkable node. Require
          // reaching that exact node, within swing range of the checkpoint.
          if(!bot.done()||!lastNode||Math.hypot(st.x-lastNode[0],st.z-lastNode[1])>.01||
             Math.hypot(st.x-spot.check[0],st.z-spot.check[1])>GHOST_HIT_H||
             Math.abs(lastY-goal.y)>.08)issues.push("incomplete patrol")
        }else if(!bot.caught())issues.push("no catch")
        output.push({map,mode,rate,trip,seconds:round(sec),feet:pos({...st,y:lastY}),bins,
          maxStep:round(maxStep),caught:bot.caught(),issues,
          ...(trace?{floors,check:spot.check.map(round),route,samples}:{})})
      }
    }
    return output
  }
}

async function main(){
  const anchor='function updateCamera(dt){'
  const raw=fs.readFileSync(file,'utf8')
  if(!raw.includes(anchor))throw Error('Game insertion point missing')
  const html=raw.replaceAll('new THREE.WebGLRenderer(', 'new window.NoGpu(')
    .replace('function ensureAudio(){','function ensureAudio(){return;')
    .replace('setTimeout(mpStartDiscovery,600);','')
    .replace('function animate(){','function animate(){return;')
    .replace(anchor,()=>';('+install.toString()+')();\n'+anchor)
  const browser=await chromium.launch({channel:'msedge',args:['--disable-background-networking','--mute-audio']})
  try{
    const p=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:800}})
    p.on('pageerror',err=>console.error(err.stack))
    await p.route('**/*',r=>r.request().isNavigationRequest()&&r.request().url()==='https://localhost/'?
      r.fulfill({contentType:'text/html; charset=utf-8',body:html}):r.abort())
    await p.addInitScript(()=>{
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}
        setPixelRatio(){}setSize(){}render(){}
      }
    })
    await p.goto('https://localhost/')
    const maps=(process.env.STAIRS_MAPS||'').split(',').filter(Boolean)
    const modes=(process.env.STAIRS_MODES||'multi,solo').split(',')
    if(!modes.every(m=>m==='multi'||m==='solo'))throw Error("Unsupported mode")
    const fps=(process.env.STAIRS_FPS||'40').split(',').map(Number)
    if(!fps.every(x=>x>=20&&x<=240))throw Error("Unsupported test rate")
    const out=await p.evaluate(args=>window.stairsQA(args),{maps,modes,fps,trace:process.env.STAIRS_TRACE==='1'})
    for(const r of out)console.log(r.issues.length?'FAIL':'PASS',JSON.stringify(r))
    const failed=out.filter(r=>r.issues.length).length
    console.log(file,'-',out.length-failed,'/',out.length,'passed')
    if(failed)process.exitCode=1
  }finally{
    await browser.close()
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
