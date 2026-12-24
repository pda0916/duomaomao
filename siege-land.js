// One world projection for the tactical map and the ground material.
window.MarchLand=(()=>{
 const M=Marches,T=THREE,{X,Z}=M
 let chart
 function drawMap(){
  if(chart)return chart
  const c=chart=document.createElement('canvas')
  c.width=X*2;c.height=Z*2
  const ctx=c.getContext('2d')
  ctx.translate(X,Z)
  const img=ctx.createImageData(c.width,c.height),data=img.data
  for(let v=-Z;v<Z;v+=4)for(let u=-X;u<X;u+=4){
   const h=M.elevation(u,v),s=(h-M.elevation(u+3,v+3))*11
   const a=Math.min(1,h/25),b=Math.max(0,Math.min(1,(-v-710+h*12)/500))
   const red=123+34*a+64*b+s,green=166-28*a+57*b+s,blue=76+44*a+145*b+s
   for(let y=0;y<4;y++)for(let x=0;x<4;x++){
    const i=4*((v+Z+y)*c.width+u+X+x),j=Math.random()*10
    data[i]=red+j;data[i+1]=green+j;data[i+2]=blue+j;data[i+3]=255
   }
  }
  ctx.putImageData(img,0,0)
  const line=(col,w)=>{ctx.strokeStyle=col;ctx.lineWidth=w;ctx.stroke()}
  ctx.beginPath()
  for(let i=-X;i<=X;i+=2)ctx.lineTo(i,M.river(i))
  line('#d1bd85',56);line('#4ab6c7',46);line('#258fae',30)
  for(const {a,b} of M.roads){
   ctx.beginPath();ctx.moveTo(a.x,a.z);ctx.lineTo(b.x,b.z)
   line('#977145',13);line('#e4bf80',9)
  }
  for(const t of M.towns){
   ctx.fillStyle='#c9af7c';ctx.fillRect(t.x-46,t.z-44,92,88)
   ctx.fillStyle='#dad2b2';ctx.fillRect(t.x-7,t.z-45,14,90)
  }
  return c
 }
 function atlas(el,pick,won,position){
  const w=document.createElement('div')
  w.style.cssText='position:relative;width:min(100%,max(244px,47dvh));aspect-ratio:184/228;isolation:isolate;margin:5px auto;border-radius:14px;overflow:hidden;box-shadow:0 0 0 2px #c7a566'
  const c=document.createElement('canvas');c.width=920;c.height=1140
  c.style.cssText='width:100%;height:100%;position:absolute;inset:0'
  const g=c.getContext('2d');g.drawImage(drawMap(),0,0,920,1140)
  g.translate(X/2,Z/2)
  // Ridge silhouettes and forest clusters sit below the labels and above the relief.
  const tri=(x,y,s,color)=>{
   g.fillStyle=color;g.beginPath();g.moveTo(x-s,y);g.lineTo(x,y-1.65*s);g.lineTo(x+s,y);g.fill()
  }
  for(let n=0;n<2300;n++){
   const x=Math.sin(n*23.7)*448,z=Math.sin(n*38.38+1)*560
   if(Math.abs(M.river(2*x)-z*2)<36)continue
   const h=M.elevation(2*x,2*z)
   if(h>12){
    const r=h*.9
    tri(x,z,r,'#52676c')
    g.fillStyle='#899889';g.beginPath();g.moveTo(x-r,z);g.lineTo(x,z-1.65*r);g.lineTo(x+r*.15,z);g.fill()
    tri(x,z-r*1.1,r*.34,'#fcf6e4')
   }else if(h>3&&h<8){
    tri(x,z,6,'#215743');tri(x,z-3,4,'#3e8859')
   }
  }
  g.lineCap='round'
  for(const {a,b} of M.roads){
   g.beginPath();g.moveTo(a.x/2,a.z/2);g.lineTo(b.x/2,b.z/2)
   g.lineWidth=6;g.strokeStyle='#835930';g.stroke()
   g.lineWidth=3;g.strokeStyle='#ffdf8d';g.stroke()
  }
  g.fillStyle='#fff6cd';g.font='bold 27px serif';g.shadowColor='#294836';g.shadowBlur=6
  g.fillText('北 ↑',-433,-510);g.fillText('長　江',-240,248)
  for(const t of M.towns){
   g.save();g.translate(t.x/2,t.z/2)
   for(const j of [-1,1,0]){
    const x=j*33,y=-34+Math.abs(j)*7
    g.fillStyle='#f5d794';g.fillRect(x-13,y,26,25)
    g.fillStyle='#852e1d';g.fillRect(x-5,y+8,10,17)
    g.fillStyle='#24344b';g.beginPath();g.moveTo(x-24,y);g.lineTo(x,y-19);g.lineTo(x+24,y);g.fill()
   }
   g.restore()
   const b=document.createElement('button')
   b.dataset.index=t.i
   b.style.cssText='position:absolute;left:'+50*(1+t.x/X)+'%;top:'+50*(1+t.z/Z)+'%;transform:translate(-50%,-20%);border:1px solid #ffdd88;border-radius:7px;background:#142035ea;color:#fff2ba;font:bold clamp(11px,3.25vw,14px) system-ui;line-height:1.2;white-space:pre;padding:2px;min-height:31px;min-width:44px;box-shadow:0 3px 6px #13221988'
   b.textContent=t.name+'\n'+(won(t.i)?'★':'')+'Lv.'+t.lv
   b.onclick=()=>pick(t,b);w.append(b)
  }
  if(position){
   const dot=document.createElement('span')
   dot.style.cssText='position:absolute;pointer-events:none;width:12px;height:12px;background:cyan;border-radius:50%;border:2px solid white;box-shadow:0 0 0 4px #06adb6a0;transform:translate(-50%,-50%);left:'+50*(1+position.x/X)+'%;top:'+50*(1+position.z/Z)+'%'
   w.append(dot)
  }
  w.prepend(c);el.replaceChildren(w)
 }
 function build(scene,sun,renderer){
  const tex=new T.CanvasTexture(drawMap());tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4
  const land=new T.MeshLambertMaterial({map:tex})
  const tiles=new Map(),edge=96
  function tile(i,j){
   const geo=new T.PlaneGeometry(edge,edge,32,32).rotateX(-Math.PI/2)
   const {position:p,uv}=geo.attributes
   for(let n=0;n<p.count;n++){
    const x=p.getX(n)+(i+.5)*edge,z=p.getZ(n)+(j+.5)*edge
    p.setY(n,M.elevation(x,z));uv.setXY(n,.5+.5*x/X,.5-.5*z/Z)
   }
   geo.computeVertexNormals()
   const o=new T.Mesh(geo,land);o.position.set((i+.5)*edge,0,(j+.5)*edge)
   o.receiveShadow=true;scene.add(o);tiles.set(i+','+j,o)
  }
  const assets=[]
  function surface(c,w,h,x,y,z,flat=false){
   const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
   if(flat){map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(2,16)}
   const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshLambertMaterial({map}))
   if(flat)m.rotation.x=-Math.PI/2
   m.position.set(x,y,z);m.receiveShadow=true;scene.add(m);assets.push(m)
  }
  const stone=document.createElement('canvas');stone.width=stone.height=512
  const p=stone.getContext('2d')
  p.fillStyle='#987864';p.fillRect(0,0,512,512)
  for(let j=0;j<8;j++)for(let i=-1;i<4;i++){
   const x=i*128+j%2*64,y=j*64
   p.fillStyle='#f8dbac';p.fillRect(x+1,y+1,126,62)
   p.fillStyle=['#cdab85','#dabc96','#d3b28a','#dbb98f'][(i+5*j+8)%4];p.fillRect(x+2,y+3,125,60)
  }
  for(let n=0;n<14000;n++){p.fillStyle=n%2?'#62412418':'#fff8ea26';p.fillRect(Math.random()*512,Math.random()*512,2,1)}
  for(const t of M.towns){
   surface(stone,11.45,92,t.x,.066,t.z,true)
   const sign=document.createElement('canvas');sign.width=512;sign.height=144
   const q=sign.getContext('2d');q.fillStyle='#152238';q.fillRect(0,0,512,144)
   q.strokeStyle=q.fillStyle='#ffd476';q.lineWidth=7;q.strokeRect(6,6,500,132)
   q.font='bold 104px serif';q.textAlign='center';q.fillText(t.name,256,109)
   surface(sign,5.8,1.65,t.x,5.75,t.z-10.2)
  }
  const skyMap=document.createElement('canvas');skyMap.width=1024;skyMap.height=512
  const g=skyMap.getContext('2d'),gr=g.createLinearGradient(0,20,0,285)
  gr.addColorStop(0,'#3165b8');gr.addColorStop(.6,'#62bbf5');gr.addColorStop(1,'#ffedc7')
  g.fillStyle=gr;g.fillRect(0,0,1024,512)
  g.filter='blur(2px)';g.fillStyle='rgba(255,252,229,.60)'
  for(let i=0;i<30;i++)for(let j=0;j<5;j++){
   g.beginPath();g.ellipse((i*167)%1000+12*j,130+(i*23)%116+3*Math.sin(j),17,4+j%3*2,0,0,7);g.fill()
  }
  const skyTex=new T.CanvasTexture(skyMap);skyTex.colorSpace=T.SRGBColorSpace
  const sky=new T.Mesh(new T.SphereGeometry(267,48,24),new T.MeshBasicMaterial({side:T.BackSide,map:skyTex,fog:false}));scene.add(sky)
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
  sun.castShadow=true;scene.add(sun.target)
  sun.shadow.mapSize.set(1024,1024)
  Object.assign(sun.shadow.camera,{left:-28,right:28,top:28,bottom:-28,near:1,far:135})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias=-.0006;sun.shadow.normalBias=.045
  let last='',sx=Infinity,sz=Infinity
  return {
   move(x,y,z){
    sky.position.set(x,y,z)
    if(Math.abs(x-sx)+Math.abs(z-sz)>4){
     sx=x;sz=z;sun.target.position.set(x,y,z);sun.position.set(x+34,y+56,z+23)
    }
    const a=Math.floor(x/edge),b=Math.floor(z/edge),key=a+','+b
    if(key===last)return
    last=key
    for(const [id,o] of tiles)if(Math.abs(o.position.x-x)>edge*3||Math.abs(o.position.z-z)>edge*3){scene.remove(o);o.geometry.dispose();tiles.delete(id)}
    for(let i=a-2;i<=a+2;i++)for(let j=b-2;j<=b+2;j++)if(!tiles.has(i+','+j))tile(i,j)
   },
   dispose(){for(const a of assets){a.material.map.dispose();a.material.dispose();a.geometry.dispose()}for(const o of tiles.values())o.geometry.dispose();tex.dispose();land.dispose();sky.geometry.dispose();sky.material.dispose();skyTex.dispose();sun.shadow.dispose()}
  }
 }
 return {atlas,build}
})()
