// Chang'an trial. Field coordinates, movement and colliders use the duel engine.
window.Capital=(()=>{
 const cover=[]
 const put=(x,z,w,d,h,k,y=0)=>cover.push([x,z,w,d,h,k,y])
 for(const s of [-1,1]){
  put(10.25*s,-2,17.5,1.4,2.45,'wall')
  put(2.25*s,-2,1.55,2,3.7,'tower')
  put(13*s,-2,2.4,2.4,4.4,'tower')
  put(s*18,-10,1.3,16,2.4,'wall')
  put(9*s,-17,18,1.3,2.4,'wall')
  for(let n=0;n<14;n++)put(7*s,.16+n*.31,1.4,.31,(14-n)*.17,'step')
  for(const z of [-7,-13])for(const a of [5,10,14])put(a*s,z,2.9,2.5,2.5+a%3*.24,'house')
  for(const z of [8.5,13,17]){
   put(s*4.8,z,2.6,2.1,2.3,'house')
   put(s*2.5,z,1.45,1.05,1.25,'stall')
   put(s*10,z,3.6,2.2,2.65,'house')
  }
  for(let n=0;n<13;n++)put(s*(13+n%4*2.3),-15+n*2.7,.32,.32,1.45,'tree')
  for(const z of [1,7,11,15,18])put(s*(1.83+Math.abs(z%3)*.26),z,.23,.23,1.2,'tree')
  put(s*1.03,4.4,.09,3.8,.37,'rail',.15)
 }
 put(0,4.4,2.15,4,.15,'bridge')
 put(0,-2,3.2,1.6,1.05,'lintel',1.88)
 put(0,-13,5,3.3,4,'palace')
 return {cover,art(world,T){
  const root=world.root,geo=[new T.BoxGeometry(),new T.SphereGeometry(.5,10,8),new T.ConeGeometry(.5,1,9)],items=[[],[],[]]
  const add=(x,y,z,w,h,d,c,k=0,rot=0)=>items[k].push([x,y,z,w,h,d,c,rot])
  let seed=33
  const rand=()=>((seed=seed*16807%2147483647)/2147483647)
  const red=0xb33420,gold=0xffb92e,wood=0x804222,tile=0x324766
  function roof(x,y,z,w,d,col){
   for(let j=0;j<6;j++){
    const a=w+.5-j*w*.125,b=d+.5-j*d*.154
    add(x,y+j*.068,z,a,.085,b,col)
    if(!j)for(const s of [-1,1])for(const r of [-1,1])add(x+s*(a/2-.08),y+.08,z+r*(b/2-.1),.34,.1,.21,col,0,s*.45)
   }
   add(x,y+.42,z,w*.56,.09,.13,gold)
   for(const s of [-1,1])add(x+s*w*.28,y+.5,z,.15,.18,.15,gold,1)
  }
  function flag(x,y,z){
   add(x,y+.58,z,.045,1.42,.045,wood)
   add(x,y+1.31,z,.11,.13,.11,gold,1)
   add(x+.25,y+.91,z,.52,.62,.045,red)
   add(x+.25,y+.91,z,.26,.26,.06,gold,1)
  }
  function tree(x,z,h,pink){
   add(x,h*.44,z,.22,h*.9,.22,wood)
   for(let j=0;j<11;j++){
    const a=j*2.4,b=j%3*.27
    add(x+Math.cos(a)*b,h*(.98-.13*(j%3))+rand()*.23,z+Math.sin(a)*b,.9,.82,.92,(pink?[0xf97999,0xffb2cf,0xffdae2]:[0x489939,0x76bf36,0x247644])[j%3],1)
   }
  }
  if(window.Capital.army){

   for(const s of [-1,1]){
    for(let i=0;i<24;i++){
     const z=47-4*i
     add(s*3.52,.009,z,.16,.024,3.98,0xe9bd82)
     add(s*3.72,.009,z,.2,.027,3.98,0x59453a)
     if(i%3!==0)continue
     const x=s*4.15
     add(x,1.92,z,.086,3.84,.086,wood)
     add(x,3.52,z,1.14,.08,.08,gold)
     add(x,2.58,z,.88,1.88,.062,red)
     for(const r of [-1,1])add(x+r*.37,2.59,z,.04,1.83,.08,gold)
     add(x,2.73,z,.55,.55,.08,gold,0,.785)
     add(x,2.73,z,.36,.36,.094,red,0,.785)
     add(x,3.93,z,.17,.27,.17,gold,1)
     add(x,.19,z,.52,.38,.52,tile)
    }
    for(const z of [35,22,7,-10,-27]){
     const x=5.7*s
     tree(x,z,2.45,z===35||z===7)
     for(let j=0;j<6;j++){
      const u=x+s*(j%3)*.71,v=z+1.5+Math.floor(j/3)*.72
      add(u,.36,v,.69,.72,.69,0xa36536)
      for(const t of [-1,1]){
       add(u+t*.25,.36,v,.055,.76,.72,0x593723)
       add(u,.36,v+t*.25,.72,.76,.055,0x593723)
      }
     }
    }
   }
   for(const s of [-1,1]){for(let i=0;i<18;i++){flag(s*5.4,0,44-i*5);tree(s*(44+rand()*5),46-i*5,2+rand()*2,i%6===0)}for(let i=0;i<30;i++)add(s*(53+rand()*6),4,i*4-60,13,8+rand()*13,12,0x54746a,2)}
  }else{
  add(0,-.06,0,58,.12,50,0x79b650)
  add(0,.007,8.8,3.4,.012,22,0xe9ba80)
  add(0,.008,-9.5,35,.014,14,0xd3b48e)
  for(let j=0;j<100;j++)for(let i=0;i<6;i++)add((i-2.5)*.5,.018,19.9-j*.218,.495,.008,.212,[0xddb78a,0xe6bd8c,0xdab486][Math.floor(rand()*3)])
  add(0,.041,4.4,55,.05,3.65,0x23bccc)
  for(let j=0;j<290;j++)add(rand()*50-25,.07,2.68+rand()*3.4,.16+rand()*.53,.009,.035,0x94ebde)
  for(const s of [-1,1])for(let j=0;j<140;j++){
   const x=rand()*50-25
   if(Math.abs(x)>1.2)add(x,.08,4.4+s*(1.86+rand()*.21),.38+rand()*.36,.29,.45,0x839080,1)
  }
  }
  for(const [x,z,w,d,h,k,y=0] of cover){
   if(k==='cargo')continue
   if(k==='tree'){tree(x,z,h,rand()<.48);continue}
   if(k==='bridge'){for(let i=0;i<23;i++)add(0,.106,2.49+i*.174,2.13,.09,.167,i%2?0xae6536:0xc7824e);continue}
   if(k==='rail'){for(let i=0;i<7;i++)add(x,.36,z-1.8+i*.6,.1,.55,.1,wood)
    add(x,.51,z,.1,.1,d,red);continue}
   if(k==='wall'||k==='step'){
    add(x,h/2,z,w,h,d,0x978f84)
    if(k==='step')continue
    for(let j=0;j<Math.max(w,d);j+=.55)add(x+(w>d?j-w/2:0),h+.115,z+(d>w?j-d/2:0),.32,.23,.32,0xb3afa3)
    for(let j=1;j<9;j++)add(x,h*j/9,z,w+.014,.017,d+.014,0x746f69)
    continue
   }
   if(k==='stall'){
    add(x,.23,z,w,.46,d,wood)
    for(let j=0;j<8;j++){
     add(x-w*.44+j*w/8,h-.08,z,w/8,.16,d+.3,j%2?red:0xffdf88)
     add(x-w*.44+j*w/8,.53,z,.18,.19,.19,j%2?gold:0xff592e,1)
    }
    for(const s of [-1,1])add(x+s*w*.44,.77,z,.08,.86,.08,wood)
    continue
   }
   const top=y+h
   if(window.Capital.army){
    for(const r of [-1,1]){
     const side=x+r*(w/2+.05)
     for(let j=-2;j<=2;j++){
      const v=z+j*d*.18
      add(side,top-.86,v,.12,1.1,d*.164,wood)
      add(side+r*.07,top-.86,v,.06,.89,d*.14,0xffb545)
      for(const t of [-1,1])add(side+r*.115,top-.86,v+t*.1,.05,.92,.043,wood)
      add(side+r*.115,top-.86,v,.05,.06,d*.154,wood)
     }
     for(let j=0;j<3;j++)add(side+r*.16,top-1.54+j*.09,z,.93-j*.22,.12,d+.48,tile)
     for(const t of [-1,1]){
      add(side+r*.45,top-1.88,z+t*d*.38,.35,.53,.35,0xff3d16,1)
      add(side+r*.45,top-2.18,z+t*d*.38,.09,.24,.09,gold)
     }
     if(k==='house'){
      add(side,.22,z,.2,.44,d+.1,0x594641)
      for(let j=-1;j<=1;j++)add(side,top*.5,z+j*d*.44,.22,top,.17,wood)
     }
    }
   }
   add(x,y+h/2,z,w,h,d,k==='house'?0xf4cb8d:0xa82f1b)
   for(const s of [-1,1]){
    for(let i=-2;i<=2;i++){
     const u=x+i*w*.19
     add(u,top-.52,z+s*d*.5,w*.15,.64,.045,0x572e1d)
     add(u,top-.52,z+s*(d*.5+.025),w*.115,.49,.04,0xffbf50)
     add(u,top-.52,z+s*(d*.5+.05),.036,.51,.04,wood)
    }
    add(x+s*w/2,y+h*.5,z,.04,h*.68,d*.46,wood)
    for(const r of [-1,1]){
     add(x+s*w*.48,y+h*.5,z+r*d*.5,.116,h,.126,red)
     add(x+s*w*.39,top-.36,z+r*(d*.5+.2),.23,.35,.23,0xff3a18,1)
     add(x+s*w*.39,top-.57,z+r*(d*.5+.2),.065,.19,.065,gold)
    }
   }
   if(k!=='lintel'){
    for(const s of [-1,1]){
     add(x,y+.57,z+s*(d*.5+.01),w*.5,1.14,.04,0x542e1d)
     for(let j=-2;j<=2;j++)add(x+j*w*.102,y+.55,z+s*(d*.5+.04),w*.087,1.06,.04,0x874223)
     add(x,y+1.12,z+s*(d*.5+.06),w*.65,.09,.18,gold)
    }
   }
   roof(x,top,z,w,d,k==='house'?tile:0xd15b14)
   if(k==='tower'||k==='palace'){
    roof(x,top-1.01,z,w+.22,d+.22,tile)
    flag(x-.23,top+.4,z)
   }
  }
  if(!window.Capital.army){
  for(let j=0;j<72;j++){
   const a=j*Math.PI/36,h=3+rand()*9
   add(32*Math.cos(a),h*.45,29*Math.sin(a),6+rand()*7,h,8,j%2?0x6c9980:0x729ba3,2)
  }
  for(let i=0;i<150;i++){
   const x=rand()*48-24,z=rand()*38-19
   if(Math.abs(x)>19||z>6.8&&Math.abs(x)>6.7&&Math.abs(x)<8)tree(x,z,1.1+rand()*1.2,i%5===1)
  }
  for(const s of [-1,1])for(const z of [7,10.5,15])flag(1.5*s,0,z)
  for(const s of [-1,1]){
   for(let j=0;j<65;j++){
    const z=6.4+rand()*12,x=s*(1.84+rand()*.4)
    add(x,.09,z,.24,.17,.22,j%2?0x55b333:0x277144,1)
    add(x,.18,z,.07,.07,.07,j%3?0xffdb57:0xff89af,1)
   }
   for(let n=0;n<6;n++){
    const x=s*(2.5+rand()*9)
    tree(x,1.8,1.6+rand(),true)
   }
   for(let j=0;j<6;j++){
    const z=2.9+j*.6
    add(s*1.03,.68,z,.15,.17,.15,gold,1)
   }
   for(let j=0;j<5;j++){
    const x=s*(6+j*3)
    for(let n=0;n<4;n++)add(x,1.7+n*1.3,-18,3.8-.45*n,.32,3.4-.46*n,tile)
    add(x,2.8,-18,2,5.6,2,red)
   }
  }
  }else window.Capital.army.build(root,T)
  const dummy=new T.Object3D()
  for(const [i,rows] of items.entries()){
   const mesh=new T.InstancedMesh(geo[i],window.Capital.grain?new T.MeshPhongMaterial({map:window.Capital.grain,bumpMap:window.Capital.grain,bumpScale:.03,shininess:12,specular:0x24201e}):new T.MeshLambertMaterial(),rows.length)
   rows.forEach(([x,y,z,w,h,d,c,r],j)=>{dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.z=r;dummy.updateMatrix();mesh.setMatrixAt(j,dummy.matrix);mesh.setColorAt(j,new T.Color(c))})
   mesh.castShadow=mesh.receiveShadow=true;root.add(mesh)
  }
  const c=document.createElement('canvas');c.width=512;c.height=144
  const ctx=c.getContext('2d');ctx.fillStyle='#24223b';ctx.fillRect(0,0,512,144);ctx.fillStyle=ctx.strokeStyle='#ffdb77';ctx.lineWidth=9;ctx.strokeRect(7,7,498,130);ctx.font='bold 108px serif';ctx.textAlign='center';ctx.fillText(window.Capital.army?'虎牢關':'長 安',256,110)
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace
  const sign=new T.Mesh(new T.PlaneGeometry(2.5,.72),new T.MeshBasicMaterial({map:tex}));sign.position.set(0,window.Capital.army?3.6:2.39,-1.09);root.add(sign)
 }}
})()
