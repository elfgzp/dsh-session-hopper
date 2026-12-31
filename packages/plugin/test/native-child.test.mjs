import assert from 'node:assert/strict';
import {test} from 'node:test';
import {installNativeChild} from '../client/native-child.js';

const tick = () => new Promise(resolve=>setImmediate(resolve));
function store(value) {
  const listeners = new Set();
  return {
    getSnapshot:()=>value,
    subscribe(fn) { listeners.add(fn);return ()=>listeners.delete(fn); },
    set(next) {value=next;for(const fn of listeners)fn();},
  };
}
const origin = 'https://test.invalid';
const identity = {target:'desk',instance:'host-1'};
const route = {...identity,workspaceId:'project',sessionId:'chosen',nonce:'one'};
const settings = {type:'relay-native-settings',...identity,nonce:'12345678-abcd-4567-89ab-123456789abc'};
function fixture(t,{hash='#dsh-relay-native=1',top=false,lateSettings=false,beforeRead}={}) {
  const responses=[],calls=[],opens=[],effects=[];
  const events=new Map();
  const parent={location:{origin},postMessage(data,to){assert.equal(to,origin);responses.push(data);}};
  let composer='previous',notify,chip,provideSettings,panel,models;
  const settingsCalls=[];
  const style={remove(){this.removed=true}};
  const root={inert:false,hidden:false};
  const doc={
    documentElement:root,body:{},head:{append(){}},createElement:()=>style,
    querySelector(selector) {
      if(selector.includes('data-shortcut-modal="settings"'))return panel;
      if(selector.includes('aria-haspopup'))return chip;
      if (selector.includes('data-composer-session')) return {getAttribute:()=>composer};
      return null;
    },
  };
  const win={document:doc,parent,location:{origin,hash},setTimeout,clearTimeout,
    MutationObserver:class {
      constructor(fn){this.fn=fn}
      observe(){notify=this.fn}
      disconnect(){notify=undefined}
    },
    addEventListener(name,fn) {events.set(name,fn)},
    removeEventListener(name,fn) {if(events.get(name)===fn)events.delete(name)},
  };
  if(top)win.parent=win;
  globalThis.window=win;
  t.after(()=>{while(effects.length)effects.pop()();delete globalThis.window});
  const current=store({key:'previous'});
  const sessions=store({phase:'ready',byId:{chosen:{id:'chosen'},elsewhere:{id:'elsewhere'}}});
  const spaces=store({phase:'ready',items:[{workspaceId:'project',sessionIds:['chosen']}],archivedSessionIds:[]});
  const uiWorkspace={
    openSession(id) {opens.push(id);current.set({key:id});composer=id;},
    async openWorkspace(id,selected) {
      opens.push(id);selected('blank');current.set({key:'blank'});composer='blank';
    },
  };
  const ctx={sessions:{list:sessions},workspaces:{list:spaces},uiWorkspace,uiSession:{adapter:{current}},
    layout:{panelInfo:store({activePanelId:null})},
    settingsNavigation:{open(args){settingsCalls.push(args)}},
    inject(deps,fn){
      if(deps.includes('settingsNavigation') && lateSettings)provideSettings=()=>fn(ctx);
      else fn(ctx);
    },
    effect(fn){effects.push(fn())},
  };
  const device={self:identity.target,instance:identity.instance};
  const installed=installNativeChild(ctx,async req=>{calls.push(req);beforeRead?.(calls.length);return {...device}});
  const send=(data,source=parent,from=origin)=>events.get('message')?.({
    source,origin:from,data:{type:'relay-native-open',...data},
  });
  return {responses,calls,opens,root,send,installed,sessions,spaces,current,device,uiWorkspace,
    settingsCalls,style,ctx,
    provideSettings(){provideSettings?.()},
    panel(show,ready=true){
      models=ready;
      if(!show)panel=null;
      else panel??={querySelector:selector=>selector.includes('settings.models.footer') && models ? {} : null};
      notify?.([]);
    },
    click(){events.get('click')?.()},
    pick(label,isTrusted=true){
      chip={textContent:label,closest:()=>({getAttribute:()=>composer})};
      events.get('click')?.({type:'click',isTrusted,target:{closest:()=>({textContent:label})}});
    },
    render(id){composer=id;notify?.([])}};
}

test('Standalone DSH and ordinary frames never start the native child handshake',async t=>{
  for(const opts of [{top:true},{hash:''}]){
    const f=fixture(t,opts);
    assert.equal(f.installed,false);
    assert.deepEqual(f.calls,[]);
    assert.equal(f.root.inert,false);
  }
});

