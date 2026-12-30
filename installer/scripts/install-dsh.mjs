// Installs one reviewed Hopper release. Relay registration and pairing belong to the caller.
import fs from 'node:fs'
import path from 'node:path'
import { homedir } from 'node:os'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const { join, dirname, resolve, isAbsolute } = path
const HOPPER = 'dsh-session-hopper'
const DSH = '0.4.0-rc.1'
const PNPM = '11.28.5'
const hidden = { mode: 0o700, recursive: true }
const hash = data => createHash('sha256').update(data).digest('hex')
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false })
const file = name => name && fs.existsSync(name) && fs.statSync(name).isFile()
function check(ok, message) { if (!ok) throw new Error(message) }
function regular(target) {
  const entry = stat(target)
  check(!entry || entry.isFile(), '安装目标中存在非普通文件，请先检查本机目录。')
  return entry
}
function dir(target) {
  const entry = stat(target)
  check(!entry || entry.isDirectory(), '安装目标中存在链接或非目录，未改动该路径。')
  return entry
}
function json(target) {
  regular(target)
  return JSON.parse(fs.readFileSync(target, 'utf8'))
}

// Read the three runtime entries and the manifest from an npm-packed, digest-pinned tarball.
// Nothing from the archive is extracted or evaluated here.
function inspect(artifact, sha256) {
  check(isAbsolute(artifact) && regular(artifact), '需要安装包的绝对路径。')
  const data = fs.readFileSync(artifact)
  check(hash(data) === sha256, 'DSH 串门安装包 SHA-256 不匹配。')
  const tar = gunzipSync(data, { maxOutputLength: 32 * 1024 * 1024 })
  const entries = new Map()
  for (let pos = 0; pos + 512 <= tar.length;) {
    const header = tar.subarray(pos, pos + 512)
    if (!header[0]) break
    const field = (start, end) => header.toString('utf8', start, end).split('\0')[0]
    const name = field(0, 100)
    const size = field(124, 136).trim()
    check([0, 48].includes(header[156]) && !field(345, 500) && /^package\/[\w./-]+$/.test(name)
      && !name.split('/').some(p => !p || p === '..' || p === '.') && !entries.has(name)
      && /^[0-7]+$/.test(size), '不支持此安装包格式。')
    pos += 512
    const length = parseInt(size, 8)
    check(pos + length <= tar.length, '安装包内容不完整。')
    entries.set(name, tar.subarray(pos, pos + length))
    pos += Math.ceil(length / 512) * 512
  }
  const meta = JSON.parse(entries.get('package/package.json') ?? '{}')
  const required = ['lib/index.js', 'client/client.js', 'cordis.patch.yml']
  check(meta.name === HOPPER && /^\d+\.\d+\.\d+([+-][\w.-]+)?$/.test(meta.version)
    && meta.main === 'lib/index.js' && meta.dsh?.bundle?.patch === './cordis.patch.yml'
    && required.every(n => entries.get('package/' + n)?.length), '需要完整的 DSH 串门插件包。')
  return { data, version: meta.version, matches(folder) {
    const installed = json(join(folder, 'package.json'))
    return installed.name === HOPPER && installed.version === meta.version
      && installed.main === meta.main && installed.dsh?.bundle?.patch === meta.dsh.bundle.patch
      && required.every(n => regular(join(folder, n)) &&
        fs.readFileSync(join(folder, n)).equals(entries.get('package/' + n)))
  } }
}

