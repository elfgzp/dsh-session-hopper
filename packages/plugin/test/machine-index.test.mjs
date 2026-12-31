import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMachineIndex } from '../client/machine-index.js';

const workspace = { id: 'work', name: 'Main' };
const peer = (id, props) => ({ id, name: id, instance: id + '-1', online: true, capable: true, ...props });
const row = (id, updatedAt, workspaceId = 'work') => ({ id, title: id, updatedAt, workspaceId });
const pending = () => {
  let finish;
  const promise = new Promise(resolve => { finish = resolve; });
  return { finish, promise };
};

function fixture() {
  const devices = { self: 'here', instance: 'here-1', workspaces: [workspace, { id: 'alt', name: 'Other' }],
    peers: [peer('here', { local: true }), peer('desktop'), peer('offline', { online: false }), peer('older', { capable: false })] };
  const api = {
    devices: () => structuredClone(devices),
    localList: () => ({ items: [row('same', 4), row('other', 1, 'alt')], next: null }),
    catalog: () => ({ workspaces: [workspace] }),
    list: () => ({ items: [row('same', 5), row('test', 2), row('wrong scope', 8, 'alt')], next: 'test' }),
  };
  const calls = [];
  const index = createMachineIndex(async p => { calls.push(p); return api[p.op](p); });
  return { devices, api, calls, index };
}

test('retry a transient owner page once without waiting for the next device poll',async()=>{
  const {index,api,calls}=fixture();
  const good=api.localList;
  api.localList=()=>{api.localList=good;throw {code:'UNAVAILABLE'}};
  await index.refresh();
  assert.deepEqual(index.get().groups[0].rows.map(r=>r.id),['same','other']);
  assert.equal(calls.filter(p=>p.op==='localList').length,2);
  assert.equal(calls.filter(p=>p.op==='list').length,1);
  calls.length=0;
  api.localList=()=>{throw {code:'DENIED'}};
  await index.refresh();
  assert.equal(calls.filter(p=>p.op==='localList').length,1);
});

test('a stale device generation never retries its local list',async()=>{
  const {index,api,calls}=fixture();
  const ready=pending();
  api.localList=()=>{ready.finish();throw {code:'UNAVAILABLE'}};
  const run=index.refresh();
  await ready.promise;index.clear();await run;
  assert.equal(calls.filter(p=>p.op==='localList').length,1);
});

test('A complete roster immediately removes a device and its rows despite late metadata replies',async()=>{
  const {index,api}=fixture();
  await index.refresh();
  const late=pending();
  api.list=()=>late.promise;
  const loading=index.more('desktop');
  index.prune({self:'here',peers:[{id:'here'},{id:'offline',online:false},{id:'older'}]});
  late.finish({items:[row('stale',7)]});
  await loading;
  const snapshot=index.get();
  assert.deepEqual(snapshot.groups.map(g=>g.peer.id),['here','offline','older']);
  assert.deepEqual(snapshot.devices.peers.map(p=>p.id),['here','offline','older']);
  assert.ok(snapshot.rows.every(item=>item.peer.local));
});

test('A late first discovery cannot restore devices already removed by a relay snapshot',async()=>{
  const {index,api,devices}=fixture();
  const delayed=pending();
  api.devices=()=>delayed.promise;
  const loading=index.refresh();
  index.prune({self:'here',peers:[{id:'here'},{id:'offline'}]});
  delayed.finish(devices);
  await loading;
  assert.deepEqual(index.get().groups.map(g=>g.peer.id),['here','offline']);
});

test('Dropping a registration during a catalog call stops the dependent list request',async()=>{
  const {index,api,calls}=fixture();
  const delayed=pending();
  api.catalog=()=>delayed.promise;
  const loading=index.refresh();
  await new Promise(resolve=>setImmediate(resolve));
  index.prune({self:'here',peers:[{id:'here'}]});
  delayed.finish({workspaces:[workspace]});
  await loading;
  assert.ok(calls.some(p=>p.op==='catalog'));
  assert.ok(!calls.some(p=>p.op==='list'));
});

test('Groups and flat view use identical metadata, no session bodies or per-folder local calls', async () => {
  const { index, calls } = fixture();
  const first = index.get();
  assert.equal(first, index.get());
  let changes = 0;
  const off = index.subscribe(() => ++changes);
  await index.refresh();
  const { rows, groups, loading, error } = index.get();
  assert.equal(loading, false);
  assert.equal(error, null);
  assert.equal(groups.length, 4);
  assert.equal(groups[2].error, 'OFFLINE');
  assert.equal(groups[3].error, 'UNAVAILABLE');
  assert.deepEqual(rows.map(r => [r.peer.id, r.id, r.updatedAt, r.workspaceName]), [
    ['desktop', 'same', 5, 'Main'], ['here', 'same', 4, 'Main'], ['desktop', 'test', 2, 'Main'], ['here', 'other', 1, 'Other'],
  ]);
  assert.equal(rows[0], groups[1].rows[0]);
  assert.deepEqual(calls.map(c => c.op).sort(), ['catalog', 'devices', 'list', 'localList']);
  assert.equal(calls.find(c => c.op === 'localList').target, 'here');
  assert.deepEqual(calls.find(c => c.op === 'list'),
    { target: 'desktop', instance: 'desktop-1', op: 'list', page: true, workspaceId: 'work' });
  off();
  const count = changes;
  index.clear();
  assert.ok(count > 0);
  assert.equal(changes, count);
  assert.equal(index.get().devices, null);
  assert.equal(index.get().rows.length, 0);
});