test('Only the same-origin parent can open a session, once and only once',async t=>{
  const f=fixture(t);
  assert.equal(f.installed,true);
  assert.equal(f.root.inert,true);
  await tick();
  assert.deepEqual(f.responses,[{type:'relay-native-ready',...identity,settings:true,idleMs:90000,standbyMs:330000}]);
  f.send(route,{});
  f.send(route,undefined,'https://other.invalid');
  assert.deepEqual(f.opens,[]);
  f.send(route);
  f.send({...route,nonce:'duplicate'});
  await tick();
  assert.deepEqual(f.opens,['chosen']);
  assert.deepEqual(f.responses.slice(1),[{type:'relay-native-opened',...route}]);
  assert.equal(f.root.inert,false);
  f.current.set({key:'other'});
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.at(-1).type,'relay-native-error');
  assert.equal(f.responses.at(-1).nonce,route.nonce);
});

test('Settings wait for navigation access and the rendered Models page, without opening a conversation',async t=>{
  const f=fixture(t,{lateSettings:true});
  await tick();
  f.sessions.set({phase:'pending'});
  f.spaces.set({phase:'pending'});
  f.send(settings);
  f.send(route);
  await tick();
  assert.deepEqual(f.settingsCalls,[]);
  f.provideSettings();await tick();
  assert.deepEqual(f.settingsCalls,[{section:'models'}]);
  f.provideSettings();await tick(); // a re-provided service cannot start a second navigation
  f.panel(true,false);
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.length,1);
  f.panel(true);await tick();
  assert.equal(f.root.inert,false);
  assert.match(f.style.textContent,/#root/);
  f.click();
  f.current.set({key:'private-background'});
  f.sessions.set({phase:'ready',byId:{'private-background':{title:'private title'}}});
  f.panel(true,false); // switching between native settings sections keeps the same modal
  f.send(settings);
  assert.deepEqual(f.responses.slice(1),[{...settings,type:'relay-native-settings-opened'}]);
  f.panel(false);
  assert.equal(f.root.inert,true);
  assert.equal(f.root.hidden,true);
  f.panel(true);f.send(route);await tick();
  assert.deepEqual(f.responses.slice(2),[{...settings,type:'relay-native-settings-closed'}]);
  assert.deepEqual(f.opens,[]);
  assert.deepEqual(f.settingsCalls,[{section:'models'}]);
  assert.ok(f.calls.every(r=>r.op==='devices'));
});

test('one interrupted child identity read retries just the read, never navigation',async t=>{
  const f=fixture(t,{beforeRead:n=>{if(n===2)throw new Error('connection loss')}});
  await tick();f.send(route);await tick();
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.length,1);
  await new Promise(r=>setTimeout(r,700));
  assert.equal(f.responses.at(-1).type,'relay-native-opened');
  assert.deepEqual(f.opens,['chosen']);
  assert.deepEqual(f.calls.map(c=>c.op),['devices','devices','devices']);
});

test('explicit rejection of child identity cannot be retried or reveal the editor',async t=>{
  const f=fixture(t,{beforeRead:n=>{if(n===2)throw Object.assign(new Error(),{code:'DENIED'})}});
  await tick();f.send(route);await tick();
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.at(-1).type,'relay-native-error');
  assert.equal(f.calls.length,2);
});

test('First-run onboarding can dismiss the loading settings shell before Models mounts',async t=>{
  const f=fixture(t);
  await tick();f.send(settings);await tick();
  f.panel(true,false);
  f.panel(false);
  f.render('unrelated');
  await tick();
  assert.deepEqual(f.settingsCalls,[{section:'models'},{section:'models'}]);
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.length,1);
  f.panel(true);await tick();
  assert.equal(f.responses.at(-1).type,'relay-native-settings-opened');
  f.panel(false);await tick();
  assert.equal(f.responses.at(-1).type,'relay-native-settings-closed');
  assert.equal(f.settingsCalls.length,2);
  assert.deepEqual(f.opens,[]);
});

test('A discarded loading shell may retry only once and only on the original device',async t=>{
  for(const changed of [false,true]){
    const f=fixture(t);
    await tick();f.send(settings);await tick();
    f.panel(true,false);
    if(changed)f.device.instance='replaced';
    f.panel(false);await tick();
    f.panel(true,false);f.panel(false);await tick();
    assert.equal(f.settingsCalls.length,changed?1:2);
    assert.deepEqual(f.responses.slice(1),[{type:'relay-native-error',nonce:settings.nonce,
      code:changed?'OFFLINE':'HOST_UNAVAILABLE'}]);
    assert.equal(f.root.inert,true);
    assert.deepEqual(f.opens,[]);
  }
});

