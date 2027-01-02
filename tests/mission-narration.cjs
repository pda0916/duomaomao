// Portrait offline smoke test. Run the real mission ticks and narrator, with
// uniquely marked audio buffers so that each selected clip can be identified.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const game=fs.readFileSync(path.join(root,'home-run.js'),'utf8').replace('window.HomeRun={',
  'window.missionTest={state:()=>level,lose};window.HomeRun={')

async function setup(){
  const a=window.GameAssets||={}
  const pack=ids=>({
    clips:Object.fromEntries(ids.map((id,i)=>[id,[i,1]])),
    audio:{slice:i=>({arrayBuffer:async()=>({voiceId:ids[i]})})}
  })
  const voices=pack(Array.from({length:20},(_,i)=>'mission'+(i+1)))
  const old=pack(['map1','runStart','route','star','boss','runBoss','key1','key2','portal','bonus'])
  a.missionVoice=voices
  a.narration=old
  soundOn=prefs.runVoice=true
  const ctx=ensureAudio()
  await ctx.resume()
  const decoded=new WeakMap(),started=[],stopped=[]
  const decode=ctx.decodeAudioData.bind(ctx),source=ctx.createBufferSource.bind(ctx)
  let hold=false,release,playing
  ctx.decodeAudioData=async(data,...args)=>{
    if(!data.voiceId)return decode(data,...args)
    if(hold)await new Promise(done=>{release=done})
    const b=ctx.createBuffer(1,ctx.sampleRate*5,ctx.sampleRate)
    decoded.set(b,data.voiceId)
    return b
  }
  ctx.createBufferSource=()=>{
    const s=source(),start=s.start.bind(s),stop=s.stop.bind(s)
    s.start=(...args)=>{
      if(decoded.has(s.buffer)){playing=s;started.push(decoded.get(s.buffer))}
      return start(...args)
    }
    s.stop=(...args)=>{
      if(decoded.has(s.buffer))stopped.push(decoded.get(s.buffer))
      return stop(...args)
    }
    return s
  }
  Object.assign(missionTest,{
    start(n){
      if(HomeRun.active)HomeRun.exit(false)
      stopMapBgm()
      G.phase=G.mode='menu'
      started.length=stopped.length=0
      prepareCourse(n)
      HomeRun.start(n)
      if(!missionTest.state()?.mission)throw Error('Missing mission '+n)
    },
    async step(frames){
      for(let i=0;i<frames;i++)HomeRun.tick(1/60)
      await new Promise(done=>setTimeout(done,0))
      return started.slice()
    },
    finishLine(){
      // Trigger the real queue handoff without waiting five seconds per clip.
      const end=playing?.onended
      if(end){playing.onended=null;playing.stop();end()}
    },
    hold(){hold=true},
    release(){hold=false;release()},
    voices,old,stopped
  })
}

