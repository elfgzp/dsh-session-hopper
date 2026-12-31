// One pass per foreground visit. This prepares blank native applications,
// never sessions. Always perform the normal click-time authorization too.
export function startPreload({win=globalThis.window,desk,index,call,disabled=()=>false}) {
  if(!win?.document)return {observe(){},stop(){}};
  const pool=desk.warmup;
  const seen=new Set();
  let controller,roster,snapshot,timer,probe,epoch=0,probing=false,stopped=false;
  let attempts=0,online;
  const doc=win?.document;
  const valid=()=>!stopped && controller && doc?.body && !doc.hidden && !win.navigator?.connection?.saveData;
  const budget=()=>Math.min(desk.spareCapacity()-desk.retained.closedCount(),pool.startupLimit());
  const eligible=p=>p.id!==roster?.self && !p.local && p.resumeId && p.online && p.native &&
    p.capable && p.mutual===true && controller.remotes.some(d=>d.id===p.id && d.online);
  function reset(){
    ++epoch;
    win.clearTimeout(timer);win.clearTimeout(probe);
    timer=probe=snapshot=roster=undefined;
    probing=false;
    attempts=0;
    seen.clear();
    pool.clear();
  }
  function schedule(){
    if(!valid() || timer!==undefined || !roster)return;
    timer=win.setTimeout(pump,120);
  }
  function pump(){
    timer=undefined;
    if(!valid() || !roster || pool.busy() || desk.get().rechecking || desk.get().problem)return;
    const limit=budget();
    for(const group of snapshot){
      if(pool.pending()>=Math.min(2,limit) || pool.size()>=limit)return;
      const p=group.peer;
      if(group.loading || group.error || !group.workspaces?.some(w=>w.id) || !eligible(p) ||
          desk.get().panes.some(v=>v.native && !v.retired && v.blocked!=='HIDDEN' && v.target===p.id))continue;
      const key=JSON.stringify([p.id,p.instance,p.resumeId]);
      if(seen.has(key))continue;
      seen.add(key);
      pool.prepare(roster,p,limit,true);
      // Leave bandwidth for an immediate tap while the list is mounting.
      if(seen.size===1 && pool.pending()){
        timer=win.setTimeout(pump,1050);
        return;
      }
    }
  }
  function ingest(devices,groups){
    if(!valid() || controller.self!==devices.self)return;
    if(devices.nativeStandby!==true){if(roster)reset();return}
    if(roster && roster.instance!==devices.instance)reset();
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
    if(!s.devices || s.devices.self!==controller.self)return;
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
      const groups=devices.peers.filter(eligible).slice(0,Math.max(0,budget())).map(peer=>({peer,loading:true}));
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
      probe=win.setTimeout(discover,550);
    }
  }
  function visibility(){
    if(doc.hidden || win.navigator?.connection?.saveData)reset();
    else if(controller)observe(controller);
  }
  const off=index.subscribe(fromIndex);
  pool.onChange(schedule);
  doc?.addEventListener?.('visibilitychange',visibility);
  win?.navigator?.connection?.addEventListener?.('change',visibility);
  return {observe,stop(){
    stopped=true;
    off();pool.onChange(null);
    doc?.removeEventListener?.('visibilitychange',visibility);
    win?.navigator?.connection?.removeEventListener?.('change',visibility);
    reset();
  }};
}
