// Cooperative HomeRun uses the same private Arena links as the other games.
// Phones run movement and detect contact. The desk owns membership, starts,
// pickup ownership, shared patrol removals and the team's exit requirements.
window.createRunDesk=function(options){
  "use strict";
  const {limit,busy,offer,drop,change}=options;
  const rooms=new Map(),maxPlayers=4;
  // Only require the bosses included with each generation of cached courses.
  const bosses={3:{},4:{5:10,10:20,15:30,19:50}};
  bosses[5]={...bosses[4],11:22,12:24,13:26,14:28,16:34,17:38,18:44};
  bosses[6]={...bosses[5],6:12,7:14,8:16,9:18};
  const armor={16:[5],17:[2,10],18:[1,7,12],19:[2,7,9,18]};
  // Match the zero-based r.items and r.pickups arrays for each course.
  const ammo=[0,3,3,3,3,3,4,4,4,4,5,5,5,5,5,5,5,5,6,5];
  // Rules 7 insert 時光奇旅 at 10. Older clients keep their original course
  // numbers, including the per-map armor and pickup indices.
  const lastLevel=rules=>rules>=7?20:19;
  const validHero=(r,hero)=>r.rules>=8&&int(hero,0,3);
  const artParts=["head","torso","armL","armR","legL","legR"];
  function validArt(art){
    if(!art||typeof art!=="object")return false;
    const hasHat=Object.hasOwn(art,"hat");
    return (!hasHat||typeof art.hat==="boolean")&&Object.keys(art).length===artParts.length+Number(hasHat)&&
      artParts.every(k=>typeof art[k]==="string"&&art[k].length<=95000&&
        (/^#[a-f0-9]{6}@[a-f0-9]{6}$/.test(art[k])||/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(art[k])))&&
      JSON.stringify(art).length<=360000;
  }
  function selectHero(p,hero){
    if(hero===p.hero)return;
    p.hero=hero;
    // Retain the high-water mark even if the player switches away and back.
    p.art=null;
  }
  const roamRules=9,doubleRules=10,guardianRules=11,trailRules=12,strongRules=13,gateRules=14,assistRules=15;
  const bossGateRules=16,keyCount=3;
  // Rules 14 clients can still have the original star-only course logic.
  // Negotiate in the lobby, then freeze the objective throughout loading,
  // play and result, including after a disconnect or a host transfer.
  function useKeys(r){
    return r.keyRoom&&[...r.people.values()].every(p=>p.keyCapable);
  }
  // Keep pre-trail rooms playable with their original pickup indices.
  const starGoal=r=>r.rules>=trailRules?120:r.rules>=doubleRules?20:10;
  const allKeys=r=>r.taken.has("key:0")&&r.taken.has("key:1")&&r.taken.has("key:2");
  const bossReady=r=>r.rules>=bossGateRules?allKeys(r):r.stars>=starGoal(r)*4/5;
  const roamBosses={5:12,10:18,15:24,20:30};
  const guardians=[0,24,26,28,30,34,36,38,40,42,46,48,50,52,54,60,62,64,68,72,80];
  const roamPatrols=[0,3,4,5,6,7,7,7,7,8,8,8,8,9,9,9,9,9,9,10,10];
  function courseLimits(rules,level){
    if(rules>=roamRules)return {
      bossHP:rules>=guardianRules?guardians[level]*(rules>=strongRules?2:1):roamBosses[level]||0,
      patrols:roamPatrols[level]*(rules>=doubleRules?2:1),ammo:6
    };
    // Rules 8 double only boss health. Older cached clients keep their own rooms.
    const multiplier=rules>=8?2:1;
    if(rules>=7&&level===10)return {bossHP:20*multiplier,patrols:12,ammo:5};
    const slot=rules>=7&&level>10?level-1:level;
    const bossHP=(bosses[Math.min(rules,6)][slot]||0)*multiplier;
    return {bossHP,patrols:slot+2,ammo:ammo[slot],armor:armor[slot]};
  }
  const int=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
  // Copy only the owner's bounded checkpoint fields. No guest progress,
  // local save keys or other profile data are needed for this room.
  function assistEntry(entry,rules){
    if(!entry||typeof entry!=="object")return null;
    const {level,seed,bits,keys,boss}=entry;
    if(!int(level,1,lastLevel(assistRules))||!int(seed,0,0xffffffff)||
       typeof bits!=="string"||!/^[0-9a-f]{30}$/.test(bits)||
       !int(keys,0,(1<<keyCount)-1)||typeof boss!=="boolean")return null;
    // An older trail can contain a star-triggered defeat without all keys
    // or without a landing. Preserve what was collected, not a free exit.
    if(rules>=bossGateRules){
      if(boss&&keys===(1<<keyCount)-1&&validGate(entry.gate))
        return {level,seed,bits,keys,boss,gate:entry.gate.slice()};
      return {level,seed,bits,keys,boss:false};
    }
    return {level,seed,bits,keys,boss};
  }
  function restoreClaims(r){
    const {bits,keys}=r.entry;
    const credit=(kind,index)=>r.taken.set(kind+":"+index,{kind,index,id:r.host});
    for(let n=0;n<bits.length;n++){
      const mask=parseInt(bits[n],16);
      for(let bit=0;bit<4;bit++)if(mask&(1<<bit))credit("star",n*4+bit);
    }
    for(let i=0;i<keyCount;i++)if(keys&(1<<i))credit("key",i);
  }
  const coord=v=>Number.isFinite(v)&&Math.abs(v)<=256;
  const vector=v=>Array.isArray(v)&&v.length===3&&v.every(coord);
  // As for pickups, runners resolve scenery locally. Only admit positions
  // within the playable world's extents and keep a single agreed landing.
  const validGate=v=>vector(v)&&Math.abs(v[0])<=19&&Math.abs(v[2])<=19&&v[1]>=0&&v[1]<=14;
  function atGate(gate,pos){
    return gate&&vector(pos)&&Math.abs(gate[1]-pos[1])<.09&&Math.hypot(gate[0]-pos[0],gate[2]-pos[2])<.395;
  }
  function pursuit(r,p,hunt){
    // Only the first active runner can correct pursuit positions. These
    // compact centimetre samples can never revive a defeated enemy or take HP.
    if(r.rules<roamRules||!Array.isArray(hunt)||!hunt.length||hunt.length>(r.rules>=doubleRules?20:12)||hunt.length%4||
        [...r.people.values()].find(player=>!r.out.has(player.id))!==p)return;
    for(let i=0;i<hunt.length;i+=4){
      const n=hunt[i];
      if(n===-1){
        if(!r.bossHP||!bossReady(r))return;
      }else{
        if(!int(n,0,r.limits.patrols-1)||r.killed.has(n)||r.level===1)return;
        // The second set has the same mix of roles but different routes.
        const slot=n%roamPatrols[r.level];
        if(slot!==2&&slot!==7)return;
      }
      for(let k=1;k<=3;k++)if(!int(hunt[i+k],-25600,25600))return;
    }
    return hunt;
  }
  const send=(c,msg)=>{if(!c.closed)c.send(JSON.stringify(msg))};
  function broadcast(r,msg,except,motion=false){
    const data=JSON.stringify(msg);
    for(const p of r.people.values())if(p!==except&&!p.link.closed)p.link.send(data,motion);
  }
  function error(c,message,fatal=false){
    send(c,{type:"error",message,fatal});
    if(fatal){
      c.runRejected=true;
      // Allow the encrypted relay to flush before detaching the link.
      setTimeout(()=>drop(c),2000);
    }
  }
  function snapshot(r,only){
    const state={
      type:"room",rules:r.rules,code:r.code,invite:r.invite,rev:r.rev,level:r.level,host:r.host,
      phase:r.phase,round:r.round,action:r.action,
      people:Array.from(r.people.values(),({id,name,hero,art,artRev,pet})=>r.rules>=8?
        {id,name,hero,artRev:art?artRev:0,...(pet>=0?{pet}:{})}:{id,name}),
      taken:[...r.taken.values()],killed:[...r.killed],out:[...r.out]
    };
    if(r.rules>=trailRules)state.starGoal=starGoal(r);
    if(r.rules>=strongRules)state.strongBoss=true;
    if(r.rules>=gateRules)state.clearGates=true;
    if(r.rules>=bossGateRules){
      state.bossGate=true;
      const gate=r.phase==="lobby"?r.entry.gate:r.gate;
      if(gate)state.gate=gate;
    }
    if(r.sharedKeys){
      state.sharedKeys=true;
      if(r.phase!=="lobby")state.seedRound=r.seedRound;
    }
    if(r.entry){
      state.assist=true;state.ownerId=r.host;state.seed=r.entry.seed;
      if(r.phase==="lobby"&&r.entry.boss)state.bossHP=0;
    }else if(r.rules>=4&&r.phase==="lobby")state.canChangeLevel=true;
    if(r.rules>=4&&r.phase!=="lobby"){
      if(r.bossMax)state.bossHP=r.bossHP;
      if(r.cracked.size)state.cracked=[...r.cracked];
    }
    if(r.phase==="play")state.elapsed=Math.max(0,Date.now()-r.started)/1000;
    if(r.phase==="result")Object.assign(state,r.result);
    for(const p of r.people.values())if(!only||p===only)send(p.link,{...state,me:p.id});
  }
  // Only opt-in waiting rooms appear in the directory. Never include the
  // roster, play state, connection handles or per-player identifiers.
  function listing(){
    const list=[];
    for(const r of rooms.values())if(r.invite&&r.phase==="lobby"){
      const card={code:r.code,hostName:r.people.get(r.host).name,level:r.level,players:r.people.size,invite:r.invite};
      if(r.rules>=4)card.rules=r.rules;
      if(r.sharedKeys)card.sharedKeys=true;
      if(r.entry)card.assist=true;
      list.push(card);
    }
    return list;
  }
  function lobbyChange(r){if(r.invite&&r.phase==="lobby")change()}
  function changed(r){
    if(r.phase==="lobby")r.sharedKeys=useKeys(r);
    r.rev++;snapshot(r);lobbyChange(r);
  }
  function play(r){
    r.phase="play";r.started=Date.now();changed(r);
  }
  function finish(r,winner=null,points=0){
    r.phase="result";r.result={won:winner!==null,winner,points};changed(r);
  }
  function afterChange(r){
    // An assist room belongs to one save. Never pass ownership to a helper,
    // including when the original owner times out during the ready barrier.
    if(r.entry&&!r.people.has(r.host)){
      for(const q of r.people.values()){
        remove(q);error(q.link,"房主已離開，援助房間已結束。",true);
      }
    }
    if(!r.people.size){rooms.delete(r.code);lobbyChange(r);return}
    if(!r.people.has(r.host))r.host=r.people.keys().next().value;
    if(r.phase==="loading"&&[...r.people.values()].every(p=>p.ready))return play(r);
    if(r.phase==="play"&&r.people.size===r.out.size)return finish(r);
    changed(r);
  }
  function remove(p){
    p.link.runner=null;
    p.room.people.delete(p.id);p.room.out.delete(p.id);
  }
  function leave(c){
    const p=c.runner;
    if(!p)return;
    remove(p);afterChange(p.room);
  }
  function expire(r,now){
    if(r.phase!=="loading"||now<r.deadline)return;
    // Remove all lagging phones before announcing the new owner or start.
    for(const p of r.people.values())if(!p.ready){
      remove(p);error(p.link,"準備超過 20 秒，已離開房間",true);
    }
    afterChange(r);
  }
  function begin(r,action){
    lobbyChange(r);
    const keepStars=action==="retry"&&r.sharedKeys&&r.result?.won===false;
    r.sharedKeys=useKeys(r);
    if(action==="reset")r.level=1;
    if(action==="next")r.level=r.level%lastLevel(r.rules)+1;
    r.phase="loading";r.action=action;r.round++;r.result=null;r.deadline=Date.now()+20000;
    // Start an assist from the owner's original checkpoint. A team wipe
    // carries only stars forward, with keys, supplies, foes and boss reset.
    const resume=r.entry&&action==="start";
    if(keepStars){
      for(const [id,item] of r.taken)if(item.kind!=="star")r.taken.delete(id);
    }else{
      if(!resume)r.taken.clear();
      // Keep the placement seed with its star indices. Packet ordering
      // always uses the new round number, including on a failed retry.
      r.seedRound=r.round;
    }
    r.stars=0;
    for(const claim of r.taken.values())if(claim.kind==="star")r.stars++;
    r.out.clear();r.killed.clear();
    r.limits=courseLimits(r.rules,r.level);
    r.bossMax=r.limits.bossHP;
    r.bossHP=resume&&r.entry.boss?0:r.bossMax;
    r.gate=resume?r.entry.gate:undefined;
    r.cracked=new Map();
    for(const p of r.people.values()){p.ready=false;p.seq=-1;p.takeReplies.clear();p.hits=new Set()}
    changed(r);
  }
  function open(c,m){
    // Existing installations can finish the classic courses in their own
    // rooms. A classic client cannot participate in a boss-gated round.
    // Some cached clients copy the directory's rules number into an invite
    // request without implementing that course. Require the actual capacity.
    const keyCapable=m.rules>=gateRules&&m.sharedKeys===true;
    if(!int(m.rules,3,bossGateRules)||m.rules>=trailRules&&m.starGoal!==starGoal(m)||
        m.rules>=strongRules&&m.strongBoss!==true||m.rules>=gateRules&&m.clearGates!==true||
        (m.assist===true)!==(m.rules>=assistRules)||m.rules>=assistRules&&!keyCapable||
        (m.bossGate===true)!==(m.rules>=bossGateRules))
      return error(c,"小白大冒險已更新，請重新整理網頁再加入。",true);
    const name=typeof m.name==="string"?m.name.trim().normalize("NFC"):"";
    if(!name||name.length>12||!name.isWellFormed()||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name))
      return error(c,"請輸入有效暱稱",true);
    let r;
    if(m.op==="create"){
      const entry=m.assist===true?assistEntry(m.entry,m.rules):null;
      if(m.assist===true&&!entry)return error(c,"請先確認自己的冒險進度，再開啟援助房間。",true);
      const level=entry?entry.level:m.level;
      if(!int(level,1,lastLevel(m.rules)))return error(c,"請選擇關卡",true);
      if(rooms.size>=limit)return error(c,"冒險房間已滿，請稍後再試",true);
      let code;
      do{code=String(1000+crypto.getRandomValues(new Uint32Array(1))[0]%9000)}while(rooms.has(code)||busy(code));
      r={code,rules:m.rules,keyRoom:keyCapable,entry,people:new Map(),serial:0,rev:0,level,phase:"lobby",round:0,action:"start",out:new Set(),killed:new Set(),taken:new Map()};
      // The public identifier belongs to this room's lifetime, not its
      // current host. A four-digit code can be reused after everyone leaves.
      if(m.listed===true)r.invite=window.Arena.random().slice(0,16);
      rooms.set(code,r);
    }else{
      r=rooms.get(m.code);
      if(m.invite!==undefined&&m.invite!==r?.invite)return error(c,"邀請連結已失效，請重新選擇房間",true);
      if(!r)return error(c,"找不到冒險房間，請確認房號",true);
      if(r.rules!==m.rules)return error(c,"合作房間版本不同，請重新整理網頁再加入。",true);
      if(r.phase!=="lobby")return error(c,r.entry?"這場援助已開始，請等房主重新邀請。":"已在闖關中，請等房主回到等待室",true);
      if(r.people.size>=maxPlayers)return error(c,"冒險房間已滿 4 人",true);
    }
    const id="p"+(++r.serial);
    const hero=validHero(r,m.hero)?m.hero:0;
    const p=c.runner={id,name,hero,keyCapable,room:r,link:c,ready:false,seq:-1,takeReplies:new Map(),artRev:0};
    p.pet=r.rules>=bossGateRules&&int(m.pet,0,6)?m.pet:-1;
    r.people.set(id,p);
    if(!r.host){
      r.host=id;
      if(r.entry)restoreClaims(r);
    }
    changed(r);
    offer(c,Date.now());
  }
  function handle(c,m){
    if(c.closed||c.runRejected)return;
    if(m.op==="leave")return drop(c);
    const now=Date.now();
    if(c.runner)expire(c.runner.room,now);
    if(c.runRejected)return;
    if(m.op==="ping")return send(c,{type:"pong"});
    const p=c.runner;
    if(!p){
      if(m.op==="create"||m.op==="join")open(c,m);
      return;
    }
    const r=p.room;
    if(m.op==="create"||m.op==="join"||m.op==="sync"){
      // Repeated initial packets acknowledge the same seat, even if the
      // owner has already started loading. Never allocate a second room.
      if(!p.syncAt||now>=p.syncAt){p.syncAt=now+250;snapshot(r,p)}
      return;
    }
    // Drawings live only on the seat. Keep them out of room snapshots and
    // the directory, even on a retry, host transfer or change of stage.
    if(m.op==="art"){
      if(!validHero(r,m.hero)||p.hero!==m.hero||!int(m.artRev,1,2147483647)||now<(p.artAt||0))return;
      p.artAt=now+1000;
      if(m.artRev===p.artRev)return snapshot(r,p);
      if(m.artRev<p.artRev||!validArt(m.art))return;
      p.artRev=m.artRev;p.art=m.art;
      r.rev++;return snapshot(r);
    }
    if(m.op==="getArt"){
      const q=r.people.get(m.id);
      if(!q||q===p||!q.art||q.artRev!==m.artRev)return;
      const requests=p.artReplies??=new WeakMap();
      if(now<(requests.get(q)||0))return;
      requests.set(q,now+1250);
      return send(c,{type:"art",id:q.id,hero:q.hero,artRev:q.artRev,art:q.art});
    }
    if(m.op==="start"||m.op==="next"||m.op==="retry"||m.op==="lobby"){
      if(m.round!==undefined&&m.round!==r.round)return;
      if(p.id!==r.host)return error(c,"請等房主操作");
      if(m.op==="start"){
        if(r.phase!=="lobby")return;
        if(r.people.size<2)return error(c,"請等至少一位朋友加入");
        // Start and the host's final choice can travel over different routes.
        if(validHero(r,m.hero))selectHero(p,m.hero);
        return begin(r,"start");
      }
      if(r.phase!=="result")return;
      if(r.entry){
        // The owner must pick the next branch in solo play. No command
        // can advance, switch maps or reopen an already completed assist.
        if(!r.result.won&&m.op!=="lobby")begin(r,"retry");
        return;
      }
      if(m.op==="lobby"){
        r.phase="lobby";r.result=null;r.taken.clear();r.killed.clear();r.out.clear();changed(r);
      }else if(r.sharedKeys&&!r.result.won)begin(r,"retry");
      else if(m.op==="next")begin(r,r.result.won?"next":"reset");
      else if(r.result.won)begin(r,"retry");
      return;
    }
    if(m.round!==r.round)return;
    if(m.op==="pet"){
      if(r.rules<bossGateRules||(r.phase!=="lobby"&&r.phase!=="play")||
          !int(m.pet,-1,6)||m.pet===p.pet||now<(p.petAt||0))return;
      p.petAt=now+1000;
      p.pet=m.pet;
      r.rev++;snapshot(r);return;
    }
    if(m.op==="hero"){
      if(r.phase!=="lobby"||!validHero(r,m.hero)||p.hero===m.hero)return;
      selectHero(p,m.hero);
      // The signed public room listing has no roster or hero choices.
      r.rev++;snapshot(r);return;
    }
    if(m.op==="level"){
      if(r.entry||r.rules<4||r.phase!=="lobby")return;
      if(p.id!==r.host)return error(c,"請等房主操作");
      if(!int(m.level,1,lastLevel(r.rules))||m.level===r.level)return;
      r.level=m.level;
      return changed(r);
    }
    if(m.op==="ready"&&r.phase==="loading"){
      p.ready=true;
      if([...r.people.values()].every(q=>q.ready))play(r);
      return;
    }
    if(r.phase!=="play"||r.out.has(p.id))return;
    const id=p.id,round=r.round;
    if(m.op==="take"){
      const {kind,index}=m;
      const count=kind==="star"?starGoal(r):kind==="ammo"?r.limits.ammo:
        kind==="key"&&r.sharedKeys?keyCount:kind==="bonus"&&r.rules>=4?1:0;
      if(!int(index,0,count-1))return;
      const key=kind+":"+index,prior=r.taken.get(key);
      if(prior){
        // A lost acknowledgement or a simultaneous touch only needs a
        // reply to this phone. Throttle retries independently per item.
        if(now<(p.takeReplies.get(key)||0))return;
        p.takeReplies.set(key,now+200);
        return send(c,{type:"take",round,...prior});
      }
      const claim={kind,index,id};
      r.taken.set(key,claim);r.rev++;
      // The result snapshot includes the last claim. Resolve both atomically
      // so a simultaneous touch, disconnect or dropped packet can't win twice.
      if(kind==="star"&&r.rules>=roamRules&&++r.stars===starGoal(r)&&!r.sharedKeys)return finish(r,id,1000);
      return broadcast(r,{type:"take",round,...claim});
    }
    if(m.op==="move"){
      const {seq,pose}=m;
      if(!Number.isSafeInteger(seq)||seq<=p.seq||!Array.isArray(pose)||pose.length!==6||
        !coord(pose[0])||!coord(pose[1])||!coord(pose[2])||!Number.isFinite(pose[3])||Math.abs(pose[3])>100000||
        !int(pose[4],0,255)||!int(pose[5],0,999))return;
      p.seq=seq;
      return broadcast(r,{type:"move",id,round,seq,pose,hunt:pursuit(r,p,m.hunt)},p,true);
    }
    if(m.op==="shot"){
      if(!vector(m.from)||!vector(m.dir)||Math.abs(Math.hypot(...m.dir)-1)>.05||now<(p.shotAt||0))return;
      p.shotAt=now+95;
      return broadcast(r,{type:"shot",id,round,from:m.from,dir:m.dir},p);
    }
    if(m.op==="hit"&&r.rules>=4){
      // A serial belongs to one shooter and one target this round. A relay
      // retry or a late packet must never subtract health a second time.
      const {index,n}=m,boss=index===-1;
      if(boss&&r.rules>=roamRules&&!bossReady(r))return;
      const cap=boss?r.bossMax:r.limits.armor?.includes(index)?2:0;
      if(!int(n,1,cap))return;
      const key=index+":"+n;
      const hp=boss?r.bossHP:r.killed.has(index)?0:3-(r.cracked.get(index)||0);
      const reply={type:"hit",id,round,index,n,hp};
      if(boss&&r.gate)reply.gate=r.gate;
      if(p.hits.has(key)||!hp)return send(c,reply);
      if(boss&&hp===1&&r.rules>=bossGateRules){
        // Freeze the guardian's landing on the final shooter's device for
        // hits, late acknowledgements, re-syncs and the owner's save.
        if(!validGate(m.gate))return;
        r.gate=reply.gate=m.gate.slice();
      }
      p.hits.add(key);
      reply.hp--;r.rev++;
      if(boss)r.bossHP=reply.hp;
      else if(reply.hp)r.cracked.set(index,3-reply.hp);
      else r.killed.add(index); // simultaneous hits from different shooters
      if(boss&&r.gate){
        // Include all three claims in one snapshot. A missing key packet
        // cannot strand a teammate at a defeated boss with no passage.
        broadcast(r,reply);
        return snapshot(r);
      }
      return broadcast(r,reply);
    }
    if(m.op==="kill"){
      if(!int(m.index,0,r.limits.patrols-1)||r.killed.has(m.index))return;
      r.killed.add(m.index);r.rev++;
      return broadcast(r,{type:"kill",id,round,index:m.index},p);
    }
    if(m.op==="out"){
      r.out.add(id);r.rev++;
      broadcast(r,{type:"out",id,round},p);
      if(r.out.size===r.people.size)finish(r);
      return;
    }
    if(m.op==="win"&&int(m.points,0,5000)){
      // The entering player can be any active teammate. Claims remain
      // team-owned even if their original collector has since disconnected.
      if(r.sharedKeys){
        if(!allKeys(r))return;
        if(r.rules>=bossGateRules&&(r.bossHP!==0||!atGate(r.gate,m.pos)))return;
      }else if(r.rules>=roamRules||r.bossHP)return;
      finish(r,id,m.points);
    }
  }
  return {
    rules:bossGateRules,handle,leave,listing,has:code=>rooms.has(code),
    tick(now){for(const r of rooms.values())expire(r,now)},
    status(){return Array.from(rooms.values(),r=>({
      mode:"adventure",phase:r.phase,level:r.level,people:r.people.size,bots:0,score:r.result?.points||0
    }))}
  };
};
