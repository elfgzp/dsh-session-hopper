import { randomUUID } from 'node:crypto';

// Accept only exact releases, including numbered pre-releases. The DSH manager
// independently validates semver and checks the actual installed origin.
function parse(version) {
  if (typeof version !== 'string' || version.length > 128) return;
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(version);
  if (!match) return;
  const parts = [...match.slice(1, 4), ...(match[4]?.split('.') ?? [])];
  if (parts.some(p => /^0\d+$/.test(p))) return;
  return parts.map(p => /^\d+$/.test(p) ? BigInt(p) : p);
}

function newer(next, current) {
  for (let i = 0; i < Math.max(next.length, current.length); i++) {
    const a = next[i], b = current[i];
    if (a === b) continue;
    if (a === undefined) return i === 3;
    if (b === undefined) return i !== 3;
    if (typeof a !== typeof b) return typeof a === 'string';
    return a > b;
  }
  return false;
}

// Conservative subset of DSH's pinnedGitOrigin. Keep the transport, repository
// and optional package directory identical. No branch, alias or extra options.
function gitOrigin(spec) {
  if (typeof spec !== 'string' || spec.length > 1024) return;
  const m = /^((?:(?:github|gitlab|bitbucket):|git\+https:\/\/|git\+ssh:\/\/git@)[\w.-]+(?:\/[\w.-]+)+)#[a-fA-F0-9]{40}(?:&path:([\w.-]+(?:\/[\w.-]+)*))?$/.exec(spec);
  if (!m || /(?:^|[/:])\.{1,2}(?:\/|$)/.test(spec)) return;
  return m[1] + '#' + (m[2] || '');
}

async function idle(ctx) {
  try {
    const roster = ctx.get?.('agents') ?? ctx.agents;
    const agents = roster.list();
    const jobs = ctx.get?.('jobs') ?? ctx.jobs;
    if (typeof ctx.waterfall !== 'function' || !Array.isArray(agents)) return false;
    for (const agent of agents) {
      const activity = await ctx.waterfall('workspace/session-activity', { sessionId: agent.id }, async () => []);
      if (!Array.isArray(activity) || activity.length) return false;
    }
    const checked = new Set(agents.map(a => a.id));
    const latest = roster.list();
    if (latest.length !== checked.size || latest.some(a => !checked.has(a.id))) return false;
    if (latest.some(a => a.status === 'running' || a.inbox.nextTurn.length || a.inbox.nextStep.length)) return false;
    return [undefined, ...agents].every(a => !jobs.list(a?.id).some(j => j.status === 'running' || j.status === 'stopping'));
  } catch {
    return false;
  }
}

