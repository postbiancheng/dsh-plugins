// Registry-only index policy: preserves existing npm versions and unrelated plugins.
export const PLUGIN = 'dsh-narration-policy'
export const SOURCE = 'https://github.com/postbiancheng/dsh-narration-policy'

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/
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

export const NPM_PLUGIN = '@postbiancheng/dsh-narration-policy'
export function syncNpmIndex({ index, readme, metadata }) {
  if (!metadata || metadata.name !== NPM_PLUGIN || !metadata.versions || !metadata.time) fail('Invalid npm registry metadata')
  if (index?.format !== 1 || !Array.isArray(index.plugins)) fail('Unexpected plugin index format')
  const existing = index.plugins.filter(p=>p.name===NPM_PLUGIN)
  if (existing.length!==1 || existing[0].repository?.url!==SOURCE) fail('Expected one scoped narration-policy entry')
  const legacyPresent=index.plugins.some(p=>p.name===PLUGIN)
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
  const versions=new Map()
  for(const v of existing[0].versions){
    parseVersion(v.version)
    if(versions.has(v.version) || v.source?.type!=='npm') fail('Invalid existing npm version')
    versions.set(v.version,v)
  }
  let count=0
  for(const v of published) if(!versions.has(v.version)){versions.set(v.version,v);count++}
  if(!count && !legacyPresent) return {index,readme,changed:false,reason:'No new registry versions'}
  const next=structuredClone(index)
  next.plugins=next.plugins.filter(p=>p.name!==PLUGIN)
  const target=next.plugins.find(p=>p.name===NPM_PLUGIN)
  target.title={en:'Narration Policy',zh:'叙述策略'}
  target.versions=[...versions.values()].sort((a,b)=>compareVersions(b.version,a.version))
  const best=target.versions.find(v=>parseVersion(v.version).pre.length===0)??target.versions[0]
  const row=`| [@postbiancheng/dsh-narration-policy](https://www.npmjs.com/package/@postbiancheng/dsh-narration-policy) | ${best.version} | 叙述策略（npm；我的插件支持更新） |`
  const pattern=/^\| \[@postbiancheng\/dsh-narration-policy\]\(https:\/\/www\.npmjs\.com\/package\/@postbiancheng\/dsh-narration-policy\) \|[^\r\n]*$/gm
  if([...readme.matchAll(pattern)].length!==1) fail('Expected one npm README row')
  const legacyRow=/^\| \[dsh-narration-policy\]\(https:\/\/github\.com\/postbiancheng\/dsh-narration-policy\) \|[^\r\n]*\r?\n?/gm
  const updatedReadme=readme.replace(pattern,row).replace(legacyRow,'')
  return {index:next,readme:updatedReadme,changed:true,reason:`Index ${count} npm versions`}
}
