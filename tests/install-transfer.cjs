// Run node tests/install-transfer.cjs. Verify nickname records across isolated phones.
// Isolated SQLite data and loopback transport, with no live game profiles.
const assert=require('node:assert/strict'),{once}=require('node:events')
const fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright-core')
const {boot,args}=require('../server/run.cjs')
const {testKey,namespace,relay,mobile}=require('./room-rematch.cjs')
const wait=(p,fn)=>p.waitForFunction(fn,null,{polling:120,timeout:32000})
async function run(){
  const errors=[],bus=relay(errors)
  const dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'dm-install-'))
  const file=path.join(dir,'test.sqlite')
  let browser,server
  try{
    await once(bus,'listening')
    const broker='ws://127.0.0.1:'+bus.address().port+'/mqtt'
    server=await boot({testKey,namespace,brokers:[broker],errors,visitFile:file})
    await server.page.context().grantPermissions(['local-network-access'],{origin:'https://localhost'})
    await wait(server.page,()=>pcStatus().brokers===1)
    browser=await chromium.launch({channel:'msedge',args})
    const phone=name=>mobile(browser,broker,name,{width:320,height:493},errors)
    const source=await phone('彩色貓')
    const synced=page=>wait(page,()=>$("bookStatus").textContent.includes("已同步"))
    const rename=async(page,name)=>{
      await page.evaluate(name=>{
        $("mpName").value=name
        $("mpName").dispatchEvent(new Event("change"))
      },name)
      await synced(page)
    }
    await synced(source)
    await source.evaluate(()=>{
      localStorage.setItem('homeRun.course.1',JSON.stringify({won:true,stars:9,treasure:true,bestFlag:3500,seconds:56,slot:'private',heroSlots:{1:'red'},officeEntry:{lives:2}}))
      localStorage.setItem('homeRun.course.2',JSON.stringify({stars:4}))
      localStorage.setItem('homeRun.course.10',JSON.stringify({won:true,stars:6}))
      localStorage.setItem('homeRun.course.1.name.測試',JSON.stringify({won:true,stars:18,slot:'other'}))
      localStorage.setItem('dm.outfits.1',JSON.stringify({0:{art:{head:'#ff0000'}}}))
    })
    await source.reload({timeout:60000})
    await wait(source,()=>window.gameReady&&!!pcDirectory)
    await synced(source)
    assert.equal(await source.locator('#bookTransfer,#bookShortcut,#bookAuto').count(),0)
    assert(!await source.evaluate(()=>document.cookie.includes('dmMove=')))
    assert.deepEqual(await source.evaluate(()=>{
      const s=runSoloData,r=s.read()
      return [s.epoch,s.records(),s.progress().n,s.continuation(2),!!r.won,r.slot,r.heroSlots,$('hubClears').textContent]
    }),['tree1',{},1,null,false,'private',{1:'red'},'0 / 20 關'])
    assert.deepEqual(server.named.snapshot().players.map(v=>v.progress).filter(v=>Object.keys(v).length),[])
    await source.evaluate(()=>{
      const s=runSoloData
      s.save({won:true,stars:9,treasure:true,bestFlag:3500,seconds:56},1,false)
      s.remember(2,{lives:2,ammo:30})
      s.save({won:true,stars:6},3,false)
      s.save({won:true,stars:20,roam20Best:95},5)
      // A clear without both prerequisite branches must stay locked.
      s.merge({6:{won:true,stars:16}})
    })
    await synced(source)
    assert.deepEqual(await source.evaluate(()=>[Object.keys(runSoloData.records()),!!runSoloData.read(6).won]),[['1','3','5'],false])
    const app=await phone('彩色貓')
    await synced(app)
    await app.tap('#mpGoChat')
    await app.tap('#adventureEntry')
    await synced(app)
    assert.equal(await app.getAttribute('.homeGrid','data-view'),'3')
    assert.equal(await app.innerText('#recordName'),'彩色貓')
    assert.equal(await app.innerText('#hubClears'),'3 / 20 關')
    assert.equal(await app.innerText('#hubStars'),'★ 35')
    const rows=await app.locator('#clearedCourses li').allInnerTexts()
    assert.equal(rows.length,3)
    assert.match(rows[0],/1-1\s+我家/)
    assert.match(rows[1],/1-3\s+雨林遺跡/)
    assert.match(rows[2],/1-5\s+楊梅夜市/)
    assert.match(rows[2],/20 星最快 95\.0 秒/)
    // On a second phone, resume on the last cleared island and jump to the
    // unfinished branch. Never drop the player into a new map from the menu.
    assert.deepEqual(await app.evaluate(()=>{
      const {n,junction}=runSoloData.progress()
      return [n,junction?.from,runSoloData.exits(n),...[2,3,4,5,6].map(i=>runSoloData.canPlay(i))]
    }),[5,5,[2],true,true,false,true,false])
    assert(await app.evaluate(()=>!runSoloData.read().slot&&!runSoloData.continuation(2)&&!playerBook.readSlots()[0]))
    assert.notEqual(await source.evaluate(()=>playerBook.token()),await app.evaluate(()=>playerBook.token()))
    assert(await app.locator('#lobbyHub').evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.lastElementChild.id==='mpChatWrap'))
    await app.evaluate(()=>{
      for(const n of [2,4,6,7,8,9,10,11])runSoloData.save({won:true,stars:n},n,false)
      runSoloData.save({won:true,stars:20,seconds:62,bestFlag:5000,roam20Best:62})
    })
    await synced(app)
    await rename(app,'測試')
    assert.equal(await app.innerText('#hubClears'),'0 / 20 關')
    assert(await app.evaluate(()=>!runSoloData.read().won&&!playerBook.readSlots()[0]))
    await app.evaluate(()=>runSoloData.save({won:true,stars:5},1))
    await synced(app)
    await rename(app,'彩色貓')
    assert.equal(await app.innerText('#hubStars'),'★ 103')
    assert.equal(await app.innerText('#hubClears'),'11 / 20 關')
    await source.tap('#mpGoChat')
    await synced(source)
    assert.deepEqual(await source.evaluate(()=>{
      const r=runSoloData.read()
      return [r.stars,r.seconds,r.roam20Best,r.bestFlag,r.treasure,r.slot,runSoloData.continuation(2),
        ...[10,11].map(n=>JSON.parse(localStorage.getItem('homeRun.tree1.'+n)).stars),
        runSoloData.canPlay(12),runSoloData.canPlay(13)]
    }),[20,56,62,5000,true,'private',{lives:2,ammo:30},10,11,true,true])
    await source.evaluate(()=>{
      runSoloData.save({won:true,stars:5},4)
      $('mpName').value='測試';mpEnsureName()
      $('mpName').value='另一個名字';mpEnsureName()
    })
    await synced(source)
    assert.deepEqual(await source.evaluate(()=>runSoloData.records()),{})
    await rename(source,'測試')
    assert.deepEqual(await source.evaluate(()=>[Object.keys(runSoloData.records()),runSoloData.read().stars,runSoloData.read().slot]),[['1'],5,'other'])
    // Opening one destination is not a clear of that destination. A second
    // device must land on its platform, and may finish the other mission.
    await rename(source,'雙任務')
    await source.evaluate(()=>runSoloData.save({won:true,stars:4,homeRoutes:1,bossDefeated:false}))
    await synced(source)
    await rename(app,'雙任務')
    const routes=page=>page.evaluate(()=>{
      const s=runSoloData,won=s.records()
      return [Object.keys(won),won[1]?.homeRoutes,s.exits(1),s.canPlay(2),s.canPlay(3)]
    })
    assert.deepEqual(await routes(app),[['1'],1,[2],true,false])
    const boss=page=>page.evaluate(()=>runSoloData.read(1).bossDefeated)
    assert.equal(await boss(app),false)
    await app.evaluate(()=>runSoloData.save({won:true,stars:20,homeRoutes:2}))
    await synced(app)
    await rename(source,'測試')
    await rename(source,'雙任務')
    assert.deepEqual(await routes(source),[['1'],3,[2,3],true,true])
    assert.equal(await boss(source),false)
    console.log('PASS independent home missions and two-device union without clearing either destination')
    // Defeating the boss and leaving before the gate must sync without a clear.
    await rename(source,'先打魔王')
    await source.evaluate(()=>runSoloData.save({bossDefeated:true},1))
    await synced(source)
    const remote=name=>server.named.snapshot().players.find(p=>p.name===name)?.progress
    assert.deepEqual(remote('先打魔王'),{1:{bossDefeated:true}})
    await rename(app,'先打魔王')
    for(const page of [source,app]){
      assert.equal(await boss(page),true)
      assert.deepEqual(await page.evaluate(()=>{
        const s=runSoloData,{n,cleared,junction}=s.progress()
        return [!!s.read().won,s.records(),n,cleared,junction,s.canPlay(2),s.canPlay(3),
          $('hubClears').textContent,$('hubStars').textContent]
      }),[false,{},1,0,null,false,false,'0 / 20 關','★ 0'])
    }
    // A later run bypasses the boss. An older device with only the defeat
    // must keep both achievements when it next syncs under this nickname.
    await app.evaluate(()=>runSoloData.save({won:true,stars:5,homeRoutes:1,bossDefeated:false},1))
    await synced(app)
    assert.equal(await boss(app),true)
    await rename(source,'雙任務')
    assert.equal(await boss(source),false)
    await rename(source,'先打魔王')
    assert.equal(await boss(source),true)
    assert.deepEqual(await routes(source),[['1'],1,[2],true,false])
    assert.equal(remote('先打魔王')[1].bossDefeated,true)
    assert.equal(remote('雙任務')[1].bossDefeated,false)
    console.log('PASS boss-only sync without clears or unlocks, independent wins and persistent defeats by nickname')
    assert.deepEqual(errors,[])
    console.log('PASS tree1 reset, alternate branches, two-device clears, private slots, separate names and no transfer prompts')
  }finally{
    await browser?.close()
    await server?.browser.close()
    for(const peer of bus.clients)peer.terminate()
    bus.close()
    for(const suffix of ['','-shm','-wal'])fs.rmSync(file+suffix,{force:true})
    fs.rmdirSync(dir)
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
