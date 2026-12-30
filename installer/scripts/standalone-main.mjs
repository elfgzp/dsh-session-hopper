import {homedir} from 'node:os'
import {join} from 'node:path'
import {createInterface} from 'node:readline/promises'
import {bootstrap} from './bootstrap.mjs'
import {installDSH} from './install-dsh.mjs'
import {buildPlan, parsePlan} from '../lib/bootstrap.mjs'

// Match the entire legacy envelope and extract only its encoded argument.
// Neither the repository address nor the command is used to install anything.
const unix = /^\(d=\$\(mktemp -d\) && git clone -q --depth 1 --branch setup-\d+\.\d+\.\d+ git@[\w.-]+:[\w-]+\/[\w.-]+\.git "\$d" && node "\$d\/scripts\/bootstrap\.mjs" ([\w-]+)\)$/
const windows = /^\$p=Join-Path \(\[IO\.Path\]::GetTempPath\(\)\) \(\[guid\]::NewGuid\(\)\); git clone -q --depth 1 --branch setup-\d+\.\d+\.\d+ git@[\w.-]+:[\w-]+\/[\w.-]+\.git "\$p"; if \(\$LASTEXITCODE -eq 0\) \{ node \(Join-Path \$p 'scripts\/bootstrap\.mjs'\) ([\w-]+) \}$/

export function portableInput(raw) {
  const value = raw.trim()
  if (value.length > 25000 || /[\r\n]/.test(value)) throw Error('INVALID')
  if (/^https:\/\//i.test(value)) return buildPlan({platform:process.platform, url:value})
  const envelope = process.platform === 'win32' ? windows : unix
  const match = value.match(/^(?:DSH-SETUP-1\.)?([\w-]+)$/) || value.match(envelope)
  return parsePlan(match?.[1])
}

async function prompt(question) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return ''
  const rl = createInterface({input:process.stdin, output:process.stdout})
  try { return await rl.question(question + ' ') }
  finally { rl.close() }
}

export async function runSetup({
  input = process.env.HOPPER_SETUP_DATA, args = process.argv.slice(2),
  home = process.env.DSH_HOME || join(homedir(), '.dsh'),
  log = console.log, install = installDSH, ask = prompt
} = {}) {
  delete process.env.HOPPER_SETUP_DATA
  if (args.length > 1 || args.length === 1 && args[0] !== '--no-open') {
    throw Error('仅支持可选参数 --no-open。')
  }
  if (input == null && (!process.stdin.isTTY || !process.stdout.isTTY)) {
    throw Error('请在交互式终端中运行，或设置 HOPPER_SETUP_DATA。')
  }
  log('DSH 串门 · ' + process.platform + ' / ' + process.arch + ' · Node.js ' + process.versions.node)
  const raw = (input ?? await ask('输入 HTTPS 中继地址，或粘贴旧机生成的配置或完整命令。直接回车仅本地安装。')).trim()
  let data
  if (raw) {
    let plan
    try { plan = portableInput(raw) }
    catch { throw Error('无法读取配置。请核对 HTTPS 中继地址或目标系统。') }
    data = Buffer.from(JSON.stringify(plan)).toString('base64url')
  }
  const result = await bootstrap(data, {
    home, log, ask, localOnly:!data,
    install:options => install({...options, openBrowser:!args.includes('--no-open')})
  })
  if (result.summary.failed) process.exitCode = 2
  return result
}
