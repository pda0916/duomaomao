// Run node tests/hide-score.cjs. Offline, no GPU or audio output.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')

function inspect(){
  function check(ok,label){if(!ok)throw Error(label)}
  const maps=Object.values(stationMaps).filter(m=>!m.battleOnly).map(m=>m.id).sort()
  check(maps.length===9&&maps.join()===Object.keys(HIDE_SCORES).sort().join(),'hide map coverage')
  ensureAudio()
  Object.assign(G,{mode:'hide',phase:'hidePhase',timeLeft:30,multi:false,mpFound:false})
  for(const id of maps){
    const score=HIDE_SCORES[id],{length,themes,bpm,key,ost}=score
    const fits=s=>typeof s==='string'&&s.replace(/\s/g,'').length===length
    check(Number.isFinite(key)&&Number.isFinite(bpm)&&bpm>0,id+' tempo or key')
    check([12,16].includes(length)&&fits(ost),id+' ostinato')
    check(Array.isArray(themes)&&themes.length===4,id+' themes')
    for(const [i,theme] of themes.entries()){
      const bars=theme.split('|')
      check(bars.length===4&&bars.every(fits),id+' theme '+i+': '+theme)
    }
    currentBase=id
    startMapBgm(id)
    check(bgm.timer&&bgm.map===id&&bgm.hide===score,id+' playback')
  }

  // The map ID alone cannot determine whether to reuse the existing timer.
  const map=currentBase,first=bgm.timer
  G.phase='seekPhase';G.timeLeft=80
  startMapBgm(map)
  check(bgm.timer===first,'search phase restarted the same music')
  duel={at:mpHostNow()-1000};mp.battle=true
  startMapBgm(map)
  check(bgm.timer&&bgm.hide===null,'battle retained hide music')
  duel=null;mp.battle=false
  G.mode='seek';G.phase='play'
  startMapBgm(map)
  const playing=()=>bgm.timer&&bgm.hide===HIDE_SCORES[map]
  const silent=()=>!bgm.timer&&!bgm.gain&&bgm.hide===null
  check(playing(),'return to hide on same map')
  const slider=$('musicVolume')
  slider.value=0;slider.oninput();check(silent()&&soundOn,'music mute')
  slider.value=50;slider.oninput();check(playing(),'music restore')
  $('btnSound').click();check(silent()&&!soundOn,'master mute')
  $('btnSound').click();check(playing()&&soundOn,'master restore')
  G.phase='menu';startMapBgm(map);check(silent(),'menu cleanup')

  const quiet=label=>check(hideThreat()===0,label)
  function approach(label,move){
    const v=[16,3,.3].map(d=>{move(d);return hideThreat()})
    check(v.every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&
      v[0]<=v[1]&&v[1]<=v[2]&&v[0]<v[2],label+' threat '+v)
  }
  playerPos.set(0,0,0)
  seeker.group.visible=true
  G.mode='hide';G.phase='seekPhase';G.seekerEnterTimer=0
  approach('solo',d=>seeker.group.position.set(d,0,0))
  G.timeLeft=0;quiet('expired');G.timeLeft=80
  G.phase='hidePhase';quiet('preparation')
  G.phase='caught';quiet('caught')
  G.phase='seekPhase';G.mpFound=true;quiet('spectating')
  G.mpFound=false;paused=true;quiet('paused');paused=false
  G.mode='seek';G.phase='play';quiet('solo seeker')
  G.mode='hide';G.phase='seekPhase';duel={at:mpHostNow()-1000};quiet('battle');duel=null
  G.phase='end';quiet('end')

  // Keep the first seeker far away. A second seeker should drive the music.
  Object.assign(G,{multi:true,phase:'seekPhase',mpRole:'hider'})
  mp.myId='me';mp.phase='seekPhase';mp.players=['me','far','near'].map(id=>({id}))
  mpSetSeekerIds(['far','near'])
  for(const id of mp.seekerIds){
    const group=new THREE.Group()
    group.position.set(18,0,0)
    mp.remotes[id]={kid:{group},x:18,y:0,z:0,role:'seeker',hasState:true}
  }
  const r=mp.remotes.near
  approach('multiplayer',d=>{r.x=d;r.kid.group.position.x=d})
  G.mpFound=true;quiet('multiplayer spectating');G.mpFound=false
  G.mode='seek';G.mpRole='seeker';mpSetSeekerIds(['me','near']);quiet('multiplayer seeker')
}

async function run(){
  const marker='function updateCamera(dt){'
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8')
    .replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
    .replace(marker,()=>';window.inspectMusic='+inspect.toString()+';\n'+marker)
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const page=await browser.newPage({serviceWorkers:'block'}),errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',r=>r.request().url()==='https://localhost/'?r.fulfill({contentType:'text/html',body:html}):r.abort())
    await page.addInitScript(()=>{
      window.NoGpu=class{constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}setPixelRatio(){}setSize(){}render(){}}
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      const raf=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==='animate'?0:raf(f)
    })
    await page.goto('https://localhost/')
    await page.evaluate(()=>window.inspectMusic())
    assert.deepEqual(errors,[])
    console.log('PASS nine hide scores, same-map battle switch, mute, cleanup and solo/multiplayer threat')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
