// Standalone app metadata, phone and desktop installation paths. No production accounts or lobby.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
const {chromium}=require('playwright-core')
const root=path.join(__dirname,'..'),origin='https://localhost/duomaomao/'
const html=fs.readFileSync(path.join(root,'index.html'),'utf8')
  .replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
  .replace('function animate(){','function animate(){return;')
const manifest=JSON.parse(fs.readFileSync(path.join(root,'app.webmanifest')))
for(const k of ['scope','id','start_url'])assert.equal(new URL(manifest[k],origin).href,origin)
assert.equal(manifest.display,'standalone')
for(const entry of [...manifest.icons,{src:'assets/ghost-apple.png',sizes:'180x180'}]){
  const bytes=fs.readFileSync(path.join(root,entry.src))
  assert.equal(bytes.toString('ascii',1,4),'PNG')
  assert.equal([bytes.readUInt32BE(16),bytes.readUInt32BE(20)].join('x'),entry.sizes)
}
async function run(){
 const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
 const errors=[]
 try{
  for(const kind of ['facebook','ios','line','android','installed','desktop','desktop-installed']){
    const ios=['facebook','ios','installed'].includes(kind),mobile=!kind.startsWith('desktop')
    const installed=kind==='installed'||kind==='desktop-installed'
    const base=ios?'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148':'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/138.0 Mobile'
    const ua=base+(kind==='facebook'?' [FBAN/FBIOS;FBAV/501.0]':kind==='line'?' Line/14.0.0':' Safari/604.1')
    const p=await browser.newPage({userAgent:mobile?ua:undefined,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block',
      viewport:kind==='facebook'?{width:320,height:493}:mobile?{width:390,height:676}:{width:1200,height:740}})
    p.setDefaultTimeout(12000)
    p.on('pageerror',err=>errors.push(err.message))
    await p.addInitScript(kind=>{
      window.NoGpu=class{constructor(){this.shadowMap={};this.domElement=document.createElement('canvas')}render(){}setSize(){}setPixelRatio(){}}
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      Object.defineProperty(navigator,'standalone',{value:kind==='installed'})
      if(kind==='desktop-installed'){
        const media=window.matchMedia.bind(window)
        window.matchMedia=query=>query==='(display-mode: standalone)'?media('all'):media(query)
      }
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{
        if(kind==='line')throw Error('clipboard unavailable')
        window.copied=text
      }}})
      window.prompts=0
      window.inviteInstall=()=>{
        const ev=new Event('beforeinstallprompt',{cancelable:true})
        ev.prompt=async()=>{window.prompts++;return {outcome:'dismissed'}}
        dispatchEvent(ev)
        return ev.defaultPrevented
      }
    },kind)
    await p.route('**/*',r=>{
      const u=new URL(r.request().url()),file=u.pathname.slice('/duomaomao/'.length)
      if(!u.href.startsWith(origin))return r.abort()
      if(!file||file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(file==='app.webmanifest')return r.fulfill({contentType:'application/manifest+json',body:JSON.stringify(manifest)})
      if(file==='arena.js'||file==='wifi.css'||file.startsWith('assets/ghost-'))return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await p.goto(origin+'?fbclid=abc#invite=test',{timeout:65000})
    if(kind==='line')await p.waitForURL(url=>url.pathname.endsWith('/index.html')&&url.searchParams.get('openExternalBrowser')==='1')
    await p.waitForSelector('#bootCover',{state:'detached',timeout:16000})
    const home=p.locator('#installHome'),dialog=p.locator('#installGuide')
    const tap=id=>mobile?p.locator('#'+id).tap():p.locator('#'+id).click()
    if(installed){
      assert(!await home.isVisible())
      assert.equal(await p.locator('#fullBtn').evaluate(el=>el.hidden),mobile)
      assert(!await p.evaluate(()=>inviteInstall()))
    }else{
      assert(await home.isVisible())
      assert.equal((await home.innerText()).trim(),mobile?'安裝到手機':'安裝到電腦')
      assert(await home.evaluate(el=>{
        const r=el.getBoundingClientRect(),h=document.querySelector('.homeHero small').getBoundingClientRect()
        return r.height>=44&&r.left>=h.right&&r.right<=innerWidth&&el.scrollWidth<=el.clientWidth
      }))
      if(process.env.INSTALL_SHOTS&&['facebook','ios','desktop'].includes(kind))await p.screenshot({path:path.join(root,'../383-'+kind+'.png')})
      if(kind==='android'||!mobile){
        assert(await p.evaluate(()=>inviteInstall()))
        await tap('installHome')
        assert.equal(await p.evaluate(()=>prompts),1)
        assert(!await dialog.isVisible())
      }
      await tap('installHome')
      await dialog.waitFor()
      const text=await dialog.innerText()
      assert(text.includes(ios?'Safari':'Chrome'))
      if(mobile)assert.equal(text.includes('右上角'),kind==='facebook'||kind==='line')
      else{
        assert.equal(await p.innerText('#installHeading'),'安裝到電腦')
        assert(text.includes('Edge'))
        assert.equal(await p.evaluate(()=>prompts),1,'consumed prompt must not be reused')
      }
      assert(await dialog.evaluate(el=>{
        const r=el.getBoundingClientRect()
        return r.top>=0&&r.bottom<=innerHeight&&el.scrollWidth<=el.clientWidth
      }))
      if(process.env.INSTALL_SHOTS)await p.screenshot({path:path.join(root,'../383-'+kind+'-guide.png')})
      await tap('installCopy')
      if(kind==='line'){
        assert(await p.locator('#installURL').isVisible())
        assert.equal(await p.locator('#installURL').inputValue(),origin)
      }else assert.equal(await p.evaluate(()=>window.copied),origin)
      await tap('installClose')
      if(kind==='ios'){
        await p.evaluate(()=>{startHide();settings()})
        await tap('fullBtn')
        assert(await dialog.isVisible())
        await p.keyboard.press('Escape')
        await dialog.waitFor({state:'hidden'})
        assert(await p.locator('#resumeGame').isVisible())
        await tap('resumeGame')
        assert(await p.locator('#options').isHidden())
      }
      if(kind==='android'||!mobile){
        await p.evaluate(()=>window.dispatchEvent(new Event('appinstalled')))
        assert(!await home.isVisible())
        assert.equal(await p.evaluate(()=>prompts),1)
      }
    }
    if(!mobile){
      assert.equal(await p.textContent('#fullBtn'),'全螢幕')
      assert(await p.evaluate(async()=>{
        let called=false
        document.documentElement.requestFullscreen=async()=>{called=true}
        document.getElementById('fullBtn').click()
        return called&&!document.getElementById('installGuide').open
      }),'desktop settings keep fullscreen even after install')
    }
    await p.close()
    assert.deepEqual(errors,[])
    console.log('PASS',kind)
  }
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
