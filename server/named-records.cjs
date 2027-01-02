// Shared by nickname: game totals, stage clears and boss defeats. Private device
// records, credentials, portraits and paint slots never enter the public rows.
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto')
const driveFolder='P:\\遊戲紀錄'
const recordFile='遊戲紀錄.json',markerFile='.duomaomao-volume',pairFile='record-volume.json'
const progressEpoch='tree1'

function nickname(value){
  if(typeof value!=='string'||!value.isWellFormed()||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value))return ''
  const name=value.trim().normalize('NFC')
  return name.length<=12?name:''
}
const counters=['games','wins','draws','kills','deaths','hides']
const empty=()=>({games:0,wins:0,draws:0,kills:0,deaths:0,hides:0})
const bounded=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max
const plain=value=>value!==null&&typeof value==='object'&&
  (Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null)

// The mission campaign never imports a retired tree save. The current landing
// point is replaceable, while earned allies and personal bests are cumulative.
const campaignAllies=['snow','boo','bolt','drake']
const emptyCampaign=()=>({version:0,started:false,focus:1,carry:null,crossing:false,allies:[],records:{}})
const validTime=t=>Number.isFinite(t)&&t>0&&t<=86400
function mergeCampaign(previous,update){
  if(!plain(update)||update.started!==true||!bounded(update.focus,20)||!update.focus||
     typeof update.crossing!=='boolean'||!plain(update.records)||!Array.isArray(update.allies)||
     update.allies.length>4||update.allies.some(k=>!campaignAllies.includes(k)))return null
  const {focus,crossing}=update
  const allies=[...new Set([...previous.allies,...update.allies])]
  let carry=null
  if(update.carry!==null){
    if(!plain(update.carry))return null
    const {lives,credit,score,ammo,gift}=update.carry
    if(!bounded(lives,999)||!lives||!bounded(credit,19)||!bounded(score,99999999)||!bounded(ammo,99999)||
       (gift!==undefined&&!['magnet','speed','wings','shield'].includes(gift)))return null
    carry={lives,credit,score,ammo}
    if(gift)carry.gift=gift
  }
  const records={...previous.records}
  for(const [id,row] of Object.entries(update.records)){
    if(!/^(?:[1-9]|1[0-9]|20)$/.test(id)||!plain(row)||row.won!==true||!bounded(row.stars,120)||
       !validTime(row.seconds)||typeof row.treasure!=='boolean'||typeof row.bossDefeated!=='boolean')return null
    const old=records[id]||{}
    const next={won:true,stars:Math.max(row.stars,old.stars??0),seconds:Math.min(row.seconds,old.seconds??Infinity),
      treasure:old.treasure===true||row.treasure,bossDefeated:old.bossDefeated===true||row.bossDefeated}
    if(row.homeRoutes!==undefined&&(id!=='1'||!bounded(row.homeRoutes,3)||!row.homeRoutes))return null
    if(old.homeRoutes||row.homeRoutes)next.homeRoutes=(old.homeRoutes??0)|(row.homeRoutes??0)
    if(row.roam120Best!==undefined&&(row.stars!==120||!validTime(row.roam120Best)))return null
    if(row.roam120Best||old.roam120Best)next.roam120Best=Math.min(row.roam120Best??Infinity,old.roam120Best??Infinity)
    records[id]=next
  }
  if(crossing&&!records[focus]?.won)return null
  return {version:previous.version+1,started:true,focus,carry,crossing,allies,records}
}

