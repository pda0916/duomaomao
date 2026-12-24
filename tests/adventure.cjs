const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const db=new Map()
const window={campaignDB:async(k,v)=>v?db.set(k,v):db.get(k)}
const Arena={random:()=>require('node:crypto').randomBytes(16).toString('hex')}
vm.runInNewContext(fs.readFileSync(require.resolve('../server/adventure.js'),'utf8'),{window,Arena,console})
const {handle}=window.colorDesk
const client=()=>({messages:[],relay(data){this.messages.push(JSON.parse(data))}})
async function nameTests(art){
 const {openVisits}=require('../server/run.cjs'),{DatabaseSync}=require('node:sqlite')
 const file=require('node:path').join(require('node:os').tmpdir(),Arena.random()+'.sqlite')
 const src=new DatabaseSync(file)
 src.exec('CREATE TABLE campaigns(id TEXT PRIMARY KEY, data TEXT NOT NULL)')
 const put=v=>src.prepare('INSERT INTO campaigns VALUES(?,?)').run(Arena.random(),JSON.stringify(v))
 const blue={...art,head:'#0055ff@0099ff'}
 put({type:'color1',name:' 小白 ',clears:[2,0,0],art})
 put({type:'color1',name:'小白',clears:[1,1,0],art:{...blue,extra:'private'}})
 put({name:'舊遊戲',xp:200,art:'legacy'})
 src.close()
 let store
 const req=async(name,data)=>{
   const c=client()
   await handle(c,{op:'chapter',name,data,seq:'test'})
   return c.messages.pop()
 }
 try{
   store=openVisits(file)
   window.chapterDB=(name,value)=>store.chapter(name,value)
   assert.equal((await req('舊遊戲')).data,null)
   const migrated=(await req('小白')).data
   assert.deepEqual(migrated.clears,[2,1,0])
   assert.deepEqual(migrated.art,blue)
   assert.equal((await req(' ')).error,'invalid')
   assert.equal((await req('小白',{clears:[9,0,-1],art,artVersion:1})).error,'invalid')
   assert.equal((await req('小白',{clears:[9,0,1],art:{},artVersion:1})).error,'invalid')
   await req('小白',{artVersion:migrated.artVersion,clears:[2,1,0],art})
   // A stale second phone can advance the game without reverting the new painting.
   const saved=await req(' 小白 ',{artVersion:migrated.artVersion,clears:[0,1,1],art:blue})
   assert.deepEqual(saved.art,art)
   assert.deepEqual(saved.clears,[2,1,1])
   assert.equal((await req('小黑')).data,null)
   await req('小黑',{artVersion:0,clears:[0,0,0],art:blue})
   store.close();store=openVisits(file)
   const restored=(await req('小白')).data
   assert.deepEqual(restored.clears,[2,1,1])
   assert.deepEqual(restored.art,art)
   assert.deepEqual(Object.keys(restored).sort(),['art','artVersion','clears','name'])
   assert.deepEqual((await req('小黑')).data.art,blue)
   console.log('OK: nickname migration, duplicate handling, separation, stale updates, persistence')
 }finally{store?.close();fs.rmSync(file,{force:true})}
}
;(async()=>{
 const a=client(),b=client(),id=Arena.random(),art=Object.fromEntries(['head','torso','armL','armR','legL','legR'].map(k=>[k,'#ffffff@7f7f7f']))
 await handle(a,{op:'profile',id,seq:'a',data:{name:'角色',art,clears:[1,1,1]}})
 assert.deepEqual(a.messages.pop().clears,[1,1,1])
 await handle(b,{op:'profile',id,seq:'b'})
 assert.equal(b.messages.pop().data.art.head,art.head)
 await handle(client(),{op:'profile',id,seq:'c',data:{name:'人',art,clears:[0,2,0]}})
 assert.deepEqual(db.get(id).clears,[1,2,1])
 await handle(client(),{op:'profile',id,seq:'d',data:{name:'人',art,clears:[0,-1,0]}})
 assert.deepEqual(db.get(id).clears,[1,2,1])
 console.log('OK: solo save, restore, replay, merge and validation')
 await nameTests(art)
})()
