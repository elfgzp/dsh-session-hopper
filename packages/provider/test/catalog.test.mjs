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
