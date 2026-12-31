import {test} from 'node:test';
import assert from 'node:assert/strict';
import {watchLocalRecovery,confirmLocalTab} from '../client/local-recovery.js';

function fixture(confirm){
  const timers=new Map();
  const schedule=(fn,delay)=>{timers.set(fn,delay);return fn};
  const tick=async()=>{
    const next=timers.keys().next().value;
    if(!next)return;
    timers.delete(next);
    next();
    await new Promise(r=>setImmediate(r));
  };
  let listener,refreshes=0;
  const opened=[];
  const pane={local:true,key:'a',target:'self',sessionId:'orig',workspaceId:'work'};
  const state={panes:[pane],focused:'a',inView:false};
  const list={phase:'ready',ids:['orig','blank','other'],byId:{orig:{blank:false},blank:{blank:true},other:{blank:false}}};
  const catalog={phase:'ready',archivedSessionIds:[],items:[{workspaceId:'work',sessionIds:list.ids}]};
  const view={self:'self',list,catalog,current:'orig',draft:false,panel:false,interaction:0,hidden:false,state};
  let gen=1;
  const generation={getSnapshot:()=>gen,subscribe:fn=>{listener=fn;return ()=>{listener=null}}};
  const change=g=>{gen=g;listener?.()};
  const watcher=watchLocalRecovery({generation,confirm,read:()=>view,refresh:async()=>{refreshes++},
    open:id=>opened.push(id),check:()=>{},schedule,cancel:key=>timers.delete(key)});
  return {watcher,opened,view,change,timers,tick,refreshes:()=>refreshes};
}

test('native first list failure retries a bounded number of times even when refresh resolves pending',async()=>{
  const f=fixture();
  f.view.list.phase='pending';
  f.watcher.sync();
  f.watcher.sync();
  assert.equal(f.timers.size,1);
  assert.equal([...f.timers.values()][0],350);
  await f.tick();
  assert.equal([...f.timers.values()][0],800);
  await f.tick();
  assert.equal([...f.timers.values()][0],2000);
  for(let i=0;i<6;i++)await f.tick();
  assert.equal(f.refreshes(),3);
  assert.equal(f.timers.size,0);
  f.change(undefined);f.change(2);
  f.watcher.sync();
  await f.tick();
  f.view.list.phase='ready';
  f.watcher.sync();
  assert.equal(f.timers.size,0);
  assert.deepEqual(f.opened,[]);
});

test('hidden, disconnected and disposed pages do not poll the session list',async()=>{
  const f=fixture();
  f.view.list.phase='pending';
  f.watcher.sync();f.view.hidden=true;await f.tick();
  f.view.hidden=false;f.change(undefined);f.watcher.sync();await f.tick();
  f.change(2);f.watcher.sync();f.watcher.stop();await f.tick();
  assert.equal(f.refreshes(),0);
});

test('after reconnect only the original local nonblank tab can displace an automatic blank',async()=>{
  const f=fixture();
  f.watcher.sync();f.change(undefined);f.view.current='blank';
  assert.equal(f.watcher.sync(),true);
  assert.deepEqual(f.opened,[]);
  f.change(2);
  assert.equal(f.watcher.sync(),true);
  await new Promise(r=>setImmediate(r));
  f.watcher.sync();f.watcher.sync();
  assert.deepEqual(f.opened,['orig']);
});

test('switching apps before the network drops keeps the last verified local selection',()=>{
  const f=fixture();
  f.watcher.sync();f.view.hidden=true;
  assert.equal(f.watcher.sync(),true);
  f.change(undefined);f.view.current='blank';f.watcher.sync();
  f.change(2);f.watcher.sync();
  assert.deepEqual(f.opened,[]);
  f.view.hidden=false;f.watcher.sync();f.watcher.sync();
  assert.deepEqual(f.opened,['orig']);
});

test('local recovery rejects manual changes, remote copies, archive, missing workspace and drafts',async()=>{
  for(const update of [
    v=>v.interaction++,v=>v.draft=true,v=>v.current='other',v=>v.panel=true,v=>v.state.inView=true,
    v=>v.self='other',v=>v.state.panes=[],v=>v.list.byId.orig.blank=true,
    v=>v.list.ids=['other'],v=>v.catalog.items[0].workspaceId='foreign',
    v=>v.catalog.archivedSessionIds.push('orig')
  ]){
    const f=fixture();
    f.watcher.sync();f.change(undefined);f.view.current='blank';update(f.view);
    f.change(2);await new Promise(r=>setImmediate(r));f.watcher.sync();
    assert.deepEqual(f.opened,[],String(update));
  }
});

test('a stale native catalog cannot reopen a removed session, or override a later click',async()=>{
  for(const ok of [false,true]){
    const f=fixture(async()=>ok);
    f.watcher.sync();f.change(undefined);f.view.current='blank';f.change(2);
    await new Promise(r=>setImmediate(r));
    f.watcher.sync();
    if(ok)f.view.interaction++;
    await new Promise(r=>setImmediate(r));
    f.watcher.sync();
    assert.deepEqual(f.opened,[]);
  }
});

test('live verification only pages owner metadata and rejects an archived or foreign copy',async()=>{
  for(const allowed of [false,true]){
    const tab={target:'self',sessionId:'orig',workspaceId:'work'};
    const call=async q=>{
      if(q.op==='devices')return {self:'self',instance:'gen',peers:[{id:'self',instance:'gen',local:true,online:true,capable:true}]};
      assert.equal(q.op,'localList');assert.equal(q.instance,'gen');assert.equal(q.target,'self');
      return q.after ? {items:[{id:'orig',workspaceId:'work',archived:!allowed}]} :
        {items:[{id:'orig',workspaceId:'foreign'}],next:'page2'};
    };
    assert.equal(await confirmLocalTab(call,tab),allowed);
    assert.equal(await confirmLocalTab(call,{...tab,target:'other'}),false);
  }
});
