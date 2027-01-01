import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import WebSocket from 'ws';
import { createRelayServer } from '../../server/src/server.mjs';
import { createSharedModelBridge } from '../../provider/src/index.mjs';
import { RelayClient } from '../src/relay.mjs';

const model = 'fixture-model';
async function waitFor(fn) {
  const deadline = Date.now() + 7_000;
  do {
    const result = await fn();
    if (result) return result;
    await delay(25);
  } while (Date.now() < deadline);
  assert.fail('Fixture did not converge');
}

function harness(id, account, { hang = false } = {}) {
  const calls = [];
  let adapter, cancelled = 0;
  const source = 'fixture-upstream';
  return {
    get adapter() { return adapter; },
    get cancelled() { return cancelled; },
    calls,
    identity: () => ({ source, account }),
    scope: {
      llm: {
        listProviders: () => account ? [{ id: `local-${id}` }] : [],
        listModels: async () => [{ id: model, name: 'Test model' }],
        resolveModelInfo: async () => ({ context: { contextWindow: 8000 } }),
        registerAdapter: (names, value) => {
          assert.deepEqual(names, ['hopper-shared']);
          adapter = value;
          return () => { adapter = null; };
        },
        prepareCall: async config => ({
          config,
          async *stream(options) {
            calls.push(options);
            yield { type: 'block-start', index: 0, blockType: 'text' };
            yield { type: 'text-delta', index: 0, text: id };
            if (hang) {
              try { await delay(20_000, null, { signal: options.signal }); }
              finally { if (options.signal.aborted) cancelled++; }
            }
            yield { type: 'block-end', index: 0, block: { type: 'text', text: id } };
            yield { type: 'usage', usage: { inputTokens: 1, outputTokens: 1 } };
            yield { type: 'finish', reason: { kind: 'stop' }, replayState: { private: true } };
          },
        }),
      },
    },
  };
}

test('opt-in relay pool streams through the owning machine, deduplicates accounts and clears offline candidates', async t => {
  const clients = ['reader','alpha','backup','other','outside'].map(id => ({
    id, token: randomBytes(24).toString('hex'),
  }));
  const relay = createRelayServer({
    host: '127.0.0.1', port: 0, allowInsecureSessionTest: true, clients,
    modelPoolClients: 'reader,alpha,backup,other', adminPassword: 'synthetic-only', rotateDays: 0,
    tlsCert: '', tlsKey: '',
  });
  const { port } = await relay.listen();
  const nodes = [];
  const base = 'ws://127.0.0.1:' + port;
  t.after(async () => {
    for (const { client, dispose } of nodes) { client.stop(); dispose(); }
    await relay.close();
  });
  function connect(id, account, options) {
    const fixture = harness(id, account, options);
    const bridge = createSharedModelBridge({ open: p => client.openModel(p) });
    const client = new RelayClient({
      serverUrl: base, token: clients.find(c => c.id === id).token, proxyPort: 1,
      onSessionRequest: async () => ({ ok: false, code: 'NOT_SUPPORTED' }), models: bridge,
      hooks: { allowInsecureSessionTest: true },
    });
    const dispose = bridge.attach(fixture.scope, { resolveIdentity: fixture.identity, intervalMs: 250 });
    nodes.push({ client, dispose });
    client.start();
    return { client, fixture };
  }
  const reader = connect('reader');
  const alpha = connect('alpha', 'same-account', { hang: true });
  const backup = connect('backup', 'same-account');
  const other = connect('other', 'different-account');
  const outside = connect('outside', 'outside-account');

  const selection = async () => await reader.fixture.adapter?.listModels();
  const results = await waitFor(async () => {
    const models = await selection();
    return models?.length === 2 && models;
  });
  const merged = results.find(row => row.name.includes('alpha / backup'));
  assert.ok(merged);
  assert.equal(merged.description, 'local-alpha / local-backup (fixture-model)');
  assert.equal(merged.badge?.text?.en, 'Account verified');
  assert.ok(results.some(row => row.name.endsWith('other')));
  assert.equal(outside.client.modelPeers(), null);
  assert.equal(outside.fixture.adapter, undefined);

  const { instance } = outside.client.sessionPeers();
  const forbidden = new WebSocket(base + '/__relay/model', { headers: {
    'x-relay-token': clients.find(c => c.id === 'outside').token,
    'x-relay-instance': instance, 'x-relay-target': 'alpha',
    'x-relay-target-instance': alpha.client.modelPeers().instance,
  } });
  const status = await new Promise((resolve, reject) => {
    forbidden.once('unexpected-response', (_, res) => { res.resume(); resolve(res.statusCode); });
    forbidden.once('error', reject);
  });
  assert.equal(status, 403);

  const controller = new AbortController();
  const parameters = {
    provider: 'hopper-shared', model: merged.id, signal: controller.signal,
    messages: [{ role: 'user', content: [{ type: 'text', text: 'fixture' }], source: { private: 'do-not-forward' } }],
    tools: [{ name: 'sample', description: 'Sample tool', parameters: { type: 'object' } }],
    sessionId: 'private-session', apiKey: 'not-a-model-field',
  };
  const chunks = [];
  for await (const chunk of reader.fixture.adapter.stream(parameters)) {
    chunks.push(chunk);
    if (chunk.type === 'text-delta') controller.abort();
  }
  assert.equal(chunks.find(c => c.type === 'text-delta').text, 'alpha');
  await waitFor(() => alpha.fixture.cancelled === 1);
  assert.equal(alpha.fixture.calls.length, 1);
  assert.equal(alpha.fixture.calls[0].sessionId, undefined);
  assert.equal(alpha.fixture.calls[0].apiKey, undefined);
  assert.equal(alpha.fixture.calls[0].messages[0].source.private, undefined);
  assert.equal(alpha.fixture.calls[0].tools[0].name, 'sample');
  assert.equal(backup.fixture.calls.length, 0);
  assert.equal(other.fixture.calls.length, 0);

  alpha.client.stop();
  await waitFor(async () => (await selection())?.some(row => row.id === merged.id && row.name.endsWith('backup')));
  const retried = [];
  for await (const chunk of reader.fixture.adapter.stream({ ...parameters, signal: undefined })) retried.push(chunk);
  assert.equal(retried.find(c => c.type === 'text-delta').text, 'backup');
  assert.deepEqual(retried.at(-2).usage, { inputTokens: 1, outputTokens: 1 });
  assert.deepEqual(retried.at(-1), { type: 'finish', reason: { kind: 'stop' } });
});

