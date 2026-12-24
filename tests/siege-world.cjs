const assert=require('node:assert/strict')
global.window=global
require('../siege-world.js')
const {towns,roads,floor,inside,elevation,nearest}=Marches
assert.equal(towns.length,20)
for(const t of towns){
 assert.equal(nearest(t.x,t.z),t)
 for(let z=-27;z<=55;z+=.25)assert.equal(floor(t.x,t.z+z),0)
 // Walk the city as a grid. Confirm each side connects to the village entrance.
 const reached=new Set(),todo=[[0,37]]
 for(let i=0;i<todo.length;i++){
  const [x,z]=todo[i],h=floor(t.x+x,t.z+z)
  for(const [a,b] of [[x+1,z],[x-1,z],[x,z+1],[x,z-1]]){
   if(Math.max(Math.abs(a),Math.abs(b))>55||reached.has(a+','+b)||floor(t.x+a,t.z+b)>h+1)continue
   reached.add(a+','+b);todo.push([a,b])
  }
 }
 for(const p of ['0,-26','55,0','-55,0','0,-55','0,55'])assert(reached.has(p),t.name+' '+p)
}
const reached=new Set([towns[0]])
for(const t of reached)for(const {a,b} of roads){if(a===t)reached.add(b);if(b===t)reached.add(a)}
assert.equal(reached.size,20)
for(const {a,b} of roads){
 const n=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.6)
 let last=0
 for(let i=0;i<=n;i++){
  const x=a.x+(b.x-a.x)*i/n,z=a.z+(b.z-a.z)*i/n,h=elevation(x,z)
  assert(inside(x,z));assert(Math.abs(h-last)<1,a.name+b.name);last=h
 }
}
console.log('PASS',reached.size,'towns,',roads.length,'road slopes')
