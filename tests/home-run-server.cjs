// node tests/home-run-server.cjs
// Use the real packet dispatcher, room registry and signed directory with
// in-memory links and stub room frames. No external services or private data.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const read=file=>fs.readFileSync(require.resolve('../server/'+file),'utf8')

async function test(){
  let next=0
  const published=[],profiles=[],timers=[],joins=[]
  const window={
    Arena:{keys:async()=>({pub:'test'}),random:()=>(++next).toString(16).padStart(15,'0')+'0'.repeat(17),
      enc:new TextEncoder(),dec:new TextDecoder(),root:'test/',base:()=>'test-signature',
      publish(ws,topic,bytes){
        assert.equal(topic,'test/rooms')
        const packet=JSON.parse(new TextDecoder().decode(bytes))
        assert.equal(packet.sig,'test-signature')
        published.push(JSON.parse(packet.content))
        return true
      }},
    privateProfile:async(token,op,slot,art)=>{
      profiles.push({token,op,slot,art})
      return {result:{op}}
    },
    siegeDesk:{leave(){}}
  }
  const context=vm.createContext({
    window,console,performance,
    crypto:{subtle:{importKey:async()=>({}),sign:async()=>new ArrayBuffer(0)}},
    setTimeout(fn){return timers.push(fn)},setInterval(){}
  })
  const controller=read('controller.js')
    .replace('  brokers.forEach((_,i)=>mqtt(i));','  window.harness={links,handle,routes,rooms,announce,prepare:r=>spare=r};')
  vm.runInContext(controller,context)
  await window.startDesk(null,[],2,null)
  const {links,handle,routes,rooms,announce,prepare}=window.harness
  routes.push({_mpReady:true,readyState:1,bufferedAmount:0})
  function connect(name){
    const c={
      id:'test'+(++next),challenge:'ticket'+next,since:Date.now(),count:0,bytes:0,last:Date.now(),
      log:[],close(){this.closed=true},direct:()=>false,negotiate:async()=>{},
      send(data){this.log.push(JSON.parse(data))},relay(data){this.send(data)},
      request(fields){handle(this,JSON.stringify({name,...fields}))}
    }
    links.set(c.id,c)
    return c
  }
  const flush=()=>new Promise(resolve=>setImmediate(resolve))
  const old=connect('舊版')
  const pass='a'.repeat(32)
  for(const op of ['create','join','ready','start','art','leave']){
    old.request({run:old.challenge,op,rules:16,assist:true,level:1})
  }
  old.request({run:old.challenge,op:'create',join:old.challenge,pass,game:'hide'})
  old.request({runOnly:true,join:old.challenge,pass,game:'battle'})
  old.request({run:old.challenge,profileRequest:old.challenge,op:'stats'})
  const reserved=connect('舊連線')
  reserved.runOnly=true
  reserved.request({join:reserved.challenge,pass})
  for(const art of [undefined,{_epoch:'tree1',1:{won:true,stars:120}}]){
    const legacy=connect('舊存檔')
    legacy.request({profileRequest:legacy.challenge,token:pass,op:'progress',slot:'小白',art})
    assert(!legacy.profileUsed)
  }
  await flush()
  assert.equal(rooms.size,0)
  assert.equal(window.pcStatus().online,0)
  assert.equal(profiles.length,0)
  assert.equal(old.log.length,0)
  assert(!old.registering&&!reserved.registering)
  await announce()
  assert.deepEqual(published.at(-1).rooms,[])
  for(const field of ['runs','runRules'])assert(!(field in published.at(-1)))

  for(const op of ['heroArt','heroSave','stats']){
    const c=connect('小白')
    c.request({profileRequest:c.challenge,token:pass,op,slot:'小白',art:{index:4}})
    await flush()
    assert.deepEqual(c.log,[{profileResult:{op}}])
  }
  assert.deepEqual(profiles.map(p=>p.op),['heroArt','heroSave','stats'])

  for(const game of ['hide','battle']){
    const code=game==='hide'?'1234':'5678'
    const frame={code,ready:Promise.resolve(true),pulse:Date.now(),people:new Map(),tokens:new Map(),serial:Promise.resolve(),
      api:{status:()=>({code,phase:'lobby'}),listing:()=>({code,phase:'lobby',members:[]}),
        check:async()=>false,join(...args){joins.push(args)},remove(id){assert(!frame.people.has(id))}}}
    prepare(frame)
    const host=connect('房主'),guest=connect('房客')
    host.request({join:host.challenge,pass,game})
    await flush()
    assert.equal(host.room,frame)
    assert.equal(joins.at(-1)[7].battle,game==='battle')
    old.request({run:old.challenge,op:'join',code,join:old.challenge,pass})
    await flush()
    assert.equal(frame.people.size,1)
    guest.request({join:guest.challenge,code,pass:'b'.repeat(32)})
    await flush()
    assert.equal(frame.people.size,2)
    assert.equal(joins.at(-1)[7],null)
    handle(guest,'leave')
    assert(guest.closed)
    assert.equal(frame.people.size,1)
  }
  await announce()
  assert.deepEqual(published.at(-1).rooms.map(r=>r.code),['1234','5678'])
  assert.equal(window.pcStatus().online,2)
  assert.equal(window.pcStatus().rooms.length,2)
  console.log('PASS retired co-op and progress packets ignored, shared profiles and hide/battle rooms active')
}
test().catch(e=>{console.error(e);process.exitCode=1})
