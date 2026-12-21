// 同一份傳輸層供網頁和 Windows 房間服務使用。中繼只負責轉送，無權決定房主或比分。
window.Arena = (()=>{
  "use strict";
  const signingKey={"kty":"EC","x":"PUwK5lPZ-ctZFczGibrQxIPydKXP2XWkIkVuXO8a9AI","y":"eKmMxiTAeoa29Tf-OuKdwjPW5KrfoXb8eWFto6Npoe0","crv":"P-256"};
  const root="duomaomao/pda0916/pc1/"+signingKey.x.slice(0,12)+"/";
  const enc=new TextEncoder(),dec=new TextDecoder(),curve={name:"ECDH",namedCurve:"P-256"};
  const signature={name:"ECDSA",hash:"SHA-256"};
  const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
  let verifier;
  async function verify({content,sig}){
    if(typeof content!=="string"||content.length>300000||typeof sig!=="string"||sig.length!==88)return;
    verifier??=crypto.subtle.importKey("jwk",signingKey,{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
    if(await crypto.subtle.verify(signature,await verifier,unbase(sig),enc.encode(content)))return JSON.parse(content);
  }
  function unbase(text){return Uint8Array.from(atob(text),c=>c.charCodeAt(0))}
  function base(raw){return btoa(String.fromCharCode(...new Uint8Array(raw)))}
  async function keys(){
    const kp=await crypto.subtle.generateKey(curve,false,["deriveKey"]);
    return {secret:kp.privateKey,pub:base(await crypto.subtle.exportKey("raw",kp.publicKey))};
  }
  async function derive(local,pub){
    const remote=await crypto.subtle.importKey("raw",unbase(pub),curve,false,[]);
    return crypto.subtle.deriveKey({name:"ECDH",public:remote},local.secret,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  }
  function publish(ws,topic,bytes){
    if(!ws||ws.readyState!==1||!ws._mpReady||ws.bufferedAmount>512000)return false;
    const t=enc.encode(topic),len=t.length+2+bytes.length,header=[48];
    let n=len;
    do{const digit=n%128;n=Math.floor(n/128);header.push(digit+(n?128:0))}while(n);
    header.push(t.length>>8,t.length&255);
    const a=new Uint8Array(header.length+t.length+bytes.length);
    a.set(header);a.set(t,header.length);a.set(bytes,header.length+t.length);
    try{ws.send(a);return true}catch{return false}
  }
  // Only a verified directory may supply the per-boot ECDH key. Authenticate direction,
  // connection and sequence number, including when switching between brokers.
  class Link{
    constructor(server,id,key,route,deliver){
      Object.assign(this,{server,id,key,route,deliver,seq:0,high:0,seen:new Set(),waiting:new Map(),last:Date.now()});
      this.inbound=this.outbound=Promise.resolve();
      this.aad=enc.encode(root+id);
    }
    send(payload,motion=false){
      if(this.closed)return;
      if(this.direct()&&(payload.byteLength||payload.length)<15000){
        const dc=motion&&this.motion?.readyState==="open"?this.motion:this.dc;
        if(motion&&dc.bufferedAmount>4096){
          // Don't append stale positions to a blocked channel. If it stays
          // blocked, let the relay carry fresh samples at most ten times/s.
          const now=Date.now();
          this.retryMotionAt??=now+150;
          if(now>=this.retryMotionAt){
            this.retryMotionAt=now+100;
            this.relay(payload,true);
          }
          return;
        }
        if(motion)this.retryMotionAt=null;
        if(dc.bufferedAmount<64000)try{dc.send(payload);return}catch{}
      }
      this.relay(payload,motion);
    }
    direct(){
      const state=this.pc?.connectionState;
      return this.dc?.readyState==="open"&&state!=="disconnected"&&state!=="failed"&&state!=="closed";
    }
    relay(data,motion=false){
      if(this.closed||motion&&this.queued>4)return;
      const bytes=typeof data==="string"?enc.encode(data):new Uint8Array(data);
      if(bytes.byteLength>1500000)return;
      this.queued=(this.queued||0)+1;
      const seq=++this.seq;
      this.outbound=this.outbound.then(async()=>{
        const count=Math.max(1,Math.ceil(bytes.length/44000));
        for(let i=0;i<count;i++){
          const iv=crypto.getRandomValues(new Uint8Array(12));
          const chunk=bytes.subarray(i*44000,(i+1)*44000);
          const raw=new Uint8Array(7+chunk.length);
          new DataView(raw.buffer).setUint32(0,seq);
          raw[4]=i;raw[5]=count;raw[6]=typeof data==="string"?1:0;raw.set(chunk,7);
          iv[0]=iv[0]&127|(this.server?128:0);
          const box=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:this.aad},this.key,raw);
          const packet=new Uint8Array(12+box.byteLength);
          packet.set(iv);packet.set(new Uint8Array(box),12);
          this.route(packet,motion);
        }
      }).catch(()=>{}).finally(()=>this.queued--);
    }
    receive(packet,via){
      if(this.closed||packet.length<35||packet.length>44100||!!(packet[0]&128)===this.server)return;
      this.inbound=this.inbound.then(async()=>{
        const body=await crypto.subtle.decrypt({name:"AES-GCM",iv:packet.subarray(0,12),additionalData:this.aad},this.key,packet.subarray(12));
        const seq=new DataView(body).getUint32(0),raw=new Uint8Array(body);
        if(this.closed||seq+128<this.high||this.seen.has(seq))return;
        const i=raw[4],n=raw[5];
        if(i>=n||n>35)return;
        let bytes=raw.subarray(7);
        if(n>1){
          if(!this.waiting.has(seq)){
            if(this.waiting.size>=4)this.waiting.delete(this.waiting.keys().next().value);
            this.waiting.set(seq,new Array(n).fill(null));
          }
          const parts=this.waiting.get(seq);parts[i]=bytes;
          if(parts.some(v=>!v))return;
          this.waiting.delete(seq);
          bytes=new Uint8Array(parts.reduce((a,b)=>a+b.length,0));
          let off=0;for(const p of parts){bytes.set(p,off);off+=p.length}
        }
        this.high=Math.max(this.high,seq);this.seen.add(seq);
        if(this.seen.size>160)for(const j of this.seen)if(j+128<this.high)this.seen.delete(j);
        // Late packets from an old broker must not switch the return route back.
        if(seq===this.high)this.via=via;
        this.last=Date.now();
        this.accept(raw[6]?dec.decode(bytes):bytes);
      }).catch(()=>{});
    }
    accept(data){
      if(this.closed)return;
      if(typeof data==="string"&&data.startsWith('{"rtc":')){
        const {rtc,sdp}=JSON.parse(data);
        if(typeof sdp==="string"&&sdp.length<16000)this.negotiate(rtc,sdp).catch(()=>this.resetRTC());
        return;
      }
      this.deliver(data);
    }
    bind(dc){
      const motion=dc.label==="moves";
      if((!motion&&dc.label!=="game")||this.closed){dc.close();return}
      this[motion?"motion":"dc"]=dc;dc.binaryType="arraybuffer";
      dc.onmessage=e=>{
        const d=typeof e.data==="string"?e.data:new Uint8Array(e.data);
        if(d.length>16384||this.closed||dc!==(motion?this.motion:this.dc))return;
        this.last=Date.now();
        try{this.accept(d)}catch{}
      };
    }
    async negotiate(type,sdp){
      if(this.closed||typeof RTCPeerConnection==="undefined")return;
      if(this.server&&type==="answer"){
        if(this.pc?.signalingState==="have-local-offer")await this.pc.setRemoteDescription({type,sdp});
        return;
      }
      if(this.server?type!=="start":type!=="offer")return;
      this.resetRTC();
      const pc=this.pc=new RTCPeerConnection({iceServers:[{urls:["stun:stun.l.google.com:19302","stun:stun1.l.google.com:19302"]}]});
      pc.onconnectionstatechange=()=>{if(pc===this.pc&&pc.connectionState==="failed")this.resetRTC()};
      if(this.server){
        this.bind(pc.createDataChannel("game"));
        this.bind(pc.createDataChannel("moves",{ordered:false,maxRetransmits:0}));
        await pc.setLocalDescription(await pc.createOffer());
      }else{
        pc.ondatachannel=e=>{if(pc===this.pc)this.bind(e.channel)};
        await pc.setRemoteDescription({type,sdp});
        await pc.setLocalDescription(await pc.createAnswer());
      }
      if(pc.iceGatheringState!=="complete")await new Promise(done=>{
        const timer=setTimeout(done,1700);
        pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==="complete"){clearTimeout(timer);done()}};
      });
      if(this.pc===pc&&!this.closed)this.relay(JSON.stringify({rtc:this.server?"offer":"answer",sdp:pc.localDescription.sdp}));
    }
    resetRTC(){
      const pc=this.pc;
      this.pc=this.dc=this.motion=null;
      this.retryMotionAt=null;
      if(pc)pc.close();
    }
    close(){this.closed=true;this.resetRTC();this.waiting.clear()}
  }
  return {signingKey,root,enc,dec,signature,random,verify,keys,base,derive,publish,Link};
})();