// Whitelist the small resume payload separately from cleared-course scores.
function trail(value,now){
  if(!plain(value))return null
  const {seed,bits,at,pos,keys,boss,done,elapsed}=value
  if(!bounded(seed,0xffffffff)||typeof bits!=='string'||!/^[0-9a-f]{30}$/.test(bits)||
     !bounded(at,now+300000)||!at||!bounded(keys,7)||typeof boss!=='boolean'||typeof done!=='boolean'||
     elapsed!==null&&(!Number.isFinite(elapsed)||elapsed<0||elapsed>86400))return null
  if(pos!==null){
    if(!Array.isArray(pos)||pos.length!==4)return null
    const [x,y,z,yaw]=pos
    if(![x,y,z,yaw].every(Number.isFinite)||Math.abs(x)>200||y< -10||y>100||Math.abs(z)>200||Math.abs(yaw)>7)return null
  }
  const gate=value.gate;
  const validGate=boss&&keys===7&&Array.isArray(gate)&&gate.length===3&&gate.every(Number.isFinite)&&
    Math.abs(gate[0])<=200&&gate[1]>=-10&&gate[1]<=100&&Math.abs(gate[2])<=200;
  return {seed,bits,at,pos,keys,boss,done,elapsed,...(validGate?{gate}:{})}
}
function starCount(bits){
  let count=0
  for(let n=BigInt('0x'+bits);n;n&=n-1n)count++
  return count
}
function mergeTrail(old,next){
  if(!old)return next
  const latest=next.at>old.at?next:old
  if(old.seed!==next.seed){
    // Two layouts do not share star IDs.
    const diff=starCount(next.bits)-starCount(old.bits)
    return diff>0?next:diff<0?old:latest
  }
  const bits=(BigInt('0x'+old.bits)|BigInt('0x'+next.bits)).toString(16).padStart(30,'0')
  // When two devices contribute different stars neither clock covers the union.
  if(bits!==latest.bits||old.at===next.at&&old.elapsed!==next.elapsed)return {...latest,bits,elapsed:null}
  return latest
}

// Validate the same six fills and front/back tools as the flying pet editor.
// A slot is bounded independently so a full set never needs one large packet.
function petDrawing(item){
  const color=v=>typeof v==='string'&&/^#[a-f\d]{6}$/i.test(v)
  const point=n=>bounded(n,255)
  const {model,design}=item
  if(!bounded(model,6)||!plain(design)||!Array.isArray(design.colors)||design.colors.length!==6||
     !design.colors.every(color)||!Array.isArray(design.lines)||design.lines.length>120)return null
  const lines=[]
  for(const a of design.lines){
    if(!plain(a)||typeof a.back!=='boolean')return null
    const {back,brush,erase,stamp,x,y,size,angle}=a
    if(brush!==undefined||erase!==undefined){
      const draw=brush!==undefined,b=draw?brush:erase,k=draw?1:0
      if(!Array.isArray(b)||b.length<3+k||b.length>2049+k||(b.length-k)%2!==1||
         (draw&&!color(b[0]))||b[k]<2||b[k]>42||!b.slice(k).every(point))return null
      lines.push(draw?{back,brush}:{back,erase})
    }else{
      if(!bounded(stamp,9)||!point(x)||!point(y)||!Number.isFinite(size)||size<16||size>184||
         !Number.isFinite(angle)||Math.abs(angle)>360)return null
      lines.push({back,stamp,x,y,size,angle})
    }
  }
  const json=JSON.stringify({model,design:{colors:design.colors,lines}})
  return json.length<=80100?json:null
}