test('More deduplicates overlapping pages, refresh preserves depth and checks every loaded page', async () => {
  const { index, api, calls } = fixture();
  api.list = ({ after }) => after ? { items: [row('next', 4), row('old', 1)], next: null } :
    { items: [row('new', 10), row('next', 4)], next: 'next' };
  await index.refresh();
  await Promise.all([index.more('desktop'), index.more('desktop')]);
  assert.equal(calls.filter(c => c.after).length, 1);
  const ids = () => index.get().groups[1].rows.map(r => r.id);
  assert.deepEqual(ids(), ['new', 'next', 'old']);
  api.list = ({ after }) => after ? { items: [row('next', 5), row('recent', 3)], next: null } :
    { items: [row('newest', 11), row('new', 10)], next: 'new' };
  await index.refresh();
  assert.deepEqual(ids(), ['newest', 'new', 'next', 'recent']);
  assert.equal(index.get().groups[1].next, null);
  api.catalog = () => { throw { code: 'DENIED' }; };
  await index.refresh();
  assert.equal(index.get().groups[1].error, 'DENIED');
  assert.deepEqual(index.get().groups[1].workspaces, []);
  assert.deepEqual(ids(), []);
  assert.equal(index.get().rows.length, 2);
});

test('Changed device, revoked access and clear invalidate in-flight page and catalog results', async () => {
  const { index, api, devices } = fixture();
  await index.refresh();
  const page = pending();
  api.list = () => page.promise;
  const older = index.more('desktop');
  devices.peers[1].instance = 'new-instance';
  api.catalog = () => ({ workspaces: [] });
  await index.refresh();
  page.finish({ items: [row('old-instance', 40)], next: null });
  await older;
  assert.equal(index.get().groups[1].error, 'DENIED');
  assert.equal(index.get().groups[1].rows.length, 0);
  const started = pending(), waiting = pending();
  api.catalog = () => { started.finish(); return waiting.promise; };
  const open = index.refresh();
  await started.promise;
  index.clear();
  waiting.finish({ workspaces: [workspace] });
  await open;
  assert.deepEqual(index.get().groups, []);
  assert.equal(index.get().loading, false);
});

test('List failure clears that device only, failed discovery clears all, old discovery cannot overwrite', async () => {
  const { index, api } = fixture();
  await index.refresh();
  api.list = () => { throw { code: 'DENIED' }; };
  await index.more('desktop');
  assert.deepEqual(index.get().rows.map(r => r.peer.id), ['here', 'here']);
  const stale = pending();
  api.devices = () => stale.promise;
  const inFlight = index.refresh();
  api.devices = () => { throw { code: 'OFFLINE' }; };
  await index.refresh();
  stale.finish({ self: 'stale', peers: [], workspaces: [] });
  await inFlight;
  assert.equal(index.get().error, 'OFFLINE');
  assert.equal(index.get().devices, null);
  assert.deepEqual(index.get().rows, []);
});

test('Changing servers does not trigger unbounded catalog reads or cursor loops', async () => {
  const { devices, api, index, calls } = fixture();
  devices.peers = Array.from({ length: 12 }, (_, i) => peer('device-' + i));
  let active = 0, peak = 0;
  api.catalog = async () => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setImmediate(resolve));
    --active;
    return { workspaces: [workspace] };
  };
  api.list = ({ target, after }) => {
    const cursor = target === 'device-0' ? 'fixed' : String(Number(after || 0) + 1);
    return { items: [row(cursor, 1)], next: cursor };
  };
  await index.refresh();
  assert.ok(peak <= 4);
  for (let i = 0; i < 14; i++) {
    await index.more('device-0');
    await index.more('device-1');
  }
  const pages = target => calls.filter(c => c.target === target && c.op === 'list').length;
  assert.equal(pages('device-0'), 2);
  assert.equal(pages('device-1'), 10);
  assert.equal(index.get().groups[1].next, null);
});

