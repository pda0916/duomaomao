// Unit clients intercept requests and abort files outside their own fixture.
// Opt out only on their in-memory HTML. The startup, streaming and offline
// integration tests always serve the real download requirement.
const fs=require('node:fs'),path=require('node:path')
module.exports=(file=path.join(__dirname,'..','index.html'))=>
  fs.readFileSync(file,'utf8').replace('const requireDownloads=true;', 'const requireDownloads=false;')
