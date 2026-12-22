// Two portrait clients and the real room controller over an isolated local relay.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium}=require('playwright-core')
const {boot,args}=require('../server/run.cjs')
const {testKey,namespace,relay,mobile}=require('./room-rematch.cjs')

async function run(){
  const errors=[],server=relay(errors)
  let host,browser
  try{
    await once(server,'listening')
    const broker='ws://127.0.0.1:'+server.address().port+'/mqtt'
    host=await boot({testKey,namespace,brokers:[broker],errors})
    await host.page.evaluate(()=>{window.RTCPeerConnection=undefined})
    await host.page.context().grantPermissions(['local-network-access'],{origin:'https://localhost'})
    await host.page.waitForFunction(()=>pcStatus().brokers===1)
    browser=await chromium.launch({channel:'msedge',args})
    const phones=await Promise.all([
      mobile(browser,broker,'Host',{width:390,height:700},errors),
      mobile(browser,broker,'Guest',{width:320,height:568},errors)
    ])
    const [a,b]=phones
    await a.locator('#mpCreate').tap()
    await a.waitForFunction(()=>mp.welcomed&&pcManager()&&mp.roomCode)
    const code=await a.evaluate(()=>mp.roomCode)
    const engine=host.page.frame({url:'https://duomaomao-'+code+'.test/'})
    await b.locator('.mpRoomCard').filter({hasText:code}).tap()
    for(const p of phones){
      await p.waitForFunction(()=>mp.welcomed&&mp.players.length===2)
      await p.evaluate(()=>{
        window.loads=[]
        window.warmRoundAssets=(battle,id,current)=>new Promise((ok,fail)=>{
          loads.push({battle,id,current,ok,fail})
          if(pcManager())ok()
        })
      })
    }
    await a.evaluate(()=>{mpAddBot(3);selectMap('office2')})
    await b.waitForFunction(()=>mp.players.length===3&&mp.mapName==='辦公室')
    async function start(n){
      await a.evaluate(()=>{mpHostStart();mpHostStart()})
      for(const p of phones){
        await p.waitForFunction(n=>loads.length===n&&pcSession.prep?.count===1,n)
        assert.equal(await p.locator('#autoJoinText').innerText(),'玩家就緒 1 / 2 人')
        assert(await p.locator('#autoJoinHome').isVisible())
      }
      assert.deepEqual(await engine.evaluate(()=>[mp.phase,G.multi,!!mp.lastStart]),['lobby',false,false])
    }
    async function cancelled(){
      for(const p of phones){
        await p.waitForFunction(()=>!pcSession.prep&&mp.phase==='lobby'&&!loads.at(-1).current())
        assert(!await p.locator('#autoJoinOverlay').isVisible())
      }
    }
    await start(1)
    assert.deepEqual(await b.evaluate(()=>[loads[0].battle,loads[0].id]),[false,'office2'])
    await b.evaluate(()=>loads[0].fail(Error('mock map error')))
    await cancelled()
    console.log('PASS failed map returns both clients to lobby, no bot readiness needed')
    await start(2)
    await a.evaluate(()=>mpSend({type:'pcCommand',op:'mode',value:true}))
    await cancelled()
    await b.evaluate(()=>loads[1].ok())
    await a.waitForFunction(()=>mp.battle)
    await a.evaluate(()=>selectMap('market'))
    await b.waitForFunction(()=>mp.battle&&mp.mapName==='鐘樓小鎮')
    // Trigger the actual room deadline without leaving headless browsers idle.
    await engine.evaluate(()=>{
      const later=window.setTimeout
      window.setTimeout=(fn,ms,...args)=>{
        if(ms===30000){
          window.expire=fn
          window.setTimeout=later
        }
        return later(fn,ms,...args)
      }
    })
    await start(3)
    await engine.evaluate(()=>window.expire())
    await cancelled()
    await start(4)
    await b.locator('#autoJoinHome').tap()
    await a.waitForFunction(()=>!pcSession.prep&&mp.players.length===2)
    await b.waitForFunction(()=>!pcSession&&!mp.roomCode)
    await b.evaluate(code=>pcEnter(code),code)
    for(const p of phones)await p.waitForFunction(()=>mp.welcomed&&mp.players.length===3)
    console.log('PASS loading timeout, disconnect, and rejoin without starting the game')
    await start(5)
    await b.evaluate(()=>{
      // An old ready message, then loss of this round's first ready packet.
      mpSend({type:'pcPrepared',key:2,loaded:true})
      const send=mpSend
      mpSend=(msg,...args)=>{
        if(msg.type==='pcPrepared'){mpSend=send;return}
        send(msg,...args)
      }
    })
    await b.waitForTimeout(300)
    assert(!await engine.evaluate(()=>G.multi))
    assert.deepEqual(await b.evaluate(()=>[loads[4].battle,loads[4].id]),[true,'market'])
    await b.evaluate(()=>loads[4].ok())
    await Promise.all([engine,...phones].map(p=>p.waitForFunction(()=>G.multi&&duel&&mp.phase==='seekPhase')))
    const round=await engine.evaluate(()=>[mp.lastStart.round,mp.lastStart.fightAt])
    assert(round[0]&&Number.isFinite(round[1]))
    for(const p of phones){
      assert.deepEqual(await p.evaluate(()=>[mp.lastStart.round,mp.lastStart.fightAt]),round)
      assert(!await p.locator('#autoJoinOverlay').isVisible())
    }
    assert.deepEqual(errors,[])
    console.log('PASS duplicate starts, stale ready, changed settings, delayed client, lost reply and shared countdown')
  }finally{
    if(browser)await browser.close()
    if(host)await host.browser.close()
    for(const peer of server.clients)peer.terminate()
    server.close()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