test('All-workspace catalogs enable one aggregate query per page and only listed workspaces are shown', async () => {
  const { api, calls, index, devices } = fixture();
  api.catalog = () => ({ all: true, workspaces: devices.workspaces });
  api.list = ({ after }) => after
    ? { items: [row('last', 7, 'alt'), row('first', 1), row('foreign', 99, 'missing')], next: null }
    : { items: [row('two', 3, 'alt'), row('first', 1)], next: 'first' };
  await index.refresh();
  await index.more('desktop');
  const request = { op: 'list', target: 'desktop', instance: 'desktop-1', all: true, page: true };
  assert.deepEqual(calls.filter(c => c.op === 'list'), [request, { ...request, after: 'first' }]);
  const group = index.get().groups[1];
  assert.deepEqual(group.rows.map(r => [r.id, r.workspaceName]), [['last', 'Other'], ['two', 'Other'], ['first', 'Main']]);
  assert.deepEqual(index.get().rows.map(r => r.updatedAt), [7, 4, 3, 1, 1]);
  assert.equal(group.next, null);
  api.catalog = () => ({ all: true, workspaces: [workspace] });
  await index.refresh();
  assert.deepEqual(index.get().groups[1].rows.map(r => r.id), ['first']);
  assert.equal(calls.at(-1).all, true);
});

test('An empty whole-machine catalog is valid and a missing or non-boolean flag cannot authorize aggregation', async () => {
  const { api, calls, index, devices } = fixture();
  api.catalog = () => ({ all: true, workspaces: [] });
  await index.refresh();
  const group = index.get().groups[1];
  assert.equal(group.error, null);
  assert.deepEqual(group.rows, []);
  assert.equal(group.next, null);
  for (const all of [undefined, false, 'true', 1]) {
    api.catalog = () => ({ all, workspaces: devices.workspaces });
    await index.refresh();
    assert.equal(index.get().groups[1].error, 'DENIED');
  }
  assert.equal(calls.filter(c => c.op === 'list').length, 0);
  api.catalog = () => ({ all: false, workspaces: [workspace] });
  await index.refresh();
  const [request] = calls.filter(c => c.op === 'list');
  assert.equal(request.workspaceId, 'work');
  assert.equal('all' in request, false);
});

test('archive filtering and row writes bind the exact source, peer and workspace',async()=>{
 const {index,api,devices,calls}=fixture();
 api.localList=({filter})=>({items:filter==='archived'?[{...row('same',4),archived:true,manageable:true}]:[]});
 api.organize=async()=>({ok:true});
 await index.setFilter('archived');
 const [one]=index.get().rows;assert.equal(index.get().rows.length,1);
 assert.equal(one.archived,true);assert.equal(one.peer.id,'here');
 await index.organize(one,'restore');
 const edit=calls.find(x=>x.op==='organize');
 assert.equal(edit.action,'restore');assert.equal(edit.target,'here');assert.equal(edit.workspaceId,'work');assert.equal(edit.sessionId,'same');
 devices.instance='here-2';await index.refresh();
 await assert.rejects(index.organize(one,'restore'));
 assert.equal(calls.filter(x=>x.op==='organize').length,1);
});

test('forking an archived session in archived-only view reveals both records under the same workspace',async()=>{
  const {index,api}=fixture();
  let forked=false;
  api.localList=({filter})=>({items:[
    ...(filter?[{...row('original',1),archived:true,manageable:true}]:[]),
    ...(forked && filter!=='archived'?[{...row('copy',2),manageable:true}]:[]),
  ]});
  api.organize=async()=>{forked=true;return {ok:true,sessionId:'copy'}};
  await index.setFilter('archived');
  await index.organize(index.get().rows[0],'fork');
  assert.equal(index.get().filter,'all');
  assert.deepEqual(index.get().rows.filter(r=>r.peer.local).map(r=>r.id),['copy','original']);
});

test('batch archive routes identical IDs independently, skips ineligible rows and refreshes once',async()=>{
  const {index,api,calls,devices}=fixture();
  devices.peers[1].native=true;
  api.localList=()=>({items:[{...row('same',4),manageable:true},row('readonly',3),
    {...row('old',2),manageable:true,archived:true}]});
  api.list=()=>({items:[{...row('same',5),manageable:true}]});
  api.organize=p=>{
    if(p.target==='desktop') throw Object.assign(new Error(),{code:'BUSY'});
    return {ok:true};
  };
  await index.setFilter('all');
  const rows=index.get().rows;
  const progress=[];
  const failed=await index.archiveMany([...rows,rows[0]],n=>progress.push(n));
  assert.deepEqual(progress,[1,2]);
  assert.deepEqual(failed,[rows[0]]);
  assert.deepEqual(calls.filter(c=>c.op==='organize').map(c=>[c.target,c.instance,c.sessionId,c.action]),
    [['desktop','desktop-1','same','archive'],['here','here-1','same','archive']]);
  assert.equal(calls.filter(c=>c.op==='devices').length,2);
});

test('batch archive never forwards the rest of a selection to a replacement device',async()=>{
  const {index,api,calls,devices}=fixture();
  api.localList=()=>({items:['a','b'].map(id=>({...row(id,1),manageable:true}))});
  api.organize=async()=>{
    devices.instance=devices.peers[0].instance='here-2';
    await index.refresh();
    return {ok:true};
  };
  await index.refresh();
  const rows=index.get().rows.filter(r=>r.manageable);
  assert.deepEqual(await index.archiveMany(rows),[rows[1]]);
  assert.equal(calls.filter(c=>c.op==='organize').length,1);
});
