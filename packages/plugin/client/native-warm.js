// Startup and user intent share a single budget. Pages start blank. Only
// prime() may select a verified, previously open tab before the next click.
// Moving an existing iframe with appendChild would reload the entire DSH app.
const generation = value => /^[a-f0-9]{32}$/.test(value);
const allowed = p => p && !p.local && p.native && p.online && p.capable &&
  p.mutual === true && generation(p.instance);
const touch = win => !!win.matchMedia?.('(any-pointer: coarse)')?.matches;
// The document body survives the desk's unmount. On older engines reparenting
// a live iframe triggers a navigation, so it must start and stay here.
const fixedRoot = win => win?.document?.body && !win.document.body.moveBefore &&
  win.ResizeObserver && win.MutationObserver ? win.document.body : null;
// A freshly mounted drawer publishes the roster before the first catalog.
// This is only a reason to defer eviction, never proof of workspace access.
function missingCatalog(group, item) {
  if (!group || group.error || group.peer.instance!==item.instance) return true;
  if (group.loading && !group.workspaces?.length) return false;
  return item.workspaceId ? !group.workspaces?.some(w=>w.id===item.workspaceId) : !group.workspaces?.length;
}

export function nativePage(doc, origin, route) {
  if (!route.local && !generation(route.instance)) return null;
  const url = new URL(route.local ? 'index.html' : 'dsh-native/' + route.instance + '/', doc.baseURI);
  if (!origin || origin === 'null' || url.origin !== origin) return null;
  return url.href + '#dsh-relay-native=1';
}

