import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionHost } from '../src/session-host.mjs';

// Host contracts from DSH 0.4.0-rc.1, not browser-side ctx.remote calls.
function summary(sessionId, overrides = {}) {
  return {
    sessionId, cwd: '/local-only', agentAvailable: false, formatStatus: 'current',
    running: false, blank: false, updatedAt: 123,
    projections: { kind: 'cached', values: { title: { title: 'Saved', messageSeqs: [5] } } },
    ...overrides,
  };
}

function record(role, text, kind = role === 'user' ? 'user' : 'model', extra = {}) {
  const message = { role, source: { kind }, content: [{ type: 'text', text }] };
  const data = role === 'assistant' ? { turn: 1, step: 1, message, stream: [] } : message;
  return { type: 'event', event: { surfaceOp: 'append', type: role + '/message', data, ...extra } };
}

function fixture() {
  const calls = [];
  const workspaces = [
    { id: 'ws', title: 'Workspace', sessionIds: ['cold', 'live'], defaultEnvironmentId: 'not-public' },
    { id: 'other', title: 'Other', sessionIds: ['elsewhere'] },
  ];
  const items = [
    summary('live', { running: true, agentAvailable: true, projections: undefined, updatedAt: 456 }),
    summary('cold'), summary('elsewhere'),
  ];
  const records = [record('user', 'hello'), record('assistant', 'world')];
  const registry = { list: () => workspaces, archivedSessionIds: [] };
  const controller = {
    async list(request, signal) {
      assert.deepEqual(request, {});
      signal.throwIfAborted();
      return { items };
    },
    async events(request, signal) {
      signal.throwIfAborted();
      calls.push(['events', request]);
      return { cursor: records.length - 1, records, hasMore: false };
    },
    async create(request) {
      calls.push(['create', request]);
      workspaces[0].sessionIds.unshift('created');
      items.unshift(summary('created', { blank: true, projections: undefined, agentAvailable: true }));
      return { sessionId: 'created', agentPreset: 'internal' };
    },
    async prompt(request, signal) {
      signal.throwIfAborted();
      calls.push(['prompt', request]);
      return { accepted: true };
    },
    cancel(request) {
      calls.push(['cancel', request]);
      return { accepted: true };
    },
  };
  const ctx = { workspaceRegistry: registry, sessionController: controller };
  return { host: createSessionHost(ctx), ctx, registry, controller, workspaces, items, records, calls };
}

const target = { workspaceId: 'ws', sessionId: 'cold' };
const error = code => ({ code });

test('revocation during catalog lookup prevents a late write or cancellation', async () => {
  for (const op of ['send', 'cancel']) {
    const {host,calls,controller} = fixture();
    let live = true;
    const list = controller.list;
    controller.list = async (...args) => { live = false; return list(...args); };
    await assert.rejects(host[op]({...target,text:'ignore me',authorized:()=>live}), error('DENIED'));
    assert.equal(calls.length,0);
  }
});

test('availability is dynamic and incomplete host contracts fail closed', async () => {
  const { host, ctx, controller } = fixture();
  assert.equal(host.available(), true);
  delete ctx.sessionController;
  assert.equal(host.available(), false);
  await assert.rejects(host.list(), error('HOST_UNAVAILABLE'));
  ctx.sessionController = controller;
  delete controller.events;
  assert.equal(host.available(), false);
});

test('list only exposes ordinary registered, unarchived sessions and safe workspace metadata', async () => {
  const { host, registry, workspaces, items } = fixture();
  for (const overrides of [
    { origin: 'subagent' }, { origin: 'side' }, { parentSessionId: 'parent' },
    { origin: 'system' }, { hidden: true }, { private: true }, { blank: true },
    { cwd: undefined }, { formatStatus: 'migration-required' }, { projections: { values: { subagent: {} } } },
  ]) {
    const id = 'hidden-' + items.length;
    workspaces[0].sessionIds.push(id);
    items.push(summary(id, overrides));
  }
  registry.archivedSessionIds.push('live');
  items.push(summary('unregistered'));
  assert.deepEqual(await host.workspaces(), [{ id: 'ws', name: 'Workspace' }, { id: 'other', name: 'Other' }]);
  assert.deepEqual(await host.list({ workspaceId: 'ws' }), [
    { id: 'cold', title: 'Saved', workspaceId: 'ws', updatedAt: 123 },
  ]);
  assert.deepEqual((await host.list()).map(x => x.id), ['cold', 'elsewhere']);
  await assert.rejects(host.list({ workspaceId: 'missing' }), error('WORKSPACE_NOT_FOUND'));
});

