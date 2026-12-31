import * as React from 'react';
import { createRegistryFilter } from './api.js';
import {SessionTabs,tabCss,shouldCloseTab} from './session-tabs.jsx';
import {bindFixedFrame, createNativeWarmup, createRetainedViews, nativePage} from './native-warm.js';
import {deviceColors} from './device-colors.js';
import {blankWorkspaceChip, workspaceLabelMatches} from './native-child.js';

const failure = e => /^[A-Z_]{2,40}$/.test(e?.code) ? e.code : 'UNAVAILABLE';
const blocked = code => ['DENIED', 'OFFLINE', 'UNAVAILABLE', 'NOT_FOUND', 'HOST_UNAVAILABLE', 'SESSION_NOT_FOUND', 'WORKSPACE_NOT_FOUND'].includes(code);
const transient = code => ['OFFLINE','UNAVAILABLE','HOST_UNAVAILABLE','HOST_TIMEOUT','TIMEOUT',
  'CATALOG_TIMEOUT','COMPOSER_TIMEOUT','OPEN_TIMEOUT','PAGE_TIMEOUT','PAGE_FAILED'].includes(code);
// Never recreate a blank, transfer a draft or replay an operation. Local
// split panes use the current owner identity, not a remote pairing.
const resumable = p => p.native && !p.deviceSettings && !p.retired && p.sessionId &&
  p.workspaceId && !p.pending && !p.draft && (p.local ? !p.workspaceChoices && !p.resumeId : !!p.resumeId);
const owner = (d,devices) => d.local===true && d.id===devices.self && d.instance===devices.instance;
const sameRegistration = (p,d,devices) => p.local ? owner(d,devices) :
  !d.local && d.native && d.mutual===true && d.resumeId===p.resumeId;
