import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compareVersions, checkReleaseTag, syncIndex, PLUGIN, SOURCE } from '../scripts/index-policy.mjs'

const OLD = 'a'.repeat(40), NEW = 'b'.repeat(40), OTHER = 'c'.repeat(40)
const version = (v, commit = OLD) => ({version: v, publishTimestamp: 123, source: {type:'git', url: SOURCE, commit}})
const index = () => ({
  format:1, title:'My plugins',
  plugins:[
    { name:'other-plugin', repository:{url:'https://example.com/other'}, versions:[{version:'9.0.0',source:{type:'git',commit:OTHER}}] },
    { name:PLUGIN, repository:{url:SOURCE}, versions:[version('1.7.1')] },
  ],
})
const readme = '| [other-plugin](https://example.com/other) | 9.0.0 | Other |\n| [dsh-narration-policy](https://github.com/postbiancheng/dsh-narration-policy) | 1.7.1 | Narration |\n'
const manifest = (v='1.7.2') => ({name:PLUGIN,version:v,dsh:{bundle:{patch:'./cordis.patch.yml'}},engines:{dsh:'^0.4.0-rc.2 || ^0.4.1-alpha.1'}})
const input = (overrides={}) => ({index:index(),readme,manifest:manifest(),commit:NEW,timestamp:124,event:'push',...overrides})
const target = result => result.index.plugins.find(p=>p.name===PLUGIN)

test('adds an immutable new version, updates README, retains old and unrelated data', () => {
  const initial = input(), result = syncIndex(initial)
  assert.equal(result.changed,true)
  assert.deepEqual(target(result).versions.map(v=>v.version),['1.7.2','1.7.1'])
  assert.equal(target(result).versions[0].source.commit, NEW)
  assert.equal(target(result).versions[0].publishTimestamp, 124)
  assert.equal(target(result).versions[0].engines.dsh,manifest().engines.dsh)
  assert.deepEqual(target(result).versions[1],initial.index.plugins[1].versions[0])
  assert.deepEqual(result.index.plugins[0],initial.index.plugins[0])
  assert.match(result.readme,/\| 1\.7\.2 \| Narration/)
  assert.match(result.readme,/\| 9\.0\.0 \| Other/)
  assert.equal(initial.index.plugins[1].versions.length,1)
})

test('same pin is idempotent on a repeated push or release', () => {
  const once=syncIndex(input())
  const again=syncIndex(input({index:once.index,readme:once.readme,event:'release',releaseTag:'v1.7.2'}))
  assert.equal(again.changed,false)
  assert.deepEqual(again.index,once.index)
  assert.equal(again.readme,once.readme)
})

test('same-version push does not move existing published SHA; release conflict fails', () => {
  const once=syncIndex(input())
  const args=input({index:once.index,readme:once.readme,commit:OTHER})
  assert.equal(syncIndex(args).changed,false)
  assert.equal(target(syncIndex(args)).versions[0].source.commit,NEW)
  assert.throws(()=>syncIndex({...args,event:'release',releaseTag:'1.7.2'}),/already pinned/)
})

test('release tag must match manifest version before writing', () => {
  assert.doesNotThrow(()=>checkReleaseTag('1.7.2','v1.7.2'))
  assert.doesNotThrow(()=>checkReleaseTag('1.7.2','dsh-narration-policy@1.7.2'))
  assert.throws(()=>syncIndex(input({event:'release',releaseTag:'v1.8.0'})),/does not match/)
})

test('historical releases are listed without downgrading README', () => {
  const once=syncIndex(input())
  const result=syncIndex(input({index:once.index,readme:once.readme,manifest:manifest('1.7.0'),commit:OTHER,event:'release',releaseTag:'v1.7.0'}))
  assert.deepEqual(target(result).versions.map(v=>v.version),['1.7.2','1.7.1','1.7.0'])
  assert.match(result.readme,/\| 1\.7\.2 \| Narration/)
})

test('prerelease is indexed but README keeps highest stable version', () => {
  const result=syncIndex(input({manifest:manifest('1.8.0-alpha.1')}))
  assert.equal(target(result).versions[0].version,'1.8.0-alpha.1')
  assert.match(result.readme,/\| 1\.7\.1 \| Narration/)
  assert.equal(compareVersions('1.8.0-alpha.10','1.8.0-alpha.2'),1)
  assert.equal(compareVersions('2.0.0','2.0.0-rc.1'),1)
})

test('rejects bad manifest, unknown plugin, invalid commit or corrupted index', () => {
  assert.throws(()=>syncIndex(input({manifest:manifest('1.07.2')})),/Invalid SemVer/)
  assert.throws(()=>syncIndex(input({manifest:{...manifest(),private:true}})),/private package/)
  assert.throws(()=>syncIndex(input({commit:'short'})),/Invalid source/)
  assert.throws(()=>syncIndex(input({index:{format:1,plugins:[]}})),/exactly one/)
  const a=index(); a.plugins[1].versions.push(version('1.7.1'))
  assert.throws(()=>syncIndex(input({index:a})),/Invalid existing version/)
  assert.throws(()=>syncIndex(input({readme:'no version row'})),/README version row/)
})

import {syncNpmIndex,NPM_PLUGIN} from '../scripts/index-policy.mjs'
const npmMeta=(v='1.7.3')=>({name:NPM_PLUGIN,time:{[v]:'2027-01-01T00:00:00Z'},versions:{[v]:{name:NPM_PLUGIN,version:v,dsh:{bundle:{patch:'./cordis.patch.yml'}},repository:{url:'git+'+SOURCE+'.git'},engines:{dsh:'^0.4.0-rc.2'}}}})
test('published scoped versions create a new npm entry without deleting legacy Git pins',()=>{
 const base=index(),r=syncNpmIndex({index:base,readme,metadata:npmMeta()})
 assert.equal(r.changed,true)
 const scoped=r.index.plugins.find(p=>p.name===NPM_PLUGIN)
 assert.deepEqual(scoped.versions[0].source,{type:'npm'})
 assert.deepEqual(r.index.plugins.find(p=>p.name===PLUGIN).versions,base.plugins[1].versions)
 assert.deepEqual(r.index.plugins[0],base.plugins[0])
 assert.match(r.readme,/@postbiancheng\/dsh-narration-policy/)
 const again=syncNpmIndex({...r,metadata:npmMeta()})
 assert.equal(again.changed,false)
})
test('npm history remains immutable, older pins preserved, new versions appended',()=>{
 const r=syncNpmIndex({index:index(),readme,metadata:npmMeta()})
 const next=syncNpmIndex({...r,metadata:npmMeta('1.7.4')})
 assert.deepEqual(next.index.plugins.find(p=>p.name===NPM_PLUGIN).versions.map(v=>v.version),['1.7.4','1.7.3'])
 assert.match(next.readme,/\| 1\.7\.4 \| 叙述策略/)
})
test('rejects mismatched npm repo or timestamp',()=>{
 const m=npmMeta();m.versions['1.7.3'].repository.url='https://example.com/other'
 assert.throws(()=>syncNpmIndex({index:index(),readme,metadata:m}),/Unexpected npm repository/)
})
