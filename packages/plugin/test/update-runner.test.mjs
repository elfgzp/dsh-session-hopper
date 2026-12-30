import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUpdateRunner } from '../src/update-runner.mjs';

const name = 'dsh-session-hopper', from = '0.8.0-rc.5', to = '0.8.0-rc.10';
function setup(options = {}) {
  const bundle = { name, installed: true, enabled: true, availability: 'profile', version: from, update: 'registry', source: name + '@' + from };
  const agent = { id: 'a', status: 'idle', inbox: { nextTurn: [], nextStep: [] } };
  const calls = [];
  const result = { from, to, step: 'install', result: { changed: true, application: 'applied', stage: 'install', target: name } };
  const ctx = {
    agents: { list: () => [agent] }, jobs: { list: () => [] },
    waterfall: async (_, query, next) => next(),
    pluginManager: {
      listBundles: async () => [bundle],
      async updateBundle(...args) { calls.push(args); return result; },
    },
  };
  const runner = createUpdateRunner(ctx, { currentVersion: from, release: { version: to }, ...options });
  return { runner, ctx, agent, calls, bundle, result };
}

test('local registry release is pinned at creation and ignores caller overrides', async () => {
  const release = { version: to };
  const f = setup({ release });
  release.version = '9.9.9';
  assert.equal((await f.runner.inspect()).state, 'available');
  assert.equal(f.calls.length, 0);
  assert.equal((await f.runner.run({ spec: 'file:other', version: '1.0.0' })).state, 'applied');
  assert.deepEqual(f.calls[0].slice(0, 2), [name, to]);
  assert.equal(f.calls[0][2].spec, undefined);
  assert.ok(f.calls[0][2].requestId);
});

test('refuses unknown, mutable or local upgrades, and skips older and equal versions', async () => {
  for (const release of [null, {}, { version: 'latest' }, { version: '1.2.3;echo' }, { version: to, spec: 'file:test' }]) {
    const f = setup({ release });
    assert.equal((await f.runner.run()).state, 'unsupported');
    assert.equal(f.calls.length, 0);
  }
  for (const version of ['0.7.9', from, '0.8.0-rc.3']) {
    assert.equal((await setup({ release: { version } }).runner.run()).state, 'current');
  }
  for (const patch of [{ source: 'file:test.tgz' }, { update: undefined }, { version: '0.7.1' }, { installed: false }]) {
    const f = setup();
    Object.assign(f.bundle, patch);
    assert.equal((await f.runner.run()).state, 'unsupported');
    assert.equal(f.calls.length, 0);
  }
});

test('only same repository and directory pinned Git commits qualify', async () => {
  const source = 'github:example/repo#' + 'a'.repeat(40) + '&path:packages/plugin';
  const next = source.replace('a'.repeat(40), 'b'.repeat(40));
  for (const spec of [next, next.replace('example', 'other'), next.replace('plugin', 'xx'), next.replace('b'.repeat(40), 'main'), next + '&evil']) {
    const f = setup({ release: { version: to, spec } });
    Object.assign(f.bundle, { update: 'git', source });
    assert.equal((await f.runner.run()).state, spec === next ? 'applied' : 'unsupported');
    assert.equal(f.calls.length, Number(spec === next));
    if (f.calls.length) assert.equal(f.calls[0][2].spec, next);
  }
});

test('work arriving after inspection, schedules, queued prompts, missing services and jobs block installation', async () => {
  for (const change of [
    f => { f.agent.status = 'running'; }, f => f.agent.inbox.nextStep.push(1),
    f => { f.ctx.jobs.list = id => id ? [{ status: 'stopping' }] : []; },
    f => { f.ctx.jobs.list = id => !id ? [{ status: 'running' }] : []; },
    f => { f.ctx.waterfall = async () => [{ kind: 'schedule' }]; },
    f => { delete f.ctx.agents; },
  ]) {
    const f = setup();
    await f.runner.inspect();
    change(f);
    assert.equal((await f.runner.run()).state, 'busy');
    assert.equal(f.calls.length, 0);
  }
});

