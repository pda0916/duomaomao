// Run node tests/music.cjs. Only local Web Audio, with no microphone or network.
const {chromium}=require("playwright-core")
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict")

function install(){
  function check(ok,message){if(!ok)throw new Error(message)}
  window.musicTest={
    maps:()=>Object.keys(stationMaps),
    async render({map,preview}){
      const cfg=MAP_BGM[map],rate=24000
      const size=bgmBar(cfg,0,0).length,seconds=size*15/cfg.bpm
      // Chord patterns index the four chord tones. Bass and melody use scale degrees.
      for(const row of [cfg.pick,cfg.comp])
        check(/^[1-4.* -]+$/.test(row),map+' invalid chord index in '+row)
      for(const [roots,part] of cfg.phrases){
        check(/^[1-7]{4}$/.test(roots)&&part.split('|').length===4,map+' phrase')
        for(const s of [...part.split('|'),cfg.bass,cfg.pick,cfg.comp])
          check(s.replace(/ /g,'').length===size,map+' length '+s)
      }
      // Render the entire arrangement using the same scheduler as the live game.
      const bars=64,frames=Math.ceil(bars*seconds*rate)
      const ctx=audioCtx=new OfflineAudioContext(2,frames,rate)
      currentBase=map;G.phase="seekPhase";G.timeLeft=90
      startMapBgm(map);clearInterval(bgm.timer)
      check(bgm.map===map,map+' not started')
      // Keep only one bar queued. Scheduling the whole score at once makes
      // the browser mix thousands of inactive nodes during offline playback.
      const jobs=[]
      bgmSchedule(cfg,0,seconds,1)
      for(let i=1;i<bars;i++){
        jobs.push(ctx.suspend(i*seconds-.32).then(()=>{
          bgmSchedule(cfg,ctx.currentTime,(i+1)*seconds,i<8?1:i<16?0:i<56?2:3)
          return ctx.resume()
        }))
      }
      const [buffer]=await Promise.all([ctx.startRendering(),...jobs])
      stopMapBgm();audioCtx=null;G.phase="menu"
      const left=buffer.getChannelData(0),right=buffer.getChannelData(1)
      let peak=0,sum=0,quiet=1,delta=0,block=0
      const bar=Math.round(rate*seconds)
      for(let i=0;i<frames;i++){
        const v=(left[i]+right[i])/2
        peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]))
        block+=v*v;sum+=v*v
        if((i+1)%bar===0){quiet=Math.min(quiet,Math.sqrt(block/bar));block=0}
        if(i<4*bar)delta+=Math.abs(left[i]-left[i+4*bar])
      }
      check(peak<.4&&quiet>.001&&delta/bar>.005,map+' levels')
      const result={map,seconds:Math.round(bars*seconds),peak:peak.toFixed(3),rms:Math.sqrt(sum/frames).toFixed(4),quiet:quiet.toFixed(4)}
      if(preview){
        const frames=4*bar,chunk=new Int16Array(frames*2)
        for(let i=0;i<frames;i++){
          const gain=5*Math.min(1,i/600,(frames-i)/9000)*32767
          chunk[2*i]=left[i]*gain;chunk[2*i+1]=right[i]*gain
        }
        const a=new Uint8Array(chunk.buffer)
        result.pcm=''
        for(let i=0;i<a.length;i+=24576)result.pcm+=btoa(String.fromCharCode(...a.subarray(i,i+24576)))
      }
      return result
    },
    live(){
      G.phase='menu';currentBase='home'
      ensureAudio();check(!bgm.timer,'menu music')
      G.phase='hidePhase';startMapBgm('home')
      const first=bgm.timer
      ensureAudio();check(first&&first===bgm.timer&&bgmIntensity()===0,'duplicate BGM')
      G.phase='seekPhase';G.timeLeft=80;check(bgmIntensity()===1,'seek')
      duel={at:mpHostNow()+2000};check(bgmIntensity()===0,'prepare')
      duel.at-=3000;check(bgmIntensity()===2,'battle')
      duel.at-=DUEL_MS-15000;check(bgmIntensity()===3,'finale')
      duel=null;currentBase='yangmei';startMapBgm(currentBase)
      check(first!==bgm.timer&&bgm.map===currentBase,'change map')
      bgmSchedule(MAP_BGM[currentBase],4,4.32,1)
      check(bgm.next>=4.32&&bgm.next<4.5,'audio clock recovery')
      const slider=$('musicVolume')
      slider.value=0;slider.oninput()
      check(!bgm.timer&&soundOn&&JSON.parse(localStorage.seekControls2).music===0,'music only mute')
      slider.value=45;slider.oninput();check(bgm.timer&&bgmVolume()===.45,'volume')
      $('btnSound').click();check(!bgm.timer&&!soundOn,'master mute')
      $('btnSound').click();check(bgm.timer&&soundOn,'master on')
      $('resetPrefs').click();check(bgmVolume()===.75,'reset volume')
      G.phase='menu';startMapBgm(currentBase)
      check(!bgm.timer&&!bgm.gain&&!bgm.nodes.length&&!bgm.bus,'cleanup')
    }
  }
}
function medley(file,chunks){
  const pcm=Buffer.concat(chunks),header=Buffer.alloc(44)
  header.write('RIFF');header.writeUInt32LE(pcm.length+36,4);header.write('WAVEfmt ',8)
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(2,22)
  header.writeUInt32LE(24000,24);header.writeUInt32LE(96000,28);header.writeUInt16LE(4,32)
  header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(pcm.length,40)
  fs.writeFileSync(file,Buffer.concat([header,pcm]))
}
async function run(){
  const html=fs.readFileSync(path.join(__dirname,"..","index.html"),"utf8")
    .replaceAll('new THREE.WebGLRenderer(', 'new window.NoGpu(')
    .replace('function updateCamera(dt){',()=>';('+install.toString()+')();\nfunction updateCamera(dt){')
  const browser=await chromium.launch({channel:'msedge',args:['--disable-background-networking']})
  try{
    const page=await browser.newPage({viewport:{width:390,height:800}}),errors=[],chunks=[]
    page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
    await page.route('**/*',r=>r.request().url()==='https://localhost/'?r.fulfill({contentType:'text/html',body:html}):r.abort())
    await page.addInitScript(()=>{
      window.NoGpu=class{constructor(){this.domElement=document.createElement("canvas");this.shadowMap={}} setPixelRatio(){} setSize(){} render(){}}
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      const raf=window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==='animate'?0:raf(f)
    })
    await page.goto('https://localhost/')
    const maps=await page.evaluate(()=>musicTest.maps())
    assert(maps.length>=8)
    for(const map of maps){
      const result=await page.evaluate(input=>musicTest.render(input),{map,preview:!!process.argv[2]})
      if(result.pcm){chunks.push(Buffer.from(result.pcm,'base64'));delete result.pcm}
      console.log(JSON.stringify(result))
    }
    await page.evaluate(()=>musicTest.live())
    assert.deepEqual(errors,[])
    if(process.argv[2])medley(process.argv[2],chunks)
    console.log('Music controls and cleanup passed')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack);process.exitCode=1})
