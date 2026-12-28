// Real WebGL pass with exactly one mesh per gun. No public rooms or live saves.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
async function run(){
  const b=await chromium.launch({channel:'msedge',args:['--mute-audio','--enable-unsafe-swiftshader']})
  try{
    const p=await b.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',viewport:{width:390,height:710},deviceScaleFactor:2})
    const errors=[],html=require('./partial-lobby.cjs')()
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|Error compiling/.test(m.text()))errors.push(m.text().slice(0,1024))})
    await p.route('**/*',r=>r.request().url()==='https://localhost/'?
      r.fulfill({contentType:'text/html;charset=utf-8',body:html}):r.abort())
    await p.addInitScript(()=>{
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      const frame=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==='animate'?0:frame(fn)
    })
    await p.goto('https://localhost/',{timeout:45000})
    await p.waitForFunction(()=>window.gameReady)
    await p.addScriptTag({path:path.resolve(__dirname,'../home-run-art.js')})
    const output=await p.evaluate(()=>{
      const s=new THREE.Scene(),c=new THREE.OrthographicCamera(-2,2,3.64,-3.64,.1,100)
      const check=(test,message)=>{if(!test)throw Error(message)}
      c.position.z=8;s.background=new THREE.Color(0x16213b)
      const light=new THREE.DirectionalLight(0xffeedc,2.1)
      light.position.set(-4,6,4)
      const fill=new THREE.DirectionalLight(0xc3ecff,.84)
      fill.position.set(4,2,6)
      s.add(light,fill,new THREE.HemisphereLight(0xd9efff,0xafa7c1,1.88))
      const guns=new THREE.Group()
      for(let i=0;i<8;i++){
        const gun=i===7?HomeRunArt.blaster():weaponModel(i+1)
        const mesh=gun.children[0],rgb=mesh.geometry.attributes.color
        check(rgb.normalized&&rgb.array instanceof Uint8Array,'non-compact finish')
        if(i===7)check(gun.getObjectByName('nozzle').position.z===.682,'muzzle moved')
        else check(mesh.geometry===weaponModel(i+1).children[0].geometry,'gun not reused')
        gun.position.set(-1.23+2*(i%2),1.06-1.36*(i>>1),0)
        gun.scale.setScalar(i===7?1.65:1.85)
        gun.rotation.set(.25,1.86,.09)
        guns.add(gun)
      }
      s.add(guns)
      renderer.render(s,c)
      const calls=renderer.info.render.calls
      check(calls===8,'extra draw calls for gun decorations')
      for(let i=0;i<3;i++){
        const kid=makeKid({body:0xffffff,skin:0xffffff,pants:0xffffff,style:i===1?'X':'U',
          paintSet:i===2?null:makePaintSet(),ghost:i===2})
        const shape=kid.ghost.children[0].geometry,n=shape.attributes.normal
        for(const t of [0,.37,2.8,8.4]){
          kid.ghost.userData.float(t)
          check(n.getZ(0)>.3,'inverted hem')
          const last=n.count-shape.parameters.points.length
          check(Math.abs(n.getX(0)-n.getX(last))<.0001,'open seam')
        }
        kid.group.position.set(-1.3+i*1.3,1.96,0)
        kid.group.rotation.y=-.28
        s.add(kid.group)
      }
      renderer.render(s,c)
      return {calls,url:renderer.domElement.toDataURL()}
    })
    assert.deepEqual(errors,[])
    if(process.env.MODEL_SHOT)fs.writeFileSync(process.env.MODEL_SHOT,Buffer.from(output.url.split(',')[1],'base64'))
    console.log('PASS U/X and ghost shader, waving hem seam, all seven shared guns and adventure muzzle, '+output.calls+' gun draw calls')
  }finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
