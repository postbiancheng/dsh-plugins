// Public npm registry reader. Never installs or executes source plugin code.
import {readFileSync,writeFileSync} from 'node:fs'
import {NPM_PLUGIN,syncNpmIndex} from './index-policy.mjs'
const indexPath=new URL('../index.json',import.meta.url),readmePath=new URL('../README.md',import.meta.url)
async function main(){
  if(process.env.GITHUB_ACTIONS==='true' && process.env.GITHUB_REPOSITORY!=='postbiancheng/dsh-plugins') throw Error('Unexpected workflow repository')
  const response=await fetch('https://registry.npmjs.org/'+encodeURIComponent(NPM_PLUGIN),{signal:AbortSignal.timeout(20000),headers:{accept:'application/json'}})
  if(!response.ok) throw Error('npm registry error: '+response.status)
  const result=syncNpmIndex({index:JSON.parse(readFileSync(indexPath,'utf8')),readme:readFileSync(readmePath,'utf8'),metadata:await response.json()})
  if(result.changed){
    writeFileSync(indexPath,JSON.stringify(result.index,null,2)+'\n')
    writeFileSync(readmePath,result.readme)
  }
  console.log(result.reason)
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
