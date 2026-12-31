// Short, profile-independent test selections. No production or deploy mode.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const plugin = (...names) => names.map(name => 'packages/plugin/test/' + name + '.test.mjs');
const groups = {
  devices: plugin('cross-device'),
  tabs: plugin('session-desk', 'session-bookmarks', 'workspace-list', 'native-selection', 'startup-preload', 'local-recovery', 'native-pane'),
  native: [
    ...plugin('native-child', 'native-source', 'native-target', 'native-warm', 'native-pane', 'native-single-reply'),
    'packages/server/test/native.test.mjs',
  ],
  restart: [
    ...plugin('mobile-settings', 'permissions', 'peer-notice', 'update-runner'),
    'installer/test/managed-restart.test.mjs',
  ],
};

const [mode = 'devices', ...extra] = process.argv.slice(2);
const files = mode === 'all' ? Object.values(groups).flat() :
  Object.hasOwn(groups, mode) ? groups[mode] : null;
if (!files || extra.length) {
  console.log('Usage: node scripts/smoke.mjs [devices|tabs|native|restart|all]');
  console.log('Default: devices (loopback only). Native tests require OpenSSL.');
  process.exitCode = mode === '--help' && !extra.length ? 0 : 2;
} else {
  // The server reads defaults at import time. Never let local deployment
  // paths or registration settings leak into a test worker.
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([key]) => !/^(RELAY_|DSH_)/i.test(key)));
  const run = spawnSync(process.execPath, [
    '--test', '--test-timeout=60000', ...files,
  ], { cwd: fileURLToPath(new URL('../', import.meta.url)), env, stdio: 'inherit' });
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
}
