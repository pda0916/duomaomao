// node tests/rank-flow.cjs - isolated room, local broker and two portrait phones.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium}=require('playwright-core')
const {boot,args}=require('../server/run.cjs')
const {testKey,namespace,relay,mobile}=require('./room-rematch.cjs')
const tap=(p,id)=>p.locator('#'+id).tap()
const wait=(p,fn,v)=>p.waitForFunction(fn,v,{timeout:22000,polling:100})

async function rounds(host,owner,guest){
  await tap(owner,'mpCreate')
  await wait(owner,()=>mp.welcomed&&pcManager()&&mp.roomCode)
  const code=await owner.evaluate(()=>mp.roomCode)
  const engine=host.frame({url:'https://duomaomao-'+code+'.test/'})
  await guest.locator('.mpRoomCard').filter({hasText:code}).tap()
  await wait(owner,()=>mp.players.length===2)
  await owner.locator('#mpPlayers .mpPlayer[style*="order: 3;"]').tap()
  await wait(guest,()=>mp.players.length===3)
  let cycle=0
  async function play(kills){
    await tap(owner,'mpStart')
    await Promise.all([engine,owner,guest].map(p=>wait(p,battle=>
      G.multi&&mp.phase===(battle?'seekPhase':'hidePhase')&&!!duel===battle,!!kills)))
    if(!cycle){
      const before=await guest.evaluate(()=>{
        const old=pcSession.link;
        // Drop all incoming traffic until the app replaces this connection.
        old.receive=()=>{};old.last=Date.now()-11000;
        return [mp.myId,mp.roomCode,mp.lastStart.round,old.id]
      })
      await wait(guest,old=>pcSession?.link&&pcSession.link.id!==old&&!pcSession.resuming,before[3])
      assert.deepEqual(await guest.evaluate(()=>[mp.myId,mp.roomCode,mp.lastStart.round]),before.slice(0,3))
      await wait(guest,()=>pcSession.lastSample!=null)
      assert.equal(await engine.evaluate(()=>mp.players.length),3)
      console.log('PASS automatic transport recovery, same seat and round, no duplicate player')
    }
    // Set up the result only in the authoritative frame. Its regular end retry
    // and both client result screens must still credit each round just once.
    await engine.evaluate(scores=>{
      if(!duel){
        mp.phaseEndsAt=mpHostNow()-seekSecs()*1000-1000
        mpCatchUpTimer()
      }else{
        duel.kills=[0,0]
        for(const p of mp.players){
          const n=scores[p.slot]
          duel.playerKills[p.id]=n
          duel.kills[mpIsSeekerId(p.id)?0:1]+=n
        }
        duelScore()
      }
      if(mp.phase!=='end')throw Error('Round did not end')
    },kills)
    cycle++
    await Promise.all([owner,guest].map(async p=>{
      await p.locator('#endWrap').waitFor({state:'visible'})
      await tap(p,'btnEndMenu')
      await wait(p,n=>mp.phase==='lobby'&&!G.multi&&pcSession.cycle===n,cycle)
    }))
  }
  await play()
  await play()
  await tap(owner,'ruleFight')
  await wait(guest,()=>mp.battle)
  await play([3,4,5])
  await play([2,0,4])
  for(const p of [guest,owner]){
    await tap(p,'mpLeave')
    await wait(p,()=>!mp.roomCode&&!pcSession)
  }
  console.log('PASS two hide timeouts and two battles with a leading bot')
}

async function board(p,id,expected){
  await tap(p,id+'Title')
  const rows=p.locator('#'+id+'List .rankRow')
  await rows.first().waitFor({state:'visible'})
  const scores=await rows.evaluateAll(list=>list.map(el=>[
    el.querySelector('.rankName').textContent.trim(),parseInt(el.querySelector('.rankValue').textContent,10)
  ]))
  assert.deepEqual(scores,expected)
  await rows.filter({hasText:'Max'}).locator('.visitIcon img').waitFor({state:'visible'})
  assert.equal(await rows.locator('.visitIcon').count(),expected.length)
  assert(await rows.evaluateAll(list=>list.every(el=>el.scrollWidth<=el.clientWidth+1)))
}

