import * as React from 'react';

function statusText(info,text) {
  if (info.state==='restart-required') return text('已安装，请在本机重启 DSH。','Installed. Restart DSH locally.');
  if (info.state==='failed') return text('无法确认更新结果，请重新检查。','Could not verify the update. Check again.');
  if (info.source==='file' || info.state==='manual') {
    const found=info.latestFrom==='peer' ? text('发现更高版本。','A newer version is in use. ')
      : info.peerCount ? text('已比较 '+info.peerCount+' 台在线设备，未发现更高版本。','No newer version among '+info.peerCount+' online peers. ')
      : text('没有可比较的在线设备。','No online peers to compare. ');
    return found+text('本地安装包需手动更新，安装后重启 DSH。','Install the local package manually, then restart DSH.');
  }
  if (info.latestFrom==='peer') return text(
    '其他设备的版本仅供参考，无法从对端自动安装。请在本机检查插件来源。',
    'The peer version is for reference only. Check the local plugin source to update.');
  if (info.state==='current' && info.latestFrom==='configured')
    return text('本机指定的版本无需更新。','No update needed for the configured release.');
  if (info.state==='current' && (info.latestFrom==='registry' || info.source==='registry'))
    return text('插件源暂无可用的兼容更新。','No compatible update available from the registry.');
  return ({
    available:text('有可用更新，安装后可能重启 DSH。','An update is available. Installation may restart DSH.'),
    unconfigured:text('本机尚未指定升级版本，请在插件管理中检查更新。','No release configured. Check the local plugin manager.'),
    unsupported:text('此安装方式不支持自动更新，请在本机手动更新。','Update this installation manually on this device.'),
    busy:text('本机正在执行任务，请空闲后再检查。','Check again when this device is idle.'),
    applied:text('已更新并生效。','Update applied.'),
    restarting:text('已安装，DSH 正在重启。','Installed. DSH is restarting.'),
  })[info.state] || text('暂时无法确认最新版本。','The latest version could not be determined.');
}

export function PluginUpdate({call,text}) {
  const [info,setInfo]=React.useState({});
  const [pending,setPending]=React.useState('check');
  const [confirming,setConfirming]=React.useState(false);
  const [checked,setChecked]=React.useState('');
  const running=React.useRef(false);
  const mounted=React.useRef(false);
  const canInstall=info.state==='available' && info.source!=='file' && info.latestFrom!=='peer' && !!info.latestVersion;
  const run=async install=>{
    if (running.current) return;
    if (install && (!canInstall || !confirming)) return;
    running.current=true;
    setConfirming(false);
    setPending(install?'install':'check');
    try {
      const result=await call(install ? {op:'installUpdate',confirm:true,expectedVersion:info.latestVersion} : {op:'checkUpdate'});
      if (mounted.current) {
        setInfo(result || {state:'failed'});
        setChecked(!install && result && result.state!=='failed' ? new Date().toLocaleTimeString() : '');
      }
    } catch {
      if (mounted.current) setChecked('');
      if (mounted.current) setInfo({currentVersion:info.currentVersion,source:info.source,state:'failed'});
    } finally {
      running.current=false;
      if (mounted.current) setPending('');
    }
  };
  // The settings parent can recreate its RPC wrapper on every status poll.
  React.useEffect(()=>{
    mounted.current=true;
    void run(false);
    return ()=>{mounted.current=false;};
  },[]);

  const label=info.latestFrom==='peer' ? text('对端版本（仅供参考）','Peer version (reference only)')
    : info.latestFrom==='configured' ? text('指定版本','Configured release') : text('来源版本','Source version');
  return <div data-relay-version="" aria-busy={!!pending}>
    <style>{css}</style>
    <div style={{flex:'1 1 220px',minWidth:0}}>
      <strong>{text('插件版本','Plugin version')}{info.currentVersion && ' · '+info.currentVersion}</strong>
      {info.latestVersion && <div>{label} · {info.latestVersion}</div>}
      <div role="status">{pending==='install' ? text('正在安装更新…','Installing update…')
        : pending ? text('正在检查更新…','Checking for updates…') : statusText(info,text)}</div>
      {!pending && checked && <div>{text('上次检查','Last checked')} · {checked}</div>}
    </div>
    {confirming && canInstall ? <>
      <div role="alert" style={{flexBasis:'100%'}}>{text(
        '确认在本机安装 '+info.latestVersion+'？DSH 可能重启，连接将短暂中断。',
        'Install '+info.latestVersion+' on this device? DSH may restart and briefly disconnect.')}</div>
      <button type="button" data-relay-cancel="" onClick={()=>setConfirming(false)}>{text('取消','Cancel')}</button>
      <button type="button" data-relay-confirm="" onClick={()=>run(true)}>{text('确认安装','Confirm installation')}</button>
    </> : <>
      <button type="button" data-relay-check="" disabled={!!pending}
        onClick={()=>run(false)}>{text('检查更新','Check for updates')}</button>
      {canInstall && <button type="button" data-relay-install="" disabled={!!pending}
        onClick={()=>setConfirming(true)}>{text('安装更新','Install update')}</button>}
    </>}
  </div>;
}

const css=`
[data-relay-version]{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;margin:16px 0;line-height:1.55;overflow-wrap:anywhere}
[data-relay-version]>div>div{font-size:13px;color:var(--dsw-alias-label-secondary,inherit)}
[data-relay-version] button[type=button]{cursor:pointer;font:inherit;color:inherit;white-space:normal;max-width:100%;background:transparent;border:1px solid var(--dsw-alias-border-l2,#8886);padding:6px 12px;border-radius:8px}
[data-relay-version] button:is([data-relay-install],[data-relay-confirm]){background:#2460bc;color:white;border-color:transparent}
[data-relay-version] button:enabled:hover{background:var(--dsw-alias-interactive-bg-hover,#8882)}
[data-relay-version] button:is([data-relay-install],[data-relay-confirm]):enabled:hover{background:#1c519f}
[data-relay-version] button:disabled{cursor:default;opacity:.55}
@media(pointer:coarse){[data-relay-version] button{min-height:44px;touch-action:manipulation}}
`;
