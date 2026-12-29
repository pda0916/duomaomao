// Offline build of the original ordinary-map canvases (after lighting) and common 3D primitives.
// node tools/build-stations.cjs [--check], then node tools/update-assets.cjs.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),assert=require('node:assert/strict')
const sharp=require('sharp') // lossless WebP, no resolution changes
const {chromium}=require('playwright-core')
const base=path.resolve(__dirname,'..'),check=process.argv.includes('--check')
async function capture(id){
  const T=THREE,seen=new Map(),maps=new Map()
  const shape=stationShape,surface=stationSurface
  const encode=a=>{
    let s=''
    const bytes=new Uint8Array(a.buffer,a.byteOffset,a.byteLength)
    for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192))
    return btoa(s)
  }
  stationSurface=(key,draw)=>{
    const t=surface(key,draw)
    maps.set(key,t.image)
    return t
  }
  stationShape=(type,...args)=>{
    const g=shape(type,...args)
    if(!stationBuild||!['SphereGeometry','CylinderGeometry','BoxGeometry'].includes(type))return g
    const key=type+':'+args.join(',')
    const hit=seen.get(key)
    if(hit)hit.count++
    else if(g.index?.array instanceof Uint16Array&&g.index.count%2===0)
      seen.set(key,{key,count:1,g:new T.BufferGeometry().copy(g),parameters:g.parameters,type})
    return g
  }
  try{applyMap(id,null)}finally{stationShape=shape;stationSurface=surface}
  const templates=[...seen.values()].filter(t=>t.count>=2||t.g.attributes.position.count>=60)
    .sort((a,b)=>b.count*b.g.attributes.position.count-a.count*a.g.attributes.position.count)
    .slice(0,48)
  const shapes=[],buffers=[]
  for(const {key,g,parameters,type} of templates){
    shapes.push([key,type,parameters,g.groups,g.attributes.position.count,g.index.count])
    for(const a of [g.attributes.position,g.attributes.normal,g.attributes.uv,g.index])buffers.push(encode(a.array))
  }
  const textures=[]
  for(const [key,img] of maps){
    const blob=await new Promise(resolve=>img.toBlob(resolve,'image/png'))
    textures.push([key,img.width,img.height,encode(new Uint8Array(await blob.arrayBuffer()))])
  }
  return {textures,shapes,buffers}
}
async function main(){
  const html=fs.readFileSync(path.join(base,'index.html'),'utf8').replace('new THREE.WebGLRenderer(','new window.NoGpu(')
  const browser=await chromium.launch({channel:'msedge',args:['--disable-background-networking']})
  try{
    const page=await browser.newPage({viewport:{width:360,height:600},isMobile:true,hasTouch:true,serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',r=>r.request().url()==='https://localhost/'?r.fulfill({contentType:'text/html',body:html}):r.abort())
    await page.addInitScript(()=>{
      window.NoGpu=class{constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}setPixelRatio(){} setSize(){} render(){}}
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      const raf=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==='animate'?0:raf(f)
    })
    await page.goto('https://localhost/',{timeout:90000})
    const ids=await page.evaluate(()=>{
      const ids=Object.values(stationMaps).filter(m=>!m.battleOnly).map(m=>m.id)
      return ids.filter(id=>id!==currentBase).concat(currentBase)
    })
    for(const id of ids){
      if(process.argv.includes('--only')&&id!==process.argv[process.argv.indexOf('--only')+1])continue
      const {textures,shapes,buffers}=await page.evaluate(capture,id)
      assert.equal(textures[0]?.[0],'floor',id)
      const parts=await Promise.all(textures.map(t=>sharp(Buffer.from(t[3],'base64')).webp({lossless:true,effort:2}).toBuffer()))
      const meta={id,version:1,textures:textures.map(([k,w,h],i)=>[k,w,h,parts[i].length]),shapes}
      const header=Buffer.from(JSON.stringify(meta)),length=Buffer.alloc(4)
      assert(header.length<65536);length.writeUInt32LE(header.length)
      const raw=Buffer.concat(buffers.map(b=>Buffer.from(b,'base64')))
      const out=Buffer.concat([length,header,...parts,zlib.gzipSync(raw,{level:9})])
      const file=path.join(base,'assets',id+'.pack')
      if(check)assert(out.equals(fs.readFileSync(file)),id+' pack changed')
      else fs.writeFileSync(file,out)
      console.log(id,shapes.length,'templates',out.length,'bytes')
    }
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
