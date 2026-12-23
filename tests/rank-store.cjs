// node tests/rank-store.cjs. Disposable local database, no rooms or brokers.
const {openVisits}=require('../server/run.cjs')
const assert=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const file=path.join(os.tmpdir(),'ranks-'+require('node:crypto').randomUUID()+'.sqlite')
const kill=(name,kills)=>({name,kills,hides:0})
const hide=name=>({name,hides:1,kills:0})
let db
try{
  db=openVisits(file)
  const empty={kind:'hide',page:0,total:0,rows:[]}
  assert.deepEqual(db.scorePage('hide',99),empty)
  assert.equal(db.scorePage('other',0),null)
  for(const page of [-1,1.5,'1',Infinity])assert.equal(db.scorePage('kill',page),null)
  for(const rows of [null,[],Array(9).fill(hide('A')),[null],[hide(' ')],[hide('\ud800')],
    [hide('A'),hide('B\0C')],[{...hide('A'),hides:2}],[kill('A',0)],[kill('A',1.5)],
    [kill('A',-1)],[kill('A',10001)]]){
    assert.equal(db.recordScores('h1',rows),false)
  }
  assert.deepEqual(db.scorePage('hide'),empty)
  assert(db.recordScores('h1',[hide(' 小白  '),hide('小黑')]))
  assert(db.recordScores('h2',[hide('小白')]))
  assert(db.recordScores('k1',[kill('A',2),kill('B',5),kill('小白',1)]))
  assert(db.recordScores('k2',[kill('A',3)]))
  assert.equal(db.recordScores('k2',[kill('B',50)]),false)
  const leaders={kind:'kill',page:0,total:3,rows:[
    {rank:1,name:'A',count:5},{rank:1,name:'B',count:5},{rank:3,name:'小白',count:1}
  ]}
  assert.deepEqual(db.scorePage('kill'),leaders)
  const avatar='data:image/jpeg;base64,AAAA'
  db.record([{id:'one',name:'小白'}])
  db.portrait('one',avatar)
  for(const kind of ['hide','kill'])assert.equal(db.scorePage(kind).rows.find(r=>r.name==='小白').avatar,avatar)
  db.portrait('one',null)
  assert.deepEqual(db.scorePage('kill'),leaders)
  db.portrait('one',avatar)
  db.record([{id:'two',name:'小白'}])
  assert.deepEqual(db.scorePage('kill'),leaders)
  db.close()
  db=openVisits(file)
  assert.equal(db.recordScores('h2',[hide('小白')]),false)
  assert.deepEqual(db.scorePage('kill'),leaders)
  assert.deepEqual(db.scorePage('hide'),{kind:'hide',page:0,total:2,rows:[
    {rank:1,name:'小白',count:2},{rank:2,name:'小黑',count:1}
  ]})
  console.log('PASS independent totals, trimmed names, validation, ties, restart and duplicate rounds')

  // Fail the second write. Retrying the same round must credit both players exactly once.
  const other=new DatabaseSync(file)
  try{
    other.exec("CREATE TRIGGER fail BEFORE INSERT ON scores WHEN new.name='D' BEGIN SELECT RAISE(ABORT,'test rollback'); END")
    assert.throws(()=>db.recordScores('k3',[kill('C',3),kill('D',3)]),/test rollback/)
    assert.deepEqual(db.scorePage('kill'),leaders)
    other.exec('DROP TRIGGER fail')
  }finally{other.close()}
  assert(db.recordScores('k3',[kill('C',3),kill('D',3)]))
  assert(db.recordScores('k4',[...'EFGHIJKL'].map(name=>kill(name,3))))
  const first=db.scorePage('kill'),last=db.scorePage('kill',100)
  assert.equal(first.total,13)
  assert.equal(first.rows.length,10)
  assert.equal(last.page,1)
  assert.deepEqual(last.rows,[
    {rank:3,name:'K',count:3},{rank:3,name:'L',count:3},{rank:13,name:'小白',count:1}
  ])
  assert.deepEqual(first.rows.map(r=>r.name),[...'ABCDEFGHIJ'])
  console.log('PASS rollback, retry, 10-row pagination, ties across pages and page limits')
}finally{
  db?.close()
  for(const suffix of ['','-wal','-shm'])fs.rmSync(file+suffix,{force:true})
}
