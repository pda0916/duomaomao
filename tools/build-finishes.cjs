// Build the shared close-up materials and the 20 static lighting tiles.
// NODE_PATH must include sharp and playwright-core. Run update-assets.cjs afterwards.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const sharp=require('sharp'),{chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..')
const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x))
const pixel=x=>Math.round(clamp(x,0,255))

// Use the original map builders without fetching art or connecting to any lobby.
// The ground pass deliberately ignores moving scenery, hanging objects and roofs.
async function layout(id){
  const world=stationMaps[id],boxes=[],lamps=[],[rx,rz]=MAP_BOUNDS[id]
  const add=(x,z,w,d,y,h)=>{
    if(![x,z,w,d,y,h].every(Number.isFinite)||y>1.48||y+h<.095||h<.025||
      w*d<.018||w*d>rx*rz*1.45||Math.abs(x)>rx+.2||Math.abs(z)>rz+.2)return
    boxes.push([x,z,w,d,Math.max(0,y),Math.min(4,y+h)])
  }
  if(world.battleOnly){
    for(const c of world.cover)add(c.x,c.z,c.w,c.d,c.y,c.h)
  }else{
    ensureStation(id)
    world.root.updateMatrixWorld(true)
    const aabb=new THREE.Box3(),p=new THREE.Vector3()
    const walk=o=>{
      if(!o.visible||o.userData.animated||o.userData.spinCarry||o.isInstancedMesh)return
      if(o.isMesh&&o.material&&!Array.isArray(o.material)){
        const m=o.material
        if(!m.transparent&&o.geometry.attributes.position){
          if(!o.geometry.boundingBox)o.geometry.computeBoundingBox()
          const b=aabb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)
          add((b.max.x+b.min.x)/2,(b.max.z+b.min.z)/2,b.max.x-b.min.x,b.max.z-b.min.z,b.min.y,b.max.y-b.min.y)
          if(m.emissive?.getHex()&&m.emissiveIntensity>.14){
            p.setFromMatrixPosition(o.matrixWorld)
            if(p.y>.25&&p.y<4.3&&lamps.every(l=>Math.hypot(l[0]-p.x,l[1]-p.z)>1.1))
              lamps.push([p.x,p.z,p.y,m.emissive.getHex()])
          }
        }
      }
      for(const c of o.children)walk(c)
    }
    for(const obj of world.root.children)walk(obj)
  }
  const light=stationLighting[id]
  if(light)for(const src of [light.lamp,light.ceiling])lamps.push([src[0],src[2],src[1],src[3]])
  const sun=light?.key||(['market','taipei'].includes(id)?[-21,15,-9]:id==='bunker'?[-11,23,7]:[-14,23,-12])
  return {id,boxes,lamps,sun,rx,rz}
}
async function layouts(){
  const html=require('../tests/partial-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
  const b=await chromium.launch({channel:'msedge',args:['--disable-background-networking','--mute-audio']})
  try{
    const p=await b.newPage({viewport:{width:390,height:680},isMobile:true,serviceWorkers:'block'})
    await p.addInitScript(()=>{
      window.NoGpu=class{constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}setPixelRatio(){}setSize(){}render(){}}
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      const request=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==='animate'?0:request(f)
    })
    await p.route('**/*',r=>r.request().url()==='https://localhost/'?r.fulfill({contentType:'text/html;charset=utf-8',body:html}):r.abort())
    await p.goto('https://localhost/',{timeout:90000})
    await p.waitForFunction(()=>window.gameReady)
    const ids=await p.evaluate(()=>Object.keys(stationMaps).sort())
    assert.equal(ids.length,20)
    const data=[]
    for(const id of ids){
      const map=await p.evaluate(layout,id)
      assert(map.boxes.length,id+' has no ground geometry')
      data.push(map)
      console.log(id,map.boxes.length,'footprints',map.lamps.length,'lamps')
    }
    return data
  }finally{await b.close()}
}

// The three channels carry independent, seamless, neutral detail layers.
// Red is mineral grain, green is cut wood and blue is brushed metal.
function surfaces(n){
  const out=Buffer.alloc(n*n*3),tau=Math.PI*2
  let seed=4728
  const noise=()=>((seed=seed*16807%2147483647)/2147483647)-.5
  function field(w,h=w){
    const a=Float32Array.from({length:w*h},noise)
    return (x,y)=>{
      const u=x*w,v=y*h,i=Math.floor(u),j=Math.floor(v)
      const p=i&(w-1),q=(i+1)&(w-1),row=(j&(h-1))*w,next=((j+1)&(h-1))*w
      let s=u-i,t=v-j;s=s*s*(3-2*s);t=t*t*(3-2*t)
      return ((1-s)*a[row+p]+s*a[row+q])*(1-t)+((1-s)*a[next+p]+s*a[next+q])*t
    }
  }
  const rock=[4,8,16,32,64,128,256,512].map(k=>field(k))
  const wood=field(8,32),fiber=field(16,512),brushed=field(32,1024)
  const stone=(x,y)=>rock.reduce((a,f,i)=>a+f(x,y)*(i<4?19:13),0)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=i/n,y=j/n,k=(j*n+i)*3,h=stone(x,y)
    const slope=h-stone(x-2/n,y-2/n)
    const veins=Math.max(0,1-Math.abs(h+7)*.35)
    out[k]=pixel(130+h*.85+slope*1.05+noise()*23-veins*10)
    const warp=wood(x,y)*.028+rock[0](x,y)*.052
    const t=y+warp,grain=56*t+fiber(x,t)*.12
    const growth=Math.sin(tau*grain)+.42*Math.sin(tau*(grain*2+wood(x,y)))
    const ring=Math.pow(Math.max(0,growth*.75),4)
    out[k+1]=pixel(134+wood(x,y)*31+fiber(x,t)*26+noise()*12-ring*47+growth*6)
    const hairline=brushed(x,y)
    out[k+2]=pixel(128+hairline*38+fiber(x*2,y*2)*10+noise()*8+rock[1](x,y)*12)
  }
  return out
}

