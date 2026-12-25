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
  let bank=null, live=null, combatUntil=-1;
  function stop() {
    if(!live)return;
    const {voices,bus,echo}=live;
    live=null;
    for(const v of voices) v.source.stop();
    bus.disconnect();
    echo?.disconnect();
    combatUntil=-1;
  }
  function prepare(id,ctx) {
    if(!ctx||!maps[id])return;
    if(bank?.id===id && bank.ctx===ctx)return;
    const encoded=window.SceneBank?.[id];
    if(!encoded)return;
    stop();
    const next=bank={id,ctx,buffer:null};
    try {
      const raw=atob(encoded), bytes=new Uint8Array(raw.length);
      for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
      // Switching maps invalidates any pending decode. Never fetch or retry in combat.
      ctx.decodeAudioData(bytes.buffer,buffer=>{
        if(bank===next)next.buffer=buffer;
      },()=>{});
    } catch { /* Gameplay and the original weather bed remain available. */ }
  }
  function open(id,ctx,now) {
    const bus=ctx.createGain();
    bus.connect(ctx.destination);
    // One short reflection in enclosed spaces, without an impulse-response download.
    let echo=null;
    if((id==="infinity"||id==="bunker") && ctx.createDelay) {
      echo=ctx.createDelay(.3);
      echo.delayTime.value=id==="bunker"?.14:.21;
      const wet=ctx.createGain();
      wet.gain.value=.22;
      bus.connect(echo);echo.connect(wet);wet.connect(ctx.destination);
    }
    return {id,ctx,bus,echo,next:0,due:now+.7+Math.random()*.8,voices:new Set(),
      cues:Object.entries(maps[id]).map(([name,def],slot)=>({name,def,slot,last:-Infinity})),
      speech:0,reply:false,bell:now+1,burst:0};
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
  function start(s,item,now) {
    const {ctx,voices,bus}=s,{def,slot}=item;
    const source=ctx.createBufferSource(), gain=ctx.createGain(), pan=ctx.createStereoPanner?.();
    const voice={source,gain,pan,def,start:now};
    source.buffer=bank.buffer;
    gain.gain.value=0;
    source.connect(gain);
    if(pan){gain.connect(pan);pan.connect(bus)}
    else gain.connect(bus);
    source.onended=()=>{
      voices.delete(voice);
      source.disconnect();gain.disconnect();pan?.disconnect();
    };
    // The MP3 sprites have a fixed 5 s stride, with silence at both edges.
    source.start(now,slot*5,4.98);
    voices.add(voice);
    item.last=now;
    if(def.speech)s.speech=now+26+Math.random()*13;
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
    if(bank?.id!==id||!bank.buffer)return;
    const now=ctx.currentTime;
    const s=live??=open(id,ctx,now);
    if(now<s.next)return;
    s.next=now+.1;
    schedule(s,now,p,finale);
    s.bus.gain.setTargetAtTime(volume(ctx),now,.055);
    for(const v of s.voices){
      const {def,gain,pan}=v;
      const dx=def.x-p.x+def.travel*(clamp((now-v.start)/4.7)-.5);
      const d=distance(def,p,dx);
      const falloff=clamp(1-d/def.radius);
      const level=def.level*(1+def.weather*weather)*falloff;
      gain.gain.setTargetAtTime(level,now,.052);
      if(pan)pan.pan.setTargetAtTime(.8*Math.max(-1,Math.min(1,
        (right[0]*dx+right[2]*(def.z-p.z))/Math.max(d,.6))),now,.08);
    }
  }
  window.SceneAudio={prepare,tick,stop,combat,volume};
})();
