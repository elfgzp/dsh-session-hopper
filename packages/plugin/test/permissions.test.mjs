import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createSessionAccess} from '../src/session-access.mjs';
import {createUpdateRunner} from '../src/update-runner.mjs';
import {createPreferences} from '../src/permissions.mjs';
function setup(t) {
 const dir=mkdtempSync(join(tmpdir(),'relay-perms-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'rules.json');
 const peer={id:'viewer',instance:'v1',registration:'b'.repeat(32),maintenance:true,mutual:true,version:'1.0.0'};
 const roster={self:'home',instance:'h1',registration:'a'.repeat(32),peers:[peer]};
 const host={available:()=>true,workspaces:async()=>[{id:'w',name:'Private name'},{id:'else'}]};
 const service={sessionPeers:()=>roster,peers:()=>({peers:[{id:'viewer'}]})};
 let updates=0;
 const open=()=>createSessionAccess({service,host:()=>host,preferences:createPreferences(file,()=> 'https://relay.invalid'),updater:{run:async()=>{updates++;return {state:'applied'}}}});
 const receive=(app,op,extra={})=>app.receive({from:'viewer',instance:peer.instance,body:{op,...extra}});
 const owner=(app,op,extra={})=>app.call({op,target:'viewer',instance:peer.instance,...extra});
 return {file,open,owner,receive,roster,peer,updates:()=>updates};
}
test('only a fixed update signal is accepted, approval on the target is the default',async t=>{
 const {open,owner,updates,receive}=setup(t);const a=open();
 assert.equal((await receive(a,'updateNotice',{version:'external'})).ok,false);
 assert.equal((await receive(a,'updateNotice')).ok,true);
 const inbox=await a.call({op:'inbox'});
 assert.equal(inbox.auto,false);
 assert.equal(updates(),0);
 await owner(a,'acceptUpdate',{noticeId:inbox.items[0].id,confirm:true});
 assert.equal(updates(),1);
 await assert.rejects(owner(a,'acceptUpdate',{noticeId:inbox.items[0].id,confirm:true}));
 assert.equal(updates(),1);
});
test('automatic requires local consent and only accepts admitted peers',async t=>{
 const {file,open,owner,receive,peer,updates}=setup(t);
 const a=open();
 await a.call({op:'autoUpdate',enabled:true,confirm:true});
 const b=open();
 assert.equal((await b.call({op:'inbox'})).auto,true);
 peer.mutual=false;
 assert.equal((await receive(b,'updateNotice')).ok,false);
 await b.tick();
 assert.equal(updates(),0);
 peer.mutual=true;
 await receive(b,'updateNotice');
 await b.tick();
 assert.equal(updates(),1);
 peer.registration='9'.repeat(32);peer.instance='changed';peer.mutual=false;
 await receive(b,'updateNotice');
 await b.tick();
 assert.equal(updates(),1);
 assert.equal(statSync(file).mode&0o777,0o600);
 assert.doesNotMatch(readFileSync(file,'utf8'),/Private name|viewer/);
});
test('accepted busy updates run once on the next idle tick',async t=>{
 const {file,peer,roster,owner,receive}=setup(t);
 let tries=0;
 const app=createSessionAccess({service:{sessionPeers:()=>roster},host:()=>null,
   preferences:createPreferences(file,()=> 'https://relay.invalid'),updater:{run:async()=>({state:++tries===1?'busy':'applied'})}});
 await receive(app,'updateNotice');
 const {id}= (await app.call({op:'inbox'})).items[0];
 await owner(app,'acceptUpdate',{noticeId:id,confirm:true});
 assert.equal((await app.call({op:'inbox'})).items[0].accepted,true);
 await app.tick();await app.tick();
 assert.equal(tries,2);
 assert.deepEqual((await app.call({op:'inbox'})).result,{state:'applied',from:peer.id});
});

test('admission replaces the permission RPC, including on reconnect',async t=>{
 const {open,owner,receive,peer,roster}=setup(t);
 let app=open();
 for(const op of ['grant','forget','accessRequest','revoke']){
   await assert.rejects(owner(app,op,{confirm:true,workspaceId:'w',remember:true}));
   assert.equal((await receive(app,op)).ok,false);
 }
 assert.equal((await receive(app,'catalog')).value.all,true);
 app.clear();peer.instance='v2';roster.instance='h2';app=open();
 assert.equal((await receive(app,'catalog')).value.workspaces.length,2);
 peer.mutual=false;
 assert.equal((await receive(app,'catalog')).code,'DENIED');
});
test('the local exception survives reboots, blocks only inbound traffic and remains reversible', async t=>{
 const {open,receive,peer,roster}=setup(t);
 let a=open();
 const change=enabled=>a.call({op:'control',target:peer.id,registration:peer.registration,enabled,confirm:true});
 assert.equal((await receive(a,'catalog')).ok,true);
 await change(false);
 assert.equal((await receive(a,'catalog')).code,'DENIED');
 assert.equal((await receive(a,'updateNotice')).code,'DENIED');
 a.clear();peer.instance='after';roster.instance='new';a=open();
 assert.equal((await receive(a,'catalog')).code,'DENIED');
 const d=(await a.call({op:'devices'})).peers.find(p=>p.id===peer.id);
 assert.equal(d.mutual,true);
 assert.equal(d.allowControl,false);
 await change(true);
 assert.equal((await receive(a,'catalog')).ok,true);
});

function updateTarget(t,restart) {
  const f=setup(t),calls=[];
  const name='dsh-session-hopper',currentVersion='0.8.0',version='0.9.0';
  const bundle={name,installed:true,enabled:true,availability:'profile',version:currentVersion,
    source:name+'@'+currentVersion,update:'registry'};
  const candidate={version,bundle:true,tags:['latest'],prerelease:false};
  const manager={
    listBundles:async()=>[bundle],
    listVersions:async()=>({status:'listed',installed:currentVersion,versions:[candidate],registry:'local'}),
    async updateBundle(pkg,to,options){
      calls.push({pkg,to,options});
      return {from:currentVersion,to,step:'install',result:{changed:true,stage:'install',application:'restart-required'}};
    }
  };
  const agent={id:'agent',status:'idle',inbox:{nextTurn:[],nextStep:[]}};
  const ctx={pluginManager:manager,agents:{list:()=>[agent]},jobs:{list:()=>[]},waterfall:async()=>[]};
  const open=()=>createSessionAccess({service:{sessionPeers:()=>f.roster},preferences:createPreferences(f.file,()=> 'https://relay.invalid'),
    updater:createUpdateRunner(ctx,{name,currentVersion,restart})});
  const app=open();
  const send=()=>f.receive(app,'updateNotice').then(reply=>reply.value);
  const now=()=>f.receive(app,'updateNow').then(reply=>reply.value);
  const inbox=()=>app.call({op:'inbox'});
  const approve=async()=>f.owner(app,'acceptUpdate',{noticeId:(await inbox()).items[0].id,confirm:true});
  return {...f,app,open,manager,bundle,candidate,agent,calls,send,inbox,approve,now};
}

test('immediate and idle requests keep separate approvals and local policy across restarts',async t=>{
  let restarts=0;
  const f=updateTarget(t,async()=>{restarts++;return true});
  f.agent.status='running';
  await f.app.call({op:'autoUpdate',confirm:true,enabled:true});
  assert.equal((await f.inbox()).immediate,false);
  assert.equal((await f.receive(f.app,'updateNow',{confirm:true})).code,'DENIED');
  assert.deepEqual(await f.send(),{received:true,state:'busy'});
  assert.deepEqual(await f.now(),{received:true,state:'pending'});
  assert.deepEqual(await f.now(),{received:true,state:'pending'});
  const [now,idle]=(await f.inbox()).items;
  assert.equal(idle.op,'updateNotice');
  assert.equal(now.op,'updateNow');
  await f.app.tick();
  assert.equal(f.calls.length,0);
  await f.owner(f.app,'acceptUpdate',{noticeId:now.id,confirm:true});
  assert.equal(f.calls.length,1);
  assert.equal(restarts,1);
  assert.equal((await f.inbox()).result.state,'restarting');
  await f.app.call({op:'autoUpdate',confirm:true,enabled:true,immediate:true});
  const next=f.open();
  assert.equal((await next.call({op:'inbox'})).immediate,true);
  assert.equal((await f.receive(next,'updateNow')).value.state,'automatic');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(restarts,2);
  await next.call({op:'autoUpdate',confirm:true,enabled:true});
  assert.equal((await f.open().call({op:'inbox'})).immediate,false);
});

test('a permission change cannot silently convert an earlier request to automatic',async t=>{
  let restarts=0;
  const f=updateTarget(t,async()=>{restarts++;return true});
  assert.equal((await f.now()).state,'pending');
  await f.app.call({op:'autoUpdate',enabled:true,immediate:true,confirm:true});
  await f.app.tick();
  assert.equal((await f.now()).state,'pending');
  const {id}=(await f.inbox()).items[0];
  await f.owner(f.app,'decline',{noticeId:id});
  await assert.rejects(f.owner(f.app,'acceptUpdate',{noticeId:id,confirm:true}));
  assert.equal(restarts,0);
  assert.equal(f.calls.length,0);
  f.roster.registration='7'.repeat(32);
  assert.equal((await f.inbox()).immediate,false);
  assert.equal((await f.now()).state,'pending');
});

test('immediate requests never imply remote install rights or bypass a missing restart hook',async t=>{
  const f=updateTarget(t);
  assert.equal((await f.now()).state,'unsupported');
  f.bundle.source='file:archive.tgz';
  assert.equal((await f.now()).state,'manual');
  assert.equal((await f.inbox()).items.length,0);
  assert.equal(f.calls.length,0);
  f.peer.mutual=false;
  assert.equal((await f.receive(f.app,'updateNow')).code,'DENIED');
  const legacy=setup(t);
  const app=legacy.open();
  assert.equal((await legacy.receive(app,'updateNow')).value.state,'unsupported');
  assert.equal((await app.call({op:'inbox'})).items.length,0);
});

test('a restart request for a staged install never falls back to a new install',async t=>{
  let restarts=0;
  const f=updateTarget(t,async()=>{restarts++;return true});
  f.agent.status='running';
  f.bundle.version=f.candidate.version;
  assert.equal((await f.now()).state,'pending');
  assert.equal((await f.inbox()).items[0].restartOnly,true);
  f.bundle.version='0.8.0';
  await f.approve();
  assert.equal(f.calls.length,0);
  assert.equal(restarts,0);
  f.bundle.version=f.candidate.version;
  assert.equal((await f.now()).state,'pending');
  await f.approve();
  assert.equal(f.calls.length,0);
  assert.equal(restarts,1);
});

test('disconnect, loss of trust, removing immediate consent or stopping the plugin prevents restart',async t=>{
  for(const change of [
    f=>{f.roster.peers=[]}, f=>{f.roster.instance='after'}, f=>{f.peer.mutual=false},
    f=>f.app.clear(), f=>f.app.call({op:'autoUpdate',enabled:true,confirm:true}),
    f=>f.app.call({op:'control',target:f.peer.id,registration:f.peer.registration,enabled:false,confirm:true}),
  ]){
    let restarts=0;
    const f=updateTarget(t,async()=>{restarts++;return true});
    const original=f.manager.updateBundle;
    f.manager.updateBundle=async(...args)=>{
      const result=await original(...args);
      await change(f);
      return result;
    };
    await f.app.call({op:'autoUpdate',enabled:true,immediate:true,confirm:true});
    assert.equal((await f.now()).state,'automatic');
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(f.calls.length,1);
    assert.equal(restarts,0);
  }
});

test('notice reports file, missing source, current, pending restart and failures without queuing',async t=>{
  const f=updateTarget(t);
  for(const [change,state] of [
    [{source:'file:private.tgz',update:undefined},'manual'],
    [{source:'github:example/repo',update:'git'},'unconfigured'],
    [{version:'1.0.0'},'restart-required'],
    [{version:'0.8.0',source:'dsh-session-hopper@0.8.0',update:'registry'},'current'],
  ]){
    Object.assign(f.bundle,change);
    f.candidate.version='0.8.0';
    assert.deepEqual(await f.send(),{received:true,state});
    assert.deepEqual((await f.inbox()).result,{state,from:f.peer.id});
    assert.equal((await f.inbox()).items.length,0);
  }
  f.manager.listVersions=async()=>{throw Error('private')};
  assert.deepEqual(await f.send(),{received:true,state:'failed'});
  assert.equal((await f.inbox()).items.length,0);
  assert.equal(f.calls.length,0);
});

test('registry notice uses local latest after confirmation, waits for idle and never upgrades twice',async t=>{
  const f=updateTarget(t);
  const pending={received:true,state:'pending'};
  assert.deepEqual(await Promise.all([f.send(),f.send()]),[pending,pending]);
  assert.equal((await f.inbox()).items.length,1);
  assert.equal(f.calls.length,0);
  f.agent.status='running';
  await f.approve();
  assert.deepEqual(await f.send(),{received:true,state:'busy'});
  assert.equal(f.calls.length,0);
  f.agent.status='idle';
  await f.app.tick();await f.app.tick();
  assert.equal(f.calls.length,1);
  assert.equal(f.calls[0].pkg,'dsh-session-hopper');
  assert.equal(f.calls[0].to,'0.9.0');
  assert.equal(f.calls[0].options.registry,'local');
  assert.equal((await f.inbox()).result.state,'restart-required');
});

test('automatic notices require opt-in and never replace the selected release after inspection',async t=>{
  const auto=updateTarget(t);
  await auto.app.call({op:'autoUpdate',confirm:true,enabled:true});
  assert.deepEqual(await auto.send(),{received:true,state:'automatic'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(auto.calls.length,1);
  const f=updateTarget(t);
  await f.send();
  f.candidate.version='1.0.0';
  await f.approve();
  assert.equal(f.calls.length,0);
  assert.equal((await f.inbox()).result.state,'failed');
});

test('a peer removed during notice inspection or approval cannot queue or install',async t=>{
  for(const stage of ['inspection','approval']){
    const f=updateTarget(t);
    const original=f.manager.listVersions;
    if(stage==='approval')await f.send();
    f.manager.listVersions=async()=>{f.peer.mutual=false;return original()};
    if(stage==='approval')await f.approve();
    else assert.equal((await f.receive(f.app,'updateNotice')).ok,false);
    assert.equal((await f.inbox()).items.length,0);
    assert.equal(f.calls.length,0);
  }
});

test('approved requests report accepted during lookup and stop if registration changes',async t=>{
  const f=updateTarget(t);
  await f.send();
  const original=f.manager.listVersions;
  const wait=Promise.withResolvers();
  const started=Promise.withResolvers();
  f.manager.listVersions=async()=>{started.resolve();await wait.promise;return original()};
  const approval=f.approve();
  await started.promise;
  assert.deepEqual(await f.send(),{received:true,state:'accepted'});
  f.peer.registration='c'.repeat(32);
  wait.resolve();
  await approval;
  assert.equal(f.calls.length,0);
  assert.equal((await f.inbox()).items.length,0);
});

test('a target with no updater reports unsupported without an unfulfillable prompt',async t=>{
  const f=setup(t);
  const app=createSessionAccess({service:{sessionPeers:()=>f.roster},
    preferences:createPreferences(f.file,()=> 'https://relay.invalid')});
  assert.deepEqual((await f.receive(app,'updateNotice')).value,{received:true,state:'unsupported'});
  assert.equal((await app.call({op:'inbox'})).items.length,0);
});
