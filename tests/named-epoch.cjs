// Only in-memory data. Exercise the same profile operation as an old phone.
const assert=require('node:assert/strict')
const {openVisits}=require('../server/run.cjs')
const db=openVisits(':memory:')
try{
  const name='星星',epoch='tree1'
  const phone='a'.repeat(32),tablet='b'.repeat(32)
  const sync=(art,token=phone,nick=name)=>db.profile(token,'progress',nick,art)
  const first={won:true,stars:3,treasure:true,seconds:45,bestFlag:0}
  const later={won:true,stars:20,treasure:false,seconds:70,roam20Best:70,bestFlag:0}
  const old={1:later,19:later,20:later}
  const empty={name,epoch,progress:{}}
  const invalid=[undefined,{},old,{...old,_epoch:'tree0'},{...old,_epoch:true},
    {...old,_epoch:['tree1']},{...old,_epoch:' tree1'},[null,later]]
  const revision=db.named.revision
  for(const request of invalid)assert.deepEqual(sync(request),empty)
  assert.equal(db.named.revision,revision)
  assert.deepEqual(db.named.snapshot().players,[])
  const active={name,epoch,progress:{1:first}}
  assert.deepEqual(sync({_epoch:epoch,1:first}),active)
  const changed=db.named.revision
  assert.ok(changed>revision)
  for(const request of invalid)assert.deepEqual(sync(request,tablet),active)
  assert.equal(db.named.revision,changed)
  assert.deepEqual(sync(old,tablet,'另一人'),{...empty,name:'另一人'})
  const expected={1:first,2:later}
  assert.deepEqual(sync({_epoch:epoch,2:later},tablet),{name,epoch,progress:expected})
  assert.deepEqual(sync(old),{name,epoch,progress:expected})
  assert.deepEqual(db.named.snapshot().players.map(p=>p.progress),[expected])
  console.log('PASS tree1 solo clears, old clients read only, nickname and metadata isolation')

  const saveHome=(nick,home,token=phone)=>sync({_epoch:epoch,1:home},token,nick).progress
  const office={...first,homeRoutes:1},forest={...later,homeRoutes:2}
  // Existing tree1 saves have both exits. A new client cannot narrow them.
  assert.deepEqual(saveHome(name,office),expected)
  assert.deepEqual(saveHome('左路',office),{1:office})
  assert.deepEqual(saveHome('右路',forest,tablet),{1:forest})
  assert.deepEqual(saveHome('左路',first,tablet),{1:office})
  assert.deepEqual(saveHome('右路',later),{1:forest})
  const both={1:{...later,treasure:true,seconds:first.seconds,homeRoutes:3}}
  assert.deepEqual(saveHome('左路',forest,tablet),both)
  assert.deepEqual(saveHome('右路',office),both)
  assert.deepEqual(saveHome('左路',office),both)
  assert.deepEqual(saveHome('左路',first,tablet),both)
  assert.deepEqual(sync({_epoch:epoch,2:office},tablet,'左路').progress,{...both,2:first})
  assert.deepEqual(saveHome('兩路',both[1]),both)
  const beforeBad=db.named.revision
  for(const homeRoutes of [null,false,true,0,-1,4,1.5,'2',[1],{}]){
    const invalid={...first,seconds:1,homeRoutes}
    assert.deepEqual(saveHome('未知',invalid),{})
    assert.deepEqual(saveHome('兩路',invalid),both)
  }
  assert.equal(db.named.revision,beforeBad)
  assert.deepEqual(db.named.snapshot().players.find(p=>p.name==='右路').progress,both)
  console.log('PASS home exits combine by nickname, preserve old unlocks, ignore stale clients and reject invalid masks')
}finally{db.close()}