test('Settings requests accept only the parent, the current origin and a valid nonce',async t=>{
  const f=fixture(t);
  await tick();
  f.send(settings,{});
  f.send(settings,undefined,'https://other.invalid');
  for(const nonce of [undefined,'',' ','malformed','a'.repeat(257)])f.send({...settings,nonce});
  await tick();
  assert.deepEqual(f.settingsCalls,[]);
  assert.equal(f.responses.length,1);
  f.send({...settings,nonce:'f'.repeat(32)});await tick();
  assert.deepEqual(f.settingsCalls,[{section:'models'}]);
});

for(const [reason,change] of Object.entries({
  machine:{target:'different'},instance:{instance:'different'},workspace:{workspaceId:'project'},
  session:{sessionId:'chosen'},section:{section:'other'},
}))test('Reject a settings request with mismatched or extra '+reason,async t=>{
  const f=fixture(t);
  await tick();f.send({...settings,...change});await tick();
  assert.deepEqual(f.opens,[]);
  assert.deepEqual(f.settingsCalls,[]);
  assert.equal(f.responses.at(-1).type,'relay-native-error');
  assert.equal(f.root.inert,true);
});

test('Recheck target identity before settings navigation and again before revealing the modal',async t=>{
  for(const changed of ['before','after']){
    const f=fixture(t);
    await tick();
    if(changed==='before')f.device.instance='replaced';
    f.send(settings);await tick();
    f.device.self='other';
    f.panel(true);await tick();
    assert.equal(f.settingsCalls.length,changed==='before'?0:1);
    assert.equal(f.root.inert,true);
    assert.deepEqual(f.responses.slice(1),[{type:'relay-native-error',code:'OFFLINE',nonce:settings.nonce}]);
  }
});

test('Settings navigation errors are sanitized and never fall back to a conversation',async t=>{
  const f=fixture(t);
  f.ctx.settingsNavigation.open=()=>{throw Error('private error')};
  await tick();f.send(settings);await tick();
  assert.deepEqual(f.responses.slice(1),[{type:'relay-native-error',code:'HOST_UNAVAILABLE',nonce:settings.nonce}]);
  assert.equal(f.root.inert,true);
  assert.deepEqual(f.opens,[]);
});

test('Late settings access cannot revive a timed-out frame',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=fixture(t,{lateSettings:true});
  await tick();f.send(settings);await tick();
  t.mock.timers.tick(41000);
  f.provideSettings();f.panel(true);await tick();
  assert.deepEqual(f.settingsCalls,[]);
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.at(-1).type,'relay-native-error');
});

test('A modal removed during the identity check never exposes the restored conversation',async t=>{
  const f=fixture(t);
  await tick();f.send(settings);await tick();
  f.panel(true);f.panel(false);await tick();
  assert.equal(f.root.inert,true);
  assert.equal(f.root.hidden,true);
  assert.deepEqual(f.responses.slice(1),[{type:'relay-native-error',code:'HOST_UNAVAILABLE',nonce:settings.nonce}]);
});

test('Follow an intentional native branch only after its composer and workspace are confirmed',async t=>{
  const f=fixture(t);
  await tick();f.send(route);await tick();
  f.sessions.set({phase:'ready',byId:{chosen:{},branch:{title:'Follow-up'}}});
  f.spaces.set({phase:'ready',items:[{workspaceId:'project',sessionIds:['chosen','branch']}],archivedSessionIds:[]});
  f.click();
  f.current.set({key:'branch'});
  assert.equal(f.root.inert,true);
  f.render('branch');
  assert.equal(f.root.inert,false);
  const result=f.responses.at(-1);
  assert.equal(result.type,'relay-native-navigated');
  assert.equal(result.sessionId,'branch');
  assert.equal(result.previous,'chosen');
});

