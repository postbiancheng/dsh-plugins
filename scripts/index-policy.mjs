// Pure index update policy: preserves all existing release pins and unrelated entries.
export const PLUGIN = 'dsh-narration-policy'
export const SOURCE = 'https://github.com/postbiancheng/dsh-narration-policy'
export const INDEX_REPO = 'postbiancheng/dsh-plugins'

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/
const SHA = /^[0-9a-f]{40}$/
function fail(message) { throw new Error(message) }

function parseVersion(raw) {
  const match = typeof raw === 'string' && SEMVER.exec(raw)
  if (!match) fail(`Invalid SemVer: ${String(raw)}`)
  return { core: match.slice(1, 4).map(BigInt), pre: match[4]?.split('.') ?? [] }
}

export function compareVersions(a, b) {
  const aa = parseVersion(a), bb = parseVersion(b)
  for (let i = 0; i < 3; i++) {
    if (aa.core[i] !== bb.core[i]) return aa.core[i] > bb.core[i] ? 1 : -1
  }
  if (!aa.pre.length || !bb.pre.length) return Number(!aa.pre.length) - Number(!bb.pre.length)
  for (let i = 0; i < Math.min(aa.pre.length, bb.pre.length); i++) {
    const av = aa.pre[i], bv = bb.pre[i]
    if (av === bv) continue
    const an = /^\d+$/.test(av), bn = /^\d+$/.test(bv)
    if (an && bn) return BigInt(av) > BigInt(bv) ? 1 : -1
    if (an !== bn) return an ? -1 : 1
    return av > bv ? 1 : -1
  }
  return Math.sign(aa.pre.length - bb.pre.length)
}

export function checkReleaseTag(version, tag) {
  parseVersion(version)
  if (![version, `v${version}`, `${PLUGIN}@${version}`].includes(tag)) {
    fail(`Release tag ${String(tag)} does not match package.json version ${version}`)
  }
}

export function syncIndex({ index, readme, manifest, commit, timestamp, event = 'push', releaseTag }) {
  if (manifest?.name !== PLUGIN || typeof manifest?.dsh?.bundle?.patch !== 'string') {
    fail('Expected the public narration-policy DSH bundle manifest')
  }
  const version = manifest.version
  parseVersion(version)
  if (manifest.private === true) fail('Cannot index a private package')
  if (!SHA.test(commit) || !Number.isSafeInteger(timestamp) || timestamp < 0) fail('Invalid source commit/timestamp')
  if (event === 'release') checkReleaseTag(version, releaseTag)
  const dsh = manifest.engines?.dsh
  if (dsh !== undefined && (typeof dsh !== 'string' || !dsh.trim() || dsh.startsWith('workspace:'))) fail('Invalid DSH engine range')
  if (index?.format !== 1 || !Array.isArray(index.plugins)) fail('Unexpected plugin index format')
  const matches = index.plugins.filter(p => p?.name === PLUGIN)
  if (matches.length !== 1) fail('Expected exactly one existing narration-policy entry')
  const entry = matches[0]
  if (entry.repository?.url !== SOURCE || !Array.isArray(entry.versions)) fail('Unexpected narration-policy source or versions')
  const seen = new Set()
  for (const v of entry.versions) {
    parseVersion(v.version)
    if (seen.has(v.version) || v.source?.type !== 'git' || v.source.url !== SOURCE || !SHA.test(v.source.commit)) {
      fail('Invalid existing version or mismatched source')
    }
    seen.add(v.version)
  }
  const existing = entry.versions.find(v => v.version === version)
  if (existing) {
    if (existing.source.commit !== commit && event === 'release') fail(`Version ${version} is already pinned to another commit; bump the version instead of rewriting release history.`)
    return { changed: false, reason: existing.source.commit === commit ? 'version already indexed' : 'same version already indexed; bump package.json to publish a new commit', index, readme }
  }
  // Only the target entry is changed. Keep all other entries and old pins.
  const next = structuredClone(index)
  const target = next.plugins.find(p => p.name === PLUGIN)
  target.versions.unshift({
    version, publishTimestamp: timestamp,
    source: { type: 'git', url: SOURCE, commit },
    ...(dsh === undefined ? {} : { engines: { dsh } }),
  })
  target.versions.sort((a, b) => compareVersions(b.version, a.version))
  const highestStable = target.versions.find(v => parseVersion(v.version).pre.length === 0) ?? target.versions[0]
  const row = /^(\| \[dsh-narration-policy\]\(https:\/\/github\.com\/postbiancheng\/dsh-narration-policy\) \| )([^|]+)( \|[^\r\n]*)$/gm
  if ([...readme.matchAll(row)].length !== 1) fail('Expected exactly one narration-policy README version row')
  const updatedReadme = readme.replace(row, (_all, before, _version, after) => `${before}${highestStable.version}${after}`)
  return { changed: true, reason: `publish ${version}`, index: next, readme: updatedReadme }
}


