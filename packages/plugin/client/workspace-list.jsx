import * as React from 'react';
import {createPortal} from 'react-dom';
import {deviceColors} from './device-colors.js';
import {useIdleReview} from './idle-review.jsx';
import {useBatchArchive} from './batch-archive.jsx';
import {workspaceGroups} from './workspace-groups.js';
import {nativeArchiveFilter, sortRows} from './session-order.js';
import {SortableSession, useSessionSort} from './session-sort.jsx';
import {WorkspaceMenu} from './workspace-menu.jsx';
import {SessionActions} from './session-actions.jsx';
import {ChatTabs,Computer,deskCss,pickerCss} from './session-desk.jsx';
import {bookmarkKey, capture, loadPins, savePins, loadPosition, resolvePosition, savePosition, pruneBookmarks} from './session-bookmarks.js';

const preference = 'dsh-relay.session-list.mode';
function preferredMode(scope) {
  try {
    const mode = window.localStorage.getItem(scope ? scope+'.mode' : preference);
    if (mode === 'flat' || mode === 'machines' || mode === 'workspaces' || mode === 'native') return mode;
  } catch { /* Storage may be disabled. */ }
  return 'machines';
}
export function nativeListOnly(entries) {
  return preferredMode(bookmarkKey(entries.origin,entries.self))==='native';
}
function rememberMode(scope, mode) {
  try { window.localStorage.setItem(scope ? scope+'.mode' : preference,mode); }
  catch { /* Storage may be disabled. */ }
}

// Native rows are already interactive while the relay status is loading.
// Keep explicit navigation on the client, independent of header slot remounts.
export function createWorkspaceNavigation() {
  const listeners = new Set();
  let native = false, scope = null;
  const navigation = {
    cancelled:false,
    interaction:0,
    get:()=>native,
    subscribe(fn) { listeners.add(fn);return ()=>listeners.delete(fn); },
    bindScope(next) {
      if (!next || next === scope) return;
      const initial = !scope;
      scope = next;
      // A selection can precede the first status reply. Never carry that
      // choice to a different relay or device that connects later.
      if (initial && native) rememberMode(scope,'native');
      if (!initial && native) navigation.setNative(false);
    },
    setNative(next) {
      navigation.cancelled = true;
      if (native === next) return;
      native = next;
      if (native && scope) rememberMode(scope,'native');
      for (const fn of listeners) fn();
    },
    attach(doc) {
      if (!doc?.addEventListener) return;
      const userAction = event => {
        const target = event.target;
        navigation.interaction++;
        navigation.cancelled = true;
        if (target?.closest?.('[data-relay-index]')) return;
        // A pointer-down can still turn into a scroll. Wait for activation
        // before changing the list. DSH owns and handles the actual event.
        if (event.type === 'pointerdown') return;
        const list = target?.closest?.('[data-sidebar-list-area]');
        const enter = event.type === 'keydown' && event.key === 'Enter' && !event.isComposing;
        if ((list && list !== target && (event.type === 'click' || enter)) ||
            (enter && target?.closest?.('[data-sidebar-workspace-header] input'))) {
          navigation.setNative(true);
        }
      };
      const events = ['pointerdown','click','keydown'];
      for (const type of events) doc.addEventListener(type,userAction,true);
      return ()=>{for (const type of events) doc.removeEventListener(type,userAction,true);};
    },
  };
  return navigation;
}

function DeviceTip({anchor,name,dismiss,touch}) {
  const bubble = React.useRef(null);
  // The sidebar scrolls and clips its contents. Position just the active hint
  // against the viewport, including after the index refreshes and reorders rows.
  function position(){
    const rect = anchor.getBoundingClientRect();
    const el = bubble.current;
    const {width,height} = el.getBoundingClientRect();
    if(touch){
      el.style.left = Math.max(8,Math.min(window.innerWidth-width-8,rect.right-width))+'px';
      el.style.top = (rect.top>height+14?rect.top-height-6:rect.bottom+6)+'px';
      return;
    }
    const left = rect.right + 10 + width <= window.innerWidth-8 ? rect.right+10 : rect.left-width-10;
    el.style.left = Math.max(8,left)+'px';
    el.style.top = Math.max(8,Math.min(rect.top+(rect.height-height)/2,window.innerHeight-height-8))+'px';
  }
  React.useLayoutEffect(position);
  React.useEffect(()=>{
    const hide = () => dismiss(null);
    const key = e => {if(e.key==='Escape' || e.key==='Tab') hide();};
    const outside = e => {if(!anchor.contains(e.target)) hide();};
    const focus = e => {if(!e.target.contains(anchor)) hide();};
    // Tab can scroll a newly focused row into view after the focus event.
    const scroll = () => {
      const list = anchor.closest('[data-sidebar-list-area]');
      if(touch || !list || !anchor.closest(':focus-visible')) return hide();
      const box = list.getBoundingClientRect(), rect = anchor.getBoundingClientRect();
      if(rect.bottom<=box.top || rect.top>=box.bottom) return hide();
      position();
    };
    window.addEventListener('scroll',scroll,true);
    window.addEventListener('resize',hide);
    window.addEventListener('blur',hide);
    document.addEventListener('keydown',key);
    const pointer = touch ? 'pointerdown' : 'pointermove';
    document.addEventListener(pointer,outside,true);
    document.addEventListener('focusin',focus);
    return ()=>{
      window.removeEventListener('scroll',scroll,true);
      window.removeEventListener('resize',hide);
      window.removeEventListener('blur',hide);
      document.removeEventListener('keydown',key);
      document.removeEventListener(pointer,outside,true);
      document.removeEventListener('focusin',focus);
    };
  },[anchor,dismiss,touch]);
  return createPortal(<span data-rm-tooltip="" role="tooltip" ref={bubble} dir="auto">{name}</span>,document.body);
}

