// Real relay, control sockets and session routing. Only the DSH hosts are in memory.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createRelayServer } from '../../server/src/server.mjs';
import { RelayClient } from '../src/relay.mjs';
import { createSessionAccess } from '../src/session-access.mjs';

const ids = ['alpha', 'bravo', 'charlie'];
const workspaceId = 'sample';
const sessionId = 'shared-id'; // Identical on purpose. Only the owner can distinguish the copies.
const secret = () => randomBytes(24).toString('hex');

async function waitFor(label, ready) {
  for (let i = 0; i < 500; i++) {
    if (ready()) return;
    await delay(10);
  }
  assert.fail('Timed out waiting for ' + label);
}

test('three devices over a loopback relay', { timeout: 30000 }, async t => {
  const clients = ids.map(id => ({ id, token: secret() }));
  const server = createRelayServer({
    host: '127.0.0.1', port: 0, clients, clientsFile: '', settingsFile: '',
    adminPassword: secret(), rotateDays: 0, tlsKey: '', tlsCert: '',
    allowInsecureSessionTest: true,
  });
  const { port } = await server.listen();
  const nodes = new Map();
  const deliveries = [];
  t.after(async () => {
    for (const node of nodes.values()) node.client.stop();
    await server.close();
  });

  function start(id) {
    const row = { id: sessionId, title: id, workspaceId };
    const host = {
      available: () => true,
      workspaces: async () => [{ id: workspaceId, name: id }],
      list: async () => [row],
      read: async () => ({ ...row, messages: [{ role: 'assistant', text: id }] }),
      create: async () => ({ ...row, id: 'created' }),
      send: async ({ sessionId, text }) => {
        deliveries.push([id, sessionId, text]);
        return { ok: true };
      },
    };
    const client = new RelayClient({
      serverUrl: 'ws://127.0.0.1:' + port, token: clients.find(c => c.id === id).token,
      identity: { version: '1.0.0' }, hooks: { allowInsecureSessionTest: true },
      onSessionRequest: request => access.receive(request),
    });
    const service = {
      peers: () => client.peers ?? { peers: [] },
      sessionPeers: () => client.sessionPeers(),
      requestSession: request => client.requestSession(request),
    };
    const access = createSessionAccess({ service, host: () => host });
    nodes.set(id, { client, call: access.call });
    client.start();
  }

  const peer = (from, to) => nodes.get(from).client.sessionPeers()?.peers.find(p => p.id === to);
  const connected = () => ids.every(from => ids.every(to => from === to || peer(from, to)?.mutual));
  const route = (from, target) => ({ target, instance: peer(from, target).instance });
  for (const id of ids) start(id);
  await waitFor('three control connections', () =>
    ids.every(id => nodes.get(id).client.sessionPeers()?.peers.length === 2));

  const controller = nodes.get('alpha');
  await assert.rejects(controller.call({ op: 'catalog', ...route('alpha', 'bravo') }), { code: 'DENIED' });
  for (const id of ids.slice(1)) {
    const issued = await controller.client.pairDevice({ op: 'generate' });
    assert.equal(issued.ok, true);
    const joined = await nodes.get(id).client.pairDevice({
      op: 'connect', target: 'alpha', code: issued.value.code,
    });
    assert.equal(joined.ok, true);
  }
  await waitFor('group membership', connected);

  for (const from of ids) for (const to of ids) {
    if (from === to) continue;
    await t.test(from + ' -> ' + to, async () => {
      const { call } = nodes.get(from);
      const target = (await call({ op: 'devices' })).peers.find(p => p.id === to);
      assert.ok(target.online && target.capable && target.mutual && !target.local);
      const dest = { target: target.id, instance: target.instance };
      const catalog = await call({ op: 'catalog', ...dest });
      assert.equal(catalog.workspaces[0].name, to);
      const page = await call({ op: 'list', ...dest, workspaceId, page: true });
      assert.deepEqual(page.items.map(r => [r.id, r.title]), [[sessionId, to]]);
      const view = await call({ op: 'read', ...dest, workspaceId, sessionId });
      assert.equal(view.messages[0].text, to);
      const before = deliveries.length;
      const created = await call({ op: 'create', ...dest, workspaceId, text: from, requestId: randomUUID() });
      const follow = { op: 'send', ...dest, workspaceId, sessionId, text: from, requestId: randomUUID() };
      await call(follow);
      await call(follow); // Only the in-memory fixture intentionally repeats a write.
      assert.deepEqual(deliveries.slice(before), [[to, created.id, from], [to, sessionId, from]]);
    });
  }

  await t.test('reconnect uses a new instance without replaying writes', async () => {
    const old = route('alpha', 'bravo');
    nodes.get('bravo').client.stop();
    await waitFor('disconnect', () => !peer('alpha', 'bravo'));
    start('bravo');
    await waitFor('reconnection', connected);
    const fresh = route('alpha', 'bravo');
    assert.notEqual(fresh.instance, old.instance);
    await assert.rejects(controller.call({ op: 'catalog', ...old }), { code: 'OFFLINE' });
    const view = await controller.call({ op: 'read', ...fresh, workspaceId, sessionId });
    assert.equal(view.messages[0].text, 'bravo');
    assert.equal(deliveries.length, 12);
  });
});
