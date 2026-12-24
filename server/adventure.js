// Chapter one shares the authenticated lobby transport but never publishes saves or keys.
window.colorDesk=(()=>{
 const serial=new Map()
 const send=(c,m)=>{if(!c.closed)c.relay(JSON.stringify(m))}
 const parts=['head','torso','armL','armR','legL','legR']
 async function save(c,m){
   if(typeof m.id!=='string'||!/^[a-f0-9]{32}$/.test(m.id)||typeof m.seq!=='string'||m.seq.length>48)return
   if(c.colorBusy||Date.now()-(c.colorWrite||0)<300)return
   const key=m.id,v=m.data
   if(v&&(!Array.isArray(v.clears)||v.clears.length!==3||!v.clears.every(n=>Number.isSafeInteger(n)&&n>=0)||
     typeof v.name!=='string'||!v.name.trim()||v.name.length>24||!v.art||
     !parts.every(p=>typeof v.art[p]==='string'&&/^(#[a-fA-F0-9]{6}@[a-fA-F0-9]{6}|data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/=]+)$/.test(v.art[p]))))return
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
   if(m.op==='profile')return save(c,m).catch(console.error)
 }
 return {handle}
})()
