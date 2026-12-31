// Read-only preflight and live verification for GitHub Pages. No push or merge.
const {execFileSync}=require('node:child_process')
const path=require('node:path')
const root=path.resolve(__dirname,'..')
const base='https://pda0916.github.io/duomaomao/'
const checks={
  'index.html': /name="build-version" content="(\d+-\d+)"/,
  'wifi-sw.js': /const BUILD\s*=\s*"(\d+-\d+)"/,
  'finale.html': /data-finale-preview src="home-run-art\.js\?v=(\d+-\d+)"/
}
const run=(file,...args)=>execFileSync(file,args,{
  cwd:root,encoding:'utf8',windowsHide:true,maxBuffer:24*1024*1024,timeout:60000
}).replaceAll('\r\n','\n')
const git=(...args)=>run('git',...args)
const requireOk=(ok,msg)=>{if(!ok)throw Error(msg)}
function version(read,label){
  let result
  for(const [file,re] of Object.entries(checks)){
    const text=read(file),v=text.match(re)?.[1]
    requireOk(v&&(!result||v===result),label+' '+file+' 版本缺漏或不一致')
    result=v
    if(file==='index.html'){
      for(const [,ref] of text.matchAll(/(?:\?v=|連線版本 |var BUILD=")(\d+-\d+)/g))
        requireOk(ref===v,label+' 首頁仍有舊版引用 '+ref)
    }
  }
  return result
}
function main(){
  const mode=process.argv[2]
  requireOk(['before','after'].includes(mode),'node tools/check-release.cjs before 或 after')
  const head=git('rev-parse','HEAD').trim()
  requireOk(!git('status','--porcelain').trim(),'工作區仍有修改，請核對並先提交本次變更')
  git('fetch','origin','main')
  const remote=git('rev-parse','FETCH_HEAD').trim()
  const localVersion=version(f=>git('show',head+':'+f),'HEAD')
  const originVersion=version(f=>git('show',remote+':'+f),'origin/main')
  console.log('HEAD',head.slice(0,10),localVersion,'origin/main',remote.slice(0,10),originVersion)
  if(mode==='before'){
    requireOk(git('merge-base',head,remote).trim()===remote,'遠端已有新提交，請整合後重測')
    const [a,b]=localVersion.split('-').map(Number),[c,d]=originVersion.split('-').map(Number)
    requireOk(a>c||a===c&&b>d,'待發佈版本必須高於遠端版本')
  }else requireOk(head===remote,'GitHub 的提交與本機不同，請重新核對')
  const nonce=Date.now()
  const liveVersion=version(file=>{
    const url=base+(file==='index.html'?'':file)+'?check='+nonce
    const content=run('curl','-fsSL','--max-time','25','--retry','1',url)
    requireOk(content===git('show',remote+':'+file),file+' 公開內容與 GitHub main 不同，請等待部署完成再核對')
    return content
  },'Pages')
  requireOk(git('ls-remote','origin','refs/heads/main').split(/\s/)[0]===remote,'檢查期間遠端又有更新，請重新核對')
  requireOk(head===git('rev-parse','HEAD').trim()&&!git('status','--porcelain').trim(),'檢查期間本機內容有變動')
  console.log('PASS',mode,'Pages',liveVersion,'首頁、離線快取及預覽入口與遠端內容相同')
}
try{main()}catch(e){console.error(e.message);process.exitCode=1}
