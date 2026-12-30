import {readFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {parsePlan,provision,provisionLocal} from '../lib/bootstrap.mjs'
import {confirmImport} from './confirm-import.mjs'
import {installDSH} from './install-dsh.mjs'

const release=fileURLToPath(new URL('../distribution/',import.meta.url))
const pkg='dsh-session-hopper-0.9.1-setup.3.tgz'
export async function bootstrap(data,{folder=release,home=process.env.DSH_HOME||join(homedir(),'.dsh'),
    install=installDSH,ask,log=console.log,localOnly=false}={}){
  const plan=localOnly?{items:[]}:parsePlan(data)
  const pin=(await readFile(join(folder,'SHA256SUMS'),'utf8')).split(/\r?\n/)
    .find(line=>line.endsWith('  '+pkg))?.split(' ')[0]
  if(!/^[a-f0-9]{64}$/.test(pin||''))throw Error('缺少有效的安装包摘要。')
  log('正在检查本机 DSH 与串门安装包…')
  const installed=await install({artifact:join(folder,pkg),sha256:pin,home})
  log('DSH 串门已安装或已是同一版本 · '+installed.profile)
  const summary=await confirmImport({items:plan.items,profileDir:installed.profileDir,addPlugin:installed.addPlugin,ask,log})
  if(plan.items.length)log('可选插件已安装 '+summary.installed+' 个，跳过 '+summary.skipped+' 个，失败 '+summary.failed+' 个。')
  const newProfile=installed.added?installed.profile:undefined
  const state=localOnly?await provisionLocal(home,newProfile):await provision(home,plan,{newProfile})
  log(state==='local'?'已完成本地安装。要加入设备组，请先到「设置 → DSH 串门 → 中继连接」设置中继。':
    state==='created'?'已配置中继。DSH 启动时会申请入网，请由中继管理员核对后批准。':
    '本机已有串门配置，已保留原连接。需要更换时请在本机设置里操作。')
  if(installed.profile==='web')log('即将启动本机 Web 服务，请保持终端打开，按 DSH 的提示访问本机页面。')
  if(await installed.launch()===false)log('本机 DSH 已启动，请使用原窗口。')
  log('配对后，获准的设备可双向使用原生界面、模型、插件、文件和设置。请只与可信设备配对。')
  log('请在新机打开「设置 → DSH 串门 → 设备管理」，输入组内设备生成的一次性设备码。')
  log('若中继要求邀请码，请先在「中继连接」中填写，再提交入网申请。')
  return {state,summary,profile:installed.profile}
}
