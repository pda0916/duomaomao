// node tests/lobby-traffic.cjs [index.html]. One offline page, in-memory MQTT sockets, no server.
const {chromium}=require('playwright-core')
const crypto=require('node:crypto')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
async function run(){
  const root=path.join(__dirname,'..')
  const {privateKey,publicKey}=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'})
  const lib=fs.readFileSync(path.join(root,'arena.js'),'utf8')
    .replace(/const signingKey=.*?;/,'const signingKey='+JSON.stringify(publicKey.export({format:'jwk'}))+';')
  function listing(ts){
    const content=JSON.stringify({ts,pub:'test',rooms:[]})
    return {content,sig:crypto.sign('sha256',Buffer.from(content),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64')}
  }
  const html=require('./partial-lobby.cjs')(process.argv[2])
    .replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
    .replace('setTimeout(mpStartDiscovery,600);','')
    .replace('function animate(){','function animate(){return;')
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const errors=[]
    const page=await browser.newPage({viewport:{width:390,height:540},isMobile:true,hasTouch:true,serviceWorkers:'block'})
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(()=>{
      window.WebSocket=class{
        constructor(){this.readyState=1;this.topics=new Set();this.published=[];this.history=[]}
        connect(){this.onopen();this.onmessage({data:new Uint8Array([32,2,0,0])})}
        close(){this.readyState=3;this.onclose()}
        send(packet){
          const kind=packet[0]>>4,decode=new TextDecoder()
          if(![3,8,10].includes(kind))return
          let i=1
          while(packet[i++]&128){}
          if(kind!==3)i+=2
          while(i<packet.length){
            const size=packet[i]*256+packet[i+1]
            i+=2
            const topic=decode.decode(packet.slice(i,i+size))
            i+=size
            if(kind===3){
              const msg=JSON.parse(decode.decode(packet.slice(i)))
              this.published.push(msg.kind)
              if(msg.kind==='historyReq')this.history.push(msg.request)
              return
            }
            if(kind===8){this.topics.add(topic);i++}
            else this.topics.delete(topic)
          }
        }
      }
      window.NoGpu=class{constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}setPixelRatio(){}setSize(){}render(){}}
    })
    await page.route('**/*',r=>{
      if(r.request().isNavigationRequest())return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(r.request().url().includes('arena.js'))return r.fulfill({contentType:'text/javascript',body:lib})
      return r.abort()
    })
    await page.goto('https://localhost/')
    await page.evaluate(async listings=>{
      const check=(condition,msg)=>{if(!condition)throw Error(msg)}
      const button=i=>document.querySelector('nav [data-page="'+i+'"]')
      const tab=i=>button(i).click()
      const chatTab=button(3)
      const hide=value=>{
        Object.defineProperty(document,'hidden',{configurable:true,value})
        document.dispatchEvent(new Event('visibilitychange'))
      }
      const sockets=()=>Object.values(mpDiscSockets)
      const topics=(active,directory=active)=>{
        check(!!mpLobbyTimer===active,'lobby timer')
        const expected=[pcInbox+'+']
        if(directory)expected.push(mpLobbyTopic())
        if(active)expected.push(mpChatTopic(),Arena.root+'text/all',Arena.root+'text/'+mpChatId)
        check(sockets().length===3,'preserve 3 routes')
        for(const ws of sockets()){
          check(ws.readyState===1&&ws.topics.size===expected.length&&expected.every(t=>ws.topics.has(t)),
            'wrong subscriptions: '+[...ws.topics])
          ws.published=[]
        }
      }
      const silent=()=>{
        // A pending named save may still need the signed room directory.
        // The public chat and roster must remain quiet on the other tabs.
        topics(false,recordDirectory&&recordIdle())
        mpChatSync();mpLobbyRefresh();onlineRender();mpChatPublishPresence()
        for(const ws of sockets())check(ws.published.join()==='presence','unexpected '+ws.published)
        check(!visits.request&&!chatHistory.request,'background pending request')
      }
      const history=(seq,from='peer')=>{
        mpChatSync()
        check(chatHistory.request,'missing history request')
        mpChatReceive({kind:'history',request:chatHistory.request,to:mpChatId,before:0,
          messages:[{id:'test-'+seq,from,name:'Test',text:'Message '+seq,seq,ts:Date.now()}]})
        check(chatHistory.ready&&mpChatMsgs.at(-1)?.seq===seq,'history missing')
      }
      mpStartDiscovery()
      for(const ws of sockets())ws.connect()
      silent()
      tab(0)
      topics(true)
      const announce=msg=>Promise.all(sockets().map(ws=>pcListing(msg,ws)))
      await announce(listings[0])
      check(pcDirectory&&chatHistory.request,'first room directory did not request history')
      history(1)
      await announce(listings[1])
      await new Promise(resolve=>setTimeout(resolve,750))
      const requests=sockets().flatMap(ws=>ws.history)
      check(requests.length===3&&new Set(requests).size===1,'duplicate request across brokers or initial sync')
      check(!chatTab.classList.contains('unread'),'initial load marked unread')
      tab(3);topics(true)
      check(sockets().flatMap(ws=>ws.history).length===requests.length,'opening chat repeated the history request')
      check(!visits.request,'collapsed roster should not request')
      $('mpChatWrap').hidden=true
      $('mpChatState').click()
      check(visits.request,'opening the roster should work independently of the chat')
      $('mpChatWrap').hidden=false
      tab(1);silent();tab(2);silent()
      hide(true);tab(3);silent()
      const old=mpDiscSockets[1]
      old._refreshClose=true;old.close()
      mpDiscConnect(MP_BROKERS[1],1);mpDiscSockets[1].connect()
      silent()
      let received=0
      pcSession={topic:pcInbox+'private',link:{receive(){received++}}}
      mpDiscSockets[1].onmessage({data:mqttPacket(0x30,mqttStr(pcSession.topic).concat([42]))})
      check(received===1,'private packet lost')
      pcSession=null
      visitLastSent=0
      hide(false);topics(true)
      check(visits.request,'open roster was not refreshed')
      $('mpChatState').click()
      const visibleChat=()=>{
        const r=$('mpChatLog').getBoundingClientRect()
        return r.height>0&&Math.min(r.bottom,innerHeight)-Math.max(0,r.top)>=r.height/2
      }
      tab(0);topics(true)
      check(!visibleChat(),'multiplayer page should hide the chat log')
      history(2)
      const count=()=>chatTab.dataset.unread
      check(chatTab.classList.contains('unread')&&count()==='1','missed peer message')
      tab(3);hide(true);silent();hide(false);topics(true);history(2)
      check(!chatTab.classList.contains('unread')&&!count(),'unchanged history marked unread')
      tab(2);silent();tab(0);topics(true);history(3,mpChatId)
      check(!chatTab.classList.contains('unread'),'own message marked unread')
      const msg=(seq,from='peer')=>({kind:'msg',id:'test-'+seq,seq,from,name:'T',text:'Hi',ts:Date.now()})
      tab(1);tab(0);mpChatSync()
      mpChatReceive(msg(7));mpChatReceive(msg(7))
      check(count()==='1','live duplicate counted')
      mpChatReceive({kind:'history',request:chatHistory.request,to:mpChatId,before:0,
        messages:[msg(3,mpChatId),msg(4),msg(5,mpChatId),msg(6),msg(7)]})
      check(count()==='3'&&chatTab.getAttribute('aria-label').includes('3 則未讀'),'overlapping history or own message counted')
      tab(3)
      check(!count()&&!chatTab.getAttribute('aria-label')?.includes('未讀'),'chat click did not clear badge')
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
      check(!visibleChat()&&$('visitPanel').getBoundingClientRect().top>=0,'roster should be above the chat')
      $('mpChatLog').scrollIntoView({block:'center'})
      check(visibleChat(),'could not scroll to chat below records')
      mpChatReceive(msg(8))
      check(!count(),'visible live message marked unread')
      chatLatest();history(25)
      $('mpChatEarlier').click()
      mpChatReceive({kind:'history',request:chatHistory.request,to:mpChatId,before:25,more:true,
        messages:Array.from({length:20},(_,i)=>({id:'test-'+(i+5),seq:i+5,from:'peer',name:'T',text:'Older '+i,ts:Date.now()}))})
      const log=$('mpChatLog')
      log.scrollTop=110
      const top=log.scrollTop,first=log.firstChild
      check(chatHistory.reading&&top>0,'expected older messages')
      tab(1);silent();tab(3);topics(true)
      await announce(listings[2])
      check(chatHistory.request,'missing history after reading earlier page')
      mpChatReceive({kind:'history',request:chatHistory.request,to:mpChatId,before:0,
        messages:[{id:'test-26',seq:26,from:'peer',name:'T',text:'New',ts:Date.now()}]})
      check(chatHistory.reading&&chatHistory.unread&&chatHistory.more&&mpChatMsgs[0].seq===5&&
        log.firstChild===first&&log.scrollTop===top,'older page or scroll position lost')
      $('mpChatLatest').click();history(26)
      check(!chatHistory.reading&&!chatHistory.unread,'manual return to latest failed')
      tab(0);topics(true)
      pcDirectory=null
      pcEnter('1234')
      hide(true);topics(false,true)
      pcDrop();silent()
      hide(false);topics(true)
      mpSetMenuHidden(true);silent();hide(true);hide(false);silent()
      mpSetMenuHidden(false);topics(true)

    },[1,2,3].map(listing))
    assert.deepEqual(errors,[])
    console.log('PASS offline lobby, tabs, background, heartbeat, reconnect, private game traffic, join directory and unread history')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