test('a designated manager can preview, persist and undo a manual account merge for the pool', async t => {
  const { mkdtemp, readFile, rm, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'hopper-model-merges-'));
  const file = join(dir, 'clients.json');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const clients = ['manager', 'alpha', 'backup'].map(id => ({
    id, registration: randomBytes(16).toString('hex'), token: randomBytes(24).toString('hex'),
  }));
  await writeFile(file, JSON.stringify({ clients }));
  const options = { host: '127.0.0.1', port: 0, allowInsecureSessionTest: true, clientsFile: file,
    modelPoolClients: '*', modelPoolManagers: clients[0].registration, adminPassword: 'synthetic-only',
    rotateDays: 0, tlsCert: '', tlsKey: '' };
  let relay = createRelayServer(options);
  const nodes = [];
  t.after(async () => {
    for (const n of nodes) { n.client.stop(); n.dispose(); }
    await relay.close();
  });
  let port = (await relay.listen()).port;

  function connect(id, shares = true) {
    const fixture = harness(id, shares ? 'configured' : null);
    const bridge = createSharedModelBridge({ open: p => client.openModel(p),
      writeMerges: request => client.updateModelMerges(request) });
    const client = new RelayClient({
      serverUrl: 'ws://127.0.0.1:' + port, token: clients.find(c => c.id === id).token, proxyPort: 1,
      onSessionRequest: async () => ({ ok: false, code: 'NOT_SUPPORTED' }), models: bridge,
      hooks: { allowInsecureSessionTest: true },
    });
    const dispose = bridge.attach(fixture.scope, { resolveIdentity: () => ({ source: 'fixture-upstream' }), intervalMs: 250 });
    const n = { client, dispose, bridge, fixture };
    nodes.push(n);
    client.start();
    return n;
  }

  const manager = connect('manager', false);
  const alpha = connect('alpha');
  connect('backup');
  const list = node => node.fixture.adapter?.listModels();
  const before = await waitFor(async () => {
    const rows = await list(manager);
    return rows?.length === 2 && rows;
  });
  const forbidden = new Promise(resolve => {
    const nonce = randomBytes(16).toString('hex');
    function receive(raw) {
      const msg = JSON.parse(String(raw));
      if (msg.type === 'session-model-merge-result' && msg.nonce === nonce) {
        alpha.client.ctl.off('message', receive);
        resolve(msg.result);
      }
    }
    alpha.client.ctl.on('message', receive);
    alpha.client.ctl.send(JSON.stringify({ type: 'session-model-merge', nonce, request: { op: 'merge' } }));
  });
  assert.deepEqual(await forbidden, { ok: false, code: 'FORBIDDEN' });
  const { routes } = await manager.bridge.manage({ op: 'list' });
  assert.equal(routes.length, 2);
  assert.equal(routes[0].account, undefined);
  const groups = [routes.map(row => row.id)];
  const plan = await manager.bridge.manage({ op: 'preview', groups });
  assert.deepEqual([plan.before, plan.after, plan.rules.length], [2, 1, 1]);
  await assert.rejects(manager.bridge.manage({ op: 'apply', groups, preview: 'outdated' }),
    { code: 'STALE_PREVIEW' });
  await manager.bridge.manage({ op: 'apply', groups, preview: plan.preview });
  const merged = await waitFor(async () => {
    const rows = await list(alpha);
    return rows?.length === 1 && rows[0];
  });
  assert.equal(merged.badge.text.en, 'Account confirmed manually');
  assert.equal(JSON.parse(await readFile(file, 'utf8')).modelMerges.length, 1);
  for (const model of before) {
    const chunks = [];
    for await (const chunk of manager.fixture.adapter.stream({ provider: 'hopper-shared',
      model: model.id, messages: [{ role: 'user', content: [{ type: 'text', text: 'fixture' }] }] })) chunks.push(chunk);
    assert.equal(chunks.at(-1).reason.kind, 'stop');
    assert.ok(model.name.endsWith(chunks.find(c => c.type === 'text-delta').text));
  }
  for (const n of nodes.splice(0)) { n.client.stop(); n.dispose(); }
  await relay.close();
  relay = createRelayServer(options);
  port = (await relay.listen()).port;
  const rebooted = connect('manager', false);
  connect('alpha');
  connect('backup');
  await waitFor(async () => (await list(rebooted))?.[0]?.id === merged.id);
  const state = await rebooted.bridge.manage({ op: 'list' });
  await rebooted.bridge.manage({ op: 'undo', revision: state.revision, rules: plan.rules.map(r => r.id) });
  await waitFor(async () => (await list(rebooted))?.length === 2);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).modelMerges.length, 0);
});
