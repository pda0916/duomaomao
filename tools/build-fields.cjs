// Run with Node, playwright-core, Edge and sharp. The source is the game's own
// full-detail field builder. No external assets or network access are required.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict")
const {gzipSync}=require("node:zlib"),{chromium}=require("playwright-core"),sharp=require("sharp")
const root=path.resolve(__dirname,"..")
const pack=(header,parts)=>{
  const json=Buffer.from(JSON.stringify(header)),size=Buffer.alloc(4)
  size.writeUInt32LE(json.length)
  return Buffer.concat([size,json,Buffer.alloc((4-json.length%4)%4),...parts])
}

async function extract(id){
  const start=performance.now()
  const plan=planField(stationMaps[id])
  while(!plan.ready)plan.steps.next()
  const groups=[],images={}
  // Transfer raw typed arrays in order. The file also stores the original
  // draw groups, so camera fades and shadow casting still work independently.
  async function emit(bytes){
    const u=new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    let chunk=""
    for(let i=0;i<u.length;i+=24576){
      chunk+=btoa(String.fromCharCode(...u.subarray(i,i+24576)))
      if(chunk.length>=524288){await window.writeMesh(chunk);chunk=""}
    }
    if(chunk)await window.writeMesh(chunk)
  }
  const generated=performance.now()-start
  for(const group of plan.root.children){
    if(!group.isGroup){
      if(group.material.map)images[group.material.side===THREE.BackSide?"sky":"floor"]=group.material.map.image
      else if(!group.isMesh||group.position.y!==-.12)throw Error("Unknown field object")
      continue
    }
    const info={name:group.name,decor:!!group.userData.scenery}
    groups.push(info)
    for(const m of group.children){
      if(m.userData.animated){images.water=m.material.map.image;continue}
      const geo=m.geometry,d=fieldDetails.get(geo)
      if(!d||info.vertices||!m.castShadow||!m.receiveShadow)throw Error("Unexpected batch")
      images.grain=m.material.map.image
      geo.computeBoundingBox()
      const lod=sceneryLOD(geo,d.curves),b=geo.boundingBox,s=geo.boundingSphere
      Object.assign(info,{vertices:geo.attributes.position.count,indices:geo.index.count,
        far:lod?.far.index.count||0,error:lod?.error||0,bounds:[...b.min,...b.max,...s.center,s.radius],
        solids:d.solids.map(box=>[...box.min,...box.max])})
      for(const name of ["position","normal","color","uv"])await emit(geo.attributes[name].array)
      await emit(geo.index.array)
      if(lod)await emit(lod.far.index.array)
    }
  }
  for(const [name,canvas] of Object.entries(images)){
    await window.writeTexture(name,canvas.toDataURL("image/png").split(",")[1])
  }
  clearFieldArt({...plan,uploaded:true})
  return {groups,generated}
}

async function main(){
  const browser=await chromium.launch({channel:"msedge",args:["--mute-audio","--disable-background-networking"]})
  try{
    const html=fs.readFileSync(path.join(root,"index.html"),"utf8")
      .replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
      .replace("function updateCamera(dt){",()=> "window.extract="+extract.toString()+";\nfunction updateCamera(dt){")
    const p=await browser.newPage({serviceWorkers:"block",isMobile:true,viewport:{width:390,height:680}})
    await p.addInitScript(()=>{
      window.NoGpu=class{constructor(){this.shadowMap={};this.domElement=document.createElement("canvas")}render(){}setSize(){}setPixelRatio(){}}
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      const raf=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==="animate"?0:raf(f)
    })
    await p.route("**/*",r=>r.request().url()==="https://localhost/"?r.fulfill({contentType:"text/html",body:html}):r.abort())
    p.on("pageerror",e=>console.error(e.message.slice(0,200)))
    let blocks,textures
    await p.exposeFunction("writeMesh",data=>{blocks.push(Buffer.from(data,"base64"))})
    await p.exposeFunction("writeTexture",async(name,data)=>{
      textures[name]=await sharp(Buffer.from(data,"base64")).webp({lossless:true,effort:3}).toBuffer()
    })
    await p.goto("https://localhost/",{timeout:90000})
    fs.mkdirSync(path.join(root,"assets"),{recursive:true})
    const fields=["canyon","harbor","market","park","bunker","taipei"]
    const requested=process.argv.slice(2)
    for(const id of requested.length?requested:fields){
      assert(fields.includes(id),"Unknown battle field "+id)
      blocks=[];textures={}
      const {groups,generated}=await p.evaluate(id=>window.extract(id),id)
      assert(textures.floor&&textures.sky&&textures.grain&&!!textures.water===(id==="park"))
      const raw=pack(groups,blocks),model=gzipSync(raw)
      const sizes=Object.fromEntries(Object.entries(textures).map(([k,v])=>[k,v.length]))
      const file=pack({format:1,id,bytes:raw.length,gzip:model.length,sizes},[model,...Object.values(textures)])
      fs.writeFileSync(path.join(root,"assets",id+".bin"),file)
      console.log(id,{ms:Math.round(generated),groups:groups.length,raw:raw.length,gzip:model.length,sizes,total:file.length})
    }
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e.stack?.slice(0,900));process.exitCode=1})
