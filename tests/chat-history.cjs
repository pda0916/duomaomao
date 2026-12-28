// node tests/chat-history.cjs — two fresh mobile clients, temporary SQLite, loopback MQTT only.
const {boot,read,openVisits}=require('../server/run.cjs')
const {chromium}=require('playwright-core')
const {wsServer:WebSocketServer}=require('playwright-core/lib/utilsBundle')
const {once}=require('node:events')
const crypto=require('node:crypto'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')

const testKey=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'jwk'})
const {kty,x,y,crv}=testKey,namespace='duomaomao/qa/'+crypto.randomUUID()+'/'
const visitFile=path.join(os.tmpdir(),'chat-'+crypto.randomUUID()+'.sqlite')
const lib=read('arena.js').replace(/const signingKey=.*?;/,'const signingKey='+JSON.stringify({kty,x,y,crv})+';')
  .replace('duomaomao/pda0916/pc1/',namespace)
const seed=Array.from({length:105},(_,i)=>'測試紀錄 '+(i+1))
const sent='重新啟動後只出現一次'

// The lobby uses exact topics and QoS 0. Never retain or replay any messages here.
function localRelay(errors){
  const server=new WebSocketServer({host:'127.0.0.1',port:0,path:'/mqtt'})
  server.on('connection',socket=>{
    socket.topics=new Set()
    socket.on('error',e=>errors.push(e.message))
    socket.on('message',packet=>{
      try{
        const kind=packet[0]>>4
        if(kind===1)return socket.send(Buffer.from([32,2,0,0]))
        if(kind===12)return socket.send(Buffer.from([208,0]))
        let i=1
        while(packet[i++]&128){} // variable-length MQTT remaining length
        function topic(){
          const size=packet.readUInt16BE(i)
          i+=2
          const name=packet.toString('utf8',i,i+size)
          i+=size
          assert(name.startsWith(namespace),'unexpected topic outside QA namespace')
          return name
        }
        if(kind===8||kind===10){
          const id=packet.readUInt16BE(i)
          i+=2
          const grants=[]
          while(i<packet.length){
            const name=topic()
            if(kind===8){socket.topics.add(name);i++;grants.push(0)}
            else socket.topics.delete(name)
          }
          socket.send(Buffer.from([kind===8?144:176,2+grants.length,id>>8,id&255,...grants]))
        }else if(kind===3){
          const name=topic()
          for(const peer of server.clients)if(peer.readyState===1&&peer.topics.has(name))peer.send(packet)
        }
      }catch(e){errors.push(e.message);socket.terminate()}
    })
  })
  return server
}

async function mobile(browser,broker,name,errors){
  const html=require('./partial-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
    .replaceAll('duomaomao/pda0916/',namespace)
    .replace(/var MP_BROKERS=\[.*?\];/,'var MP_BROKERS='+JSON.stringify([broker])+';')
  assert(html.includes(broker)&&lib.includes(namespace))
  const page=await browser.newPage({viewport:{width:390,height:800},isMobile:true,hasTouch:true,serviceWorkers:'block'})
  await page.context().grantPermissions(['local-network-access'],{origin:'https://localhost'})
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin!=='https://localhost')return route.abort()
    if(url.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:html})
    if(url.pathname==='/arena.js')return route.fulfill({contentType:'text/javascript',body:lib})
    return route.abort()
  })
  await page.addInitScript(({broker,name})=>{
    window.WebSocket=class extends WebSocket{
      constructor(url,...args){
        if(url!==broker)throw Error('Only the test relay is permitted')
        super(url,...args)
      }
    }
    localStorage.setItem('hideSeekName',name)
    localStorage.setItem('duomaomaoChatRecent',JSON.stringify([{id:"local",from:"x",text:"local-only"}]))
    window.NoGpu=class{constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}setPixelRatio(){}setSize(){}render(){}}
    const raf=requestAnimationFrame.bind(window)
    window.requestAnimationFrame=f=>f.name==='animate'?0:raf(f)
  },{broker,name})
  await page.goto('https://localhost/')
  await page.locator('#mpGoChat').tap()
  return page
}

async function checkHistory(page,expected){
  const selector='#mpChatLog .mpChatMsg .mpChatText'
  for(let i=0;i<expected.length;i+=20){
    if(i)await page.locator('#mpChatEarlier').tap()
    const from=Math.max(0,expected.length-i-20)
    const chunk=expected.slice(from,from+80)
    await page.waitForFunction(({selector,first})=>document.querySelector(selector)?.textContent===first,
      {selector,first:chunk[0]},{timeout:20000})
    assert.deepEqual(await page.locator(selector).allTextContents(),chunk,'chronological window starting at '+from)
    assert(await page.evaluate(()=>$('mpChatLog').scrollWidth<=$('mpChatLog').clientWidth))
    if(i===20&&process.env.CHAT_PNG)await page.locator('#mpChatWrap').screenshot({path:process.env.CHAT_PNG})
  }
  assert(await page.locator('#mpChatEarlier').isHidden())
  assert(await page.locator('#mpChatLatest').isVisible())
}

