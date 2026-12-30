// Synthetic archives, package manager and launch functions. No real CLI, process or network.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { installDSH } from '../scripts/install-dsh.mjs'

const name = 'dsh-session-hopper'
const version = '0.9.2'
const manifest = { name, version, main: 'lib/index.js', dsh: { bundle: { patch: './cordis.patch.yml' } } }
const plugin = { 'package.json': JSON.stringify(manifest), 'client/client.js': 'client', 'lib/index.js': 'host',
  'cordis.patch.yml': '- insert: []\n' }
const checksum = data => createHash('sha256').update(data).digest('hex')
function tgz(entries) {
  const chunks = []
  for (const [file, value] of Object.entries(entries)) {
    const data = Buffer.from(value)
    const header = Buffer.alloc(512)
    header.write('package/' + file)
    header.write('0000644', 100)
    header.write(data.length.toString(8).padStart(11, '0'), 124)
    header.fill(32, 148, 156)
    header[156] = 48
    header.write('ustar', 257)
    header.write(header.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0') + '\0 ', 148)
    chunks.push(header, data, Buffer.alloc((512 - data.length % 512) % 512))
  }
  return gzipSync(Buffer.concat([...chunks, Buffer.alloc(1024)]))
}
function put(folder, name, data = '') {
  const path = join(folder, name)
  fs.mkdirSync(join(path, '..'), { recursive: true })
  fs.writeFileSync(path, typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data))
  return path
}
function fixture(t, { platform = 'linux', existingCLI = true } = {}) {
  const tmp = fs.mkdtempSync(join(os.tmpdir(), 'DSH 新设备 '))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const home = join(tmp, 'home')
  const artifact = put(tmp, 'prepared.tgz', tgz(plugin))
  const calls = [], launches = []
  const resource = join(tmp, 'app', 'resources')
  const profileDir = p => join(home, 'profiles', p)
  function seed(profile) {
    const base = profile === 'desktop' ? '@deepseek-ai/dsh-desktop-host' : '@deepseek-ai/dsh-web-app'
    const dir = profileDir(profile)
    put(dir, 'package.json', { dsh: { profile: { bundles: [base, 'dsh-example'] } },
      dependencies: { 'dsh-example': '1.0.0' } })
    put(dir, 'node_modules/dsh-example/package.json', { name: 'dsh-example', version: '1.0.0' })
    put(dir, 'cordis.patch.yml', '# preserve\n')
    put(dir, 'pnpm-lock.yaml', '# keep\n')
    return dir
  }
  function desktop() {
    const win = platform === 'win32'
    put(resource, 'runtime/cli/bin/' + (win ? 'dsh.cmd' : 'dsh'))
    put(resource, 'app.asar')
    put(resource, win ? '../DeepSeek Harness.exe' : '../MacOS/DeepSeek Harness')
    return seed('desktop')
  }
  const options = {
    home, artifact, sha256: checksum(fs.readFileSync(artifact)), platform, resources: [resource],
    environment: { PATH: tmp }, isDesktopRunning: async () => false,
    locate(tool) { return tool === 'dsh' && !existingCLI ? undefined : [join(tmp, tool)] },
    async run(bin, args, opts) {
      calls.push({ bin, args, opts })
      if (args.includes('install')) {
        const runtime = args[args.indexOf('--prefix') + 1]
        put(runtime, 'node_modules/@deepseek-ai/dsh/lib/bin.js')
        put(runtime, 'node_modules/@deepseek-ai/dsh/package.json', { version: '0.4.0-rc.1' })
        put(runtime, 'node_modules/pnpm/package.json', { version: '11.28.5' })
        put(runtime, 'node_modules/.bin/' + (platform === 'win32' ? 'pnpm.cmd' : 'pnpm'))
        return
      }
      const p = args[args.indexOf('--profile') + 1]
      if (!fs.existsSync(join(profileDir(p), 'package.json'))) seed(p)
      const dir = profileDir(p)
      const info = JSON.parse(fs.readFileSync(join(dir, 'package.json')))
      if (args.includes('--offline')) {
        const archive = resolve(opts.cwd, args.at(-1))
        assert.equal(checksum(fs.readFileSync(archive)), options.sha256)
        info.dsh.profile.bundles.push(name)
        info.dependencies[name] = 'file:' + archive
        for (const [file, content] of Object.entries(plugin)) put(dir, 'node_modules/' + name + '/' + file, content)
      } else {
        const dep = args.at(-1).split('@').slice(0, -1).join('@')
        info.dsh.profile.bundles.push(dep)
        info.dependencies[dep] = args.at(-1).slice(dep.length + 1)
      }
      put(dir, 'package.json', info)
    },
    async launchProcess(bin, args, opts) { launches.push({ bin, args, opts }) }
  }
  return { tmp, options, calls, launches, desktop, seed, profileDir }
}