function SessionRow({row,title,name,flat,selected,open,color,touch}) {
  const [anchor,setAnchor] = React.useState(null);
  const icon = React.useRef(null);
  const peer = row.peer;
  const hide = () => setAnchor(null);
  const route = {'data-desk-session':row.id,'data-session-machine':peer.id};
  const label = flat ? title+' · '+name : undefined;
  const caption = <span className="rmTitle">{title}</span>;
  const glyph = flat && (peer.local ? <Computer size={15}/> :
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M7 19h10.5a4.5 4.5 0 0 0 .6-8.96A6.5 6.5 0 0 0 5.4 9.3 5 5 0 0 0 7 19Z"/>
        </svg>);
  if(flat && touch) return <div className="rmRow" {...route} data-selected={selected || undefined}>
    <button type="button" className="rmOpen" aria-pressed={selected} aria-label={label}
      onClick={e=>open(row,e?.altKey)}>{caption}</button>
    <button type="button" className="rmDevice" data-kind={peer.local?'local':'remote'} style={color}
      aria-label={name} aria-expanded={!!anchor} onBlur={hide}
      onClick={e=>setAnchor(anchor ? null : e.currentTarget)}>{glyph}</button>
    {anchor && <DeviceTip touch anchor={anchor} name={name} dismiss={setAnchor}/>}
  </div>;
  return <button type="button" className="rmRow" {...route} aria-pressed={selected} aria-label={label}
    title={[name,row.workspaceName,title].filter(Boolean).join(' / ')}
    onFocus={e=>{if(flat && e.currentTarget.matches(':focus-visible')) setAnchor(icon.current);}}
    onBlur={hide} onClick={e=>{hide();open(row,e?.altKey);}}>
    {caption}
    {flat && <span className="rmDevice" style={color} data-kind={peer.local?'local':'remote'} ref={icon}
      aria-hidden="true" title="" onPointerLeave={hide}
      onPointerMove={e=>{if(!anchor && e.pointerType!=='touch') setAnchor(e.currentTarget);}}>{glyph}</span>}
    {flat && anchor && <DeviceTip anchor={anchor} name={name} dismiss={setAnchor}/>}
  </button>;
}

function WorkspaceHeading({group,color,touch,text,expanded,toggle,create}) {
  const {peer,workspace,label}=group;
  const name=peer.name || peer.id;
  const caption=label+' · '+name;
  const [anchor,setAnchor]=React.useState(null);
  const hide=()=>setAnchor(null);
  return <div className="rmHeading">
    <button type="button" className="rmFold" aria-expanded={expanded}
      title={caption+' / '+workspace.id} aria-label={caption} onClick={toggle}>
      <i/><span>{label}</span>
    </button>
    <button type="button" className="rmDevice" aria-label={name} aria-expanded={!!anchor}
      data-kind={peer.local?'local':'remote'} style={color} onBlur={hide}
      onFocus={e=>{if(!touch && e.currentTarget.matches(':focus-visible')) setAnchor(e.currentTarget);}}
      onPointerEnter={e=>{if(!touch && e.pointerType!=='touch') setAnchor(e.currentTarget);}}
      onPointerLeave={()=>{if(!touch)hide();}}
      onClick={e=>setAnchor(touch && anchor ? null : e.currentTarget)}>
      <Computer size={15}/>
    </button>
    {anchor && <DeviceTip touch={touch} anchor={anchor} name={name} dismiss={hide}/>}
    <button type="button" data-desk-new={peer.id} className="rmPlus"
      aria-label={text('新会话 · ','New chat · ')+caption}
      title={text('新会话 · ','New chat · ')+caption} onClick={create}>＋</button>
  </div>;
}

// Insert a sibling of the native conversation slot so the original composer,
// scroll container and its plugin slots keep their identity and dimensions.
function LocalTabs({desk,state,text,colors,snap,onSettings}){
  const [mount,setMount]=React.useState(null);
  React.useLayoutEffect(()=>{
    const node=document.createElement('div');
    node.setAttribute('data-dsh-local-tabs','');
    node.style.cssText='flex:none;min-width:0';
    const locate=()=>{
      const main=document.querySelector('[data-slot="main"] > [data-slot="main.conversation"]')?.parentElement;
      if(main?.parentElement && node.nextSibling!==main)main.parentElement.insertBefore(node,main);
      if(!main && node.isConnected)node.remove();
    };
    locate();
    setMount(node);
    const observer=new MutationObserver(locate);
    if(node.parentElement)observer.observe(node.parentElement,{childList:true});
    else observer.observe(document.body,{childList:true,subtree:true});
    return ()=>{observer.disconnect();node.remove()};
  },[]);
  const available=p=>p.local || (!snap.error && snap.devices?.self===state.devices?.self &&
    snap.devices?.instance===state.devices?.instance && snap.groups.some(g=>!g.error && g.peer.id===p.target &&
      g.peer.instance===p.instance && (p.deviceSettings ? g.peer.native && g.peer.mutual : g.workspaces.some(w=>w.id===p.workspaceId))));
  return mount && createPortal(<div data-dsh-session-tree="" style={{padding:'var(--dsh-frame-top-clearance,0px) 0 0'}}>
    <style>{deskCss}</style>
    <header className="rdTop">
      <ChatTabs desk={desk} state={state} colors={colors} text={text} available={available}/>
      <button data-desk-settings="" onClick={onSettings}>{text('设备管理','Device management')}</button>
    </header>
  </div>,mount);
}