async function run(){
  const db=openVisits(visitFile),now=Date.now()
  try{
    seed.forEach((text,i)=>{
      const row=db.saveChat({kind:'msg',id:'seed-'+i,from:'seed',name:'測試',text,ts:now-(seed.length-i)*1000})
      assert(row?.inserted)
    })
  }finally{db.close()}
  const errors=[],relay=localRelay(errors)
  let browser
  try{
    await once(relay,'listening')
    const broker='ws://127.0.0.1:'+relay.address().port+'/mqtt'
    browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
    for(const name of ['Test A','Test B']){
      const host=await boot({testKey,namespace,visitFile,brokers:[broker],errors})
      let page
      // Permission is confined to this test context and loopback origin.
      try{
        await host.page.context().grantPermissions(['local-network-access'],{origin:'https://localhost'})
        await host.page.waitForFunction(()=>pcStatus().brokers===1,null,{timeout:15000})
        page=await mobile(browser,broker,name,errors)
        const first=name==='Test A'
        await checkHistory(page,first?seed:[...seed,sent])
        if(first){
          // Two independent browser profiles. The viewer has the same nickname but no photo.
          const viewer=await mobile(browser,broker,name,errors)
          await viewer.waitForFunction(()=>chatHistory.ready)
          const photo=color=>page.evaluate(color=>{
            const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
            canvas.width=canvas.height=96
            ctx.fillStyle=color;ctx.fillRect(0,0,96,96)
            mpSetAvatar(canvas.toDataURL('image/jpeg',.8))
          },color)
          await photo('#ff0000')
          await page.waitForFunction(()=>!!lobbyPortrait?.avatar)
          await page.locator('#mpChatInput').fill(sent)
          await page.locator('#mpChatSend').tap()
          // Wait for the actual database write, not the sender's immediate local echo.
          await host.page.waitForFunction(async text=>(await window.chatPage(0)).messages.at(-1)?.text===text,
            sent,{timeout:15000,polling:150})
          await page.waitForFunction(()=>!mpChatPending.length&&chatHistory.ready)
          assert.equal(await page.locator('.mpChatText').filter({hasText:sent}).count(),1)
          const image='#mpChatLog .mpChatMsg:last-child img.mpChatAva'
          const check=async()=>viewer.waitForFunction(({image,src})=>{
            const img=document.querySelector(image)
            return img?.naturalWidth>0&&img.src===src
          },{image,src:await page.evaluate(()=>lobbyPortrait.avatar)})
          await check()
          const old=await page.evaluate(()=>lobbyPortrait.avatar)
          await photo('#0000ff')
          await page.waitForFunction(old=>lobbyPortrait?.avatar&&lobbyPortrait.avatar!==old,old)
          await check()
          await page.evaluate(()=>mpSetAvatar(''))
          await viewer.waitForFunction(()=>document.querySelector('#mpChatLog .mpChatMsg:last-child span.mpChatAva'))
          await photo('#00ff00')
          await page.waitForFunction(()=>!!lobbyPortrait?.avatar)
          await check()
          await viewer.context().close()
          console.log('PASS two same-name phones see live photo, replacement, removal and restoration')
        }else{
          await page.locator('#mpChatLatest').tap()
          await page.waitForFunction(()=>chatHistory.ready&&!chatHistory.request&&mpChatMsgs.length===20)
          assert.deepEqual(await page.locator('.mpChatText').allTextContents(),[...seed,sent].slice(-20))
          await page.waitForFunction(()=>document.querySelector('#mpChatLog .mpChatMsg:last-child img.mpChatAva')?.naturalWidth>0)
          assert.equal(await page.locator('#mpChatLog img.mpChatAva').count(),1)
          console.log('PASS new browser sees the offline sender photo after a server restart')
        }
      }finally{
        if(page)await page.context().close()
        await host.browser.close()
      }
      assert.deepEqual(errors,[])
    }
    console.log('PASS automatic latest 20, older pages, server restart and fresh client reading all 106 messages in bounded windows')
  }finally{
    if(browser)await browser.close()
    for(const peer of relay.clients)peer.terminate()
    relay.close()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
  for(const ext of ['','-wal','-shm'])fs.rmSync(visitFile+ext,{force:true})
})