function namedRecords(db,serializeArt){
  // Keep the old matches schema readable by previous servers. Historical
  // matches have no nickname. Freeze only their counters once, then let the
  // original authenticated browser attach its pending totals once.
  const legacy=!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='legacy_totals'").get()
  db.exec('BEGIN IMMEDIATE')
  try{
    db.exec('CREATE TABLE IF NOT EXISTS named_progress(name TEXT PRIMARY KEY, data TEXT NOT NULL) WITHOUT ROWID')
    db.exec('CREATE TABLE IF NOT EXISTS named_settings(name TEXT PRIMARY KEY, data TEXT NOT NULL) WITHOUT ROWID')
    db.exec('CREATE TABLE IF NOT EXISTS named_campaign(name TEXT PRIMARY KEY, data TEXT NOT NULL) WITHOUT ROWID')
    db.exec('CREATE TABLE IF NOT EXISTS named_trails(name TEXT PRIMARY KEY, data TEXT NOT NULL) WITHOUT ROWID')
    // Shared adventure and battle drawings are neither private hide-and-seek outfits
    // nor exported scores. Keep them out of the progress JSON and mirror.
    db.exec('CREATE TABLE IF NOT EXISTS named_hero_art(name TEXT,hero INTEGER,stamp TEXT NOT NULL,art TEXT NOT NULL,'+
      'PRIMARY KEY(name,hero)) WITHOUT ROWID')
    db.exec('CREATE TABLE IF NOT EXISTS named_pet_art(name TEXT,slot INTEGER,stamp TEXT NOT NULL,art TEXT NOT NULL,'+
      'PRIMARY KEY(name,slot)) WITHOUT ROWID')
    for(const table of ['legacy_totals','named_totals']){
      db.exec('CREATE TABLE IF NOT EXISTS '+table+' (id TEXT,mode TEXT,'+
        counters.map(k=>k+' INTEGER NOT NULL').join(',')+',PRIMARY KEY(id,mode)) WITHOUT ROWID')
    }
    if(legacy)db.exec("INSERT INTO legacy_totals SELECT owner,CASE WHEN role='battle' THEN 'battle' ELSE 'hide' END,"+
      'count(*),sum(result=1),sum(result=0),sum(kills),sum(deaths),sum(hides) FROM matches GROUP BY 1,2')
    db.exec('COMMIT')
  }catch(error){db.exec('ROLLBACK');throw error}
  const get=db.prepare('SELECT data FROM named_progress WHERE name=?')
  // Each field carries its own revision. Old installations may fill gaps,
  // but a stale cache cannot roll back another device's choices.
  const getSettings=db.prepare('SELECT data FROM named_settings WHERE name=?')
  const putSettings=db.prepare('INSERT OR REPLACE INTO named_settings VALUES(?,?)')
  const options={
    hero:v=>bounded(v,3), petLook:v=>v===null||bounded(v,6), petOff:v=>typeof v==='boolean',
    style:v=>['U','X'].includes(v), moveStyle:v=>['classic','strafe','turn'].includes(v),
    joy:v=>bounded(v,135)&&v>=70, key:v=>bounded(v,125)&&v>=80,
    sensitivity:v=>bounded(v,180)&&v>=40, listen:v=>['phone','phones'].includes(v),
    map:v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,48}$/.test(v)
  }
  options.battleMap=options.map
  for(const k of ['assist','autoFire','runVoice'])options[k]=v=>typeof v==='boolean'
  for(const k of ['music','motionVolume','battleVolume','ambientVolume'])options[k]=v=>bounded(v,100)
  for(const k of ['detail','arenaDetail'])options[k]=v=>['low','medium','high'].includes(v)
  function settings(name,edit){
    const row=getSettings.get(name)
    const data=row?JSON.parse(row.data):{values:{},versions:{}}
    const conflicts=[]
    if(edit!==undefined){
      if(!plain(edit)||!plain(edit.patch)||!plain(edit.base))return null
      let changed=false
      for(const [k,v] of Object.entries(edit.patch)){
        if(!Object.hasOwn(options,k)||!options[k](v)||!bounded(edit.base[k],Number.MAX_SAFE_INTEGER))return null
        const ver=data.versions[k]||0
        if(data.values[k]===v)continue
        if(edit.base[k]!==ver){conflicts.push(k);continue}
        data.values[k]=v
        data.versions[k]=ver+1
        changed=true
      }
      if(changed)putSettings.run(name,JSON.stringify(data))
    }
    return {name,...data,conflicts,heroStamps:Object.fromEntries(stamps.all(name).map(r=>[r.hero,r.stamp]))}
  }
  const getCampaign=db.prepare('SELECT data FROM named_campaign WHERE name=?')
  const insertCampaign=db.prepare('INSERT OR IGNORE INTO named_campaign VALUES(?,?)')
  const replaceCampaign=db.prepare('UPDATE named_campaign SET data=? WHERE name=? AND data=?')
  const put=db.prepare('INSERT OR REPLACE INTO named_progress VALUES(?,?)')
  const getTrails=db.prepare('SELECT data FROM named_trails WHERE name=?')
  const putTrails=db.prepare('INSERT OR REPLACE INTO named_trails VALUES(?,?)')
  const stamps=db.prepare('SELECT hero,stamp FROM named_hero_art WHERE name=?')
  const drawing=db.prepare('SELECT stamp,art FROM named_hero_art WHERE name=? AND hero=?')
  const saveDrawing=db.prepare('INSERT OR REPLACE INTO named_hero_art VALUES(?,?,?,?)')
  const petStamps=db.prepare('SELECT slot,stamp FROM named_pet_art WHERE name=? ORDER BY slot DESC')
  const getPet=db.prepare('SELECT art FROM named_pet_art WHERE name=? AND slot=?')
  const putPet=db.prepare('INSERT OR REPLACE INTO named_pet_art VALUES(?,?,?,?)')
  const clearPets=db.prepare('DELETE FROM named_pet_art WHERE name=?')
  function petRequest(name,art){
    if(!plain(art)||!plain(art.known))return null
    const rows=petStamps.all(name)
    const stamps=Object.fromEntries(rows.map(r=>[r.slot,r.stamp]))
    const changed=rows.find(r=>art.known[r.slot]!==r.stamp)
    if(art.save===undefined){
      const item=changed?{slot:changed.slot,...JSON.parse(getPet.get(name,changed.slot).art)}:null
      return {name,stamps,item}
    }
    if(!plain(art.save))return null
    const {slot,model}=art.save
    if(!bounded(slot,7)||(slot!==7&&slot!==model))return null
    // Do not overwrite changes made since the client's last read.
    if(changed||Object.keys(art.known).length!==rows.length)return {name,conflict:true}
    const json=petDrawing(art.save)
    if(!json)return null
    const stamp=crypto.createHash('sha256').update(json).digest('base64url')
    db.exec('BEGIN IMMEDIATE')
    try{
      if(slot===7)clearPets.run(name)
      putPet.run(name,slot,stamp,json)
      db.exec('COMMIT')
    }catch(e){db.exec('ROLLBACK');throw e}
    return {name,stamps:slot===7?{7:stamp}:{...stamps,[slot]:stamp}}
  }
  const pending=db.prepare('SELECT * FROM legacy_totals WHERE id=?')
  const consume=db.prepare('DELETE FROM legacy_totals WHERE id=?')
  const read=db.prepare('SELECT mode,'+counters.join(',')+' FROM named_totals WHERE id=?')
  const add=db.prepare('INSERT INTO named_totals VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id,mode) DO UPDATE SET '+
    counters.map(k=>k+'='+k+'+excluded.'+k).join(','))
  const board=db.prepare('SELECT kind,points FROM scores WHERE name=?')
  const names=db.prepare('SELECT name FROM named_progress UNION SELECT name FROM named_campaign UNION SELECT id FROM named_totals UNION SELECT name FROM scores ORDER BY 1')
  let revision=0
  function campaign(name,request){
    const before=getCampaign.get(name)?.data
    const current=before===undefined?emptyCampaign():JSON.parse(before)
    if(request==null)return {name,campaign:current,conflict:false}
    if(!plain(request)||!bounded(request.expect,Number.MAX_SAFE_INTEGER))return null
    if(request.expect!==current.version)return {name,campaign:current,conflict:true}
    const next=mergeCampaign(current,request.update)
    if(!next)return null
    // Compare the original row in SQLite too, in case a second connection
    // committed a newer checkpoint while we were validating the request.
    const json=JSON.stringify(next)
    const saved=before===undefined?insertCampaign.run(name,json):replaceCampaign.run(json,name,before)
    if(!saved.changes)return campaignConflict(name)
    revision++
    return {name,campaign:next,conflict:false}
  }
  function campaignConflict(name){
    return {name,campaign:JSON.parse(getCampaign.get(name).data),conflict:true}
  }
  // Build the public totals once from existing saves. Only changed saves
  // need recounting, and paging never reads drawings or full progress.
  const adventure=new Map()
  let ordered=null,adventureRevision=0
  function updateAdventure(name,data){
    let count=0,stars=0
    for(let n=1;n<=20;n++){
      const stage=data?.[n]
      if(stage?.won!==true)continue
      count++
      if(bounded(stage.stars,120))stars+=stage.stars
    }
    const old=adventure.get(name)
    if(!count||old?.count===count&&old.stars===stars)return
    adventure.set(name,{name,count,stars})
    ordered=null
    adventureRevision++
  }
  for(const {name,data} of db.prepare('SELECT name,data FROM named_progress WHERE json_valid(data)').iterate()){
    if(name&&nickname(name)===name)updateAdventure(name,JSON.parse(data))
  }
  function adventurePage(page,viewer){
    if(!ordered){
      ordered=[...adventure.values()].sort((a,b)=>b.count-a.count||b.stars-a.stars||
        (a.name<b.name?-1:a.name>b.name?1:0))
      for(let i=0;i<ordered.length;i++){
        const row=ordered[i],prev=ordered[i-1]
        row.rank=prev&&prev.count===row.count&&prev.stars===row.stars?prev.rank:i+1
      }
    }
    const total=ordered.length,own=adventure.get(nickname(viewer))
    page=Math.min(page,Math.max(0,Math.ceil(total/10)-1))
    return {kind:'adventure',page,total,rows:ordered.slice(page*10,page*10+10),me:own?{...own}:null}
  }
  function attach(owner,name){
    const rows=pending.all(owner)
    if(!rows.length)return
    db.exec('BEGIN IMMEDIATE')
    try{
      for(const row of rows)add.run(name,row.mode,...counters.map(k=>row[k]))
      consume.run(owner)
      db.exec('COMMIT')
      revision++
    }catch(error){db.exec('ROLLBACK');throw error}
  }
  function stats(name){
    const modes={hide:empty(),battle:empty()},totals=empty()
    for(const {mode,...row} of read.all(name))modes[mode]=row
    // The public leaderboards can include scores from before per-game
    // records existed. Never count the same kill or hide twice.
    for(const {kind,points} of board.all(name)){
      if(kind==='kill')modes.battle.kills=Math.max(modes.battle.kills,points)
      if(kind==='hide')modes.hide.hides=Math.max(modes.hide.hides,points)
    }
    for(const k of counters)totals[k]=modes.hide[k]+modes.battle[k]
    return {totals,modes}
  }
  // One bounded row per nickname, loaded only by clients requesting resume data.
  // Never invalidate the public leaderboard or disk mirror for checkpoint writes.
  function trails(name,update){
    const before=getTrails.get(name)?.data||'{}',data=JSON.parse(before),now=Date.now()
    for(let n=1;n<=20;n++){
      const next=trail(update[n],now)
      if(next)data[n]=mergeTrail(data[n],next)
    }
    const after=JSON.stringify(data)
    if(after!==before)putTrails.run(name,after)
    return data
  }
  function progress(name,update){
    const before=get.get(name)?.data||'{}',data=JSON.parse(before)
    // Old phones upload linear-course saves before fetching current results.
    // They can still read, but may not resurrect clears from that campaign.
    if(!update||Array.isArray(update)||typeof update!=='object'||update._epoch!==progressEpoch)return data
    for(let n=1;n<=20;n++){
      const value=update[n]
      if(!value||typeof value!=='object'||Array.isArray(value))continue
      const old=data[n]||{}
      // A defeat can precede a clear or arrive from a phone missing the clear.
      // Never infer a win, scores or route unlocks from this event.
      if(value.bossDefeated===true&&Object.keys(value).length===1){
        data[n]={...old,bossDefeated:true}
        continue
      }
      if(value.won!==true||!bounded(value.stars??0,120)||!bounded(value.bestFlag??0,5000))continue
      if(Object.hasOwn(value,'bossDefeated')&&typeof value.bossDefeated!=='boolean')continue
      const result={won:true,stars:Math.max(value.stars??0,old.stars??0),
        treasure:old.treasure===true||value.treasure===true,bestFlag:Math.max(value.bestFlag??0,old.bestFlag??0)}
      if(n===1){
        // Older tree1 clears already opened both paths. Keep those rows
        // unmarked, but never let an old client's echo remove a newer mask.
        const routes=value.homeRoutes
        if(Object.hasOwn(value,'homeRoutes')&&(!bounded(routes,3)||routes===0))continue
        if(old.homeRoutes!==undefined)result.homeRoutes=old.homeRoutes|(routes??0)
        else if(!old.won&&routes!==undefined)result.homeRoutes=routes
      }
      const time=value.seconds
      if(typeof time==='number'&&Number.isFinite(time)&&time>0&&time<=86400)
        result.seconds=Math.min(time,old.seconds??Infinity)
      else if(old.seconds!==undefined)result.seconds=old.seconds
      // An offline player can bring both records at once. Stars are a
      // lifetime maximum, but times are comparable only within a layout.
      for(const [count,field] of [[20,'roam20Best'],[120,'roam120Best']]){
        const fullTime=value[field]
        if(value.stars>=count&&Number.isFinite(fullTime)&&fullTime>0&&fullTime<=86400)
          result[field]=Math.min(fullTime,old[field]??Infinity)
        else if(old[field]!==undefined)result[field]=old[field]
      }
      // Legacy clears say nothing about the boss. Keep the field last so
      // alternating a clear and a defeat-only sync never rewrites identical data.
      if(old.bossDefeated!==undefined||value.bossDefeated!==undefined)
        result.bossDefeated=old.bossDefeated===true||value.bossDefeated===true
      data[n]=result
    }
    const after=JSON.stringify(data)
    if(after!==before){
      put.run(name,after)
      updateAdventure(name,data)
      revision++
    }
    return data
  }
  return {
    adventurePage,
    get adventureRevision(){return adventureRevision},
    request(owner,op,slot,art){
      const name=nickname(slot)
      if(!name)return null
      if(op==='campaign')return campaign(name,art)
      if(op==='settings')return settings(name,art)
      if(op==='petArt')return petRequest(name,art)
      if(op==='progress'){
        const result={name,epoch:progressEpoch,progress:progress(name,art)}
        if(plain(art)&&art._epoch===progressEpoch&&plain(art._trails))result.trails=trails(name,art._trails)
        if(art?._heroArt===true)result.heroStamps=Object.fromEntries(stamps.all(name).map(r=>[r.hero,r.stamp]))
        return result
      }
      if(op==='heroSave'||op==='heroArt'){
        const index=art?.index
        // The adventure hero indices remain unchanged. The two battle looks
        // occupy their own slots and do not have adventure headgear.
        if(!bounded(index,5))return null
        if(op==='heroSave'){
          if(index>=4&&art.art?.hat===true)return null
          const json=serializeArt(art.art,{hero:true})
          if(!json)return null
          const stamp=crypto.createHash('sha256').update(json).digest('base64url')
          saveDrawing.run(name,index,stamp,json)
          return {name,index,stamp}
        }
        const row=drawing.get(name,index)
        if(!row)return null
        return {name,index,stamp:row.stamp,art:JSON.parse(row.art)}
      }
      if(art===true)attach(owner,name)
      return {name,...stats(name),history:[]}
    },
    finish(p){
      const name=nickname(p.name)
      if(name)add.run(name,p.role==='battle'?'battle':'hide',1,Number(p.result===1),Number(p.result===0),p.kills,p.deaths,p.hides)
    },
    changed(){revision++},
    get revision(){return revision},
    snapshot(){
      return {format:'duomaomao.records.v1',players:names.all().map(({name})=>{
        const player={name,...stats(name),progress:progress(name)}
        const row=getCampaign.get(name)
        if(row)player.campaign=JSON.parse(row.data)
        return player
      })}
    }
  }
}

