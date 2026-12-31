import {test} from 'node:test'
import assert from 'node:assert/strict'
import {compareVersions,syncNpmIndex,NPM_PLUGIN,PLUGIN,SOURCE} from '../scripts/index-policy.mjs'
const npmVersion=(version)=>({version,publishTimestamp:123,source:{type:'npm'}})
const old={name:PLUGIN,repository:{url:SOURCE},versions:[{version:'1.7.2',source:{type:'git',url:SOURCE,commit:'a'.repeat(40)}}]}
const model={name:'dsh-model-badge',versions:[{version:'1.0.0',source:{type:'git',url:'https://github.com/postbiancheng/dsh-plugins',commit:'b'.repeat(40)}}]}
const base=()=>({format:1,plugins:[model,{name:NPM_PLUGIN,repository:{url:SOURCE},versions:[npmVersion('1.7.4')]}]})
const readme='| [@postbiancheng/dsh-narration-policy](https://www.npmjs.com/package/@postbiancheng/dsh-narration-policy) | 1.7.4 | 叙述策略 |\n'
const legacyRow='| [dsh-narration-policy](https://github.com/postbiancheng/dsh-narration-policy) | 1.7.2 | legacy |\n'
function meta(version='1.7.5'){return {name:NPM_PLUGIN,time:{[version]:'2027-01-01T00:00:00Z'},versions:{[version]:{name:NPM_PLUGIN,version,dsh:{bundle:{patch:'./cordis.patch.yml'}},repository:{url:'git+'+SOURCE+'.git'},engines:{dsh:'^0.4.0-rc.2'}}}}}
test('new npm version retains old npm history and unrelated Git plugins',()=>{
 const x=base(),r=syncNpmIndex({index:x,readme,metadata:meta()})
 assert.equal(r.changed,true)
 assert.deepEqual(r.index.plugins[0],model)
 assert.deepEqual(r.index.plugins[1].versions.map(v=>v.version),['1.7.5','1.7.4'])
 assert.deepEqual(r.index.plugins[1].versions[0].source,{type:'npm'})
 assert.match(r.readme,/\| 1\.7\.5 \|/)
 assert.equal(x.plugins[1].versions.length,1)
})
test('same version is stable and idempotent',()=>{
 const r=syncNpmIndex({index:base(),readme,metadata:meta('1.7.4')})
 assert.equal(r.changed,false)
})
test('legacy Git entry removed even with no new npm releases; never reappears',()=>{
 const index=base(); index.plugins.push(old)
 const r=syncNpmIndex({index,readme:readme+legacyRow,metadata:meta('1.7.4')})
 assert.equal(r.changed,true)
 assert.ok(!r.index.plugins.some(p=>p.name===PLUGIN))
 assert.ok(!r.readme.includes(legacyRow))
 assert.deepEqual(r.index.plugins[0],model)
 assert.equal(syncNpmIndex({...r,metadata:meta('1.7.4')}).changed,false)
})
test('rejects wrong repository or timestamp',()=>{
 const m=meta();m.versions['1.7.5'].repository.url='https://example.com/wrong'
 assert.throws(()=>syncNpmIndex({index:base(),readme,metadata:m}),/Unexpected npm repository/)
 const n=meta();n.time={}
 assert.throws(()=>syncNpmIndex({index:base(),readme,metadata:n}),/Missing npm publish timestamp/)
})
test('ignores registry staging placeholders and deprecated versions',()=>{
 const m=meta('0.0.0-stage');delete m.versions['0.0.0-stage'].dsh
 assert.equal(syncNpmIndex({index:base(),readme,metadata:m}).changed,false)
 const n=meta();n.versions['1.7.5'].deprecated='Deprecated'
 assert.equal(syncNpmIndex({index:base(),readme,metadata:n}).changed,false)
})
test('prerelease does not downgrade displayed stable version',()=>{
 const r=syncNpmIndex({index:base(),readme,metadata:meta('1.8.0-alpha.1')})
 assert.equal(r.index.plugins[1].versions[0].version,'1.8.0-alpha.1')
 assert.match(r.readme,/\| 1\.7\.4 \|/)
 assert.equal(compareVersions('1.8.0-alpha.10','1.8.0-alpha.2'),1)
})
