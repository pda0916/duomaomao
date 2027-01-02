// Disposable SQLite and simulated removable volume. Never use production files.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const {openVisits}=require('../server/run.cjs')
const {pair,recordMirror}=require('../server/named-records.cjs')
const root=fs.mkdtempSync(path.join(os.tmpdir(),'nickname-records-'))
const file=path.join(root,'db.sqlite'),drive=path.join(root,'volume'),away=path.join(root,'unplugged')
const original='a'.repeat(32),guest='b'.repeat(32),other='c'.repeat(32)
const name='小白',next='小藍',battle={role:'battle',kills:4,deaths:1,hides:0,result:1}
const art=Object.fromEntries(['head','torso','armL','armR','legL','legR'].map(k=>[k,'#abcdef@345678']))
const round=(player,mode=battle)=>({players:[{...mode,...player}],map:'private-history',network:{}})
let db
function testTrails(sync,expected,stamps){
  const at=Date.now()-10000
  const entry={seed:0,bits:'8'+'0'.repeat(29),at,pos:[-200,-10,200,7],keys:1,boss:false,done:false,elapsed:4.5}
  const send=(rows={},token=guest,nick=name)=>sync(token,nick,{_trails:rows}).trails
  const snapshot=db.named.snapshot(),{revision,adventureRevision}=db.named
  for(const value of [null,true,123,[],new Date()])assert.deepEqual(sync(guest,name,{_trails:value}),expected)
  assert.deepEqual(sync(guest,name,{_epoch:'old',_trails:{1:entry}}),expected)
  assert.deepEqual(db.profile(original,'progress',name,{_trails:{1:entry}}),expected)
  assert.deepEqual(send({0:entry,21:entry,'01':entry,token:entry}),{})
  for(const bad of [
    {seed:-1},{seed:2**32},{seed:3.5},{bits:'0'.repeat(29)},{bits:'A'.repeat(30)},{bits:'g'.repeat(30)},
    {at:0},{at:1.5},{at:Date.now()+600000},{keys:8},{keys:-1},{keys:1.5},{boss:1},{done:'false'},
    {elapsed:-1},{elapsed:86401},{elapsed:NaN},{elapsed:'1'},{elapsed:undefined},
    ...[[0,0,0],[0,0,0,0,0],[201,0,0,0],[0,-11,0,0],[0,101,0,0],[0,0,-201,0],
      [0,0,0,-8],[0,'0',0,0],[0,0,NaN,0],{}].map(pos=>({pos}))
  ])assert.deepEqual(send({1:{...entry,...bad}}),{})

  // No additional personal fields survive. A different device under the same
  // nickname sees the trail, even when the course has never been cleared.
  assert.deepEqual(send({2:{...entry,token:original,won:true,stars:120}},original),{2:entry})
  assert.deepEqual(send(),{2:entry})
  assert.deepEqual(send({},guest,next),{})
  const more={...entry,at:at+1,bits:'8'+'0'.repeat(28)+'1',keys:3,elapsed:9.1}
  assert.deepEqual(send({2:more}),{2:more})
  assert.deepEqual(send({2:entry},other),{2:more})
  const fork={...entry,at:at+2,bits:'0'.repeat(29)+'6',pos:[2,100,3,-7],keys:7,boss:true,done:true}
  const union={...fork,bits:'8'+'0'.repeat(28)+'7',elapsed:null}
  assert.deepEqual(send({2:fork},original),{2:union})
  assert.deepEqual(send({2:fork}),{2:union})
  // The reverse arrival order must also preserve the newer position and keys.
  assert.deepEqual(send({3:fork}),{2:union,3:fork})
  assert.deepEqual(send({3:more}),{2:union,3:union})
  assert.deepEqual(send({2:{...union,seed:2,at}})[2],union)
  assert.deepEqual(send({2:{...entry,seed:3,at:at+3}})[2],union)
  const otherMap={...union,seed:0xffffffff,at:at+4,keys:0,pos:null,boss:false,done:false,elapsed:0}
  assert.deepEqual(send({2:otherMap})[2],otherMap)
  const full={...entry,bits:'f'.repeat(30),elapsed:86400}
  assert.deepEqual(send({2:full})[2],full)
  assert.deepEqual(send({2:{...full,elapsed:1}})[2],{...full,elapsed:null})

  const opened={...full,boss:true,keys:7,gate:[1.25,.65,-3.1],at:at+1}
  assert.deepEqual(send({4:opened},original)[4],opened)
  assert.deepEqual(send()[4].gate,opened.gate)
  for(const invalid of [{boss:false},{keys:3},{gate:[0,NaN,0]},{gate:[0,0,240]},{gate:[0,0]}]){
    const value={...opened,...invalid,at:at+2}
    assert.equal(send({4:value})[4].gate,undefined)
  }
  // A full sync fits within one 44,000-byte relay chunk, including 20 clears.
  const rows=Object.fromEntries(Array.from({length:20},(_,i)=>[i+1,{...full,at:at+5}]))
  const bare=sync(guest,name,{_heroArt:true,_trails:rows})
  assert.deepEqual(bare,{...expected,heroStamps:{...stamps},trails:rows})
  const clears=Object.fromEntries(Object.keys(rows).map(n=>[n,expected.progress[1]]))
  const request={profileRequest:'x'.repeat(64),token:guest,op:'progress',slot:name,art:{...clears,_epoch:'tree1',_trails:rows,_heroArt:true}}
  const response={profileResult:{...bare,progress:clears}}
  const size=value=>Buffer.byteLength(JSON.stringify(value))
  assert(size(request)<44000&&size(response)<44000)
  const observer=new DatabaseSync(file,{readOnly:true})
  try{
    const version=()=>observer.prepare('PRAGMA data_version').get().data_version
    const before=version()
    assert.deepEqual(send(rows),rows)
    assert.deepEqual(send(),rows)
    assert.deepEqual(sync(other,name),expected)
    assert.equal(version(),before)
  }finally{observer.close()}
  assert.equal(db.named.revision,revision)
  assert.equal(db.named.adventureRevision,adventureRevision)
  assert.deepEqual(db.named.snapshot(),snapshot)
  console.log('PASS isolated trails, validation, concurrent and stale saves, no-op writes, 20-stage bytes',size(request),size(response))
  return rows
}
async function test(){
  // Reproduce a pre-upgrade database where detailed matches have no names.
  db=openVisits(file)
  assert(db.profile(original,'save',0,art).ok)
  assert(db.recordScores('old',[{name,hides:0,kills:4}],round({token:original})))
  db.close();db=null
  const prev=new DatabaseSync(file)
  prev.exec('DROP TABLE legacy_totals; DROP TABLE named_totals; DROP TABLE named_progress; DROP TABLE named_trails')
  prev.close()
  db=openVisits(file)
  const settings=(token,nick,patch,base)=>db.profile(token,'settings',nick,patch&&{patch,base})
  const edit={hero:3,petLook:0,petOff:false,moveStyle:'turn',music:0,autoFire:false}
  const fresh=Object.fromEntries(Object.keys(edit).map(k=>[k,0]))
  const saved=settings(original,name,edit,fresh)
  assert.deepEqual(saved.values,edit)
  db.close()
  db=openVisits(file)
  assert.deepEqual(settings(guest,name),saved)
  assert.deepEqual(settings(guest,'另一位').values,{})
  const upgrade=settings(guest,name,{hero:1,petLook:null},saved.versions)
  assert.equal(upgrade.values.hero,1)
  const delayed=settings(original,name,{hero:0,petOff:true},saved.versions)
  assert.deepEqual(delayed.conflicts,['hero'])
  assert.deepEqual(delayed.values,{...edit,hero:1,petOff:true,petLook:null})
  for(const patch of [{hero:4},{petLook:7},{music:101},{joy:0},{moveStyle:'bad'},{token:original},{map:'../private'},{key:110,style:'z'}]){
    assert.equal(settings(original,name,patch,Object.fromEntries(Object.keys(patch).map(k=>[k,0]))),null)
  }
  assert.deepEqual(settings(original,name).values,delayed.values)
  assert(!JSON.stringify(db.named.snapshot()).includes('moveStyle'))
  console.log('PASS nickname settings survive restart, stale edits, invalid data and name isolation')
  const stats=(token,nick,adopt)=>db.profile(token,'stats',nick,adopt)
  const epoch='tree1'
  const sync=(token,nick,value)=>db.profile(token,'progress',nick,value&&{_epoch:epoch,...value})
  assert.equal(stats(guest,name,true).totals.games,0)
  assert.equal(stats(guest,name).totals.kills,4)
  assert.equal(stats(original,name).totals.games,0)
  const imported=stats(original,' 小白 ',true)
  assert.deepEqual(imported.totals,{games:1,wins:1,draws:0,kills:4,deaths:1,hides:0})
  assert.deepEqual(imported.history,[])
  assert.deepEqual(stats(other,name),imported)
  assert.equal(stats(original,next,true).totals.games,0)
  assert.equal(db.profile(original,'stats').history[0].map,'private-history')
  assert.deepEqual(db.profile(guest,'list').slots,[])
  assert.deepEqual(db.profile(original,'list').slots,[{slot:0,art}])
  assert(db.recordScores('battle',[{name,hides:0,kills:4}],round({token:guest,name})))
  assert(!db.recordScores('battle',[],round({token:guest,name})))
  const hide={role:'hide',kills:0,deaths:0,hides:1,result:1}
  assert(db.recordScores('hide',[{name,hides:1,kills:0}],round({name,token:other},hide)))
  assert(db.recordScores('seek',[],round({name,token:guest},{...hide,role:'seek',hides:0,result:-1})))
  assert(db.recordScores('anon',[],round({name:next},{...battle,result:0})))
  const result=stats(original,name)
  assert.deepEqual(result.totals,{games:4,wins:3,draws:0,kills:8,deaths:2,hides:1})
  assert.equal(result.modes.hide.games,2)
  assert.equal(result.modes.battle.games,2)
  assert.equal(stats(guest,next).totals.draws,1)
  assert.equal(db.profile(original,'stats').totals.games,1)
  assert.equal(db.profile(guest,'stats').totals.games,2)
  console.log('PASS legacy import once with original credential, public totals, duplicate rounds, profile and nickname isolation')

  for(const invalid of ['','   ','a'.repeat(13),'a\n','a\ud800',null,[]])assert.equal(sync(guest,invalid),null)
  const first={won:true,stars:6,treasure:true,seconds:32.2,bestFlag:1000}
  const later={won:true,stars:10,treasure:false,seconds:45.9,bestFlag:5000}
  const data=sync(original,name,{1:{...first,slot:1,token:original,art,officeEntry:{lives:200}},
    10:later,11:{won:false},18:{won:true,stars:121},20:first,21:first})
  assert.deepEqual(data,{name,epoch,progress:{1:first,10:later,20:first}})
  assert.deepEqual(sync(guest,next),{name:next,epoch,progress:{}})
  sync(guest,name,{1:later,11:first})
  sync(other,name,{1:first,10:{...first,seconds:12.1},11:{won:false},20:{won:true,bestFlag:5001}})
  const expected={name,epoch,progress:{1:{...later,treasure:true,seconds:32.2},10:{...later,treasure:true,seconds:12.1},11:first,20:first}}
  assert.deepEqual(sync(guest,name),expected)
  const full={...later,stars:20,seconds:92,roam20Best:92}
  sync(guest,name,{1:full})
  sync(guest,name,{1:first,20:{...full,roam20Best:-1}})
  Object.assign(expected.progress[1],{stars:20,roam20Best:92})
  expected.progress[20]={...first,stars:20,bestFlag:5000}
  assert.deepEqual(sync(guest,name),expected)
  sync(guest,name,{1:{...later,stars:120,roam120Best:142.5}})
  Object.assign(expected.progress[1],{stars:120,roam120Best:142.5})
  assert.deepEqual(sync(original,name,{1:full}),expected)
  assert.equal(sync(original,'e\u0301',{2:first}).name,'é')
  assert.deepEqual(sync(guest,'é').progress,{2:first})
  const drawings=[0,1,2,3].map(index=>({...art,head:'#abcdef@23456'+index}))
  drawings[1].hat=true
  const readArt=(token,index,nick=name)=>db.profile(token,'heroArt',nick,{index})
  const saveArt=(index,art)=>db.profile(original,'heroSave',name,{index,art})
  const stamps=drawings.map((art,index)=>saveArt(index,{...art,token:original}).stamp)
  assert.equal(new Set(stamps).size,4)
  assert.equal(saveArt(1,drawings[1]).stamp,stamps[1])
  assert.equal(saveArt(0,{...drawings[0],hat:false}).stamp,stamps[0])
  assert.notEqual(saveArt(1,{...drawings[1],hat:false}).stamp,stamps[1])
  assert.equal(Object.hasOwn(readArt(guest,1).art,'hat'),false)
  assert.equal(saveArt(1,drawings[1]).stamp,stamps[1])
  for(const hat of ['true',1,null,{}])assert.equal(saveArt(1,{...art,hat}),null)
  assert(db.profile(original,'save',0,{...art,hat:true}).ok)
  assert.deepEqual(db.profile(original,'list').slots,[{slot:0,art}])
  assert.deepEqual(sync(guest,name,{_heroArt:true}),{...expected,heroStamps:{...stamps}})
  for(const i of [4,5]){
    assert.equal(readArt(guest,i),null)
    drawings[i]={...art,torso:'#abcdef@65432'+i}
    stamps[i]=saveArt(i,drawings[i]).stamp
    assert.equal(saveArt(i,{...drawings[i],hat:false}).stamp,stamps[i])
    for(const hat of [true,'yes',1,null])assert.equal(saveArt(i,{...art,hat}),null)
    assert.equal(readArt(guest,i,next),null)
    assert.deepEqual(readArt(guest,i).art,drawings[i])
  }
  assert.equal(new Set(stamps).size,6)
  assert.deepEqual(sync(guest,name,{_heroArt:true}),{...expected,heroStamps:{...stamps}})
  for(const i of [6,-1,'0','4',1.5,undefined]){
    assert.equal(saveArt(i,art),null)
    assert.equal(readArt(guest,i),null)
  }
  for(const bad of [{},{...art,armL:'data:image/png;base64,x'},null,{...art,legL:'a'.repeat(95001)}])
    assert.equal(saveArt(0,bad),null)
  assert.equal(readArt(guest,0,next),null)
  assert.equal(readArt('',0),null)
  const trails=testTrails(sync,expected,stamps)
  const pet={model:2,slot:7,design:{colors:Array(6).fill('#45ffa0'),lines:[
    {back:false,brush:['#abcdef',2,128,130]},{back:true,erase:[12,90,40]},
    {back:true,stamp:9,x:180,y:0,angle:-10,size:62}]}}
  const query=(known={},save)=>db.profile(guest,'petArt',name,{known,save})
  assert.deepEqual(query(),{name,stamps:{},item:null})
  assert.equal(db.profile('','petArt',name,{known:{}}),null)
  for(const bad of [{...pet,model:7},{...pet,slot:1},{...pet,slot:-1},{...pet,design:{}},
    ...[{brush:['#abcdef',2,128,256]},{erase:[7,2]},{stamp:10,x:1,y:1,size:55,angle:0}].map(line=>
      ({...pet,design:{...pet.design,lines:[{...line,back:true}]}}))])
    assert.equal(query({},bad),null)
  const petInitial=query({},pet)
  assert.deepEqual(query().item,pet)
  assert.deepEqual(query(petInitial.stamps).item,null)
  assert.equal(query({},pet).conflict,true)
  const override={...pet,slot:2}
  const both=query(petInitial.stamps,override)
  assert.deepEqual(query(petInitial.stamps).item,override)
  assert.deepEqual(Object.keys(query(both.stamps,pet).stamps),['7'])
  assert.deepEqual(db.profile(other,'petArt',next,{known:{}}).stamps,{})
  db.close();db=null
  db=openVisits(file)
  assert.deepEqual(db.profile(other,'petArt',name,{known:{}}).item,pet)
  console.log('PASS nickname pet stamps, storage, validation, replace-all and stale saves')
  assert.deepEqual(sync(other,name,{_trails:{}}),{...expected,trails})
  assert.deepEqual(drawings.map((_,i)=>readArt(guest,i).art),drawings)
  assert.deepEqual(db.profile(original,'list').slots,[{slot:0,art}])
  assert.deepEqual(db.profile(guest,'list').slots,[])
  console.log('PASS four adventure heroes and two battle looks survive restart, private outfits remain distinct, opt-in stamps and malformed art')
  assert.deepEqual(sync(guest,name),expected)
  assert.deepEqual(stats(original,name,true),result)
  assert.equal(stats(original,'新名字',true).totals.games,0)
  console.log('PASS cross-device stage 1/10/11/20, best marks, stale updates, malformed data, restart and NFC')

  fs.mkdirSync(drive)
  const mirror=recordMirror(root,drive)
  await mirror.flush(db.named,0)
  assert.equal(mirror.state,'pending')
  assert.deepEqual(fs.readdirSync(drive),[])
  await pair(root,drive)
  await pair(root,drive)
  await mirror.flush(db.named,30000)
  assert.equal(mirror.state,'ok')
  const read=()=>fs.readFileSync(path.join(drive,'遊戲紀錄.json'),'utf8')
  assert(![original,guest,other,'private-history','#abcdef','slot','token','history','officeEntry','role','owner'].some(v=>read().includes(v)))
  assert.deepEqual(JSON.parse(read()).players.find(v=>v.name===name).progress,expected.progress)
  fs.renameSync(drive,away)
  sync(guest,next,{20:later})
  await mirror.flush(db.named,60000)
  assert.equal(mirror.state,'pending')
  assert.deepEqual(sync(original,next).progress,{20:later})
  fs.mkdirSync(drive)
  fs.writeFileSync(path.join(drive,'.duomaomao-volume'),'wrong')
  await assert.rejects(()=>pair(root,drive))
  await mirror.flush(db.named,90000)
  assert.deepEqual(fs.readdirSync(drive),['.duomaomao-volume'])
  fs.renameSync(drive,path.join(root,'other-volume'))
  fs.renameSync(away,drive)
  await mirror.flush(db.named,120000)
  assert.equal(mirror.state,'ok')
  assert.deepEqual(JSON.parse(read()).players.find(v=>v.name===next).progress,{20:later})
  console.log('PASS paired-volume JSON, no private fields, unplugged writes, wrong volume rejected and catch-up on reconnect')
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
  db?.close()
  fs.rmSync(root,{recursive:true,force:true})
})