async function run(){
  const errors=[],server=relay(errors)
  let host,browser
  const fs=require('node:fs'),path=require('node:path'),dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'profile-'))
  const visitFile=path.join(dir,'players.sqlite')
  try{
    await once(server,'listening')
    const broker='ws://127.0.0.1:'+server.address().port+'/mqtt'
    host=await boot({testKey,namespace,brokers:[broker],errors,visitFile})
    await host.page.evaluate(()=>{window.RTCPeerConnection=undefined})
    await host.page.context().grantPermissions(['local-network-access'],{origin:'https://localhost'})
    await wait(host.page,()=>pcStatus().brokers===1)
    browser=await chromium.launch({channel:'msedge',args})
    const phone=name=>mobile(browser,broker,name,{width:320,height:568},errors)
    const [owner,guest]=await Promise.all([mobile(browser,broker,'Ivy',{width:390,height:668},errors),phone('Max')])
    await guest.evaluate(()=>{
      const c=document.createElement('canvas');c.width=c.height=32
      mpSetAvatar(c.toDataURL('image/jpeg'))
    })
    await guest.evaluate(()=>{
      const art=mpPaintSnapshot(paintParts)
      localStorage.setItem('dm.outfits.1',JSON.stringify({0:{art,pending:1}}))
    })
    await guest.reload()
    await wait(guest,()=>window.gameReady&&pcDirectory&&!JSON.parse(localStorage.getItem('dm.outfits.1'))[0].pending)
    await guest.evaluate(()=>{
      localStorage.removeItem('dm.outfits.1')
      const c=document.createElement('canvas');c.width=c.height=32
      mpSetAvatar(c.toDataURL('image/jpeg'))
    })
    await guest.locator('#myBook summary').tap()
    await tap(guest,'recoverPaint')
    await wait(guest,()=>!!JSON.parse(localStorage.getItem('dm.outfits.1'))?.[0]?.art.head)
    await guest.locator('#myBook summary').tap()
    console.log('PASS private outfit upload and restore through encrypted lobby link')
    await rounds(host.page,owner,guest)
    for(const [p,expected] of [[owner,5],[guest,4]]){
      await p.locator('#myBook summary').tap()
      await wait(p,()=>$('myStats').querySelectorAll('div').length===4)
      const stats=await p.locator('#myStats').innerText()
      assert(stats.includes('擊殺 '+expected),stats)
      assert(stats.includes('完美躲藏 '+(p===guest?2:0)),stats)
      await p.locator('#myBook summary').tap()
    }
    const db=new (require('node:sqlite').DatabaseSync)(visitFile,{readOnly:true})
    const net=db.prepare('SELECT sum(samples) n,sum(reconnects) r FROM latency').get()
    db.close()
    assert(net.n>0&&net.r===1,JSON.stringify(net))
    console.log('PASS private history, network samples and recovery totals')
    const hides=[['Max',2]],kills=[['Ivy',5],['Max',4]]
    await board(guest,'perfect',hides)
    await board(guest,'kill',kills)
    await guest.close()
    const fresh=await phone('Lee')
    await fresh.locator('#myBook summary').tap()
    await wait(fresh,()=>$('myStats').textContent.includes('還沒有戰績'))
    await board(fresh,'kill',kills)
    await board(fresh,'perfect',hides)
    assert.deepEqual(errors,[])
    console.log('PASS cumulative rankings, no bots or double credit, same totals in fresh browser storage')
  }finally{
    if(browser)await browser.close()
    if(host)await host.browser.close()
    for(const peer of server.clients)peer.terminate()
    server.close()
    for(const suffix of ['','-shm','-wal'])fs.rmSync(visitFile+suffix,{force:true})
    fs.rmdirSync(dir)
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