test('failed, cancelled, mismatched and restored installs never restart', async () => {
  for (const bad of [{ step: 'remove' }, { to: '1.0.0' }, { restore: {} }, { result: { application: 'failed' } }, { result: { application: 'cancelled' } }]) {
    let count = 0;
    const f = setup({ restart: async () => ++count });
    Object.assign(f.result, bad);
    assert.equal((await f.runner.run()).state, 'failed');
    assert.equal(count, 0);
  }
});

test('restart requires a successful install, explicit callback and second idle check', async () => {
  for (const mode of ['absent', 'busy', 'ok', 'declined']) {
    let called = 0;
    const f = setup({ restart: mode === 'absent' ? undefined : async () => { called++; return mode === 'ok'; } });
    f.result.result.application = 'restart-required';
    f.ctx.pluginManager.updateBundle = async () => {
      if (mode === 'busy') f.agent.status = 'running';
      return f.result;
    };
    assert.equal((await f.runner.run()).state, mode === 'ok' ? 'restarting' : 'restart-required');
    assert.equal(called, Number(['ok','declined'].includes(mode)));
  }
});

test('immediate updates require a ready DSH restart and explicit authorization',async()=>{
  const now={immediate:true};
  for(const ready of [undefined,async()=>false,async()=>{throw Error('unavailable')}]) {
    const restart=ready && Object.assign(async()=>true,{ready});
    const f=setup({restart});
    assert.equal((await f.runner.settings([],undefined,undefined,now)).state,'unsupported');
    assert.equal((await f.runner.settings([],to,()=>true,now)).state,'unsupported');
    assert.equal(f.calls.length,0);
  }
  let restarts=0;
  const f=setup({restart:async()=>{restarts++;return true}});
  f.agent.status='running';
  assert.equal((await f.runner.settings([],undefined,undefined,now)).state,'available');
  assert.equal((await f.runner.settings([],to,undefined,now)).state,'failed');
  assert.equal((await f.runner.settings([],to,()=>false,now)).state,'failed');
  assert.equal((await f.runner.settings([],'1.2.3',()=>true,now)).state,'failed');
  assert.equal(f.calls.length,0);
  assert.equal(restarts,0);
  assert.equal((await f.runner.settings([],to,()=>true,now)).state,'restarting');
  assert.equal(restarts,1);
  assert.equal(f.calls.length,1);
});

test('immediate requests recheck authorization after installation and never restart failed installs',async()=>{
  for(const fail of ['unready','revoked','error','rollback','conflict','wrong-target','wrong-bundle','wrong-version']){
    let ready=true,allowed=true,count=0;
    const restart=Object.assign(async()=>{count++;return true},{ready:async()=>ready});
    const f=setup({restart});
    f.result.result.application='restart-required';
    f.ctx.pluginManager.updateBundle=async()=>{
      if(fail==='unready') ready=false;
      if(fail==='revoked') allowed=false;
      if(fail==='error') f.result.result.error=true;
      if(fail==='rollback') f.result.restore={};
      if(fail==='conflict') f.result.to='1.1.0';
      if(fail==='wrong-target') f.result.result.target='other';
      if(fail==='wrong-bundle') f.result.result.bundle='other';
      if(fail==='wrong-version') f.result.result.version=from;
      return f.result;
    };
    const result=await f.runner.settings([],to,()=>allowed,{immediate:true});
    assert.equal(result.state,['unready','revoked'].includes(fail)?'restart-required':'failed',fail);
    assert.equal(count,0);
  }
});

test('work starting during the async activity check also blocks the update', async () => {
  const f = setup();
  let started = false;
  f.ctx.waterfall = async () => { started = true; return []; };
  f.ctx.agents.list = () => started ? [f.agent, { ...f.agent, id: 'new', status: 'running' }] : [f.agent];
  assert.equal((await f.runner.run()).state, 'busy');
  assert.equal(f.calls.length, 0);
});

test('a failed restart handoff keeps the restart requirement visible', async () => {
  const f = setup({ restart: async () => { throw new Error('unavailable'); } });
  f.result.result.application = 'restart-required';
  assert.equal((await f.runner.run()).state, 'restart-required');
});

