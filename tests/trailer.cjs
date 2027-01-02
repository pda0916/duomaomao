// node tests/trailer.cjs • Play the actual MP4 in mobile Edge without a live server.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const site='https://pda0916.github.io/duomaomao/'
const movie='assets/xiaobai-trailer-30.mp4',cover='assets/xiaobai-share-30.jpg'

async function run(){
  const bytes=fs.readFileSync(path.join(root,movie))
  const html=require('./partial-lobby.cjs')()
  const browser=await chromium.launch({channel:'msedge',args:[
    '--mute-audio','--disable-background-networking','--enable-unsafe-swiftshader','--host-resolver-rules=MAP * ~NOTFOUND'
  ]})
  try{
    const p=await browser.newPage({viewport:{width:320,height:510},isMobile:true,hasTouch:true,serviceWorkers:'block',
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'})
    p.setDefaultTimeout(20000)
    const errors=[]
    let requests=0,offline=false
    p.on('pageerror',e=>errors.push(e.message))
    await p.addInitScript(()=>{window.WebSocket=class{constructor(){this.readyState=3}close(){}send(){}}})
    await p.route('**/*',r=>{
      const u=new URL(r.request().url())
      if(!u.href.startsWith(base))return r.abort()
      const file=u.pathname.slice('/duomaomao/'.length)
      if(!file||file==='index.html')return r.fulfill({body:html,contentType:'text/html;charset=utf-8'})
      if(file==='trailer/'||file==='trailer/index.html')return r.fulfill({path:path.join(root,'trailer/index.html')})
      if(file.startsWith('assets/xiaobai-trailer-30.'))requests++
      if(file===movie){
        if(offline)return r.abort()
        const range=/^bytes=(\d+)-(\d*)$/.exec(r.request().headers().range)
        const start=range?Number(range[1]):0,end=range?.[2]?Math.min(Number(range[2]),bytes.length-1):bytes.length-1
        const headers={'Accept-Ranges':'bytes','Cache-Control':'no-store'}
        if(range)headers['Content-Range']='bytes '+start+'-'+end+'/'+bytes.length
        return r.fulfill({body:bytes.subarray(start,end+1),status:range?206:200,headers,contentType:'video/mp4'})
      }
      if(!/^(?:assets\/|vendor\/)?[\w-][\w.-]*$/.test(file)||/\.(pack|bin)$/.test(file))return r.abort()
      const f=path.join(root,file)
      return fs.existsSync(f)?r.fulfill({path:f}):r.abort()
    })
    // Read static metadata with scripts inert, including /play/ before its redirect.
    for(const file of ['index.html','play/index.html']){
      const head=fs.readFileSync(path.join(root,file),'utf8').split('</head>')[0]
      const meta=await p.evaluate(head=>{
        const doc=new DOMParser().parseFromString(head,'text/html')
        return Object.fromEntries(Array.from(doc.querySelectorAll('meta[property],meta[name]'),m=>[m.getAttribute('property')||m.name,m.content]))
      },head)
      assert.match(meta['og:title'],/^小白大冒險/,file)
      assert.equal(meta['og:image'],site+cover,file)
      assert.equal(meta['og:video'],site+movie,file)
      assert.equal(meta['og:video:type'],'video/mp4',file)
      assert.equal(meta['twitter:image'],site+cover,file)
    }
    console.log('PASS root and /play/ share the adventure video and cover without JavaScript')

    const playing=async selector=>{
      await p.waitForFunction(sel=>{
        const v=document.querySelector(sel)
        return !v.paused&&v.currentTime>.4&&v.readyState>=2
      },selector)
      const v=await p.locator(selector).evaluate(v=>({
        src:v.currentSrc,width:v.videoWidth,height:v.videoHeight,duration:v.duration,inline:v.playsInline
      }))
      assert.equal(v.src,base+movie)
      assert.deepEqual([v.width,v.height,v.inline],[720,1280,true])
      assert(Math.abs(v.duration-30)<.5,'Unexpected duration '+v.duration)
    }
    await p.goto(base,{timeout:60000})
    await p.locator('#bootCover').waitFor({state:'detached',timeout:60000})
    await p.locator('#xbTrailer').waitFor()
    await p.locator('#xbTrailer img').evaluate(img=>img.decode())
    assert.equal(requests,0,'The home screen fetched trailer media before a tap')
    const dialog=p.locator('#xbTrailerDialog')
    const closed=async()=>{
      await dialog.waitFor({state:'hidden'})
      await p.waitForFunction(()=>{
        const v=document.getElementById('xbTrailerVideo')
        return v.paused&&!v.hasAttribute('src')&&v.networkState===HTMLMediaElement.NETWORK_EMPTY&&
          !v.hasAttribute('poster')&&!v.querySelector('track[src]')
      })
      assert(await p.isVisible('#xbPlay'))
    }
    await p.tap('#xbTrailer')
    await dialog.waitFor()
    await playing('#xbTrailerVideo')
    assert(requests>0)
    await p.locator('#xbTrailerVideo').evaluate(async v=>{
      const poster=new Image()
      poster.src=v.poster
      await poster.decode()
      v.textTracks[0].mode='showing'
    })
    await p.waitForFunction(()=>document.querySelector('#xbTrailerVideo track[srclang="zh-TW"]').track.cues?.length)
    await p.tap('#xbTrailerClose')
    await closed()
    console.log('PASS 320×510 no prefetch, first tap plays inline, close stops and releases the source')
    await p.setViewportSize({width:390,height:760})
    offline=true
    await p.tap('#xbTrailer')
    await p.locator('#xbTrailerError').waitFor()
    await p.tap('#xbTrailerClose')
    await closed()
    offline=false
    await p.tap('#xbTrailer')
    await playing('#xbTrailerVideo')
    assert(await p.isHidden('#xbTrailerError'))
    await p.keyboard.press('Escape')
    await closed()
    console.log('PASS 390×760 media failure, retry, playback and Escape cleanup')

    await p.goto(base+'trailer/')
    await p.locator('video').evaluate(v=>v.play())
    await playing('video')
    assert.deepEqual(errors,[])
    console.log('PASS standalone trailer plays the same 30-second portrait MP4')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
