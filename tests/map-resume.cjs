// node tests/map-resume.cjs — real streaming fetch and CacheStorage on loopback only.
const assert=require('node:assert/strict')
const {createServer}=require('node:http')
const {once}=require('node:events')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.join(__dirname,'..'),pauseAt=1024*1024

async function scenario(browser,supportsRange){
  const requests=[]
  let paused=true
  const server=createServer((req,res)=>{
    const file=new URL(req.url,'http://localhost').pathname
    res.setHeader('Cache-Control','no-store')
    if(file==='/'){
      res.setHeader('Content-Type','text/html')
      return res.end('<script>window.assetBoot={invite:false}</script><script src="/game-assets.js"></script>')
    }
    if(file==='/game-assets.js'){
      res.setHeader('Content-Type','text/javascript')
      return res.end(fs.readFileSync(path.join(root,'game-assets.js')))
    }
    if(!/^\/assets\/[a-z0-9]+\.(json|bin|pack)$/.test(file)||!fs.existsSync(path.join(root,file))){
      res.writeHead(404);return res.end()
    }
    const data=fs.readFileSync(path.join(root,file))
    const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
    const partial=range&&supportsRange
    const start=partial?Number(range[1]):0
    const end=partial&&range[2]?Math.min(Number(range[2]),data.length-1):data.length-1
    requests.push({file,offset:range?Number(range[1]):null,status:partial?206:200,start,end})
    if(start>end){res.writeHead(416);return res.end()}
    if(partial){
      res.statusCode=206
      res.setHeader('Content-Range',`bytes ${start}-${end}/${data.length}`)
    }
    res.setHeader('Content-Length',end-start+1)
    res.setHeader('Accept-Ranges','bytes')
    // Leave the socket open until the game cancels. Never finish this file on the first visit.
    if(paused&&file==='/assets/harbor.bin'&&end>=pauseAt){
      res.write(data.subarray(start,pauseAt))
      return
    }
    res.end(data.subarray(start,end+1))
  })
  const page=await browser.newPage({viewport:{width:320,height:510},isMobile:true,hasTouch:true,serviceWorkers:'block'})
  try{
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    await page.goto('http://127.0.0.1:'+server.address().port+'/')
    const cachedBytes=await page.evaluate(async()=>{
      await GameAssets.ready
      // A map previously played out of order must also count before the next download.
      const extra=await GameAssets.pack(GameAssets.extraFiles[0])
      if(!extra||!GameAssets.navigation)throw Error('Initial cache failed')
      return extra.size
    })+fs.statSync(path.join(root,'assets/navigation.json')).size
    const stopped=await page.evaluate(async limit=>{
      let cancelled=false
      const ok=await GameAssets.downloadAll(bytes=>{
        if(bytes>=limit&&!cancelled){cancelled=true;GameAssets.cancelDownload()}
      })
      return {ok,cancelled}
    },cachedBytes+pauseAt)
    assert.deepEqual(stopped,{ok:false,cancelled:true})
    const harbor='/assets/harbor.bin'
    const completed=new Set(requests.map(r=>r.file).filter(file=>file!==harbor))
    paused=false
    requests.length=0
    await page.reload()
    const result=await page.evaluate(async()=>{
      await GameAssets.ready
      let first,last=0,monotonic=true
      const ok=await GameAssets.downloadAll((bytes,total)=>{
        first??=bytes
        if(bytes<last||bytes>total)monotonic=false
        last=bytes
      })
      return {ok,first,last,monotonic,total:GameAssets.bytes}
    })
    assert(!requests.some(r=>completed.has(r.file)),'a completed file was requested again')
    const parts=requests.filter(r=>r.file===harbor)
    const offset=parts[0]?.offset
    assert(offset>0&&offset<=pauseAt,'missing saved byte range after reload')
    assert.equal(parts[0].status,supportsRange?206:200)
    assert.equal(result.first,cachedBytes+offset,'first progress skipped cached or partial bytes')
    assert(result.ok&&result.monotonic&&result.last===result.total,JSON.stringify(result))
    if(supportsRange){
      let next=offset
      for(const part of parts){
        assert.equal(part.start,next,'missing or redownloaded bytes')
        next=part.end+1
      }
      assert.equal(next,fs.statSync(path.join(root,harbor)).size)
    }
    await page.context().setOffline(true)
    assert(await page.evaluate(async()=>!!await GameAssets.prepare('harbor')),'offline decode failed')
    console.log('PASS map reload, offset',offset,'HTTP',parts[0].status,'and offline play')
  }finally{
    server.close()
    server.closeAllConnections()
    await page.close()
  }
}
async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--disable-background-networking','--mute-audio']})
  try{
    await scenario(browser,true)
    await scenario(browser,false)
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
