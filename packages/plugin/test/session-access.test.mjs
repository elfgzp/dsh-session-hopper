import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSessionAccess } from '../src/session-access.mjs';

function fixture() {
  const ids = ['laptop', 'cloud', 'tower'];
  const links = new Map(ids.map(id => [id, randomUUID()]));
  const calls = [];
  const admitted = new Set(["laptop"]);
  const nodes = {}, hosts = {};
  let delay;
  for (const id of ids) {
    const host = {
      available: () => true,
      workspaces: async () => [{id:'allowed', name:id}, {id:'other', name:'Hidden'}],
      list: async () => [{id:'one',title:id,workspaceId:'allowed'}, {id:'two',workspaceId:'other'}],
      read: async ({sessionId,workspaceId}) => {
        calls.push([id, 'read', sessionId]);
        await delay;
        return {id:sessionId,workspaceId:sessionId==='one'?'allowed':'other',busy:false,messages:[{role:'assistant',text:id}]};
      },
      create: async ({workspaceId}) => { calls.push([id,'create']); await delay; return {id:'one',workspaceId,title:'title'}; },
      send: async ({sessionId,text}) => {calls.push([id,'send',sessionId,text]);return {ok:true};},
      cancel: async ({sessionId}) => {calls.push([id,'cancel',sessionId]);return {ok:true};},
    };
    const service = {
      peers: () => ({self:id,peers:ids.map(i=>({id:i,online:true,hostname:i}))}),
      sessionPeers: () => ({self:id,instance:links.get(id),peers:ids.filter(i=>i!==id).map(i=>({id:i,instance:links.get(i),mutual:admitted.has(i)&&admitted.has(id)}))}),
      requestSession: async ({id:to,instance,body}) => {
        assert.equal(instance,links.get(to));
        return nodes[to].receive({from:id,instance:links.get(id),body});
      },
    };
    hosts[id]=host;
    nodes[id] = createSessionAccess({service,host:()=>host});
  }
  const target = (id) => ({target:id,instance:links.get(id)});
  const grant = id => admitted.add(id);
  const remove = id => admitted.delete(id);
  return {nodes,hosts,links,calls,grant,remove,target,hold:()=>{let next;delay=new Promise(r=>{next=r;});return next;}};
}
const base={workspaceId:'allowed'};
const denied=e=>e.code==='DENIED';

test('native reconnect identity survives socket changes and binds both registrations',async()=>{
  const remote={id:'b',instance:'b1',registration:'b'.repeat(32),mutual:true,native:true};
  const live={self:'a',instance:'a1',registration:'a'.repeat(32),peers:[remote]};
  const service={sessionPeers:()=>live,peers:()=>({self:'a',peers:[{id:'a'},{id:'b'}]})};
  const access=createSessionAccess({service,host:()=>null});
  const id=async()=>(await access.call({op:'devices'})).peers[1].resumeId;
  const original=await id();
  assert.ok(original);
  live.instance='a2';remote.instance='b2';
  assert.equal(await id(),original);
  remote.registration='c'.repeat(32);
  assert.notEqual(await id(),original);
  remote.registration='b'.repeat(32);
  live.registration='d'.repeat(32);
  assert.notEqual(await id(),original);
  delete live.registration;
  assert.equal(await id(),undefined);
});

test('Live session links cannot stand in for the full device registry on reconnect',async()=>{
  const service={
    sessionPeers:()=>({self:'a',instance:'a1',peers:[{id:'b',instance:'b1'}]}),
    peers:()=>({self:null,peers:[]}),
  };
  const access=createSessionAccess({service,host:()=>null});
  assert.equal((await access.call({op:'devices'})).registryComplete,false);
  service.peers=()=>({self:'a',peers:[{id:'a'},{id:'b'},{id:'c',online:false}]});
  const ready=await access.call({op:'devices'});
  assert.equal(ready.registryComplete,true);
  assert.equal(ready.peers.find(p=>p.id==='c').online,false);
});

