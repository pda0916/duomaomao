// Offline, no servers or timers. Run node tests/guest-link.cjs on Node 24.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const window={}
let now=1234567
vm.runInNewContext(fs.readFileSync(__dirname+'/../arena.js','utf8'),{
  window,TextEncoder,TextDecoder,crypto,Date:{now:()=>now}
})
const {Link}=window.Arena
async function test(){
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  const sent=[],relay=[],received=[]
  const a=new Link(false,'player',key,(bytes,motion)=>relay.push({bytes,motion}),()=>{})
  const b=new Link(true,'player',key,()=>{},data=>received.push(data))
  const channel=label=>({label,readyState:'open',bufferedAmount:0,send:x=>sent.push(x),close(){}})
  const pc=a.pc={connectionState:'connected',close(){}}
  a.bind(channel('game'))
  a.bind(channel('moves'))
  a.send('move',true)
  assert.deepEqual(sent,['move'])
  assert.equal(relay.length,0)
  pc.connectionState='disconnected'
  a.send('lost',true)
  a.send('action')
  await a.outbound
  assert.deepEqual(relay.map(p=>p.motion),[true,false])
  pc.connectionState='connected'
  a.send('direct',true)
  a.motion.bufferedAmount=5000
  for(let i=0;i<8;i++){
    a.send('step'+i,true)
    now+=50
  }
  a.send('shot')
  a.motion.bufferedAmount=0
  a.send('resumed',true)
  await a.outbound
  assert.deepEqual(sent,['move','direct','shot','resumed'])
  assert.equal(relay.length,5)
  // Receive a late packet from an earlier broker, then a duplicate.
  for(const i of [1,0,1,2,3,4]){
    b.receive(relay[i].bytes,i===0?'old':'new')
    await b.inbound
    assert.equal(b.via,'new')
  }
  assert.deepEqual(received,['action','lost','step3','step5','step7'])
  a.close();b.close()
  console.log('PASS direct, disconnect, timed relay fallback, recovery and late broker packet')
}
test().catch(e=>{console.error(e);process.exitCode=1})
