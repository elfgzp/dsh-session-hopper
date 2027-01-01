import assert from 'node:assert/strict';
import test from 'node:test';
import { groupPickerModels, pickModelSelection, rememberModelChoice, variantLabels } from '../client/shared-model-choices.js';

const make = (id, name, description, extra = {}) => ({ id, name, description, ...extra });
const local = make('local-a', 'Acme 1 · here', 'alpha', { reasoning: { defaultEffort: 'medium' } });
const remote = make('remote-a', 'Acme 1 · node-a', 'beta');
const remoteB = make('remote-b', 'Acme 1 · node-a', 'gamma');

test('folds matching display names but retains each exact provider and source', () => {
  const catalog = [
    { id: 'another-provider', models: [make('foreign', 'Acme 1 · node-a')] },
    { id: 'hopper-shared', models: [remote, local, remoteB, make('suffix', 'Acme · special · node-b')] },
  ];
  const groups = groupPickerModels(catalog, { self: 'here' });
  assert.equal(groups.length, 2);
  assert.deepEqual(groups.find(g => g.label === 'Acme 1').variants.map(v => [v.id, v.devices, v.source, v.local]), [
    ['local-a', 'here', 'alpha', true],
    ['remote-a', 'node-a', 'beta', false],
    ['remote-b', 'node-a', 'gamma', false],
  ]);
  assert.ok(groups.some(g => g.label === 'Acme · special'));
});

test('prioritizes current and last successful choices within the display group', () => {
  const catalog = [{ id: 'hopper-shared', models: [remote, local, remoteB] }];
  const remembered = rememberModelChoice([], 'here', 'Acme 1', remoteB.id);
  const options = { self: 'here', remembered };
  assert.deepEqual(groupPickerModels(catalog, options)[0].variants.map(v => v.id), ['local-a', 'remote-b', 'remote-a']);
  assert.equal(groupPickerModels(catalog, { ...options, current: { provider: 'hopper-shared', model: remote.id } })[0].variants[0].id, remote.id);
  assert.equal(groupPickerModels(catalog, { ...options, self: 'elsewhere' })[0].variants[0].id, remote.id);
});

test('searches model names and device or source names without revealing unrelated routes', () => {
  const catalog = [{ id: 'hopper-shared', models: [remote, local, remoteB] }];
  assert.deepEqual(groupPickerModels(catalog, { query: 'GAMMA' })[0].variants.map(v => v.id), [remoteB.id]);
  assert.equal(groupPickerModels(catalog, { query: 'node-a' })[0].variants.length, 2);
  assert.equal(groupPickerModels(catalog, { query: 'acme 1' })[0].variants.length, 3);
  assert.deepEqual(groupPickerModels(catalog, { query: 'absent' }), []);
});

test('matches every device and distinguishes underlying models within one source', () => {
  const group = [{ id: 'hopper-shared', models: [
    make('a', 'Same name · one / two / three / four', 'provider (upstream-v1)'),
    make('b', 'Same name · four', 'provider (upstream-v2)'),
  ] }];
  assert.deepEqual(groupPickerModels(group, { self: 'three', query: 'four' })[0].variants.map(
    v => [v.id, v.local, v.source],
  ), [['a', true, 'provider (upstream-v1)'], ['b', false, 'provider (upstream-v2)']]);
  assert.equal(groupPickerModels(group, { query: 'upstream-v2' })[0].variants[0].id, 'b');
});

test('keeps the exact stored model and effort, and ignores stale rows', () => {
  const catalog = [{ id: 'hopper-shared', models: [remote, local] }];
  assert.deepEqual(pickModelSelection(catalog, local.id), { provider: 'hopper-shared', model: local.id, reasoningEffort: 'medium' });
  const existing = { provider: 'hopper-shared', model: local.id, reasoningEffort: 'high' };
  assert.deepEqual(pickModelSelection(catalog, local.id, existing), existing);
  assert.equal(pickModelSelection(catalog, remoteB.id), null);
});

test('a manual account projection is a single direct choice and shows the confirmation type', () => {
  const item = make('manual-a', 'Acme 1 · here / node-a', 'alpha (upstream-id)', {
    badge: { text: { en: 'Account confirmed manually' }, tone: 'neutral' },
  });
  const catalog = [{ id: 'hopper-shared', models: [item] }];
  const [group] = groupPickerModels(catalog, { self: 'here' });
  const [variant] = group.variants;
  assert.equal(group.variants.length, 1);
  assert.equal(variant.manual, true);
  assert.equal(variant.verified, false);
  assert.deepEqual(pickModelSelection(catalog, variant.id), { provider: 'hopper-shared', model: 'manual-a' });
});

test('expanded choices show only the information needed to tell them apart', () => {
  const catalog = [{ id: 'hopper-shared', models: [
    make('one', 'Acme 1 · node-a', 'alpha (v1)'),
    make('two', 'Acme 1 · node-b', 'alpha (v1)'),
    make('three', 'Acme 1 · node-a', 'beta (v1)'),
  ] }];
  const [group] = groupPickerModels(catalog);
  assert.deepEqual(variantLabels(group.variants, n => `Option ${n}`), [
    'node-a', 'node-b', 'beta (v1)',
  ]);
  const twins = [{ devices: 'same', source: 'alpha (v1)' }, { devices: 'same', source: 'alpha (v1)' }];
  assert.deepEqual(variantLabels(twins, n => `Option ${n}`), [
    'same · Option 1', 'same · Option 2',
  ]);
});