test('An intentional blank switch follows the workspace only after its composer and catalog agree',async t=>{
  const f=fixture(t);
  await tick(); f.send({...route,sessionId:undefined,workspaceSwitch:true});await tick();
  const spaces=f.spaces.getSnapshot();
  const a={workspaceId:'project',sessionIds:['blank']};
  f.sessions.set({phase:'ready',byId:{blank:{blank:true},other:{blank:true}}});
  f.spaces.set({...spaces,items:[a]});
  assert.equal(f.responses.at(-1).type,'relay-native-opened');
  f.pick('Other');f.current.set({key:'other'});f.render('other');
  assert.equal(f.root.inert,true);
  f.spaces.set({...spaces,items:[a,{workspaceId:'second',title:'Other',sessionIds:['other']}]});
  assert.equal(f.root.inert,false);
  const result=f.responses.at(-1);
  assert.equal(result.type,'relay-native-navigated');
  assert.equal(result.previous,'blank');
  assert.equal(result.previousWorkspaceId,'project');
  assert.equal(result.sessionId,'other');
  assert.equal(result.workspaceId,'second');
  f.sessions.set({phase:'ready',byId:{blank:{blank:true},other:{title:'New title'}}});
  assert.equal(f.responses.at(-1).workspaceId,'second');
});

for(const reason of ['unrelated','synthetic','history','wrong workspace','old chat','archived'])test('A new native pane rejects a cross-project switch from '+reason,async t=>{
  const f=fixture(t);
  await tick();f.send({...route,sessionId:undefined,workspaceSwitch:true});await tick();
  f.sessions.set({phase:'ready',byId:{blank:{blank:reason!=='old chat'},other:{blank:reason!=='history'}}});
  f.spaces.set({phase:'ready',items:[{workspaceId:'project',sessionIds:['blank']},
    {workspaceId:'second',title:'Other',sessionIds:['other']}],archivedSessionIds:reason==='archived'?['other']:[]});
  if(reason==='unrelated')f.click();
  else f.pick(reason==='wrong workspace'?'Elsewhere':'Other',reason!=='synthetic');
  f.current.set({key:'other'});f.render('other');
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.some(r=>r.type==='relay-native-navigated'),false);
});

test('Wait for both the catalog and native composer before exposing the conversation',async t=>{
  const f=fixture(t);
  const snapshot=f.sessions.getSnapshot();
  f.sessions.set({...snapshot,phase:'pending'});
  f.uiWorkspace.openSession=id=>{f.opens.push(id);f.current.set({key:id})};
  await tick();f.send(route);await tick();
  assert.deepEqual(f.opens,[]);
  f.sessions.set(snapshot);await tick();
  assert.deepEqual(f.opens,['chosen']);
  assert.equal(f.root.inert,true);
  f.render('chosen');await tick();
  assert.equal(f.root.inert,false);
  assert.equal(f.responses.at(-1).type,'relay-native-opened');
});

for (const [name,fields] of Object.entries({
  machine:{target:'another'},connection:{instance:'stale'},workspace:{workspaceId:'unknown'},
  membership:{sessionId:'elsewhere'},invalid:{sessionId:''},archived:{},
})) test('Reject a mismatched '+name+' before navigating',async t=>{
  const f=fixture(t);
  if(name==='archived')f.spaces.set({...f.spaces.getSnapshot(),archivedSessionIds:['chosen']});
  await tick();f.send({...route,...fields});await tick();
  assert.deepEqual(f.opens,[]);
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.at(-1).type,'relay-native-error');
  assert.equal(f.responses.at(-1).nonce,route.nonce);
});

test('Use the native blank without sending or resolving a different session while lists catch up',async t=>{
  const f=fixture(t);
  await tick();f.send({...route,sessionId:undefined});await tick();
  assert.deepEqual(f.opens,['project']);
  assert.equal(f.root.inert,true);
  f.sessions.set({phase:'ready',byId:{blank:{id:'blank',blank:true}}});
  f.spaces.set({...f.spaces.getSnapshot(),items:[{workspaceId:'project',sessionIds:['blank']}]});
  await tick();
  assert.equal(f.root.inert,false);
  assert.deepEqual(f.responses.at(-1),{type:'relay-native-opened',...route,sessionId:'blank'});
  assert.ok(f.calls.every(p=>p.op==='devices'));
});

test('Reject superseded new-session requests and do not reveal another conversation',async t=>{
  const f=fixture(t);
  f.uiWorkspace.openWorkspace=async()=>{};
  await tick();f.send({...route,sessionId:undefined});await tick();
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.at(-1).type,'relay-native-error');
});

test('A host identity change after ready cannot expose history',async t=>{
  const f=fixture(t);
  await tick();f.device.instance='replacement';f.send(route);await tick();
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.at(-1).type,'relay-native-error');
});