export function createUpdateRunner(ctx, { name = 'dsh-session-hopper', currentVersion, release, restart } = {}) {
  // A raw run() is pin-only. The notice queue uses settings() to resolve a
  // compatible release locally, then checks that exact version again on approval.
  const version = release?.version;
  const spec = release?.spec;
  const unsupported = Object.freeze({ state: 'unsupported' });
  let running = false, restarting = false;
  async function canRestart() {
    try {
      return typeof restart==='function' && (typeof restart.ready!=='function' || await restart.ready()===true);
    } catch { return false; }
  }
  async function handoff(version,authorized,immediate) {
    const pending={state:'restart-required',version};
    try {
      if (!await canRestart() || (!immediate && !await idle(ctx))) return pending;
      // Installation may have stopped the plugin or revoked access. Resolve
      // consent again after any asynchronous host capability checks.
      if ((immediate || authorized) && authorized?.()!==true) return pending;
      if (await restart()===true) {
        restarting=true;
        return {state:'restarting',version};
      }
    } catch { /* The update is installed, but the host did not confirm restart. */ }
    return pending;
  }
  function editable(bundle) {
    return bundle?.installed && bundle.enabled && bundle.availability==='profile' &&
      !bundle.error && !bundle.readOnlyReason && !bundle.official;
  }
  async function check(manager,version) {
    const next = parse(version), current = parse(currentVersion);
    if (!next || !current || typeof manager?.listBundles !== 'function' ||
        typeof manager.updateBundle !== 'function') return unsupported;
    if (!newer(next, current)) return { state: 'current', version: currentVersion };
    const rows = await manager.listBundles({ names: [name] });
    const bundle = rows.find(b => b.name === name);
    if (!editable(bundle) || bundle.version !== currentVersion) return unsupported;
    if (bundle.update === 'registry') {
      if (spec !== undefined || !bundle.source?.startsWith(name + '@') ||
          !/^[~^]?[0-9A-Za-z][0-9A-Za-z.-]*$/.test(bundle.source.slice(name.length + 1))) return unsupported;
    } else if (bundle.update === 'git') {
      if (!gitOrigin(spec) || gitOrigin(spec) !== gitOrigin(bundle.source) || bundle.source === spec) return unsupported;
    } else return unsupported;
    return { state: 'available', version };
  }

  async function execute(apply,version,registry,authorized,immediate=false) {
    if (running || restarting) return { state: 'busy' };
    if (apply) running = true;
    try {
      const manager = ctx.get?.('pluginManager') ?? ctx.pluginManager;
      const status = await check(manager,version);
      if (status.state !== 'available') return status;
      if (immediate) {
        if (!await canRestart()) return unsupported;
      } else if (!await idle(ctx)) return { state: 'busy', version };
      if (!apply) return status;
      // Listing releases and waiting on activity can outlive the pairing,
      // the request or local consent. Recheck immediately before writing.
      if ((immediate || authorized) && authorized?.()!==true) return { state: 'failed' };
      const receipt = await manager.updateBundle(name, version, {
        requestId: randomUUID(), ...(spec === undefined ? {} : { spec }),
        ...(registry===undefined?{}:{registry}),
      });
      const result = receipt?.result;
      if (receipt?.from !== currentVersion || receipt.to !== version || receipt.step !== 'install' ||
          receipt.restore || result?.changed !== true || result.error || result.enabled === false ||
          (result.target!==undefined && result.target!==name) ||
          (result.bundle!==undefined && result.bundle!==name) ||
          (result.version!==undefined && result.version!==version) ||
          !['install', 'enable'].includes(result.stage)) return { state: 'failed' };
      if (!['applied','restart-required'].includes(result.application)) return { state: 'failed' };
      if (result.application==='applied' && !immediate) return { state: 'applied', version };
      return await handoff(version,authorized,immediate);
    } catch {
      return { state: 'failed' };
    } finally {
      if (apply) running = false;
    }
  }
  // expectedVersion is an optimistic check against the version displayed by
  // Settings. It must never supply the package/version to updateBundle.
  async function settings(peers=[],expectedVersion,authorized,options={}) {
    const info={currentVersion,source:'unknown'};
    const immediate=options.immediate===true;
    const current=parse(currentVersion);
    if(!current)return {...info,state:'unsupported'};
    try {
      const manager=ctx.get?.('pluginManager') ?? ctx.pluginManager;
      const rows=await manager?.listBundles?.({names:[name]});
      const bundle=rows?.find(b=>b.name===name);
      const file=/^(?:[^@]+@)?(?:file:|link:|\.\.?[\\/]|\/|[A-Za-z]:[\\/])/.test(bundle?.source||'');
      if(file)info.source='file';
      else if(['git','registry'].includes(bundle?.update))info.source=bundle.update;
      if (parse(bundle?.version) && newer(parse(bundle.version),current)) {
        if (immediate) {
          if (!editable(bundle) || !await canRestart()) return {...info,state:'unsupported'};
          if (running || restarting) return {...info,state:'busy'};
          if (expectedVersion===undefined)
            return {...info,state:'available',latestVersion:bundle.version,restartOnly:true};
          if (expectedVersion!==bundle.version || options.restartOnly!==true || authorized?.()!==true)
            return {...info,state:'failed'};
          running=true;
          try {
            const result=await handoff(bundle.version,authorized,true);
            return {...info,state:result.state,latestVersion:bundle.version};
          } finally {running=false;}
        }
        return {...info,state:'restart-required',latestVersion:bundle.version};
      }
      // Approval to restart a staged version is not approval to reinstall it.
      if (options.restartOnly===true) return {...info,state:'failed'};
      if (file || (!release && info.source!=='registry')) {
        info.peerCount=0;
        for(const label of peers) {
          const other=parse(label);
          if(other)info.peerCount++;
          if(other && newer(other,parse(info.latestVersion)||current)) {
            info.latestFrom='peer';
            info.latestVersion=label;
          }
        }
        return {...info,state:file?'manual':'unconfigured'};
      }
      let registry;
      if (release) {
        if (!parse(version))return {...info,state:'unconfigured'};
        info.latestFrom='configured';
        info.latestVersion=version;
      } else {
        if (!manager?.listVersions)return {...info,state:'unsupported'};
        const listing=await manager.listVersions(name,{},AbortSignal.timeout(12000));
        if (listing?.status!=='listed' || listing.installed!==currentVersion || !Array.isArray(listing.versions))
          return {...info,state:'failed'};
        info.latestFrom='registry';
        const candidate=listing.versions.find(v=>v.bundle===true && v.prerelease===false &&
          !v.incompatible && v.deprecated===undefined && Array.isArray(v.tags) && v.tags.includes('latest') &&
          parse(v.version)?.length===3 && newer(parse(v.version),current));
        if (!candidate)return {...info,state:listing.omitted?'unsupported':'current'};
        info.latestVersion=candidate.version;
        registry=listing.registry;
      }
      if (expectedVersion!==undefined && expectedVersion!==info.latestVersion)return {...info,state:'failed'};
      const result=await execute(expectedVersion!==undefined,info.latestVersion,registry,authorized,immediate);
      return {...info,state:result.state,...(result.state==='applied'?{currentVersion:info.latestVersion}:{})};
    } catch { return {...info,state:'failed'}; }
  }
  return { inspect: () => execute(false,version), run: () => execute(true,version), settings };
}
