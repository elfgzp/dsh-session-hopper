import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import {bookmarkKey, trackTabs, loadTabs, loadPosition, pruneBookmarks} from '../client/session-bookmarks.js';

// Exercise the client state machine without a real Host or a DOM.
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../client/session-desk.jsx', import.meta.url))],
  write: false, bundle: true, format: 'cjs', external: ['react'], platform: 'browser',
});
const deskModule = { exports: {} };
new Function('module', 'require', outputFiles[0].text)(deskModule, id => {
  assert.equal(id, 'react');
  return {};
});
const { createSessionDesk, orderedTabs } = deskModule.exports;

function error(code) { return Object.assign(new Error(code), { code }); }
function fixture(navigate) {
  const peers = ['a', 'b', 'c'].map(id => ({ id, name: id, instance: id + '1', local: id === 'a', capable: true, online: true }));
  const workspaces = [{ id: 'work', name: 'Work' }];
  const devices = { self: 'a', instance: 'a1', peers, workspaces };
  const calls = [];
  const row = { id: 'same', title: 'Title', workspaceId: 'work' };
  const rpc = {
    devices: () => structuredClone(devices),
    catalog: () => ({ workspaces }),
    list: () => [row],
    read: ({ target, sessionId }) => ({ ...row, id: sessionId, busy: false, messages: [{ role: 'assistant', text: target }] }),
    send: () => ({ ok: true }),
    create: () => ({ ...row, id: 'created' }),
    cancel: () => ({ ok: true }),
  };
  const desk = createSessionDesk(async p => { calls.push({ ...p }); return rpc[p.op](p); },navigate);
  return { desk, devices, calls, rpc, row };
}
function hold() {
  let resume;
  const promise = new Promise(r => { resume = r; });
  return { promise, resume };
}
async function connectedDesk() {
  const f=fixture();
  const remote=Object.assign(f.devices.peers[1],{native:true,mutual:true,resumeId:'stable-pair'});
  await f.desk.open('b');
  await f.desk.show(f.row);
  const [tab]=f.desk.get().panes;
  f.desk.nativeOpened(tab.key,tab);
  f.calls.length=0;
  return {...f,remote,tab};
}

test('a native chat recovers after target and controller reconnect without replaying anything',async()=>{
  const {desk,devices,remote,tab,calls}=await connectedDesk();
  desk.togglePin(tab.key);
  Object.assign(remote,{online:false,instance:'',mutual:false,resumeId:undefined});
  await desk.sync();
  assert.equal(desk.get().panes[0].blocked,'OFFLINE');
  await desk.reconnect();
  assert.deepEqual(calls.map(c=>c.op),['devices']);
  Object.assign(remote,{online:true,instance:'b2',mutual:true,resumeId:'stable-pair'});
  devices.instance=devices.peers[0].instance='a2';
  await desk.sync();await desk.reconnect();
  const [next]=desk.get().panes;
  assert.equal(next.blocked,null);
  assert.equal(next.instance,'b2');
  for(const k of ['target','workspaceId','sessionId','key'])assert.equal(next[k],tab[k]);
  assert.deepEqual(desk.get().pinnedKeys,[tab.key]);
  assert.equal(desk.get().focused,tab.key);
  assert.equal(desk.nativeOpened(tab.key,tab),false);
  assert.equal(desk.nativeOpened(tab.key,next),true);
  assert.deepEqual(calls.filter(c=>c.op!=='devices'),[{op:'catalog',target:'b',instance:'b2'}]);
});

test('a dropped polling RPC hides both editors and rechecks their common host once without remounting',async()=>{
  const {desk,rpc,row,calls}=await connectedDesk();
  await desk.show({...row,id:'second'},true);
  const tabs=desk.get().panes;
  const start=rpc.devices, gate=hold();
  calls.length=0;
  rpc.devices=()=>{rpc.devices=start;throw new Error('transport interrupted')};
  rpc.catalog=()=>gate.promise;
  const checking=desk.sync();
  await new Promise(r=>setImmediate(r));
  assert.equal(desk.get().rechecking,true);
  assert.deepEqual(desk.get().panes,tabs);
  gate.resume({workspaces:[{id:'work'}]});
  await checking;
  assert.equal(desk.get().rechecking,false);
  assert.deepEqual(desk.get().panes,tabs);
  assert.deepEqual(calls.map(c=>c.op),['devices','devices','catalog']);
});

test('a dropped poll never revives a denied workspace, rotated identity or superseded link',async()=>{
  for(const reason of ['missing','changed','logout','denied','timeout']){
    const {desk,rpc,remote,calls}=await connectedDesk();
    const start=rpc.devices;
    rpc.devices=()=>{
      rpc.devices=start;
      throw reason==='denied'?error('DENIED'):new Error('disconnected');
    };
    if(reason==='changed')remote.resumeId='replaced';
    rpc.catalog=()=>{if(reason==='timeout')throw error('TIMEOUT');return {workspaces:[]}};
    const pending=desk.sync();
    await new Promise(r=>setImmediate(r));
    if(reason==='logout')desk.hide();
    await pending;
    assert.ok(!desk.get().rechecking && desk.get().panes[0].blocked,reason);
    if(reason==='denied'||reason==='changed'||reason==='logout')assert.ok(calls.every(c=>c.op==='devices'),reason);
  }
});

test('a sidebar click losing both reads uses only its own recovered catalog and keeps the old editor',async()=>{
  const {desk,rpc,row,calls,remote}=await connectedDesk();
  const [tab]=desk.get().panes;
  const entry={...row,id:'second',peer:{...remote},source:{self:'a',instance:'a1'}};
  for(const op of ['devices','catalog']){
    const start=rpc[op];
    rpc[op]=()=>{rpc[op]=start;throw new Error('connection interrupted')};
  }
  desk.begin(entry);
  await desk.open('',{entry});
  const s=desk.get();
  assert.deepEqual(s.panes[0],tab);
  assert.equal(s.panes.length,2);
  assert.equal(s.panes[1].sessionId,'second');
  assert.deepEqual(s.visible,[s.panes[1].key]);
  assert.deepEqual(calls.map(c=>c.op),['devices','catalog','devices','catalog']);
  calls.length=0;
  rpc.catalog=()=>{throw error('DENIED')};
  await desk.open('',{entry});
  assert.deepEqual(calls.map(c=>c.op),['devices','catalog']);
  assert.deepEqual(desk.get().visible,[]);
});

test('a click on another target after concurrent read loss checks the exact destination once more',async()=>{
  const {desk,devices,rpc,row,calls}=fixture();
  Object.assign(devices.peers[1],{native:true,mutual:true,resumeId:'pair-b'});
  const peer=Object.assign(devices.peers[2],{native:true,mutual:true,resumeId:'pair-c'});
  await desk.open('b');
  await desk.show(row);
  const [tab]=desk.get().panes;
  desk.nativeOpened(tab.key,tab);
  calls.length=0;
  for(const op of ['devices','catalog']){
    const start=rpc[op];
    rpc[op]=()=>{rpc[op]=start;throw new Error('connection interrupted')};
  }
  await desk.open('',{entry:{...row,peer:{...peer},source:{self:'a',instance:'a1'}}});
  const s=desk.get();
  assert.equal(s.panes[0].key,tab.key);
  assert.ok(!s.panes[0].blocked);
  assert.equal(s.panes[1]?.target,'c');
  assert.deepEqual(s.visible,[s.panes[1].key]);
  assert.deepEqual(calls.map(c=>c.target || c.op),['devices','c','devices','b','c']);
});

test('recovery of concurrent sidebar reads cannot override a denial, missing workspace, or new pairing',async()=>{
  for(const reason of ['denied','missing','rotated','timeout']){
    const {desk,rpc,row,remote,calls}=await connectedDesk();
    const entry={...row,id:'second',peer:{...remote},source:{self:'a',instance:'a1'}};
    const start=rpc.devices;
    rpc.devices=()=>{
      rpc.devices=start;
      if(reason==='rotated')remote.resumeId='new-link';
      throw new Error('interrupted');
    };
    const catalog=rpc.catalog;
    rpc.catalog=()=>{
      rpc.catalog=()=>{if(reason==='timeout')throw error('TIMEOUT');return reason==='missing'?{workspaces:[]}:catalog()};
      throw reason==='denied'?error('DENIED'):new Error('interrupted');
    };
    await desk.open('',{entry});
    assert.deepEqual(desk.get().visible,[],reason);
    assert.equal(desk.get().panes.length,1,reason);
    assert.ok(desk.get().panes[0].blocked,reason);
    assert.deepEqual(calls.map(c=>c.op),['devices','catalog','devices',...(reason==='rotated'?[]:['catalog'])]);
  }
});

test('settings and conversation both survive an interrupted background catalog on a valid link',async()=>{
  const {desk,rpc,remote,calls}=await connectedDesk();
  const entry={peer:remote,source:{self:'a',instance:'a1'},deviceSettings:true};
  const success=()=>({workspaces:[{id:'work'}],all:true});
  rpc.catalog=success;
  await desk.open('',{entry});
  await desk.open('',{entry});
  assert.equal(desk.get().panes.length,2);
  calls.length=0;
  rpc.catalog=()=>{rpc.catalog=success;throw new Error('stream end')};
  await desk.verifyNative();
  assert.deepEqual(calls.map(c=>c.op),['catalog','devices','catalog']);
  assert.ok(desk.get().panes.every(p=>p.resumeId===remote.resumeId && !p.blocked));
  rpc.catalog=()=>({...success(),all:false});
  await desk.verifyNative();
  assert.ok(desk.get().panes.every(p=>p.blocked==='DENIED'));
});

