import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter,once} from 'node:events'
import {mkdtempSync,existsSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {setImmediate as tick} from 'node:timers/promises'
import {managedRestart} from '../../packages/plugin/src/managed-restart.mjs'
import {launchWeb} from '../scripts/install-dsh.mjs'

const root=join(tmpdir(),'example')
const ctx=(profile='web',exit=()=>{throw Error('unexpected shutdown')})=>({
  get:key=>({profileContext:{name:profile,dir:join(root,'profiles',profile),home:root},appExit:exit})[key]
})
function temp(t) {
  const dir=mkdtempSync(join(tmpdir(),'web-watch-'))
  t.after(()=>rmSync(dir,{force:true,recursive:true}))
  return dir
}

test('no shutdown without an attached installer, matching web profile and live parent',async()=>{
  const child={connected:true,ppid:102,env:{DSH_HOPPER_WEB_PARENT:'102'},send(){throw Error('not connected')}}
  for(const mutate of [{ppid:103},{env:{}},{connected:false},{send:null}]){
    assert.equal(managedRestart(ctx(),root,{...child,...mutate}).ready(),false)
  }
  assert.equal(managedRestart(ctx('desktop'),root,child).ready(),false)
  assert.equal(managedRestart(ctx(),root+'2',child).ready(),false)
  assert.equal(managedRestart({get:()=>null},root,child).ready(),false)
  const restart=managedRestart(ctx(),root,child)
  assert.equal(restart.ready(),true)
  assert.equal(await restart(),false)
})

test('ordinary exits, crashes, forged objects, and signals do not relaunch Web',async t=>{
  const dir=temp(t)
  for(const [message,code,signal] of [[null,0],[null,75],['hopper:web:restart:1',1],
      ['hopper:web:restart:1',null,'SIGTERM'],[{op:'restart'},75]]){
    let launches=0
    const child=new EventEmitter()
    await launchWeb(dir,async()=>{launches++;return child},true)
    if(message)child.emit('message',message)
    child.emit('exit',code,signal)
    await tick()
    assert.equal(launches,1)
    assert.equal(existsSync(join(dir,'web-running.json')),false)
  }
})

test('only a managed child restarts and retains its instance lock, using an actual child IPC channel',async t=>{
  const dir=temp(t),children=[]
  const signal=new EventEmitter()
  const fixture=new URL('../../packages/plugin/src/managed-restart.mjs',import.meta.url).href
  const run=async()=>{
    const code=children.length ? 'setTimeout(()=>process.exit(0),250)' :
      'import {managedRestart} from '+JSON.stringify(fixture)+'; const c=('+ctx.toString()+');'+
      'const root=process.env.DSH_HOME,join=(await import("node:path")).join;'+
      'const r=managedRestart(c("web",code=>{process.exitCode=code}),root); if(!await r())process.exitCode=2;'
    const child=spawn(process.execPath,['--input-type=module','-e',code],{
      env:{DSH_HOME:dir,DSH_HOPPER_WEB_PARENT:String(process.pid)},stdio:['ignore','ignore','inherit','ipc']})
    children.push(child)
    if(children.length===2)signal.emit('again',child)
    return child
  }
  const next=once(signal,'again',{signal:AbortSignal.timeout(4000)})
  await launchWeb(dir,run,true)
  const [second]=await next
  assert.equal(await launchWeb(dir,run,true),false)
  assert.equal(children.length,2)
  assert.equal(children[0].exitCode,75)
  await once(second,'exit')
  assert.equal(existsSync(join(dir,'web-running.json')),false)
})