test('only admitted computers can directly access all registered workspaces',async()=>{
  const {nodes,grant,calls,target}=fixture();
  const query={...target('cloud'),op:'catalog'};
  await assert.rejects(nodes.laptop.call(query),denied);
  await assert.rejects(nodes.cloud.call({...target('laptop'),op:'grant',workspaceId:'allowed'}));
  await assert.rejects(nodes.cloud.call({...target('laptop'),op:'grant',confirm:true,workspaceId:'absent'}));
  await grant('cloud');
  assert.deepEqual((await nodes.laptop.call(query)).workspaces.map(w=>w.id),['allowed','other']);
  assert.deepEqual((await nodes.laptop.call({...query,...base,op:'list'})).map(s=>s.id),['one']);
  await assert.rejects(nodes.tower.call(query),denied);
  assert.equal((await nodes.cloud.call({...target('laptop'),op:'catalog'})).all,true);
  await assert.rejects(nodes.laptop.call({...query,op:'list',workspaceId:'absent'}),denied);
  await assert.rejects(nodes.laptop.call({...query,op:'send',workspaceId:'absent',sessionId:'two',requestId:randomUUID(),text:'no'}),denied);
  assert.equal(calls.length,0);
  const d=await nodes.cloud.call({op:'devices'});
  assert.equal(d.peers.find(p=>p.id==='laptop').mutual,true);
  assert.equal(d.peers.filter(p=>p.local).length,1);
});

test('same session id on three owners, independent sends and cancellation, no cross-delivery', async()=>{
  const {nodes,grant,calls,target}=fixture();
  await grant('cloud'); await grant('tower');
  for (const id of ['laptop','tower','cloud']) {
    const p={...target(id),...base,sessionId:'one'};
    assert.equal((await nodes.laptop.call({...p,op:'read'})).messages[0].text,id);
    await nodes.laptop.call({...p,op:'send',text:id,requestId:randomUUID()});
    await nodes.laptop.call({...p,op:'cancel',requestId:randomUUID()});
  }
  assert.deepEqual(calls.filter(c=>c[1]==='send').map(c=>[c[0],c[3]]),[['laptop','laptop'],['tower','tower'],['cloud','cloud']]);
  assert.equal(calls.filter(c=>c[1]==='cancel').length,3);
});

test('simultaneous and repeated first prompts run once, request id cannot change payload',async()=>{
  const {nodes,grant,calls,target}=fixture(); await grant('cloud');
  const p={...target('cloud'),...base,op:'create',text:'one',requestId:randomUUID()};
  const run=()=>nodes.laptop.call(p);
  const [a,b]=await Promise.all([run(),run()]);
  assert.deepEqual(a,b); assert.deepEqual(await run(),a);
  assert.deepEqual(calls,[['cloud','create'],['cloud','send','one','one']]);
  await assert.rejects(nodes.laptop.call({...p,text:'two'}));
  await assert.rejects(nodes.laptop.call({...p,text:'x'.repeat(13000),requestId:randomUUID()}));
  assert.equal(calls.length,2);
});

test('revoking a grant while creating prevents dispatch of the first prompt',async()=>{
  const {nodes,grant,remove,target,calls,hold}=fixture(); await grant('cloud');
  const release=hold();
  const pending=nodes.laptop.call({...target('cloud'),...base,op:'create',text:'one',requestId:randomUUID()});
  await new Promise(r=>setImmediate(r));
  assert.equal(calls[0][1],'create');
  remove('cloud');
  release();
  await assert.rejects(pending,denied);
  assert.equal(calls.length,1);
});

test('revocation drops an in-flight result and neither side can reuse a stale connection grant',async()=>{
  const {nodes,links,grant,remove,target,hold}=fixture(); await grant('cloud');
  const p={...target('cloud'),...base,op:'read',sessionId:'one'};
  const release=hold();
  const pending=nodes.laptop.call(p);
  await new Promise(r=>setImmediate(r));
  remove('cloud');
  release(); await assert.rejects(pending,denied);
  await grant('cloud'); links.set('laptop',randomUUID());
  assert.equal((await nodes.laptop.call(p)).id,'one');
  await grant('cloud'); links.set('cloud',randomUUID());
  await assert.rejects(nodes.laptop.call(p),e=>e.code==='OFFLINE');
  assert.equal((await nodes.laptop.call({...p,...target('cloud')})).id,'one');
});

