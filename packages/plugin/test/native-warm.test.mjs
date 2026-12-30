import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createNativeWarmup,createRetainedViews} from '../client/native-warm.js';

function fixture() {
  const origin='https://example.org', listeners=new Map(), timers=new Map();
  let requests=0;
  const elements=new Set();
  function element(){
    return {style:{},dataset:{},setAttribute(){},removeAttribute(){},contentWindow:{postMessage:()=>assert.fail('opened before click')},
      addEventListener(){},removeEventListener(){},
      append(el){elements.add(el);el.isConnected=true;requests++},
      moveBefore(el){assert.ok(el.isConnected);this.moved=el;},
      remove(){this.isConnected=false;elements.delete(this)}};
  }
  const win={location:{origin},document:{body:element(),createElement:element,baseURI:origin+'/',hidden:false},
    addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k),
    setTimeout(fn){timers.set(fn,fn);return fn},clearTimeout:id=>timers.delete(id)};
  const peer={id:'p',instance:'a'.repeat(32),mutual:true,online:true,native:true,capable:true};
  const devices={self:'s',instance:'b'.repeat(32),peers:[peer]};
  const pane={target:peer.id,instance:peer.instance};
  const dest=element(),pool=createNativeWarmup(win);
  const prepare=()=>pool.prepare(devices,peer);
  const emit=(frame,opts={})=>listeners.get('message')?.({source:frame.contentWindow,origin,data:{type:'relay-native-ready',...pane},...opts});
  return {peer,devices,pane,win,dest,pool,prepare,emit,elements,timers,listeners,requests:()=>requests};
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
test('a failed DOM move discards the spare so the pane can cold start',()=>{
  const f=fixture();f.prepare();
  f.dest.moveBefore=()=>{throw Error('Unsupported')};
  assert.equal(f.pool.take(f.devices,f.pane,f.dest),null);
  assert.equal(f.timers.size+f.listeners.size+f.elements.size,0);
});
test('no speculation on unsupported browsers, local or unavailable targets or metered networks',()=>{
  for(const change of [f=>f.win.document.body.moveBefore=null,f=>f.peer.local=true,f=>f.peer.native=false,
    f=>f.peer.mutual=false,f=>f.peer.instance='invalid',f=>f.win.document.hidden=true,f=>f.win.navigator={connection:{saveData:true}}]){
    const f=fixture();change(f);f.prepare();assert.equal(f.requests(),0);
  }
});