function supportedNode() {
  const [major, minor, patch] = process.versions.node.split('.').map(Number)
  check(major === 24 && (minor > 22 || minor === 22 && patch >= 3)
    || major > 26 || major === 26 && (minor > 13 || minor === 13 && patch >= 1),
    'DSH Web 需要 Node.js ^24.22.3 或 >=26.13.1。')
}
async function execute(bin, args, opts) {
  try {
    await exec(bin, args, { ...opts, shell: false, timeout: 600000, windowsHide: true,
      maxBuffer: 16 * 1024 * 1024 })
  } catch (error) {
    // Package-manager output may contain private registry URLs.
    throw new Error('安装命令未完成，请检查当前运行时、网络和目录权限。退出码 ' + (error.code ?? 'unknown'))
  }
}
async function start(bin, args, opts) {
  return new Promise((ok, fail) => {
    const web = args.includes('--profile')
    // The standard web CLI provides the browser entry and startup diagnostics.
    // Keep it attached so a headless user can open the page and stop the server.
    const ipc = web && opts.env.DSH_HOPPER_WEB_PARENT === String(process.pid)
    const stdio = ipc ? ['inherit','inherit','inherit','ipc'] : web ? 'inherit' : 'ignore'
    const child = spawn(bin, args, { ...opts, detached: !web, stdio, shell: false })
    child.once('error', () => fail(new Error('启动 DSH 失败。')))
    child.once('spawn', () => {
      if (!web) child.unref()

      ok(child)
    })
  })
}