// DSH exposes a header action, but no list provider. Render into its marked
// scroll area and keep the native tree mounted. On other layouts leave it alone.
function SettingsIcon(){
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
          strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3.2"/>
          <path d="M10 2h4l.6 2.6 2 .9 2.3-1.4 2.7 3-1.5 2.1.7 1.8 2.2.6v3l-2.6.6-.9 1.8 1.3 2-2.7 2.5-2.2-1.4-1.7.6-.5 2h-3.4l-.5-2-1.7-.6-2.2 1.4L3.2 19l1.3-2-.9-1.8-2.6-.6v-3l2.2-.6.7-1.8-1.5-2.1 2.7-3 2.3 1.4 2-.9Z"/>
        </svg>;
}

export function WorkspaceList({desk,index,t,busy,onOpen,onLocal,onLocalNew,onLocalSettings,self,relayOrigin,registry,renderUpdate,navigation:clientNavigation,onActivateLive}) {
  const text = t?.('localeTag') === 'en' ? (_, en) => en : zh => zh;
  const button = React.useRef(null);
  const [area, setArea] = React.useState(null);
  const scope = bookmarkKey(relayOrigin,self);
  const [viewMode, setMode] = React.useState(()=>({scope,mode:preferredMode(scope)}));
  const [navigation] = React.useState(()=>clientNavigation ?? createWorkspaceNavigation());
  React.useEffect(()=>navigation.bindScope(scope),[navigation,scope]);
  const native = React.useSyncExternalStore(navigation.subscribe,navigation.get);
  const mode = native ? 'native' : viewMode.scope === scope ? viewMode.mode : preferredMode(scope);
  const startup = React.useRef({scope, position: null, initialized:false});
  const [status,setStatus] = React.useState('');
  const [folded,fold] = React.useState({});
  const [depth, setDepth] = React.useState({});
  const [limit,setLimit] = React.useState(80);
  const snap = React.useSyncExternalStore(index.subscribe,index.get);
  const state = React.useSyncExternalStore(desk.subscribe,desk.get);
  const active = !!area && mode !== 'native';
  const [order,setOrder] = useSessionSort(scope,area,active,snap.rows);
  const filter=snap.filter || 'active';
  const batch=useBatchArchive(index,JSON.stringify([scope,snap.devices?.instance,mode,filter]),text,setStatus);
  const setFilter=value=>index.setFilter(value);
  React.useEffect(()=>{
    const header = button.current?.closest('[data-sidebar-workspace-header]');
    const region = header?.parentElement?.querySelector(':scope > [data-sidebar-list-area]');
    if (region && region.parentElement === header.parentElement) setArea(region);
  },[]);
  React.useEffect(()=>{
    const view = window.matchMedia('(min-width: 1024px), (min-width: 901px) and (pointer: fine)');
    const sync = () => desk.sidebar(active && view.matches);
    sync();
    view.addEventListener('change',sync);
    return ()=>{view.removeEventListener('change',sync);desk.sidebar(false);};
  },[active,desk]);
  // Load pins after the visible-position restore has had a chance to run.
  // A hidden pin must never make the desk look occupied during that restore.
  const pins=React.useRef(null);
  React.useEffect(()=>{
    if(!scope)return;
    const saved=pins.current={entries:loadPins(scope)};
    const current=()=> {
      const s=desk.get();
      return s.pinnedKeys.map(key=>s.panes.find(p=>p.key===key));
    };
    const identity=panes=>JSON.stringify(panes.map(p=>[p.target,p.workspaceId,p.sessionId]));
    let previous=identity(current());
    return desk.subscribe(()=>{
      if(desk.get().devices?.self!==self)return;
      const tabs=current(), next=identity(tabs);
      if(previous===next)return;
      previous=next;
      if(saved.restoring)return;
      saved.entries=[];
      savePins(scope,tabs);
    });
  },[scope,self,desk]);
  // Never persist the desk itself. Unmounting the main panel also calls hide(),
  // so only an explicit last-tab close should remove a previous position.
  React.useEffect(()=>{
    if (!scope || !active) return;
    if (!startup.current.initialized && startup.current.scope === scope) {
      startup.current = {scope, initialized:true, position:navigation.cancelled ? null : loadPosition(scope)};
    }
    let previous = null;
    const save = () => {
      const s = desk.get();
      if(!s.inView && s.panes.some(p=>p.key===s.focused && p.local)){
        if(previous!==false)savePosition(scope,null);
        previous=false;
        return;
      }
      if (!s.inView || s.preview || s.preferences || s.devices?.self !== self) return;
      const position = capture(s);
      const encoded = JSON.stringify(position);
      if (encoded === previous || (!position && (!previous || s.panes.length))) return;
      previous = encoded;
      startup.current.position = null;
      savePosition(scope,position);
    };
    save();
    return desk.subscribe(save);
  },[active,desk,scope,self,navigation]);
  React.useEffect(()=>{
    if (!scope || !registry?.current.known || registry.self !== self) return;
    const ids = new Set([self, ...registry.remotes.map(p=>p.id)]);
    if (ids.has('')) return;
    pruneBookmarks(scope,ids);
    const saved=pins.current;
    if (saved) saved.entries=saved.entries.filter(p=>ids.has(p.target));
    const start=startup.current;
    if (start.scope===scope && start.position) start.position=loadPosition(scope);
  },[registry,scope,self]);
  React.useEffect(()=>{
    const saved=pins.current;
    if(!active || !scope || !saved?.entries.length || startup.current.position ||
       snap.loading || snap.error || snap.devices?.self!==self || (state.inView && !state.panes.length))return;
    saved.restoring=true;
    try {desk.restorePins(saved.entries,snap)}
    finally {saved.restoring=false}
  },[scope,self,active,snap,desk,state.inView,state.panes.length]);
  React.useEffect(()=>{
    const start = startup.current;
    if (!active || !scope || start.scope !== scope || !start.position) return;
    if (navigation.cancelled || state.inView || state.panes.length) { start.position = null; return; }
    const resume = resolvePosition(start.position,snap,self);
    if (resume && !document.hidden) {
      start.position = null;
      navigation.cancelled = true;
      onOpen('',false,null,resume);
    }
  },[active,scope,snap,self,state.inView,state.panes.length,onOpen,navigation]);

  // A deliberate hover or press on the new chat button gives the remote DSH
  // time to boot. Don't start one on every device while rendering the list.
  React.useEffect(()=>{
    if (!active || !desk.warmup) return;
    const pool = desk.warmup;
    let timer;
    const check = () => {
      const snapshot=index.get();
      if (snapshot.error) {pool.clear();desk.retained.clear()}
      else if (snapshot.devices) {
        pool.check(snapshot.devices,snapshot.groups);
        desk.retained.check(snapshot.devices,snapshot.groups);
      }
    };
    const off=index.subscribe(check);
    const cancel = () => clearTimeout(timer);
    const intent = event => {
      if (event.type.startsWith('pointer') && (event.pointerType==='touch' || event.isPrimary===false)) return;
      if (event.type==='pointerdown' && event.button!==0) return;
      if (event.type==='focusin' && !event.target.matches?.(':focus-visible')) return;
      if (event.target.closest?.('button.rmDevice') || event.target.closest?.('[data-rm-archived]')) return;
      const el=event.target.closest?.('[data-desk-new],[data-session-machine],.rmFold[aria-expanded="false"]');
      if (!el || !area.contains(el) || el.contains(event.relatedTarget)) return;
      const target=el.dataset.deskNew || el.dataset.sessionMachine || el.closest('[data-rm-host]')?.dataset.rmHost;
      const begin=()=>{
        const snapshot=index.get(), current=desk.get();
        const group=snapshot.groups.find(g=>g.peer.id===target);
        if (!el.isConnected || document.hidden || current.rechecking || snapshot.error || group?.error || !group?.workspaces?.length ||
            group.workspaces.some(w=>desk.retained.recent({target,instance:group.peer.instance,workspaceId:w.id,
              sessionId:el.dataset.deskSession})) ||
            current.panes.some(p=>p.native && (!p.blocked || desk.retained.has(p)) && p.target===target &&
              p.instance===group.peer.instance && p.sessionId===el.dataset.deskSession)) return;
        pool.prepare(snapshot.devices,group.peer,desk.spareCapacity()-desk.retained.closedCount());
      };
      cancel();
      if (event.type==='pointerdown' || event.type==='click') begin();
      else timer=setTimeout(begin,200);
    };
    const leave=event=>{
      const el=event.target.closest?.('[data-desk-new],[data-session-machine],.rmFold');
      if (el && !el.contains(event.relatedTarget)) cancel();
    };
    const events=['pointerover','focusin','pointerdown','click'];
    for (const name of events) area.addEventListener(name,intent,true);
    area.addEventListener('pointerout',leave,true);
    area.addEventListener('focusout',leave,true);
    document.addEventListener('visibilitychange',check);
    return ()=>{
      off();cancel();
      for (const name of events) area.removeEventListener(name,intent,true);
      area.removeEventListener('pointerout',leave,true);
      area.removeEventListener('focusout',leave,true);
      document.removeEventListener('visibilitychange',check);
    };
  },[active,desk,index,area]);

  const openIds = state.panes.map(p=>p.sessionId || '').join('/');
  React.useEffect(()=>{
    if (!active) return;
    let stopped = false, timer, first = true;
    const refresh = async () => {
      clearTimeout(timer);
      if (!document.hidden) {
        // Changing the initial filter already refreshes the index.
        const saved = first && nativeArchiveFilter();
        first = false;
        if (saved && saved !== index.get().filter) await index.setFilter(saved);
        else await index.refresh();
      }
      if (!stopped) timer = setTimeout(refresh, 9000);
    };
    void refresh();
    document.addEventListener('visibilitychange',refresh);
    return () => {
      stopped=true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange',refresh);
      index.clear();
    };
  },[active,index,self,scope]);
  React.useEffect(()=>{
    if (!active || !openIds) return;
    const timer = setTimeout(()=>index.refresh(),600);
    return ()=>clearTimeout(timer);
  },[openIds,active,index]);

  function choose(value) {
    if (value === 'native') {
      desk.warmup?.clear();
      startup.current = {scope, initialized:true, position:null};
    }
    setMode({scope,mode:value});
    rememberMode(scope,value);
    navigation.setNative(value === 'native');
    setLimit(80);
    setStatus('');
    if (area) area.scrollTop=0;
  }
  const alert = text('会话暂不可用，请刷新列表。','Session unavailable. Refresh the list.');
  const open = async (row,split=false) => {
    navigation.cancelled = true;
    startup.current.position = null;
    if (row.archived) {
      setStatus(text('请先取消归档，再打开会话。','Unarchive the session to open it.'));
      return;
    }
    setStatus('');
    try {
      if (row.peer.local && !(split && state.inView)) {
        if (row.id) onLocal(row.id);
        else await onLocalNew(row.workspaceId,row.fallback);
        savePosition(scope,null);
      } else {
        const source=snap.devices && {self:snap.devices.self,instance:snap.devices.instance};
        const peer=row.peer;
        // Selecting a running native tab is the same action in either strip.
        // Parked pages always go through open and its fresh roster/catalog.
        const live=state.inView && !state.preferences && !state.problem && !split && row.id &&
          source && source.self===state.devices?.self && source.instance===state.devices?.instance &&
          peer.online && peer.native && peer.mutual && state.panes.find(p=>p.native && !p.local && !p.blocked &&
            !p.retired && p.target===peer.id && p.instance===peer.instance &&
            p.workspaceId===row.workspaceId && p.sessionId===row.id);
        if(live && live.resumeId===peer.resumeId){
          // Selecting the same panel dismisses the native touch drawer. A
          // fresh openDesk request would redo discovery and hide the editor.
          onActivateLive?.();
          return desk.activate(live.key);
        }
        onOpen('',false,{id:row.id,title:row.title,split:!!split,workspaceId:row.workspaceId,source,
          peer:{id:peer.id,instance:peer.instance,native:peer.native,local:peer.local,mutual:peer.mutual}});
      }
    } catch { setStatus(alert); }
  };
  const openSettings=peer=>{
    navigation.cancelled=true;
    startup.current.position=null;
    setStatus('');
    try {
      if(peer.local)return onLocalSettings();
      const {self,instance}=snap.devices;
      onOpen('',false,{deviceSettings:true,source:{self,instance},
        peer:{id:peer.id,instance:peer.instance,native:peer.native,mutual:peer.mutual}});
    } catch { setStatus(text('暂时无法打开 DSH 设置，请检查该设备的设置权限。','DSH settings are unavailable. Check access on this device.')); }
  };
  // The native composer already has its own workspace chooser. Keep the
  // active project's context, independent of sidebar sorting or folding.
  function newOnMachine({peer,workspaces,rows},split) {
    const visible=state.panes.filter(p=>!p.blocked && !p.retired && p.target===peer.id &&
      p.instance===peer.instance && state.visible.includes(p.key));
    const active=visible.find(p=>p.key===state.focused) ?? visible[0];
    const recent=rows.reduce((best,row)=>!row.archived && (!best || row.updatedAt>best.updatedAt) ? row : best,undefined);
    const workspace=workspaces.find(w=>w.id===active?.workspaceId) ??
      workspaces.find(w=>w.id===recent?.workspaceId) ?? workspaces[0];
    if(peer.local && !(split && state.inView))return open({peer,fallback:workspace.id});
    return open({peer,workspaceId:workspace.id},split);
  }
  const act = async (row,action,title) => {
    const interaction=navigation.interaction;
    setStatus('');
    try {
      if (action==='copy') {
        await navigator.clipboard.writeText(row.id);
        setStatus(text('已复制 Session ID','Session ID copied'));
        return;
      }
      const result=await index.organize(row,action,title);
      if (navigation.get() || index.get().devices?.instance!==snap.devices?.instance) return;
      if (action==='archive') {
        setStatus(<>{text('已归档','Archived')} <button type="button" onClick={()=>act(row,'restore')}>
          {text('撤销','Undo')}</button></>);
      }
      if (action==='restore') setStatus(text('已取消归档','Unarchived'));
      if (action==='fork' && result.sessionId && interaction===navigation.interaction) {
        const clone=index.get().rows.find(r=>r.peer.id===row.peer.id && r.peer.instance===row.peer.instance &&
          r.workspaceId===row.workspaceId && r.id===result.sessionId);
        if (clone) await open(clone);
        else setStatus(text('已分叉，请刷新列表。','Fork created. Refresh the list.'));
      }
    } catch (e) {
      setStatus(e?.code==='BUSY'?text('会话正在运行，请稍后重试。','Session busy. Try again later.'):alert);
    }
  };
  const machine = p=>p.name || p.id;
  const touch = window.matchMedia?.('(pointer: coarse)').matches;
  const colors = deviceColors((snap.groups || []).map(g=>g.peer));
  const rowButton = (row, flat) => {
    const title = row.title || text('未命名会话','Untitled');
    const peer = row.peer;
    const checkbox=batch.entry(row,title,machine(peer));
    if(checkbox) return checkbox;
    const selected = state.panes.some(p => (state.inView ? state.visible.includes(p.key) : p.local && state.focused===p.key) &&
      p.target===peer.id && p.instance===peer.instance && p.sessionId===row.id && p.workspaceId===row.workspaceId);
    return <SortableSession key={JSON.stringify([peer.id,peer.instance,row.workspaceId,row.id])} row={row} order={order} text={text}>
      <SessionActions row={row} text={text} act={act}
        split={state.inView && !row.archived ? ()=>open(row,true) : undefined}>
        <SessionRow row={row} touch={touch} color={colors.get(peer.id)} title={title} name={machine(peer)} flat={flat} selected={selected} open={open}/>
      </SessionActions>
    </SortableSession>;
  };
  const more = g=> g.next && <button key={g.peer.id} className="rmMore" disabled={g.loading}
    onClick={()=>index.more(g.peer.id)}>{text('加载更多','Load more')} · {machine(g.peer)}</button>;
  const info = g=> !g.peer.online ? text('离线','Offline') : !g.peer.capable ? text('需升级','Update') :
    g.error==='DENIED' ? (g.peer.mutual ? text('对方已限制','Restricted') : text('未连接','Not connected')) : g.error ? text('重试','Retry') : '';
  const rank = p => p.local ? 0 : !p.online ? 3 : !p.capable ? 2 : 1;
  const groups = [...(snap.groups || [])].sort((a,b)=>rank(a.peer)-rank(b.peer));
  const rows = !active || mode==='machines' ? [] : sortRows(snap.rows || [],order);
  const projects = active && mode==='workspaces'
    ? workspaceGroups(groups,rows,order).filter(group=>filter!=='archived' || group.rows.length) : [];
  const updates = peer => !peer.local && peer.online && renderUpdate?.(peer);
  const canPair = peer => !peer.local && peer.online && peer.pairing === true && peer.mutual !== true;
  const connect = peer => canPair(peer) &&
    <button type="button" className="rmConnect" data-rm-connect={peer.id} onClick={()=>onOpen(peer.id,true)}>
      {text('连接','Connect')}</button>;
  const hint = text('尚未连接，请在设备管理中输入设备码。','Enter the device code under Device management to connect.');
  const tabs=!state.inView && (state.panes.some(p=>p.local && p.key===state.focused) ||
    (!state.focused && !!state.pinnedKeys?.length)) &&
    <LocalTabs desk={desk} state={state} text={text} colors={colors} snap={snap} onSettings={()=>onOpen('',true)}/>;
  const idleReview=useIdleReview({index,snap,scope,active,text,colors});
  // Collect visible rows before evaluating the batch action.
  const header = () => <WorkspaceMenu button={button} area={area} busy={busy} text={text}
    mode={active ? mode : 'native'} order={order?.mode || order} filter={filter}
    group={choose} sort={setOrder} archive={setFilter}
    review={active ? idleReview.open : null} batch={active ? batch.action() : null} manage={()=>onOpen('',true)} settingsIcon={<SettingsIcon/>}/>;
  if (!active) return <>{header()}{tabs}</>;
  const list=<>
    {snap.error && <button className="rmMore" onClick={()=>index.refresh()}>{text('重新连接','Reconnect')}</button>}
    {!groups.length && !snap.error && <p>{text('读取会话…','Loading…')}</p>}
    {mode!=='machines' ? <>
      {groups.map(g=>{
        const action=!g.peer.maintenance && updates(g.peer), pair=connect(g.peer);
        return (action || pair) ? <div key={g.peer.id} className="rmHeading"><span style={{flex:1}}>{machine(g.peer)}</span>{pair}{action}</div> : null;
      })}
      {mode==='workspaces' ? <>
        {projects.slice(0,limit).map(group=>{
          const {key,peer,workspace,rows}=group;
          const expanded=folded[key]===undefined ? rows.length>0 : !folded[key];
          const count=depth[key] || 6;
          return <section key={key} className="rmWorkspace" data-rm-workspace={workspace.id} data-rm-host={peer.id}>
            <WorkspaceHeading group={group} color={colors.get(peer.id)} touch={touch} text={text} expanded={expanded}
              toggle={()=>fold({...folded,[key]:expanded})}
              create={e=>{fold({...folded,[key]:false});void open({peer,workspaceId:workspace.id,workspaceName:workspace.name},e?.altKey);}}/>
            {expanded && <div className="rmChildren">
              {!rows.length && <p>{group.loading ? text('读取中…','Loading…') :
                group.hasMore ? text('可在列表底部加载更早的会话','Load older sessions below') : text('暂无会话','No sessions')}</p>}
              {rows.slice(0,count).map(r=>rowButton(r,true))}
              {rows.length>count && <button className="rmMore" onClick={()=>setDepth({...depth,[key]:count+50})}>
                {text('显示更多','Show more')}</button>}
            </div>}
          </section>;
        })}
        {!projects.length && !snap.loading && <p>{text('暂无可见工作区','No workspaces available')}</p>}
      </> : <>
        {rows.slice(0,limit).map(r=>rowButton(r,true))}
        {!rows.length && !snap.loading && <p>{text('暂无可见会话','No sessions available')}</p>}
      </>}
      {limit<(mode==='workspaces'?projects:rows).length &&
        <button className="rmMore" onClick={()=>setLimit(limit+80)}>{text('显示更多','Show more')}</button>}
      {(mode==='workspaces' || limit>=rows.length) && groups.map(more)}
      {groups.some(g=>g.error==='DENIED' && !g.peer.mutual) && <p>{hint}</p>}
    </> : groups.map(g=>{
      const peer=g.peer, name=machine(peer), msg=info(g);
      const expanded=folded[peer.id]===undefined ? !msg : !folded[peer.id];
      const count=depth[peer.id] || 6;
      const ready=peer.online && peer.capable && !canPair(peer) && !g.error;
      return <section className="rmMachine" key={peer.id} data-rm-host={peer.id}>
        <div className="rmHeading">
          <button className="rmFold" data-desk-device={peer.id} title={peer.id} aria-expanded={expanded}
            onClick={()=>fold({...folded,[peer.id]:expanded})}>
            <i/><span className="rmGlyph" style={colors.get(peer.id)}><Computer size={14}/></span><span>{name}</span>
            {msg ? (!canPair(peer) && (peer.capable || !peer.online || !renderUpdate) && msg.trim() && <small>{msg}</small>) : <small>{peer.local ? text('本机','Local') : ''}</small>}
          </button>
          {connect(peer)}{updates(peer)}
          {(peer.local ? !!onLocalSettings : ready && peer.native && peer.mutual && peer.instance && snap.devices) &&
            <button type="button" className="rmDeviceSettings" data-dsh-settings-device={peer.id}
              title={text('DSH 设置 · ','DSH settings · ')+name} aria-label={text('DSH 设置 · ','DSH settings · ')+name}
              onClick={()=>openSettings(peer)}><SettingsIcon/></button>}
          {ready && g.workspaces?.length>0 && <button type="button" data-desk-new={peer.id} className="rmPlus"
            aria-label={text('新会话 · ','New chat · ')+name} title={text('新会话 · ','New chat · ')+name+
              (peer.local && state.inView?text('（按住 Alt / Option 并排打开）',' (Hold Alt / Option to open alongside)'):'')}
            onClick={e=>void newOnMachine(g,e?.altKey)}>＋</button>}
        </div>
        {expanded && <div className="rmChildren">
          {msg && <p>{g.error==='DENIED' && !g.peer.mutual?hint:msg}</p>}
          {g.error && peer.online && peer.capable && <button className="rmMore" onClick={()=>index.refresh()}>{text('重新检查','Check again')}</button>}
          {ready && !g.rows?.length && <p>{g.loading?text('读取中…','Loading…'):text('暂无会话','No sessions')}</p>}
          {ready && sortRows(g.rows || [],order).slice(0,count).map(r=>rowButton(r,false))}
          {ready && (g.rows.length>count ? <button className="rmMore" onClick={()=>setDepth({...depth,[peer.id]:count+50})}>
            {text('显示更多','Show more')}</button> : more(g))}
        </div>}
      </section>;
    })}
  </>;
  return <>{header()}{tabs}{idleReview.modal}
    {createPortal(<div data-relay-index={mode}>
    <style>{css}</style>
    {idleReview.notice}
    {batch.toolbar()}
    {status && <div role="alert">{status}</div>}
    {list}
  </div>,area)}</>;
}

