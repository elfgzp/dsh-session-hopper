// At most two unused target runtimes, created only on user intent. Never open a workspace or send a session ID here.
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
  const slots=new Map();
  const doc = win?.document;
  function release(item) {
    if(slots.get(item.target)!==item)return;
    slots.delete(item.target);
    win.clearTimeout(item.timer);
    if(!slots.size)win.removeEventListener('message',receive);
  }
  function drop(target) {
    const item=slots.get(target);
    if(!item)return;
    release(item);
    item.frame.remove();
  }
  function clear() { for(const target of slots.keys())drop(target); }
  function check(devices, groups) {
    for(const [target,item] of slots) {
      const peer=devices?.peers?.find(p=>p.id===target);
      const group=groups?.find(g=>g.peer.id===target);
      if ((groups && (group?.error || !group?.workspaces?.length || group.peer.instance!==item.instance)) ||
          !allowed(peer) || peer.instance!==item.instance || peer.resumeId!==item.resumeId ||
          devices.self!==item.self || devices.instance!==item.source)drop(target);
    }
  }
  function receive(e) {
    if(e.origin!==win.location.origin || !e.source)return;
    for(const item of slots.values()) {
      if(e.source!==item.frame.contentWindow)continue;
      if(e.data?.type==='relay-native-error')return drop(item.target);
      if(e.data?.type!=='relay-native-ready')return;
      if(e.data.instance!==item.instance || e.data.target!==item.target)return drop(item.target);
      if(item.ready)return;
      item.ready=true;
      // The child's own handshake timer begins after its modules have loaded.
      // Its 25s deadline still applies, including for older targets.
      win.clearTimeout(item.timer);
      item.timer=win.setTimeout(item.expire,15000);
      return;
    }
  }
  function prepare(devices, peer, budget=2) {
    if (!doc?.body?.moveBefore || doc.hidden || win.navigator?.connection?.saveData ||
        !devices?.self || !generation(devices.instance) || !allowed(peer)) return;
    check(devices);
    const current = devices.peers.find(p => p.id === peer.id);
    if (!allowed(current) || peer.instance !== current.instance || peer.resumeId!==current.resumeId) return;
    const capacity=Math.min(win.navigator?.deviceMemory<=4 ? 1 : 2,Math.floor(budget));
    if(!(capacity>0))return clear();
    const existing=slots.get(peer.id);
    if(existing) {
      slots.delete(peer.id);
      slots.set(peer.id,existing);
    }
    while(slots.size>(existing?capacity:capacity-1))drop(slots.keys().next().value);
    if(existing)return;
    const src = nativePage(doc, win.location.origin, peer);
    if (!src) return;
    const frame = doc.createElement('iframe');
    frame.referrerPolicy = 'no-referrer';
    frame.tabIndex = -1;
    frame.inert = true;
    frame.setAttribute('aria-hidden','true');
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;visibility:hidden;pointer-events:none;border:0';
    const item={frame,ready:false,self:devices.self,source:devices.instance,target:peer.id,
      instance:peer.instance,resumeId:peer.resumeId};
    item.expire=()=>{if(slots.get(peer.id)===item)drop(peer.id)};
    item.timer=win.setTimeout(item.expire,45000);
    if(!slots.size)win.addEventListener('message',receive);
    slots.set(peer.id,item);
    frame.src = src;
    try { doc.body.append(frame); } catch { drop(peer.id); }
  }
  function take(devices, pane, container) {
    check(devices);
    const item=slots.get(pane.target);
    if(!item || pane.local || item.instance!==pane.instance || item.resumeId!==pane.resumeId)return null;
    release(item);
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
  function trim(budget){
    while(slots.size>Math.max(0,budget))drop(slots.keys().next().value);
  }
  return { prepare, take, check, clear, drop, trim };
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
  function dropTarget(target){
    for(const [key,item] of saved)if(item.target===target)drop(key);
  }
  function trimClosed(budget){
    const recent=[...saved.values()].filter(item=>item.closed);
    while(recent.length>Math.max(0,budget))drop(recent.shift().key);
    return recent.length;
  }
  function matches(devices,route) {
    const peer=devices?.peers?.find(p=>p.id===route.target);
    return allowed(peer) && peer.instance===route.instance && peer.resumeId===route.resumeId && devices.self===route.self &&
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
    const route={key,target,instance,workspaceId,sessionId,resumeId:pane.resumeId,self:devices?.self,source:devices?.instance};
    if(!matches(devices,route))return false;
    drop(key);
    if(closed){
      // One recently closed runtime per machine. Evict only closed pages,
      // never another open tab parked while the local DSH panel is active.
      for(const [id,item] of saved)if(item.closed && item.target===target)drop(id);
      const limit=win.navigator?.deviceMemory<=4 ? 1 : 2;
      trimClosed(limit-1);
    }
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
    const timer=win.setTimeout(invalidate,90000);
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
    const key=saved.has(pane.key) && !saved.get(pane.key).closed ? pane.key : recent(pane);
    const item=saved.get(key);
    if(!item)return null;
    const {frame,nonce,workspaceSwitch}=item;
    if(doc.hidden || pane.local || pane.blocked || pane.retired || item.resumeId!==pane.resumeId || (!item.closed && !has(pane)) ||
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
  return {park,take,check,drop,dropTarget,trimClosed,clear,has,recent,closedCount:()=>[...saved.values()].filter(item=>item.closed).length};
}