test('the local owner pages registered workspaces together by recency then id',async()=>{
  const {nodes,hosts,target}=fixture();
  const request={...target('laptop'),op:'localList'};
  const rows=Array.from({length:201},(_,i)=>({
    id:'thread-'+String(i).padStart(3,'0'),workspaceId:i%2?'allowed':'other',updatedAt:10,
  }));
  rows.unshift({id:'z-newest',workspaceId:'other',updatedAt:20});
  hosts.laptop.list=async args=>{
    assert.deepEqual(args,{metadata:true});
    return [{id:'removed',workspaceId:'deleted',updatedAt:100},...rows.slice().reverse()];
  };
  const first=await nodes.laptop.call(request);
  assert.deepEqual(first,{items:rows.slice(0,200),next:rows[199].id});
  const last=await nodes.laptop.call({...request,after:first.next});
  assert.deepEqual(last,{items:rows.slice(200),next:null});
  await assert.rejects(nodes.laptop.call({...request,after:'removed'}),{code:'SESSION_NOT_FOUND'});
  await assert.rejects(nodes.laptop.call({...request,after:123}),{code:'INVALID'});
});

test('localList requires the current local instance and is never a peer command',async()=>{
  const {nodes,hosts,links,target,grant}=fixture();
  await grant('cloud');
  const body={...target('cloud'),op:'localList',workspaceId:'allowed'};
  let queries=0;
  hosts.cloud.list=async()=>{ queries++; links.set('cloud',randomUUID()); return []; };
  await assert.rejects(nodes.cloud.call({...body,instance:'stale'}),{code:'OFFLINE'});
  await assert.rejects(nodes.laptop.call(body),{code:'INVALID'});
  const reply=await nodes.cloud.receive({from:'laptop',instance:links.get('laptop'),body});
  assert.deepEqual(reply,{ok:false,code:'INVALID'});
  assert.equal(queries,0);
  await assert.rejects(nodes.cloud.call(body),denied);
  assert.equal(queries,1);
});

test('a large authorized workspace is paged without returning unrelated rows',async()=>{
  const {hosts,nodes,grant,target}=fixture();await grant('cloud');
  const records=Array.from({length:2300},(_,i)=>({id:'thread-'+i,title:'会话'.repeat(80),workspaceId:'allowed'}));
  hosts.cloud.list=async()=>[...records,{id:'private',workspaceId:'other'}];
  const received=[];let after;
  do {
    const page=await nodes.laptop.call({...target('cloud'),...base,op:'list',page:true,after});
    assert(Buffer.byteLength(JSON.stringify(page))<250*1024);
    assert(page.items.length && page.items.length<=200);
    received.push(...page.items);
    after=page.next;
  } while (after);
  assert.deepEqual(received,records);
});

test('an unsubmitted write can retry but an ambiguous dispatch is never retried',async()=>{
  const {hosts,nodes,grant,target}=fixture();await grant('cloud');
  const p={...target('cloud'),...base,op:'send',sessionId:'one',requestId:randomUUID(),text:'one'};
  let attempts=0;
  hosts.cloud.send=async req=>{
    if (++attempts===1) throw Object.assign(new Error(),{code:'HOST_UNAVAILABLE'});
    req.onDispatch();
    throw Object.assign(new Error(),{code:'HOST_TIMEOUT'});
  };
  await assert.rejects(nodes.laptop.call(p),{code:'HOST_UNAVAILABLE'});
  await assert.rejects(nodes.laptop.call(p),{code:'HOST_TIMEOUT'});
  await assert.rejects(nodes.laptop.call(p),{code:'HOST_TIMEOUT'});
  assert.equal(attempts,2);
});

test('transport cannot administer remote grants or supply its own sender',async()=>{
  const {nodes,target}=fixture();
  for (const op of ['grant','devices','revoke','anything']) {
    const r=await nodes.cloud.receive({from:'laptop',instance:target('laptop').instance,body:{op,confirm:true,...base}});
    assert.equal(r.ok,false);
  }
  await assert.rejects(nodes.laptop.call({...target('cloud'),op:'catalog'}),denied);
});

