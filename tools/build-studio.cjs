// Run after bake-studio.cjs. Pack one scene at a time, no GPU assets shared
// across level boundaries. Each texel stores indirect light and two signed slopes.
// Rebuild the integrity manifest with tools/update-assets.cjs after changes.
const fs=require('node:fs'),path=require('node:path'),sharp=require('sharp')
const {tile}=require('./build-finishes.cjs')
const {Worker,isMainThread,workerData}=require('node:worker_threads')
const dir=path.resolve(__dirname,'../../studio-bake')
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const frac=x=>x-Math.floor(x)
const smooth=t=>t*t*(3-2*t)
const smoothEdge=(d,r)=>smooth(clamp(1-Math.abs(d)/r))
const grid=x=>Math.abs(frac(x+.5)-.5)
const settings={
  chronocat:['wood'],
  home:['marble',8,18],office2:['porcelain',28,20],marvelhq:['marble'],marvelspace:['alloy'],
  bunker:['concrete',16,12],harbor:['alloy',16,12],canyon:['sand',40,24],taipei:['road'],
  market:['brick'],marvelcity:['road'],hunter:['marble'],mugen:['slate'],yangmei:['brick'],
  infinity:['wood'],onepiece:['oak'],vale:['porcelain'],budokai:['slate'],sanctuary:['marble'],park:['moss']
}
function noise(seed,n){
  let s=seed
  const f=Float32Array.from({length:n*n},()=>((s=s*16807%2147483647)/2147483647)*2-1)
  return function(u,v){
    const x=Math.floor(u),y=Math.floor(v),dx=smooth(u-x),dy=smooth(v-y)
    const a=x&(n-1),b=(x+1)&(n-1),c=(y&(n-1))*n,d=((y+1)&(n-1))*n
    return ((1-dx)*f[c+a]+dx*f[c+b])*(1-dy)+((1-dx)*f[d+a]+dx*f[d+b])*dy
  }
}
async function bake(id){
  const map=JSON.parse(fs.readFileSync(path.join(dir,id+'.json')))
  const [style,cols,rows]=settings[id],seed=Array.from(id).reduce((n,c)=>(n*31+c.charCodeAt(0))%100003,13)
  const wood=style==='wood'||style==='oak',slab=style==='slate'||style==='brick'||style==='sand'
  const city=style==='road',natural=style==='moss',metal=style==='alloy',polished=style==='marble'||style==='porcelain'
  const outdoor=['park','budokai','sanctuary','onepiece','marvelcity','vale','market'].includes(id)
  // Cap memory by the area of a single active field, maintaining extra pixel density in small rooms.
  const w=map.rx>=15?3072:map.rx<6?1536:2560,h=map.rz<=6?1792:map.rz>=12?2560:map.rx<6?3072:2304
  const len=w*h,raw=Buffer.allocUnsafe(len*3),height=new Float32Array(len)
  const f=noise(seed,256),grain=noise(seed+17,512)
  const light=await sharp(tile(map,512),{raw:{width:512,height:512,channels:3}})
    .resize(w,h,{fit:'fill'}).removeAlpha().raw().toBuffer()
  const ox=map.rx*2/w,oz=map.rz*2/h
  for(let y=0;y<h;y++){
    const v=(y+.5)/h,z=(2*v-1)*map.rz
    for(let i=0;i<w;i++){
      const k=y*w+i,u=(i+.5)/w,x=(2*u-1)*map.rx
      const wide=f(x*.82,z*.82),warp=f(x*2.3+wide*.4,z*3.6)
      const facets=f(x*9,z*8),speck=grain(x*43,z*41),dust=grain(x*97,z*103)
      const edge=cols?Math.min(grid(u*cols)*2*map.rx/cols,grid(v*rows)*2*map.rz/rows):100
      const mortar=cols?smoothEdge(edge,.012):0
      let tone=0,bump=0
      if(wood){
        const a=z+wide*.037+facets*.0025+f(x*2,z*18)*.009
        const streak=f(x*1.5,a*71),knot=grid(10*a+warp*.09)
        const ring=smoothEdge(knot,.10)
        const seam=id==='onepiece'?smoothEdge(grid((z+8+.009)/.4),.029):0
        tone=.048*streak+.041*wide+.035*speck-.11*ring-.18*seam
        bump=.16*streak-.29*ring-.74*seam+.037*dust
      }else if(metal){
        const brush=grain(x*8,z*132),wear=clamp((facets+wide-.55)*.9)
        const scuff=smoothEdge(grid(x*.95+z*.22+.004*facets),.012)*wear
        tone=.045*brush+.043*warp+.07*scuff-.11*mortar+.025*speck
        bump=.13*brush+.19*scuff-.7*mortar+.036*speck
      }else if(polished){
        // Branching mineral veins, inlaid tile edges and a broad polished sheen.
        const a=x*.74-z*.41+wide*.39+warp*.078+facets*.035+speck*.006
        const vein=smoothEdge(grid(a),.027)+smoothEdge(grid(a+.086*warp),.015)*.46
        const strength=style==='marble'?.071:.021
        tone=strength*(wide*.54+warp*.3+facets*.21-vein)+.013*speck-.13*mortar
        bump=.018*speck+.046*facets+.13*strength*vein-.67*mortar
      }else{
        const vein=smoothEdge(grid(x*.51+z*.28+wide*.16+warp*.11+facets*.035),.012)
        const pits=clamp((speck+dust-1.03)*1.72)
        const moss=natural?clamp((wide+warp*.45+speck*.18)*1.5):0
        tone=.055*facets+.064*speck+.04*wide+.032*dust-.18*pits-.13*mortar-.08*moss
        if(slab||natural)tone-=.09*vein
        if(city)tone*=.78
        bump=.15*facets+.16*speck+.086*dust-.5*pits-.92*mortar-.17*vein
      }
      // Soft indirect skylight, dapple and window mullions baked in world coordinates.
      let sunlight=0
      if(id==='home'||id==='office2'){
        const dx=x-.27*z+.28,dz=z+x*.26+(id==='home'?2.92:.85)
        const lobe=smoothEdge(dx,id==='home'?3.8:6.5)*smoothEdge(dz,3.6)
        sunlight=lobe*(.235-.19*smoothEdge(grid(dx*.9),.048)-.13*smoothEdge(grid(dz*.58),.03))
      }else if(outdoor){
        const dapple=smooth(clamp(.65+f(x*.31,z*.34)*.72+.51*warp+.18*facets))
        sunlight=.044-.18*dapple*smooth(clamp((Math.abs(x)/map.rx-.35)*2.6))
      }else if(['yangmei','mugen','infinity','hunter'].includes(id)){
        sunlight=.09*smoothEdge(grid(z/3.65+.025),.41)*smoothEdge(x,map.rx*.95)
      }
      raw[3*k]=Math.round(clamp(193*(1+tone+sunlight)*(.24+.76*light[k*3+1]/192),57,255))
      height[k]=bump
    }
  }
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const k=j*w+i
    const dx=height[k+(i>0?-1:0)]-height[k+(i<w-1?1:0)]
    const dz=height[k+(j>0?-w:0)]-height[k+(j<h-1?w:0)]
    raw[3*k+1]=Math.round(clamp(128+dx*72,8,248))
    raw[3*k+2]=Math.round(clamp(128+dz*72,8,248))
  }
  const faces=Array.from({length:6},(_,i)=>fs.readFileSync(path.join(dir,id+i+'.webp')))
  const surface=await sharp(raw,{raw:{width:w,height:h,channels:3}}).webp({quality:96,smartSubsample:true,effort:4}).toBuffer()
  const header=Buffer.from(JSON.stringify({format:1,id,w,h,origin:map.origin,style,surface:surface.length,faces:faces.map(f=>f.length)}))
  const size=Buffer.alloc(4);size.writeUInt32LE(header.length)
  const bytes=Buffer.concat([size,header,surface,...faces])
  fs.writeFileSync(path.join(__dirname,'../assets/vista'+id+'.pack'),bytes)
  console.log(id,w,h,bytes.length)
}
if(isMainThread){
  const q=process.argv.length>2?process.argv.slice(2):Object.keys(settings)
  function run(){
    const id=q.shift()
    if(!id)return
    new Worker(__filename,{workerData:id}).once('exit',code=>{if(code)process.exitCode=code;else run()})
  }
  for(let i=0;i<3;i++)run()
}else bake(workerData).catch(e=>{console.error(e);process.exitCode=1})
