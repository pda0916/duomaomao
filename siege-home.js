// Optional campaign home. Only loaded after opening the fifth tab.
(()=>{
 const panel=document.getElementById('siegeHome'),get=id=>panel.querySelector('#sg'+id)
 const key='siege.preview.v1'
 const colors=['#192239','#522d2b','#ffdfac','#fff6d9','#13b8ad','#da393b','#ffbe3d','#275db7','#985ae0','#80c840','#ff89bc','#80522d']
 const pattern=[
 '      0110      ',
 '    00111100    ',
 '   0111111110   ',
 '  011111111110  ',
 '  044446644440  ',
 '  014422224410  ',
 '  022002200220  ',
 '  022032230220  ',
 '   0222222220   ',
 '  050555555050  ',
 ' 05444644644450 ',
 ' 05244666644250 ',
 '  055074470550  ',
 '   5507777055   ',
 '    00700700    ',
 '    06600660    ']
 const defaults=pattern.join('').replaceAll(' ','0')
 let hero={name:'',art:defaults,open:true}
 try{
  const d=JSON.parse(localStorage.getItem(key))
  if(d&&typeof d.name==='string'&&/^[0-9ab]{256}$/.test(d.art))hero=d
 }catch{}
 panel.innerHTML=`<style>
 #siegeHome{max-width:505px;margin:auto;color:white;text-align:center;font-weight:800;padding-bottom:env(safe-area-inset-bottom)}
 #siegeHome *{box-sizing:border-box}
 #siegeHome button{font:inherit;color:inherit;letter-spacing:.03em;cursor:pointer;padding:7px 12px;border-radius:14px;background:#203558;border:1px solid #879bca;min-height:42px;box-shadow:none}
 #siegeHome button:active{transform:scale(.975)}
 #siegeHome .sgPic{margin:0 -12px;position:relative;background:linear-gradient(#79402b,#172346)}
 #siegeHome img{display:block;width:100%;height:clamp(162px,calc(100dvh - 420px),365px);object-fit:cover;object-position:50% 0%;mask-image:linear-gradient(black 85%,transparent)}
 #siegeHome .sgTag{position:absolute;bottom:22px;right:9px;background:#081227bf;padding:3px 9px;font-size:12px;border-radius:20px;color:#ffebb3}
 #siegeHome .sgProfile{position:relative;margin:-17px 0 9px;padding:8px 12px;border:1px solid #79819d;border-radius:16px;background:linear-gradient(110deg,#202f52,#101935);box-shadow:0 6px 20px #0004}
 #siegeHome .sgRow{display:flex;align-items:center;gap:8px}
 #siegeHome .sgRow b{flex:1;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:18px}
 #sgIcon{image-rendering:pixelated;width:39px;height:39px}
 #siegeHome .sgXp{height:8px;flex:1;background:#08112a;border-radius:9px;box-shadow:inset 0 0 0 1px #ffffff38}
 #siegeHome .sgLevel{color:#ffdc86;font-size:13px}
 #siegeHome .sgTitle{font-size:20px;color:#ffdb84;letter-spacing:2px;line-height:1.4}
 #siegeHome .sgTitle:before,#siegeHome .sgTitle:after{content:"";vertical-align:middle;display:inline-block;width:10%;height:1px;background:#bd8d46;margin:0 10px}
 #siegeHome .sgGold{width:100%;background:linear-gradient(#fff498,#ffce32 51%,#ffa526);border:2px solid #ffe686;color:#402009;box-shadow:0 3px #ab570d,0 3px 17px #ffb72638,inset 0 0 0 2px #ffffff61;font-size:22px;min-height:50px;margin:9px 0 5px;border-radius:18px}
 #siegeHome #sgAllow{background:none;border:none;font-size:15px;display:flex;align-items:center;justify-content:center;gap:12px;width:100%}
 #sgAllow i{width:43px;padding:3px;background:#64708b;border-radius:17px}
 #sgAllow i:before{content:"";display:block;width:18px;height:18px;background:white;border-radius:50%}
 #sgAllow[aria-checked=true] i{background:#20c8a4}
 #sgAllow[aria-checked=true] i:before{margin-left:auto}
 #siegeHome #sgJoin{width:100%;font-size:17px;background:#142444}
 #siegeHome dialog{background:#142342;color:white;width:min(92vw,390px);max-height:90dvh;padding:15px;border:1px solid #697ca3;border-radius:22px;text-align:center;overflow:auto;overscroll-behavior:contain}
 #siegeHome dialog::backdrop{background:#060e22cf}
 #siegeHome dialog input{padding:10px;background:#091630;border:1px solid #7184ac;color:white;width:100%;font:inherit;font-size:17px;border-radius:12px}
 #siegeHome dialog h3{color:#ffda87;margin:0 0 10px}
 #siegeHome dialog p{font-size:14px;color:#cadaef;line-height:1.6;margin:9px 0}
 #sgArt{touch-action:none;background:#344665;border-radius:15px;width:min(52vw,33dvh,235px);image-rendering:pixelated;margin:10px auto;display:block}
 #sgColors{display:grid;grid-template-columns:repeat(6,1fr);gap:5px;margin-bottom:6px}
 #siegeHome #sgColors button{min-height:34px;border:2px solid #fff3}
 #siegeHome #sgColors button[aria-pressed=true]{border-color:white;box-shadow:0 0 0 2px #ffb236}
 #sgList>div{display:flex;justify-content:space-between;padding:8px 2px;font-size:15px;border-bottom:1px solid #ffffff20}
 #sgList span{color:#ffd68a}
 @media(max-height:620px){#siegeHome .sgProfile{margin-bottom:4px;padding:5px 9px}#siegeHome .sgGold{margin-top:4px;min-height:44px;font-size:19px}#siegeHome .sgTitle{font-size:17px}#siegeHome #sgAllow{min-height:39px}}
 </style>
 <div class="sgPic"><img src="assets/siege-cover.webp?v=1" alt="三國突圍"><span class="sgTag">開放征戰</span></div>
 <div class="sgProfile"><div class="sgRow"><canvas id="sgIcon" width="16" height="16"></canvas><b id="sgName"></b><button id="sgEdit">🖌 編輯角色</button></div>
 <div class="sgRow sgLevel">Lv.1<div class="sgXp"></div>0 / 100</div></div>
 <div class="sgTitle"><button id="sgGuide">遊戲解說</button></div>
 <button class="sgGold" id="sgChapters">⚔ 開啟天下輿圖  ›</button>
 <button id="sgAllow" role="switch">允許好友中途加入 <i></i></button>
 <button id="sgJoin">♟ 加入好友戰場</button>
 <dialog id="sgEditor"><h3>編輯角色</h3><input maxlength="12" id="sgInput" placeholder="請輸入角色名稱" aria-label="角色名稱">
 <canvas width="16" height="16" id="sgArt"></canvas><div id="sgColors"></div>
 <div class="sgRow"><button id="sgReset">還原</button><button id="sgUndo">上一步</button><button data-close>取消</button></div>
 <p>彩繪會顯示在戰場頭像。出征時同步存檔。</p><button class="sgGold" id="sgSave">儲存角色</button></dialog>
 <dialog id="sgInfo"><h3 id="sgHeading"></h3><div id="sgList"></div><p id="sgNote"></p><button data-close>返回</button></dialog>
 <div id="sgStatus" role="status"></div>`
 const save=()=>{try{localStorage.setItem(key,JSON.stringify(hero));get('Status').textContent=''}catch{get('Status').textContent='瀏覽器無法儲存，設定僅本次有效'}}
 function draw(canvas,art){
  const c=canvas.getContext('2d');c.clearRect(0,0,16,16)
  for(let i=0;i<256;i++)if(pattern[i>>4][i%16]!==' '){c.fillStyle=colors[parseInt(art[i],16)];c.fillRect(i%16,i>>4,1,1)}
 }
 function refresh(){
  get('Name').textContent=hero.name||'新武將'
  get('Allow').setAttribute('aria-checked',String(hero.open))
  draw(get('Icon'),hero.art)
 }
 refresh()
 get('Allow').onclick=()=>{hero.open=!hero.open;refresh();save()}
 let art,color=4,undo=[],pointer=null
 const canvas=get('Art')
 for(const [i,c] of colors.entries()){
  const b=document.createElement('button');b.style.background=c;b.setAttribute('aria-label',['黑','棕','膚','白','青','紅','金','藍','紫','綠','粉','褐'][i])
  b.onclick=()=>{color=i;Array.from(get('Colors').children).forEach((e,j)=>e.setAttribute('aria-pressed',String(i===j)))}
  b.setAttribute('aria-pressed',String(i===color));get('Colors').append(b)
 }
 get('Edit').onclick=()=>{
  art=hero.art.split('');undo=[];pointer=null
  get('Input').value=hero.name||document.getElementById('mpName').value.trim().slice(0,12)
  draw(canvas,art);get('Editor').showModal()
 }
 function paint(e){
  if(e.pointerId!==pointer)return
  const r=canvas.getBoundingClientRect(),x=Math.floor((e.clientX-r.left)*16/r.width),y=Math.floor((e.clientY-r.top)*16/r.height)
  if(x<0||x>=16||y<0||y>=16||pattern[y][x]===' ')return
  art[16*y+x]=color.toString(16);draw(canvas,art)
 }
 canvas.onpointerdown=e=>{if(pointer!==null)return;pointer=e.pointerId;canvas.setPointerCapture(pointer);undo.push(art.slice());if(undo.length>60)undo.shift();paint(e)}
 canvas.onpointermove=paint
 canvas.onlostpointercapture=e=>{if(pointer===e.pointerId)pointer=null}
 get('Undo').onclick=()=>{art=undo.pop()||art;draw(canvas,art)}
 get('Reset').onclick=()=>{undo.push(art);art=defaults.split('');draw(canvas,art)}
 get('Save').onclick=()=>{
  const name=get('Input').value.trim()
  if(!name){get('Input').focus();return}
  hero.name=name;hero.art=art.join('');refresh();save();get('Editor').close()
 }
 panel.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close())
 const xp=()=>Number(localStorage.getItem('marchXP'))||0
 function progress(){
  const v=xp()
  panel.querySelector('.sgLevel').innerHTML='Lv.'+Math.min(100,1+Math.floor(v/100))+'<div class="sgXp"></div>'+(v>=9900?'滿級':v%100+' / 100')
  panel.querySelector('.sgXp').style.background='linear-gradient(90deg,#ffc35c '+(v>=9900?100:v%100)+'%,#08112a 0)'
 }
 progress()
 const guide=get('Guide')
 function brief(){
  const info=get('Info')
  info.onclose=null
  get('Heading').textContent='序章 · 桃園烽火'
  get('List').innerHTML='<p style="color:#ffe2a5">黃巾軍佔領桃園村。你帶著一把泡泡水槍，從村口出發，穿過市集，擊敗內城的張角。</p><div>左手移動、轉身　右手滑動瞄準</div><div>紅準心自動射擊，也能按住發射</div><div>爬牆繞進城，連按跳躍可二段跳</div><div>點雷達看全圖，選下一座城導航</div>'
  get('Note').textContent='可以單人出征，也可讓好友途中加入。各城只標建議等級，沒有等級限制。'
  const b=info.querySelector('[data-close]')
  b.textContent=hero.name?'看天下輿圖':'取名並彩繪'
  b.onclick=()=>{info.close();info.onclose=null;b.textContent='返回';b.onclick=()=>info.close();if(hero.name)enter(false);else get('Edit').click()}
  info.onclose=()=>{b.textContent='返回';b.onclick=()=>info.close();info.onclose=null}
  info.showModal()
 }
 guide.onclick=brief
 const trial=document.createElement('a');trial.href='hulao.html';trial.style.cssText='display:block;padding:17px 8px;margin:10px 0;border-radius:16px;color:#35210a;background:linear-gradient(115deg,#ffdf91,#ffa647);font:bold 18px system-ui;text-align:center;text-decoration:none';trial.innerHTML='虎牢關 · 挑戰呂布  ›<br><small>單人試玩　100 × 100　百名守軍</small>';panel.prepend(trial)
 let loading
 async function enter(join){
  if(!hero.name)return get('Edit').click()
  try{
   get('Status').textContent='載入戰場…'
   loading??=(async()=>{for(const src of ['siege-world.js','siege-land.js','siege-play.js'])await new Promise((ok,no)=>{
    const el=document.createElement('script');el.src=src+'?v=364';el.onload=ok;el.onerror=no;document.head.append(el)
   })})()
   await loading
   get('Status').textContent=''
   window.openMarches({hero,colors,get,progress,join})
  }catch{loading=null;get('Status').textContent='戰場載入失敗，請重試'}
 }
 get('Join').onclick=()=>enter(true)
 get('Chapters').onclick=()=>enter(false)
})()
