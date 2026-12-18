// Run with node tests/voice.cjs. Real WebRTC audio in Edge with synthetic input.
// Only the lobby voice module is loaded. Signaling stays in memory on localhost.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const raw=fs.readFileSync(process.argv[2]||path.join(__dirname,'..','index.html'),'utf8')
const voice=raw.split('// LOBBY VOICE BEGIN')[1].split('// LOBBY VOICE END')[0]

function install(){
  const id=+location.pathname.slice(1)
  const $=name=>document.getElementById(name)
  const MP_ICE={iceServers:[]},mpDiscSockets={},G={phase:'menu'}
  const mpName=()=>'player'+id,mpChatTopic=()=>'test',mpChatAnyReady=()=>true
  const mpChatPublish=msg=>parent.send(msg)
  let ctx,gain,mic
  navigator.mediaDevices.getUserMedia=async ()=>{
    ctx=new AudioContext({sampleRate:48000})
    await ctx.resume()
    const oscillator=ctx.createOscillator(),dest=ctx.createMediaStreamDestination()
    oscillator.frequency.value=240+id*40
    oscillator.type='triangle'
    gain=ctx.createGain()
    gain.gain.value=.25
    oscillator.connect(gain).connect(dest)
    oscillator.start()
    mic=dest.stream.getAudioTracks()[0]
    return dest.stream
  }
  // MODULE
  window.test={
    join:lobbyVoiceJoin,receive:lobbyVoiceReceive,mute:lobbyVoiceMute,
    leave(){lobbyVoiceLeave();return ctx?.close()},
    silent(on){gain.gain.value=on?0:.25},
    ready:()=>[...lobbyVoice?.peers.values()||[]].filter(voiceConnected).length,
    released:()=>!lobbyVoice&&mic.readyState==='ended'&&!document.querySelector('audio'),
    status:()=>$("voiceStatus").textContent,
    // Inject transport reports into one outgoing link while leaving the others live.
    async sample(rtt,loss){
      const v=lobbyVoice,c=[...v.peers.values()][0]
      const pc=c.pc,orig=pc.getStats
      pc.getStats=async()=>[{type:'remote-inbound-rtp',kind:'audio',roundTripTime:rtt,fractionLost:loss}]
      try{
        await voiceCheck(v,c)
        for(let i=0;c.settingRate&&i<100;i++)await new Promise(ok=>setTimeout(ok,10))
      }finally{pc.getStats=orig}
      return [...v.peers.values()].map(link=>link.sender.getParameters().encodings[0].maxBitrate)
    },
    async stats(){
      return Promise.all([...lobbyVoice.peers.values()].map(async c=>{
        const report=await c.pc.getStats()
        const result={limit:c.sender.getParameters().encodings[0]?.maxBitrate,rx:0,tx:0,header:0,pkts:0,energy:0}
        for(const s of report.values()){
          if(s.type==='outbound-rtp'){
            result.tx+=s.bytesSent
            result.header+=s.headerBytesSent||0
            result.pkts+=s.packetsSent
          }
          if(s.type==='inbound-rtp'){
            result.rx+=s.bytesReceived
            result.energy+=s.totalAudioEnergy||0
          }
        }
        return result
      }))
    }
  }
}
async function measure(){
  const clients=[...document.querySelectorAll('iframe')].map(f=>f.contentWindow.test)
  const group=clients.slice(0,8),wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const peers=()=>group.map(c=>c.ready())
  const read=()=>Promise.all(group.map(c=>c.stats()))
  window.send=msg=>setTimeout(()=>clients.forEach(c=>c.receive(msg)),1)
  await Promise.all(group.map(c=>c.join()))
  const start=performance.now()
  while(peers().some(n=>n!==7)){
    if(performance.now()-start>22000)throw Error('8P call did not connect '+peers())
    await wait(100)
  }
  const joinMs=Math.round(performance.now()-start)
  await clients[8].join()
  await wait(1700)
  const full=clients[8].released()&&clients[8].status().includes('已滿')
  const result={joinMs,full,ninth:[clients[8].released(),clients[8].status(),clients[8].ready()]}
  for(const phase of ['active','silence','mute','resume']){
    if(phase==='silence')group.forEach(c=>c.silent(true))
    if(phase==='mute')group.forEach(c=>{c.mute();c.silent(false)})
    if(phase==='resume')group.forEach(c=>c.mute())
    await wait(1100)
    const a=(await read()).flat(),t=performance.now()
    await wait(phase==='active'?4500:2100)
    const b=(await read()).flat(),sec=(performance.now()-t)/1000
    const perUser=key=>Math.round(b.reduce((n,r,i)=>n+r[key]-a[i][key],0)/8/sec)
    result[phase]={links:b.length,audible:b.filter((r,i)=>r.energy-a[i].energy>0.0001*sec).length,
      meanEnergy:b.reduce((v,r,i)=>v+r.energy-a[i].energy,0)/b.length/sec,packets:perUser('pkts'),payload:perUser('tx'),headers:perUser('header'),
      limits:[...new Set(b.map(r=>r.limit))]}
  }
  group[0].mute()
  await wait(750)
  const before=await group[0].stats()
  await wait(1300)
  const after=await group[0].stats()
  result.listening=after.every((s,i)=>s.energy>before[i].energy+.0001&&s.pkts===before[i].pkts)
  group[0].mute()
  await wait(500)
  result.limited=await group[0].sample(.55,.18)
  for(let i=0;i<3;i++)result.recovered=await group[0].sample(.06,0)
  await Promise.all(clients.map(c=>c.leave()))
  result.released=clients.every(c=>c.released())
  return result
}
async function main(){
  const browser=await chromium.launch({channel:process.env.CHANNEL||'msedge',args:[
    '--autoplay-policy=no-user-gesture-required','--disable-background-networking',
    '--disable-background-timer-throttling','--disable-renderer-backgrounding','--mute-audio'
  ]})
  try{
    const p=await browser.newPage()
    const errors=[]
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    const controls=['mpChatWrap','voicePanel','voiceJoin','voiceMembers','voiceResume','voiceStatus','voiceMute','voiceCount','voiceLeave'].map(id=>'<div id="'+id+'"></div>').join('')
    const child=controls+'<script>('+install.toString().replace('// MODULE',()=>voice)+')()</script>'
    const parent=Array.from({length:9},(_,i)=>'<iframe src="/'+i+'"></iframe>').join('')
    await p.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:r.request().url()==='https://localhost/'?parent:child}))
    await p.goto('https://localhost/')
    const result=await p.evaluate(measure)
    console.log(JSON.stringify(result))
    assert.deepEqual(errors,[])
    assert(result.full&&result.released)
    for(const key of ['active','resume'])assert.equal(result[key].audible,56)
    assert.equal(result.mute.audible,0)
    assert.equal(result.mute.packets,0)
    assert(result.active.packets<240&&result.active.packets>0)
    assert(result.listening)
    assert.deepEqual(result.limited,[11000,...Array(6).fill(14000)])
    assert.deepEqual(result.recovered,Array(7).fill(14000))
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
