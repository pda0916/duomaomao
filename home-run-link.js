// A co-op run owns a single Arena link, never the shared MQTT sockets.
// The lobby continues to route the private inbox while its UI is hidden.
(() => {
  "use strict";
  if(window.RunLink)return;
  let current=null;

  function connect(onPacket,onClose){
    current?.close();
    const net=window.campaignTransport;
    const start=Date.now();
    const s={link:null,topic:"",challenge:"",close};
    current=s;
    let intro,opening=false,first=null,joined=false,loading=false;
    let retryAt=0,lastReply=start,lastPing=start,lastTick=start,probeUntil=0,beats=0;
    const waiting=[];
    const timer=setInterval(tick,500);
    net.sync();
    tick();
    return {send,close,direct:()=>!!s.link?.direct()&&s===current};

    function send(obj,motion=false){
      if(current!==s)return false;
      if(obj.op==="leave"){close();return true}
      if(!joined&&(obj.op==="create"||obj.op==="join")){
        if(first)return false;
        first=obj;
        if(s.challenge)request();
      }else if(!s.challenge){
        // Never replay old movement inputs when the handshake completes.
        if(motion||waiting.length>=8)return false;
        waiting.push(obj);
      }else transmit(obj,motion);
      return true;
    }
    function transmit(obj,motion=false){
      s.link.send(JSON.stringify({...obj,run:s.challenge}),motion);
    }
    function request(){
      retryAt=Date.now()+1500;
      if(!s.challenge)s.link.route(intro);
      else if(first){
        if(first.prepare){
          Object.assign(first,first.prepare(net.directory()));
          delete first.prepare;
        }
        transmit(first);
      }
    }
    function close(reason){
      if(current!==s)return;
      current=null;
      clearInterval(timer);
      if(s.challenge){
        const bye=JSON.stringify({op:"leave",run:s.challenge});
        if(s.link.direct())s.link.send(bye);
        // The Direct channel may close before its send queue drains.
        // The encrypted relay is independent and the server deduplicates leave.
        s.link.relay(bye);
      }
      s.link?.close();
      net.sync();
      if(reason)onClose(reason);
    }
    function deliver(raw){
      if(current!==s||typeof raw!=="string")return;
      let m;
      try{m=JSON.parse(raw)}catch{return}
      if(!m||typeof m!=="object")return;
      if(m.challenge){
        if(s.challenge)return;
        s.challenge=m.challenge;
        net.sync();
        request();
        for(const obj of waiting)transmit(obj);
        waiting.length=0;
        return;
      }
      if(!s.challenge)return;
      if(m.type==="room"||m.type==="pong"){
        lastReply=Date.now();
        if(m.type==="pong")return;
        if(!joined)lastPing=lastTick=lastReply;
        first=null;
        joined=true;
        loading=m.phase==="loading";
      }
      if(m.type==="error")first=null;
      onPacket(m);
      if(m.type==="error"&&m.fatal)close();
    }
    async function begin(dir){
      opening=true;
      try{
        const local=await Arena.keys(),key=await Arena.derive(local,dir.pub);
        if(current!==s||net.directory()?.pub!==dir.pub)return;
        const id=net.inbox().slice(-33,-1)+"/"+Arena.random();
        s.topic=Arena.root+"out/"+id;
        intro=new Uint8Array([254,...Arena.enc.encode(local.pub)]);
        s.link=new Arena.Link(false,id,key,(bytes,motion)=>{
          const ws=net.socket(s);
          if(ws&&(!motion||ws.bufferedAmount<32000))Arena.publish(ws,Arena.root+"in/"+id,bytes);
        },deliver);
        s.link.via=dir.ws;
        request();
      }catch{close("無法建立冒險連線，請重新開啟遊戲。")}
      finally{opening=false}
    }
    function rotate(){
      const paths=(net.sockets?.()||[]).filter(ws=>ws?._mpReady&&ws.readyState===1);
      if(paths.length)s.link.via=paths[(paths.indexOf(s.link.via)+1)%paths.length];
    }
    function tick(){
      if(current!==s)return;
      const now=Date.now();
      if(!joined){
        if(now-start>18000){close("冒險伺服器暫時無法連線，請稍後再試。");return}
        if(!s.link){
          const dir=net.directory();
          if(!opening&&dir&&now-dir.at<10500&&net.inbox()&&window.Arena)begin(dir);
        }else if(now>=retryAt&&(!s.challenge||first)){
          rotate();
          request();
        }
        return;
      }
      // A suspended mobile tab may wake with a queued reply. Give it one
      // probe before declaring the seat lost, even after a long load.
      if(now-lastTick>4000)probeUntil=now+3000;
      lastTick=now;
      const silence=now-lastReply;
      if(silence>(loading?22000:12000)&&now>=probeUntil){
        close("冒險連線中斷，請重新加入房間。");
        return;
      }
      if(silence>4400&&now>=retryAt){
        retryAt=now+2100;
        if(s.link.direct())s.link.resetRTC();
        rotate();
        transmit({op:"sync"});
        lastPing=now;beats=0;
      }
      if(now-lastPing>=3000){
        lastPing=now;
        // MQTT delivers at most once. Replace every third ping with a
        // snapshot request to recover missed lobby, ready or finish events.
        transmit({op:++beats%3===0?"sync":"ping"});
      }
    }
  }
  window.RunLink={
    connect,
    get connecting(){return !!current&&!current.challenge},
    get topic(){return current?.topic},
    receive(bytes,ws){current?.link?.receive(bytes,ws)}
  };
})();
