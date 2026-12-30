import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp, mkdir, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {activateJoin, nativeForProfile} from '../../packages/plugin/src/setup.mjs'
import {buildPlan, provision} from '../lib/bootstrap.mjs'
import {portableInput, runSetup} from '../scripts/standalone-main.mjs'

const url = 'https://relay.example.test:8443'
const base = {platform:process.platform, url}
const encode = plan => Buffer.from(JSON.stringify(plan)).toString('base64url')
const plugin = {name:'dsh-demo', bundle:true, version:'1.2.3', spec:'1.2.3'}

test('reads an HTTPS origin or a portable plan for the current system', () => {
  const plan = buildPlan(base)
  for (const raw of [url + '/', encode(base), 'DSH-SETUP-1.' + encode(base)]) {
    assert.deepEqual(portableInput(raw), plan)
  }
  for (const raw of ['http://example.test', url + '/path', url + '?key=1', url + '#fragment',
    'https://user:pass@example.test', encode({...base, ca:'not a certificate'}),
    encode({...base, platform:process.platform === 'linux' ? 'win32' : 'linux'})]) {
    assert.throws(() => portableInput(raw))
  }
})

test('legacy shell text is accepted only as a complete data envelope', () => {
  const platform = process.platform
  const other = platform === 'linux' ? 'darwin' : 'linux'
  const data = encode({...base, items:[{...plugin, os:[other]}]})
  const clone = 'git clone -q --depth 1 --branch setup-0.9.2 git@localhost:demo/setup.git '
  const unix = '(d=$(mktemp -d) && ' + clone + '"$d" && node "$d/scripts/bootstrap.mjs" ' + data + ')'
  const win = "$p=Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid()); " + clone +
    '"$p"; if ($LASTEXITCODE -eq 0) { node (Join-Path $p \'scripts/bootstrap.mjs\') ' + data + ' }'
  const command = platform === 'win32' ? win : unix
  assert.deepEqual(portableInput(command), buildPlan(base))
  for (const raw of [platform === 'win32' ? unix : win, 'echo hi && ' + command,
    command + ' && echo hi', command + '\nmore', command.replace('clone', 'fetch'),
    command.replace('demo/setup', 'demo/$(echo)')]) {
    assert.throws(() => portableInput(raw))
  }
})

test('invalid sources and arguments stop before the installer runs', async () => {
  let calls = 0
  const install = () => { calls++ }
  for (const spec of ['latest', '^1.2.3', 'file:local', 'https://example.test/pkg.tgz']) {
    await assert.rejects(runSetup({input:encode({...base, items:[{...plugin, spec}]}), install, args:[], log(){}}))
  }
  await assert.rejects(runSetup({input:'', install, args:['--force']}))
  assert.equal(calls, 0)
})

async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'hopper setup '))
  t.after(() => rm(home, {recursive:true, force:true}))
  const profileDir = join(home, 'profiles', 'web')
  await mkdir(profileDir, {recursive:true})
  await writeFile(join(profileDir, 'package.json'), '{}')
  const added = [], lines = []
  const options = {home, args:['--no-open'], log:s => lines.push(s), install:async o => {
    assert.equal(o.openBrowser, false)
    return {profile:'web', profileDir, added:true, launch:async () => true, addPlugin:spec => added.push(spec)}
  }}
  return {home, profileDir, added, lines, options, dir:join(home, 'dsh-relay')}
}

test('local setup preserves settings and never requests enrollment', async t => {
  const {home, profileDir, dir, options} = await fixture(t)
  assert.equal((await runSetup({...options, input:''})).state, 'local')
  assert(nativeForProfile(home, profileDir))
  const settings = join(dir, 'settings.json')
  const original = await readFile(settings, 'utf8')
  assert.equal((await runSetup({...options, input:url})).state, 'existing')
  assert.equal(await readFile(settings, 'utf8'), original)
  await assert.rejects(readFile(join(dir, 'setup-request.json')), {code:'ENOENT'})
})

test('only the matching profile can request enrollment, without pre-pairing', async t => {
  const {home, profileDir, dir} = await fixture(t)
  assert.equal(await provision(home, base, {newProfile:'web'}), 'created')
  const calls = []
  const service = {enroll:(...args) => calls.push(args)}
  for (const dir of [join(home, 'profiles', 'desktop'), profileDir, profileDir]) {
    await activateJoin({home, profileDir:dir, service, url})
  }
  assert.deepEqual(calls, [[url, '', {onlyIfUnconfigured:true}]])
  const saved = JSON.parse(await readFile(join(dir, 'settings.json'), 'utf8'))
  assert.equal(saved.relayEnabled, false)
  assert.equal(saved.relayToken, undefined)
})

for (const answer of ['YES', 'NO']) {
  test('previews only fixed npm plugins and respects the answer ' + answer, async t => {
    const {options, lines, added} = await fixture(t)
    const git = {...plugin, name:'dsh-other', spec:'github:demo/plugin#' + 'a'.repeat(40)}
    const input = encode({...base, items:[plugin, git]})
    const result = await runSetup({...options, input, ask:async () => {
      assert(lines.some(line => line.includes('dsh-demo@1.2.3')))
      return answer
    }})
    assert.equal(result.state, 'created')
    assert.deepEqual(added, answer === 'YES' ? ['dsh-demo@1.2.3'] : [])
    assert(lines.every(line => !line.includes(git.spec)))
  })
}
