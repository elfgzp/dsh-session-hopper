// The native controller publishes 'pending' until its first successful list.
// A failed pull may resolve normally and never produce a ready snapshot.
const delays=[350,800,2000];
function localStatus(view,tab){
  const {list,catalog,self,current,panel,state}=view;
  if(panel || state.inView || state.empty || tab.target!==self)return 'skip';
  if(view.hidden || list.phase!=='ready' || catalog.phase!=='ready')return 'wait';
  if(!list.ids.includes(tab.sessionId) || list.byId[tab.sessionId]?.blank!==false ||
     catalog.archivedSessionIds.includes(tab.sessionId) ||
     !catalog.items.some(w=>w.workspaceId===tab.workspaceId && w.sessionIds.includes(tab.sessionId)))return 'skip';
  if(current!==tab.sessionId && ((current && !list.byId[current]?.blank) || view.draft))return 'skip';
  return 'open';
}

// A native list can remain ready across a disconnect. Check current owner
// membership before replacing a blank. No remote commands or message reads.
export async function confirmLocalTab(call,tab){
  const {self,instance,peers}=await call({op:'devices'});
  if(!instance || self!==tab.target || !peers.some(p=>p.id===self && p.instance===instance &&
     p.local && p.online && p.capable))return false;
  let after;
  const seen=new Set();
  do{
    const page=await call({op:'localList',target:self,instance,page:true,...(after?{after}:{})});
    const rows=Array.isArray(page)?page:page.items;
    if(rows.some(r=>r.id===tab.sessionId && r.workspaceId===tab.workspaceId && !r.archived))return true;
    after=page.next;
    if(!after || seen.has(after))break;
    seen.add(after);
  }while(seen.size<8);
  return false;
}

export function watchLocalRecovery({generation,read,refresh,confirm,open,check,schedule=setTimeout,cancel=clearTimeout}){
  let timer,attempt=0,epoch=0,stopped=false,busy=false,selected,pending;
  const connected=()=>!generation || generation.getSnapshot()!==undefined;
  const clear=()=>{if(timer!==undefined)cancel(timer);timer=undefined};
  function retry(view){
    if(view.list.phase!=='pending' || view.hidden || !connected()){
      clear();
      return;
    }
    if(stopped || busy || timer!==undefined || !refresh || attempt>=delays.length)return;
    const ticket=epoch;
    timer=schedule(async()=>{
      timer=undefined;
      if(stopped || ticket!==epoch || !connected())return;
      const latest=read();
      if(latest.hidden || latest.list.phase!=='pending')return;
      attempt++;
      busy=true;
      try{await refresh()}catch{ /* Recheck the published phase after either outcome. */ }
      if(stopped || ticket!==epoch)return;
      busy=false;
      retry(read());
      check();
    },delays[attempt]);
  }
  const off=generation?.subscribe(()=>{
    clear();
    epoch++;attempt=0;busy=false;
    pending??=selected;
    selected=undefined;
    if(pending){
      delete pending.verified;
      if(connected() && refresh && !read().hidden){
        // Join the controller's in-flight baseline. The phase may already
        // say 'ready' on data from the previous connection.
        const ticket=epoch;
        busy=true;
        Promise.resolve().then(()=>!stopped && ticket===epoch && refresh()).catch(()=>{}).then(()=>{
          if(stopped || ticket!==epoch)return;
          busy=false;
          check();
        });
      }
    }
    check();
  });
  // Do not let an automatic placeholder replace the previous tab while
  // the controller is reconnecting. Only a still-focused local tab qualifies.
  function sync(){
    if(stopped)return false;
    const view=read();
    retry(view);
    if(view.hidden)return true;
    const tab=view.state.panes.find(p=>p.key===view.state.focused);
    const local=tab?.local && !tab.retired && !tab.pending && !tab.draft && tab.sessionId && !view.panel && !view.state.inView;
    if(pending){
      if(local && pending.key===tab.key && pending.sessionId===tab.sessionId &&
          pending.target===tab.target && pending.workspaceId===tab.workspaceId &&
          view.interaction===pending.interaction){
        if(!connected() || busy)return true;
        const status=localStatus(view,pending);
        if(status==='wait')return true;
        if(status==='open' && view.current!==pending.sessionId){
          if(confirm && pending.verified===undefined){
            const saved=pending,ticket=epoch;
            busy=true;
            Promise.resolve().then(()=>confirm(saved)).catch(()=>false).then(ok=>{
              if(stopped || ticket!==epoch)return;
              busy=false;
              saved.verified=ok===true;
              check();
            });
            return true;
          }
          if(pending.verified===false){pending=undefined;return false}
          const id=pending.sessionId;
          pending=undefined;
          open(id);
          return true;
        }
      }
      pending=undefined;
    }
    selected=connected() && local && view.current===tab.sessionId && localStatus(view,tab)==='open'
      ? {key:tab.key,target:tab.target,sessionId:tab.sessionId,workspaceId:tab.workspaceId,interaction:view.interaction}
      : undefined;
    return false;
  }
  return {sync,status:tab=>connected()?localStatus(read(),tab):'wait',
    stop(){stopped=true;clear();off?.()}};
}
