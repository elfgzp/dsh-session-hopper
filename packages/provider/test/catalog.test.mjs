import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupModels } from '../src/catalog.mjs';

const entry = (provider, model, source, account) => ({ provider, model, source, account });
const peer = (id, catalog) => ({ id, instance: id.repeat(32), catalog });

test('same verified source, model and account have a stable id and retain every route', () => {
  const a = peer('a', [entry('alpha', 'demo-v1', 'vendor-main', 'acct-1')]);
  const b = peer('b', [entry('beta', 'demo-v1', 'vendor-main', 'acct-1')]);
  const unique = groupModels([a, b]);
  assert.equal(unique.size, 1);
  const [{ id, routes }] = unique.values();
  assert.deepEqual(routes.map(route => route.id), ['a', 'b']);
  assert.deepEqual([...groupModels([b]).keys()], [id]);
  assert.deepEqual([...groupModels([b, a]).keys()], [id]);
});

test('different or missing identity never collapses distinct routes', () => {
  const group = groupModels([
    peer('a', [entry('alpha', 'demo', 'vendor-main', 'acct-1')]),
    peer('b', [entry('beta', 'demo', 'vendor-main', 'acct-2')]),
    peer('c', [entry('gamma', 'demo', 'vendor-mirror', 'acct-1')]),
    peer('d', [entry('alpha', 'demo', 'vendor-main')]),
    peer('e', [entry('alpha', 'demo', 'vendor-main')]),
    peer('f', [entry('alpha', 'demo', null, 'acct-1')]),
  ]);
  assert.equal(group.size, 6);
});

test('manual declarations merge exact routes and stay stable across offline devices', async () => {
  const { planModelMerges } = await import('../src/model-management.mjs');
  const a = { ...peer('a', [entry('alpha', 'demo', 'vendor-main')]), registration: 'a'.repeat(32) };
  const b = { ...peer('b', [entry('beta', 'demo', 'vendor-main')]), registration: 'b'.repeat(32) };
  const c = { ...peer('c', [entry('gamma', 'demo', 'vendor-mirror')]), registration: 'c'.repeat(32) };
  const d = { ...peer('d', [entry('alpha', 'demo', 'vendor-main', 'changed-account')]), registration: 'a'.repeat(32) };
  const { add, skipped } = planModelMerges([a, b, c], [], { all: true });
  assert.equal(add.length, 1);
  assert.equal(skipped.length, 0);
  const groups = groupModels([a, b, c], '', add);
  assert.equal(groups.size, 2);
  const merged = [...groups.values()].find(g => g.manual);
  assert.deepEqual(merged.routes.map(r => r.id), ['a', 'b']);
  assert.equal(merged.verified, false);
  assert.equal(groupModels([b], '', add).get(merged.id).routes.length, 1);
  const changed = groupModels([d, b, c], '', add);
  assert.equal(changed.size, 3);
  assert.deepEqual(changed.get(merged.id).routes.map(r => r.id), ['b']);
});

test('bulk keeps an unknown source and conflicting accounts separate, while explicit confirmations link exact routes', async () => {
  const { planModelMerges, listModelMergeRoutes } = await import('../src/model-management.mjs');
  const make = (id, rows) => ({ ...peer(id, rows), registration: id.repeat(32) });
  const a = make('a', [entry('alpha', 'unknown'), entry('alpha', 'demo', 'vendor-main', 'account-a')]);
  const b = make('b', [entry('alpha', 'unknown'), entry('alpha', 'demo', 'vendor-main')]);
  const c = make('c', [entry('alpha', 'demo', 'vendor-main', 'account-b')]);
  const d = make('d', [entry('alpha', 'demo', 'different-source')]);
  const catalog = [a, b, c, d];
  const bulk = planModelMerges(catalog, [], { all: true });
  assert.equal(bulk.add.length, 0);
  assert.deepEqual(bulk.skipped.map(row => row.reason).sort(), ['DIFFERENT_ACCOUNTS', 'SOURCE_UNKNOWN']);
  const { routes } = listModelMergeRoutes(catalog, []);
  const key = (device, model) => routes.find(row => row.device === device && row.model === model).id;
  const first = planModelMerges(catalog, [], { groups: [[key('a', 'demo'), key('b', 'demo')]] });
  for (const [device, model, code] of [
    ['c', 'demo', 'DIFFERENT_ACCOUNTS'], ['d', 'demo', 'DIFFERENT_SOURCES'], ['b', 'unknown', 'DIFFERENT_MODELS'],
  ]) {
    assert.throws(() => planModelMerges(catalog, first.add, {
      groups: [[key('b', 'demo'), key(device, model)]],
    }), { code });
  }
  assert.equal(planModelMerges(catalog, [], { groups: [[key('a', 'unknown'), key('b', 'unknown')]] }).after,
    bulk.before - 1);
});