test('a new connection on the same registration after a dropped poll requires normal reconnection',async()=>{
  const {desk,rpc,remote,tab}=await connectedDesk();
  const start=rpc.devices;
  rpc.devices=()=>{rpc.devices=start;remote.instance='b2';throw new Error('interrupted')};
  await desk.sync();
  assert.equal(desk.get().panes[0].blocked,'OFFLINE');
  await desk.reconnect();
  const [next]=desk.get().panes;
  assert.ok(!next.blocked && next.instance==='b2' && next.sessionId===tab.sessionId);
});

test('a transient roster error on the same link is recoverable and catalog retry is bounded',async()=>{
  const {desk,tab,calls,rpc}=await connectedDesk();
  const devices=rpc.devices,catalog=rpc.catalog;
  rpc.devices=()=>{throw error('UNAVAILABLE')};
  await desk.sync();
  rpc.devices=devices;
  rpc.catalog=()=>{throw error('TIMEOUT')};
  await desk.sync();await desk.reconnect();await desk.reconnect();
  assert.equal(calls.filter(c=>c.op==='catalog').length,1);
  assert.ok(desk.get().panes[0].blocked);
  rpc.catalog=catalog;
  await desk.reconnect(tab.key);
  assert.equal(desk.get().panes[0].blocked,null);
});

test('a disconnected native frame can retry only its existing session, with a fresh catalog',async()=>{
  const {desk,tab,remote,calls}=await connectedDesk();
  assert.equal(desk.nativeInterrupted(tab,'OFFLINE'),true);
  assert.ok(desk.get().panes[0].blocked);
  remote.instance='b2';
  await desk.sync();await desk.reconnect(tab.key);
  assert.equal(desk.nativeInterrupted(tab,'OFFLINE'),false);
  assert.equal(desk.get().panes[0].blocked,null);
  assert.equal(calls.filter(c=>c.op==='catalog').length,1);
});

test('session recovery never follows a replacement, a revoked grant, or a missing workspace',async()=>{
  for(const reason of ['identity','grant','workspace','denied','notfound']){
    const {desk,rpc,remote,calls}=await connectedDesk();
    remote.instance='b2';
    if(reason==='identity')remote.resumeId='replacement-pair';
    if(reason==='grant')remote.mutual=false;
    if(reason==='workspace')rpc.catalog=()=>({workspaces:[{id:'other'}]});
    if(reason==='denied')rpc.catalog=()=>{throw error('DENIED')};
    if(reason==='notfound')rpc.catalog=()=>{throw error('SESSION_NOT_FOUND')};
    await desk.sync();await desk.reconnect();
    const blocked=desk.get().panes[0].blocked;
    assert.ok(['DENIED','SESSION_NOT_FOUND'].includes(blocked),reason);
    remote.online=false;
    await desk.sync();
    Object.assign(remote,{online:true,instance:'b3',mutual:true,resumeId:'stable-pair'});
    await desk.sync();await desk.reconnect();
    assert.equal(desk.get().panes[0].blocked,blocked);
    assert.equal(calls.filter(c=>c.op==='catalog').length,['identity','grant'].includes(reason)?0:1);
  }
});

test('late reconnect results cannot reopen closed tabs or steal focus during a switch',async()=>{
  for(const action of ['close','switch','change','remove']){
    const {desk,remote,tab,rpc,calls,row}=await connectedDesk();
    remote.instance='b2';
    await desk.sync();
    const gate=hold();
    const original=rpc.catalog;
    rpc.catalog=q=>q.target==='b'?gate.promise:original(q);
    const pending=desk.reconnect();
    void desk.reconnect();
    assert.equal(calls.filter(q=>q.op==='catalog').length,1);
    if(action==='close')desk.close(tab.key);
    if(action==='switch'){await desk.open('c');await desk.show(row);}
    if(action==='change'){remote.instance='b3';await desk.sync();}
    if(action==='remove')desk.prune({self:'a',registryComplete:true,peers:[{id:'a'}]});
    gate.resume(original());
    await pending;
    assert.ok(!desk.get().panes.some(p=>p.key===tab.key && !p.blocked));
    if(action==='switch')assert.notEqual(desk.get().focused,tab.key);
  }
});

test('pending blanks and settings never automatically reconnect',async()=>{
  for(const settings of [false,true]){
    const {desk,devices,rpc,calls}=fixture();
    const b=Object.assign(devices.peers[1],{native:true,mutual:true,resumeId:'stable-pair'});
    if(settings){
      rpc.catalog=()=>({all:true,workspaces:[]});
      await desk.open('',{entry:{source:devices,peer:b,deviceSettings:true}});
    }else{await desk.open('b');await desk.show()}
    assert.equal(desk.get().panes.length,1);
    calls.length=0;b.instance='b2';
    await desk.sync();await desk.reconnect();
    assert.equal(desk.get().panes[0].blocked,'OFFLINE');
    assert.deepEqual(calls.map(c=>c.op),['devices']);
  }
});

test('Native panes never issue a legacy text prompt or follow another generation',async()=>{
  const {desk,devices,calls,row}=fixture();
  devices.peers[1].native=true;
  await desk.open('b');await desk.show(row);
  const p=desk.get().panes[0];
  assert.equal(p.native,true);
  desk.draft(p.key,'message');await desk.submit(p.key);
  assert.equal(calls.some(c=>['read','send','create'].includes(c.op)),false);
  assert.equal(desk.nativeOpened(p.key,{...p,sessionId:'different'}),false);
  devices.peers[1].instance='b2';await desk.sync();
  assert.equal(desk.nativeOpened(p.key,p),false);
  assert.equal(desk.get().panes[0].blocked,'OFFLINE');
});
test('A native new chat only bookmarks its confirmed workspace and session',async()=>{
  const {desk,devices}=fixture();devices.peers[1].native=true;
  await desk.open('b');await desk.show();
  const p=desk.get().panes[0],data={...p,sessionId:'created'};
  assert.equal(desk.nativeOpened(p.key,{...data,workspaceId:'wrong'}),false);
  assert.equal(desk.nativeOpened(p.key,data),true);
  assert.equal(desk.get().panes[0].sessionId,'created');
});
test('A confirmed native workspace change updates its pane and rejects stale or unknown routes',async()=>{
  const {desk,devices}=fixture();
  devices.peers[1].native=true;
  devices.workspaces.push({id:'second',name:'Second project'});
  await desk.open('b');await desk.show();
  const p=desk.get().panes[0];
  const next={type:'relay-native-navigated',target:p.target,instance:p.instance,previousWorkspaceId:'work',
    previous:'first',workspaceId:'second',sessionId:'second-blank'};
  assert.equal(desk.nativeOpened(p.key,next),false);
  assert.equal(desk.nativeOpened(p.key,{...p,sessionId:'first',title:'First'}),true);
  for(const bad of [{instance:'changed'},{target:'c'},{type:'relay-native-title'},{previous:'stale'},
     {previousWorkspaceId:'elsewhere'},{workspaceId:'missing'}])assert.equal(desk.nativeOpened(p.key,{...next,...bad}),false);
  assert.equal(desk.nativeOpened(p.key,next),true);
  const pane=desk.get().panes[0];
  assert.equal(pane.key,p.key);
  assert.equal(pane.workspaceId,'second');
  assert.equal(pane.workspace,'Second project');
  assert.equal(pane.sessionId,'second-blank');
  assert.ok(!pane.title);
  assert.equal(desk.nativeOpened(p.key,next),false);
});

test('On older hosts only a real workspace choice can reopen the exact new blank', t=>{
  let click,observe,changed,disconnected=false;
  let hero=true;
  const chip={getAttribute:()=> '选择工作区',textContent:'First',closest:()=>hero?{getAttribute:()=>card.id}:null};
  const card={id:'old',getAttribute(){return this.id}};
  const doc={documentElement:{inert:false},querySelector:q=>q.includes('data-composer-session')?card:chip,
    addEventListener:(k,fn)=>{if(k==='click')click=fn},removeEventListener:()=>{click=undefined},
    defaultView:{MutationObserver:class {
      constructor(fn){changed=fn}
      observe(){observe=true}
      disconnect(){disconnected=true}
    }}};
  const choices=[{id:'old-w',name:'First'},{id:'new-w',name:'Second'},{id:'x',name:'Same'},{id:'y',name:'Same'}];
  const reopened=[];
  const stop=deskModule.exports.followLegacyPicker(doc,choices,{sessionId:'old',workspaceId:'old-w'},v=>reopened.push(v));
  t.after(stop);
  const choose=(textContent,isTrusted=true)=>click({isTrusted,target:{closest:()=>({textContent})}});
  choose('Second',false);choose('First');choose('Same');choose('Unknown');
  assert.ok(!observe);
  choose('Second');
  assert.ok(observe);
  changed();
  chip.textContent='Second';card.id='new';changed();
  assert.deepEqual(reopened,[]);
  hero=false;doc.documentElement.inert=true;changed();
  assert.deepEqual(reopened,[]);
  hero=true;changed();
  assert.equal(disconnected,true);
  assert.deepEqual(reopened,[{workspaceId:'new-w',sessionId:'new',previous:'old',previousWorkspaceId:'old-w'}]);
  stop();
  assert.equal(click,undefined);
});

