// node tests/central.cjs --paint [--relay]. Local room and two isolated clients.
const assert=require('node:assert/strict')
module.exports=async function({list,call,check,room,relay,errors}){
  const clients=list.slice(0,2)
  await call(1,'join',['P1',room])
  for(const i of [0,1])await check(i,v=>v.connected&&v.mode&&v.players.length===2&&(relay||v.ready),'lobby')
  await Promise.all(clients.map((p,i)=>p.evaluate(i=>{
    for(const role of [4,5]){
      const art=Object.fromEntries(Object.keys(paintParts).map(k=>[k,'#ffffff@7f7f7f']))
      art.armL=role===4?'#fb2200@7f7f7f':'#2200fb@7f7f7f'
      const c=document.createElement('canvas'),ctx=c.getContext('2d')
      c.width=c.height=256
      ctx.fillStyle=role===4?'#ff0000':'#0000ff'
      ctx.fillRect(0,0,256,256)
      art.torso=c.toDataURL('image/jpeg',.88)
      playerBook.saveHeroArt(role,art)
    }
    window.sentArt=0
    const c=pcSession.link,send=c.send.bind(c),deliver=c.deliver
    c.send=(d,...args)=>{
      const o=typeof d==='string'&&d.startsWith('{')&&JSON.parse(d)
      if(o?.msg?.type==='paint'&&o.msg.battleRole){
        sentArt++
        if(i===0&&sentArt===1){
          // A stale round and the wrong role must never be accepted as the
          // first upload. Then drop the real upload and wait for a repair.
          const stale={...o.msg,round:'last-round'}
          send(JSON.stringify({...o,msg:stale}),...args)
          send(JSON.stringify({...o,msg:{...o.msg,battleRole:o.msg.battleRole===4?5:4}}),...args)
          return
        }
      }
      send(d,...args)
    }
    c.deliver=d=>{
      if(i===0&&typeof d==='string'&&d.startsWith('{')&&JSON.parse(d).msg?.type==='paint'&&!window.droppedArt){
        window.droppedArt=true
        return
      }
      deliver(d)
    }
  },i)))
  await call(0,'start')
  for(const i of [0,1])await check(i,v=>v.duel,'battle start')
  async function verify(p){
    await p.waitForFunction(()=>{
      const r=Object.values(mp.remotes).find(r=>!r.bot)
      return !!r?.battleArt&&!r.paintSet.torso.pending&&!paintParts.torso.pending
    },null,{timeout:20000})
    const result=await p.evaluate(()=>{
      const r=Object.values(mp.remotes).find(r=>!r.bot)
      const look=(kid,set)=>{
        const pixel=set.torso.ctx.getImageData(32,32,1,1).data
        const ghost=kid.ghost.visible
        return {ghost,arm:set.armL.solid,r:pixel[0],b:pixel[2],
          mapped:ghost?kid.ghostPaint.torso.material.map===set.torso.tex:kid.torso.material===set.torso.material}
      }
      return [look(player,paintParts),look(r.kid,r.paintSet)]
    })
    assert.notEqual(result[0].ghost,result[1].ghost)
    for(const item of result){
      assert.equal(item.arm,item.ghost?'#2200fb@7f7f7f':'#fb2200@7f7f7f')
      assert(item.mapped&&item[item.ghost?'b':'r']>245,JSON.stringify(item))
    }
  }
  await Promise.all(clients.map(verify))
  assert.equal(await clients[0].evaluate(()=>window.droppedArt),true)
  assert.deepEqual(await Promise.all(clients.map(p=>p.evaluate(()=>sentArt))),[2,1])
  console.log('PASS two painted teams, JPEG, dropped upload and download repaired',relay?'relay':'RTC')
  await clients[1].reload({timeout:45000})
  await call(1,'join',['P1',room])
  await check(1,v=>v.duel,'rejoin')
  await verify(clients[1])
  assert.deepEqual(errors,[])
  console.log('PASS current team painting restored on rejoin')
}