export function createNativeWarmup(win = globalThis.window) {
  const slots=new Map();
  const doc = win?.document;
  const inlineOnly=!!doc?.body && !doc.body.moveBefore && !fixedRoot(win) && touch(win);
  const now=()=>win.performance?.now?.() ?? Date.now();
  let reserved,changed,opening=0;
  function foreground(){
    opening++;
    let finished=false;
    return ()=>{
      if(finished)return;
      finished=true;
      if(!--opening)changed?.();
    };
  }
  const startupLimit=()=>win.navigator?.deviceMemory<=2 ? 1 : win.navigator?.deviceMemory<=4 ? 2 : 4;
  function reserve(mount) {
    reserved=mount;
    return ()=>{if(reserved===mount)reserved=null};
  }
  function inPlace(route) {
    const item=slots.get(route.target);
    return !!item?.inline && item.instance===route.instance && item.resumeId===route.resumeId;
  }
  function release(item,notify=true) {
    if(slots.get(item.target)!==item)return;
    slots.delete(item.target);
    if(item.inspect)item.frame.removeEventListener?.('load',item.inspect);
    win.clearTimeout(item.timer);
    if(!slots.size)win.removeEventListener('message',receive);
    if(notify)changed?.();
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
      if ((groups && missingCatalog(group,item)) || (item.prime && devices?.nativeStandby!==true) ||
          !allowed(peer) || peer.instance!==item.instance || peer.resumeId!==item.resumeId ||
          devices.self!==item.self || devices.instance!==item.source)drop(target);
    }
  }
  const validId=id=>typeof id==='string' && /^[A-Za-z0-9_.-]{1,256}$/.test(id);
  function guarded(frame) {
    try {
      return frame.isConnected && frame.parentElement===doc.body && frame.inert &&
        frame.dataset.nativeStandby==='1' && frame.contentWindow[Symbol.for('dsh.hopper.standby')]===true;
    } catch { return false; }
  }
  // The caller validated the catalog and the active row. Never let a blank
  // or an already running document become an automatic navigation.
  function prime(devices,pane,retained) {
    if(opening || !pane?.savedTab || !pane.native || pane.local || pane.retired || pane.deviceSettings || pane.pending || pane.draft ||
       pane.blocked!=='HIDDEN' || !pane.resumeId || !validId(pane.key) || !validId(pane.sessionId) ||
       !validId(pane.workspaceId) || doc.hidden || win.navigator?.connection?.saveData ||
       devices?.nativeStandby!==true || retained.has(pane))return false;
    check(devices);
    const {target,instance,workspaceId,sessionId,key,resumeId}=pane;
    const item=slots.get(target);
    if(!item?.startup || !item.ready || item.prime || item.instance!==instance || item.resumeId!==resumeId ||
       target===devices.self || !guarded(item.frame))return false;
    try {
      const nonce=globalThis.crypto.randomUUID?.() ??
        Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
      const route={target,instance,workspaceId,sessionId};
      item.workspaceId=workspaceId;
      item.prime={nonce,retained,devices,document:item.frame.contentDocument,
        tab:{...route,key,resumeId,native:true,blocked:'HIDDEN'}};
      win.clearTimeout(item.timer);
      item.timer=win.setTimeout(item.expire,40000);
      item.frame.contentWindow.postMessage({type:'relay-native-open',nonce,...route},win.location.origin);
      return true;
    } catch {drop(target);return false}
  }
  function cancelPrime(key) {
    for(const item of slots.values())if(item.prime && item.prime.tab.key===key)drop(item.target);
  }
  function complete(item,data) {
    const {frame,prime:{nonce,devices,retained,tab,document}}=item;
    if(data.nonce!==nonce || data.instance!==tab.instance || data.target!==tab.target ||
       data.sessionId!==tab.sessionId || data.workspaceId!==tab.workspaceId ||
       item.self!==devices.self || item.source!==devices.instance || devices.nativeStandby!==true ||
       !guarded(frame) || !document || frame.contentDocument!==document || retained.has(tab))return drop(item.target);
    release(item,false);
    if(!retained.park(devices,tab,frame,{nonce,closed:false}))frame.remove();
    changed?.();
  }
  function receive(e) {
    if(e.origin!==win.location.origin || !e.source)return;
    for(const item of slots.values()) {
      if(e.source!==item.frame.contentWindow)continue;
      if(e.data?.type==='relay-native-error')return drop(item.target);
      if(item.prime) {
        if(e.data?.type==='relay-native-opened')return complete(item,e.data);
        if(['relay-native-ready','relay-native-navigated'].includes(e.data?.type))drop(item.target);
        return;
      }
      if(e.data?.type!=='relay-native-ready')return;
      if(e.data.instance!==item.instance || e.data.target!==item.target)return drop(item.target);
      if(item.ready)return;
      item.ready=true;
      // Keep a margin below the child's deadline. Older clients only wait 25s.
      win.clearTimeout(item.timer);
      item.timer=win.setTimeout(item.expire,e.data.standbyMs===330000 ? 300000 :
        e.data.idleMs===90000 ? 60000 : 15000);
      changed?.();
      return;
    }
  }
  function prepare(devices, peer, budget=2, startup=false) {
    const fixed=!!fixedRoot(win);
    const inline=!fixed && !doc?.body?.moveBefore;
    if ((inline && (startup || !touch(win) || !reserved?.isConnected)) || doc.hidden || win.navigator?.connection?.saveData ||
        !devices?.self || !generation(devices.instance) || !allowed(peer)) return;
    check(devices);
    const current = devices.peers.find(p => p.id === peer.id);
    if (!allowed(current) || peer.instance !== current.instance || peer.resumeId!==current.resumeId) return;
    const wave=startup || [...slots.values()].some(item=>item.startup);
    const capacity=Math.min(wave ? startupLimit() : touch(win) || win.navigator?.deviceMemory<=4 ? 1 : 2,Math.floor(budget));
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
    if(startup)frame.dataset.nativePreload='startup';
    if(devices.nativeStandby)frame.dataset.nativeStandby='1';
    const item={frame,inline,fixed,startup,started:now(),ready:false,self:devices.self,source:devices.instance,target:peer.id,
      instance:peer.instance,resumeId:peer.resumeId};
    item.expire=()=>{if(slots.get(peer.id)===item)drop(peer.id)};
    item.timer=win.setTimeout(item.expire,45000);
    if(!slots.size)win.addEventListener('message',receive);
    slots.set(peer.id,item);
    if(startup){
      item.inspect=()=>{
        try {
          const child=frame.contentWindow;
          if(child.location.href!=='about:blank' && !child[Symbol.for('dsh.hopper.standby')])item.expire();
        } catch { item.expire(); }
      };
      frame.addEventListener?.('load',item.inspect);
    }
    frame.src = startup ? src.replace('#dsh-relay-native=1','?hopperStandby=1#dsh-relay-native=1') : src;
    try { (inline ? reserved : doc.body).append(frame); } catch { drop(peer.id); }
  }
  function take(devices, pane, container) {
    check(devices);
    const item=slots.get(pane.target);
    // The click path has rechecked the roster and catalog. Only its exact
    // tab can inherit this in-flight request, never a different selection.
    if(item?.prime){
      const {tab,document}=item.prime;
      if(!pane.native || pane.local || pane.retired || pane.blocked || pane.deviceSettings || doc.hidden ||
         tab.key!==pane.key || tab.workspaceId!==pane.workspaceId || tab.sessionId!==pane.sessionId ||
         tab.target!==pane.target || tab.instance!==pane.instance || tab.resumeId!==pane.resumeId ||
         !guarded(item.frame) || !document || item.frame.contentDocument!==document){
        drop(item.target);
        return null;
      }
    }
    if(!item || pane.local || item.instance!==pane.instance || item.resumeId!==pane.resumeId)return null;
    release(item);
    const el = item.frame;
    try {
      if(item.inline){
        if(!el.isConnected || el.parentElement!==container){el.remove();return null}
      } else if(!item.fixed)container.moveBefore(el, null);
      else if(!el.isConnected || !fixedRoot(win) || el.parentElement!==doc.body){el.remove();return null}
      delete el.dataset.nativePreload;
      el.removeAttribute('aria-hidden');
      el.removeAttribute('tabindex');
      el.inert = false;
      el.style.cssText = 'visibility:hidden';
      // A tap can claim a speculative document whose bundle load stalled.
      // Budget from navigation start, while giving a fresh tap its full boot.
      const age=now()-item.started;
      const bootMs=!item.ready && age>=1000 ? Math.max(8000,18000-age) : 45000;
      return {frame:el,ready:item.ready,bootMs,fixed:item.fixed,
        ...(item.prime ? {pendingNonce:item.prime.nonce} : {})};
    } catch {
      el.remove();
      return null;
    }
  }
  function trim(budget){
    while(slots.size>Math.max(0,budget))drop(slots.keys().next().value);
  }
  return { prepare, prime, cancelPrime, take, check, clear, drop, trim, inlineOnly, reserve, inPlace, startupLimit,
    fixedRoot:()=>fixedRoot(win),hasSlot:target=>slots.has(target),
    size:()=>slots.size, pending:()=>[...slots.values()].filter(item=>!item.ready || item.prime).length,
    foreground, busy:()=>opening>0, onChange(fn){changed=fn} };
}

