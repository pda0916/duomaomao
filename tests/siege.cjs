const {boot,read,args}=require('../server/run.cjs')
const crypto=require('node:crypto'),assert=require('node:assert/strict'),{chromium}=require('playwright-core')
const testKey=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'jwk'})
const {kty,x,y,crv}=testKey
const namespace='duomaomao/qa/'+crypto.randomBytes(12).toString('hex')+'/'
const lib=read('arena.js').replace(/const signingKey=.*?;/,'const signingKey='+JSON.stringify({kty,x,y,crv})+';').replace('duomaomao/pda0916/pc1/',namespace)
;(async()=>{
 const host=await boot({testKey,namespace})
 const b=await chromium.launch({channel:'msedge',args:[...args,'--enable-unsafe-swiftshader']})
 const errors=host.errors
 try{
 async function player(name,w,h){
 const p=await b.newPage({viewport:{width:w,height:h},isMobile:true,hasTouch:true,serviceWorkers:'block'})
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 p.on('console',m=>{if(m.type()==='error'&&!m.text().startsWith('Failed to load resource'))errors.push(m.text().slice(0,120))})
 const hits=[]
 await p.route('**/*',r=>{
 const f=new URL(r.request().url()).pathname.slice(1)||'index.html'
 if(f.includes('siege'))hits.push(f)
 if(f==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:read(f).replaceAll('duomaomao/pda0916/',namespace)})
 if(f==='arena.js')return r.fulfill({contentType:'text/javascript',body:lib})
 return require('fs').existsSync(f)?r.fulfill({path:require('path').resolve(f)}):r.abort()
 })
 await p.goto('https://localhost/')
 await p.waitForSelector('#bootCover',{state:'detached',timeout:70000})
 assert.equal(hits.length,0)
 await p.tap('nav [data-page="4"]')
 await p.tap('#sgEdit');await p.fill('#sgInput',name);await p.tap('#sgSave')
 console.log(name,hits)
 return p
 }
 const [a,c]=await Promise.all([player('甲',390,676),player('乙',320,540)])
 async function start(p,btn){
 await p.tap(btn)
 await p.locator('#sgList button').first().tap({timeout:15000})
 await p.waitForSelector('#marchGame',{timeout:16000})
 }
 try{
 await start(a,'#sgChapters')
 console.log('started')
 await start(c,'#sgJoin')
 await a.waitForFunction(()=>document.querySelector('#marchGame output')?.textContent.includes('乙'))
 await a.tap('.radar')
 assert.equal(await a.locator('#marchGame section button').count(),20)
 await a.tap('#marchGame section button[data-index="2"]')
 await a.screenshot({path:'../town363.png'})
 const session=await a.context().newCDPSession(a)
 const touch=(type,points)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))})
 await touch('touchStart',[[65,530],[240,320]])
 await touch('touchMove',[[65,480],[244,302]])
 await a.waitForTimeout(500)
 await touch('touchEnd',[])
 await a.keyboard.down('w');await a.waitForTimeout(1300);await a.keyboard.up('w');await a.keyboard.down('f');await a.waitForTimeout(2200);await a.keyboard.up('f')
 console.log(await a.textContent('#marchGame output'))
 await a.waitForFunction(()=>Number(localStorage.marchXP)>0,null,{timeout:7000})
 await c.waitForFunction(()=>Number(localStorage.marchXP)>0,null,{timeout:7000})
 await a.screenshot({path:'../town363-b.png'})
 for(const p of [c,a])await p.locator('#marchGame button').first().tap()
 const xp=await a.evaluate(()=>Number(localStorage.marchXP))
 await a.evaluate(()=>localStorage.removeItem('marchXP'))
 await start(a,'#sgChapters')
 await a.waitForFunction(v=>Number(localStorage.marchXP)>=v,xp)
 await a.locator('#marchGame button').first().tap()
 assert.deepEqual(errors,[])
 console.log('PASS')
 }catch(e){for(const p of [a,c])console.log(await p.evaluate(()=>[document.querySelector('#sgStatus').innerText,document.querySelector('#sgNote').innerText,!!campaignTransport.directory(),!!window.siegeRoute,document.querySelector('#marchGame output')?.innerText]));throw e}
 }finally{await b.close();await host.browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