test('An unsolicited selection change never silently replaces an open conversation',async t=>{
  const f=fixture(t);
  await tick();f.send(route);await tick();
  f.spaces.set({phase:'ready',items:[{workspaceId:'project',sessionIds:['chosen','elsewhere']}],archivedSessionIds:[]});
  f.current.set({key:'elsewhere'});
  f.render('elsewhere');
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.at(-1).type,'relay-native-error');
});

test('Startup restoration cannot replace an explicitly requested session before the first reveal',async t=>{
  const f=fixture(t);
  let displaced=true;
  f.uiWorkspace.openSession=id=>{
    f.opens.push(id);f.current.set({key:id});
    if(displaced){
      displaced=false;
      f.current.set({key:'previous'});
      f.render('previous');
    } else f.render(id);
  };
  await tick();f.send(route);await tick();
  assert.equal(f.root.inert,true);
  await new Promise(resolve=>setTimeout(resolve,880));
  assert.equal(f.responses.at(-1).type,'relay-native-opened');
  assert.deepEqual(f.opens,['chosen','chosen']);
  assert.equal(f.root.inert,false);
});

test('A superseding startup selection cannot consume the blank callback on modern DSH',async t=>{
  const f=fixture(t);
  let attempts=0;
  f.uiWorkspace.connectWorkspace=async workspace=>{
    assert.equal(workspace,'project');
    attempts++;
    f.current.set({key:'previous'});
    return 'new-id';
  };
  f.uiWorkspace.openWorkspace=async()=>assert.fail('must not launch a second workspace navigation');
  await tick();f.send({...route,sessionId:undefined});await tick();
  assert.equal(attempts,1);
  assert.equal(f.root.inert,true);
  assert.deepEqual(f.opens,[]);
  f.sessions.set({phase:'ready',byId:{'new-id':{id:'new-id',blank:true}}});
  f.spaces.set({...f.spaces.getSnapshot(),items:[{workspaceId:'project',sessionIds:['new-id']}]});
  await tick();
  assert.deepEqual(f.opens,['new-id']);
  assert.equal(f.responses.at(-1).sessionId,'new-id');
  assert.equal(f.root.inert,false);
  assert.equal(attempts,1);
});

for (const mode of ['changed','archived','nonblank','rejected']) test('Never replay a blank or open a different chat after '+mode,async t=>{
  const f=fixture(t);
  let attempts=0;
  f.uiWorkspace.connectWorkspace=async()=>{
    attempts++;
    if(mode==='rejected')throw Error('private host detail');
    if(mode==='changed')f.device.instance='replacement';
    f.sessions.set({phase:'ready',byId:{chosen:{id:'chosen',blank:mode!=='nonblank'}}});
    if(mode==='archived')f.spaces.set({...f.spaces.getSnapshot(),archivedSessionIds:['chosen']});
    return 'chosen';
  };
  await tick();f.send({...route,sessionId:undefined});await tick();
  assert.equal(attempts,1);
  assert.deepEqual(f.opens,[]);
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.at(-1).type,'relay-native-error');
  assert.ok(!JSON.stringify(f.responses).includes('private host detail'));
});

test('A click starts a new deadline independent of time spent warming the iframe',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=fixture(t);
  await tick();
  t.mock.timers.tick(17900);
  f.send({...route,sessionId:undefined});await tick();
  t.mock.timers.tick(11000);
  assert.equal(f.responses.at(-1).type,'relay-native-ready');
  t.mock.timers.tick(30000);
  assert.equal(f.responses.at(-1).code,'CATALOG_TIMEOUT');
  assert.deepEqual(f.opens,['project']);
});

test('Settings wait through a refresh of the model section during device confirmation',async t=>{
  const f=fixture(t);
  await tick(); f.send(settings);await tick();
  f.panel(true);f.panel(true,false);await tick();
  assert.equal(f.root.inert,true);
  assert.deepEqual(f.responses.slice(1),[]);
  f.panel(true);await tick();
  assert.equal(f.root.inert,false);
  assert.deepEqual(f.responses.slice(1),[{...settings,type:'relay-native-settings-opened'}]);
  f.panel(false);
});

test('Re-rendering a settings portal in the same commit does not close the tab',async t=>{
  const f=fixture(t);
  await tick();f.send(settings);await tick();
  f.panel(true);f.panel(false);f.panel(true);await tick();
  assert.deepEqual(f.responses.slice(1),[{...settings,type:'relay-native-settings-opened'}]);
  assert.equal(f.root.inert,false);
  f.panel(false);
});
