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