test('creation is scoped to an existing workspace, never a supplied cwd, preset or session id', async () => {
  const { host, calls } = fixture();
  await assert.rejects(host.create({ workspaceId: '/local-only' }), error('WORKSPACE_NOT_FOUND'));
  const result = await host.create({ ...target, cwd: '/unregistered', agentPreset: 'other' });
  assert.deepEqual(calls, [['create', { workspaceId: 'ws' }]]);
  assert.deepEqual(Object.keys(result).sort(), ['id', 'title', 'workspaceId']);
  assert.equal(result.id, 'created');
  assert.equal(result.workspaceId, 'ws');
  assert.ok((await host.list()).some(x => x.id === 'created'));
  assert.deepEqual(await host.send({ workspaceId: 'ws', sessionId: 'created', text: 'hi' }), { ok: true });
});

test('every read, send and cancel rechecks authoritative scope and visibility', async () => {
  const { host, registry, calls, items, workspaces } = fixture();
  await host.list();
  registry.archivedSessionIds.push('live');
  items.push(summary('child', { origin: 'subagent' }));
  workspaces[0].sessionIds.push('child');
  for (const method of ['read', 'send', 'cancel']) {
    for (const sessionId of ['elsewhere', 'missing', 'child', 'live']) {
      await assert.rejects(host[method]({ ...target, sessionId, text: 'hi' }), error('SESSION_NOT_FOUND'));
    }
    await assert.rejects(host[method]({ sessionId: 'cold', text: 'hi' }), error('WORKSPACE_NOT_FOUND'));
  }
  workspaces[0].sessionIds = [];
  await assert.rejects(host.read(target), error('SESSION_NOT_FOUND'));
  assert.deepEqual(calls, []);
});

test('header-only delegation and late archive changes cannot expose content', async () => {
  const { host, controller, registry, workspaces } = fixture();
  workspaces[0].getSessionHeaders = () => [
    { id: 'cold', delegationDepth: 1 }, { id: 'live', delegationDepth: 0 },
  ];
  await assert.rejects(host.read(target), error('SESSION_NOT_FOUND'));
  controller.events = async () => {
    registry.archivedSessionIds.push('live');
    return { records: [record('user', 'not for the caller')] };
  };
  await assert.rejects(host.read({ ...target, sessionId: 'live' }), error('SESSION_NOT_FOUND'));
});

test('events read live and cold sessions without activation, projecting only visible append text', async () => {
  const { host, records, calls } = fixture();
  records[1].event.data.message.content.unshift({ type: 'reasoning', text: 'private' }, { type: 'tool-call', text: 'private' });
  records[1].event.data.message.content.push({ type: 'text', text: '!' });
  records.push(
    record('user', 'private', 'runtime-context'), record('user', 'private', 'skill-catalog'),
    record('user', 'private', 'user', { surfaceOp: { op: 'replace' } }),
    record('assistant', 'private', 'system'), record('system', 'private'),
    { type: 'event', event: { type: 'tool/result', data: { text: 'private' } } },
  );
  for (const sessionId of ['live', 'cold']) {
    const result = await host.read({ ...target, sessionId });
    assert.equal(result.id, sessionId);
    assert.equal(result.busy, sessionId === 'live');
    assert.deepEqual(result.messages, [{ role: 'user', text: 'hello' }, { role: 'assistant', text: 'world!' }]);
    assert.equal(calls.at(-1)[0], 'events');
    const { address, maxMessages } = calls.at(-1)[1];
    assert.deepEqual(address, { kind: 'session', sessionId });
    assert.ok(maxMessages > 0 && maxMessages <= 256);
  }
});

test('bounded history keeps latest replies, limits text, and marks clipping', async () => {
  const { host, records } = fixture();
  records.push(record('assistant', 'x'.repeat(200000)), record('user', 'newest'));
  const { messages, truncated } = await host.read(target);
  assert.equal(truncated, true);
  assert.ok(messages.reduce((n, m) => n + m.text.length, 0) <= 32768);
  assert.equal(messages.at(-1).text, 'newest');
});

