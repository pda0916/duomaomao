// node server/run.cjs. Serves only the bundled engine inside an isolated Edge session.
// No network listener. A named pipe enforces a single instance on this machine.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),dir=path.join(process.env.LOCALAPPDATA,'DuomaomaoHost')
const read=f=>fs.readFileSync(path.join(root,f),'utf8')
// Latest visit per browser. The local lookup key is never returned to other players.
function openVisits(file){
  const {DatabaseSync}=require('node:sqlite'),crypto=require('node:crypto')
  const db=new DatabaseSync(file)
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
    CREATE TABLE IF NOT EXISTS visits (player TEXT PRIMARY KEY,name TEXT NOT NULL,login INTEGER NOT NULL,seen INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS by_visit_name ON visits(name);
    CREATE INDEX IF NOT EXISTS by_seen ON visits(seen DESC,player);
    CREATE TABLE IF NOT EXISTS lobby_chat (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
      sender TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, ts INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS by_chat_sender ON lobby_chat(sender);
    CREATE TABLE IF NOT EXISTS chat_portraits (
      sender TEXT PRIMARY KEY, avatar TEXT NOT NULL
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS scored_rounds (id TEXT PRIMARY KEY) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS scores (
      kind TEXT NOT NULL, name TEXT NOT NULL, points INTEGER NOT NULL, PRIMARY KEY(kind,name)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS by_score ON scores(kind,points DESC,name);
    CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY, salt BLOB NOT NULL);
    INSERT OR IGNORE INTO settings VALUES(1,randomblob(32));`)
  // Existing rows already carry the last session, so only store earlier sessions here.
  if(!db.prepare("PRAGMA table_info(visits)").all().some(c=>c.name==='prior_ms')){
    db.exec('ALTER TABLE visits ADD COLUMN prior_ms INTEGER NOT NULL DEFAULT 0')
  }
  const salt=db.prepare('SELECT salt FROM settings WHERE id=1').get().salt
  const key=id=>crypto.createHmac('sha256',salt).update(id).digest('hex')
  const valid=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(id)
  const records=require('./records.cjs').records(db,key)
  const validPhoto=a=>typeof a==='string'&&a.length<=1800&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(a)
  const hasChat=db.prepare('SELECT 1 FROM lobby_chat WHERE sender=? LIMIT 1')
  const putPhoto=db.prepare(`INSERT INTO portraits(player,avatar) VALUES(?,?)
    ON CONFLICT(player) DO UPDATE SET avatar=excluded.avatar WHERE avatar<>excluded.avatar`)
  const removePhoto=db.prepare('DELETE FROM portraits WHERE player=?')
  const getPhoto=db.prepare('SELECT avatar FROM portraits WHERE player=?')
  const photo=player=>getPhoto.get(player)?.avatar
  // Migrate legacy chat thumbnails once, using the same salted key as visits.
  db.exec('BEGIN')
  try{
    for(const row of db.prepare('SELECT sender,avatar FROM chat_portraits').iterate())
      if(validPhoto(row.avatar))putPhoto.run(key(row.sender),row.avatar)
    db.exec('DELETE FROM chat_portraits;COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
  const removed=new Set()
  const gap=15000
  const save=db.prepare(`INSERT INTO visits(player,name,login,seen) VALUES(?,?,?,?)
    ON CONFLICT(player) DO UPDATE SET name=excluded.name,
      prior_ms=visits.prior_ms+CASE WHEN excluded.seen-visits.seen>${gap}
        THEN max(0,visits.seen-visits.login) ELSE 0 END,
      login=CASE WHEN excluded.seen-visits.seen>${gap} THEN excluded.login ELSE visits.login END,
      seen=excluded.seen WHERE excluded.seen>=visits.seen`)
  // Keep the seen index usable and treat % and _ as ordinary nickname characters.
  const read=condition=>db.prepare(`SELECT player,name,login,seen,
    prior_ms+max(0,seen-login) AS totalMs FROM visits
    WHERE ${condition} (?='' OR instr(lower(name),lower(?))>0)
    ORDER BY seen DESC,player LIMIT 21 OFFSET ?`)
  const pages=new Map([['all',read('')],['online',read('seen>=? AND')],['offline',read('seen<? AND')]])
  const count=db.prepare('SELECT count(*) AS n FROM visits WHERE seen>=?')
  const total=db.prepare('SELECT count(*) AS n FROM visits')
  // Server insertion order provides a stable cursor even for equal or out-of-order timestamps.
  const chatColumns='seq,id,sender AS "from",name,text,ts'
  function chatRecord(row){
    const avatar=photo(key(row.from))
    if(avatar)row.avatar=avatar
    return {kind:'msg',...row}
  }
  const writeChat=db.prepare('INSERT INTO lobby_chat(id,sender,name,text,ts) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING')
  const getChat=db.prepare('SELECT '+chatColumns+' FROM lobby_chat WHERE id=?')
  const readChat=db.prepare('SELECT '+chatColumns+' FROM lobby_chat WHERE seq<? ORDER BY seq DESC LIMIT 21')
  const chatField=(s,max)=>typeof s==='string'&&s.length<=max&&s.trim().length>0&&s.isWellFormed()&&
    !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(s)
  const markRound=db.prepare('INSERT INTO scored_rounds(id) VALUES(?) ON CONFLICT(id) DO NOTHING')
  const addScore=db.prepare(`INSERT INTO scores(kind,name,points) VALUES(?,?,?)
    ON CONFLICT(kind,name) DO UPDATE SET points=scores.points+excluded.points`)
  // Scores use nicknames. Never assign a shared nickname to a single portrait.
  const rankPlayers=db.prepare('SELECT player FROM visits WHERE name=? LIMIT 2')
  function rankedPlayer(row){
    const matches=rankPlayers.all(row.name)
    const avatar=matches.length===1&&photo(matches[0].player)
    return avatar?{...row,avatar}:{...row}
  }
  const countScores=db.prepare('SELECT count(*) AS n FROM scores WHERE kind=?')
  // Use by_score for paging and count only strictly higher scores for tied ranks.
  const getScores=db.prepare(`SELECT name,points AS count,
    1+(SELECT count(*) FROM scores b WHERE b.kind=a.kind AND b.points>a.points) AS rank
    FROM scores a WHERE kind=? ORDER BY points DESC,name LIMIT 10 OFFSET ?`)
  db.exec('CREATE TABLE IF NOT EXISTS campaigns (id TEXT PRIMARY KEY, data TEXT NOT NULL)')
  const loadHero=db.prepare('SELECT data FROM campaigns WHERE id=?'),saveHero=db.prepare('INSERT OR REPLACE INTO campaigns VALUES(?,?)')
  // Separate namespace: nickname lookup can never return a private campaign, device ID or visit.
  const migrate=!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='chapter_profiles'").get()
  if(migrate)db.exec('BEGIN IMMEDIATE')
  db.exec('CREATE TABLE IF NOT EXISTS chapter_profiles (name TEXT PRIMARY KEY, data TEXT NOT NULL)')
  const getChapter=db.prepare('SELECT data FROM chapter_profiles WHERE name=?')
  const putChapter=db.prepare('INSERT OR REPLACE INTO chapter_profiles VALUES(?,?)')
  function chapter(name,update){
    if(typeof name!=='string')return null
    name=name.trim().normalize('NFC')
    if(!chatField(name,12))return null
    const old=JSON.parse(getChapter.get(name)?.data||'null')
    if(!update)return old
    // Never replace another device's newer painting on an ordinary progress save.
    if(!old&&!update.art)return null
    const repaint=!!update.art&&(!old||update.artVersion===old.artVersion)
    const clears=update.clears.map((n,i)=>Math.max(n,old?.clears[i]||0))
    const artVersion=(old?.artVersion||0)+(repaint?1:0)
    const art=repaint?Object.fromEntries(['head','torso','armL','armR','legL','legR'].map(p=>[p,update.art[p]])):old.art
    const data={name,clears,art,artVersion}
    putChapter.run(name,JSON.stringify(data))
    return data
  }
  if(migrate){
    try{
      // Merge duplicate legacy names by per-stage maximum, not sum. Choose the
      // most advanced painting (newest row on a tie). Leave the originals intact.
      const best=new Map()
      for(const {data} of db.prepare("SELECT data FROM campaigns WHERE json_extract(data,'$.type')='color1' ORDER BY rowid").iterate()){
        const v=JSON.parse(data),name=v.name.trim().normalize('NFC')
        const xp=v.clears.reduce((s,n,i)=>s+(n?[120,160,210][i]+40*(n-1):0),0)
        if(xp>=(best.get(name)??0)){
          v.artVersion=chapter(name)?.artVersion||0
          best.set(name,xp)
        }
        chapter(name,v)
      }
      db.exec('COMMIT')
    }catch(e){db.exec('ROLLBACK');throw e}
  }
  return {
    chapter,
    campaign(id,data){
      if(typeof id!=='string'||!(/^[a-f0-9]{32}$/).test(id))return
      if(data){
        saveHero.run(id,JSON.stringify(data))
        // Old cached clients still write to their own device slot.
        if(data.type==='color1')chapter(data.name,{art:data.art,clears:data.clears})
      }
      else return JSON.parse(loadHero.get(id)?.data||'null')
    },
    profile:records.request,
    named:records.named,
    recordScores(round,rows,detail){
      if(!chatField(round,256)||!Array.isArray(rows)||(!rows.length&&!detail)||rows.length>8)return false
      for(const row of rows){
        if(typeof row?.name!=='string'||!chatField(row.name.trim(),12)||
           (row.hides!==0&&row.hides!==1)||!Number.isInteger(row.kills)||row.kills<0||
           row.kills>10000||!(row.hides||row.kills))return false
      }
      // Commit the round ID and every player's increments together, even on retry.
      db.exec('BEGIN')
      try{
        const inserted=markRound.run(round).changes===1
        if(inserted&&detail)records.finish(round,detail)
        if(inserted)for(const {name,hides,kills} of rows){
          if(hides)addScore.run('hide',name.trim(),hides)
          if(kills)addScore.run('kill',name.trim(),kills)
        }
        db.exec('COMMIT')
        if(inserted)records.named.changed()
        return inserted
      }catch(e){db.exec('ROLLBACK');throw e}
    },
    scorePage(kind,page=0,viewer){
      if(!Number.isSafeInteger(page)||page<0)return null
      if(kind==='adventure'){
        const board=records.named.adventurePage(page,viewer)
        board.rows=board.rows.map(rankedPlayer)
        return board
      }
      if(kind!=='hide'&&kind!=='kill')return null
      const total=countScores.get(kind).n
      page=Math.min(page,Math.max(0,Math.ceil(total/10)-1))
      return {kind,page,total,rows:getScores.all(kind,page*10).map(rankedPlayer)}
    },
    saveChat(m){
      if(m?.kind!=='msg'||!valid(m.from)||typeof m.id!=='string'||!/^[a-zA-Z0-9_-]{1,110}$/.test(m.id)||
         !chatField(m.name,12)||!chatField(m.text,120)||!Number.isSafeInteger(m.ts)||m.ts<=0||m.ts>8640000000000000)return null
      const {changes}=writeChat.run(m.id,m.from,m.name,m.text,m.ts)
      if(changes){
        // A thumbnail may arrive before the first post, or attached to the post itself.
        const p=key(m.from)
        if(!removed.has(p)&&!photo(p)&&validPhoto(m.avatar))putPhoto.run(p,m.avatar)
      }
      return {inserted:changes===1,message:chatRecord(getChat.get(m.id))}
    },
    chatPage(before=0){
      if(!Number.isSafeInteger(before)||before<0)return null
      const rows=readChat.all(before||Number.MAX_SAFE_INTEGER)
      const messages=rows.slice(0,20).reverse().map(chatRecord)
      return {messages,more:rows.length>20}
    },
    record(batch,now=Date.now()){
      if(!Array.isArray(batch)||!batch.length||batch.length>256)return
      db.exec('BEGIN')
      try{
        for(const item of batch){
          if(!valid(item?.id)||typeof item.name!=='string')continue
          const name=item.name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,12)
          if(name)save.run(key(item.id),name,now,now)
        }
        db.exec('COMMIT')
      }catch(e){db.exec('ROLLBACK');throw e}
    },
    portrait(id,avatar){
      if(!valid(id)||!(avatar===null||validPhoto(avatar)))return false
      const player=key(id)
      removed.delete(player)
      if(avatar){if(photo(player)!==avatar)putPhoto.run(player,avatar)}
      else{
        if(photo(player))removePhoto.run(player)
        removed.add(player)
        if(removed.size>512)removed.delete(removed.keys().next().value)
      }
      return !!hasChat.get(id)
    },
    page(id,page,now=Date.now(),filter='all',search='',knownPhotos=[]){
      if(!valid(id)||!Number.isSafeInteger(page)||page<0||page>1000000||
         !pages.has(filter)||typeof search!=='string'||search.length>24)return null
      const viewer=key(id),cutoff=now-gap,args=filter==='all'?[]:[cutoff]
      const rows=pages.get(filter).all(...args,search,search,page*20)
      return {now,page,total:total.get().n,online:count.get(cutoff).n,more:rows.length>20,
        rows:rows.slice(0,20).map(({player,...row})=>{
          row.me=Number(player===viewer)
          row.tag=crypto.createHmac('sha256',salt).update('roster:'+viewer+':'+player).digest('hex').slice(0,20)
          const avatar=!row.me&&photo(player)
          if(avatar){
            // Keep the revision viewer-specific, like the anonymous row tag.
            row.avatarRev=crypto.createHmac('sha256',salt).update(row.tag+avatar).digest('hex').slice(0,20)
            if(!knownPhotos.includes(row.avatarRev))row.avatar=avatar
          }
          return row
        })}
    },
    close(){db.close()}
  }
}
const roomsMax=4
const args=['--site-per-process','--disable-renderer-backgrounding','--disable-background-timer-throttling','--disable-background-networking','--disable-features=CalculateNativeWinOcclusion','--mute-audio']
async function boot({testKey,namespace,brokers,errors=[],visitFile}={}){
  const identity=testKey||JSON.parse(fs.readFileSync(path.join(dir,'identity.json'),'utf8'))
  const source=read('index.html'),lib=read('arena.js')
  if(!testKey&&(!lib.includes(identity.x)||!lib.includes(identity.y)))throw Error('Local key and published verification key differ')
  const relay=brokers||JSON.parse(source.match(/var MP_BROKERS=(\[.*?\]);/)[1])
  // The room uses the real map geometry, colliders and AI, but has no display.
  // Keep the texture/image interfaces used by map builders, without painting
  // large canvases or decoding the embedded photographs in every renderer.
  const html=source.replaceAll('new THREE.WebGLRenderer(', 'new window.NoGpu(')
    .replace(/"data:image\/jpeg;base64,[^"\r\n]{400,}"/g,'""')
    .replace('img.src=REAL_TEX_SRC[name];','')
    .replace('loader.load(T[k])','new THREE.Texture()')
    .replace('function canvasTex(w,h,draw){','function canvasTex(w,h,draw){w=h=1;draw=()=>{};')
    .replace('function renderMapChips(){','function renderMapChips(){return;')
    .replace('function syncMapChips(){','function syncMapChips(){return;')
    .replace('function updateCamera(dt){',()=>read('server/room.js')+'\nfunction updateCamera(dt){')
    .replace('function ensureAudio(){','function ensureAudio(){return;')
    .replace('setTimeout(mpStartDiscovery,600);','')
    .replace('function animate(){','function animate(){return;')
  const browser=await chromium.launch({channel:'msedge',args,chromiumSandbox:true})
  try{
    const context=await browser.newContext({serviceWorkers:'block',viewport:{width:360,height:640}})
    await context.route('**/*',route=>{
      const url=route.request().url()
      if(url==='https://localhost/')return route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'})
      if(/^https:\/\/duomaomao-\d{4}\.test\/$/.test(url))return route.fulfill({
        contentType:'text/html; charset=utf-8',body:html,headers:{'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; base-uri 'none'; form-action 'none'"}})
      return route.abort()
    })
    // Share the local navigation tables with isolated rooms without enabling network requests.
    let navigation=null
    try{navigation=JSON.parse(read("assets/navigation.json"))}
    catch{console.warn("Navigation asset unavailable, using live path calculations")}
    await context.addInitScript(navigation=>{
      if(navigation&&window.parent!==window)window.GameAssets={navigation}
      window.NoGpu=class{constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}setPixelRatio(){}setSize(){}render(){}}
    },navigation)
    const page=await context.newPage()
    page.on('pageerror',e=>{if(errors.length<15){errors.push(e.message);console.error('engine',String(e.stack).slice(0,480))}})
    page.on('console',m=>{if(m.text().startsWith('room init'))console.error(m.text().slice(0,190))})
    await page.goto('https://localhost/')
    const visits=openVisits(testKey?(visitFile||':memory:'):path.join(dir,'players.sqlite'))
    browser.once('disconnected',()=>visits.close())
    await page.exposeBinding('privateProfile',({frame},token,op,slot,art)=>{
      if(frame!==page.mainFrame())return
      const before=visits.named.adventureRevision
      const result=visits.profile(token,op,slot,art)
      return {result,adventureChanged:before!==visits.named.adventureRevision}
    })
    await page.exposeBinding('recordScores',({frame},round,rows,detail)=>{
      if(frame===page.mainFrame())return visits.recordScores(round,rows,detail)
    })
    await page.exposeBinding('scorePage',({frame},kind,n,viewer)=>{
      if(frame===page.mainFrame())return visits.scorePage(kind,n,viewer)
    })
    await page.exposeBinding('saveChat',({frame},message)=>{
      if(frame===page.mainFrame())return visits.saveChat(message)
    })
    await page.exposeBinding('chatPage',({frame},before)=>{
      if(frame===page.mainFrame())return visits.chatPage(before)
    })
    await page.exposeBinding('recordVisits',({frame},batch)=>{
      if(frame===page.mainFrame())visits.record(batch)
    })
    await page.exposeBinding('visitPortrait',({frame},id,avatar)=>{
      if(frame===page.mainFrame())return visits.portrait(id,avatar)
    })
    await page.exposeBinding('visitPage',({frame},id,n,filter,search,knownPhotos)=>{
      if(frame===page.mainFrame())return visits.page(id,n,Date.now(),filter,search,knownPhotos)
    })
    await page.addScriptTag({content:testKey?lib.replace(/const signingKey=.*?;/,'const signingKey='+JSON.stringify({kty:identity.kty,x:identity.x,y:identity.y,crv:identity.crv})+';').replace('duomaomao/pda0916/pc1/',namespace):lib})
    await page.exposeBinding('campaignDB',({frame},id,data)=>{
      if(frame===page.mainFrame())return visits.campaign(id,data)
    })
    await page.exposeBinding('chapterDB',({frame},name,data)=>{
      if(frame===page.mainFrame())return visits.chapter(name,data)
    })
    for(const f of ['siege-world.js','server/siege.js','server/adventure.js','server/home-run.js','server/controller.js'])await page.addScriptTag({content:read(f)})
    await page.evaluate(args=>window.startDesk(...args),[identity,relay,roomsMax,testKey?namespace+'chat':'duomaomao/pda0916/chat'])
    return {browser,page,errors,named:visits.named}
  }catch(err){await browser.close();throw err}
}
module.exports={boot,read,args,openVisits}
if(require.main===module){
  const pipe=net.createServer(socket=>socket.destroy())
  pipe.once('error',err=>{process.exit(err.code==='EADDRINUSE'?0:1)})
  pipe.listen('\\\\.\\pipe\\DuomaomaoHost-'+require('crypto').createHash('sha256').update(dir).digest('hex').slice(0,16),async()=>{
    const status=path.join(dir,'status.json')
    const log=(s)=>fs.writeFileSync(status,JSON.stringify({time:new Date().toISOString(),pid:process.pid,...s},null,2))
    const wait=ms=>new Promise(ok=>setTimeout(ok,ms))
    let current,stop=false,backupRunning=false,backupAt=0,backupState='pending'
    for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{stop=true;current?.close().catch(()=>{})})
    while(!stop){
      try{
        log({state:'starting'})
        const {browser,page,errors,named}=await boot()
        const mirror=require('./named-records.cjs').recordMirror(dir)
        current=browser
        const sample=require('./records.cjs').hostMetrics(browser)
        while(!stop&&browser.isConnected()&&!page.isClosed()){
          const metrics=sample().catch(()=>null)
          const data=await new Promise((ok,no)=>{
            const timer=setTimeout(()=>no(Error('watchdog timeout')),30000)
            page.evaluate(()=>window.pcStatus()).then(ok,no).finally(()=>clearTimeout(timer))
          })
          if(!backupRunning&&Date.now()>=backupAt&&!data.rooms.length){
            backupRunning=true
            require('./records.cjs').dailyBackup(path.join(dir,'players.sqlite'))
              .then(()=>{backupState='ok';backupAt=Date.now()+15*60000})
              .catch(()=>{backupState='failed';backupAt=Date.now()+60000})
              .finally(()=>{backupRunning=false})
          }
          mirror.flush(named)
          log({state:data.brokers?'ready':'connecting',...data,performance:await metrics,backup:backupState,recordMirror:mirror.state,errors:errors.length})
          await wait(3000)
        }
      }catch(err){log({state:'retrying',message:String(err.message).slice(0,130)})}
      finally{if(current)await current.close().catch(()=>{});current=null}
      if(!stop)await wait(7000)
    }
    log({state:'stopped'});pipe.close()
  })
}
