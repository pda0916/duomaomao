// Direct requests only. Players with the same chapter nickname share one save.
window.colorDesk=(()=>{
 const serial=new Map()
 const send=(c,m)=>{if(!c.closed)c.relay(JSON.stringify(m))}
 const parts=['head','torso','armL','armR','legL','legR']
 const validClears=v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isSafeInteger(n)&&n>=0)
 const validArt=art=>art&&Object.keys(art).length===parts.length&&parts.every(p=>
   typeof art[p]==='string'&&/^(#[a-fA-F0-9]{6}@[a-fA-F0-9]{6}|data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/=]+)$/.test(art[p]))
 async function named(c,m){
   const {seq,data:v}=m
   if(typeof seq!=='string'||!seq||seq.length>48||c.colorBusy||Date.now()-(c.colorWrite||0)<250)return
   const name=typeof m.name==='string'?m.name.trim().normalize('NFC'):''
   if(!name||name.length>12||!name.isWellFormed()||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name)||
      v!=null&&(!validClears(v.clears)||!Number.isSafeInteger(v.artVersion)||v.artVersion<0||
        v.art!=null&&!validArt(v.art)))return send(c,{seq,error:'invalid'})
   c.colorBusy=true;c.colorWrite=Date.now()
   try{
     const data=await window.chapterDB(name,v?{clears:v.clears,art:v.art,artVersion:v.artVersion}:null)
     if(v&&!data)return send(c,{seq,error:'missing'})
     if(!v)return send(c,{seq,name,data})
     const stale=v.art?parts.some(p=>data.art[p]!==v.art[p]):data.artVersion!==v.artVersion
     send(c,{seq,name,clears:data.clears,artVersion:data.artVersion,art:stale?data.art:undefined})
   }catch{send(c,{seq,error:'unavailable'})}
   finally{c.colorBusy=false}
 }
 async function save(c,m){
   if(typeof m.id!=='string'||!/^[a-f0-9]{32}$/.test(m.id)||typeof m.seq!=='string'||m.seq.length>48)return
   if(c.colorBusy||Date.now()-(c.colorWrite||0)<300)return
   const key=m.id,v=m.data
   if(v&&(!validClears(v.clears)||typeof v.name!=='string'||!v.name.trim()||v.name.length>24||!validArt(v.art)))return
   c.colorBusy=true;c.colorWrite=Date.now()
   const pending=(serial.get(key)||Promise.resolve()).catch(()=>{}).then(async()=>{
     const old=await window.campaignDB(key)
     if(old&&old.type!=='color1')return
     if(!v)return send(c,{seq:m.seq,data:old})
     const clears=v.clears.map((n,i)=>Math.max(n,old?.clears[i]||0))
     await window.campaignDB(key,{type:'color1',name:v.name,art:v.art,clears})
     send(c,{seq:m.seq,clears})
   })
   serial.set(key,pending)
   try{await pending}finally{c.colorBusy=false;if(serial.get(key)===pending)serial.delete(key)}
 }
 function handle(c,m){
   if(m.op==='chapter')return named(c,m).catch(console.error)
   if(m.op==='profile')return save(c,m).catch(console.error)
 }
 return {handle}
})()
