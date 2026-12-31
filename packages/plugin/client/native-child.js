// The parent owns tab selection. Only the target DSH owns its Session,
// composer, model, commands and plugin state. Never forward calls from a frame.
const validId = x => typeof x === 'string' && !!x.trim() && x.length <= 256 && !/[\0-\x1f]/.test(x);
const settingsNonce = /^(?:[a-f0-9]{32}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i;
const settingsDialog = 'body > [data-document-portal] [role="dialog"][aria-modal="true"][data-shortcut-modal="settings"]';
// The native modal portals beside #root. Never paint the restored conversation
// through its translucent mask, even for a frame when the modal unmounts.
const settingsCss = `
html[inert] body,html body > #root {visibility:hidden!important;opacity:0!important;pointer-events:none!important}
`;
// Only a blank native conversation has a workspace chip in its hero.
export function blankWorkspaceChip(doc,id,expanded=false) {
  const selector='button[aria-haspopup="menu"]:is([aria-label="选择工作区"],[aria-label="Choose workspace"])';
  const chip=doc.querySelector(selector+(expanded?'[aria-expanded="true"]':''));
  if(chip?.closest('[data-content-phase="hero"]')?.getAttribute('data-conversation-session')===id)return chip;
}
export function workspaceLabelMatches(name,label) {
  return name===label || (name==='default-workspace' && ['默认工作区','Default workspace'].includes(label));
}
const frameCss = `
html[inert] body {visibility:hidden!important}
/* Span the left and center tracks without disturbing the native right panel. */
html :has(> [data-rightbar-col]) > :has(+ [data-rightbar-col]) {grid-column:1/3!important}
html :has(> [data-rightbar-col]) {--dsh-frame-leading-clearance:0px!important}
html :has(> [data-rightbar-col]) > :is(:first-child,[data-sidebar-mask]+*,[data-shell-leading],[data-side="sidebar"]),
html [data-mobile-nav-fab-mode="open-drawer"],html [data-sidebar-toggle] {display:none!important}
`;

export function installNativeChild(ctx,call) {
  if (typeof window==='undefined' || window.parent===window ||
      window.location?.hash!=='#dsh-relay-native=1') return false;
  const {parent,document:doc,location:{origin}} = window;
  try {
    // A URL fragment is not permission to communicate across origins.
    if (!origin || origin==='null' || parent.location.origin!==origin) return false;
  } catch { return false; }
  doc.documentElement.inert=true;
  ctx.inject(['sessions','workspaces','uiSession'], scope=>{
    scope.effect(()=>mount(scope,call,parent,origin,doc), 'dsh-relay: native conversation');
  });
  return true;
}

function mount(ctx,call,parent,origin,doc) {
  const {sessions,workspaces,uiWorkspace,uiSession,layout}=ctx;
  const current=uiSession.adapter.current;
  const style=doc.createElement('style');
  style.textContent=frameCss;
  doc.head.append(style);
  let device, request, selected, stopped=false, navigating=false, opened=false, lastTitle;
  const cleanups=[];
  const observer=new window.MutationObserver(check);
  let switching, intentUntil=0, startupRetry, retries=0;
  let picked;
  function intent(event){
    if(!opened || switching)return;
    intentUntil=Date.now()+8000;
    picked=undefined;
    if(request.workspaceSwitch!==true || event?.type!=='click' || !event.isTrusted ||
       sessions.list.getSnapshot().byId[selected]?.blank!==true)return;
    const item=event.target.closest?.('button[role="menuitem"]');
    if(!item || !blankWorkspaceChip(doc,selected,true))return;
    // Native duplicate names are qualified by a path suffix in the menu.
    const qualifier=item.querySelector?.('span[title]');
    picked={label:(qualifier?.firstElementChild??item).textContent.trim(),path:qualifier?.title};
  }
  let pendingBlank=false, phase='CATALOG_TIMEOUT';
  let timeout=window.setTimeout(()=>fail('TIMEOUT'),25000);
  const post=data=>parent.postMessage(data,origin);
  const matches=d=>d?.self===device.target && d.instance===device.instance;
  async function readIdentity() {
    try { return await call({op:'devices'}); }
    catch(error) {
      // On a broken transport the editor stays inert. A real host result
      // (including a denial) is final. Retry only this idempotent read.
      if(stopped || error?.code)throw error;
      await new Promise(resolve=>window.setTimeout(resolve,500));
      if(stopped)throw error;
      return call({op:'devices'});
    }
  }
  function stop() {
    if(stopped)return;
    stopped=true;
    doc.documentElement.inert=true;
    if(request?.type==='relay-native-settings')doc.documentElement.hidden=true;
    window.clearTimeout(timeout);
    window.clearTimeout(switching);
    window.clearTimeout(startupRetry);
    window.removeEventListener('click',intent,true);
    window.removeEventListener('keydown',intent,true);
    window.removeEventListener('message',receive);
    observer.disconnect();
    for(const dispose of cleanups) dispose();
    style.remove();
  }
  function fail(code) {
    if(stopped)return;
    stop();
    post({type:'relay-native-error',code,nonce:request?.nonce || ''});
  }
  function receive(event) {
    const data=event.data;
    if(!device || request || event.source!==parent || event.origin!==origin ||
       !validId(data?.nonce))return;
    const settings=data.type==='relay-native-settings';
    if(settings ? !settingsNonce.test(data.nonce) : data.type!=='relay-native-open')return;
    request=data;
    if(data.target!==device.target || data.instance!==device.instance)return fail('OFFLINE');
    if(settings) {
      if(Object.keys(data).some(key=>!['type','nonce','target','instance'].includes(key)))return fail('INVALID');
      window.clearTimeout(timeout);
      timeout=window.setTimeout(()=>fail('OPEN_TIMEOUT'),40000);
      style.textContent=settingsCss;
      try {
        // The target provides navigation only after settings/describe access
        // and the sidebar slot are ready. Ordinary sessions never wait on it.
        const fiber=ctx.inject(['settingsNavigation'],scope=>{
          if(stopped || navigating)return;
          navigating=true;
          void openSettings(scope).catch(()=>fail('HOST_UNAVAILABLE'));
        });
        if(fiber?.dispose)cleanups.push(()=>fiber.dispose());
      } catch { fail('HOST_UNAVAILABLE'); }
      return;
    }
    if(!validId(data.workspaceId) || (data.sessionId!==undefined && !validId(data.sessionId)))return fail('INVALID');
    // Warming up a device must not consume the user's navigation budget.
    window.clearTimeout(timeout);
    timeout=window.setTimeout(()=>fail(phase),40000);
    check();
  }

  async function openSettings(scope) {
    const actual=await call({op:'devices'});
    if(stopped)return;
    if(!matches(actual))return fail('OFFLINE');
    let shown=false,confirming=false,sawShell=false,retried=false;
    const openModels=()=>scope.settingsNavigation.open({section:'models'});
    const notify=type=>post({type,...device,nonce:request.nonce});
    const modal=()=>doc.querySelector(settingsDialog);
    const inspect=async()=>{
      if(stopped)return;
      const panel=modal();
      if(shown) {
        if(!panel) {
          stop();
          notify('relay-native-settings-closed');
        }
        return;
      }
      if(confirming)return;
      // On first startup DSH's onboarding effect may dismiss the loading
      // shell when the session list arrives. Only recover a shell actually
      // seen in this still-inert frame, never a user dismissal after reveal.
      if(!panel){
        if(!sawShell)return;
        if(retried)return fail('HOST_UNAVAILABLE');
        retried=true;
        sawShell=false;
        const live=await call({op:'devices'});
        if(stopped || shown || confirming)return;
        if(!matches(live))return fail('OFFLINE');
        if(!modal())openModels();
        return;
      }
      sawShell=true;
      // A missing/late section falls back to General. Wait for the Models
      // view's own slot, present even with no footer plugin installed.
      if(!panel.querySelector('[data-slot="settings.models.footer"]'))return;
      confirming=true;
      const currentDevice=await call({op:'devices'});
      if(stopped)return;
      if(!matches(currentDevice))return fail('OFFLINE');
      // New plugins can replace the portal or briefly clear its Models slot
      // while the roster request is in flight. Re-check the live settings
      // modal and wait for its next render without exposing a blank frame.
      const current=modal();
      if(!current)return fail('HOST_UNAVAILABLE');
      if(!current.querySelector('[data-slot="settings.models.footer"]')){
        confirming=false;
        return;
      }
      shown=true;
      window.clearTimeout(timeout);
      doc.documentElement.inert=false;
      notify('relay-native-settings-opened');
    };
    const watcher=new window.MutationObserver(()=>void inspect().catch(()=>fail('HOST_UNAVAILABLE')));
    cleanups.push(()=>watcher.disconnect());
    watcher.observe(doc.body,{childList:true,subtree:true});
    openModels();
    await inspect();
  }

  // DSH restores the last conversation during startup. Never show that
  // selection while waiting for this page's own navigation and React commit.
  function check() {
    if(stopped || !request || request.type==='relay-native-settings')return;

    const list=sessions.list.getSnapshot();
    const catalog=workspaces.list.getSnapshot();
    if(list.phase!=='ready' || catalog.phase!=='ready')return;
    const ws=catalog.items.find(w=>w.workspaceId===request.workspaceId);
    if(!ws)return fail('WORKSPACE_NOT_FOUND');
    // A native action (for example Branch) can select the new session before
    // both stores and the new React composer have committed. Keep that
    // transition inert until the new membership and composer agree. A
    // workspace picker on a new chat can also switch to another blank.
    const next=current.getSnapshot().key;
    if(opened && next!==selected) {
      doc.documentElement.inert=true;
      if(!switching && Date.now()>intentUntil)return fail('SESSION_NOT_FOUND');
      if(!switching) {
        switching=window.setTimeout(()=>fail('SESSION_NOT_FOUND'),8000);
        observer.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-composer-session']});
      }
      const card=doc.querySelector('[data-composer-card][data-composer-session]');
      if(!validId(next) || !Object.hasOwn(list.byId,next) || catalog.archivedSessionIds.includes(next) ||
          card?.getAttribute('data-composer-session')!==next)return;
      const previousWorkspaceId=request.workspaceId;
      if(!ws.sessionIds.includes(next)) {
        if(!picked?.label || list.byId[next].blank!==true)return;
        const dest=catalog.items.find(w=>w.sessionIds.includes(next));
        if(!validId(dest?.workspaceId) || !workspaceLabelMatches(dest.title,picked.label) ||
           (picked.path && picked.path!==dest.path))return;
        request={...request,workspaceId:dest.workspaceId};
      }
      const previous=selected;
      selected=next;
      lastTitle=list.byId[next].title;
      post({type:'relay-native-navigated',...device,previousWorkspaceId,workspaceId:request.workspaceId,
        nonce:request.nonce,previous,sessionId:selected,title:lastTitle?.slice(0,200)});
    }
    if (switching) {
      window.clearTimeout(switching);
      switching=null;
      intentUntil=0;
      picked=undefined;
      observer.disconnect();
      doc.documentElement.inert=false;
      return;
    }
    const id=selected ?? request.sessionId;
    if(id && (!ws.sessionIds.includes(id) || !Object.hasOwn(list.byId,id) || catalog.archivedSessionIds.includes(id))) {
      // A new blank can precede both of its list updates.
      if(request.sessionId || opened || catalog.archivedSessionIds.includes(id))fail('SESSION_NOT_FOUND');
      return;
    }
    const title=selected && list.byId[selected]?.title;
    if (opened && typeof title==='string' && title && title!==lastTitle) {
      lastTitle=title;
      post({type:'relay-native-title',...device,workspaceId:request.workspaceId,sessionId:selected,nonce:request.nonce,title:title.slice(0,200)});
    }
    if(!navigating) {
      navigating=true;
      void navigate().catch(()=>fail('HOST_UNAVAILABLE'));
      return;
    }
    if(!selected || opened)return;
    if(pendingBlank) {
      // connectWorkspace gives us the exact id even if startup restoration
      // wins navigation. Never guess from current or pick another blank.
      if(list.byId[selected].blank!==true)return fail('BLANK_INTERRUPTED');
      pendingBlank=false;
      phase='COMPOSER_TIMEOUT';
      try {uiWorkspace.openSession(selected);} catch {return fail('HOST_UNAVAILABLE');}
      if(stopped || opened)return;
    }
    phase='COMPOSER_TIMEOUT';
    const card=doc.querySelector('[data-composer-card][data-composer-session]');
    if(current.getSnapshot().key!==selected || layout.panelInfo.getSnapshot().activePanelId!==null ||
        card?.getAttribute('data-composer-session')!==selected) {
      // DSH and workspace extensions may finish restoring the last selection
      // after openSession. Re-select only this already validated id while the
      // frame is still inert. Never create a second blank or replay a prompt.
      if(!startupRetry && retries<4) {
        startupRetry=window.setTimeout(async()=>{
          if(stopped || opened)return;
          try {
            const actual=await readIdentity();
            if(stopped || opened)return;
            if(!matches(actual))return fail('OFFLINE');
            check();
            if(stopped || opened)return;
            const ws=workspaces.list.getSnapshot();
            const rows=sessions.list.getSnapshot();
            if(rows.phase==='ready' && ws.phase==='ready' &&
              Object.hasOwn(rows.byId,selected) && !ws.archivedSessionIds.includes(selected) &&
              ws.items.some(w=>w.workspaceId===request.workspaceId && w.sessionIds.includes(selected))) {
              uiWorkspace.openSession(selected);
            }
            startupRetry=null;
            check();
          } catch { fail('HOST_UNAVAILABLE'); }
        },[450,1200,2400,4500][retries++]);
      }
      return;
    }
    opened=true;
    window.clearTimeout(startupRetry);
    window.clearTimeout(timeout);
    observer.disconnect();
    doc.documentElement.inert=false;
    post({type:'relay-native-opened',...device,workspaceId:request.workspaceId,
      ...(request.workspaceSwitch===true ? {workspaceSwitch:true} : {}),
      sessionId:selected,nonce:request.nonce});
  }

  async function navigate() {
    let id=request.sessionId;
    phase='OPEN_TIMEOUT';
    if(id) uiWorkspace.openSession(id);
    else if(typeof uiWorkspace.connectWorkspace==='function') {
      pendingBlank=true;
      id=await uiWorkspace.connectWorkspace(request.workspaceId);
    }
    else await uiWorkspace.openWorkspace(request.workspaceId,blank=>{id=blank});
    // A superseded openWorkspace resolves without invoking its callback.
    if(stopped)return;
    if(!validId(id))return fail('BLANK_INTERRUPTED');
    const actual=await readIdentity();
    if(stopped)return;
    if(!matches(actual))return fail('OFFLINE');
    phase='CATALOG_TIMEOUT';
    selected=id;
    observer.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-composer-session']});
    check();
  }

  for(const store of [sessions.list,workspaces.list,current,layout.panelInfo])cleanups.push(store.subscribe(check));
  window.addEventListener('click',intent,true);
  window.addEventListener('keydown',intent,true);
  window.addEventListener('message',receive);
  void readIdentity().then(({self,instance})=>{
    if(stopped)return;
    if(!validId(self) || !validId(instance))return fail('OFFLINE');
    device={target:self,instance};
    // Start this lease at readiness, not while loading a large plugin set.
    window.clearTimeout(timeout);
    timeout=window.setTimeout(()=>fail('TIMEOUT'),330000);
    // Older parents only recognize the original 90 second lease.
    post({type:'relay-native-ready',...device,settings:true,idleMs:90000,standbyMs:330000});
  }).catch(()=>fail('HOST_UNAVAILABLE'));
  return stop;
}
