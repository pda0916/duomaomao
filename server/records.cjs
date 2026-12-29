// Only the encrypted link carries the private capability. Public nickname
// totals have a separate namespace from the private per-device records.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const {DatabaseSync,backup}=require('node:sqlite')
const parts=['head','torso','armL','armR','legL','legR']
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
  const named=require('./named-records.cjs').namedRecords(db)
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
      if(op==='progress'||(op==='stats'&&slot!==undefined))return named.request(id,op,slot,art)
      if(op==='issue')return issue(id,slot)
      if(op==='claim')return claim(token,raw,id,slot,art)
      if(op==='changes')return changes(id,slot)
      if(op==='stats')return {totals:totals.get(id),history:history.all(id)}
      if(op==='list')return {slots:readSlots(outfits.all(id))}
      if(!Number.isInteger(slot)||slot<0||slot>2)return null
      if(op==='delete')remove.run(id,slot)
      else if(op==='save'){
        if(!art||!parts.every(k=>typeof art[k]==='string'&&art[k].length<=95000&&
          (/^#[a-f0-9]{6}@[a-f0-9]{6}$/.test(art[k])||/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(art[k]))))return null
        const json=JSON.stringify(Object.fromEntries(parts.map(k=>[k,art[k]])))
        if(json.length>360000)return null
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
module.exports={records,dailyBackup}


// Read-only local operator summary. Do not expose private profiles in status.json.
if(require.main===module){
  const db=new DatabaseSync(path.join(process.env.LOCALAPPDATA,'DuomaomaoHost','players.sqlite'),{readOnly:true})
  const rows=db.prepare(`SELECT map AS 地圖,CASE route WHEN 'direct' THEN '直連' ELSE '中繼' END AS 路徑,
    sum(samples) AS 取樣數,round(1.0*sum(total_ms)/nullif(sum(samples),0)) AS 平均ms,
    max(peak_ms) AS 最高ms,sum(slow) AS 至少150ms,sum(reconnects) AS 恢復連線
    FROM latency WHERE day>=? GROUP BY map,route ORDER BY 平均ms DESC`).all(taipeiDay(Date.now()-6*86400000))
  db.close()
  if(rows.length)console.table(rows)
  else console.log('近七天尚無連線對局樣本。')
}