const reconnecting = p => resumable(p) && transient(p.blocked);
const pauseReason = (p,reason) => p.blocked && p.blocked!=='HIDDEN' && !transient(p.blocked) ? p.blocked : reason;
const address = ({ target, instance, workspaceId }) => ({ target, instance, workspaceId });
const sameDevice = (a, b) => a.target === b.target && a.instance === b.instance;
const sameWorkspace = (a, b) => sameDevice(a, b) && a.workspaceId === b.workspaceId;
function requestId() {
  if (globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
}

// Each pane owns its route, draft and outstanding write. The sidebar selection never
// decides where an open pane sends a message. Only a separate route bookmark is persisted.
export function createSessionDesk(call, navigate) {
  const registry = createRegistryFilter();
  const warmup = createNativeWarmup();
  const retained = createRetainedViews();
  const listeners = new Set();
  const emptyPages = () => ({ sessions: [], cursors: new Set(), next: null, loadingMore: false, refreshing: false, moreError: null });
  let state = { devices: null, panes: [], pinnedKeys: [], ...emptyPages(), workspaces: [], visible: [], selection: null };
  let active = false, clock = 0, sequence = 0, scan = 0, selection = 0, listing = 0;
  const reads = new Map();
  const writes = new Map();
  let recent=[], closing;
  let intent=0;
  const update = fields => {
    state = { ...state, ...fields };
    if (fields.visible?.length || fields.inView === false) state.switchLayout = null;
    if (fields.panes) {
      const keys = new Set(state.panes.map(p => p.key));
      recent=recent.filter(key=>keys.has(key));
      const pinnedKeys=state.pinnedKeys.filter(key=>keys.has(key));
      if(pinnedKeys.length!==state.pinnedKeys.length)state={...state,pinnedKeys};
    }
    if (fields.focused) recent=[fields.focused,...recent.filter(k=>k!==fields.focused)];
    listeners.forEach(fn => fn());
  };
  const pane = key => state.panes.find(p => p.key === key);
  const patch = (key, fields) => update({ panes: state.panes.map(p => p.key === key ? { ...p, ...fields } : p) });
  const peer = id => state.devices?.peers.find(d => d.id === id);
  function unavailable(route) {
    const d = peer(route.target);
    if (!d?.online || !d.instance) return 'OFFLINE';
    if (route.local && !owner(d,state.devices)) return 'DENIED';
    if (route.resumeId && (route.resumeId!==d.resumeId || !d.mutual || d.local)) return 'DENIED';
    if (d.instance !== route.instance) return 'OFFLINE';
    if (route.deviceSettings && (d.local || !d.native || d.mutual!==true)) return 'DENIED';
    if (!d.capable || (route.native && !route.local && !d.native)) return 'UNAVAILABLE';
    if (!d.local && (d.mutual === false || (d.pairing && !d.mutual))) return 'DENIED';
    return null;
  }
  const enabled = route => active && !state.problem && !unavailable(route);

  // Invalidate any reads started before revocation, including reads in a second pane.
  function lock(route, reason) {
    warmup.drop(route.target);
    retained.dropTarget(route.target);
    if (reason === 'SESSION_NOT_FOUND' && route.key) {
      reads.delete(route.key);
      writes.delete(route.key);
      patch(route.key, { title: '', messages: [], blocked: reason, busy: false, loading: false });
      if (state.selection && sameWorkspace(route, state.selection)) {
        update({ sessions: state.sessions.filter(row => row.id !== route.sessionId) });
      }
      return;
    }
    const fields = {};
    if (state.selection && sameDevice(state.selection, route)) {
      selection++; listing++;
      Object.assign(fields, { ...emptyPages(), workspaces: [], loading: false, error: reason });
    }
    fields.panes = state.panes.map(p => {
      if (!sameDevice(p, route)) return p;
      reads.delete(p.key);
      return { ...p, title: '', workspace: '', messages: [], busy: false, loading: false, blocked: pauseReason(p,reason) };
    });
    update(fields);
  }
  // Also runs from the global relay poll while the desk is parked. Only
  // subtract missing registrations here, never rebind a draft to a new link.
  function prune(snapshot) {
    const previous = state.devices;
    const ids = registry.observe(snapshot);
    if (!ids || previous?.self !== snapshot.self) return;
    const peers = previous.peers.filter(d => ids.has(d.id));
    const removed = new Set(state.panes.filter(p => !ids.has(p.target)).map(p => p.key));
    const deselect = state.selection && !ids.has(state.selection.target);
    if (!removed.size && !deselect && peers.length === previous.peers.length) return;
    const devices = { ...previous, peers };
    warmup.check(devices);
    retained.check(devices);
    for (const key of removed) {
      reads.delete(key);
      writes.delete(key);
    }
    const fields = { devices };
    if (deselect) {
      selection++; listing++;
      Object.assign(fields, emptyPages(), { selection:null, workspaces:[], loading:false, error:null, indexed:false });
    }
    if (removed.size) {
      fields.panes = state.panes.filter(p => !removed.has(p.key));
      fields.visible = state.visible.filter(key => !removed.has(key));
      if (removed.has(state.focused)) fields.focused = fields.visible[0];
      fields.atLimit = false;
    }
    update(fields);
  }
  async function recoverRoster(ticket) {
    // A transport drop can reject every outstanding RPC in both drawers
    // at once. Hide the desk before retrying the read. Never retry a write
    // or use a cached grant. Stop waiting even if the transport stays down.
    update({rechecking:true});
    await new Promise(resolve=>setTimeout(resolve,300));
    if(ticket!==scan || !active)return;
    return call({op:'devices'});
  }
  const interrupted=e=>!e?.code && !state.rechecking && state.devices && !state.problem &&
    state.panes.some(p=>resumable(p) && !p.blocked);
  async function sync(started, filterDevices = registry.begin(), recover=false, destination) {
    if (!active) return;
    const ticket = ++scan;
    let deadline;
    const bounded=promise=>Promise.race([promise,new Promise((_,reject)=>{
      clearTimeout(deadline);
      deadline=setTimeout(()=>reject(Object.assign(new Error('TIMEOUT'),{code:'TIMEOUT'})),10000);
    })]);
    try {
      let roster;
      try {
        const read=recover ? recoverRoster(ticket) : started ?? call({op:'devices'});
        roster=await (state.rechecking ? bounded(read) : read);
      }
      catch(e) {
        if(ticket!==scan || !active)return;
        // Only a dropped read with no application result. An explicit
        // denial or a second failure closes normally.
        if(!interrupted(e))throw e;
        roster=await bounded(recoverRoster(ticket));
      }
      if (ticket !== scan || !active) return;
      const devices = filterDevices(roster);
      if (ticket !== scan || !active) return;
      warmup.check(devices);
      retained.check(devices);
      prune(devices);
      const previous = state.devices;
      if (previous && (previous.self !== devices.self || previous.instance !== devices.instance)) {
        // Do not rebind open drafts to another connection.
        reads.clear(); writes.clear();
        selection++; listing++;
        const panes = previous.self === devices.self ? state.panes.map(p => ({
          ...p, title: '', workspace: '', messages: [], blocked: pauseReason(p,'OFFLINE'), retired: !resumable(p), pending: false, busy: false, loading: false,
        })) : [];
        update({ devices, problem: null, rechecking:false, panes, visible: panes.length ? state.visible : [], selection: null, loading: false,
          ...emptyPages(), workspaces: [], error: 'OFFLINE' });
        return;
      }
      update({ devices, problem: null });
      for (const route of [state.selection, ...state.panes]) {
        if (route && !enabled(route)) lock(route, unavailable(route));
      }
      if(state.rechecking){
        for(const p of state.panes){
          if(p.native && !p.local && !p.retired && !p.blocked && !p.resumeId)lock(p,'DENIED');
        }
        const checked=await bounded(verifyNative(true,destination));
        if(ticket===scan && active){
          update({rechecking:false});
          return checked;
        }
      }
    } catch (e) {
      if (ticket !== scan || !active) return;
      warmup.clear();
      retained.clear();
      update({ problem: failure(e) });
      for (const route of [state.selection, ...state.panes]) if (route) lock(route, failure(e));
      if(state.rechecking)update({rechecking:false});
    } finally {
      clearTimeout(deadline);
    }
  }
  async function list(workspaceId, background = false, after = null) {
    const current = state.selection;
    if (!current || !enabled(current) || !state.workspaces.some(w => w.id === workspaceId)) return;
    if (background && (state.loading || state.loadingMore || state.refreshing || current.workspaceId !== workspaceId)) return;
    if (after && (state.loadingMore || state.loading || state.next !== after || current.workspaceId !== workspaceId)) return;
    const ticket = ++listing;
    const route = { ...current, workspaceId };
    if (after) update({ loadingMore: true, refreshing: false, moreError: null });
    else if (background) update({ refreshing: true });
    else update({ ...emptyPages(), selection: route, loading: true, error: null });
    try {
      const result = await call({ op: 'list', ...route, page: true, ...(after ? { after } : {}) });
      if (ticket !== listing || !enabled(route)) return;
      const page = Array.isArray(result) ? { items: result, next: null } : result;
      const rows = page.items.filter(s => s.workspaceId === workspaceId);
      // Poll just the head. Retain the tail and its cursor after an explicit page load.
      const keepTail = background && state.cursors.size > 0;
      const all = after ? [...state.sessions, ...rows] : keepTail ? [...rows, ...state.sessions] : rows;
      const unique = new Map();
      for (const item of all) if (!unique.has(item.id)) unique.set(item.id, item);
      const cursors = new Set(state.cursors);
      if (after) cursors.add(after);
      const next = keepTail ? state.next : page.next;
      update({ loading: false, refreshing: false, loadingMore: false, error: null, moreError: null,
        sessions: [...unique.values()], cursors,
        next: typeof next === 'string' && next && !cursors.has(next) ? next : null });
    } catch (e) {
      if (ticket !== listing || !active) return;
      if (blocked(failure(e))) lock(route, failure(e));
      else if (after || background) update({ loadingMore: false, refreshing: false, moreError: failure(e) });
      else update({ loading: false, error: failure(e) });
    }
  }
  function more() {
    if (state.next && state.selection) return list(state.selection.workspaceId, false, state.next);
  }
  async function select(id, preferred, indexed = false, pendingCatalog) {
    const d = peer(id);
    if (!d) return;
    const route = { target: id, instance: d.instance };
    const ticket = ++selection;
    listing++;
    update({ selection: route, ...emptyPages(), workspaces: [], loading: false, error: null });
    if (!enabled(route)) return lock(route, unavailable(route));
    update({ loading: true });
    try {
      const catalog = pendingCatalog && await pendingCatalog;
      if (catalog?.error) throw catalog.error;
      const { workspaces, all } = catalog ? catalog.result : await call({ op: 'catalog', ...route });
      if (ticket !== selection || !enabled(route)) return;
      const first = workspaces.find(w => w.id === preferred) ?? workspaces[0];
      if (!first) return lock(route, all === true ? 'WORKSPACE_NOT_FOUND' : 'DENIED');
      // The desktop index already renders the rows. The target's native
      // UI checks the requested session against its own workspace store.
      if (indexed && d.native && !d.local) {
        if (first.id !== preferred) return lock(route,'DENIED');
        update({workspaces, selection:{...route,workspaceId:first.id},loading:false,indexed:true});
      } else {
        update({ workspaces, indexed:false });
        await list(first.id);
      }
      if (ticket !== selection || state.error || !enabled(route)) return;
      for (const p of state.panes) {
        const w = workspaces.find(w => w.id === p.workspaceId);
        if (!state.preview && !p.retired && state.visible.includes(p.key) && sameDevice(p, route) && w && p.blocked && p.blocked !== 'SESSION_NOT_FOUND') {
          patch(p.key, { blocked: null, error: null, workspace: w.name });
          void refresh(p.key);
        }
      }
    } catch (e) {
      if (ticket === selection && active) lock(route, failure(e));
    }
  }
  const checking = new Set();
  function postpone(p,reason) {
    const retries=(p.retries || 0)+1;
    patch(p.key,{blocked:reason,retries,retryAt:Date.now()+Math.min(30000,1200*2**Math.min(retries,5)),
      title:'',workspace:'',messages:[],busy:false,loading:false});
  }
  function nativeInterrupted(route,reason) {
    const p=pane(route.key);
    if(!p || p.blocked || p.generation!==route.generation || !sameDevice(p,route) || !resumable(p))return false;
    if(!transient(reason) && !['DENIED','PAGE_DENIED','SESSION_NOT_FOUND','WORKSPACE_NOT_FOUND'].includes(reason))return false;
    retained.drop(p.key);
    postpone(p,reason);
    return true;
  }
  // Called after fresh discovery. A registration identifies the paired machines
  // across socket changes, but grants no access. Recheck the catalog, then let
  // the native child verify the exact session and composer before revealing it.
  async function reconnect(manualKey) {
    if(!active || state.problem || state.preferences || state.preview)return;
    const ticket=clock, source=state.devices?.instance;
    const catalogs=new Map();
    await Promise.all(state.visible.map(async key=>{
      const p=pane(key);
      if(!p || !reconnecting(p) || checking.has(key) ||
          (manualKey ? key!==manualKey : p.retryAt>Date.now()))return;
      const d=peer(p.target);
      if(!d?.online || !d.instance || !d.capable)return;
      if(!sameRegistration(p,d,state.devices))return patch(key,{blocked:'DENIED'});
      const current=()=>{
        const tab=pane(key), live=peer(p.target);
        return active && clock===ticket && !state.preferences && !state.problem && source===state.devices?.instance &&
          state.visible.includes(key) && tab && reconnecting(tab) && tab.generation===p.generation &&
          sameWorkspace(tab,p) && tab.sessionId===p.sessionId && tab.resumeId===p.resumeId &&
          live?.instance===d.instance && live.capable && live.online && sameRegistration(p,live,state.devices);
      };
      checking.add(key);
      try {
        if(!catalogs.has(d.id))catalogs.set(d.id,call({op:'catalog',target:d.id,instance:d.instance}));
        const {workspaces}=await catalogs.get(d.id);
        if(!current())return;
        const workspace=workspaces.find(w=>w.id===p.workspaceId);
        if(!workspace)return patch(key,{blocked:'DENIED'});
        if(state.panes.some(q=>q.key!==key && !q.retired && !q.blocked && q.target===p.target &&
            q.workspaceId===p.workspaceId && q.sessionId===p.sessionId))return patch(key,{blocked:'SESSION_NOT_FOUND'});
        patch(key,{instance:d.instance,generation:(p.generation||0)+1,name:d.name,workspace:workspace.name,
          workspaceChoices:p.workspaceChoices ? workspaces : undefined,blocked:null,error:null,retryAt:0});
      } catch(e) {
        if(current())postpone(p,failure(e));
      } finally {checking.delete(key)}
    }));
  }
  async function verifyNative(recovering=false,destination) {
    const ticket=clock, roster=scan;
    const current=()=>active && roster===scan && (recovering ? state.rechecking : ticket===clock);
    const hosts=new Map(state.panes.filter(p=>p.native && !p.local && !p.blocked && enabled(p)).map(p=>[p.target,p]));
    // Only this click can consume the fresh check. Include a new destination
    // in the same bounded pass, even if it doesn't have an editor yet.
    let checked;
    if(destination && enabled(destination))hosts.set(destination.target,destination);
    await Promise.all([...hosts.values()].map(async p=>{
      try {
        const result=await call({op:'catalog',target:p.target,instance:p.instance});
        const {workspaces,all}=result;
        if(p===destination && current())checked={result};
        if(current() && state.panes.some(x=>!x.blocked && !x.retired && sameDevice(x,p) &&
          (x.deviceSettings ? all!==true : !workspaces.some(w=>w.id===x.workspaceId))))lock(p,'DENIED');
      }
      catch(e) {
        if(!current())return;
        if(p===destination)checked={error:e};
        if(!recovering && interrupted(e))return sync(undefined,registry.begin(),true);
        if(recovering || blocked(failure(e)))lock(p,failure(e));
      }
    }));
    return checked;
  }
  async function refresh(key) {
    const p = pane(key);
    if (p?.native || !p?.sessionId || p.blocked || p.pending || !enabled(p) || reads.has(key)) return;
    const ticket = ++sequence;
    reads.set(key, ticket);
    try {
      const result = await call({ op: 'read', ...address(p), sessionId: p.sessionId });
      if (reads.get(key) !== ticket || !enabled(p)) return;
      if (result.id !== p.sessionId || result.workspaceId !== p.workspaceId) return lock(p, 'DENIED');
      patch(key, { title: result.title, messages: result.messages, truncated: !!result.truncated, busy: !!result.busy, loading: false, readError: null });
    } catch (e) {
      if (reads.get(key) !== ticket || !active) return;
      if (blocked(failure(e))) lock(p, failure(e));
      else patch(key, { readError: failure(e), loading: false });
    } finally {
      if (reads.get(key) === ticket) reads.delete(key);
    }
  }
  function focus(key,split=false) {
    if(!pane(key))return;
    const layout=state.switchLayout ?? state;
    const before=layout.visible.filter(k=>pane(k) && !pane(k).retired);
    const previous=before.includes(layout.focused) ? layout.focused : before[0];
    const visible = before.includes(key) ? before :
      split && previous && previous!==key && pane(previous) ? [previous,key] :
      before.length===2 ? before.map(k=>k===previous?key:k) : [key];
    const panes = state.panes.map(p => {
      if (p.native || visible.includes(p.key) || p.blocked) return p;
      reads.delete(p.key);
      return { ...p, messages: [], title: '', workspace: '', busy: false, blocked: 'HIDDEN' };
    });
    update({ panes, visible, focused: key, empty:false });
    return resume(key);
  }
  async function show(row, indexed = false, split = false) {
    const route = state.selection;
    if (!route || !enabled(route) || state.error || state.loading || !route.workspaceId) return;
    if (row && ((!indexed && !state.sessions.some(r => r.id === row.id)) || row.workspaceId !== route.workspaceId)) return;
    const found = state.panes.find(p => !p.retired && sameWorkspace(p, route) && p.sessionId === row?.id);
    if (found) {
      if(row?.title && !found.blocked && found.title!==row.title)patch(found.key,{title:row.title});
      return focus(found.key,split);
    }
    const key = String(++sequence);
    const machine=peer(route.target);
    const native=!!(machine.native || machine.local);
    // Each live frame owns an independent DSH runtime and may have unsent
    // drafts, uploads or plugin dialogs. Never evict one behind the user.
    const layout=state.switchLayout ?? state;
    if (native && state.panes.filter(p=>p.native && !p.retired && (!p.local || layout.visible.includes(p.key))).length>=6) {
      update({atLimit:true});
      return;
    }
    const item = { ...route, key, native, resumeId:machine.resumeId, local:!!machine.local, title: row?.title, sessionId: row?.id, loading: !!row && !native,
      name: peer(route.target).name, workspace: state.workspaces.find(w => w.id === route.workspaceId)?.name,
      // A second pane may point at another host. Never borrow its catalog.
      workspaceChoices:native && !row ? state.workspaces : undefined,
      messages: [], draft: '' };
    // On touch WebViews without moveBefore, promote the last, hidden
    // React slot in place. Moving an iframe through append() reloads it.
    const promote=native && !item.local && warmup.inPlace(item);
    if(promote)item.runtimeKey='reserve-'+(state.reserveId??0);
    update({ panes: [...state.panes, item], ...(promote?{reserveId:(state.reserveId??0)+1}:{}) });
    return focus(key,split);
  }
  // Local tabs are references to the top-level DSH selection. They need an
  // embedded runtime only while explicitly displayed alongside another tab.
  function rememberLocal(devices,{sessionId,workspaceId,title}) {
    const here=devices?.peers.find(d=>owner(d,devices));
    if(active || !here?.instance || !sessionId || !workspaceId)return;
    const route={target:here.id,instance:here.instance,workspaceId};
    // Reuse the tab key for a confirmed local selection after a restart.
    // The next sync still has to invalidate the other connection's panes.
    const prior=state.panes.find(p=>p.local && !p.retired && p.target===here.id && p.sessionId===sessionId &&
      (p.instance===here.instance || p.workspaceId===workspaceId));
    if(prior?.workspaceId===workspaceId && title===undefined)title=prior.title;
    if(prior && prior.instance===here.instance && state.focused===prior.key && title===prior.title &&
        workspaceId===prior.workspaceId && !state.visible.length)return;
    const tab={...route,key:prior?.key ?? String(++sequence),name:here.name,sessionId,title,local:true,native:true,
      messages:[],draft:'',blocked:'HIDDEN'};
    const panes=prior?state.panes.map(p=>p===prior?tab:p):[...state.panes,tab];
    update({devices:state.devices??devices,panes,visible:[],focused:tab.key,empty:false});
  }
  function activate(key) {
    const tab=pane(key);
    if(!tab)return;
    intent++;
    if(!active || (tab.local && state.visible.length<2 && tab.sessionId && !tab.retired))return navigate?.(tab);
    if(state.preferences)update({preferences:false});
    return focus(key);
  }
  async function split(){
    const key=state.focused;
    const other=recent.find(k=>k!==key && !pane(k)?.retired) ?? state.panes.find(p=>p.key!==key && !p.retired)?.key;
    if(!key || !other)return;
    intent++;
    if(state.visible.length===2){
      update({visible:[key]});
      return activate(key);
    }
    if(!active)return navigate?.(pane(key),other);
    update({visible:[other,key]});
    await resume(other);
  }
  function restorePins(entries,{devices,rows,groups=[],filter},order=[]) {
    if(!devices || (state.devices && (devices.self!==state.devices.self ||
        devices.instance!==state.devices.instance)))return;
    const panes=[...state.panes], pins=new Set(), restored=[];
    const matches=(p,item)=>!p.retired && p.target===item.target &&
      p.workspaceId===item.workspaceId && p.sessionId===item.sessionId;
    for(const entry of [...order,...entries]){
      if(panes.some(p=>matches(p,entry)))continue;
      const row=rows.find(r=>r.id===entry.sessionId &&
        r.peer.id===entry.target && r.workspaceId===entry.workspaceId);
      const group=groups.find(g=>g.peer.id===entry.target);
      const d=devices.peers.find(p=>p.id===entry.target);
      if(row?.archived || group?.error || group?.loading || (entry.resumeId && entry.resumeId!==d?.resumeId))continue;
      if(row ? row.peer.instance!==d?.instance :
         !order.includes(entry) || !(group?.next || filter==='archived') ||
         !group?.workspaces.some(w=>w.id===entry.workspaceId))continue;
      if(!d?.online || !d.capable || !d.instance ||
        (!d.local && (d.mutual===false || (d.pairing && !d.mutual))))continue;
      // Only a previously open, fully indexed tab may be warmed later.
      // A pin alone or a paged-out bookmark is never a reason to read.
      if(d.native && !d.local && panes.filter(p=>p.native && !p.retired && !p.local).length>=6)continue;
      panes.push({key:String(++sequence),target:d.id,instance:d.instance,resumeId:d.resumeId,workspaceId:entry.workspaceId,
        sessionId:entry.sessionId,title:row?.title,name:d.name,native:!!(d.native || d.local),local:!!d.local,
        savedTab:!!(row && entry.resumeId && entry.resumeId===d.resumeId && order.includes(entry)),
        unopened:!entry.resumeId || !order.includes(entry),
        messages:[],draft:'',blocked:'HIDDEN'});
    }
    for(const entry of entries){
      const tab=panes.find(p=>matches(p,entry));
      if(tab && (order.some(p=>matches(p,entry)) || rows.some(r=>!r.archived &&
         r.peer.id===tab.target && r.peer.instance===tab.instance &&
         r.workspaceId===tab.workspaceId && r.id===tab.sessionId)))pins.add(tab.key);
    }
    for(const entry of order){
      const tab=panes.find(p=>matches(p,entry));
      if(tab && !restored.includes(tab))restored.push(tab);
    }
    for(const tab of panes)if(!restored.includes(tab))restored.push(tab);
    for(const key of state.pinnedKeys)pins.add(key);
    const pinnedKeys=[...pins];
    if(restored.length===state.panes.length && restored.every((p,i)=>p===state.panes[i]) &&
        pinnedKeys.length===state.pinnedKeys.length && pinnedKeys.every((k,i)=>state.pinnedKeys[i]===k))return;
    update({devices:state.devices??devices,panes:restored,pinnedKeys});
  }
  function togglePin(key) {
    if (!pane(key)) return;
    const pinned = state.pinnedKeys;
    update({ pinnedKeys: pinned.includes(key) ? pinned.filter(k => k !== key) : [...pinned, key] });
  }
  function close(key,which='one',confirmDraft=()=>true) {
    const order=orderedTabs(state);
    const at=order.findIndex(p=>p.key===key);
    if(at<0)return;
    const remove=order.filter((p,i)=>shouldCloseTab(p,i,at,which));
    if(!remove.length || (remove.some(p=>!p.native && p.draft) && !confirmDraft()))return;
    intent++;
    const keys=new Set(remove.map(p=>p.key));
    const current=pane(state.focused);
    closing=which==='one' && active && !remove[0].blocked && remove[0].native ? remove[0] : undefined;
    for(const k of keys){warmup.cancelPrime(k);retained.drop(k);reads.delete(k);writes.delete(k)}
    const panes=state.panes.filter(p=>!keys.has(p.key));
    const visible=state.visible.filter(k=>!keys.has(k));
    const change=!current || keys.has(current.key);
    const focused=change ? visible[0] ?? recent.find(k=>!keys.has(k)) ?? panes[0]?.key : current.key;
    const next=panes.find(p=>p.key===focused);
    const leave=change && (!active || (next?.local && next.sessionId && !next.retired));
    if(!leave && !visible.length && focused && active)visible.push(focused);
    if(!panes.length){clock++;selection++;listing++;warmup.clear()}
    update({panes,visible,atLimit:false,focused,empty:!panes.length,
      ...(!panes.length?{selection:null,loading:false,error:null,...emptyPages()}:{})});
    if(leave)navigate?.(next);
    else if(change && focused)void resume(focused);
  }
  function draft(key, text) {
    const p = pane(key);
    if (!p || p.native || p.pending || p.draft === text) return;
    if (writes.get(key)?.op !== 'cancel') writes.delete(key);
    patch(key, { draft: text, error: null });
  }
  async function submit(key, kind = 'send') {
    const p = pane(key);
    if (!p || p.native || !state.visible.includes(key) || p.blocked || p.pending || p.loading || !enabled(p)) return;
    const op = kind === 'cancel' ? 'cancel' : p.sessionId ? 'send' : 'create';
    if (op === 'cancel' ? !p.busy : p.busy || !p.draft.trim()) return;
    if (op !== 'cancel' && new TextEncoder().encode(p.draft).length > 12 * 1024) {
      return patch(key, { error: 'TOO_LARGE' });
    }
    let req = writes.get(key);
    if (req?.op !== op) {
      req = { op, ...address(p), requestId: requestId() };
      if (p.sessionId) req.sessionId = p.sessionId;
      if (op !== 'cancel') req.text = p.draft;
      writes.set(key, req);
    }
    reads.delete(key);
    patch(key, { pending: true, error: null });
    try {
      const value = await call(req);
      if (!pane(key) || pane(key).retired) return;
      writes.delete(key);
      const fields = { pending: false, draft: op === 'cancel' ? p.draft : '' };
      if (op === 'create') {
        if (!value?.id || value.workspaceId !== p.workspaceId) {
          patch(key, { pending: false });
          return lock(p, 'DENIED');
        }
        fields.sessionId = value.id;
      }
      patch(key, fields);
      if (pane(key).blocked || !enabled(p)) return;
      await refresh(key);
      if (op === 'create' && state.selection && sameWorkspace(p, state.selection)) void list(p.workspaceId, true);
    } catch (e) {
      if (!pane(key) || pane(key).retired) return;
      patch(key, { pending: false, error: failure(e) });
      if (blocked(failure(e))) lock(p, failure(e));
    }
  }
  async function resume(key,started) {
    const p = pane(key);
    if (!p || !enabled(p) || p.blocked !== 'HIDDEN') return refresh(key);
    const ticket = clock;
    try {
      const catalog=started && await started;
      if(catalog?.error)throw catalog.error;
      const { workspaces, all } = catalog ? catalog.result : await call({ op: 'catalog', target: p.target, instance: p.instance });
      if (clock !== ticket || !enabled(p) || pane(key)?.blocked !== 'HIDDEN') return;
      if (p.deviceSettings) {
        if(all!==true)return lock(p,'DENIED');
        return patch(key,{blocked:null,error:null});
      }
      const w = workspaces.find(entry => entry.id === p.workspaceId);
      if (!w) return lock(p, 'DENIED');
      patch(key, { workspace: w.name, blocked: null, loading: !!p.sessionId });
      await refresh(key);
    } catch (e) {
      if (clock === ticket && active) lock(p, failure(e));
    }
  }
  async function restore(position, ticket) {
    const original = selection;
    const catalogs=new Map();
    const current = () => ticket === clock && original === selection && active && !state.preferences && !state.panes.length &&
      position.self === state.devices?.self && position.instance === state.devices.instance;
    if (!current() || !Array.isArray(position.entries)) return;
    const verified = await Promise.all(position.entries.slice(0, 2).map(async item => {
      if (!item?.sessionId || !item.workspaceId || !enabled(item)) return null;
      try {
        const { target, instance, workspaceId, sessionId } = item;
        if(!catalogs.has(target))catalogs.set(target,call({op:'catalog',target,instance}));
        const { workspaces } = await catalogs.get(target);
        const workspace = workspaces.find(w => w.id === workspaceId);
        if (!workspace || !current() || !enabled(item)) return null;
        const indexed=item.indexed && item.resumeId && peer(target).native && !peer(target).local;
        const view = indexed ? {id:sessionId,workspaceId,title:item.indexed.title,messages:[]} :
          await call({ op:'read', target, instance, workspaceId, sessionId });
        if (!current() || !enabled(item) || view.id !== sessionId || view.workspaceId !== workspaceId) return null;
        return { target, instance, workspaceId, sessionId, key:String(++sequence), draft:'',
          resumeId:peer(target).resumeId,native:!!(peer(target).native || peer(target).local),local:!!peer(target).local,
          title:view.title, messages:view.messages, busy:!!view.busy, truncated:!!view.truncated,
          workspace:workspace.name, name:peer(target).name };
      } catch { return null; }
    }));
    if (!current()) return;
    const panes = verified.filter(p => p && enabled(p));
    const focused = verified[position.focus ?? 0];
    // On a phone only the focused side is visible. Never substitute a copy
    // on the other device when the requested side could not be restored.
    if (!panes.includes(focused)) return update({empty:true,error:'OPEN_FAILED',visible:[],focused:undefined});
    update({ panes, visible:panes.map(p => p.key), focused:focused.key });
  }
  const opening=new WeakMap();
  const fetchCatalog=candidate=>call({op:'catalog',target:candidate.id,instance:candidate.instance})
    .then(result=>({result}),error=>({error}));
  const nativeEntry=entry=>entry?.source && entry.peer?.native && entry.peer.mutual && !entry.peer.local && entry.peer.instance;
  // Start both reads on the actual click, before the host swaps the main slot.
  // Only this request can consume them, once. Never cache a prior grant.
  function begin(entry){
    if(!nativeEntry(entry))return;
    // Reserve the interval before React mounts the requested foreground
    // pane. An abandoned click must not block future standby work.
    if(globalThis.window?.setTimeout)window.setTimeout(warmup.foreground(),650);
    const devices=call({op:'devices'});
    devices.catch(()=>{});
    opening.set(entry,{at:Date.now(),devices,filterDevices:registry.begin(),catalog:fetchCatalog(entry.peer)});
  }
  async function open(target, { preview = false, preferences = false, entry = null, resume:position = null } = {}) {
    active = true;
    const requested=++intent;
    const indexed=entry && !entry.tab && !entry.empty && !entry.deviceSettings && !preferences;
    // Sidebar rows have an empty target argument. Pause the previous editor
    // before the first await, retaining only its layout for a successful split.
    if(indexed){selection++;listing++}
    update({ inView: true, restoring:!!position, preview, preferences, empty:!!entry?.empty || !!indexed,
      switchLayout:indexed ? state.switchLayout ?? {visible:state.visible,focused:state.focused} : null,
      ...(indexed ? {visible:[],focused:undefined,selection:null,error:null,atLimit:false,
        ...emptyPages(),workspaces:[],loading:false,indexed:false} : {}) });
    const ticket = ++clock;
    if(entry?.empty){update({visible:[],focused:undefined,selection:null});return}
    const started=opening.get(entry);
    opening.delete(entry);
    const early=started && !preferences && Date.now()-started.at<500 ? started : null;
    const previous=indexed && entry.id && nativeEntry(entry) && peer(entry.peer.id);
    const destination=previous?.resumeId && previous.instance===entry.peer.instance && {
      target:previous.id,instance:previous.instance,resumeId:previous.resumeId,native:true,
    };
    const syncing = sync(early?.devices,early?.filterDevices,false,destination);
    // For paired native rows the index provides both connection generations.
    // Check the exact catalog and roster in parallel. Neither result alone
    // authorizes a pane. A superseded read must not leak an unhandled rejection.
    let pendingCatalog = nativeEntry(entry) && !preferences ? early?.catalog ?? fetchCatalog(entry.peer) : null;
    const checked=await syncing;
    if (ticket !== clock || requested!==intent || !active || preferences) return;
    if (state.problem) {
      if(indexed)update({error:state.problem});
      return;
    }
    if (entry?.source && (entry.source.self !== state.devices?.self ||
        entry.source.instance !== state.devices?.instance)) {
      warmup.clear();
      retained.clear();
      update({error:'OFFLINE'});
      return;
    }
    if (position && !target && !entry && !preview && !state.panes.length) {
      try { return await restore(position, ticket); }
      finally { if(ticket===clock)update({restoring:false}); }
    }
    if(entry?.tab){
      const current=pane(entry.tab);
      if(!current)return;
      const visible=pane(entry.splitWith) ? [entry.splitWith,current.key] : [current.key];
      update({visible,focused:current.key});
      await Promise.all(visible.map(k=>{
        const p=pane(k);
        return resume(k,p?.target===entry.peer?.id && p?.instance===entry.peer?.instance ? pendingCatalog : undefined);
      }));
      return;
    }
    if(entry?.deviceSettings){
      // A settings page belongs to a device, never to the first available chat.
      const route={target:entry.peer.id,instance:entry.peer.instance,deviceSettings:true,native:true};
      const catalog=await pendingCatalog;
      if(ticket!==clock || requested!==intent || !active)return;
      if(!enabled(route) || !entry.source || catalog?.result?.all!==true){
        update({error:unavailable(route) || (catalog?.error && failure(catalog.error)) || 'DENIED'});
        return;
      }
      const existing=state.panes.find(p=>p.deviceSettings && sameDevice(p,route) && !p.retired);
      if(!existing && state.panes.filter(p=>p.native && !p.retired && (!p.local || state.visible.includes(p.key))).length>=6){
        update({atLimit:true});
        return;
      }
      const key=existing?.key ?? String(++sequence);
      const tab={...route,key,name:peer(route.target).name,resumeId:peer(route.target).resumeId,messages:[],draft:''};
      selection++;listing++;
      update({error:null,selection:null,workspaces:[],...emptyPages(),loading:false,atLimit:false,
        panes:existing ? state.panes.map(p=>p===existing ? tab : p) : [...state.panes,tab]});
      return focus(key);
    }
    // The native picker names a destination. Never leave an unrelated
    // composer as the active input when that destination has no open tab.
    if (target) {
      const match = state.panes.find(p => !p.retired && p.target === target && p.instance === peer(target)?.instance);
      const visible = match ? (state.visible.includes(match.key) ? state.visible : [match.key]) : [];
      update({ visible, focused: match?.key });
    }
    if (entry) {
      const route = {target:entry.peer.id, instance:entry.peer.instance, workspaceId:entry.workspaceId};
      // The index may contain a later page. Do not substitute the first row
      // or follow a reconnect to a different instance. Host rechecks membership.
      if (!enabled(route)) {
        const reason=unavailable(route);
        lock(route,reason);
        update({error:reason});
        return;
      }
      if(checked && pendingCatalog){
        // A transport change can reject both parallel reads. Do not let
        // the old failure discard a newly verified editor. An explicit
        // refusal on either read always wins.
        pendingCatalog=pendingCatalog.then(first=>{
          if(!enabled(destination))return {error:{code:'DENIED'}};
          if(first.error?.code || first.result && !first.result.workspaces.some(w=>w.id===route.workspaceId))return first;
          return checked;
        });
      }
      await select(route.target,route.workspaceId,true,pendingCatalog);
      if (ticket !== clock || requested!==intent || !active || state.error) return;
      if (!enabled(route) || !state.selection || !sameWorkspace(route,state.selection)) {
        const reason=unavailable(route) || 'DENIED';
        lock(route,reason);
        update({error:reason});
        return;
      }
      // select just checked this exact source, destination and workspace.
      // A local detour leaves no visible pane for select's refresh loop.
      const returning=state.panes.find(p=>p.native && p.blocked==='HIDDEN' && !p.retired &&
        sameWorkspace(p,route) && p.sessionId===entry.id);
      if(returning)patch(returning.key,{blocked:null,error:null,
        workspace:state.workspaces.find(w=>w.id===route.workspaceId)?.name,title:entry.title || returning.title});
      const row = entry.id ? { id:entry.id, workspaceId:route.workspaceId, title:entry.title } : undefined;
      await show(row, true, entry.split);
      if (ticket === clock && requested===intent && active) await Promise.all(state.visible.map(k=>resume(k)));
      return;
    }
    const selected = state.selection;
    if (target || selected) await select(target || selected.target, selected?.workspaceId);
    if (!preview && ticket === clock && requested===intent && active) await Promise.all(state.visible.map(k=>resume(k)));
  }
  function hide() {
    // A detour to the local editor unmounts only inline spares. Body-owned
    // standby pages still expire normally and are checked on every take.
    if(warmup.inlineOnly)warmup.clear();
    active = false;
    clock++; scan++; selection++; listing++;
    reads.clear();
    update({ inView: false, restoring:false, preview: false, preferences: false, ...emptyPages(), workspaces: [], panes: state.panes.map(p => ({
      ...p, title: p.native ? p.title : '', workspace: '', messages: [], busy: false, blocked: p.blocked || 'HIDDEN', loading: false,
    })), rechecking:false });
  }
  function browse(){
    if(!state.sidebar && active && state.indexed && state.selection?.workspaceId){
      update({indexed:false});
      void list(state.selection.workspaceId);
    }
  }
  // Consume the requested runtime first. Only unused pages yield capacity,
  // including when a local split or a settings panel mounts a new runtime.
  function spareCapacity(){
    const layout=state.switchLayout ?? state;
    return Math.max(0,6-state.panes.filter(p=>p.native && !p.retired &&
      (p.blocked!=='HIDDEN' || retained.has(p)) &&
      (!p.local || layout.visible.includes(p.key))).length);
  }
  function trimSpare(){
    const free=spareCapacity();
    warmup.trim(free-retained.trimClosed(free));
  }
  return { warmup, retained, spareCapacity, trimSpare, begin, browse, get: () => state, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    verifyNative,reconnect,nativeInterrupted,rememberLocal,activate,split,togglePin,restorePins,
    consumeClosed(key){if(closing?.key===key){const p=closing;closing=undefined;return p}},
    nativeOpened(key,data) {
      const p=pane(key);
      if (!p?.native || p.deviceSettings || p.blocked || !enabled(p) || !sameDevice(p,data) ||
          typeof data.sessionId!=='string' || !data.sessionId || data.sessionId.length>256) return false;
      const moved=data.type==='relay-native-navigated';
      if(moved ? !p.sessionId || data.previous!==p.sessionId :
          (p.sessionId && p.sessionId!==data.sessionId))return false;
      // A host may reuse its existing blank. Do not leave two editors
      // writing the same draft or replace its original Document.
      if(!p.sessionId && data.workspaceId===p.workspaceId){
        const existing=state.panes.find(q=>q.key!==key && !q.retired && sameWorkspace(q,p) &&
          q.sessionId===data.sessionId && (!q.blocked || q.blocked==='HIDDEN'));
        if(existing){
          const selected=state.focused===key;
          const pins=state.pinnedKeys;
          if(pins.includes(key) && !pins.includes(existing.key))
            update({pinnedKeys:pins.map(k=>k===key?existing.key:k)});
          if(selected)void focus(existing.key);
          close(key,'duplicate');
          return true;
        }
      }
      if(data.workspaceId!==p.workspaceId) {
        if(!moved || data.previousWorkspaceId!==p.workspaceId || data.sessionId===p.sessionId)return false;
        const workspace=p.workspaceChoices?.find(w=>w.id===data.workspaceId);
        if(!workspace)return false;
        patch(key,{sessionId:data.sessionId,workspaceId:workspace.id,workspace:workspace.name,
          title:undefined,loading:false});
        return true;
      }
      patch(key,{sessionId:data.sessionId,loading:false,retries:0,retryAt:0,...(p.unopened?{unopened:false}:{}),
        ...(typeof data.title==='string' && data.title.trim() ? {title:data.title.slice(0,200)} : {})});
      return true;
    },
    markFocused(key) { if (state.focused !== key && state.visible.includes(key)) update({focused:key}); },
    sidebar(wide) {
      update({ sidebar: wide });
      if(!wide)browse();
    },
    preferences: preferences => update({ preferences }),
    open, hide, select, list, more, show, focus, close, draft, submit, refresh, sync, prune };
}

// Sort labels only. Moving native panes would reload the embedded editors.
export function orderedTabs({panes,pinnedKeys=[]}) {
  const byKey=new Map(panes.map(p=>[p.key,p]));
  const tabs=[];
  for(const key of pinnedKeys){
    if(byKey.has(key))tabs.push({...byKey.get(key),pinned:true});
    byKey.delete(key);
  }
  return tabs.concat(Array.from(byKey.values(),p=>({...p,pinned:false})));
}

export function machineGroups(peers) {
  const groups = { local: [], online: [], upgrade: [], offline: [] };
  for (const p of peers) {
    const kind = p.local ? 'local' : !p.online ? 'offline' : p.capable ? 'online' : 'upgrade';
    groups[kind].push(p);
  }
  return Object.entries(groups).filter(([, rows]) => rows.length).map(([kind, peers]) => ({ kind, peers }));
}

const translate = t => t?.('localeTag') === 'en' ? (_, en) => en : zh => zh;
function errorRenderer(text) {
  const errors = {
    DENIED: text('尚未连接，请在设备管理中输入设备码。', 'Enter the device code under Device management to connect.'),
    OFFLINE: text('连接已变化，请重新选择设备。', 'Connection changed. Select the device again.'),
    UNAVAILABLE: text('服务不可用，请确认中继和两端插件都支持多端会话。', 'Check that the relay and both plugins support device sessions.'),
    TIMEOUT: text('请求超时，请先核对结果再重试。', 'Timed out. Check the result before retrying.'),
    TOO_LARGE: text('会话数据过大，请前往目标机查看记录并核对结果。', 'Response too large. Check the original chat on the host.'),
    MESSAGE_TOO_LARGE: text('消息过长，请核对会话后拆分发送。每条上限 12 KiB。', 'Check the chat and split long messages into parts under 12 KiB.'),
    REQUEST_CONFLICT: text('请求冲突，请先核对会话，避免重复发送。', 'Request conflict. Check the chat to avoid sending twice.'),
    HOST_ERROR: text('目标设备处理失败，请先核对会话再重试。', 'Host error. Check the chat before retrying.'),
    SESSION_NOT_FOUND: text('会话不可用，请从列表重新选择。', 'Session unavailable. Select it from the list again.'),
    WORKSPACE_NOT_FOUND: text('工作区不可用，请重新选择。', 'Workspace unavailable. Select another workspace.'),
    HOST_UNAVAILABLE: text('目标设备暂时无法处理会话。', 'Session service unavailable on this device.'),
    HOST_TIMEOUT: text('目标设备响应超时，请先核对会话。', 'Host timed out. Check the chat before retrying.'),
    HIDDEN: text('正在核对访问权限…', 'Checking access…'),
    PAGE_TIMEOUT: text('目标机的 DSH 页面加载超时，尚未打开会话。','The DSH page timed out before starting a chat.'),
    PAGE_FAILED: text('未能加载目标机的 DSH 页面，请检查目标机的 DSH 是否在运行。','Could not load DSH. Check that the app is running on the target.'),
    PAGE_DENIED: text('目标机拒绝了页面访问，请检查设备管理中的连接状态。','Page access was denied. Check the connection in Device management.'),
    CATALOG_TIMEOUT: text('目标机的工作区或会话列表同步超时。','The target workspace or session list did not sync in time.'),
    COMPOSER_TIMEOUT: text('已选中目标会话，但原生输入框未就绪。','The session was selected but its native composer did not load.'),
    BLANK_INTERRUPTED: text('目标机未能选中新会话，请先查看工作区中是否已创建。','The new conversation was not selected. Check the workspace before trying again.'),
    OPEN_TIMEOUT: text('目标机打开会话超时，请先查看工作区再重试。','Opening the chat timed out. Check the workspace before retrying.'),
    OPEN_FAILED: text('目标机未能打开会话，请从列表重新选择。','The chat could not be opened. Select it from the list again.'),
    BUSY: text('会话正在运行，请稍后重试。', 'This session is busy. Try again shortly.'),
  };
  const error = code => code ? <div className="rdError" role="alert">{errors[code] || text('操作未完成，请重试。', 'Request failed. Please retry.')}</div> : null;
  return error;
}

export function Computer({ size = 16 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2.5" y="4" width="19" height="13.5" rx="2.2"/><path d="M12 17.5V21M8 21h8"/>
  </svg>;
}

function DeviceTree({desk,state,text,onShow,colors}) {
  const route = state.selection;
  const peers = state.devices?.peers || [];
  const active = peers.find(p => p.id === route?.target);
  const error = errorRenderer(text);
  const [folded, fold] = React.useState({offline:true});
  const [collapsed, collapse] = React.useState(null);
  const names = { local:text('本机','Here'), online:text('在线设备','Online'),
    upgrade:text('需升级','Update required'), offline:text('离线','Offline') };
  const show = row => { desk.preferences(false); void desk.show(row); onShow?.(); };
  return <nav className="rdTree" data-dsh-session-tree="" aria-label={text('按机器分组','By device')}>
    {!peers.length && <p>{state.devices ? text('暂无设备','No devices') : text('连接中…','Connecting…')}</p>}
    {machineGroups(peers).map(({kind, peers:rows}) => <div className="rdCluster" data-device-group={kind} key={kind}>
      <button className="rdCategory" aria-expanded={!folded[kind]}
        onClick={()=>fold({...folded,[kind]:!folded[kind]})}>
        <i className="rdCaret"/>{names[kind]}<span>{rows.length}</span>
      </button>
      {!folded[kind] && rows.map(peer=>{
        const expanded = peer === active && collapsed !== peer.id && peer.capable && peer.online;
        const opened = state.panes.filter(p=>p.target===peer.id && state.visible.includes(p.key) && !p.blocked);
        return <div key={peer.id} className="rdMachine">
          <button type="button" data-desk-device={peer.id} className="rdItem rdDevice" title={peer.id}
            disabled={!!state.problem || !peer.online || !peer.capable}
            aria-expanded={expanded} aria-pressed={expanded}
            onClick={()=>{
              if (state.preferences) desk.preferences(false);
              else if (expanded) { collapse(peer.id); return; }
              collapse(null);
              desk.warmup.prepare(state.devices,peer,desk.spareCapacity()-desk.retained.closedCount());
              void desk.select(peer.id);
            }}>
            <span className="rdGlyph" style={colors.get(peer.id)}><Computer size={15}/></span><span>{peer.name || peer.id}</span>
            <i className="rdDot"/>
          </button>
          {!expanded && opened.map(p=><button key={p.key} className="rdItem rdShortcut"
            onClick={()=>{desk.preferences(false);onShow?.();void desk.focus(p.key);}}>
            <span>{p.title || text('新会话','New session')}</span>
          </button>)}
          {expanded && route && !state.preferences && <div className="rdGroup">
            <div className="rdLabel">{text('工作区', 'Workspace')}</div>
            {state.workspaces.length > 0 && <select aria-label={text('工作区', 'Workspace')} value={route.workspaceId || ''}
              onChange={event => desk.list(event.target.value)}>
              {state.workspaces.map(w => <option key={w.id} value={w.id}>{w.name || w.id}</option>)}
            </select>}
            {error(state.error)}
            {state.error && active?.capable && active.online && <button onClick={() => desk.select(active.id)}>{text('重新检查', 'Check again')}</button>}
            {!state.error && route.workspaceId && <button className="rdNew" data-desk-new="" disabled={state.loading} onClick={() => show()}>
              ＋ {text('新建会话', 'New session')}</button>}
            <div className="rdList">
              {state.loading && <p>{text('加载中…', 'Loading…')}</p>}
              {state.sessions.map(row => <button className="rdItem" key={row.id} data-desk-session={row.id} title={row.title}
                aria-pressed={state.panes.some(p => state.visible.includes(p.key) && p.sessionId === row.id && sameWorkspace(p, route))}
                onClick={() => show(row)}><span>{row.title || text('未命名会话', 'Untitled')}</span></button>)}
              {error(state.moreError)}
              {state.next && <button data-desk-more="" className="rdItem" disabled={state.loadingMore} onClick={() => desk.more()}>
                {state.loadingMore ? text('加载中…', 'Loading…') : text('加载更多', 'Load more')}</button>}
            </div>
          </div>}
        </div>;
      })}
    </div>)}
  </nav>;
}

function tabTitle(p,text) {
  return reconnecting(p) ? text('正在重连…','Reconnecting…') :
    p.blocked && p.blocked!=='HIDDEN' ? text('暂停访问','Access paused') :
    p.deviceSettings ? text('DSH 设置','DSH settings') : p.title ||
      (p.sessionId ? text('未命名会话','Untitled') : text('新会话','New session'));
}

export function ChatTabs({desk,state,text,colors,switching,onPick,available}) {
  const close=(key,which)=>desk.close(key,which,()=>window.confirm(text(
    '关闭所选标签并丢弃其中未发送的旧版草稿？','Close the selected tabs and discard their unsent legacy drafts?')));
  const tabs=orderedTabs(state).map(p=>({...p,title:available && !available(p) ? text('暂停访问','Access paused') : tabTitle(p,text)}));
  return <SessionTabs tabs={tabs} active={state.focused} split={state.visible.length===2} switching={switching}
    text={text} colors={colors} onSplit={()=>void desk.split()} onClose={close}
    onTogglePin={desk.togglePin}
    onActivate={key=>{onPick?.();void desk.activate(key)}}/>;
}

export function SessionDesk({ desk, t, request, onClose, policy }) {
  const text = translate(t);
  const state = React.useSyncExternalStore(desk.subscribe, desk.get);
  const preferences = !!state.preferences;
  const colors = deviceColors(state.devices?.peers || []);
  const panel = React.useRef(null);
  React.useEffect(()=>{
    const el = panel.current;
    const vp = window.visualViewport;
    if (!el || !vp) return;
    const fit = () => {
      // WebKit can pan the visual viewport instead of resizing the layout.
      // Use only the space below this panel's actual top edge.
      const top = el.getBoundingClientRect().top;
      const available = Math.floor(vp.height + vp.offsetTop - top);
      if (available > 0) el.style.setProperty('--rd-available-height',available+'px');
    };
    fit();
    vp.addEventListener('resize',fit);
    vp.addEventListener('scroll',fit);
    window.addEventListener('resize',fit);
    return ()=>{
      vp.removeEventListener('resize',fit);
      vp.removeEventListener('scroll',fit);
      window.removeEventListener('resize',fit);
    };
  },[]);
  const [browse, setBrowse] = React.useState(!request?.entry && !request?.resume);
  React.useLayoutEffect(() => {
    let stopped = false, timer, tick = 0, polling = false;
    const poll = async () => {
      if (stopped || polling) return;
      polling=true;
      clearTimeout(timer);
      if (!document.hidden && !desk.get().preferences) {
        await desk.sync();
        if (stopped) return;
        void desk.reconnect();
        const s = desk.get();
        if (++tick % 2 === 0) void desk.verifyNative();
        if (tick % 5 === 0 && !s.indexed && !s.loading && !s.error && s.selection?.workspaceId) {
          void desk.list(s.selection.workspaceId, true);
        }
        for (const key of s.visible) {
          const p = s.panes.find(item => item.key === key);
          if (p?.busy || tick % 3 === 0) void desk.refresh(key);
        }
      }
      polling=false;
      if (!stopped) timer = setTimeout(poll, 2400);
    };
    const wake=()=>{if(!document.hidden)void poll()};
    setBrowse(!request?.entry && !request?.resume);
    void desk.open(request?.target,{preferences:!!request?.preferences, entry:request?.entry, resume:request?.resume}).then(() => {
      if(stopped)return;
      document.addEventListener('visibilitychange',wake);
      window.addEventListener('online',wake);
      window.addEventListener('pageshow',wake);
      timer = setTimeout(poll, 2400);
    });
    return () => {
      document.removeEventListener('visibilitychange',wake);
      window.removeEventListener('online',wake);
      window.removeEventListener('pageshow',wake);
      stopped = true;
      clearTimeout(timer);
    };
  }, [request, desk]);
  React.useLayoutEffect(()=>()=>desk.hide(),[desk]);
  React.useEffect(()=>{if(browse && !state.sidebar && state.indexed)desk.browse()},[browse,state.sidebar,state.indexed,desk]);
  const error = errorRenderer(text);
  const paneName = p => tabTitle(p,text);
  const current = state.panes.findIndex(p=>p.key===state.focused);
  const switching = preferences || (!state.sidebar && browse) || current<0;
  const renderPanes=desk.warmup?.inlineOnly ? [...state.panes,
    {key:'reserve-'+(state.reserveId??0),native:true,reserve:true}] : state.panes;
  return <section ref={panel} data-dsh-session-desk="" aria-label={text('多端会话', 'Device sessions')}
    onKeyDown={event=>{ if (event.target.tagName==='TEXTAREA') event.stopPropagation(); }}>
    <style>{deskCss}</style>
    <header className="rdTop">
      <button className="rdClose" aria-label={text('返回本机会话','Back to local chat')} title={text('返回本机会话','Back to local chat')} onClick={onClose}>←</button>
      {!state.sidebar && <button className="rdBrowseToggle" aria-pressed={browse} onClick={()=>{desk.preferences(false);setBrowse(v=>!v);}}><Computer/>{text('设备','Devices')}</button>}
      <ChatTabs desk={desk} state={state} text={text} colors={colors} switching={switching}
        onPick={()=>{desk.preferences(false);setBrowse(false)}}/>
      <button data-desk-settings="" aria-pressed={preferences} onClick={() => desk.preferences(!preferences)}>{text('设备管理', 'Device management')}</button>
    </header>
    {error(state.problem)}
    {state.atLimit && <div className="rdError" role="alert">{text('已打开 6 个原生会话，请先关闭一个会话面板。','Six native chats are open. Close a pane to open another.')}</div>}
    {preferences ? <section className="rdPreferences">
      <h2>{text('设备管理', 'Device management')}</h2>
      {policy?.(text)}
    </section> : null}
      {state.rechecking && <div role="status">{text('正在恢复连接…','Restoring connection…')}</div>}
      <div hidden={preferences || state.rechecking} className={'rdBody' + (!state.sidebar && (browse || (!state.empty && !state.visible.length)) ? ' rdBrowse' : '')}>
        {!state.sidebar && (browse || (!state.empty && !state.visible.length)) && <aside className="rdNav">
          <DeviceTree desk={desk} state={state} colors={colors} text={text} onShow={()=>setBrowse(false)}/>
        </aside>}
        <div className="rdMain">
          {!state.visible.length && <div className="rdEmpty">
            {state.error ? !state.problem && error(state.error) : state.switchLayout && !state.atLimit ?
              <strong role="status">{text('正在核对会话…','Checking chat…')}</strong> : <>
            <Computer size={30}/>
            <strong>{text('选择会话', 'Choose a chat')}</strong>
            <p>{state.sidebar ? text('从侧栏打开已有会话，或点「＋」新建。', 'Select a chat in the sidebar or use + to start one.') :
              text('点「设备」查看会话。','Open Devices to browse chats.')}</p>
            </>}
          </div>}
          <div className="rdPanes">
            {renderPanes.filter(p=>state.visible.includes(p.key) ||
              (p.native && !p.blocked && (!p.local || state.switchLayout?.visible.includes(p.key)))).map(p=>{
              const Component=p.native ? NativePane : Pane;
              return <Component key={p.runtimeKey ?? p.key} p={p} title={paneName(p)} desk={desk} text={text} error={error}
                hidden={!state.visible.includes(p.key)} focused={state.focused===p.key} color={colors.get(p.target)}/>;
            })}
          </div>
        </div>
      </div>
  </section>;
}

// Only known failure types travel to the UI. Never surface raw host errors.
export function nativeFailure(code,sent,existing) {
  if (code==='TIMEOUT')return sent?'OPEN_TIMEOUT':'PAGE_TIMEOUT';
  if (code==='SESSION_NOT_FOUND' && !existing)return 'BLANK_INTERRUPTED';
  if (['OFFLINE','SESSION_NOT_FOUND','WORKSPACE_NOT_FOUND','HOST_UNAVAILABLE',
    'CATALOG_TIMEOUT','COMPOSER_TIMEOUT','BLANK_INTERRUPTED','OPEN_TIMEOUT','PAGE_DENIED'].includes(code))return code;
  return sent?'OPEN_FAILED':'PAGE_FAILED';
}

// Older embedded clients lock their view to the initial workspace. A pick
// still creates a real DSH blank, but the old frame then stays inert. Reopen
// that exact ID with a fresh handshake. Never click, create or send for it.
export function followLegacyPicker(doc,choices,from,reopen) {
  let observer,timer;
  function clear(){observer?.disconnect();clearTimeout(timer)}
  function click(e) {
    if(!e.isTrusted || !blankWorkspaceChip(doc,from.sessionId,true))return;
    const item=e.target.closest?.('button[role="menuitem"]');
    if(!item)return;
    clear();
    const label=item.textContent.trim();
    const matches=choices.filter(w=>workspaceLabelMatches(w.name,label));
    if(!label || matches.length!==1 || matches[0].id===from.workspaceId)return;
    observer=new doc.defaultView.MutationObserver(()=>{
      if(!doc.documentElement.inert)return;
      const sessionId=doc.querySelector('[data-composer-card][data-composer-session]')?.getAttribute('data-composer-session');
      if(!sessionId || sessionId.length>256 || sessionId===from.sessionId ||
          blankWorkspaceChip(doc,sessionId)?.textContent.trim()!==label)return;
      clear();
      reopen({workspaceId:matches[0].id,sessionId,previous:from.sessionId,previousWorkspaceId:from.workspaceId});
    });
    observer.observe(doc.documentElement,{childList:true,subtree:true,attributes:true,
      attributeFilter:['inert','data-composer-session','data-conversation-session','data-content-phase'],characterData:true});
    timer=setTimeout(clear,7500);
  }
  doc.addEventListener('click',click,true);
  return ()=>{clear();doc.removeEventListener('click',click,true)};
}

function NativePane({p,title,desk,text,error,focused,color,hidden}) {
  const mount=React.useRef(null);
  const [large,enlarge]=React.useState(false);
  const [state,setState]=React.useState('loading');
  const [attempt,retry]=React.useState(0);
  const pendingSwitch=React.useRef(null);
  // Touch users cannot hover. After an explicit open, prepare just one
  // unused same-device runtime for the next selection. Never re-arm from
  // roster polls, retries, background tabs or the preloaded child itself.
  React.useEffect(()=>{
    if(hidden || state!=='visible' || p.local || p.deviceSettings || !p.sessionId ||
       !window.matchMedia?.('(any-pointer: coarse)').matches)return;
    const timer=window.setTimeout(()=>{
      const s=desk.get();
      const peer=s.devices?.peers.find(d=>d.id===p.target && d.instance===p.instance && d.resumeId===p.resumeId);
      if(!s.inView || s.preferences || s.problem || s.rechecking || s.focused!==p.key || s.visible.length!==1 ||
          !peer || !s.panes.some(v=>v.key===p.key && !v.blocked && !v.retired) ||
          s.panes.some(v=>v.key!==p.key && v.native && !v.blocked && !v.retired && sameDevice(v,p)))return;
      if(!desk.warmup.busy() && !s.panes.some(v=>v.savedTab && v.blocked==='HIDDEN' && v.target===peer.id)){
        const spare=desk.warmup.startupLimit()-(6-desk.spareCapacity())-desk.retained.closedCount();
        if(spare>desk.warmup.size())desk.warmup.prepare(s.devices,peer,spare);
      }
    },500);
    return ()=>window.clearTimeout(timer);
  },[hidden,state,desk,p.key,p.target,p.instance,p.resumeId,p.sessionId,p.local,p.deviceSettings]);
  // Layout cleanup runs before React disconnects the iframe's ancestors.
  React.useLayoutEffect(()=>{
    if(p.reserve)return desk.warmup.reserve(mount.current);
    if(p.blocked || !mount.current){pendingSwitch.current=null;return}
    const switching=pendingSwitch.current;
    let stopPicker;
    const origin=location.origin;
    const url=nativePage(document,origin,p);
    if (!url) { setState('PAGE_FAILED');return; }
    if(attempt)desk.warmup.clear();
    const finish=desk.warmup.foreground();
    const retained=!p.deviceSettings && !attempt && desk.retained.take(desk.get().devices,p,mount.current);
    const spare=!p.deviceSettings && !retained && !attempt && desk.warmup.take(desk.get().devices,p,mount.current);
    desk.trimSpare();
    const el=retained?.frame ?? spare?.frame ?? document.createElement('iframe');
    if(!p.local && !retained && desk.get().devices?.nativeStandby)el.dataset.nativeStandby='1';
    el.referrerPolicy='no-referrer';
    el.dataset.nativeView=p.target;
    el.dataset.nativeCache=retained?'return':spare?.ready?'ready':spare?'starting':'cold';
    el.style.visibility='hidden';
    el.title=(p.name||p.target)+' · '+title;
    const root=!spare && !retained && !p.local && !p.deviceSettings && desk.warmup.fixedRoot();
    const fixed=(root || retained?.fixed || spare?.fixed) ? bindFixedFrame(el,mount.current) : null;
    const nonce=retained?.nonce ?? spare?.pendingNonce ?? requestId();
    let done=false,sent=!!spare?.pendingNonce,failed=false,workspaceSwitch=false;
    const fail=code=>{
      if(failed)return;
      failed=true;
      dispose();
      const reason=code==='SETTINGS_UNSUPPORTED' ? code : nativeFailure(code,sent,done || !!p.sessionId);
      if(!pendingSwitch.current && desk.nativeInterrupted(p,reason))return;
      setState(reason);
    };
    let standbyTimer;
    const send=()=>{
      if(sent || failed || !el.contentWindow)return;
      sent=true;
      window.clearTimeout(standbyTimer);
      window.clearTimeout(timeout);
      timeout=window.setTimeout(()=>fail('TIMEOUT'),45000);
      if(p.deviceSettings){
        el.contentWindow.postMessage({type:'relay-native-settings',nonce,target:p.target,instance:p.instance},origin);
        return;
      }
      if(!p.sessionId && !switching)delete el.dataset.nativeStandby;
      el.contentWindow.postMessage({type:'relay-native-open',nonce,...address(p),
        workspaceId:switching?.workspaceId ?? p.workspaceId,sessionId:switching?.sessionId ?? p.sessionId,
        workspaceSwitch:!!p.workspaceChoices},origin);
    };
    const restartUnused=()=>{
      // No route was posted. Only discard this speculative document. The
      // next layout effect starts a cold navigation and cannot take a spare.
      failed=true;
      retry(v=>v+1);
    };
    let timeout=window.setTimeout(()=>{
      if(failed || done)return;
      if(sent)return fail('OPEN_TIMEOUT');
      if(spare?.bootMs<45000 && !attempt)return restartUnused();
      fail('TIMEOUT');
    },spare?.bootMs ?? 45000);
    const matches=data=>data?.target===p.target && data.instance===p.instance;
    const watchPicker=data=>{
      stopPicker?.();
      stopPicker=followLegacyPicker(el.contentDocument,p.workspaceChoices,data,next=>{
        if(failed || !done || !el.isConnected)return;
        pendingSwitch.current=next;
        retry(n=>n+1);
      });
    };
    const receive=event=>{
      if(failed || event.origin!==origin || !el.contentWindow || event.source!==el.contentWindow)return;
      const data=event.data;
      if(data?.type==='relay-native-error' && (!data.nonce || data.nonce===nonce))return fail(data.code);
      if(!matches(data))return;
      if(p.deviceSettings){
        if(!done && data.type==='relay-native-ready'){
          if(data.settings!==true)return fail('SETTINGS_UNSUPPORTED');
          send();
        } else if(sent && data.nonce===nonce){
          if(data.type==='relay-native-settings-opened' && !done){
            done=true;
            finish();
            window.clearTimeout(timeout);
            el.style.visibility='visible';
            setState('visible');
          } else if(data.type==='relay-native-settings-closed' && done){
            el.style.visibility='hidden';
            desk.close(p.key);
          }
        }
        return;
      }
      if(['relay-native-title','relay-native-navigated'].includes(data.type) && data.nonce===nonce && done) {
        if(!desk.nativeOpened(p.key,data))fail();
        else if(stopPicker && data.type==='relay-native-navigated')watchPicker(data);
        return;
      }
      if(done)return;
      if(data.type==='relay-native-ready'){
        send();
      } else if(sent && data.type==='relay-native-opened' && data.nonce===nonce){
        if(switching && (data.sessionId!==switching.sessionId || data.workspaceId!==switching.workspaceId))return fail();
        if(!desk.nativeOpened(p.key,switching ? {...data,...switching,type:'relay-native-navigated'} : data))return fail();
        pendingSwitch.current=null;
        workspaceSwitch=data.workspaceSwitch===true;
        if(p.workspaceChoices && !workspaceSwitch && el.contentDocument) {
          watchPicker(data);
        }
        done=true;
        window.clearTimeout(timeout);
        delete el.dataset.nativeStandby;
        finish();
        if(fixed)fixed.show();
        else el.style.visibility='visible';
        setState('visible');
      }
    };
    const focus=()=>desk.markFocused(p.key);
    // The standby guard runs in <head>. A missing application bundle can
    // still fire load. installNativeChild sets inert before its first RPC.
    const blankStandby=()=>{
      const child=el.contentWindow,doc=el.contentDocument;
      if(!el.isConnected || !doc || doc.readyState!=='complete' || child.location.href!==el.src ||
         !child[Symbol.for('dsh.hopper.standby')] || doc.documentElement?.inert ||
         doc.querySelector('#root > *,[data-composer-card]'))return;
      return child.performance?.getEntriesByType?.('resource')?.length;
    };
    const loaded=()=>{
      try {
        const status=el.contentWindow.performance?.getEntriesByType?.('navigation')?.[0]?.responseStatus;
        if(status===401 || status===403)return fail('PAGE_DENIED');
        if(status>=400)return fail();
        el.contentWindow.addEventListener('focus',focus);
        if(!spare || spare.ready || sent || failed || attempt)return;
        const progress=blankStandby();
        if(progress===undefined)return;
        const doc=el.contentDocument;
        window.clearTimeout(standbyTimer);
        standbyTimer=window.setTimeout(()=>{
          if(sent || failed || done)return;
          try {
            if(el.contentDocument===doc && blankStandby()===progress)restartUnused();
          } catch { fail(); }
        },1500);
      }
      catch { fail(); }
    };
    setState('loading');
    window.addEventListener('message',receive);
    el.addEventListener('load',loaded);
    if(retained) {
      finish();
      sent=done=true;
      window.clearTimeout(timeout);
      workspaceSwitch=retained.workspaceSwitch;
      const resumed={...p,sessionId:retained.sessionId};
      if(!p.sessionId && !desk.nativeOpened(p.key,{...address(p),sessionId:retained.sessionId})){
        fail('SESSION_NOT_FOUND');return;
      }
      loaded();
      if(!failed){
        if(p.workspaceChoices && !workspaceSwitch)watchPicker(resumed);
        if(fixed)fixed.show();
        else el.style.visibility='visible';
        setState('visible');
      }
    } else if(!spare) {
      el.src=url;
      (root || mount.current).append(el);
    } else {
      loaded();
      if(!failed && spare.ready)send();
    }
    function dispose(){
      finish();
      fixed?.stop();
      stopPicker?.();
      window.clearTimeout(standbyTimer);
      window.clearTimeout(timeout);
      window.removeEventListener('message',receive);
      el.removeEventListener('load',loaded);
      try {el.contentWindow?.removeEventListener('focus',focus);}catch {}
      const snapshot=desk.get();
      const closed=desk.consumeClosed(p.key);
      const tab=closed || snapshot.panes.find(item=>item.key===p.key);
      if(!p.deviceSettings && done && !failed && !snapshot.problem && !pendingSwitch.current && tab &&
          (closed || !snapshot.inView) && desk.retained.park(snapshot.devices,tab,el,
            {nonce,workspaceSwitch,closed:!!closed})){
        desk.trimSpare();
        return;
      }
      el.remove();
    }
    return dispose;
    // A blank getting its real session ID is not a reason to reload its composer.
  },[desk,p.key,p.blocked,p.instance,p.generation,attempt]);
  const name=p.name||p.target;
  React.useEffect(()=>{if(hidden || !focused)enlarge(false)},[hidden,focused]);
  // The native dialog may try to focus its first control while the frame
  // is still hidden. Give Escape and Tab to the selected settings page.
  React.useLayoutEffect(()=>{
    if(!p.deviceSettings || p.blocked || hidden || !focused || state!=='visible')return;
    const frame=mount.current?.querySelector('iframe');
    if(frame?.isConnected && !frame.contentDocument?.hasFocus())frame.focus({preventScroll:true});
  },[p.deviceSettings,p.blocked,hidden,focused,state]);
  return <section hidden={hidden} className="rdPane" style={{order:desk.get().visible.indexOf(p.key)}} data-expanded={large||undefined} data-desk-pane={p.target} data-session-id={p.sessionId} data-focused={focused||undefined}>
    <div className="rdPaneTop rdNativeTop">
      <span><i className="rdMarker" style={color}/>{name}{p.deviceSettings ? ' · '+title : p.workspace && p.workspace!==name ? ' · '+p.workspace : ''}</span>
      <button className="rdExpand" aria-label={large?text('还原会话','Restore pane'):text('展开会话','Expand pane')}
        title={large?text('还原会话','Restore pane'):text('展开会话','Expand pane')} onClick={()=>{desk.markFocused(p.key);enlarge(!large)}}>
        <svg width="15" height="15" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.5" fill="none" aria-hidden="true"><path d={large?"M6 1v5H1M10 15v-5h5M1 6l5-5m9 9-5 5":"M2 7V2h5M14 9v5H9M2 2l5 5m7 7-5-5"}/></svg>
      </button>
      <button aria-label={text('关闭会话面板','Close pane')} onClick={()=>desk.close(p.key)}>×</button>
    </div>
    <div className="rdNative">
      {reconnecting(p) ? <div className="rdWait" role="status" data-reconnecting="">
        <span>{text('连接中断，正在自动重连…','Connection lost. Reconnecting…')}</span>
        <button onClick={()=>void desk.sync().then(()=>desk.reconnect(p.key))}>{text('立即重试','Retry now')}</button>
      </div> : p.blocked ? error(p.blocked) : <>
        <div ref={mount} style={{display:'contents'}}/>
        {state!=='visible' && <div className="rdWait" role="status">
          {state==='loading' ? (p.deviceSettings ? text('正在打开设备设置…','Opening device settings…') :
            text('正在打开原生会话…','Opening original conversation…')) : state==='SETTINGS_UNSUPPORTED' ?
              text('请先在这台设备更新串门，再打开 DSH 设置。','Update Hopper on this device to open DSH settings.') : <>
            {error(state)}
            <small>{state}</small>
            <button onClick={()=>retry(v=>v+1)}>{text('重新打开','Try again')}</button>
          </>}
        </div>}
      </>}
    </div>
  </section>;
}

function Pane({ p, title, desk, text, error, focused, color }) {
  const log = React.useRef(null);
  const following = React.useRef(true);
  React.useEffect(() => {
    if (log.current && following.current) log.current.scrollTop = log.current.scrollHeight;
  }, [p.messages,focused]);
  const disabled = !!p.blocked || !!p.pending || p.loading;
  React.useEffect(()=>{
    const el = log.current;
    if (!el || typeof ResizeObserver==='undefined') return;
    const observer = new ResizeObserver(()=>{
      if (following.current && el.clientHeight) el.scrollTop=el.scrollHeight;
    });
    observer.observe(el);
    return ()=>observer.disconnect();
  },[]);
  const submit = () => { following.current = true; void desk.submit(p.key); };
  const destination = p.name || p.target;
  return <section className="rdPane" style={{order:desk.get().visible.indexOf(p.key)}} data-desk-pane={p.target} data-session-id={p.sessionId} data-focused={focused || undefined}>
    <div className="rdPaneTop">
      <div><strong><span aria-hidden="true" className="rdMarker" style={color}/>{destination}</strong>
        <div title={title}>{p.workspace && p.workspace + ' / '}{title}</div>
      </div>
      <button aria-label={text('关闭会话面板', 'Close pane')} disabled={p.pending} onClick={() => {
        if (!p.draft || window.confirm(text('关闭此面板并丢弃未发送的草稿？', 'Close this pane and discard its draft?'))) desk.close(p.key);
      }}>×</button>
    </div>
    <div className="rdLog" ref={log} onScroll={({ currentTarget: el }) => {
      following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    }}>
      {p.loading && <p>{text('读取会话…', 'Loading messages…')}</p>}
      {error(p.blocked)}
      {!p.blocked && p.truncated && <p>{text('仅展示最近的消息，完整记录请在目标机查看。', 'Recent messages only. Open the original session for its full history.')}</p>}
      {!p.blocked && p.messages.map((m, i) => <div className={'rdMessage ' + (m.role === 'user' ? 'rdMine' : '')} key={i}>
        <small>{m.role === 'user' ? text('你', 'You') : destination}</small>
        <div>{m.text}</div>
      </div>)}
      {!p.sessionId && !p.blocked && <p>{text('首条消息将在所选工作区创建会话。', 'Your first message starts a session in this workspace.')}</p>}
      {p.busy && <p role="status">{text('正在运行…', 'Running…')}</p>}
    </div>
    <div className="rdCompose">
      {!p.blocked && error(p.error === 'TOO_LARGE' ? 'MESSAGE_TOO_LARGE' : p.error || p.readError)}
      <textarea rows="3" onFocus={()=>desk.markFocused(p.key)} readOnly={disabled} value={p.draft} aria-label={text('发送到 ', 'Send to ') + destination}
        placeholder={text('发送到 ', 'Send to ') + destination} onChange={event => desk.draft(p.key, event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
            event.preventDefault();
            if (!p.busy && !disabled) submit();
          }
        }}/>
      <div className="rdComposeBar"><small>{p.target}</small>
        {p.busy ? <button data-desk-cancel="" disabled={disabled} onClick={() => desk.submit(p.key, 'cancel')}>{text('停止', 'Stop')}</button> :
          <button data-desk-send="" className="rdPrimary" title="Ctrl / ⌘ + Enter" disabled={disabled || !p.draft.trim()} onClick={submit}>
            {p.pending ? text('发送中…', 'Sending…') : text('发送', 'Send')}</button>}
      </div>
    </div>
  </section>;
}

// Chromium's customizable select retains form and keyboard behavior. Older
// engines fall back to their native picker. Never restyle other plugins.
export const pickerCss = `
@supports (appearance:base-select) {
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) select,
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) select::picker(select){appearance:base-select}
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) select{cursor:pointer;align-items:center;gap:4px}
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) select::picker-icon{content:"";width:6px;height:6px;flex:none;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);opacity:.72;margin:-3px 4px 0 0}
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) select:open::picker-icon{transform:rotate(225deg);margin-top:3px}
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) select::picker(select){
  margin-block:4px;box-sizing:border-box;padding:4px;border:1px solid var(--dsw-alias-border-l2,#8885);border-radius:10px;
  color:var(--dsw-alias-label-primary,CanvasText);background:var(--dsw-alias-bg-layer-1,Canvas);
  box-shadow:0 6px 22px #0003;max-height:min(55dvh,340px);max-width:calc(100vw - 16px);overflow-y:auto;overscroll-behavior:contain}
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) option{display:flex;align-items:center;gap:8px;padding:6px 9px;min-height:32px;border-radius:6px;white-space:normal;overflow-wrap:anywhere}
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) option:checked{color:var(--dsw-alias-brand-primary,#4584db);background:color-mix(in srgb,currentColor 12%,transparent)}
 :is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) option:is(:hover,:focus-visible){background:var(--dsw-alias-interactive-bg-hover,#8882)}
 @media(pointer:coarse){:is([data-relay-index],[data-dsh-session-desk],[data-dsh-session-tree]) option{min-height:44px}}
}
`;
export const deskCss = pickerCss+`
[data-dsh-session-desk],[data-dsh-session-tree] {
  --rd-base: var(--dsw-alias-bg-layer-1, #fff);
  --rd-ink: var(--dsw-alias-label-primary, #152334);
  --rd-muted: var(--dsw-alias-label-secondary, #616e80);
  --rd-line: var(--dsw-alias-border-l2, #dae0e7);
  --rd-bg: #f5f7fa; --rd-highlight: #e3edfc; --rd-blue: #245bb6; --rd-warn: #a74c19;
  color:var(--rd-ink);font-family:inherit;font-size:14px;line-height:1.5;
}
[data-dsh-session-desk]{display:flex;flex-direction:column;flex:1;min-height:0;min-width:0;overflow:hidden;background:var(--rd-base);padding-top:var(--dsh-frame-top-clearance,0px)}
:is([data-dsh-session-desk],[data-dsh-session-tree]) *{box-sizing:border-box;min-width:0}
:is([data-dsh-session-desk],[data-dsh-session-tree]) :is(button,select,textarea){font:inherit;color:inherit;outline-offset:2px}
:is([data-dsh-session-desk],[data-dsh-session-tree]) button{padding:6px 10px;border:0;border-radius:8px;cursor:pointer;background:transparent;white-space:nowrap}
:is([data-dsh-session-desk],[data-dsh-session-tree]) button:disabled{opacity:.55;cursor:default}
:is([data-dsh-session-desk],[data-dsh-session-tree]) button:enabled:hover{background:var(--dsw-alias-interactive-bg-hover,var(--rd-bg))}
:is([data-dsh-session-desk],[data-dsh-session-tree]) button[aria-pressed=true]{font-weight:550;background:var(--rd-highlight);color:var(--rd-blue)}
[data-dsh-session-desk] button.rdPrimary{background:#2463c9;color:white;font-weight:600;padding:6px 17px}
[data-dsh-session-desk] button.rdPrimary:enabled:hover{background:#2253ac}
:is([data-dsh-session-desk],[data-dsh-session-tree]) select{background:var(--rd-base);width:100%;border:1px solid var(--rd-line);border-radius:8px;padding:6px}
:is([data-dsh-session-desk],[data-dsh-session-tree]) p{color:var(--rd-muted);margin:5px 0;font-size:13px;overflow-wrap:anywhere}
[data-dsh-session-desk] small{color:var(--rd-muted);font-size:12px}
.rdTop,.rdTabs,.rdItem,.rdPaneTop,.rdComposeBar,.rdCategory,.rdBrowseToggle{display:flex;align-items:center;gap:7px}
.rdTop{padding:8px 14px;min-height:52px;border-bottom:1px solid var(--rd-line);flex-shrink:0;-webkit-app-region:drag}
.rdTop button,.rdTabs{-webkit-app-region:no-drag}
.rdTop button.rdClose,.rdPaneTop button{font-size:20px;line-height:1;padding:6px 9px;color:var(--rd-muted)}
.rdTop>[data-desk-settings]{flex-shrink:0;font-size:13px}
@media (min-width:768px) and (pointer:fine){
 .rdTop button.rdClose{order:1}
 .rdTop>[data-desk-settings]{order:2}
}
.rdBody,.rdPanes{display:flex;min-height:0;flex:1}
.rdNav,.rdMain,.rdPane,.rdGroup{display:flex;flex-direction:column;min-height:0}
.rdMain,.rdPane{flex:1}
.rdNav{width:clamp(214px,21vw,270px);background:var(--rd-bg);border-right:1px solid var(--rd-line);padding:12px;overflow:auto}
.rdTree{padding:4px 0 6px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}

.rdTree .rdCategory{display:flex;align-items:center;font-size:12px;line-height:17px;width:100%;color:var(--rd-muted);padding:6px 8px}
.rdCategory span{margin-left:auto;font-variant-numeric:tabular-nums}
.rdCategory[aria-expanded=true] .rdCaret{transform:rotate(45deg) translateY(-1px)}
.rdCaret{height:5px;width:5px;border-right:1px solid currentColor;border-bottom:1px solid currentColor;transform:rotate(-45deg);margin:0 4px 0 1px}
.rdTree .rdItem{width:100%;text-align:left;font-size:13px;padding:5px 8px}
.rdTree .rdItem svg{flex-shrink:0}
.rdTree .rdShortcut{color:var(--rd-muted);padding-left:30px;font-size:12px}
.rdItem span,.rdPaneTop>div>div,.rdPaneTop strong,.rdComposeBar small,.rdTabs button{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rdDot,.rdPaneTop button,.rdComposeBar button{margin-left:auto;flex-shrink:0}
.rdDot{display:inline-block;width:6px;height:6px;border-radius:50%;background:#18a379}
.rdItem:disabled .rdDot{background:var(--rd-muted)}
.rdGroup{margin:3px 0 6px 15px;padding:3px 1px 2px 10px;border-left:1px solid var(--rd-line);gap:3px;font-size:13px}
.rdGroup>.rdLabel{display:none}
.rdGroup .rdNew{color:var(--rd-blue);text-align:left;padding:5px 7px}
.rdTree .rdError{font-size:12px;padding:5px}
.rdTabs{overflow:auto;flex:1;scrollbar-width:thin;font-size:13px}
.rdTabs button{max-width:212px;flex-shrink:0}
.rdEmpty{margin:auto;text-align:center;padding:25px;max-width:480px}
.rdEmpty strong{font-size:18px;display:block;margin-bottom:12px}
.rdEmpty+.rdPanes,.rdBody[hidden],.rdPane[hidden]{display:none}
.rdNative{display:flex;flex:1;position:relative;min-height:0}
.rdNative iframe{display:block;flex:1;width:100%;height:100%;border:0}
.rdPane .rdNativeTop{padding:2px 6px 2px 14px;border-bottom:1px solid var(--rd-line);font-size:13px}
.rdNativeTop .rdMarker{display:inline-block;vertical-align:1px;margin-right:7px;border-radius:50%;width:8px;height:8px;background:currentColor;color:var(--rm-light,var(--rd-blue))}
.rdPane[data-expanded]{position:fixed;inset:var(--dsh-frame-top-clearance,0px) 0 0;z-index:1050;background:var(--rd-base)}
.rdNativeTop button+button{margin-left:0}
.rdNativeTop .rdExpand{display:inline-flex;align-items:center;justify-content:center}
.rdNativeTop>span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.rdWait{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--rd-base);padding:12px;text-align:center}
.rdPane+.rdPane{border-left:1px solid var(--rd-line)}
.rdPaneTop{padding:14px 18px}
.rdPaneTop>div>div{font-size:12px;color:var(--rd-muted)}
.rdPaneTop strong{display:block;color:var(--rd-blue);font-size:15px}
.rdLog{flex:1;overflow:auto;padding:12px 20px 20px;overscroll-behavior:contain;user-select:text}
.rdMessage{padding:0 0 22px;overflow-wrap:anywhere}
.rdMessage small{display:block;margin-bottom:4px}
.rdMessage>div{white-space:pre-wrap}
.rdMine{text-align:right}
.rdMine>div{display:inline-block;max-width:93%;background:var(--rd-bg);padding:9px 14px;text-align:left;border-radius:14px}
.rdCompose{margin:0 14px 14px;padding:10px 12px;border:1px solid var(--rd-line);border-radius:14px}
.rdCompose:focus-within{border-color:var(--rd-blue)}
.rdCompose textarea{display:block;border:0;background:transparent;width:100%;resize:vertical;max-height:28vh;outline:none}
.rdComposeBar{margin-top:7px}
.rdError{color:var(--rd-warn);font-size:13px;padding:8px;overflow-wrap:anywhere}
.rdPreferences{margin:0 auto;width:min(760px,100%);overflow:auto;padding:22px 18px}
.rdPreferences h2{font-size:18px;margin:0 0 8px}
body[data-ds-dark-theme] :is([data-dsh-session-desk],[data-dsh-session-tree]){
   --rd-base:var(--dsw-alias-bg-layer-1,#171a21);--rd-ink:var(--dsw-alias-label-primary,#eee);
   --rd-muted:var(--dsw-alias-label-secondary,#a0aab8);--rd-line:var(--dsw-alias-border-l2,#373d47);
   --rd-bg:#232830;--rd-highlight:#253d5a;--rd-blue:#91c6ff;--rd-warn:#ffb389;color-scheme:dark
}
.rdCompact,.rdMarker{display:none}
.rdTree .rdGlyph{display:flex;flex:none}
@media (max-width:767px), (max-width:1023px) and (pointer:coarse){
 [data-dsh-session-desk]{max-height:var(--rd-available-height,100dvh);padding-inline:env(safe-area-inset-left,0px) env(safe-area-inset-right,0px)}
 [data-dsh-session-desk] button{min-height:44px;touch-action:manipulation}
 [data-dsh-session-desk] :is(select,textarea){font-size:16px}
 [data-dsh-session-desk] select{min-height:44px}
 .rdTop{padding:3px 7px;gap:4px;min-height:50px}
 .rdTop .rdTabs{display:none}
 .rdTop button.rdClose,.rdPaneTop button{width:44px;flex:none}
 .rdTop .rdBrowseToggle,.rdTop>[data-desk-settings]{padding:4px 7px;font-size:13px;gap:4px}
 .rdCompact{display:flex;flex:1;justify-content:center}
 .rdCompact label{position:relative;display:flex;align-items:center;justify-content:center;min-height:44px;gap:3px;font-size:13px;font-weight:550;white-space:nowrap}
 /* Clip the customizable select's internal label so it can't intercept a tap on ×. */
 .rdTop .rdCompact label select{position:absolute;inset:0;opacity:0;cursor:pointer;height:100%;width:100%;overflow:hidden;padding:0}
 .rdCompact label:focus-within{outline:2px solid var(--rd-blue);border-radius:6px}
 .rdBody.rdBrowse .rdNav{width:100%;padding:8px 10px calc(8px + env(safe-area-inset-bottom,0px));border:none;overflow:hidden}
 .rdBody.rdBrowse .rdMain,.rdPane:not([data-focused]){display:none}
 .rdTree{overflow-y:auto;overflow-x:hidden;flex:1}
 .rdTree .rdCategory{font-size:13px}
 .rdTree .rdItem{font-size:15px;gap:10px}
 .rdTree .rdGroup{gap:5px}
 .rdTree .rdGlyph,.rdMarker{color:var(--rm-light,var(--rd-blue))}
 body[data-ds-dark-theme] :is(.rdTree .rdGlyph,.rdMarker){color:var(--rm-dark,var(--rd-blue))}
 .rdMarker{display:inline-block;vertical-align:2px;margin-right:7px;border-radius:50%;width:8px;height:8px;background:currentColor}
 .rdPaneTop{padding:6px 5px 7px 15px;border-bottom:1px solid var(--rd-line)}
 .rdPaneTop strong{color:var(--rd-ink)}
 .rdLog{padding:15px 14px;overflow-wrap:anywhere;line-height:1.6;font-size:15px}
 .rdMessage{padding-bottom:17px}
 .rdCompose{margin:5px 10px max(10px,env(safe-area-inset-bottom,0px));padding:7px 7px 7px 12px;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:5px}
 /* DSH's fixed 34px diagnostics launcher sits 16px from the right edge. */
 body:has(button[aria-label*="Host CPU"]) .rdCompose{margin-right:58px}
 .rdCompose .rdError{grid-column:1/-1;max-height:64px;overflow:auto}
 .rdCompose textarea{font-size:16px;height:68px;line-height:22px;resize:none;padding:4px 0;overflow:auto}
 .rdComposeBar{margin:0}
 .rdComposeBar small{display:none}
 .rdPreferences{min-height:0;padding:14px 14px calc(20px + env(safe-area-inset-bottom,0px));overscroll-behavior:contain}
}
@media (max-height:500px) and (max-width:1023px){
 .rdPaneTop{padding-block:0}
 .rdCompose textarea{height:44px}
 .rdCompose{padding-block:3px;margin-block:2px max(4px,env(safe-area-inset-bottom,0px))}
}
@media (max-width:375px){.rdTop .rdBrowseToggle svg,.rdTop .rdCountLabel{display:none}}
`+tabCss;
