import {lstat,readFile} from 'node:fs/promises'
import {isAbsolute,join} from 'node:path'
import {validateItems} from '../lib/bootstrap-sync.mjs'

const groups=['dependencies','optionalDependencies','devDependencies','peerDependencies']
async function localNames(profileDir){
  try{
    if(!isAbsolute(profileDir))throw Error()
    const pkg=JSON.parse(await readFile(join(profileDir,'package.json'),'utf8'))
    const names=new Set(pkg.dsh?.profile?.bundles??[])
    for(const group of groups)for(const name of Object.keys(pkg[group]??{}))names.add(name)
    return names
  }catch{throw Error('PROFILE_UNAVAILABLE')}
}

async function occupied(profileDir,names,name){
  if(names.has(name))return true
  // A local checkout or a dangling link may not be in the profile manifest.
  try{await lstat(join(profileDir,'node_modules',name));return true}
  catch(e){if(e.code==='ENOENT')return false;throw Error('PROFILE_UNAVAILABLE')}
}

export async function confirmImport({items=[],profileDir,addPlugin,ask,log=console.log}){
  const compatible=validateItems(items)
  const result={installed:0,skipped:items.length,failed:0}
  if(!items.length)return result
  const accepted=new Set(compatible.map(row=>row.name))
  for(const {name} of items)if(!accepted.has(name))log('跳过 '+name+'，与本机系统或处理器不兼容。')
  if(!compatible.length)return result

  const existing=await localNames(profileDir)
  const plan=[]
  for(const row of compatible){
    const {name,version,spec}=row
    if(await occupied(profileDir,existing,name)){
      log('跳过 '+name+'，本机已安装或已配置同名插件。')
      continue
    }
    const target=name+'@'+spec
    const source=spec===version?'本机配置的 npm 注册表（'+target+'）':spec
    log('待安装 '+name+' · '+version+' · '+source)
    plan.push({name,target})
  }
  if(!plan.length)return result
  const answer=await ask('确认从上述来源安装 '+plan.length+' 个插件？插件启用后可运行代码。输入 YES 继续，其他输入取消。')
  if(answer!=='YES'){
    log('已取消，本次未安装插件。')
    return result
  }
  for(const {name,target} of plan){
    // A prior installation or a concurrent profile edit can change the plan.
    if(await occupied(profileDir,await localNames(profileDir),name)){
      log('跳过 '+name+'，确认后本机出现同名插件。')
      continue
    }
    result.skipped--
    try{
      if(await addPlugin(target)===false)throw Error()
      result.installed++
    }catch{
      result.failed++
      log('安装失败 '+name+'，请在本机检查插件来源和兼容性。')
    }
  }
  return result
}
