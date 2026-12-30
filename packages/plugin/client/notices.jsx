import * as React from 'react';
import { createPortal } from 'react-dom';
import { PluginUpdate } from './plugin-update.jsx';

const lang = t => t('localeTag')==='en' ? (_,en)=>en : zh=>zh;
export function createNotices(call,t) {
  const listeners=new Set();
  const pending=new Set();
  const waiting=new Map();
  // Reuse the list's existing snapshots. A transport reconnect can leave
  // the old version running, so show observed facts, not implied success.
  function observe(devices) {
    if (!waiting.size || !devices?.peers) return;
    for (const [id,prior] of waiting) {
      const peer=devices.peers.find(p=>p.id===id);
      if (Date.now()>=prior.until || (!peer && devices.registryComplete) ||
          (peer?.instance && !peer.mutual)) {
        waiting.delete(id);
        continue;
      }
      if (!peer?.online || !peer.maintenance || !peer.version || !peer.instance ||
          peer.instance===prior.instance) continue;
      waiting.delete(id);
      const version=peer.version;
      const same=version===prior.version;
      show((peer.name || id)+' · '+text('已重新连接 · '+version+(same?'（版本未变化）':''),
        'Reconnected · '+version+(same?' (version unchanged)':'')));
    }
  }
  const text=lang(t);
  let toast='', timer, choice=null;
  function select(next) {
    choice=next;
    listeners.forEach(f=>f());
  }
  const keyOf=peer=>JSON.stringify([peer.id,peer.instance]);
  function open(peer) {
    if (!peer.maintenance) {
      show((peer.name || peer.id)+' · '+text('旧版无法接收升级通知。请在目标设备更新串门并重启 DSH。','This version cannot receive notices. Update Session Hopper and restart DSH on that device.'));
      return;
    }
    if (!peer.mutual || pending.has(keyOf(peer)) || choice) return;
    const {id,instance,name,version}=peer;
    select({id,instance,name,version,confirming:false});
  }
  function choose(request,action) {
    // Ignore queued clicks from a previous dialog, even for the same device.
    if (!request || request!==choice) return;
    if (action==='cancel') return select(null);
    if (!request.confirming && action==='now') return select({...request,confirming:true});
    if (action!==(request.confirming?'confirm':'idle')) return;
    select(null);
    return send(request,request.confirming?'updateNow':'updateNotice');
  }
  function show(message) {
    clearTimeout(timer);
    toast=message;
    listeners.forEach(f=>f());
    if (toast) timer=setTimeout(()=>show(''),6500);
  }
  async function send(peer,op) {
    const prefix=(peer.name || peer.id)+' · ';
    const key=keyOf(peer);
    if(pending.has(key))return;
    const immediate=op==='updateNow';
    pending.add(key);
    const notDelivered=text('未确认送达，请检查设备连接。','Delivery unconfirmed. Check the connection.');
    show(prefix+text('正在查询目标设备的更新状态…','Checking update status on the target…'));
    try {
      const reply=await call({op,target:peer.id,instance:peer.instance,...(immediate?{confirm:true}:{})});
      if(reply?.received!==true)return show(prefix+notDelivered);
      if (['pending','automatic','accepted','restarting'].includes(reply.state) && peer.version) {
        waiting.set(peer.id,{instance:peer.instance,version:peer.version,until:Date.now()+15*60_000});
      }
      const status={
        manual:text('使用本地安装包，请在目标机用同一来源的安装器升级。未更改版本。','Local package. Use its original installer on the target. No version change.'),
        pending:text('正在等待目标设备确认，请在该机的 DSH 主窗口处理。','Waiting for confirmation in the target’s main DSH window.'),
        automatic:text('目标设备正在处理，重连后请核对版本。','The target is handling the request. Check its version after reconnecting.'),
        accepted:immediate?text('目标设备已确认，请在重连后核对版本。','Confirmed. Check the target version after reconnecting.'):
          text('已确认，等待目标设备空闲。','Confirmed. Waiting for the target to become idle.'),
        busy:immediate?text('目标设备正在处理其他更新，请稍后核对版本。','Another update is in progress. Check the version later.'):
          text('目标设备有任务，空闲后重试。','The target is busy. Retry when idle.'),
        current:text('当前安装源无需更新。','No update needed from this source.'),
        unconfigured:text('目标机未配置更新源。请在该机检查串门的插件版本。','No release configured. Check Session Hopper on the target.'),
        unsupported:immediate?text('目标机不支持立即更新并重启，请检查安装来源和 DSH 重启支持。','Immediate update and restart unavailable. Check the target’s installation source and DSH restart support.'):
          text('目标机不支持自动更新，请检查安装来源。','Automatic updates are unavailable on the target. Check the installation source.'),
        failed:text('未能确认更新，请在目标机检查插件管理。','Update unconfirmed. Check the target’s plugin manager.'),
        'restart-required':text('已安装，等待目标设备重启 DSH。','Installed. Restart DSH on the target.'),
        restarting:text('已安装，目标设备正在重启 DSH。','Installed. DSH is restarting on the target.'),
        applied:text('目标设备已更新并生效。','Update applied on the target.'),
      };
      show(prefix+(Object.hasOwn(status,reply.state) ? status[reply.state] :
        text('通知已送达，旧版未返回安装结果。请在目标机核对版本。','Notice delivered. This version did not report the installation result. Check the target.')));
    } catch(e) {
      if (immediate && e?.code==='INVALID')
        show(prefix+text('请先升级中继和两端的串门插件，再申请立即更新。','Update the relay and both Session Hopper plugins before requesting an immediate update.'));
      else if (e?.code==='DENIED')
        show(prefix+text('请检查配对状态和目标设备的控制权限。','Check pairing and control permissions on the target.'));
      else show(prefix+(e?.code==='BUSY' ? text('操作频繁，请稍后重试。','Please retry later.') : notDelivered));
    } finally {
      pending.delete(key);
    }
  }
  return {
    get:()=>toast,getChoice:()=>choice,choose,observe,subscribe:f=>{listeners.add(f);return ()=>listeners.delete(f);}, show,
    renderUpdate(peer) {
      if(peer.maintenance && !peer.mutual) return null;
      const title=(peer.maintenance?text('检查并通知升级','Request update'):text('如何升级','How to update'))+(peer.version?' · '+peer.version:'');
      return <button type="button" data-rm-update={peer.id} className="rmAsk" title={title} aria-label={title+' · '+(peer.name || peer.id)}
        aria-haspopup={peer.maintenance?'dialog':undefined} onClick={()=>open(peer)}>{peer.maintenance?
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M8 2v8m-3-3 3 3 3-3M2 10v3h12v-3"/></svg>:
          text('需升级','Update')}</button>;
    },
  };
}

