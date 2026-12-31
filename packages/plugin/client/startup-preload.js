import {bookmarkKey,loadPosition,loadTabs} from './session-bookmarks.js';

// Browser storage is an ordering hint only. Never construct an iframe URL
// or send a session to a standby frame from a bookmark alone.
function warmOrder(win,controller){
  const order=new Map();
  try{
    const scope=bookmarkKey(controller.origin,controller.self);
    const storage=win.localStorage;
    if(!storage || !scope)return order;
    const position=loadPosition(scope,storage);
    const tabs=loadTabs(scope,storage);
    const add=route=>{
      if(route && route.target!==controller.self && !order.has(route.target))order.set(route.target,order.size);
    };
    if(position){
      add(position.entries[position.focus]);
      position.entries.forEach(add);
    }
    tabs.reverse().forEach(add);
  }catch{ /* Private browsing can disable storage entirely. */ }
  return order;
}

// The order hint can only boot blank applications. Exact session preloading
// additionally requires a restored tab and a fresh, matching index row.
export function startPreload({win=globalThis.window,desk,index,call,disabled=()=>false}) {
  if(!win?.document)return {observe(){},stop(){}};
  const pool=desk.warmup;
  const seen=new Set();
  const primed=new Set();
  const preparing=new Set();
  let controller,roster,snapshot,timer,probe,epoch=0,probing=false,stopped=false;
  let attempts=0,online;
  let order,priority,waiting=false;
  const rank=p=>order.get(p.id)??order.size;
  const reload=()=>win.performance?.getEntriesByType?.('navigation')?.[0]?.type==='reload';
  const doc=win?.document;
  const valid=()=>!stopped && controller && doc?.body && !doc.hidden && !win.navigator?.connection?.saveData;
  // Charged once across visible editors, parked tabs and blank pages.
  const budget=()=>Math.max(0,pool.startupLimit()-(6-desk.spareCapacity())-desk.retained.closedCount());
  const eligible=p=>p.id!==roster?.self && !p.local && p.resumeId && p.online && p.native &&
    p.capable && p.mutual===true && controller.remotes.some(d=>d.id===p.id && d.online);
  function reset(){
    ++epoch;
    win.clearTimeout(timer);win.clearTimeout(probe);
    win.clearTimeout(priority);priority=undefined;waiting=false;
    timer=probe=snapshot=roster=undefined;
    probing=false;
    attempts=0;
    order=undefined;
    seen.clear();
    primed.clear();
    preparing.clear();
    pool.clear();
  }
  function schedule(){
    if(!valid() || timer!==undefined || !roster)return;
    timer=win.setTimeout(pump,seen.size ? 60 : 0);
  }
  function primeSaved(capacity){
    const s=desk.get();
    const live=index.get();
    if(!s.devices || s.devices.self!==roster.self || s.devices.instance!==roster.instance ||
       s.preview || s.preferences || s.restoring || s.switchLayout || s.error ||
       live.discovering || live.error || live.devices!==roster ||
       (s.inView && !s.visible.length))return false;
    // Reserve one runtime for the user's foreground. On a touch browser
    // with no memory hint, conservatively restore one additional editor.
    const limit=win.navigator?.deviceMemory==null && win.matchMedia?.('(any-pointer: coarse)').matches ?
      1 : pool.startupLimit()-1;
    if(!capacity || primed.size>=limit)return false;
    const candidates=s.panes.filter(p=>p.savedTab && p.blocked==='HIDDEN' && !p.retired && p.native &&
      !p.local && p.sessionId && p.workspaceId && p.resumeId && !p.pending && !p.draft &&
      !primed.has(p.key) && !desk.retained.has(p));
    const foreground=s.panes.find(p=>p.key===s.focused)?.target;
    const rank=p=>Number(p.target===foreground);
    for(const tab of candidates.reverse().sort((a,b)=>rank(a)-rank(b))){
      const group=live.groups.find(g=>g.peer.id===tab.target);
      const peer=group?.peer;
      if(!peer || group.loading || group.error || !eligible(peer) ||
         peer.instance!==tab.instance || peer.resumeId!==tab.resumeId ||
         !group.workspaces.some(w=>w.id===tab.workspaceId) ||
         !group.rows.some(r=>r.id===tab.sessionId && r.workspaceId===tab.workspaceId &&
           (live.filter==='active' ? !r.archived : r.archived===false) &&
           r.peer.id===tab.target && r.peer.instance===tab.instance && r.peer.resumeId===tab.resumeId))continue;
      if(pool.prime(roster,tab,desk.retained)){
        primed.add(tab.key);
        return true;
      }
      // Only a protected startup frame may select a saved conversation.
      // Never cold-mount an ordinary editor on behalf of a hidden tab.
      if(pool.hasSlot(tab.target))return false;
      if(!preparing.has(tab.key) && pool.size()<capacity && pool.pending()<2){
        preparing.add(tab.key);
        pool.prepare(roster,peer,capacity,true);
        return true;
      }
    }
    return false;
  }
  function pump(overlap=false){
    timer=undefined;
    if(!valid() || !roster || desk.get().rechecking || desk.get().problem)return;
    const state=desk.get();
    if(pool.busy() && !(overlap && !state.switchLayout && state.panes.some(p=>
       p.key===state.focused && p.target && order.get(p.target)===0 && !p.blocked && !p.retired)))return;
    const limit=budget();
    if(!overlap && primeSaved(limit))return;
    for(const group of [...snapshot].sort((a,b)=>rank(a.peer)-rank(b.peer))){
      if(pool.pending()>=Math.min(2,limit) || pool.size()>=limit)return;
      const p=group.peer;
      if(overlap && rank(p)!==1)continue;
      // A faster, lower-ranked catalog must not take the only slot
      // while the last focused device is still being checked.
      if(!seen.size && rank(p)===0 && order.size && eligible(p) && group.loading &&
          !group.catalogReady && !group.error && !waiting){
        waiting=true;
        priority=win.setTimeout(()=>{priority=undefined;schedule()},350);
      }
      if(priority!==undefined && rank(p)>0 && pool.size()+1>=limit)return;
      if((group.loading && !group.catalogReady) || group.error || !group.workspaces?.some(w=>w.id) || !eligible(p) ||
          desk.get().panes.some(v=>v.native && !v.retired && v.target===p.id &&
            (v.blocked!=='HIDDEN' || desk.retained.has?.(v))))continue;
      const key=JSON.stringify([p.id,p.instance,p.resumeId]);
      if(seen.has(key))continue;
      seen.add(key);
      pool.prepare(roster,p,limit,true);
      // Offset the two script evaluations on reload. Only prepare a
      // second blank shell here. History waits for the focused editor.
      if(seen.size===1 && pool.pending()){
        timer=reload() && order.size>1 && rank(p)===0 && limit>=2 ?
          win.setTimeout(()=>pump(true),800) : win.setTimeout(pump,1650);
        return;
      }
    }
  }
  function ingest(devices,groups){
    if(!valid() || controller.self!==devices.self)return;
    if(devices.nativeStandby!==true){if(roster)reset();return}
    if(roster && roster.instance!==devices.instance)reset();
    order??=warmOrder(win,controller);
    roster=devices;
    snapshot=groups;
    pool.check(devices,groups);
    schedule();
  }
  function fromIndex(){
    if(!valid())return;
    const s=index.get();
    if(s.error){reset();return}
    // The mobile drawer may unmount right after a successful catalog.
    if(s.discovering || !s.devices || s.devices.self!==controller.self)return;
    ++epoch;
    probing=false;
    win.clearTimeout(probe);probe=undefined;
    ingest(s.devices,s.groups);
  }
  // On mobile the sidebar may not exist until the user opens the drawer.
  // If its index is already loading, share it instead of issuing a second RPC.
  async function discover(){
    probe=undefined;
    if(!valid() || roster || probing || attempts>=2 || index.get().loading || index.get().error)return;
    attempts++;
    probing=true;
    const ticket=++epoch;
    const current=()=>ticket===epoch && valid();
    try{
      const devices=await call({op:'devices'});
      if(!current() || devices.self!==controller.self || devices.nativeStandby!==true)return;
      order??=warmOrder(win,controller);
      const groups=devices.peers.filter(eligible).sort((a,b)=>rank(a)-rank(b))
        .slice(0,Math.max(0,budget())).map(peer=>({peer,loading:true}));
      ingest(devices,groups);
      const todo=groups.slice();
      async function worker(){
        while(current() && todo.length){
          const group=todo.shift(),p=group.peer;
          try{
            const {workspaces}=await call({op:'catalog',target:p.id,instance:p.instance});
            if(!current())return;
            group.workspaces=workspaces;
            group.loading=false;
            schedule();
          }catch{group.error=true}
        }
      }
      await Promise.all([worker(),worker()]);
    }catch(error){
      if(!current())return;
      if(error?.code)attempts=2;
      if(attempts<2)probe=win.setTimeout(discover,1200);
    }finally{
      if(ticket===epoch)probing=false;
    }
  }
  function observe(entries){
    if(stopped)return;
    if(!entries?.desk || !entries.self || !entries.hasRelay || disabled(entries)){
      if(controller)reset();
      controller=null;
      return;
    }
    if(controller && (controller.self!==entries.self || controller.origin!==entries.origin))reset();
    controller=entries;
    if(!valid())return;
    if(roster)for(const p of roster.peers)if(!eligible(p))pool.drop(p.id);
    const peers=JSON.stringify(entries.remotes.filter(d=>d.online).map(d=>d.id).sort());
    if(online!==peers && !index.get().devices){
      ++epoch;
      attempts=0;
      probing=false;
      roster=snapshot=undefined;
    }
    online=peers;
    if(index.get().devices)fromIndex();
    if(!roster && !probing && attempts<2 && probe===undefined && entries.remotes.some(d=>d.online)){
      probe=win.setTimeout(discover,100);
    }
  }
  function visibility(){
    if(doc.hidden || win.navigator?.connection?.saveData)reset();
    else if(controller)observe(controller);
  }
  const off=index.subscribe(fromIndex);
  const offDesk=desk.subscribe?.(schedule);
  pool.onChange(schedule);
  doc?.addEventListener?.('visibilitychange',visibility);
  win?.navigator?.connection?.addEventListener?.('change',visibility);
  return {observe,stop(){
    stopped=true;
    off();offDesk?.();pool.onChange(null);
    doc?.removeEventListener?.('visibilitychange',visibility);
    win?.navigator?.connection?.removeEventListener?.('change',visibility);
    reset();
  }};
}
