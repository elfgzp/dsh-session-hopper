const id = { type: 'string', pattern: '^[0-9a-f]{64}$' };
const ruleIds = { type: 'array', minItems: 1, maxItems: 512, items: id };
const groups = { type: 'array', minItems: 1, maxItems: 512,
  items: { type: 'array', minItems: 2, maxItems: 64, items: id } };
const read = { query: { type: 'string', maxLength: 256 },
  offset: { type: 'integer', minimum: 0 }, limit: { type: 'integer', minimum: 1, maximum: 100 } };
const select = { groups, all: { type: 'boolean' } };

export async function runModelAccountAction(bridge, input, signal) {
  try { return { ok: true, value: await bridge.manage(input, signal) }; }
  catch (error) {
    return { ok: false, code: signal?.aborted ? 'CANCELLED'
      : typeof error?.code === 'string' && /^[A-Z_]{2,64}$/.test(error.code) ? error.code : 'UNAVAILABLE' };
  }
}

export function modelAccountTools(bridge) {
  const tool = (op, description, properties, required = []) => ({
    name: 'hopper_shared_models_' + op,
    description,
    parameters: { type: 'object', additionalProperties: false, properties, required },
    output: { schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    execute: (input, execution) => runModelAccountAction(bridge, { ...input, op }, execution?.signal),
  });
  return [
    tool('list', 'Find Hopper shared model routes by model, machine or provider. Returns exact route IDs, current revision, existing rules and write permission. Use nextOffset for additional results.', read),
    tool('preview', 'Preview a user-confirmed same-account merge. Supply groups of exact route IDs from list. Use all=true only when the user confirms every duplicate; it only proposes models with a recorded common source. Matching display names alone do not establish the account.', select),
    tool('apply', 'Apply a user-authorized same-account merge on the relay. Pass the exact same groups or all flag from preview and its preview ID. Requires a model-pool manager. If the preview is stale, show a new preview before applying.', { ...select, preview: id }, ['preview']),
    tool('undo', 'Remove specific manual account rules at the user’s request. Pass IDs from list or apply and the current revision from list. Requires a model-pool manager.', { rules: ruleIds, revision: id }, ['rules', 'revision']),
  ];
}