// Pair a particular removable volume once, only at the local operator's
// request. A new P: drive is never initialized by the background sync.
async function volume(folder){
  const st=await fs.lstat(folder)
  if(!st.isDirectory()||st.isSymbolicLink())throw Error('Invalid record directory')
  return st.dev
}
async function pair(host,folder=driveFolder){
  const dev=await volume(folder)
  const marker=path.join(folder,markerFile),settings=path.join(host,pairFile)
  const saved=await fs.readFile(settings,'utf8').catch(err=>{if(err.code!=='ENOENT')throw err})
  if(saved!==undefined){
    const existing=JSON.parse(saved)
    if(existing.dev!==dev||existing.id!==await fs.readFile(marker,'utf8'))throw Error('Different record volume')
    return
  }
  // Refuse to replace an existing destination (including a different game).
  const files=await fs.readdir(folder)
  if(files.some(f=>[recordFile,markerFile].includes(f.toLowerCase())))throw Error('Destination already in use')
  const id=crypto.randomUUID()
  await fs.writeFile(marker,id,{flag:'wx'})
  await fs.writeFile(settings,JSON.stringify({dev,id}),{flag:'wx'})
}

// Poll from the existing watchdog. Disk work is asynchronous, coalesced,
// and independent of the game transaction. SQLite remains authoritative.
function recordMirror(host,folder=driveFolder){
  let busy=false,synced=-1,retryAt=0,state='pending'
  async function flush(records,now=Date.now()){
    if(busy||synced===records.revision||now<retryAt)return
    const revision=records.revision
    busy=true
    let temporary
    try{
      const {dev,id}=JSON.parse(await fs.readFile(path.join(host,pairFile),'utf8'))
      async function confirm(){
        if(!id||dev!==await volume(folder)||id!==await fs.readFile(path.join(folder,markerFile),'utf8'))
          throw Error('Wrong record volume')
      }
      await confirm()
      const content=JSON.stringify(records.snapshot(),null,2)+'\n'
      const file=path.join(folder,recordFile)
      temporary=path.join(folder,'.game-'+crypto.randomUUID()+'.tmp')
      await fs.writeFile(temporary,content,{flag:'wx',flush:true})
      await confirm()
      await fs.rename(temporary,file)
      synced=revision
      state='ok'
    }catch{
      state='pending'
      retryAt=now+30000
      if(temporary)await fs.unlink(temporary).catch(()=>{})
    }finally{busy=false}
  }
  return {flush,get state(){return state}}
}
module.exports={namedRecords,pair,recordMirror}
if(require.main===module&&process.argv[2]==='--pair'){
  pair(path.join(process.env.LOCALAPPDATA,'DuomaomaoHost'))
    .then(()=>console.log('Record volume paired.'))
    .catch(e=>{console.error(e.message);process.exitCode=1})
}
