// node tests/roam-bridge.cjs — follow the actual guidance using walking only.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
// Fix the draw to include the optional star below the bridge on every run.
const script=fs.readFileSync(path.join(root,'home-run.js'),'utf8')
  .replace('window.HomeRun={start','window.runState=()=>level;window.HomeRun={start')
  .replace(/r\.seed=r\.team\?\.seed[^;]+;/,'r.seed=850;')

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
      viewport:{width:390,height:844},deviceScaleFactor:1,reducedMotion:'reduce'})
    const errors=[]
    p.on('pageerror',err=>errors.push(err.message))
    await p.route('**/*',r=>{
      const url=r.request().url()
      if(!url.startsWith(base))return r.abort()
      const file=new URL(url).pathname.split('/').pop()
      if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:script})
      if(file==='home-run-art.js')return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await p.addInitScript(()=>{
      localStorage.setItem('hideSeekName','測試小白')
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
    await p.goto(base+'index.html?roam=1')
    await p.waitForFunction(()=>window.gameReady)
    await p.evaluate(()=>runHeroes.select(3)) // Patrol timing must not alter the walk.
    await p.tap('#runSolo')
    await p.waitForFunction(()=>window.HomeRun?.exploring)
    for(const sample of [
      ['雨林長橋',[0,0,5.5]],['雨林長橋',[0,0,0]],
      ['雨林長橋',[-5.5,0,-5.5]],['雨林長橋',[5.5,0,5.5]],
      ['雨林長橋',[-7.8,.96,4.2]],['雨林長橋',[7.8,.96,-4.2]],
      ['雨林長橋',[-7.8,1.92,0]],['東側石階',[7.8,0,7.2]],
      ['橋下通道',[-1.8,0,0]],['橋下通道',[3.62,1.92,.02]],
      ['橋下通道',[-7.8,.96,-4.2]],
      // Three upper walkways now hold only a relic, without a stacked star.
      ['東側露臺',[0,0,0],4,true],['東側露臺',[0,0,5.8],6],
      ['玻璃空橋',[8,0,0],7,true],['西側步道',[-8,0,0],7],
      ['東側走道',[4.72,0,-.46],8],['迴廊頂層',[0,0,6.3],9],
      // New landmarks on the deck and in the water directly below it.
      ['西側橋頭',[-7.8,0,0]],['長橋西側水道',[-1.8,0,0]],
      ['西側露臺',[0,0,0],4],['西側露臺',[0,0,5.8],6,true],
      ['空橋北端',[8,0,0],7],['西側步道北端',[-8,0,0],7],
      ['西側走道',[-4.72,0,.46],8],['迴廊中央',[0,0,6.3],9]
    ]){
      const trace=await p.evaluate(([name,start,n=3,relic=false])=>{
        goMenu()
        HomeRun.start(n)
        const r=runState(),quest=r.journey
        const i=relic?quest.keys.findIndex(k=>k.name===name):r.spots.findIndex(([label])=>label===name)
        const log=[],pos=playerPos,guide=$('starGuide')
        const check=(ok,why)=>{
          if(!ok)throw Error(JSON.stringify({why,name,start,pos:pos.toArray(),turn:r.turn,log:log.slice(-8)}))
        }
        check(i>=0&&r.heroIndex===3&&currentBase===runSoloData.courses[n][0],'test level')
        check(r.trail.visible&&guide.getAttribute('aria-pressed')==='true','default guide')
        // Set only the starting situation. After that use normal walking.
        check(r.items.length===120&&r.goal===120,'route size')
        if(relic){
          for(const [j,key] of quest.keys.entries())key.obj.visible=j===i
          quest.count=2
        }
        for(let j=0;j<r.items.length;j++)if(relic||j!==i)HomeRun.resolvePickup('star',j,true)
        pos.fromArray(start)
        r.floor=r.prevY=pos.y
        if(!relic&&r.seekingKeys)$('gateGuide').click()
        check(r.seekingKeys===relic&&r.stars===(relic?120:119),'last pickup guide')
        const [x,y,z]=relic?quest.points[i]:r.spots[i].slice(1)
        const taken=()=>relic?!quest.keys[i].obj.visible:r.items[i].taken
        r.nextRoute=0
        let climbed=false,sawStairs=false,dist=0,arrival
        const mark=new THREE.Matrix4()
        for(let t=0;t<900&&G.phase==='play';t++){
          const before=pos.clone()
          lastT=performance.now()-1000/30
          animate()
          if(frameErrorShown)throw Error($('err').textContent)
          dist+=pos.distanceTo(before)
          if(taken()){arrival=pos.clone();break}
          if(G.phase!=='play'||r.junction)break
          check((relic?r.keyTarget:r.target)===i&&r.turn.every(Number.isFinite),'wrong turn')
          if(t%15===0)log.push([pos.x,pos.y,pos.z,...r.turn].map(k=>+k.toFixed(2)))
          if(!t&&y!==start[1])check(guide.innerText.includes('樓梯')||guide.innerText.includes('階梯'),'missing stairs hint')
          if(pos.y>.22&&pos.y<Math.max(y,start[1])-.09&&(n!==3||Math.abs(Math.abs(pos.x)-7.8)<1.1))climbed=true
          if(y===0&&start[1]===0)check(pos.y<.1,'stay below deck')
          for(let k=0;k<r.trail.count;k++){
            r.trail.getMatrixAt(k,mark)
            const [mx,my,mz]=mark.elements.slice(12,15)
            if(my>.24&&my<Math.max(1,Math.max(y,start[1])-.05)&&
              (n!==3||Math.abs(Math.abs(mx)-7.8)<1.1&&Math.abs(mz)>1.6))sawStairs=true
          }
          const [tx,tz]=r.turn
          camYaw=camYawSm=Math.atan2(pos.x-tx,pos.z-tz)
          keys.w=Math.hypot(pos.x-tx,pos.z-tz)>.13
        }
        keys.w=false
        check(r.stars===120&&taken()&&arrival&&(!relic||quest.count===3),'failed to walk to pickup')
        check(G.phase==='play'&&!G.won&&!r.junction&&r.seekingKeys&&r.trail.visible,
          'last star should switch to the secret passage guide without clearing the stage')
        check(Math.hypot(x-arrival.x,z-arrival.z)<=(relic ? .56 : 1.06)+1e-6,'pickup too far away')
        // Attraction can collect a star on the penultimate stair. Keep
        // walking onto the actual deck before checking its support.
        const onDeck=()=>Math.abs(y-pos.y)<.1&&Math.abs(supportHeight(pos.x,pos.z,pos.y+.06,true)-y)<.1
        for(let t=0;t<20&&!relic&&!onDeck();t++){
          const before=pos.clone()
          camYaw=camYawSm=Math.atan2(pos.x-x,pos.z-z)
          keys.w=true
          lastT=performance.now()-1000/30
          animate()
          if(frameErrorShown)throw Error($('err').textContent)
          dist+=pos.distanceTo(before)
        }
        keys.w=false
        check(onDeck()&&Math.hypot(x-pos.x,z-pos.z)<=1.06+1e-6,'wrong surface')
        if(y!==start[1])check(climbed&&sawStairs,'missing stair walk or elevated arrows')
        else check(!climbed&&!sawStairs,'unnecessary stair detour')
        return dist.toFixed(1)
      },sample)
      console.log('PASS',sample[0],sample[1].join(','),trace+'m')
    }
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack.slice(0,1200));process.exitCode=1})
