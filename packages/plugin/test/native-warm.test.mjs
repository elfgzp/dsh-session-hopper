import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createNativeWarmup,createRetainedViews} from '../client/native-warm.js';

function fixture() {
  const origin='https://example.org', listeners=new Map(), timers=new Map();
  const delays=[];
  let requests=0;
  const elements=new Set();
  function element(){
    return {style:{},dataset:{},setAttribute(){},removeAttribute(){},contentWindow:{postMessage:()=>assert.fail('opened before click')},
      addEventListener(){},removeEventListener(){},
      append(el){elements.add(el);el.isConnected=true;el.parentElement=this;requests++},
      moveBefore(el){assert.ok(el.isConnected);this.moved=el;},
      remove(){this.isConnected=false;elements.delete(this)}};
  }
  const win={location:{origin},document:{body:element(),createElement:element,baseURI:origin+'/',hidden:false},
    addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k),
    setTimeout(fn,ms){delays.push(ms);timers.set(fn,fn);return fn},clearTimeout:id=>timers.delete(id)};
  const peer={id:'p',instance:'a'.repeat(32),mutual:true,online:true,native:true,capable:true};
  const devices={self:'s',instance:'b'.repeat(32),peers:[peer]};
  const pane={target:peer.id,instance:peer.instance};
  const dest=element(),pool=createNativeWarmup(win);
  const prepare=()=>pool.prepare(devices,peer);
  const emit=(frame,opts={})=>listeners.get('message')?.({source:frame.contentWindow,origin,data:{type:'relay-native-ready',...pane},...opts});
  return {peer,devices,pane,win,dest,pool,prepare,emit,elements,timers,listeners,delays,requests:()=>requests};
}

