// Offline browser checks with real character models, the bundled Three.js
// and a compact fixture of level pickup positions (not a phone FPS test).
const fs=require('node:fs'),path=require('node:path')
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const file=name=>path.join(__dirname,'..',name)
const read=name=>fs.readFileSync(file(name),'utf8')

async function main(){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||
    (fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),
    args:['--enable-unsafe-swiftshader','--mute-audio','--disable-background-networking']})
  try{
    const page=await browser.newPage({viewport:{width:375,height:667},hasTouch:true,isMobile:true})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><div id="runHUD"></div>')
    const src=read('index.html'),start=src.indexOf('globalThis.THREE=Object.assign')
    assert.ok(start>0)
    await page.addScriptTag({content:src.slice(src.lastIndexOf('<script>',start)+8,src.indexOf('</script>',start))})
    await page.addScriptTag({content:'const T=THREE;'+src.slice(src.indexOf('  function kit()',src.indexOf('const ChronoArt=')),src.indexOf('  function book(',src.indexOf('const ChronoArt=')))+';const ChronoArt={kit}'})
    for(const js of ['home-run-art.js','run-cast.js','run-events.js'])await page.addScriptTag({path:file(js)})
    assert.deepEqual(errors,[])
    await page.evaluate(()=>{
      // Identity shuffle for reproducible encounter order.
      Math.random=()=>.999999
      const check=window.check=(condition,why)=>{if(!condition)throw Error(why)}
      window.make=number=>{
        const p=new THREE.Vector3(),root=new THREE.Group(),powers=[],messages=[]
        const foes=[true,false].map(questEnemy=>{
          const obj=new THREE.Group(),mat=new THREE.MeshStandardMaterial({color:0x6158ce})
          obj.add(new THREE.Mesh(new THREE.BoxGeometry(),mat))
          obj.position.z=questEnemy?-1:-2
          return {obj,questEnemy,mat}
        })
        const spots=Array.from({length:120},(_,i)=>['label'+i,i%12-5,0,Math.floor(i/12)-5])
        const r={number,spots,foes,items:spots.map(()=>({taken:false})),time:0,lives:3,stars:0,goal:120}
        const take=i=>{
          check(!r.items[i].taken,'duplicate star')
          r.items[i].taken=true;r.stars++
        }
        const run=RunEvents.start({r,p,root,
          tip:s=>messages.push(s),target:()=>({x:3,y:0,z:5,name:'測試地點'}),
          clear:()=>true,lane:()=>true,score:n=>r.score=(r.score||0)+n,
          star:take,grant:k=>powers.push(k),pop:()=>{},
          spawn(k,pos){const obj=RunCast.make(k);obj.position.copy(pos);root.add(obj);return obj}
        })
        const tick=(n=1)=>{for(let i=0;i<n;i++){r.time+=.05;run.tick(.05)}}
        const actor=name=>root.getObjectByName('quest-'+name)
        const approach=name=>{p.copy(actor(name).position);tick()}
        const prompt=document.getElementById('runEncounter')
        function finish(){
          run.dispose();run.dispose();tick(200)
          check(!document.getElementById('runGift')&&!document.getElementById('runEncounter'),'leftover event UI')
          check(!r.eventRush&&!r.eventRoom,'leftover event state')
          check(foes.every(f=>f.obj.children[0].material===f.mat),'patrol material leak')
        }
        return {p,r,take,tick,actor,approach,finish,foes,powers,prompt,root,messages,run}
      }
    })
    await page.evaluate(()=>{
      const a=make(2)
      a.tick(245)
      check(a.prompt.textContent.includes('黃金幽靈'),'gold event')
      check(a.run.brief.includes('20 秒'),'gold explanation')
      check(a.foes[0].obj.children[0].material===a.foes[0].mat,'quest enemy tinted')
      check(a.foes[1].obj.children[0].material!==a.foes[1].mat,'gold visible')
      a.foes[1].obj.visible=false;a.tick(20)
      check(a.r.stars===8,'eight stars once')
      check(!a.run.brief,'gold explanation after event')
      a.finish()
      const b=make(2)
      b.tick(245)
      check(b.prompt.textContent.includes('星星雨'),'rain event')
      b.tick(110)
      check(b.r.stars>0,'catch a star')
      const n=b.r.stars
      b.tick(180)
      check(b.r.stars===n,'no duplicate from standing still')
      b.finish()
      const c=window.shopTest=make(2)
      c.take(0);c.take(1);c.tick(245);c.approach('merchant')
      check(!c.prompt.disabled,'shop unlocked')
    })
    await page.locator('#runEncounter').tap()
    await page.locator('#runGift button').first().tap()
    await page.evaluate(()=>{
      const c=window.shopTest
      check(c.r.stars===2&&c.powers.includes('speed'),'shop spent quest stars')
      check(!c.r.eventRoom,'unpaused after purchase')
      c.tick(4);c.prompt.click()
      check(document.querySelector('#runGift button').disabled,'same credit spent twice')
      c.finish()
      const d=make(2)
      d.tick(245)
      check(d.prompt.textContent.includes('真假寶箱'),'mimic event')
      const chest=d.actor('chest')
      d.approach('chest');d.tick(28)
      d.approach('chest');d.tick(28)
      d.approach('chest')
      check(!chest.visible&&d.powers.includes('speed')&&d.r.stars===3,'catch hopping chest')
      d.finish()
      const e=make(2)
      e.tick(245)
      check(e.r.eventRush,'rush activated')
      e.tick(245)
      check(!e.r.eventRush&&e.powers.includes('shield'),'survival reward')
      e.finish()
      const f=window.vaultTest=make(2)
      f.tick(245)
      f.approach('crystal')
    })
    await page.locator('#runEncounter').tap()
    const gifts=page.locator('#runGift .treasures button')
    assert.equal(await gifts.count(),9)
    assert.equal(await page.evaluate(()=>vaultTest.r.eventRoom),true)
    await gifts.first().tap()
    await gifts.nth(4).tap()
    await page.keyboard.press('Escape')
    await page.evaluate(()=>{
      const f=window.vaultTest
      check(!f.r.eventRoom&&f.r.stars===1&&f.powers.includes('wings'),'bonus chamber')
      f.prompt.click()
      check(!f.r.eventRoom,'vault cannot reopen')
      f.finish()
      const sage=make(1)
      sage.approach('sage');sage.prompt.click()
      check(document.querySelector('dialog p').textContent.includes('測試地點'),'hint')
      sage.finish()
      const nurse=make(2)
      nurse.approach('nurse');nurse.tick(50)
      check(nurse.powers.length===1&&nurse.powers[0]==='life','one-time heal')
      nurse.finish()
      const fox=make(3)
      for(let i=0;i<3;i++){fox.approach('fox');fox.tick(29)}
      check(fox.powers.includes('water')&&fox.r.stars===3,'fox chase')
      fox.finish()
      for(const number of [4,8,12,16,20]){
        const s=make(number)
        s.approach('shadow')
        check(s.prompt.classList.contains('onShadow'),'missing shadow prompt on stage '+number)
        s.p.x+=2
        s.prompt.click()
        s.tick(2)
        check(s.prompt.hidden&&!s.prompt.classList.contains('onShadow'),'shadow prompt still active out of reach')
        s.finish()
      }
      const shadow=make(4)
      shadow.approach('shadow');shadow.prompt.click()
      check(shadow.run.brief.includes('5 顆星星'),'missing shadow instructions')
      shadow.p.x+=1;shadow.tick(29)
      check(shadow.actor('shadow').position.x===shadow.p.x,'shadow echoes movement')
      for(let i=0;i<5;i++)shadow.take(i)
      shadow.tick()
      check(shadow.powers.includes('wings'),'shadow victory')
      check(!shadow.run.brief,'stale shadow explanation')
      shadow.finish()
      const timeout=make(2)
      timeout.tick(660)
      check(timeout.r.stars===0,'gold timer')
      timeout.finish()
    })
    assert.deepEqual(errors,[])
    console.log('PASS 6 encounters, 4 visitors, touch trading, one-time rewards, timers and cross-level cleanup')
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