// Older WebViews reload any iframe moved between parents. Leave the frame
// where it booted and use the pane as its geometry and visibility authority.
export function bindFixedFrame(frame,mount,win=window){
  const host=mount.closest('.rdNative');
  const pane=mount.closest('.rdPane');
  let opened=false,stopped=false;
  const sync=()=>{
    if(stopped)return;
    const rect=host.getBoundingClientRect();
    const show=opened && host.isConnected && rect.width>0 && rect.height>0 &&
      !host.closest('[hidden],[inert],[aria-hidden="true"]');
    frame.inert=!show;
    if(!show){
      frame.setAttribute('aria-hidden','true');
      frame.style.cssText='position:fixed;inset:0;width:100%;height:100%;visibility:hidden;pointer-events:none;border:0';
      return;
    }
    frame.removeAttribute('aria-hidden');
    Object.assign(frame.style,{position:'fixed',left:rect.left+'px',top:rect.top+'px',right:'auto',bottom:'auto',
      width:rect.width+'px',height:rect.height+'px',border:'0',zIndex:pane.hasAttribute('data-expanded')?'1051':'auto',
      visibility:'visible',pointerEvents:'auto'});
  };
  const size=new win.ResizeObserver(sync);
  size.observe(host);
  const changed=new win.MutationObserver(sync);
  for(let el=pane;el;el=el.parentElement)
    changed.observe(el,{attributes:true,attributeFilter:['hidden','inert','aria-hidden','data-expanded','data-focused','class','style']});
  const sources=[win,win.visualViewport].filter(Boolean);
  // The touch drawer animates an ancestor with transform. Its layout
  // size is unchanged, so ResizeObserver alone leaves a stale offset.
  const motion=['transitionend','transitioncancel','animationend','animationcancel'];
  for(const event of motion)win.addEventListener(event,sync,true);
  for(const source of sources){
    source.addEventListener('resize',sync);
    source.addEventListener('scroll',sync,true);
  }
  sync();
  return {show(){opened=true;sync()},stop(){
    stopped=true;size.disconnect();changed.disconnect();
    for(const event of motion)win.removeEventListener(event,sync,true);
    for(const source of sources){
      source.removeEventListener('resize',sync);
      source.removeEventListener('scroll',sync,true);
    }
  }};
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
      if(!matches(devices,item) || (groups && missingCatalog(g,item)))drop(key);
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
    const fixed=!!fixedRoot(win) && frame.parentElement===doc.body;
    if((!fixed && !doc?.body?.moveBefore) || doc.hidden || win.navigator?.connection?.saveData ||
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
      if(!fixed)doc.body.moveBefore(frame,null);
    } catch {return false}
    win.addEventListener('message',message);
    frame.addEventListener('load',invalidate);
    const timer=win.setTimeout(invalidate,90000);
    saved.set(key,{...route,frame,fixed,nonce,workspaceSwitch,closed,newChat:!!pane.workspaceChoices,stop(){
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
    const {frame,fixed,nonce,workspaceSwitch}=item;
    if(doc.hidden || pane.local || pane.blocked || pane.retired || item.resumeId!==pane.resumeId || (!item.closed && !has(pane)) ||
       (fixed && (!fixedRoot(win) || frame.parentElement!==doc.body)) ||
       !matches(devices,item) || !valid(frame,item.sessionId)){drop(key);return null}
    saved.delete(key);
    item.stop();
    try {
      if(!fixed)container.moveBefore(frame,null);
      // A primed page stays protected until an authorized foreground take.
      if(frame.dataset.nativePreload==='startup'){
        delete frame.dataset.nativeStandby;
        delete frame.dataset.nativePreload;
        frame.removeAttribute('tabindex');
      }
      frame.removeAttribute('aria-hidden');
      frame.style.cssText='visibility:hidden';
      frame.inert=false;
      return {frame,fixed,nonce,workspaceSwitch,sessionId:item.sessionId};
    } catch {frame.remove();return null}
  }
  return {park,take,check,drop,dropTarget,trimClosed,clear,has,recent,closedCount:()=>[...saved.values()].filter(item=>item.closed).length};
}
