// Run node tests/install-transfer.cjs. Simulate only the cookie copy on installation.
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
    const save=async(p,c)=>{
      await p.evaluate(color=>{
        const art=Object.fromEntries(['head','torso','armL','armR','legL','legR'].map(k=>[k,color]))
        localStorage.setItem('dm.outfits.1',JSON.stringify({0:{art,pending:Date.now()}}))
      },c)
      await p.reload({timeout:60000})
      await wait(p,()=>window.gameReady&&pcDirectory&&!JSON.parse(localStorage.getItem('dm.outfits.1'))[0].pending)
    }
    const red='#ff0000@ffffff',blue='#0000ff@ffffff'
    await save(source,red)
    await source.evaluate(()=>{
      phoneInstall.ios=true
      $('installGuide').showModal()
      playerBook.installGuide()
    })
    await wait(source,()=>$('installNote').textContent.includes('紀錄已準備好'))
    const cookies=await source.context().cookies()
    const link=cookies.find(c=>c.name==='dmMove')
    assert(link&&link.secure&&link.sameSite==='Strict'&&link.value.length===12)
    assert(await source.evaluate(()=>!document.cookie.includes(localStorage.getItem("dm.profile.1"))))
    await source.evaluate(()=>$("installGuide").close())
    const app=await phone('測試')
    await app.context().addCookies([link])
    await app.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}))
    await app.reload({timeout:60000})
    await wait(app,()=>$('bookAuto').textContent.includes('已帶入'))
    const read=p=>p.evaluate(()=>[mpName(),JSON.parse(localStorage.getItem('dm.outfits.1'))[0].art.head])
    assert.deepEqual(await read(app),['彩色貓',red])
    assert(!await app.evaluate(()=>document.cookie.includes('dmMove=')))
    console.log('PASS iOS-style cookie copy, new standalone storage and automatic private restore')
    async function openBook(page){
      await page.tap('#mpGoChat')
      if(!await page.locator('#myBook').evaluate(el=>el.open))await page.tap('#myBook summary')
      await page.locator('#bookTransfer').waitFor({state:'visible'})
    }
    await openBook(app)
    await wait(app,()=>$('myStats').textContent.includes('還沒有戰績'))
    assert(await app.locator('#bookTransfer').evaluate(el=>el.scrollWidth<=el.clientWidth))
    await app.tap('#issueBook')
    await wait(app,()=>!$('bookExport').hidden)
    const code=await app.textContent('#bookCode')
    const other=await phone('藍色貓')
    await save(other,blue)
    await openBook(other)
    await other.tap('#importBook')
    await other.fill('#bookInput',code.toLowerCase())
    await other.tap('#claimBook')
    await wait(other,()=>$('claimBook').textContent==='確定切換')
    assert.deepEqual(await read(other),['藍色貓',blue])
    await other.tap('#claimBook')
    await wait(other,()=>$('bookStatus').textContent.includes('已帶入'))
    assert.deepEqual(await read(other),['彩色貓',red])
    await other.tap('#bookSaved button')
    await wait(other,()=>mpName()==='藍色貓')
    assert.deepEqual(await read(other),['藍色貓',blue])
    assert.deepEqual(errors,[])
    console.log('PASS occupied phone requires consent and can switch back to its original paint')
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