test('all-workspace paging uses a single listing, ignores deleted workspaces and requires current membership',async()=>{
  const {hosts,nodes,grant,remove,target}=fixture();
  const request={...target('cloud'),op:'list',all:true,page:true};
  let lists=0;
  hosts.cloud.list=async args=>{
    assert.deepEqual(args,{});
    lists++;
    return Array.from({length:204},(_,i)=>({id:'s'+i,workspaceId:i===203?'missing':i%2?'allowed':'other',updatedAt:i}));
  };
  await assert.rejects(nodes.laptop.call(request),denied);
  assert.equal(lists,0);
  grant('cloud');
  const head=await nodes.laptop.call(request);
  assert.equal(head.items.length,200);
  assert.equal(head.items[0].id,'s202');
  assert.equal(lists,1);
  const tail=await nodes.laptop.call({...request,after:head.next});
  assert.deepEqual(tail.items.map(r=>r.id),['s2','s1','s0']);
  remove('cloud');
  await assert.rejects(nodes.laptop.call(request),denied);
  assert.equal(lists,2);
  assert.equal((await nodes.cloud.receive({from:'laptop',instance:target('laptop').instance,body:{op:'catalog',mutual:true}})).ok,false);
});

test('only a paired native peer can organize rows and replayed writes are deduplicated',async()=>{
 const {nodes,hosts,grant,target,remove}=fixture();
 const payload={op:'organize',...target('cloud'),...base,action:'archive',sessionId:'one',requestId:randomUUID(),stopActivity:true};
 grant('cloud');
 await assert.rejects(nodes.laptop.call(payload),denied);
 let n=0;
 hosts.laptop.organize=async args=>{assert.equal(args.stopActivity,undefined);n++;return {ok:true}};
 const local={...payload,...target('laptop')};
 await nodes.laptop.call(local);await nodes.laptop.call(local);assert.equal(n,1);
 await assert.rejects(nodes.laptop.call({...local,action:'delete'}),{code:'INVALID'});
 await assert.rejects(nodes.laptop.call({...local,action:'rename',title:' '}),{code:'INVALID'});
 remove('cloud');
 await assert.rejects(nodes.laptop.call(payload),denied);
});

test('guarded archive binds the preview timestamp to the native request and its replay receipt',async()=>{
  const peer={id:'dest',instance:'d',mutual:true,native:true};
  const source={id:'source',instance:'s',mutual:true,native:true};
  const writes=[];
  const host={available:()=>true,workspaces:async()=>[{id:'allowed'}],
    organize:async args=>{writes.push(args);return {ok:true}}};
  const server=createSessionAccess({service:{sessionPeers:()=>({self:peer.id,instance:peer.instance,peers:[source]})},host:()=>host});
  const client=createSessionAccess({service:{
    sessionPeers:()=>({self:source.id,instance:source.instance,peers:[peer]}),
    requestSession:async({body})=>server.receive({from:source.id,instance:source.instance,body}),
  },host:()=>host});
  const cmd={op:'organize',action:'archiveIfIdle',target:peer.id,instance:peer.instance,...base,
    sessionId:'one',requestId:randomUUID(),expectedUpdatedAt:123};
  for (const expectedUpdatedAt of [undefined,null,0,-1,0.5,'123',Number.MAX_SAFE_INTEGER+1])
    await assert.rejects(client.call({...cmd,expectedUpdatedAt}),{code:'INVALID'});
  assert.deepEqual(await client.call(cmd),{ok:true});
  await client.call(cmd);
  assert.equal(writes.length,1);
  assert.equal(writes[0].action,'archiveIfIdle');
  assert.equal(writes[0].expectedUpdatedAt,123);
  await assert.rejects(client.call({...cmd,expectedUpdatedAt:124}),{code:'REQUEST_CONFLICT'});
  source.native=false;
  await assert.rejects(client.call({...cmd,requestId:randomUUID()}),denied);
  assert.equal(writes.length,1);
});

test('archive reminder metadata is read fresh from the owner and restricted to device and catalog replies',async()=>{
  const peer={id:'source',instance:'s',mutual:true,native:true};
  const service={
    sessionPeers:()=>({self:'dest',instance:'d',peers:[peer]}),
    peers:()=>({self:'dest',peers:[{id:'dest'},peer]}),
  };
  let pulse;
  const host={available:()=>true,workspaces:async()=>[],list:async()=>[]};
  const api=createSessionAccess({service,host:()=>host,archivePulse:()=>pulse});
  const remote=body=>api.receive({from:peer.id,instance:peer.instance,body});
  assert.equal(Object.hasOwn(await api.call({op:'devices'}),'idlePulse'),false);
  pulse={idlePulse:{at:123,months:1}};
  assert.deepEqual((await api.call({op:'devices'})).idlePulse,pulse.idlePulse);
  assert.deepEqual((await remote({op:'catalog',idlePulse:{at:1,months:6}})).value.idlePulse,pulse.idlePulse);
  assert.deepEqual((await remote({op:'list',all:true,page:true})).value,{items:[],next:null});
  peer.mutual=false;
  assert.deepEqual(await remote({op:'catalog'}),{ok:false,code:'DENIED'});
});

