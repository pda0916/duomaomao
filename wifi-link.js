// Single-use Wi-Fi invites. Only encrypted setup messages use the lobby's MQTT
// brokers. Each peer closes these short-lived sockets before the game starts.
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
    if(expires<Date.now()-5000)throw Error("邀請已過期，請房主重新邀請。");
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

  function open(ticket,host,receive,fail,waiting){
    const root="duomaomao/pda0916/wifi/"+ticket.id+"/";
    const inbox=root+(host?"host":"guest"),outbox=root+(host?"guest":"host");
    const raw=Uint8Array.from(ticket.secret.match(/../g),s=>parseInt(s,16));
    const key=crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"]);
    const sockets=new Set();
    const slow=setTimeout(waiting,9000);
    let closed=false,packet=null,sequence=0;
    function publish(ws){
      if(!closed&&packet)Arena.publish(ws,outbox,packet);
    }
    async function send(text){
      const n=++sequence;
      try{
        const iv=crypto.getRandomValues(new Uint8Array(12));
        const sealed=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(outbox)},await key,enc.encode(text));
        if(closed||sequence!==n)return;
        packet=new Uint8Array(iv.length+sealed.byteLength);
        packet.set(iv);packet.set(new Uint8Array(sealed),iv.length);
        sockets.forEach(publish);
      }catch{if(!closed)fail()}
    }
    async function unpack(bytes){
      if(closed||bytes.length<29||bytes.length>2048)return;
      let text;
      try{
        const data=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12),additionalData:enc.encode(inbox)},await key,bytes.slice(12));
        text=dec.decode(data);
      }catch{return}
      if(!closed){clearTimeout(slow);receive(text)}
    }
    function connect(url){
      if(closed)return;
      let ws,buffer=new Uint8Array(0);
      try{ws=new WebSocket(url,"mqtt")}catch{return}
      sockets.add(ws);
      ws.binaryType="arraybuffer";
      ws.onopen=()=>ws.send(mqttPacket(0x10,mqttStr("MQTT").concat([4,2,0,30],mqttStr("wifi-"+Arena.random().slice(0,16)))));
      ws.onmessage=event=>{
        const chunk=new Uint8Array(event.data);
        if(buffer.length+chunk.length>16384){ws.close();return}
        if(buffer.length){
          const joined=new Uint8Array(buffer.length+chunk.length);
          joined.set(buffer);joined.set(chunk,buffer.length);buffer=joined;
        }else buffer=chunk;
        while(buffer.length>=2){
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
            if(body[1]!==0){ws.close();return}
            ws.send(mqttPacket(0x82,[0,1].concat(mqttStr(inbox),[0])));
            ws._mpReady=true;if(host)clearTimeout(slow);publish(ws);
          }else if(type===0x30){
            const end=2+(body[0]<<8)+body[1];
            if(end<body.length&&dec.decode(body.subarray(2,end))===inbox)unpack(body.subarray(end));
          }
        }
      };
      ws.onclose=()=>sockets.delete(ws);
    }
    function reconnect(){
      for(const url of MP_BROKERS)if(![...sockets].some(ws=>ws.url===url&&ws.readyState<=1))connect(url);
    }
    // No retained messages. A guest retries while the host switches back from LINE.
    reconnect();
    const retry=host?null:setInterval(()=>sockets.forEach(publish),1500);
    const keep=setInterval(()=>{
      reconnect();
      for(const ws of sockets)if(ws.readyState===1)ws.send(new Uint8Array([0xc0,0]));
    },12000);
    const resume=()=>{if(!document.hidden)reconnect()};
    document.addEventListener("visibilitychange",resume);
    return {send,close(){
      closed=true;packet=null;clearTimeout(slow);clearInterval(keep);clearInterval(retry);
      document.removeEventListener("visibilitychange",resume);
      for(const ws of sockets){
        ws.onopen=ws.onmessage=ws.onclose=null;
        // End the broker session before closing the underlying WebSocket.
        if(ws.readyState===1&&ws._mpReady)ws.send(new Uint8Array([0xe0,0]));
        ws.close();
      }
      sockets.clear();
    }};
  }
  return {create,parse,take,open};
})();
