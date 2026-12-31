import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNativeWarmup} from '../client/native-warm.js';
import {startPreload} from '../client/startup-preload.js';

const id=n=>String(n).repeat(32);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({drawer=true,legacy=false,save=false,hidden=false,memory=8,native=false,firstDrop=false}={}){
  let timer=0,at=0,onIndex,snap={},panes=[];
  const tasks=new Map(),frames=new Set(),listeners={},calls=[];
  const origin='https://test.invalid';
  const body={append(f){frames.add(f);f.isConnected=true},moveBefore:legacy?undefined:()=>{}};
  const win={
    location:{origin},navigator:{deviceMemory:memory,connection:{saveData:save}},ResizeObserver:class {},
    matchMedia:()=>({matches:true}),
    document:{body,baseURI:origin+'/',hidden,
      createElement(){return {style:{},dataset:{},contentWindow:{postMessage(){assert.fail('early open')}},
        setAttribute(){},removeAttribute(){},remove(){frames.delete(this);this.isConnected=false}}}},
    setTimeout(fn,ms){tasks.set(++timer,{fn,at:at+ms});return timer},
    clearTimeout(n){tasks.delete(n)},addEventListener(k,fn){listeners[k]=fn},removeEventListener(k){delete listeners[k]},
  };
  const advance=async ms=>{
    const end=at+ms;
    for(;;){
      const next=[...tasks].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];
      if(!next)break;
      tasks.delete(next[0]);at=next[1].at;next[1].fn();await tick();
    }
    at=end;
  };
  const peers=[1,2,3,4,5].map(n=>({id:String(n),online:true,mutual:true,native:true,capable:true,
    instance:id(n),resumeId:'pair-'+n,local:n===1}));
  const devices={self:'1',instance:id(1),peers,nativeStandby:true};
  const status={self:'1',origin,hasRelay:true,desk:true,remotes:peers.slice(1)};
  const groups=peers.map(peer=>({peer,loading:false,all:true,workspaces:[{id:'work'}]}));
  const desk={get:()=>({panes}),spareCapacity:()=>6-panes.length,retained:{closedCount:()=>0},warmup:createNativeWarmup(win)};
  const call=async q=>{
    calls.push(q);
    if(firstDrop){firstDrop=false;throw new TypeError('disconnected')}
    if(q.op==='devices')return devices;
    assert.equal(q.op,'catalog');return groups.find(g=>g.peer.id===q.target);
  };
  const index={get:()=>snap,subscribe(fn){onIndex=fn;return ()=>{onIndex=null}}};
  const preload=startPreload({win,desk,index,call,disabled:()=>native});
  const publish=(s={devices,groups})=>{snap=s;onIndex?.()};
  const enter=()=>{preload.observe(status);if(drawer)publish()};
  function ready(f){
    const p=peers.find(p=>f.src.includes(p.instance));
    listeners.message?.({source:f.contentWindow,origin,data:{type:'relay-native-ready',target:p.id,instance:p.instance,idleMs:90000}});
  }
  return {win,frames,desk,devices,peers,status,panes,groups,enter,preload,calls,ready,publish,advance,tasks,
    useNative(){native=true;preload.observe(status)}};
}