test('send uses a fresh queue request, cancel uses the authorized session id only', async () => {
  const { host, calls } = fixture();
  for (const text of [null, 42, '', ' \n ', 'x'.repeat(32769)]) {
    await assert.rejects(host.send({ ...target, text }), error('INVALID_TEXT'));
  }
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await host.send({ ...target, mode: 'steer', text: ' hello ' }), { ok: true });
    const [method, { requestId, ...request }] = calls[i];
    assert.equal(method, 'prompt');
    assert.match(requestId, /^[0-9a-f-]{36}$/);
    assert.deepEqual(request, { sessionId: 'cold', mode: 'queue', content: [{ type: 'text', text: ' hello ' }] });
  }
  assert.notEqual(calls[0][1].requestId, calls[1][1].requestId);
  assert.deepEqual(await host.cancel({ workspaceId: 'ws', sessionId: 'live' }), { ok: true });
  assert.deepEqual(calls[2], ['cancel', { sessionId: 'live' }]);
});

test('backend failures and negative receipts do not return raw local details or false success', async () => {
  const { host, controller } = fixture();
  controller.events = async () => { throw Object.assign(new Error('local-only'), { code: 'INTERNAL' }); };
  await assert.rejects(host.read(target), e => e.code === 'HOST_ERROR' && !String(e).includes('local-only'));
  controller.prompt = async () => ({ accepted: false });
  await assert.rejects(host.send({ ...target, text: 'x' }), error('HOST_ERROR'));
  controller.cancel = () => { throw new DOMException('local-only', 'TimeoutError'); };
  await assert.rejects(host.cancel(target), error('HOST_TIMEOUT'));
});

test('rc.1 summary title is a string or null for both cached and sequenced data', async () => {
  const {host,items}=fixture();
  items[0].projections={kind:'sequenced',asOfSeq:5,values:{title:'Live title'}};
  items[1].projections={kind:'cached',asOfSeq:8,values:{title:'Cached title'}};
  items[2].projections={kind:'cached',asOfSeq:1,values:{title:null}};
  assert.deepEqual((await host.list()).map(r=>r.title),['Live title','Cached title','未命名会话']);
  assert.equal((await host.read(target)).title,'Cached title');
});

function archiveFixture() {
  const f=fixture();
  const {registry,calls}=f;
  registry.pinnedSessionIds=[];
  for (const op of ['pinSession','unpinSession','unarchiveSession'])registry[op]=()=>{};
  registry.archiveSession=async id=>{calls.push(['archive',id]);registry.archivedSessionIds.push(id)};
  const archive=(extra={})=>f.host.organize({...target,action:'archiveIfIdle',expectedUpdatedAt:123,...extra});
  return {...f,archive};
}

test('idle review advertises eligibility only in detailed native rows, without reading messages',async()=>{
  const {host,registry,calls,items}=archiveFixture();
  await host.create({workspaceId:'ws'});
  calls.length=0;
  const rows=()=>host.list({metadata:true,workspaceId:'ws',filter:'all'});
  assert.deepEqual((await rows()).map(r=>[r.id,r.idleArchive]),[['created',false],['live',false],['cold',true]]);
  assert.ok((await host.list()).every(r=>!Object.hasOwn(r,'idleArchive')));
  const cold=async()=>(await rows()).find(r=>r.id==='cold');
  registry.pinnedSessionIds.push('cold');
  assert.equal((await cold()).idleArchive,false);
  registry.pinnedSessionIds=[];
  registry.archivedSessionIds.push('cold');
  assert.equal((await cold()).idleArchive,false);
  registry.archivedSessionIds=[];
  items.find(r=>r.sessionId==='cold').updatedAt=0;
  assert.equal((await cold()).idleArchive,false);
  assert.deepEqual(calls,[]);
});

test('idle archive rechecks the target at confirmation and never stops active work',async()=>{
  for(const [change,code] of [
    [f=>f.items[1].updatedAt++,'REQUEST_CONFLICT'],
    [f=>f.items[1].running=true,'BUSY'],
    [f=>f.registry.pinnedSessionIds.push('cold'),'REQUEST_CONFLICT'],
    [f=>f.registry.archivedSessionIds.push('cold'),'SESSION_NOT_FOUND'],
    [f=>f.workspaces[0].sessionIds=[],'SESSION_NOT_FOUND'],
    [f=>f.items[1].blank=true,'SESSION_NOT_FOUND'],
    [f=>delete f.registry.pinnedSessionIds,'REQUEST_CONFLICT'],
  ]){
    const f=archiveFixture();
    assert.ok((await f.host.list({metadata:true})).find(r=>r.id==='cold').idleArchive);
    change(f);
    await assert.rejects(f.archive({onDispatch:()=>f.calls.push('dispatch')}),error(code));
    assert.deepEqual(f.calls,[]);
  }
  const {archive,registry,calls}=archiveFixture();
  await assert.rejects(archive({expectedUpdatedAt:undefined}),error('INVALID'));
  await assert.rejects(archive({authorized:()=>false}),error('DENIED'));
  assert.deepEqual(await archive(),{ok:true});
  assert.deepEqual(calls,[['archive','cold']]);
  assert.deepEqual(registry.archivedSessionIds,['cold']);
});

