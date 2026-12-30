import {X509Certificate} from 'node:crypto'
import {mkdir, writeFile, unlink, lstat} from 'node:fs/promises'
import {join, isAbsolute} from 'node:path'
import {validateItems} from './bootstrap-sync.mjs'

const check = ok => { if (!ok) throw Error('INVALID') }
const certificate = /-----BEGIN CERTIFICATE-----[a-zA-Z0-9+/=\s]+-----END CERTIFICATE-----/g

// Copy only the public connection details. Device identity, access rules and
// the destination profile always belong to the machine running this installer.
export function buildPlan({platform, url, ca = '', items = []}) {
  check(['win32', 'darwin', 'linux'].includes(platform))
  check(typeof url === 'string' && url.length < 512 &&
    /^(?:https|wss):\/\/(?:[a-z0-9.-]+|\[[0-9a-f:]+\])(?::\d{1,5})?\/?$/i.test(url))
  const relay = new URL(url.replace(/^wss:/i, 'https:'))
  check(relay.protocol === 'https:' && relay.pathname === '/' && relay.port !== '0')
  check(typeof ca === 'string' && ca.length <= 16384 && ca.replace(certificate, '').trim() === '')
  const bundle = (ca.match(certificate) || []).map(pem => new X509Certificate(pem).toString()).join('\n')
  return {platform, url:relay.origin, ca:bundle, items:validateItems(items)}
}

export function parsePlan(data, platform = process.platform) {
  check(typeof data === 'string' && /^[\w-]{1,24000}$/.test(data))
  const bytes = Buffer.from(data, 'base64url')
  check(bytes.toString('base64url') === data)
  const parsed = JSON.parse(bytes.toString('utf8'))
  check(parsed.platform === platform)
  return buildPlan(parsed)
}

export function provision(home, input, {newProfile} = {}) {
  return provisionSettings(home, buildPlan(input), newProfile)
}

export function provisionLocal(home, newProfile) {
  return provisionSettings(home, null, newProfile)
}

async function provisionSettings(home, plan, newProfile) {
  check(isAbsolute(home))
  const dir = join(home, 'dsh-relay')
  await mkdir(dir, {recursive:true, mode:0o700})
  check((await lstat(dir)).isDirectory())
  const path = join(dir, 'settings.json')
  try { await lstat(path); return 'existing' }
  catch (error) { if (error.code !== 'ENOENT') throw error }

  const settings = {relayEnabled:false, relayRedactNetwork:true, lanEnabled:false, lanAuthEnabled:true}
  if (['web', 'desktop'].includes(newProfile)) settings.setupProfile = newProfile
  if (plan) settings.relayUrl = plan.url
  const created = []
  async function create(name, data) {
    await writeFile(name, data, {mode:0o600, flag:'wx'})
    created.push(name)
  }
  try {
    if (plan?.ca) {
      settings.relayCaFile = join(dir, 'setup-ca.pem')
      await create(settings.relayCaFile, plan.ca)
    }
    await create(path, JSON.stringify(settings))
    if (!plan) return 'local'
    // A request can only start enrollment. Pairing still requires a device code.
    await create(join(dir, 'setup-request.json'), JSON.stringify({
      url:plan.url, expires:Date.now() + 30 * 60 * 1000
    }))
    return 'created'
  } catch (error) {
    for (const file of created.reverse()) await unlink(file).catch(() => {})
    throw error
  }
}