test('indexed native opens validate the workspace without waiting for the legacy list',async()=>{
  const {desk,devices,calls,row,rpc}=fixture();
  const peer=devices.peers[1];
  peer.native=true;
  const entry={...row,peer};
  desk.sidebar(true);
  await desk.open('',{entry});
  assert.deepEqual(calls.map(c=>c.op),['devices','catalog']);
  const [p]=desk.get().panes;
  assert.ok(p.native);
  assert.equal(p.sessionId,row.id);
  calls.length=0;
  await desk.open('',{entry});
  assert.equal(desk.get().panes.length,1);
  assert.equal(desk.get().focused,p.key);
  assert.deepEqual(calls.map(c=>c.op),['devices','catalog']);
  rpc.catalog=()=>({all:true,workspaces:[{id:'different'}]});
  await desk.open('',{entry:{...entry,id:undefined}});
  assert.equal(desk.get().panes.length,1);
  assert.equal(desk.get().panes[0].blocked,'DENIED');
});

test('an indexed native candidate overlaps fresh checks and does not follow a reconnect',async()=>{
  const {desk,devices,calls,rpc,row}=fixture();
  const pending=hold();
  const peer={...devices.peers[1],native:true,mutual:true};
  devices.peers[1]=peer;
  const entry={...row,peer,source:{self:devices.self,instance:devices.instance}};
  desk.sidebar(true);
  rpc.devices=()=>pending.promise;
  const opened=desk.open('',{entry});
  assert.deepEqual(calls.map(c=>c.op),['devices','catalog']);
  assert.equal(desk.get().panes.length,0);
  pending.resume({...devices,instance:'another-source'});
  await opened;
  assert.equal(desk.get().panes.length,0);
});

test('native phone opens require a fresh catalog but do not block on unrelated history',async()=>{
  const {desk,devices,calls,row}=fixture();
  const peer=devices.peers[1];peer.native=peer.mutual=true;
  await desk.open('',{entry:{...row,peer,source:{self:devices.self,instance:devices.instance}}});
  assert.equal(desk.get().panes[0].sessionId,row.id);
  assert.deepEqual(calls.map(c=>c.op),['devices','catalog']);
  desk.browse();
  assert.equal(calls.filter(c=>c.op==='list').length,1);
});
test('a removed workspace locks the native tab even if another workspace remains available',async()=>{
  const {desk,devices,rpc,row}=fixture();
  const peer=devices.peers[1];peer.native=peer.mutual=true;
  desk.sidebar(true);
  await desk.open('',{entry:{...row,peer}});
  rpc.catalog=()=>({all:true,workspaces:[{id:'different'}]});
  await desk.verifyNative();
  assert.equal(desk.get().panes[0].blocked,'DENIED');
});
test('narrowing an indexed desktop loads the native browser list only once',async()=>{
  const {desk,devices,calls,row}=fixture();
  const peer=devices.peers[1];
  peer.native=true;
  desk.sidebar(true);
  await desk.open('',{entry:{...row,peer}});
  desk.sidebar(false);
  desk.sidebar(false);
  assert.equal(calls.filter(c=>c.op==='list').length,1);
});

test('No background probing. Local Host can also be selected.', async () => {
  const { desk, calls } = fixture();
  await desk.open();
  assert.deepEqual(calls, [{ op: 'devices' }]);
  await desk.select('a');
  assert.deepEqual(calls.map(c => c.op), ['devices', 'catalog', 'list']);
  assert.equal(desk.get().sessions[0].id, 'same');
});

test('Device management opens for an unpaired target without probing it', async () => {
  const { desk, devices, calls } = fixture();
  devices.peers[1].pairing = true;
  await desk.open('b', { preferences: true });
  assert.equal(desk.get().preferences, true);
  assert.deepEqual(calls, [{ op: 'devices' }]);
  assert.equal(desk.get().error, undefined);
  desk.preferences(false);
  assert.equal(desk.get().preferences, false);
  desk.preferences(true);
  desk.hide();
  assert.equal(desk.get().preferences, false);
});

test('Turning off mutual access locks open remote history and keeps drafts private', async () => {
  const { desk, devices, calls, row } = fixture();
  await desk.open('b');
  await desk.show(row);
  const { key } = desk.get().panes[0];
  desk.draft(key, 'draft');
  devices.peers[1].mutual = false;
  calls.length = 0;
  await desk.sync();
  const p = desk.get().panes[0];
  assert.equal(p.blocked, 'DENIED');
  assert.deepEqual(p.messages, []);
  assert.equal(p.draft, 'draft');
  assert.deepEqual(desk.get().sessions, []);
  await desk.submit(key);
  await desk.select('b');
  assert.equal(desk.get().error, 'DENIED');
  assert.deepEqual(calls, [{ op: 'devices' }]);
});

test('Same ID on different Hosts stays separate, drafts survive dismissal and reload', async () => {
  const { desk, calls, row } = fixture();
  await desk.open('b');
  await desk.show(row);
  const left = desk.get().panes[0];
  desk.draft(left.key, 'left');
  await desk.select('c');
  await desk.show(row,false,true);
  const right = desk.get().panes[1];
  desk.draft(right.key, 'right');
  assert.notEqual(left.key, right.key);
  assert.deepEqual(desk.get().panes.map(p => p.messages[0].text), ['b', 'c']);
  desk.hide();
  assert.deepEqual(desk.get().panes.map(p => p.messages.length), [0, 0]);
  await desk.open();
  assert.deepEqual(desk.get().panes.map(p => p.draft), ['left', 'right']);
  await desk.submit(left.key);
  const send = calls.find(c => c.op === 'send');
  assert.deepEqual(send, { op: 'send', target: 'b', instance: 'b1', workspaceId: 'work', sessionId: 'same', text: 'left', requestId: send.requestId });
  assert.match(send.requestId, /^[a-zA-Z0-9-]{16,80}$/);
  assert.equal(desk.get().panes[1].draft, 'right');
});

test('A failed first message keeps its ID and draft. A double click cannot create twice.', async () => {
  const { desk, calls, rpc } = fixture();
  await desk.open('b');
  await desk.show();
  const key = desk.get().panes[0].key;
  desk.draft(key, 'hello');
  const saved = rpc.create;
  rpc.create = () => { throw error('TIMEOUT'); };
  await Promise.all([desk.submit(key), desk.submit(key)]);
  assert.equal(desk.get().panes[0].draft, 'hello');
  assert.equal(desk.get().panes[0].error, 'TIMEOUT');
  rpc.create = saved;
  await desk.submit(key);
  const attempts = calls.filter(c => c.op === 'create');
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].requestId, attempts[1].requestId);
  assert.equal(desk.get().panes[0].sessionId, 'created');
  desk.draft(key, 'second');
  await desk.submit(key);
  assert.equal(calls.find(c => c.op === 'send').sessionId, 'created');
});

test('Peer changed or disconnected during read cannot reveal stale history or accept input', async () => {
  for (const change of [{ online: false }, { instance: 'b2' }, { capable: false }]) {
    const { desk, calls, rpc, row, devices } = fixture();
    await desk.open('b');
    await desk.show(row);
    const key = desk.get().panes[0].key;
    desk.draft(key, 'remain');
    const pending = hold();
    rpc.read = () => pending.promise;
    const read = desk.refresh(key);
    Object.assign(devices.peers[1], change);
    await desk.sync();
    pending.resume({ ...row, messages: [{ role: 'assistant', text: 'late' }] });
    await read;
    const pane = desk.get().panes[0];
    assert.deepEqual(pane.messages, []);
    assert.equal(pane.draft, 'remain');
    assert.ok(pane.blocked);
    await desk.submit(key);
    assert.ok(!calls.some(c => c.op === 'send'));
  }
});

test('Removing a registration clears every matching pane, pin and selection, preserving the other half of a split', async () => {
  const { desk, devices, rpc, calls, row } = fixture();
  await desk.open('b');
  await desk.show(row);
  const kept = desk.get().focused;
  desk.draft(kept, 'keep this');
  desk.togglePin(kept);
  await desk.select('c');
  await desk.show(row, false, true);
  const removed = desk.get().focused;
  desk.togglePin(removed);
  const delayed = hold();
  rpc.read = () => delayed.promise;
  const read = desk.refresh(removed);
  devices.peers.pop();
  calls.length = 0;
  await desk.sync();
  delayed.resume({ ...row, messages:[{text:'late'}] });
  await read;
  const state = desk.get();
  assert.deepEqual(orderedTabs(state).map(p => p.target), ['b']);
  assert.deepEqual(state.visible, [kept]);
  assert.deepEqual(state.pinnedKeys, [kept]);
  assert.equal(state.focused, kept);
  assert.equal(state.panes[0].draft, 'keep this');
  assert.equal(state.selection, null);
  assert.deepEqual(state.workspaces, []);
  assert.deepEqual(state.sessions, []);
  assert.deepEqual(calls, [{op:'devices'}]);
});