test('new Web profile installs user-private DSH and pnpm only once and launches loopback on request', async t => {
  const { options, calls, launches, profileDir } = fixture(t, { existingCLI: false })
  const host = await installDSH(options)
  assert.equal(host.profile, 'web')
  assert.equal(host.profileDir, profileDir('web'))
  assert.equal(calls.length, 2)
  assert.ok(calls[0].args.includes('@deepseek-ai/dsh@0.4.0-rc.1'))
  assert.ok(calls[0].args.includes('pnpm@11.28.5'))
  assert.ok(calls[0].opts.cwd.startsWith(join(options.home, 'vendor')))
  assert.equal(calls[1].bin, process.execPath)
  assert.ok(calls[1].args.includes('--offline'))
  assert.ok(calls[1].args.includes('--ignore-scripts'))
  assert.equal(launches.length, 0)
  await host.launch()
  await host.launch()
  assert.equal(launches.length, 1)
  assert.deepEqual(launches[0].args.slice(-6), ['--profile', 'web', '--host', '127.0.0.1', '--port', '0'])
  assert.equal(launches[0].opts.env.DSH_HOME, options.home)
  await installDSH(options)
  assert.equal(calls.length, 2)
})

for (const platform of ['darwin', 'win32']) test(platform + ' initialized Desktop wins over Web and CLI', async t => {
  const { options, desktop, seed, calls, launches, tmp } = fixture(t, { platform })
  const other = seed('web')
  const before = fs.readFileSync(join(other, 'package.json'))
  const dir = desktop()
  const host = await installDSH(options)
  assert.equal(host.profile, 'desktop')
  assert.equal(host.profileDir, dir)
  assert.equal(calls.length, 1)
  assert.ok(!calls[0].bin.endsWith('.cmd'))
  assert.ok(calls[0].args.includes('desktop'))
  assert.notEqual(calls[0].bin, join(tmp, 'dsh'))
  assert.deepEqual(fs.readFileSync(join(other, 'package.json')), before)
  assert.equal(fs.readFileSync(join(dir, 'cordis.patch.yml'), 'utf8'), '# preserve\n')
  const target = 'dsh-sample@git+https://example.invalid/org/tool.git#' + '1'.repeat(40)
  await host.addPlugin(target)
  assert.equal(calls[1].args.at(-1), target)
  assert.ok(calls[1].args.includes('--ignore-scripts'))
  assert.ok(!calls[1].args.includes('--offline'))
  assert.equal(launches.length, 0)
  await assert.rejects(host.addPlugin('--version'))
  await assert.rejects(host.addPlugin(target), /同名/)
  await assert.rejects(host.addPlugin('dsh-relay@1.0.0'))
  await assert.rejects(host.addPlugin('dsh-sample@file:./unexpected'))
  assert.equal(calls.length, 2)
  await host.launch()
  assert.equal(launches.length, 1)
  assert.ok(!launches[0].opts.env.ELECTRON_RUN_AS_NODE)
})

