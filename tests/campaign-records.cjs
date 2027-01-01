// Only the disposable SQLite database and paired folder below are used.
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {openVisits}=require('../server/run.cjs')
const {pair,recordMirror}=require('../server/named-records.cjs')
const root=fs.mkdtempSync(path.join(os.tmpdir(),'mission-records-'))
const file=path.join(root,'players.sqlite'),drive=path.join(root,'volume')
const phone='a'.repeat(32),tablet='b'.repeat(32),name='小白'
const campaign=(token,slot,art=null)=>db.profile(token,'campaign',slot,art)
const write=(expect,update)=>campaign(phone,name,{expect,update})
const win={won:true,stars:120,seconds:64.9,roam120Best:65.1,treasure:true,bossDefeated:true,homeRoutes:1}
const carry={lives:6,credit:19,score:4500,ammo:120,gift:'wings'}
const first={started:true,focus:1,crossing:true,carry,allies:['snow'],records:{1:win}}
let db
async function test(){
  db=openVisits(file)
  const legacy=db.profile(phone,'progress',name,{_epoch:'tree1',9:{won:true,stars:47}}).progress
  assert(legacy[9].won)
  assert.equal(campaign('bad',name),null)
  assert.equal(campaign(phone,' '),null)
  const initial={version:0,started:false,focus:1,carry:null,crossing:false,allies:[],records:{}}
  assert.deepEqual(campaign(phone,name),{name,campaign:initial,conflict:false})
  const revision=db.named.revision
  assert.equal(campaign(phone,'新玩家').campaign.version,0)
  assert.deepEqual(db.named.snapshot().players.map(p=>p.name),[name])
  assert.equal(db.named.snapshot().players[0].campaign,undefined)
  for(const change of [
    {started:false},{focus:0},{focus:21},{focus:1.1},{focus:9},{crossing:1},
    {allies:['snow','boss']},{allies:{}},{records:[]},{records:{21:win}},
    {records:JSON.parse('{"__proto__":{}}')},
    ...[{ammo:-1},{lives:1000},{lives:0},{credit:20},{score:NaN},{gift:'magic'}].map(v=>({carry:{...carry,...v}})),
    ...[{won:false},{stars:121},{seconds:Infinity},{homeRoutes:4},{bossDefeated:1},{stars:90}]
      .map(v=>({records:{1:{...win,...v}}}))
  ])assert.equal(write(0,{...first,...change}),null)
  assert.equal(write('0',first),null)
  assert.equal(db.named.revision,revision)
  const saved=write(0,{...first,ignored:'private',carry:{...carry,secret:'private'},
    records:{1:{...win,unknown:'private'}}})
  assert.deepEqual(saved,{name,campaign:{...first,version:1},conflict:false})
  assert.deepEqual(campaign(tablet,' 小白 '),saved)
  const start={started:true,focus:2,carry:null,crossing:false,allies:['bolt'],records:{}}
  assert.deepEqual(campaign(tablet,name,{expect:0,update:start}),{...saved,conflict:true})
  assert.equal(db.named.revision,revision+1)
  const lower={won:true,stars:40,seconds:62,treasure:false,bossDefeated:false,homeRoutes:2}
  const merged=campaign(tablet,name,{expect:1,update:{...start,records:{1:lower}}})
  assert.deepEqual(merged,{name,campaign:{...start,version:2,allies:['snow','bolt'],
    records:{1:{...win,seconds:62,homeRoutes:3}}},conflict:false})
  assert.equal(write(2,{...start,crossing:true}),null)
  assert.equal(campaign(phone,'新玩家').campaign.version,0)
  assert.equal(campaign(phone,'新玩家',{expect:0,update:start}).campaign.version,1)
  db.close();db=openVisits(file)
  assert.deepEqual(campaign(phone,name),merged)
  assert.deepEqual(db.profile(phone,'progress',name).progress,legacy)
  console.log('PASS nickname isolation, legacy isolation, validation, best scores, cross-device conflicts and restart')
  fs.mkdirSync(drive)
  await pair(root,drive)
  const mirror=recordMirror(root,drive)
  const read=()=>fs.readFileSync(path.join(drive,'遊戲紀錄.json'),'utf8')
  await mirror.flush(db.named)
  assert.equal(mirror.state,'ok')
  const players=JSON.parse(read()).players
  assert.deepEqual(players.find(p=>p.name===name).campaign,merged.campaign)
  assert.deepEqual(players.find(p=>p.name===name).progress,legacy)
  assert.equal(players.find(p=>p.name==='新玩家').campaign.focus,2)
  assert(![phone,tablet,'private'].some(key=>read().includes(key)))
  const records=Object.fromEntries(Array.from({length:20},(_,i)=>[i+1,
    {won:true,stars:120,seconds:47,roam120Best:47,treasure:true,bossDefeated:true}]))
  const full=write(2,{...start,records,allies:['boo','bolt','drake']})
  assert.equal(full.campaign.records[1].homeRoutes,3)
  assert.equal(full.campaign.records[1].roam120Best,47)
  assert.equal(full.campaign.allies.length,4)
  await mirror.flush(db.named)
  assert.deepEqual(JSON.parse(read()).players.find(p=>p.name===name).campaign,full.campaign)
  console.log('PASS paired test volume, complete 20-course snapshot and no private fields')
}
test().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>{
  db?.close()
  fs.rmSync(root,{recursive:true,force:true})
})
