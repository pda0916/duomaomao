// Offline high-ground bot regression. With Node 24, playwright-core and Edge:
//   node tests/high.cjs [index.html]
// Optional HIGH_MODES=multi,solo HIGH_FPS=40,60 HIGH_MAPS=home,office2,onepiece,marvelcity,marvelhq,infinity HIGH_TRACE=1
'use strict'
const {chromium}=require('playwright-core')
const fs=require('node:fs'), path=require('node:path')
const file=process.env.HIGH_HTML || process.argv[2] || path.join(__dirname,'..','index.html')

function install(){
  window.highQA=({maps,modes,fps,trace})=>{
    mpBroadcast=mpDirect=mpOnFound=mpCheckAllFound=()=>{}
    let seed=256,claims=0
    Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
    const validate=mpConfirmHideHit
    mpConfirmHideHit=(...args)=>{claims++;return validate(...args)}
    const round=x=>Math.round(x*1000)/1000
    const xyz=p=>[p.x,p.y,p.z].map(round)
    const cases=[
      {map:'home',name:'wall',start:[-2,0,0],wall:-.7,side:-1,limit:MAP_BOUNDS.home[2]-.415,escape:true},
      {map:'home',name:'sofa wall',start:[1.15,0,5.35],wall:-4.62,sofa:true,limit:MAP_BOUNDS.home[2]-.42,escape:true},
      {map:'home',name:'shrine wall',start:[1.15,0,5.35],wall:-3.45,sofa:true,limit:MAP_BOUNDS.home[2]-.42},
      {map:'office2',name:'locker',start:[-1,0,2],top:[-6.65,1.52,-1.62],escape:true},
      {map:'onepiece',name:'roof',start:[-3,0,1],top:[1,2.05,6.35]},
      {map:'marvelcity',name:'wide roof',start:[-2,0,1],top:[-4.38,2.115,-6.28]},
      {map:'marvelhq',name:'training post',start:[0,0,6],top:[-10.15,1.59,-3.88]},
      {map:'infinity',name:'front wall',start:[-2.2,0,6.4],wall:-10.5,side:1,escape:true},
      {map:'infinity',name:'third-floor summit',start:[-2.2,0,6.4],top:[0,6.055,-7.04]}
    ]
    function place(test){
      resetHideShots();gameTasks.length=tweens.length=0
      Object.assign(G,{multi:false,mode:'hide',phase:'hidePhase',mpFound:false,
        climb:false,climbBox:null,grounded:true,jumpT:0,standTimer:0,checking:false,
        hiddenSpot:null,painting:false,moving:false,vy:0,seekerChecks:0,seekerEnterTimer:0,
        seekerQueue:[],camoMatch:1,timeLeft:30})
      if(test.top){
        const [x,y,z]=test.top
        playerPos.set(x,y,z)
        collide(playerPos,WALK_RADIUS,y)
        const top=supportHeight(x,z,y+.03,true)
        if(Math.abs(top-y)>.03||Math.hypot(playerPos.x-x,playerPos.z-z)>.025||
           y>ROOM.h-BODY_HEIGHT||overheadCeiling(x,z,y)<y)
          throw Error('invalid surface '+test.name+' '+JSON.stringify([top,xyz(playerPos)]))
        playerPos.y=top
      }else{
        // Use the real grab and movement code to discover each map's cap.
        if(test.sofa){
          playerPos.set(2.9,supportHeight(2.9,test.wall,1.5,true),test.wall)
          playerFace=Math.PI/2
        }else{
          playerPos.set(test.wall,0,test.side*(ROOM.z-WALK_RADIUS))
          playerFace=test.side===1?0:Math.PI
        }
        pressClimb()
        const controls=inputVector
        try{
          inputVector=()=>({mag:1,x:0,y:1})
          for(let i=0;i<Math.ceil((ROOM.h/.85+.5)/.025);i++)updatePlayer(.025)
        }finally{inputVector=controls}
        const gap=(test.limit||ROOM.h)-playerPos.y-BODY_HEIGHT
        if(!G.climb||G.climbBox||gap<0||gap>.06)
          throw Error('invalid climb '+test.name+' '+JSON.stringify(xyz(playerPos)))
      }
      hideHere()
      return {x:playerPos.x,y:playerPos.y,z:playerPos.z,climb:+G.climb,hidden:true}
    }
    function run(test,mode,rate,escape){
      const dt=1/rate, multi=mode==='multi', target=place(test)
      const goal=xyz(target)
      G.multi=multi; G.phase='seekPhase'
      claims=0
      let st,ai,spot
      if(multi){
        const [x,y,z]=test.start
        st={x,y,z}
        Object.assign(mp,{myId:'host',hostId:'host',isHost:true,phase:'seekPhase',
          players:[{id:'bot',bot:true,role:'seeker'},{id:'human',role:'hider'}],
          foundIds:{},lastStates:{human:target},remotes:{},botStates:{bot:st},botGhostAi:{}})
        mpSetSeekerIds(['bot'])
        mpUpdateBotGhosts(dt)
        ai=mp.botGhostAi.bot
        // A scripted last sighting exercises routing without leaking a live target.
        spot=clueSpot(target.x,target.y,target.z,'test')
        const k=1-.6/Math.max(.6,Math.hypot(target.x,target.z))
        spot.check=[target.x*k,target.z*k]
        ai.queue=[spot]
        mpBotGhostNext('bot',ai,st)
      }else{
        seeker.group.visible=true
        st=seeker.group.position
        st.set(...test.start)
        // A scripted last sighting exercises routing without leaking a live target.
        spot=clueSpot(target.x,target.y,target.z,'test')
        const k=1-.6/Math.max(.6,Math.hypot(target.x,target.z))
        spot.check=[target.x*k,target.z*k]
        G.seekerQueue=[spot,makeFreeSpot(test.start[0],test.start[2],0)]
        seekerNextSpot()
      }
      const state=()=>multi?ai:seekerState
      const path=trace?state().path.map(p=>p.map(round)):null
      const caught=()=>multi?!!mp.foundIds.human:!!G.mpFound
      let swing=0,frame=0,base,distance
      const samples=[]
      for(frame=1;frame<=rate*40;frame++){
        if(multi)mpUpdateBotGhosts(dt)
        else{
          tickTasks(dt)
          if(!caught()&&!G.seekerChecks){updateTweens(dt);updateSeeker(dt)}
        }
        if(!swing&&state().mode==='check'){
          swing=frame;spot=state().spot
          base=xyz(st)
          distance=round(Math.hypot(target.x-st.x,target.z-st.z))
          // Move only after the bot has started aiming. Keep the original checkpoint
          // and hiding state so the hit test must read the new position.
          if(escape){
            if(test.top||test.sofa)target.z+=1.9
            else target.x+=2
            if(!multi)playerPos.set(target.x,target.y,target.z)
          }
        }
        if(swing&&trace)samples.push(xyz(st))
        if(caught()||(multi?ai.checked:G.seekerChecks))break
      }
      const delay=round((frame-swing)*dt)
      const issues=[]
      if(!swing||frame>rate*40)issues.push('no completed shot')
      if(caught()&&delay+.001<SWING_HIT)issues.push('premature hit')
      if(multi&&caught()&&!claims)issues.push('missing host validation')
      if(escape&&caught())issues.push('caught after escape')
      if(!escape&&test.wall!==undefined&&base&&!spot.ranged&&st.y<=base[1]+.08)issues.push('missing rise')
      if(!escape&&!caught())issues.push('missed stationary player')
      return {map:test.map,name:test.name,mode,rate,escape,goal,base,distance,delay,
        end:xyz(st),claims,caught:caught(),issues,...(trace?{check:spot.check,path,samples}:{})}
    }
    const out=[]
    for(const test of cases){
      if(maps.length&&!maps.includes(test.map))continue
      applyMap(test.map,null)
      if(currentBase!==test.map)throw Error('map unavailable '+test.map)
      for(const mode of modes)for(const rate of fps)for(const escape of test.escape?[false,true]:[false]){
        try{out.push(run(test,mode,rate,escape))}
        catch(e){out.push({map:test.map,mode,rate,issues:[e.stack]})}
      }
    }
    if(!out.length)throw Error('no matching maps')
    return out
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
    const maps=(process.env.HIGH_MAPS||'').split(',').filter(Boolean)
    const modes=(process.env.HIGH_MODES||'multi,solo').split(',')
    if(!modes.every(m=>m==='multi'||m==='solo'))throw Error("Unsupported mode")
    const fps=(process.env.HIGH_FPS||'40').split(',').map(Number)
    if(!fps.every(x=>x>=20&&x<=240))throw Error("Unsupported test rate")
    const out=await p.evaluate(args=>window.highQA(args),{maps,modes,fps,trace:process.env.HIGH_TRACE==='1'})
    for(const r of out)console.log(r.issues.length?'FAIL':'PASS',JSON.stringify(r))
    const failed=out.filter(r=>r.issues.length).length
    console.log(file,'-',out.length-failed,'/',out.length,'passed')
    if(failed)process.exitCode=1
  }finally{
    await browser.close()
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
