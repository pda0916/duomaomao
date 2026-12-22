// Offline, deterministic congestion on both the phone and the shared server sockets.
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const read=name=>fs.readFileSync(__dirname+"/../"+name,"utf8");
function section(source,start,end){
  const a=source.indexOf(start),b=source.indexOf(end,a+1);
  assert.ok(a>=0&&b>a,start);
  return source.slice(a,b);
}
function clock(){
  let now=1000,id=0;
  const timers=new Map();
  return {
    performance:{now:()=>now},
    setTimeout(fn,delay){timers.set(++id,{fn,time:now+delay});return id},
    clearTimeout(id){timers.delete(id)},
    advance(ms){
      const until=now+ms;
      while(timers.size){
        const [key,t]=[...timers].sort((a,b)=>a[1].time-b[1].time)[0];
        if(t.time>until)break;
        timers.delete(key);now=t.time;t.fn();
      }
      now=until;
    },
    pending:()=>timers.size
  };
}
function phone(){
  const src=read("index.html"),sent=[],time=clock();
  const ws={_mpReady:true,readyState:1,bufferedAmount:0};
  const link={via:ws,direct:()=>true,dc:{bufferedAmount:0},motion:{bufferedAmount:3000},
    send:(msg,motion)=>sent.push({msg,motion})};
  let snapshots=0;
  const api=vm.runInNewContext([
    section(src,"function pcReadySocket(","async function pcBegin("),
    section(src,"function pcSend(msg,","function pcReceive("),
    section(src,"function mpPaintDelay(","function applyPaintData("),
    "const mpSend=pcSend; ({pcSend,mpSendPaint,paintParts,mp})"
  ].join("\n"),{
    ...time,mp:{welcomed:true,phase:"seekPhase"},G:{multi:true,mpRole:"hider"},
    pcSession:{link},mpDiscSockets:{},pcDirectory:null,pcKeepsRoom:()=>false,
    duel:null,mpPaintAcc:-Infinity,paintParts:{head:"red"},
    mpPaintSnapshot:parts=>{snapshots++;return {...parts}},
    mpMotion:x=>x,mpEnvelope:x=>x,mpEncodePlay:x=>x
  });
  api.mpSendPaint();
  api.paintParts.head="blue";api.mpSendPaint();
  assert.equal(time.pending(),1);
  assert.equal(snapshots,0);
  api.pcSend({type:"state"});api.pcSend({type:"state"},true);
  api.pcSend({type:"battleSwing"});api.pcSend({type:"battleThrow"});
  assert.deepEqual(sent.map(p=>p.motion),[true,false,false,false]);
  link.motion.bufferedAmount=0;
  time.advance(80);
  assert.equal(snapshots,1);assert.equal(sent.at(-1).msg.parts.head,"blue");
  link.direct=()=>false;ws.bufferedAmount=40000;
  api.paintParts.body="green";api.mpSendPaint();
  time.advance(1299);assert.equal(snapshots,1);
  time.advance(1);assert.equal(snapshots,2);
  assert.equal(sent.at(-1).msg.parts.body,"green");
  ws._mpReady=false;api.paintParts.body="purple";api.mpSendPaint();
  time.advance(1700);assert.equal(snapshots,2);
  ws._mpReady=true;ws.bufferedAmount=0;time.advance(250);
  assert.equal(sent.at(-1).msg.parts.body,"purple");
  ws.bufferedAmount=0;link.queued=2;
  api.mpSendPaint();time.advance(700);api.mp.phase="lobby";time.advance(80);
  assert.equal(snapshots,3);assert.equal(time.pending(),0);
}
function desk(){
  const src=read("server/controller.js"),time=clock(),out=[];
  const api=vm.runInNewContext(section(src,"const send=(ws,topic,bytes)","function stats()")+
    "\n({send,sendLobby})",{
      ...time,root:"",A:{publish(ws,topic){out.push([ws.id,topic]);return true}}
    });
  const busy={_mpReady:true,readyState:1,bufferedAmount:20000,id:0};
  const clear={...busy,id:1,bufferedAmount:0},payload=new Uint8Array(20000);
  api.sendLobby(busy,"rooms",payload);
  api.sendLobby(busy,"text/all",payload);
  api.sendLobby(clear,"rooms",payload);
  for(const kind of ["motion","shot","damage","power"])api.send(busy,kind,payload);
  assert.deepEqual(out,[[1,"rooms"],[0,"motion"],[0,"shot"],[0,"damage"],[0,"power"]]);
  time.advance(288);assert.equal(out.length,5);
  time.advance(32);assert.deepEqual(out.at(-1),[0,"rooms"]);
  busy.bufferedAmount=0;time.advance(32);
  assert.deepEqual(out.at(-1),[0,"text/all"]);assert.equal(time.pending(),0);
  busy.bufferedAmount=50000;
  api.sendLobby(busy,"history",payload);time.advance(1216);
  assert.deepEqual(out.at(-1),[0,"history"]);
  for(let i=0;i<200;i++)api.sendLobby(busy,"portrait",payload);
  assert.ok(busy._lobbyQueue.bytes<=512000);assert.equal(time.pending(),1);
  busy._mpReady=false;time.advance(32);
  assert.equal(time.pending(),0);assert.equal(out.length,8);
}
phone();desk();
console.log("PASS motion/action priority, paint coalescing, per-route lobby pacing, fair drain, cleanup");