async function run(){
  const browser=await chromium.launch({channel:process.env.CHANNEL||'msedge',
    args:['--mute-audio','--autoplay-policy=no-user-gesture-required','--disable-background-networking']})
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
      viewport:{width:320,height:510},deviceScaleFactor:1,reducedMotion:'reduce'})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    await p.route('**/*',r=>{
      const url=new URL(r.request().url()),file=url.pathname.split('/').pop()
      if(!url.href.startsWith(base))return r.abort()
      if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:game})
      const src=path.join(root,file)
      if(/\.(js|css)$/.test(file)&&fs.existsSync(src))return r.fulfill({path:src})
      return r.abort()
    })
    await p.addInitScript(()=>{
      localStorage.setItem('hideSeekName','任務解說')
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}
        setSize(w,h){this.domElement.width=w;this.domElement.height=h}
        setPixelRatio(n){this.ratio=n}
        getPixelRatio(){return this.ratio}
        render(){}
      }
      const frame=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==='animate'?0:frame(fn)
    })
    await p.goto(base+'index.html?openExternalBrowser=1',{timeout:120000})
    await p.waitForFunction(()=>window.gameReady,null,{timeout:120000})
    for(const file of ['home-run-art','run-cast','run-events','run-missions','home-run'])
      await p.addScriptTag({url:base+file+'.js'})
    await p.evaluate(setup)
    for(let n=1;n<=20;n++){
      const heard=await p.evaluate(async n=>{
        const {start,step}=missionTest
        start(n)
        return [await step(40),await step(20),await step(60)]
      },n)
      assert.deepEqual(heard,[[],['mission'+n],['mission'+n]],'level '+n+' intro')
    }
    console.log('PASS 20 unique mission introductions, one per start, no legacy opening')
    for(const fast of [false,true]){
      const keys=await p.evaluate(async fast=>{
        const {start,state,step,finishLine,stopped}=missionTest
        start(1)
        const r=state()
        r.heroIndex=3
        for(const item of r.items)item.obj.visible=false
        await step(60)
        if(!fast)finishLine()
        // Deliberately visit the fridge before the drawer. Narration must
        // count actual pickups, not use a fixed voice for each location.
        const history=[]
        if(fast)document.querySelector('#missionFold').click()
        for(const i of [2,0,1]){
          const {x,y,z,name}=r.journey.keys[i]
          playerPos.set(x,y,z)
          G.grounded=true;G.climb=false;G.vy=0
          r.prevY=r.floor=y
          const heard=await step(10)
          if(r.journey.count!==history.length+1)throw Error('Missed key at '+i)
          const acquired=document.querySelector('.questPickup'),todo=document.querySelector('.questHow')
          const left=3-r.journey.count
          if(!acquired.getClientRects().length||!acquired.innerText.includes(name+'鑰匙 '+r.journey.count+'/3')||
            !acquired.innerText.includes(left?'還差 '+left+' 把':'集齊'))throw Error('Incorrect key receipt '+acquired.textContent)
          if(!todo.innerText.includes(['電視櫃','沙發','打開籠子'][history.length]))throw Error('Wrong next step '+todo.innerText)
          history.push(heard)
        }
        if(r.mission.done||r.boss.active||r.journey.gates.length)throw Error('Skipped rescue')
        if(fast&&stopped.includes('mission1'))throw Error('Key interrupted the mission intro')
        if(!fast&&(!stopped.includes('key1')||!stopped.includes('key2')))throw Error('Obsolete key count still playing')
        finishLine()
        history.push(await step(1))
        return history
      },fast)
      const intro=['mission1'],one=[...intro,'key1'],two=[...one,'key2']
      assert.deepEqual(keys,fast?[intro,intro,intro,intro]:[one,two,two,two],'key narration, fast='+fast)
    }
    console.log('PASS house key narration, no stale cues or premature portal before rescuing Snow')
    const checks=await p.evaluate(async()=>{
      const {state,start,step,lose,voices,old,stopped}=missionTest
      const out={}
      // The main narration pack can be much slower than the mission bank.
      delete GameAssets.narration
      delete GameAssets.missionVoice
      start(1)
      out.pending=await step(65)
      GameAssets.missionVoice=voices
      out.late=await step(60)
      GameAssets.narration=old
      HomeRunNarration.say('star')
      out.noInterruption=await step(5)
      lose(state())
      out.respawn=await step(150)
      if(state().loss||!state().lives)throw Error('Did not respawn')
      HomeRun.restart()
      out.fresh=await step(60)
      prefs.runVoice=false;notifyRunVoice()
      out.stopped=stopped.slice()
      start(2);out.muted=await step(90)
      soundOn=false;prefs.runVoice=true;notifyRunVoice()
      start(2);out.silent=await step(90)
      soundOn=true;notifyRunVoice()
      start(2);await step(10);HomeRun.exit(false)
      out.earlyExit=await step(90)
      start(3);missionTest.hold()
      await step(60)
      HomeRun.exit(false);missionTest.release()
      out.stale=await step(1)
      return out
    })
    assert.deepEqual(checks,{
      pending:[],late:['mission1'],noInterruption:['mission1'],respawn:['mission1'],
      fresh:['mission1','mission1'],stopped:['mission1','mission1'],
      muted:[],silent:[],earlyExit:[],stale:[]
    })
    assert.deepEqual(errors,[])
    console.log('PASS delayed bank, reaction priority, respawn, restart, voice and sound toggles, exit and delayed decode')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
