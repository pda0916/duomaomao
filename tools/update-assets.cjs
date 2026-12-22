// After rebuilding navigation or fields run node tools/update-assets.cjs.
// Use --check before release to ensure the phone accepts the exact files on disk.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto")
const root=path.resolve(__dirname,"..")
const file=path.join(root,"game-assets.js")
const source=fs.readFileSync(file,"utf8").replaceAll("\r\n","\n")
const pattern=/  const files=\[\n[\s\S]*?\n  \];/
if(!pattern.test(source))throw Error("Missing manifest")
const rows=["navigation.json","harbor.bin","canyon.bin","market.bin","park.bin","bunker.bin"].map(name=>{
  const buf=fs.readFileSync(path.join(root,"assets",name))
  return "    "+JSON.stringify([name,buf.length,createHash("sha256").update(buf).digest("hex")])
})
const next=source.replace(pattern,"  const files=[\n"+rows.join(",\n")+"\n  ];")
if(process.argv.includes("--check")){
  if(next!==source)throw Error("Run node tools/update-assets.cjs to update the download manifest")
  console.log("PASS manifest matches all six assets")
}else fs.writeFileSync(file,next)
