import {isAbsolute,join,resolve} from 'node:path';

// Only a Web CLI started by our own attached installer may request a relaunch.
// There are no peer-selected process names, paths, arguments or OS commands.
export function managedRestart(ctx,home,child=process) {
  let pending=false;
  const ready=()=>{
    const profile=ctx.get?.('profileContext');
    return !pending && profile?.name==='web' && isAbsolute(home) &&
      profile.home===home && typeof profile.dir==='string' &&
      resolve(profile.dir)===join(home,'profiles','web') &&
      typeof ctx.get('appExit')==='function' && child.connected===true &&
      typeof child.send==='function' && child.ppid>1 &&
      child.env.DSH_HOPPER_WEB_PARENT===String(child.ppid);
  };
  const restart=async()=>{
    if(!ready())return false;
    pending=true;
    try {
      // The launcher only acts on this marker followed by the matching exit
      // code from the same child. A normal close or crash never loops.
      await new Promise((ok,fail)=>child.send('hopper:web:restart:1',err=>err?fail(err):ok()));
      if(!child.connected || child.env.DSH_HOPPER_WEB_PARENT!==String(child.ppid)) {
        pending=false;
        return false;
      }
      ctx.get('appExit')(75);
      return true;
    } catch { pending=false; return false; }
  };
  return Object.assign(restart,{ready});
}
