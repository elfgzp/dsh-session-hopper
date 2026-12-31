// A restart may restore a position. It can never restore a grant or a write.
const valid = id => typeof id === 'string' && /^[A-Za-z0-9_.-]{1,256}$/.test(id);
const route = p => p && valid(p.target) && valid(p.workspaceId) && valid(p.sessionId)
  ? { target:p.target, workspaceId:p.workspaceId, sessionId:p.sessionId } : null;

export function bookmarkKey(relayOrigin, self) {
  try {
    const url = new URL(relayOrigin);
    if (!valid(self) || !['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    return 'dsh-relay.positions.v1.' + JSON.stringify([url.origin, self]);
  } catch { return null; }
}

export function capture(state) {
  const panes = state.visible.slice(0, 2).map(key => state.panes.find(p => p.key === key))
    .filter(p => route(p) && !p.retired && p.blocked !== 'SESSION_NOT_FOUND');
  return panes.length ? { entries:panes.map(route), focus:Math.max(0, panes.findIndex(p => p.key === state.focused)) } : null;
}

export function loadPosition(key, storage) {
  if (!key) return null;
  try {
    const raw = (storage || window.localStorage).getItem(key);
    if (!raw || raw.length > 2048) return null;
    const value = JSON.parse(raw);
    if (!Array.isArray(value?.entries) || ![1,2].includes(value.entries.length)) return null;
    const entries = value.entries.map(route);
    if (entries.some(e => !e) || new Set(entries.map(e => JSON.stringify(e))).size !== entries.length) return null;
    return { entries, focus:value.focus === 1 && entries.length === 2 ? 1 : 0 };
  } catch { return null; }
}

export function savePosition(key, value, storage) {
  if (!key) return;
  try {
    const store = storage || window.localStorage;
    if (!value) store.removeItem(key);
    else store.setItem(key, JSON.stringify({ entries:value.entries.slice(0,2).map(route), focus:value.focus === 1 ? 1 : 0 }));
  } catch { /* Storage may be unavailable. */ }
}

// Pins outlive the selected position, including while the native local chat is open.
// Keep only route identifiers. The live workspace index supplies names and connections.
function pinRoutes(items) {
  const unique=new Map();
  for(const item of items){
    const entry=route(item);
    if(entry)unique.set(JSON.stringify(entry),entry);
    if(unique.size>=100)break;
  }
  return [...unique.values()];
}

export function loadPins(scope,storage) {
  if(!scope)return [];
  try {
    const raw=(storage || window.localStorage).getItem(scope+'.pins');
    if(!raw || raw.length>96*1024)return [];
    const items=JSON.parse(raw);
    return Array.isArray(items) ? pinRoutes(items) : [];
  } catch {return []}
}

export function savePins(scope,panes,storage) {
  if(!scope)return;
  try {
    const store=storage || window.localStorage;
    const pins=pinRoutes(panes);
    if(pins.length)store.setItem(scope+'.pins',JSON.stringify(pins));
    else store.removeItem(scope+'.pins');
  } catch { /* In-memory pinning still works without browser storage. */ }
}

// Separate from the visible split. Neither an instance handle nor a title,
// document, draft, pending operation or grant belongs in browser storage.
const identity=p=>JSON.stringify([p.target,p.workspaceId,p.sessionId]);
const fingerprint=value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
function tabRoutes(items){
  const unique=new Map();
  for(const p of items){
    const entry=route(p);
    if(!entry || p.retired || p.deviceSettings || p.companion ||
       ['DENIED','SESSION_NOT_FOUND','WORKSPACE_NOT_FOUND'].includes(p.blocked))continue;
    if(fingerprint(p.resumeId) && !p.unopened)entry.resumeId=p.resumeId;
    if(p.selected===true)entry.selected=true;
    unique.set(identity(entry),entry);
    if(unique.size>=100)break;
  }
  return [...unique.values()];
}

export function loadTabs(scope,storage){
  if(!scope)return [];
  try{
    const raw=(storage || window.localStorage).getItem(scope+'.tabs');
    if(!raw || raw.length>96*1024)return [];
    const items=JSON.parse(raw);
    return Array.isArray(items) ? tabRoutes(items) : [];
  }catch{return []}
}
function saveTabs(scope,tabs,storage){
  if(!scope)return;
  try{
    const store=storage || window.localStorage;
    if(tabs.length)store.setItem(scope+'.tabs',JSON.stringify(tabRoutes(tabs)));
    else store.removeItem(scope+'.tabs');
  }catch{ /* The desk still works in memory. */ }
}

// One subscriber for the lifetime of this controller, independent of the
// mobile drawer and the main panel. Never rewrite a different window's list
// on a background poll or an initial empty render.
export function trackTabs(desk,scope,self,storage){
  let saved=loadTabs(scope,storage), pins=loadPins(scope,storage);
  let position=loadPosition(scope,storage);
  let first=true,opening=false,merging=false,previousLive=new Set();
  let lastPins='[]',previousTabs;
  function storePosition(next){
    if(JSON.stringify(position)===JSON.stringify(next))return;
    position=next;
    savePosition(scope,next,storage);
  }
  function persist(){
    const s=desk.get();
    if(opening && (s.inView===false || s.inView && !s.restoring || s.error || s.problem))opening=false;
    if(!scope || merging || s.devices?.self!==self)return;
    if(opening && !s.panes.length)return;
    if(!s.panes.length && !previousLive.size)return;
    const current=s.panes.find(p=>p.key===s.focused);
    const local=!s.inView && current?.local;
    const live=tabRoutes(s.panes);
    const byId=new Map(live.map(p=>[identity(p),p]));
    const closed=p=>previousLive.has(identity(p)) && !byId.has(identity(p));
    const cleared=!s.panes.length && s.empty;
    if(local || cleared || position?.entries.some(closed))storePosition(null);
    if(s.inView && !s.preferences && !s.switchLayout && !s.preview && !s.problem && !s.rechecking){
      const visible=capture(s);
      if(visible && visible.entries.every(p=>byId.has(identity(p))))storePosition(visible);
    }
    if(local && byId.has(identity(current)))byId.get(identity(current)).selected=true;
    const signature=JSON.stringify(live);
    if(signature!==previousTabs){
      // Preserve offline entries while a sibling is restored. Only remove
      // tabs that were actually open here and have since been closed.
      const next=[];
      for(const p of saved){
        const id=identity(p);
        if(byId.has(id)){
          next.push(byId.get(id));
          byId.delete(id);
        }else if(!previousLive.has(id) && !cleared)next.push(p);
      }
      saved=next.concat([...byId.values()]);
      previousTabs=signature;
      saveTabs(scope,saved,storage);
    }
    const pinned=pinRoutes(s.pinnedKeys.map(key=>s.panes.find(p=>p.key===key)));
    const pinSignature=JSON.stringify(pinned);
    if(lastPins!==pinSignature || cleared){
      lastPins=pinSignature;
      const remaining=new Set(pinned.map(identity));
      pins=cleared ? [] : pinRoutes([...pins.filter(p=>remaining.has(identity(p)) ||
        !previousLive.has(identity(p)) && !live.some(t=>identity(t)===identity(p))),...pinned]);
      savePins(scope,pins,storage);
    }
    previousLive=new Set(live.map(identity));
  }
  function prune(ids){
    pruneBookmarks(scope,ids,storage);
    saved=saved.filter(p=>ids.has(p.target));
    pins=pins.filter(p=>ids.has(p.target));
    if(position?.entries.some(p=>!ids.has(p.target)))position=loadPosition(scope,storage);
  }
  function restore(snap,cancelled,open,openLocal,localStatus){
    if(!scope || snap.discovering || snap.error || snap.devices?.self!==self || !snap.devices.instance)return;
    const s=desk.get();
    // Only the visible selection can proceed during a partial refresh.
    // Wait for both sides of a split. Merge background tabs once at the end.
    if(snap.loading && (!first || cancelled || !position || s.inView || s.panes.length ||
       !snap.groups.some(g=>g.loading) ||
       position.entries.some(p=>!snap.groups.some(g=>g.peer.id===p.target && !g.loading))))return;
    if(opening && !s.panes.length && !s.error && !s.problem)return;
    opening=false;
    // A reused device name must not inherit the previous pairing. Only a
    // live registration can prove a mismatch. Keep an offline link pending.
    const replaced=new Set(saved.filter(p=>{
      const d=snap.devices.peers.find(d=>d.id===p.target);
      return p.resumeId && d?.online && d.capable && p.resumeId!==d.resumeId;
    }).map(p=>p.target));
    if(replaced.size){
      saved=saved.filter(p=>!replaced.has(p.target));
      pins=pins.filter(p=>!replaced.has(p.target));
      saveTabs(scope,saved,storage);
      savePins(scope,pins,storage);
      if(position?.entries.some(p=>replaced.has(p.target))){
        storePosition(null);
      }
    }
    if(first && !cancelled && !position && !s.inView && !s.panes.length){
      const local=saved.find(p=>p.target===self && p.selected);
      if(local){
        const here=snap.groups.find(g=>g.peer.local && g.peer.id===self && g.peer.instance===snap.devices.instance);
        const status=localStatus ? localStatus(local) :
          here?.error || !here ? 'wait' : snap.rows.some(r=>r.peer.local && r.peer.id===self &&
            r.peer.instance===snap.devices.instance && !r.archived && r.workspaceId===local.workspaceId &&
            r.id===local.sessionId) ? 'open' : 'skip';
        // An empty or failed page is not proof that a saved local chat is
        // gone. Keep the one-shot choice until the native catalog arrives.
        if(status==='wait')return 'wait';
        first=false;
        if(status==='open' && here)openLocal(local.sessionId);
      }
    }
    if(first){
      first=false;
      if(!cancelled && !s.inView && !s.panes.length){
        const primary=position?.entries[position.focus];
        const ready=snap.loading ? {...snap,loading:false} : snap;
        const resume=resolvePosition(position,ready,self) ||
          (primary && position.entries.length===2 && resolvePosition({entries:[primary],focus:0},ready,self));
        if(resume){
          // Use only live metadata from this exact registration. The native
          // child still checks membership, archive state and the composer.
          for(const entry of resume.entries){
            const group=snap.groups.find(g=>g.peer.id===entry.target);
            const peer=group.peer;
            if(!peer.native || peer.local || !peer.mutual || !fingerprint(peer.resumeId))continue;
            entry.resumeId=peer.resumeId;
            const row=group.rows?.find(r=>(snap.filter==='active' ? !r.archived : r.archived===false) && r.peer.id===entry.target &&
              r.peer.instance===entry.instance && r.peer.resumeId===peer.resumeId &&
              r.workspaceId===entry.workspaceId && r.id===entry.sessionId);
            if(row)entry.indexed={title:row.title};
          }
          opening=true;
          open(resume);
          return;
        }
      }
    }
    if(snap.loading || (!saved.length && !pins.length))return;
    merging=true;
    try{desk.restorePins(pins,snap,saved)}
    finally{merging=false}
    persist();
  }
  return {scope,restore,prune,stop:desk.subscribe(persist)};
}

// Include pins that were saved but never restored (e.g. an offline device).
export function pruneBookmarks(scope, ids, storage) {
  const keep = entry => ids.has(entry.target);
  const tabs = loadTabs(scope, storage);
  if (!tabs.every(keep)) saveTabs(scope,tabs.filter(keep),storage);
  const pins = loadPins(scope, storage);
  if (!pins.every(keep)) savePins(scope, pins.filter(keep), storage);
  const position = loadPosition(scope, storage);
  if (!position || position.entries.every(keep)) return;
  const entries = position.entries.filter(keep);
  // A split has at most two panes, so at most one survives a removal.
  savePosition(scope, entries.length ? {entries, focus:0} : null, storage);
}

// Workspace membership, not a page of titles, gates the host's exact read.
export function resolvePosition(position, index, self) {
  if (!position || index.loading || index.error || index.devices?.self !== self || !index.devices.instance) return null;
  const entries = [];
  for (const item of position.entries) {
    const group = index.groups.find(g => g.peer.id === item.target);
    if (!group || group.error || group.loading || !group.peer.online || !group.peer.capable || !group.peer.instance ||
        !group.workspaces.some(w => w.id === item.workspaceId)) return null;
    entries.push({ ...item, instance:group.peer.instance });
  }
  return { self, instance:index.devices.instance, entries, focus:position.focus };
}
