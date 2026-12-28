// Single-use Wi-Fi invites and room discovery share MQTT framing only.
// Each session has independent topics, sockets, keys and cancellation.
window.WifiLink=(()=>{
  "use strict";
  const enc=new TextEncoder(),dec=new TextDecoder();
  function create(id,expires){
    const secret=Arena.random();
    const url=new URL(location.pathname,location.origin);
    url.searchParams.set("wifi","1");
    url.searchParams.set("v",MP_VERSION);
    url.searchParams.set("join","1");
    // Keep the key out of HTTP requests, link previews and MQTT topics.
    url.hash="invite="+id+"."+expires+"."+secret;
    return {id,expires,secret,url:url.href};
  }
  // In-app scans consume only our own invitations. Never navigate to a scanned URL.
  function parse(text){
    const invalid=()=>{throw Error("邀請連結不完整，請房主重新邀請。")};
    let url;
    try{url=new URL(text)}catch{invalid()}
    const gamePath=path=>path.replace(/\/index\.html$/,"/");
    if(url.origin!==location.origin||url.username||url.password||
       gamePath(url.pathname)!==gamePath(location.pathname)||url.searchParams.has("room")||
       url.searchParams.get("wifi")!=="1"||url.searchParams.get("join")!=="1")invalid();
    const match=/^#invite=([a-f0-9]{20})\.(\d{13})\.([a-f0-9]{32})$/.exec(url.hash);
    if(!match)invalid();
    const [,id,until,secret]=match,expires=Number(until);
    if(Date.now()>=expires)throw Error("邀請已過期，請房主重新邀請。");
    return {id,expires,secret};
  }
  function take(){
    const url=new URL(location.href);
    if(url.searchParams.get("wifi")!=="1"||(!url.hash.startsWith("#invite=")&&!url.searchParams.has("join")))return;
    const original=url.href;
    url.hash="";url.searchParams.delete("join");
    try{history.replaceState(history.state,"",url.href)}catch{}
    return parse(original);
  }

  function brokers(topics,receive,ready,onStatus){
    const sockets=new Map();
    let closed=false,connected;
    function status(){
      if(closed||!onStatus)return;
      const online=[...sockets.values()].some(ws=>ws._mpReady&&ws.readyState===1);
      if(online!==connected){connected=online;onStatus(online)}
    }
    function connect(url){
      if(closed||sockets.has(url))return;
      let ws,buffer=new Uint8Array(0);
      try{ws=new WebSocket(url,"mqtt")}catch{status();return}
      sockets.set(url,ws);
      ws._lastRx=Date.now();
      ws.binaryType="arraybuffer";
      ws.onopen=()=>ws.send(mqttPacket(0x10,mqttStr("MQTT").concat([4,2,0,30],mqttStr("wifi-"+Arena.random().slice(0,16)))));
      ws.onmessage=event=>{
        ws._lastRx=Date.now();
        const chunk=new Uint8Array(event.data);
        if(buffer.length+chunk.length>16384){ws.close();return}
        if(buffer.length){
          const joined=new Uint8Array(buffer.length+chunk.length);
          joined.set(buffer);joined.set(chunk,buffer.length);buffer=joined;
        }else buffer=chunk;
        while(!closed&&buffer.length>=2){
          let pos=1,length=0,scale=1,digit;
          do{
            if(pos>=buffer.length)return;
            if(pos>4){ws.close();return}
            digit=buffer[pos++];length+=(digit&127)*scale;scale*=128;
          }while(digit&128);
          if(length>4096){ws.close();return}
          if(buffer.length<pos+length)return;
          const type=buffer[0],body=buffer.subarray(pos,pos+length);
          buffer=buffer.subarray(pos+length);
          if(type===0x20){
            if(ws._mpReady||body[1]!==0){ws.close();return}
            const list=[0,1];
            for(const topic of topics)list.push(...mqttStr(topic),0);
            ws.send(mqttPacket(0x82,list));
            ws._mpReady=true;ready(ws);status();
          }else if(type===0x90&&body.subarray(2).includes(128)){
            ws.close();return;
          }else if(type===0x30&&ws._mpReady){
            const end=2+(body[0]<<8)+body[1];
            if(end<body.length){
              const topic=dec.decode(body.subarray(2,end));
              if(topics.includes(topic))receive(topic,body.subarray(end));
            }
          }
        }
      };
      ws.onclose=()=>{sockets.delete(url);status()};
    }
    function reconnect(){
      for(const url of MP_BROKERS)connect(url);
    }
    reconnect();
    const keep=setInterval(()=>{
      reconnect();
      for(const ws of sockets.values()){
        if(Date.now()-ws._lastRx>(ws._mpReady?40000:12000))ws.close();
        else if(ws.readyState===1&&ws._mpReady)ws.send(new Uint8Array([0xc0,0]));
      }
    },12000);
    const resume=()=>{if(!document.hidden)reconnect()};
    document.addEventListener("visibilitychange",resume);
    return {publish:(topic,packet)=>sockets.forEach(ws=>Arena.publish(ws,topic,packet)),close(){
      closed=true;clearInterval(keep);
      document.removeEventListener("visibilitychange",resume);
      for(const ws of sockets.values()){
        ws.onopen=ws.onmessage=ws.onclose=null;
        // End the broker session before closing the underlying WebSocket.
        if(ws.readyState===1&&ws._mpReady)ws.send(new Uint8Array([0xe0,0]));
        ws.close();
      }
      sockets.clear();
    }};
  }

  async function seal(key,aad,bytes,prefix=new Uint8Array(0)){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(aad)},key,bytes);
    const packet=new Uint8Array(prefix.length+12+encrypted.byteLength);
    packet.set(prefix);packet.set(iv,prefix.length);packet.set(new Uint8Array(encrypted),prefix.length+12);
    return packet;
  }
  async function read(key,aad,packet){
    const data=await crypto.subtle.decrypt({name:"AES-GCM",iv:packet.subarray(0,12),
      additionalData:enc.encode(aad)},key,packet.subarray(12));
    return dec.decode(data);
  }
  function open(ticket,host,receive,fail,waiting){
    const root="duomaomao/pda0916/wifi/"+ticket.id+"/";
    const inbox=root+(host?"host":"guest"),outbox=root+(host?"guest":"host");
    const raw=Uint8Array.from(ticket.secret.match(/../g),s=>parseInt(s,16));
    const key=crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"]);
    const slow=setTimeout(waiting,9000);
    let closed=false,packet=null,sequence=0;
    const channel=brokers([inbox],unpack,ws=>{
      if(host)clearTimeout(slow);
      if(packet)Arena.publish(ws,outbox,packet);
    });
    async function send(text){
      const n=++sequence;
      try{
        const data=await seal(await key,outbox,enc.encode(text));
        if(closed||sequence!==n)return;
        packet=data;channel.publish(outbox,packet);
      }catch{if(!closed)fail()}
    }
    async function unpack(topic,bytes){
      if(closed||bytes.length<29||bytes.length>2048)return;
      let text;
      try{text=await read(await key,topic,bytes)}catch{return}
      if(!closed){clearTimeout(slow);receive(text)}
    }
    // No retained messages. A guest retries while the host switches back from LINE.
    const retry=host?null:setInterval(()=>{if(packet)channel.publish(outbox,packet)},1500);
    return {send,close(){
      closed=true;packet=null;clearTimeout(slow);clearInterval(retry);channel.close();
    }};
  }

  // No room list on the broker. Queries carry just an ephemeral sender ID,
  // uncompressed P-256 public key and random query ID. A private frame carries
  // the same sender header, a fresh IV and an authenticated encrypted message.
  // Discovery is not proof of LAN membership. Verify the direct WebRTC link
  // before exchanging any player details.
  function radar(host,{onPeer,onData,onStatus,adventure=false}){
    const root="duomaomao/pda0916/radar/"+MP_VERSION+(adventure?"/adventure/":"/"),ask=root+"ask";
    const id=Arena.random().slice(0,20),inbox=root+id;
    const peers=new Map(),maxPeers=24,maxBytes=2048,headerSize=20+65;
    let closed=false,channel,local,header,query,timer;
    function question(){
      const packet=new Uint8Array(headerSize+12);
      packet.set(header);
      crypto.getRandomValues(packet.subarray(headerSize));
      return packet;
    }
    function refresh(){
      if(closed||!channel)return;
      const now=Date.now();
      for(const [remote,peer] of peers){
        if(now-peer.last<30000)continue;
        clearTimeout(peer.retry);
        peers.delete(remote);
      }
      if(!host){
        query=question();
        channel.publish(ask,query);
      }
    }
    async function receive(topic,bytes){
      if(closed)return;
      const asking=topic===ask;
      if(asking?bytes.length!==headerSize+12:
        bytes.length<headerSize+29||bytes.length>headerSize+28+maxBytes)return;
      const remote=dec.decode(bytes.subarray(0,20));
      if(remote===id||!/^[a-f0-9]{20}$/.test(remote)||bytes[20]!==4)return;
      const pub=Arena.base(bytes.subarray(20,headerSize));
      let peer=peers.get(remote);
      if(!peer){
        if(peers.size>=maxPeers||host&&!asking)return;
        peer={pub,key:Arena.derive(local,pub),last:Date.now(),recent:[],pending:0,seq:0};
        peers.set(remote,peer);
      }
      // Pin each ID to one key and coalesce broker copies, not later queries.
      if(peer.pub!==pub||peer.pending>=4)return;
      const nonce=Arena.base(bytes.subarray(headerSize,headerSize+12));
      if(peer.recent.includes(nonce))return;
      peer.recent.push(nonce);
      if(peer.recent.length>12)peer.recent.shift();
      peer.pending++;
      let key,text;
      try{
        key=await peer.key;
        if(!asking)text=await read(key,inbox+remote+pub,bytes.subarray(headerSize));
      }catch{
        if(!key&&peers.get(remote)===peer)peers.delete(remote);
        return;
      }finally{peer.pending--}
      if(closed||peers.get(remote)!==peer)return;
      peer.last=Date.now();
      if(asking)onPeer?.(remote);
      else{
        clearTimeout(peer.retry);
        onData?.(remote,text);
      }
    }
    async function send(remote,text){
      const peer=peers.get(remote);
      if(closed||!peer||typeof text!=="string"||!text||text.length>maxBytes)return;
      const bytes=enc.encode(text);
      if(bytes.length>maxBytes)return;
      const seq=++peer.seq,topic=root+remote;
      clearTimeout(peer.retry);
      let packet;
      try{packet=await seal(await peer.key,topic+id+local.pub,bytes,header)}catch{return}
      if(closed||peers.get(remote)!==peer||seq!==peer.seq)return;
      channel.publish(topic,packet);
      // A single retry covers transient loss without retaining room data.
      peer.retry=setTimeout(()=>channel.publish(topic,packet),1500);
    }
    async function start(){
      const keys=await Arena.keys();
      if(closed)return;
      local=keys;
      header=new Uint8Array(headerSize);
      header.set(enc.encode(id));
      header.set(Uint8Array.from(atob(local.pub),c=>c.charCodeAt(0)),20);
      if(!host)query=question();
      channel=brokers(host?[ask,inbox]:[inbox],receive,ws=>{
        if(query)Arena.publish(ws,ask,query);
      },online=>{if(!closed)onStatus?.(online)});
      // A WebView may reject WebSocket construction synchronously. Its status
      // callback can already have closed this radar before brokers() returns.
      if(closed){channel.close();return}
      timer=setInterval(refresh,5000);
    }
    start().catch(()=>{if(!closed)onStatus?.(false)});
    return {send,refresh,close(){
      if(closed)return;
      closed=true;
      clearInterval(timer);
      for(const peer of peers.values())clearTimeout(peer.retry);
      peers.clear();
      channel?.close();
      local=header=query=null;
    }};
  }
  return {create,parse,take,open,radar};
})();