const css=pickerCss+`
/* Search temporarily restores native results. No host nodes are moved. */
[data-sidebar-workspace-header]:not(:has(input[tabindex="0"])) ~ [data-sidebar-list-area]:has(> [data-relay-index]) > :not([data-relay-index]) {display:none!important}
[data-sidebar-workspace-header]:has(input[tabindex="0"]) ~ [data-sidebar-list-area] > [data-relay-index]{display:none}
[data-relay-index]{--ink:var(--dsw-alias-label-primary,#26292d);--muted:var(--dsw-alias-label-secondary,#727781);--hover:var(--dsw-alias-interactive-bg-hover,#8881);--accent:var(--dsw-alias-brand-primary,#4277d5);color:var(--ink);font:inherit;font-size:13px;min-width:0;padding:1px 0 6px}
[data-relay-index] *{box-sizing:border-box;min-width:0}
[data-relay-index] button{background:transparent;color:inherit;border:none;cursor:pointer;display:flex;align-items:center;gap:6px;white-space:nowrap;min-height:29px;font:inherit;text-align:left;padding:4px 7px;border-radius:7px}
[data-relay-index] button:hover{background:var(--hover)}
[data-relay-index] button:disabled{opacity:.5;cursor:default}
[data-relay-index] .riNotice{background:color-mix(in srgb,var(--accent) 8%,transparent);border-radius:8px;color:var(--accent);display:flex;align-items:center;margin:4px 3px 7px;font-size:12px}
[data-relay-index] .riNotice button{min-height:34px}
[data-relay-index] .riNotice button:first-child{flex:1}
[data-relay-index] .riNotice button:last-child{font-size:16px;color:var(--muted);min-width:31px;justify-content:center}
[data-relay-index] .riNotice span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
[data-relay-index] .riNotice strong{margin-left:auto;font-weight:500}
[data-relay-index] .rmBatch{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:2px;padding:2px 4px;color:var(--accent)}
[data-relay-index] .rmBatch[data-selecting]{position:sticky;top:0;z-index:3;background:var(--dsw-alias-bg-layer-1,Canvas)}
[data-relay-index]:has(.rmCheck){position:relative}
[data-relay-index] .rmCheck{user-select:none;-webkit-user-select:none}
[data-relay-index] .rmCheck:has(input:checked){background:color-mix(in srgb,var(--accent) 10%,transparent)}
[data-relay-index] .rmMarquee{position:absolute;left:2px;right:2px;pointer-events:none;border:1px solid var(--accent);border-radius:7px;z-index:2}
[data-relay-index] .rmDragHint{width:100%;font-size:11px;color:var(--muted);padding:2px 7px}
@media(pointer:coarse){[data-relay-index] .rmDragHint{display:none}}
[data-relay-index] .rmCheck .rmTitle{flex:1;white-space:nowrap}
@media(pointer:coarse){[data-relay-index] label.rmCheck{min-height:44px}}
[data-relay-index] .rmCheck{display:flex;align-items:center;gap:6px;min-height:34px;padding:4px 7px;cursor:pointer;border-radius:7px}
[data-relay-index] .rmCheck:hover{background:var(--hover)}
[data-relay-index] .rmCheck input{flex:none;accent-color:var(--accent)}
[data-relay-index] .rmCheck:has(input:disabled){opacity:.55;cursor:default}
[data-relay-index] .rmCheck small{max-width:35%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--muted)}
[data-relay-index] .rmEntry{position:relative;display:flex;align-items:center;flex:1;min-width:0}
[data-relay-index] .rmEntry>.rmRow{width:0;flex:1}
[data-relay-index] .rmInline{display:none;flex-shrink:0}
[data-relay-index] .rmEntry:is(:hover,:focus-within) .rmInline{display:flex}
[data-relay-index] .rmInline button{padding:3px;justify-content:center}
/* The target under the pointer must not move when its tools become visible. */
@media not all and (pointer:coarse){
 [data-relay-index] .rmInline{position:absolute;right:3px}
 [data-relay-index] .rmEntry:has(.rmDevice) .rmInline{right:29px}
 [data-relay-index] .rmEntry:is(:hover,:focus-within) .rmTitle{margin-right:66px}
}
[data-relay-index] .rmBadge{color:var(--muted);display:flex;flex:none}
[data-relay-index] .rmUnread{width:7px;height:7px;background:#3478dc;border-radius:50%;flex:none}
body[data-ds-dark-theme] [data-relay-index] .rmUnread{background:#80b8ff}
[data-relay-index] [data-rm-archived] .rmTitle{color:var(--muted)}
[data-relay-index] [role=alert]{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
[data-relay-index] [role=alert] button{color:var(--accent)}
[data-rm-options]{position:fixed;z-index:100000;width:182px;padding:5px;box-sizing:border-box;max-height:calc(100dvh - 10px);overflow:auto;border:1px solid #8884;border-radius:10px;box-shadow:0 4px 16px #0002;background:var(--dsw-alias-bg-layer-1,Canvas);color:var(--dsw-alias-label-primary,CanvasText);font-size:13px}
[data-rm-options] button,[data-rm-options] input{display:block;box-sizing:border-box;width:100%;text-align:left;padding:8px 10px;font:inherit;color:inherit;background:transparent;border:none;border-radius:6px}
[data-rm-options] input{border:1px solid #8887}
[data-rm-options] button{cursor:pointer}
[data-rm-options] button:hover{background:var(--dsw-alias-interactive-bg-hover,#8882)}
@media(pointer:coarse){
 [data-relay-index] .rmInline{display:flex}
 [data-relay-index] .rmInline button:not([data-rm-action=menu]){display:none}
 [data-relay-index] .rmInline button,[data-rm-options] button{min-height:44px;min-width:40px}
}
[data-relay-index] .rmHeading{display:flex;align-items:center;gap:3px}
[data-relay-index] .rmHeading{margin-top:1px}
[data-relay-index] .rmHeading button,[data-relay-index] button.rmRow{min-height:32px}
[data-relay-index] .rmFold{flex:1;font-weight:500}
[data-relay-index] span,[data-relay-index] small{overflow:hidden;text-overflow:ellipsis}
[data-relay-index] small{font-size:11px;color:var(--muted);margin-left:auto;flex:none;max-width:42%;text-overflow:ellipsis}
[data-relay-index] svg{flex:none;color:var(--muted)}
[data-relay-index] .rmFold i{flex:none;width:5px;height:5px;transform:rotate(-45deg);border:solid var(--muted);border-width:0 1px 1px 0;margin:0 6px 0 5px}
[data-relay-index] .rmFold[aria-expanded=true] i{transform:rotate(45deg)}
[data-relay-index] .rmConnect{font-size:12px;padding:2px 5px;color:var(--accent);flex:none}
[data-relay-index] button.rmDeviceSettings{display:grid;place-items:center;color:var(--muted)}
[data-relay-index] .rmPlus{color:var(--muted);font-size:16px;padding:1px 6px}
[data-relay-index] .rmChildren{border-left:1px solid var(--dsw-alias-border-l2,#8883);margin-left:13px;padding-left:8px}
[data-relay-index] .rmRow{width:100%;padding:6px 8px}
[data-relay-index] .rmRow[aria-pressed=true]{background:var(--hover);color:var(--accent)}
[data-relay-index] .rmDevice{display:grid;place-items:center;margin-left:auto;flex:0 0 18px;height:18px}
[data-relay-index] .rmGlyph{display:flex;flex:none}
[data-relay-index] :is(.rmDevice,.rmGlyph)>svg{color:var(--rm-light);stroke-width:1.9}
body[data-ds-dark-theme] [data-relay-index] :is(.rmDevice,.rmGlyph)>svg{color:var(--rm-dark)}
[data-relay-index] div.rmRow{display:flex;align-items:center;padding:0;border-radius:8px}
[data-relay-index] div.rmRow[data-selected]{background:var(--hover);color:var(--accent)}
[data-relay-index] .rmOpen{flex:1;min-height:44px;padding:7px 4px 7px 8px;overflow:hidden}
[data-relay-index] button.rmDevice{flex-basis:44px;height:44px;padding:0}
[data-relay-index] button.rmDevice[aria-expanded=true]{background:var(--hover)}
[data-relay-index] button.rmDevice svg{width:18px;height:18px}
[data-relay-index] .rmHeading :is(button.rmDevice,button.rmDeviceSettings,button.rmPlus){flex:0 0 28px;height:32px;padding:0;justify-content:center}
[data-relay-index] .rmHeading :is(button.rmDevice,button.rmDeviceSettings) svg{width:15px;height:15px}
@media(pointer:coarse){
 [data-relay-index]{font-size:14px;padding-bottom:env(safe-area-inset-bottom,0px)}
 [data-relay-index] button,[data-relay-index] button.rmRow,[data-relay-index] .rmHeading button{min-height:44px;touch-action:manipulation}
 [data-relay-index] button[data-rm-move]{min-width:32px}
 [data-relay-index] .rmHeading{gap:0}
 [data-relay-index] .rmHeading :is(button.rmDevice,button.rmDeviceSettings,button.rmPlus){flex-basis:44px;height:44px}
 [data-relay-index] .rmHeading :is(button.rmDevice,button.rmDeviceSettings) svg{width:18px;height:18px}
 [data-relay-index] .rmHeading :is(.rmPlus,.rmAsk){min-width:44px;justify-content:center}
 [data-relay-index] .rmFold{padding-inline:4px}
 [data-relay-index] .rmFold>span:last-of-type{white-space:normal;overflow-wrap:anywhere}
}
[data-rm-tooltip]{position:fixed;z-index:1601;pointer-events:none;box-sizing:border-box;width:max-content;max-width:min(320px,100vw - 16px);overflow-wrap:anywhere;padding:3px 8px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-tooltip-bg,#26292d);color:var(--dsw-alias-tooltip-label,#fff);font-size:13px;line-height:20px}
[data-relay-index] p,[data-relay-index] .rmMore,[data-relay-index] [role=alert]{font:inherit;font-size:12px;color:var(--muted);padding:4px 8px;margin:0}
`;
