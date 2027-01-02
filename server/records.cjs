// Only the encrypted link carries the private capability. Public nickname
// totals have a separate namespace from the private per-device records.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const {DatabaseSync,backup}=require('node:sqlite')
const parts=['head','torso','armL','armR','legL','legR']
function serializeArt(art,{hero=false}={}){
  if(!art||!parts.every(k=>typeof art[k]==='string'&&art[k].length<=95000&&
    (/^#[a-f0-9]{6}@[a-f0-9]{6}$/.test(art[k])||/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(art[k]))))return null
  const drawing=Object.fromEntries(parts.map(k=>[k,art[k]]))
  if(hero&&Object.hasOwn(art,'hat')){
    if(typeof art.hat!=='boolean')return null
    if(art.hat)drawing.hat=true
  }
  const json=JSON.stringify(drawing)
  return json.length<=360000?json:null
}
function records(db,key){
  db.exec(`
    CREATE TABLE IF NOT EXISTS portraits(player TEXT PRIMARY KEY,avatar TEXT NOT NULL) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS profile_aliases(alias TEXT PRIMARY KEY,owner TEXT NOT NULL) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS outfits(owner TEXT,slot INTEGER,art TEXT NOT NULL,PRIMARY KEY(owner,slot)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS matches(
      owner TEXT,round TEXT,at INTEGER,map TEXT,role TEXT,result INTEGER,kills INTEGER,deaths INTEGER,hides INTEGER,
      PRIMARY KEY(owner,round)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS match_time ON matches(owner,at DESC);
    CREATE TABLE IF NOT EXISTS latency(
      day TEXT,map TEXT,route TEXT,samples INTEGER,total_ms INTEGER,peak_ms INTEGER,slow INTEGER,reconnects INTEGER,
      PRIMARY KEY(day,map,route)) WITHOUT ROWID;
  `)
  const named=require('./named-records.cjs').namedRecords(db,serializeArt)
  // Original devices keep their pre-existing owner key. New devices receive
  // independent credentials that point directly to that owner, never another alias.
  const profile=token=>typeof token==='string'&&/^[a-f0-9]{32}$/.test(token)?key('profile:'+token):null
  const lookup=db.prepare('SELECT owner FROM profile_aliases WHERE alias=?')
  const owner=id=>lookup.get(id)?.owner??id
  const link=db.prepare('INSERT INTO profile_aliases(alias,owner) VALUES(?,?)')
  const occupied=db.prepare('SELECT 1 FROM matches WHERE owner=? UNION ALL SELECT 1 FROM outfits WHERE owner=? LIMIT 1')
  const history=db.prepare('SELECT at,map,role,result,kills,deaths,hides FROM matches WHERE owner=? ORDER BY at DESC LIMIT 10')
  const totals=db.prepare(`SELECT count(*) games,total(result=1) wins,total(result=0) draws,
    total(kills) kills,total(deaths) deaths,total(hides) hides FROM matches WHERE owner=?`)
  const insert=db.prepare('INSERT OR IGNORE INTO matches VALUES(?,?,?,?,?,?,?,?,?)')
  const outfits=db.prepare('SELECT slot,art FROM outfits WHERE owner=? ORDER BY slot')
  const save=db.prepare('INSERT OR REPLACE INTO outfits VALUES(?,?,?)')
  const remove=db.prepare('DELETE FROM outfits WHERE owner=? AND slot=?')
  const log=db.prepare(`INSERT INTO latency VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(day,map,route) DO UPDATE SET
    samples=samples+excluded.samples,total_ms=total_ms+excluded.total_ms,peak_ms=max(peak_ms,excluded.peak_ms),
    slow=slow+excluded.slow,reconnects=reconnects+excluded.reconnects`)
  const readSlots=rows=>rows.map(({slot,art})=>({slot,art:JSON.parse(art)}))
  function changes(id,previous){
    const rows=outfits.all(id)
    const hash=crypto.createHash('sha256')
    for(const row of rows)hash.update(String(row.slot)).update(row.art)
    const stamp=key('outfits:'+id+':'+hash.digest('hex'))
    return previous===stamp?{stamp}:{stamp,slots:readSlots(rows)}
  }
  // Transfer codes live in this process only. Keep the public lobby and
  // database free of both raw codes and browser credentials.
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ23456789',grants=new Map(),failures=new Map()
  function issue(id,name){
    if(typeof name!=='string'||!name.trim()||name.length>12||!name.isWellFormed()||
      /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name))return null
    const now=Date.now()
    for(const [k,g] of grants)if(g.id===id||g.expires<=now)grants.delete(k)
    let code,digest
    do{
      code=''
      for(let i=0;i<12;i++)code+=alphabet[crypto.randomInt(alphabet.length)]
      digest=key('transfer:'+code)
    }while(grants.has(digest))
    if(grants.size>=256)grants.delete(grants.keys().next().value)
    grants.set(digest,{id,name:name.trim(),expires:now+600000})
    return {code}
  }
  function claim(token,raw,id,code,force){
    const now=Date.now()
    let failed=failures.get(id)
    if(failed&&failed.until<=now){failures.delete(id);failed=null}
    if(failed?.count>=8)return {error:'invalid'}
    const digest=typeof code==='string'&&/^[A-Z2-9]{12}$/.test(code)?key('transfer:'+code):null
    const g=grants.get(digest)
    if(!g||g.expires<=now){
      grants.delete(digest)
      if(!failed){
        if(failures.size>=256)failures.delete(failures.keys().next().value)
        failures.set(id,failed={count:0,until:now+60000})
      }
      failed.count++
      return {error:'invalid'}
    }
    // A forced switch opens an independent credential. The old profile
    // and every device that uses it keep their data and access.
    if(id!==g.id&&force!==true&&(raw!==id||occupied.get(id,id)))return {error:'occupied'}
    const snapshot=changes(g.id)
    if(id!==g.id){
      token=crypto.randomBytes(16).toString('hex')
      link.run(profile(token),g.id)
    }
    grants.delete(digest)
    failures.delete(id)
    return {token,name:g.name,...snapshot}
  }
  return {
    named,
    request(token,op,slot,art){
      const raw=profile(token)
      if(!raw)return op==='claim'?{error:'invalid'}:null
      const id=owner(raw)
      if(op==='settings'||op==='campaign'||op==='progress'||op==='heroArt'||op==='heroSave'||op==='petArt'||(op==='stats'&&slot!==undefined))
        return named.request(id,op,slot,art)
      if(op==='issue')return issue(id,slot)
      if(op==='claim')return claim(token,raw,id,slot,art)
      if(op==='changes')return changes(id,slot)
      if(op==='stats')return {totals:totals.get(id),history:history.all(id)}
      if(op==='list')return {slots:readSlots(outfits.all(id))}
      if(!Number.isInteger(slot)||slot<0||slot>2)return null
      if(op==='delete')remove.run(id,slot)
      else if(op==='save'){
        const json=serializeArt(art)
        if(!json)return null
        save.run(id,slot,json)
      }else return null
      return {ok:true}
    },
    // Only called from the authoritative simulation inside the round transaction.
    finish(round,detail){
      const at=Date.now(),day=taipeiDay(at)
      for(const p of detail.players){
        named.finish(p)
        const raw=profile(p.token)
        if(raw)insert.run(owner(raw),round,at,detail.map,p.role,p.result,p.kills,p.deaths,p.hides)
      }
      for(const [route,n] of Object.entries(detail.network)){
        if(n.samples||n.reconnects)log.run(day,detail.map,route,n.samples,n.ms,n.peak,n.slow,n.reconnects)
      }
    }
  }
}
const taipeiDay=ms=>new Date(ms+28800000).toISOString().slice(0,10)
// SQLite online backup includes committed WAL data. Only verified snapshots
// become visible. Never rotate anything except our own dated database files.
async function dailyBackup(file,now=Date.now()){
  const folder=path.join(path.dirname(file),'daily-backups')
  const name='players-'+taipeiDay(now)+'.sqlite',dest=path.join(folder,name)
  if(fs.existsSync(dest))return
  fs.mkdirSync(folder,{recursive:true})
  const temp=dest+'.partial'
  const source=new DatabaseSync(file,{readOnly:true})
  try{await backup(source,temp,{rate:32})}finally{source.close()}
  const copy=new DatabaseSync(temp)
  try{
    copy.exec('PRAGMA journal_mode=DELETE')
    if(copy.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw Error('backup check failed')
  }finally{copy.close()}
  fs.renameSync(temp,dest)
  const names=fs.readdirSync(folder).filter(s=>/^players-\d{4}-\d\d-\d\d\.sqlite$/.test(s)).sort()
  for(const old of names.slice(0,-7))fs.unlinkSync(path.join(folder,old))
  return name
}
// Operator diagnostics share the existing three-second status heartbeat.
// The room engine runs in Edge, so Node CPU alone misses the AI workload.
function hostMetrics(browser){
  const os=require('node:os'),{monitorEventLoopDelay}=require('node:perf_hooks')
  const resolution=10,loop=monitorEventLoopDelay({resolution})
  const round=v=>Math.round(v*10)/10,mib=bytes=>round(bytes/1048576)
  const snapshot=()=>({at:performance.now(),cpu:process.cpuUsage(),cores:os.cpus().map(({times:t})=>
    ({idle:t.idle,total:t.user+t.nice+t.sys+t.irq+t.idle}))})
  let previous=snapshot(),engine=null
  loop.enable()
  browser.once('disconnected',()=>loop.disable())
  const session=browser.newBrowserCDPSession().catch(()=>null)
  // Keep optional engine readings off the critical path if Edge is busy.
  let reading=false
  async function engineCPU(){
    if(reading)return null
    reading=true
    try{
      const cdp=await session
      if(!cdp)return null
      const {processInfo}=await cdp.send('SystemInfo.getProcessInfo')
      const at=performance.now(),before=engine
      engine={at,time:new Map(processInfo.map(p=>[p.id,p.cpuTime]))}
      if(!before||at<=before.at)return null
      let total=0,busiest=0
      for(const p of processInfo){
        const start=before.time.get(p.id)
        if(start==null||p.cpuTime<start)continue
        // Chromium's cumulative process cpuTime uses seconds, 100% = one core.
        const pct=100000*(p.cpuTime-start)/(at-before.at)
        total+=pct
        if(p.type==='renderer')busiest=Math.max(busiest,pct)
      }
      return {edgePct:round(total),busiestRendererPct:round(busiest)}
    }catch{return null}
    finally{reading=false}
  }
  return async function sample(){
    const now=snapshot(),old=previous,span=now.at-old.at
    previous=now
    let idle=0,total=0,peak=0
    for(const [i,c] of now.cores.entries()){
      const prev=old.cores[i]
      if(!prev)continue
      const dt=c.total-prev.total,rest=c.idle-prev.idle
      if(dt<=0||rest<0||rest>dt)continue
      idle+=rest;total+=dt;peak=Math.max(peak,1-rest/dt)
    }
    // The histogram measures intervals including the sampling period.
    const late=ns=>loop.count?round(Math.max(0,ns/1e6-resolution)):null
    const eventLoop={p95Ms:late(loop.percentile(95)),maxMs:late(loop.max)}
    loop.reset()
    const memory=process.memoryUsage()
    const cpu={threads:now.cores.length,systemPct:total?round(100*(1-idle/total)):null,
      busiestCorePct:total?round(100*peak):null,
      nodePct:span>0?round((now.cpu.user+now.cpu.system-old.cpu.user-old.cpu.system)/(10*span)):null}
    let timer
    const edge=await Promise.race([engineCPU(),new Promise(ok=>{timer=setTimeout(ok,250)})])
    clearTimeout(timer)
    return {windowMs:Math.round(span),cpu:{...cpu,edgePct:null,busiestRendererPct:null,...edge},eventLoop,
      memory:{nodeRssMiB:mib(memory.rss),nodeHeapMiB:mib(memory.heapUsed),freeMiB:mib(os.freemem()),totalMiB:mib(os.totalmem())}}
  }
}
module.exports={records,dailyBackup,hostMetrics}


// Read-only local operator summary. Do not expose private profiles in status.json.
if(require.main===module){
  const dir=path.join(process.env.LOCALAPPDATA,'DuomaomaoHost')
  let status
  try{status=JSON.parse(fs.readFileSync(path.join(dir,'status.json'),'utf8'))}catch{}
  if(status?.performance){
    const {cpu,memory,eventLoop}=status.performance
    console.log('主機快照',status.time,Date.now()-Date.parse(status.time)>12000?'（狀態未更新）':'')
    console.table([{整機CPU百分比:cpu.systemPct,最忙核心百分比:cpu.busiestCorePct,Node百分比:cpu.nodePct,Edge百分比:cpu.edgePct,
      最忙渲染程序百分比:cpu.busiestRendererPct,Node常駐MiB:memory.nodeRssMiB,系統可用MiB:memory.freeMiB,
      迴圈延遲P95ms:eventLoop.p95Ms,迴圈最大延遲ms:eventLoop.maxMs}])
    const rooms=status.rooms.filter(r=>r.cadence||r.snapshotAgeMs>3000).map(({mode,people,bots,snapshotAgeMs,cadence})=>{
      const c=cadence||{};
      return {模式:mode,真人:people,電腦:bots,資料距今ms:snapshotAgeMs,Hz:cadence?c.hz:"未更新",間隔P95ms:c.gapP95Ms,最長間隔ms:c.gapMaxMs,
      運算P95ms:c.workP95Ms,最長運算ms:c.workMaxMs,估計JS堆積MiB:c.heapMiB}
    })
    if(rooms.length)console.table(rooms)
  }
  const db=new DatabaseSync(path.join(dir,'players.sqlite'),{readOnly:true})
  const rows=db.prepare(`SELECT map AS 地圖,CASE route WHEN 'direct' THEN '直連' ELSE '中繼' END AS 路徑,
    sum(samples) AS 取樣數,round(1.0*sum(total_ms)/nullif(sum(samples),0)) AS 平均ms,
    max(peak_ms) AS 最高ms,sum(slow) AS 至少150ms,sum(reconnects) AS 恢復連線
    FROM latency WHERE day>=? GROUP BY map,route ORDER BY 平均ms DESC`).all(taipeiDay(Date.now()-6*86400000))
  db.close()
  if(rows.length)console.table(rows)
  else console.log('近七天尚無連線對局樣本。')
}
