// Run node tests/chat-store.cjs. Disposable database, no browser or relay.
const {openVisits}=require('../server/run.cjs')
const assert=require('node:assert/strict'),crypto=require('node:crypto')
const path=require('node:path'),os=require('node:os'),fs=require('node:fs')
const filename=path.join(os.tmpdir(),'lobby-'+crypto.randomUUID()+'.sqlite')
const ts=Date.now()-86400000
const msg=i=>({kind:'msg',id:'test-'+i,from:'user_a',name:'玩家🦊',text:'第 '+i+' 則留言',ts})
const empty={messages:[],more:false}
let db
try{
  db=openVisits(filename)
  assert.deepEqual(db.chatPage(),empty)
  for(const cursor of [-1,1.5,'10',null,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]){
    assert.equal(db.chatPage(cursor),null)
  }
  assert.equal(db.saveChat(null),null)
  for(const patch of [
    {kind:'presence'},{id:''},{id:'a'.repeat(111)},{id:42},{id:'a/b'},{from:'name 2'},{from:'a'.repeat(65)},
    {name:[]},{name:' '},{name:'a'.repeat(13)},{text:null},{text:'  '},{text:'a'.repeat(121)},
    {text:'\0hello'},{text:'\ud800'},{ts:0},{ts:-1},{ts:NaN},{ts:1.5},{ts:Number.MAX_SAFE_INTEGER}
  ])assert.equal(db.saveChat({...msg(0),...patch}),null)
  assert.deepEqual(db.chatPage(0),empty)

  db.record([{id:'user_a',name:'之前的名字'}],ts)
  const visits=db.page('user_a',0,ts)
  const photo='data:image/jpeg;base64,/9j/2Q=='
  const first={...msg(1),text:"' ; SELECT * FROM visits <a> 😄"}
  const saved=db.saveChat({...first,avatar:photo,seq:1234})
  assert(saved.inserted)
  assert(Number.isSafeInteger(saved.message.seq)&&saved.message.seq>0)
  assert.deepEqual(saved.message,{...first,seq:1,avatar:photo})
  const replay={...first,from:'user_b',name:'改名',text:'覆蓋',ts:ts+1}
  assert.deepEqual(db.saveChat(replay),{inserted:false,message:saved.message})
  assert.deepEqual(db.chatPage(),{messages:[saved.message],more:false})
  db.portrait(first.from,photo)
  assert.equal(db.chatPage().messages[0].avatar,photo)
  db.portrait(first.from,null)
  assert(!('avatar' in db.chatPage().messages[0]))
  db.portrait(first.from,photo)
  db.close()
  db=openVisits(filename)
  assert.deepEqual(db.saveChat(replay),{inserted:false,message:saved.message})
  assert.deepEqual(db.chatPage(),{messages:[saved.message],more:false})
  assert.deepEqual(db.page('user_a',0,ts),visits)
  assert.equal(db.portrait('user_a','https://invalid.invalid/'),false)
  assert.equal(db.portrait('user_a','data:image/jpeg;base64,'+'A'.repeat(1800)),false)
  assert.equal(db.chatPage().messages[0].avatar,photo)
  db.portrait('user_a',null)
  db.close()
  db=openVisits(filename)
  assert(!('avatar' in db.chatPage().messages[0]))
  assert(!('avatar' in db.saveChat({...first,avatar:photo}).message),'retry must not restore removed photo')
  console.log('PASS exact text, deduplication, author thumbnail across restart, removal and unchanged visits')

  const expected=[{...first,seq:1}]
  for(let i=2;i<=46;i++){
    const input=msg(i)
    const {inserted,message}=db.saveChat(input)
    assert(inserted&&message.seq>expected.at(-1).seq)
    assert.deepEqual(message,{...input,seq:message.seq})
    expected.push(message)
    if(i===20)assert.deepEqual(db.chatPage(),{messages:expected,more:false})
  }
  const latest=db.chatPage(0)
  assert.deepEqual(latest,{messages:expected.slice(26),more:true})
  const newer=db.saveChat({...msg(47),ts:ts-1}).message
  assert.deepEqual(db.chatPage().messages.at(-1),newer)
  const middle=db.chatPage(latest.messages[0].seq)
  assert.deepEqual(middle,{messages:expected.slice(6,26),more:true})
  db.close()
  db=openVisits(filename)
  const oldest=db.chatPage(middle.messages[0].seq)
  assert.deepEqual(oldest,{messages:expected.slice(0,6),more:false})
  assert.deepEqual(db.chatPage(oldest.messages[0].seq),empty)
  assert.deepEqual([...oldest.messages,...middle.messages,...latest.messages],expected)
  db.portrait('user_b',photo)
  assert.equal(db.saveChat({...msg(48),from:'user_b'}).message.avatar,photo)
  const replacement='data:image/jpeg;base64,AAAA'
  db.portrait('user_a',replacement)
  db.close()
  db=openVisits(filename)
  assert.equal(db.chatPage().messages.at(-1).avatar,photo)
  assert.equal(db.chatPage().messages.at(-2).avatar,replacement)
  assert.equal(db.chatPage(4).messages[0].avatar,replacement)
  console.log('PASS paging, same-name isolation, automatic backfill and replacement across restart')
}finally{
  db?.close()
  for(const suffix of ['','-wal','-shm'])fs.rmSync(filename+suffix,{force:true})
}
