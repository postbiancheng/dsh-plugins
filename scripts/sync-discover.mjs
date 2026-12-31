// Public-source reader. Never executes or installs source plugin code.
// Own-repo GITHUB_TOKEN is used only to read GitHub metadata (anonymous fallback).
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { PLUGIN, NPM_PLUGIN, SOURCE, syncIndex, syncNpmIndex, checkReleaseTag } from './index-policy.mjs'

const REPO = 'postbiancheng/dsh-narration-policy'
const API = 'https://api.github.com'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TOKEN = process.env.GITHUB_TOKEN
const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', timeout: 90000, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const API_VERSION = '2022-11-28'

async function readGithub(path) {
  const url = API + path
  const headers = { accept: 'application/vnd.github+json', 'x-github-api-version': API_VERSION, 'user-agent': 'dsh-plugin-index-sync' }
  let res = await fetch(url, { headers: { ...headers, ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}) }, signal: AbortSignal.timeout(20000) })
  if (TOKEN && [401,403,404].includes(res.status)) {
    // The short-lived token is repository scoped. Public reads can be done anonymously.
    res = await fetch(url, { headers, signal: AbortSignal.timeout(20000) })
  }
  if (!res.ok) throw Error(`GitHub API failed: ${res.status} for ${path}`)
  return res.json()
}

async function listPublishedReleases() {
  const releases = []
  for (let page = 1; page <= 100; page++) {
    const batch = await readGithub(`/repos/${REPO}/releases?per_page=100&page=${page}`)
    if (!Array.isArray(batch)) throw Error('Invalid releases response')
    releases.push(...batch.filter(r => !r.draft && r.published_at && typeof r.tag_name === 'string'))
    if (batch.length < 100) return releases
  }
  throw Error('Release pagination exceeded safety bound')
}

async function ciState(commit) {
  const runs = await readGithub(`/repos/${REPO}/actions/runs?head_sha=${commit}&per_page=100`)
  const run = runs.workflow_runs?.find(r => r.name === 'test' && r.head_sha === commit)
  if (!run) return 'missing'
  return run.status === 'completed' ? run.conclusion : run.status
}

function candidate(dir, ref, event, releaseTag) {
  const commit = git(dir, ['rev-parse', '--verify', `${ref}^{commit}`])
  const manifest = JSON.parse(git(dir, ['show', `${commit}:package.json`]))
  const timestamp = Number(git(dir, ['show', '-s', '--format=%ct', commit]))
  if (manifest.name === NPM_PLUGIN) return null // scoped releases are indexed only after npm publication
  if (manifest.name !== PLUGIN) throw Error('Unexpected source package identity')
  if (event === 'release') checkReleaseTag(manifest.version, releaseTag)
  return { manifest, commit, timestamp, event, releaseTag }
}

async function main() {
  // Local index checkout is owned by this repository. Source clones are temporary and never executed.
  if (process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_REPOSITORY !== 'postbiancheng/dsh-plugins') throw Error('Unexpected index workflow repository')
  const indexPath = join(ROOT,'index.json'), readmePath = join(ROOT,'README.md')
  const initial = JSON.parse(readFileSync(indexPath,'utf8'))
  let result = { index: initial, readme: readFileSync(readmePath,'utf8') }, added = 0
  const temp = mkdtempSync(join(tmpdir(),'dsh-index-source-'))
  try {
    const source = join(temp,'source')
    mkdirSync(source)
    git(source,['init','--quiet'])
    git(source,['remote','add','origin',SOURCE+'.git'])
    git(source,['fetch','--quiet','--no-tags','--depth=1','origin','refs/heads/main'])
    const candidates = [candidate(source,'FETCH_HEAD','push')]
    const releases = await listPublishedReleases()
    for(const release of releases) {
      const tag = release.tag_name
      // Only package-version tags; neither shell evaluation nor arbitrary refs.
      if (!/^(?:v|dsh-narration-policy@)?[0-9]+\.[0-9]+\.[0-9]+(?:[-+][0-9A-Za-z.+-]+)?$/.test(tag)) {
        console.log('Ignoring unrelated published tag:',tag)
        continue
      }
      git(source,['fetch','--quiet','--no-tags','--depth=1','origin',`refs/tags/${tag}`])
      try { candidates.push(candidate(source,'FETCH_HEAD','release',tag)) }
      catch (error) { console.warn(`::warning::Skip inconsistent release ${tag}: ${error.message}`) }
    }
    // Published release comes first when a version appears both on main and as a release.
    const legacyCandidates=candidates.filter(Boolean).sort((a,b)=>Number(b.event==='release')-Number(a.event==='release'))
    for (const value of legacyCandidates) {
      const version = value.manifest.version
      const existing = result.index.plugins.find(p=>p.name===PLUGIN)?.versions.find(v=>v.version===version)
      if(existing) {
        if (existing.source.commit !== value.commit && value.event==='release') {
          console.warn(`::warning::Release ${version} conflicts with an immutable existing index pin; bump the version.`)
        } else console.log(`Skip ${version}: already indexed (same version is never rewritten).`)
        continue
      }
      const ci = await ciState(value.commit)
      if (ci !== 'success') {
        console.log(`Wait ${version}: source CI is ${ci}; no index update.`)
        if (['failure','cancelled','timed_out','action_required','startup_failure'].includes(ci)) console.warn(`::warning::Source CI for ${version} did not succeed.`)
        continue
      }
      const synced = syncIndex({ ...result, ...value })
      if(synced.changed) { result = synced; added++; console.log(`Index ${version} @ ${value.commit}`) }
    }
    const registry = await fetch('https://registry.npmjs.org/'+encodeURIComponent(NPM_PLUGIN), {signal:AbortSignal.timeout(20000)})
    if (registry.ok) {
      const synced=syncNpmIndex({...result,metadata:await registry.json()})
      if(synced.changed){result=synced;added++;console.log(synced.reason)}
    } else if (registry.status!==404) throw Error('npm registry error: '+registry.status)
    else console.log('Scoped npm package not yet published; keeping legacy index.')
    if (added) {
      writeFileSync(indexPath, JSON.stringify(result.index,null,2)+'\n')
      writeFileSync(readmePath,result.readme)
    }
    console.log(`Completed index scan; new versions: ${added}.`)
  } finally { rmSync(temp,{recursive:true,force:true}) }
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
