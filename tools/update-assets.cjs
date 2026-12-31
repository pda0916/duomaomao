// After rebuilding navigation, fields or stations run node tools/update-assets.cjs.
// Use --check before release to ensure the phone accepts the exact files on disk.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto")
const root=path.resolve(__dirname,"..")
const check=process.argv.includes("--check")
// Never sign a new phone cache or approve a release when a map fails
// the offline geometry audit. Run this before writing either manifest.
require("node:child_process").execFileSync(process.execPath,[path.join(__dirname,"audit-maps.cjs")],
  {cwd:root,stdio:"inherit",windowsHide:true})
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
const worker=text("wifi-sw.js")
const files=JSON.parse(worker.match(/const files = (\[[\s\S]*?\]);/)[1])
// The optional title screen loads directly and must never block the game bootstrap.
const scripts=files.filter(file=>!["game-assets.js","index.html"].includes(file)&&!file.includes("xiaobai-"))
const modules=scripts.map(file=>{
  const data=text(file)
  return "    "+JSON.stringify([file,Buffer.byteLength(data),sha(data)])
})
const source=text("game-assets.js")
if(!/  const modules=\[[\s\S]*?\];/.test(source))throw Error("Missing startup manifest")
const pattern=/  const files=\[[\s\S]*?\];/,extra=/  api\.extraFiles=\[[\s\S]*?\];/
if(!pattern.test(source)||!extra.test(source))throw Error("Missing manifest")
update("game-assets.js",source,source.replace(pattern,"  const files="+entries(fields)+";")
  .replace(extra,"  api.extraFiles="+entries(ordinary)+";")
  .replace(/  const modules=\[[\s\S]*?\];/,"  const modules=[\n"+modules.join(",\n")+"\n  ];"))

// Match the worker: normalize text line endings, but hash image bytes verbatim.
const hashes=Object.fromEntries(files.filter(f=>f!=="index.html").map(f=>
  [f,sha(f.endsWith(".webp")?fs.readFileSync(path.join(root,f)):text(f))]))
const match=/const hashes = \{[\s\S]*?\};/
if(!match.test(worker))throw Error("Missing offline manifest")
update("wifi-sw.js",worker,worker.replace(match,"const hashes = "+JSON.stringify(hashes,null,2)+";"))
console.log("PASS",fields.length+ordinary.length,"asset entries and",Object.keys(hashes).length,"offline resources")
