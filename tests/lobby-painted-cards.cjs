// Offline Edge, real WebGL and two simulated phone viewports. PAINT_SHOTS saves the lobby views.
const assert=require('node:assert/strict')
const path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),url='https://localhost/duomaomao/index.html'
const hero=i=>i<4?'#runHeroCards [data-hero="'+i+'"]':'#battleDraw [data-team-art="'+i+'"]'

async function main(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking','--enable-unsafe-swiftshader']})
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',viewport:{width:390,height:724},
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'})
    const errors=[],html=require('./partial-lobby.cjs')()
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|Error compiling/.test(m.text()))errors.push(m.text().slice(0,350))})
    await p.route('**/*',r=>{
      const file=new URL(r.request().url()).pathname.split('/').pop()
      if(file==='index.html')return r.fulfill({contentType:'text/html;charset=utf-8',body:html})
      if(/^(?:home-run(?:-art|-link|-coop|-friends)?|run-studio|run-paint-model)\.(?:js|css)$/.test(file))return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await p.addInitScript(()=>{
      localStorage.setItem('hideSeekName','小白')
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      const raf=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==='animate'?0:raf(fn)
      window.paintFixture=(index,color,hat=false,trim)=>{
        const c=document.createElement('canvas'),ctx=c.getContext('2d')
        c.width=c.height=256
        ctx.fillStyle=color;ctx.fillRect(0,0,256,256)
        const art=Object.fromEntries(Object.keys(paintParts).map(k=>[k,color+'@7f7f7f']))
        if(trim){
          art.armL=art.armR=trim+'@7f7f7f'
          art.legL=art.legR='#283259@7f7f7f'
        }
        if(index===0){
          // A crescent on the forehead exercises the actual JPEG, not just a single tint.
          ctx.scale(1,2)
          for(const [x,y,r,ink] of [[123,39,14,'#ffdb26'],[131,33,12,color]]){
            ctx.fillStyle=ink;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill()
          }
        }
        if(color!=='#ffffff')art[index===5?'torso':'head']=c.toDataURL('image/jpeg',.88)
        if(hat)art.hat=true
        playerBook.saveHeroArt(index,art)
      }
    })
    const lobby=async()=>{
      await p.goto(url,{timeout:60000})
      await p.waitForSelector('#bootCover',{state:'detached'})
      await p.tap('nav [data-page="1"]')
      await p.tap('#adventureEntry')
      await p.waitForSelector('#runHeroCards [data-painted]')
    }
    const shot=async file=>{
      if(process.env.PAINT_SHOTS)await p.screenshot({path:path.join(process.env.PAINT_SHOTS,file+'.png')})
    }
    const blank=async i=>{
      assert.equal(await p.locator(hero(i)+' .paintPortrait:visible').count(),0)
      assert(await p.isVisible(hero(i)+' svg'))
    }
    const check=async (i,channel)=>{
      // Require actual paint pixels rather than just a status label or an empty canvas.
      await p.waitForFunction(([selector,k])=>{
        const button=document.querySelector(selector),src=button.querySelector('.paintPortrait')
        if(!src?.getClientRects().length||src.tagName==='IMG'&&!src.naturalWidth)return false
        const a=button.getBoundingClientRect(),b=src.getBoundingClientRect()
        if(b.left<a.left-1||b.right>a.right+1||b.top<a.top-1||b.bottom>a.bottom+1||a.left<0||a.right>innerWidth)throw Error('Portrait clipped '+selector)
        const c=document.createElement('canvas'),g=c.getContext('2d')
        c.width=c.height=64;g.drawImage(src,0,0,64,64)
        const data=g.getImageData(0,0,64,64).data
        let count=0,yellow=0
        for(let j=0;j<data.length;j+=4){
          if(data[j+3]<150)continue
          if(data[j+k]>Math.max(data[j+(k+1)%3],data[j+(k+2)%3])+60)count++
          if(data[j]>170&&data[j+1]>140&&data[j+2]<115)yellow++
        }
        return count>90&&(!selector.includes('data-hero="0"')||yellow>3)
      },[hero(i),channel],{timeout:15000})
      assert.match(await p.textContent(hero(i)+' small'),/已彩繪/)
      assert(!await p.isVisible(hero(i)+' svg'))
    }
    await lobby()
    await blank(0)
    // Confirm a tap on a card actually opens the studio, and saving it
    // updates the menu without a refresh or a second round trip.
    await p.tap(hero(2))
    await p.tap('#runStudio [data-ink="#337dff"]')
    await p.tap('#runStudio [data-part="1"]')
    await p.tap('#rsSave:enabled')
    await check(2,2)
    const cached=await p.locator(hero(2)+' canvas').elementHandle()
    await p.evaluate(()=>document.dispatchEvent(new Event('runartchange')))
    assert(await cached.evaluate(c=>c.isConnected),'unchanged art must reuse the same frame')
    await p.evaluate(()=>paintFixture(0,'#f21b42'))
    await check(0,0)
    await blank(1)
    await lobby()
    await check(0,0)
    await p.evaluate(()=>{
      paintFixture(0,'#3557ce',false,'#72d3ff')
      paintFixture(1,'#ff6538',false,'#ffe7a0')
      paintFixture(2,'#32cc79',true,'#bfa1ff')
      paintFixture(3,'#fc4794',true,'#fff3ca')
    })
    for(const [i,k] of [2,0,1,0].entries())await check(i,k)
    const catPixels=()=>p.locator(hero(1)+' canvas.paintPortrait').evaluate(c=>c.toDataURL())
    const bare=await catPixels()
    await p.evaluate(()=>playerBook.saveHeroArt(1,{...playerBook.readHeroArt(1),hat:true}))
    await check(1,0)
    assert.notEqual(await catPixels(),bare,'adding the ears must change the preview')
    await shot('painted-heroes')
    await p.setViewportSize({width:320,height:480})
    await p.tap('nav [data-page="0"]')
    await check(0,2)
    await shot('painted-compact')
    await p.evaluate(()=>{paintFixture(0,'#10dc43');playerBook.setName('測試新暱稱')})
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    await blank(0)
    await p.evaluate(()=>playerBook.setName('小白'))
    await check(0,1)
    await p.tap('[data-game="battle"]')
    await blank(4)
    await p.evaluate(()=>{paintFixture(4,'#fa2145',false,'#ffd370');paintFixture(5,'#285af2',false,'#83eaff')})
    await check(4,0)
    await check(5,2)
    await shot('painted-teams')
    await p.evaluate(()=>paintFixture(4,'#ffffff'))
    await blank(4)
    await check(5,2)
    assert.deepEqual(errors,[])
    console.log('PASS painted lobby portraits, reload, repaint, nickname isolation, compact multiplayer and both battle roles')
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
