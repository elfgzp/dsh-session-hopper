import { randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, renameSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

function matchesProfile(home, dir, profile) {
  return (profile === 'web' || profile === 'desktop') && dir === join(home, 'profiles', profile);
}

function settings(home) {
  return JSON.parse(readFileSync(join(home, 'dsh-relay', 'settings.json'), 'utf8'));
}

// Only a newly created profile has a setupProfile marker. An explicit local
// choice, including false, takes precedence on every launch.
export function nativeForProfile(home, profileDir, configured) {
  if (configured !== undefined) return configured === true;
  if (!home || !profileDir) return false;
  try { return matchesProfile(home, profileDir, settings(home).setupProfile); }
  catch { return false; }
}

export async function activateJoin({ home, profileDir, service, url }) {
  const file = join(home, 'dsh-relay', 'setup-request.json');
  if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) return;
  const local = settings(home);
  // Multiple profiles may share one DSH_HOME. Leave a sibling's request alone.
  if (local.setupProfile !== undefined && !matchesProfile(home, profileDir, local.setupProfile)) return;

  const claim = file + '.claimed.' + randomUUID();
  try { renameSync(file, claim); }
  catch (error) {
    if (error.code === 'ENOENT') return; // Another process claimed the same request.
    throw error;
  }
  let request;
  try {
    const stat = lstatSync(claim);
    if (!stat.isFile() || stat.size > 4096) return;
    request = JSON.parse(readFileSync(claim, 'utf8'));
  } finally {
    unlinkSync(claim);
  }
  if (local.relayToken || !url || url !== local.relayUrl || request?.url !== url ||
      !Number.isSafeInteger(request.expires) || request.expires <= Date.now()) return;
  const relay = new URL(url);
  if (relay.protocol !== 'https:' || (url !== relay.origin && url !== relay.origin + '/')) return;

  // The service checks again at submission and before persisting an approval.
  await service.enroll(url, '', { onlyIfUnconfigured: true });
}