test('Offline and failed discovery preserve drafts until a complete registry confirms removal, even on reconnect', async () => {
  const {desk, devices, rpc, row} = fixture();
  await desk.open('c');
  await desk.show(row);
  desk.draft(desk.get().focused, 'unsent');
  devices.peers[2].online = false;
  await desk.sync();
  const load = rpc.devices;
  rpc.devices = () => { throw error('OFFLINE'); };
  await desk.sync();
  devices.peers.pop();
  rpc.devices = () => ({...load(), registryComplete:false});
  await desk.sync();
  assert.equal(desk.get().panes[0].draft, 'unsent');
  devices.instance = devices.peers[0].instance = 'a2';
  rpc.devices = load;
  await desk.sync();
  assert.deepEqual(desk.get().panes, []);
  assert.deepEqual(desk.get().visible, []);
  assert.equal(desk.get().focused, undefined);
});

test('The global roster removes a parked native pin during a local chat, only for the current owner', async () => {
  const {desk, devices, row} = fixture();
  devices.peers[1].native = true;
  await desk.open('b');
  await desk.show(row);
  desk.togglePin(desk.get().focused);
  desk.hide();
  desk.rememberLocal(devices, {sessionId:'local',workspaceId:row.workspaceId,title:'Local'});
  const focused = desk.get().focused;
  desk.prune({self:'a',peers:[]});
  desk.prune({self:'c',peers:[{id:'c'}]});
  assert.equal(desk.get().panes.length, 2);
  desk.prune({self:'a',peers:[{id:'a'},{id:'c',online:false}]});
  assert.deepEqual(orderedTabs(desk.get()).map(p=>p.target), ['a']);
  assert.deepEqual(desk.get().devices.peers.map(p=>p.id), ['a','c']);
  assert.deepEqual(desk.get().pinnedKeys, []);
  assert.equal(desk.get().focused, focused);
});

test('A late first desk discovery cannot restore a removed target or start a catalog request', async () => {
  const {desk, rpc, devices, calls}=fixture();
  const late=hold();
  rpc.devices=()=>late.promise;
  const open=desk.open('b');
  desk.prune({self:'a',peers:[{id:'a'},{id:'c'}]});
  late.resume(devices);
  await open;
  assert.deepEqual(desk.get().devices.peers.map(p=>p.id),['a','c']);
  assert.equal(desk.get().selection,null);
  assert.deepEqual(calls,[{op:'devices'}]);
});

test('Removal between a native click and mounting its desk wins over the prefetched roster', async () => {
  const {desk, devices, row}=fixture();
  const peer=devices.peers[1];
  peer.native=peer.mutual=true;
  const entry={...row,peer,source:{self:devices.self,instance:devices.instance}};
  desk.begin(entry);
  desk.prune({self:'a',peers:[{id:'a'},{id:'c'}]});
  await desk.open('',{entry});
  assert.deepEqual(desk.get().panes,[]);
  assert.deepEqual(desk.get().devices.peers.map(p=>p.id),['a','c']);
});

test('DENIED clears device contents and lists, preserves unsent text and prevents retry', async () => {
  const { desk, rpc, calls, row } = fixture();
  await desk.open('c');
  await desk.show(row);
  const key = desk.get().panes[0].key;
  desk.draft(key, 'private');
  rpc.read = () => { throw error('DENIED'); };
  await desk.refresh(key);
  assert.equal(desk.get().panes[0].blocked, 'DENIED');
  assert.equal(desk.get().panes[0].draft, 'private');
  assert.deepEqual(desk.get().sessions, []);
  assert.doesNotMatch(JSON.stringify(desk.get()), /Title/);
  await desk.submit(key);
  assert.ok(!calls.some(c => c.op === 'send'));
});

test('Late catalogs and stale lists do not overwrite a different target', async () => {
  const { desk, rpc, row } = fixture();
  await desk.open();
  const pending = hold();
  rpc.list = p => p.target === 'b' ? pending.promise : [{ ...row, title: 'current' }];
  const first = desk.select('b');
  await desk.select('c');
  pending.resume([{ ...row, title: 'late' }]);
  await first;
  assert.equal(desk.get().sessions[0].title, 'current');
});

test('Limit typed bytes, scope cancel to the displayed remote workspace', async () => {
  const { desk, rpc, calls, row } = fixture();
  await desk.open('c');
  await desk.show(row);
  const key = desk.get().panes[0].key;
  desk.draft(key, '文'.repeat(4097));
  await desk.submit(key);
  assert.equal(desk.get().panes[0].error, 'TOO_LARGE');
  assert.equal(calls.some(c => c.op === 'send'), false);
  rpc.read = () => ({ ...row, busy: true, messages: [] });
  await desk.refresh(key);
  await desk.submit(key, 'cancel');
  const cancel = calls.find(c => c.op === 'cancel');
  assert.deepEqual(cancel, { op: 'cancel', target: 'c', instance: 'c1', sessionId: 'same', workspaceId: 'work', requestId: cancel.requestId });
});

test('Reconnect never routes an old draft to the replacement connection', async () => {
  const { desk, devices, row, calls } = fixture();
  await desk.open('b');
  await desk.show(row);
  const key = desk.get().panes[0].key;
  desk.draft(key, 'unsent');
  devices.instance = 'a2';
  devices.peers[0].instance = 'a2';
  await desk.sync();
  const [item] = desk.get().panes;
  assert.equal(item.draft, 'unsent');
  assert.equal(item.blocked, 'OFFLINE');
  assert.deepEqual(item.messages, []);
  await desk.submit(key);
  assert.equal(calls.some(c => c.op === 'send'), false);
});

test('Tab switches revalidate a non-visible chat before replaying its messages', async () => {
  const { desk, row, rpc } = fixture();
  await desk.open('a');
  await desk.show(row);
  await desk.select('b');
  await desk.show(row);
  const key = desk.get().panes[1].key;
  await desk.select('c');
  await desk.show(row);
  assert.deepEqual(desk.get().panes[1].messages, []);
  const pending = hold();
  rpc.read = () => pending.promise;
  const show = desk.focus(key);
  assert.deepEqual(desk.get().panes[1].messages, []);
  pending.resume({ ...row, messages: [{ role: 'assistant', text: 'current' }], truncated: true });
  await show;
  const displayed = desk.get().panes[1];
  assert.equal(displayed.messages[0].text, 'current');
  assert.equal(displayed.truncated, true);
});

test('Loss of the current workspace clears the transcript and makes the pane read-only', async () => {
  const { desk, rpc, row } = fixture();
  await desk.open('b');
  await desk.show(row);
  const { key } = desk.get().panes[0];
  rpc.read = () => { throw error('WORKSPACE_NOT_FOUND'); };
  await desk.refresh(key);
  assert.deepEqual(desk.get().panes[0].messages, []);
  assert.equal(desk.get().panes[0].blocked, 'WORKSPACE_NOT_FOUND');
});


test('Pages merge by session id, retain older pages on refresh and stop on repeated cursor', async () => {
  const { desk, rpc, calls, row } = fixture();
  const item = id => ({ ...row, id });
  rpc.list = p => {
    assert.equal(p.page, true);
    return p.after ? { items: [item('2'), item('3')], next: '3' } :
      { items: [item('1'), item('2')], next: '2' };
  };
  await desk.open('c');
  assert.equal(desk.get().next, '2');
  await Promise.all([desk.more(), desk.more()]);
  assert.deepEqual(calls.filter(c => c.op === 'list').map(c => c.after), [undefined, '2']);
  assert.deepEqual(desk.get().sessions.map(c => c.id), ['1', '2', '3']);
  rpc.list = p => p.after ? { items: [item('3')], next: '3' } : { items: [item('0'), item('1')], next: '1' };
  await desk.list('work', true);
  assert.deepEqual(desk.get().sessions.map(c => c.id), ['0', '1', '2', '3']);
  assert.equal(desk.get().next, '3');
  await desk.more();
  assert.equal(desk.get().next, null);
});

test('Delayed page cannot append to another host and failed next page keeps previous rows', async () => {
  const { desk, rpc, row } = fixture();
  const pending = hold();
  rpc.list = p => p.after ? pending.promise : { items: [row], next: row.id };
  await desk.open('a');
  const loading = desk.more();
  await desk.list('work', true);
  await desk.select('b');
  pending.resume({ items: [{ ...row, id: 'stale' }], next: 'stale' });
  await loading;
  assert.deepEqual(desk.get().sessions, [row]);
  assert.equal(desk.get().next, row.id);
  rpc.list = () => { throw error('HOST_ERROR'); };
  await desk.more();
  assert.equal(desk.get().moreError, 'HOST_ERROR');
  assert.equal(desk.get().next, row.id);
  assert.deepEqual(desk.get().sessions, [row]);
  rpc.list = () => { throw error('DENIED'); };
  await desk.more();
  assert.equal(desk.get().next, null);
  assert.deepEqual(desk.get().sessions, []);
});

