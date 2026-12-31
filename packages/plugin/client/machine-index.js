import { scanIdle, archiveSelection } from '../src/idle-archive.mjs';
import { createRegistryFilter } from './api.js';

// Only session metadata belongs in this index. Every route is scoped to the
// connection instance that supplied it, including when loading older pages.
const PARALLEL = 4;
const MAX_PAGES = 10;
const MAX_ROWS = 2000;
const latest = (a, b) => b.updatedAt - a.updatedAt;
const empty = () => ({ devices: null, groups: [], rows: [], loading: false, error: null });
const group = (peer, error = null) => ({ peer, workspaces: [], rows: [], next: null, loading: !error, error });
const failure = e => /^[A-Z_]{2,40}$/.test(e?.code) ? e.code : 'UNAVAILABLE';

export const archiveKey = row => JSON.stringify([row.peer.id,row.peer.instance,row.workspaceId,row.id]);
export const canArchive = row => row.manageable && !row.archived;

export function createMachineIndex(call) {
  const registry = createRegistryFilter();
  let filter='active', state = {...empty(),filter}, epoch = 0, discovering = false;
  const pending=new Set();
  const sources=new WeakMap(), undoable=new WeakSet();
  const listeners = new Set();
  const cursors = new Map();
  function publish(snapshot) {
    state = {...snapshot,filter};
    for (const listener of listeners) listener();
  }
  function update(devices, groups) {
    publish({ devices, groups, rows: groups.flatMap(g => g.rows).sort(latest),
      loading: groups.some(g => g.loading), error: null });
  }
  function replace(item) {
    update(state.devices, state.groups.map(g => g.peer.id === item.peer.id ? item : g));
  }

  async function load(ticket, item, append) {
    const { peer } = item;
    const current = () => ticket === epoch && state.devices?.peers.includes(peer);
    if (!current()) return;
    const route = { target: peer.id, instance: peer.instance };
    const local = peer.id === state.devices.self;
    try {
      // A single workspace does not imply a grant to view the whole host.
      // Carry the negotiated scope alongside its cursor for subsequent pages.
      const catalog = append ? item : local ? state.devices : await call({ op: 'catalog', ...route });
      if (!current()) return;
      const { workspaces, idlePulse } = catalog;
      const all = !local && catalog.all === true;
      if (!local && !all && (workspaces.length !== 1 || !workspaces[0].id)) {
        cursors.delete(peer.id);
        replace(group(peer, 'DENIED'));
        return;
      }
      const names = new Map(workspaces.filter(w => w?.id).map(w => [w.id, w.name || w.id]));
      if (all && !names.size) {
        cursors.delete(peer.id);
        replace({ ...group(peer), all, idlePulse, loading: false });
        return;
      }
      // Blank standby needs a fresh catalog, not every page of the list.
      // Keep the list busy and never carry rows outside the current scope.
      if (!append && !local && peer.native && peer.mutual && names.size) {
        replace({...item, workspaces, all, catalogReady:true,
          rows:item.rows.filter(r=>names.has(r.workspaceId))});
        if (!current()) return;
      }
      const request = local ? { op: 'localList' } : all
        ? { op: 'list', all: true } : { op: 'list', workspaceId: workspaces[0].id };
      if(filter!=='active' && (local || peer.native))request.filter=filter;
      const seen = new Set(append ? cursors.get(peer.id) : []);
      const rows = new Map(append ? item.rows.map(r => [r.id, r]) : []);
      let next = append ? item.next : null;
      // Re-read up to the old depth rather than retaining rows that may now
      // be archived or outside the granted workspace.
      const depth = Math.min(MAX_ROWS, item.rows.length);
      do {
        if (next) seen.add(next);
        const query = { ...route, ...request, page: true, ...(next ? { after: next } : {}) };
        let result;
        try { result = await call(query); }
        catch (e) {
          // During native recovery a lost owner list hides the other local
          // tabs until the next poll. Retry only the initial metadata page.
          if (!local || append || next || !current() ||
              !['UNAVAILABLE','HOST_UNAVAILABLE','HOST_TIMEOUT','TIMEOUT'].includes(failure(e))) throw e;
          await new Promise(resolve => setTimeout(resolve, 300));
          if (!current()) return;
          if (globalThis.document?.hidden) throw e;
          result = await call(query);
        }
        if (!current()) return;
        const page = Array.isArray(result) ? { items: result } : result;
        for (const entry of page.items) {
          const { id, workspaceId, title, updatedAt } = entry;
          if (!id || rows.has(id) || !names.has(workspaceId)) continue;
          if ((filter==='archived' && !entry.archived) || (filter==='active' && entry.archived)) continue;
          const row={id, workspaceId, title, updatedAt, peer, workspaceName:names.get(workspaceId)};
          if (entry.manageable && (local || peer.native)) Object.assign(row,{
            manageable:true,archived:!!entry.archived,pinned:!!entry.pinned,pinRank:entry.pinRank,
            unread:entry.unread,completedTurn:entry.completedTurn,
          });
          sources.set(row,state.devices.instance);
          rows.set(id,row);
          if (rows.size >= MAX_ROWS) break;
        }
        next = typeof page.next === 'string' && page.next && !seen.has(page.next) &&
          seen.size + 1 < MAX_PAGES && rows.size < MAX_ROWS ? page.next : null;
      } while (!append && next && rows.size < depth);
      cursors.set(peer.id, seen);
      replace({ peer, workspaces, idlePulse, ...(all ? { all } : {}), rows: [...rows.values()].sort(latest), next, loading: false, error: null });
    } catch (e) {
      if (!current()) return;
      cursors.delete(peer.id);
      replace(group(peer, failure(e)));
    }
  }

  async function refresh() {
    const ticket = ++epoch;
    discovering = true;
    publish({ ...state, discovering:true, loading: true, error: null });
    try {
      const filterDevices = registry.begin();
      const devices = filterDevices(await call({ op: 'devices' }));
      if (ticket !== epoch) return;
      discovering = false;
      cursors.clear();
      const sameSource = devices.self === state.devices?.self && devices.instance === state.devices?.instance;
      const old = new Map(sameSource ? state.groups.map(g => [g.peer.id, g]) : []);
      const groups = devices.peers.map(peer => {
        if (!peer.online) return group(peer, 'OFFLINE');
        if (!peer.capable || !peer.instance) return group(peer, 'UNAVAILABLE');
        if (!peer.local && peer.mutual===false) return group(peer,'DENIED');
        const previous = old.get(peer.id);
        return previous && previous.peer.instance === peer.instance && previous.peer.resumeId===peer.resumeId
          ? { ...previous, peer, error: null, loading: true, catalogReady:false } : group(peer);
      });
      update(devices, groups);
      const pending = groups.filter(g => g.loading);
      async function worker() {
        while (ticket === epoch && pending.length) await load(ticket, pending.shift(), false);
      }
      await Promise.all(Array.from({ length: Math.min(PARALLEL, pending.length) }, worker));
    } catch (e) {
      if (ticket !== epoch) return;
      discovering = false;
      cursors.clear();
      publish({ ...empty(), error: failure(e) });
    }
  }
  async function more(id) {
    const item = state.groups.find(g => g.peer.id === id);
    if (discovering || !item?.next || item.loading) return;
    const ticket = epoch;
    replace({ ...item, loading: true });
    await load(ticket, item, true);
  }
  function prune(snapshot) {
    const ids = registry.observe(snapshot);
    if (!ids || state.devices?.self !== snapshot.self) return;
    const peers = state.devices.peers.filter(p => ids.has(p.id));
    if (peers.length === state.devices.peers.length) return;
    const groups = state.groups.filter(g => ids.has(g.peer.id));
    for (const id of cursors.keys()) if (!ids.has(id)) cursors.delete(id);
    update({ ...state.devices, peers }, groups);
  }
  function clear() {
    epoch++;
    discovering = false;
    cursors.clear();
    publish(empty());
  }
  async function setFilter(value) {
    if(!['active','all','archived'].includes(value) || filter===value)return;
    filter=value;
    clear();
    await refresh();
  }
  async function write(row,action,title,refreshAfter) {
    const current=state.rows.find(r=>r.peer.id===row.peer.id && r.peer.instance===row.peer.instance &&
      r.workspaceId===row.workspaceId && r.id===row.id);
    const undo=action==='restore' && undoable.has(row) && (!current || (current.manageable && current.archived)) &&
      state.groups.some(g=>g.peer.id===row.peer.id && g.peer.instance===row.peer.instance && !g.error);
    if (!sources.has(row) || sources.get(row)!==state.devices?.instance ||
        (!undo && (!current?.manageable || current.archived!==row.archived || current.pinned!==row.pinned))) {
      throw Object.assign(new Error('OFFLINE'),{code:'OFFLINE'});
    }
    const key=JSON.stringify([row.peer.id,row.peer.instance,row.id]);
    if (pending.has(key))throw Object.assign(new Error('BUSY'),{code:'BUSY'});
    pending.add(key);
    try {
      const requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
      const result=await call({op:'organize',requestId,action,target:row.peer.id,instance:row.peer.instance,
        workspaceId:row.workspaceId,sessionId:row.id,...(action==='rename'?{title}:{}),
        ...(action==='read'?{throughTurn:row.completedTurn}:{})});
      if (result?.ok!==true)throw new Error('HOST_ERROR');
      if(action==='archive')undoable.add(row);
      if(action==='restore')undoable.delete(row);
      if (refreshAfter && state.devices?.instance===sources.get(row)) {
        // The new copy is active even when the original is archived.
        if (action==='fork' && result.sessionId && row.archived && filter==='archived') await setFilter('all');
        else await refresh();
      }
      return result;
    } finally {pending.delete(key)}
  }
  const organize=(row,action,title)=>write(row,action,title,true);
  async function archiveMany(rows,onProgress) {
    const batch=new Map(rows.filter(canArchive).map(row=>[archiveKey(row),row]));
    const source=state.devices?.instance;
    const failed=[];
    let done=0;
    // Keep the original route for each write, even if the roster refreshes mid-batch.
    for(const row of batch.values()) {
      try { await write(row,'archive',undefined,false); }
      catch { failed.push(row); }
      onProgress?.(++done);
    }
    if(batch.size && source && state.devices?.instance===source) await refresh();
    return failed;
  }
  return { get: () => state, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    scanIdle:options=>scanIdle(call,options),
    async confirmIdle(report,selected,active,progress){
      const result=await archiveSelection(call,report,selected,active,progress);
      if(active())await refresh();
      return result;
    },
    refresh, more, clear, prune, setFilter, organize, archiveMany };
}
