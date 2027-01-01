import { modelHash, modelRef, modelRefId, verifiedRef, modelMergeIndex } from '../../server/src/model-merges.mjs';

export const POOL_PROVIDER = 'hopper-shared';
export const MAX_MODELS = 512;
const label = value => typeof value === 'string' && value.length > 0 && value.length <= 128 &&
  !/[\x00-\x1f\x7f]/.test(value);
const identity = value => typeof value === 'string' && /^[A-Za-z0-9._-]{1,128}$/.test(value);
export const number = value => Number.isSafeInteger(value) && value > 0 ? value : undefined;
export const opaqueId = modelHash;

export function cleanCatalog(entries) {
  if (!Array.isArray(entries)) return [];
  const seen = new Set();
  return entries.slice(0, MAX_MODELS).flatMap(item => {
    if (!label(item?.provider) || item.provider === POOL_PROVIDER || !label(item.model)) return [];
    const route = JSON.stringify([item.provider, item.model]);
    if (seen.has(route)) return [];
    seen.add(route);
    const efforts = Array.isArray(item.reasoning?.efforts) ? item.reasoning.efforts.slice(0, 25)
      .filter(e => identity(e?.id)).map(e => ({ id: e.id, name: label(e.name) ? e.name : e.id })) : [];
    const defaultEffort = efforts.some(e => e.id === item.reasoning?.defaultEffort)
      ? item.reasoning.defaultEffort : undefined;
    return [{
      provider: item.provider, model: item.model,
      name: label(item.name) ? item.name : item.model,
      source: identity(item.source) ? item.source : undefined,
      account: identity(item.account) ? item.account : undefined,
      contextWindow: number(item.contextWindow),
      defaultMaxTokens: number(item.defaultMaxTokens),
      ...(efforts.length ? { reasoning: { efforts, defaultEffort } } : {}),
    }];
  });
}

export function groupModels(peers, namespace = '', merges = [], aliases = new Map()) {
  const groups = new Map(), originals = new Map(), canonical = new Map();
  const index = modelMergeIndex(merges);
  for (const peer of [...peers].sort((a, b) => a.id.localeCompare(b.id))) {
    for (const model of cleanCatalog(peer.catalog)) {
      const verified = model.source && model.account;
      const oldId = verified ? opaqueId(namespace, 'account', model.source, model.model, model.account)
        : opaqueId(namespace, 'route', peer.registration ?? peer.id, model.provider, model.model);
      const ref = modelRef(peer, model);
      const manual = index.byRef.get(modelRefId(ref)) ?? index.byAccount.get(verifiedRef(ref));
      const id = manual?.id ?? oldId;
      const route = { id: peer.id, instance: peer.instance, ...model };
      const group = groups.get(id) ?? { id, name: model.name, routes: [], verified: !!verified, manual: !!manual };
      group.routes.push(route);
      group.verified &&= !!verified;
      groups.set(id, group);
      if (manual) {
        const original = originals.get(oldId) ?? { id, name: model.name, routes: [], verified: !!verified, manual: true };
        original.routes.push(route);
        originals.set(oldId, original);
        canonical.set(id, manual);
      }
    }
  }
  for (const [id, original] of originals) if (!groups.has(id)) aliases.set(id, original);
  for (const [id, component] of canonical) {
    for (const rule of component.rules) if (rule !== id) aliases.set(rule, groups.get(id));
  }
  return groups;
}
