// node tests/home-run-server.cjs
// Exercise the real controller and room state machine offline with fake links
// and a manual clock. No production broker, identity or player data is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const read=file=>fs.readFileSync(require.resolve('../server/'+file),'utf8')

async function test(){
  let now=100000,random=0,id=0
  const timers=[],intervals=[],published=[]
  const tick=ms=>{
    now+=ms
    for(const t of timers)if(t.at<=now&&!t.done){t.done=true;t.fn()}
    intervals[0]()
  }
  const window={
    Arena:{keys:async()=>({pub:'test'}),random:()=>(++id).toString(16).padStart(16,'0')+'0'.repeat(16),
      enc:new TextEncoder(),dec:new TextDecoder(),root:'test/',base:()=>'test-signature',
      publish(ws,topic,bytes){
        assert.equal(topic,'test/rooms')
        const packet=JSON.parse(new TextDecoder().decode(bytes))
        assert.equal(packet.sig,'test-signature')
        published.push(JSON.parse(packet.content))
        return true
      }},
    siegeDesk:{leave(){}},colorDesk:{handle(){throw Error('run link reused for another mode')}}
  }
  const context=vm.createContext({
    window,console,performance,Date:{now:()=>now},
    crypto:{subtle:{importKey:async()=>({}),sign:async()=>new ArrayBuffer(0)},getRandomValues(a){a[0]=random++;return a}},
    setTimeout(fn,delay){return timers.push({fn,at:now+delay})},setInterval(fn){intervals.push(fn)}
  })
  vm.runInContext(read('home-run.js'),context)
  const controller=read('controller.js')
    .replace('  brokers.forEach((_,i)=>mqtt(i));','  window.harness={links,handle,detach,runs,routes,rooms};')
    .replace('  refill(0);','  spare={code:"1000",api:{},pulse:Date.now()};')
    .replace('    discardStale();refill();','')
    .replace('    if(++serial%2===0&&!scheduled)announce();','')
  vm.runInContext(controller,context)
  await window.startDesk(null,[],2,null)
  const {links,handle,detach,runs,routes,rooms}=window.harness
  routes.push({_mpReady:true,readyState:1,bufferedAmount:0})
  function connect(name){
    const c={
      id:'test'+(++id),challenge:'ticket'+id,since:now,count:0,bytes:0,last:now,
      offers:0,log:[],close(){this.closed=true},direct:()=>false,
      negotiate:async function(){this.offers++},
      send(data,motion){this.log.push({...JSON.parse(data),motion:!!motion})},
      request(op,params={}){
        this.last=now
        const rules=op==='create'||op==='join'?3:undefined
        handle(this,JSON.stringify({run:this.challenge,name,op,rules,...params}))
      },
      latest(type='room'){return this.log.findLast(m=>m.type===type)}
    }
    links.set(c.id,c)
    return c
  }
  function expectError(c,fatal){assert.equal(c.latest('error')?.fatal,fatal)}
  function ready(...list){
    for(const c of list)c.request('ready',{round:c.latest().round})
    for(const c of list)assert.equal(c.latest().phase,'play')
  }
  const a=connect('小白'),b=connect('小黑'),d=connect('小藍'),e=connect('小紅')
  a.request('create',{level:19,run:'bad'})
  assert.equal(a.log.length,0)
  a.request('create',{level:19})
  const {code,me:aid}=a.latest()
  assert.equal(a.latest().rules,3)
  assert.deepEqual(a.latest().people,[{id:aid,name:'小白'}])
  for(const op of ['create','join']){
    const old=connect('舊版')
    old.request(op,{rules:undefined,level:1,code})
    expectError(old,true)
    assert.match(old.latest('error').message,/重新整理/)
    assert.equal(old.runner,undefined)
  }
  assert.match(code,/^[1-9][0-9]{3}$/)
  assert.notEqual(code,'1000') // reserved normal room frame
  assert.equal(a.offers,1)
  a.request('create',{level:1})
  assert.equal(a.latest().level,19)
  assert.equal(runs.status().length,1)
  assert(runs.has(code))
  a.request('ping');assert(a.latest('pong'))
  handle(a,JSON.stringify({color:a.challenge,join:a.challenge}))
  assert(!a.registering)
  a.request('start');expectError(a,false)
  assert.equal(a.latest().phase,'lobby')
  for(const c of [b,d,e])c.request('join',{code})
  b.request('join',{code})
  const bid=b.latest().me
  assert.notEqual(aid,bid)
  assert.equal(b.latest().people.length,4)
  assert.equal(window.pcStatus().online,4)
  assert.equal(window.pcStatus().rooms[0].people,4)
  const full=connect('滿員')
  full.request('join',{code});expectError(full,true)
  const wrong=connect('錯誤')
  wrong.request('join',{code:'1000'});expectError(wrong,true)
  const spare=connect('另開一間')
  spare.request('create',{level:1})
  assert.equal(runs.status().length,2)
  const busy=connect('候補')
  busy.request('create',{level:2});expectError(busy,true)
  spare.request('leave')
  assert(spare.closed)
  assert.equal(runs.status().length,1)
  b.request('start');expectError(b,false)
  a.request('start')
  const round=a.latest().round
  assert.equal(a.latest().phase,'loading')
  const star={round,kind:'star',index:0},ammo={round,kind:'ammo',index:0}
  a.request('take',star)
  assert.equal(a.latest('take'),undefined)
  a.request('ready',{round});a.request('ready',{round})
  b.request('ready',{round:round+1})
  d.request('ready',{round});e.request('ready',{round})
  assert.equal(d.latest().phase,'loading')
  b.request('ready',{round})
  assert.equal(a.latest().phase,'play')
  assert.equal(a.latest().elapsed,0)
  assert.equal(a.latest().action,'start')
  assert.deepEqual(a.latest().taken,[])
  const rev=a.latest().rev
  for(const invalid of [{kind:'treasure'},{index:'0'},{index:-1},{index:.5},{index:10},
    {kind:'ammo',index:5},{round:round-1},{round:round+1}])a.request('take',{...star,...invalid})
  assert.equal(a.latest('take'),undefined)
  // Same instant, opposite pickup orders. Ignore a claimed ID in the packet.
  a.request('take',{...star,id:bid})
  const gotStar={type:'take',...star,id:aid,motion:false}
  for(const c of [a,b,d,e])assert.deepEqual(c.latest('take'),gotStar)
  b.request('take',star)
  assert.deepEqual(b.latest('take'),gotStar)
  b.request('take',ammo)
  const gotAmmo={type:'take',...ammo,id:bid,motion:false}
  for(const c of [a,b,d,e])assert.deepEqual(c.latest('take'),gotAmmo)
  a.request('take',ammo)
  assert.deepEqual(a.latest('take'),gotAmmo)
  // The winner can request a missing response; immediate repeats stay local.
  for(let i=0;i<5;i++)a.request('take',star)
  assert.deepEqual(a.latest('take'),gotStar)
  assert.deepEqual([a,b,d,e].map(c=>c.log.filter(m=>m.type==='take').length),[4,3,2,2])
  e.request('sync')
  assert.equal(e.latest().rev,rev+2)
  const taken=[{kind:'star',index:0,id:aid},{kind:'ammo',index:0,id:bid}]
  assert.deepEqual(e.latest().taken,taken)
  const late=connect('遲到')
  late.request('join',{code});expectError(late,true)
  const pose=[10.5,12.22,-1,.35,2,3]
  a.request('move',{round,pose,seq:2,id:bid})
  const movement=b.latest('move')
  assert.deepEqual(movement,{type:'move',round,id:aid,pose,seq:2,motion:true})
  assert.equal(a.latest('move'),undefined)
  a.request('move',{round,pose,seq:1})
  a.request('move',{round,pose:[...pose,2],seq:3})
  a.request('move',{round,pose:[null,0,0,0,0,0],seq:4})
  a.request('move',{round,pose,seq:5,run:'bad'})
  assert.equal(b.latest('move'),movement)
  const shot={round,from:[1,2,3],dir:[0,0,-1]}
  d.request('shot',{...shot,dir:[2,0,0]})
  assert(!a.latest('shot'))
  d.request('shot',shot)
  assert.deepEqual(a.latest('shot'),{...shot,id:d.latest().me,type:'shot',motion:false})
  b.request('kill',{round,index:21})
  b.request('kill',{round,index:20})
  a.request('kill',{round,index:20})
  assert.equal(d.log.filter(m=>m.type==='kill').length,1)
  assert.equal(d.latest('kill').id,bid)
  d.request('sync');assert.deepEqual(d.latest().killed,[20])
  d.request('out',{round})
  assert.equal(b.latest('out').id,d.latest().me)
  d.request('take',{...star,index:1})
  assert.deepEqual(d.latest('take'),gotAmmo)
  d.request('win',{round,points:5000})
  b.request('win',{round,points:5001})
  assert.equal(b.latest().phase,'play')
  b.request('win',{round,points:4600})
  a.request('win',{round,points:5000})
  a.request('take',{...ammo,index:2})
  assert.deepEqual(a.latest('take'),gotStar)
  for(const c of [a,b,d,e]){
    const result=c.latest()
    assert.deepEqual(result.taken,taken)
    assert.deepEqual([result.phase,result.won,result.winner,result.points],['result',true,bid,4600])
  }
  a.request('retry',{round})
  assert.equal(a.latest().action,'retry')
  assert.equal(a.latest().level,19)
  assert.deepEqual(a.latest().killed,[])
  assert.deepEqual(a.latest().taken,[])
  assert.deepEqual(a.latest().out,[])
  ready(a,b,d,e)
  b.request('take',star)
  assert.deepEqual(b.latest('take'),gotAmmo)
  b.request('take',{...star,round:round+1})
  assert.deepEqual(a.latest('take'),{...gotStar,id:bid,round:round+1})
  b.request('win',{round,points:4600})
  assert.equal(a.latest().phase,'play')
  b.request('win',{round:round+1,points:3000})
  a.request('next')
  assert.equal(a.latest().level,1)
  assert.equal(a.latest().action,'next')
  assert.deepEqual(a.latest().taken,[])
  ready(a,b,d,e)
  a.request('take',{...ammo,round:round+2})
  a.request('leave')
  assert.equal(d.latest().host,bid)
  assert.deepEqual(d.latest().taken,[{kind:'ammo',index:0,id:aid}])
  b.request('take',{...ammo,round:round+2})
  assert.deepEqual(b.latest('take'),{...gotAmmo,round:round+2,id:aid})
  for(const c of [b,d,e])c.request('out',{round:round+2})
  assert.equal(b.latest().won,false)
  b.request('retry')
  assert.equal(b.latest().phase,'result')
  b.request('next')
  assert.equal(b.latest().action,'reset')
  assert.deepEqual(b.latest().taken,[])
  ready(b,d,e)
  b.request('take',{...star,round:round+3})
  b.request('out',{round:round+3})
  d.request('leave');detach(e,true)
  assert.equal(b.latest().won,false)
  b.request('lobby')
  assert.equal(b.latest().phase,'lobby')
  assert.deepEqual(b.latest().taken,[])
  const newcomer=connect('新夥伴')
  newcomer.request('join',{code})
  b.request('start')
  newcomer.request('ready',{round:b.latest().round})
  tick(12000)
  newcomer.request('ping')
  tick(7900)
  assert.equal(newcomer.latest().phase,'loading')
  tick(100)
  assert.equal(newcomer.latest().phase,'play')
  assert.equal(newcomer.latest().host,newcomer.latest().me)
  assert.equal(newcomer.latest().people.length,1)
  assert.equal(window.pcStatus().online,1)
  expectError(b,true)
  assert(newcomer.offers>=2)
  tick(16001)
  assert.equal(window.pcStatus().online,0)
  assert.equal(runs.status().length,0)
  assert.equal(links.size,0)
  const g=connect('同時逾時'),h=connect('未就緒')
  g.request('create',{level:12});h.request('join',{code:g.latest().code})
  g.request('start')
  tick(20000)
  assert.equal(runs.status().length,0)
  expectError(g,true);expectError(h,true)
  const invalid=connect('不正確')
  invalid.request('create',{level:20})
  expectError(invalid,true)
  const empty=connect('  ')
  empty.request('create',{level:1})
  expectError(empty,true)
  assert.equal(runs.status().length,0)
  tick(2000);assert.equal(links.size,0)
  assert.equal(published.length,0,'Legacy rooms must not trigger announcements')
  console.log('PASS adventure desk, private room limits, ready barrier, ordered motion, shared kills, team win/loss, replay, migration and timeouts')

  {
    const host=connect('隊長'),guest=connect('隊員'),old=connect('舊版'),other=connect('另一位')
    host.request('create',{level:1,rules:8,hero:3})
    const target={code:host.latest().code,rules:8}
    guest.request('join',{...target,hero:2})
    old.request('join',target)
    other.request('join',{...target,hero:4})
    const heroes=phone=>phone.latest().people.map(p=>p.hero)
    assert.deepEqual(heroes(host),[3,2,0,0])
    const before=host.latest()
    for(const hero of [undefined,null,-1,1.5,'3',4,2])guest.request('hero',{round:0,hero})
    for(const round of [undefined,'0',1])guest.request('hero',{round,hero:3})
    assert.equal(host.latest(),before)
    host.request('hero',{round:0,hero:1})
    guest.request('hero',{round:0,hero:3,id:host.latest().me})
    for(const phone of [host,guest,old,other])assert.deepEqual(heroes(phone),[1,3,0,0])
    guest.request('hero',{round:0,hero:2})
    host.request('start',{round:0,hero:3})
    guest.request('hero',{round:1,hero:1})
    ready(host,guest,old,other)
    host.request('hero',{round:1,hero:1})
    guest.request('win',{round:1,points:1000})
    assert.deepEqual(heroes(guest),[3,2,0,0])
    host.request('retry',{round:1})
    ready(host,guest,old,other)
    assert.deepEqual(heroes(old),[3,2,0,0])
    host.request('leave')
    assert.equal(guest.latest().host,guest.latest().me)
    guest.request('win',{round:2,points:1000})
    guest.request('next',{round:2})
    ready(guest,old,other)
    assert.equal(guest.latest().level,2)
    assert.deepEqual(heroes(other),[2,0,0])
    for(const phone of [guest,old,other])phone.request('leave')
    tick(2100)
    console.log('PASS individual hero selection, legacy defaults, lobby-only choices, replay, host transfer and next level')
  }

  {
    const party=['同名','同名','丙','丁'].map(connect)
    const [a,b,c,d]=party
    const image='data:image/jpeg;base64,/9j/'+'x'.repeat(12000)
    const art={head:image,torso:'#124578@7f7f7f',armL:image,armR:image,legL:image,legR:image}
    const red={...art,torso:'#ff0021@7f7f7f',hat:true}
    const upload={art,artRev:1,hero:1}
    a.request('create',{rules:11,level:1,...upload})
    assert(!a.runner,'Only an existing seat can send a large packet')
    a.request('create',{rules:11,level:1,hero:1})
    const target={code:a.latest().code,rules:11,hero:1}
    const id=a.latest().me
    b.request('join',target)
    for(const bad of [null,{...art,extra:1},{...art,hat:1},{...art,hat:'false'},{...art,hat:null},{...red,other:true},
      {...art,armL:null},{...art,head:'https://example.invalid/a.jpg'},
      {...art,head:image+'x'.repeat(94000)},Object.fromEntries(Object.keys(art).map(k=>[k,image+'x'.repeat(48000)]))]){
      a.request('art',{...upload,art:bad})
      tick(1050)
    }
    a.request('art',{...upload,hero:2})
    assert.equal(a.latest().people[0].artRev,0)
    a.request('art',{...upload,id:b.latest().me})
    b.request('art',{...upload,art:red})
    c.request('join',target);d.request('join',target)
    for(const peer of party){
      assert.deepEqual(peer.latest().people.map(p=>p.artRev),[1,1,0,0])
      assert(!JSON.stringify(peer.log).includes(image),'Drawings must never ride room snapshots')
    }
    c.request('getArt',{id,artRev:2})
    c.request('getArt',{id:'p42',artRev:1})
    assert.equal(c.latest('art'),undefined)
    c.request('getArt',{id,artRev:1})
    assert.deepEqual(c.latest('art').art,art)
    c.request('getArt',{id,artRev:1})
    assert.equal(c.log.filter(m=>m.type==='art').length,1)
    c.request('getArt',{id:b.latest().me,artRev:1})
    assert.deepEqual(c.latest('art').art,red)
    assert(!d.latest('art'),'Only the requesting teammate receives the reply')
    tick(2100)
    a.request('art',{...upload,artRev:2,art:red})
    tick(2100)
    a.request('art',upload)
    d.request('getArt',{id,artRev:2})
    assert.deepEqual(d.latest('art').art,red)
    a.request('hero',{hero:3,round:0})
    assert.equal(d.latest().people[0].artRev,0)
    a.request('art',{...upload,artRev:3})
    assert.equal(d.latest().people[0].artRev,0)
    a.request('hero',{hero:1,round:0})
    a.request('art',upload)
    assert.equal(d.latest().people[0].artRev,0,'Reselecting a hero must not revive an old upload')
    tick(1100)
    a.request('start',{round:0,hero:3});ready(...party)
    a.request('art',{...upload,art:{...art,hat:false},hero:3,artRev:3})
    c.request('getArt',{id,artRev:3})
    assert.deepEqual(c.latest('art').art,{...art,hat:false})
    assert.equal(c.latest('art').hero,3)
    assert.equal(c.latest().phase,'play')
    a.request('leave')
    d.request('getArt',{id,artRev:3})
    assert.equal(d.latest('art').artRev,2)
    for(const peer of [b,c,d])peer.request('leave')
    console.log('PASS private drawings and optional hats, four seats, duplicate names, late requests, throttling and stale hero rejection')
  }

  for(const rules of [3,7,8])for(let level=1;level<=(rules>=7?20:19);level++){
    const original=rules>=7&&level>10?level-1:level
    const host=connect('甲'),other=connect('乙')
    host.request('create',{level,rules})
    other.request('join',{code:host.latest().code,rules})
    host.request('start');ready(host,other)
    const n=original<=5?3:original<=9?4:original===18?6:5
    for(const [kind,count] of [['star',10],['ammo',n]]){
      for(let index=0;index<=count;index++)host.request('take',{round:1,kind,index})
      const claims=other.log.filter(m=>m.type==='take'&&m.kind===kind)
      assert.deepEqual(claims.map(m=>m.index),Array.from({length:count},(_,i)=>i))
    }
    if(rules>=7){
      const armor={17:[5],18:[2,10],19:[1,7,12],20:[2,7,9,18]}
      for(let index=0;index<=original+2;index++)host.request('hit',{round:1,index,n:1})
      assert.deepEqual(other.log.filter(m=>m.type==='hit').map(m=>m.index),armor[level]||[])
    }
    for(let index=0;index<=original+2;index++)host.request('kill',{round:1,index})
    const kills=other.log.filter(m=>m.type==='kill')
    assert.deepEqual(kills.map(m=>m.index),Array.from({length:original+2},(_,i)=>i))
    other.request('sync')
    assert.equal(other.latest().taken.length,10+n)
    assert.equal(other.latest().killed.length,original+2)
    host.request('leave');other.request('leave')
  }
  assert.equal(runs.status().length,0)
  console.log('PASS exclusive pickups, retries, migration, resets, 19/20-stage item and patrol bounds and armored indices')

  // Earlier generations of cached courses still work in separate rooms.
  // Check even the stages without a boss so nobody gets an invisible gate.
  const hpByLevel={4:{5:10,10:20,15:30,19:50},
    5:{5:10,10:20,11:22,12:24,13:26,14:28,15:30,16:34,17:38,18:44,19:50},
    6:{5:10,6:12,7:14,8:16,9:18,10:20,11:22,12:24,13:26,14:28,15:30,16:34,17:38,18:44,19:50},
    7:{5:10,6:12,7:14,8:16,9:18,10:20,11:20,12:22,13:24,14:26,15:28,16:30,17:34,18:38,19:44,20:50}}
  hpByLevel[8]=Object.fromEntries(Object.entries(hpByLevel[7]).map(([level,hp])=>[level,2*hp]))
  for(const rules of [4,5,6,7,8])for(let level=1;level<=(rules>=7?20:19);level++){
    const hp=hpByLevel[rules][level]||0
    const host=connect('紅'),guest=connect('白')
    host.request('create',{level,rules})
    const code=host.latest().code
    for(const other of [3,4,5,6,7,8]){
      if(other===rules)continue
      const incompatible=connect('其他版本')
      incompatible.request('join',{code,rules:other})
      expectError(incompatible,true)
      assert.equal(incompatible.runner,undefined)
    }
    guest.request('join',{code,rules})
    assert.equal(guest.latest().rules,rules)
    host.request('start');ready(host,guest)
    const hit={round:1,index:-1,n:1}
    const bonus={round:1,kind:'bonus',index:0}
    host.request('take',{...bonus,index:1})
    assert.equal(host.latest('take'),undefined)
    guest.request('take',bonus)
    host.request('take',bonus)
    assert.equal(host.latest('take').id,guest.latest().me)
    host.request('hit',{...hit,n:hp+1})
    host.request('hit',{...hit,round:2})
    host.request('hit',{...hit,index:0})
    assert(!guest.latest('hit'))
    assert.equal(host.latest().bossHP,hp||undefined)
    if(hp){
      host.request('win',{round:1,points:5000})
      assert.equal(host.latest().phase,'play')
      // Different phones may send the same serial and packets can arrive
      // out of order. A duplicate reply must carry current HP to that phone.
      host.request('hit',{...hit,n:2})
      host.request('hit',hit);guest.request('hit',hit)
      host.request('hit',hit)
      assert.equal(guest.log.filter(e=>e.type==='hit').length,3)
      assert.equal(host.latest('hit').hp,hp-3)
      if(level===(rules>=7?20:19)){
        // Two players hit the same armored ghost simultaneously.
        host.request('hit',{...hit,index:2})
        guest.request('hit',{...hit,index:2})
        guest.request('hit',{...hit,index:2})
        assert.equal(guest.latest('hit').hp,1)
        host.request('sync')
        assert.deepEqual(host.latest().cracked,[[2,2]])
        host.request('hit',{...hit,index:2,n:2})
        assert.equal(guest.latest('hit').hp,0)
      }
      host.request('leave')
      assert.equal(guest.latest().host,guest.latest().me)
      assert.equal(guest.latest().bossHP,hp-3)
      assert.equal(guest.latest().taken.length,1)
      if(level===(rules>=7?20:19))assert.deepEqual(guest.latest().killed,[2])
      for(let n=2;n<hp-2;n++)guest.request('hit',{...hit,n})
      assert.equal(guest.latest('hit').hp,1)
      guest.request('win',{round:1,points:5000})
      assert.equal(guest.latest().phase,'play')
      guest.request('hit',{...hit,n:hp-2})
      assert.equal(guest.latest('hit').hp,0)
    }
    guest.request('win',{round:1,points:5000})
    assert.equal(guest.latest().phase,'result')
    if(hp){
      guest.request('retry')
      assert.equal(guest.latest().bossHP,hp)
      assert.deepEqual(guest.latest().taken,[])
      assert.deepEqual(guest.latest().killed,[])
      assert.equal(guest.latest().cracked,undefined)
      ready(guest)
      guest.request('hit',hit)
      assert.equal(guest.latest('hit').round,1)
      guest.request('hit',{...hit,round:2})
      assert.equal(guest.latest('hit').hp,hp-1)
    }else host.request('leave')
    guest.request('leave')
    tick(2100)
  }
  assert.equal(runs.status().length,0)
  console.log('PASS all 20 levels, 16 double-HP and 16/15/11/4 legacy boss gates, bonus, shared armor, retries, handover, reset and rules isolation')

  // Cross two consecutive gates without leaving the room. The new host
  // must inherit fresh HP, not late hits from the previous course.
  for(const [rules,level] of [[5,9],[6,4],[7,9],[7,18],[8,4],[8,9],[8,18]]){
    const hp=hpByLevel[rules][level+1],nextHP=hpByLevel[rules][level+2]
    const host=connect('紅'),guest=connect('白')
    host.request('create',{level,rules})
    guest.request('join',{code:host.latest().code,rules})
    host.request('start');ready(host,guest)
    for(let n=1;n<=(hpByLevel[rules][level]||0);n++)host.request('hit',{round:1,index:-1,n})
    guest.request('win',{round:1,points:1000})
    tick(1000) // Simulate the level transition so two full fights don't share one rate-limit window.
    host.request('next',{round:1});ready(host,guest)
    assert.equal(host.latest().bossHP,hp)
    for(let n=1;n<=hp;n++)host.request('hit',{round:2,index:-1,n})
    guest.request('win',{round:2,points:1000})
    host.request('next',{round:2})
    guest.request('ready',{round:3})
    host.request('leave')
    assert.equal(guest.latest().phase,'play')
    assert.equal(guest.latest().host,guest.latest().me)
    assert.equal(guest.latest().level,level+2)
    assert.equal(guest.latest().bossHP,nextHP)
    guest.request('hit',{round:2,index:-1,n:1})
    guest.request('win',{round:3,points:1000})
    guest.request('hit',{round:3,index:-1,n:1})
    assert.equal(guest.latest('hit').hp,nextHP-1)
    guest.request('leave')
  }
  assert.equal(runs.status().length,0)
  console.log('PASS 4→5→6, 9→10→11 and 18→19→20, fresh HP, host transfer during loading and stale hit rejection')
  for(const [rules,last] of [[6,19],[7,20],[8,20]]){
    const bad=connect('錯誤關卡'),host=connect('紅'),guest=connect('白')
    bad.request('create',{level:last+1,rules})
    expectError(bad,true)
    host.request('create',{level:last,rules})
    guest.request('join',{code:host.latest().code,rules})
    host.request('start');ready(host,guest)
    for(let n=1;n<=hpByLevel[rules][last];n++)host.request('hit',{round:1,index:-1,n})
    guest.request('win',{round:1,points:1000})
    host.request('next',{round:1});ready(host,guest)
    assert.equal(guest.latest().level,1)
    assert.equal(guest.latest().bossHP,undefined)
    host.request('leave');guest.request('leave')
    tick(2100)
  }

  // Periodic broadcasts are disabled by the harness. Exercise the actual
  // coalesced, signed directory event rather than just the room's local state.
  const regular={code:'3010',hostName:'躲貓貓',phase:'lobby',members:[]}
  const listed=async(expected,updates=1)=>{
    const count=published.length
    tick(220)
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(published.length,count+updates,'Unexpected directory traffic')
    const latest=published.at(-1)
    assert.deepEqual(latest.rooms,[regular])
    assert.deepEqual(latest.runs,expected)
    assert.equal(latest.limit,2)
  }
  // The controller strips oversized legacy photos, preserving both lists.
  rooms.set(regular.code,{people:new Map([['player',{}]]),api:{
    listing:photos=>photos?{...regular,photo:'x'.repeat(46000)}:regular
  }})
  const legacy=connect('原本的房主'),owner=connect('合作房主')
  legacy.request('create',{level:2})
  assert(!('invite' in legacy.latest()))
  assert(!('canChangeLevel' in legacy.latest()))
  legacy.request('level',{round:0,level:19})
  assert.equal(legacy.latest().level,2)
  const reuse=random
  owner.request('create',{level:6,listed:true})
  const target={code:owner.latest().code,invite:owner.latest().invite}
  assert.match(target.invite,/^[a-f0-9]{16}$/)
  const item={...target,level:6,hostName:'合作房主',players:1}
  await listed([item])
  owner.request('create',{level:1,listed:true})
  owner.request('sync')
  const bad=connect('過期邀請')
  bad.request('join',{...target,invite:'bad'});expectError(bad,true)
  assert.equal(owner.latest().people.length,1)
  await listed([item],0)
  const friend=connect('接任'),guest=connect('朋友'),fourth=connect('手動輸入')
  friend.request('join',target)
  guest.request('join',target)
  fourth.request('join',{code:target.code})
  assert.equal(fourth.latest().invite,target.invite)
  const fifth=connect('候補')
  fifth.request('join',target);expectError(fifth,true)
  await listed([{...item,players:4}])
  owner.request('leave')
  assert.equal(friend.latest().host,friend.latest().me)
  const successor={...item,players:3,hostName:'接任'}
  await listed([successor])
  friend.request('start')
  await listed([])
  ready(friend,guest,fourth)
  friend.request('move',{round:1,seq:1,pose})
  friend.request('win',{round:1,points:5000})
  await listed([],0)
  friend.request('lobby')
  await listed([successor])
  for(const peer of [friend,guest,fourth])peer.request('leave')
  await listed([])
  const stale=connect('舊網址')
  stale.request('join',target);expectError(stale,true)
  random=reuse
  const next=connect('新房主')
  next.request('create',{level:8,listed:true})
  assert.equal(next.latest().code,target.code)
  assert.notEqual(next.latest().invite,target.invite)
  const staleAgain=connect('相同房號的舊網址')
  staleAgain.request('join',target);expectError(staleAgain,true)
  assert.equal(next.latest().people.length,1)
  await listed([{code:target.code,hostName:'新房主',level:8,players:1,invite:next.latest().invite}])
  tick(16001)
  await listed([])
  assert.equal(runs.status().length,0)
  console.log('PASS signed adventure list, coalescing, full room, host transfer, start, return, timeout, manual code and stale invite rejection')

  const leader=connect('隊長'),teammate=connect('隊員')
  leader.request('create',{level:1,listed:true,rules:8})
  const invite={code:leader.latest().code,invite:leader.latest().invite,rules:8}
  teammate.request('join',{...invite,hero:3})
  assert.equal(leader.latest().people[1].hero,3)
  const first={...invite,hostName:'隊長',level:1,players:2}
  await listed([first])
  teammate.request('hero',{round:0,hero:1})
  assert.equal(leader.latest().people[1].hero,1)
  await listed([first],0)
  const before=leader.latest(),peer=teammate.latest()
  assert.equal(before.canChangeLevel,true)
  assert.equal(peer.canChangeLevel,true)
  teammate.request('level',{round:0,level:20})
  expectError(teammate,false)
  for(const level of [undefined,null,0,1,1.1,'20',21])leader.request('level',{round:0,level})
  for(const round of [undefined,null,'0',-1,1])leader.request('level',{round,level:20})
  assert.equal(leader.latest(),before)
  assert.equal(teammate.latest(),peer)
  await listed([first],0)
  leader.request('level',{round:0,level:20})
  for(const [phone,prior] of [[leader,before],[teammate,peer]])
    assert.deepEqual(phone.latest(),{...prior,level:20,rev:prior.rev+1})
  await listed([{...first,level:20}])
  leader.request('start',{round:0})
  assert(!('canChangeLevel' in leader.latest()))
  leader.request('level',{round:1,level:1})
  assert.equal(teammate.latest().level,20)
  ready(leader,teammate)
  leader.request('level',{round:1,level:1})
  assert.equal(teammate.latest().level,20)
  assert.equal(teammate.latest().bossHP,100)
  await listed([])
  for(const phone of [leader,teammate])phone.request('out',{round:1})
  assert.equal(leader.latest().phase,'result')
  leader.request('level',{round:1,level:1})
  leader.request('lobby',{round:1})
  leader.request('level',{round:0,level:1})
  assert.equal(teammate.latest().level,20)
  assert.equal(teammate.latest().canChangeLevel,true)
  await listed([{...first,level:20}])
  leader.request('leave')
  teammate.request('level',{round:1,level:1})
  await listed([{...first,hostName:'隊員',players:1}])
  teammate.request('leave')
  await listed([])
  console.log('PASS host-only lobby level changes, stable invitations and roster, signed listing, round and phase checks')
  assert.equal(published.at(-1).runRules,16)
  const patrols=[0,3,4,5,6,7,7,7,7,8,8,8,8,9,9,9,9,9,9,10,10]
  const guardians=[0,24,26,28,30,34,36,38,40,42,46,48,50,52,54,60,62,64,68,72,80]
  for(const rules of [9,10,11,12,13,14])for(let level=1;level<=20;level++){
    const bosses=rules>=13?guardians.map(hp=>2*hp):rules>=11?guardians:{5:12,10:18,15:24,20:30}
    const party=['甲','乙','丙','丁'].map(connect)
    const [host,friend,third,spectator]=party
    const count=patrols[level]*(rules>=10?2:1)
    const goal=rules>=12?120:rules>=10?20:10,arrival=rules>=12?96:rules>=10?16:8
    const protocol={rules}
    if(rules>=12)protocol.starGoal=goal
    if(rules>=13)protocol.strongBoss=true
    if(rules>=14)protocol.clearGates=true
    host.request('create',{level,...protocol})
    const code=host.latest().code
    assert.equal(host.latest().starGoal,rules>=12?goal:undefined)
    assert.equal(host.latest().strongBoss,rules>=13?true:undefined)
    assert.equal(host.latest().clearGates,rules>=14?true:undefined)
    const old=connect('舊版本')
    old.request('join',{code,rules:rules-1,starGoal:goal,strongBoss:true});expectError(old,true)
    if(rules>=14){
      // Version 13 knows about 120 stars and doubled HP, but uses other
      // world positions for the same star indices.
      for(const clearGates of [undefined,false]){
        const stale=connect('舊星星')
        stale.request('join',{code,...protocol,clearGates});expectError(stale,true)
      }
    }
    if(rules>=13){
      // A cached phone copying the new directory version still cannot
      // participate without the current guardian capacity.
      for(const strongBoss of [undefined,false]){
        const stale=connect('小魔王')
        stale.request('join',{code,...protocol,strongBoss});expectError(stale,true)
      }
    }
    if(rules>=12){
      for(const starGoal of [undefined,20]){
        const stale=connect('舊連結')
        stale.request('join',{code,...protocol,starGoal});expectError(stale,true)
      }
    }
    for(const p of party.slice(1))p.request('join',{code,...protocol})
    host.request('start');ready(...party)
    const round=host.latest().round
    assert.equal(host.latest().bossHP,bosses[level])
    host.request('win',{round,points:5000})
    host.request('hit',{round,index:-1,n:1})
    assert.equal(host.latest().phase,'play');assert.equal(host.latest('hit'),undefined)
    spectator.request('out',{round})
    spectator.request('take',{round,kind:'star',index:9})
    assert.equal(host.latest('take'),undefined)
    host.request('kill',{round,index:count})
    assert.equal(friend.latest('kill'),undefined)
    host.request('kill',{round,index:count-1})
    assert.equal(friend.latest('kill').index,count-1)
    friend.request('take',{round,kind:'ammo',index:6})
    assert.equal(host.latest('take'),undefined)
    friend.request('take',{round,kind:'ammo',index:5})
    third.request('take',{round,kind:'bonus',index:0})
    host.request('take',{round,kind:'star',index:goal})
    assert.equal(friend.latest('take').kind,'bonus')
    for(let i=0;i<goal-1;i++){
      // Let the clock advance between pickups. A 120-star round with two
      // claimants per star must not bypass the controller's 110/s budget.
      now+=125
      if(i===arrival-1&&bosses[level]){
        host.request('hit',{round,index:-1,n:1})
        assert.equal(host.latest('hit'),undefined)
      }
      const req={round,kind:'star',index:i}
      party[i%3].request('take',req)
      party[(i+1)%3].request('take',req)
      if(i===arrival-1&&bosses[level]){
        third.request('hit',{round,index:-1,n:1})
        assert.equal(friend.latest('hit').hp,bosses[level]-1)
      }
    }
    if(bosses[level]){
      third.request('hit',{round,index:-1,n:1})
      third.request('hit',{round,index:-1,n:1})
      assert.equal(friend.latest('hit').hp,bosses[level]-1)
      const sample={round,seq:1,pose:[0,0,0,0,0,3],hunt:[-1,120,150,80]}
      if(level!==1)sample.hunt.push(2,22,160,12)
      friend.request('move',sample)
      assert.equal(host.latest('move').hunt,undefined)
      host.request('move',sample)
      assert.deepEqual(friend.latest('move').hunt,sample.hunt)
      host.request('move',{...sample,seq:2,hunt:[2,1,400000,3]})
      assert.equal(friend.latest('move').hunt,undefined)
      host.request('move',{...sample,seq:3,hunt:[2,22,160]})
      assert.equal(friend.latest('move').hunt,undefined)
      const doubled=[...sample.hunt,patrols[level]+2,40,10,20]
      if(level===20)doubled.push(7,30,5,4,17,11,10,9)
      host.request('move',{...sample,seq:4,hunt:doubled})
      assert.deepEqual(friend.latest('move').hunt,rules>=10&&level!==1?doubled:undefined)
      host.request('move',{...sample,seq:5,hunt:[count+2,11,8,10]})
      assert.equal(friend.latest('move').hunt,undefined)
      host.request('move',{...sample,seq:6,hunt:[patrols[level]+1,11,8,10]})
      assert.equal(friend.latest('move').hunt,undefined)
      if(rules>=11){
        // A second shooter may use the same hit number. A replay by the
        // first shooter or a spectator must not take any additional HP.
        spectator.request('hit',{round,index:-1,n:1})
        const hp=bosses[level]
        assert.equal(host.latest('hit').hp,hp-1)
        // A long fight must allow high serials from a single shooter.
        if(rules>=13&&level===20){
          assert.equal(hp,160)
          third.request('hit',{round,index:-1,n:161})
          assert.equal(friend.latest('hit').hp,159)
          for(let n=2;n<=hp;n++){
            now+=100
            third.request('hit',{round,index:-1,n})
            assert.equal(friend.latest('hit').hp,hp-n)
          }
        }else for(let n=1;n<hp;n++){
          now+=100
          party[n%2].request('hit',{round,index:-1,n})
        }
        assert.equal(spectator.latest('hit').hp,0)
        host.request('move',{...sample,seq:7})
        assert.equal(friend.latest('move').hunt,undefined)
      }
    }
    if(rules>=10){
      for(let index=0;index<count-1;index++)host.request('kill',{round,index})
      assert.equal(spectator.latest('kill').index,count-2)
      friend.request('sync')
      if(rules>=11)assert.equal(friend.latest().bossHP,0)
      const claims=friend.latest().taken.filter(c=>c.kind==='star')
      assert.deepEqual(claims.map(c=>c.index),Array.from({length:goal-1},(_,i)=>i))
      for(const {id,index} of claims)assert.equal(id,party[index%3].latest().me)
      assert.deepEqual(friend.latest().killed.sort((a,b)=>a-b),Array.from({length:count},(_,i)=>i))
    }
    assert.equal(host.latest().phase,'play')
    host.request('leave')
    assert.equal(friend.latest().host,friend.latest().me)
    third.request('take',{round,kind:'star',index:goal-1})
    for(const phone of party.slice(1)){
      const result=phone.latest()
      assert.equal(result.phase,'result')
      assert(result.won);assert.equal(result.points,1000)
      assert.equal(result.taken.filter(c=>c.kind==='star').length,goal)
      assert.equal(result.taken.length,goal+2)
      assert.equal(result.winner,third.latest().me)
    }
    friend.request('next',{round})
    ready(...party.slice(1))
    assert.equal(third.latest().level,level%20+1)
    if(rules>=11)assert.equal(third.latest().bossHP,bosses[level%20+1])
    assert.deepEqual(third.latest().taken,[])
    assert.deepEqual(third.latest().out,[])
    for(const p of party.slice(1))p.request('leave')
  }
  console.log('PASS v9–14 all 20 stages, 4 players, gate layout isolation, 10/20/120-star finishes, 8/16/96-star bosses, 160 HP, pursuit and migration')

  const gates={rules:14,starGoal:120,strongBoss:true,clearGates:true}
  const keys={...gates,sharedKeys:true}
  for(let level=1;level<=20;level++){
    const team=['隊長','小白','橘喵','跳跳'].map(connect)
    const [host,one,two,watch]=team
    host.request('create',{level,...keys})
    for(const phone of team.slice(1))phone.request('join',{code:host.latest().code,...keys})
    host.request('start')
    for(const phone of team)assert.equal(phone.latest().sharedKeys,true)
    ready(...team)
    const round=host.latest().round
    const key=index=>({round,kind:'key',index})
    assert.equal(host.latest().seedRound,round)
    const win={round,points:1000}
    watch.request('out',{round})
    watch.request('take',key(0))
    host.request('take',{...key(0),round:round-1})
    for(const i of [-1,3,1.5,'1',null])host.request('take',key(i))
    assert.equal(host.latest('take'),undefined)
    if(level===1){
      // The last star is still a real pickup, even if nobody has a key.
      for(let i=0;i<120;i++){
        now+=50
        one.request('take',{round,kind:'star',index:i})
      }
      assert.equal(host.latest('take').index,119)
      assert.equal(host.latest().phase,'play')
    }
    host.request('take',key(1))
    for(const phone of team)assert.equal(phone.latest('take').id,host.latest().me)
    const received=two.log.length
    one.request('take',key(1))
    assert.equal(one.latest('take').id,host.latest().me)
    assert.equal(two.log.length,received,'duplicate key was broadcast twice')
    two.request('take',key(0))
    one.request('win',win)
    assert.equal(two.latest().phase,'play')
    host.request('leave')
    assert.equal(two.latest().host,one.latest().me)
    assert.equal(two.latest().sharedKeys,true)
    two.request('take',key(2))
    for(const phone of [one,two,watch]){
      assert.equal(phone.latest('take').index,2)
      assert.equal(phone.latest().phase,'play','third key alone cannot finish')
    }
    watch.request('win',win)
    one.request('win',{...win,points:5001})
    one.request('win',{...win,round:round-1})
    one.request('sync')
    assert.equal(one.latest().phase,'play')
    assert.deepEqual(one.latest().taken.filter(t=>t.kind==='key'),[
      {kind:'key',index:1,id:host.latest().me},
      {kind:'key',index:0,id:two.latest().me},
      {kind:'key',index:2,id:two.latest().me}
    ])
    // A surviving teammate who collected no keys enters the passage.
    one.request('win',win)
    two.request('win',win)
    for(const phone of [one,two,watch]){
      const result=phone.latest()
      assert(result.sharedKeys&&result.won&&result.points===1000)
      assert.equal(result.winner,one.latest().me)
      assert.equal(result.taken.length,level===1?123:3)
      assert.equal(phone.log.filter(m=>m.phase==='result').length,1)
    }
    one.request('next',{round})
    ready(one,two,watch)
    assert.equal(one.latest().seedRound,round+1)
    two.request('take',key(0))
    two.request('win',{round:round+1,points:1000})
    two.request('sync')
    assert.deepEqual(two.latest().taken,[])
    assert.equal(two.latest().phase,'play')
    for(const phone of [one,two,watch])phone.request('leave')
  }
  assert.equal(runs.status().length,0)
  console.log('PASS 20 shared-key stages, optional stars, duplicate claims, host transfer, exit validation and team-wide finish')

  // A single runner's elimination does not rewind anyone else's pickups
  // or damage. Only a new round after the entire party loses restores them.
  const retryHost=connect('房主'),retryGuest=connect('隊友')
  retryHost.request('create',{...keys,level:20})
  retryGuest.request('join',{...keys,code:retryHost.latest().code})
  retryHost.request('start')
  for(const [i,op] of ['next','retry'].entries()){
    const round=i+1
    ready(retryHost,retryGuest)
    if(!i)for(let index=0;index<96;index++){
      now+=40
      retryHost.request('take',{round,kind:'star',index})
    }
    for(const kind of ['ammo','bonus','key'])retryGuest.request('take',{round,kind,index:0})
    retryHost.request('kill',{round,index:0})
    retryGuest.request('hit',{round,index:-1,n:1})
    retryGuest.request('out',{round})
    now+=300
    retryHost.request('sync')
    const live=retryHost.latest()
    assert.equal(live.phase,'play')
    assert.equal(live.taken.length,99)
    assert.equal(live.bossHP,159)
    assert.deepEqual(live.out,[retryGuest.latest().me])
    assert.deepEqual(live.killed,[0])
    retryHost.request('out',{round})
    assert.equal(retryHost.latest().phase,'result')
    assert.equal(retryHost.latest().won,false)
    retryHost.request(op,{round})
    for(const phone of [retryHost,retryGuest]){
      const replay=phone.latest()
      assert.equal(replay.phase,'loading')
      assert.equal(replay.round,round+1)
      assert.equal(replay.action,'retry')
      assert.equal(replay.seedRound,1,'team retry must preserve star locations')
      assert.equal(replay.level,20)
      assert.equal(replay.bossHP,160)
      assert.deepEqual(replay.out,[])
      assert.deepEqual(replay.taken,live.taken.filter(t=>t.kind==='star'))
      assert.deepEqual(replay.killed,[])
    }
  }
  ready(retryHost,retryGuest)
  for(let index=0;index<3;index++)retryGuest.request('take',{round:3,kind:'key',index})
  retryGuest.request('win',{round:3,points:1000})
  assert.equal(retryHost.latest().seedRound,1)
  retryHost.request('retry',{round:3})
  assert.equal(retryGuest.latest().seedRound,4,'replay of a won course uses a fresh seed')
  assert.deepEqual(retryGuest.latest().taken,[])
  retryHost.request('leave');retryGuest.request('leave')
  console.log('PASS shared-key team wipe retains stars on the same course with full boss HP, fresh pickups and patrols')

  // A cached client can still join. Re-negotiate only in the lobby or at
  // the next start, never while another phone is already loading a map.
  const modern=connect('新版'),second=connect('新版乙'),cached=connect('舊版')
  modern.request('create',{level:2,listed:true,...keys})
  const link={code:modern.latest().code,invite:modern.latest().invite}
  second.request('join',{...link,...keys})
  const card={...link,hostName:'新版',level:2,rules:14,players:2}
  await listed([{...card,sharedKeys:true}])
  cached.request('join',{...link,...gates})
  assert.equal(second.latest().sharedKeys,undefined)
  await listed([{...card,players:3}])
  modern.request('start')
  cached.request('leave')
  ready(modern,second)
  assert.equal(modern.latest().sharedKeys,undefined)
  second.request('take',{round:1,kind:'key',index:0})
  assert.equal(modern.latest('take'),undefined)
  for(let i=0;i<120;i++){
    now+=20
    modern.request('take',{round:1,kind:'star',index:i})
  }
  assert.equal(second.latest().phase,'result')
  assert.equal(second.latest().sharedKeys,undefined)
  modern.request('next',{round:1})
  assert.equal(second.latest().sharedKeys,true)
  modern.request('leave');second.request('leave')
  const oldOwner=connect('舊房主'),newPhone=connect('新玩家')
  oldOwner.request('create',{level:3,...gates})
  newPhone.request('join',{code:oldOwner.latest().code,...keys})
  oldOwner.request('leave')
  assert.equal(newPhone.latest().sharedKeys,undefined)
  newPhone.request('leave')
  assert.equal(runs.status().length,0)
  console.log('PASS signed listing, mixed-client star fallback, frozen round objective and legacy host compatibility')
  await listed([])

  const assist={...keys,rules:15,assist:true}
  const entry={level:7,seed:0,bits:'52'+'0'.repeat(27)+'8',keys:5,boss:true}
  for(const bad of [undefined,null,{level:0},{level:21},{seed:-1},{seed:4294967296},{seed:1.5},
    {bits:'1'.repeat(29)},{bits:'1'.repeat(31)},{bits:'g'.repeat(30)},{keys:8},{keys:-1},{boss:1}]){
    const c=connect('無效進度')
    c.request('create',{...assist,level:1,entry:bad?{...entry,...bad}:bad})
    expectError(c,true)
    assert.equal(c.runner,undefined)
  }
  for(const missing of ['sharedKeys','assist','starGoal','strongBoss','clearGates']){
    const c=connect('缺少支援')
    c.request('create',{...assist,entry,[missing]:undefined})
    expectError(c,true)
  }
  const classicHost=connect('舊房')
  classicHost.request('create',{...keys,level:3})
  const newGuest=connect('援助')
  newGuest.request('join',{...assist,code:classicHost.latest().code})
  expectError(newGuest,true)
  assert.match(newGuest.latest('error').message,/重新整理/)
  classicHost.request('leave')
  tick(2100)

  const seeker=connect('求援'),helper=connect('支援')
  seeker.request('create',{...assist,entry,level:20,listed:true})
  const {code:assistCode,invite:ticket,me:ownerId}=seeker.latest()
  const targetRoom={code:assistCode,invite:ticket}
  for(const oldRequest of [keys,{...keys,rules:15},{...keys,assist:true},{...assist,sharedKeys:false}]){
    const phone=connect('不相容')
    phone.request('join',{...oldRequest,...targetRoom})
    expectError(phone,true)
    assert.equal(phone.runner,undefined)
  }
  helper.request('join',{...assist,...targetRoom,entry:{...entry,level:20,seed:16,keys:7,boss:false}})
  for(const c of [seeker,helper]){
    c.request('level',{round:0,level:20})
    const state=c.latest()
    assert.equal(state.assist,true)
    assert.equal(state.ownerId,ownerId)
    assert.equal(state.seed,0)
    assert.equal(state.level,entry.level)
    assert(!state.canChangeLevel)
    assert(state.sharedKeys)
    assert.equal(state.bossHP,0)
  }
  // The directory exposes the fixed stage, never the save or seat identities.
  await listed([{...targetRoom,rules:15,assist:true,sharedKeys:true,hostName:'求援',players:2,level:7}])
  seeker.request('start',{round:0,level:2})
  ready(seeker,helper)
  assert.equal(helper.latest().level,7)
  assert.equal(helper.latest().bossHP,0)
  const stars=[0,2,5,119].map(index=>({kind:'star',index,id:ownerId}))
  assert.deepEqual(helper.latest().taken,[...stars,...[0,2].map(index=>({kind:'key',index,id:ownerId}))])
  helper.request('win',{round:1,points:1000})
  assert.equal(seeker.latest().phase,'play')
  helper.request('take',{round:1,kind:'star',index:3})
  for(const c of [helper,seeker])c.request('out',{round:1})
  seeker.request('retry',{round:1})
  ready(seeker,helper)
  const attempt=helper.latest()
  assert.equal(attempt.level,7)
  assert.equal(attempt.seed,0)
  assert.equal(attempt.bossHP,guardians[7]*2)
  assert.deepEqual(attempt.taken,[...stars,{kind:'star',index:3,id:attempt.me}])
  for(let index=0;index<3;index++)seeker.request('take',{kind:'key',index,round:2})
  helper.request('win',{round:2,points:1000})
  for(const op of ['next','lobby','level','retry','start'])seeker.request(op,{round:2,level:3})
  assert.equal(seeker.latest().phase,'result')
  assert.equal(seeker.latest().winner,attempt.me)
  assert.equal(seeker.latest().ownerId,ownerId)
  assert.equal(seeker.latest().level,7)
  assert.equal(seeker.latest().round,2)
  assert.equal(seeker.latest().won,true)
  helper.request('leave');seeker.request('leave')
  await listed([])
  console.log('PASS assist version isolation, checkpoint validation, owner-only progress, fixed stage, retry, helper victory and exit')

  for(const phase of ['lobby','loading','play']){
    const host=connect('我'),guest=connect('好友')
    host.request('create',{...assist,entry:{...entry,seed:0xffffffff,bits:'f'.repeat(23)+'7'+'0'.repeat(6),boss:false}})
    guest.request('join',{...assist,code:host.latest().code})
    const seat=guest.latest()
    assert.equal(seat.seed,0xffffffff)
    if(phase!=='lobby')host.request('start')
    if(phase==='loading'){
      guest.request('ready',{round:1})
      runs.tick(now+20001)
      expectError(host,true)
    }else{
      if(phase==='play'){
        ready(host,guest)
        const hit={round:1,index:-1,n:1}
        guest.request('hit',hit)
        assert(!host.latest('hit'),'keys must not count towards 96 stars')
        guest.request('take',{round:1,kind:'star',index:95})
        guest.request('hit',hit)
        assert.equal(host.latest('hit').hp,guardians[7]*2-1)
      }
      host.request('leave')
    }
    expectError(guest,true)
    assert.equal(guest.runner,null)
    assert(!runs.has(seat.code))
    assert(guest.log.filter(m=>m.type==='room').every(m=>m.ownerId===seat.ownerId&&m.host!==seat.me))
    tick(2100)
  }
  assert.equal(runs.status().length,0)
  console.log('PASS owner loss closes the assist in lobby, during loading timeout and in play without transferring save ownership')
  const bossGate={...assist,rules:16,bossGate:true}
  {
    const host=connect('主人'),helper=connect('幫手'),legacy=connect('同版'),bad=connect('測試')
    host.request('create',{...bossGate,entry:{...entry,boss:false},pet:0})
    const target={...bossGate,code:host.latest().code}
    helper.request('join',{...target,pet:6})
    legacy.request('join',target)
    bad.request('join',{...target,pet:{stage:3}})
    const pets=c=>c.latest().people.map(p=>p.pet)
    for(const phone of [host,helper,legacy,bad])assert.deepEqual(pets(phone),[0,6,undefined,undefined])
    const rev=host.latest().rev
    for(const pet of [undefined,null,'3',2.5,7,-2,6])helper.request('pet',{pet,round:0})
    assert.equal(host.latest().rev,rev)
    helper.request('pet',{id:host.latest().me,pet:-1,round:0})
    assert(!Object.hasOwn(host.latest().people[1],'pet'))
    helper.request('pet',{pet:5,round:0})
    assert.deepEqual(pets(host),[0,undefined,undefined,undefined],'throttle rapid appearance changes')
    host.request('start')
    ready(host,helper,legacy,bad)
    now+=1300
    host.request('pet',{round:0,pet:4})
    assert.equal(pets(helper)[0],0,'ignore changes from an old round')
    for(let stage=1;stage<=6;stage++){
      host.request('pet',{round:1,pet:stage})
      assert.deepEqual(pets(helper),[stage,undefined,undefined,undefined])
      now+=1300
    }
    helper.request('pet',{pet:0,round:1})
    assert.deepEqual(pets(host),[6,0,undefined,undefined])
    for(const phone of [helper,legacy,bad,host])phone.request('leave')
    assert.equal(runs.status().length,0)
    console.log('PASS optional crew pets, all stages, legacy seats, validation, removal and stale change rejection')
  }
  const gate=[1.25,.75,-1.5]
  for(let level=1;level<=20;level++){
    const host=connect('求援'),guest=connect('支援')
    // Include both a full-star legacy save and a brand-new zero-star run.
    host.request('create',{...bossGate,entry:{...entry,level,bits:(level%2?'f':'0').repeat(30),keys:3}})
    const code=host.latest().code
    for(const legacy of [assist,{...bossGate,bossGate:undefined}]){
      const old=connect('舊客端')
      old.request('join',{...legacy,code})
      expectError(old,true)
    }
    guest.request('join',{...bossGate,code})
    host.request('start')
    ready(host,guest)
    const max=guardians[level]*2
    assert.equal(guest.latest().bossHP,max)
    assert.equal(guest.latest().bossGate,true)
    assert.equal(guest.latest().gate,undefined)
    const hit={round:1,index:-1,n:1,gate}
    const win={round:1,points:1000,pos:gate}
    host.request('hit',hit)
    guest.request('win',win)
    assert(!guest.latest('hit'),'even 120 stars cannot bypass the third key')
    guest.request('take',{round:1,kind:'key',index:2})
    host.request('win',win)
    assert.equal(guest.latest().phase,'play','keys alone must not win')
    for(let n=1;n<max;n++){
      now+=20
      host.request('hit',{...hit,n})
    }
    assert.equal(guest.latest('hit').hp,1)
    for(const bad of [undefined,[0,-1,0],[0,20,0],[0,0,90],[0,0],['0',0,0]]){
      guest.request('hit',{...hit,gate:bad})
      guest.request('win',win)
      assert.equal(guest.latest('hit').hp,1)
      assert.equal(guest.latest().phase,'play')
    }
    guest.request('hit',hit)
    host.request('hit',{...hit,n:max,gate:[2,0,3]})
    for(const c of [host,guest]){
      assert.equal(c.latest('hit').hp,0)
      assert.deepEqual(c.latest('hit').gate,gate,'a second shot cannot move the passage')
      c.request('sync')
      assert.deepEqual(c.latest().gate,gate)
    }
    for(const pos of [undefined,[1.25,0,-1.5],[2,.75,-1.5],[1.25,.75,-1.1]]){
      guest.request('win',{...win,pos})
      assert.equal(guest.latest().phase,'play','only the new passage counts')
    }
    if(level===20){
      for(const c of [guest,host])c.request('out',{round:1})
      host.request('retry',{round:1})
      ready(host,guest)
      assert.equal(guest.latest().bossHP,max)
      assert.equal(guest.latest().gate,undefined)
      guest.request('win',{...win,round:2})
      assert.equal(guest.latest().phase,'play')
    }else{
      guest.request('win',win)
      assert.equal(host.latest().won,true)
      assert.deepEqual(host.latest().gate,gate)
    }
    guest.request('leave');host.request('leave')
    tick(2100)
  }
  const resumedHost=connect('接續'),resumedGuest=connect('訪客')
  resumedHost.request('create',{...bossGate,entry:{...entry,keys:7,gate}})
  resumedGuest.request('join',{...bossGate,code:resumedHost.latest().code})
  resumedHost.request('start')
  ready(resumedHost,resumedGuest)
  assert.equal(resumedGuest.latest().bossHP,0)
  assert.deepEqual(resumedGuest.latest().gate,gate)
  resumedGuest.request('win',{round:1,points:1000,pos:gate})
  assert.equal(resumedHost.latest().won,true)
  resumedGuest.request('leave');resumedHost.request('leave')
  assert.equal(runs.status().length,0)
  console.log('PASS all 20 assists: keys before boss, one grounded gate, stale/duplicate hits, retries, resumes and guest exit')
}
test().catch(err=>{console.error(err);process.exitCode=1})