// The npm package has a new scope, so it is a distinct DSH package identity.
// Preserve the legacy Git pins rather than relabeling them as npm releases.
export const NPM_PLUGIN = '@postbiancheng/dsh-narration-policy'
export function syncNpmIndex({ index, readme, metadata }) {
  if (!metadata || metadata.name !== NPM_PLUGIN || !metadata.versions || !metadata.time) fail('Invalid npm registry metadata')
  if (index?.format !== 1 || !Array.isArray(index.plugins)) fail('Unexpected plugin index format')
  const legacy = index.plugins.filter(p=>p.name===PLUGIN)
  const existing = index.plugins.filter(p=>p.name===NPM_PLUGIN)
  if (legacy.length!==1 || existing.length>1 || legacy[0].repository?.url!==SOURCE) fail('Unexpected narration-policy index identities')
  const published=[]
  for(const [version,m] of Object.entries(metadata.versions)){
    parseVersion(version)
    if(m.name!==NPM_PLUGIN || m.version!==version || m.deprecated || m.private===true || m.dsh?.bundle?.patch!=='./cordis.patch.yml') continue
    const repo=m.repository?.url
    if(![SOURCE, SOURCE+'.git','git+'+SOURCE+'.git'].includes(repo)) fail('Unexpected npm repository')
    const timestamp=Date.parse(metadata.time[version])
    if(!Number.isFinite(timestamp)) fail('Missing npm publish timestamp')
    const dsh=m.engines?.dsh
    if(dsh!==undefined && (typeof dsh!=='string'||!dsh.trim()||dsh.startsWith('workspace:'))) fail('Invalid npm DSH engine range')
    published.push({version,publishTimestamp:Math.floor(timestamp/1000),source:{type:'npm'},...(dsh===undefined?{}:{engines:{dsh}})})
  }
  const versions=new Map((existing[0]?.versions??[]).map(v=>[v.version,v]))
  let count=0
  for(const v of published) if(!versions.has(v.version)){versions.set(v.version,v);count++}
  if(!count) return {index,readme,changed:false,reason:'No new registry versions'}
  const next=structuredClone(index)
  const old=next.plugins.find(p=>p.name===PLUGIN)
  old.title={en:'Narration Policy (legacy Git)',zh:'叙述策略（旧 Git 版）'}
  let target=next.plugins.find(p=>p.name===NPM_PLUGIN)
  if(!target){
    target={...structuredClone(old),name:NPM_PLUGIN,title:{en:'Narration Policy',zh:'叙述策略'},versions:[]}
    next.plugins.splice(next.plugins.indexOf(old),0,target)
  }
  target.versions=[...versions.values()].sort((a,b)=>compareVersions(b.version,a.version))
  const best=target.versions.find(v=>parseVersion(v.version).pre.length===0)??target.versions[0]
  const row=`| [@postbiancheng/dsh-narration-policy](https://www.npmjs.com/package/@postbiancheng/dsh-narration-policy) | ${best.version} | 叙述策略（npm；我的插件支持更新） |`
  const pattern=/^\| \[@postbiancheng\/dsh-narration-policy\]\(https:\/\/www\.npmjs\.com\/package\/@postbiancheng\/dsh-narration-policy\) \|[^\r\n]*$/gm
  let updatedReadme
  if([...readme.matchAll(pattern)].length===1) updatedReadme=readme.replace(pattern,row)
  else if([...readme.matchAll(pattern)].length===0) {
    const legacyRow=/^(\| \[dsh-narration-policy\]\(https:\/\/github\.com\/postbiancheng\/dsh-narration-policy\) \|[^\r\n]*)$/m
    if(!legacyRow.test(readme)) fail('Missing legacy README row')
    updatedReadme=readme.replace(legacyRow,(_all,line)=>row+'\n'+line)
  } else fail('Duplicate npm README row')
  return {index:next,readme:updatedReadme,changed:true,reason:`Index ${count} npm versions`}
}