function returning() {
  const f=fixture();
  const pane={...f.pane,key:'1',workspaceId:'proj',sessionId:'first',native:true};
  const views=createRetainedViews(f.win);
  const frame=f.win.document.createElement('iframe');
  f.dest.append(frame);
  const card={getAttribute:()=>pane.sessionId};
  frame.contentDocument={documentElement:{inert:false},querySelector:()=>card};
  const park=()=>views.park(f.devices,pane,frame,{nonce:'abc',workspaceSwitch:true});
  const take=(p=pane)=>views.take(f.devices,p,f.dest);
  return {...f,views,pane,park,frame,take,card};
}
function priming({legacy=false,ready=true,startup=true}={}){
  const f=fixture(), sent=[];
  if(legacy){
    f.win.document.body.moveBefore=f.dest.moveBefore=undefined;
    f.win.ResizeObserver=f.win.MutationObserver=class {};
  }
  f.devices.nativeStandby=true;
  f.peer.resumeId='pair';
  const tab={...f.pane,key:'existing',savedTab:true,native:true,blocked:'HIDDEN',resumeId:'pair',workspaceId:'project',sessionId:'same'};
  const views=createRetainedViews(f.win);
  f.pool.prepare(f.devices,f.peer,2,startup);
  const [frame]=f.elements;
  frame.contentWindow[Symbol.for('dsh.hopper.standby')]=true;
  frame.contentWindow.postMessage=(request,origin)=>{assert.equal(origin,f.win.location.origin);sent.push(request)};
  frame.contentDocument={documentElement:{inert:false},querySelector:()=>({getAttribute:()=>tab.sessionId})};
  if(ready)f.emit(frame);
  const prime=()=>f.pool.prime(f.devices,tab,views);
  const opened=(patch={})=>f.emit(frame,{data:{...sent[0],type:'relay-native-opened',...patch}});
  return {...f,views,tab,frame,sent,prime,opened};
}
test('an exact restored session can be staged once while local, protected until authorized take',()=>{
  for(const legacy of [false,true]){
    const f=priming({legacy});
    assert.equal(f.prime(),true);
    assert.equal(f.prime(),false);
    assert.equal(f.sent.length,1);
    const [{nonce}]=f.sent;
    assert.ok(nonce);
    assert.deepEqual(f.sent[0],{type:'relay-native-open',nonce,...f.pane,workspaceId:'project',sessionId:'same'});
    assert.equal(f.views.has(f.tab),false);
    f.opened();
    assert.equal(f.pool.size(),0);
    assert.equal(f.views.has(f.tab),true);
    assert.equal(f.views.closedCount(),0);
    assert.equal(f.frame.inert,true);
    assert.equal(f.frame.dataset.nativeStandby,'1');
    const hit=f.views.take(f.devices,{...f.tab,blocked:null},f.dest);
    assert.equal(hit?.frame,f.frame);
    assert.equal(hit.nonce,nonce);
    assert.equal(hit.frame.dataset.nativeStandby,undefined);
    assert.equal(hit.frame.dataset.nativePreload,undefined);
    assert.equal(f.requests(),1);
    assert.equal(f.timers.size+f.listeners.size,0);
  }
});
test('a speculative open requires a protected startup page and a named, paired, parked session',()=>{
  for(const change of [
    f=>f.tab.sessionId='',f=>f.tab.workspaceId=undefined,f=>f.tab.key='',f=>f.tab.blocked='DENIED',
    f=>f.tab.savedTab=false,f=>f.tab.blocked=null,f=>f.tab.deviceSettings=true,f=>f.tab.retired=true,f=>f.tab.local=true,
    f=>f.tab.pending=true,f=>f.tab.draft='pending',f=>f.tab.resumeId='changed',f=>f.tab.target='other',
    f=>f.devices.instance='c'.repeat(32),f=>f.peer.mutual=false,f=>f.devices.nativeStandby=false,
    f=>f.win.document.hidden=true,f=>delete f.frame.contentWindow[Symbol.for('dsh.hopper.standby')],
    f=>delete f.frame.dataset.nativeStandby
  ]){
    const f=priming();change(f);
    assert.equal(f.prime(),false);assert.equal(f.sent.length,0);
    f.pool.clear();
  }
  for(const opts of [{ready:false},{startup:false}]){
    const f=priming(opts);
    assert.equal(f.prime(),false);assert.equal(f.sent.length,0);
    f.pool.clear();
  }
});
test('an authorized click takes over an identical pending open without another navigation',()=>{
  for(const legacy of [false,true]){
    const f=priming({legacy});
    assert.equal(f.pool.hasSlot(f.tab.target),true);
    assert.ok(f.prime());
    const hit=f.pool.take(f.devices,{...f.tab,blocked:null},f.dest);
    assert.equal(hit?.frame,f.frame);
    assert.equal(hit.pendingNonce,f.sent[0].nonce);
    assert.equal(hit.frame.dataset.nativeStandby,'1');
    assert.equal(f.pool.hasSlot(f.tab.target),false);
    f.opened();
    assert.equal(f.views.has(f.tab),false);
    assert.equal(f.sent.length,1);
    assert.equal(f.requests(),1);
    assert.equal(f.timers.size+f.listeners.size,0);
  }
});
test('an in-flight take rejects a blocked, stale or different tab and an unprotected document',()=>{
  for(const change of [
    (f,p)=>p.key='other',(f,p)=>p.workspaceId='different',(f,p)=>p.sessionId='another',
    (f,p)=>p.instance='d'.repeat(32),(f,p)=>p.resumeId='other',(f,p)=>p.blocked='DENIED',
    (f,p)=>p.retired=true,(f,p)=>p.local=true,f=>f.devices.self='changed',
    f=>f.devices.instance='e'.repeat(32),f=>f.peer.mutual=false,
    f=>delete f.frame.contentWindow[Symbol.for('dsh.hopper.standby')],
    f=>f.frame.contentDocument={...f.frame.contentDocument}
  ]){
    const f=priming();assert.ok(f.prime());
    const pane={...f.tab,blocked:null};
    change(f,pane);
    assert.equal(f.pool.take(f.devices,pane,f.dest),null);
    f.opened();
    assert.equal(f.pool.size()+f.elements.size+f.timers.size+f.listeners.size,0);
  }
});
test('unrelated clicks, closure, timeout and route changes discard unfinished primes including late receipts',()=>{
  for(const change of [
    f=>assert.equal(f.pool.take(f.devices,{...f.tab,sessionId:'another'},f.dest),null),
    f=>f.pool.cancelPrime(f.tab.key),f=>f.pool.clear(),f=>[...f.timers.values()].forEach(fn=>fn()),
    f=>f.pool.check(f.devices,[{peer:f.peer,workspaces:[{id:'another'}]}]),
    f=>f.peer.resumeId='replacement',f=>f.win.document.hidden=true,f=>f.frame.contentDocument={...f.frame.contentDocument},
    ...[{type:'relay-native-error'},{sessionId:'another'},{nonce:'other'},{workspaceId:'other'},
      {target:'other'},{instance:'c'.repeat(32)}].map(patch=>f=>f.opened(patch))
  ]){
    const f=priming();assert.ok(f.prime());
    change(f);f.opened();
    assert.equal(f.views.has(f.tab),false);
    assert.equal(f.pool.size()+f.elements.size+f.timers.size+f.listeners.size,0);
  }
});
test('returning to an authorized tab keeps its actual runtime and nonce, without replaying open',()=>{
  const f=returning();
  assert.ok(f.park());
  assert.equal(f.frame.inert,true);
  assert.ok(f.views.has(f.pane));
  assert.equal(f.take({...f.pane,key:'second'}),null);
  const result=f.take();
  assert.equal(result.frame,f.frame);
  assert.equal(result.nonce,'abc');
  assert.equal(result.workspaceSwitch,true);
  assert.equal(f.frame.inert,false);
  assert.equal(f.requests(),1);
  assert.equal(f.take(),null);
  assert.equal(f.timers.size+f.listeners.size,0);
});
test('a retained native frame fails closed across navigation, expiry, rebind, logout or revocation',()=>{
  for(const change of [
    f=>f.devices.instance='e'.repeat(32),f=>f.peer.instance='f'.repeat(32),
    f=>f.devices.self='elsewhere',f=>f.peer.native=false,f=>f.peer.online=false,f=>f.peer.mutual=false,
    f=>f.card.getAttribute=()=>'changed',f=>f.frame.contentDocument.documentElement.inert=true,
    f=>f.views.check(f.devices,[{peer:f.peer,workspaces:[{id:'different'}]}]),
    f=>f.emit(f.frame,{data:{type:'relay-native-error',nonce:'abc'}}),
    f=>f.emit(f.frame,{data:{type:'relay-native-navigated',nonce:'abc'}}),
    f=>[...f.timers.values()].forEach(fn=>fn()),f=>f.views.drop(f.pane.key),f=>f.views.clear(),
    f=>f.dest.moveBefore=()=>{throw Error('no longer connected')}
  ]){
    const f=returning();
    assert.ok(f.park());change(f);
    assert.equal(f.take(),null);
    assert.equal(f.timers.size+f.listeners.size+f.elements.size,0);
  }
});
test('only a clean native hero can be reused as a new chat',()=>{
  for(const reason of ['clean','text','claim','overlay','stale']){
    const f=returning();
    const hero={getAttribute:()=>reason==='stale'?'other':f.pane.sessionId,
      querySelector:q=>q.includes('input')?{textContent:reason==='text'?'draft':''}:reason!=='claim'};
    f.frame.contentDocument.querySelector=q=>q.includes('card')?f.card:q.includes('hero')?hero:reason==='overlay';
    assert.ok(f.views.park(f.devices,{...f.pane,workspaceChoices:[]},f.frame,{nonce:'one',closed:true}));
    assert.equal(!!f.take({...f.pane,key:'new',sessionId:undefined}),reason==='clean');
  }
});
test('recently closed history reopens only the same workspace and exact session',()=>{
  const f=returning();
  assert.ok(f.views.park(f.devices,f.pane,f.frame,{nonce:'one',closed:true}));
  const next={...f.pane,key:'2'};
  assert.equal(f.take({...next,workspaceId:'another'}),null);
  assert.equal(f.take({...next,sessionId:undefined}),null);
  assert.equal(f.take({...next,sessionId:'different'}),null);
  assert.equal(f.take(next).frame,f.frame);
  assert.equal(f.requests(),1);
});
test('legacy fixed pages survive a local detour or single close without moving the iframe',()=>{
  for(const closed of [false,true]){
    const f=returning();
    const {body}=f.win.document;
    body.moveBefore=f.dest.moveBefore=undefined;
    f.win.ResizeObserver=f.win.MutationObserver=class {};
    f.frame.parentElement=body;
    f.peer.resumeId=f.pane.resumeId='paired';
    assert.ok(f.views.park(f.devices,f.pane,f.frame,{nonce:'one',closed}));
    assert.equal(f.frame.inert,true);
    const tab=closed ? {...f.pane,key:'new'} : f.pane;
    const hit=f.take(tab);
    assert.equal(hit?.fixed,true);
    assert.equal(hit.frame,f.frame);
    assert.equal(hit.frame.parentElement,body);
    assert.equal(f.requests(),1);
    assert.equal(f.timers.size+f.listeners.size,0);
  }
});
test('fixed pages never resume after an unauthorized move, revocation, expiry or composer change',()=>{
  for(const change of [
    f=>f.frame.parentElement=f.dest, f=>f.peer.resumeId='new', f=>f.devices.instance='f'.repeat(32),
    f=>f.peer.mutual=false, f=>f.card.getAttribute=()=>'other', f=>f.win.document.hidden=true,
    f=>f.views.check(f.devices,[{peer:f.peer,workspaces:[{id:'other'}]}]),
    f=>[...f.timers.values()].forEach(fn=>fn())
  ]){
    const f=returning();
    f.win.document.body.moveBefore=f.dest.moveBefore=undefined;
    f.win.ResizeObserver=f.win.MutationObserver=class {};
    f.frame.parentElement=f.win.document.body;
    f.peer.resumeId=f.pane.resumeId='paired';
    assert.ok(f.park());
    change(f);
    assert.equal(f.take(),null);
    assert.equal(f.timers.size+f.listeners.size+f.elements.size,0);
  }
});
test('touch intent can warm a fixed frame before the desk even mounts',()=>{
  const f=fixture();
  f.win.document.body.moveBefore=null;
  f.win.ResizeObserver=f.win.MutationObserver=class {};
  f.win.matchMedia=()=>({matches:true});
  f.prepare();
  assert.equal(f.requests(),1);
  const [frame]=f.elements;
  f.emit(frame);
  assert.equal(f.pool.inPlace(f.pane),false);
  assert.equal(f.pool.take(f.devices,f.pane,f.dest)?.fixed,true);
  assert.equal(f.requests(),1);
});
test('never hold unapproved, local, mismatched, closed, incomplete or hidden-page frames',()=>{
  for(const change of [f=>f.pane.local=true,f=>f.pane.retired=true,f=>f.pane.blocked='DENIED',
      f=>f.pane.sessionId=null,f=>f.win.document.hidden=true,f=>f.frame.contentDocument=null,
      f=>f.peer.mutual=false,f=>f.win.document.body.moveBefore=null]){
    const f=returning();change(f);
    assert.equal(f.park(),false);
    assert.equal(f.timers.size+f.listeners.size,0);
  }
});
test('only a previously unused ready frame for the same source and destination can move once',()=>{
  const f=fixture();
  f.prepare();f.prepare();
  assert.equal(f.requests(),1);
  const [frame]=f.elements;
  f.emit(frame);
  const loaded=f.pool.take(f.devices,f.pane,f.dest);
  assert.equal(loaded.frame,frame);assert.equal(loaded.ready,true);
  assert.equal(f.dest.moved,frame);
  assert.equal(f.pool.take(f.devices,f.pane,f.dest),null);
  assert.equal(f.timers.size+f.listeners.size,0);
});
test('unrelated messages never count as readiness and a loading frame is adoptable',()=>{
  const f=fixture();f.prepare();const [frame]=f.elements;
  f.emit(frame,{origin:'https://other.invalid'});
  f.emit(frame,{source:{}});
  assert.equal(f.pool.take(f.devices,f.pane,f.dest).ready,false);
});
test('access, source, generation, readiness error and timeout invalidate the spare',()=>{
  for (const change of [
    f=>f.devices.instance='c'.repeat(32),f=>f.peer.instance='c'.repeat(32),
    f=>f.peer.mutual=false,f=>f.peer.native=false,f=>f.peer.online=false,
    f=>f.emit([...f.elements][0],{data:{type:'relay-native-error'}}),
    f=>f.emit([...f.elements][0],{data:{type:'relay-native-ready',...f.pane,target:'wrong'}}),
    f=>[...f.timers.values()].forEach(fn=>fn()),
    f=>f.pool.clear()
  ]){
    const f=fixture();f.prepare();change(f);f.pool.check(f.devices);
    assert.equal(f.pool.take(f.devices,f.pane,f.dest),null);
    assert.equal(f.timers.size+f.listeners.size+f.elements.size,0);
  }
});
test('a revoked catalog clears the idle target even before the roster changes',()=>{
  const f=fixture();f.prepare();
  f.pool.check(f.devices,[{peer:f.peer,workspaces:[{id:'work'}]}]);
  assert.equal(f.elements.size,1);
  f.pool.check(f.devices,[{peer:f.peer,error:'DENIED',workspaces:[]}]);
  assert.equal(f.timers.size+f.listeners.size+f.elements.size,0);
});

