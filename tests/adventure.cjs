const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const db=new Map()
const window={campaignDB:async(k,v)=>v?db.set(k,v):db.get(k)}
const Arena={random:()=>require('node:crypto').randomBytes(16).toString('hex')}
vm.runInNewContext(fs.readFileSync(require.resolve('../server/adventure.js'),'utf8'),{window,Arena,console})
const {handle}=window.colorDesk
const client=()=>({messages:[],relay(data){this.messages.push(JSON.parse(data))}})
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
})()