test('An archived chat does not block other chats or clear the list on that device', async () => {
  const { desk, rpc, row } = fixture();
  const second = { ...row, id: 'second' };
  rpc.list = () => [row, second];
  await desk.open('b');
  await desk.show(row);
  await desk.show(second,false,true);
  const [left, right] = desk.get().panes;
  rpc.read = () => { throw error('SESSION_NOT_FOUND'); };
  await desk.refresh(left.key);
  const [archived, untouched] = desk.get().panes;
  assert.equal(archived.blocked, 'SESSION_NOT_FOUND');
  assert.deepEqual(archived.messages, []);
  assert.deepEqual(untouched, right);
  assert.ok(desk.get().sessions.some(item => item.id === second.id));
  assert.equal(desk.get().error, null);
});

test('single click opens one tab, explicit split keeps both, merge and close respect last activation',async()=>{
  const {desk,row,devices}=fixture();
  const peer=devices.peers[1];peer.native=true;
  for(const id of ['one','two','three','one'])await desk.open('',{entry:{...row,id,peer}});
  const [a,b,c]=desk.get().panes.map(p=>p.key);
  assert.equal(desk.get().panes.length,3);
  assert.deepEqual(desk.get().visible,[a]);
  await desk.split();
  assert.deepEqual(desk.get().visible,[c,a]);
  await desk.split();
  assert.deepEqual(desk.get().visible,[a]);
  desk.close(b);
  assert.equal(desk.get().focused,a);
  desk.close(a);
  assert.equal(desk.get().focused,c);
  desk.close(c);
  assert.deepEqual(desk.get().visible,[]);
  assert.equal(desk.get().inView,true);
  assert.equal(desk.get().focused,undefined);
});
test('pin order is independent of pane order, split, focus and activation history',async()=>{
  const {desk,devices,row,calls}=fixture();
  const peer=devices.peers[1];peer.native=true;
  for(const id of ['a','b','c'])await desk.open('',{entry:{...row,id,peer}});
  await desk.split();
  const {panes,visible,focused}=desk.get(), [a,b,c]=panes;
  const before=calls.length;
  desk.togglePin(c.key);
  desk.togglePin(a.key);
  const order=()=>orderedTabs(desk.get()).map(p=>p.sessionId);
  assert.deepEqual(order(),['c','a','b']);
  assert.equal(desk.get().panes,panes);
  assert.equal(desk.get().visible,visible);
  assert.equal(desk.get().focused,focused);
  assert.equal(calls.length,before);
  desk.togglePin(c.key);
  assert.deepEqual(order(),['a','b','c']);
  await desk.split();
  desk.close(c.key);
  assert.equal(desk.get().focused,b.key);
});

test('bulk close works in visible order and explicit close removes the pin',async()=>{
  for(const [which,anchor,expected] of [
    ['left','c',['b','c']],['right','b',['b']],['others','a',['b','a']],['all','a',['b']],
  ]){
    const {desk,devices,row}=fixture();
    const peer=devices.peers[1];peer.native=true;
    for(const id of ['a','b','c'])await desk.open('',{entry:{...row,id,peer}});
    const key=id=>desk.get().panes.find(p=>p.sessionId===id).key;
    desk.togglePin(key('b'));
    desk.close(key(anchor),which);
    assert.deepEqual(orderedTabs(desk.get()).map(p=>p.sessionId),expected,which);
    desk.close(key('b'));
    assert.deepEqual(desk.get().pinnedKeys,[]);
  }
});

test('a local pin survives a title update and is separate from the same ID on another host',async()=>{
  const {desk,devices,row}=fixture();
  const here=title=>desk.rememberLocal(devices,{workspaceId:'work',sessionId:row.id,title});
  here('Local');
  desk.togglePin(desk.get().focused);
  await desk.open('b');await desk.show(row);
  desk.hide();here('Updated');
  assert.deepEqual(orderedTabs(desk.get()).map(p=>[p.target,p.pinned]),[['a',true],['b',false]]);
  desk.close(desk.get().focused,'all');
  assert.deepEqual(desk.get().panes.map(p=>p.title),['Updated']);
});

function browserTabs(){
  const data=new Map();
  const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const scope=bookmarkKey('https://relay.example','a');
  const browser=()=>{
    const {desk,devices,row,calls}=fixture();
    const {peers}=devices;
    for(const p of peers.slice(1))Object.assign(p,{native:true,mutual:true,resumeId:p.id.repeat(64)});
    const rows=peers.map(peer=>({...row,peer}));
    const groups=rows.map(r=>({peer:r.peer,rows:[r],workspaces:devices.workspaces}));
    const snap={devices,rows,groups,filter:'active'};
    const history=trackTabs(desk,scope,'a',storage);
    const restore=async(cancelled=false)=>{
      let open,local;
      const run=()=>history.restore(snap,cancelled,
        resume=>{open=desk.open('',{resume})},
        id=>{local=id;desk.rememberLocal(devices,{sessionId:id,workspaceId:'work',title:'Fresh'})});
      run();await open;run();
      return local;
    };
    const remote=i=>desk.open('',{entry:rows[i]});
    const home=()=>{desk.hide();desk.rememberLocal(devices,{sessionId:row.id,workspaceId:'work',title:'Sensitive'})};
    const names=()=>orderedTabs(desk.get()).map(p=>p.target);
    return {desk,peers,rows,groups,snap,calls,history,restore,remote,home,names};
  };
  return {data,storage,scope,browser};
}

test('reopen keeps tab order and uses the live native index without duplicating a body read',async()=>{
  const {browser,data,scope,storage}=browserTabs();
  const a=browser();await a.restore();
  await a.remote(1);a.home();await a.remote(2);
  a.desk.togglePin(a.desk.get().panes[1].key);
  a.desk.hide();
  assert.doesNotMatch([...data.values()].join(''),/Sensitive|Title|draft|messages|instance|a1|b1|c1/);
  assert.equal(loadTabs(scope,storage).length,3);
  const b=browser();await b.restore();
  assert.deepEqual(b.names(),['a','b','c']);
  assert.deepEqual(b.desk.get().panes.map(p=>p.target),['b','a','c']);
  assert.deepEqual(b.desk.get().visible,[b.desk.get().panes[2].key]);
  assert.deepEqual(b.calls.filter(c=>c.op==='read'),[]);
  assert.deepEqual(b.calls.filter(c=>c.op==='catalog').map(c=>c.target),['c']);
  assert.equal(b.desk.get().panes[0].blocked,'HIDDEN');
  assert.equal(b.desk.spareCapacity(),5,'a bookmark is not a live runtime');
  b.desk.close(b.desk.get().panes[0].key);
  await b.restore(true);
  assert.deepEqual(b.names(),['a','c']);
  const c=browser();await c.restore();
  assert.deepEqual(c.names(),['a','c']);
  c.desk.togglePin(c.desk.get().pinnedKeys[0]);
  c.desk.close(c.desk.get().focused,'all');
  assert.equal(loadPosition(scope,storage),null);
  assert.equal(loadTabs(scope,storage).length,0);
  const d=browser();await d.restore();assert.deepEqual(d.names(),[]);
});
test('resume the exact indexed device while a different device is still listing',async()=>{
  const {browser}=browserTabs();
  const a=browser();await a.restore();await a.remote(1);await a.remote(2);
  const b=browser();
  b.snap.loading=true;
  b.groups[1].loading=true;
  b.groups[2].loading=true;
  await b.restore();assert.deepEqual(b.calls,[]);
  b.groups[2].loading=false;
  await b.restore();
  assert.deepEqual(b.names(),['c']);
  assert.equal(b.calls.filter(c=>c.op==='read').length,0);
  b.snap.loading=b.groups[1].loading=false;
  await b.restore(true);
  assert.deepEqual(b.names(),['b','c']);
  assert.equal(b.desk.get().focused,b.desk.get().panes[1].key);
});
test('restoring a split shares a fresh catalog only within one target instance',async()=>{
  const {desk,devices,calls}=fixture();
  Object.assign(devices.peers[1],{native:true,mutual:true});
  const entries=['same','other'].map(sessionId=>({target:'b',instance:'b1',workspaceId:'work',sessionId}));
  await desk.open('',{resume:{self:'a',instance:'a1',entries,focus:0}});
  assert.equal(calls.filter(c=>c.op==='catalog').length,1);
  assert.equal(calls.filter(c=>c.op==='read').length,2,'exact fallback for unindexed sessions');
});