test('entering the shell warms all four paired hosts in two-wide waves; selecting one keeps the others',async()=>{
  const f=fixture();f.enter();
  assert.equal(f.frames.size,0);
  await f.advance(1500);
  assert.equal(f.frames.size,2);
  for(const frame of f.frames){assert.ok(frame.inert);f.ready(frame)}
  await f.advance(1500);
  assert.equal(f.frames.size,4);
  assert.equal(f.calls.length,0);
  const target=f.peers[1];
  f.desk.warmup.prepare(f.devices,target,6);
  const hit=f.desk.warmup.take(f.devices,{target:target.id,...target},{moveBefore(){}});
  assert.ok(hit?.ready);
  hit.frame.remove();
  assert.equal(f.frames.size,3);
  f.publish();await f.advance(90000);f.enter();await f.advance(1500);
  assert.equal(f.frames.size,0,'regular polls must not refill expired pages');
  f.preload.stop();assert.equal(f.tasks.size,0);
});
test('a closed mobile drawer and missing moveBefore do not prevent startup',async()=>{
  const f=fixture({drawer:false,legacy:true});
  f.enter();await f.advance(2000);
  assert.equal(f.frames.size,2);
  assert.equal(f.calls.filter(c=>c.op==='devices').length,1);
  for(const q of f.calls)assert.ok(['devices','catalog'].includes(q.op));
  assert.ok([...f.frames].every(frame=>frame.src.includes('?hopperStandby=1#dsh-relay-native=1') && frame.dataset.nativeStandby));
  f.preload.stop();assert.equal(f.frames.size,0);
});
test('native-only preference cancels startup, including a pending load',async()=>{
  for(const native of [false,true]){
    const f=fixture({native});
    f.enter();await f.advance(500);assert.equal(f.frames.size,native?0:1);
    f.useNative();f.publish();await f.advance(2000);
    assert.equal(f.frames.size+f.calls.length,0);
    f.preload.stop();
  }
});
test('a dropped discovery retries only once without waiting for the mobile drawer',async()=>{
  const f=fixture({drawer:false,firstDrop:true});
  f.enter();await f.advance(4500);
  assert.equal(f.frames.size,2);
  f.enter();await f.advance(4500);
  assert.equal(f.calls.filter(c=>c.op==='devices').length,2);
  f.preload.stop();
});
test('startup skips denied, stale, pinned-open and empty targets; never preloads through a revoked link',async()=>{
  const f=fixture();
  f.groups[1].error='DENIED';f.groups[2].workspaces=[];
  f.panes.push({target:'4',native:true});f.peers[4].mutual=false;
  f.enter();await f.advance(3000);assert.equal(f.frames.size,0);
  f.peers[4].mutual=true;f.publish();await f.advance(1000);assert.equal(f.frames.size,1);
  f.status.remotes=[];f.preload.observe(f.status);await f.advance(3000);
  assert.equal(f.frames.size,0);
  f.preload.stop();
});
test('an early tap has priority over the second download until the foreground is usable',async()=>{
  const f=fixture();f.enter();await f.advance(300);
  assert.equal(f.frames.size,1);
  const pool=f.desk.warmup, p=f.peers[1];
  const finish=pool.foreground();
  const hit=pool.take(f.devices,{...p,target:p.id},{moveBefore(){}});
  assert.equal(hit.ready,false);
  await f.advance(5000);assert.equal(pool.size(),0);
  finish();finish();
  await f.advance(2000);assert.equal(pool.size(),2);
  f.preload.stop();
});
test('restored background tabs have no live frame and do not suppress a startup page',async()=>{
  const f=fixture();
  f.panes.push({target:'2',native:true,blocked:'HIDDEN'});
  f.enter();await f.advance(350);
  assert.equal(f.frames.size,1);
  assert.ok([...f.frames][0].src.includes(id(2)));
  f.preload.stop();
});
test('a controller without the no-creation prelude never starts an automatic page',async()=>{
  const f=fixture();
  delete f.devices.nativeStandby;
  f.enter();await f.advance(2000);assert.equal(f.frames.size,0);
  f.preload.stop();
});
test('hidden pages, data saver and low memory constrain background work',async()=>{
  for(const options of [{hidden:true},{save:true}]){
    const f=fixture(options);f.enter();await f.advance(5000);
    assert.equal(f.frames.size+f.calls.length,0);f.preload.stop();
  }
  const f=fixture({memory:2});f.enter();await f.advance(1000);
  for(const frame of f.frames)f.ready(frame);
  await f.advance(5000);assert.equal(f.frames.size,1);
  f.preload.stop();
});
