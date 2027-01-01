// Movement tests start with a returning player. Exercise the real save and
// character checks, retaining any drawings the same test made before reload.
const lobby=require('./partial-lobby.cjs')
function paintHeroes(){
  const colors=['#f0f0f0','#ff9911','#8023aa','#ffdc42']
  colors.forEach((color,i)=>{
    if(playerBook.readHeroArt(i))return
    const art=Object.fromEntries(Object.keys(paintParts).map(key=>[key,color+'@7f7fff']))
    playerBook.saveHeroArt(i,art)
  })
}
// Only isolated map/voice fixtures call this. Campaign and launcher tests use
// real unlocks. Add the required wins without completing the target itself.
function prepareCourse(n){
  const d=runSoloData
  if(d.canPlay(n))return
  for(const parent of d.parents(n)){
    prepareCourse(parent)
    if(parent===1)d.save({won:true,stars:Math.max(20,d.read(1).stars||0),seconds:38,homeRoutes:d.BOTH},1,false)
    else if(!d.read(parent).won)d.save({won:true,stars:5,seconds:60},parent,false)
  }
}
function startTestCourse(n,...args){
  prepareCourse(n)
  return HomeRun.start(n,...args)
}
module.exports=file=>lobby(file).replace('window.gameReady=true;',`
  (${paintHeroes})();
  window.prepareCourse=${prepareCourse};
  window.startTestCourse=${startTestCourse};
  window.gameReady=true;`)
module.exports.prepareCourse=prepareCourse