test('an explicitly restored background tab remains hidden until the click rechecks its catalog',async()=>{
  const {browser}=browserTabs();
  const a=browser();await a.restore();await a.remote(1);await a.remote(2);
  const b=browser();await b.restore();
  const [tab,focused]=b.desk.get().panes;
  assert.equal(tab.savedTab,true);
  assert.equal(b.desk.get().focused,focused.key);
  assert.deepEqual(b.desk.get().visible,[focused.key]);
  assert.equal(tab.blocked,'HIDDEN');
  b.calls.length=0;
  await b.desk.activate(tab.key);
  assert.equal(b.desk.get().panes[0].blocked,null);
  assert.deepEqual(b.calls.map(c=>[c.op,c.target]),[['catalog','b']]);
});
test('a legacy pin alone never becomes background read permission across reloads',async()=>{
  const {browser,storage,scope}=browserTabs();
  storage.setItem(scope+'.pins',JSON.stringify([{target:'b',workspaceId:'work',sessionId:'same'}]));
  for(let i=0;i<2;i++){
    const next=browser();await next.restore();
    assert.equal(next.desk.get().panes[0].savedTab,false);
    assert.equal(loadTabs(scope,storage)[0].resumeId,undefined);
    assert.equal(next.calls.length,0);
  }
});
test('a local selection keeps other tabs across browser restart without opening remote bodies',async()=>{
  const {browser,scope,storage}=browserTabs();
  const a=browser();await a.restore();await a.remote(2);a.home();
  assert.equal(loadPosition(scope,storage),null);
  const b=browser();
  assert.equal(await b.restore(),'same');
  assert.deepEqual(b.names(),['c','a']);
  assert.equal(b.calls.length,0);
  b.desk.close(b.desk.get().panes[0].key);
  const c=browser();await c.restore();
  assert.deepEqual(c.names(),['a']);
});

test('opening a local tab after closing all clears the empty workspace flag',()=>{
  const {desk,devices}=fixture();
  const here=()=>desk.rememberLocal(devices,{sessionId:'same',workspaceId:'work',title:'Here'});
  here();desk.close(desk.get().focused,'all');
  assert.equal(desk.get().empty,true);
  here();
  assert.equal(desk.get().empty,false);
});

test('an unavailable first local list does not consume the saved selection',async()=>{
  const {browser,scope,storage}=browserTabs();
  const a=browser();await a.restore();await a.remote(2);a.home();
  const b=browser();
  b.groups[0].error='UNAVAILABLE';
  b.snap.rows=b.rows.slice(1);
  assert.equal(await b.restore(),undefined);
  assert.equal(loadTabs(scope,storage).find(p=>p.selected)?.target,'a');
  b.groups[0].error=null;b.snap.rows=b.rows;
  assert.equal(await b.restore(),'same');
  assert.deepEqual(b.names(),['c','a']);
  assert.equal(b.calls.length,0);
});

test('pending native catalog holds focus and user navigation cancels recovery',async()=>{
  const {browser}=browserTabs();
  const a=browser();await a.restore();await a.remote(2);a.home();
  const b=browser();
  assert.equal(b.history.restore(b.snap,false,assert.fail,assert.fail,()=>'wait'),'wait');
  assert.equal(await b.restore(true),undefined);
  assert.equal(await b.restore(false),undefined);
  assert.equal(b.calls.length,0);
});

test('re-pairing, explicit navigation and deleted registrations cannot reopen stale tabs',async()=>{
  const {browser,scope,storage}=browserTabs();
  const a=browser();await a.restore();await a.remote(1);await a.remote(2);
  const b=browser();
  b.peers[2].resumeId='e'.repeat(64);
  await b.restore();
  assert.deepEqual(b.names(),['b']);
  assert.equal(b.calls.length,0);
  const c=browser();await c.restore(true);
  assert.deepEqual(c.names(),['b']);
  assert.equal(c.calls.length,0);
  pruneBookmarks(scope,new Set(['a']),storage);
  assert.deepEqual(loadTabs(scope,storage),[]);
});

test('closing the last chat behind device settings cannot leave the old position behind',async()=>{
  const {browser,storage,scope}=browserTabs();
  const a=browser();await a.restore();await a.remote(1);
  const key=a.desk.get().focused;
  a.desk.preferences(true);
  a.desk.close(key);
  assert.equal(loadPosition(scope,storage),null);
  const b=browser();await b.restore();assert.deepEqual(b.names(),[]);
});

test('a paged out tab and an offline pin survive a partial restore, then ordinary closure persists',async()=>{
  const {browser}=browserTabs();
  const a=browser();await a.restore();await a.remote(1);
  a.desk.togglePin(a.desk.get().focused);
  await a.remote(2);a.home();
  const b=browser();b.peers[1].online=false;b.groups[1].error='OFFLINE';
  b.groups[2].next='older';b.rows.splice(2,1);
  await b.restore();
  assert.deepEqual(b.names(),['c','a']);
  assert.equal(b.calls.length,0);
  const c=browser();await c.restore();
  assert.deepEqual(c.names(),['b','c','a']);
  assert.equal(c.desk.get().pinnedKeys.length,1);
  c.desk.close(c.desk.get().pinnedKeys[0]);
  const d=browser();await d.restore();
  assert.deepEqual(d.names(),['c','a']);
});

test('an interrupted resume cannot block restoring all hidden tabs on the next index',async()=>{
  const {browser}=browserTabs();
  const a=browser();await a.restore();await a.remote(1);await a.remote(2);
  const b=browser();
  b.history.restore(b.snap,false,()=>b.desk.hide(),()=>assert.fail());
  await b.restore(true);
  assert.deepEqual(b.names(),['b','c']);
  assert.equal(b.calls.length,0);
});

test('restored pins use fresh indexed rows without loading background editors or changing focus',async()=>{
  const {desk,devices,row,calls}=fixture();
  const [here,remote,denied]=devices.peers;
  remote.native=true;
  denied.mutual=false;
  const rows=[here,remote,denied].map(peer=>({...row,peer}));
  const entries=['b','c','a'].map(target=>({target,workspaceId:'work',sessionId:row.id}));
  await desk.open('',{entry:{...row,peer:remote}});
  const current=desk.get().focused, count=calls.length;
  desk.restorePins(entries,{devices,rows:[]});
  assert.deepEqual(desk.get().pinnedKeys,[]);
  desk.restorePins(entries,{devices,rows});
  desk.restorePins(entries,{devices,rows});
  assert.deepEqual(orderedTabs(desk.get()).map(p=>p.target),['b','a']);
  assert.deepEqual(desk.get().pinnedKeys,[current,desk.get().panes[1].key]);
  assert.equal(desk.get().panes[1].blocked,'HIDDEN');
  assert.equal(desk.get().focused,current);
  assert.deepEqual(desk.get().visible,[current]);
  assert.equal(calls.length,count);
});