function desktopCarrier(platform, env, roots) {
  const win = platform === 'win32'
  const linux = platform === 'linux'
  const all = roots ?? (win
    ? [env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs'), env.ProgramFiles].filter(Boolean)
        .map(base => join(base, 'DeepSeek Harness', 'resources'))
    : linux ? ['/opt/DeepSeek Harness/resources', '/opt/deepseek-harness/resources']
      : ['/Applications', join(homedir(), 'Applications')].map(base =>
          join(base, 'DeepSeek Harness.app', 'Contents', 'Resources')))
  for (const root of all) {
    if (!isAbsolute(root)) continue
    const app = win ? resolve(root, '..', 'DeepSeek Harness.exe')
      : linux ? resolve(root, '..', 'deepseek-harness') : resolve(root, '..', 'MacOS', 'DeepSeek Harness')
    if (!file(app) || !file(join(root, 'app.asar'))) continue
    const launcher = join(root, 'runtime', 'cli', 'bin', win ? 'dsh.cmd' : 'dsh')
    if (!file(launcher)) continue
    // Never interpolate plugin specs in .cmd commands. Use the same host entry point as dsh.
    const cli = win ? [app, '--expose-internals',
      join(root, 'app.asar', 'dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js')] : [launcher]
    return { app, cli, cliEnv: win ? { ELECTRON_RUN_AS_NODE: '1' } : {} }
  }
}

async function compatibleCLI(command, env) {
  const [bin, script] = command
  let version
  if (script && path.basename(script) === 'bin.js') {
    const manifest = resolve(dirname(script), '..', 'package.json')
    if (file(manifest)) {
      const pkg = json(manifest)
      if (pkg.name === '@deepseek-ai/dsh') version = pkg.version
    }
  }
  if (!version) {
    // Standalone launchers need not expose an npm package next to the shim.
    try {
      const { stdout } = await exec(bin, [...command.slice(1), '--version'],
        { env, windowsHide: true, timeout: 10000, maxBuffer: 65536 })
      version = stdout.trim()
    } catch { return false }
  }
  const match = /(?:^|\s)v?(\d+)\.(\d+)\.\d+\b/.exec(version)
  return match && (Number(match[1]) > 0 || Number(match[2]) >= 4)
}

async function findTool(tool, env, platform) {
  const win = platform === 'win32'
  for (const root of env.PATH.split(path.delimiter)) {
    if (!isAbsolute(root)) continue
    const bin = join(root, tool + (win ? '.cmd' : ''))
    if (!file(bin)) continue
    if (!win) {
      try { fs.accessSync(bin, fs.constants.X_OK) } catch { continue }
    }
    // DSH resolves pnpm itself on PATH. We only need to know it is available.
    if (tool === 'pnpm') return [bin]
    const real = fs.realpathSync(bin)
    let command = [bin]
    if (/\.[cm]?js$/.test(real)) command = [process.execPath, real]
    else if (win) {
      const js = join(root, 'node_modules', tool === 'npm' ? 'npm/bin/npm-cli.js' : '@deepseek-ai/dsh/lib/bin.js')
      if (!file(js)) continue
      command = [process.execPath, js]
    }
    if (tool !== 'dsh' || await compatibleCLI(command, env)) return command
  }
}

function profilePnpm(profileDir) {
  const metadata = join(profileDir, 'node_modules', '.modules.yaml')
  if (!regular(metadata)) return PNPM
  return fs.readFileSync(metadata, 'utf8')
    .match(/^\s*["']?packageManager["']?:\s*["']?pnpm@(\d+\.\d+\.\d+)["']?,?\s*$/m)?.[1] ?? PNPM
}

async function webCarrier(vendor, platform, env, run, locate, profileDir) {
  supportedNode()
  let runtime = join(vendor, 'dsh-web-' + DSH)
  const cli = !dir(runtime) && await locate('dsh', env, platform)
  if (cli && await locate('pnpm', env, platform)) return { cli, cliEnv: {} }
  // A CLI installed globally does not include pnpm. Keep that CLI and only
  // fill the missing tool, matching the profile's existing pnpm store.
  const packageManager = cli ? profilePnpm(profileDir) : PNPM
  if (cli) runtime = join(vendor, 'pnpm-' + packageManager)
  const modules = join(runtime, 'node_modules')
  const dsh = join(modules, '@deepseek-ai/dsh/lib/bin.js')
  const pnpm = join(modules, '.bin', platform === 'win32' ? 'pnpm.cmd' : 'pnpm')
  if (!dir(runtime)) {
    const npm = await locate('npm', env, platform)
    check(npm, '请使用带 npm 的 Node.js 运行安装程序。')
    fs.mkdirSync(runtime, { mode: 0o700 })
    try {
      fs.writeFileSync(join(runtime, 'package.json'), '{"private":true}', { flag: 'wx', mode: 0o600 })
      await run(npm[0], [...npm.slice(1), 'install', '--prefix', runtime, '--global=false', '--workspaces=false',
        '--no-audit', '--no-fund',
        '--save-exact', ...(cli ? [] : ['@deepseek-ai/dsh@' + DSH]), 'pnpm@' + packageManager],
      { cwd: runtime, env })
      check((cli || file(dsh)) && file(pnpm), '安装后未找到 DSH CLI 或 pnpm。')
    } catch (error) {
      fs.renameSync(runtime, runtime + '.incomplete-' + Date.now())
      throw error
    }
  }
  check((cli || file(dsh) && json(join(modules, '@deepseek-ai/dsh/package.json')).version === DSH)
    && file(pnpm) && json(join(modules, 'pnpm/package.json')).version === packageManager,
  '私有 DSH 运行时不完整，已保留原目录。')
  return { cli: cli || [process.execPath, dsh], cliEnv: { PATH: join(modules, '.bin') + path.delimiter + env.PATH } }
}

function getProfile(dirPath) {
  if (!dir(dirPath) || !regular(join(dirPath, 'package.json'))) return
  const info = json(join(dirPath, 'package.json'))
  check(Array.isArray(info.dsh?.profile?.bundles), '现有 DSH 配置不完整，未覆盖。')
  return info
}

// An interrupted DSH 0.4 initialization can leave the template user overlay
// behind with no manifest. Only an empty, comment-only YAML list is reusable.
function emptyWebProfile(folder) {
  if (!dir(folder)) return true
  const names = fs.readdirSync(folder)
  if (!names.length) return true
  if (names.length !== 1 || names[0] !== 'cordis.patch.yml') return false
  const overlay = join(folder, names[0])
  return regular(overlay) && fs.readFileSync(overlay, 'utf8').replace(/^\s*#.*$/gm, '').trim() === '[]'
}
function hasDependency(info, name) {
  return ['dependencies', 'devDependencies', 'optionalDependencies'].some(k => Object.hasOwn(info[k] ?? {}, name))
    || info.dsh.profile.bundles.includes(name)
}
function installed(profileDir, info, release) {
  const modules = join(profileDir, 'node_modules')
  dir(modules)
  check(!stat(join(modules, 'dsh-relay')) && (!info || !hasDependency(info, 'dsh-relay')),
    '已安装 DSH Relay，请使用原插件的迁移流程。')
  const folder = join(modules, HOPPER)
  if (!stat(folder) && (!info || !hasDependency(info, HOPPER))) return false
  check(info?.dsh.profile.bundles.filter(name => name === HOPPER).length === 1
    && info.dependencies?.[HOPPER] && fs.existsSync(folder) && release.matches(folder),
    '发现其他版本或未完整挂载的 DSH 串门，未覆盖。')
  return true
}
function verifyAddition(profileDir, before, release, archive) {
  const after = getProfile(profileDir)
  check(after && installed(profileDir, after, release), '安装后未找到已启用的 DSH 串门。')
  const ref = after.dependencies[HOPPER]
  check(ref.startsWith('file:') && fs.realpathSync(resolve(profileDir, ref.slice(5))) === fs.realpathSync(archive),
    '安装包未指向持久目录。')
  if (!before) return
  const rest = after.dsh.profile.bundles.filter(x => x !== HOPPER)
  check(JSON.stringify(before.dsh.profile.bundles) === JSON.stringify(rest)
    && Object.entries(before.dependencies ?? {}).every(([name, spec]) => after.dependencies[name] === spec),
    '原插件依赖或加载顺序发生变化。')
}

async function desktopRunning(platform, env) {
  if (platform === 'win32') {
    const ps = join(env.SystemRoot, 'System32', 'tasklist.exe')
    const { stdout } = await exec(ps, ['/FI', 'IMAGENAME eq DeepSeek Harness.exe', '/FO', 'CSV', '/NH'],
      { windowsHide: true, timeout: 10000 })
    return /"DeepSeek Harness\.exe"/i.test(stdout)
  }
  const { stdout } = await exec('/bin/ps', ['-A', '-o', 'comm='], { timeout: 10000 })
  return stdout.split('\n').some(line => /(^|\/)(DeepSeek Harness|deepseek-harness)$/.test(line.trim()))
}

// Snapshot only package-manager owned paths. Never copy user settings, keys, or sessions.
async function withSnapshot(profileDir, vendor, fn) {
  const snapshot = fs.mkdtempSync(join(vendor, '.before-'))
  const items = ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'node_modules']
  // Roll back the overlay only when we owned a completely empty profile.
  if (!stat(join(profileDir, 'package.json')) && !stat(join(profileDir, 'cordis.patch.yml'))) {
    items.push('cordis.patch.yml')
  }
  for (const entry of items) {
    const from = join(profileDir, entry)
    if (!(entry === 'node_modules' ? dir(from) : regular(from))) continue
    fs.cpSync(from, join(snapshot, entry), { recursive: true, verbatimSymlinks: true,
      preserveTimestamps: true, mode: fs.constants.COPYFILE_FICLONE })
  }
  try {
    await fn()
  } catch (error) {
    // Keep only the failed package-manager output aside. New files outside this list stay intact.
    for (const entry of items) {
      const live = join(profileDir, entry), old = join(snapshot, entry)
      if (stat(live)) fs.renameSync(live, join(snapshot, 'failed-' + entry))
      if (stat(old)) fs.renameSync(old, live)
    }
    throw error
  }
  fs.rmSync(snapshot, { recursive: true, force: true })
}

// Guard only Web processes started by this helper. Never probe a port or
// terminate another DSH. Signal 0 checks PID existence without sending a signal.
function runningWeb(lock) {
  if (!regular(lock)) return false
  const { pid } = json(lock)
  check(Number.isSafeInteger(pid) && pid > 0, 'Web 启动记录异常，请核对当前实例。')
  if (pid === process.pid) return true
  try { process.kill(pid, 0); return true }
  catch (error) {
    if (error.code !== 'ESRCH') throw error
    return false
  }
}

export async function launchWeb(vendor, launch, managed = false) {
  const lock = join(vendor, 'web-running.json')
  if (regular(lock)) {
    if (runningWeb(lock)) return false
    fs.unlinkSync(lock)
  }
  const owner = JSON.stringify({ pid: process.pid })
  try { fs.writeFileSync(lock, owner, { flag: 'wx', mode: 0o600 }) }
  catch (error) {
    if (error.code === 'EEXIST') return false
    throw error
  }
  const release = () => {
    if (regular(lock) && fs.readFileSync(lock, 'utf8') === owner) fs.unlinkSync(lock)
  }
  // Keep the same instance lock across a requested, clean DSH shutdown.
  // Leave an ordinary exit, crash, kill or launch failure stopped.
  const supervise = async () => {
    const child = await launch()
    let armed = false
    if (managed) child?.on?.('message', msg => {
      if (msg === 'hopper:web:restart:1') armed = true
    })
    child?.once?.('exit', (code,signal) => {
      if (armed && code === 75 && !signal && regular(lock) && fs.readFileSync(lock,'utf8') === owner) {
        void supervise().catch(() => {
          release()
          process.exitCode = 1
          console.error('DSH Web 重启失败，请按原方式启动该实例。')
        })
        return
      }
      if (code && child.spawnfile) process.exitCode = code
      release()
    })
  }
  try { await supervise(); return true }
  catch (error) { release(); throw error }

}

/** The caller owns enrollment and confirmation of each validated, missing plugin spec. */
export async function installDSH({ artifact, sha256, home, platform = process.platform,
  run = execute, launchProcess = start, isDesktopRunning = desktopRunning,
  resources, environment = process.env, locate = findTool, openBrowser = true }) {
  check(isAbsolute(home) && typeof sha256 === 'string', '需要绝对 DSH_HOME 与安装包摘要。')
  check(['darwin', 'linux', 'win32'].includes(platform), '不支持此操作系统。')
  const pin = sha256.toLowerCase()
  const release = inspect(artifact, pin)
  const profiles = join(home, 'profiles')
  const desktopDir = join(profiles, 'desktop')
  const webDir = join(profiles, 'web')
  // Preserve the user's explicit toolchain order. The Node installation may
  // contain an older global dsh, so only consult it as a last resort.
  const paths = (environment.PATH ?? environment.Path ?? '').split(path.delimiter).filter(isAbsolute)
  const env = { ...environment, DSH_HOME: home,
    PATH: [...new Set([...paths, dirname(process.execPath)])].join(path.delimiter) }
  if (platform === 'win32') delete env.Path
  delete env.ELECTRON_RUN_AS_NODE
  dir(home)
  dir(profiles)
  const desktop = getProfile(desktopDir)
  const desktopReady = desktop?.dsh.profile.bundles.includes('@deepseek-ai/dsh-desktop-host')
  const carrier = desktopReady && desktopCarrier(platform, env, resources)
  const profile = carrier ? 'desktop' : 'web'
  const profileDir = carrier ? desktopDir : webDir
  const original = carrier ? desktop : getProfile(webDir)
  check(original || !desktopReady, '找不到已初始化桌面版的内置 CLI，请检查安装位置。')
  const freshWeb = profile === 'web' && !original
  check(!freshWeb || emptyWebProfile(profileDir), '现有 Web 配置缺少清单，未覆盖。')
  check(!original || profile === 'desktop' || original.dsh.profile.bundles.includes('@deepseek-ai/dsh-web-app'),
    '现有 web 配置不是 DSH Web 实例。')
  const reuse = installed(profileDir, original, release)
  const ensureIdle = async () => {
    if (carrier) check(!await isDesktopRunning(platform, env), '请完全退出 DSH 桌面版后再安装插件。')
  }
  if (!reuse) await ensureIdle()
  const vendorRoot = join(home, 'vendor')
  const vendor = join(vendorRoot, 'hopper-setup')
  dir(vendorRoot)
  dir(vendor)
  fs.mkdirSync(vendor, hidden)
  const archive = join(vendor, HOPPER + '-' + release.version + '-' + pin + '.tgz')
  if (regular(archive)) check(hash(fs.readFileSync(archive)) === pin, '原安装包内容与摘要不一致。')
  else fs.writeFileSync(archive, release.data, { flag: 'wx', mode: 0o600 })

  const { cli, cliEnv } = carrier || await webCarrier(vendor, platform, env, run, locate, profileDir)
  const [bin, ...prefix] = cli
  const cliOptions = { ...env, ...cliEnv }
  const add = (spec, offline) => run(bin, [...prefix, 'plugin', '--profile', profile, 'add',
    '--ignore-scripts', ...(offline ? ['--offline'] : []), spec], { cwd: vendor,
      env: { ...cliOptions, CI: 'true', npm_config_ignore_scripts: 'true',
        ...(offline ? { npm_config_offline: 'true' } : {}) } })
  if (!reuse) {
    const lock = join(vendor, '.install-' + profile)
    fs.mkdirSync(lock, { mode: 0o700 })
    try {
      await ensureIdle()
      check(JSON.stringify(getProfile(profileDir)) === JSON.stringify(original)
        && (!freshWeb || emptyWebProfile(profileDir)), '安装前配置已变化，请重试。')
      await withSnapshot(profileDir, vendor, async () => {
        await add('./' + path.basename(archive), true)
        verifyAddition(profileDir, original, release, archive)
      })
    } finally {
      fs.rmdirSync(lock)
    }
  }
  // Remember dynamic ports only for the directory we created. A pre-existing
  // or subsequently replaced Web profile retains its own configured port.
  let managedWeb = false
  if (profile === 'web') {
    const marker = join(vendor, 'web-profile.json')
    const { dev, ino } = fs.statSync(profileDir, { bigint: true })
    const identity = JSON.stringify({ dev: String(dev), ino: String(ino) })
    if (freshWeb) {
      regular(marker)
      fs.writeFileSync(marker, identity, { mode: 0o600 })
    }
    managedWeb = regular(marker) && fs.readFileSync(marker, 'utf8') === identity
  }
  let desktopLaunched = false
  return { profile, profileDir, freshWeb, added: !reuse,
    async addPlugin(spec) {
      const target = typeof spec === 'string' && spec.length <= 2048 &&
        /^((?:@[a-z0-9][a-z0-9_.-]*\/)?dsh-[a-z0-9][a-z0-9_.-]*)@(?!file:|link:|workspace:)[^\s\0]+$/.exec(spec)
      check(target && ![HOPPER, 'dsh-relay'].includes(target[1]), '无效的插件来源。')
      const name = target[1]
      await ensureIdle()
      const current = getProfile(profileDir)
      check(current && !hasDependency(current, name) && !stat(join(profileDir, 'node_modules', name)),
        '当前配置已包含同名插件，未覆盖。')
      await withSnapshot(profileDir, vendor, async () => {
        await add(spec, false)
        const after = getProfile(profileDir)
        check(after?.dsh.profile.bundles.filter(x => x === name).length === 1 &&
          after.dependencies?.[name], '插件未完整启用。')
      })
    },
    async launch() {
      if (carrier) {
        if (desktopLaunched || await isDesktopRunning(platform, env)) return false
        await launchProcess(carrier.app, [], { env })
        desktopLaunched = true
      } else {
        const args = [...prefix, '--profile', 'web', '--host', '127.0.0.1']
        if (managedWeb) args.push('--port', '0')
        if (!openBrowser) args.push('--no-open')
        const webEnv = { ...cliOptions }
        delete webEnv.DSH_HOPPER_WEB_PARENT
        if (managedWeb) webEnv.DSH_HOPPER_WEB_PARENT = String(process.pid)
        if (!await launchWeb(vendor, () => launchProcess(bin, args, { env: webEnv }), managedWeb)) return false
      }
      return true
    }
  }
}
