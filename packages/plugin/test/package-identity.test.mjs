import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { name as hostName } from '../lib/index.js';
import { RELAY_RPC_CHANNEL } from '../client/api.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const manifest = JSON.parse(read('package.json'));

test('the package, desktop patch, host and web loader use one independent plugin identity', () => {
  assert.notEqual(manifest.name, 'dsh-relay');
  assert.equal(hostName, manifest.name);
  const patch = read('cordis.patch.yml');
  assert.ok(patch.includes('- id: ' + manifest.name + '\n'));
  assert.ok(patch.includes("name: '" + manifest.name + "'"));
  let registered;
  runInNewContext(read('client/client.js'), {
    window: { __ModuleLoader__: { load: entry => { registered = entry.id; } } },
  });
  assert.equal(registered, manifest.name);
  assert.equal(manifest.homepage, 'https://github.com/elfgzp/' + manifest.name + '#readme');
  assert.equal(RELAY_RPC_CHANNEL, '/dsh-relay');
});