export function UpdatePolicy({call,text}) {
  const [policy,set]=React.useState(null);
  const [error,setError]=React.useState(false);
  const [saving,setSaving]=React.useState(false);
  React.useEffect(()=>{
    let live=true;
    if(call) void call({op:'inbox'}).then(r=>{
      if(live)set(r.auto===true ? (r.immediate===true?'immediate':'auto') : 'manual');
    },()=>{if(live)setError(true);});
    return ()=>{live=false;};
  },[call]);
  return <div style={{margin:'18px 0'}}>
    <PluginUpdate call={call} text={text}/>
    <label>{text('收到升级通知时','Update notices')}　<select data-relay-policy="" style={{maxWidth:'100%'}} disabled={policy===null || saving} value={policy || 'manual'}
      onChange={async e=>{
        const next=e.target.value;
        if (saving || !['manual','auto','immediate'].includes(next)) return;
        setSaving(true);
        try {
          await call({op:'autoUpdate',enabled:next!=='manual',confirm:true,...(next==='immediate'?{immediate:true}:{})});
          set(next);setError(false);
        }
        catch {setError(true);}
        finally {setSaving(false);}
      }}>
      <option value="manual">{text('每次确认','Ask every time')}</option>
      <option value="auto">{text('空闲自动升级并重启','Update & restart when idle')}</option>
      <option value="immediate">{text('允许立即更新并重启（可能中断任务）','Allow immediate restart (may interrupt tasks)')}</option>
    </select></label>
    {policy==='immediate' && <p role="status">{text('允许控制本机的设备可让 DSH 在任务运行时更新并重启，无需再次确认。',
      'Permitted devices can update and restart DSH during active tasks without further confirmation.')}</p>}
    <p>{error ? text('无法读取或保存升级偏好。','Could not load or save update policy.') :
      text('自动升级只响应允许控制本机的组内设备。需要本机指定可信版本和宿主重启支持。本地安装包需手动更新。',
      'Automatic updates only respond to trusted devices. A local release and host restart support are required. File installations require manual updates.')}</p>
  </div>;
}

function resultText(state,text) {
  return ({
    busy:text('有任务正在运行，空闲后重试。','Busy. Will retry when idle.'),
    unsupported:text('请到设置里的「插件版本」检查更新和安装来源。','Check the version and installation source in plugin settings.'),
    current:text('已是本机指定的版本。','Already at the configured version.'),
    applied:text('已升级并生效。','Update applied.'),
    'restart-required':text('已安装，请在本机重启 DSH。','Installed. Restart DSH locally.'),
    restarting:text('已升级，正在重启。','Updated. Restarting.'),
  })[state] || text('升级未完成，请检查本机插件管理。','Update incomplete. Check the local plugin manager.');
}

