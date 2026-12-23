// After rebuilding navigation, fields or stations run node tools/update-assets.cjs.
// Use --check before release to ensure the phone accepts the exact files on disk.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto")
const root=path.resolve(__dirname,"..")
const check=process.argv.includes("--check")
const text=name=>fs.readFileSync(path.join(root,name),"utf8").replaceAll("\r\n","\n")
const sha=buf=>createHash("sha256").update(buf).digest("hex")
function update(file,source,next){
  if(source===next)return
  if(check)throw Error("Run node tools/update-assets.cjs to refresh "+file)
  fs.writeFileSync(path.join(root,file),next)
}
function entries(files){
  const rows=files.map(name=>{
    const buf=fs.readFileSync(path.join(root,"assets",name))
    return "    "+JSON.stringify([name,buf.length,sha(buf)])
  })
  return rows.length?"[\n"+rows.join(",\n")+"\n  ]":"[]"
}
const fields=["navigation.json","harbor.bin","canyon.bin","market.bin","park.bin","bunker.bin","taipei.bin"]
const ordinary=fs.readdirSync(path.join(root,"assets")).filter(f=>f.endsWith(".pack")).sort()
const source=text("game-assets.js")
const pattern=/  const files=\[[\s\S]*?\];/,extra=/  api\.extraFiles=\[[\s\S]*?\];/
if(!pattern.test(source)||!extra.test(source))throw Error("Missing manifest")
update("game-assets.js",source,source.replace(pattern,"  const files="+entries(fields)+";")
  .replace(extra,"  api.extraFiles="+entries(ordinary)+";"))

// The worker can then migrate scripts and styles by their actual content.
const worker=text("wifi-sw.js")
const files=JSON.parse(worker.match(/const files = (\[[\s\S]*?\]);/)[1])
const hashes=Object.fromEntries(files.filter(f=>f!=="index.html").map(f=>[f,sha(text(f))]))
const match=/const hashes = \{[\s\S]*?\};/
if(!match.test(worker))throw Error("Missing offline manifest")
update("wifi-sw.js",worker,worker.replace(match,"const hashes = "+JSON.stringify(hashes,null,2)+";"))
console.log("PASS",fields.length+ordinary.length,"asset entries and",Object.keys(hashes).length,"offline scripts/styles")