test('settings detect the newest paired release on file installs without fetching or installing it',async()=>{
  const f=setup({release:null});
  Object.assign(f.bundle,{source:'file:/private/archive.tgz',update:undefined});
  f.ctx.pluginManager.listVersions=()=>assert.fail('file origins never contact a registry');
  const info=await f.runner.settings([from,'0.8.0-rc.9',to,'file:private','../10']);
  assert.deepEqual(info,{currentVersion:from,state:'manual',source:'file',latestFrom:'peer',latestVersion:to,peerCount:3});
  assert.equal((await f.runner.settings([])).peerCount,0);
  assert.equal((await f.runner.settings([to],to)).state,'manual');
  assert.equal(f.calls.length,0);
});

test('checking and confirming the exact registry release are separate from unattended updates',async()=>{
  const f=setup({release:null});
  const candidate={version:to,tags:['latest'],bundle:true,prerelease:false};
  const listed={status:'listed',installed:from,versions:[candidate],registry:null,omitted:0};
  candidate.version='0.9.0';
  f.result.to=candidate.version;
  f.ctx.pluginManager.listVersions=async()=>listed;
  const info=await f.runner.settings();
  assert.equal(info.latestVersion,'0.9.0');
  assert.equal(info.state,'available');
  assert.equal(info.latestFrom,'registry');
  assert.equal((await f.runner.run()).state,'unsupported');
  assert.equal((await f.runner.settings([],'1.0.0')).state,'failed');
  assert.equal(f.calls.length,0);
  assert.equal((await f.runner.settings([],info.latestVersion)).state,'applied');
  assert.equal(f.calls.length,1);
  assert.deepEqual(f.calls[0].slice(0,2),[name,'0.9.0']);
});

test('skip deprecated, incompatible and untagged candidates and never upgrade on errors',async()=>{
  const f=setup({release:null});
  const v={version:'1.0.0',tags:['latest'],bundle:true,prerelease:false};
  for(const change of [{tags:[]},{incompatible:{}},{deprecated:'withdrawn'},{bundle:false},{prerelease:true},{version:'1.0.0-rc.1'}]){
    f.ctx.pluginManager.listVersions=async()=>({status:'listed',installed:from,versions:[{...v,...change}],omitted:0});
    assert.notEqual((await f.runner.settings()).state,'available');
  }
  f.ctx.pluginManager.listVersions=async()=>{throw new Error('private path')};
  assert.equal((await f.runner.settings()).state,'failed');
  assert.equal(f.calls.length,0);
});

test('configured settings check preserves a local pin and respects activity and restart handoff',async()=>{
  const f=setup({restart:async()=>true});
  f.ctx.pluginManager.listVersions=()=>assert.fail('no lookup for a pin');
  assert.equal((await f.runner.settings(['8.0.0'])).latestVersion,to);
  f.agent.status='running';
  assert.equal((await f.runner.settings([],to)).state,'busy');
  assert.equal(f.calls.length,0);
  f.agent.status='idle';
  f.result.result.application='restart-required';
  assert.equal((await f.runner.settings([],to)).state,'restarting');
  assert.equal(f.calls.length,1);
});

test('notice authorization is checked again after lookup and activity checks before installation',async()=>{
  const f=setup({release:null});
  const latest='1.0.0';
  let authorized=true;
  f.ctx.pluginManager.listVersions=async()=>({status:'listed',installed:from,registry:'local',
    versions:[{version:latest,tags:['latest'],bundle:true,prerelease:false}]});
  f.ctx.waterfall=async()=>{authorized=false;return []};
  assert.equal((await f.runner.settings([],latest,()=>authorized)).state,'failed');
  assert.equal(f.calls.length,0);
});

test('package archives and local directory sources stay manual even with registry metadata',async()=>{
  for(const source of ['file:./archive.tgz','link:./source','./archive.tgz','../source','C:\\archive.tgz',
                        'dsh-session-hopper@file:../archive.tgz','/packages/local.tgz']){
    const f=setup({release:null});
    f.bundle.source=source;
    let fetches=0;
    f.ctx.pluginManager.listVersions=()=>{fetches++;throw Error('unexpected registry')};
    assert.equal((await f.runner.settings()).state,'manual',source);
    assert.equal(fetches,0);
    assert.equal(f.calls.length,0);
  }
});