// Bake soft occlusion at three radii and indirect lighting. Only low-frequency
// penumbra and bounced light are stored here; moving shadows keep their live pass.
function tile({boxes,lamps,sun,rx,rz},size){
  const scaleX=size/(rx*2),scaleZ=size/(rz*2),len=size*size
  const occlusion=new Float32Array(len),indirect=new Float32Array(len*3)
  const sx=sun[0]/sun[1],sz=sun[2]/sun[1]
  function bounds(x,z,w,d,paint){
    const x0=Math.max(0,Math.floor((x-w+rx)*scaleX)),x1=Math.min(size,Math.ceil((x+w+rx)*scaleX))
    const z0=Math.max(0,Math.floor((z-d+rz)*scaleZ)),z1=Math.min(size,Math.ceil((z+d+rz)*scaleZ))
    for(let j=z0;j<z1;j++)for(let i=x0;i<x1;i++)
      paint(j*size+i,(i+.5)/scaleX-rx-x,(j+.5)/scaleZ-rz-z)
  }
  for(const [x,z,w,d,y,h] of boxes){
    const area=Math.min(1,Math.sqrt(w*d)*1.85),mass=area*Math.min(1,h*2.5)*Math.exp(-y*1.9)
    const shift=Math.min(h,.9)*.35
    bounds(x,z,w/2+1.6,d/2+1.6,(k,u,v)=>{
      const dist=Math.hypot(Math.max(0,Math.abs(u)-w/2),Math.max(0,Math.abs(v)-d/2))
      const edge=Math.hypot(Math.max(0,Math.abs(u+sx*shift)-w/2),Math.max(0,Math.abs(v+sz*shift)-d/2))
      const shade=mass*(.29*Math.exp(-dist*13)+.14*Math.exp(-dist*3.2)+.115*Math.exp(-edge*3.4))
      occlusion[k]=Math.max(occlusion[k],shade)
    })
  }
  for(const [x,z,y,c] of lamps){
    const radius=clamp(.68*y,.65,3.6),color=[c>>16,(c>>8)&255,c&255]
    bounds(x,z,radius,radius,(k,u,v)=>{
      const intensity=clamp(1-(u*u+v*v)/(radius*radius))**3*.16
      for(let j=0;j<3;j++)indirect[k*3+j]+=intensity*(color[j]/255)
    })
  }
  const img=Buffer.alloc(len*3)
  for(let i=0;i<len;i++)for(let j=0;j<3;j++){
    const shade=occlusion[i]*(j===2?.8:j===1?.95:1)
    img[3*i+j]=pixel(192*(1-shade+Math.min(.23,indirect[3*i+j])))
  }
  return img
}
async function main(){
  const maps=await layouts(),size=384
  const width=5*size,height=4*size,atlas=Buffer.alloc(width*height*3,192)
  for(const [i,map] of maps.entries()){
    const data=tile(map,size)
    for(let y=0;y<size;y++){
      const off=3*((Math.floor(i/5)*size+y)*width+(i%5)*size)
      data.copy(atlas,off,3*y*size,3*(y+1)*size)
    }
  }
  const pack=(pixels,width,height)=>sharp(pixels,{raw:{width,height,channels:3}}).webp({lossless:true,effort:3}).toBuffer()
  const [light,material]=await Promise.all([pack(atlas,width,height),pack(surfaces(1024),1024,1024)])
  const meta=Buffer.from(JSON.stringify({format:1,ids:maps.map(m=>m.id),light:light.length,material:material.length}))
  const length=Buffer.alloc(4);length.writeUInt32LE(meta.length)
  const bytes=Buffer.concat([length,meta,light,material])
  const file=path.join(root,'assets/finishes.pack')
  if(process.argv.includes('--check'))assert(bytes.equals(fs.readFileSync(file)),'Stale surface asset')
  else fs.writeFileSync(file,bytes)
  console.log('PASS lighting and surface pack',bytes.length,'bytes',light.length,material.length)
}
module.exports={layout,tile}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1})