test('owner settings work offline, ignore unpaired releases and require explicit confirmation for install',async()=>{
  const calls=[];
  let live;
  const access=createSessionAccess({service:{sessionPeers:()=>live},updater:{settings:async(...a)=>{calls.push(a);return {state:'manual'}}}});
  await access.call({op:'checkUpdate'});
  assert.deepEqual(calls[0][0],[]);
  live={self:'laptop',instance:'x',peers:[{id:'a',mutual:true,version:'1.0.0'},{id:'b',version:'3.0.0'}]};
  await access.call({op:'checkUpdate'});
  assert.deepEqual(calls[1][0],['1.0.0']);
  await assert.rejects(access.call({op:'installUpdate',expectedVersion:'1.0.0'}),denied);
  await assert.rejects(access.call({op:'installUpdate',confirm:true,target:'a',expectedVersion:'1.0.0'}),denied);
  assert.equal(calls.length,2);
  await access.call({op:'installUpdate',confirm:true,expectedVersion:'1.0.0'});
  assert.equal(calls[2][1],'1.0.0');
  const rejected=await access.receive({from:'a',instance:'remote',body:{op:'installUpdate',confirm:true,expectedVersion:'1.0.0'}});
  assert.equal(rejected.ok,false);
  assert.equal(calls.length,3);
});

test('notice responses expose only known states and remain compatible with receipt-only peers',async()=>{
  const peer={id:'a',instance:'remote',mutual:true,maintenance:true};
  const live={self:'laptop',instance:'x',peers:[peer]};
  let value;
  const service={sessionPeers:()=>live,async requestSession({body}){
    assert.deepEqual(body,{op:'updateNotice'});
    return {ok:true,value};
  }};
  const access=createSessionAccess({service});
  const notice={target:'a',instance:'remote',op:'updateNotice',version:'1.2.3',url:'not-forwarded'};
  for(const state of ['manual','pending','automatic','accepted','busy','current','restart-required',
                       'restarting','applied','failed','unconfigured','unsupported']){
    value={received:true,state,extra:'private'};
    assert.deepEqual(await access.call(notice),{received:true,state});
  }
  for(const state of [undefined,'unknown','private',{note:'private'}]){
    value={received:true,state,extra:'private'};
    assert.deepEqual(await access.call(notice),{received:true});
  }
  service.requestSession=async()=>{peer.mutual=false;return {ok:true,value:{received:true,state:'current'}}};
  await assert.rejects(access.call(notice),denied);
});

test('immediate notices require local confirmation and an exact, mutually paired target',async()=>{
  const peer={id:'b',instance:'remote',mutual:true,maintenance:true};
  const live={self:'a',instance:'x',peers:[peer]};
  const sent=[];
  const service={sessionPeers:()=>live,async requestSession({body}){
    sent.push(body);
    return {ok:true,value:{received:true,state:'pending'}};
  }};
  const access=createSessionAccess({service});
  const request={op:'updateNow',target:'b',instance:'remote'};
  await assert.rejects(access.call(request),denied);
  await assert.rejects(access.call({...request,confirm:1}),denied);
  peer.mutual=false;
  await assert.rejects(access.call({...request,confirm:true}),denied);
  peer.mutual=true;
  assert.deepEqual(await access.call({...request,confirm:true}),{received:true,state:'pending'});
  assert.deepEqual(sent,[{op:'updateNow'}]);
});

test('file installs do not advertise a different device package as available',async()=>{
  const service={sessionPeers:()=>({self:'a',instance:'local',peers:[{id:'b',mutual:true,version:'0.9.4'}]})};
  const currentVersion='0.8.0-rc.18';
  const updater={settings:async()=>({currentVersion,state:'manual',source:'file',
    latestVersion:'0.9.4',latestFrom:'peer',peerCount:1})};
  const access=createSessionAccess({service,updater});
  assert.deepEqual(await access.call({op:'checkUpdate'}),{currentVersion,state:'manual',source:'file'});
});
