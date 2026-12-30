import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { activateJoin, nativeForProfile } from '../src/setup.mjs';
import { apply } from '../src/index.js';

const url = 'https://relay.example:8443';

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'hopper-setup-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const dir = join(home, 'dsh-relay');
  mkdirSync(dir);
  const profileDir = join(home, 'profiles', 'web');
  const desktop = join(home, 'profiles', 'desktop');
  const calls = [];
  const options = { home, profileDir, url, service: { async enroll(...args) { calls.push(args); } } };
  const marker = join(dir, 'setup-request.json');
  const settings = (extra = {}) => writeFileSync(join(dir, 'settings.json'),
    JSON.stringify({ relayUrl: url, setupProfile: 'web', ...extra }));
  const request = (extra = {}) => writeFileSync(marker,
    JSON.stringify({ url, expires: Date.now() + 60000, ...extra }));
  return { home, dir, desktop, profileDir, marker, options, calls, settings, request };
}

test('native views default to the exact profile created by setup, with explicit choices preserved', t => {
  const { home, profileDir, desktop, settings } = fixture(t);
  assert.equal(nativeForProfile(home, profileDir), false);
  settings();
  assert.equal(nativeForProfile(home, profileDir), true);
  assert.equal(nativeForProfile(home, desktop), false);
  assert.equal(nativeForProfile(home, profileDir, false), false);
  assert.equal(nativeForProfile(home, desktop, true), true);
  assert.equal(nativeForProfile(home, undefined), false);
  settings({ setupProfile: 'desktop' });
  assert.equal(nativeForProfile(home, desktop), true);
  settings({ setupProfile: '../profiles/web' });
  assert.equal(nativeForProfile(home, profileDir), false);
  settings({ setupProfile: undefined });
  assert.equal(nativeForProfile(home, profileDir), false);
});

test('only the intended profile submits one redacted request, including concurrent starts', async t => {
  const { desktop, marker, dir, calls, options, settings, request } = fixture(t);
  settings();
  request();
  await activateJoin({ ...options, profileDir: desktop });
  assert.ok(existsSync(marker));
  await Promise.all([activateJoin(options), activateJoin(options)]);
  await activateJoin(options);
  assert.deepEqual(calls, [[url, '', { onlyIfUnconfigured: true }]]);
  assert.deepEqual(readdirSync(dir), ['settings.json']);
});

test('expired, redirected, non-HTTPS and previously authorized requests cannot enroll', async t => {
  const { calls, options, settings, request, marker } = fixture(t);
  for (const address of ['http://relay.example', 'https://relay.example/path', 'https://user@relay.example']) {
    settings({ relayUrl: address });
    request({ url: address });
    await activateJoin({ ...options, url: address });
  }
  settings();
  for (const extra of [{ url: 'https://other.example' }, { expires: Date.now() - 1 }, { expires: 'later' }]) {
    request(extra);
    await activateJoin(options);
    assert.equal(existsSync(marker), false);
  }
  settings({ relayUrl: 'https://changed.example' });
  request();
  await activateJoin(options);
  settings({ relayToken: 'existing' });
  request();
  await activateJoin(options);
  assert.equal(existsSync(marker), false);
  assert.deepEqual(calls, []);
});

test('startup restores first and contains enrollment errors without logging sensitive details', async t => {
  const { home, profileDir, settings, request, marker } = fixture(t);
  const previous = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  t.after(() => {
    if (previous === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previous;
  });
  settings();
  request();
  const events = [];
  const service = {
    async startProxy() { return { port: 1 }; },
    async restoreIfNeeded() { events.push('restore'); },
    async enroll() { events.push('submit'); throw Error('sensitive details'); },
    async dispose() {},
  };
  const ctx = {
    get(name) { if (name === 'profileContext') return { dir: profileDir }; },
    webServer: { port: 1, register() {} },
    logger: () => ({ info() {}, warn(message) { events.push(message); }, error() { events.push('failed'); } }),
    effect(fn) { t.after(fn()); },
  };
  apply(ctx, {}, { home, service });
  await setImmediate();
  assert.deepEqual(events, ['restore', 'submit', 'dsh-session-hopper: open settings to retry enrollment']);
  assert.equal(existsSync(marker), false);
});
