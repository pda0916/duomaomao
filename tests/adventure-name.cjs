// Disposable server, independent phone profiles, normal lobby transport.
const {boot,read,args}=require('../server/run.cjs')
const crypto=require('node:crypto'),assert=require('node:assert/strict'),{chromium}=require('playwright-core')
const testKey=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'jwk'})
const {kty,x,y,crv}=testKey
const namespace='duomaomao/qa/'+crypto.randomBytes(12).toString('hex')+'/'
const lib=read('arena.js').replace(/const signingKey=.*?;/,'const signingKey='+JSON.stringify({kty,x,y,crv})+';').replace('duomaomao/pda0916/pc1/',namespace)
;(async()=>{
 const host=await boot({testKey,namespace})
 const b=await chromium.launch({channel:'msedge',args:[...args,'--mute-audio','--enable-unsafe-swiftshader']})
 const pages=[]
 const profile=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('color.chapter1')))
 const synced=p=>p.waitForFunction(()=>$('acCloud').textContent==='已同步')
 async function phone(width,height){
   const p=await b.newPage({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:'block'})
   pages.push(p)
   p.on('pageerror',e=>{host.errors.push(e.message);console.error(e.message)})
   await p.route('**/*',r=>{
     const u=new URL(r.request().url()),f=u.pathname.slice(1)||'index.html'
     if(u.host!=='localhost')return r.abort()
     if(f==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:read(f).replaceAll('duomaomao/pda0916/',namespace)})
     if(f==='arena.js')return r.fulfill({contentType:'text/javascript',body:lib})
     return require('fs').existsSync(f)?r.fulfill({path:require('path').resolve(f)}):r.abort()
   })
   await p.goto('https://localhost/?chapter=1',{timeout:60000})
   await p.waitForSelector('#bootCover',{state:'detached',timeout:70000})
   await p.waitForSelector('#acPlay')
   await p.evaluate(()=>{renderer.render=()=>{}})
   if(process.env.CHAPTER_SHOTS)await p.screenshot({path:process.env.CHAPTER_SHOTS+'/chapter'+width+'.png'})
   return p
 }
 async function start(p,name){
   await p.fill('#acNick',name);await p.tap('#acPlay')
 }
 try{
   const [a,beta]=await Promise.all([phone(320,558),phone(390,660)])
   await start(a,' 小白 ')
   await a.waitForSelector('#paintDoneBtn')
   await a.waitForTimeout(650)
   await a.tap('#camoColors button:nth-child(3)')
   await a.touchscreen.tap(161,236)
   await a.tap('#paintDoneBtn')
   await a.waitForTimeout(900)
   await a.tap('#btnAction')
   await a.waitForSelector('#acMore')
   await synced(a)
   const one=await profile(a)
   assert.deepEqual(one.clears,[1,0,0])
   assert.equal(one.name,'小白')
   assert(Object.values(one.art).some(s=>s.startsWith('data:')))
   console.log('A: saved painting and stage 1')
   assert.equal(await profile(beta),null)
   await start(beta,'小白')
   await beta.waitForFunction(()=>currentBase==='marvelcity'&&Chapter.active)
   assert.deepEqual((await profile(beta)).art,one.art)
   assert.deepEqual((await profile(beta)).clears,one.clears)
   console.log('B: same name resumed stage 2 with artwork')
   await beta.waitForTimeout(800)
   for(const [x,z] of [[0,4.8],[-5.5,2],[0,-5.5]]){
     await beta.evaluate(([x,z])=>{if(G.hiddenSpot)unhide();playerPos.set(x,0,z)},[x,z])
     await beta.waitForTimeout(600)
   }
   await beta.waitForSelector('#acMore')
   await synced(beta)
   await beta.tap('#acReturn')
   await beta.tap('#acSwitch')
   await start(beta,'小綠')
   await beta.waitForSelector('#paintDoneBtn')
   await beta.tap('#paintDoneBtn')
   await synced(beta)
   await beta.evaluate(()=>goMenu())
   assert.deepEqual((await profile(beta)).clears,[0,0,0])
   await beta.tap('#acSwitch')
   await start(beta,'小白')
   await beta.waitForFunction(()=>Chapter.home&&G.phase==='hidePhase')
   assert.deepEqual((await profile(beta)).clears,[1,1,0])
   await a.tap('#acReturn')
   await a.tap('nav [data-page="1"]')
   await a.tap('nav [data-page="4"]')
   await synced(a)
   assert.deepEqual((await profile(a)).clears,[1,1,0])
   if(process.env.CHAPTER_SHOTS)await a.screenshot({path:process.env.CHAPTER_SHOTS+'/chapterBack.png'})
   assert.deepEqual(host.errors,[])
   console.log('PASS: switch, distinct names, device A gets device B progress')
 }catch(e){
   for(const p of pages)console.log(await p.evaluate(()=>[document.querySelector('#acMsg')?.textContent,document.querySelector('#acCloud')?.textContent,window.Chapter?.active,!!window.siegeRoute,!!window.campaignTransport?.directory()]).catch(()=>null))
   throw e
 }finally{await b.close();await host.browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
