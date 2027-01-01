import { POOL_PROVIDER, MAX_MODELS, cleanCatalog, groupModels } from './catalog.mjs';
import { modelMergeIndex, mergeError } from '../../server/src/model-merges.mjs';
import { listModelMergeRoutes, planModelMerges } from './model-management.mjs';
import { cleanChunk, exchange, poolError, requestOptions, serveModelSocket } from './wire.mjs';

const CATALOG_INTERVAL = 30_000;
const CATALOG_TIMEOUT = 10_000;
const EXPIRED = 2 * CATALOG_INTERVAL + CATALOG_TIMEOUT;
const ROUTES = new Set([POOL_PROVIDER, 'replay']);
const failure = (code, aborted = false) => ({
  type: 'finish',
  reason: {
    kind: aborted ? 'aborted' : 'error',
    failure: { code, message: aborted ? 'Shared model call cancelled' : `Shared model request failed (${code})` },
  },
});
const safeCodes = new Set(['HOPPER_OFFLINE','HOPPER_STALE_ROUTE','HOPPER_BAD_REQUEST',
  'HOPPER_DISCONNECTED','HOPPER_UNSUPPORTED_INPUT','HOPPER_PAYLOAD_TOO_LARGE','HOPPER_UPSTREAM',
  'HOPPER_BAD_STREAM','HOPPER_MODEL_UNKNOWN','HOPPER_RATE_LIMITED']);
const errorCode = error => safeCodes.has(error?.code) ? error.code : 'HOPPER_UPSTREAM';
const supported = scope => ['listProviders','listModels','resolveModelInfo','prepareCall','registerAdapter']
  .every(k => typeof scope.llm?.[k] === 'function');

function modelProjection(group) {
  // Use the capacity common to all candidates. Differing capabilities must not silently select a different effort.
  const routes = group.routes;
  const first = routes[0];
  const efforts = first.reasoning?.efforts.filter(e => routes.every(
    r => r.reasoning?.efforts.some(x => x.id === e.id))) ?? [];
  const defaultEffort = first.reasoning?.defaultEffort;
  const contextWindow = routes.every(r => r.contextWindow) ? Math.min(...routes.map(r => r.contextWindow)) : null;
  const defaultMaxTokens = routes.every(r => r.defaultMaxTokens) ? Math.min(...routes.map(r => r.defaultMaxTokens)) : null;
  return {
    id: group.id, provider: POOL_PROVIDER, inputModalities: ['text'],
    name: `${group.name} · ${[...new Set(routes.map(route => route.id))].join(' / ')}`,
    description: `${[...new Set(routes.map(route => route.provider))].join(' / ')} (${first.model})`,
    ...(group.manual ? { badge: { text: { en: 'Account confirmed manually', zh: '账号已人工确认' }, tone: 'neutral' } }
      : group.verified ? { badge: { text: { en: 'Account verified', zh: '账号已核实' }, tone: 'neutral' } } : {}),
    ...(contextWindow ? { context: { contextWindow } } : {}),
    ...(defaultMaxTokens ? { defaultMaxTokens } : {}),
    ...(efforts.length ? { reasoning: {
      efforts, ...(efforts.some(e => e.id === defaultEffort) ? { defaultEffort } : {}),
    } } : {}),
  };
}

