const fields = new Set(['name', 'version', 'spec', 'bundle', 'os', 'cpu'])
const excluded = /^dsh-(?:relay|session-hopper|settings-sync|cloud-disk|bootstrap|runtime|host|core|web-app)(?:-|$)/
const version = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*)?(?:\+[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*)?$/
const check = ok => { if (!ok) throw Error('INVALID') }

function compatible(values, local) {
  if (values === undefined) return true
  check(Array.isArray(values) && values.length > 0 && values.length <= 32)
  for (const value of values) check(typeof value === 'string' && /^!?[a-z0-9_-]{1,32}$/.test(value))
  return !values.includes('!' + local) &&
    (values.includes(local) || values.includes('any') || values.every(v => v.startsWith('!')))
}

// Treat the optional plugin list as untrusted data. Never forward a URL, Git
// reference, local file, tag, range or extra installation option to the CLI.
export function validateItems(items) {
  check(Array.isArray(items) && items.length <= 512)
  const names = new Set()
  const result = []
  for (const item of items) {
    check(item && typeof item === 'object' && !Array.isArray(item) && Object.keys(item).every(k => fields.has(k)))
    const {name, version:v, spec, bundle, os, cpu} = item
    check(typeof name === 'string' && name.length <= 214 && /^(?:@[a-z0-9][a-z0-9_.-]*\/)?dsh-[a-z0-9][a-z0-9_.-]*$/.test(name))
    check(!names.has(name))
    names.add(name)
    check(typeof spec === 'string' && spec.length <= 512)
    if (/^(?:github:|git\+(?:https|ssh):\/\/|git:\/\/)/.test(spec)) continue
    const base = name.split('/').at(-1)
    check(!name.startsWith('@deepseek-ai/') && !excluded.test(base) && bundle === true)
    check(typeof v === 'string' && v.length <= 128 && version.test(v) && spec === v)
    const osMatches = compatible(os, process.platform)
    const cpuMatches = compatible(cpu, process.arch)
    if (!osMatches || !cpuMatches || (base === 'dsh-macos-computer-use' && process.platform !== 'darwin')) continue
    result.push({name, version:v, spec:v, bundle:true})
  }
  return result
}