test('closing a side, others or all works in tab order, without deleting any conversation',async()=>{
  for(const [which,expected] of [['left',['b','c']],['right',['a','b']],['others',['b']],['all',[]]]){
    const {desk,row,devices,calls}=fixture();
    const peer=devices.peers[1];peer.native=true;
    for(const id of ['a','b','c'])await desk.open('',{entry:{...row,id,peer}});
    const [,b,c]=desk.get().panes;
    desk.close(b.key,which);
    assert.deepEqual(desk.get().panes.map(p=>p.sessionId),expected);
    assert.equal(desk.get().focused,expected.length ? expected.includes('c')?c.key:b.key : undefined);
    assert.ok(calls.every(c=>['devices','catalog'].includes(c.op)));
  }
});
test('local and remote tabs share order, closing the active tab crosses the native boundary once',async()=>{
  const navigation=[];
  const {desk,row,devices,calls}=fixture(tab=>navigation.push(tab?.key));
  const peer=devices.peers[1];peer.native=true;
  const here=()=>desk.rememberLocal(devices,{workspaceId:row.workspaceId,sessionId:row.id,title:'Local'});
  here();here();
  assert.equal(calls.length,0);
  const local=desk.get().focused;
  await desk.open('',{entry:{...row,peer}});
  const remote=desk.get().focused;
  assert.notEqual(local,remote);
  assert.deepEqual(desk.get().visible,[remote]);
  desk.hide();here();
  assert.equal(desk.get().panes.length,2);
  desk.close(local);
  assert.deepEqual(navigation,[remote]);
  await desk.open('',{entry:{tab:remote}});
  assert.equal(desk.get().panes[0].title,row.title);
  desk.hide();here();
  desk.close(desk.get().focused,'all');
  assert.deepEqual(navigation,[remote,undefined]);
  assert.equal(desk.get().panes.length,0);
});
test('early reads belong to one click and are never reused on the next open',async()=>{
  const {desk,devices,calls,row}=fixture();
  const peer=devices.peers[1];peer.native=peer.mutual=true;
  const entry={...row,peer,source:{self:devices.self,instance:devices.instance}};
  desk.begin(entry);
  assert.deepEqual(calls.map(p=>p.op),['devices','catalog']);
  await desk.open('',{entry});
  assert.equal(calls.length,2);
  await desk.open('',{entry});
  assert.equal(calls.length,4);
});
test('after native local selection the indexed remote route needs one fresh catalog',async()=>{
  const {desk,row,calls,devices,rpc}=fixture();
  const peer=devices.peers[1];peer.native=peer.mutual=true;
  const entry={...row,peer,source:{self:devices.self,instance:devices.instance}};
  await desk.open('',{entry});
  desk.hide();desk.rememberLocal(devices,{workspaceId:'work',sessionId:'local'});
  calls.length=0;
  desk.begin(entry);
  await desk.open('',{entry});
  assert.deepEqual(calls.map(c=>c.op),['devices','catalog']);
  assert.equal(desk.get().panes[0].blocked,null);
  assert.equal(desk.get().panes[0].title,row.title);
  desk.hide();desk.rememberLocal(devices,{workspaceId:'work',sessionId:'local'});
  rpc.catalog=()=>({workspaces:[],all:false});
  await desk.open('',{entry});
  assert.equal(desk.get().panes[0].blocked,'DENIED');
  assert.equal(desk.get().panes[0].title,'');
});
test('late catalog cannot refocus another tab or reopen a closed tab',async()=>{
  for(const action of ['activate','close']){
    const {desk,devices,row,rpc}=fixture();
    const peer=devices.peers[1];peer.native=true;
    const entry={...row,peer};
    await desk.open('',{entry});
    await desk.open('',{entry:{...entry,id:'other'}});
    const [a,b]=desk.get().panes;
    const pending=hold();
    rpc.catalog=()=>pending.promise;
    const opening=desk.open('',{entry});
    await new Promise(resolve=>setImmediate(resolve));
    if(action==='activate')desk.activate(b.key);
    else desk.close(a.key);
    pending.resume({workspaces:devices.workspaces});
    await opening;
    assert.equal(desk.get().focused,b.key);
    assert.equal(desk.get().panes.length,action==='activate'?2:1);
  }
});
test('a host reusing its blank never leaves two editors on the same session',async()=>{
  const {desk,devices}=fixture();
  devices.peers[1].native=true;
  await desk.open('b');
  await desk.show();
  const [first]=desk.get().panes;
  assert.ok(desk.nativeOpened(first.key,{...first,sessionId:'blank'}));
  await desk.show();
  const second=desk.get().panes[1];
  desk.togglePin(second.key);
  assert.ok(desk.nativeOpened(second.key,{...second,sessionId:'blank'}));
  assert.deepEqual(desk.get().pinnedKeys,[first.key]);
  assert.equal(desk.get().panes.length,1);
  assert.deepEqual(desk.get().visible,[first.key]);
});
test('bulk close honors legacy draft cancellation and skips writes still in progress',async()=>{
  const {desk,rpc,row}=fixture();
  await desk.open('b');await desk.show(row);
  const [first]=desk.get().panes;
  desk.draft(first.key,'test');
  desk.close(first.key,'all',()=>false);
  assert.equal(desk.get().panes.length,1);
  const sent=hold();
  rpc.send=()=>sent.promise;
  const sending=desk.submit(first.key);
  desk.close(first.key,'all');
  assert.equal(desk.get().panes.length,1);
  sent.resume({ok:true});
  await sending;
  desk.close(first.key,'all');
  assert.equal(desk.get().panes.length,0);
});
test('machine categories are exclusive, available first, and do not change routing order',()=>{
 const devices=[
  {id:'b',online:false,capable:true},
  {id:'a',online:true,capable:false},
  {id:'d',online:true,capable:true},
  {id:'c',online:true,capable:true,local:true},
 ];
 const groups=deskModule.exports.machineGroups(devices);
 assert.deepEqual(groups.map(g=>[g.kind,...g.peers.map(p=>p.id)]),[
  ['local','c'],['online','d'],['upgrade','a'],['offline','b'],
 ]);
 assert.equal(devices[0].id,'b');
 assert.deepEqual(deskModule.exports.machineGroups([]),[]);
});

test('expanding sidebar alone never resumes a hidden transcript',async ()=>{
  const {desk,row,calls}=fixture();
  await desk.open('b');
  await desk.show(row);
  desk.hide();
  calls.length=0;
  await desk.open(null,{preview:true});
  assert.equal(desk.get().preview,true);
  assert.ok(!calls.some(r=>r.op==='read'));
  await desk.open();
  assert.ok(calls.some(r=>r.op==='read'));
});

test('picker aimed at a disconnected machine must not expose the previous machine composer', async ()=>{
  const {desk, row, rpc, calls}=fixture();
  await desk.open('b'); await desk.show(row);
  const key=desk.get().visible[0];
  desk.draft(key,'only for B');
  desk.hide();
  const catalog=rpc.catalog;
  rpc.catalog=()=>{throw error('DENIED');};
  await desk.open('c');
  assert.equal(desk.get().error,'DENIED');
  assert.deepEqual(desk.get().visible,[]);
  assert.equal(desk.get().panes[0].draft,'only for B');
  await desk.submit(key);
  assert.ok(!calls.some(c=>c.op==='send'));
  rpc.catalog=catalog;
  await desk.open('b');
  assert.equal(desk.get().focused,key);
});

test('a sidebar switch pauses the old composer before discovery and leaves it hidden on failure',async()=>{
  for(const failure of ['DENIED','OFFLINE','source']){
    const {desk,devices,row,calls,rpc}=fixture();
    await desk.open('b');await desk.show(row);
    const old=desk.get().focused;
    desk.draft(old,'only for B');
    const peer=Object.assign(devices.peers[2],{native:true,mutual:true});
    const entry={...row,peer:{...peer},source:{self:'a',instance:'a1'}};
    const roster=hold(),catalog=hold();
    rpc.devices=()=>roster.promise;
    rpc.catalog=()=>catalog.promise;
    const opening=desk.open('',{entry});
    assert.deepEqual(desk.get().visible,[]);
    assert.equal(desk.get().focused,undefined);
    await desk.submit(old);
    if(failure==='OFFLINE')peer.instance='c2';
    if(failure==='source')devices.instance='a2';
    roster.resume(devices);
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(desk.get().visible,[]);
    catalog.resume({workspaces:[]});
    await opening;
    assert.equal(desk.get().error,failure==='source'?'OFFLINE':failure);
    assert.deepEqual(desk.get().visible,[]);
    assert.equal(desk.get().panes[0].draft,'only for B');
    await desk.submit(old);
    assert.ok(!calls.some(c=>c.op==='send'));
  }
});

test('a slower same-ID sidebar selection cannot replace the last click or lose its draft',async()=>{
  const {desk,devices,row,rpc,calls}=fixture();
  await desk.open('b');await desk.show(row);
  const old=desk.get().focused;
  desk.draft(old,'only for B');
  const peer=Object.assign(devices.peers[2],{native:true,mutual:true});
  const entry={...row,peer,source:{self:'a',instance:'a1'}};
  const pending=hold();
  const catalog=rpc.catalog;
  rpc.catalog=req=>req.target==='c'?pending.promise:catalog(req);
  const opening=desk.open('',{entry});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(desk.get().visible,[]);
  await desk.open('',{entry:{...entry,peer:devices.peers[1]}});
  pending.resume({workspaces:[]});
  await opening;
  assert.deepEqual(desk.get().visible,[old]);
  assert.equal(desk.get().focused,old);
  assert.equal(desk.get().error,null);
  assert.equal(desk.get().panes[0].draft,'only for B');
  rpc.catalog=catalog;
  await desk.open('',{entry});
  const current=desk.get().panes.find(p=>p.key===desk.get().focused);
  assert.equal(current.target,'c');
  assert.deepEqual(desk.get().visible,[current.key]);
  await desk.submit(old);
  assert.ok(!calls.some(c=>c.op==='send'));
  await desk.activate(old);
  assert.equal(desk.get().panes[0].draft,'only for B');
});

test('sidebar switches keep the other side of a split and reuse an explicitly selected local pane',async()=>{
  const {desk,devices,row}=fixture();
  const open=(index,split=false)=>desk.open('',{entry:{...row,peer:devices.peers[index],split}});
  await open(1);
  const left=desk.get().focused;
  await open(0,true);
  const local=desk.get().focused;
  assert.deepEqual(desk.get().visible,[left,local]);
  await desk.activate(left);
  await open(2);
  const right=desk.get().focused;
  assert.deepEqual(desk.get().visible,[right,local]);
  await open(0,true);
  assert.equal(desk.get().focused,local);
  assert.deepEqual(desk.get().visible,[right,local]);
});

test('index uses the requested host even for a row outside the first page, and rejects a stale device',async()=>{
  const {desk,devices,calls}=fixture();
  const entry={id:'older',peer:{...devices.peers[1]},workspaceId:'work',title:'Old'};
  await desk.open('',{entry});
  assert.equal(desk.get().panes[0].messages[0].text,'b');
  assert.equal(desk.get().panes[0].sessionId,'older');
  desk.hide(); calls.length=0;
  devices.peers[1].instance='other';
  await desk.open('',{entry});
  assert.ok(!calls.some(r=>r.op==='read'));
  assert.equal(desk.get().panes[0].blocked,'OFFLINE');
});

test('Restart restores both destinations and focus after rechecking read permission, without writes', async () => {
  const { desk, calls } = fixture();
  const resume = {self:'a',instance:'a1',focus:1,entries:['b','c'].map(target=>({
    target, instance:target+'1', workspaceId:'work', sessionId:'same',
  }))};
  await desk.open('',{resume});
  const state=desk.get();
  assert.deepEqual(state.panes.map(p=>p.messages[0].text),['b','c']);
  assert.equal(state.focused,state.panes[1].key);
  assert.ok(state.panes.every(p=>p.draft===''));
  assert.deepEqual(calls.map(c=>c.op).sort(),['catalog','catalog','devices','read','read']);
});
test('restart does not focus a local same-ID copy if the saved remote focus is denied',async()=>{
  const {desk,rpc,row}=fixture();
  const read=rpc.read;
  rpc.read=req=>{if(req.target==='b')throw error('DENIED');return read(req)};
  const entries=['a','b'].map(target=>({target,instance:target+'1',workspaceId:row.workspaceId,sessionId:row.id}));
  await desk.open('',{resume:{self:'a',instance:'a1',entries,focus:1}});
  assert.deepEqual(desk.get().visible,[]);
  assert.equal(desk.get().focused,undefined);
  assert.ok(desk.get().error);
  assert.ok(!desk.get().panes.some(p=>p.messages.length));
});