test('a rebuilding mobile list is not a revocation, but an empty completed catalog is',()=>{
  for(const revoke of [false,true]){
    const f=returning();
    f.prepare();
    assert.ok(f.park());
    for(const store of [f.pool,f.views]){
      store.check(f.devices,[{peer:f.peer,loading:true,workspaces:[]}]);
      store.check(f.devices,[{peer:f.peer,workspaces:revoke?[]:[{id:f.pane.workspaceId}]}]);
    }
    assert.equal(!!f.take(),!revoke);
    assert.equal(!!f.pool.take(f.devices,f.pane,f.dest),!revoke);
  }
});

test('touch devices budget one spare and honor a longer child idle lease only when offered',()=>{
  const f=fixture();
  f.win.matchMedia=()=>({matches:true});
  const other={...f.peer,id:'q',instance:'c'.repeat(32)};
  f.devices.peers.push(other);
  f.prepare();
  f.pool.prepare(f.devices,other);
  assert.equal(f.elements.size,1);
  const [frame]=f.elements;
  f.emit(frame,{data:{type:'relay-native-ready',target:other.id,instance:other.instance,idleMs:90000}});
  assert.equal(f.delays.at(-1),60000);
  assert.ok(f.pool.take(f.devices,{target:'q',instance:other.instance},f.dest)?.ready);
});
test('a new child can hold a blank page for five minutes, but cannot choose an arbitrary timeout',()=>{
  for(const [standbyMs,expected] of [[330000,300000],[Infinity,60000],[undefined,60000]]){
    const f=fixture();f.prepare();
    f.emit([...f.elements][0],{data:{type:'relay-native-ready',...f.pane,idleMs:90000,standbyMs}});
    assert.equal(f.delays.at(-1),expected);
    f.pool.check({...f.devices,peers:[]});
    assert.equal(f.timers.size+f.elements.size,0);
  }
});
test('a failed DOM move discards the spare so the pane can cold start',()=>{
  const f=fixture();f.prepare();
  f.dest.moveBefore=()=>{throw Error('Unsupported')};
  assert.equal(f.pool.take(f.devices,f.pane,f.dest),null);
  assert.equal(f.timers.size+f.listeners.size+f.elements.size,0);
});
test('two devices may prepare independently, consume once, and never open a session by speculation',()=>{
  const f=fixture();
  const other={...f.peer,id:'q',instance:'c'.repeat(32)};
  f.devices.peers.push(other);
  f.prepare();
  const [a]=f.elements;
  f.emit(a);
  f.pool.prepare(f.devices,other);
  assert.equal(f.elements.size,2);
  f.prepare();
  assert.equal(f.requests(),2);
  const result=f.pool.take(f.devices,f.pane,f.dest);
  assert.equal(result.frame,a);
  assert.ok(result.ready);
  assert.equal(f.pool.take(f.devices,{target:'q',instance:other.instance},f.dest).ready,false);
  assert.equal(f.timers.size,0);
});

