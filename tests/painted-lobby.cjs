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
module.exports=file=>lobby(file).replace('window.gameReady=true;',`(${paintHeroes})();window.gameReady=true;`)
