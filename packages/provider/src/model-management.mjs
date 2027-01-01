import {
  modelHash, modelRef, modelRefId, validModelRef, verifiedRef, modelMergeIndex, validateModelMerges, mergeError,
} from '../../server/src/model-merges.mjs';
import { cleanCatalog, groupModels } from './catalog.mjs';

function inventory(snapshots, merges) {
  const index = modelMergeIndex(merges);
  return snapshots.flatMap(peer => cleanCatalog(peer.catalog).flatMap(row => {
    const ref = modelRef(peer, row);
    if (!validModelRef(ref)) return [];
    const id = modelRefId(ref);
    const component = index.byRef.get(id) ?? index.byAccount.get(verifiedRef(ref));
    return [{ id, ref, device: peer.id, name: row.name, provider: row.provider, model: row.model,
      source: row.source, verified: !!verifiedRef(ref), rules: [...(component?.rules ?? [])] }];
  })).sort((a, b) => a.id.localeCompare(b.id));
}

const describe = ({ ref, ...route }) => route;

export function listModelMergeRoutes(snapshots, merges, { query = '', offset = 0, limit = 50 } = {}) {
  if (typeof query !== 'string' || query.length > 256 || !Number.isSafeInteger(offset) || offset < 0
      || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw mergeError('INVALID_QUERY');
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = inventory(snapshots, merges).filter(row =>
    terms.every(term => [row.device, row.name, row.provider, row.model, row.source]
      .some(value => value?.toLowerCase().includes(term))));
  const devices = new Map(snapshots.map(peer => [peer.registration, peer.id]));
  return { total: rows.length, routes: rows.slice(offset, offset + limit).map(describe),
    nextOffset: offset + limit < rows.length ? offset + limit : null,
    rules: merges.map(refs => ({ id: modelHash('manual-model', refs.map(modelRefId).sort()), model: refs[0][2],
      providers: [...new Set(refs.map(ref => ref[1]))], devices: [...new Set(refs.map(ref => devices.get(ref[0])).filter(Boolean))],
      routes: refs.length })) };
}

export function planModelMerges(snapshots, merges, request) {
  const routes = inventory(snapshots, merges);
  const byId = new Map(routes.map(row => [row.id, row]));
  const candidates = [];
  const skipped = [];
  if (request?.all === true && request.groups === undefined) {
    const buckets = new Map();
    for (const route of routes) {
      const key = JSON.stringify([route.source ?? null, route.source ? '' : route.provider, route.model]);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(route);
    }
    for (const rows of buckets.values()) {
      if (rows.length < 2) continue;
      if (rows[0].source) candidates.push(rows);
      else skipped.push({ provider: rows[0].provider, model: rows[0].model,
        routes: rows.length, reason: 'SOURCE_UNKNOWN' });
    }
  } else if (Array.isArray(request?.groups) && request.groups.length > 0 && request.groups.length <= 512 && !request.all) {
    for (const ids of request.groups) {
      if (!Array.isArray(ids) || ids.length < 2 || ids.length > 64 || new Set(ids).size !== ids.length)
        throw mergeError('INVALID_RULES');
      const rows = ids.map(id => byId.get(id));
      if (rows.some(row => !row)) throw mergeError('UNKNOWN_ROUTE');
      candidates.push(rows);
    }
  } else throw mergeError('INVALID_OPERATION');
  let next = merges;
  const add = [];
  for (const rows of candidates) {
    const index = modelMergeIndex(next);
    const existing = rows.map(row => index.byRef.get(row.id) ?? index.byAccount.get(verifiedRef(row.ref)));
    if (existing[0] && existing.every(item => item === existing[0])) continue;
    const verified = verifiedRef(rows[0].ref);
    if (verified && rows.every(row => verifiedRef(row.ref) === verified)) continue;
    const refs = rows.map(row => row.ref);
    try { validateModelMerges([...next, refs]); }
    catch (error) {
      if (!request.all) throw error;
      skipped.push({ source: rows[0].source, model: rows[0].model, routes: rows.length, reason: error.code });
      continue;
    }
    add.push(refs);
    next = [...next, refs];
  }
  return { add, skipped, before: groupModels(snapshots, '', merges).size,
    after: groupModels(snapshots, '', next).size,
    preview: modelHash('model-merge-preview', merges, add) };
}