test('slow startup is not evicted at 8s, readiness starts a separate bounded idle timer',()=>{
  const f=fixture();
  f.prepare();
  assert.deepEqual(f.delays,[45000]);
  const [a]=f.elements;
  f.emit(a);
  assert.deepEqual(f.delays,[45000,15000]);
  f.emit(a);
  assert.equal(f.delays.length,2);
  assert.equal(f.timers.size,1);
  for(const expire of f.timers.values())expire();
  assert.equal(f.elements.size,0);
});

test('taking a stalled spare does not start a second 45 second boot budget',()=>{
  for(const [age,remaining] of [[0,45000],[5000,13000],[30000,8000]]){
    const f=fixture();
    let clock=20;
    f.win.performance={now:()=>clock};
    f.prepare();
    clock+=age;
    const spare=f.pool.take(f.devices,f.pane,f.dest);
    assert.equal(spare.bootMs,remaining);
    assert.equal(f.timers.size,0);
  }
});

test('the warm pool is LRU bounded and drops stale device identities independently',()=>{
  const f=fixture();
  const q={...f.peer,id:'q',instance:'c'.repeat(32)}, r={...q,id:'r',instance:'d'.repeat(32)};
  f.devices.peers.push(q,r);
  f.prepare();f.pool.prepare(f.devices,q);f.prepare();f.pool.prepare(f.devices,r);
  assert.equal(f.elements.size,2);
  assert.equal(f.pool.take(f.devices,{target:'q',instance:q.instance},f.dest),null);
  f.peer.mutual=false;
  f.pool.check(f.devices);
  assert.equal(f.elements.size,1);
  assert.ok(f.pool.take(f.devices,{target:'r',instance:r.instance},f.dest));
});