test('Restart cannot rebind a replacement connection or restore a denied session', async () => {
  const { desk, rpc, calls }=fixture();
  rpc.read = () => { throw error('DENIED'); };
  const entries=['old','c1'].map((instance,i)=>({target:i?'c':'b',instance,workspaceId:'work',sessionId:'same'}));
  await desk.open('',{resume:{self:'a',instance:'a1',entries,focus:0}});
  assert.equal(desk.get().panes.length,0);
  assert.ok(calls.every(p=>p.target!=='b'&&['devices','catalog','read'].includes(p.op)));
});

test('A direct machine selection outranks an unfinished restart read', async () => {
  const { desk, rpc, row }=fixture();
  const pending=hold(), started=hold();
  rpc.read = () => { started.resume(); return pending.promise; };
  const resume={self:'a',instance:'a1',entries:[{target:'b',instance:'b1',workspaceId:'work',sessionId:row.id}]};
  const open=desk.open('',{resume});
  await started.promise;
  await desk.select('c');
  pending.resume({...row,messages:[]});
  await open;
  assert.equal(desk.get().panes.length,0);
  assert.equal(desk.get().selection.target,'c');
});

test('Bound full web clients without silently discarding another tab or its draft',async()=>{
  const {desk,devices,row}=fixture();
  devices.peers[1].native=true;
  await desk.open('b');
  for(let i=0;i<7;i++)await desk.show({...row,id:'session'+i},true);
  const state=desk.get();
  assert.equal(state.panes.length,6);
  assert.equal(state.panes[0].sessionId,'session0');
  assert.equal(state.atLimit,true);
  desk.close(state.panes[0].key);
  assert.equal(desk.get().atLimit,false);
  await desk.show({...row,id:'session6'},true);
  assert.equal(desk.get().panes.at(-1).sessionId,'session6');
});

test('Native error messages distinguish page, selection and startup, discarding raw host strings',()=>{
  const code=deskModule.exports.nativeFailure;
  assert.equal(code('TIMEOUT',false,false),'PAGE_TIMEOUT');
  assert.equal(code('TIMEOUT',true,false),'OPEN_TIMEOUT');
  assert.equal(code('SESSION_NOT_FOUND',true,false),'BLANK_INTERRUPTED');
  assert.equal(code('SESSION_NOT_FOUND',true,true),'SESSION_NOT_FOUND');
  assert.equal(code('WORKSPACE_NOT_FOUND',true,false),'WORKSPACE_NOT_FOUND');
  assert.equal(code('private host detail',true,false),'OPEN_FAILED');
  assert.equal(code('__proto__',false,false),'PAGE_FAILED');
});

test('DSH settings use one native tab per machine and no workspace or session',async()=>{
  const {desk,devices,calls,rpc}=fixture();
  const peer=Object.assign(devices.peers[1],{mutual:true,native:true});
  const entry={peer,source:{self:'a',instance:'a1'},deviceSettings:true};
  rpc.catalog=()=>({all:true,workspaces:[]});
  await desk.open('',{entry});
  await desk.open('',{entry});
  assert.equal(desk.get().panes.length,1);
  const [p]=desk.get().panes;
  assert.ok(p.native && p.deviceSettings && !p.workspaceId && !p.sessionId);
  assert.equal(desk.nativeOpened(p.key,{target:'b',instance:'b1',sessionId:'oops'}),false);
  assert.deepEqual(desk.get().visible,[p.key]);
  await desk.verifyNative();
  assert.ok(!desk.get().panes[0].blocked);
  desk.hide();
  await desk.open('',{entry:{...entry,tab:p.key}});
  assert.ok(!desk.get().panes[0].blocked);
  assert.ok(calls.every(q=>['devices','catalog'].includes(q.op)));
  rpc.catalog=()=>({all:false,workspaces:[{id:'work'}]});
  await desk.verifyNative();
  assert.equal(desk.get().panes[0].blocked,'DENIED');
  desk.close(p.key);
  assert.equal(desk.get().panes.length,0);
});

test('DSH settings reject stale, legacy, restricted and unpaired targets',async()=>{
  for (const change of [{mutual:false},{native:false},{online:false},{local:true},{instance:'b2'},{}]){
    const {devices,desk,rpc}=fixture();
    const peer=Object.assign(devices.peers[1],{mutual:true,native:true});
    const entry={peer:{...peer},source:{self:'a',instance:'a1'},deviceSettings:true};
    Object.assign(peer,change);
    rpc.catalog=()=>({all:!!Object.keys(change).length,workspaces:[{id:'work'}]});
    await desk.open('',{entry});
    assert.equal(desk.get().panes.length,0);
  }
});

async function splitWithLocal() {
  const f=fixture();
  const {desk,devices,row}=f;
  const remote=Object.assign(devices.peers[1],{native:true,mutual:true,resumeId:'stable-pair'});
  await desk.open('',{entry:{...row,peer:remote}});
  await desk.open('',{entry:{...row,peer:devices.peers[0],split:true}});
  const local=desk.get().panes.find(p=>p.local);
  f.calls.length=0;
  return {...f,local,remote};
}

test('a local split reopens its own session across a transport failure or source restart',async()=>{
  for(const restart of [false,true]){
    const {desk,devices,calls,local}=await splitWithLocal();
    const visible=desk.get().visible;
    if(restart)devices.instance=devices.peers[0].instance='a2';
    else assert.equal(desk.nativeInterrupted(local,'PAGE_FAILED'),true);
    await desk.sync();
    await desk.reconnect(local.key);
    const next=desk.get().panes.find(p=>p.key===local.key);
    assert.equal(next.blocked,null);
    assert.equal(next.instance,devices.instance);
    assert.equal(next.generation,1);
    assert.equal(next.sessionId,local.sessionId);
    assert.deepEqual(desk.get().visible,visible);
    assert.equal(desk.get().focused,local.key);
    assert.deepEqual(calls,[{op:'devices'},{op:'catalog',target:'a',instance:devices.instance}]);
    assert.equal(desk.nativeInterrupted(local,'OFFLINE'),false);
  }
});

test('reconnecting the local split cannot authorize a replaced peer with the same session ID',async()=>{
  const {desk,devices,remote,calls,local}=await splitWithLocal();
  devices.instance=devices.peers[0].instance='a2';
  remote.resumeId='changed';
  await desk.sync();await desk.reconnect();
  assert.equal(desk.get().panes.find(p=>p.key===local.key).blocked,null);
  assert.equal(desk.get().panes.find(p=>!p.local).blocked,'DENIED');
  assert.deepEqual(calls,[{op:'devices'},{op:'catalog',target:'a',instance:'a2'}]);
});

test('local split rechecks its owner, generation and workspace and ignores late catalog replies',async()=>{
  for(const change of ['owner','generation','workspace','close','denied']){
    const {desk,devices,rpc,calls,local}=await splitWithLocal();
    devices.instance=devices.peers[0].instance='a2';
    if(change==='owner')devices.peers[0].local=false;
    if(change==='generation')devices.peers[0].instance='wrong';
    if(change==='workspace')rpc.catalog=()=>({workspaces:[{id:'other'}]});
    if(change==='denied')rpc.catalog=()=>{throw error('DENIED')};
    const wait=hold();
    if(change==='close')rpc.catalog=()=>wait.promise;
    await desk.sync();
    const pending=desk.reconnect(local.key);
    if(change==='close'){
      assert.equal(calls.at(-1).op,'catalog');
      desk.close(local.key);
      wait.resume({workspaces:devices.workspaces});
    }
    await pending;
    const item=desk.get().panes.find(p=>p.key===local.key);
    if(change==='close')assert.equal(item,undefined);
    else assert.equal(item.blocked,'DENIED');
    assert.deepEqual(calls.map(c=>c.op),['owner','generation'].includes(change)?['devices']:['devices','catalog']);
  }
});

test('local selection after restart updates the existing pinned tab without duplicating it',async()=>{
  const {desk,devices,local}=await splitWithLocal();
  desk.togglePin(local.key);
  desk.hide();
  devices.instance=devices.peers[0].instance='a2';
  const here={workspaceId:local.workspaceId,sessionId:local.sessionId,title:local.title};
  desk.rememberLocal(devices,here);
  desk.rememberLocal(devices,here);
  const state=desk.get();
  assert.equal(state.panes.length,2);
  assert.equal(state.focused,local.key);
  assert.deepEqual(state.pinnedKeys,[local.key]);
  assert.equal(state.panes.find(p=>p.local).instance,'a2');
  assert.equal(state.panes.find(p=>!p.local).target,'b');
});
