// One unused target runtime. Never open a workspace or send a session ID here.
// Moving an existing iframe with appendChild would reload the entire DSH app.
const generation = value => /^[a-f0-9]{32}$/.test(value);
const allowed = p => p && !p.local && p.native && p.online && p.capable &&
  p.mutual === true && generation(p.instance);

export function nativePage(doc, origin, route) {
  if (!route.local && !generation(route.instance)) return null;
  const url = new URL(route.local ? 'index.html' : 'dsh-native/' + route.instance + '/', doc.baseURI);
  if (!origin || origin === 'null' || url.origin !== origin) return null;
  return url.href + '#dsh-relay-native=1';
}

export function createNativeWarmup(win = globalThis.window) {
  let slot;
  const doc = win?.document;
  function clear() {
    if (!slot) return;
    slot.stop();
    slot.frame.remove();
    slot = null;
  }
  function check(devices, groups) {
    if (!slot) return;
    const peer = devices?.peers?.find(p => p.id === slot.target);
    const group = groups?.find(g => g.peer.id === slot.target);
    if ((groups && (group?.error || !group?.workspaces?.length || group.peer.instance !== slot.instance)) ||
        !allowed(peer) || peer.instance !== slot.instance ||
        devices.self !== slot.self || devices.instance !== slot.source) clear();
  }
  function prepare(devices, peer) {
    if (!doc?.body?.moveBefore || doc.hidden || win.navigator?.connection?.saveData ||
        !devices?.self || !generation(devices.instance) || !allowed(peer)) return;
    check(devices);
    const current = devices.peers.find(p => p.id === peer.id);
    if (!allowed(current) || peer.instance !== current.instance || slot?.target === peer.id) return;
    const origin = win.location.origin;
    const src = nativePage(doc, origin, peer);
    if (!src) return;
    clear();
    const frame = doc.createElement('iframe');
    frame.referrerPolicy = 'no-referrer';
    frame.tabIndex = -1;
    frame.inert = true;
    frame.setAttribute('aria-hidden','true');
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;visibility:hidden;pointer-events:none;border:0';
    let timeout;
    function receive(e) {
      if (e.origin !== origin || !frame.contentWindow || e.source !== frame.contentWindow || slot?.frame !== frame) return;
      if (e.data?.type === 'relay-native-error') return clear();
      if (e.data?.type !== 'relay-native-ready') return;
      if (e.data.instance !== slot.instance || e.data.target !== slot.target) return clear();
      slot.ready = true;
    }
    const stop = () => {
      win.clearTimeout(timeout);
      win.removeEventListener('message', receive);
    };
    slot = { frame, ready:false, stop, self:devices.self, source:devices.instance, target:peer.id, instance:peer.instance };
    // Older receivers time out 25 s after boot, including time spent idle.
    timeout = win.setTimeout(clear, 8000);
    win.addEventListener('message', receive);
    frame.src = src;
    try { doc.body.append(frame); } catch { clear(); }
  }
  function take(devices, pane, container) {
    check(devices);
    if (!slot || pane.local || slot.instance !== pane.instance || slot.target !== pane.target) return null;
    const item = slot;
    slot = null;
    item.stop();
    const el = item.frame;
    try {
      container.moveBefore(el, null);
      el.removeAttribute('aria-hidden');
      el.removeAttribute('tabindex');
      el.inert = false;
      el.style.cssText = 'visibility:hidden';
      return {frame:el,ready:item.ready};
    } catch {
      el.remove();
      return null;
    }
  }
  return { prepare, take, check, clear };
}

