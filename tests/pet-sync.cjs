// Two isolated touch browsers, actual encrypted profile transport and a temporary SQLite store.
const assert=require('node:assert/strict'),{once}=require('node:events')
const {chromium}=require('playwright-core')
const {boot,args,read}=require('../server/run.cjs')
const {testKey,namespace,relay}=require('./room-rematch.cjs')
const {kty,x,y,crv}=testKey
const lib=read('arena.js').replace(/const signingKey=.*?;/,'const signingKey='+JSON.stringify({kty,x,y,crv})+';')
  .replace('duomaomao/pda0916/pc1/',namespace)
const name='飛行測試'
const original={colors:Array(6).fill('#e06d70'),lines:[{back:true,stamp:2,x:128,y:128,size:48,angle:0}]}
const special={colors:Array(6).fill('#22bbaa'),lines:[{back:false,brush:['#f5aadd',20,128,130]}]}
async function run(){
  const errors=[],bus=relay(errors)
  let browser,server
  try{
    await once(bus,'listening')
    const broker='ws://127.0.0.1:'+bus.address().port+'/mqtt'
    server=await boot({testKey,namespace,brokers:[broker],errors})
    await server.page.context().grantPermissions(['local-network-access'],{origin:'https://localhost'})
    await server.page.waitForFunction(()=>pcStatus().brokers===1)
    browser=await chromium.launch({channel:'msedge',args})
    const html=require('./partial-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
      .replaceAll('duomaomao/pda0916/',namespace)
      .replace(/var MP_BROKERS=\[.*?\];/,'var MP_BROKERS='+JSON.stringify([broker])+';')
    assert(html.includes(broker)&&lib.includes(namespace)&&lib.includes(x))
    const synced=async p=>{
      try{await p.waitForFunction(()=>window.StarPet?.artStatus.includes('已依暱稱同步'),null,{timeout:45000})}
      catch(e){console.log(errors,await p.evaluate(()=>[window.StarPet?.artStatus,window.gameReady,window.assetBoot?.ready,!!window.pcDirectory,window.campaignRequests]));throw e}
    }
    async function phone(old){
      const p=await browser.newPage({viewport:{width:320,height:510},isMobile:true,hasTouch:true,serviceWorkers:'block'})
      await p.context().grantPermissions(['local-network-access'],{origin:'https://localhost'})
      p.on('pageerror',e=>errors.push(e.message))
      await p.route('**/*',r=>{
        const u=new URL(r.request().url())
        if(u.origin!=='https://localhost')return r.abort()
        if(u.pathname==='/')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
        if(u.pathname==='/arena.js')return r.fulfill({contentType:'text/javascript',body:lib})
        if(/^\/(?:assets\/|vendor\/)?[\w.-]+\.(js|css|webp)$/.test(u.pathname)){
          const file=require('node:path').join(__dirname,'..',u.pathname.slice(1))
          if(require('node:fs').existsSync(file))return r.fulfill({path:file})
        }
        return r.abort()
      })
      await p.addInitScript(({broker,name,old})=>{
        window.WebSocket=class extends WebSocket{
          constructor(url,...a){if(url!==broker)throw Error('unexpected broker');super(url,...a)}
        }
        window.NoGpu=class{constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}setPixelRatio(){}getPixelRatio(){return 1}setSize(){}render(){}}
        const frame=requestAnimationFrame.bind(window)
        window.requestAnimationFrame=f=>f.name==='animate'?0:frame(f)
        localStorage.setItem('hideSeekName',name)
        if(old)localStorage.setItem('dm.starPet.fly.all.'+name,JSON.stringify(old))
      },{broker,name,old})
      await p.goto('https://localhost/',{timeout:60000})
      await p.waitForSelector('#xbPet',{timeout:45000})
      await synced(p)
      return p
    }
    const a=await phone({model:2,design:original,custom:{0:special}})
    const b=await phone()
    const all=p=>p.evaluate(()=>StarPet.read().names.map((_,i)=>StarPet.art(i)))
    const saved=await all(a)
    assert.deepEqual(saved[0],special)
    assert.deepEqual(saved[2],original)
    assert.deepEqual(await all(b),saved)
    assert.equal(await b.evaluate(()=>StarPet.read().stage),0)
    console.log('PASS automatic legacy import, fresh browser, all seven previews, independent override and unchanged unlock')
    await b.tap('#xbPet')
    await b.tap('#xbTopEdit')
    await b.tap('#xbTopAll')
    await b.tap('#xbReplaceApply')
    await synced(b)
    await a.reload({timeout:60000})
    await synced(a)
    assert.deepEqual(await all(a),await all(b))
    assert.deepEqual((await all(a))[2].colors,special.colors)
    console.log('PASS replace-all via touch, stale phone reload cannot overwrite newer drawings')
    await a.context().setOffline(true)
    assert(await a.evaluate(d=>StarPet.paint(0,d,runSoloData.name),original))
    await a.context().setOffline(false)
    await a.evaluate(()=>window.dispatchEvent(new Event('online')))
    await synced(a)
    await b.evaluate(()=>playerBook.setName('不同測試名'))
    await synced(b)
    assert.deepEqual(await all(b),Array(7).fill(null))
    await a.evaluate(d=>{
      localStorage.setItem('dm.starPet.fly.0.不同測試名',JSON.stringify(d))
      playerBook.setName('不同測試名')
    },special)
    await synced(a)
    await b.evaluate(()=>StarPet.queueArt())
    await synced(b)
    assert.deepEqual(await all(b),[special,...Array(6).fill(null)])
    await b.evaluate(name=>playerBook.setName(name),name)
    await synced(b)
    assert.deepEqual((await all(b))[0],original)
    assert.deepEqual((await all(b))[2].colors,special.colors)
    assert.deepEqual(errors,[])
    console.log('PASS offline edits, reconnect, switch nicknames and restore')
  }finally{
    await browser?.close()
    await server?.browser.close()
    for(const peer of bus.clients)peer.terminate()
    bus.close()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
