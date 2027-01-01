import { createHash } from 'node:crypto';

export const modelHash = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
export const mergeError = code => Object.assign(new Error(code), { code });
export const MAX_MERGE_RULES = 512;
export const MAX_MERGE_BYTES = 192 * 1024;
const registration = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
const label = value => typeof value === 'string' && value.length > 0 && value.length <= 128
  && !/[\x00-\x1f\x7f]/.test(value);
const optionalIdentity = value => typeof value === 'string' && /^[A-Za-z0-9._-]{0,128}$/.test(value);

export const modelRef = (peer, row) =>
  [peer.registration, row.provider, row.model, row.source ?? '', row.account ?? ''];
export const modelRefId = ref => modelHash('model-route', ref);
export const verifiedRef = ([, , model, source, account]) =>
  source && account ? modelHash('verified-model', source, model, account) : null;
export const validModelRef = ref => Array.isArray(ref) && ref.length === 5 && registration(ref[0])
  && label(ref[1]) && ref[1] !== 'hopper-shared' && label(ref[2])
  && optionalIdentity(ref[3]) && optionalIdentity(ref[4]);

// Rules describe a reviewed set of routes. Overlapping rules link components. An
// already verified account also links rules, so a conflict cannot hide in a chain.
export function modelMergeIndex(rules) {
  const components = new Map(), byRef = new Map(), byAccount = new Map(), byRule = new Map();
  for (const [order, refs] of rules.entries()) {
    const ids = refs.map(modelRefId);
    const rule = modelHash('manual-model', [...ids].sort());
    if (byRule.has(rule)) throw mergeError('DUPLICATE_RULE');
    const matches = new Set(refs.flatMap((ref, i) => [
      byRef.get(ids[i]), byAccount.get(verifiedRef(ref)),
    ]).filter(Boolean));
    const earliest = [...matches].sort((a, b) => a.order - b.order)[0];
    const component = { id: earliest?.id ?? rule, order: earliest?.order ?? order,
      refs: new Map(), rules: new Set([rule]) };
    for (const matched of matches) {
      components.delete(matched.id);
      for (const pair of matched.refs) component.refs.set(...pair);
      for (const id of matched.rules) component.rules.add(id);
    }
    refs.forEach((ref, i) => component.refs.set(ids[i], ref));
    const rows = [...component.refs.values()];
    if (new Set(rows.map(r => r[2])).size !== 1) throw mergeError('DIFFERENT_MODELS');
    if (new Set(rows.map(r => r[3]).filter(Boolean)).size > 1) throw mergeError('DIFFERENT_SOURCES');
    if (new Set(rows.map(r => r[4]).filter(Boolean)).size > 1) throw mergeError('DIFFERENT_ACCOUNTS');
    for (const [id, ref] of component.refs) {
      byRef.set(id, component);
      const verified = verifiedRef(ref);
      if (verified) byAccount.set(verified, component);
    }
    for (const id of component.rules) byRule.set(id, component);
    components.set(component.id, component);
  }
  return { components, byRef, byRule, byAccount };
}

export function validateModelMerges(rules) {
  if (!Array.isArray(rules) || rules.length > MAX_MERGE_RULES || rules.some(refs =>
    !Array.isArray(refs) || refs.length < 2 || refs.length > 64 || !refs.every(validModelRef)
      || new Set(refs.map(modelRefId)).size !== refs.length)
      || Buffer.byteLength(JSON.stringify(rules)) > MAX_MERGE_BYTES) throw mergeError('INVALID_RULES');
  return modelMergeIndex(rules);
}

export const modelMergeRevision = rules => modelHash('model-merge-revision', rules);

export function updateModelMerges(rules, request, isMember) {
  if (request?.revision !== modelMergeRevision(rules)) throw mergeError('STALE_REVISION');
  if (request.op === 'merge') {
    if (!Array.isArray(request.add) || !request.add.length) throw mergeError('INVALID_RULES');
    const next = [...rules, ...request.add];
    validateModelMerges(next);
    if (request.add.some(refs => refs.some(ref => !isMember(ref[0])))) throw mergeError('NOT_POOL_MEMBER');
    return next;
  }
  if (request.op === 'undo') {
    if (!Array.isArray(request.rules) || !request.rules.length) throw mergeError('UNKNOWN_RULE');
    const known = modelMergeIndex(rules).byRule;
    if (request.rules.some(id => !known.has(id))) throw mergeError('UNKNOWN_RULE');
    const remove = new Set(request.rules);
    return rules.filter(refs => !remove.has(modelHash('manual-model', refs.map(modelRefId).sort())));
  }
  throw mergeError('INVALID_OPERATION');
}