// Switching to local DSH unmounts the main slot. Keep only live native tabs
// the user actually opened. No session bodies, drafts or grants are copied.
export function createRetainedViews(win=globalThis.window) {
  const doc=win?.document, saved=new Map();
  function drop(key) {
    const item=saved.get(key);
    if (!item)return;
    saved.delete(key);
    item.stop();
    item.frame.remove();
  }
  function clear(){for(const key of saved.keys())drop(key)}
  function matches(devices,route) {
    const peer=devices?.peers?.find(p=>p.id===route.target);
    return allowed(peer) && peer.instance===route.instance && devices.self===route.self &&
      devices.instance===route.source && generation(route.source);
  }
  function check(devices,groups){
    for(const [key,item] of saved){
      const g=groups?.find(g=>g.peer.id===item.target);
      if(!matches(devices,item) || (groups && (g?.error || g?.peer.instance!==item.instance ||
        !g.workspaces?.some(w=>w.id===item.workspaceId))))drop(key);
    }
  }
  function valid(frame,id) {
    try {
      const child=frame.contentDocument;
      return frame.isConnected && !!id && child && !child.documentElement.inert &&
        child.querySelector('[data-composer-card][data-composer-session]')?.getAttribute('data-composer-session')===id;
    } catch {return false}
  }
  function cleanBlank(frame,sessionId) {
    try {
      const child=frame.contentDocument;
      const hero=child.querySelector('[data-content-phase="hero"]');
      const input=hero?.querySelector('[data-composer-input]');
      // The native placeholder only renders without text, files or an input claim.
      return !!input && hero.getAttribute('data-conversation-session')===sessionId &&
        !!hero.querySelector('[data-composer-placeholder]') && !input.textContent.trim() &&
        !child.querySelector('[role="dialog"],[data-composer-quote],[data-composer-chip]');
    } catch {return false}
  }
  function park(devices,pane,frame,{nonce,workspaceSwitch,closed=false}) {
    if(!doc?.body?.moveBefore || doc.hidden || win.navigator?.connection?.saveData ||
        !pane?.native || pane.local || pane.retired || pane.blocked && pane.blocked!=='HIDDEN' ||
        !valid(frame,pane.sessionId))return false;
    const {key,target,instance,workspaceId,sessionId}=pane;
    const route={target,instance,workspaceId,sessionId,self:devices?.self,source:devices?.instance};
    if(!matches(devices,route))return false;
    drop(key);
    if(closed)for(const [id,item] of saved)if(item.closed)drop(id);
    const invalidate=()=>drop(key);
    const message=e=>{
      if(e.source===frame.contentWindow && e.origin===win.location.origin &&
         ['relay-native-ready','relay-native-navigated','relay-native-error'].includes(e.data?.type))invalidate();
    };
    try {
      frame.inert=true;
      frame.setAttribute('aria-hidden','true');
      frame.style.cssText='display:none!important;visibility:hidden!important';
      delete frame.dataset.nativeView;
      doc.body.moveBefore(frame,null);
    } catch {return false}
    win.addEventListener('message',message);
    frame.addEventListener('load',invalidate);
    const timer=win.setTimeout(invalidate,closed?30000:90000);
    saved.set(key,{...route,frame,nonce,workspaceSwitch,closed,newChat:!!pane.workspaceChoices,stop(){
      win.clearTimeout(timer);
      win.removeEventListener('message',message);
      frame.removeEventListener('load',invalidate);
    }});
    return true;
  }
  function has(p) {
    const item=saved.get(p.key);
    return !!item && item.target===p.target && item.instance===p.instance &&
      item.workspaceId===p.workspaceId && item.sessionId===p.sessionId;
  }
  function recent(p) {
    for(const [key,item] of saved) {
      if(!item.closed || item.target!==p.target || item.instance!==p.instance ||
         item.workspaceId!==p.workspaceId)continue;
      if(p.sessionId ? item.sessionId===p.sessionId : item.newChat && cleanBlank(item.frame,item.sessionId))
        return key;
    }
  }
  // Only reached after the normal fresh roster and workspace authorization.
  function take(devices,pane,container){
    const key=saved.has(pane.key)?pane.key:recent(pane);
    const item=saved.get(key);
    if(!item)return null;
    const {frame,nonce,workspaceSwitch}=item;
    if(doc.hidden || pane.local || pane.blocked || pane.retired || (!item.closed && !has(pane)) ||
       !matches(devices,item) || !valid(frame,item.sessionId)){drop(key);return null}
    saved.delete(key);
    item.stop();
    try {
      container.moveBefore(frame,null);
      frame.removeAttribute('aria-hidden');
      frame.style.cssText='visibility:hidden';
      frame.inert=false;
      return {frame,nonce,workspaceSwitch,sessionId:item.sessionId};
    } catch {frame.remove();return null}
  }
  return {park,take,check,drop,clear,has,recent};
}