test('sequential single closes on two machines preserve both exact runtimes, not a third',()=>{
  const f=returning(),tabs=[];
  for(let i=0;i<3;i++){
    const target='peer'+i,instance=String(i).repeat(32);
    f.devices.peers.push({...f.peer,id:target,instance});
    const tab={...f.pane,key:String(i),target,instance};
    const frame=f.win.document.createElement('iframe');
    f.dest.append(frame);frame.contentDocument=f.frame.contentDocument;
    assert.ok(f.views.park(f.devices,tab,frame,{nonce:'n'+i,closed:true}));
    tabs.push({...tab,key:'reopen'+i});
  }
  assert.equal(f.take(tabs[0]),null);
  assert.equal(f.take(tabs[1]).nonce,'n1');
  assert.equal(f.take(tabs[2]).nonce,'n2');
  assert.equal(f.timers.size,0);
});

test('zero budget drops preloads and closed pages, never an open parked tab',()=>{
  const f=returning();
  f.prepare();f.pool.prepare(f.devices,f.peer,0);
  assert.equal(f.requests(),2);
  assert.equal(f.elements.size,1);
  assert.ok(f.park());
  f.views.trimClosed(0);
  assert.equal(f.take().frame,f.frame);
  assert.ok(f.views.park(f.devices,f.pane,f.frame,{nonce:'closed',closed:true}));
  f.views.trimClosed(0);
  assert.equal(f.elements.size,0);
});

