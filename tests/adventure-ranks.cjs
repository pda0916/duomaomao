// node tests/adventure-ranks.cjs — local disposable DB, no broker or player files.
const assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {openVisits}=require('../server/run.cjs')
const file=path.join(os.tmpdir(),'adventure-ranks-'+require('node:crypto').randomUUID()+'.sqlite')
const token='a'.repeat(32),second='b'.repeat(32),kind='adventure'
const board=(page=0,name)=>db.scorePage(kind,page,name)
const save=(name,data,device=token)=>db.profile(device,'progress',name,{_epoch:'tree1',...data})
const clear=stars=>({won:true,stars})
let db
try{
  // Seed an earlier, already populated save file. Never expose best times,
  // drawing slots, device IDs or individual stages on the public board.
  const old=new DatabaseSync(file)
  try{
    old.exec('CREATE TABLE named_progress(name TEXT PRIMARY KEY,data TEXT NOT NULL) WITHOUT ROWID')
    const insert=old.prepare('INSERT INTO named_progress VALUES(?,?)')
    insert.run('新手',JSON.stringify({1:{bossDefeated:true},2:{won:1},3:{won:'true'},21:clear(120)}))
    insert.run('損壞','not json')
  }finally{old.close()}
  db=openVisits(file)
  assert.deepEqual(board(8,'新手'),{kind,page:0,total:0,rows:[],me:null})
  for(const p of [-1,2.5,NaN,'1',{}])assert.equal(board(p),null)
  const initial=db.named.adventureRevision
  save('新手',{1:{bossDefeated:true}})
  save('舊版',{_epoch:'old',1:clear(80)})
  save('未完成',{1:{won:false,stars:120},2:clear(121)})
  assert.equal(db.named.adventureRevision,initial)
  assert.equal(board().total,0)
  save('  小白 ',{1:{...clear(11),seconds:9.2,treasure:true,homeRoutes:1},2:clear(0),3:{bossDefeated:true}})
  save('e\u0301',{1:clear(120)})
  const white={rank:1,name:'小白',count:2,stars:11}
  const lone={rank:2,name:'é',count:1,stars:120}
  assert.deepEqual(board(4,'e\u0301'),{kind,page:0,total:2,rows:[white,lone],me:lone})
  assert.equal(board(0).me,null)
  assert.equal(db.named.adventureRevision,initial+2)
  save('小白',{1:{...clear(3),seconds:4.1,bossDefeated:true,homeRoutes:2}},second)
  assert.equal(db.named.adventureRevision,initial+2)
  assert.deepEqual(board(0,'小白').me,white)
  save('小白',{1:clear(29)},second)
  assert.equal(db.named.adventureRevision,initial+3)
  assert.deepEqual(board(0,'小白').me,{...white,stars:29})
  assert.deepEqual(db.scorePage('hide'),{kind:'hide',page:0,total:0,rows:[]})
  assert(db.recordScores('test',[{name:'新手',kills:10,hides:0}]))
  assert.equal(board(0,'新手').me,null)
  console.log('PASS clears, best stars, boss-only exclusion, old data, NFC, cross-device merging and independent totals')

  for(const name of 'ABCDEFGHIJK')save(name,{1:clear(30),2:clear(0)})
  const first=board(0,'é'),last=board(99,'A')
  assert.equal(first.total,13)
  assert.deepEqual(first.rows,[...'ABCDEFGHIJ'].map(name=>({rank:1,name,count:2,stars:30})))
  assert.equal(last.page,1)
  assert.deepEqual(last.rows,[{rank:1,name:'K',count:2,stars:30},{...white,rank:12,stars:29},{...lone,rank:13}])
  assert.deepEqual(first.me,last.rows[2])
  assert.deepEqual(last.me,first.rows[0])
  assert.equal(board(0,'unknown').me,null)
  db.close();db=null
  db=openVisits(file)
  assert.deepEqual(board(0,'é'),first)
  assert.deepEqual(board(1,'A'),last)
  const avatar='data:image/jpeg;base64,AAAB'
  db.record([{id:'device-a',name:'A'}])
  db.portrait('device-a',avatar)
  assert.deepEqual(board(0,'A').rows[0],{...first.rows[0],avatar})
  assert.deepEqual(board(0,'A').me,first.rows[0])
  db.portrait('device-a',null)
  assert.deepEqual(board(0,'é'),first)
  db.portrait('device-a',avatar)
  db.record([{id:'device-b',name:'A'}])
  assert.deepEqual(board(0,'é'),first)
  save('冠軍',Object.fromEntries(Array.from({length:20},(_,i)=>[i+1,clear(120)])))
  assert.deepEqual(board(0).rows[0],{rank:1,name:'冠軍',count:20,stars:2400})
  assert.equal(board(0,'é').me.rank,14)
  console.log('PASS existing saves, ties across pages, off-page rank, full clears, portrait privacy and restart')
}finally{
  db?.close()
  for(const suffix of ['','-wal','-shm'])fs.rmSync(file+suffix,{force:true})
}
