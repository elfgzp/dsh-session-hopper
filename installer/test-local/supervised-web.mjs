// Requires an isolated Linux test home and an absolute DSH CLI JS entry.
import fs from 'node:fs'
import {join,isAbsolute,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {launchWeb} from '../scripts/install-dsh.mjs'
const cli=process.env.DSH_TEST_WEB_BIN
assert(cli && isAbsolute(cli) && fs.statSync(cli).isFile())
const plugin=fileURLToPath(new URL('../../packages/plugin/',import.meta.url))
const dir=fs.mkdtempSync(join(tmpdir(),'restart-web-'))
const home=join(dir,'.dsh'),profile=join(home,'profiles','web'),modules=join(profile,'node_modules')
const helper='dsh-managed-web-fixture',bundle='dsh-session-hopper'
const files=join(modules,helper)
const write=(p,s)=>fs.writeFileSync(p,typeof s==='string'?s:JSON.stringify(s))
fs.mkdirSync(files,{recursive:true})
fs.symlinkSync(plugin,join(modules,bundle),'dir')
write(join(profile,'cordis.yml'),'[]\n')
write(join(profile,'package.json'),{name:'dsh-profile-web',private:true,
  dependencies:{[bundle]:'file:'+plugin,[helper]:'file:'+files},
  dsh:{profile:{bundles:['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app',bundle,helper]}}})
write(join(files,'package.json'),{name:helper,version:'0.0.1',private:true,type:'module',
  main:'./index.mjs',exports:{'.':'./index.mjs','./package.json':'./package.json'},
  dsh:{bundle:{patch:'./cordis.patch.yml'}}})
write(join(files,'cordis.patch.yml'),'- insert:\n    - id: '+helper+'\n      name: '+helper+'\n')
// Simulate only the *running* old version. The on-disk plugin version is
// discovered by the actual plugin manager. Never request an installation.
write(join(files,'index.mjs'),`
import {managedRestart} from ${JSON.stringify(join(plugin,'src/managed-restart.mjs'))}
import {createUpdateRunner} from ${JSON.stringify(join(plugin,'src/update-runner.mjs'))}
export const name='dsh-managed-web-fixture'
export function apply(ctx) {
  setTimeout(async()=>{
    const restart=managedRestart(ctx,process.env.DSH_HOME)
    if (!restart.ready()) return console.log('FIXTURE:no-parent')
    if (process.env.TEST_GENERATION==='2') {
      console.log('FIXTURE:relaunched')
      ctx.get('appExit')(0)
      return
    }
    const runner=createUpdateRunner(ctx,{restart,currentVersion:'0.9.1-setup.3'})
    const stage=await runner.settings([],undefined,undefined,{immediate:true})
    console.log('FIXTURE:'+stage.state+'-'+stage.latestVersion)
    if(stage.restartOnly!==true)return
    const result=await runner.settings([],stage.latestVersion,()=>true,{immediate:true,restartOnly:true})
    console.log('FIXTURE:'+result.state)
  },1000)
}`)
const children=[]
const marks=[]
try {
  await launchWeb(dir,async()=>{
    const child=spawn(process.execPath,[cli,'--profile','web','--no-open','--host','127.0.0.1','--port','0'],{
      cwd:dir,env:{DSH_HOME:home,HOME:dir,PATH:dirname(process.execPath)+':/usr/bin:/bin',
        DSH_HOPPER_WEB_PARENT:String(process.pid),TEST_GENERATION:String(children.length+1),
        CI:'true',npm_config_offline:'true',TMPDIR:dir},
      stdio:['ignore','pipe','pipe','ipc']})
    children.push(child)
    child.stdout.on('data',chunk=>marks.push(...(String(chunk).match(/FIXTURE:[a-z0-9.-]+/gi)||[])))
    child.stderr.resume()
    return child
  },true)
  for(let i=0;i<300 && fs.existsSync(join(dir,'web-running.json'));i++)await delay(100)
  console.log('Web checks',marks,'exit codes',children.map(c=>c.exitCode))
  assert.deepEqual(children.map(c=>c.exitCode),[75,0])
  assert(marks.includes('FIXTURE:relaunched'))
  assert(!fs.existsSync(join(dir,'web-running.json')))
} finally {
  for(const child of children) if(child.exitCode===null && !child.signalCode)child.kill('SIGTERM')
  if(children.every(c=>c.exitCode!==null))fs.rmSync(dir,{recursive:true,force:true})
}