test('a reused tab key cannot bypass device, workspace or session matching',()=>{
  for(const diff of [{target:'other'},{workspaceId:'other'},{sessionId:'other'}]){
    const f=returning();
    assert.ok(f.views.park(f.devices,f.pane,f.frame,{nonce:'n',closed:true}));
    assert.equal(f.take({...f.pane,...diff}),null);
    f.views.dropTarget(f.pane.target);
    assert.equal(f.elements.size,0);
  }
});

test('identity rotation invalidates both an idle page and a recently closed one',()=>{
  const f=returning();
  f.peer.resumeId=f.pane.resumeId='old';
  f.prepare();assert.ok(f.views.park(f.devices,f.pane,f.frame,{nonce:'n',closed:true}));
  f.peer.resumeId='next';
  f.pool.check(f.devices);f.views.check(f.devices);
  assert.equal(f.elements.size+f.timers.size+f.listeners.size,0);
});

test('no speculation on unsupported browsers, local or unavailable targets or metered networks',()=>{
  for(const change of [f=>f.win.document.body.moveBefore=null,f=>f.peer.local=true,f=>f.peer.native=false,
    f=>f.peer.mutual=false,f=>f.peer.instance='invalid',f=>f.win.document.hidden=true,f=>f.win.navigator={connection:{saveData:true}}]){
    const f=fixture();change(f);f.prepare();assert.equal(f.requests(),0);
  }
});

test('a touch browser without moveBefore can consume a spare only in its original mount',()=>{
  for(const same of [true,false]){
    const f=fixture();
    f.win.matchMedia=()=>({matches:true});
    f.win.document.body.moveBefore=null;
    const mount={isConnected:true,append(frame){
      f.dest.append(frame);
      frame.parentElement=this;
    }};
    const cleanup=f.pool.reserve(mount);
    f.prepare();
    const [frame]=f.elements;
    assert.equal(frame.parentElement,mount);
    f.emit(frame);
    assert.ok(f.pool.inPlace(f.pane));
    cleanup();
    assert.equal(!!f.pool.take(f.devices,f.pane,same?mount:f.dest)?.ready,same);
    assert.equal(f.requests(),1);
    assert.equal(f.elements.size,same?1:0);
    assert.equal(f.timers.size,0);
  }
});
