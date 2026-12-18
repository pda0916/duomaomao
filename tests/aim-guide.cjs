// Run node tests/aim-guide.cjs [optional screenshot prefix]. No public rooms.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
function install(){
  let now=Date.now()
  Date.now=()=>now
  window.beginGuide=()=>{
    selectMap('yangmei');$('soloSize').value='4';startSoloBattle(false)
    return duel.at-now
  }
  window.drawGuide=ms=>{
    now=duel.at+ms
    animate()
    const guide=$('aimGuide'),r=guide.getBoundingClientRect(),hits=[]
    const count=$('readyCount').getBoundingClientRect()
    for(const id of ['battleTimer','battleRoster','battleRadar','btnAction','btnGrenade','btnJump','btnClimb','joy','crosshair','readyCount']){
      const b=$(id).getBoundingClientRect()
      if(r.left<b.right&&r.right>b.left&&r.top<b.bottom&&r.bottom>b.top)hits.push(id)
      if(!['crosshair','readyCount'].includes(id)&&count.left<b.right&&count.right>b.left&&count.top<b.bottom&&count.bottom>b.top)hits.push('count-'+id)
    }
    return {shown:r.width>0,phase:$('battlePhase').textContent,hits,labels:guide.innerText,
      count:count.width?$('readySeconds').textContent:'',time:$('battleClock').textContent,
      sight:getComputedStyle($('crosshair')).visibility==='visible',toast:$('toast').textContent,
      fits:r.left>=0&&r.top>=0&&r.right<=innerWidth&&guide.scrollWidth<=guide.clientWidth,
      error:$('err').style.display==='block'?$('err').textContent:''}
  }
}
async function run(){
  const marker='function updateCamera(dt){'
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8')
    .replace(marker,()=>';('+install.toString()+')();\n'+marker)
  const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader','--disable-background-networking']})
  const errors=[],prefix=process.argv[2]
  try{
    const p=await browser.newPage({viewport:{width:390,height:820},isMobile:true,hasTouch:true,serviceWorkers:'block'})
    p.on('pageerror',e=>errors.push(e.message))
    await p.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html',body:html}):r.abort())
    await p.addInitScript(()=>{
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      const raf=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==='animate'?0:raf(f)
    })
    await p.goto('https://localhost/')
    assert.equal(await p.evaluate(()=>beginGuide()),3000)
    const draw=ms=>p.evaluate(t=>drawGuide(t),ms)
    const first=await draw(-3000)
    assert(first.shown&&first.phase==='備戰')
    assert.equal(first.count,'3')
    for(const [ms,num] of [[-2001,'3'],[-2000,'2'],[-1001,'2'],[-1000,'1']]){
      const view=await draw(ms)
      assert(!view.sight&&view.count===num&&view.time==='0:0'+num)
    }
    assert.match(first.labels,/變紅自動開火/)
    assert.match(first.labels,/瞄準輔助微調彈道/)
    for(const [width,height] of [[390,820],[375,667],[320,568],[328,480],[844,390],[667,375],[568,320],[1024,768]]){
      await p.setViewportSize({width,height})
      await p.waitForTimeout(180)
      const guide=await draw(-1000)
      if(prefix)await p.screenshot({path:prefix+'-'+width+'.png'})
      if(!guide.shown||guide.count!=='1'||!guide.fits||guide.hits.length||guide.error)errors.push({width,height,guide})
    }
    await p.evaluate(()=>{
      for(const id of ['aimAssist','aimFire'])document.getElementById(id).click()
    })
    const manual=await draw(-1)
    assert(manual.shown&&manual.labels.includes('按住「發射」連射')&&manual.labels.includes('瞄準輔助關閉'))
    const battle=await draw(0)
    assert(!battle.shown&&battle.phase==='對戰')
    assert(!battle.count&&battle.sight&&battle.toast==='開戰！')
    assert.deepEqual(errors,[])
    console.log('PASS 4v4 opening guide, layout, controls, settings and 3-second cutoff')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