test('existing web, stable archive and exact no-op second install', async t => {
  const { options, seed, calls } = fixture(t)
  const dir = seed('web')
  await installDSH(options)
  const info = JSON.parse(fs.readFileSync(join(dir, 'package.json')))
  assert.deepEqual(info.dsh.profile.bundles, ['@deepseek-ai/dsh-web-app', 'dsh-example', name])
  assert.ok(info.dependencies[name].startsWith('file:' + join(options.home, 'vendor')))
  assert.equal(info.dependencies['dsh-example'], '1.0.0')
  await installDSH(options)
  assert.equal(calls.length, 1)
})

test('invalid SHA and different package never invoke npm or create profiles', async t => {
  const { options, calls } = fixture(t, { existingCLI: false })
  await assert.rejects(installDSH({ ...options, sha256: '0'.repeat(64) }), /SHA-256/)
  const other = tgz({ ...plugin, 'package.json': JSON.stringify({ ...manifest, name: 'dsh-example' }) })
  fs.writeFileSync(options.artifact, other)
  await assert.rejects(installDSH({ ...options, sha256: checksum(other) }), /完整/)
  assert.equal(fs.existsSync(options.home), false)
  assert.equal(calls.length, 0)
})

test('existing DSH Relay and a different Hopper build both remain untouched', async t => {
  const { options, seed, calls } = fixture(t)
  const dir = seed('web')
  const relay = put(dir, 'node_modules/dsh-relay/package.json', '{}')
  await assert.rejects(installDSH(options), /DSH Relay/)
  fs.rmSync(join(relay, '..'), { recursive: true })
  await installDSH(options)
  const file = join(dir, 'node_modules', name, 'package.json')
  const bytes = fs.readFileSync(file)
  fs.writeFileSync(file, JSON.stringify({ ...manifest, version: '0.8.0' }))
  await assert.rejects(installDSH(options), /未覆盖/)
  fs.writeFileSync(file, bytes)
  const entry = put(dir, 'node_modules/' + name + '/lib/index.js', 'changed')
  await assert.rejects(installDSH(options), /未覆盖/)
  assert.equal(fs.readFileSync(entry, 'utf8'), 'changed')
  assert.equal(calls.length, 1)
})

test('busy desktop refuses writes and never stops or launches anything', async t => {
  const { options, desktop, calls, launches } = fixture(t, { platform: 'darwin' })
  desktop()
  await assert.rejects(installDSH({ ...options, isDesktopRunning: async () => true }), /退出/)
  assert.equal(calls.length + launches.length, 0)
})

test('failed CLI restores the existing Web profile and excludes user settings from the snapshot', async t => {
  const { options, seed } = fixture(t)
  const dir = seed('web')
  const files = ['package.json', 'pnpm-lock.yaml', 'node_modules/dsh-example/package.json', 'cordis.patch.yml']
  const before = files.map(key => fs.readFileSync(join(dir, key)))
  const run = async (...args) => {
    await options.run(...args)
    fs.writeFileSync(join(dir, 'pnpm-lock.yaml'), 'changed')
    fs.writeFileSync(join(dir, 'node_modules/dsh-example/package.json'), 'changed')
    throw Error('synthetic CLI failure')
  }
  await assert.rejects(installDSH({ ...options, run }), /synthetic CLI/)
  assert.deepEqual(files.map(key => fs.readFileSync(join(dir, key))), before)
  assert.ok(!fs.existsSync(join(dir, 'node_modules', name)))
})

test('missing bundle activation fails even when the package manager exited zero', async t => {
  const { options, seed } = fixture(t)
  seed('web')
  await assert.rejects(installDSH({ ...options, run: async () => {} }), /未找到已启用/)
})

test('incomplete profile and ambiguous launch configuration are preserved', async t => {
  const { options, desktop } = fixture(t, { platform: 'darwin' })
  desktop()
  await assert.rejects(installDSH({ ...options, resources: [] }), /内置 CLI/)
})