export function createSharedModelBridge({ open, writeMerges, now = Date.now }) {
  let roster = null, host = null;
  function attach(scope, { resolveIdentity = () => null, intervalMs = CATALOG_INTERVAL } = {}) {
    if (!supported(scope) || host) return () => {};
    const { llm } = scope;
    let running = true, generation = 0, job = null, scheduled = null, disposeAdapter = null;
    let local = [], localAt = 0, localJob = null, localRevision = 0;
    let groups = new Map(), aliases = new Map(), projected = [], signature = '';
    const cached = new Map(), active = new Map(), calls = new Set(), cooldown = new Map();
    const lifetime = new AbortController();

    const valid = ({ from, instance, toInstance } = {}) => running && !!roster &&
      roster.instance === toInstance && roster.peers.some(p => p.id === from && p.instance === instance);

    function lastCatalog(route) {
      return local.find(m => m.provider === route?.provider && m.model === route.model
        && m.source === route.source && m.account === route.account);
    }

    async function identityFor(provider, model, signal) {
      try { return await resolveIdentity(provider, model, signal); }
      catch { return null; }
    }

    async function getLocal() {
      if (localJob) return localJob;
      if (localAt && now() - localAt < intervalMs) return local;
      const currentRevision = localRevision;
      localJob = (async () => {
        const entries = [];
        for (const { id } of await llm.listProviders()) {
          if (ROUTES.has(id) || entries.length >= MAX_MODELS || lifetime.signal.aborted) continue;
          try {
            const models = await llm.listModels(id);
            const items = await Promise.all(models.slice(0, Math.min(128, MAX_MODELS - entries.length)).map(async m => {
              try {
                const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(CATALOG_TIMEOUT)]);
                const info = await llm.resolveModelInfo(id, m.id, signal);
                signal.throwIfAborted();
                if (Array.isArray(info.inputModalities) && !info.inputModalities.includes('text')) return null;
                const identity = await identityFor(id, m.id, signal);
                return {
                  provider: id, model: m.id, name: m.name,
                  source: identity?.source, account: identity?.account,
                  contextWindow: info.context?.contextWindow, defaultMaxTokens: info.defaultMaxTokens,
                  reasoning: info.reasoning,
                };
              } catch { return null; }
            }));
            entries.push(...items.filter(Boolean));
          } catch { /* A provider failing discovery does not affect the others. */ }
        }
        if (running && localRevision === currentRevision) {
          local = cleanCatalog(entries);
          localAt = now();
        }
        return local;
      })();
      try { return await localJob; } finally { localJob = null; }
    }

    async function* dispatch(request, signal) {
      if (!running || !roster || signal.aborted) return;
      if (request?.op === 'catalog') {
        yield { catalog: await getLocal() };
        return;
      }
      if (request?.op !== 'stream') {
        yield { error: 'HOPPER_BAD_REQUEST' };
        return;
      }
      await getLocal();
      const route = lastCatalog(request.route);
      if (!route || ROUTES.has(route.provider)) {
        yield { error: 'HOPPER_STALE_ROUTE', retryable: true };
        return;
      }
      let prepared, params;
      try {
        params = requestOptions(request.options);
        const { messages, tools, system, ...controls } = params;
        prepared = await llm.prepareCall({ ...controls, provider: route.provider, model: route.model }, signal);
        // An account/provider change may have invalidated the advertised route during preparation.
        const identity = await identityFor(route.provider, route.model, signal);
        if ((route.source && identity?.source !== route.source) || (route.account && identity?.account !== route.account)) {
          yield { error: 'HOPPER_STALE_ROUTE', retryable: true };
          return;
        }
        signal.throwIfAborted();
      } catch (error) {
        if (!signal.aborted) yield { error: errorCode(error) };
        return;
      }
      try {
        for await (const value of prepared.stream({ ...params, ...prepared.config, signal })) {
          signal.throwIfAborted();
          yield { chunk: cleanChunk(value) };
          if (value?.type === 'finish') return;
        }
      } catch (error) {
        if (!signal.aborted) yield { error: errorCode(error) };
        return;
      }
      yield { error: 'HOPPER_BAD_STREAM' };
    }

    function snapshots(fresh) {
      const r = roster;
      return r ? [
        ...(fresh && !fresh.has(r.self) ? [] :
          [{ id: r.self, instance: r.instance, registration: r.registration, catalog: local }]),
        ...r.peers.flatMap(p => {
          if (fresh && !fresh.has(p.id)) return [];
          const snapshot = cached.get(p.id);
          return snapshot?.instance === p.instance && now() < snapshot.expires
            ? [{ ...p, catalog: snapshot.catalog }] : [];
        }),
      ] : [];
    }

    function rebuild() {
      aliases = new Map();
      groups = groupModels(snapshots(), '', roster?.merges?.rules ?? [], aliases);
      const next = [...groups.values()].map(modelProjection);
      const nextSignature = JSON.stringify(next);
      const updated = nextSignature !== signature;
      projected = next;
      signature = nextSignature;
      if (!next.length && disposeAdapter) {
        const dispose = disposeAdapter;
        disposeAdapter = null;
        dispose();
      } else if (next.length && !disposeAdapter) {
        disposeAdapter = llm.registerAdapter([POOL_PROVIDER], adapter);
      } else if (disposeAdapter && updated) {
        scope.emit?.('llm/models-updated', POOL_PROVIDER);
      }
    }

    async function refresh() {
      if (!roster || !running) return;
      if (job) return job;
      const view = roster;
      const rev = generation;
      job = (async () => {
        const controller = AbortSignal.any([lifetime.signal, AbortSignal.timeout(CATALOG_TIMEOUT)]);
        const fresh = new Set();
        await Promise.allSettled([getLocal().then(() => {
          if (generation === rev && localAt) fresh.add(view.self);
        }), ...view.peers.map(async peer => {
          for await (const response of exchange(() => open(peer), { op: 'catalog' }, controller)) {
            if (!Array.isArray(response?.catalog)) break;
            if (generation === rev && running) {
              cached.set(peer.id, {
                instance: peer.instance, expires: now() + EXPIRED, catalog: cleanCatalog(response.catalog),
              });
              fresh.add(peer.id);
            }
            break;
          }
        })]);
        if (running) rebuild();
        return generation === rev ? fresh : null;
      })();
      try { return await job; } finally {
        job = null;
        if (running && roster && rev !== generation) schedule();
      }
    }

    function schedule() {
      if (!running || !roster || scheduled) return;
      scheduled = setTimeout(() => { scheduled = null; void refresh().catch(() => {}); }, 50);
      scheduled.unref?.();
    }

    function changed(previous) {
      generation++;
      for (const { identity, abort } of active.values()) if (!valid(identity)) abort();
      for (const call of calls) if (!roster || call.instance !== roster.instance) call.stop.abort();
      if (previous?.instance !== roster?.instance) {
        cached.clear();
        cooldown.clear();
      } else {
        for (const id of cached.keys()) {
          if (!roster?.peers.some(p => p.id === id && p.instance === cached.get(id)?.instance)) cached.delete(id);
        }
      }
      rebuild();
      schedule();
    }

    async function* stream(options) {
      const view = roster;
      const group = groups.get(options.model) ?? aliases.get(options.model);
      if (!view || !group) { yield failure('HOPPER_MODEL_UNKNOWN'); return; }
      const stop = new AbortController();
      const call = { stop, instance: view.instance };
      calls.add(call);
      const signal = AbortSignal.any([stop.signal, lifetime.signal, ...(options.signal ? [options.signal] : [])]);
      const routes = [...group.routes].sort((a, b) => Number(b.id === view.self) - Number(a.id === view.self));
      let code = 'HOPPER_OFFLINE';
      try {
        const input = requestOptions(options);
        for (const route of routes) {
          signal.throwIfAborted();
          if ((cooldown.get(group.id) ?? 0) > now()) {
            code = 'HOPPER_RATE_LIMITED';
            break;
          }
          if (input.reasoningEffort && !route.reasoning?.efforts.some(e => e.id === input.reasoningEffort)) continue;
          const request = { op: 'stream', route: {
            provider: route.provider, model: route.model, source: route.source, account: route.account,
          }, options: input };
          let retry = false, output = false;
          try {
            const stream = route.id === view.self ? dispatch(request, signal) : exchange(() => open(route), request, signal);
            for await (const response of stream) {
              if (response?.error) {
                code = safeCodes.has(response.error) ? response.error : 'HOPPER_BAD_STREAM';
                retry = response.error === 'HOPPER_STALE_ROUTE' && response.retryable === true && !output;
                break;
              }
              const chunk = cleanChunk(response?.chunk);
              output = true;
              if (chunk.type === 'finish' && chunk.reason.failure?.status === 429) {
                const delay = Math.min(300_000, chunk.reason.failure.providerRetryAfterMs || 15_000);
                cooldown.set(group.id, now() + delay);
              }
              yield chunk;
              if (chunk.type === 'finish') return;
            }
          } catch (error) {
            if (signal.aborted) throw error;
            retry = !output && error.safeToRetry === true;
            code = errorCode(error);
          }
          if (!retry) break; // After submission, a lost stream can have incurred usage. Never replay it.
        }
        yield failure(code);
      } catch (error) {
        yield failure(signal.aborted ? 'ABORTED' : errorCode(error), signal.aborted);
      } finally { calls.delete(call); }
    }

    const adapter = {
      providerInfo: () => ({ id: POOL_PROVIDER, name: '串门共享模型' }),
      providerRetryPolicy: () => undefined,
      imageRequestPricing: () => undefined,
      imageRequestTarget: () => { throw poolError('HOPPER_UNSUPPORTED_INPUT'); },
      listModels: async () => projected,
      async resolveModel(provider, model) {
        return projected.find(m => m.provider === provider && m.id === model)
          ?? (provider === POOL_PROVIDER && aliases.has(model) ? { ...modelProjection(aliases.get(model)), id: model } : null)
          ?? { provider, id: model, name: model, inputModalities: ['text'] };
      },
      async prepareCall(provider, model) {
        return { model: await adapter.resolveModel(provider, model), stream };
      },
      stream,
    };

    const interval = setInterval(schedule, intervalMs);
    interval.unref?.();
    const invalidate = (provider) => {
      if (provider === POOL_PROVIDER) return;
      localRevision++;
      localAt = 0;
      schedule();
    };
    const offAdapters = scope.on?.('llm/adapters-updated', invalidate);
    const offModels = scope.on?.('llm/models-updated', invalidate);
    async function manage(input, signal) {
      signal?.throwIfAborted();
      if (!roster) throw mergeError('OFFLINE');
      if (!['list', 'preview', 'apply', 'undo'].includes(input?.op)) throw mergeError('INVALID_OPERATION');
      let fresh;
      if (input.op === 'apply') {
        if (!roster.merges?.writable || !writeMerges) throw mergeError('FORBIDDEN');
        if (job) await refresh();
        localAt = 0;
        localRevision++;
        fresh = await refresh();
        if (!fresh) throw mergeError('STALE_PREVIEW');
      } else if (input.op === 'preview' || (input.op === 'list' && !localAt)) await refresh();
      signal?.throwIfAborted();
      if (!roster) throw mergeError('OFFLINE');
      const { rules = [], revision = null, writable = false } = roster.merges ?? {};
      const view = snapshots(fresh);
      if (input.op === 'list') return { ...listModelMergeRoutes(view, rules, input), revision, writable };
      if (input.op === 'undo') {
        if (!writable || !writeMerges) throw mergeError('FORBIDDEN');
        return submit({ op: 'undo', revision: input.revision, rules: input.rules });
      }
      const plan = planModelMerges(view, rules, input);
      const details = { preview: plan.preview, before: plan.before, after: plan.after,
        skipped: plan.skipped, writable, rules: [...modelMergeIndex(plan.add).byRule.keys()].map(id => ({ id })) };
      if (input.op === 'preview') return details;
      if (!writable || !writeMerges) throw mergeError('FORBIDDEN');
      if (input.preview !== plan.preview) throw mergeError('STALE_PREVIEW');
      if (plan.add.length === 0) return { ...details, revision, applied: 0 };
      return { ...details, ...await submit({ op: 'merge', add: plan.add, revision }), applied: plan.add.length };
    }

    async function submit(request) {
      const result = await writeMerges(request);
      if (!result?.ok) throw mergeError(result?.code ?? 'UNAVAILABLE');
      return result.value;
    }

    host = { accept: (ws, identity) => serveModelSocket(ws, identity, valid, dispatch, active), changed, manage };
    changed(null);
    return () => {
      running = false;
      host = null;
      clearInterval(interval);
      clearTimeout(scheduled);
      lifetime.abort();
      for (const { abort } of active.values()) abort();
      offAdapters?.();
      offModels?.();
      disposeAdapter?.();
      cached.clear();
      groups.clear();
      aliases.clear();
    };
  }

  return {
    attach,
    changed(next) {
      if (JSON.stringify(roster) === JSON.stringify(next)) return;
      const previous = roster;
      roster = next;
      host?.changed(previous);
    },
    accept: (ws, identity) => host?.accept(ws, identity) ?? false,
    async manage(input, signal) {
      if (!host) throw mergeError('UNAVAILABLE');
      return host.manage(input, signal);
    },
  };
}
