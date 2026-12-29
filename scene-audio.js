// AI 合成的短環境音與台灣中文廣播，隨遊戲預存。單一地圖共用一個解碼緩衝區。
(() => {
  "use strict";
  // Coordinates in the same world units as the map landmarks. Positive weather
  // response favours wind/waves. A negative one muffles distant outdoor sounds.
  const cue = (x,z,radius,level=.30,weather=-.24,y=1,travel=0) =>
    ({x,z,radius,level,weather,y,travel});
  const pa = (x,z,radius=33) => ({...cue(x,z,radius,.38,-.18,2),speech:true});
  const maps = {
    home: {
      clock:cue(-2.9,2.6,9,.22,-.1,2), tv:pa(-2.88,-4.7,11), wok:cue(1,6.7,10,.32)
    },
    office2: {
      keyboard:cue(-.6,-1,11), phone:cue(4.35,-1.42,15,.23), printer:cue(.4,4.63,12)
    },
    chronocat: {
      clock:cue(0,-12.93,19,.23,-.08,1), pipes:cue(-1.5,-4,15,.24,-.16,1.2),
      portal:cue(0,4.25,21,.29,.12,3.6,4)
    },
    vale: {
      creature:cue(-6,3,28,.27,-.44), sparks:cue(6,-3,26,.27,.4), welcome:pa(0,-6,38)
    },
    marvelhq: {
      console:cue(-4,-3,20,.25), base:pa(0,3), armor:cue(5,1,20,.35)
    },
    marvelcity: {
      horn:cue(4,3,25,.25,-.32), ambulance:cue(-2,-3,31,.25,-.45,1,15),
      rotors:cue(0,2,36,.39,-.38,7,-16)
    },
    yangmei: {
      fryer:cue(5.65,-5.02,12,.29,.05), grill:cue(-2,-7.88,13,.34,.05),
      tofu:cue(-5.65,2.22,11,.31,.05)
    },
    marvelspace: {
      airlock:cue(-6,1,23,.34), engine:cue(5,-5,29,.34,.37), warning:pa(2,3)
    },
    onepiece: {
      gulls:cue(0,-3,31,.26,-.56,5,12), waves:cue(-3,7,29,.32,.62,0),
      deck:cue(4,1,20,.32,.32,0), sailor:pa(-5,0,27)
    },
    infinity: {
      door:cue(-5,-2,22,.35), boards:cue(3,2,21,.33,-.16,3),
      hush:{...pa(0,-4,24),level:.29}
    },
    mugen: {
      whistle:cue(0,7.7,33,.32), passengers:cue(0,-3,15,.26), conductor:pa(0,1)
    },
    budokai: {
      cheers:cue(0,-8,31,.32), referee:pa(1,2), bell:cue(-4,3,33,.26)
    },
    sanctuary: {
      wind:cue(-3,-6,29,.34,.62,5,-10), chime:cue(0,6,34,.35,-.15,3),
      energy:cue(4,1,22,.26,.34)
    },
    hunter: {
      church:cue(0,-8,36,.35,-.35,5), crows:cue(3,4,26,.26,-.46,4,9),
      whisper:{...pa(-4,-1,23),level:.30}
    },
    canyon: {
      sand:cue(0,-4,39,.36,.72,2,12), flag:cue(6,5,31,.30,.56,4), hawk:cue(-6,0,42,.25,-.56,7,-14)
    },
    harbor: {
      winch:cue(-7,2,31,.36), container:cue(6,-5,32,.32), factory:pa(-1,-3,42)
    },
    park: {
      birds:cue(-5,-4,33,.32,-.6,3), brook:cue(4,5,30,.32,.52,0),
      leaves:cue(0,3,27,.26,.55,4), insects:cue(7,-5,28,.27,-.51)
    },
    market: {
      tower:cue(0,0,44,.32,-.29,5), wings:cue(2,5,31,.32,-.44,2,9),
      greeting:pa(-5,2,24), reply:pa(-3,1,24)
    },
    bunker: {
      fan:cue(-5,-4,36,.35,.38,3), pipes:cue(6,3,33,.38,-.11,2)
    },
    taipei: {
      metro:cue(-7,-7,36,.36,-.33,1,12), scooter:cue(0,6,34,.29,-.38,1,-13),
      platform:pa(-7,-6,32), crosswalk:pa(5,4,30), fireworks:cue(0,0,47,.42,0,7)
    }
  };
  const clamp = x => Math.min(1,Math.max(0,x));
  // Local texture, its air cutoff and (where applicable) a motor resonance.
  // Yangmei, the ship and the train already have continuous sound in weather.
  const textures={
    home:       [cue(-2.28,6.3,12,.16,0,.9),390,117],
    office2:    [cue(3,-3,15,.15,0,2.6),750,181],
    chronocat:  [cue(0,-11.8,21,.17,.08,2),534,93],
    vale:       [cue(-4,4,23,.18,.48,2),1200],
    marvelhq:   [cue(0,0,25,.18,.08,2),416,165],
    marvelcity: [cue(-2,5,33,.23,-.28,.4,19),760,86],
    yangmei:    [cue(2.4,4,13,.20,0,1),0],
    marvelspace:[cue(0,-6,26,.21,.06,2),546,98],
    onepiece:   [cue(0,1,27,.24,.65,5),0],
    infinity:   [cue(-4,4,24,.17,-.2,3),310],
    mugen:      [cue(0,-1,25,.23,.26,1,7),0],
    budokai:    [cue(6,-6,26,.20,-.18,2),900],
    sanctuary:  [cue(3,4,29,.20,.46,3,12),530],
    hunter:     [cue(1,-5,24,.17,.42,1),310],
    canyon:     [cue(5,0,29,.22,.54,1,7),1320],
    harbor:     [cue(-7,-1,32,.18,-.22,3),480,119],
    park:       [cue(5,4,27,.15,-.64,2),1700],
    market:     [cue(-6,-3,28,.16,.32,3),682],
    bunker:     [cue(6,3,28,.19,.13,2),324,158],
    taipei:     [cue(5,4,27,.15,-.2,2),590,97]
  };
  // Precompute the current map only. No timers, per-frame sample generation
  // or per-event oscillator nodes. Private seed keeps game randomness intact.
  function makeTexture(id,ctx){
    const [def,cutoff,rotor]=textures[id];
    const hz=12000,tau=Math.PI*2;
    let seed=419;
    const noise=()=>(seed=(Math.imul(seed,1664525)+1013904223)|0)/2147483648;
    let bed=null;
    if(cutoff){
      bed=ctx.createBuffer(1,2*hz,hz);
      const out=bed.getChannelData(0),a=1-Math.exp(-tau*cutoff/hz);
      // Advance two resonances by recurrence instead of evaluating sin twice
      // per sample. Both make an integer number of cycles across the loop.
      const w=tau*(rotor||0)/hz,wh=rotor?2*w+tau*.5/hz:0;
      const c=2*Math.cos(w),ch=2*Math.cos(wh);
      let prev=-.13*Math.sin(w),motor=0,prevH=-.064*Math.sin(wh),harmonic=0;
      let air=0,bass=0;
      for(let i=0;i<out.length;i++){
        air+=a*(noise()-air);bass+=.04*(air-bass);
        const next=c*motor-prev,nextH=ch*harmonic-prevH;
        prev=motor;motor=next;prevH=harmonic;harmonic=nextH;
        out[i]=(motor+harmonic+(air-bass)*.91)*Math.min(1,i/64,(out.length-i-1)/64);
      }
    }
    // A short noise attack excites the body of an object. Rubbing or passing
    // sounds instead swell and fade, with no sharp edge at either end.
    const events=[];
    const hit=(at,hertz,length,gain=1)=>events.push({at,hertz,length,gain,impact:true});
    const wash=(at,hertz,length,gain=1)=>events.push({at,hertz,length,gain});
    switch(id){
      case "home": // Fridge thermostat and compressor stopping
        hit(0,612,.046);hit(.043,293,.15,.74);wash(.04,430,.48,.33);break;
      case "office2": // Paper sliding from a feeder
        wash(0,3500,.35);wash(.21,1740,.25);hit(.44,274,.07,.51);break;
      case "chronocat": // Gear catch and a short air pulse at the tunnel entrance
        hit(0,492,.063,.74);hit(.075,304,.12,.51);wash(.09,830,.84,.67);break;
      case "vale": // Crystal crackle
        hit(0,2360,.27);hit(.061,2749,.16,.76);hit(.24,1923,.33,.63);break;
      case "marvelhq": // Two solenoids and a servo
        hit(0,345,.11);wash(.05,1050,.38);hit(.4,781,.16,.8);break;
      case "marvelcity": // Tyres passing over a drain
        wash(0,1450,1.8);hit(.82,172,.14,.54);hit(.96,172,.14,.49);break;
      case "yangmei": // Coins and a metal serving tray
        hit(0,2112,.17);hit(.072,1582,.18,.7);hit(.104,905,.22,.62);break;
      case "marvelspace": // Pressure equalisation
        hit(0,324,.12);wash(.03,3100,.39);wash(.14,1830,.9,.78);break;
      case "onepiece": // Wind catches the sail, then a loose corner snaps
        wash(0,850,.47);wash(.21,1480,.16);hit(.3,135,.09,.45);wash(.42,1220,.23);break;
      case "infinity": // Paper sliding screen settling in its wooden frame
        wash(0,1840,.65,.66);hit(.58,279,.12);hit(.69,353,.08,.38);break;
      case "mugen": // Low tunnel wash around the existing axle rhythm
        wash(0,284,2.8);wash(.12,674,1.59,.41);wash(1.92,460,.83,.48);break;
      case "budokai": // Scattered handclaps from the stands
        for(let i=0;i<13;i++)wash(i*.089+noise()*.026+.03,2160,.068,.7+.3*noise());
        break;
      case "sanctuary": // High gust above the clouds
        wash(0,760,1.67);wash(.3,1765,.94,.46);break;
      case "hunter": // Drips ringing against stone
        hit(0,826,.23);hit(.027,1521,.21,.66);hit(.82,939,.22,.73);break;
      case "canyon": // Grains skittering across sandstone
        wash(0,2780,.92,.42);
        for(let i=0;i<21;i++)wash(.4+.4*noise(),3700,.024,.32);
        break;
      case "harbor": // A chain draws taut
        for(let i=0;i<6;i++)hit(i*.073,1210+noise()*472,.13,.59);
        hit(.48,245,.38);break;
      case "park": // A splash and scattered droplets
        wash(0,1150,.39);wash(.085,3020,.26,.7);hit(.32,773,.069,.33);hit(.43,901,.08,.22);break;
      case "market": // Wind knocks a loose wooden shutter
        hit(0,184,.17);hit(.134,270,.11,.6);hit(.54,184,.17,.74);break;
      case "bunker": // Valve and short jet of steam
        hit(0,415,.18);wash(.03,1920,1.24);wash(.09,3780,.48,.63);break;
      case "taipei": // Pedestrian signal
        for(let i=0;i<3;i++)hit(i*.23,1063,.146,.69);
        break;
    }
    const accent=ctx.createBuffer(1,Math.ceil(hz*Math.max(...events.map(e=>e.at+e.length))),hz);
    const out=accent.getChannelData(0);
    let peak=.32;
    for(const e of events){
      const n=Math.floor(e.length*hz),start=Math.floor(e.at*hz),w=tau*e.hertz/hz;
      const a=1-Math.exp(-w);
      const c=2*Math.cos(w),ch=2*Math.cos(w*1.53),decay=Math.exp(-6/n),snap=Math.exp(-28/n);
      let prev=-.54*Math.sin(w),base=0,prevH=-.23*Math.sin(w*1.53),harmonic=0;
      let body=1,attack=1;
      let lo=0,dc=0;
      for(let i=0;i<n;i++){
        const u=i/n,k=start+i;
        lo+=a*(noise()-lo);dc+=.05*(lo-dc);
        if(e.impact){
          const next=c*base-prev,nextH=ch*harmonic-prevH;
          prev=base;base=next;prevH=harmonic;harmonic=nextH;
          out[k]+=e.gain*Math.min(1,i/9)*body*(base+harmonic+lo*attack);
          body*=decay;attack*=snap;
        }else out[k]+=e.gain*(lo-dc)*4*u*(1-u);
        peak=Math.max(peak,Math.abs(out[k]));
      }
    }
    for(let i=0;i<out.length;i++)out[i]*=.86/peak;
    return {def,bed,accent};
  }
  let bank=null, live=null, combatUntil=-1;
  function stop() {
    if(!live)return;
    const {voices,bus,reflections,bed}=live;
    live=null;
    for(const v of voices) v.source.stop();
    bed?.source.stop();
    bus.disconnect();
    reflections?.close();
    combatUntil=-1;
  }
  function prepare(id,ctx) {
    if(!ctx||!maps[id])return;
    if(bank?.id===id && bank.ctx===ctx)return;
    const encoded=window.SceneBank?.[id];
    if(!encoded)return;
    stop();
    const next=bank={id,ctx,buffer:null,texture:ctx.createBuffer?makeTexture(id,ctx):null};
    try {
      const raw=atob(encoded), bytes=new Uint8Array(raw.length);
      for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
      // Switching maps invalidates any pending decode. Never fetch or retry in combat.
      ctx.decodeAudioData(bytes.buffer,buffer=>{
        if(bank===next)next.buffer=buffer;
      },()=>{});
    } catch { /* Gameplay and the original weather bed remain available. */ }
  }
  // The two returns share a single filter across all environmental events.
  // No feedback loop, convolution, extra audio voices or per-frame node creation.
  // Send through the original volume bus to respect ducking and mute immediately.
  function reflect(ctx,profile,bus){
    if(!profile||!ctx.createDelay||!ctx.createBiquadFilter)return null;
    const input=ctx.createBiquadFilter(),nodes=[input];
    input.type="lowpass";
    input.frequency.value=profile.hz;
    input.Q.value=-3;
    for(const side of [-1,1]){
      const delay=ctx.createDelay(.25),level=ctx.createGain();
      delay.delayTime.value=side<0?profile.left:profile.right;
      level.gain.value=profile.level*(side<0?1:.68);
      input.connect(delay);delay.connect(level);nodes.push(delay,level);
      const pan=ctx.createStereoPanner?.();
      if(pan){
        pan.pan.value=side*.66;
        level.connect(pan);pan.connect(bus);nodes.push(pan);
      }else level.connect(bus);
    }
    return {input,close(){for(const node of nodes)node.disconnect()}};
  }
  function open(id,ctx,now) {
    // Adventure enlarges home and office. Include the root transform so the
    // refrigerator, printer and other cues stay attached to their landmarks.
    const root=window.HomeRun?.active&&(id==="home"||id==="office2")&&
      typeof activeStation!=="undefined"&&activeStation?.root;
    // Adventure places the same desk and yard farther along the running lane.
    const shift=window.HomeRun?.active&&id==="chronocat"?7.25:0;
    function locate(d){
      if(shift&&d.z>-11)return {...d,z:d.z+shift};
      if(!root)return d;
      const a=root.scale,b=root.position;
      return {...d,x:b.x+a.x*d.x,y:b.y+a.y*d.y,z:b.z+a.z*d.z,radius:d.radius*(a.x+a.z)/2};
    }
    const bus=ctx.createGain();
    const target=window.DetailAudio?.output?.(ctx,"ambient")??ctx.destination;
    bus.connect(target);
    const profile=window.DetailAudio?.space?.(id),reflections=reflect(ctx,profile,bus);
    const s={id,ctx,bus,profile,reflections,next:0,due:now+.7+Math.random()*.8,voices:new Set(),
      cues:Object.entries(maps[id]).map(([name,def],slot)=>({name,def:locate(def),slot,last:-Infinity})),
      speech:0,reply:false,bell:now+1,burst:0};
    if(bank.texture){
      const {def,bed,accent}=bank.texture;
      s.local=locate(def);
      s.accent=accent;
      s.nextAccent=now+3.5+Math.random()*2;
      if(bed){
        s.bed=voice(s,s.local,bed,now,true);
        s.bed.source.loop=true;
        s.bed.source.start(now);
      }
    }
    return s;
  }
  function volume(ctx) {
    return .28+.72*clamp((ctx.currentTime-combatUntil)/.8);
  }
  function combat(ctx) {
    combatUntil=ctx.currentTime+.37;
    if(live?.ctx===ctx)live.bus.gain.setTargetAtTime(.28,ctx.currentTime,.025);
  }
  function distance(def,p,dx=def.x-p.x) {
    return Math.hypot(dx,def.z-p.z,def.y-p.y);
  }
  function voice(s,def,buffer,now,bed=false){
    const {ctx,voices,bus}=s;
    const source=ctx.createBufferSource(), gain=ctx.createGain(), pan=ctx.createStereoPanner?.();
    const filter=!bed&&window.DetailAudio?.occlusion&&ctx.createBiquadFilter?.();
    const v={source,gain,pan,def,start:now,filter,wall:0,nextWall:0,span:4.7};
    source.buffer=buffer;
    gain.gain.value=0;
    if(filter){
      filter.type="lowpass";filter.frequency.value=16000;filter.Q.value=-4;
      source.connect(filter);filter.connect(gain);
    }else source.connect(gain);
    if(!bed&&s.reflections){
      v.send=ctx.createGain();
      v.send.gain.value=0;
      gain.connect(v.send);v.send.connect(s.reflections.input);
    }
    if(pan){gain.connect(pan);pan.connect(bus)}
    else gain.connect(bus);
    source.onended=()=>{
      voices.delete(v);
      source.disconnect();gain.disconnect();pan?.disconnect();v.send?.disconnect();
      if(filter)filter.disconnect();
    };
    if(!bed)voices.add(v);
    return v;
  }
  function start(s,item,now) {
    const {def,slot}=item;
    // The MP3 sprites have a fixed 5 s stride, with silence at both edges.
    voice(s,def,bank.buffer,now).source.start(now,slot*5,4.98);
    item.last=now;
    if(def.speech)s.speech=now+26+Math.random()*13;
  }
  function accent(s,now,p,finale){
    if(!s.local||now<s.nextAccent||now<combatUntil)return;
    // Share the two event slots. Leave room for speech, replies and fireworks.
    if(s.voices.size>=2||s.reply||s.id==="taipei"&&finale>=0&&finale<60)return;
    for(const v of s.voices)if(v.def.speech)return;
    if(distance(s.local,p)>=s.local.radius){s.nextAccent=now+1;return}
    const v=voice(s,s.local,s.accent,now);
    const rate=.92+.16*Math.random();
    v.span=s.accent.duration/rate;
    v.source.playbackRate.value=rate;
    v.source.start(now);
    s.nextAccent=now+(s.id==="mugen"?20:8)+Math.random()*9;
  }
  function schedule(s,now,p,finale) {
    if(s.voices.size>=2)return;
    // Match the existing Taipei 101 fireworks window, including the end of the show.
    if(s.id==="taipei"&&finale>=0&&finale<60&&now>=s.burst) {
      start(s,s.cues.find(c=>c.name==="fireworks"),now);
      s.burst=now+6.57+Math.floor(Math.random()*3)*2.19;
      s.due=Math.max(s.due,now+2);
      return;
    }
    if(now<s.due)return;
    let best=null,score=-Infinity;
    for(const item of s.cues) {
      const {name,def,last}=item;
      if(name==="fireworks"||(name==="reply"&&!s.reply))continue;
      if(name==="tower"&&now<s.bell)continue;
      if(def.speech&&name!=="reply"&&now<s.speech)continue;
      const d=distance(def,p);
      if(d>=def.radius||now-last<9)continue;
      // Nearby first, with a bonus for less recently heard sounds.
      const rank=(name==="reply"||name==="tower"?5:0)+Math.min(28,now-last)/21-d/def.radius+Math.random()*.58;
      if(rank>score){score=rank;best=item}
    }
    s.reply=false;
    if(!best){s.due=now+1;return}
    start(s,best,now);
    if(best.name==="tower")s.bell=now+30;
    s.reply=best.name==="greeting";
    s.due=now+(s.reply?4.25:5.1+Math.random()*3.1);
  }
  function tick(id,ctx,p,right,weather,finale) {
    if(bank?.id!==id||bank.ctx!==ctx)prepare(id,ctx);
    if(bank?.id!==id||(!bank.buffer&&!bank.texture))return;
    const now=ctx.currentTime;
    const s=live??=open(id,ctx,now);
    if(now<s.next)return;
    s.next=now+.1;
    if(bank.buffer)schedule(s,now,p,finale);
    accent(s,now,p,finale);
    s.bus.gain.setTargetAtTime(volume(ctx),now,.055);
    if(s.bed){
      const {def,gain,pan}=s.bed;
      const dx=def.x-p.x,d=distance(def,p,dx),near=clamp(1-d/def.radius);
      const lift=id==="taipei"?clamp(p.y/12):0;
      const swell=.86+.14*Math.sin(now*.73);
      gain.gain.setTargetAtTime(.048*(.22+.78*near+.35*lift)*(1+def.weather*weather)*swell,now,.24);
      if(pan)pan.pan.setTargetAtTime(.42*(right[0]*dx+right[2]*(def.z-p.z))/Math.max(d,1),now,.19);
    }
    for(const v of s.voices){
      const {def,gain,pan}=v;
      const x=def.x+def.travel*(clamp((now-v.start)/v.span)-.5);
      const dx=x-p.x;
      const d=distance(def,p,dx);
      const falloff=clamp(1-d/def.radius);
      if(s.profile){
        const dz=def.z-p.z,range=1-falloff;
        const behind=clamp((right[0]*dz-right[2]*dx)/Math.max(.6,d));
        // Preserve the existing wall filter. Detune applies smooth air loss
        // and head shadow on top of it. Protect the clarity of spoken prompts.
        const dull=range*range*s.profile.air+behind*1350+weather*range*420;
        v.filter?.detune?.setTargetAtTime(-dull*(def.speech?.42:1),now,.09);
        v.send?.gain.setTargetAtTime((.35+.65*range)*(def.speech?.48:1),now,.1);
        // Only travel cues (sirens, gulls, wind and trains) have radial motion.
        if(def.travel&&now<v.start+v.span){
          const radial=dx*def.travel/(v.span*Math.max(d,.6));
          v.source.detune?.setTargetAtTime(-5*radial,now,.16);
        }
      }
      if(v.filter&&falloff>0&&now>=v.nextWall){
        v.nextWall=now+.4;
        v.wall=clamp(window.DetailAudio.occlusion(x,def.y,def.z)||0);
        v.filter.frequency.setTargetAtTime(16000*Math.pow(.075,v.wall),now,.08);
      }
      const level=def.level*(1+def.weather*weather)*falloff*(1-.58*v.wall);
      // The thermostat, latch and coins have attacks shorter than a mix tick.
      if(now===v.start&&v.source.buffer===s.accent)gain.gain.value=level;
      else gain.gain.setTargetAtTime(level,now,.052);
      if(pan)pan.pan.setTargetAtTime(.8*Math.max(-1,Math.min(1,
        (right[0]*dx+right[2]*(def.z-p.z))/Math.max(d,.6))),now,.08);
    }
  }
  window.SceneAudio={prepare,tick,stop,combat,volume};
})();
