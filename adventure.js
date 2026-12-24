// Loaded only when the adventure tab opens. The three stages use the original scene, physics and touch controls.
(()=>{
'use strict'
const panel=$('siegeHome'), T=THREE
const style=document.createElement('link')
style.rel='stylesheet';style.href='adventure.css?v=c2';document.head.appendChild(style)
const stages=[
 {id:'marvelhq',name:'漫威總部',lv:1,title:'喚醒全息地球',mission:'彩繪小白人，用水槍擊中失控的訓練機器人。',epilogue:'地球亮了！三枚色彩碎片散落在城市街頭。',reward:120},
 {id:'marvelcity',name:'漫威城市',lv:2,title:'失落的三原色',mission:'沿著箭頭走近三枚碎片，讓城市恢復色彩。',epilogue:'三原色回來了，幽靈卻一路跟到了你家！',reward:160},
 {id:'home',name:'我家',lv:3,title:'最後一抹保護色',mission:'塗好保護色，躲過幽靈 45 秒，守住碎片。',epilogue:'幽靈找不到你，溜走了。窗外的城市又亮了起來。',reward:210}
]
const key='color.chapter1', net=campaignTransport
const read=k=>{try{return localStorage.getItem(k)}catch{return null}}
const write=(k,v)=>{try{localStorage.setItem(k,v);return true}catch{return false}}
let profile=null
try{profile=JSON.parse(read(key))}catch{}
const cleanse=raw=>(raw||'').trim().normalize('NFC').slice(0,12)
if(profile)profile.name=cleanse(profile.name)
let switching=false,lookup=null
let selected=0,run=null,editing=false,editOnly=false,loading=false,complete=false,dirty=!!profile?.dirty
let socket=null,online=false,lastPong=0,opening=false,epoch=0
let syncID=null,lastRequest=0,lastHello=0,hello,needRead=false
const sum=()=>profile?profile.clears.reduce((acc,n,i)=>acc+(n?stages[i].reward+40*(n-1):0),0):0
// Level L starts at 25*(L-1)*(L+2) XP. No final level or capped lookup table.
function stats(){
 const xp=sum(),lv=1+Math.floor((Math.sqrt(9+4*xp/25)-3)/2)
 return {lv,progress:xp-25*(lv-1)*(lv+2),need:50*(lv+1)}
}
const next=()=>{const i=profile?.clears.indexOf(0)??0;return i===-1?2:i}
selected=next()
panel.innerHTML=`
<div class="ac-top"><div><small>第一章　失落的色彩</small><strong>彩境大冒險</strong></div><button id="acSwitch">換角色</button><button id="acEdit">✎ 彩繪</button></div>
<div class="ac-stats"><b id="acName"></b><div><div id="acXp"></div><progress id="acBar"></progress></div><small id="acCloud"></small></div>
<div class="ac-map"><button id="acZoom" aria-label="放大地圖">＋</button><div class="ac-land"><div class="ac-canvas"><img src="assets/color-world.webp" alt="彩境大陸，漫威總部通往城市與我家" draggable="false">
${stages.map((v,i)=>`<button class="ac-node" data-stage="${i}"><i>◆</i><span>${v.name}</span><em></em></button>`).join('')}
</div></div></div>
<div class="ac-foot"><div class="ac-caption"><b id="acTitle"></b><small id="acLevel"></small></div>
<div id="acStory"></div>
<div id="acStart"><input id="acNick" maxlength="12" placeholder="輸入暱稱" aria-label="角色暱稱" enterkeyhint="go" autocomplete="off"><button id="acPlay"></button></div>
<div id="acNote">同名就能接續遊玩、修改彩繪，請用獨特暱稱。</div>
<div role="status" id="acMsg"></div></div>`
const badge=document.createElement('button')
badge.id='acQuest';badge.hidden=true;document.body.append(badge)
const dialog=document.createElement('dialog')
dialog.id='acResult';dialog.innerHTML='<div id="acFlag"></div><h2></h2><p></p><strong></strong><div id="acPrize"></div><button id="acMore"></button><button id="acReturn">世界地圖</button>'
document.body.append(dialog)
// A shot resolves on pointerdown. Its release must not select a newly displayed result button.
let resultPress=null
dialog.addEventListener('pointerdown',e=>{resultPress=e.target.closest('button')})
dialog.addEventListener('pointercancel',()=>{resultPress=null})
dialog.addEventListener('click',e=>{
 if(e.detail&&resultPress!==e.target.closest('button')){e.preventDefault();e.stopImmediatePropagation()}
 resultPress=null
},true)
const nodes=[...panel.querySelectorAll('.ac-node')]
$('acNick').value=profile?.name||cleanse($('mpName').value)
const mapView=panel.querySelector('.ac-land')
$('acZoom').onclick=()=>{
 const big=mapView.classList.toggle('big')
 $('acZoom').textContent=big?'−':'＋';$('acZoom').setAttribute('aria-label',big?'縮小地圖':'放大地圖')
 const el=nodes[selected]
 mapView.scrollLeft=big?el.offsetLeft-mapView.clientWidth/2:0
 mapView.scrollTop=big?el.offsetTop-mapView.clientHeight/2:0
}
const msg=t=>{$('acMsg').textContent=t}
function cloud(){
 $('acCloud').textContent=lookup?'讀取中':!profile||switching?'暱稱存檔':dirty?(online?'儲存中':'本機暫存'):!needRead?'已同步':'本機紀錄'
}
function show(){
 const fresh=!profile||switching
 const {lv,progress,need}=fresh?{lv:1,progress:0,need:100}:stats(),level=stages[selected],wins=fresh?[0,0,0]:profile.clears
 $('acName').textContent=fresh?'冒險者':profile.name+'　Lv.'+lv
 $('acXp').textContent=progress+' / '+need+' EXP'
 $('acBar').max=need;$('acBar').value=progress
 cloud()
 $('acEdit').hidden=fresh
 $('acSwitch').hidden=!profile
 $('acSwitch').textContent=switching?'取消':'換角色'
 $('acNote').hidden=!fresh
 $('acNick').disabled=$('acPlay').disabled=!!lookup
 nodes.forEach((node,i)=>{
   node.setAttribute('aria-pressed',String(i===(fresh?0:selected)))
   node.querySelector('em').textContent=wins[i]?'✓ 已過關':''
 })
 $('acTitle').textContent=fresh?'第一章 · 失落的色彩':level.name+' · '+level.title
 $('acLevel').textContent=fresh?'':'建議 Lv.'+level.lv
 $('acStory').textContent=fresh?'輸入原暱稱繼續冒險，使用新暱稱從漫威總部開始彩繪。':level.mission
 $('acNick').hidden=!fresh
 $('acPlay').textContent=lookup?'讀取中…':fresh?'開始冒險 ›':wins[selected]?'再次挑戰　+40 EXP':'進入關卡　+'+level.reward+' EXP'
}
nodes.forEach((el,i)=>el.onclick=()=>{
 if(!profile||switching){if(!lookup)$('acNick').focus();return}
 selected=i;msg('');show()
})
function snapshot(){
 const cv=document.createElement('canvas'),ctx=cv.getContext('2d')
 for(const width of [256,160,96,64]){
   cv.width=cv.height=width
   const art={}
   for(const [name,p] of Object.entries(paintParts)){
    if(p.solid){art[name]=p.solid;continue}
    ctx.drawImage(p.canvas,0,0,width,width)
    const data=cv.toDataURL('image/webp',.85)
    art[name]=data.startsWith('data:image/webp;')?data:cv.toDataURL('image/jpeg',.85)
   }
   if(JSON.stringify(art).length<39000)return art
 }
 throw Error('圖案太複雜，請簡化後再試')
}
function restore(){
 if(!profile?.art)return Promise.resolve()
 return Promise.all(Object.entries(paintParts).map(([k,p])=>new Promise(ok=>applyPaintData(p,profile.art[k],ok))))
}
function persist(){
 profile.dirty=dirty
 if(!write(key,JSON.stringify(profile)))msg('手機儲存空間不足，請保持連線')
 cloud()
}
function save(paint=false){
 if(paint)profile.paintDirty=true
 dirty=true;syncID=null;needRead=false;persist();pulse()
}
function cancelLookup(){
 if(!lookup)return
 clearTimeout(lookup.timer);lookup=null;syncID=null
}
function playByName(){
 if(lookup||run||loading||panel.hidden)return
 if(profile&&!switching)return begin(selected)
 const name=cleanse($('acNick').value)
 if(!name){$('acNick').focus();return msg('請先輸入暱稱。')}
 ensureAudio()
 $('acNick').value=name
 $('acNick').blur()
 // Only an explicit "not found" can create a new character. A slow connection cannot.
 syncID=null;needRead=false
 lookup={name,timer:setTimeout(()=>{
   cancelLookup();disconnect();show();msg('連不上存檔伺服器，請重新試一次。')
 },15000)}
 msg('');show();pulse()
}
function switchName(){
 if(dirty){pulse();return msg('進度尚未同步，請連線儲存後再換角色。')}
 cancelLookup();syncID=null;needRead=false
 switching=!switching
 $('acNick').value=switching?'':profile.name
 msg('');show()
 if(switching)$('acNick').focus()
 else refresh()
}
const send=(m,motion=false)=>{if(socket?.challenge)socket.link.relay(JSON.stringify({...m,color:socket.challenge}),motion)}
function sync(){
 if(!online||(!lookup&&!dirty&&!needRead))return
 if(Date.now()-lastRequest<(syncID?3000:300))return
 syncID=Arena.random();lastRequest=Date.now()
 const name=lookup?.name||profile.name
 const update=dirty?{clears:profile.clears,artVersion:profile.artVersion||0,
   art:profile.paintDirty||!profile.artVersion?profile.art:undefined}:null
 send({op:'chapter',name,seq:syncID,data:update})
}
function receive(data){
 const m=JSON.parse(data)
 lastPong=Date.now()
 if(m.challenge){socket.challenge=m.challenge;online=true;cloud();syncID=null;sync();return}
 if(!m.seq||m.seq!==syncID)return
 syncID=null
 if(m.error){
   if(lookup){cancelLookup();show()}
   if(m.error==='missing'&&dirty){profile.paintDirty=true;return}
   msg(m.error==='invalid'?'請檢查暱稱或彩繪後再試。':'暫時無法讀取存檔，請稍後再試。')
   return
 }
 if(m.name!==(lookup?.name||profile?.name))return
 needRead=false
 if(lookup){
   cancelLookup();switching=false
   profile=m.data;selected=next()
   if(profile)persist()
   show();begin(selected)
   return
 }
 if(dirty&&m.clears){
   profile.clears=m.clears
   if(m.art){
     if(profile.paintDirty)msg('同名角色的彩繪已更新，已保留伺服器的版本。')
     profile.art=m.art
   }
   profile.artVersion=m.artVersion
   profile.paintDirty=dirty=false;persist()
 }else if(!dirty&&!run&&!loading&&profile){
   if(!m.data){save(true);return}
   const old=profile,follow=selected===next()
   profile=m.data
   const merged=profile.clears.map((n,i)=>Math.max(n,old.clears[i]))
   const ahead=merged.some((n,i)=>n>profile.clears[i])
   profile.clears=merged
   if(follow)selected=next()
   if(ahead)save();else persist()
 }
 show()
}
function disconnect(){
 epoch++;opening=false
 if(socket){socket.link.close();socket=null}
 window.siegeRoute=null;window.siegeConnecting=false;online=false;net.sync();cloud()
}
async function connect(){
 if(panel.hidden||opening||socket||document.hidden)return
 const d=net.directory()
 window.siegeConnecting=true;net.sync()
 if(!d||Date.now()-d.at>12000||!net.inbox())return
 const nonce=++epoch;opening=true
 try{
  const local=await Arena.keys(),secret=await Arena.derive(local,d.pub)
  if(nonce!==epoch)return
  const path=net.inbox().slice(-33,-1)+'/'+Arena.random()
  const link=new Arena.Link(false,path,secret,(bytes,motion)=>{
   const ws=net.socket({link})
   if(ws&&(!motion||ws.bufferedAmount<32000))Arena.publish(ws,Arena.root+'in/'+path,bytes)
  },raw=>{if(nonce===epoch)receive(raw)})
  link.via=d.ws;socket={link};window.siegeRoute={topic:Arena.root+'out/'+path,link}
  hello=()=>link.route(new Uint8Array([254,...Arena.enc.encode(local.pub)]))
  hello();lastHello=lastPong=Date.now()
 }catch{if(nonce===epoch)disconnect()}finally{if(nonce===epoch)opening=false}
}
let pulseID
function pulse(){
 if(document.hidden||panel.hidden)return
 if(!lookup&&!dirty&&!needRead){if(socket||opening||window.siegeConnecting)disconnect();return}
 const now=Date.now()
 if(socket&&now-lastPong>13000){
   disconnect()
 }
 if(!socket){connect();return}
 if(!online&&now-lastHello>1600){hello();lastHello=now}
 if(online)sync()
}
function refresh(){
 if(!dirty&&!lookup&&!run&&!loading&&!switching&&profile){needRead=true;syncID=null}
 show();pulse()
}
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&!panel.hidden)refresh()
})
function select(on){
 clearInterval(pulseID)
 if(!on){cancelLookup();disconnect();return}
 refresh();pulseID=setInterval(pulse,1000)
}
const colors=['#10d4c6','#16adff','#174bca','#922dfb','#ff73bc','#ee3645','#ffae29','#ffe555','#65ce4c','#674526','#252333','#ffffff']
const shards=[[0,4.8],[-5.5,2],[0,-5.5]]
function marker(x,z,color){
 const g=new T.Group(),core=new T.Mesh(new T.OctahedronGeometry(.186),new T.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.38,metalness:.3,roughness:.3,flatShading:true}))
 core.scale.y=1.55
 const ring=new T.Mesh(new T.TorusGeometry(.23,.012,6,36),new T.MeshBasicMaterial({color:0xffe394}))
 ring.rotation.x=1.15;g.add(core,ring)
 const light=new T.Mesh(new T.CylinderGeometry(.063,.15,1.5,8),new T.MeshBasicMaterial({color,transparent:true,opacity:.17,depthWrite:false}))
 light.position.y=.23;g.add(light)
 g.position.set(x,.5,z);scene.add(g)
 return g
}
function target(){
 const bot=hiders[0]
 mpPaintSolid(bot.paintSet,'#ff8625')
 bot.group.position.set(0,0,3.25);bot.group.rotation.set(0,0,0)
 bot.setGhost(false);bot.spot={peek:[0,0,3.25],face:0}
 bot.pose=4;bot.baseBodyY=0;bot.group.visible=true;applyPoseInstant(bot,4)
 run.targets.push(marker(0,3.25,0xff9443))
 G.mode='seek';G.phase='play';G.hiddenSpot=null;G.pose=0
 gSetTimeLeft(120);G.startTime=performance.now()
 hideShots.choice=stats().lv>=3?6:0
 ensureHideGun(playerHand);hideGunButton();mobileHud()
}
function painted(){
 if(!run||complete)return
 if(editing){
   try{
    const art=snapshot()
    profile={name:run.name,art,clears:profile?.clears||[0,0,0],artVersion:run.artVersion}
    save(true)
   }catch(e){showToast(e.message,3000);togglePaintPalette();return}
   editing=false
   if(editOnly){goMenu();return}
   document.body.dataset.chapter='hq'
   unhide();applyPoseInstant(player,0)
   playerPos.set(0,0,7.2);player.group.position.copy(playerPos)
   camYaw=camYawSm=eyeTilt=eyeSm=0;playerFace=Math.PI
   target()
 }else if(run.index===2)showToast('保護色已更新，撐到最後！',1800)
}
function setBadge(t){if(badge.textContent!==t)badge.textContent=t}
function arrows(pos){
 const p=playerPos,angle=Math.atan2(p.x-pos.x,p.z-pos.z)
 const i=Math.round((camYaw-angle)*4/Math.PI)
 return ['↑','↗','→','↘','↓','↙','←','↖'][(i%8+8)%8]+' '+Math.hypot(pos.x-p.x,pos.z-p.z).toFixed(1)+' m'
}
function collect(mask){
 if(!run||run.index!==1||complete)return
 for(const [i,g] of run.targets.entries()){
   if(!g.visible||!(mask&(1<<i)))continue
   g.visible=false;run.mask|=1<<i
   burst(g.position.clone(),[0x42ebff,0xffd674,0xff4f91],20,1.4);sfxPop()
 }
 if(run.mask===7)end(true)
}
function tick(dt){
 if(complete||loading)return true
 badge.hidden=!$('options').hidden||G.phase==='menu'
 if(run.index===2){
   const prep=G.phase==='hidePhase'
   setBadge((prep?'塗好保護色':'別被幽靈發現')+'　'+fmtTime(Math.max(0,G.timeLeft)))
   return false
 }
 if(editing){
   setBadge('漫威總部 · 畫出你的保護色')
   return true
 }
 const now=performance.now()
 let nearest=null,d=Infinity
 for(const [i,g] of run.targets.entries()){
   if(!g.visible)continue
   g.rotation.y+=dt*2.3;g.position.y=(run.index===0?.96:.49)+.07*Math.sin(now*.003+i)
   const dist=Math.hypot(playerPos.x-g.position.x,playerPos.z-g.position.z)
   if(dist<d){d=dist;nearest=g}
   if(run.index===1&&dist<.78&&Math.abs(playerPos.y)<1)collect(1<<i)
 }
 run.focus=nearest?.position
 if(run.index===0){
   setBadge('擊中橘色小人　'+arrows(run.focus))
   return true
 }
 const count=(run.mask&1)+((run.mask>>1)&1)+(run.mask>>2)
 setBadge('碎片 '+count+'/3　'+(nearest?arrows(nearest.position):''))
 return true
}
badge.onclick=()=>{
 if(!run?.focus||complete||editing)return
 camYaw=Math.atan2(playerPos.x-run.focus.x,playerPos.z-run.focus.z)
 eyeTilt=0
}
async function begin(index,edit=false){
 if(run||loading||panel.hidden)return
 if(mp.roomCode||G.multi||mp.peer)return msg('請先離開原本的房間再闖關。')
 const name=profile?.name||cleanse($('acNick').value)
 if(!name){$('acNick').focus();return msg('請先輸入角色名稱。')}
 ensureAudio();editing=index===0;editOnly=edit;complete=false;loading=true
 run={index,name,targets:[],mask:0,artVersion:profile?.artVersion||0}
 try{
  msg('正在進入'+stages[index].name+'…')
  document.body.dataset.chapter=editing?'paint':index===1?'city':'home'
  applyMap(stages[index].id,null)
  startHide()
  await restore()
  if(!run)return
  if(index===0){
   hideHere();togglePaintPalette()
   $('paintDoneBtn').textContent=edit?'儲存彩繪':'開始冒險'
  }else if(index===1){
   for(const [i,[x,z]] of shards.entries())run.targets.push(marker(x,z,[0x12d8ff,0xff457c,0xffc32c][i]))
   showToast('靠近碎片就能拾取，點上方箭頭轉向',3200)
  }else{
   gSetTimeLeft(Chapter.prep)
   showToast('找個角落塗上保護色，撐過 45 秒！',2600)
  }
  msg('')
 }catch(e){console.error(e);goMenu();msg('載入失敗，請再試一次。')}
 finally{loading=false}
}
function end(won){
 if(!run||complete)return
 complete=true
 const i=run.index,stage=stages[i],old=stats().lv,first=!profile.clears[i]
 if(paintMode){paintMode=false;brushActive=false;syncPaintMode();hidePalette()}
 G.phase='end';G.endPending=false;stopInput();stopMapBgm();badge.hidden=true
 if(won){
  profile.clears[i]++;save();sfxWin()
  if(i===0){hiders[0].group.visible=false;run.targets[0].visible=false}
  burst(playerPos.clone(),[0xffd97a,0x7cffe1,0x75baff],48,2.2)
 }
 const {lv,progress,need}=stats()
 $('acFlag').textContent=stage.name+(won?'　✓ 已過關':'　再試一次')
 dialog.querySelector('h2').textContent=!won?'被幽靈發現了！':lv>old?'升級了！':first?'找回色彩！':'挑戰成功！'
 dialog.querySelector('p').textContent=won?stage.epilogue:'試著爬到家具上，畫上和背景接近的顏色。'
 dialog.querySelector('strong').textContent=(lv>old?'Lv.'+old+' → ':'')+'Lv.'+lv+'　'+progress+' / '+need+' EXP'
 $('acPrize').textContent=won?((first?'首度通關 +'+stage.reward:'再次通關 +40')+' EXP'+(profile.clears.every(Boolean)?' · 第一章完成':'')+(old<3&&lv>=3?' · 解鎖鯊魚水槍':'')):''
 $('acMore').textContent=won&&i<2?'前往'+stages[i+1].name:'再挑戰一次'
 $('acMore').onclick=()=>{const j=won&&i<2?i+1:i;goMenu();selected=j;show();begin(j)}
 selected=won?next():i
 resultPress=null;dialog.showModal()
}
function exit(){
 if(!run)return
 for(const g of run.targets){
  scene.remove(g);g.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}})
 }
run=null;editing=false;complete=false;loading=false
 badge.hidden=true;dialog.close();delete document.body.dataset.chapter
 $('paintDoneBtn').textContent='✓ 完成畫畫'
 show()
}
$('acPlay').onclick=playByName
$('acSwitch').onclick=switchName
$('acNick').onkeydown=e=>{
 if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();playByName()}
}
$('acEdit').onclick=()=>begin(0,true)
$('acReturn').onclick=()=>goMenu()
dialog.oncancel=e=>{e.preventDefault();goMenu()}
window.Chapter={select,tick,painted,exit,end,colors,get editing(){return editing},get active(){return !!run},get home(){return run?.index===2},get prep(){return 30+Math.min(20,stats().lv-1)}}
select(!panel.hidden)
})()