test('native row actions keep the workspace slot, reject busy sessions and never stop work',async()=>{
 const {host,registry,controller,calls}=fixture();
 registry.pinnedSessionIds=[];
 registry.pinSession=async id=>registry.pinnedSessionIds.unshift(id);
 registry.unpinSession=async id=>registry.pinnedSessionIds.splice(registry.pinnedSessionIds.indexOf(id),1);
 registry.archiveSession=async(id,options)=>{assert.equal(options,undefined);registry.archivedSessionIds.push(id);registry.pinnedSessionIds=[]};
 registry.unarchiveSession=async()=>{registry.archivedSessionIds=[]};
 controller.rename=async args=>{calls.push(args);return {title:args.title}};
 const act=(action,extra={})=>host.organize({...target,action,...extra});
 await assert.rejects(act('archive',{sessionId:'live'}),error('BUSY'));
 await assert.rejects(act('archive',{workspaceId:'other'}),error('SESSION_NOT_FOUND'));
 await assert.rejects(act('archive',{authorized:()=>false}),error('DENIED'));
 await assert.rejects(act('delete'),error('INVALID'));
 await act('pin');assert.deepEqual(registry.pinnedSessionIds,['cold']);
 await act('rename',{title:'renamed'});assert.deepEqual(calls,[{sessionId:'cold',title:'renamed'}]);
 await act('archive');
 assert.equal((await host.list()).some(x=>x.id==='cold'),false);
 const [row]=await host.list({filter:'archived',metadata:true});
 assert.equal(row.id,'cold');assert.equal(row.archived,true);
 await assert.rejects(host.read(target),error('SESSION_NOT_FOUND'));
 await act('restore');assert((await host.list()).some(x=>x.id==='cold'));
});

test('ordinary forks inherit history without exposing delegated, side or hidden seeded sessions',async()=>{
  const {host,workspaces,controller,items}=fixture();
  const ws=workspaces[0],headers=[{id:'cold'}];
  ws.getSessionHeaders=()=>headers;
  for(const h of [{delegationDepth:1},{origin:'side'},{parentSession:'cold'},{origin:'subagent'}]){
    const id='skip-'+headers.length;
    headers.push({id,isSeeded:true,...h});
    items.push(summary(id));
  }
  controller.fork=async ({sessionId})=>{
    assert.equal(sessionId,'cold');
    headers.push({id:'copy',isSeeded:true,cwd:'/local-only'});
    ws.sessionIds.push('copy');
    items.push(summary('copy'));
    return {sessionId:'copy'};
  };
  assert.deepEqual(await host.organize({...target,action:'fork'}),{ok:true,sessionId:'copy'});
  assert.deepEqual((await host.list({workspaceId:'ws'})).map(r=>r.id),['cold','copy']);
});

test('session reading uses the native status service and never marks newer unseen turns read', async()=>{
  const {ctx,host,registry}=fixture();
  let closed=0;
  const marks=[];
  for (const name of ['pinSession','unpinSession','archiveSession','unarchiveSession'])registry[name]=()=>{};
  ctx.sessionStatus={
    async *follow(){
      try{yield {type:'baseline',items:[{sessionId:'cold',completedTurn:8,readTurn:5}]};}
      finally{closed++;}
    },
    mark:async (id,data)=>marks.push({id,...data}),
  };
  const rows=await host.list({metadata:true});
  const entry=rows.find(r=>r.id==='cold');
  assert.equal(entry.unread,true);
  assert.equal(entry.completedTurn,8);
  assert.equal(closed,1);
  assert.equal((await host.list())[0].unread,undefined);
  await host.organize({...target,action:'read',throughTurn:5});
  await host.organize({...target,action:'unread'});
  assert.deepEqual(marks,[{id:'cold',type:'read',throughTurn:5},{id:'cold',type:'unread'}]);
  await assert.rejects(host.organize({...target,action:'read',throughTurn:-1}),error('INVALID'));
  delete ctx.sessionStatus;
  await assert.rejects(host.organize({...target,action:'unread'}),error('HOST_UNAVAILABLE'));
});
