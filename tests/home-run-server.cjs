// node tests/home-run-server.cjs
// Exercise the real controller and room state machine offline with fake links
// and a manual clock. No production broker, identity or player data is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const read=file=>fs.readFileSync(require.resolve('../server/'+file),'utf8')

async function test(){
  let now=100000,random=0,id=0
  const timers=[],intervals=[]
  const tick=ms=>{
    now+=ms
    for(const t of timers)if(t.at<=now&&!t.done){t.done=true;t.fn()}
    intervals[0]()
  }
  const window={
    Arena:{keys:async()=>({}),random:()=>String(++id),enc:new TextEncoder(),dec:new TextDecoder()},
    siegeDesk:{leave(){}},colorDesk:{handle(){throw Error('run link reused for another mode')}}
  }
  const context=vm.createContext({
    window,console,performance,Date:{now:()=>now},
    crypto:{subtle:{importKey:async()=>({}),sign:async()=>new ArrayBuffer(0)},getRandomValues(a){a[0]=random++;return a}},
    setTimeout(fn,delay){timers.push({fn,at:now+delay})},setInterval(fn){intervals.push(fn)}
  })
  vm.runInContext(read('home-run.js'),context)
  const controller=read('controller.js')
    .replace('  brokers.forEach((_,i)=>mqtt(i));','  window.harness={links,handle,detach,runs};')
    .replace('  refill(0);','  spare={code:"1000",api:{},pulse:Date.now()};')
    .replace('    discardStale();refill();','')
    .replace('    if(++serial%2===0&&!scheduled)announce();','')
  vm.runInContext(controller,context)
  await window.startDesk(null,[],2,null)
  const {links,handle,detach,runs}=window.harness
  function connect(name){
    const c={
      id:'test'+(++id),challenge:'ticket'+id,since:now,count:0,bytes:0,last:now,
      offers:0,log:[],close(){this.closed=true},direct:()=>false,
      negotiate:async function(){this.offers++},
      send(data,motion){this.log.push({...JSON.parse(data),motion:!!motion})},
      request(op,params={}){
        this.last=now
        handle(this,JSON.stringify({run:this.challenge,name,op,...params}))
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
  a.request('ready',{round});a.request('ready',{round})
  b.request('ready',{round:round+1})
  d.request('ready',{round});e.request('ready',{round})
  assert.equal(d.latest().phase,'loading')
  b.request('ready',{round})
  assert.equal(a.latest().phase,'play')
  assert.equal(a.latest().elapsed,0)
  assert.equal(a.latest().action,'start')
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
  b.request('kill',{round,index:14})
  b.request('kill',{round,index:13})
  a.request('kill',{round,index:13})
  assert.equal(d.log.filter(m=>m.type==='kill').length,1)
  assert.equal(d.latest('kill').id,bid)
  d.request('sync');assert.deepEqual(d.latest().killed,[13])
  d.request('out',{round})
  assert.equal(b.latest('out').id,d.latest().me)
  d.request('win',{round,points:5000})
  b.request('win',{round,points:5001})
  assert.equal(b.latest().phase,'play')
  b.request('win',{round,points:4600})
  a.request('win',{round,points:5000})
  for(const c of [a,b,d,e]){
    const result=c.latest()
    assert.deepEqual([result.phase,result.won,result.winner,result.points],['result',true,bid,4600])
  }
  a.request('retry',{round})
  assert.equal(a.latest().action,'retry')
  assert.equal(a.latest().level,19)
  assert.deepEqual(a.latest().killed,[])
  assert.deepEqual(a.latest().out,[])
  ready(a,b,d,e)
  b.request('win',{round,points:4600})
  assert.equal(a.latest().phase,'play')
  b.request('win',{round:round+1,points:3000})
  a.request('next')
  assert.equal(a.latest().level,1)
  assert.equal(a.latest().action,'next')
  ready(a,b,d,e)
  a.request('leave')
  assert.equal(d.latest().host,bid)
  for(const c of [b,d,e])c.request('out',{round:round+2})
  assert.equal(b.latest().won,false)
  b.request('retry')
  assert.equal(b.latest().phase,'result')
  b.request('next')
  assert.equal(b.latest().action,'reset')
  ready(b,d,e)
  b.request('out',{round:round+3})
  d.request('leave');detach(e,true)
  assert.equal(b.latest().won,false)
  b.request('lobby')
  assert.equal(b.latest().phase,'lobby')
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
  console.log('PASS adventure desk, private room limits, ready barrier, ordered motion, shared kills, team win/loss, replay, migration and timeouts')
}
test().catch(err=>{console.error(err);process.exitCode=1})