export function NoticeArea({call,notices,t}) {
  const text=lang(t);
  const toast=React.useSyncExternalStore(notices.subscribe,notices.get);
  const choice=React.useSyncExternalStore(notices.subscribe,notices.getChoice);
  const dialog=React.useRef(null);
  const choose=action=>notices.choose(choice,action);
  React.useEffect(()=>{
    const el=dialog.current;
    if(!choice || !el) return;
    el.showModal();
    return ()=>el.close();
  },[!!choice]);
  const [box,setBox]=React.useState(null);
  const [busy,setBusy]=React.useState(false);
  const seq=React.useRef(0);
  const refresh=async()=>{
    const n=++seq.current;
    try {const r=await call({op:'inbox'});if(seq.current===n)setBox(r);}
    catch {if(seq.current===n)setBox(null);}
  };
  React.useEffect(()=>{
    const poll=()=>{if(!document.hidden)void refresh();};
    const timer=setInterval(poll,3000);
    document.addEventListener('visibilitychange',poll);
    poll();
    return ()=>{clearInterval(timer);seq.current++;document.removeEventListener('visibilitychange',poll);};
  },[call]);
  // An already accepted wait-for-idle request can stay queued for minutes.
  const q=box?.items?.find(item=>item.op==='updateNow' && !item.accepted) ?? box?.items?.[0];
  const immediate=q?.op==='updateNow';
  const decide=async op=>{
    if(busy)return;
    setBusy(true);
    try {
      await call({op,target:q?.from,instance:q?.instance,noticeId:q?.id,confirm:true});
    } catch {notices.show(text('操作失败，申请可能已失效。','Action failed. The request may have expired.'));}
    finally {await refresh();setBusy(false);}
  };
  if(!choice && !q && !toast && !box?.result) return null;
  return createPortal(<aside data-relay-notices="" aria-live="polite">
    <style>{css}</style>
    {choice && <dialog ref={dialog} data-relay-update-dialog="" aria-labelledby="relay-update-title"
      aria-describedby="relay-update-description" onCancel={e=>{e.preventDefault();choose('cancel');}}
      onClick={e=>{if(e.target===e.currentTarget)choose('cancel');}}>
      <section>
        <strong id="relay-update-title">{choice.confirming ? text('确认立即更新并重启？','Update and restart now?') :
          text('更新 DSH 串门','Update Session Hopper')}</strong>
        <div>{choice.name || choice.id}{choice.version?' · '+choice.version:''}</div>
        <p id="relay-update-description">{choice.confirming ?
          text('目标设备将按本机策略更新并重启 DSH，可能中断正在运行的任务。已安装更新时只重启 DSH。',
            'The target may interrupt active tasks when it updates and restarts DSH. If the update is already installed, only DSH will restart.') :
          text('目标设备从自己的安装源检查更新，按该机设置决定是否需要确认。',
            'The target checks its own installation source and may ask for confirmation.')}</p>
        <footer data-confirming={choice.confirming}>
          <button type="button" data-relay-update-cancel="" onClick={()=>choose('cancel')}>{text('取消','Cancel')}</button>
          {choice.confirming ?
            <button type="button" data-relay-confirm-now="" onClick={()=>choose('confirm')}>{text('确认立即更新并重启','Confirm update and restart now')}</button> :
            <>
              <button type="button" data-relay-update-idle="" onClick={()=>choose('idle')}>{text('空闲后更新','Update when idle')}</button>
              <button type="button" data-relay-update-now="" onClick={()=>choose('now')}>{text('立即更新并重启','Update and restart now')}</button>
            </>}
        </footer>
      </section>
    </dialog>}
    {toast && <div role="status">
      <button type="button" data-relay-dismiss-toast="" aria-label={text('关闭提示','Dismiss message')+' · '+toast}
        onClick={()=>notices.show('')}><span>{toast}</span><span aria-hidden="true">×</span></button>
    </div>}
    {q ? <div key={q.id} data-relay-incoming={q.op}>
      <strong>{immediate?text('立即重启申请','Immediate restart request'):text('升级提醒','Update notice')} · {q.from}</strong>
      <p>{immediate ? (q.restartOnly ?
        text('已安装更新。立即重启本机 DSH 可能中断正在运行的任务。','Update installed. Restarting DSH now may interrupt active tasks.') :
        text('将从本机安装源更新串门并立即重启 DSH，可能中断正在运行的任务。','Updating Session Hopper from this device’s source and restarting DSH now may interrupt active tasks.')) :
        q.accepted ? text('等待任务结束，空闲后重试。','Waiting for idle.') :
        text('检查本机指定的 DSH 串门 版本。空闲时安装，按需重启。','Check the locally configured DSH Session Hopper release, install when idle and restart if needed.')}</p>
      <footer>
        <button data-relay-decline="" disabled={busy} onClick={()=>decide('decline')}>{text('拒绝','Decline')}</button>
        {!q.accepted && <button data-relay-upgrade="" disabled={busy} onClick={()=>decide('acceptUpdate')}>{immediate ?
          (q.restartOnly ? text('立即重启 DSH','Restart DSH now') : text('立即更新并重启','Update and restart now')) :
          text('空闲时升级并重启','Update and restart when idle')}</button>}
      </footer>
    </div> : box?.result && <div data-relay-update-state={box.result.state}>
      {['manual','unconfigured','unsupported'].includes(box.result.state)?<PluginUpdate call={call} text={text}/>:resultText(box.result.state,text)}
      <footer><button disabled={busy} onClick={()=>decide('dismissUpdate')}>{text('知道了','Dismiss')}</button></footer>
    </div>}
  </aside>,document.body);
}
const css=`
[data-relay-notices]{position:fixed;right:16px;bottom:18px;width:min(340px,calc(100vw - 32px));z-index:10004;pointer-events:auto;display:grid;gap:8px;max-height:85vh;overflow:auto}
[data-relay-notices]>div,[data-relay-update-dialog]{background:var(--dsw-alias-bg-layer-1,Canvas);color:var(--dsw-alias-label-primary,CanvasText);border:1px solid #8885;border-radius:14px;box-shadow:0 6px 24px #0002;padding:16px;font:13px/1.55 system-ui;overflow-wrap:anywhere}
[data-relay-update-dialog]{position:fixed;inset:0;margin:auto;padding:0;width:min(410px,calc(100vw - 32px));max-height:calc(var(--dsha-mobile-visible-vh,100dvh) - 32px);overflow:auto}
[data-relay-update-dialog]::backdrop{background:#0006}
[data-relay-update-dialog] section{padding:18px}
[data-relay-update-dialog] strong{font-size:16px;display:block;margin-bottom:6px}
[data-relay-update-dialog] p{color:var(--dsw-alias-label-secondary,inherit)}
body[data-ds-dark-theme] [data-relay-notices]{color-scheme:dark}
[data-relay-notices] p{margin:7px 0 12px}
[data-relay-notices] footer{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-top:12px}
[data-relay-update-dialog] footer[data-confirming=true]{justify-content:space-between}
[data-relay-update-dialog] footer[data-confirming=true] [data-relay-update-cancel]{order:1}
[data-relay-notices] button,[data-relay-notices] select{cursor:pointer;color:inherit;font:inherit;border:1px solid #8885;border-radius:7px;padding:5px 10px;background:transparent}
[data-relay-notices] select{width:100%}
[data-relay-notices] option{background:Canvas;color:CanvasText}
[data-relay-notices] > div footer > button:last-child:not(:only-child),[data-relay-notices] [data-relay-update-idle]{background:#2460bc;color:white;border-color:transparent}
[data-relay-notices] [data-relay-confirm-now],[data-relay-notices] [data-relay-incoming="updateNow"] footer > [data-relay-upgrade]:last-child:not(:only-child){background:#b43628;color:white;border-color:transparent}
[data-relay-notices] :disabled{opacity:.55;cursor:default}
[data-relay-notices] [data-relay-dismiss-toast]{display:flex;align-items:center;justify-content:space-between;width:100%;gap:10px;border:0;padding:0;text-align:start;overflow-wrap:anywhere}
[data-relay-dismiss-toast] [aria-hidden]{font-size:20px;line-height:1}
@media (max-width:700px), (max-width:1023px) and (pointer:coarse){
  /* Match the Host's visible viewport while the software keyboard is open. */
  [data-relay-notices]{
    --rn-height:var(--dsha-mobile-visible-vh,100dvh);
    --rn-gap:calc(env(safe-area-inset-top,0px) + min(64px,var(--rn-height) / 8));
    top:calc(var(--dsha-mobile-viewport-top,0px) + var(--rn-gap));bottom:auto;
    right:calc(10px + env(safe-area-inset-right,0px));
    width:min(360px,100vw - 20px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px));
    max-height:calc(var(--rn-height) - var(--rn-gap) - env(safe-area-inset-bottom,0px) - 10px);
    overscroll-behavior:contain;grid-template-columns:minmax(0,1fr)
  }
  [data-relay-notices]>div{padding:12px;font-size:14px}
  [data-relay-notices]>[role=status]{padding-block:4px}
  [data-relay-notices] button{min-height:44px;min-width:44px;white-space:normal}
  [data-relay-update-dialog] footer{display:grid;grid-template-columns:1fr}
}
`;
